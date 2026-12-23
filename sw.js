// Servicio sin conexión del Lector.
// Guarda la aplicación (no las voces ni los libros) en la base de datos del teléfono para abrirla en modo avión.
// No usa la caché del navegador a propósito: otra aplicación del mismo sitio podría vaciarla.
//
// Cómo se actualiza: cada versión se descarga entera antes de usarse. Mientras tanto sigue sirviéndose la anterior,
// así nunca se mezclan archivos de dos versiones. Los archivos grandes que no cambian de una versión a otra
// (el motor de voz, el lector de PDF, el reconocedor de texto) llevan su propia marca y no se vuelven a bajar.
'use strict';

const VERSION = 'lector-5';   // debe coincidir con js/version.js
const PESADO = 'pesado-1';    // cambia solo cuando cambia alguno de los archivos grandes

const NUCLEO = [
  './', 'css/estilos.css', 'manifest.webmanifest',
  'js/app.js', 'js/version.js', 'js/ui.js', 'js/navegacion.js', 'js/mando.js', 'js/plataforma.js', 'js/servicio.js',
  'js/ajustes.js', 'js/informe.js', 'js/lector.js', 'js/libros.js', 'js/voces.js', 'js/catalogo.js', 'js/cuento.js', 'js/texto-ejemplo.js',
  'js/reproductor.js', 'js/motor.js', 'js/audio.js', 'js/muestras.js', 'js/normalizar.js', 'js/descargas.js', 'js/almacen.js',
  'js/importador.js', 'js/importar.js',
  'js/formatos/comun.js', 'js/formatos/texto.js', 'js/formatos/rtf.js', 'js/formatos/html.js', 'js/formatos/epub.js',
  'js/formatos/oficina.js', 'js/formatos/pdf-texto.js', 'js/formatos/pdf.js',
  'js/pantallas/biblioteca.js', 'js/pantallas/lectura.js', 'js/pantallas/voces.js', 'js/pantallas/ajustes.js',
  'lib/fflate/fflate.js',
  'voces/modelos.json', 'iconos/icono-180.png', 'iconos/icono-192.png', 'iconos/icono-512.png',
];

const PESADOS = [
  'motor/trabajador-voz.js', 'motor/sherpa-onnx-wasm-main-tts.js', 'motor/sherpa-onnx-tts.js', 'motor/sherpa-onnx-wasm-main-tts.wasm',
  'fonetizador/trabajador-fonemas.js', 'fonetizador/piper-phonemize-wasm-main.js', 'fonetizador/piper-phonemize.js',
  'fonetizador/piper-phonemize-wasm-main.wasm', 'fonetizador/espeak-es.bin',
  'lib/pdfjs/pdf.min.js', 'lib/pdfjs/pdf.worker.min.js',
  'lib/tesseract/tesseract.esm.min.js', 'lib/tesseract/worker.min.js', 'lib/tesseract/tesseract-core-simd-lstm.wasm.js', 'lib/tesseract/spa.traineddata.gz',
  // Muestras grabadas de las voces: suenan al instante en la pantalla de voces.
  'muestras/st-f1.mp3', 'muestras/st-f2.mp3', 'muestras/st-f3.mp3', 'muestras/st-f4.mp3', 'muestras/st-f5.mp3', 'muestras/st-m1.mp3', 'muestras/st-m2.mp3', 'muestras/st-m3.mp3', 'muestras/st-m4.mp3',
  'muestras/st-m5.mp3', 'muestras/pi-claude.mp3', 'muestras/pi-sharvard-m.mp3', 'muestras/pi-sharvard-h.mp3', 'muestras/pi-miro.mp3', 'muestras/pi-davefx.mp3', 'muestras/pi-ald.mp3', 'muestras/pi-daniela.mp3',
];

// Se guardan la primera vez que hacen falta (tablas de letras de algunos PDF): son muchas y casi nunca se usan.
const AL_USAR = /^lib\/pdfjs\/cmaps\/[\w.-]+$/;

// Los archivos grandes de la primera versión publicada son los mismos: se aprovechan en vez de bajarlos otra vez.
const HEREDADOS = { marca: 'lector-1', rutas: PESADOS.filter((r) => r.startsWith('motor/') || r.startsWith('fonetizador/')) };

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
    tx.onabort = () => ok();
  });
}

const esPesado = (ruta) => PESADOS.includes(ruta) || AL_USAR.test(ruta);
const marcaDe = (ruta) => (esPesado(ruta) ? PESADO : VERSION);
const claveDe = (ruta) => marcaDe(ruta) + '|' + ruta;
const direccion = (ruta) => new URL(ruta, self.registration.scope).href;

// Baja un archivo saltándose cualquier copia vieja que guarden el navegador o el servidor.
async function bajar(ruta) {
  const r = await fetch(direccion(ruta) + '?v=' + encodeURIComponent(marcaDe(ruta)), { cache: 'no-cache' });
  if (!r.ok) throw new Error('No se pudo guardar ' + ruta + ' (' + r.status + ')');
  const cuerpo = await r.arrayBuffer();
  await escribir(claveDe(ruta), { cuerpo, tipo: r.headers.get('Content-Type') || 'application/octet-stream' });
}

function aRespuesta(g) {
  return new Response(g.cuerpo, { status: 200, headers: { 'Content-Type': g.tipo, 'Content-Length': String(g.cuerpo.byteLength) } });
}

self.addEventListener('install', (ev) => {
  ev.waitUntil((async () => {
    const ya = new Set(await claves());
    for (const ruta of PESADOS) {
      if (ya.has(claveDe(ruta))) continue;
      const vieja = HEREDADOS.marca + '|' + ruta;
      if (HEREDADOS.rutas.includes(ruta) && ya.has(vieja)) {
        const g = await leer(vieja).catch(() => null);
        if (g && g.cuerpo) { await escribir(claveDe(ruta), g); continue; }
      }
      await bajar(ruta);
    }
    // El núcleo se baja siempre entero: si falla un archivo, la instalación falla y sigue valiendo la versión anterior.
    const cola = NUCLEO.slice();
    const tanda = async () => { while (cola.length) await bajar(cola.shift()); };
    await Promise.all([tanda(), tanda(), tanda(), tanda(), tanda(), tanda()]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil((async () => {
    for (const c of await claves()) {
      if (!c.startsWith(VERSION + '|') && !c.startsWith(PESADO + '|')) await borrar(c);
    }
    await self.clients.claim();
  })());
});

async function responder(peticion, ruta) {
  const g = await leer(claveDe(ruta)).catch(() => null);
  if (g) {
    // Safari pide el sonido por tramos: se le da el tramo pedido.
    const tramo = /^bytes=(\d*)-(\d*)$/.exec(peticion.headers.get('Range') || '');
    if (tramo && (tramo[1] || tramo[2])) {
      const total = g.cuerpo.byteLength;
      let ini = tramo[1] ? Number(tramo[1]) : Math.max(0, total - Number(tramo[2]));
      let fin = tramo[1] && tramo[2] ? Math.min(Number(tramo[2]), total - 1) : total - 1;
      if (ini >= total || ini > fin) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${total}` } });
      return new Response(g.cuerpo.slice(ini, fin + 1), { status: 206, headers: { 'Content-Type': g.tipo, 'Content-Length': String(fin - ini + 1), 'Content-Range': `bytes ${ini}-${fin}/${total}`, 'Accept-Ranges': 'bytes' } });
    }
    return aRespuesta(g);
  }
  // No debería faltar nada del núcleo; lo que se guarda al usarlo sí llega aquí la primera vez.
  try {
    const r = await fetch(peticion.url, { cache: 'no-cache' });
    if (r.ok) {
      const copia = r.clone();
      copia.arrayBuffer().then((cuerpo) => escribir(claveDe(ruta), { cuerpo, tipo: copia.headers.get('Content-Type') || 'application/octet-stream' })).catch(() => {});
    }
    return r;
  } catch (e) {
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
  if (!NUCLEO.includes(ruta) && !esPesado(ruta)) return; // voces y demás: directo a la red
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
