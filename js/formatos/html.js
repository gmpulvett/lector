// Libros en HTML. También lo usan los EPUB, que por dentro son páginas HTML.
import { descodificar } from './texto.js';

const FUERA = new Set(['script', 'style', 'noscript', 'template', 'svg', 'math', 'head', 'iframe', 'object', 'embed', 'video', 'audio',
  'canvas', 'form', 'button', 'select', 'textarea', 'input', 'img', 'picture', 'map', 'rt', 'rp', 'del', 'title', 'link', 'meta', 'nav']);
const BLOQUES = new Set(['p', 'div', 'section', 'article', 'main', 'body', 'html', 'blockquote', 'pre', 'ul', 'ol', 'li', 'dl', 'dt', 'dd',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'figure', 'figcaption', 'header', 'footer', 'aside', 'address', 'hgroup', 'center', 'details',
  'summary', 'fieldset', 'hr', 'caption']);
const NIVEL = { h1: 1, h2: 2, h3: 3, h4: 4, h5: 5, h6: 6 };

const tipoEpub = (el) => (el.getAttribute('epub:type') || el.getAttributeNS('http://www.idpf.org/2007/ops', 'type') || '') + ' ' + (el.getAttribute('role') || '');

// Recorre un documento ya analizado y devuelve sus bloques: { t, n, ids }.
// web: es una página suelta de internet (se dejan fuera pie y laterales).
export function bloquesDeDocumento(raiz, { web = false } = {}) {
  const bloques = [];
  let texto = '';
  let ids = [];
  let saltos = 0;

  const cerrar = (nivel = 0) => {
    const t = texto.replace(/[ \t]*\n[ \t]*/g, '\n').replace(/[ \t]{2,}/g, ' ').trim();
    texto = '';
    saltos = 0;
    if (!t) return;
    bloques.push({ t, n: nivel, ids });
    ids = [];
  };

  function recorrer(nodo, enPre) {
    if (nodo.nodeType === 3) {
      let v = nodo.nodeValue;
      if (!enPre) v = v.replace(/\s+/g, ' ');
      if (v === ' ' && (!texto || /\s$/.test(texto))) return;
      if (v) { texto += v; if (v.trim()) saltos = 0; }
      return;
    }
    if (nodo.nodeType !== 1) return;
    const el = nodo;
    const nombre = el.localName.toLowerCase();
    if (FUERA.has(nombre)) return;
    if (el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true') return;
    const estilo = el.getAttribute('style') || '';
    if (/display\s*:\s*none|visibility\s*:\s*hidden/i.test(estilo)) return;
    const tipo = tipoEpub(el);
    if (/pagebreak|footnote|endnote|rearnote|noteref|doc-noteref|doc-footnote|doc-endnote/.test(tipo)) return;
    if (web && (nombre === 'footer' || nombre === 'aside')) return;
    const esTitulo = !!NIVEL[nombre] || /(^|\s)heading(\s|$)/.test(el.getAttribute('role') || '');
    const bloque = BLOQUES.has(nombre) || esTitulo || nombre === 'tr';
    // Lo que venía escrito se cierra antes de apuntar la marca de este elemento: la marca es de lo que sigue.
    if (bloque) cerrar();
    const id = el.getAttribute('id') || (nombre === 'a' ? el.getAttribute('name') : null);
    if (id) ids.push(id);

    if (nombre === 'br') {
      saltos++;
      if (saltos >= 2) cerrar(); else if (texto) texto += '\n';
      return;
    }
    if (nombre === 'sup' || nombre === 'sub') {
      // Llamadas de nota («1», «[3]», «*»): no se leen.
      const c = (el.textContent || '').trim();
      if (/^[\[(]?(?:\d{1,4}|[*†‡§]+|[a-z])[\])]?$/i.test(c)) return;
    }
    if (esTitulo) {
      for (const h of el.childNodes) recorrer(h, false);
      texto = texto.replace(/\s*\n\s*/g, ' ');
      const porAria = Number(el.getAttribute('aria-level')) || 2;
      cerrar(NIVEL[nombre] || Math.min(6, Math.max(1, porAria)));
      return;
    }
    if (nombre === 'tr') {
      const celdas = [];
      for (const c of el.children) {
        const n = c.localName.toLowerCase();
        if (n !== 'td' && n !== 'th') continue;
        const t = (c.textContent || '').replace(/\s+/g, ' ').trim();
        if (t) celdas.push(t);
      }
      if (celdas.length) { texto = celdas.join(', '); cerrar(); }
      return;
    }
    const pre = enPre || nombre === 'pre';
    for (const h of el.childNodes) recorrer(h, pre);
    if (bloque) cerrar();
  }

  recorrer(raiz, false);
  cerrar();
  return bloques;
}

export function analizarHtml(texto, tipo = 'text/html') {
  const analizador = new DOMParser();
  if (tipo !== 'text/html') {
    const d = analizador.parseFromString(texto, 'application/xhtml+xml');
    if (!d.getElementsByTagName('parsererror').length && d.documentElement) return d;
  }
  return analizador.parseFromString(texto, 'text/html');
}

// Texto de un archivo HTML o XML: mira la codificación que declara el propio archivo.
export function textoDeMarcas(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const cabeza = new TextDecoder('windows-1252').decode(b.subarray(0, 1200));
  const m = /<\?xml[^>]*encoding\s*=\s*["']([\w-]+)["']/i.exec(cabeza) || /<meta[^>]*charset\s*=\s*["']?([\w-]+)/i.exec(cabeza);
  if (m && !/^utf-?8$/i.test(m[1]) && !(b[0] === 0xEF && b[1] === 0xBB) && !(b[0] === 0xFF && b[1] === 0xFE) && !(b[0] === 0xFE && b[1] === 0xFF)) {
    try { return new TextDecoder(m[1]).decode(b); } catch (e) { /* codificación desconocida: se prueba lo normal */ }
  }
  return descodificar(b);
}

export function leerHtml(bytes) {
  const doc = analizarHtml(textoDeMarcas(bytes));
  const titulo = (doc.querySelector('title') || {}).textContent || '';
  const meta = doc.querySelector('meta[name="author" i]');
  const cuerpo = doc.body || doc.documentElement;
  return { titulo: titulo.trim(), autor: meta ? (meta.getAttribute('content') || '').trim() : '', bloques: bloquesDeDocumento(cuerpo, { web: true }) };
}
