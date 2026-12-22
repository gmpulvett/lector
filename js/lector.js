// El lector: une un libro de la biblioteca con la voz elegida y el reproductor.
// Lleva la posición exacta, los capítulos, el tiempo que falta, el temporizador, los marcadores y la búsqueda.
import { Reproductor } from './reproductor.js';
import { MotorDeVoz } from './motor.js';
import { planificarLibro, unidadDePosicion, posicionDeUnidad, bloqueDeUnidad, compilarDiccionario } from './normalizar.js';
import * as Libros from './libros.js';
import { ajustes, guardarAjustes } from './ajustes.js';
import { voces, vozElegida, vozLista, mensajeDeError } from './voces.js';
import { PASOS_SUPERTONIC } from './catalogo.js';
import { sesionDeAudio, sesionYaPuesta, ES_APPLE } from './plataforma.js';
import { anotar } from './informe.js';

const RITMO_DE_FABRICA = 0.066;   // segundos por letra, pausas incluidas, a velocidad normal
const PLAZO_DE_FRASE = 150000;    // una frase que tarda más que esto en sintetizarse se da por perdida

export function duracionHablada(segundos) {
  const s = Math.max(0, Math.round(segundos));
  if (s < 50) return 'menos de un minuto';
  const min = Math.round(s / 60);
  if (min < 60) return min === 1 ? '1 minuto' : `${min} minutos`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  const horas = h === 1 ? '1 hora' : `${h} horas`;
  if (!m) return horas;
  return `${horas} y ${m === 1 ? '1 minuto' : m + ' minutos'}`;
}

// «Queda 1 minuto», «Quedan 3 horas y 10 minutos».
export function quedan(segundos) {
  const d = duracionHablada(segundos);
  return (/^(?:menos de un minuto|1 minuto|1 hora)$/.test(d) ? 'Queda ' : 'Quedan ') + d;
}

// Nombre de un capítulo para decirlo de pasada (estado, pantalla de bloqueo): si el título es muy largo
// («Capítulo LXXIII. De los agüeros que tuvo don Quijote al entrar de su aldea, con otros sucesos…»),
// basta su principio («Capítulo LXXIII»).
export function tituloCorto(titulo) {
  const s = String(titulo || '').trim();
  if (s.length <= 60) return s;
  const m = /^(.{4,45}?)[.:]\s/.exec(s);
  if (m) return m[1];
  return s.slice(0, 57).replace(/\s+\S*$/, '') + '…';
}

const sinTildes = (t) => t.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

class Lector {
  constructor() {
    this.motor = new MotorDeVoz({ registrar: anotar });
    this.reproductor = null;
    this.libro = null;       // ficha del libro abierto
    this.capitulos = null;   // [{ titulo, parrafos }]
    this.plan = null;
    this.unidad = 0;         // frase en la que está el libro, suene o no
    this.abriendo = false;
    this.apertura = null;    // { id, promesa } del libro que se está abriendo
    this.leerAlAbrir = null; // libro que hay que empezar a leer en cuanto termine de abrirse
    this.saltoDeCapitulo = null; // último salto de capítulo, para poder deshacerlo
    this.preparando = false; // cargando la voz para empezar a leer
    this.muestra = null;     // se está probando una voz, no leyendo un libro
    this.turno = 0;
    this.turnoAbrir = 0;
    this.temporizador = { tipo: 'no', hasta: 0, minutos: 0 };
    this.relojTemporizador = null;
    this.oyentes = new Set();
    this.decir = () => {};
    this.ultimoGuardado = 0;
    this.relojGuardar = null;
    this.bloquesMedidos = 0;
    this.recargas = 0;
    this.modoVisto = 'parado';
    this.relojDescanso = null;
    this.ultimaSintesis = 0; // última vez que se pidió una frase al motor de voz
    this.temporizadorCumplido = null; // lo que tenía puesto el temporizador que acaba de parar la lectura: minutos o 'capitulo'
  }

  // audio: el elemento <audio> de la página. decir(texto): aviso para el lector de pantalla.
  conectar({ audio, decir }) {
    this.decir = decir;
    this.reproductor = new Reproductor({
      audio,
      alCambiar: () => this.alCambiarElReproductor(),
      alAvanzar: (u) => this.alAvanzar(u),
      alFinDeParte: () => this.alFinDeParte(),
      alTerminar: () => this.alTerminar(),
      alHacerBloque: (d) => this.medirRitmo(d),
    });
    this.reproductor.ponerPausaViva((ajustes.pausa || 0) * 60000);
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.guardarYa(); });
    window.addEventListener('pagehide', () => this.guardarYa());
  }

  // Minutos que una pausa mantiene la aplicación despierta (0: sin límite). Es un ajuste.
  ponerPausaViva(minutos) {
    ajustes.pausa = [10, 60].includes(minutos) ? minutos : 0;
    guardarAjustes();
    this.reproductor.ponerPausaViva(ajustes.pausa * 60000);
  }

  // ---------- Descanso del motor de voz ----------
  // El motor ocupa mucha memoria. Se suelta cuando no hace falta: al minuto de estar en pausa (así es menos
  // fácil que el teléfono cierre la aplicación mientras espera, dure la pausa lo que dure), al soltar el sonido
  // y tras un rato sin leer. Al seguir se carga solo; mientras tanto suena lo que ya estaba preparado.

  alCambiarElReproductor() {
    const modo = this.reproductor.modo;
    if (modo !== this.modoVisto) {
      this.modoVisto = modo;
      clearTimeout(this.relojDescanso);
      if (modo === 'dormido') { if (!this.muestra) this.guardarYa(); this.descansar('sonido soltado'); }
      else if (modo === 'parado' || modo === 'fin') this.relojDescanso = setTimeout(() => this.descansar('un minuto sin leer'), 60000);
      else if (modo === 'pausado') this.relojDescanso = setTimeout(() => this.descansarEnPausa(), 60000);
    }
    this.emitir();
  }

  // En pausa: se suelta el motor cuando lleva un rato sin trabajar (ya ha preparado lo que viene). Se vuelve a
  // mirar cada minuto, por si en la propia pausa se ha cambiado de sitio y ha habido que cargarlo otra vez.
  descansarEnPausa() {
    if (this.reproductor.modo !== 'pausado') return;
    this.relojDescanso = setTimeout(() => this.descansarEnPausa(), 60000);
    if (this.preparando || this.muestra || this.leerAlAbrir || this.reproductor.bombeando) return;
    if (Date.now() - this.ultimaSintesis < 45000) return;
    if (!this.motor.canal && !this.motor.fonemas) return;
    this.motor.cerrar();
    anotar('voz', 'motor de voz soltado (en pausa; al seguir se carga solo)');
  }

  descansar(motivo) {
    if (this.preparando || this.muestra || this.leerAlAbrir) return;
    const m = this.reproductor.modo;
    if (m === 'leyendo' || m === 'esperando' || m === 'pausado') return;
    if (!this.motor.canal && !this.motor.fonemas) return;
    this.motor.cerrar();
    anotar('voz', `motor de voz soltado (${motivo})`);
  }

  // ---------- Avisos a la pantalla ----------

  escuchar(f) { this.oyentes.add(f); return () => this.oyentes.delete(f); }
  emitir(que = 'estado') { for (const f of this.oyentes) { try { f(que); } catch (e) { anotar('error', 'pantalla: ' + e.message); } } }

  // ---------- Abrir y cerrar ----------

  // Abre un libro: lo deja listo para leer, en el punto donde se dejó. Solo hay un libro abierto a la vez.
  // Devuelve su ficha, o null si entretanto se ha pedido abrir otro.
  abrir(id) {
    if (this.libro && this.libro.id === id && this.plan) return Promise.resolve(this.libro);
    if (this.apertura && this.apertura.id === id) return this.apertura.promesa;
    const apertura = { id, promesa: this.abrirDeVerdad(id) };
    this.apertura = apertura;
    const soltar = () => { if (this.apertura === apertura) this.apertura = null; };
    apertura.promesa.then(soltar, soltar);
    return apertura.promesa;
  }

  async abrirDeVerdad(id) {
    const turno = ++this.turnoAbrir;
    await this.cerrar();
    if (turno !== this.turnoAbrir) return null;
    this.abriendo = true;
    this.emitir();
    try {
      const [ficha, capitulos] = await Promise.all([Libros.leerLibro(id), Libros.leerCapitulos(id)]);
      if (turno !== this.turnoAbrir) return null;
      if (!ficha || !capitulos || !capitulos.length) throw new Error('Ese libro ya no está en la biblioteca.');
      await new Promise((ok) => setTimeout(ok, 20)); // deja que la pantalla se pinte antes de preparar el libro
      if (turno !== this.turnoAbrir) return null;
      this.libro = ficha;
      this.capitulos = capitulos;
      this.planificar();
      this.unidad = unidadDePosicion(this.plan, ficha.pos);
      anotar('libro', `libro abierto: ${this.capitulos.length} capítulos, ${this.plan.unidades.length} frases, ${ficha.letras} letras`);
      return ficha;
    } finally {
      if (turno === this.turnoAbrir) { this.abriendo = false; this.emitir(); }
    }
  }

  // Abre un libro y sigue leyéndolo donde se dejó. Hay que llamarlo dentro del toque.
  // Devuelve false si todavía no hay voz con la que leer.
  abrirYLeer(id) {
    if (this.libro && this.libro.id === id && this.plan) return this.reproducir();
    if (!vozLista()) return false;
    if (this.reproductor.activo()) this.reproductor.detener('se abre otro libro');
    this.muestra = null;
    sesionDeAudio();
    this.reproductor.mantenerVivo(); // dentro del toque: deja el sonido abierto mientras se abre el libro
    this.leerAlAbrir = id;
    const fallo = () => { if (this.leerAlAbrir === id) { this.leerAlAbrir = null; this.soltar(); } };
    this.abrir(id).then((ficha) => {
      if (this.leerAlAbrir !== id) return;
      if (!ficha || !this.libro || this.libro.id !== id || !vozLista()) { fallo(); return; }
      this.leerAlAbrir = null;
      this.preparando = true;
      this.emitir();
      this.arrancar(vozElegida());
    }, fallo);
    return true;
  }

  planificar() {
    const plan = planificarLibro(this.capitulos, { diccionario: compilarDiccionario(ajustes.pronunciaciones) });
    plan.titulos = this.capitulos.map((c) => tituloCorto(c.titulo));   // lo que se ve en la pantalla de bloqueo
    plan.titulo = this.libro.titulo;
    plan.autor = this.libro.autor || '';
    this.plan = plan;
  }

  async cerrar() {
    this.turno++;
    this.preparando = false;
    if (this.reproductor && this.reproductor.activo()) {
      this.reproductor.detener('se cierra el libro');
      this.reproductor.soltarFondo();
    }
    this.muestra = null;
    await this.guardarYa();
    this.ponerTemporizador(0, true);
    this.saltoDeCapitulo = null;
    this.libro = null;
    this.capitulos = null;
    this.plan = null;
    this.unidad = 0;
    this.emitir();
  }

  // Cambia el nombre del libro abierto.
  async renombrar(titulo) {
    if (!this.libro) return;
    this.libro.titulo = titulo;
    if (this.plan) this.plan.titulo = titulo;
    await Libros.cambiarLibro(this.libro.id, { titulo });
    if (this.suena()) this.reproductor.metadatos();
    this.emitir();
  }

  // ---------- Posición ----------

  // Letras que hay antes de una frase (para el porcentaje y el tiempo que falta).
  letrasHasta(u) {
    if (!this.plan || !this.plan.bloques.length) return 0;
    const { bloque, idx } = bloqueDeUnidad(this.plan, u);
    let n = this.plan.letrasAntes[bloque];
    const b = this.plan.bloques[bloque];
    for (let i = 0; i < idx; i++) n += this.plan.unidades[b.unidades[i]].texto.length;
    return n;
  }

  capituloActual() {
    return this.plan && this.plan.unidades[this.unidad] ? this.plan.unidades[this.unidad].parte : 0;
  }

  ritmo() {
    const v = vozElegida();
    return (v && ajustes.ritmos[v.id]) || RITMO_DE_FABRICA;
  }

  // Segundos que faltan del libro y del capítulo, a la velocidad actual.
  tiempoRestante() {
    if (!this.plan) return { libro: 0, capitulo: 0 };
    const hechas = this.letrasHasta(this.unidad);
    const c = this.capituloActual();
    const finCapitulo = c + 1 < this.plan.partes ? this.plan.letrasAntes[this.plan.inicioDeParte[c + 1]] : this.plan.letras;
    const factor = this.ritmo() / (ajustes.velocidad || 1);
    return { libro: Math.max(0, this.plan.letras - hechas) * factor, capitulo: Math.max(0, finCapitulo - hechas) * factor };
  }

  duracionDeCapitulo(c) {
    if (!this.plan) return 0;
    const desde = this.plan.letrasAntes[this.plan.inicioDeParte[c]];
    const hasta = c + 1 < this.plan.partes ? this.plan.letrasAntes[this.plan.inicioDeParte[c + 1]] : this.plan.letras;
    return (hasta - desde) * this.ritmo() / (ajustes.velocidad || 1);
  }

  avance() {
    if (!this.plan || !this.plan.letras) return 0;
    return Math.min(1, this.letrasHasta(this.unidad) / this.plan.letras);
  }

  medirRitmo({ letras, segundos, pausas }) {
    const v = this.muestra || vozElegida();
    if (!v || !letras) return;
    const r = (segundos + pausas) / letras;
    if (!(r > 0.02 && r < 0.3)) return;
    const antes = ajustes.ritmos[v.id];
    ajustes.ritmos[v.id] = antes ? antes * 0.92 + r * 0.08 : r;
    if (++this.bloquesMedidos % 25 === 1) guardarAjustes();
  }

  alAvanzar(u) {
    if (this.muestra || !this.libro) return;
    this.unidad = u;
    this.guardarPronto();
    this.comprobarTemporizador();
    this.emitir('avance');
  }

  guardarPronto() {
    const falta = 5000 - (Date.now() - this.ultimoGuardado);
    if (falta <= 0) { this.guardarYa(); return; }
    if (!this.relojGuardar) this.relojGuardar = setTimeout(() => { this.relojGuardar = null; this.guardarYa(); }, falta);
  }

  async guardarYa() {
    clearTimeout(this.relojGuardar);
    this.relojGuardar = null;
    if (!this.libro || !this.plan || this.muestra) return;
    this.ultimoGuardado = Date.now();
    const cambios = { pos: posicionDeUnidad(this.plan, this.unidad), avance: this.avance() };
    if (this.reproductor && this.reproductor.activo() && this.reproductor.modo !== 'dormido') cambios.leido = Date.now();
    Object.assign(this.libro, cambios);
    try { await Libros.cambiarLibro(this.libro.id, cambios); } catch (e) { anotar('error', 'no se pudo guardar la posición: ' + (e && e.message)); }
  }

  // ---------- Reproducir ----------

  suena() {
    return !!(this.reproductor && this.reproductor.activo() && !this.muestra);
  }

  modo() {
    if (this.abriendo) return 'abriendo';
    if (!this.libro) return 'cerrado';
    if (this.preparando) return 'preparando';
    if (this.suena()) return this.reproductor.modo;
    return 'listo';
  }

  // Devuelve una función que sintetiza con una voz. Vigila que llegue a tiempo real (Supertonic baja de pasos si no),
  // que no se quede colgada y que el motor siga vivo.
  sintetizador(v) {
    const esSupertonic = v.grupo === 'supertonic';
    let nivel = 0;
    const ultimas = [];
    const pedir = async (texto, velocidad) => {
      this.ultimaSintesis = Date.now();
      // El motor se suelta en las pausas: si no está, se carga antes de seguir.
      if (this.motor.modeloId !== v.modelo || !this.motor.canal) await this.motor.usar(v.modelo, voces.modelos[v.modelo]);
      const trabajo = this.motor.sintetizar(texto, { sid: v.sid, velocidad, pasos: PASOS_SUPERTONIC[nivel] });
      let reloj = null;
      const plazo = new Promise((ok, mal) => { reloj = setTimeout(() => mal(new Error('la voz no responde')), PLAZO_DE_FRASE); });
      return Promise.race([trabajo, plazo]).finally(() => clearTimeout(reloj));
    };
    return async (texto, velocidad) => {
      let r;
      try {
        r = await pedir(texto, velocidad);
        this.recargas = 0;
      } catch (e) {
        if (e && e.cancelado) throw e;
        const colgada = /no responde/.test((e && e.message) || '');
        if ((this.motor.roto || colgada) && this.recargas < 3) {
          this.recargas++;
          anotar('error', `el motor de voz ha fallado (${(e && e.message) || e}): se carga de nuevo`);
          this.motor.cerrarMotor();
          await this.motor.usar(v.modelo, voces.modelos[v.modelo]);
          r = await pedir(texto, velocidad);
        } else throw e;
      }
      if (esSupertonic && texto.length > 40) {
        ultimas.push((r.muestras.length / r.frecuencia) / (r.ms / 1000));
        if (ultimas.length > 3) ultimas.shift();
        const media = ultimas.reduce((a, b) => a + b, 0) / ultimas.length;
        // Por encima del doble de velocidad el reproductor acelera lo ya sintetizado: hace falta ir más sobrado.
        const holgura = 1.25 * (ajustes.velocidad > 2 ? ajustes.velocidad / 2 : 1);
        if (ultimas.length === 3 && media < holgura && nivel < PASOS_SUPERTONIC.length - 1) {
          nivel++;
          ultimas.length = 0;
          anotar('voz', `el teléfono va justo (${media.toFixed(2)} veces el tiempo real): Supertonic baja a ${PASOS_SUPERTONIC[nivel]} pasos`);
        }
      }
      return r;
    };
  }

  fuenteDe(v) {
    return {
      etiqueta: v.nombre,
      ganancia: v.ganancia || 1,
      sintetizar: this.sintetizador(v),
      alFallar: (e) => { this.decir('La voz se ha parado: ' + mensajeDeError(e)); },
    };
  }

  // Hay que llamarlo dentro del toque del usuario. Devuelve false si falta elegir o descargar la voz.
  reproducir() {
    if (!this.libro || !this.plan) return false;
    if (this.suena()) { this.reproductor.continuar(); return true; }
    if (!vozLista()) return false;
    const v = vozElegida();
    if (this.muestra) { this.reproductor.detener('fin de la muestra'); this.muestra = null; }
    sesionDeAudio();
    this.reproductor.mantenerVivo(); // dentro del toque: deja el sonido desbloqueado para lo que venga
    this.preparando = true;
    this.emitir();
    this.arrancar(v);
    return true;
  }

  async arrancar(v) {
    const turno = ++this.turno;
    const libro = this.libro;
    try {
      const info = await this.motor.usar(v.modelo, voces.modelos[v.modelo]);
      if (turno !== this.turno || this.libro !== libro) return;
      anotar('voz', `«${v.nombre}» lista en ${(info.msTotal / 1000).toFixed(1)} s; memoria del motor ${Math.round(info.memoria / 1e6)} megas`);
      this.preparando = false;
      this.reproductor.ponerVelocidad(ajustes.velocidad);
      // Se empieza donde esté el libro ahora: mientras se cargaba la voz se ha podido cambiar de sitio.
      this.reproductor.empezar({ plan: this.plan, fuente: this.fuenteDe(v), desdeUnidad: Math.max(0, Math.min(this.plan.unidades.length - 1, this.unidad)) });
      this.libro.leido = Date.now();
      if (this.libro.terminado && this.avance() < 0.98) this.libro.terminado = 0;
      Libros.cambiarLibro(this.libro.id, { leido: this.libro.leido, terminado: this.libro.terminado }).catch(() => {});
    } catch (e) {
      if (turno !== this.turno) return;
      this.preparando = false;
      this.reproductor.detener('error');
      this.reproductor.soltarFondo();
      anotar('error', `con «${v.nombre}»: ${(e && e.message) || e}`);
      this.decir(`No se ha podido usar la voz ${v.nombre}: ${mensajeDeError(e)}.`);
      this.emitir();
    }
  }

  pausar() {
    // Si el libro aún se estaba abriendo para leerlo, ya no se lee al abrirse.
    if (this.leerAlAbrir) { this.leerAlAbrir = null; this.soltar(); return; }
    if (this.preparando) { this.turno++; this.preparando = false; this.reproductor.soltarFondo(); this.emitir(); return; }
    if (!this.suena()) return;
    this.reproductor.pausar();
    this.guardarYa();
  }

  // Reproducir o pausar, según toque. Devuelve false si no se pudo empezar por falta de voz.
  alternar() {
    if (this.preparando) { this.pausar(); return true; }
    if (this.suena()) {
      const m = this.reproductor.modo;
      if (m === 'leyendo' || m === 'esperando') { this.pausar(); return true; }
      this.reproductor.continuar();
      return true;
    }
    return this.reproducir();
  }

  // Deja de leer del todo (suelta el sonido), sin cerrar el libro.
  detener() {
    this.turno++;
    this.preparando = false;
    if (this.reproductor.activo()) this.reproductor.detener('detenido');
    this.reproductor.soltarFondo();
    this.muestra = null;
    this.guardarYa();
    this.emitir();
  }

  // ---------- Moverse por el libro ----------

  // Segundos hacia delante (positivo) o hacia atrás (negativo).
  saltar(segundos) {
    if (!this.plan) return;
    if (this.suena()) { this.reproductor.saltar(segundos); return; }
    // Sin sonido: se mueve la posición por el texto, a razón de las letras que caben en esos segundos.
    let letras = Math.abs(segundos) * (ajustes.velocidad || 1) / this.ritmo();
    let u = this.unidad;
    const paso = segundos < 0 ? -1 : 1;
    while (letras > 0 && u + paso >= 0 && u + paso < this.plan.unidades.length) {
      u += paso;
      letras -= this.plan.unidades[u].texto.length;
    }
    this.fijar(u);
  }

  primeraUnidadDe(c) {
    const parte = Math.max(0, Math.min(this.plan.partes - 1, c));
    return this.plan.bloques[this.plan.inicioDeParte[parte]].unidades[0];
  }

  // Capítulo siguiente (+1) o anterior (-1). «Anterior» vuelve primero al principio del capítulo en curso.
  // Si se acaba de saltar en el sentido contrario (hace menos de veinte segundos), deshace ese salto:
  // vuelve al punto exacto en el que se estaba. Así un toque sin querer en los cascos no hace perder el sitio.
  // Devuelve qué ha pasado: 'salto', 'principio', 'vuelta' o 'ultimo'.
  capitulo(delta) {
    if (!this.plan) return 'nada';
    const s = this.saltoDeCapitulo;
    this.saltoDeCapitulo = null;
    if (s && s.libro === this.libro.id && s.delta === -delta && Date.now() - s.hora < 20000) {
      this.irA(s.desde);
      return 'vuelta';
    }
    const desde = this.unidad;
    const c = this.capituloActual();
    if (delta > 0 && c + 1 >= this.plan.partes) return 'ultimo';
    if (this.suena()) {
      this.reproductor.irAParte(delta);
    } else {
      let destino = c + delta;
      if (delta < 0 && this.unidad > this.primeraUnidadDe(c) + 1) destino = c;
      this.fijar(this.primeraUnidadDe(destino));
    }
    this.saltoDeCapitulo = { libro: this.libro.id, delta, desde, hora: Date.now() };
    return this.capituloActual() === c ? 'principio' : 'salto';
  }

  // Coloca el libro en una frase. sonar: además empieza a leer desde ahí (hay que llamarlo dentro de un toque).
  irA(u, { sonar = false } = {}) {
    if (!this.plan) return true;
    const unidad = Math.max(0, Math.min(this.plan.unidades.length - 1, u));
    if (this.suena()) {
      this.reproductor.irAUnidad(unidad);
      this.unidad = unidad;
      if (sonar && (this.reproductor.modo === 'pausado' || this.reproductor.modo === 'dormido')) this.reproductor.continuar();
      this.guardarPronto();
      this.emitir('avance');
      return true;
    }
    this.fijar(unidad);
    return sonar ? this.reproducir() : true;
  }

  irACapitulo(c, opciones) { return this.irA(this.primeraUnidadDe(c), opciones); }

  fijar(u) {
    this.unidad = Math.max(0, Math.min(this.plan.unidades.length - 1, u));
    this.guardarPronto();
    this.emitir('avance');
  }

  // ---------- Fin de capítulo y de libro ----------

  alFinDeParte() {
    if (this.muestra) return null;
    if (this.temporizador.tipo === 'capitulo') {
      this.ponerTemporizador(0, true);
      this.temporizadorCumplido = 'capitulo';
      setTimeout(() => { this.guardarYa(); this.decir('Fin del capítulo. Lectura en pausa por el temporizador.'); this.emitir(); }, 0);
      return 'parar';
    }
    return null;
  }

  async alTerminar() {
    if (this.muestra) { this.muestra = null; this.reproductor.soltarFondo(); this.emitir(); return; }
    if (!this.libro) return;
    const libro = this.libro;
    this.ponerTemporizador(0, true);
    this.saltoDeCapitulo = null;
    this.unidad = 0;
    libro.terminado = Date.now();
    libro.pos = { c: 0, p: -1, k: 0 };
    libro.avance = 1;
    anotar('libro', 'libro terminado');
    // Lo dice también la voz del libro: con la pantalla bloqueada es la única forma de saber que no se ha parado solo.
    // Se pide ya, sin esperar a guardar, para que el sonido no llegue a soltarse.
    const v = vozElegida();
    if (!(v && this.hablar(v, 'Fin del libro.', { titulo: 'Fin del libro', obra: libro.titulo }))) this.reproductor.soltarFondo();
    try { await Libros.cambiarLibro(libro.id, { terminado: libro.terminado, pos: libro.pos, avance: 1 }); } catch (e) { /* se queda en memoria */ }
    this.decir('Fin del libro. Queda en Libros terminados.');
    this.emitir('fin');
  }

  // ---------- Velocidad, voz y pronunciación ----------

  ponerVelocidad(v) {
    ajustes.velocidad = v;
    guardarAjustes();
    if (this.reproductor) this.reproductor.ponerVelocidad(v);
    this.emitir();
  }

  // Tras elegir otra voz. Dentro de un toque. Si se estaba leyendo, sigue con la voz nueva en la misma frase.
  cambiarVoz() {
    if (!this.libro) return;
    if (this.preparando) {
      // Se estaba cargando la voz anterior: se carga la nueva en su lugar.
      if (vozLista()) this.arrancar(vozElegida()); else this.pausar();
      return;
    }
    if (!this.suena()) return;
    const leyendo = this.reproductor.modo === 'leyendo' || this.reproductor.modo === 'esperando';
    this.turno++;
    this.reproductor.detener('cambio de voz');
    if (leyendo && vozLista()) {
      sesionDeAudio();
      this.reproductor.mantenerVivo();
      this.preparando = true;
      this.arrancar(vozElegida());
    } else {
      this.reproductor.soltarFondo();
    }
    this.emitir();
  }

  // Dice un texto corto con una voz ya descargada: la muestra de una voz, la prueba de una pronunciación
  // o «Fin del libro». Dentro de un toque, salvo que el sonido ya esté abierto. Devuelve false si ahora no se puede.
  hablar(v, texto, { titulo = 'Muestra de voz', obra = '' } = {}) {
    if (this.suena() || this.preparando || !voces.modelos || !voces.completos.has(v.modelo)) return false;
    if (this.reproductor.activo()) this.reproductor.detener('otra muestra');
    sesionDeAudio();
    this.reproductor.mantenerVivo();
    const turno = ++this.turno;
    this.muestra = v;
    const plan = planificarLibro([{ titulo: '', parrafos: [texto] }], { diccionario: compilarDiccionario(ajustes.pronunciaciones) });
    plan.titulos = [titulo];
    plan.titulo = obra || v.nombre;
    plan.autor = 'Lector';
    this.motor.usar(v.modelo, voces.modelos[v.modelo]).then(() => {
      if (turno !== this.turno) return;
      this.reproductor.ponerVelocidad(ajustes.velocidad);
      this.reproductor.empezar({ plan, fuente: this.fuenteDe(v) });
    }, (e) => {
      if (turno !== this.turno) return;
      this.muestra = null;
      this.reproductor.soltarFondo();
      anotar('error', `muestra con «${v.nombre}»: ${(e && e.message) || e}`);
      this.decir(`No se ha podido usar la voz ${v.nombre}: ${mensajeDeError(e)}.`);
      this.emitir();
    });
    this.emitir();
    return true;
  }

  // Para la muestra de voz que esté sonando.
  callarMuestra() {
    if (!this.muestra) return;
    this.turno++;
    this.muestra = null;
    if (this.reproductor.activo()) this.reproductor.detener('fin de la muestra');
    this.reproductor.soltarFondo();
    this.emitir();
  }

  // Tras cambiar las correcciones de pronunciación: el libro abierto se prepara otra vez.
  aplicarPronunciaciones() {
    if (!this.libro || !this.plan) return;
    const pos = posicionDeUnidad(this.plan, this.unidad);
    const sonaba = this.suena() && (this.reproductor.modo === 'leyendo' || this.reproductor.modo === 'esperando');
    const activo = this.suena();
    if (activo) { this.turno++; this.reproductor.detener('cambio de pronunciación'); }
    this.planificar();
    this.unidad = unidadDePosicion(this.plan, pos);
    if (sonaba && vozLista()) {
      this.reproductor.mantenerVivo();
      this.preparando = true;
      this.arrancar(vozElegida());
    } else if (activo) {
      this.reproductor.soltarFondo();
    }
    this.emitir();
  }

  // ---------- Temporizador de apagado ----------

  // valor: 0 (quitar), minutos, o 'capitulo' (al acabar el capítulo).
  ponerTemporizador(valor, callado = false) {
    clearTimeout(this.relojTemporizador);
    this.relojTemporizador = null;
    this.temporizadorCumplido = null;
    if (!valor) this.temporizador = { tipo: 'no', hasta: 0, minutos: 0 };
    else if (valor === 'capitulo') this.temporizador = { tipo: 'capitulo', hasta: 0, minutos: 0 };
    else {
      this.temporizador = { tipo: 'minutos', hasta: Date.now() + valor * 60000, minutos: valor };
      this.relojTemporizador = setTimeout(() => this.comprobarTemporizador(), valor * 60000 + 300);
    }
    if (!callado) this.emitir();
  }

  comprobarTemporizador() {
    const t = this.temporizador;
    if (t.tipo !== 'minutos' || Date.now() < t.hasta) return;
    this.ponerTemporizador(0, true);
    if (this.preparando) this.pausar();
    else if (this.reproductor.activo() && !this.muestra) {
      const m = this.reproductor.modo;
      if (m === 'leyendo' || m === 'esperando') {
        // Queda en pausa. Los cascos siguen respondiendo diez minutos, por si se quiere seguir; después se suelta
        // el sonido para que el teléfono descanse.
        this.reproductor.pausar('temporizador');
        this.temporizadorCumplido = t.minutos;
        this.guardarYa();
        this.decir('Temporizador: lectura en pausa.');
      } else if (m === 'pausado') {
        this.reproductor.acortarPausa();
        this.temporizadorCumplido = t.minutos;
      }
    }
    this.emitir();
  }

  // Seguir leyendo por orden de los cascos o de la pantalla de bloqueo. Si la lectura la acababa de parar el
  // temporizador de apagado, el temporizador vuelve a contar lo mismo: quien sigue sin mirar la pantalla (o unos
  // cascos que mandan la orden solos al quitárselos) no deja el libro leyendo toda la noche.
  seguirDesdeCascos() {
    const r = this.reproductor;
    const otraVez = r.modo === 'pausado' && r.pausaDe === 'temporizador' && this.temporizador.tipo === 'no' ? this.temporizadorCumplido : null;
    const sigue = this.reproducir();
    if (sigue && otraVez) {
      this.ponerTemporizador(otraVez);
      anotar('voz', 'se sigue desde los cascos tras el temporizador: el temporizador vuelve a contar');
      this.decir(otraVez === 'capitulo' ? 'Temporizador puesto otra vez: hasta acabar el capítulo.' : `Temporizador puesto otra vez: ${duracionHablada(otraVez * 60)}.`);
    }
    return sigue;
  }

  temporizadorHablado() {
    const t = this.temporizador;
    if (t.tipo === 'capitulo') return 'Se apagará al acabar el capítulo.';
    if (t.tipo === 'minutos') return `Se apagará dentro de ${duracionHablada(Math.max(0, (t.hasta - Date.now()) / 1000))}.`;
    return 'Temporizador apagado.';
  }

  // ---------- Marcadores ----------

  async anadirMarcador() {
    if (!this.libro || !this.plan) return null;
    const pos = posicionDeUnidad(this.plan, this.unidad);
    const u = this.plan.unidades[this.unidad];
    const marcador = {
      id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      c: pos.c, p: pos.p, k: pos.k,
      texto: u.texto.length > 110 ? u.texto.slice(0, 107).replace(/\s+\S*$/, '') + '…' : u.texto,
      creado: Date.now(),
    };
    const lista = (this.libro.marcadores || []).filter((m) => !(m.c === pos.c && m.p === pos.p && m.k === pos.k));
    lista.push(marcador);
    lista.sort((a, b) => a.c - b.c || a.p - b.p || a.k - b.k);
    this.libro.marcadores = lista;
    await Libros.cambiarLibro(this.libro.id, { marcadores: lista });
    this.emitir();
    return marcador;
  }

  async borrarMarcador(id) {
    if (!this.libro) return;
    this.libro.marcadores = (this.libro.marcadores || []).filter((m) => m.id !== id);
    await Libros.cambiarLibro(this.libro.id, { marcadores: this.libro.marcadores });
    this.emitir();
  }

  irAMarcador(m, opciones) {
    return this.irA(unidadDePosicion(this.plan, m), opciones);
  }

  // ---------- Búsqueda ----------

  // Devuelve hasta `tope` resultados: { c, p, u, capitulo, antes, hallado, despues }.
  buscar(consulta, tope = 150) {
    const q = sinTildes(String(consulta || '').trim());
    const resultados = [];
    if (!q || !this.capitulos) return { resultados, total: 0 };
    let total = 0;
    this.capitulos.forEach((cap, c) => {
      (cap.parrafos || []).forEach((parrafo, p) => {
        const base = sinTildes(parrafo);
        let desde = 0;
        for (;;) {
          const i = base.indexOf(q, desde);
          if (i < 0) break;
          total++;
          if (resultados.length < tope) {
            // Sin tildes el texto puede medir distinto: los cortes se hacen sobre el original, con margen.
            const ini = Math.max(0, i - 45);
            const antes = parrafo.slice(ini, i).replace(/^\S*\s/, '');
            const hallado = parrafo.slice(i, i + consulta.trim().length);
            const despues = parrafo.slice(i + consulta.trim().length, i + consulta.trim().length + 60).replace(/\s\S*$/, '');
            resultados.push({ c, p, i, capitulo: cap.titulo, antes, hallado, despues });
          }
          desde = i + q.length;
        }
      });
    });
    // Frase del plan en la que cae cada resultado.
    for (const r of resultados) {
      const primera = unidadDePosicion(this.plan, { c: r.c, p: r.p, k: 0 });
      let u = primera;
      // Dentro del párrafo, la frase cuyo principio queda más cerca por detrás del hallazgo.
      let letras = 0;
      for (let x = primera; x < this.plan.unidades.length && this.plan.unidades[x].parte === r.c && this.plan.unidades[x].p === r.p; x++) {
        if (letras <= r.i) u = x;
        letras += this.plan.unidades[x].texto.length + 1;
      }
      r.u = u;
    }
    return { resultados, total };
  }

  // ---------- Mantener despierta la página para trabajos largos (reconocer un PDF escaneado) ----------

  // Deja sonando el sonido casi mudo para que el sistema no duerma la página durante un trabajo largo
  // (descargar una voz, reconocer un PDF escaneado). enToque: se llama dentro de un toque del usuario.
  // Fuera de un toque solo se intenta si el sonido ya se ha usado antes. Devuelve si se ha conseguido.
  async mantenerDespierto({ enToque = false } = {}) {
    if (!this.reproductor) return false;
    if (this.preparando) return true;
    if (this.reproductor.activo()) return this.reproductor.modo !== 'dormido';
    if (!enToque && ES_APPLE && !sesionYaPuesta()) return false;
    if (enToque) sesionDeAudio();
    this.reproductor.mantenerVivo();
    await new Promise((ok) => setTimeout(ok, 500));
    return !this.reproductor.audio.paused;
  }

  soltar() {
    if (this.reproductor && !this.reproductor.activo() && !this.preparando) this.reproductor.soltarFondo();
  }
}

export const lector = new Lector();
