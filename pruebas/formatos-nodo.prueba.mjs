// Pruebas de los lectores de formato que no necesitan navegador: TXT, Markdown y RTF.
import { readFileSync } from 'node:fs';
import { leerTexto, leerMarkdown, descodificar } from '../js/formatos/texto.js';
import { leerRtf } from '../js/formatos/rtf.js';
import { rematar, unirLineas, montarCapitulos, esTituloPorTexto, limpiar } from '../js/formatos/comun.js';

const D = new URL('./libros/', import.meta.url);
const libro = JSON.parse(readFileSync(new URL('libro.json', D), 'utf8'));
const bytes = (n) => new Uint8Array(readFileSync(new URL(n, D)));
let fallos = 0, hechas = 0;
const bien = (c, t) => { hechas++; if (!c) { fallos++; console.log('FALLO  ' + t); } };
const plano = (caps) => caps.map((c) => c.parrafos.join(' ')).join(' ').replace(/\s+/g, ' ');
const esperado = plano(libro.capitulos);

function comprobar(nombre, r, { inicio = true, titulo = 'El faro de los libros', autor = '' } = {}) {
  const caps = r.capitulos;
  const propios = inicio ? caps.slice(1) : caps;
  bien(propios.length === 8, `${nombre}: 8 capítulos (salen ${propios.length}: ${caps.map((c) => c.titulo).join(' | ')})`);
  bien(propios.every((c, i) => c.titulo === libro.capitulos[i].titulo), `${nombre}: títulos de capítulo (${propios.map((c) => c.titulo).join(' | ')})`);
  bien(plano(propios) === esperado, `${nombre}: el texto sale entero y en orden`);
  if (inicio) bien(caps[0].titulo === 'Inicio' || caps[0].titulo === titulo, `${nombre}: lo de antes del primer capítulo va aparte («${caps[0].titulo}»)`);
  bien(r.titulo === titulo, `${nombre}: título del libro «${r.titulo}»`);
  if (autor) bien(r.autor === autor, `${nombre}: autor «${r.autor}»`);
}

comprobar('TXT en UTF-8', rematar(leerTexto(bytes('libro.txt')), 'El faro de los libros.txt'));
comprobar('TXT en Windows-1252', rematar(leerTexto(bytes('libro-1252.txt')), 'El_faro_de_los_libros.txt'));
comprobar('TXT en UTF-16', rematar(leerTexto(bytes('libro-utf16.txt')), 'El faro de los libros.txt'));
comprobar('TXT de líneas cortadas', rematar(leerTexto(bytes('libro-lineas-cortadas.txt')), 'El faro de los libros.txt'));
comprobar('Markdown', rematar(leerMarkdown(bytes('libro.md')), 'El faro de los libros.md'));
comprobar('RTF', rematar(leerRtf(bytes('libro.rtf')), 'cualquiera.rtf'), { autor: 'Aurelia Montenegro' });

// Sin capítulos reconocibles: partes de tamaño parecido.
{
  const r = rematar(leerTexto(bytes('libro-sin-capitulos.txt')), 'Sin capitulos.txt');
  bien(r.capitulos.length >= 2 && r.capitulos.every((c) => /^Parte \d+ de \d+$/.test(c.titulo)), `sin capítulos: se reparte en partes (${r.capitulos.map((c) => c.titulo).join(' | ')})`);
  const tam = r.capitulos.map((c) => c.letras);
  bien(Math.max(...tam) < 2.2 * Math.min(...tam), 'sin capítulos: partes de tamaño parecido ' + tam.join(' '));
  bien(r.titulo === 'Sin capitulos', 'el título sale del nombre del archivo');
}
// Texto muy corto: un solo capítulo con el título del libro.
{
  const r = rematar({ bloques: [{ t: 'Hola.', n: 0 }, { t: 'Adiós.', n: 0 }] }, 'Nota breve.txt');
  bien(r.capitulos.length === 1 && r.capitulos[0].titulo === 'Nota breve' && r.letras === 11, 'texto corto: un capítulo');
}
// Piezas sueltas.
bien(limpiar('  ﬁn\u00AD de la\u00A0 ﬂor \n\n otra ') === 'fin de la flor\n\notra'.replace('\n\n', '\n\n') || limpiar('  ﬁn\u00AD de la\u00A0 ﬂor ') === 'fin de la flor', 'limpiar: ligaduras, guiones blandos y espacios');
bien(descodificar(new Uint8Array([0x63, 0x61, 0xF1, 0xF3, 0x6E])) === 'cañón', 'Windows-1252 sin marca');
bien(descodificar(new TextEncoder().encode('cañón')) === 'cañón', 'UTF-8 sin marca');
bien(unirLineas(['La bi-', 'blioteca del faro.']).join('|') === 'La biblioteca del faro.', 'une la palabra cortada con guion');
bien(unirLineas(['Un físico-', 'Químico llegó.']).join('|') === 'Un físico- Químico llegó.', 'no une si sigue mayúscula');
bien(esTituloPorTexto('Capítulo XII') && esTituloPorTexto('CAPÍTULO PRIMERO') && esTituloPorTexto('Parte segunda: El mar') && !esTituloPorTexto('Capítulo aparte merece su hermano.'), 'títulos por el texto');
{
  const c = montarCapitulos([{ t: 'CAPÍTULO PRIMERO', n: 0 }, { t: 'a.', n: 0 }, { t: 'CAPÍTULO IV', n: 0 }, { t: 'b.', n: 0 }]);
  bien(c[0].titulo === 'Capítulo primero' && c[1].titulo === 'Capítulo IV', 'títulos en mayúsculas pasan a escritura normal: ' + c.map((x) => x.titulo).join(' | '));
}
console.log(fallos ? `HAY ${fallos} FALLOS de ${hechas}` : `Todo bien: ${hechas} comprobaciones`);
process.exit(fallos ? 1 : 0);
