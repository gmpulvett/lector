// Biblioteca guardada en el teléfono (IndexedDB): fichas de los libros, su texto por capítulos,
// el archivo original (para poder compartirlo) y los trabajos de reconocimiento a medias.

const NOMBRE = 'lector-libros';
let abierta = null;

function abrir() {
  if (!abierta) {
    abierta = new Promise((ok, mal) => {
      const p = indexedDB.open(NOMBRE, 1);
      p.onupgradeneeded = () => {
        const db = p.result;
        if (!db.objectStoreNames.contains('libros')) db.createObjectStore('libros', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('textos')) db.createObjectStore('textos');       // «id|00012» -> { titulo, parrafos }
        if (!db.objectStoreNames.contains('originales')) db.createObjectStore('originales'); // id -> { nombre, tipo, datos }
        if (!db.objectStoreNames.contains('trabajos')) db.createObjectStore('trabajos', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('paginas')) db.createObjectStore('paginas');     // «id|00012» -> página reconocida
      };
      p.onsuccess = () => {
        const db = p.result;
        db.onversionchange = () => { db.close(); abierta = null; };
        db.onclose = () => { abierta = null; };
        ok(db);
      };
      p.onerror = () => { abierta = null; mal(p.error || new Error('No se pudo abrir la biblioteca')); };
    });
  }
  return abierta;
}

const pedir = (peticion) => new Promise((ok, mal) => { peticion.onsuccess = () => ok(peticion.result); peticion.onerror = () => mal(peticion.error); });
const terminar = (tx) => new Promise((ok, mal) => {
  tx.oncomplete = () => ok();
  tx.onerror = () => mal(tx.error);
  tx.onabort = () => mal(tx.error || new Error('Operación cancelada'));
});

// En iPhone la conexión con la base de datos puede perderse al volver de segundo plano:
// si una operación falla por eso, se abre de nuevo y se repite una vez.
async function con(operacion) {
  try {
    return await operacion(await abrir());
  } catch (e) {
    if (e && e.name === 'QuotaExceededError') throw e;
    try { (await abierta).close(); } catch (e2) { /* ya estaba cerrada */ }
    abierta = null;
    return operacion(await abrir());
  }
}

const clave = (id, n) => id + '|' + String(n).padStart(5, '0');
const rango = (id) => IDBKeyRange.bound(id + '|', id + '|\uffff');

export function nuevoId() {
  return 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export function listarLibros() {
  return con((db) => pedir(db.transaction('libros').objectStore('libros').getAll()));
}

export function leerLibro(id) {
  return con((db) => pedir(db.transaction('libros').objectStore('libros').get(id)));
}

export function guardarLibro(libro) {
  return con(async (db) => {
    const tx = db.transaction('libros', 'readwrite');
    tx.objectStore('libros').put(libro);
    await terminar(tx);
    return libro;
  });
}

// Cambia campos de la ficha sin pisar lo que otra parte del programa acabe de guardar.
export function cambiarLibro(id, cambios) {
  return con(async (db) => {
    const tx = db.transaction('libros', 'readwrite');
    const almacen = tx.objectStore('libros');
    const actual = await pedir(almacen.get(id));
    if (!actual) { await terminar(tx); return null; }
    const nuevo = Object.assign(actual, typeof cambios === 'function' ? cambios(actual) : cambios);
    almacen.put(nuevo);
    await terminar(tx);
    return nuevo;
  });
}

// leido: resultado de leer un archivo ({ titulo, autor, capitulos, letras, formato... }). archivo: File original, o null.
export async function crearLibro(id, leido, archivo) {
  let original = null;
  if (archivo) original = { nombre: archivo.name || 'libro', tipo: archivo.type || 'application/octet-stream', datos: await archivo.arrayBuffer() };
  const ficha = {
    id,
    titulo: leido.titulo,
    autor: leido.autor || '',
    formato: leido.formato || '',
    nombreArchivo: archivo ? archivo.name || '' : '',
    bytes: original ? original.datos.byteLength : 0,
    anadido: Date.now(),
    leido: 0,
    terminado: 0,
    capitulos: leido.capitulos.map((c) => ({ titulo: c.titulo, letras: c.letras })),
    letras: leido.letras,
    pos: { c: 0, p: -1, k: 0 },
    avance: 0,
    marcadores: [],
    paginas: leido.paginas || 0,
    reconocidas: leido.reconocidas || 0,
  };
  await con(async (db) => {
    const tx = db.transaction(['libros', 'textos', 'originales', 'trabajos', 'paginas'], 'readwrite');
    tx.objectStore('libros').put(ficha);
    leido.capitulos.forEach((c, n) => tx.objectStore('textos').put({ titulo: c.titulo, parrafos: c.parrafos }, clave(id, n)));
    if (original) tx.objectStore('originales').put(original, id);
    tx.objectStore('trabajos').delete(id);
    tx.objectStore('paginas').delete(rango(id));
    await terminar(tx);
  });
  return ficha;
}

// Todos los capítulos de un libro, con su texto: [{ titulo, parrafos }].
export function leerCapitulos(id) {
  return con((db) => pedir(db.transaction('textos').objectStore('textos').getAll(rango(id))));
}

export function leerOriginal(id) {
  return con((db) => pedir(db.transaction('originales').objectStore('originales').get(id)));
}

export function borrarLibro(id) {
  return con(async (db) => {
    const tx = db.transaction(['libros', 'textos', 'originales', 'trabajos', 'paginas'], 'readwrite');
    tx.objectStore('libros').delete(id);
    tx.objectStore('textos').delete(rango(id));
    tx.objectStore('originales').delete(id);
    tx.objectStore('trabajos').delete(id);
    tx.objectStore('paginas').delete(rango(id));
    await terminar(tx);
  });
}

// ---------- Reconocimiento de PDF escaneados a medias ----------
// La ficha del trabajo es pequeña (se reescribe a cada página); el archivo va aparte, en «originales»,
// con el mismo identificador que tendrá el libro cuando esté terminado.

export function listarTrabajos() {
  return con((db) => pedir(db.transaction('trabajos').objectStore('trabajos').getAll()));
}

export async function crearTrabajo(id, archivo, total) {
  const datos = await archivo.arrayBuffer();
  const nombre = archivo.name || 'libro.pdf';
  const tipo = archivo.type || 'application/pdf';
  return con(async (db) => {
    const tx = db.transaction(['trabajos', 'originales'], 'readwrite');
    tx.objectStore('originales').put({ nombre, tipo, datos }, id);
    tx.objectStore('trabajos').put({ id, nombre, bytes: datos.byteLength, creado: Date.now(), total: total || 0, hechas: 0 });
    await terminar(tx);
  });
}

// Devuelve { id, nombre, tipo, datos, total, hechas } o null.
export function leerTrabajo(id) {
  return con(async (db) => {
    const tx = db.transaction(['trabajos', 'originales']);
    const [ficha, original] = await Promise.all([pedir(tx.objectStore('trabajos').get(id)), pedir(tx.objectStore('originales').get(id))]);
    if (!ficha || !original) return null;
    return Object.assign({}, ficha, { tipo: original.tipo, datos: original.datos });
  });
}

export function guardarPaginaDeTrabajo(id, numero, pagina, hechas, total) {
  return con(async (db) => {
    const tx = db.transaction(['trabajos', 'paginas'], 'readwrite');
    tx.objectStore('paginas').put(pagina, clave(id, numero));
    const almacen = tx.objectStore('trabajos');
    const t = await pedir(almacen.get(id));
    if (t) { t.hechas = hechas; t.total = total; almacen.put(t); }
    await terminar(tx);
  });
}

// { número de página: página } de lo ya reconocido en un intento anterior.
export function leerPaginasDeTrabajo(id) {
  return con(async (db) => {
    const almacen = db.transaction('paginas').objectStore('paginas');
    const [claves, valores] = await Promise.all([pedir(almacen.getAllKeys(rango(id))), pedir(almacen.getAll(rango(id)))]);
    const out = {};
    claves.forEach((c, i) => { out[Number(String(c).split('|').pop())] = valores[i]; });
    return out;
  });
}

// Descarta un reconocimiento a medias (su archivo y lo ya reconocido).
export function borrarTrabajo(id) {
  return con(async (db) => {
    const tx = db.transaction(['libros', 'trabajos', 'paginas', 'originales'], 'readwrite');
    tx.objectStore('trabajos').delete(id);
    tx.objectStore('paginas').delete(rango(id));
    const libro = await pedir(tx.objectStore('libros').get(id));
    if (!libro) tx.objectStore('originales').delete(id);
    await terminar(tx);
  });
}
