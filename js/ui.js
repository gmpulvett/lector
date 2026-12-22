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

export const parrafo = (texto, clase = null, id = null) => el('p', { class: clase, id, text: texto });
export const titulo2 = (texto, id = null) => el('h2', { id, tabindex: '-1', text: texto });

// Botón con texto a la vista. detalle: segunda línea, más pequeña (forma parte del nombre del botón).
// Entre las dos va un punto que no se ve: así el lector de pantalla hace una pausa entre el nombre y el detalle
// («El faro de los libros. Aurelia Montenegro…») en vez de decirlo todo seguido.
export function boton(texto, alPulsar, { clase = '', id = null, detalle = '' } = {}) {
  const b = el('button', { type: 'button', class: clase || null, id });
  b.append(el('span', { class: 'nombre', text: texto }), el('span', { class: 'pausa' }), el('span', { class: 'sub', text: detalle ? ' ' + detalle : '' }));
  ponerPausa(b);
  if (alPulsar) b.addEventListener('click', alPulsar);
  return b;
}

function ponerPausa(b) {
  const nombre = b.querySelector('.nombre');
  const pausa = b.querySelector('.pausa');
  const sub = b.querySelector('.sub');
  if (!nombre || !pausa || !sub) return;
  ponerTexto(pausa, sub.textContent.trim() && !/[.!?…:;]$/.test(nombre.textContent.trim()) ? '.' : '');
}

export function ponerTexto(elemento, texto) {
  if (elemento && elemento.textContent !== texto) elemento.textContent = texto;
}

// Cambian el nombre o la segunda línea de un botón hecho con boton().
export function renombrar(b, texto) { if (b) { ponerTexto(b.querySelector('.nombre'), texto); ponerPausa(b); } }
export function detallar(b, detalle) { if (b) { ponerTexto(b.querySelector('.sub'), detalle ? ' ' + detalle : ''); ponerPausa(b); } }

// Lista desplegable con su nombre. opciones: [[valor, texto]]. alCambiar(valor en texto).
export function campoLista(nombre, opciones, valor, alCambiar, { id = null } = {}) {
  const s = el('select', { id, 'aria-label': nombre });
  for (const [v, t] of opciones) s.append(el('option', { value: String(v), text: t }));
  s.value = String(valor);
  s.addEventListener('change', () => alCambiar(s.value));
  const caja = el('div', { class: 'campo' }, el('span', { class: 'etiqueta', 'aria-hidden': 'true', text: nombre }), s);
  caja.lista = s;
  return caja;
}

// Casilla para escribir, con su nombre a la vista.
export function campoTexto(nombre, valor, { id, tipo = 'text', tecla = 'done', mayusculas = 'sentences' } = {}) {
  const i = el('input', { id, type: tipo, autocomplete: 'off', autocapitalize: mayusculas, autocorrect: 'off', spellcheck: 'false', enterkeyhint: tecla });
  i.value = valor || '';
  const caja = el('div', { class: 'campo' }, el('label', { class: 'etiqueta', for: id, text: nombre }), i);
  caja.casilla = i;
  return caja;
}

// ---------- Avisos hablados ----------

let turnoDecir = 0;
let vueltaDecir = 0;
let relojLimpiar = null;
let esperaDeSonido = () => null;   // la pone la aplicación: promesa mientras el sonido arranca
export const ultimosAvisos = [];   // para las pruebas

export function conectarAvisos({ mientrasArranca }) {
  esperaDeSonido = mientrasArranca;
}

// Mensaje corto que el lector de pantalla dice solo. Se usa poco, para no pisar la lectura del libro.
// Cada aviso entra como un párrafo nuevo (así se dice aunque repita el texto anterior) y, en Android,
// como pronto 200 ms después del toque, porque TalkBack aún está atendiendo la pulsación.
// Si el sonido está arrancando se espera a que termine: en el iPhone, lo que el lector de pantalla
// dice durante ese cambio de modo se corta o se pierde. Una vez dicho, el aviso se quita, para que
// no vuelva a aparecer al recorrer la pantalla. espera: milisegundos antes de decirlo.
export function decir(texto, { espera = 0 } = {}) {
  const zona = $('aviso');
  if (!zona || !texto) return;
  const mio = ++turnoDecir;
  ultimosAvisos.push(texto);
  if (ultimosAvisos.length > 80) ultimosAvisos.shift();
  const poner = () => {
    if (mio !== turnoDecir) return;
    clearTimeout(relojLimpiar);
    if (zona.firstChild) zona.replaceChildren();
    setTimeout(() => {
      if (mio !== turnoDecir) return;
      zona.replaceChildren(el('p', { text: texto + (++vueltaDecir % 2 ? '\u200B' : '') }));
      relojLimpiar = setTimeout(() => { if (mio === turnoDecir) zona.replaceChildren(); }, 4000 + texto.length * 90);
    }, Math.max(ES_ANDROID ? 200 : 80, espera));
  };
  const arranque = esperaDeSonido();
  if (arranque) arranque.then(poner); else poner();
}

// Aviso que acompaña a un cambio de pantalla: se dice un poco después, cuando el lector de pantalla
// ya ha empezado a leer el sitio al que ha ido, para que no lo pise.
export const decirLuego = (texto) => decir(texto, { espera: 650 });

// ---------- Foco ----------

const ENFOCABLES = 'button:not([disabled]), a[href], select:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), [tabindex="0"]';

export function primerEnfocable(raiz) {
  for (const e of raiz.querySelectorAll(ENFOCABLES)) {
    if (e.closest('[hidden]')) continue;
    return e;
  }
  return null;
}

let ultimoDestino = null;
export const ultimoEnfocado = () => (ultimoDestino && ultimoDestino.isConnected ? ultimoDestino : null);

// Lleva el lector de pantalla a un elemento. Se hace cuando la pantalla ya está pintada y, si el foco
// se ha quedado en ninguna parte (el lector de pantalla a veces tarda en enterarse del cambio), se repite una vez.
export function enfocar(elemento, { desplazar = true } = {}) {
  if (!elemento) return;
  ultimoDestino = elemento;
  const poner = () => {
    if (!elemento.isConnected || ultimoDestino !== elemento) return;
    try { elemento.focus({ preventScroll: !desplazar }); } catch (e) { elemento.focus(); }
  };
  requestAnimationFrame(poner);
  setTimeout(() => {
    const a = document.activeElement;
    if (!a || a === document.body) poner();
  }, 350);
}

// ---------- Textos ----------

export function megas(bytes) {
  const m = bytes / 1e6;
  if (m < 0.95) return 'menos de 1 mega';
  if (m >= 9.95) return `${Math.round(m)} megas`;
  const t = m.toFixed(1).replace(/\.0$/, '').replace('.', ',');
  return t === '1' ? '1 mega' : `${t} megas`;
}

export function porCiento(fraccion) {
  return `${Math.round(Math.max(0, Math.min(1, fraccion)) * 100)} por ciento`;
}

export function cuantos(n, uno, varios) {
  return n === 1 ? `1 ${uno}` : `${n} ${varios}`;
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

// Copia un texto al portapapeles. Devuelve si se pudo.
export async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); return true; } catch (e) { /* se intenta de otra forma */ }
  const t = el('textarea', { readonly: true, 'aria-hidden': 'true', tabindex: '-1' });
  t.value = texto;
  t.style.position = 'fixed';
  t.style.opacity = '0';
  const antes = document.activeElement;
  document.body.append(t);
  t.select();
  let bien = false;
  try { bien = document.execCommand('copy'); } catch (e) { bien = false; }
  t.remove();
  if (antes && antes.focus) { try { antes.focus({ preventScroll: true }); } catch (e) { /* nada */ } }
  return bien;
}
