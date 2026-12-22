// Prueba de voces: pantalla, descargas, mando e informe.

import { VOCES, GRUPOS, VELOCIDADES, PASOS_SUPERTONIC } from './catalogo.js';
import { PARTES_EJEMPLO, TITULO_EJEMPLO } from './texto-ejemplo.js';
import { planificar } from './normalizar.js';
import { MotorDeVoz } from './motor.js';
import { Reproductor } from './reproductor.js';
import { LectorTelefono, vocesDelTelefono, describirVoz } from './voz-telefono.js';
import { descargarModelo, modeloCompleto } from './descargas.js';
import { clavesGuardadas, borrarTodasLasVoces, espacio } from './almacen.js';
import { anotar, guardarYa, lineasDelRegistro } from './informe.js';

const VERSION = 1;
const $ = (id) => document.getElementById(id);
const megas = (bytes) => Math.round(bytes / 1e6);
// iPhone y iPad (el iPad se presenta como un Mac con pantalla táctil).
const ES_APPLE = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const ES_ANDROID = /Android/i.test(navigator.userAgent);
if (ES_ANDROID) document.documentElement.classList.add('android');

// ---------- Texto que se lee ----------

const plan = planificar(PARTES_EJEMPLO);
plan.partes = PARTES_EJEMPLO.length;
plan.titulos = PARTES_EJEMPLO.map((p) => p.titulo);
plan.titulo = TITULO_EJEMPLO;

// ---------- Estado ----------

let modelos = null;            // voces/modelos.json
const completos = new Set();   // modelos ya guardados en el teléfono
const enDescarga = new Map();  // modelo -> porcentaje
let vozActiva = null;          // id de la voz elegida
let preparando = false;
let turno = 0;
let cancelar = null;
let bajandoTodas = false;
let ultimaParte = 0;
let modoAnterior = 'parado';
let vocesTel = [];
let etiquetaDescarga = '';
let sesionPuesta = false;
let turnoDecir = 0;
let vueltaDecir = 0;
const botones = new Map();
const botonesTel = new Map();

const motor = new MotorDeVoz({ registrar: anotar });
const reproductor = new Reproductor({ audio: $('audio'), alCambiar: pintar, alTerminar: () => decir('Fin de la prueba con esta voz.') });
const telefono = new LectorTelefono({
  alCambiar: pintar,
  alTerminar: () => decir('Fin de la prueba con esta voz.'),
  mantenerVivo: () => reproductor.mantenerVivo(),
  soltar: () => reproductor.soltarFondo(),
});

function lector() {
  return telefono.activo() ? telefono : reproductor;
}

// ---------- Avisos ----------

// Mensaje corto que el lector de pantalla dice solo. Se usa poco, para no pisar la lectura.
// Queda escrito a la vista en «estado» y se dice por la zona de avisos, igual que en Ajedrez en vivo:
// cada aviso entra como un párrafo nuevo (así se dice aunque el texto sea el mismo de antes) y, en
// Android, como pronto 200 ms después del toque, porque TalkBack aún está atendiendo la pulsación.
// Si el sonido está arrancando se espera a que termine: en el iPhone, lo que el lector de pantalla
// dice durante ese cambio de modo se corta o se pierde.
function decir(texto) {
  const zona = $('aviso');
  const mio = ++turnoDecir;
  ponerTexto($('estado'), texto);
  const poner = () => {
    if (mio !== turnoDecir) return;
    if (zona.firstChild) zona.replaceChildren();
    setTimeout(() => {
      if (mio !== turnoDecir) return;
      const p = document.createElement('p');
      p.textContent = texto + (++vueltaDecir % 2 ? '\u200B' : '');
      zona.replaceChildren(p);
    }, ES_ANDROID ? 200 : 80);
  };
  if (reproductor.enArranque) reproductor.enArranque.then(poner);
  else poner();
}

function ponerTexto(el, texto) {
  if (el.textContent !== texto) el.textContent = texto;
}

// ---------- Arranque del sonido en iPhone ----------
// Aprendido en «Ajedrez en vivo» con el iPhone de Daniel: al arrancar el sonido el sistema cambia de modo
// de audio; VoiceOver repite a veces el toque al no ver respuesta y deja su cursor fuera del botón («web»).

// La sesión de audio se fija una sola vez y justo antes del primer sonido, dentro del toque.
function sesionDeAudio() {
  if (sesionPuesta) return;
  sesionPuesta = true;
  if (!navigator.audioSession) return;
  try { navigator.audioSession.type = 'playback'; } catch (e) { /* nada */ }
  anotar('sistema', 'sesión de audio: ' + navigator.audioSession.type);
}

// Toque que llega mientras el sonido arranca: no se atiende.
function toqueDeSobra(que) {
  if (!ES_APPLE || !reproductor.enArranque) return false;
  anotar('toque', `no atendido (${que}): el sonido estaba arrancando`);
  return true;
}

// Cuando el sonido ha terminado de arrancar, el lector de pantalla vuelve al botón pulsado,
// si sigue en él o se ha quedado sin sitio.
function trasArranque(boton) {
  const arranque = reproductor.enArranque;
  if (!arranque || !ES_APPLE || !boton) return;
  arranque.then(() => {
    if (!boton.isConnected) return;
    const a = document.activeElement;
    if (a && a !== document.body && a !== boton) return;
    boton.blur();
    boton.focus({ preventScroll: true });
    anotar('toque', 'lector de pantalla devuelto al botón tras arrancar el sonido');
  });
}

function legible(e) {
  const t = (e && e.message) || String(e);
  if (/Failed to fetch|NetworkError|Load failed|network/i.test(t)) return 'no hay conexión o se ha cortado';
  if (/QuotaExceeded|quota/i.test(t) || (e && e.name === 'QuotaExceededError')) return 'no queda sitio en el teléfono';
  return t;
}

// ---------- Pantalla ----------

function estadoDeVoz(v) {
  const leyendo = vozActiva === v.id;
  if (leyendo && preparando && !enDescarga.has(v.modelo)) return ['preparando', 'Preparando.'];
  if (leyendo && reproductor.activo()) {
    const m = reproductor.modo;
    return ['leyendo', m === 'pausado' || m === 'dormido' ? 'En pausa.' : 'Leyendo ahora.'];
  }
  if (enDescarga.has(v.modelo)) return ['descargando', 'Descargando.'];
  if (completos.has(v.modelo)) return ['lista', 'Descargada.'];
  const m = modelos && modelos[v.modelo];
  if (!m) return ['falta', ''];
  return ['falta', v.grupo === 'supertonic' ? 'Sin descargar.' : `Sin descargar, ${megas(m.bytes)} megas.`];
}

function pintarVoces() {
  for (const v of VOCES) {
    const b = botones.get(v.id);
    if (!b) continue;
    const [estado, texto] = estadoDeVoz(v);
    if (b.dataset.estado !== estado) b.dataset.estado = estado;
    if (b.sub.textContent !== texto) b.sub.textContent = texto;
    // El avance de la descarga se ve en el propio botón, sin cambiarle el texto (el porcentaje va en el detalle).
    const avance = estado === 'descargando' ? enDescarga.get(v.modelo) + '%' : '';
    if (b.style.getPropertyValue('--avance') !== avance) {
      if (avance) b.style.setProperty('--avance', avance); else b.style.removeProperty('--avance');
    }
  }
  for (const [uri, b] of botonesTel) {
    const leyendo = vozActiva === 'tel:' + uri && telefono.activo();
    const estado = leyendo ? 'leyendo' : 'lista';
    const texto = leyendo ? (telefono.modo === 'pausado' ? 'En pausa.' : 'Leyendo ahora.') : 'Voz del teléfono.';
    if (b.dataset.estado !== estado) b.dataset.estado = estado;
    if (b.sub.textContent !== texto) b.sub.textContent = texto;
  }
  const faltan = modelos ? Object.keys(modelos).filter((id) => !completos.has(id)) : [];
  const bt = $('b-todas');
  if (bajandoTodas) bt.textContent = 'Cancelar la descarga de todas las voces';
  else if (!modelos) bt.textContent = '';
  else if (!faltan.length) bt.textContent = 'Todas las voces están descargadas';
  else bt.textContent = `Descargar todas las voces que faltan, ${megas(faltan.reduce((s, id) => s + modelos[id].bytes, 0))} megas. Mejor con wifi`;
  bt.hidden = !modelos;
}

function pintar() {
  const l = lector();
  const e = l.estado();
  if (l.activo()) ultimaParte = e.parte;
  ponerTexto($('b-pausa'), e.modo === 'pausado' || e.modo === 'dormido' ? 'Continuar' : 'Pausa');
  let detalle;
  if (l.activo()) detalle = `${plan.titulos[e.parte]}, de ${plan.partes}. Voz: ${e.etiqueta}.`;
  else if (enDescarga.size) detalle = `Descargando ${etiquetaDescarga}: ${[...enDescarga.values()][0]} por ciento.`;
  else detalle = `La voz que elijas empezará por: ${plan.titulos[ultimaParte].toLowerCase()}.`;
  ponerTexto($('detalle'), detalle);
  if (e.modo !== modoAnterior) {
    if (e.modo === 'pausado') decir('En pausa.');
    else if (e.modo === 'dormido') decir('En pausa. Para seguir, toca Continuar.');
    modoAnterior = e.modo;
  }
  pintarVoces();
}

function crearBoton(nombre) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'voz';
  const n = document.createElement('span');
  n.textContent = nombre + '. ';
  const sub = document.createElement('span');
  sub.className = 'sub';
  b.append(n, sub);
  b.sub = sub;
  return b;
}

function montarVoces() {
  const zona = $('grupos');
  for (const g of GRUPOS) {
    const h = document.createElement('h3');
    h.textContent = g.titulo;
    const p = document.createElement('p');
    p.className = 'detalle';
    p.textContent = g.nota;
    zona.append(h, p);
    for (const v of VOCES.filter((x) => x.grupo === g.id)) {
      const b = crearBoton(v.nombre);
      b.addEventListener('click', () => { if (!toqueDeSobra('voz')) elegirVoz(v); });
      botones.set(v.id, b);
      zona.append(b);
    }
  }
  const sel = $('velocidad');
  for (const v of VELOCIDADES) {
    const o = document.createElement('option');
    o.value = String(v);
    o.textContent = v === 1 ? 'Normal' : (v < 1 ? 'Más lenta, ' : 'Más rápida, ') + String(v).replace('.', ',');
    sel.append(o);
  }
  let guardada = 1;
  try { guardada = Number(localStorage.getItem('lector-velocidad')) || 1; } catch (e) { /* nada */ }
  if (!VELOCIDADES.includes(guardada)) guardada = 1;
  sel.value = String(guardada);
  reproductor.ponerVelocidad(guardada);
  telefono.velocidad = guardada;
}

// ---------- Elegir voz ----------

function pararLecturas(motivo) {
  telefono.detener(motivo);
  reproductor.detener(motivo);
}

async function descargar(idModelo, etiqueta, prefijo = '') {
  const modelo = modelos[idModelo];
  if (navigator.onLine === false) throw new Error('Failed to fetch: sin conexión');
  cancelar = new AbortController();
  const senal = cancelar.signal;
  let dicho = 0;
  let pintado = -10;
  enDescarga.set(idModelo, 0);
  etiquetaDescarga = etiqueta;
  pintar();
  decir(`${prefijo}Descargando ${etiqueta}, ${megas(modelo.bytes)} megas.`);
  anotar('descarga', `empieza ${idModelo} (${megas(modelo.bytes)} megas)`);
  const t0 = performance.now();
  try {
    await descargarModelo(idModelo, modelo, {
      senal,
      alProgreso: (hechos, total) => {
        const pc = Math.min(99, Math.floor((100 * hechos) / total));
        enDescarga.set(idModelo, pc);
        if (pc >= pintado + 5) { pintado = pc; pintar(); }
        const cuarto = Math.floor(pc / 25);
        if (cuarto > dicho) { dicho = cuarto; decir(`${etiqueta}: ${cuarto * 25} por ciento.`); }
      },
    });
    completos.add(idModelo);
    anotar('descarga', `${idModelo} guardada en ${((performance.now() - t0) / 1000).toFixed(0)} s`);
  } finally {
    enDescarga.delete(idModelo);
    pintar();
  }
}

// Devuelve la función que sintetiza con una voz. Con Supertonic vigila si el teléfono llega a tiempo
// real y, si no llega, baja los pasos de cálculo (algo menos de fidelidad, bastante más rápido).
function sintetizadorPara(v) {
  const esSupertonic = v.grupo === 'supertonic';
  let nivel = 0;
  const ultimas = [];
  return async (texto, velocidad) => {
    const r = await motor.sintetizar(texto, { sid: v.sid, velocidad, pasos: PASOS_SUPERTONIC[nivel] });
    if (esSupertonic && texto.length > 40) {
      ultimas.push((r.muestras.length / r.frecuencia) / (r.ms / 1000));
      if (ultimas.length > 3) ultimas.shift();
      const media = ultimas.reduce((a, b) => a + b, 0) / ultimas.length;
      if (ultimas.length === 3 && media < 1.25 && nivel < PASOS_SUPERTONIC.length - 1) {
        nivel++;
        ultimas.length = 0;
        anotar('voz', `el teléfono va justo (${media.toFixed(2)} veces el tiempo real): Supertonic baja a ${PASOS_SUPERTONIC[nivel]} pasos`);
      }
    }
    return r;
  };
}

async function elegirVoz(v) {
  if (!modelos) { decir('Todavía se está cargando la lista de voces. Prueba en unos segundos.'); return; }
  const miTurno = ++turno;
  const parte = ultimaParte;
  if (cancelar) cancelar.abort();
  bajandoTodas = false;
  pararLecturas('cambio de voz');
  sesionDeAudio();
  reproductor.mantenerVivo(); // dentro del toque: deja el sonido desbloqueado para lo que venga
  trasArranque(botones.get(v.id));
  vozActiva = v.id;
  preparando = true;
  anotar('voz', `elegida «${v.nombre}»`);
  pintar();
  try {
    if (!completos.has(v.modelo)) {
      await descargar(v.modelo, v.nombre);
      if (miTurno !== turno) return;
    }
    decir(`Preparando ${v.nombre}.`);
    const info = await motor.usar(v.modelo, modelos[v.modelo]);
    if (miTurno !== turno) return;
    anotar('voz', `motor listo en ${(info.msTotal / 1000).toFixed(1)} s (leer ${info.msLeer} ms, crear ${info.msCrear} ms); memoria del motor ${megas(info.memoria)} megas`);
    preparando = false;
    reproductor.empezar({
      plan,
      desdeBloque: Math.max(0, plan.bloques.findIndex((b) => b.parte === parte)),
      fuente: {
        etiqueta: v.nombre,
        ganancia: v.ganancia || 1,
        sintetizar: sintetizadorPara(v),
        alFallar: (e) => decir('La voz se ha parado: ' + legible(e)),
      },
    });
  } catch (e) {
    if (miTurno !== turno) return;
    preparando = false;
    vozActiva = null;
    reproductor.detener('error');
    if (e && e.name === 'AbortError') return;
    anotar('error', `con «${v.nombre}»: ${(e && e.message) || e}`);
    decir(`No se ha podido usar ${v.nombre}: ${legible(e)}.`);
    pintar();
  }
}

function elegirVozTelefono(v) {
  ++turno;
  const parte = ultimaParte;
  if (cancelar) cancelar.abort();
  bajandoTodas = false;
  pararLecturas('cambio de voz');
  sesionDeAudio();
  reproductor.mantenerVivo();
  trasArranque(botonesTel.get(v.voiceURI));
  preparando = false;
  vozActiva = 'tel:' + v.voiceURI;
  telefono.empezar({ plan, voz: v, desdeParte: parte });
  pintar();
}

async function descargarTodas() {
  if (bajandoTodas) {
    bajandoTodas = false;
    if (cancelar) cancelar.abort();
    decir('Descarga cancelada. Lo ya descargado se conserva.');
    pintarVoces();
    return;
  }
  const faltan = Object.keys(modelos).filter((id) => !completos.has(id));
  if (!faltan.length) { decir('Todas las voces están descargadas.'); return; }
  bajandoTodas = true;
  const miTurno = ++turno;
  if (!lector().activo()) { sesionDeAudio(); reproductor.mantenerVivo(); } // para que siga aunque se bloquee la pantalla
  pintarVoces();
  try {
    for (let i = 0; i < faltan.length; i++) {
      if (!bajandoTodas || miTurno !== turno) return;
      await descargar(faltan[i], modelos[faltan[i]].nombre, `${i + 1} de ${faltan.length}. `);
    }
    decir('Todas las voces están descargadas.');
  } catch (e) {
    if (e && e.name === 'AbortError') return;
    anotar('error', 'descarga de todas: ' + ((e && e.message) || e));
    decir(`La descarga se ha parado: ${legible(e)}. Lo ya descargado se conserva.`);
  } finally {
    if (miTurno === turno) {
      bajandoTodas = false;
      if (!lector().activo() && !preparando) reproductor.soltarFondo();
    }
    pintarVoces();
  }
}

// ---------- Mando ----------

function sinLectura() {
  if (lector().activo() || preparando) return false;
  decir('No hay ninguna voz leyendo. Elige una de las listas.');
  return true;
}

function orden(nombre, detalle) {
  const l = lector();
  switch (nombre) {
    case 'alternar': if (!sinLectura()) l.alternar(); break;
    case 'continuar': l.continuar(); break;
    case 'pausar': l.pausar(); break;
    case 'atras': if (!sinLectura()) l.saltar(-(detalle || 15)); break;
    case 'adelante': if (!sinLectura()) l.saltar(detalle || 15); break;
    case 'parte-anterior':
    case 'parte-siguiente': {
      const delta = nombre === 'parte-siguiente' ? 1 : -1;
      if (l.activo()) l.irAParte(delta);
      else {
        ultimaParte = Math.max(0, Math.min(plan.partes - 1, ultimaParte + delta));
        decir(plan.titulos[ultimaParte] + '.');
        pintar();
      }
      break;
    }
    case 'detener':
      ++turno;
      if (cancelar) cancelar.abort();
      preparando = false;
      vozActiva = null;
      pararLecturas('detenido a mano');
      reproductor.soltarFondo();
      decir('Lectura detenida.');
      pintar();
      break;
    default:
  }
}

// Botones de los cascos y de la pantalla de bloqueo.
function prepararCascos() {
  if (!('mediaSession' in navigator)) { anotar('sistema', 'este navegador no ofrece mando de cascos (mediaSession)'); return; }
  const acciones = {
    play: () => orden('continuar'),
    // Durante la pausa corta el teléfono cree que seguimos sonando y manda «pausa»: significa «sigue».
    pause: () => { const m = lector().modo; if (m === 'pausado' || m === 'dormido') orden('continuar'); else orden('pausar'); },
    previoustrack: () => orden('parte-anterior'),
    nexttrack: () => orden('parte-siguiente'),
    seekbackward: (d) => orden('atras', d && d.seekOffset),
    seekforward: (d) => orden('adelante', d && d.seekOffset),
    stop: () => orden('detener'),
  };
  const puestas = [];
  for (const [nombre, hacer] of Object.entries(acciones)) {
    try {
      navigator.mediaSession.setActionHandler(nombre, (d) => {
        anotar('boton', `cascos o pantalla de bloqueo: ${nombre}${d && d.seekOffset ? ' ' + d.seekOffset : ''} (estábamos en «${lector().modo}»)`);
        hacer(d);
      });
      puestas.push(nombre);
    } catch (e) { /* acción no admitida */ }
  }
  anotar('sistema', 'acciones de cascos admitidas: ' + puestas.join(', '));
}

// ---------- Voces del teléfono ----------

async function montarVocesTelefono() {
  const todas = await vocesDelTelefono();
  const vistas = new Set();
  vocesTel = todas.filter((v) => { const k = v.name + '|' + v.lang; if (vistas.has(k)) return false; vistas.add(k); return true; })
    .sort((a, b) => (a.lang + a.name).localeCompare(b.lang + b.name));
  anotar('telefono', `voces en español que ofrece el teléfono: ${vocesTel.length}` + (vocesTel.length ? ': ' + vocesTel.map((v) => `${v.name} [${v.lang}${v.localService ? '' : ', en línea'}]`).join('; ') : ''));
  const zona = $('voces-telefono');
  zona.textContent = '';
  botonesTel.clear();
  if (!vocesTel.length) {
    $('nota-telefono').textContent = 'Este teléfono no deja usar ninguna voz propia en español desde una aplicación web.';
    return;
  }
  $('nota-telefono').textContent = 'Las que trae el teléfono. No se descargan y sirven para comparar. Puede que el sistema las corte con la pantalla bloqueada: eso es parte de la prueba.';
  for (const v of vocesTel) {
    const b = crearBoton(describirVoz(v));
    b.addEventListener('click', () => { if (!toqueDeSobra('voz del teléfono')) elegirVozTelefono(v); });
    botonesTel.set(v.voiceURI, b);
    zona.append(b);
  }
  pintarVoces();
}

// ---------- Informe ----------

function desdeElIcono() {
  return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
}

async function estadoSinConexion() {
  if (!('serviceWorker' in navigator)) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg || !reg.active) return { lista: false };
  return new Promise((ok) => {
    const canal = new MessageChannel();
    const plazo = setTimeout(() => ok({ lista: false }), 2500);
    canal.port1.onmessage = (ev) => { clearTimeout(plazo); ok(ev.data || { lista: false }); };
    reg.active.postMessage({ tipo: 'estado' }, [canal.port2]);
  });
}

async function construirInforme() {
  guardarYa();
  const e = await espacio();
  const sw = await estadoSinConexion().catch(() => null);
  let permanente = null;
  try { permanente = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null; } catch (err) { /* nada */ }
  const c = [];
  c.push('INFORME DE LA PRUEBA DE VOCES');
  c.push(`Versión ${VERSION}. ${new Date().toLocaleString('es-ES')}`);
  c.push(`Aparato: ${navigator.userAgent}`);
  c.push(`Abierta desde: ${desdeElIcono() ? 'el icono de la pantalla de inicio' : 'el navegador'}`);
  c.push(`Pantalla: ${screen.width} por ${screen.height}. Núcleos: ${navigator.hardwareConcurrency || '?'}. Conexión ahora: ${navigator.onLine ? 'sí' : 'no'}`);
  if (e) c.push(`Almacén: ${megas(e.usado)} megas usados de ${megas(e.cupo)}. Permanente: ${permanente === null ? 'no se sabe' : permanente ? 'sí' : 'no'}`);
  c.push(`Guardada para usarla sin internet: ${sw && sw.lista ? 'sí' : 'no'}${sw && sw.version ? ' (' + sw.version + ', ' + sw.archivos + ' archivos)' : ''}`);
  c.push(`Voces descargadas: ${completos.size ? [...completos].join(', ') : 'ninguna'}`);
  c.push(`Voces del teléfono en español: ${vocesTel.length ? vocesTel.map((v) => `${v.name} [${v.lang}]`).join('; ') : 'ninguna'}`);
  c.push(`Mando de cascos: ${'mediaSession' in navigator ? 'sí' : 'no'}. Sesión de audio: ${navigator.audioSession ? navigator.audioSession.type : 'no disponible'}`);
  if (reproductor.activo()) c.push(`Ahora mismo: ${reproductor.fuente ? reproductor.fuente.etiqueta : ''}, «${reproductor.modo}». ${reproductor.resumen()}`);
  c.push('');
  c.push('REGISTRO');
  c.push(...lineasDelRegistro());
  return c.join('\n');
}

async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); return true; } catch (e) { /* se intenta de otra forma */ }
  const t = document.createElement('textarea');
  t.value = texto;
  t.setAttribute('readonly', '');
  t.style.position = 'fixed';
  t.style.opacity = '0';
  document.body.append(t);
  t.select();
  let bien = false;
  try { bien = document.execCommand('copy'); } catch (e) { bien = false; }
  t.remove();
  return bien;
}

async function compartirInforme() {
  const texto = await construirInforme();
  if (navigator.share) {
    try { await navigator.share({ title: 'Informe de la prueba de voces', text: texto }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  decir((await copiar(texto)) ? 'Informe copiado. Pégalo en el chat.' : 'No se ha podido copiar el informe.');
}

async function copiarInforme() {
  decir((await copiar(await construirInforme())) ? 'Informe copiado. Pégalo en el chat.' : 'No se ha podido copiar el informe.');
}

async function borrarVoces() {
  if (!window.confirm('¿Borrar del teléfono todas las voces descargadas?')) return;
  orden('detener');
  motor.cerrar();
  try {
    await borrarTodasLasVoces();
    completos.clear();
    anotar('descarga', 'voces borradas a mano');
    decir('Voces borradas.');
  } catch (e) {
    decir('No se han podido borrar: ' + legible(e));
  }
  pintarVoces();
}

// ---------- Arranque ----------

async function comprobarGuardado() {
  const sw = await estadoSinConexion().catch(() => null);
  $('guardada').textContent = sw && sw.lista
    ? 'La aplicación ya está guardada en el teléfono: se puede abrir sin internet.'
    : 'La aplicación todavía se está guardando en el teléfono para poder abrirla sin internet.';
  return !!(sw && sw.lista);
}

async function arrancar() {
  anotar('sistema', `PÁGINA ABIERTA. Versión ${VERSION}, desde ${desdeElIcono() ? 'el icono' : 'el navegador'}, ${navigator.onLine ? 'con' : 'sin'} conexión`);
  montarVoces();
  $('version').textContent = `Versión ${VERSION} de la prueba.`;
  $('b-pausa').addEventListener('click', () => {
    if (toqueDeSobra('pausa')) return;
    orden('alternar');
    trasArranque($('b-pausa'));
  });
  $('b-atras').addEventListener('click', () => orden('atras'));
  $('b-adelante').addEventListener('click', () => orden('adelante'));
  $('b-parte-ant').addEventListener('click', () => orden('parte-anterior'));
  $('b-parte-sig').addEventListener('click', () => orden('parte-siguiente'));
  $('b-detener').addEventListener('click', () => orden('detener'));
  $('b-todas').addEventListener('click', descargarTodas);
  $('b-compartir').addEventListener('click', compartirInforme);
  $('b-copiar').addEventListener('click', copiarInforme);
  $('b-borrar').addEventListener('click', borrarVoces);
  $('velocidad').addEventListener('change', (ev) => {
    const v = Number(ev.target.value) || 1;
    try { localStorage.setItem('lector-velocidad', String(v)); } catch (e) { /* nada */ }
    reproductor.ponerVelocidad(v);
    telefono.ponerVelocidad(v);
    anotar('voz', 'velocidad ' + v);
  });
  prepararCascos();
  pintar();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').then(
      () => { comprobarGuardado().then((ya) => { if (!ya) setTimeout(comprobarGuardado, 8000); }); setTimeout(comprobarGuardado, 30000); },
      (e) => { anotar('error', 'no se pudo registrar el servicio sin conexión: ' + e.message); },
    );
  }

  try {
    modelos = await (await fetch('voces/modelos.json')).json();
    const claves = await clavesGuardadas();
    for (const [id, m] of Object.entries(modelos)) if (await modeloCompleto(m, claves)) completos.add(id);
    anotar('sistema', `voces ya descargadas: ${completos.size ? [...completos].join(', ') : 'ninguna'}`);
  } catch (e) {
    anotar('error', 'no se pudo leer la lista de voces: ' + ((e && e.message) || e));
    decir('No se ha podido cargar la lista de voces. Comprueba la conexión y vuelve a abrir la página.');
  }
  pintar();
  montarVocesTelefono();
}

arrancar();

// Para las pruebas automáticas.
window.__lector = { plan, motor, reproductor, telefono, orden, construirInforme, get modelos() { return modelos; }, completos };
