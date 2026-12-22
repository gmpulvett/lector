// Prueba, en un navegador de verdad, que cada formato de libro se lee bien: capítulos, títulos y texto entero.
// Uso: node pruebas/servidor.mjs 8765 . (en otra ventana) y después node pruebas/formatos.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire('/opt/npm-tools/node_modules/');
const { chromium } = require('playwright');
const libro = JSON.parse(readFileSync(new URL('./libros/libro.json', import.meta.url), 'utf8'));
let fallos = 0, hechas = 0;
const bien = (c, t) => { hechas++; console.log((c ? '  bien   ' : '  FALLO  ') + t); if (!c) fallos++; };
const plano = (caps) => caps.map((c) => c.parrafos.join(' ')).join(' ').replace(/\s+/g, ' ').trim();
const esperado = plano(libro.capitulos);
const TIT = libro.capitulos.map((c) => c.titulo);

const nav = await chromium.launch();
const p = await nav.newPage();
const errores = [];
p.on('console', (m) => { if (m.type() === 'error') errores.push(m.text().slice(0, 200)); });
p.on('pageerror', (e) => errores.push(e.message));
await p.goto('http://127.0.0.1:8765/pruebas/formatos.html');
await p.waitForFunction(() => window.listo, null, { timeout: 30000 });
const leer = (archivo, nombre) => p.evaluate(([a, n]) => window.leer(a, n), [archivo, nombre]);

// repetido: cada párrafo del libro sale tantas veces seguidas (los PDF de prueba lo repiten para ocupar varias páginas).
async function comprobar(etiqueta, archivo, { inicio = 'cualquiera', autor = 'Aurelia Montenegro', titulo = 'El faro de los libros', nombre, repetido = 1, textoIgual = true } = {}) {
  console.log(etiqueta);
  const r = await leer(archivo, nombre);
  if (!r.bien) { bien(false, `se lee sin error (${r.error})`); return null; }
  const caps = r.libro.capitulos;
  const conInicio = caps.length === 9;
  const propios = conInicio ? caps.slice(1) : caps;
  bien(propios.length === 8, `8 capítulos${conInicio ? ' más lo de antes del primero' : ''} (salen ${caps.length}: ${caps.map((c) => c.titulo).join(' | ').slice(0, 200)})`);
  bien(propios.every((c, i) => c.titulo === TIT[i]), 'títulos de los capítulos');
  if (inicio === 'si') bien(conInicio, 'la portada va aparte, antes del capítulo 1');
  if (inicio === 'no') bien(!conInicio, 'no hay nada antes del capítulo 1');
  if (textoIgual) {
    let quiero = esperado;
    if (repetido > 1) quiero = plano(libro.capitulos.map((c) => ({ parrafos: Array.from({ length: repetido }, () => c.parrafos).flat() })));
    const sale = plano(propios);
    bien(sale === quiero, 'el texto sale entero, sin cortes ni repeticiones' + (sale === quiero ? '' : `\n      quiero: ${quiero.slice(0, 300)}\n      sale:   ${sale.slice(0, 300)}`));
  }
  bien(r.libro.titulo === titulo, `título del libro: «${r.libro.titulo}»`);
  if (autor !== null) bien(r.libro.autor === autor, `autor: «${r.libro.autor}»`);
  bien(r.libro.letras === caps.reduce((s, c) => s + c.letras, 0) && r.libro.letras > 3000, `cuenta de letras (${r.libro.letras}) en ${r.ms} ms`);
  return r;
}

await comprobar('HTML', 'libro.html', { inicio: 'si', autor: '' });
await comprobar('EPUB 3, un archivo por capítulo', 'libro.epub', { inicio: 'si' });
await comprobar('EPUB 2, con índice antiguo', 'libro-epub2.epub', { inicio: 'si' });
await comprobar('EPUB con todo en un solo archivo', 'libro-un-archivo.epub', { inicio: 'si' });
await comprobar('Word (DOCX) con estilos de título', 'libro.docx', { inicio: 'si', textoIgual: false });
await comprobar('Word (DOCX) sin estilos: capítulos por el texto', 'libro-sin-estilos.docx', { inicio: 'no', autor: '', titulo: 'Mi novela', nombre: 'Mi novela.docx' });
await comprobar('ODT', 'libro.odt', { inicio: 'si', autor: 'Aurelia Montenegro' });
await comprobar('FB2', 'libro.fb2', { inicio: 'no' });
await comprobar('TXT', 'libro.txt', { inicio: 'si', autor: '', titulo: 'El faro', nombre: 'El faro.txt' });
await comprobar('Sin extensión, pero es un EPUB', 'libro.epub', { inicio: 'si', nombre: 'descarga' });
const pdf = await comprobar('PDF con texto: cabeceras, números de página y palabras cortadas', 'libro.pdf', { inicio: 'si', repetido: 3 });
const pdfIndice = await comprobar('PDF con índice propio', 'libro-con-indice.pdf', { inicio: 'si', repetido: 3 });

console.log('Word: la tabla del final se lee por filas');
{
  const r = await leer('libro.docx');
  const ultimo = r.libro.capitulos[r.libro.capitulos.length - 1].parrafos;
  bien(ultimo.includes('Año, Préstamos') && ultimo.includes('1923, 412'), 'filas de la tabla: ' + ultimo.slice(-2).join(' | '));
}

console.log('PDF escaneado: se reconoce el texto de las páginas');
{
  const r = await leer('libro-escaneado.pdf', 'Escaneado de prueba.pdf');
  if (!r.bien) bien(false, 'se lee sin error: ' + r.error);
  else {
    const caps = r.libro.capitulos;
    bien(r.libro.reconocidas === 3 && r.libro.paginas === 3, `tres páginas reconocidas en ${r.ms} ms`);
    bien(caps.length === 3 && caps.every((c, i) => c.titulo === TIT[i]), 'capítulos reconocidos por el tamaño de la letra: ' + caps.map((c) => c.titulo).join(' | '));
    const sale = plano(caps).toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').split(' ');
    const quiero = plano(libro.capitulos.slice(0, 3)).toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').split(' ');
    const faltan = quiero.filter((w) => !sale.includes(w));
    bien(faltan.length <= quiero.length * 0.03, `palabras mal reconocidas: ${faltan.length} de ${quiero.length} (${faltan.slice(0, 8).join(', ')})`);
    bien(!/\b1\b\s*$/.test(caps[0].parrafos[caps[0].parrafos.length - 1]), 'el número de página no se lee');
  }
}

console.log('Archivos que no son libros o no se pueden leer');
{
  const casos = [
    ['foto.jpg', [0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3], /imagen/i],
    ['viejo.doc', [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1], /Word antiguo/],
    ['kindle.mobi', Array.from('xxxxBOOKMOBI').map((c) => c.charCodeAt(0)), /Kindle/],
    ['roto.pdf', Array.from('%PDF-1.4 esto no es un pdf').map((c) => c.charCodeAt(0)), /dañado|no se puede leer/],
    ['vacio.txt', [], /vacío/],
    ['cosa.bin', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 0, 0, 1], /No reconozco/],
  ];
  for (const [nombre, bytes, espero] of casos) {
    const r = await p.evaluate(async ([n, b]) => {
      const { leerArchivo } = await import('../js/importar.js');
      try { await leerArchivo(new File([new Uint8Array(b)], n)); return 'sin error'; } catch (e) { return e.message; }
    }, [nombre, bytes]);
    bien(espero.test(r), `${nombre}: «${r}»`);
  }
}
bien(errores.filter((e) => !/Failed to load resource|roto|Invalid PDF|Warning/i.test(e)).length === 0, 'sin errores de consola: ' + errores.join(' | ').slice(0, 300));
await nav.close();
console.log(fallos ? `\nHAY ${fallos} FALLOS de ${hechas}` : `\nTodo bien: ${hechas} comprobaciones`);
process.exit(fallos ? 1 : 0);
