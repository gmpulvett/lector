// Registro de lo que pasa durante la prueba, para poder enviarlo como informe.
// Se guarda en el teléfono a cada paso: si el sistema cierra la página con la pantalla
// bloqueada, al volver a abrirla el registro sigue ahí y se ve dónde se cortó.

const CLAVE = 'lector-informe-v1';
const MAXIMO = 450;

let lineas = [];
let pendiente = null;

try {
  const guardado = JSON.parse(localStorage.getItem(CLAVE) || '[]');
  if (Array.isArray(guardado)) lineas = guardado.slice(-MAXIMO);
} catch (e) { lineas = []; }

function hora(d = new Date()) {
  const p = (n, l = 2) => String(n).padStart(l, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

function volcar() {
  pendiente = null;
  try { localStorage.setItem(CLAVE, JSON.stringify(lineas)); } catch (e) { /* sin sitio: se queda en memoria */ }
}

// tipo: palabra corta (audio, boton, voz, descarga, error...). texto: lo ocurrido.
export function anotar(tipo, texto) {
  const estado = typeof document !== 'undefined' && document.hidden ? 'oculta' : 'visible';
  lineas.push(`${hora()} ${estado} ${tipo}: ${texto}`);
  if (lineas.length > MAXIMO) lineas = lineas.slice(-MAXIMO);
  if (!pendiente) pendiente = setTimeout(volcar, 400);
}

export function guardarYa() {
  if (pendiente) clearTimeout(pendiente);
  volcar();
}

export function borrarRegistro() {
  lineas = [];
  guardarYa();
}

export function lineasDelRegistro() {
  return lineas.slice();
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    anotar('pantalla', document.hidden ? 'la página deja de verse (bloqueo o cambio de aplicación)' : 'la página vuelve a verse');
    guardarYa();
  });
  window.addEventListener('pagehide', (e) => { anotar('pantalla', 'pagehide' + (e.persisted ? ' (en reserva)' : '')); guardarYa(); });
  window.addEventListener('pageshow', (e) => { if (e.persisted) anotar('pantalla', 'pageshow desde la reserva'); });
  document.addEventListener('freeze', () => { anotar('pantalla', 'el sistema congela la página'); guardarYa(); });
  document.addEventListener('resume', () => anotar('pantalla', 'el sistema reanuda la página'));
  window.addEventListener('online', () => anotar('red', 'con conexión'));
  window.addEventListener('offline', () => anotar('red', 'sin conexión'));
  window.addEventListener('error', (e) => anotar('error', `${e.message || 'fallo'} (${(e.filename || '').split('/').pop()}:${e.lineno || 0})`));
  window.addEventListener('unhandledrejection', (e) => anotar('error', 'promesa: ' + ((e.reason && (e.reason.message || e.reason.name)) || e.reason)));
}

// Latido: detecta ratos en los que el sistema ha tenido parado el programa.
let ultimoLatido = Date.now();
let latidoActivo = false;
setInterval(() => {
  const ahora = Date.now();
  const hueco = ahora - ultimoLatido;
  if (latidoActivo && hueco > 6500) anotar('reloj', `el programa estuvo parado ${(hueco / 1000).toFixed(1)} s`);
  ultimoLatido = ahora;
}, 2000);

export function vigilarParadas(activo) {
  latidoActivo = activo;
  ultimoLatido = Date.now();
}
