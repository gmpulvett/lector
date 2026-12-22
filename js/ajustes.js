// Ajustes de la aplicación. Son pocos y pequeños: se guardan en el almacén sencillo del navegador.

const CLAVE = 'lector-ajustes-v1';

const DE_FABRICA = {
  voz: '',              // identificador de la voz elegida (vale para todos los libros)
  velocidad: 1,
  salto: 15,            // segundos de «atrás» y «adelante»
  letra: 0,             // tamaño de letra: 0 normal, 1 grande, 2 muy grande
  orden: 'recientes',   // orden de la biblioteca: recientes | titulo
  pronunciaciones: [],  // [{ de: 'como está escrito', a: 'como debe sonar' }]
  ritmos: {},           // segundos por letra de cada voz, medidos al leer (para el tiempo restante)
};

function cargar() {
  let guardado = {};
  try { guardado = JSON.parse(localStorage.getItem(CLAVE) || '{}') || {}; } catch (e) { guardado = {}; }
  const a = Object.assign({}, DE_FABRICA, guardado);
  if (!Array.isArray(a.pronunciaciones)) a.pronunciaciones = [];
  if (!a.ritmos || typeof a.ritmos !== 'object') a.ritmos = {};
  if (!(a.velocidad >= 0.5 && a.velocidad <= 4)) a.velocidad = 1;
  if (![5, 10, 15, 30, 60].includes(a.salto)) a.salto = 15;
  return a;
}

export const ajustes = cargar();

export function guardarAjustes() {
  try { localStorage.setItem(CLAVE, JSON.stringify(ajustes)); return true; } catch (e) { return false; }
}

export const VELOCIDADES = [0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.8, 2, 2.25, 2.5, 3];
export const SALTOS = [5, 10, 15, 30, 60];

export function nombreDeVelocidad(v) {
  if (v === 1) return 'Normal';
  return (v < 1 ? 'Más lenta, ' : 'Más rápida, ') + String(v).replace('.', ',');
}
