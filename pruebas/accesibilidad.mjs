// Vuelca lo que encontraría un lector de pantalla, en orden: papeles y nombres. Uso: node pruebas/accesibilidad.mjs
import { createRequire } from 'node:module';
const require = createRequire('/opt/npm-tools/node_modules/');
const { chromium, devices } = require('playwright');
const navegador = await chromium.launch();
const contexto = await navegador.newContext({ ...devices['iPhone 13'], locale: 'es-ES' });
const pagina = await contexto.newPage();
await pagina.goto('http://127.0.0.1:8765/');
await pagina.waitForFunction(() => window.__lector && window.__lector.modelos);
await new Promise((ok) => setTimeout(ok, 2500));
console.log(await pagina.locator('body').ariaSnapshot());
const sinNombre = await pagina.evaluate(() => [...document.querySelectorAll('button, select, a, input')].filter((e) => !(e.textContent || '').trim() && !e.getAttribute('aria-label') && !(e.labels && e.labels.length)).map((e) => e.outerHTML.slice(0, 80)));
console.log('Controles sin nombre:', sinNombre.length ? sinNombre : 'ninguno');
const pequenos = await pagina.evaluate(() => [...document.querySelectorAll('button, select')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.height < 44 || r.width < 44); }).map((e) => (e.textContent || e.id).trim().slice(0, 40)));
console.log('Controles de menos de 44 puntos:', pequenos.length ? pequenos : 'ninguno');
await navegador.close();
