// Añadir libros: lee los archivos elegidos, uno a uno, y los guarda en la biblioteca.
// Sigue trabajando aunque se pase a otra pantalla. Los PDF escaneados pueden tardar mucho: lo que se va
// reconociendo se guarda página a página, para poder seguir otro día si el teléfono cierra la aplicación.
import { leerArchivo } from './importar.js';
import * as Libros from './libros.js';
import { lector, duracionHablada } from './lector.js';
import { ajustes } from './ajustes.js';
import { pedirPermanencia } from './almacen.js';
import { anotar } from './informe.js';
import { decir, cuantos } from './ui.js';

export const importador = {
  activo: false,
  cola: [],         // archivos que esperan turno: { archivo, nombre, trabajo? }
  actual: null,     // el que se está leyendo: { nombre, fase, hechas, total, reconoce, enEspera, despierto }
  resultados: [],   // lo terminado en esta tanda: { nombre, bien, id, titulo, capitulos, letras, avisos, mensaje }
  trabajos: [],     // reconocimientos a medias guardados: { id, nombre, hechas, total }
  enPantalla: false, // se está mirando la pantalla de añadir
  oyentes: new Set(),
};

let control = null;
let candado = null;

function avisar(que = 'estado') {
  for (const f of importador.oyentes) { try { f(que); } catch (e) { anotar('error', 'pantalla de añadir: ' + e.message); } }
}

export function escucharImportador(f) {
  importador.oyentes.add(f);
  return () => importador.oyentes.delete(f);
}

const seLee = () => { const m = lector.modo(); return m === 'leyendo' || m === 'esperando' || m === 'preparando'; };
// Los avisos de añadir no interrumpen un libro que se está escuchando, salvo el de que ya está listo.
const decirSiCalla = (texto) => { if (!seLee()) decir(texto); };

export function duracionDeLetras(letras) {
  return duracionHablada(letras * lector.ritmo() / (ajustes.velocidad || 1));
}

// ---------- Pantalla encendida mientras se reconoce ----------

async function pedirCandado() {
  try {
    if (candado || !navigator.wakeLock || document.visibilityState !== 'visible') return;
    const c = await navigator.wakeLock.request('screen');
    candado = c;
    c.addEventListener('release', () => { if (candado === c) candado = null; });
  } catch (e) { /* no disponible: no pasa nada */ }
}

function soltarCandado() {
  if (!candado) return;
  const c = candado;
  candado = null;
  c.release().catch(() => {});
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && importador.actual && importador.actual.reconoce) pedirCandado();
});

// ---------- Trabajos a medias ----------

export async function cargarTrabajos() {
  try {
    const lista = await Libros.listarTrabajos();
    const enCurso = new Set(importador.cola.map((x) => x.trabajo).filter(Boolean));
    if (importador.actual && importador.actual.trabajo) enCurso.add(importador.actual.trabajo);
    importador.trabajos = lista.filter((t) => !enCurso.has(t.id)).sort((a, b) => b.creado - a.creado);
  } catch (e) {
    importador.trabajos = [];
  }
  avisar();
  return importador.trabajos;
}

export async function continuarTrabajo(id) {
  const t = await Libros.leerTrabajo(id);
  if (!t) { await cargarTrabajos(); return false; }
  const archivo = new File([t.datos], t.nombre, { type: t.tipo || 'application/pdf' });
  if (!importador.activo) importador.resultados = [];
  importador.cola.push({ archivo, nombre: t.nombre, trabajo: id });
  importador.trabajos = importador.trabajos.filter((x) => x.id !== id);
  procesar();
  return true;
}

export async function descartarTrabajo(id) {
  await Libros.borrarTrabajo(id);
  await cargarTrabajos();
}

// ---------- Añadir ----------

const MAXIMO = 600e6;   // más que esto no cabe en la memoria de un teléfono

export function anadirArchivos(archivos) {
  const lista = Array.from(archivos || []);
  if (!lista.length) return;
  if (!importador.activo) importador.resultados = [];
  for (const archivo of lista) importador.cola.push({ archivo, nombre: archivo.name || 'Libro' });
  anotar('libro', `archivos elegidos: ${lista.map((a) => `${(/\.([a-z0-9]{1,8})$/i.exec(a.name || '') || [0, 'sin extensión'])[1]} de ${Math.round(a.size / 1024)} K`).join(', ')}`);
  procesar();
}

// Para lo que se esté añadiendo y vacía la cola. Lo ya reconocido de un PDF escaneado se conserva.
export function pararDeAnadir() {
  for (const x of importador.cola) importador.resultados.push({ nombre: x.nombre, bien: false, parado: true, mensaje: 'No se ha llegado a añadir.' });
  importador.cola = [];
  if (control) control.abort();
  avisar();
}

function cuandoNoSeLea(actual, senal) {
  if (!seLee()) return Promise.resolve();
  actual.enEspera = true;
  avisar();
  return new Promise((ok) => {
    let quitar = () => {};
    const fin = () => { quitar(); actual.enEspera = false; avisar(); ok(); };
    quitar = lector.escuchar(() => { if (!seLee()) fin(); });
    senal.addEventListener('abort', fin, { once: true });
  });
}

const faltaSitio = (e) => !!e && (e.name === 'QuotaExceededError' || /quota|espacio|storage/i.test(e.message || ''));

async function guardar(id, leido, archivo) {
  try {
    return { ficha: await Libros.crearLibro(id, leido, archivo), sinOriginal: false };
  } catch (e) {
    if (!faltaSitio(e) || !archivo) throw e;
    // Sin el archivo original el libro ocupa mucho menos: solo su texto.
    try {
      return { ficha: await Libros.crearLibro(id, leido, null), sinOriginal: true };
    } catch (e2) {
      const err = new Error('No queda sitio en el teléfono para guardar este libro.');
      err.legible = true;
      throw err;
    }
  }
}

function mensajeDeFallo(e) {
  if (e && e.legible) return e.message;
  const t = (e && e.message) || String(e);
  if (faltaSitio(e)) return 'No queda sitio en el teléfono para guardar este libro.';
  if (/dynamically imported module|Importing a module script failed|Failed to fetch|NetworkError|Load failed|error loading/i.test(t)) {
    return 'Hace falta conexión a internet la primera vez que se añade un libro de este tipo. Vuelve a intentarlo con conexión.';
  }
  if (/memory|allocation|Array buffer/i.test(t)) return 'El archivo es demasiado grande para este teléfono.';
  return 'No se ha podido leer este archivo.';
}

async function procesarUno(item) {
  const { archivo, nombre } = item;
  const id = item.trabajo || Libros.nuevoId();
  control = new AbortController();
  const senal = control.signal;
  const actual = { nombre, trabajo: item.trabajo || null, fase: 'leer', hechas: 0, total: 0, reconoce: false, enEspera: false, despierto: false };
  importador.actual = actual;
  avisar();
  let trabajoGuardado = !!item.trabajo;
  let reconocidas = 0;
  let porReconocer = 0;
  let dicho = 0;
  const lento = setTimeout(() => { if (!actual.reconoce) decirSiCalla(`Leyendo ${nombre}.`); }, 1800);
  try {
    if (archivo.size > MAXIMO) { const e = new Error(`El archivo es demasiado grande (${Math.round(archivo.size / 1e6)} megas).`); e.legible = true; throw e; }
    // El mismo archivo otra vez (mismo nombre y tamaño): no se duplica; se ofrece abrir el que ya está.
    if (!item.trabajo) {
      const ya = (await Libros.listarLibros()).find((l) => l.nombreArchivo && l.nombreArchivo === nombre && l.bytes === archivo.size);
      if (ya) return { nombre, bien: true, repetido: true, id: ya.id, titulo: ya.titulo, capitulos: ya.capitulos.length, letras: ya.letras, avisos: [] };
    }
    const guardadas = item.trabajo ? await Libros.leerPaginasDeTrabajo(id) : null;
    if (guardadas) reconocidas = Object.keys(guardadas).length;
    const leido = await leerArchivo(archivo, {
      senal,
      guardadas,
      alProgreso: (p) => {
        if (p.fase === 'reconocer' && !actual.reconoce) {
          actual.reconoce = true;
          porReconocer = p.total;
          dicho = Math.floor((10 * p.hechas) / Math.max(1, p.total));
          pedirCandado();
          lector.descansar('se va a reconocer un libro');   // deja memoria libre para el reconocedor, si no se está leyendo
          lector.mantenerDespierto().then((si) => { actual.despierto = si; avisar(); });
          const faltan = p.total - p.hechas;
          decirSiCalla(`Es un libro escaneado. Hay que reconocer el texto de ${cuantos(faltan, 'página', 'páginas')} y puede tardar varios minutos.`);
          anotar('libro', `PDF escaneado: ${p.total} páginas por reconocer, ${p.hechas} ya hechas`);
        }
        actual.fase = p.fase === 'reconocer' ? 'reconocer' : 'texto';
        actual.hechas = p.hechas;
        actual.total = p.total;
        if (p.fase === 'reconocer') {
          const decena = Math.floor((10 * p.hechas) / Math.max(1, p.total));
          if (decena > dicho && p.hechas < p.total) { dicho = decena; decirSiCalla(`Reconocido el ${decena * 10} por ciento.`); }
        }
        avisar();
      },
      alGuardar: async (numero, pagina) => {
        if (!trabajoGuardado) {
          await Libros.crearTrabajo(id, archivo, porReconocer);
          trabajoGuardado = true;
          actual.trabajo = id;
        }
        reconocidas++;
        await Libros.guardarPaginaDeTrabajo(id, numero, pagina, reconocidas, porReconocer);
      },
      mientras: () => cuandoNoSeLea(actual, senal),
    });
    actual.fase = 'guardar';
    avisar();
    const { ficha, sinOriginal } = await guardar(id, leido, archivo);
    const avisos = (leido.avisos || []).slice();
    if (sinOriginal) avisos.push('Se ha guardado solo el texto, sin el archivo original, porque no queda sitio: no se podrá compartir.');
    anotar('libro', `libro añadido (${leido.formato}): ${ficha.capitulos.length} capítulos, ${ficha.letras} letras${leido.reconocidas ? ', ' + leido.reconocidas + ' páginas reconocidas' : ''}`);
    return { nombre, bien: true, id, titulo: ficha.titulo, capitulos: ficha.capitulos.length, letras: ficha.letras, avisos };
  } catch (e) {
    if ((e && e.cancelado) || senal.aborted) {
      return { nombre, bien: false, parado: true, mensaje: trabajoGuardado ? 'Parado. Lo reconocido hasta ahora queda guardado para seguir después.' : 'Parado antes de terminar.' };
    }
    anotar('error', `al añadir un archivo: ${(e && e.message) || e}`.slice(0, 300));
    return { nombre, bien: false, mensaje: mensajeDeFallo(e) };
  } finally {
    clearTimeout(lento);
    control = null;
    if (actual.reconoce) { soltarCandado(); lector.soltar(); }
  }
}

export function textoDeResultado(r) {
  if (!r.bien) return `${r.nombre}: ${r.mensaje}`;
  return `${r.repetido ? 'Ya estaba en la biblioteca. ' : ''}${cuantos(r.capitulos, 'capítulo', 'capítulos')}, ${duracionDeLetras(r.letras)}.${r.avisos.length ? ' ' + r.avisos.join(' ') : ''}`;
}

async function procesar() {
  if (importador.activo) { avisar(); return; }
  importador.activo = true;
  avisar();
  let primera = true;
  try {
    while (importador.cola.length) {
      const item = importador.cola.shift();
      const r = await procesarUno(item);
      importador.resultados.push(r);
      importador.actual = null;
      if (r.bien && primera) { primera = false; pedirPermanencia(); }
      avisar(r.bien ? 'libro' : 'estado');
    }
  } finally {
    importador.activo = false;
    importador.actual = null;
    await cargarTrabajos();
    avisar('fin');
    // En la pantalla de añadir el lector de pantalla va al resultado, que ya lo dice todo; en las demás se avisa.
    if (!importador.enPantalla) decir(resumenDeLaTanda());
  }
}

// Lo que se dice al terminar: con un solo archivo, su resultado; con varios, la cuenta.
export function resumenDeLaTanda() {
  const res = importador.resultados;
  if (!res.length) return '';
  if (res.length === 1) {
    const r = res[0];
    if (r.repetido) return `${r.titulo} ya estaba en la biblioteca.`;
    return r.bien ? `Añadido ${r.titulo}: ${textoDeResultado(r)}` : `No se ha añadido ${r.nombre}. ${r.mensaje}`;
  }
  const repetidos = res.filter((r) => r.repetido).length;
  const bien = res.filter((r) => r.bien).length - repetidos;
  const mal = res.length - bien - repetidos;
  const partes = [];
  if (bien) partes.push(bien === 1 ? '1 libro añadido' : `${bien} libros añadidos`);
  if (repetidos) partes.push(repetidos === 1 ? '1 ya estaba' : `${repetidos} ya estaban`);
  if (mal) partes.push(mal === 1 ? '1 archivo no se ha añadido' : `${mal} archivos no se han añadido`);
  return partes.join('. ') + '.';
}
