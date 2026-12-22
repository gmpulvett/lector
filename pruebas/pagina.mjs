// Prueba de la página entera en un navegador sin pantalla (tamaño de iPhone).
// Uso: node pruebas/pagina.mjs [carpeta de capturas]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const require = createRequire('/opt/npm-tools/node_modules/');
const { chromium, devices } = require('playwright');

const capturas = process.argv[2] || '/tmp/claude-0/s/111385433838/scratchpad/capturas';
mkdirSync(capturas, { recursive: true });
let fallos = 0;
const bien = (cond, texto) => { if (!cond) fallos++; console.log((cond ? '  bien   ' : '  FALLO  ') + texto); };
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

const navegador = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const contexto = await navegador.newContext({ ...devices['iPhone 13'], locale: 'es-ES' });
await contexto.addInitScript(() => {
  // Guarda las acciones de los cascos para poder «pulsarlas» desde la prueba.
  window.__acciones = {};
  if (navigator.mediaSession) {
    const original = navigator.mediaSession.setActionHandler.bind(navigator.mediaSession);
    navigator.mediaSession.setActionHandler = (nombre, f) => { window.__acciones[nombre] = f; return original(nombre, f); };
  }
  // Voces del teléfono de pega: cada frase «dura» 150 ms.
  const voces = [
    { name: 'Mónica', lang: 'es-ES', voiceURI: 'monica', localService: true, default: true },
    { name: 'Paulina', lang: 'es-MX', voiceURI: 'paulina', localService: true, default: false },
    { name: 'Samantha', lang: 'en-US', voiceURI: 'samantha', localService: true, default: false },
  ];
  window.__dichas = [];
  let enCurso = null;
  window.SpeechSynthesisUtterance = function (texto) { this.text = texto; this.rate = 1; };
  const sintetizador = {
    getVoices: () => voces,
    addEventListener() {},
    speak(u) { window.__dichas.push(u.text); enCurso = setTimeout(() => { enCurso = null; if (u.onend) u.onend({}); }, 150); },
    cancel() { if (enCurso) { clearTimeout(enCurso); enCurso = null; } },
  };
  Object.defineProperty(window, 'speechSynthesis', { value: sintetizador, configurable: true });
});
const pagina = await contexto.newPage();
const errores = [];
pagina.on('console', (m) => { if (m.type() === 'error') errores.push(m.text().slice(0, 200)); });
pagina.on('pageerror', (e) => errores.push('página: ' + e.message));

const modo = () => pagina.evaluate(() => window.__lector.reproductor.modo);
const estado = () => pagina.evaluate(() => ({ ...window.__lector.reproductor.estado(), clase: window.__lector.reproductor.clase, t: document.getElementById('audio').currentTime, pausado: document.getElementById('audio').paused, ritmo: document.getElementById('audio').playbackRate }));
async function hasta(cond, ms, que) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await cond()) return true; await espera(150); }
  console.log('  (no llegó a tiempo: ' + que + ')');
  return false;
}

console.log('1. Carga');
await pagina.goto('http://127.0.0.1:8765/');
await pagina.waitForFunction(() => window.__lector && window.__lector.modelos, null, { timeout: 30000 });
bien((await pagina.locator('button.voz').count()) >= 17, 'hay botones para las 17 voces');
bien(await pagina.locator('h1').innerText() === 'Prueba de voces', 'título');
await pagina.screenshot({ path: `${capturas}/01-inicio.png`, fullPage: true });
await hasta(async () => (await pagina.locator('#guardada').innerText()).includes('ya está guardada'), 60000, 'guardado sin conexión');
bien((await pagina.locator('#guardada').innerText()).includes('ya está guardada'), 'la aplicación queda guardada para usarla sin internet');

console.log('2. Elegir una voz Piper: descarga, carga y lee');
const boton = pagina.locator('button.voz', { hasText: 'Dave, hombre, España' });
const t0 = Date.now();
await boton.click();
bien(await hasta(async () => (await modo()) === 'leyendo', 90000, 'leyendo'), `empieza a leer (${((Date.now() - t0) / 1000).toFixed(1)} s desde el toque, con descarga)`);
bien((await boton.innerText()).includes('Leyendo ahora'), 'el botón de la voz dice «Leyendo ahora»');
let e1 = await estado(); await espera(1200); let e2 = await estado();
bien(e2.clase === 'bloque' && !e2.pausado && (e2.t > e1.t || e2.bloque > e1.bloque), 'el sonido avanza');
bien((await pagina.locator('#detalle').innerText()).startsWith('Parte uno'), 'el detalle dice la parte: ' + (await pagina.locator('#detalle').innerText()));
await pagina.screenshot({ path: `${capturas}/02-leyendo.png`, fullPage: false });

console.log('3. Pausa y continuar');
await pagina.locator('#b-pausa').click();
bien((await modo()) === 'pausado', 'pasa a pausa');
bien((await pagina.locator('#b-pausa').innerText()) === 'Continuar', 'el botón pasa a llamarse Continuar');
await espera(600);
e1 = await estado();
bien(e1.clase === 'silencio' && !e1.pausado, 'en pausa sigue sonando el fondo casi mudo (mantiene viva la página)');
await pagina.locator('#b-pausa').click();
bien(await hasta(async () => (await modo()) === 'leyendo', 8000, 'leyendo tras continuar'), 'continúa');

console.log('4. Partes y saltos');
await pagina.locator('#b-parte-sig').click();
bien(await hasta(async () => { const e = await estado(); return e.parte === 1 && e.modo === 'leyendo'; }, 20000, 'parte dos'), 'parte siguiente lleva a la parte dos y suena');
await pagina.locator('#b-parte-sig').click();
bien(await hasta(async () => { const e = await estado(); return e.parte === 2 && e.modo === 'leyendo'; }, 20000, 'parte tres'), 'otra vez: parte tres');
await pagina.locator('#b-parte-ant').click();
bien(await hasta(async () => { const e = await estado(); return e.parte === 1 && e.modo === 'leyendo'; }, 20000, 'vuelve a parte dos'), 'parte anterior vuelve a la parte dos');
await hasta(async () => (await estado()).bloque >= 5 && (await estado()).t > 3, 30000, 'avanzar un poco');
e1 = await estado();
await pagina.locator('#b-adelante').click();
await hasta(async () => (await modo()) === 'leyendo', 20000, 'leyendo tras adelante');
e2 = await estado();
bien(e2.bloque > e1.bloque || e2.t >= e1.t + 13, `adelante 15 s avanza (bloque ${e1.bloque} a ${e2.bloque}, segundo ${e1.t.toFixed(1)} a ${e2.t.toFixed(1)})`);
await espera(1500);
e1 = await estado();
await pagina.locator('#b-atras').click();
await hasta(async () => (await modo()) === 'leyendo', 20000, 'leyendo tras atrás');
e2 = await estado();
bien(e2.bloque < e1.bloque || e2.t <= e1.t - 10, `atrás 15 s retrocede (bloque ${e1.bloque} a ${e2.bloque}, segundo ${e1.t.toFixed(1)} a ${e2.t.toFixed(1)})`);

console.log('5. Velocidad');
await pagina.locator('#velocidad').selectOption('1.6');
await espera(400);
e1 = await estado();
bien(Math.abs(e1.ritmo - 1.6) < 0.01, 'lo que suena se acelera al momento (ritmo ' + e1.ritmo + ')');
await pagina.locator('#velocidad').selectOption('1');

console.log('6. Botones de los cascos (simulados)');
const pulsar = (nombre, detalle) => pagina.evaluate(([n, d]) => window.__acciones[n](d || {}), [nombre, detalle]);
bien((await pagina.evaluate(() => Object.keys(window.__acciones).length)) >= 6, 'la página registra las acciones de los cascos');
await hasta(async () => (await modo()) === 'leyendo', 20000, 'leyendo antes de los cascos');
await pulsar('pause');
bien((await modo()) === 'pausado', 'cascos: pausa');
await espera(500);
await pulsar('play');
bien(await hasta(async () => (await modo()) === 'leyendo', 8000, 'play'), 'cascos: continuar con «play»');
await pulsar('pause');
await espera(300);
await pulsar('pause');
bien(await hasta(async () => (await modo()) === 'leyendo', 8000, 'pause-pause'), 'cascos: si el teléfono manda «pausa» estando en pausa, se entiende como continuar');
e1 = await estado();
await pulsar('nexttrack');
bien(await hasta(async () => (await estado()).parte === Math.min(7, e1.parte + 1), 20000, 'nexttrack'), 'cascos: pista siguiente pasa a la parte siguiente');
await pulsar('previoustrack');
bien(await hasta(async () => (await estado()).parte === e1.parte, 20000, 'previoustrack'), 'cascos: pista anterior vuelve');
await hasta(async () => (await modo()) === 'leyendo', 20000, 'leyendo');

console.log('7. Cambiar a Supertonic y leer');
const st = pagina.locator('button.voz', { hasText: 'Supertonic, hombre 1' });
const parteAntes = (await estado()).parte;
const t1 = Date.now();
await st.click();
bien(await hasta(async () => (await modo()) === 'leyendo' && (await estado()).etiqueta.includes('Supertonic'), 180000, 'supertonic leyendo'), `Supertonic empieza a leer (${((Date.now() - t1) / 1000).toFixed(1)} s desde el toque, con descarga)`);
e1 = await estado();
bien(e1.parte === parteAntes, `sigue en la misma parte en la que estaba (parte ${parteAntes + 1})`);
await espera(3000);

console.log('7 bis. Voces del teléfono (simuladas)');
bien((await pagina.locator('#voces-telefono button.voz').count()) === 2, 'salen solo las voces del teléfono en español');
await pagina.locator('#voces-telefono button.voz', { hasText: 'Mónica' }).click();
bien(await hasta(() => pagina.evaluate(() => window.__lector.telefono.modo === 'leyendo' && window.__dichas.length >= 3), 8000, 'voz del teléfono'), 'la voz del teléfono va diciendo frases');
bien((await modo()) === 'parado', 'la voz local se ha parado al cambiar');
bien(await pagina.evaluate(() => !document.getElementById('audio').paused), 'mientras tanto suena el fondo casi mudo');
const primera = await pagina.evaluate(() => window.__dichas[0]);
bien(/^Parte /.test(primera), 'empieza por el título de la parte: «' + primera + '»');
await pagina.locator('#b-pausa').click();
const n1 = await pagina.evaluate(() => window.__dichas.length); await espera(500);
bien((await pagina.evaluate(() => window.__dichas.length)) === n1, 'pausa: deja de decir frases');
await pagina.locator('#b-pausa').click(); await espera(500);
bien((await pagina.evaluate(() => window.__dichas.length)) > n1, 'continuar: sigue');
await pagina.locator('#b-parte-sig').click(); await espera(400);
bien(await pagina.evaluate(() => /^Parte /.test(window.__dichas[window.__dichas.length - 1]) || /^Parte /.test(window.__dichas[window.__dichas.length - 2])), 'parte siguiente salta al título de la siguiente');
await st.click();
bien(await hasta(async () => (await modo()) === 'leyendo', 60000, 'vuelta a supertonic'), 'al volver a una voz local, lee');
bien(await pagina.evaluate(() => window.__lector.telefono.modo === 'parado'), 'y la voz del teléfono queda parada');

console.log('8. Informe y parada');
const informe = await pagina.evaluate(() => window.__lector.construirInforme());
bien(informe.includes('REGISTRO') && informe.includes('primer sonido'), 'el informe trae el registro');
await pagina.locator('#b-detener').click();
bien((await modo()) === 'parado', 'detener para la lectura');
bien(await pagina.evaluate(() => document.getElementById('audio').paused), 'y suelta el sonido');
console.log('\n--- Informe (principio y final) ---');
const lin = informe.split('\n');
console.log(lin.slice(0, 13).join('\n')); console.log('...'); console.log(lin.slice(-22).join('\n'));

console.log('\n9. Sin conexión: recargar y leer una voz ya descargada');
await contexto.setOffline(true);
await pagina.reload();
const cargo = await pagina.waitForFunction(() => window.__lector && window.__lector.modelos, null, { timeout: 20000 }).then(() => true, () => false);
bien(cargo, 'la página se abre sin conexión');
if (cargo) {
  await pagina.waitForFunction(() => window.__lector.completos.size >= 2, null, { timeout: 10000 }).catch(() => {});
  bien((await pagina.locator('button.voz', { hasText: 'Dave, hombre, España' }).innerText()).includes('Descargada'), 'la voz descargada sigue ahí');
  await pagina.locator('button.voz', { hasText: 'Dave, hombre, España' }).click();
  bien(await hasta(async () => (await modo()) === 'leyendo', 30000, 'leyendo sin conexión'), 'lee sin conexión');
  await pagina.locator('button.voz', { hasText: 'Daniela' }).click();
  await espera(2500);
  const aviso = await pagina.locator('#estado').innerText();
  bien(/no hay conexión|No se ha podido/.test(aviso), 'una voz sin descargar avisa de que no hay conexión: «' + aviso + '»');
}
await contexto.setOffline(false);

console.log('\nErrores de consola: ' + (errores.length ? '\n  ' + errores.join('\n  ') : 'ninguno'));
console.log(fallos ? `\n${fallos} FALLOS` : '\nTodo bien');
await navegador.close();
process.exit(fallos ? 1 : 0);
