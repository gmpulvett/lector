// Sonda rápida: sintetiza unas frases sueltas con un modelo y guarda los WAV. Uso: node pruebas/sonda.mjs SALIDA modelo sid "frase" ...
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const require = createRequire('/opt/npm-tools/node_modules/');
const { chromium } = require('playwright');
const [salida, modelo, sid, ...frases] = process.argv.slice(2);
mkdirSync(salida, { recursive: true });
function wav(pcmB64, f) { const pcm = Buffer.from(pcmB64, 'base64'); const c = Buffer.alloc(44); c.write('RIFF', 0); c.writeUInt32LE(36 + pcm.length, 4); c.write('WAVEfmt ', 8); c.writeUInt32LE(16, 16); c.writeUInt16LE(1, 20); c.writeUInt16LE(1, 22); c.writeUInt32LE(f, 24); c.writeUInt32LE(f * 2, 28); c.writeUInt16LE(2, 32); c.writeUInt16LE(16, 34); c.write('data', 36); c.writeUInt32LE(pcm.length, 40); return Buffer.concat([c, pcm]); }
const navegador = await chromium.launch();
const pagina = await navegador.newPage();
pagina.on('console', (m) => { if (m.type() === 'error') console.log('  [consola]', m.text().slice(0, 300)); });
await pagina.goto('http://127.0.0.1:8765/pruebas/banco.html');
await pagina.waitForFunction(() => document.title === 'listo');
await pagina.evaluate((id) => window.banco.descargar(id), modelo);
await pagina.evaluate((id) => window.banco.usar(id), modelo);
const filas = [];
for (let i = 0; i < frases.length; i++) {
  const r = await pagina.evaluate(([t, s]) => window.banco.sintetizar(t, { sid: s }), [frases[i], Number(sid)]);
  const nombre = `${modelo}_sid${sid}_${String(i).padStart(2, '0')}.wav`;
  writeFileSync(`${salida}/${nombre}`, wav(r.pcm, r.frecuencia));
  filas.push({ archivo: nombre, texto: frases[i], ms: r.ms, dur: r.dur, durRecortada: r.durRecortada, pico: r.pico, rms: r.rms });
  console.log(`${r.dur.toFixed(2)} s (recortado ${r.durRecortada.toFixed(2)}) en ${r.ms} ms: ${frases[i].slice(0, 70)}`);
}
writeFileSync(`${salida}/resumen.json`, JSON.stringify([{ modelo, sid: Number(sid), rtf: 0, dur: 0, filas }], null, 1));
await navegador.close();
