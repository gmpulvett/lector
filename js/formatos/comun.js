// Piezas comunes a todos los formatos de libro: limpieza del texto, unión de líneas
// cortadas y reparto en capítulos. No depende del navegador.
//
// Un «bloque» es un párrafo tal como sale del archivo: { t: texto, n: nivel }.
// n = 0 es texto normal; n de 1 a 6 es un título (1 el más importante).

const LIGADURAS = { 'ﬀ': 'ff', 'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬃ': 'ffi', 'ﬄ': 'ffl', 'ﬅ': 'st', 'ﬆ': 'st' };

// Deja un párrafo en una sola línea, con espacios normales y sin signos invisibles.
export function limpiar(t) {
  let s = String(t == null ? '' : t).normalize('NFC');
  s = s.replace(/[ﬀ-ﬆ]/g, (c) => LIGADURAS[c] || c);
  s = s.replace(/[\u00AD\u200B-\u200D\u2060\uFEFF]/g, '');
  s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\uFFFD]/g, ' ');
  s = s.replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000\t]/g, ' ');
  s = s.replace(/[ \r]*\n[ \r]*/g, '\n').replace(/ {2,}/g, ' ');
  return s.trim();
}

const tieneLetras = (t) => /[\p{L}\p{N}]/u.test(t);
export const contarLetras = (t) => t.length;

const NUMERALES = '(?:\\d{1,3}|[ivxlcdm]{1,8}|primer[oa]?|segund[oa]|tercer[oa]?|cuart[oa]|quint[oa]|sext[oa]|s[eé]ptim[oa]|' +
  'octav[oa]|noven[oa]|d[eé]cim[oa]|und[eé]cim[oa]|duod[eé]cim[oa]|[uú]ltim[oa]|un[oa]?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|' +
  'once|doce|trece|catorce|quince|diecis[eé]is|diecisiete|dieciocho|diecinueve|veinte|veinti[a-zéó]+|treinta|cuarenta|cincuenta)';
const RE_CAPITULO = new RegExp('^(?:cap[ií]tulo|chapter|parte|libro|secci[oó]n|acto|escena|tomo|volumen|jornada|canto|carta|lecci[oó]n|tema|unidad)\\s+' +
  NUMERALES + '(?![\\p{L}\\p{N}])', 'iu');
const RE_SUELTOS = /^(?:pr[oó]logo|ep[ií]logo|introducci[oó]n|prefacio|pre[aá]mbulo|agradecimientos|ap[eé]ndices?|dedicatoria|conclusi[oó]n|conclusiones|nota del autor|nota de la autora|nota del editor|nota preliminar|notas|bibliograf[ií]a|glosario|sobre el autor|sobre la autora|[ií]ndice|contenido|sumario|presentaci[oó]n|advertencia|eplogue|prologue|introduction|preface|foreword|acknowledg[e]?ments)(?![\p{L}\p{N}])/iu;

// ¿Empieza como el título de un capítulo («Capítulo 3», «Parte segunda», «Canto IV»)?
export const empiezaComoCapitulo = (t) => RE_CAPITULO.test(String(t || '').trim());

// ¿Parece el título de un capítulo, a juzgar solo por lo que dice?
export function esTituloPorTexto(t) {
  const s = t.trim();
  if (!s || s.length > 90 || s.includes('\n')) return false;
  if (/[,;]$/.test(s)) return false;
  if (RE_CAPITULO.test(s)) return !/[a-záéíóúñ]\.$/u.test(s) || s.length < 60;
  if (RE_SUELTOS.test(s) && s.length <= 45 && !/[.]$/.test(s)) return true;
  if (/^[IVXLC]{1,7}\.?$/.test(s)) return true;
  return false;
}

function esTituloEnMayusculas(s) {
  if (s.length < 4 || s.length > 60 || s.includes('\n')) return false;
  if (/[.,;:]$/.test(s)) return false;
  const letras = s.replace(/[^\p{L}]/gu, '');
  if (letras.length < 4) return false;
  return letras === letras.toUpperCase() && letras !== letras.toLowerCase();
}

const FINAL_DE_FRASE = /[.!?…:»"”’)\]]$/;

// Une líneas cortadas por el ancho de página (TXT de líneas fijas, texto reconocido de un escaneado, PDF sin posiciones).
// lineas: textos tal cual (una línea vacía separa párrafos). Devuelve párrafos.
export function unirLineas(lineas) {
  const largos = lineas.map((l) => l.trim().length).filter((n) => n > 0).sort((a, b) => a - b);
  if (!largos.length) return [];
  const ancho = largos[Math.min(largos.length - 1, Math.floor(largos.length * 0.8))];
  const parrafos = [];
  let actual = '';
  let anterior = '';
  const cerrar = () => { if (actual.trim()) parrafos.push(actual.trim()); actual = ''; anterior = ''; };
  for (const cruda of lineas) {
    const linea = cruda.replace(/\s+$/, '');
    const texto = linea.trim();
    if (!texto) { cerrar(); continue; }
    if (actual) {
      const sangrada = /^(?: {2,}|\t)/.test(linea);
      const cortaYCerrada = anterior.length < ancho * 0.7 && FINAL_DE_FRASE.test(anterior);
      const dialogo = /^[—–-]\s?[¿¡«"“]?\p{Lu}/u.test(texto) && FINAL_DE_FRASE.test(anterior);
      const titulo = esTituloPorTexto(texto) || esTituloPorTexto(anterior);
      if (sangrada || cortaYCerrada || dialogo || titulo) cerrar();
    }
    if (!actual) actual = texto;
    else if (/[\p{L}]-$/u.test(actual) && /^\p{Ll}/u.test(texto)) actual = actual.slice(0, -1) + texto; // «pala-» + «bra»
    else actual += ' ' + texto;
    anterior = texto;
  }
  cerrar();
  return parrafos;
}

// ¿Están las líneas cortadas a un ancho fijo (y hay que unirlas) o cada línea es ya un párrafo?
export function lineasCortadas(lineas) {
  const llenas = lineas.map((l) => l.trim()).filter(Boolean);
  if (llenas.length < 8) return false;
  const maximo = Math.max(...llenas.map((l) => l.length));
  if (maximo > 220) return false;
  const medias = llenas.filter((l) => l.length >= 35 && l.length <= 110).length;
  return medias / llenas.length > 0.55;
}

export function tituloDesdeArchivo(nombre) {
  let t = String(nombre || '').replace(/\.[a-z0-9]{1,5}$/i, '');
  t = t.replace(/[_]+/g, ' ').replace(/\s*-\s*/g, ' - ').replace(/\s{2,}/g, ' ').trim();
  return t || 'Libro sin título';
}

const numeroDe = (s) => (/^\d{1,3}\.?$/.test(s.trim()) ? Number(s.trim().replace('.', '')) : null);

// Marca como título los párrafos que lo parecen, cuando el archivo no trae títulos propios.
function marcarPorTexto(bloques) {
  let marcados = 0;
  // cabecera: el lector del formato ha visto, por cómo está puesto en la página, que es un título de capítulo
  // (aunque sea largo u ocupe varias líneas).
  for (const b of bloques) if (b.n === 0 && (b.cabecera || esTituloPorTexto(b.t))) { b.n = 1; marcados++; }
  if (marcados >= 2) return marcados;
  for (const b of bloques) if (b.porTexto) b.n = 0;
  // Números solos y seguidos (1, 2, 3...): capítulos sin nombre.
  const sueltos = bloques.filter((b) => b.n === 0 && numeroDe(b.t) !== null);
  let racha = 0;
  let espero = 1;
  for (const b of sueltos) { if (numeroDe(b.t) === espero) { racha++; espero++; } }
  if (racha >= 3) {
    espero = 1;
    for (const b of bloques) {
      if (b.n === 0 && numeroDe(b.t) === espero) { b.n = 1; b.t = 'Capítulo ' + espero; espero++; marcados++; }
    }
    return marcados;
  }
  // Líneas cortas en mayúsculas, si son pocas y están repartidas.
  const total = bloques.reduce((s, b) => s + b.t.length, 0);
  const mayus = bloques.filter((b) => b.n === 0 && esTituloEnMayusculas(b.t));
  if (mayus.length >= 2 && mayus.length <= 200 && total / mayus.length >= 1500) {
    for (const b of mayus) { b.n = 1; marcados++; }
  }
  return marcados;
}

function porTamano(parrafos, tituloLibro) {
  const total = parrafos.reduce((s, p) => s + p.length, 0);
  if (total < 15000) return [{ titulo: tituloLibro || 'Texto', parrafos }];
  const partes = Math.max(2, Math.round(total / 9000));
  const cada = total / partes;
  const caps = [];
  let actual = [];
  let llevo = 0;
  for (const p of parrafos) {
    actual.push(p);
    llevo += p.length;
    if (llevo >= cada && caps.length < partes - 1) { caps.push(actual); actual = []; llevo = 0; }
  }
  if (actual.length) caps.push(actual);
  return caps.map((ps, i) => ({ titulo: `Parte ${i + 1} de ${caps.length}`, parrafos: ps, automatico: true }));
}

const ROMANO = /^m{0,3}(?:cm|cd|d?c{0,3})(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3})$/;

function tituloLegible(t) {
  let s = t.replace(/\s*\n\s*/g, '. ').replace(/\s{2,}/g, ' ').trim();
  if (s.length > 300) s = s.slice(0, 297).replace(/\s+\S*$/, '') + '…';
  // «CAPÍTULO PRIMERO» -> «Capítulo primero»: en mayúsculas algunas voces lo deletrean.
  const letras = s.replace(/[^\p{L}]/gu, '');
  if (letras.length > 3 && letras === letras.toUpperCase() && letras !== letras.toLowerCase() && !/^[IVXLC]+\.?$/.test(s)) {
    s = s.toLowerCase().replace(/(^|[.:]\s+)(\p{Ll})/gu, (m, a, b) => a + b.toUpperCase());
    // El número romano de «Capítulo iv» vuelve a mayúsculas.
    s = s.replace(/^(\p{L}+\s+)([ivxlcdm]+)(?![\p{L}\p{N}])/iu, (m, a, b) => (b && ROMANO.test(b.toLowerCase()) && RE_CAPITULO.test(m) ? a + b.toUpperCase() : m));
  }
  return s;
}

// Reparte los bloques de un libro en capítulos.
// Devuelve [{ titulo, parrafos }]. Nunca devuelve capítulos sin texto ni una lista vacía si hay texto.
export function montarCapitulos(bloques, { tituloLibro = '' } = {}) {
  const limpios = [];
  for (const b of bloques) {
    const t = limpiar(b.t);
    if (!t || !tieneLetras(t)) continue;
    limpios.push({ t, n: b.n || 0, cabecera: !!b.cabecera });
  }
  if (!limpios.length) return [];

  // Qué nivel de título separa capítulos. Se cuentan los títulos de cada nivel y de los superiores
  // («partes» que contienen «capítulos»): vale el nivel más fino que deje capítulos de un tamaño razonable;
  // si ninguno lo deja, el más importante con el que salgan al menos dos.
  const cuenta = {};
  for (const b of limpios) if (b.n) cuenta[b.n] = (cuenta[b.n] || 0) + 1;
  const totalLetras = limpios.reduce((s, b) => s + b.t.length, 0);
  let nivel = 0;
  let acumulado = 0;
  let primero = 0;
  for (let n = 1; n <= 6; n++) {
    acumulado += cuenta[n] || 0;
    if (acumulado < 2 || !cuenta[n]) continue;
    if (!primero) primero = n;
    if (totalLetras / acumulado >= 1200) nivel = n;
  }
  if (!nivel) nivel = primero;
  if (nivel) {
    // El título del libro (único en su nivel y antes del primer capítulo) no abre capítulo: se lee como texto.
    for (const b of limpios) {
      if (b.n === nivel) break;
      if (b.n > 0 && b.n < nivel && cuenta[b.n] === 1) b.n = 0;
    }
  }
  if (!nivel) {
    for (const b of limpios) if (b.n === 0) b.porTexto = true;
    const propios = limpios.filter((b) => b.n > 0);
    if (marcarPorTexto(limpios) >= 2) {
      // Los títulos sueltos del archivo (el del libro, por ejemplo) pasan a ser texto normal.
      for (const b of propios) b.n = 0;
      nivel = 1;
    } else {
      for (const b of limpios) b.n = 0;
    }
  }

  if (!nivel) return porTamano(limpios.map((b) => b.t), tituloLibro);

  const caps = [];
  let actual = { titulo: '', parrafos: [] };
  for (const b of limpios) {
    if (b.n > 0 && b.n <= nivel) {
      if (actual.parrafos.length) { caps.push(actual); actual = { titulo: tituloLegible(b.t), parrafos: [] }; }
      // Dos títulos seguidos («Primera parte» y «Capítulo 1») se juntan en uno.
      else actual.titulo = actual.titulo ? actual.titulo.replace(/[.:]$/, '') + '. ' + tituloLegible(b.t) : tituloLegible(b.t);
    } else {
      actual.parrafos.push(b.t);
    }
  }
  if (actual.parrafos.length) caps.push(actual);
  else if (actual.titulo && caps.length) caps[caps.length - 1].parrafos.push(actual.titulo); // título final sin texto: se lee como cierre

  if (!caps.length) return porTamano(limpios.map((b) => b.t), tituloLibro);
  if (!caps[0].titulo) caps[0].titulo = 'Inicio';

  // Demasiados «capítulos» diminutos: los títulos eran otra cosa (entradas de diccionario, listas...).
  const total = caps.reduce((s, c) => s + c.parrafos.reduce((x, p) => x + p.length, 0), 0);
  if (caps.length > 60 && total / caps.length < 350) {
    return porTamano(limpios.map((b) => b.t), tituloLibro);
  }
  return caps;
}

// Deja listo el resultado de cualquier lector de formato: capítulos limpios y con su cuenta de letras.
export function rematar(resultado, nombreArchivo) {
  const titulo = limpiar(resultado.titulo || '').replace(/\n/g, ' ') || tituloDesdeArchivo(nombreArchivo);
  let capitulos = resultado.capitulos;
  if (!capitulos) capitulos = montarCapitulos(resultado.bloques || [], { tituloLibro: titulo });
  const limpiosCaps = [];
  for (const c of capitulos) {
    const parrafos = (c.parrafos || []).map(limpiar).filter((p) => p && tieneLetras(p));
    if (!parrafos.length) continue;
    const t = limpiar(c.titulo || '').replace(/\n/g, ' ');
    limpiosCaps.push({ titulo: t || `Capítulo ${limpiosCaps.length + 1}`, parrafos, letras: parrafos.reduce((s, p) => s + p.length, 0) });
  }
  return {
    titulo: titulo.length > 150 ? titulo.slice(0, 147) + '…' : titulo,
    autor: limpiar(resultado.autor || '').replace(/\n/g, ' ').slice(0, 120),
    capitulos: limpiosCaps,
    letras: limpiosCaps.reduce((s, c) => s + c.letras, 0),
    avisos: resultado.avisos || [],
  };
}
