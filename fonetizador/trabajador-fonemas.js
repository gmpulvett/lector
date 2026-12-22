// Trabajador del fonetizador (piper-phonemize con espeak-ng, en WebAssembly).
// Convierte texto en español en sonidos (fonemas) para las voces Piper.
'use strict';

let listo = false;
let fallo = null;
const cola = [];

self.Module = {
  locateFile: (ruta, carpeta) => (carpeta || '') + ruta,
  print() {},
  printErr() {},
  onRuntimeInitialized() {
    preparar().then(
      () => { listo = true; self.postMessage({ tipo: 'fonetizador-listo' }); despachar(); },
      (e) => { fallo = e; self.postMessage({ tipo: 'error', fatal: true, mensaje: 'No se pudo preparar el fonetizador: ' + (e.message || e) }); despachar(); },
    );
  },
  onAbort(que) {
    self.postMessage({ tipo: 'error', fatal: true, mensaje: 'El fonetizador se ha detenido: ' + que });
  },
};

try {
  importScripts('piper-phonemize-wasm-main.js', 'piper-phonemize.js');
} catch (e) {
  self.postMessage({ tipo: 'error', fatal: true, mensaje: 'No se pudo cargar el fonetizador: ' + (e.message || e) });
}

async function preparar() {
  const r = await fetch('espeak-es.bin');
  if (!r.ok) throw new Error('faltan los datos de pronunciación (' + r.status + ')');
  const buf = await r.arrayBuffer();
  const n = new DataView(buf).getUint32(0, true);
  const indice = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const base = 4 + n;
  const carpetas = new Set();
  for (const f of indice) {
    const corte = f.nombre.lastIndexOf('/');
    const carpeta = f.nombre.slice(0, corte);
    if (!carpetas.has(carpeta)) {
      Module.FS_createPath('/', carpeta.replace(/^\//, ''), true, true);
      carpetas.add(carpeta);
    }
    Module.FS_createDataFile(carpeta, f.nombre.slice(corte + 1), new Uint8Array(buf.slice(base + f.inicio, base + f.fin)), true, true, true);
  }
  const ret = piperPhonemizeInitialize();
  if (!(ret > 0)) throw new Error('espeak-ng no arranca (' + ret + ')');
}

function atender(p) {
  if (fallo) { self.postMessage({ tipo: 'error', id: p.id, mensaje: 'El fonetizador no está disponible.' }); return; }
  try {
    const frases = piperPhonemize(p.texto, p.voz || 'es');
    if (!frases) throw new Error('no se pudo fonetizar');
    self.postMessage({ tipo: 'fonemas', id: p.id, frases: frases.filter((f) => f.length > 0) });
  } catch (e) {
    self.postMessage({ tipo: 'error', id: p.id, mensaje: 'Fallo al fonetizar: ' + (e.message || e) });
  }
}

function despachar() {
  while (cola.length) atender(cola.shift());
}

self.onmessage = (ev) => {
  const p = ev.data || {};
  if (p.tipo !== 'fonemas') return;
  if (listo || fallo) atender(p); else cola.push(p);
};
