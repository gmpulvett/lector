// Almacén local de voces (IndexedDB). Aquí se guardan los trozos descargados de cada voz,
// para que funcionen sin internet. No se usa la caché del navegador a propósito:
// otra aplicación del mismo sitio podría vaciarla.

const NOMBRE = 'lector-voces';
let abierta = null;

export function abrirAlmacen() {
  if (!abierta) {
    abierta = new Promise((ok, mal) => {
      const p = indexedDB.open(NOMBRE, 1);
      p.onupgradeneeded = () => {
        const db = p.result;
        if (!db.objectStoreNames.contains('partes')) db.createObjectStore('partes');
        if (!db.objectStoreNames.contains('estado')) db.createObjectStore('estado');
      };
      p.onsuccess = () => {
        const db = p.result;
        db.onversionchange = () => { db.close(); abierta = null; };
        db.onclose = () => { abierta = null; };
        ok(db);
      };
      p.onerror = () => { abierta = null; mal(p.error || new Error('No se pudo abrir el almacén de voces')); };
      p.onblocked = () => { /* otra pestaña lo tiene abierto: se resuelve sola al cerrarla */ };
    });
  }
  return abierta;
}

function pedir(peticion) {
  return new Promise((ok, mal) => {
    peticion.onsuccess = () => ok(peticion.result);
    peticion.onerror = () => mal(peticion.error);
  });
}

function terminar(tx) {
  return new Promise((ok, mal) => {
    tx.oncomplete = () => ok();
    tx.onerror = () => mal(tx.error);
    tx.onabort = () => mal(tx.error || new Error('Operación cancelada'));
  });
}

// En iPhone la conexión con la base de datos puede perderse al volver de segundo plano:
// si una operación falla por eso, se abre de nuevo y se repite una vez.
async function conReintento(operacion) {
  try {
    return await operacion(await abrirAlmacen());
  } catch (e) {
    if (e && (e.name === 'QuotaExceededError')) throw e;
    try { (await abierta).close(); } catch (e2) { /* ya estaba cerrada */ }
    abierta = null;
    return operacion(await abrirAlmacen());
  }
}

export function clavesGuardadas() {
  return conReintento(async (db) => new Set(await pedir(db.transaction('partes').objectStore('partes').getAllKeys())));
}

export function guardarParte(clave, datos) {
  return conReintento(async (db) => {
    const tx = db.transaction('partes', 'readwrite');
    tx.objectStore('partes').put(datos, clave);
    await terminar(tx);
  });
}

export async function leerEstado(clave) {
  const db = await abrirAlmacen();
  return pedir(db.transaction('estado').objectStore('estado').get(clave));
}

export async function guardarEstado(clave, valor) {
  const db = await abrirAlmacen();
  const tx = db.transaction('estado', 'readwrite');
  tx.objectStore('estado').put(valor, clave);
  await terminar(tx);
}

export async function estadosGuardados() {
  const db = await abrirAlmacen();
  const st = db.transaction('estado').objectStore('estado');
  const [claves, valores] = await Promise.all([pedir(st.getAllKeys()), pedir(st.getAll())]);
  const out = {};
  claves.forEach((c, i) => { out[c] = valores[i]; });
  return out;
}

export async function borrarModelo(id, modelo) {
  const db = await abrirAlmacen();
  const tx = db.transaction(['partes', 'estado'], 'readwrite');
  for (const a of modelo.archivos) for (const p of a.partes) tx.objectStore('partes').delete(p.ruta);
  tx.objectStore('estado').delete('modelo:' + id);
  await terminar(tx);
}

export async function borrarTodasLasVoces() {
  const db = await abrirAlmacen();
  const tx = db.transaction(['partes', 'estado'], 'readwrite');
  tx.objectStore('partes').clear();
  tx.objectStore('estado').clear();
  await terminar(tx);
}

export async function espacio() {
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const e = await navigator.storage.estimate();
      return { usado: e.usage || 0, cupo: e.quota || 0 };
    }
  } catch (e) { /* sin datos */ }
  return null;
}

export async function pedirPermanencia() {
  try {
    if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
  } catch (e) { /* no disponible */ }
  return null;
}
