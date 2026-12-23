// Muestras grabadas de cada voz (muestras/ID.mp3, hechas con el mismo motor: herramientas/muestras.mjs).
// Sirven para oír cualquier voz al instante, esté o no descargada, sin esperar a que cargue el motor.
import { VOCES } from './catalogo.js';
import { sesionDeAudio } from './plataforma.js';
import { anotar } from './informe.js';

const ruta = (id) => `muestras/${id}.mp3`;
const listas = new Map();   // id de la voz -> dirección interna del sonido ya traído
let preparando = null;
let audio = null;
let sonando = null;         // id de la voz cuya muestra suena
let alAcabar = null;

// Trae todas las muestras a memoria (son pequeñas y están guardadas en el teléfono con la aplicación).
export function prepararMuestras() {
  if (!preparando) {
    preparando = Promise.all(VOCES.map(async (v) => {
      try {
        const r = await fetch(ruta(v.id));
        if (!r.ok) throw new Error('respuesta ' + r.status);
        const datos = await r.arrayBuffer();
        listas.set(v.id, URL.createObjectURL(new Blob([datos], { type: 'audio/mpeg' })));
      } catch (e) { anotar('audio', `muestra de ${v.id} sin traer: ${(e && e.message) || e}`); }
    })).then(() => { if (listas.size < VOCES.length) preparando = null; });
  }
  return preparando;
}

function terminar() {
  const f = alAcabar;
  sonando = null;
  alAcabar = null;
  if (f) { try { f(); } catch (e) { /* nada */ } }
}

// Hace sonar la muestra de una voz. Dentro del toque. alTerminar se llama cuando acaba o se corta.
export function sonarMuestra(v, alTerminar = null) {
  if (!audio) {
    audio = new Audio();
    audio.preload = 'auto';
    audio.addEventListener('ended', terminar);
    audio.addEventListener('error', () => { if (sonando) { anotar('audio', 'la muestra de ' + sonando + ' no suena'); terminar(); } });
  }
  if (sonando) { try { audio.pause(); } catch (e) { /* nada */ } terminar(); }
  sesionDeAudio();
  sonando = v.id;
  alAcabar = alTerminar;
  audio.src = listas.get(v.id) || ruta(v.id);
  const p = audio.play();
  if (p && p.catch) p.catch((e) => { if (e.name !== 'AbortError' && sonando === v.id) { anotar('audio', 'la muestra no arranca: ' + e.name); terminar(); } });
  if (!listas.has(v.id)) prepararMuestras();
}

export function callarMuestras() {
  if (!sonando) return;
  try { audio.pause(); } catch (e) { /* nada */ }
  terminar();
}

export const muestraSonando = () => sonando;
