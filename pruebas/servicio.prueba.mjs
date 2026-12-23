// Comprueba que el servicio sin conexión (sw.js) guarda todo lo que la aplicación necesita:
// que cada archivo de su lista existe, que no falta ninguno de los que el programa carga y que la versión coincide.
// Uso: node pruebas/servicio.prueba.mjs
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname, normalize, relative } from 'node:path';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
let fallos = 0;
let hechas = 0;
const bien = (c, t) => { hechas++; if (!c) fallos++; console.log((c ? '  bien   ' : '  FALLO  ') + t); };

const sw = readFileSync(RAIZ + 'sw.js', 'utf8');
const lista = (nombre) => {
  const m = new RegExp(`const ${nombre} = \\[([\\s\\S]*?)\\];`).exec(sw);
  return m ? [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]) : [];
};
const NUCLEO = lista('NUCLEO');
const PESADOS = lista('PESADOS');
const todas = [...NUCLEO, ...PESADOS];

bien(NUCLEO.length > 30 && PESADOS.length >= 13, `listas leídas: ${NUCLEO.length} archivos del programa y ${PESADOS.length} grandes`);
const faltanEnDisco = todas.filter((r) => r !== './' && !existsSync(RAIZ + r));
bien(faltanEnDisco.length === 0, faltanEnDisco.length ? `en la lista pero no existen: ${faltanEnDisco.join(', ')}` : 'todos los archivos de la lista existen');
bien(new Set(todas).size === todas.length, 'ninguno está repetido');

// Todo lo que el programa carga: se sigue cada «import» desde la página.
const vistos = new Set();
const dinamicos = new Set();
function seguir(ruta) {
  const r = normalize(ruta);
  if (vistos.has(r)) return;
  vistos.add(r);
  const texto = readFileSync(RAIZ + r, 'utf8');
  for (const m of texto.matchAll(/(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]/g)) {
    const destino = m[1] || m[2];
    if (destino.startsWith('.')) seguir(join(dirname(r), destino));
  }
  for (const m of texto.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)/g)) dinamicos.add(normalize(join(dirname(r), m[1])));
}
const pagina = readFileSync(RAIZ + 'index.html', 'utf8');
const entradas = [...pagina.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1].split('?')[0]);
for (const e of entradas) seguir(e);
const noGuardados = [...vistos].filter((r) => !NUCLEO.includes(r) && !PESADOS.includes(r));
bien(noGuardados.length === 0, noGuardados.length ? `el programa carga archivos que el servicio no guarda: ${noGuardados.join(', ')}` : `los ${vistos.size} módulos que carga la página están guardados`);
const dinamicosSinGuardar = [...dinamicos].filter((r) => !todas.includes(r));
bien(dinamicosSinGuardar.length === 0, dinamicosSinGuardar.length ? `piezas que se cargan al usarlas y no se guardan: ${dinamicosSinGuardar.join(', ')}` : `las piezas que se cargan al usarlas (${[...dinamicos].join(', ')}) están guardadas`);

// Hojas de estilo, manifiesto e iconos de la página.
const enlaces = [...pagina.matchAll(/<link[^>]+href="([^"]+)"/g)].map((m) => m[1].split('?')[0]);
const enlacesSinGuardar = enlaces.filter((r) => !todas.includes(r));
bien(enlacesSinGuardar.length === 0, enlacesSinGuardar.length ? `enlaces de la página sin guardar: ${enlacesSinGuardar.join(', ')}` : 'la hoja de estilo, el manifiesto y los iconos de la página están guardados');
bien(!/\?v=/.test(pagina), 'la página pide sus archivos sin marcas de versión (las pone el servicio)');

// Motores: todo lo que hay en sus carpetas debe estar en la lista (los cargan los trabajadores por su cuenta).
const enCarpeta = (c) => readdirSync(RAIZ + c).filter((n) => statSync(RAIZ + c + '/' + n).isFile() && !/^LICEN|\.md$/i.test(n)).map((n) => c + '/' + n);
const sueltos = [...enCarpeta('motor'), ...enCarpeta('fonetizador'), ...enCarpeta('lib/tesseract'), ...enCarpeta('lib/pdfjs'), ...enCarpeta('lib/fflate')].filter((r) => !todas.includes(r));
bien(sueltos.length === 0, sueltos.length ? `archivos de los motores que no se guardan: ${sueltos.join(', ')}` : 'todos los archivos de los motores (voz, fonemas, PDF y reconocimiento) están guardados');
bien(/AL_USAR = \/\^lib\\\/pdfjs\\\/cmaps/.test(sw) && existsSync(RAIZ + 'lib/pdfjs/cmaps'), 'las tablas de letras de los PDF se guardan al usarse');

// Archivos del programa que no llega a cargar nadie (se habrían quedado viejos).
const delPrograma = [];
const recorrer = (c) => { for (const n of readdirSync(RAIZ + c)) { const r = c + '/' + n; if (statSync(RAIZ + r).isDirectory()) recorrer(r); else if (/\.js$/.test(n)) delPrograma.push(r); } };
recorrer('js');
const huerfanos = delPrograma.filter((r) => !vistos.has(r));
bien(huerfanos.length === 0, huerfanos.length ? `módulos que no usa nadie: ${huerfanos.join(', ')}` : 'no hay módulos sin usar');

// Cada voz del catálogo tiene su muestra grabada, y está guardada para oírla sin conexión.
const idsDeVoces = [...readFileSync(RAIZ + 'js/catalogo.js', 'utf8').matchAll(/\{ id: '([^']+)', grupo:/g)].map((m) => m[1]);
const sinMuestra = idsDeVoces.filter((id) => !existsSync(RAIZ + `muestras/${id}.mp3`) || !PESADOS.includes(`muestras/${id}.mp3`));
bien(idsDeVoces.length >= 17 && sinMuestra.length === 0, sinMuestra.length ? `voces sin muestra grabada o sin guardar: ${sinMuestra.join(', ')}` : `las ${idsDeVoces.length} voces tienen su muestra grabada y guardada`);

const vSw = (/const VERSION = 'lector-(\d+)'/.exec(sw) || [])[1];
const vApp = (/VERSION = (\d+)/.exec(readFileSync(RAIZ + 'js/version.js', 'utf8')) || [])[1];
bien(vSw && vSw === vApp, `la versión del servicio (${vSw}) es la de la aplicación (${vApp})`);
const manifiesto = JSON.parse(readFileSync(RAIZ + 'manifest.webmanifest', 'utf8'));
bien(manifiesto.icons.every((i) => existsSync(RAIZ + i.src)) && manifiesto.start_url === './' && manifiesto.display === 'standalone', 'el manifiesto apunta a iconos que existen y abre la aplicación a pantalla completa');

console.log(fallos ? `\nFALLOS: ${fallos} de ${hechas}` : `\nTodo bien: ${hechas} comprobaciones`);
process.exit(fallos ? 1 : 0);
