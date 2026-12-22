// Reproductor de lectura con voces locales.
//
// Cómo funciona:
//  - El texto llega como un plan: unidades (frases) agrupadas en bloques.
//  - Un bucle va sintetizando bloques por delante de lo que suena y los convierte en WAV.
//  - Todo suena por UN solo elemento <audio>: así el teléfono lo trata como un reproductor
//    normal (sigue con la pantalla bloqueada y responde a los botones de los cascos).
//  - Mientras no hay nada que decir (preparando, esperando o en pausa) suena un sonido casi mudo
//    en bucle, para que el sistema no duerma la página y los cascos sigan respondiendo.
//  - La lectura no tiene límite de tiempo. La pausa tampoco, salvo que se elija uno en Ajustes.

import { aWav, recortarSilencio, wavCasiMudo } from './audio.js';
import { anotar, vigilarParadas } from './informe.js';
import { bloqueDeUnidad } from './normalizar.js';

const ADELANTE = 80;                    // segundos de sonido que se preparan por delante
const ATRAS = 50;                       // segundos ya oídos que se conservan para retroceder
const GRACIA_DE_PARADA = 10 * 60 * 1000;  // tras una parada del temporizador de apagado, los cascos siguen respondiendo diez minutos
const SINTESIS_MAXIMA = 2;              // la voz se sintetiza como mucho al doble; lo demás lo acelera el reproductor
const FALLOS_SEGUIDOS = 4;              // frases seguidas que pueden fallar antes de parar la lectura

export class Reproductor {
  // alCambiar(estado): cambia el modo o el sitio.   alTerminar(): se acabó el texto.
  // alAvanzar(unidad): empieza a sonar otra frase.   alFinDeParte(parte): acaba un capítulo; si devuelve 'parar', se queda ahí.
  // alHacerBloque({ letras, segundos }): datos reales de la voz, para calcular el tiempo que falta.
  constructor({ audio, alCambiar = () => {}, alTerminar = () => {}, alAvanzar = () => {}, alFinDeParte = () => null, alHacerBloque = () => {} }) {
    this.audio = audio;
    this.alCambiar = alCambiar;
    this.alTerminar = alTerminar;
    this.alAvanzar = alAvanzar;
    this.alFinDeParte = alFinDeParte;
    this.alHacerBloque = alHacerBloque;
    this.unidadVista = -1;
    this.unidadPendiente = -1;
    this.fallosSeguidos = 0;
    this.modo = 'parado';      // parado | esperando | leyendo | pausado | dormido | fin
    this.clase = 'nada';       // qué hay puesto en el <audio>: nada | silencio | bloque
    this.fuente = null;
    this.plan = null;
    this.bloques = [];
    this.actual = 0;
    this.velocidad = 1;
    this.generacion = 0;   // cambia al empezar o detener una lectura
    this.tanda = 0;        // cambia cuando lo sintetizado deja de valer (otra lectura u otra velocidad)
    this.bombeando = false;
    this.posPendiente = 0;
    this.posPausa = null;
    this.temporizadorPausa = null;
    this.pausaViva = Infinity; // milisegundos que una pausa del usuario mantiene viva la página (Infinity: sin límite)
    this.pausaDe = null;       // quién puso la pausa en curso: 'usuario' | 'temporizador'
    this.pausaHasta = 0;       // hora a la que la pausa en curso suelta el sonido (Infinity: nunca)
    this.cortadoEn = null;     // qué se hacía cuando el sistema quitó el sonido: 'lectura' | 'pausa'
    this.atascos = 0;          // veces seguidas que el vigilante ha visto la lectura parada sin motivo
    this.empujones = { bloque: -1, n: 0 }; // intentos del vigilante de volver a arrancar un mismo bloque
    this.metaEnPausa = false;  // el título de la pantalla de bloqueo dice ahora mismo «En pausa»
    this.silencioBlob = wavCasiMudo();
    this.silencio = URL.createObjectURL(this.silencioBlob);
    this.usarDatos = false;    // plan B: si el teléfono no acepta el sonido por enlace interno, se le pasa incrustado
    this.ultimoAvance = -1e9;  // última vez que el sonido avanzó de verdad (reloj de la página)
    this.enArranque = null;    // promesa mientras el sonido arranca en frío
    this.ultimoPlay = -1e9;    // última vez que este programa pidió sonar (para distinguirlo de cuando lo hace el sistema)
    this.datos = this.datosNuevos();
    this.enlazarAudio();
    setInterval(() => this.vigilar(), 2000);
  }

  datosNuevos() {
    return {
      inicio: 0, primerSonido: 0, bloquesOidos: 0,
      visible: { ms: 0, seg: 0, n: 0 }, oculta: { ms: 0, seg: 0, n: 0 },
      huecos: 0, huecoMaximo: 0, esperas: 0, esperaTotal: 0,
      finAnterior: 0, esperaDesde: 0, salto: false,
    };
  }

  // ---------- Estado público ----------

  estado() {
    const b = this.bloques[this.actual];
    return {
      modo: this.modo,
      parte: b ? b.parte : 0,
      partes: this.plan ? this.plan.partes : 0,
      bloque: this.actual,
      bloques: this.bloques.length,
      velocidad: this.velocidad,
      etiqueta: this.fuente ? this.fuente.etiqueta : '',
      unidad: this.unidadActual(),
    };
  }

  // Unidad (frase) que cae en el segundo t de un bloque.
  unidadEn(i, t) {
    const b = this.bloques[i];
    if (!b) return 0;
    if (b.estado === 2 && b.cortes) {
      let n = 0;
      while (n + 1 < b.cortes.length && b.cortes[n + 1] <= t + 0.05) n++;
      return b.unidades[Math.min(b.unidades.length - 1, b.primera + n)];
    }
    return b.unidades[Math.min(b.unidades.length - 1, b.desdeIdx || 0)];
  }

  // Frase que está sonando (o en la que se quedó la pausa).
  unidadActual() {
    if (!this.bloques.length) return 0;
    if (this.unidadPendiente >= 0 && this.modo === 'esperando') return this.unidadPendiente;
    const p = this.posicionActual();
    return this.unidadEn(p.bloque, p.t);
  }

  avisarAvance() {
    if (!this.activo()) return;
    const u = this.unidadActual();
    if (u !== this.unidadVista) { this.unidadVista = u; this.alAvanzar(u); }
  }

  activo() {
    return this.modo !== 'parado' && this.modo !== 'fin';
  }

  avisar() {
    vigilarParadas(this.modo === 'leyendo' || this.modo === 'esperando' || this.modo === 'pausado');
    this.alCambiar(this.estado());
    this.avisarAvance();
  }

  // ---------- Arranque en frío ----------

  // La primera vez que suena algo, o tras un rato callado, el iPhone cambia su modo de audio: tarda unas
  // décimas, corta lo que el lector de pantalla iba a decir y le hace perder su sitio (visto con VoiceOver
  // en otra aplicación de Daniel). Quien quiera avisar de algo o devolver el foco justo después espera a
  // esta promesa: se cumple cuando el sonido avanza de verdad, con los milisegundos que ha tardado, o a
  // los tres segundos pase lo que pase. Hay que llamarlo justo antes de cada play().
  vigilarArranque() {
    const t0 = performance.now();
    if (this.enArranque || t0 - this.ultimoAvance < 1500) return;
    const a = this.audio;
    this.enArranque = new Promise((ok) => {
      let fuente = null;
      let desde = 0;
      const mirar = () => {
        const pasa = performance.now() - t0;
        // Avanza de verdad cuando el reloj del sonido se mueve con la misma fuente puesta.
        if (a.src !== fuente) { fuente = a.src; desde = a.currentTime; }
        const anda = !a.paused && a.currentTime > desde + 0.04;
        // Si entretanto se ha soltado el sonido (un error, una cancelación), ya no hay arranque que esperar.
        const suelto = this.clase === 'nada';
        if (!anda && !suelto && pasa <= 3000) { setTimeout(mirar, 40); return; }
        if (anda) this.ultimoAvance = performance.now();
        // Un respiro más: cuando el reloj ya anda, al iPhone aún le queda terminar el cambio de modo.
        setTimeout(() => {
          const ms = Math.round(performance.now() - t0);
          this.enArranque = null;
          anotar('audio', `arranque del sonido: ${ms} ms${anda ? '' : suelto ? ' (se soltó antes de sonar)' : ' (sin confirmar que suene)'}`);
          ok(ms);
        }, suelto ? 0 : pasa > 250 ? 350 : 60);
      };
      setTimeout(mirar, 40);
    });
  }

  // ---------- Sonido de fondo para mantener viva la página ----------

  // Hay que llamarlo dentro del toque del usuario: desbloquea el <audio> para todo lo demás.
  mantenerVivo() {
    const a = this.audio;
    if (this.clase === 'silencio' && !a.paused) return;
    this.clase = 'silencio';
    a.loop = true;
    a.src = this.silencio;
    a.defaultPlaybackRate = 1;
    a.playbackRate = 1;
    this.vigilarArranque();
    const p = this.pedirSonido();
    if (p && p.catch) p.catch((e) => { if (e.name !== 'AbortError') anotar('audio', 'no arranca el sonido de fondo: ' + e.name); });
  }

  // Todas las órdenes de sonar pasan por aquí: así se sabe cuáles son nuestras y cuáles del sistema.
  pedirSonido() {
    this.ultimoPlay = performance.now();
    return this.audio.play();
  }

  // Suelta el sonido de fondo cuando ya no hay nada que mantener despierto.
  soltarFondo() {
    if (this.activo()) return;
    try { this.audio.pause(); } catch (e) { /* nada */ }
    this.clase = 'nada';
  }

  // ---------- Empezar y parar ----------

  // fuente: { etiqueta, ganancia, sintetizar(texto, velocidad) -> { muestras, frecuencia, ms } }
  // desdeUnidad: frase exacta por la que empezar (manda sobre desdeBloque).
  empezar({ plan, fuente, desdeBloque = 0, desdeUnidad = -1 }) {
    this.liberarBloques();
    this.generacion++;
    this.tanda++;
    this.plan = plan;
    this.fuente = fuente;
    this.bloques = plan.bloques.map((b) => ({ parte: b.parte, unidades: b.unidades, letras: b.letras || 0, estado: 0, url: null, dur: 0, velocidad: 1, desdeIdx: 0, primera: 0, cortes: null }));
    this.actual = Math.max(0, Math.min(desdeBloque, this.bloques.length - 1));
    this.unidadVista = -1;
    this.unidadPendiente = -1;
    this.fallosSeguidos = 0;
    if (desdeUnidad >= 0 && this.bloques.length) {
      const sitio = bloqueDeUnidad(plan, desdeUnidad);
      this.actual = sitio.bloque;
      this.bloques[sitio.bloque].desdeIdx = sitio.idx;
    }
    this.posPendiente = 0;
    this.posPausa = null;
    this.pausaDe = null;
    this.cortadoEn = null;
    clearTimeout(this.temporizadorPausa);
    this.datos = this.datosNuevos();
    this.datos.inicio = performance.now();
    this.modo = 'esperando';
    this.datos.esperaDesde = performance.now();
    this.mantenerVivo();
    this.metadatos();
    this.avisar();
    this.bombear();
  }

  detener(motivo = 'detenido') {
    if (this.modo === 'parado') return;
    this.generacion++;
    this.tanda++;
    clearTimeout(this.temporizadorPausa);
    if (this.fuente) anotar('voz', `${motivo}. ${this.resumen()}`);
    this.modo = motivo === 'fin' ? 'fin' : 'parado';
    this.pausaDe = null;
    this.cortadoEn = null;
    this.fuente = null;
    try { this.audio.pause(); } catch (e) { /* nada */ }
    this.clase = 'nada';
    this.liberarBloques();
    if ('mediaSession' in navigator) { try { navigator.mediaSession.playbackState = 'none'; } catch (e) { /* nada */ } }
    this.avisar();
  }

  liberar(b) {
    if (b.url && b.url.startsWith('blob:')) URL.revokeObjectURL(b.url);
    b.url = null;
  }

  // Deja un bloque por hacer, empezando por la frase idx (0 = entero).
  reiniciarBloque(i, idx = 0) {
    const b = this.bloques[i];
    if (!b) return;
    if (b.estado === 1) this.tanda++; // lo que se estuviera sintetizando de él ya no vale
    this.liberar(b);
    b.estado = 0; b.dur = 0; b.cortes = null; b.primera = 0; b.desdeIdx = idx;
  }

  liberarBloques() {
    for (const b of this.bloques) this.liberar(b);
    this.bloques = [];
  }

  aEnlace(blob) {
    if (!this.usarDatos) return Promise.resolve(URL.createObjectURL(blob));
    return new Promise((ok, mal) => {
      const lector = new FileReader();
      lector.onload = () => ok(lector.result);
      lector.onerror = () => mal(lector.error || new Error('no se pudo preparar el sonido'));
      lector.readAsDataURL(blob);
    });
  }

  // ---------- Síntesis por delante ----------

  siguientePorHacer() {
    let delante = 0;
    for (let i = this.actual; i < this.bloques.length; i++) {
      const b = this.bloques[i];
      // Un bloque hecho a medias (se empezó a leer por su mitad) que vuelve a quedar por delante se rehace entero.
      if (i > this.actual && b.estado !== 1 && (b.primera > 0 || b.desdeIdx > 0)) this.reiniciarBloque(i, 0);
      if (b.estado === 0) return delante < ADELANTE ? i : -1;
      if (i > this.actual) delante += b.dur;
      if (delante >= ADELANTE) return -1;
    }
    return -1;
  }

  async bombear() {
    if (this.bombeando) return;
    this.bombeando = true;
    try {
      for (;;) {
        if (!this.fuente || this.modo === 'parado' || this.modo === 'fin' || this.modo === 'dormido') break;
        const i = this.siguientePorHacer();
        if (i < 0) break;
        const g = this.tanda;
        const b = this.bloques[i];
        b.estado = 1;
        try {
          await this.hacerBloque(i, b, g);
        } catch (e) {
          if (g !== this.tanda || (e && e.cancelado)) { if (b.estado === 1) b.estado = 0; continue; }
          b.estado = 0;
          anotar('error', `no se pudo preparar el bloque ${i}: ${e.message || e}`);
          if (this.fuente && this.fuente.alFallar) this.fuente.alFallar(e);
          this.detener('error');
          break;
        }
        if (g !== this.tanda) { if (b.estado === 1) b.estado = 0; continue; }
        if (this.modo === 'esperando' && i === this.actual) this.sonar(i, this.posPendiente);
      }
    } finally {
      this.bombeando = false;
    }
  }

  velocidadDeSintesis() {
    return Math.min(this.velocidad, SINTESIS_MAXIMA);
  }

  async hacerBloque(i, b, g) {
    const velocidad = this.velocidadDeSintesis();
    const desde = Math.min(b.desdeIdx || 0, b.unidades.length - 1);
    const cancelar = () => { const e = new Error('cancelado'); e.cancelado = true; return e; };
    const trozos = [];
    let frecuencia = 0;
    let total = 0;
    let letras = 0;
    let segundosDeVoz = 0;
    for (let n = desde; n < b.unidades.length; n++) {
      const unidad = this.plan.unidades[b.unidades[n]];
      let r = null;
      try {
        r = await this.fuente.sintetizar(unidad.texto, velocidad);
      } catch (e) {
        if (g !== this.tanda || (e && e.cancelado)) throw cancelar();
        // Una frase que la voz no sabe decir no puede parar el libro: se salta. Varias seguidas sí son una avería.
        this.fallosSeguidos++;
        anotar('error', `frase saltada (${this.fallosSeguidos}): ${(e && e.message) || e}`.slice(0, 220));
        if (this.fallosSeguidos >= FALLOS_SEGUIDOS) throw e;
      }
      if (g !== this.tanda) throw cancelar();
      let voz = new Float32Array(0);
      if (r && r.muestras && r.muestras.length) {
        this.fallosSeguidos = 0;
        frecuencia = r.frecuencia;
        voz = recortarSilencio(r.muestras, r.frecuencia);
        letras += unidad.texto.length;
        segundosDeVoz += voz.length / r.frecuencia;
        const cubo = document.hidden ? this.datos.oculta : this.datos.visible;
        cubo.ms += r.ms; cubo.seg += r.muestras.length / r.frecuencia; cubo.n++;
      }
      trozos.push({ voz, pausa: unidad.pausa / velocidad });
    }
    if (!frecuencia) frecuencia = 22050;
    const cortes = [];
    for (const t of trozos) {
      cortes.push(total / frecuencia);
      t.muestrasDePausa = Math.round(t.pausa * frecuencia);
      total += t.voz.length + t.muestrasDePausa;
    }
    const junto = new Float32Array(Math.max(total, Math.round(frecuencia * 0.15)));
    let pos = 0;
    for (const t of trozos) { junto.set(t.voz, pos); pos += t.voz.length + t.muestrasDePausa; }
    const w = aWav(junto, frecuencia, { ganancia: this.fuente.ganancia || 1 });
    const enlace = await this.aEnlace(w.blob);
    if (g !== this.tanda) { if (enlace.startsWith('blob:')) URL.revokeObjectURL(enlace); throw cancelar(); }
    b.url = enlace;
    b.dur = w.duracion;
    b.velocidad = velocidad;
    b.cortes = cortes;
    b.primera = desde;
    b.estado = 2;
    if (letras > 20) this.alHacerBloque({ letras, segundos: segundosDeVoz * velocidad, pausas: (w.duracion - segundosDeVoz) * velocidad });
  }

  limpiarAtras() {
    let atras = 0;
    for (let i = this.actual - 1; i >= 0; i--) {
      const b = this.bloques[i];
      if (b.estado !== 2) continue;
      if (atras >= ATRAS) { this.liberar(b); b.estado = 0; b.dur = 0; }
      else atras += b.dur;
    }
  }

  // ---------- Sonar ----------

  sonar(i, desde = 0) {
    if (i >= this.bloques.length) { this.terminar(); return; }
    const b = this.bloques[i];
    const cambiaParte = !this.bloques[this.actual] || this.bloques[this.actual].parte !== b.parte;
    this.actual = i;
    clearTimeout(this.temporizadorPausa);
    if (b.estado !== 2) {
      if (this.modo !== 'esperando' || !this.datos.esperaDesde) this.datos.esperaDesde = performance.now();
      this.modo = 'esperando';
      this.posPendiente = desde;
      this.mantenerVivo();
      if (cambiaParte || this.metaEnPausa) this.metadatos();
      this.avisar();
      this.bombear();
      return;
    }
    if (this.modo === 'esperando' && this.datos.esperaDesde && this.datos.primerSonido && !this.datos.salto) {
      const espera = performance.now() - this.datos.esperaDesde;
      if (espera > 400) {
        this.datos.esperas++; this.datos.esperaTotal += espera;
        anotar('audio', `espera de ${(espera / 1000).toFixed(1)} s antes del bloque ${i}: la voz no llegaba a tiempo`);
      }
    }
    this.datos.salto = false;
    this.datos.esperaDesde = 0;
    // Si se pidió una frase concreta de este bloque, se arranca justo en ella.
    if (this.unidadPendiente >= 0) {
      const idx = b.unidades.indexOf(this.unidadPendiente);
      this.unidadPendiente = -1;
      if (idx >= 0 && b.cortes && idx >= b.primera) desde = b.cortes[idx - b.primera] || 0;
    }
    const a = this.audio;
    const g = this.generacion;
    this.clase = 'bloque';
    this.modo = 'leyendo';
    this.posPendiente = 0;
    a.loop = false;
    a.src = b.url;
    const ritmo = this.velocidad / b.velocidad;
    a.defaultPlaybackRate = ritmo;
    a.playbackRate = ritmo;
    const tocar = () => {
      if (g !== this.generacion || this.actual !== i || this.modo !== 'leyendo') return;
      this.vigilarArranque();
      const p = this.pedirSonido();
      if (p && p.catch) p.catch((e) => this.falloAlSonar(e, i, g));
    };
    if (desde > 0.05) {
      const alCargar = () => {
        a.removeEventListener('loadedmetadata', alCargar);
        try { a.currentTime = Math.min(desde, Math.max(0, b.dur - 0.1)); } catch (e) { /* nada */ }
        tocar();
      };
      a.addEventListener('loadedmetadata', alCargar);
      a.load();
    } else {
      tocar();
    }
    if (cambiaParte || this.metaEnPausa) this.metadatos();
    if ('mediaSession' in navigator) { try { navigator.mediaSession.playbackState = 'playing'; } catch (e) { /* nada */ } }
    this.limpiarAtras();
    this.avisar();
    this.bombear();
  }

  falloAlSonar(e, i, g) {
    if (g !== this.generacion || e.name === 'AbortError') return;
    anotar('audio', `el bloque ${i} no arranca: ${e.name}${e.message ? ' (' + e.message + ')' : ''}`);
    if (e.name === 'NotAllowedError') {
      // El sistema exige un toque para volver a sonar.
      this.posPausa = { bloque: i, t: 0 };
      this.modo = 'dormido';
      this.avisar();
    }
  }

  terminar() {
    anotar('voz', 'fin del texto');
    this.detener('fin');
    this.alTerminar();
  }

  // ---------- Órdenes ----------

  posicionActual() {
    if (this.modo === 'leyendo') return { bloque: this.actual, t: this.audio.currentTime || 0 };
    if ((this.modo === 'pausado' || this.modo === 'dormido') && this.posPausa) return this.posPausa;
    return { bloque: this.actual, t: this.posPendiente || 0 };
  }

  // Pausa. La página sigue viva (suena el relleno casi mudo), así que los cascos y la pantalla de bloqueo
  // siguen respondiendo. quien: 'usuario' (dura lo que diga pausaViva; de fábrica, sin límite) o 'temporizador'
  // (parada del temporizador de apagado: sigue viva unos minutos, por si se quiere seguir, y luego se suelta).
  pausar(quien = 'usuario') {
    if (this.modo !== 'leyendo' && this.modo !== 'esperando') return;
    this.posPausa = this.posicionActual();
    this.ponerEnPausa(quien);
    anotar('voz', quien === 'temporizador' ? 'parada del temporizador: los cascos siguen respondiendo diez minutos' : 'pausa');
    this.avisar();
  }

  ponerEnPausa(quien) {
    this.modo = 'pausado';
    this.pausaDe = quien;
    this.cortadoEn = null;
    this.mantenerVivo();
    this.armarPausa(quien === 'temporizador' ? GRACIA_DE_PARADA : this.pausaViva);
    if ('mediaSession' in navigator) { try { navigator.mediaSession.playbackState = 'paused'; } catch (e) { /* nada */ } }
    this.metadatos();
  }

  // Deja la pausa viva ms milisegundos más (Infinity: sin límite). Pasado ese tiempo se suelta el sonido.
  armarPausa(ms) {
    clearTimeout(this.temporizadorPausa);
    this.temporizadorPausa = null;
    this.pausaHasta = ms === Infinity ? Infinity : Date.now() + ms;
    if (ms === Infinity) return;
    // Se mira la hora de verdad cada poco: con la pantalla apagada un temporizador largo puede retrasarse.
    const mirar = () => {
      if (this.modo !== 'pausado') return;
      const falta = this.pausaHasta - Date.now();
      if (falta > 300) { this.temporizadorPausa = setTimeout(mirar, Math.min(falta, 30000)); return; }
      this.dormir(this.pausaDe === 'temporizador' ? 'diez minutos tras el temporizador' : 'tiempo de pausa elegido en Ajustes');
    };
    this.temporizadorPausa = setTimeout(mirar, Math.min(Math.max(0, ms), 30000));
  }

  // Cambia cuánto dura viva la pausa del usuario (ajuste). Si hay una pausa suya en curso, cuenta desde ahora.
  ponerPausaViva(ms) {
    this.pausaViva = ms > 0 ? ms : Infinity;
    if (this.modo === 'pausado' && this.pausaDe === 'usuario') this.armarPausa(this.pausaViva);
  }

  // El temporizador de apagado se cumple con la lectura ya en pausa: esa pausa deja de ser indefinida.
  acortarPausa() {
    if (this.modo !== 'pausado') return;
    this.pausaDe = 'temporizador';
    if (this.pausaHasta - Date.now() > GRACIA_DE_PARADA) this.armarPausa(GRACIA_DE_PARADA);
  }

  // Pausa de verdad: se suelta el sonido y el sistema puede dormir la página.
  dormir(motivo) {
    if (this.modo !== 'pausado') return;
    clearTimeout(this.temporizadorPausa);
    this.modo = 'dormido';
    this.cortadoEn = null;
    try { this.audio.pause(); } catch (e) { /* nada */ }
    anotar('voz', 'se suelta el sonido de fondo (' + motivo + ')');
    this.avisar();
  }

  continuar() {
    if (this.modo !== 'pausado' && this.modo !== 'dormido') return;
    clearTimeout(this.temporizadorPausa);
    this.pausaDe = null;
    this.cortadoEn = null;
    const p = this.posPausa || { bloque: this.actual, t: 0 };
    this.posPausa = null;
    this.modo = 'esperando';
    this.datos.esperaDesde = 0;
    this.datos.salto = true;
    this.datos.finAnterior = 0;
    anotar('voz', 'continuar');
    this.sonar(p.bloque, Math.max(0, p.t - 0.8));
  }

  alternar() {
    if (this.modo === 'leyendo' || this.modo === 'esperando') this.pausar();
    else if (this.modo === 'pausado' || this.modo === 'dormido') this.continuar();
  }

  irA(bloque, t) {
    if (this.modo === 'pausado' || this.modo === 'dormido') {
      this.posPausa = { bloque, t };
      this.actual = bloque;
      this.metadatos();
      this.avisar();
      this.bombear();
      return;
    }
    this.datos.salto = true;
    this.datos.finAnterior = 0;
    this.sonar(bloque, t);
  }

  // Salta a una frase concreta (un capítulo, un marcador, un resultado de la búsqueda).
  irAUnidad(u) {
    if (!this.activo()) return;
    const { bloque: i, idx } = bloqueDeUnidad(this.plan, u);
    const b = this.bloques[i];
    if (b.estado === 2 && b.primera <= idx) {
      this.unidadPendiente = -1;
      this.irA(i, b.cortes[idx - b.primera] || 0);
      return;
    }
    this.reiniciarBloque(i, idx);
    if (this.modo === 'pausado' || this.modo === 'dormido') { this.irA(i, 0); return; }
    this.unidadPendiente = b.unidades[idx];
    this.irA(i, 0);
  }

  // Salta segundos hacia delante (positivo) o hacia atrás (negativo).
  saltar(segundos) {
    if (!this.activo()) return;
    let { bloque: i, t } = this.posicionActual();
    t += segundos;
    // Hacia atrás desde un bloque empezado por la mitad: se rehace entero y se vuelve a su principio.
    if (t < 0 && this.bloques[i] && (this.bloques[i].primera > 0 || this.bloques[i].desdeIdx > 0)) {
      this.reiniciarBloque(i, 0);
      this.unidadPendiente = -1;
      this.irA(i, 0);
      return;
    }
    while (t < 0 && i > 0) {
      const anterior = this.bloques[i - 1];
      i--;
      if (anterior.estado !== 2) { t = 0; break; }
      t += anterior.dur;
    }
    if (t < 0) t = 0;
    while (this.bloques[i].estado === 2 && t >= this.bloques[i].dur) {
      if (i + 1 >= this.bloques.length) { t = Math.max(0, this.bloques[i].dur - 0.2); break; }
      t -= this.bloques[i].dur;
      i++;
    }
    // Si el bloque de destino aún no está preparado, hacia atrás se empieza por su principio;
    // hacia delante se guarda lo que faltaba por avanzar y se aplica cuando esté listo.
    if (this.bloques[i].estado !== 2 && segundos < 0) t = 0;
    this.irA(i, t);
  }

  primerBloqueDeParte(parte) {
    if (this.plan && this.plan.inicioDeParte && this.plan.inicioDeParte[parte] != null) return this.plan.inicioDeParte[parte];
    return this.bloques.findIndex((b) => b.parte === parte);
  }

  // Parte siguiente (+1) o anterior (-1). «Anterior» vuelve primero al principio de la parte actual.
  irAParte(delta) {
    if (!this.activo()) return;
    const pos = this.posicionActual();
    const parte = this.bloques[pos.bloque].parte;
    let destino = parte + delta;
    if (delta < 0) {
      const inicio = this.primerBloqueDeParte(parte);
      const dentro = pos.bloque > inicio + 1 || (pos.bloque === inicio + 1 && pos.t > 3);
      if (dentro) destino = parte;
    }
    destino = Math.max(0, Math.min(this.plan.partes - 1, destino));
    this.irAParteExacta(destino);
  }

  irAParteExacta(parte) {
    if (!this.activo()) return;
    const i = this.primerBloqueDeParte(Math.max(0, Math.min(this.plan.partes - 1, parte)));
    if (this.bloques[i].primera > 0 || this.bloques[i].desdeIdx > 0) this.reiniciarBloque(i, 0);
    this.unidadPendiente = -1;
    this.irA(i, 0);
  }

  ponerVelocidad(v) {
    if (v === this.velocidad) return;
    this.velocidad = v;
    // Lo que ya suena se ajusta al momento; lo preparado más allá del bloque siguiente se rehace
    // si hace falta sintetizarlo a otra velocidad.
    const nueva = this.velocidadDeSintesis();
    this.tanda++;
    this.bloques.forEach((b, i) => {
      if (i > this.actual + 1 && b.estado === 2 && b.velocidad !== nueva) { this.liberar(b); b.estado = 0; b.dur = 0; b.cortes = null; }
      else if (b.estado === 1) b.estado = 0;
    });
    if (this.modo === 'leyendo' && this.clase === 'bloque') {
      const b = this.bloques[this.actual];
      const ritmo = v / b.velocidad;
      this.audio.defaultPlaybackRate = ritmo;
      this.audio.playbackRate = ritmo;
    }
    this.avisar();
    this.bombear();
  }

  // ---------- Sucesos del <audio> ----------

  enlazarAudio() {
    const a = this.audio;
    a.addEventListener('ended', () => {
      if (this.clase !== 'bloque' || this.modo !== 'leyendo') return;
      this.alAcabarBloque();
    });
    a.addEventListener('timeupdate', () => {
      if (!a.paused && a.currentTime > 0.03) this.ultimoAvance = performance.now();
      if (this.clase === 'bloque' && this.modo === 'leyendo') this.avisarAvance();
    });
    a.addEventListener('playing', () => {
      if (this.clase !== 'bloque') return;
      const ahora = performance.now();
      if (!this.datos.primerSonido) {
        this.datos.primerSonido = ahora;
        anotar('voz', `primer sonido a los ${((ahora - this.datos.inicio) / 1000).toFixed(1)} s de pedir la voz`);
      } else if (this.datos.finAnterior) {
        const hueco = ahora - this.datos.finAnterior;
        if (hueco > this.datos.huecoMaximo) this.datos.huecoMaximo = hueco;
        if (hueco > 1200) { this.datos.huecos++; anotar('audio', `hueco de ${(hueco / 1000).toFixed(1)} s entre bloques (antes del ${this.actual})`); }
      }
      this.datos.finAnterior = 0;
    });
    a.addEventListener('pause', () => {
      // ¿Lo ha parado el sistema (llamada, otra aplicación, Siri) sin que lo pidamos?
      const g = this.generacion;
      const modo = this.modo;
      if (modo !== 'leyendo' && modo !== 'esperando' && modo !== 'pausado') return;
      setTimeout(() => {
        if (g !== this.generacion || this.modo !== modo || !a.paused || a.ended) return;
        if (modo === 'leyendo' && this.clase === 'bloque' && a.duration && a.currentTime >= a.duration - 0.15) return;
        anotar('audio', `el sistema ha parado el sonido (estábamos en «${modo}»)`);
        if (modo !== 'pausado') this.posPausa = this.posicionActual();
        clearTimeout(this.temporizadorPausa);
        // Se recuerda qué se hacía: si el sistema devuelve el sonido, una pausa sigue siendo una pausa.
        this.cortadoEn = modo === 'pausado' ? 'pausa' : 'lectura';
        this.modo = 'dormido';
        this.avisar();
      }, 350);
    });
    a.addEventListener('play', () => {
      // El sistema ha vuelto a arrancar el sonido por su cuenta (por ejemplo, tras una llamada).
      // Si lo acabamos de pedir nosotros, no es el sistema.
      if (this.modo !== 'dormido' || performance.now() - this.ultimoPlay < 800) return;
      const estaba = this.cortadoEn;
      this.cortadoEn = null;
      if (estaba === 'pausa' && this.clase === 'silencio') {
        // El usuario la había dejado en pausa y el sistema cortó el sonido de fondo (una llamada, un dictado,
        // una alarma). Al devolverlo sigue en pausa: no se pone a leer sola.
        anotar('audio', 'el sistema ha devuelto el sonido de fondo: sigue en pausa');
        this.modo = 'pausado';
        this.armarPausa(Math.max(0, this.pausaHasta - Date.now()));
        this.avisar();
        return;
      }
      anotar('audio', 'el sistema ha reanudado el sonido');
      if (this.clase === 'bloque' && this.posPausa && this.posPausa.bloque === this.actual) { this.posPausa = null; this.pausaDe = null; this.modo = 'leyendo'; this.avisar(); this.bombear(); }
      else this.continuar();
    });
    a.addEventListener('error', () => {
      const e = a.error;
      anotar('audio', `error del reproductor (${e ? e.code : '?'}) con «${this.clase}»`);
      if (this.usarDatos || this.clase === 'nada') return;
      // Plan B: pasar el sonido incrustado en vez de por enlace interno, y rehacer lo preparado.
      this.usarDatos = true;
      anotar('audio', 'se cambia a la forma alternativa de pasar el sonido al reproductor');
      this.tanda++;
      for (const b of this.bloques) { if (b.estado === 2) this.liberar(b); b.estado = 0; b.dur = 0; }
      const estaba = this.clase;
      this.clase = 'nada';
      this.aEnlace(this.silencioBlob).then((enlace) => {
        this.silencio = enlace;
        if (!this.activo()) return;
        if (this.modo === 'leyendo') { this.modo = 'esperando'; this.posPendiente = 0; this.datos.salto = true; }
        if (this.modo !== 'dormido') this.mantenerVivo();
        void estaba;
        this.avisar();
        this.bombear();
      }, () => {});
    });
    a.addEventListener('stalled', () => { if (this.clase === 'bloque') anotar('audio', 'el sonido se ha atascado'); });
  }

  // El bloque que sonaba ha llegado a su final: se pasa al siguiente.
  alAcabarBloque() {
    this.atascos = 0;
    this.datos.bloquesOidos++;
    this.datos.finAnterior = performance.now();
    this.datos.esperaDesde = 0;
    const este = this.bloques[this.actual];
    const sig = this.bloques[this.actual + 1];
    if (sig && este && sig.parte !== este.parte && this.alFinDeParte(este.parte) === 'parar') {
      // Se queda en pausa al principio del capítulo siguiente (temporizador «al acabar el capítulo»).
      this.actual += 1;
      this.posPausa = { bloque: this.actual, t: 0 };
      this.ponerEnPausa('temporizador');
      anotar('voz', 'parada al acabar el capítulo: los cascos siguen respondiendo diez minutos');
      this.avisar();
      return;
    }
    this.sonar(this.actual + 1, 0);
  }

  // Vigilante de la lectura. Con la pantalla apagada nadie ve si la lectura se ha quedado muda: si el sonido
  // lleva unos segundos parado sin que nadie lo haya pedido ni el sistema lo haya avisado, se le da un empujón.
  vigilar() {
    const a = this.audio;
    if (this.modo !== 'leyendo' || this.clase !== 'bloque' || this.enArranque || !(a.ended || a.paused)) { this.atascos = 0; return; }
    if (++this.atascos < 2) return;
    this.atascos = 0;
    if (a.ended) {
      // Llegó al final y no se pasó al bloque siguiente (el aviso del navegador se ha perdido).
      anotar('audio', `el bloque ${this.actual} acabó sin avisar: se sigue con el siguiente`);
      this.alAcabarBloque();
      return;
    }
    // Parado a medias sin aviso: se vuelve a pedir que suene desde donde iba. Si tras tres intentos sigue sin
    // sonar, es que el sistema no deja (una llamada, por ejemplo): se da por parada, para seguir con Continuar.
    if (this.empujones.bloque !== this.actual) this.empujones = { bloque: this.actual, n: 0 };
    if (++this.empujones.n > 3) {
      anotar('audio', `el bloque ${this.actual} no vuelve a sonar: la lectura queda parada`);
      this.posPausa = this.posicionActual();
      this.cortadoEn = 'lectura';
      this.modo = 'dormido';
      this.avisar();
      return;
    }
    anotar('audio', `el bloque ${this.actual} estaba parado sin motivo: se vuelve a arrancar`);
    this.sonar(this.actual, a.currentTime || 0);
  }

  // ---------- Pantalla de bloqueo y cascos ----------

  // En pausa el título lo dice («En pausa. Capítulo 3»): mientras suena el relleno casi mudo, el iPhone cree que
  // seguimos sonando y su pantalla de bloqueo no lo distingue de otra manera.
  metadatos() {
    if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined' || !this.fuente) return;
    const b = this.bloques[this.actual];
    const titulos = this.plan.titulos || [];
    const enPausa = this.modo === 'pausado' || this.modo === 'dormido';
    this.metaEnPausa = enPausa;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: (enPausa ? 'En pausa. ' : '') + ((b && titulos[b.parte]) || this.plan.titulo || 'Lector'),
        artist: this.plan.titulo || this.fuente.etiqueta,
        album: this.plan.autor || 'Lector',
        artwork: [
          { src: 'iconos/icono-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'iconos/icono-512.png', sizes: '512x512', type: 'image/png' },
        ],
      });
    } catch (e) { /* nada */ }
  }

  resumen() {
    const d = this.datos;
    const factor = (c) => (c.seg ? (c.seg / (c.ms / 1000)).toFixed(1) + ' veces más rápido que el tiempo real (' + c.n + ' frases)' : 'sin datos');
    return [
      `bloques oídos: ${d.bloquesOidos}`,
      `síntesis con la página a la vista: ${factor(d.visible)}`,
      `síntesis con la página oculta: ${factor(d.oculta)}`,
      `huecos de más de 1,2 s: ${d.huecos}; el mayor entre bloques: ${(d.huecoMaximo / 1000).toFixed(2)} s`,
      `esperas por falta de voz: ${d.esperas} (${(d.esperaTotal / 1000).toFixed(1)} s en total)`,
    ].join('; ');
  }
}
