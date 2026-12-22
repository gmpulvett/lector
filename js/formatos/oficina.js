// Libros de procesador de textos: Word (DOCX), LibreOffice (ODT) y FictionBook (FB2).
import { unzipSync } from '../../lib/fflate/fflate.js';
import { textoDeMarcas } from './html.js';

function xml(bytes, que) {
  const d = new DOMParser().parseFromString(textoDeMarcas(bytes), 'application/xml');
  if (d.getElementsByTagName('parsererror').length) throw new Error('El archivo está dañado (' + que + ').');
  return d;
}
const todos = (raiz, nombre) => Array.from(raiz.getElementsByTagNameNS('*', nombre));
const primero = (raiz, nombre) => { const l = raiz.getElementsByTagNameNS('*', nombre); return l.length ? l[0] : null; };
const atributo = (el, nombre) => {
  if (!el) return null;
  for (const a of Array.from(el.attributes)) if (a.localName === nombre) return a.value;
  return null;
};

function abrirZip(bytes, filtro, que) {
  try {
    return unzipSync(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), { filter: (f) => filtro.test(f.name) });
  } catch (e) {
    throw new Error('El archivo está dañado o no es ' + que + '.');
  }
}

// ---------- Word (DOCX) ----------

function nivelDeEstilo(nombre, esquema) {
  const n = (nombre || '').trim().toLowerCase();
  let m = /^(?:heading|t[ií]tulo|titre|überschrift|ueberschrift|titolo|encabezado|cabeçalho)\s*(\d)$/.exec(n);
  if (m) return Math.min(6, Number(m[1]) + 1);
  if (/^(?:title|t[ií]tulo|titre|titel|titolo)$/.test(n)) return 1;
  if (esquema !== null && esquema !== undefined && esquema !== '' && Number(esquema) >= 0 && Number(esquema) <= 5) return Number(esquema) + 2;
  return 0;
}

function textoDeParrafoWord(p) {
  let t = '';
  const bajar = (nodo) => {
    for (const h of Array.from(nodo.childNodes)) {
      if (h.nodeType !== 1) continue;
      const n = h.localName;
      if (n === 't') t += h.textContent;
      else if (n === 'tab') t += ' ';
      else if (n === 'br' || n === 'cr') t += '\n';
      else if (n === 'noBreakHyphen') t += '-';
      else if (n === 'sym') t += '';
      else if (n === 'del' || n === 'instrText' || n === 'delText' || n === 'footnoteReference' || n === 'endnoteReference' ||
        n === 'Fallback' || n === 'pPr' || n === 'rPr' || n === 'drawing' || n === 'pict' || n === 'object' || n === 'moveFrom') continue;
      else bajar(h);
    }
  };
  bajar(p);
  return t;
}

export function leerDocx(bytes) {
  const z = abrirZip(bytes, /^(word\/(document|styles)\.xml|docProps\/core\.xml)$/i, 'un documento de Word');
  const principal = z['word/document.xml'];
  if (!principal) throw new Error('No parece un documento de Word (DOCX).');
  const doc = xml(principal, 'documento');

  const niveles = new Map();
  const fuera = new Set();
  if (z['word/styles.xml']) {
    const estilos = xml(z['word/styles.xml'], 'estilos');
    const fichas = new Map();
    for (const s of todos(estilos, 'style')) {
      const id = atributo(s, 'styleId');
      if (!id) continue;
      const nombre = atributo(primero(s, 'name'), 'val') || '';
      const esquema = atributo(primero(s, 'outlineLvl'), 'val');
      const base = atributo(primero(s, 'basedOn'), 'val');
      fichas.set(id, { nombre, esquema, base });
    }
    for (const [id, f] of fichas) {
      let n = nivelDeEstilo(f.nombre, f.esquema);
      let b = f.base;
      for (let i = 0; !n && b && i < 6; i++) { const fb = fichas.get(b); if (!fb) break; n = nivelDeEstilo(fb.nombre, fb.esquema); b = fb.base; }
      if (n) niveles.set(id, n);
      if (/^(?:toc|tdc|[ií]ndice|table of contents|tabla de contenido)/i.test(f.nombre.trim())) fuera.add(id);
    }
  }

  const bloques = [];
  const parrafo = (p) => {
    const ppr = Array.from(p.children).find((h) => h.localName === 'pPr');
    const estilo = ppr ? atributo(primero(ppr, 'pStyle'), 'val') : null;
    if (estilo && fuera.has(estilo)) return;
    const t = textoDeParrafoWord(p).trim();
    if (!t) return;
    let n = estilo ? (niveles.get(estilo) || nivelDeEstilo(estilo.replace(/(\D)(\d)$/, '$1 $2'), null)) : 0;
    const esquema = ppr ? atributo(primero(ppr, 'outlineLvl'), 'val') : null;
    if (!n && esquema !== null && Number(esquema) <= 5) n = Number(esquema) + 2;
    if (n && t.length > 200) n = 0;
    bloques.push({ t, n });
  };
  const bajar = (nodo) => {
    for (const h of Array.from(nodo.children)) {
      const n = h.localName;
      if (n === 'p') parrafo(h);
      else if (n === 'tbl') {
        for (const fila of todos(h, 'tr')) {
          const celdas = Array.from(fila.children).filter((c) => c.localName === 'tc')
            .map((c) => todos(c, 'p').map(textoDeParrafoWord).join(' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
          if (celdas.length) bloques.push({ t: celdas.join(', '), n: 0 });
        }
      } else if (n === 'sdt' || n === 'sdtContent' || n === 'body' || n === 'customXml' || n === 'smartTag' || n === 'ins' || n === 'moveTo') bajar(h);
    }
  };
  const cuerpo = primero(doc, 'body');
  if (!cuerpo) throw new Error('El documento de Word no tiene texto.');
  bajar(cuerpo);

  let titulo = '';
  let autor = '';
  if (z['docProps/core.xml']) {
    try {
      const ficha = xml(z['docProps/core.xml'], 'ficha');
      titulo = ((primero(ficha, 'title') || {}).textContent || '').trim();
      autor = ((primero(ficha, 'creator') || {}).textContent || '').trim();
    } catch (e) { /* sin ficha */ }
  }
  // «python-docx», «Usuario de Windows» y cosas así no son autores.
  if (/^(python-docx|usuario|user|admin|windows|microsoft)/i.test(autor)) autor = '';
  return { titulo, autor, bloques };
}

// ---------- LibreOffice (ODT) ----------

function textoOdt(el) {
  let t = '';
  for (const h of Array.from(el.childNodes)) {
    if (h.nodeType === 3) { t += h.nodeValue; continue; }
    if (h.nodeType !== 1) continue;
    const n = h.localName;
    if (n === 's') t += ' '.repeat(Math.min(20, Number(atributo(h, 'c')) || 1));
    else if (n === 'tab') t += ' ';
    else if (n === 'line-break') t += '\n';
    else if (n === 'note' || n === 'annotation' || n === 'frame' || n === 'bookmark' || n === 'tracked-changes' || n === 'change') continue;
    else t += textoOdt(h);
  }
  return t;
}

export function leerOdt(bytes) {
  const z = abrirZip(bytes, /^(content|meta)\.xml$/i, 'un documento de texto (ODT)');
  if (!z['content.xml']) throw new Error('No parece un documento de texto (ODT).');
  const doc = xml(z['content.xml'], 'contenido');
  const cuerpo = primero(doc, 'text') && todos(doc, 'body').length ? Array.from(todos(doc, 'body')[0].children).find((h) => h.localName === 'text') : null;
  if (!cuerpo) throw new Error('El documento no tiene texto.');
  const bloques = [];
  const bajar = (nodo) => {
    for (const h of Array.from(nodo.children)) {
      const n = h.localName;
      if (n === 'h') { const t = textoOdt(h).trim(); if (t) bloques.push({ t, n: Math.min(6, Math.max(1, Number(atributo(h, 'outline-level')) || 1)) }); }
      else if (n === 'p') { const t = textoOdt(h).trim(); if (t) bloques.push({ t, n: 0 }); }
      else if (n === 'table-row') {
        const celdas = Array.from(h.children).filter((c) => c.localName === 'table-cell').map((c) => textoOdt(c).replace(/\s+/g, ' ').trim()).filter(Boolean);
        if (celdas.length) bloques.push({ t: celdas.join(', '), n: 0 });
      } else if (n === 'table-of-content' || n === 'alphabetical-index' || n === 'tracked-changes' || n === 'sequence-decls' || n === 'forms') continue;
      else bajar(h);
    }
  };
  bajar(cuerpo);
  let titulo = '';
  let autor = '';
  if (z['meta.xml']) {
    try {
      const m = xml(z['meta.xml'], 'ficha');
      titulo = ((primero(m, 'title') || {}).textContent || '').trim();
      autor = ((primero(m, 'creator') || primero(m, 'initial-creator') || {}).textContent || '').trim();
    } catch (e) { /* sin ficha */ }
  }
  return { titulo, autor, bloques };
}

// ---------- FictionBook (FB2) ----------

function textoFb2(el) {
  let t = '';
  for (const h of Array.from(el.childNodes)) {
    if (h.nodeType === 3) { t += h.nodeValue; continue; }
    if (h.nodeType !== 1) continue;
    if (h.localName === 'a' && /note/.test(atributo(h, 'type') || '')) continue;
    if (h.localName === 'image') continue;
    t += textoFb2(h);
  }
  return t.replace(/\s+/g, ' ');
}

export function leerFb2(bytes) {
  const doc = xml(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), 'libro');
  const raiz = doc.documentElement;
  if (!raiz || raiz.localName !== 'FictionBook') throw new Error('No parece un libro FB2.');
  const info = primero(doc, 'title-info');
  const titulo = info ? ((primero(info, 'book-title') || {}).textContent || '').trim() : '';
  let autor = '';
  if (info && primero(info, 'author')) {
    const a = primero(info, 'author');
    autor = ['first-name', 'middle-name', 'last-name'].map((n) => ((primero(a, n) || {}).textContent || '').trim()).filter(Boolean).join(' ');
  }
  const bloques = [];
  const bajar = (nodo, hondo) => {
    for (const h of Array.from(nodo.children)) {
      const n = h.localName;
      if (n === 'section') bajar(h, hondo + 1);
      else if (n === 'title') { const t = Array.from(h.children).map(textoFb2).join('. ').trim() || textoFb2(h).trim(); if (t) bloques.push({ t, n: Math.min(6, Math.max(1, hondo)) }); }
      else if (n === 'p' || n === 'v' || n === 'subtitle' || n === 'text-author') { const t = textoFb2(h).trim(); if (t) bloques.push({ t, n: 0 }); }
      else if (n === 'poem' || n === 'stanza' || n === 'cite' || n === 'epigraph' || n === 'annotation') bajar(h, hondo);
    }
  };
  for (const cuerpo of Array.from(raiz.children).filter((h) => h.localName === 'body')) {
    if (/note|comment/i.test(atributo(cuerpo, 'name') || '')) continue;
    bajar(cuerpo, 1);
  }
  return { titulo, autor, bloques };
}
