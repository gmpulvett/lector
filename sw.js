// Servicio sin conexión del Lector.
// Guarda la aplicación (no las voces) en la base de datos del teléfono para poder abrirla en modo avión.
// No usa la caché del navegador a propósito: otra aplicación del mismo sitio podría vaciarla.
'use strict';

const VERSION = 'lector-1';

// Archivos pequeños: se piden siempre a la red (para tener lo último) y, si no hay red, se usa la copia.
const NUCLEO = [
  './', 'css/estilos.css', 'manifest.webmanifest',
  'js/app.js', 'js/catalogo.js', 'js/texto-ejemplo.js', 'js/normalizar.js', 'js/motor.js', 'js/reproductor.js',
  'js/voz-telefono.js', 'js/descargas.js', 'js/almacen.js', 'js/informe.js', 'js/audio.js',
  'voces/modelos.json', 'iconos/icono-180.png', 'iconos/icono-192.png', 'iconos/icono-512.png',
];

// Archivos grandes que no cambian dentro de una versión: se sirve primero la copia.
const PESADOS = [
  'motor/trabajador-voz.js', 'motor/sherpa-onnx-wasm-main-tts.js', 'motor/sherpa-onnx-tts.js', 'motor/sherpa-onnx-wasm-main-tts.wasm',
  'fonetizador/trabajador-fonemas.js', 'fonetizador/piper-phonemize-wasm-main.js', 'fonetizador/piper-phonemize.js',
  'fonetizador/piper-phonemize-wasm-main.wasm', 'fonetizador/espeak-es.bin',
];

const ALCANCE = new URL(self.registration.scope).pathname;
let base = null;

function abrir() {
  if (!base) {
    base = new Promise((ok, mal) => {
      const p = indexedDB.open('lector-app', 1);
      p.onupgradeneeded = () => { if (!p.result.objectStoreNames.contains('archivos')) p.result.createObjectStore('archivos'); };
      p.onsuccess = () => { p.result.onclose = () => { base = null; }; ok(p.result); };
      p.onerror = () => { base = null; mal(p.error); };
    });
  }
  return base;
}

async function leer(clave) {
  const db = await abrir();
  return new Promise((ok, mal) => {
    const p = db.transaction('archivos').objectStore('archivos').get(clave);
    p.onsuccess = () => ok(p.result);
    p.onerror = () => mal(p.error);
  });
}

async function escribir(clave, valor) {
  const db = await abrir();
  return new Promise((ok, mal) => {
    const tx = db.transaction('archivos', 'readwrite');
    tx.objectStore('archivos').put(valor, clave);
    tx.oncomplete = () => ok();
    tx.onerror = () => mal(tx.error);
    tx.onabort = () => mal(tx.error);
  });
}

async function claves() {
  const db = await abrir();
  return new Promise((ok, mal) => {
    const p = db.transaction('archivos').objectStore('archivos').getAllKeys();
    p.onsuccess = () => ok(p.result);
    p.onerror = () => mal(p.error);
  });
}

async function borrar(clave) {
  const db = await abrir();
  return new Promise((ok) => {
    const tx = db.transaction('archivos', 'readwrite');
    tx.objectStore('archivos').delete(clave);
    tx.oncomplete = () => ok();
    tx.onerror = () => ok();
  });
}

const claveDe = (ruta) => (PESADOS.includes(ruta) ? VERSION + '|' : 'n|') + ruta;

async function guardar(ruta, respuesta) {
  const cuerpo = await respuesta.arrayBuffer();
  await escribir(claveDe(ruta), { cuerpo, tipo: respuesta.headers.get('Content-Type') || 'application/octet-stream' });
}

function aRespuesta(g) {
  return new Response(g.cuerpo, { status: 200, headers: { 'Content-Type': g.tipo, 'Content-Length': String(g.cuerpo.byteLength) } });
}

function conPlazo(promesa, ms) {
  return new Promise((ok, mal) => {
    const t = setTimeout(() => mal(new Error('plazo')), ms);
    promesa.then((v) => { clearTimeout(t); ok(v); }, (e) => { clearTimeout(t); mal(e); });
  });
}

const direccion = (ruta) => new URL(ruta, self.registration.scope).href;

self.addEventListener('install', (ev) => {
  ev.waitUntil((async () => {
    const ya = new Set(await claves());
    for (const ruta of [...NUCLEO, ...PESADOS]) {
      if (PESADOS.includes(ruta) && ya.has(claveDe(ruta))) continue;
      const r = await fetch(direccion(ruta), { cache: 'no-cache' });
      if (!r.ok) throw new Error('No se pudo guardar ' + ruta + ' (' + r.status + ')');
      await guardar(ruta, r);
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil((async () => {
    for (const c of await claves()) {
      const viejo = !c.startsWith('n|') && !c.startsWith(VERSION + '|');
      const sobra = c.startsWith('n|') && !NUCLEO.includes(c.slice(2));
      if (viejo || sobra) await borrar(c);
    }
    await self.clients.claim();
  })());
});

async function responder(peticion, ruta) {
  const pesado = PESADOS.includes(ruta);
  if (pesado) {
    const g = await leer(claveDe(ruta)).catch(() => null);
    if (g) return aRespuesta(g);
  }
  try {
    const r = await conPlazo(fetch(peticion.url, { cache: 'no-cache' }), pesado ? 120000 : 5000);
    if (!r.ok) throw new Error('respuesta ' + r.status);
    guardar(ruta, r.clone()).catch(() => {});
    return r;
  } catch (e) {
    const g = await leer(claveDe(ruta)).catch(() => null);
    if (g) return aRespuesta(g);
    return new Response('Sin conexión y sin copia guardada de ' + ruta, { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}

self.addEventListener('fetch', (ev) => {
  const peticion = ev.request;
  if (peticion.method !== 'GET') return;
  const url = new URL(peticion.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(ALCANCE)) return;
  let ruta = url.pathname.slice(ALCANCE.length);
  if (ruta === '' || ruta === 'index.html') ruta = './';
  if (!NUCLEO.includes(ruta) && !PESADOS.includes(ruta)) return; // voces y demás: directo a la red
  ev.respondWith(responder(peticion, ruta));
});

self.addEventListener('message', (ev) => {
  const m = ev.data || {};
  if (m.tipo !== 'estado' || !ev.ports || !ev.ports[0]) return;
  claves().then((c) => {
    const tengo = new Set(c);
    const faltan = [...NUCLEO, ...PESADOS].filter((r) => !tengo.has(claveDe(r)));
    ev.ports[0].postMessage({ lista: faltan.length === 0, version: VERSION, archivos: c.length, faltan: faltan.length });
  }, () => ev.ports[0].postMessage({ lista: false, version: VERSION }));
});
