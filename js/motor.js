// Motor de voz local: reparte el trabajo entre dos trabajadores en segundo plano
// (el motor de voz y, para las voces Piper, el fonetizador).

let contador = 0;

function crearCanal(ruta, alError) {
  const trabajador = new Worker(ruta);
  const esperas = new Map();
  let listo;
  let falloInicial;
  const preparado = new Promise((ok, mal) => { listo = ok; falloInicial = mal; });
  preparado.catch(() => {});
  trabajador.onmessage = (ev) => {
    const m = ev.data || {};
    if (m.tipo === 'motor-listo' || m.tipo === 'fonetizador-listo') { listo(); return; }
    if (m.tipo === 'error' && m.fatal) {
      const e = new Error(m.mensaje);
      falloInicial(e);
      for (const p of esperas.values()) p.mal(e);
      esperas.clear();
      if (alError) alError(e);
      return;
    }
    const p = m.id != null && esperas.get(m.id);
    if (!p) return;
    esperas.delete(m.id);
    if (m.tipo === 'error') p.mal(new Error(m.mensaje)); else p.ok(m);
  };
  trabajador.onerror = (ev) => {
    const e = new Error('Fallo en segundo plano: ' + (ev.message || 'desconocido'));
    falloInicial(e);
    for (const p of esperas.values()) p.mal(e);
    esperas.clear();
    if (alError) alError(e);
  };
  return {
    preparado,
    pedir(mensaje, transferir) {
      const id = ++contador;
      return new Promise((ok, mal) => {
        esperas.set(id, { ok, mal });
        trabajador.postMessage(Object.assign({ id }, mensaje), transferir || []);
      });
    },
    cerrar() {
      trabajador.terminate();
      const e = new Error('cancelado');
      e.cancelado = true;
      for (const p of esperas.values()) p.mal(e);
      esperas.clear();
    },
  };
}

// Kokoro escribe la «ch» y la «y» fuerte con un solo signo; el fonetizador las da en dos.
function africadas(frase) {
  const out = [];
  for (let i = 0; i < frase.length; i++) {
    if (frase[i] === 0x74 && frase[i + 1] === 0x283) { out.push(0x2a7); i++; } else if (frase[i] === 0x64 && frase[i + 1] === 0x292) { out.push(0x2a4); i++; } else out.push(frase[i]);
  }
  return out;
}

export class MotorDeVoz {
  constructor({ base = '', registrar = () => {} } = {}) {
    this.base = base;
    this.registrar = registrar;
    this.canal = null;
    this.fonemas = null;
    this.modeloId = null;
    this.modelo = null;
    this.info = null;
    this.roto = false;   // el motor ha dado un fallo grave y hay que cargarlo de nuevo
    this.carga = null;   // promesa de la carga en curso
  }

  // Deja lista una voz ya descargada. Devuelve datos de la carga (tiempos, frecuencia).
  // Si esa misma voz ya se está cargando, devuelve la carga en curso en vez de empezar otra.
  usar(id, modelo) {
    if (this.modeloId === id && this.canal) {
      if (this.info) return Promise.resolve(this.info);
      if (this.carga) return this.carga;
    }
    const carga = this.cargar(id, modelo);
    this.carga = carga;
    const soltar = () => { if (this.carga === carga) this.carga = null; };
    carga.then(soltar, soltar);
    return carga;
  }

  async cargar(id, modelo) {
    this.cerrarMotor();
    const t0 = performance.now();
    this.roto = false;
    this.canal = crearCanal(this.base + 'motor/trabajador-voz.js', (e) => { this.roto = true; this.registrar('error', 'motor: ' + e.message); });
    this.modeloId = id;
    this.modelo = modelo;
    const canal = this.canal;
    try {
      await canal.preparado;
      const tMotor = performance.now();
      const r = await canal.pedir({ tipo: 'cargar', modelo });
      if (modelo.familia !== 'supertonic') await this.prepararFonemas();
      const info = {
        frecuencia: r.frecuencia, hablantes: r.hablantes,
        msMotor: Math.round(tMotor - t0), msLeer: r.msLeer, msCrear: r.msCrear,
        msTotal: Math.round(performance.now() - t0), memoria: r.memoria,
      };
      if (this.canal === canal) this.info = info;
      return info;
    } catch (e) {
      if (this.canal === canal) this.cerrarMotor();
      throw e;
    }
  }

  prepararFonemas() {
    if (!this.fonemas) {
      this.fonemas = crearCanal(this.base + 'fonetizador/trabajador-fonemas.js', (e) => {
        this.registrar('error', 'fonetizador: ' + e.message);
        this.fonemas = null;
      });
    }
    return this.fonemas.preparado;
  }

  // Convierte un trozo de texto (ya normalizado) en sonido.
  async sintetizar(texto, { sid = 0, velocidad = 1, pasos, idioma = 'es' } = {}) {
    if (!this.canal) throw new Error('No hay ninguna voz cargada.');
    const canal = this.canal;
    const modelo = this.modelo;
    const pedido = { tipo: 'sintetizar', texto, sid, velocidad };
    let msFonemas = 0;
    if (modelo.familia !== 'supertonic') {
      const t0 = performance.now();
      await this.prepararFonemas();
      const f = await this.fonemas.pedir({ tipo: 'fonemas', texto, voz: modelo.espeak || 'es' });
      msFonemas = performance.now() - t0;
      if (!f.frases.length) throw new Error('No se pudo convertir el texto en sonidos.');
      pedido.codepoints = modelo.familia === 'kokoro' ? f.frases.map(africadas) : f.frases;
    } else {
      pedido.idioma = idioma;
      pedido.pasos = pasos || 8;
    }
    const r = await canal.pedir(pedido);
    return { muestras: r.muestras, frecuencia: r.frecuencia, ms: r.ms + msFonemas };
  }

  cerrarMotor() {
    if (this.canal) this.canal.cerrar();
    this.canal = null;
    this.modeloId = null;
    this.modelo = null;
    this.info = null;
  }

  cerrar() {
    this.cerrarMotor();
    if (this.fonemas) this.fonemas.cerrar();
    this.fonemas = null;
  }
}
