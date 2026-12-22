// Libros en texto sin formato (TXT) y en Markdown.
import { unirLineas, lineasCortadas, empiezaComoCapitulo } from './comun.js';

// Bytes -> texto. Solo se distinguen UTF-8, UTF-16 y Windows-1252.
export function descodificar(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) return new TextDecoder('utf-8').decode(b.subarray(3));
  if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b.subarray(2));
  if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b.subarray(2));
  // UTF-16 sin marca: uno de cada dos bytes es cero.
  const n = Math.min(b.length, 4000) & ~1;
  if (n >= 16) {
    let pares = 0;
    let impares = 0;
    for (let i = 0; i < n; i += 2) { if (b[i] === 0) pares++; if (b[i + 1] === 0) impares++; }
    if (impares > n * 0.2 && pares < n * 0.02) return new TextDecoder('utf-16le').decode(b);
    if (pares > n * 0.2 && impares < n * 0.02) return new TextDecoder('utf-16be').decode(b);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b);
  } catch (e) {
    return new TextDecoder('windows-1252').decode(b);
  }
}

const MARCA = '\u0001';

// En los textos de líneas cortadas, el título de un capítulo ocupa a veces dos o tres líneas
// («Capítulo II. Que trata de la primera salida que de su tierra hizo el / ingenioso don Quijote»).
// Se juntan en una sola y se marcan, para que el título no se quede a medias.
function juntarCabeceras(lineas) {
  const salida = [];
  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i].trim();
    const sola = i === 0 || !lineas[i - 1].trim();
    if (l && sola && l.length <= 110 && empiezaComoCapitulo(l)) {
      const partes = [];
      let j = i;
      while (j < lineas.length && lineas[j].trim() && partes.length < 5) { partes.push(lineas[j].trim()); j++; }
      const cerrada = j >= lineas.length || !lineas[j].trim();
      const junto = partes.join(' ');
      if (cerrada && partes.length >= 2 && partes.length <= 4 && junto.length <= 300) {
        salida.push('', MARCA + junto, '');
        i = j - 1;
        continue;
      }
    }
    salida.push(lineas[i]);
  }
  return salida;
}

// Título y autor escritos al principio del archivo («Title: …», «Autor: …»), como en los libros de dominio público.
function datosDeCabecera(lineas) {
  let titulo = '';
  let autor = '';
  let vistas = 0;
  for (const cruda of lineas) {
    const l = cruda.trim();
    if (!l) continue;
    if (++vistas > 60) break;
    let m = /^(?:title|t[ií]tulo)\s*:\s*(.{2,150})$/i.exec(l);
    if (m && !titulo) titulo = m[1].trim();
    m = /^(?:author|autora?)\s*:\s*(.{2,100})$/i.exec(l);
    if (m && !autor) autor = m[1].trim();
  }
  return { titulo, autor };
}

export function leerTexto(bytes) {
  const texto = descodificar(bytes).replace(/\r\n?/g, '\n').replace(/\f/g, '\n\n');
  const lineas = texto.split('\n');
  let parrafos;
  if (lineasCortadas(lineas)) parrafos = unirLineas(juntarCabeceras(lineas));
  else parrafos = lineas.map((l) => l.trim()).filter(Boolean);
  const bloques = parrafos.map((t) => (t.startsWith(MARCA) ? { t: t.slice(MARCA.length), n: 0, cabecera: true } : { t, n: 0 }));
  return Object.assign({ bloques }, datosDeCabecera(lineas));
}

function sinMarcas(t) {
  let s = t;
  s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, '');                 // imágenes
  s = s.replace(/\[([^\]]+)\]\((?:[^()]|\([^)]*\))*\)/g, '$1'); // enlaces
  s = s.replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1');
  s = s.replace(/<\/?[a-zA-Z][^>]*>/g, '');                    // etiquetas sueltas
  s = s.replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, '$2');
  s = s.replace(/(^|[^\p{L}\p{N}*_])([*_])(?=\S)([^*_]*?\S)\2(?![\p{L}\p{N}])/gu, '$1$3');
  s = s.replace(/~~(?=\S)([\s\S]*?\S)~~/g, '$1');
  s = s.replace(/`+([^`]*)`+/g, '$1');
  s = s.replace(/\\([\\`*_{}[\]()#+\-.!>~|])/g, '$1');
  return s.trim();
}

export function leerMarkdown(bytes) {
  const lineas = descodificar(bytes).replace(/\r\n?/g, '\n').split('\n');
  const bloques = [];
  let actual = [];
  let enCodigo = false;
  const cerrar = () => { if (actual.length) { const t = sinMarcas(actual.join(' ')); if (t) bloques.push({ t, n: 0 }); } actual = []; };
  for (let i = 0; i < lineas.length; i++) {
    const cruda = lineas[i];
    const l = cruda.trim();
    if (/^(```|~~~)/.test(l)) { cerrar(); enCodigo = !enCodigo; continue; }
    if (enCodigo) { if (l) bloques.push({ t: l, n: 0 }); continue; }
    if (!l) { cerrar(); continue; }
    const titulo = /^(#{1,6})\s+(.*?)\s*#*$/.exec(l);
    if (titulo) { cerrar(); const t = sinMarcas(titulo[2]); if (t) bloques.push({ t, n: titulo[1].length }); continue; }
    if (/^(=+|-+)$/.test(l) && actual.length) { // título subrayado
      const t = sinMarcas(actual.join(' ')); actual = [];
      if (t) bloques.push({ t, n: l[0] === '=' ? 1 : 2 });
      continue;
    }
    if (/^([-*_])(\s*\1){2,}$/.test(l)) { cerrar(); continue; } // raya de separación
    if (/^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(l)) continue; // raya de tabla
    if (/^\|.*\|$/.test(l)) { cerrar(); const t = sinMarcas(l.slice(1, -1).split('|').map((c) => c.trim()).filter(Boolean).join(', ')); if (t) bloques.push({ t, n: 0 }); continue; }
    const lista = /^(?:[-*+]|\d{1,3}[.)])\s+(.*)$/.exec(l);
    if (lista) { cerrar(); actual.push(lista[1]); continue; }
    actual.push(l.replace(/^>+\s?/, ''));
  }
  cerrar();
  return { bloques };
}
