// Trabajador del motor de voz (sherpa-onnx en WebAssembly).
// Carga una voz guardada en el teléfono y convierte trozos de texto en sonido.
// No toca la red: los archivos de la voz se leen de la base de datos local.
'use strict';

let motorListo = false;
let tts = null;
let cargando = Promise.resolve();
const esperandoMotor = [];
const ultimasLineas = [];

function anotar(linea) {
  ultimasLineas.push(String(linea).slice(0, 300));
  if (ultimasLineas.length > 25) ultimasLineas.shift();
}

function textoDeError(e) {
  let t = (e && (e.message || e.name)) || String(e);
  if (ultimasLineas.length) t += ' | motor: ' + ultimasLineas.slice(-4).join(' / ');
  return t;
}

self.Module = {
  locateFile: (ruta, carpeta) => (carpeta || '') + ruta,
  print: anotar,
  printErr: anotar,
  onRuntimeInitialized() {
    motorListo = true;
    self.postMessage({ tipo: 'motor-listo' });
    while (esperandoMotor.length) esperandoMotor.shift()();
  },
  onAbort(que) {
    self.postMessage({ tipo: 'error', fatal: true, mensaje: 'El motor de voz se ha detenido: ' + que });
  },
};

self.addEventListener('unhandledrejection', (ev) => {
  self.postMessage({ tipo: 'error', fatal: !motorListo, mensaje: 'Fallo del motor: ' + textoDeError(ev.reason) });
});

try {
  importScripts('sherpa-onnx-wasm-main-tts.js', 'sherpa-onnx-tts.js');
} catch (e) {
  self.postMessage({ tipo: 'error', fatal: true, mensaje: 'No se pudo cargar el motor de voz: ' + textoDeError(e) });
}

function cuandoMotor() {
  return motorListo ? Promise.resolve() : new Promise((ok) => esperandoMotor.push(ok));
}

function abrirBase() {
  return new Promise((ok, mal) => {
    const p = indexedDB.open('lector-voces', 1);
    p.onupgradeneeded = () => {
      const db = p.result;
      if (!db.objectStoreNames.contains('partes')) db.createObjectStore('partes');
      if (!db.objectStoreNames.contains('estado')) db.createObjectStore('estado');
    };
    p.onsuccess = () => ok(p.result);
    p.onerror = () => mal(p.error || new Error('No se pudo abrir el almacén de voces'));
  });
}

function leerParte(db, clave) {
  return new Promise((ok, mal) => {
    const p = db.transaction('partes', 'readonly').objectStore('partes').get(clave);
    p.onsuccess = () => ok(p.result);
    p.onerror = () => mal(p.error);
  });
}

function configDe(modelo) {
  const m = { numThreads: 1, debug: 0, provider: 'cpu' };
  if (modelo.familia === 'supertonic') {
    m.offlineTtsSupertonicModelConfig = {
      durationPredictor: '/duration_predictor.int8.onnx',
      textEncoder: '/text_encoder.int8.onnx',
      vectorEstimator: '/vector_estimator.int8.onnx',
      vocoder: '/vocoder.int8.onnx',
      ttsJson: '/tts.json',
      unicodeIndexer: '/unicode_indexer.bin',
      voiceStyle: '/voice.bin',
    };
  } else if (modelo.familia === 'piper') {
    m.offlineTtsVitsModelConfig = {
      model: '/modelo.onnx', lexicon: '', tokens: '/tokens.txt', dataDir: '',
      noiseScale: 0.667, noiseScaleW: 0.8, lengthScale: 1.0,
    };
  } else if (modelo.familia === 'kokoro') {
    m.offlineTtsKokoroModelConfig = {
      model: '/model.int8.onnx', voices: '/voices.bin', tokens: '/tokens.txt',
      dataDir: '', lengthScale: 1.0, lexicon: '', lang: '',
    };
  } else {
    throw new Error('Tipo de voz desconocido: ' + modelo.familia);
  }
  return { offlineTtsModelConfig: m, ruleFsts: '', ruleFars: '', maxNumSentences: 1 };
}

async function cargar(modelo) {
  await cuandoMotor();
  const t0 = performance.now();
  if (tts) { try { tts.free(); } catch (e) { /* nada */ } tts = null; }
  const db = await abrirBase();
  const puestos = [];
  try {
    for (const a of modelo.archivos) {
      const todo = new Uint8Array(a.bytes);
      let pos = 0;
      for (const p of a.partes) {
        const buf = await leerParte(db, p.ruta);
        if (!buf) throw new Error('Falta un trozo de la voz (' + p.ruta + '). Hay que descargarla otra vez.');
        todo.set(new Uint8Array(buf), pos);
        pos += buf.byteLength;
      }
      if (pos !== a.bytes) throw new Error('El archivo ' + a.nombre + ' no tiene el tamaño esperado.');
      try { Module.FS_unlink('/' + a.nombre); } catch (e) { /* no existía */ }
      Module.FS_createDataFile('/', a.nombre, todo, true, true, true);
      puestos.push(a.nombre);
    }
  } finally {
    db.close();
  }
  const tLeido = performance.now();
  tts = createOfflineTts(Module, configDe(modelo));
  // Una vez cargada la voz, los archivos ya no hacen falta en memoria.
  for (const n of puestos) { try { Module.FS_unlink('/' + n); } catch (e) { /* nada */ } }
  return {
    frecuencia: tts.sampleRate,
    hablantes: tts.numSpeakers,
    msLeer: Math.round(tLeido - t0),
    msCrear: Math.round(performance.now() - tLeido),
    memoria: Module.HEAPU8 ? Module.HEAPU8.length : 0,
  };
}

function sintetizar(p) {
  if (!tts) throw new Error('No hay ninguna voz cargada.');
  const cfg = { sid: p.sid || 0, speed: p.velocidad || 1.0 };
  let texto = p.texto || '';
  if (p.codepoints) { cfg.phonemeCodepoints = p.codepoints; texto = ''; }
  if (p.pasos) cfg.numSteps = p.pasos;
  if (p.idioma) cfg.extra = { lang: p.idioma };
  const t0 = performance.now();
  const audio = tts.generateWithConfig(texto, cfg);
  const ms = performance.now() - t0;
  if (!audio.samples || !audio.samples.length) throw new Error('La voz no ha devuelto sonido para: «' + (p.texto || '').slice(0, 60) + '»');
  return { muestras: audio.samples, frecuencia: audio.sampleRate, ms };
}

self.onmessage = (ev) => {
  const p = ev.data || {};
  if (p.tipo === 'cargar') {
    cargando = cargando.then(() => cargar(p.modelo)).then(
      (r) => self.postMessage(Object.assign({ tipo: 'voz-lista', id: p.id }, r)),
      (e) => self.postMessage({ tipo: 'error', id: p.id, mensaje: textoDeError(e) }),
    );
  } else if (p.tipo === 'sintetizar') {
    cargando.then(() => {
      try {
        const r = sintetizar(p);
        self.postMessage({ tipo: 'audio', id: p.id, muestras: r.muestras, frecuencia: r.frecuencia, ms: r.ms }, [r.muestras.buffer]);
      } catch (e) {
        self.postMessage({ tipo: 'error', id: p.id, mensaje: textoDeError(e) });
      }
    });
  }
};
