// Fabrica las muestras grabadas de cada voz (muestras/ID.mp3) con el mismo motor de la aplicación.
// Así, en la pantalla de voces, cada voz se oye al instante y sin haberla descargado.
// Uso: node pruebas/servidor.mjs 8765 .   (en otra ventana)   y   node herramientas/muestras.mjs
// Hacen falta Playwright con Chromium y ffmpeg.
import { writeFileSync, mkdirSync, rmSync, statSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium, BASE } from '../pruebas/util.mjs';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const TEXTO = 'Hola. Con esta voz te leeré los libros. Así sueno cuando leo en voz alta.';
mkdirSync(RAIZ + 'muestras', { recursive: true });

const navegador = await chromium.launch();
const pagina = await (await navegador.newContext({ serviceWorkers: 'block' })).newPage();
await pagina.goto(BASE);
await pagina.waitForFunction(() => !!window.__lector);
const lista = await pagina.evaluate(async () => (await import('./js/catalogo.js')).VOCES.map((v) => ({ id: v.id, modelo: v.modelo })));
let total = 0;
for (const { id, modelo } of lista) {
  if (existsSync(RAIZ + 'muestras/' + id + '.mp3') && !process.argv.includes('--todas')) { total += statSync(RAIZ + 'muestras/' + id + '.mp3').size; continue; }
  const r = await pagina.evaluate(async ({ id, modelo, TEXTO }) => {
    const { descargarVoz, borrarVoz, cargarVoces, voces, vozPorId } = await import('./js/voces.js');
    const { MotorDeVoz } = await import('./js/motor.js');
    const { recortarSilencio, aWav } = await import('./js/audio.js');
    // Solo cabe una voz a la vez en el almacén de un navegador de pruebas: se borran las demás.
    await cargarVoces();
    for (const otro of [...voces.completos]) if (otro !== modelo) { if (window.__motor) window.__motor.cerrarMotor(); await borrarVoz(otro); }
    await descargarVoz(modelo);
    window.__motor = window.__motor || new MotorDeVoz();
    const v = vozPorId(id);
    await window.__motor.usar(modelo, voces.modelos[modelo]);
    const s = await window.__motor.sintetizar(TEXTO, { sid: v.sid, velocidad: 1, pasos: 8 });
    const wav = aWav(recortarSilencio(s.muestras, s.frecuencia), s.frecuencia, { ganancia: v.ganancia || 1, silencioInicial: 0.05, silencioFinal: 0.1 });
    const bytes = new Uint8Array(await wav.blob.arrayBuffer());
    let t = '';
    for (let i = 0; i < bytes.length; i += 0x8000) t += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return { b64: btoa(t), duracion: wav.duracion };
  }, { id, modelo, TEXTO });
  const wav = RAIZ + 'muestras/' + id + '.wav';
  const mp3 = RAIZ + 'muestras/' + id + '.mp3';
  writeFileSync(wav, Buffer.from(r.b64, 'base64'));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-ac', '1', '-ar', '44100', '-codec:a', 'libmp3lame', '-b:a', '64k', '-map_metadata', '-1', mp3]);
  rmSync(wav);
  total += statSync(mp3).size;
  console.log(`${id}: ${r.duracion.toFixed(1)} s, ${Math.round(statSync(mp3).size / 1000)} KB`);
}
console.log(`Hechas ${lista.length} muestras, ${Math.round(total / 1000)} KB en total.`);
await navegador.close();
