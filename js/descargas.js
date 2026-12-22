// Descarga de voces: baja los trozos que falten, los comprueba y los guarda en el teléfono.
import { clavesGuardadas, guardarParte, guardarEstado, pedirPermanencia } from './almacen.js';

async function huella(buf) {
  if (!(crypto && crypto.subtle)) return null;
  const h = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function bajar(ruta, alRecibir, senal) {
  const r = await fetch(ruta, { cache: 'no-store', signal: senal });
  if (!r.ok) throw new Error('El servidor ha respondido ' + r.status + ' al pedir ' + ruta);
  if (!r.body || !r.body.getReader) {
    const todo = await r.arrayBuffer();
    alRecibir(todo.byteLength);
    return todo;
  }
  const lector = r.body.getReader();
  const trozos = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    trozos.push(value);
    total += value.byteLength;
    alRecibir(value.byteLength);
  }
  const junto = new Uint8Array(total);
  let pos = 0;
  for (const t of trozos) { junto.set(t, pos); pos += t.byteLength; }
  return junto.buffer;
}

// ¿Está entera la voz en el teléfono?
export async function modeloCompleto(modelo, claves) {
  const c = claves || await clavesGuardadas();
  return modelo.archivos.every((a) => a.partes.every((p) => c.has(p.ruta)));
}

// Descarga lo que falte de un modelo. alProgreso(bytesHechos, bytesTotales).
export async function descargarModelo(id, modelo, { alProgreso = () => {}, senal } = {}) {
  const ya = await clavesGuardadas();
  let hechos = 0;
  const partes = [];
  for (const a of modelo.archivos) for (const p of a.partes) {
    if (ya.has(p.ruta)) hechos += p.bytes; else partes.push(p);
  }
  alProgreso(hechos, modelo.bytes);
  for (const p of partes) {
    let buf = null;
    let ultimoError = null;
    for (let intento = 0; intento < 3 && !buf; intento++) {
      const antes = hechos;
      try {
        const b = await bajar(p.ruta, (n) => { hechos += n; alProgreso(hechos, modelo.bytes); }, senal);
        if (b.byteLength !== p.bytes) throw new Error('Trozo incompleto: ' + p.ruta);
        const h = await huella(b);
        if (h && h !== p.sha256) throw new Error('Trozo dañado: ' + p.ruta);
        buf = b;
      } catch (e) {
        if (senal && senal.aborted) throw e;
        ultimoError = e;
        hechos = antes;
        alProgreso(hechos, modelo.bytes);
        await new Promise((ok) => setTimeout(ok, 800 * (intento + 1)));
      }
    }
    if (!buf) throw ultimoError || new Error('No se pudo descargar ' + p.ruta);
    await guardarParte(p.ruta, buf);
  }
  await guardarEstado('modelo:' + id, { completo: true, bytes: modelo.bytes, fecha: Date.now() });
  pedirPermanencia();
  return true;
}
