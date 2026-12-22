// Voces: cuáles hay, cuáles están descargadas en el teléfono, descargar y borrar.
// La voz elegida vale para todos los libros y se guarda en los ajustes.
import { VOCES, GRUPOS } from './catalogo.js';
import { ajustes, guardarAjustes } from './ajustes.js';
import { descargarModelo, modeloCompleto } from './descargas.js';
import { clavesGuardadas, borrarModelo } from './almacen.js';
import { anotar } from './informe.js';

export { VOCES, GRUPOS };

export const voces = {
  modelos: null,            // voces/modelos.json
  completos: new Set(),     // modelos ya guardados en el teléfono
  enDescarga: new Map(),    // modelo -> porcentaje
  cancelar: null,
  oyentes: new Set(),
};

const megas = (bytes) => Math.round(bytes / 1e6);
const avisar = () => { for (const f of voces.oyentes) { try { f(); } catch (e) { /* un oyente roto no para a los demás */ } } };

let cargando = null;
export function cargarVoces() {
  if (!cargando) {
    cargando = (async () => {
      voces.modelos = await (await fetch('voces/modelos.json')).json();
      const claves = await clavesGuardadas();
      for (const [id, m] of Object.entries(voces.modelos)) if (await modeloCompleto(m, claves)) voces.completos.add(id);
      anotar('sistema', `voces descargadas: ${voces.completos.size ? [...voces.completos].join(', ') : 'ninguna'}`);
      // Si la voz elegida ya no está (se borró), se queda sin elegir.
      const v = vozElegida();
      if (v && !voces.completos.has(v.modelo)) anotar('sistema', `la voz elegida (${v.nombre}) no está descargada`);
      avisar();
      return voces.modelos;
    })();
    cargando.catch(() => { cargando = null; });
  }
  return cargando;
}

export function vozPorId(id) {
  return VOCES.find((v) => v.id === id) || null;
}

export function vozElegida() {
  return vozPorId(ajustes.voz);
}

// ¿Se puede leer ya con la voz elegida?
export function vozLista() {
  const v = vozElegida();
  return !!(v && voces.completos.has(v.modelo));
}

export function elegirVoz(id) {
  ajustes.voz = id;
  guardarAjustes();
  avisar();
}

export function megasDe(modeloId) {
  const m = voces.modelos && voces.modelos[modeloId];
  return m ? megas(m.bytes) : 0;
}

// Descarga un modelo de voz. alProgreso(porcentaje). Lanza un error con nombre AbortError si se cancela.
export async function descargarVoz(modeloId, alProgreso = () => {}) {
  await cargarVoces();
  if (voces.completos.has(modeloId)) return;
  if (navigator.onLine === false) throw new Error('Failed to fetch: sin conexión');
  if (voces.cancelar) voces.cancelar.abort();
  voces.cancelar = new AbortController();
  const senal = voces.cancelar.signal;
  const modelo = voces.modelos[modeloId];
  voces.enDescarga.set(modeloId, 0);
  avisar();
  anotar('descarga', `empieza ${modeloId} (${megas(modelo.bytes)} megas)`);
  const t0 = performance.now();
  let pintado = -10;
  try {
    await descargarModelo(modeloId, modelo, {
      senal,
      alProgreso: (hechos, total) => {
        const pc = Math.min(99, Math.floor((100 * hechos) / total));
        voces.enDescarga.set(modeloId, pc);
        if (pc >= pintado + 5) { pintado = pc; avisar(); }
        alProgreso(pc);
      },
    });
    voces.completos.add(modeloId);
    anotar('descarga', `${modeloId} guardada en ${((performance.now() - t0) / 1000).toFixed(0)} s`);
  } finally {
    voces.enDescarga.delete(modeloId);
    if (voces.cancelar && voces.cancelar.signal === senal) voces.cancelar = null;
    avisar();
  }
}

export function cancelarDescarga() {
  if (voces.cancelar) voces.cancelar.abort();
}

export async function borrarVoz(modeloId) {
  await cargarVoces();
  await borrarModelo(modeloId, voces.modelos[modeloId]);
  voces.completos.delete(modeloId);
  anotar('descarga', `voz borrada: ${modeloId}`);
  avisar();
}

export function mensajeDeError(e) {
  const t = (e && e.message) || String(e);
  if (/Failed to fetch|NetworkError|Load failed|network|sin conexión/i.test(t)) return 'no hay conexión o se ha cortado';
  if (/QuotaExceeded|quota/i.test(t) || (e && e.name === 'QuotaExceededError')) return 'no queda sitio en el teléfono';
  return t;
}
