// Piezas de pantalla comunes: crear elementos, avisar al lector de pantalla y llevar el foco.
import { ES_ANDROID } from './plataforma.js';

export const $ = (id) => document.getElementById(id);

// el('button', { class: 'x', type: 'button', onclick: f }, 'Texto', otroElemento)
export function el(etiqueta, atributos, ...hijos) {
  const e = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(atributos || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (v === true) e.setAttribute(k, '');
    else e.setAttribute(k, String(v));
  }
  for (const h of hijos.flat()) {
    if (h === null || h === undefined || h === false) continue;
    e.append(h.nodeType ? h : document.createTextNode(String(h)));
  }
  return e;
}

// Botón con texto a la vista. detalle: segunda línea, más pequeña (forma parte del nombre del botón).
export function boton(texto, alPulsar, { clase = '', id = null, detalle = '' } = {}) {
  const b = el('button', { type: 'button', class: clase || null, id });
  b.append(el('span', { class: 'nombre', text: texto }));
  if (detalle) b.append(el('span', { class: 'sub', text: ' ' + detalle }));
  if (alPulsar) b.addEventListener('click', alPulsar);
  return b;
}

export function ponerTexto(elemento, texto) {
  if (elemento && elemento.textContent !== texto) elemento.textContent = texto;
}

// ---------- Avisos hablados ----------

let turnoDecir = 0;
let vueltaDecir = 0;
let esperaDeSonido = () => null;   // la pone la aplicación: promesa mientras el sonido arranca

export function conectarAvisos({ mientrasArranca }) {
  esperaDeSonido = mientrasArranca;
}

// Mensaje corto que el lector de pantalla dice solo. Se usa poco, para no pisar la lectura del libro.
// Cada aviso entra como un párrafo nuevo (así se dice aunque repita el texto anterior) y, en Android,
// como pronto 200 ms después del toque, porque TalkBack aún está atendiendo la pulsación.
// Si el sonido está arrancando se espera a que termine: en el iPhone, lo que el lector de pantalla
// dice durante ese cambio de modo se corta o se pierde.
export function decir(texto) {
  const zona = $('aviso');
  if (!zona) return;
  const mio = ++turnoDecir;
  const poner = () => {
    if (mio !== turnoDecir) return;
    if (zona.firstChild) zona.replaceChildren();
    setTimeout(() => {
      if (mio !== turnoDecir) return;
      zona.replaceChildren(el('p', { text: texto + (++vueltaDecir % 2 ? '\u200B' : '') }));
    }, ES_ANDROID ? 200 : 80);
  };
  const espera = esperaDeSonido();
  if (espera) espera.then(poner); else poner();
}

// ---------- Foco ----------

const ENFOCABLES = 'button:not([disabled]):not([hidden]), a[href], select:not([disabled]), input:not([disabled]):not([type="hidden"]):not([hidden]), textarea:not([disabled]), [tabindex="0"]';

export function primerEnfocable(raiz) {
  for (const e of raiz.querySelectorAll(ENFOCABLES)) {
    if (e.closest('[hidden]')) continue;
    return e;
  }
  return null;
}

// Lleva el lector de pantalla a un elemento. Se hace en el siguiente cuadro, cuando la pantalla ya está pintada.
export function enfocar(elemento, { desplazar = true } = {}) {
  if (!elemento) return;
  requestAnimationFrame(() => {
    if (!elemento.isConnected) return;
    try { elemento.focus({ preventScroll: !desplazar }); } catch (e) { elemento.focus(); }
  });
}

// ---------- Textos ----------

export function megas(bytes) {
  const m = bytes / 1e6;
  if (m < 0.95) return 'menos de 1 mega';
  return m < 10 ? `${m.toFixed(1).replace('.', ',')} megas` : `${Math.round(m)} megas`;
}

export function porCiento(fraccion) {
  return `${Math.round(Math.max(0, Math.min(1, fraccion)) * 100)} por ciento`;
}

export function haceCuanto(ms) {
  const d = Date.now() - ms;
  const min = Math.round(d / 60000);
  if (min < 2) return 'ahora mismo';
  if (min < 60) return `hace ${min} minutos`;
  const h = Math.round(min / 60);
  if (h < 24) return h === 1 ? 'hace 1 hora' : `hace ${h} horas`;
  const dias = Math.round(h / 24);
  if (dias === 1) return 'ayer';
  if (dias < 31) return `hace ${dias} días`;
  const meses = Math.round(dias / 30);
  return meses <= 1 ? 'hace un mes' : `hace ${meses} meses`;
}
