// Libros en RTF (texto con formato de los procesadores de textos antiguos).

// Grupos que no son texto del libro.
const DESTINOS_FUERA = new Set(['fonttbl', 'colortbl', 'stylesheet', 'pict', 'object', 'objdata', 'header', 'headerl', 'headerr', 'headerf',
  'footer', 'footerl', 'footerr', 'footerf', 'footnote', 'fldinst', 'themedata', 'colorschememapping', 'latentstyles', 'datastore',
  'generator', 'listtable', 'listoverridetable', 'rsidtbl', 'mmathpr', 'xmlnstbl', 'pgdsctbl', 'operator', 'company', 'creatim',
  'revtim', 'printim', 'buptim', 'comment', 'doccomm', 'keywords', 'subject', 'category', 'manager', 'hlinkbase', 'revtbl',
  'fontemb', 'fontfile', 'filetbl', 'bkmkstart', 'bkmkend', 'shpinst', 'nonshppict', 'annotation', 'atnid', 'atnauthor', 'xe', 'tc',
  'private', 'wgrffmtfilter', 'listpicture', 'pnseclvl', 'info']);

const SIGNOS = { emdash: '—', endash: '–', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”', bullet: '•', emspace: ' ',
  enspace: ' ', qmspace: ' ', tab: ' ', cell: ', ', nestcell: ', ' };

export function leerRtf(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const s = new TextDecoder('windows-1252').decode(b);
  if (!/^\s*\{\\rtf/.test(s)) throw new Error('No parece un archivo RTF.');

  let pagina = 'windows-1252';
  const descodificador = () => { try { return new TextDecoder(pagina); } catch (e) { return new TextDecoder('windows-1252'); } };
  const bloques = [];
  const meta = { title: '', author: '' };
  let texto = '';
  let letras = 0;           // letras del párrafo en curso
  let negritas = 0;         // cuántas de ellas en negrita
  let cuerpoMayor = 0;      // tamaño de letra mayor del párrafo
  const tamanos = new Map(); // tamaño -> letras, para saber cuál es el del texto corriente
  let pendientes = [];      // bytes \'hh seguidos, que se descodifican juntos
  const pila = [];
  let g = { fuera: false, uc: 1, negrita: false, cuerpo: 24, meta: null };
  let saltar = 0;           // caracteres que hay que ignorar tras un \uN

  const soltarBytes = () => {
    if (!pendientes.length) return;
    const t = descodificador().decode(new Uint8Array(pendientes));
    pendientes = [];
    poner(t);
  };
  function poner(t) {
    if (!t) return;
    if (g.meta) { meta[g.meta] += t; return; }
    if (g.fuera) return;
    texto += t;
    const n = t.replace(/\s/g, '').length;
    letras += n;
    if (g.negrita) negritas += n;
    if (n) { cuerpoMayor = Math.max(cuerpoMayor, g.cuerpo); tamanos.set(g.cuerpo, (tamanos.get(g.cuerpo) || 0) + n); }
  }
  const cerrarParrafo = () => {
    soltarBytes();
    const t = texto.trim();
    if (t) bloques.push({ t, n: 0, cuerpo: cuerpoMayor, negrita: letras > 0 && negritas === letras });
    texto = ''; letras = 0; negritas = 0; cuerpoMayor = 0;
  };

  let i = 0;
  const n = s.length;
  while (i < n) {
    const c = s[i];
    if (c === '{') { soltarBytes(); pila.push(g); g = Object.assign({}, g); i++; continue; }
    if (c === '}') { soltarBytes(); g = pila.pop() || g; i++; continue; }
    if (c === '\\') {
      const sig = s[i + 1];
      if (sig === "'") {
        const v = parseInt(s.substr(i + 2, 2), 16);
        i += 4;
        if (saltar > 0) { saltar--; continue; }
        if (!Number.isNaN(v)) pendientes.push(v);
        continue;
      }
      soltarBytes();
      if (sig === '\\' || sig === '{' || sig === '}') { i += 2; if (saltar > 0) saltar--; else poner(sig); continue; }
      if (sig === '~') { i += 2; poner(' '); continue; }
      if (sig === '_') { i += 2; poner('-'); continue; }
      if (sig === '-' || sig === '|' || sig === ':') { i += 2; continue; }
      if (sig === '*') { g.fuera = true; i += 2; continue; }
      if (sig === '\n' || sig === '\r') { i += 2; cerrarParrafo(); continue; }
      const m = /^([a-zA-Z]+)(-?\d+)? ?/.exec(s.slice(i + 1, i + 60));
      if (!m) { i += 2; continue; }
      i += 1 + m[0].length;
      const palabra = m[1];
      const valor = m[2] !== undefined ? Number(m[2]) : null;
      if (palabra === 'u' && valor !== null) {
        poner(String.fromCharCode(valor < 0 ? valor + 65536 : valor));
        saltar = g.uc;
        continue;
      }
      saltar = 0;
      if (palabra === 'par' || palabra === 'sect' || palabra === 'page' || palabra === 'row') cerrarParrafo();
      else if (palabra === 'line') poner('\n');
      else if (SIGNOS[palabra]) poner(SIGNOS[palabra]);
      else if (palabra === 'uc') g.uc = valor === null ? 1 : valor;
      else if (palabra === 'b') g.negrita = valor !== 0;
      else if (palabra === 'fs' && valor) g.cuerpo = valor;
      else if (palabra === 'plain') { g.negrita = false; g.cuerpo = 24; }
      else if (palabra === 'ansicpg' && valor) pagina = valor === 65001 ? 'utf-8' : valor === 10000 ? 'macintosh' : 'windows-' + valor;
      else if (palabra === 'mac') pagina = 'macintosh';
      else if (palabra === 'title' || palabra === 'author') { g.meta = palabra; g.fuera = false; }
      else if (DESTINOS_FUERA.has(palabra.toLowerCase())) { g.fuera = true; g.meta = null; }
      continue;
    }
    if (c === '\n' || c === '\r') { i++; continue; }
    if (saltar > 0) { saltar--; i++; continue; }
    soltarBytes();
    // Trozo de texto corriente hasta el siguiente signo de control.
    let j = i + 1;
    while (j < n && s[j] !== '\\' && s[j] !== '{' && s[j] !== '}' && s[j] !== '\n' && s[j] !== '\r') j++;
    poner(s.slice(i, j));
    i = j;
  }
  cerrarParrafo();

  // Títulos: párrafos cortos con letra claramente mayor que la del texto corriente.
  let corriente = 24;
  let mas = 0;
  for (const [tam, cuantas] of tamanos) if (cuantas > mas) { mas = cuantas; corriente = tam; }
  for (const bl of bloques) {
    if (bl.t.length <= 120 && !bl.t.includes('\n')) {
      if (bl.cuerpo >= corriente * 1.45) bl.n = 1;
      else if (bl.cuerpo >= corriente * 1.15) bl.n = 2;
    }
    delete bl.cuerpo; delete bl.negrita;
  }
  return { titulo: meta.title.trim(), autor: meta.author.trim(), bloques };
}
