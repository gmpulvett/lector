// Piezas comunes de las pruebas de la aplicación en un navegador sin pantalla.
// Hace falta el servidor: node pruebas/servidor.mjs 8765 .
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const require = createRequire('/opt/npm-tools/node_modules/');
export const { chromium, devices } = require('playwright');

export const BASE = process.env.LECTOR_URL || 'http://127.0.0.1:8765/';
export const LIBROS = fileURLToPath(new URL('./libros/', import.meta.url));
export const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

let fallos = 0;
let hechas = 0;
export function bien(cond, texto) {
  hechas++;
  if (!cond) fallos++;
  console.log((cond ? '  bien   ' : '  FALLO  ') + texto);
  return !!cond;
}
export const seccion = (t) => console.log('\n' + t);
export function fin() {
  console.log(fallos ? `\nFALLOS: ${fallos} de ${hechas}` : `\nTodo bien: ${hechas} comprobaciones`);
  process.exit(fallos ? 1 : 0);
}

// Aparatos simulados. Los de Apple usan aquí el motor de Chrome con el tamaño y la identidad del aparato:
// sirve para la disposición y la lógica, no para lo que es propio de Safari.
export const APARATOS = {
  iphone: devices['iPhone 14 Pro Max'],
  'iphone-pequeno': devices['iPhone SE'],          // 320 de ancho: lo más estrecho que hay
  'android-pequeno': devices['Galaxy S8'],         // 360 de ancho
  ipad: { ...devices['iPad (gen 7)'], userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15' },
  'ipad-tumbado': devices['iPad (gen 7) landscape'],
  pixel: devices['Pixel 7'],
  'pixel-tumbado': devices['Pixel 7 landscape'],
  tableta: devices['Galaxy Tab S4'],
  'tableta-tumbada': devices['Galaxy Tab S4 landscape'],
};

// Abre la aplicación en un navegador nuevo, con su almacén vacío.
export async function abrir({ aparato = 'iphone', sw = false, url = BASE, capturas = null, antes = null, args = [] } = {}) {
  const navegador = await chromium.launch({ args: ['--autoplay-policy=user-gesture-required', ...args] });
  const contexto = await navegador.newContext({ ...APARATOS[aparato], serviceWorkers: sw ? 'allow' : 'block', locale: 'es-ES' });
  // Los botones de los cascos no se pueden pulsar desde aquí: se guardan las funciones que la aplicación registra para llamarlas.
  await contexto.addInitScript(() => {
    window.__acciones = {};
    if (navigator.mediaSession) {
      const original = navigator.mediaSession.setActionHandler.bind(navigator.mediaSession);
      navigator.mediaSession.setActionHandler = (nombre, f) => { window.__acciones[nombre] = f; return original(nombre, f); };
    }
  });
  // El iPad de verdad se presenta como un Mac con pantalla táctil: así lo reconoce la aplicación.
  if (aparato.startsWith('ipad')) {
    await contexto.addInitScript(() => {
      Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel', configurable: true });
      Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5, configurable: true });
    });
  }
  if (antes) await antes(contexto);
  const p = await contexto.newPage();
  const errores = [];
  p.on('console', (m) => { if (m.type() === 'error') errores.push('consola: ' + m.text().slice(0, 300)); });
  p.on('pageerror', (e) => errores.push('error: ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  if (capturas) mkdirSync(capturas, { recursive: true });
  const t = {
    navegador, contexto, p, errores,
    async ir(ruta = '') { await p.goto(url + ruta); await p.waitForFunction(() => window.__lector && document.getElementById('pantalla').firstElementChild && !document.querySelector('#pantalla > p.estado:only-child'), null, { timeout: 15000 }).catch(() => {}); },
    estado: () => p.evaluate(() => {
      const L = window.__lector.lector;
      const a = document.getElementById('audio');
      const act = document.activeElement;
      return {
        ruta: location.hash.replace(/^#/, '') || '/',
        titulo: document.getElementById('titulo').textContent,
        foco: act ? (act.id || act.tagName) : null,
        modo: L.modo(),
        unidad: L.unidad,
        capitulo: L.plan ? L.capituloActual() : -1,
        avance: L.plan ? L.avance() : 0,
        mando: !document.getElementById('mando').hidden,
        suena: !a.paused,
        t: a.currentTime,
        clase: L.reproductor.clase,
        velocidadAudio: a.playbackRate,
      };
    }),
    avisos: () => p.evaluate(() => window.__lector.ultimosAvisos.slice()),
    ultimoAviso: () => p.evaluate(() => window.__lector.ultimosAvisos[window.__lector.ultimosAvisos.length - 1] || ''),
    texto: (sel) => p.locator(sel).innerText(),
    tocar: (sel) => p.locator(sel).click(),
    visible: (sel) => p.locator(sel).isVisible(),
    // Espera a que se cumpla algo en la página. Devuelve false si no llega a tiempo.
    hasta: (f, arg, ms = 15000) => p.waitForFunction(f, arg, { timeout: ms, polling: 100 }).then(() => true, () => false),
    hastaRuta: (ruta, ms = 8000) => p.waitForFunction((r) => (location.hash.replace(/^#/, '') || '/') === r && !document.getElementById('pantalla').hasAttribute('aria-busy'), ruta, { timeout: ms, polling: 50 }).then(() => espera(120)).then(() => true, () => false),
    hastaModo: (modos, ms = 30000) => p.waitForFunction((m) => m.includes(window.__lector.lector.modo()), [].concat(modos), { timeout: ms, polling: 100 }).then(() => true, () => false),
    elegir: (archivos) => p.setInputFiles('#archivos', [].concat(archivos).map((a) => (a.includes('/') ? a : LIBROS + a))),
    accion: (nombre) => p.evaluate((n) => window.__acciones[n] && window.__acciones[n]({ action: n }), nombre),
    captura: (nombre, entera = false) => (capturas ? p.screenshot({ path: `${capturas}/${nombre}.png`, fullPage: entera }) : null),
    // Descarga una voz y la deja elegida, sin pasar por la pantalla (para preparar otras pruebas).
    async conVoz(vozId = 'pi-claude') {
      await p.evaluate(async (id) => {
        const { voces, lector } = window.__lector;
        const m = await import('./js/voces.js');
        await m.cargarVoces();
        const v = m.vozPorId(id);
        await m.descargarVoz(v.modelo);
        m.elegirVoz(id);
        void voces; void lector;
      }, vozId);
    },
    cerrar: () => navegador.close(),
  };
  return t;
}
