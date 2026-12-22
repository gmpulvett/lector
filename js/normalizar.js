// Prepara el texto para leerlo en voz alta en español:
// números, horas, fechas, porcentajes, abreviaturas, comillas, rayas de diálogo...
// y lo parte en frases y en trozos cómodos para la voz.
// No depende del navegador: se usa igual en la página y en las pruebas.

const UNI = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez',
  'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve',
  'veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis',
  'veintisiete', 'veintiocho', 'veintinueve'];
const DEC = ['', '', 'veinte', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
const CEN = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos',
  'setecientos', 'ochocientos', 'novecientos'];

// forma: 'uno' (número suelto), 'un' (delante de nombre masculino), 'una' (delante de nombre femenino)
function menosDeMil(n, forma) {
  if (n === 0) return '';
  if (n === 100) return 'cien';
  const out = [];
  const c = Math.floor(n / 100);
  const r = n % 100;
  if (c) out.push(forma === 'una' ? CEN[c].replace(/os$/, 'as') : CEN[c]);
  if (r) {
    if (r < 30) {
      let u = UNI[r];
      if (r === 1) u = forma === 'un' ? 'un' : forma === 'una' ? 'una' : 'uno';
      if (r === 21) u = forma === 'un' ? 'veintiún' : forma === 'una' ? 'veintiuna' : 'veintiuno';
      out.push(u);
    } else {
      const d = Math.floor(r / 10);
      const u = r % 10;
      let unidad = UNI[u];
      if (u === 1) unidad = forma === 'un' ? 'un' : forma === 'una' ? 'una' : 'uno';
      out.push(DEC[d] + (u ? ' y ' + unidad : ''));
    }
  }
  return out.join(' ');
}

// Entero no negativo (hasta 999.999.999.999) a palabras.
export function numeroALetras(n, forma = 'uno') {
  n = Math.floor(Math.abs(Number(n)));
  if (!Number.isFinite(n)) return '';
  if (n === 0) return 'cero';
  const out = [];
  const millones = Math.floor(n / 1e6);
  const resto = n % 1e6;
  if (millones) {
    if (millones === 1) out.push('un millón');
    else out.push(numeroALetras(millones, 'un') + ' millones');
  }
  const miles = Math.floor(resto / 1000);
  const unidades = resto % 1000;
  if (miles) {
    if (miles === 1) out.push('mil');
    else out.push(menosDeMil(miles, forma === 'una' ? 'una' : 'un') + ' mil');
  }
  if (unidades) out.push(menosDeMil(unidades, forma));
  return out.join(' ');
}

function digitoADigito(s) {
  return s.split('').map((d) => UNI[Number(d)]).join(' ');
}

const FEMENINOS = new Set(('peseta pesetas persona personas página páginas hora horas semana semanas vez veces ' +
  'libra libras milla millas tonelada toneladas hectárea hectáreas palabra palabras línea líneas mujer mujeres ' +
  'niña niñas copia copias casa casas calle calles ciudad ciudades noche noches tarde tardes mañana mañanas ' +
  'década décadas parte partes pieza piezas unidad unidades familia familias carta cartas vida vidas moneda monedas ' +
  'corona coronas lira liras obra obras novela novelas historia historias canción canciones película películas ' +
  'foto fotos décima décimas centésima centésimas milésima milésimas gota gotas cucharada cucharadas taza tazas ' +
  'botella botellas caja cajas mesa mesas silla sillas puerta puertas ventana ventanas habitación habitaciones ' +
  'planta plantas yarda yardas pulgada pulgadas onza onzas caloría calorías generación generaciones edición ediciones ' +
  'versión versiones temporada temporadas jornada jornadas ronda rondas partida partidas jugada jugadas ' +
  'milésimas leguas legua varas vara arrobas fanegas fanega').split(' '));

// Palabras que, detrás de un número, no piden «un» sino «uno»: «el 1 de mayo».
const NO_APOCOPAN = new Set(('de del y o u e a al en por para con sin que como pero ni si se es era fue son ' +
  'más menos entre hasta desde sobre contra según cuando donde no ya').split(' '));

function formaSegunSiguiente(siguiente) {
  if (!siguiente) return 'uno';
  const w = siguiente.toLowerCase();
  if (NO_APOCOPAN.has(w)) return 'uno';
  if (FEMENINOS.has(w)) return 'una';
  return 'un';
}

function leerDecimales(dec) {
  if (dec.length > 3) return digitoADigito(dec);
  const m = /^(0*)(\d*)$/.exec(dec);
  const ceros = m[1].split('').map(() => 'cero');
  if (m[2]) ceros.push(numeroALetras(Number(m[2])));
  return ceros.join(' ');
}

function leerEntero(s, forma) {
  if (s.length > 12) return digitoADigito(s);
  if (s.length > 1 && s[0] === '0') return digitoADigito(s);
  if (s.length >= 8) return digitoADigito(s); // teléfonos, códigos largos
  return numeroALetras(Number(s), forma);
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre',
  'octubre', 'noviembre', 'diciembre'];

const ORDINALES = { 1: 'primer', 2: 'segund', 3: 'tercer', 4: 'cuart', 5: 'quint', 6: 'sext', 7: 'séptim',
  8: 'octav', 9: 'noven', 10: 'décim' };

// [abreviatura, lectura, puede cerrar frase]
const ABREVIATURAS = [
  ['EE. UU.', 'Estados Unidos', true], ['EE.UU.', 'Estados Unidos', true], ['EEUU', 'Estados Unidos', false],
  ['p. ej.', 'por ejemplo', false], ['p.ej.', 'por ejemplo', false],
  ['a. C.', 'antes de Cristo', true], ['a.C.', 'antes de Cristo', true],
  ['d. C.', 'después de Cristo', true], ['d.C.', 'después de Cristo', true],
  ['Sres.', 'señores', false], ['Sras.', 'señoras', false], ['Srta.', 'señorita', false],
  ['Sra.', 'señora', false], ['Sr.', 'señor', false],
  ['Dra.', 'doctora', false], ['Dr.', 'doctor', false], ['Dña.', 'doña', false],
  ['Uds.', 'ustedes', true], ['Ud.', 'usted', true], ['Vd.', 'usted', true],
  ['Prof.', 'profesor', false], ['Lic.', 'licenciado', false], ['Ing.', 'ingeniero', false],
  ['Gral.', 'general', false], ['Cap.', 'capítulo', false], ['cap.', 'capítulo', false],
  ['págs.', 'páginas', false], ['pág.', 'página', false], ['núm.', 'número', false],
  ['n.º', 'número', false], ['nº', 'número', false], ['Nº', 'número', false], ['N.º', 'número', false],
  ['vol.', 'volumen', false], ['aprox.', 'aproximadamente', true], ['tel.', 'teléfono', false],
  ['Avda.', 'avenida', false], ['Av.', 'avenida', false], ['etc.', 'etcétera', true],
];

const UNIDADES_MEDIDA = [
  ['km/h', 'kilómetro por hora', 'kilómetros por hora'], ['km²', 'kilómetro cuadrado', 'kilómetros cuadrados'],
  ['m²', 'metro cuadrado', 'metros cuadrados'], ['km', 'kilómetro', 'kilómetros'], ['kg', 'kilo', 'kilos'],
  ['cm', 'centímetro', 'centímetros'], ['mm', 'milímetro', 'milímetros'], ['ml', 'mililitro', 'mililitros'],
  ['°C', 'grado', 'grados'], ['ºC', 'grado', 'grados'], ['°', 'grado', 'grados'],
];

function escapar(s) { return s.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&'); }

const LETRA = '\\p{L}';

export function normalizarTexto(texto) {
  let t = String(texto || '').normalize('NFC');
  t = t.replace(/[\u00A0\u2007\u202F\u2009\u200A]/g, ' ').replace(/[\u200B\u200C\u200D\uFEFF\u00AD]/g, '');
  t = t.replace(/\r\n?/g, '\n');

  // Abreviaturas.
  for (const [abr, lectura, cierra] of ABREVIATURAS) {
    const fin = /[\p{L}\p{N}]$/u.test(abr) ? `(?![${LETRA}\\p{N}])` : '';
    const re = new RegExp(`(^|[^${LETRA}\\p{N}])${escapar(abr)}${fin}(\\s+[¿¡«"“—-]?\\p{Lu})?`, 'gu');
    t = t.replace(re, (m, antes, despues) => antes + lectura + (despues ? (cierra ? '.' : '') + despues : ''));
  }

  // Fechas 14/03/1923 o 14-03-1923.
  t = t.replace(/\b(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})\b/g, (m, d, mes, a) => {
    const mi = Number(mes);
    if (mi < 1 || mi > 12 || Number(d) < 1 || Number(d) > 31) return m;
    return `${Number(d)} de ${MESES[mi - 1]} de ${a}`;
  });

  // Horas 8:30, 19:45:10.
  t = t.replace(/(^|[^\d:])(\d{1,2}):(\d{2})(?::(\d{2}))?(?![\d:])(\s?(?:h\b|horas\b))?/g, (m, antes, h, mi, s, yaHoras) => {
    const hh = Number(h), mm = Number(mi);
    if (hh > 24 || mm > 59) return m;
    let out = hh === 1 ? 'una' : hh === 21 ? 'veintiuna' : numeroALetras(hh);
    if (mm === 0) out += ' horas';
    else if (mm < 10) out += ' cero ' + numeroALetras(mm);
    else out += ' ' + numeroALetras(mm);
    if (s) out += ' y ' + numeroALetras(Number(s)) + ' segundos';
    return antes + out;
  });

  // Ordinales 1.º, 2.ª, 3º, 4ª.
  t = t.replace(/\b(\d{1,2})\.?([ºª])(?![cC])/g, (m, n, marca) => {
    const base = ORDINALES[Number(n)];
    if (!base) return n;
    return base + (marca === 'ª' ? 'a' : 'o');
  });

  // Fracciones corrientes.
  t = t.replace(/(^|[^\d\/])1\/2(?![\d\/])/g, '$1un medio').replace(/(^|[^\d\/])1\/4(?![\d\/])/g, '$1un cuarto')
    .replace(/(^|[^\d\/])3\/4(?![\d\/])/g, '$1tres cuartos').replace(/(^|[^\d\/])1\/3(?![\d\/])/g, '$1un tercio')
    .replace(/(^|[^\d\/])2\/3(?![\d\/])/g, '$1dos tercios');

  // Unidades de medida detrás de una cifra.
  for (const [u, singular, plural] of UNIDADES_MEDIDA) {
    const re = new RegExp(`(\\d)\\s?${escapar(u)}(?![${LETRA}\\d])`, 'gu');
    t = t.replace(re, (m, d, pos, todo) => {
      const antes = todo.slice(Math.max(0, pos - 12), pos + 1);
      const uno = /(^|[^\d.,])1$/.test(antes);
      return d + ' ' + (uno ? singular : plural);
    });
  }

  // Porcentajes y monedas.
  t = t.replace(/(\d)\s?%/g, '$1 por ciento');
  t = t.replace(/(\d)\s?€/g, '$1 euros').replace(/€\s?(\d[\d.,]*)/g, '$1 euros');
  t = t.replace(/(?:US)?\$\s?(\d[\d.,]*\d|\d)/g, '$1 dólares').replace(/(\d)\s?\$/g, '$1 dólares');
  t = t.replace(/(\d)\s?£/g, '$1 libras').replace(/£\s?(\d[\d.,]*\d|\d)/g, '$1 libras');

  // Signos entre cifras.
  t = t.replace(/(\d)\s?\+\s?(\d)/g, '$1 más $2').replace(/(\d)\s?=\s?(\d)/g, '$1 igual a $2')
    .replace(/(\d)\s?[×x]\s?(\d)/g, '$1 por $2');

  // Rangos: «páginas 12-15», «1939-1945».
  t = t.replace(/(^|[^\d\-–])(\d{1,4})[-–](\d{1,4})(?![\d\-–])/g, '$1$2 a $3');

  // Números.
  const reNumero = /\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d{1,3}(?:,\d{3})+(?:\.\d+)?(?!\d)|\d+,\d+|\d+\.\d+|\d+/g;
  t = t.replace(reNumero, (m, pos, todo) => {
    const resto = todo.slice(pos + m.length);
    const sig = /^\s+([\p{L}]+)/u.exec(resto);
    const forma = formaSegunSiguiente(sig && sig[1]);
    let entero = m, decimales = '', separador = '';
    if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(m)) {
      [entero, decimales = ''] = m.split(',');
      entero = entero.replace(/\./g, '');
      separador = 'coma';
    } else if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(m)) {
      [entero, decimales = ''] = m.split('.');
      entero = entero.replace(/,/g, '');
      separador = 'punto';
    } else if (m.includes(',')) {
      [entero, decimales] = m.split(',');
      separador = 'coma';
    } else if (m.includes('.')) {
      [entero, decimales] = m.split('.');
      separador = 'punto';
    }
    if (decimales) return `${leerEntero(entero, 'uno')} ${separador} ${leerDecimales(decimales)}`;
    return leerEntero(entero, forma);
  });

  // «un uno» no existe: «1 millón» ya sale bien; arreglos menores.
  t = t.replace(/\buno (millón|millones|mil)\b/g, 'un $1');

  // Símbolos sueltos.
  t = t.replace(/\s&\s/g, ' y ').replace(/@/g, ' arroba ');

  // Comillas: no se leen.
  t = t.replace(/[«»“”„‟"]/g, '');
  t = t.replace(/(^|[\s(¿¡])[‘’'](?=[\p{L}])/gu, '$1').replace(/([\p{L}.,;:!?])[‘’'](?=$|[\s.,;:!?)])/gu, '$1');

  // Puntos suspensivos.
  t = t.replace(/…/g, '...').replace(/\.{2,}/g, '...');
  t = t.replace(/^\s*\.\.\.\s*/gm, '');
  t = t.replace(/\.\.\.(?=\s*[,;:])/g, '');
  t = t.replace(/\.\.\.\s+(?=[\p{Ll}])/gu, ', ');
  t = t.replace(/([?!])\.\.\./g, '$1').replace(/\.\.\./g, '.');

  // Rayas de diálogo e incisos.
  t = t.replace(/[–―]/g, '—');
  t = t.replace(/(^|\n)\s*—\s*/g, '$1');
  t = t.replace(/([.?!])\s+—\s*(?=[¿¡]?\p{Lu})/gu, '$1 ');
  t = t.replace(/([?!])\s*—\s*(?=\p{Ll})/gu, '$1 ');
  t = t.replace(/—\s*(?=[.,;:!?])/g, '');
  t = t.replace(/\s+—\s*|\s*—\s+/g, ', ');
  t = t.replace(/—/g, ', ');

  // Paréntesis y corchetes: pausas.
  t = t.replace(/\s*[(\[]\s*/g, ', ').replace(/\s*[)\]]\s*/g, ', ');

  // Limpieza.
  t = t.replace(/!{2,}/g, '!').replace(/\?{2,}/g, '?');
  t = t.replace(/[ \t]+/g, ' ');
  t = t.replace(/\s+([,.;:!?])/g, '$1');
  t = t.replace(/,\s*,+/g, ',').replace(/,\s*([.;:!?])/g, '$1').replace(/([.;:!?])\s*,/g, '$1');
  t = t.replace(/([¿¡])\s*,\s*/g, '$1').replace(/\.\s*\./g, '.');
  t = t.replace(/(^|\n)\s*[,;:]\s*/g, '$1');
  t = t.replace(/ *\n */g, '\n').trim();
  return t;
}

// Parte un texto ya normalizado en frases.
export function partirEnFrases(texto) {
  const frases = [];
  for (const linea of String(texto).split(/\n+/)) {
    const l = linea.trim();
    if (!l) continue;
    let inicio = 0;
    const re = /[.?!]+(?=\s+[¿¡]?[\p{Lu}\d])/gu;
    let m;
    while ((m = re.exec(l))) {
      const fin = m.index + m[0].length;
      const trozo = l.slice(inicio, fin).trim();
      // Iniciales («J. R. Jiménez»): una sola letra mayúscula antes del punto no cierra frase.
      if (/(^|[\s.])\p{Lu}\.$/u.test(trozo) && m[0] === '.') continue;
      if (trozo) frases.push(trozo);
      inicio = fin;
    }
    const cola = l.slice(inicio).trim();
    if (cola) frases.push(cola);
  }
  return frases;
}

function partirFraseLarga(frase, maximo) {
  if (frase.length <= maximo) return [frase];
  const medio = frase.length / 2;
  const candidatos = [/[;:]\s/g, /,\s/g, /\s(?=(?:y|o|pero|que|porque|aunque)\s)/g, /\s/g];
  for (const re of candidatos) {
    let mejor = -1;
    let dist = Infinity;
    let m;
    while ((m = re.exec(frase))) {
      const pos = m.index + (/^[;:,]/.test(m[0]) ? 1 : 0); // corta después del signo
      if (pos < 20 || pos > frase.length - 20) continue;
      const d = Math.abs(pos - medio);
      if (d < dist) { dist = d; mejor = pos; }
    }
    if (mejor > 0 && dist < frase.length * 0.35) {
      return [
        ...partirFraseLarga(frase.slice(0, mejor).trim(), maximo),
        ...partirFraseLarga(frase.slice(mejor).trim(), maximo),
      ];
    }
  }
  return [frase];
}

// Junta frases muy cortas y parte las muy largas. Devuelve trozos listos para la voz.
export function agruparFrases(frases, { minimo = 60, maximo = 260 } = {}) {
  const partes = [];
  for (const f of frases) partes.push(...partirFraseLarga(f, Math.round(maximo * 1.25)));
  const out = [];
  let actual = '';
  for (const f of partes) {
    if (!actual) { actual = f; continue; }
    if (actual.length < minimo && actual.length + 1 + f.length <= maximo) actual += ' ' + f;
    else if (f.length < minimo / 2 && actual.length + 1 + f.length <= maximo) actual += ' ' + f;
    else { out.push(actual); actual = f; }
  }
  if (actual) out.push(actual);
  return out;
}

// Texto de una parte (párrafo o capítulo corto) -> trozos listos para sintetizar.
export function prepararTrozos(texto, opciones) {
  return agruparFrases(partirEnFrases(normalizarTexto(texto)), opciones);
}

// Pausas, en segundos, que se añaden detrás de cada unidad (a velocidad normal).
export const PAUSAS = { frase: 0.42, inciso: 0.12, titulo: 0.8, parte: 0.95 };

// Plan de lectura de un texto dividido en partes: [{ titulo, texto }].
// Devuelve:
//   unidades: lo que se sintetiza de una vez (una frase, más o menos): { texto, parte, pausa }
//   bloques:  lo que suena de una vez (varias unidades seguidas):     { parte, unidades: [índices], letras }
// Cada parte empieza siempre en un bloque nuevo, y sus dos primeros bloques son cortos
// para que la voz arranque pronto al saltar a ella.
export function planificar(partes, { maximoUnidad = 220, letrasPorBloque = 280 } = {}) {
  const unidades = [];
  const bloques = [];
  partes.forEach((p, parte) => {
    const titulo = normalizarTexto(p.titulo || '');
    if (titulo) {
      unidades.push({ texto: /[.?!]$/.test(titulo) ? titulo : titulo + '.', parte, pausa: PAUSAS.titulo, titulo: true });
      bloques.push({ parte, unidades: [unidades.length - 1], letras: titulo.length });
    }
    const trozos = prepararTrozos(p.texto || '', { minimo: 25, maximo: maximoUnidad });
    let bloque = null;
    let deLaParte = 0;
    trozos.forEach((texto, k) => {
      const ultima = k === trozos.length - 1;
      const pausa = ultima ? PAUSAS.parte : /[.?!]$/.test(texto) ? PAUSAS.frase : PAUSAS.inciso;
      unidades.push({ texto, parte, pausa });
      if (!bloque) { bloque = { parte, unidades: [], letras: 0 }; bloques.push(bloque); deLaParte++; }
      bloque.unidades.push(unidades.length - 1);
      bloque.letras += texto.length;
      // El primer bloque de texto de cada parte lleva una sola unidad.
      if (deLaParte === 1 || bloque.letras >= letrasPorBloque) bloque = null;
    });
  });
  return { unidades, bloques };
}
