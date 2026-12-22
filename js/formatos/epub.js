// Libros EPUB: un archivo comprimido con páginas HTML, un índice y una lista con el orden de lectura.
import { unzipSync } from '../../lib/fflate/fflate.js';
import { analizarHtml, bloquesDeDocumento, textoDeMarcas } from './html.js';
import { montarCapitulos } from './comun.js';

function carpetaDe(ruta) { const i = ruta.lastIndexOf('/'); return i < 0 ? '' : ruta.slice(0, i + 1); }

// Ruta relativa a una carpeta -> ruta dentro del EPUB, sin «../» ni fragmento.
function resolver(carpeta, href) {
  let r = String(href || '').split('#')[0];
  try { r = decodeURIComponent(r); } catch (e) { /* se deja como está */ }
  if (/^[a-z]+:/i.test(r)) return null;
  const partes = (r.startsWith('/') ? r.slice(1) : carpeta + r).split('/');
  const out = [];
  for (const p of partes) { if (p === '..') out.pop(); else if (p && p !== '.') out.push(p); }
  return out.join('/');
}
const fragmento = (href) => { const i = String(href || '').indexOf('#'); if (i < 0) return ''; try { return decodeURIComponent(href.slice(i + 1)); } catch (e) { return href.slice(i + 1); } };

const hijos = (el, nombre) => Array.from(el ? el.children : []).filter((h) => h.localName === nombre);
const primero = (raiz, nombre) => { const l = raiz.getElementsByTagNameNS('*', nombre); return l.length ? l[0] : null; };
const todos = (raiz, nombre) => Array.from(raiz.getElementsByTagNameNS('*', nombre));

function analizarXml(bytes) {
  const d = new DOMParser().parseFromString(textoDeMarcas(bytes), 'application/xml');
  if (d.getElementsByTagName('parsererror').length) {
    // Algunos EPUB traen XML algo roto: se intenta como HTML, que lo perdona casi todo.
    return new DOMParser().parseFromString(textoDeMarcas(bytes), 'text/html');
  }
  return d;
}

const igualable = (t) => t.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '');

export function leerEpub(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let archivos;
  try {
    archivos = unzipSync(u8, { filter: (f) => /\.(x?html?|xml|opf|ncx)$/i.test(f.name) || /container\.xml$/i.test(f.name) });
  } catch (e) {
    throw new Error('El archivo EPUB está dañado o no es un EPUB.');
  }
  const nombres = Object.keys(archivos);
  const buscar = (ruta) => {
    if (ruta == null) return null;
    if (archivos[ruta]) return archivos[ruta];
    const baja = ruta.toLowerCase();
    const n = nombres.find((x) => x.toLowerCase() === baja);
    return n ? archivos[n] : null;
  };
  if (buscar('META-INF/encryption.xml')) {
    const cifrado = analizarXml(buscar('META-INF/encryption.xml'));
    // Solo las fuentes ofuscadas son inofensivas; si hay texto cifrado, el libro tiene protección anticopia.
    const protegidos = todos(cifrado, 'CipherReference').map((c) => c.getAttribute('URI') || '').filter((u) => /\.(x?html?|xml)$/i.test(u));
    if (protegidos.length) throw new Error('Este libro tiene protección anticopia (DRM) y no se puede leer.');
  }

  // Dónde está la ficha del libro (OPF).
  let rutaOpf = null;
  const contenedor = buscar('META-INF/container.xml');
  if (contenedor) {
    const rf = primero(analizarXml(contenedor), 'rootfile');
    if (rf) rutaOpf = resolver('', rf.getAttribute('full-path'));
  }
  if (!rutaOpf || !buscar(rutaOpf)) rutaOpf = nombres.find((x) => /\.opf$/i.test(x)) || null;
  if (!rutaOpf) throw new Error('El archivo EPUB no trae la lista de sus partes.');
  const opf = analizarXml(buscar(rutaOpf));
  const base = carpetaDe(rutaOpf);

  const titulo = (primero(opf, 'title') || {}).textContent || '';
  const autor = todos(opf, 'creator').map((c) => (c.textContent || '').trim()).filter(Boolean).slice(0, 3).join(', ');

  const manifiesto = new Map();
  let rutaNav = null;
  let rutaNcx = null;
  for (const it of todos(opf, 'item')) {
    const ruta = resolver(base, it.getAttribute('href'));
    if (!ruta) continue;
    manifiesto.set(it.getAttribute('id'), { ruta, tipo: it.getAttribute('media-type') || '' });
    if (/(^|\s)nav(\s|$)/.test(it.getAttribute('properties') || '')) rutaNav = ruta;
    if ((it.getAttribute('media-type') || '') === 'application/x-dtbncx+xml') rutaNcx = ruta;
  }
  const espina = primero(opf, 'spine');
  if (espina && espina.getAttribute('toc') && manifiesto.get(espina.getAttribute('toc'))) rutaNcx = manifiesto.get(espina.getAttribute('toc')).ruta;
  const orden = [];
  for (const ir of todos(opf, 'itemref')) {
    const it = manifiesto.get(ir.getAttribute('idref'));
    if (it && buscar(it.ruta)) orden.push(it.ruta);
  }
  if (!orden.length) {
    for (const n of nombres.filter((x) => /\.x?html?$/i.test(x)).sort()) orden.push(n);
  }
  if (!orden.length) throw new Error('El archivo EPUB no tiene texto.');

  // Todo el texto, seguido, en el orden de lectura.
  const bloques = [];
  const inicioDe = new Map();   // ruta -> índice del primer bloque de ese archivo
  const anclas = new Map();     // «ruta#id» -> índice del bloque
  const conTexto = [];
  for (const ruta of orden) {
    if (ruta === rutaNav && orden.length > 1) { inicioDe.set(ruta, bloques.length); continue; } // el índice no se lee
    const doc = analizarHtml(textoDeMarcas(buscar(ruta)), 'application/xhtml+xml');
    const cuerpo = doc.body || primero(doc, 'body') || doc.documentElement;
    const propios = bloquesDeDocumento(cuerpo);
    inicioDe.set(ruta, bloques.length);
    if (propios.length) conTexto.push({ ruta, desde: bloques.length, hasta: bloques.length + propios.length });
    for (const b of propios) {
      for (const id of b.ids || []) if (!anclas.has(ruta + '#' + id)) anclas.set(ruta + '#' + id, bloques.length);
      bloques.push({ t: b.t, n: b.n });
    }
  }

  // Índice del libro: primero el de EPUB 3, después el de EPUB 2.
  let entradas = [];
  const anotar = (tit, href, carpeta, nivel) => {
    const ruta = resolver(carpeta, href);
    const t = (tit || '').replace(/\s+/g, ' ').trim();
    if (!ruta || !t || !inicioDe.has(ruta)) return;
    const f = fragmento(href);
    const pos = f && anclas.has(ruta + '#' + f) ? anclas.get(ruta + '#' + f) : inicioDe.get(ruta);
    entradas.push({ titulo: t, pos, nivel });
  };
  if (rutaNav && buscar(rutaNav)) {
    const nav = analizarHtml(textoDeMarcas(buscar(rutaNav)), 'application/xhtml+xml');
    const navs = todos(nav, 'nav');
    const toc = navs.find((n) => /(^|\s)toc(\s|$)/.test(n.getAttribute('epub:type') || n.getAttributeNS('http://www.idpf.org/2007/ops', 'type') || '')) || navs[0];
    const bajar = (lista, nivel) => {
      for (const li of hijos(lista, 'li')) {
        const a = hijos(li, 'a')[0] || hijos(li, 'span')[0];
        if (a && a.getAttribute('href')) anotar(a.textContent, a.getAttribute('href'), carpetaDe(rutaNav), nivel);
        for (const sub of hijos(li, 'ol').concat(hijos(li, 'ul'))) bajar(sub, nivel + 1);
      }
    };
    if (toc) for (const l of hijos(toc, 'ol').concat(hijos(toc, 'ul'))) bajar(l, 1);
  }
  if (entradas.length < 2 && rutaNcx && buscar(rutaNcx)) {
    entradas = [];
    const ncx = analizarXml(buscar(rutaNcx));
    const bajar = (padre, nivel) => {
      for (const np of hijos(padre, 'navPoint')) {
        const etiqueta = primero(np, 'text');
        const cont = hijos(np, 'content')[0];
        if (cont) anotar(etiqueta ? etiqueta.textContent : '', cont.getAttribute('src'), carpetaDe(rutaNcx), nivel);
        bajar(np, nivel + 1);
      }
    };
    const mapa = primero(ncx, 'navMap');
    if (mapa) bajar(mapa, 1);
  }

  const total = bloques.reduce((s, b) => s + b.t.length, 0);
  const cortar = (lista) => {
    const porPos = new Map();
    for (const e of lista) if (!porPos.has(e.pos)) porPos.set(e.pos, e.titulo);
    return Array.from(porPos.entries()).sort((a, b) => a[0] - b[0]);
  };
  let cortes = cortar(entradas);
  // Un índice demasiado menudo (apartados de pocas líneas): se usan solo sus entradas principales.
  if (cortes.length > 40 && total / cortes.length < 800) {
    const principales = cortar(entradas.filter((e) => e.nivel === 1));
    if (principales.length >= 2) cortes = principales;
  }

  if (cortes.length >= 2) {
    const capitulos = [];
    if (cortes[0][0] > 0) {
      const antes = bloques.slice(0, cortes[0][0]).map((b) => b.t);
      if (antes.length) capitulos.push({ titulo: 'Inicio', parrafos: antes });
    }
    cortes.forEach(([pos, tit], i) => {
      const hasta = i + 1 < cortes.length ? cortes[i + 1][0] : bloques.length;
      const trozo = bloques.slice(pos, hasta);
      // Si el capítulo empieza repitiendo su título, no se lee dos veces.
      while (trozo.length && trozo[0].n > 0) {
        const a = igualable(trozo[0].t);
        const b = igualable(tit);
        if (a && b && (a === b || a.includes(b) || b.includes(a))) trozo.shift(); else break;
      }
      if (trozo.length) capitulos.push({ titulo: tit, parrafos: trozo.map((b) => b.t) });
    });
    if (capitulos.length >= 2) return { titulo: titulo.trim(), autor, capitulos };
  }

  // Sin índice que valga: títulos del propio texto o, si no hay, un capítulo por archivo.
  const porTitulos = montarCapitulos(bloques.map((b) => ({ t: b.t, n: b.n })), { tituloLibro: titulo.trim() });
  const automaticos = porTitulos.length <= 1 || porTitulos.every((c) => c.automatico);
  if (automaticos && conTexto.length >= 3) {
    return {
      titulo: titulo.trim(), autor,
      capitulos: conTexto.map((d, i) => ({ titulo: `Sección ${i + 1} de ${conTexto.length}`, parrafos: bloques.slice(d.desde, d.hasta).map((b) => b.t) })),
    };
  }
  return { titulo: titulo.trim(), autor, capitulos: porTitulos };
}
