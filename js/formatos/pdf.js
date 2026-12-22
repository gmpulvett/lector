// Libros en PDF. Los que traen texto se leen con pdf.js; los escaneados (páginas que son fotos)
// se pintan y se pasan por un reconocedor de texto en español. Todo ocurre en el teléfono.
import { montarPaginas, capitulosPorEsquema, paginaConTexto } from './pdf-texto.js';

const BASE = new URL('../../lib/', import.meta.url).href;
let pdfjs = null;

async function cargarPdfjs() {
  if (!pdfjs) {
    pdfjs = await import('../../lib/pdfjs/pdf.min.js');
    pdfjs.GlobalWorkerOptions.workerSrc = BASE + 'pdfjs/pdf.worker.min.js';
  }
  return pdfjs;
}

function cancelado(senal) {
  if (senal && senal.aborted) { const e = new Error('cancelado'); e.cancelado = true; throw e; }
}

// Junta en líneas los trozos de texto que da pdf.js para una página.
function lineasDeTexto(contenido, vista, Util) {
  const lineas = [];
  let l = null;
  const cerrar = () => {
    if (l && l.t.trim()) {
      // El cuerpo de la línea es el del trozo con más letras.
      let mejor = 0;
      let tam = l.tam;
      for (const [k, n] of l.tams) if (n > mejor) { mejor = n; tam = k; }
      lineas.push({ t: l.t.replace(/\s+/g, ' ').trim(), x: l.x, y: l.y, tam, fin: l.fin });
    }
    l = null;
  };
  for (const it of contenido.items) {
    if (typeof it.str !== 'string') continue;
    const m = Util.transform(vista.transform, it.transform);
    if (Math.abs(m[1]) > Math.abs(m[0]) * 1.5) continue;          // texto girado (marcas de agua, lomos)
    const tam = Math.hypot(m[2], m[3]) || it.height || 0;
    const x = m[4];
    const y = m[5];
    const ancho = it.width || 0;
    if (it.str.trim()) {
      if (l && Math.abs(y - l.y) > Math.max(l.tam, tam) * 0.55) {
        // Llamada de nota (un número pequeño y elevado) dentro de la línea: no es una línea nueva ni se lee.
        const llamada = tam < l.tam * 0.75 && /^[\[(]?\d{1,3}[\])]?$/.test(it.str.trim()) && y < l.y && l.y - y < l.tam;
        if (llamada) { if (it.hasEOL) cerrar(); continue; }
        cerrar();
      }
      if (!l) l = { t: '', x, y, tam, fin: x + ancho, tams: new Map() };
      else {
        const hueco = x - l.fin;
        if (hueco > tam * 0.18 && !/\s$/.test(l.t) && !/^\s/.test(it.str)) l.t += ' ';
        else if (hueco < -tam * 2 && !/\s$/.test(l.t)) l.t += ' ';
      }
      l.t += it.str;
      l.x = Math.min(l.x, x);
      l.fin = Math.max(l.fin, x + ancho);
      const k = Math.round(tam * 2) / 2;
      l.tams.set(k, (l.tams.get(k) || 0) + it.str.trim().length);
      if (tam > l.tam && it.str.trim().length > 2) { l.tam = tam; l.y = y; }
    } else if (l && it.str && !/\s$/.test(l.t)) {
      l.t += ' ';
    }
    if (it.hasEOL) cerrar();
  }
  cerrar();
  return lineas;
}

async function esquemaDe(pdf) {
  let raiz = null;
  try { raiz = await pdf.getOutline(); } catch (e) { raiz = null; }
  if (!raiz || !raiz.length) return [];
  const paginaDe = async (item) => {
    try {
      let d = item.dest;
      if (typeof d === 'string') d = await pdf.getDestination(d);
      if (!Array.isArray(d) || d[0] == null) return null;
      if (typeof d[0] === 'number') return d[0];
      return await pdf.getPageIndex(d[0]);
    } catch (e) { return null; }
  };
  const salida = [];
  const anotar = async (items, hondo) => {
    for (const it of items) {
      const pagina = await paginaDe(it);
      const titulo = (it.title || '').replace(/\s+/g, ' ').trim();
      if (pagina != null && titulo) salida.push({ titulo, pagina, hondo });
      if (it.items && it.items.length && hondo < 2) await anotar(it.items, hondo + 1);
    }
  };
  await anotar(raiz, 1);
  // Si el primer nivel ya reparte bien el libro, el segundo sobra.
  const primeros = salida.filter((e) => e.hondo === 1);
  return primeros.length >= 3 ? primeros : salida;
}

function datoUtil(v, malos) {
  const s = String(v || '').replace(/\s+/g, ' ').trim();
  if (!s || s.length > 200 || malos.test(s)) return '';
  return s;
}

async function crearReconocedor() {
  const T = await import('../../lib/tesseract/tesseract.esm.min.js');
  const crear = T.createWorker || (T.default && T.default.createWorker);
  return crear('spa', 1, {
    workerPath: BASE + 'tesseract/worker.min.js',
    corePath: BASE + 'tesseract/tesseract-core-simd-lstm.wasm.js',
    langPath: BASE + 'tesseract',
    gzip: true,
    workerBlobURL: false,
    cacheMethod: 'none',
  });
}

// Pinta una página y la pasa por el reconocedor. Devuelve la página con sus líneas.
async function reconocerPagina(pdf, numero, trabajador) {
  const pag = await pdf.getPage(numero + 1);
  const base = pag.getViewport({ scale: 1 });
  const escala = Math.min(200 / 72, Math.sqrt(4.2e6 / (base.width * base.height)));
  const vista = pag.getViewport({ scale: escala });
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(vista.width);
  lienzo.height = Math.round(vista.height);
  const ctx = lienzo.getContext('2d', { willReadFrequently: false });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  // «print»: así la biblioteca no espera a que la pantalla se repinte, y el trabajo sigue con el teléfono bloqueado.
  await pag.render({ canvasContext: ctx, viewport: vista, intent: 'print' }).promise;
  const r = await trabajador.recognize(lienzo, {}, { text: false, blocks: true });
  lienzo.width = 0; lienzo.height = 0;
  pag.cleanup();
  const lineas = [];
  const d = r.data || {};
  if ((d.confidence || 0) >= 35) {
    for (const b of d.blocks || []) for (const p of b.paragraphs || []) {
      let primera = true;
      for (const l of p.lines || []) {
        const t = (l.text || '').replace(/\s+/g, ' ').trim();
        if (!t || (l.confidence || 0) < 30 || !/[\p{L}\p{N}]/u.test(t)) continue;
        const caja = l.bbox || {};
        const linea = l.baseline || {};
        const alto = (l.rowAttributes && l.rowAttributes.rowHeight) || (caja.y1 - caja.y0) || 0;
        lineas.push({
          t, x: (caja.x0 || 0) / escala, fin: (caja.x1 || 0) / escala,
          y: ((((linea.y0 || caja.y1 || 0) + (linea.y1 || caja.y1 || 0)) / 2)) / escala,
          tam: alto / escala, par: primera,
        });
        primera = false;
      }
    }
  }
  return { ancho: base.width, alto: base.height, ocr: true, lineas };
}

// bytes: el PDF. Opciones:
//   alProgreso({ fase: 'texto' | 'reconocer', hechas, total })
//   senal: para cancelar (AbortSignal)
//   guardadas: { número de página: página ya reconocida } de un intento anterior
//   alGuardar(numero, pagina): se llama tras reconocer cada página, para no perder el trabajo
//   mientras(): promesa que retiene el reconocimiento (por ejemplo, mientras se está leyendo otro libro)
export async function leerPdf(bytes, { alProgreso = () => {}, senal = null, guardadas = null, alGuardar = null, mientras = null } = {}) {
  const lib = await cargarPdfjs();
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let pdf;
  try {
    pdf = await lib.getDocument({
      data: u8, cMapUrl: BASE + 'pdfjs/cmaps/', cMapPacked: true, isEvalSupported: false,
      disableFontFace: true, useSystemFonts: false, verbosity: 0,
    }).promise;
  } catch (e) {
    if (e && e.name === 'PasswordException') throw new Error('Este PDF tiene contraseña y no se puede abrir.');
    throw new Error('El PDF está dañado o no se puede leer.');
  }
  let trabajador = null;
  try {
    const total = pdf.numPages;
    const paginas = new Array(total);
    const sinTexto = [];
    for (let i = 0; i < total; i++) {
      cancelado(senal);
      const pag = await pdf.getPage(i + 1);
      const vista = pag.getViewport({ scale: 1 });
      const contenido = await pag.getTextContent();
      const lineas = lineasDeTexto(contenido, vista, lib.Util);
      paginas[i] = { ancho: vista.width, alto: vista.height, ocr: false, lineas };
      if (!paginaConTexto(lineas)) sinTexto.push(i);
      pag.cleanup();
      if (i % 8 === 0 || i === total - 1) alProgreso({ fase: 'texto', hechas: i + 1, total });
    }

    const avisos = [];
    let reconocidas = 0;
    const hayQueReconocer = sinTexto.length > 0 && (sinTexto.length / total >= 0.2 || total <= 5);
    if (hayQueReconocer) {
      // Primero, lo que ya se reconoció en un intento anterior.
      let hechas = 0;
      for (const i of sinTexto) {
        if (guardadas && guardadas[i]) { paginas[i] = guardadas[i]; hechas++; reconocidas++; }
      }
      alProgreso({ fase: 'reconocer', hechas, total: sinTexto.length, preparando: true });
      for (const i of sinTexto) {
        if (guardadas && guardadas[i]) continue;
        cancelado(senal);
        if (mientras) { await mientras(); cancelado(senal); }
        if (!trabajador) trabajador = await crearReconocedor();
        cancelado(senal);
        paginas[i] = await reconocerPagina(pdf, i, trabajador);
        hechas++; reconocidas++;
        if (alGuardar) await alGuardar(i, paginas[i]);
        alProgreso({ fase: 'reconocer', hechas, total: sinTexto.length });
      }
    } else if (sinTexto.length > 1) {
      avisos.push(`${sinTexto.length} páginas sin texto (imágenes) se han dejado fuera.`);
    }

    const esquema = await esquemaDe(pdf);
    const bloques = montarPaginas(paginas, { inicios: esquema.map((e) => e.pagina) });
    let meta = null;
    try { meta = await pdf.getMetadata(); } catch (e) { meta = null; }
    const info = (meta && meta.info) || {};
    const titulo = datoUtil(info.Title, /^(?:untitled|sin t[ií]tulo|documento?\d*|microsoft word|.*\.(?:docx?|pdf|indd|qxd|tex|dvi|rtf|odt|pages|pub|ps)$)/i).replace(/^Microsoft Word - /i, '');
    const autor = datoUtil(info.Author, /^(?:anonymous|an[oó]nimo|unknown|desconocido|user|usuario|admin|administrador|owner|propietario)$/i);
    if (!bloques.length) {
      throw new Error(hayQueReconocer ? 'No se ha podido reconocer texto en este PDF.' : 'Este PDF no tiene texto que leer.');
    }
    const capitulos = esquema.length >= 2 ? capitulosPorEsquema(bloques, esquema) : null;
    const resultado = { titulo, autor, avisos, paginas: total, reconocidas };
    if (capitulos) resultado.capitulos = capitulos;
    else resultado.bloques = bloques.map((b) => ({ t: b.t, n: b.n }));
    return resultado;
  } finally {
    if (trabajador) { try { await trabajador.terminate(); } catch (e) { /* ya cerrado */ } }
    try { await pdf.destroy(); } catch (e) { /* ya cerrado */ }
  }
}
