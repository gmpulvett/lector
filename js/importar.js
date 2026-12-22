// Convierte un archivo elegido por el usuario en un libro listo para leer:
// reconoce el formato, saca el texto y lo reparte en capítulos.
import { unzipSync } from '../lib/fflate/fflate.js';
import { rematar } from './formatos/comun.js';
import { leerTexto, leerMarkdown } from './formatos/texto.js';
import { leerRtf } from './formatos/rtf.js';
import { leerHtml } from './formatos/html.js';
import { leerEpub } from './formatos/epub.js';
import { leerDocx, leerOdt, leerFb2 } from './formatos/oficina.js';
import { leerPdf } from './formatos/pdf.js';

// Lo que se ofrece al elegir archivos. Sin imágenes ni vídeo: así el iPhone abre directamente «Archivos»,
// sin preguntar antes por la cámara o las fotos. Van también los tipos que no se pueden leer (Word antiguo,
// Kindle, comprimidos): así no quedan apagados en la lista y, al elegirlos, la aplicación explica por qué no valen.
const TIPOS = ['.pdf', '.epub', '.docx', '.odt', '.rtf', '.fb2', '.txt', '.text', '.md', '.markdown', '.html', '.htm', '.xhtml',
  '.doc', '.docm', '.dotx', '.ott', '.mobi', '.azw', '.azw3', '.prc', '.zip', '.log',
  'application/pdf', 'application/epub+zip', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.oasis.opendocument.text', 'application/rtf', 'text/rtf', 'text/plain', 'text/markdown', 'text/html',
  'application/xhtml+xml', 'application/x-fictionbook+xml', 'application/msword', 'application/x-mobipocket-ebook',
  'application/zip', 'text/xml', 'application/xml'];

// En Android se añade el tipo genérico: allí muchos libros llegan sin tipo conocido y quedarían apagados.
// En iPhone y iPad no: ese tipo incluye las fotos y podría volver a ofrecer la cámara.
export function tiposAceptados(esApple) {
  return (esApple ? TIPOS : TIPOS.concat('application/octet-stream')).join(',');
}

export const NOMBRES_DE_FORMATO = {
  pdf: 'PDF', epub: 'EPUB', docx: 'Word', odt: 'documento ODT', rtf: 'RTF', fb2: 'FB2', txt: 'texto', md: 'Markdown', html: 'HTML',
};

const POR_EXTENSION = { pdf: 'pdf', epub: 'epub', docx: 'docx', docm: 'docx', dotx: 'docx', odt: 'odt', ott: 'odt', rtf: 'rtf', fb2: 'fb2',
  txt: 'txt', text: 'txt', log: 'txt', md: 'md', markdown: 'md', html: 'html', htm: 'html', xhtml: 'html', xht: 'html' };

const empieza = (b, ...v) => v.every((x, i) => b[i] === x);

// Formato de un archivo, por su nombre y, si el nombre no lo dice, por lo que lleva dentro.
export function formatoDe(nombre, bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const ext = (/\.([a-z0-9]{1,8})$/i.exec(nombre || '') || [])[1];
  const porNombre = ext ? POR_EXTENSION[ext.toLowerCase()] : null;
  if (empieza(b, 0x25, 0x50, 0x44, 0x46)) return 'pdf';
  if (empieza(b, 0x50, 0x4B, 0x03, 0x04) || empieza(b, 0x50, 0x4B, 0x05, 0x06)) {
    if (porNombre === 'epub' || porNombre === 'docx' || porNombre === 'odt') return porNombre;
    const nombres = [];
    try { unzipSync(b, { filter: (f) => { nombres.push(f.name); return false; } }); } catch (e) { return null; }
    if (nombres.some((n) => /^word\/document\.xml$/i.test(n))) return 'docx';
    if (nombres.some((n) => /\.opf$/i.test(n) || /META-INF\/container\.xml$/i.test(n))) return 'epub';
    if (nombres.includes('content.xml')) return 'odt';
    return 'zip';
  }
  if (empieza(b, 0xD0, 0xCF, 0x11, 0xE0)) return 'doc';
  const cabeza = new TextDecoder('windows-1252').decode(b.subarray(0, 600)).replace(/\0/g, '');
  if (/^\s*\{\\rtf/.test(cabeza)) return 'rtf';
  if (/<FictionBook[\s>]/.test(cabeza)) return 'fb2';
  if (porNombre) return porNombre;
  if (/^\s*(?:<\?xml[^>]*>\s*)?(?:<!doctype html|<html[\s>])/i.test(cabeza)) return 'html';
  if (/BOOKMOBI|TPZ|\bMOBI/.test(new TextDecoder('windows-1252').decode(b.subarray(0, 100)))) return 'mobi';
  if (ext && /^(mobi|azw3?|kfx|prc)$/i.test(ext)) return 'mobi';
  if (ext && /^(jpe?g|png|gif|webp|heic|bmp|tiff?)$/i.test(ext)) return 'imagen';
  if (ext && /^(mp3|m4a|m4b|wav|ogg|aac|flac|mp4|mov|avi|mkv)$/i.test(ext)) return 'sonido';
  // Sin pistas: si casi todo son letras, es texto.
  let raros = 0;
  const n = Math.min(b.length, 3000);
  for (let i = 0; i < n; i++) if (b[i] < 9 || (b[i] > 13 && b[i] < 32)) raros++;
  return n > 0 && raros / n < 0.02 ? 'txt' : null;
}

function motivo(formato) {
  if (formato === 'doc') return 'Es un Word antiguo (.doc). Ábrelo en Word o en Pages y guárdalo como .docx o como PDF.';
  if (formato === 'mobi') return 'Es un libro de Kindle (MOBI o AZW). Ese formato no se puede leer aquí; si lo tienes en EPUB o en PDF, sí.';
  if (formato === 'imagen') return 'Es una imagen. Para leer páginas fotografiadas, júntalas en un PDF.';
  if (formato === 'sonido') return 'Es un archivo de sonido o de vídeo, no un libro.';
  if (formato === 'zip') return 'Es un archivo comprimido. Descomprímelo y añade los libros que lleva dentro.';
  return 'No reconozco este tipo de archivo.';
}

// archivo: File o Blob con nombre. Devuelve { titulo, autor, capitulos: [{ titulo, parrafos, letras }], letras, formato, avisos, paginas?, reconocidas? }.
export async function leerArchivo(archivo, opciones = {}) {
  const nombre = archivo.name || 'Libro';
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  if (!bytes.length) { const e = new Error('El archivo está vacío.'); e.legible = true; throw e; }
  const formato = formatoDe(nombre, bytes);
  let r;
  try {
    switch (formato) {
      case 'pdf': r = await leerPdf(bytes, opciones); break;
      case 'epub': r = leerEpub(bytes); break;
      case 'docx': r = leerDocx(bytes); break;
      case 'odt': r = leerOdt(bytes); break;
      case 'rtf': r = leerRtf(bytes); break;
      case 'fb2': r = leerFb2(bytes); break;
      case 'html': r = leerHtml(bytes); break;
      case 'md': r = leerMarkdown(bytes); break;
      case 'txt': r = leerTexto(bytes); break;
      default: throw new Error(motivo(formato));
    }
  } catch (e) {
    // Los mensajes escritos para el usuario (frases en español) se marcan; lo demás es un fallo interno.
    if (e && !e.cancelado && /^[A-ZÁÉÍÓÚÑ][^\n]*\.$/.test(e.message || '') && !/\b(?:undefined|null|Cannot|Unexpected|Invalid|Failed|is not|not a)\b/.test(e.message)) e.legible = true;
    throw e;
  }
  const libro = rematar(r, nombre);
  if (!libro.capitulos.length || libro.letras < 2) { const e = new Error('El archivo no tiene texto que leer.'); e.legible = true; throw e; }
  libro.formato = formato;
  if (r.paginas) libro.paginas = r.paginas;
  if (r.reconocidas) libro.reconocidas = r.reconocidas;
  return libro;
}
