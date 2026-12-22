// Prueba del motor en un navegador sin pantalla: descarga, carga y síntesis de cada voz.
// Uso: node pruebas/banco.mjs CARPETA_SALIDA modelo[:sid,sid...] ... [--todo] [--partes=N]
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const require = createRequire('/opt/npm-tools/node_modules/');
const { chromium } = require('playwright');

const salida = process.argv[2];
const args = process.argv.slice(3);
const todo = args.includes('--todo');
const nPartes = Number((args.find((a) => a.startsWith('--partes=')) || '--partes=1').split('=')[1]);
const solo = (args.find((a) => a.startsWith('--solo=')) || '').split('=')[1];
const soloPartes = solo ? new Set(solo.split(',').map(Number)) : null;
const catalogo = (args.find((a) => a.startsWith('--catalogo=')) || '').split('=')[1];
const pedidos = args.filter((a) => !a.startsWith('--')).map((a) => { const [m, s] = a.split(':'); return { modelo: m, sids: (s || '0').split(',').map(Number) }; });
mkdirSync(salida, { recursive: true });

function wav(pcmB64, frecuencia) {
  const pcm = Buffer.from(pcmB64, 'base64');
  const cab = Buffer.alloc(44);
  cab.write('RIFF', 0); cab.writeUInt32LE(36 + pcm.length, 4); cab.write('WAVEfmt ', 8); cab.writeUInt32LE(16, 16);
  cab.writeUInt16LE(1, 20); cab.writeUInt16LE(1, 22); cab.writeUInt32LE(frecuencia, 24); cab.writeUInt32LE(frecuencia * 2, 28);
  cab.writeUInt16LE(2, 32); cab.writeUInt16LE(16, 34); cab.write('data', 36); cab.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([cab, pcm]);
}

const navegador = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const pagina = await navegador.newPage();
pagina.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('  [consola]', m.text().slice(0, 300)); });
pagina.on('pageerror', (e) => console.log('  [error de página]', e.message));
await pagina.goto('http://127.0.0.1:8765/pruebas/banco.html');
await pagina.waitForFunction(() => document.title === 'listo', null, { timeout: 60000 });
const unidades = await pagina.evaluate(() => window.banco.unidades());
const trozos = unidades.filter((u) => (soloPartes ? soloPartes.has(u.parte) : todo || u.parte < nPartes)).map((u) => u.texto);
if (catalogo) await pagina.evaluate(async (url) => { Object.assign(window.banco.modelos, await (await fetch(url)).json()); }, catalogo);
const resumen = [];
for (const { modelo, sids } of pedidos) {
  const d = await pagina.evaluate((id) => window.banco.descargar(id), modelo);
  const info = await pagina.evaluate((id) => window.banco.usar(id), modelo);
  console.log(`${modelo}: descarga ${d.ms} ms, completo ${d.completo}; carga ${JSON.stringify(info)}`);
  for (const sid of sids) {
    let ms = 0, dur = 0; const filas = [];
    for (let i = 0; i < trozos.length; i++) {
      const r = await pagina.evaluate(([t, s]) => window.banco.sintetizar(t, { sid: s }), [trozos[i], sid]);
      ms += r.ms; dur += r.dur;
      const nombre = `${modelo}_sid${sid}_${String(i).padStart(2, '0')}.wav`;
      writeFileSync(`${salida}/${nombre}`, wav(r.pcm, r.frecuencia));
      filas.push({ archivo: nombre, texto: trozos[i], ms: r.ms, dur: r.dur, durRecortada: r.durRecortada, pico: r.pico, rms: r.rms });
    }
    const rtf = ms / 1000 / dur;
    console.log(`  sid ${sid}: ${trozos.length} frases, audio ${dur.toFixed(0)} s, síntesis ${(ms / 1000).toFixed(0)} s, factor ${rtf.toFixed(2)} (${(1 / rtf).toFixed(1)} veces más rápido que el tiempo real)`);
    resumen.push({ modelo, sid, rtf, dur, filas });
  }
}
writeFileSync(`${salida}/resumen.json`, JSON.stringify(resumen, null, 1));
await navegador.close();
