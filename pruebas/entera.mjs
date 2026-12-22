// Lectura del texto entero, de principio a fin, a velocidad alta. Comprueba que llega al final sin atascarse.
// Uso: node pruebas/entera.mjs "Nombre del botón de la voz" [velocidad]
import { createRequire } from 'node:module';
const require = createRequire('/opt/npm-tools/node_modules/');
const { chromium, devices } = require('playwright');
const nombre = process.argv[2] || 'Dave, hombre, España';
const velocidad = process.argv[3] || '2';
const navegador = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const contexto = await navegador.newContext({ ...devices['iPhone 13'], locale: 'es-ES' });
const pagina = await contexto.newPage();
pagina.on('pageerror', (e) => console.log('error de página:', e.message));
await pagina.goto('http://127.0.0.1:8765/');
await pagina.waitForFunction(() => window.__lector && window.__lector.modelos);
await pagina.locator('#velocidad').selectOption(velocidad);
const t0 = Date.now();
await pagina.locator('button.voz', { hasText: nombre }).click();
let ultimo = '';
for (;;) {
  await new Promise((ok) => setTimeout(ok, 5000));
  const e = await pagina.evaluate(() => ({ ...window.__lector.reproductor.estado(), vivos: window.__lector.reproductor.bloques.filter((b) => b.estado === 2).length, d: window.__lector.reproductor.datos }));
  const linea = `${((Date.now() - t0) / 1000).toFixed(0)} s: ${e.modo}, parte ${e.parte + 1}, bloque ${e.bloque} de ${e.bloques}, bloques en memoria ${e.vivos}`;
  if (linea !== ultimo) console.log(linea);
  ultimo = linea;
  if (e.modo === 'fin' || e.modo === 'parado') break;
  if (Date.now() - t0 > 20 * 60 * 1000) { console.log('DEMASIADO TIEMPO'); break; }
}
const informe = await pagina.evaluate(() => window.__lector.construirInforme());
console.log(informe.split('\n').filter((l) => /fin del texto|fin\. bloques|hueco|espera|error|primer sonido/.test(l)).join('\n'));
const fin = await pagina.evaluate(() => window.__lector.reproductor.modo);
console.log(fin === 'fin' ? 'LLEGA AL FINAL' : 'NO LLEGA AL FINAL: ' + fin);
await navegador.close();
process.exit(fin === 'fin' ? 0 : 1);
