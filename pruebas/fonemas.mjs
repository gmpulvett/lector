// Comprueba que todos los sonidos que produce el fonetizador existen en cada voz Piper. Uso: node pruebas/fonemas.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire('/opt/npm-tools/node_modules/');
const { chromium } = require('playwright');
const TR = '/home/claude/lector-trabajo/modelos/';
const MODELOS = { 'piper-daniela': ['vits-piper-es_AR-daniela-high', 'es-419'], 'piper-claude': ['vits-piper-es_MX-claude-high', 'es-419'], 'piper-ald': ['vits-piper-es_MX-ald-medium', 'es-419'],
  'piper-davefx': ['vits-piper-es_ES-davefx-medium', 'es'], 'piper-sharvard': ['vits-piper-es_ES-sharvard-medium', 'es'], 'piper-miro': ['vits-piper-es_ES-miro-high', 'es'] };
const navegador = await chromium.launch();
const pagina = await navegador.newPage();
await pagina.goto('http://127.0.0.1:8765/pruebas/banco.html');
await pagina.waitForFunction(() => document.title === 'listo');
const fonemas = await pagina.evaluate(async () => {
  const w = new Worker('../fonetizador/trabajador-fonemas.js');
  const pedir = (texto, voz) => new Promise((ok) => { const id = Math.random(); const f = (ev) => { if (ev.data.id === id) { w.removeEventListener('message', f); ok(ev.data.frases); } }; w.addEventListener('message', f); w.postMessage({ tipo: 'fonemas', id, texto, voz }); });
  const us = window.banco.unidades().map((u) => u.texto);
  const out = {};
  for (const voz of ['es', 'es-419']) { out[voz] = []; for (const t of us) out[voz].push(await pedir(t, voz)); }
  out.muestra = { es: (await pedir('de voz grave y manos rápidas, cien cerezas y un jilguero joven.', 'es')).map((f) => String.fromCodePoint(...f)), 'es-419': (await pedir('de voz grave y manos rápidas, cien cerezas y un jilguero joven.', 'es-419')).map((f) => String.fromCodePoint(...f)) };
  return out;
});
console.log('muestra es:    ', fonemas.muestra.es.join(' | '));
console.log('muestra es-419:', fonemas.muestra['es-419'].join(' | '));
for (const [id, [carpeta, voz]] of Object.entries(MODELOS)) {
  const tokens = new Set(readFileSync(`${TR}${carpeta}/tokens.txt`, 'utf8').split('\n').filter(Boolean).map((l) => { const i = l.lastIndexOf(' '); return l.slice(0, i); }));
  const usados = new Map();
  for (const frases of fonemas[voz]) for (const f of frases) for (const c of f) { const ch = String.fromCodePoint(c); usados.set(ch, (usados.get(ch) || 0) + 1); }
  const faltan = [...usados].filter(([ch]) => !tokens.has(ch));
  console.log(`${id} (${voz}): ${usados.size} sonidos distintos; sin correspondencia en la voz: ${faltan.length ? faltan.map(([ch, n]) => `«${ch}» U+${ch.codePointAt(0).toString(16)} ×${n}`).join(', ') : 'ninguno'}`);
}
await navegador.close();
