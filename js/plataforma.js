// En qué aparato estamos y lo que hay que hacer distinto en cada uno.
import { anotar } from './informe.js';

// iPhone y iPad (el iPad se presenta como un Mac con pantalla táctil).
export const ES_APPLE = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const ES_ANDROID = /Android/i.test(navigator.userAgent);
if (ES_ANDROID) document.documentElement.classList.add('android');
if (ES_APPLE) document.documentElement.classList.add('apple');

export function desdeElIcono() {
  return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
}

let sesionPuesta = false;

// Le dice al sistema que esto es un reproductor (suena con el teléfono en silencio y con la pantalla bloqueada).
// Se fija una sola vez y justo antes del primer sonido, dentro del toque: hacerlo antes, o repetirlo,
// corta al lector de pantalla (aprendido en «Ajedrez en vivo»).
export function sesionDeAudio() {
  if (sesionPuesta) return;
  sesionPuesta = true;
  if (!navigator.audioSession) return;
  try { navigator.audioSession.type = 'playback'; } catch (e) { /* nada */ }
  anotar('sistema', 'sesión de audio: ' + navigator.audioSession.type);
}
