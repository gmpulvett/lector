// Pantallas de la biblioteca: la principal, todos los libros, los terminados y la de añadir.
import { $, el, boton, parrafo, titulo2, campoTexto, decir, enfocar, detallar, renombrar, ponerTexto, porCiento, cuantos, haceCuanto } from '../ui.js';
import { ir, irAlInicio, repintar, volver, rutaActual } from '../navegacion.js';
import * as Libros from '../libros.js';
import { lector, tituloCorto, quedan } from '../lector.js';
import { ajustes } from '../ajustes.js';
import { voces, vozLista } from '../voces.js';
import { seguirLeyendo } from '../mando.js';
import { cuentoDeEjemplo } from '../cuento.js';
import { tiposAceptados } from '../importar.js';
import { ES_APPLE, desdeElIcono } from '../plataforma.js';
import {
  importador, escucharImportador, anadirArchivos, pararDeAnadir, cargarTrabajos, continuarTrabajo, descartarTrabajo,
  textoDeResultado, duracionDeLetras, resumenDeLaTanda,
} from '../importador.js';

// ---------- Elegir archivos ----------

// Abre el selector de archivos del teléfono. Dentro de un toque.
export function elegirArchivos() {
  const entrada = $('archivos');
  entrada.value = '';
  entrada.click();
}

const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

export function prepararArchivos() {
  const entrada = $('archivos');
  entrada.setAttribute('accept', tiposAceptados(ES_APPLE));
  entrada.addEventListener('change', async () => {
    const archivos = Array.from(entrada.files || []);
    entrada.value = '';
    if (!archivos.length) return;
    importador.enPantalla = true;
    anadirArchivos(archivos);
    // La mayoría de los libros se añaden en un instante: se espera un momento para llegar a la pantalla
    // con el resultado ya puesto, en vez de pasar antes por «Leyendo».
    await Promise.race([espera(700), new Promise((ok) => { const quitar = escucharImportador((que) => { if (que === 'fin') { quitar(); ok(); } }); })]);
    if (rutaActual() === '/anadir') repintar(); else ir('/anadir');
  });
}

// ---------- Textos de un libro ----------

const avanceDe = (l) => (lector.libro && lector.libro.id === l.id && lector.plan ? lector.avance() : l.avance || 0);

// «Quedan 2 horas y 10 minutos», a la velocidad y con la voz de ahora.
function restanteDe(l) {
  return quedan((1 - avanceDe(l)) * (l.letras || 0) * lector.ritmo() / (ajustes.velocidad || 1));
}

// Segunda línea del botón de un libro en las listas.
function detalleDeLibro(l) {
  const partes = [];
  if (l.autor) partes.push(l.autor + '.');
  if (l.terminado) partes.push(`Terminado ${haceCuanto(l.terminado)}.`);
  else if (avanceDe(l) > 0.004) partes.push(`${porCiento(avanceDe(l))}. ${restanteDe(l)}.`);
  else partes.push(`Sin empezar. ${duracionDeLetras(l.letras || 0)}.`);
  return partes.join(' ');
}

// El punto exacto en el que se dejó un libro.
function puntoDe(l) {
  const partes = [];
  const c = lector.libro && lector.libro.id === l.id && lector.plan ? lector.capituloActual() : (l.pos && l.pos.c) || 0;
  if (l.capitulos && l.capitulos.length > 1 && l.capitulos[c]) partes.push(`${tituloCorto(l.capitulos[c].titulo)}.`);
  partes.push(`${porCiento(avanceDe(l))}. ${restanteDe(l)}.`);
  return partes.join(' ');
}

function botonDeLibro(l) {
  return boton(l.titulo, () => ir('/libro/' + l.id), { clase: 'fila', id: 'libro-' + l.id, detalle: detalleDeLibro(l) });
}

function textoDeAvance() {
  const a = importador.actual;
  if (!a) return '';
  let t;
  if (a.fase === 'reconocer') t = `Reconociendo ${a.nombre}: página ${Math.min(a.hechas + 1, a.total)} de ${a.total}.`;
  else if (a.fase === 'texto' && a.total > 1) t = `Leyendo ${a.nombre}: página ${a.hechas} de ${a.total}.`;
  else if (a.fase === 'guardar') t = `Guardando ${a.nombre}.`;
  else t = `Leyendo ${a.nombre}.`;
  if (a.enEspera) t += ' En espera mientras se lee un libro.';
  if (importador.cola.length) t += ` ${cuantos(importador.cola.length, 'archivo más espera', 'archivos más esperan')} su turno.`;
  return t;
}

// ---------- Biblioteca ----------

export async function pantallaBiblioteca(caja) {
  const todos = await Libros.listarLibros();
  const vivos = todos.filter((l) => !l.terminado);
  const terminados = todos.length - vivos.length;
  const actividad = (l) => Math.max(l.leido || 0, l.anadido || 0);
  const recientes = vivos.slice().sort((a, b) => actividad(b) - actividad(a)).slice(0, 10);
  const ultimo = vivos.filter((l) => l.leido).sort((a, b) => b.leido - a.leido)[0] || null;

  // Sin voz no se puede leer: se avisa arriba del todo hasta que se elija una.
  const bVoz = boton('Elegir la voz', () => ir('/voces'), { id: 'bib-voz', clase: 'falta', detalle: 'Hace falta una para leer. Vale para todos los libros y la cambias cuando quieras.' });
  const pintarVoz = () => { bVoz.hidden = !voces.modelos || vozLista(); };
  pintarVoz();
  voces.oyentes.add(pintarVoz);
  caja.append(bVoz);

  if (ultimo) {
    caja.append(boton(`Seguir leyendo: ${ultimo.titulo}`, () => seguirLeyendo(ultimo.id), { id: 'bib-seguir', clase: 'principal', detalle: puntoDe(ultimo) }));
  }

  const vacia = !todos.length;
  // En iPhone y iPad, lo que se guarda desde Safari no pasa a la aplicación instalada, y Safari puede borrarlo
  // si pasa un tiempo sin usarse: se avisa antes de empezar a llenar la biblioteca (y, después, al final).
  const consejo = ES_APPLE && !desdeElIcono()
    ? parrafo('Consejo: antes de añadir libros, pon esta aplicación en la pantalla de inicio y úsala siempre desde su icono. En Safari, pulsa Compartir y elige «Añadir a pantalla de inicio». Así el teléfono no borra tus libros ni tus voces.', 'detalle', 'bib-consejo')
    : null;
  if (consejo && vacia) caja.append(consejo);
  caja.append(boton('Añadir libro', elegirArchivos, { id: 'bib-anadir', clase: vacia ? 'principal' : '', detalle: vacia ? 'Uno o varios archivos: PDF, EPUB, Word, texto y otros.' : '' }));

  // Lo que se está añadiendo ahora y los reconocimientos que quedaron a medias.
  const bAnadiendo = boton('Se está añadiendo un libro', () => ir('/anadir'), { id: 'bib-anadiendo', clase: 'fila' });
  const bPendientes = boton('Hay un libro a medio reconocer', () => ir('/anadir'), { id: 'bib-pendientes', clase: 'fila', detalle: 'Toca para continuar o descartarlo.' });
  const pintarAnadir = () => {
    bAnadiendo.hidden = !importador.activo;
    if (importador.activo) detallar(bAnadiendo, textoDeAvance());
    const n = importador.trabajos.length;
    bPendientes.hidden = !n || importador.activo;
    if (n) renombrar(bPendientes, n === 1 ? 'Hay un libro a medio reconocer' : `Hay ${n} libros a medio reconocer`);
  };
  pintarAnadir();
  caja.append(bAnadiendo, bPendientes);

  if (vacia) {
    caja.append(parrafo('La biblioteca está vacía. Añade tu primer libro o, si quieres ver antes cómo funciona, prueba con un cuento corto.'));
    caja.append(boton('Probar con un cuento de ejemplo', async () => {
      const ficha = await Libros.crearLibro(Libros.nuevoId(), cuentoDeEjemplo(), null);
      ir('/libro/' + ficha.id);
    }, { id: 'bib-cuento' }));
  } else {
    if (recientes.length) {
      caja.append(titulo2('Recientes'));
      const lista = el('div', { class: 'lista' });
      for (const l of recientes) lista.append(botonDeLibro(l));
      caja.append(lista);
    } else {
      caja.append(parrafo('No hay libros a medias. Los que has terminado están en «Libros terminados».'));
    }
    if (vivos.length > recientes.length) {
      caja.append(boton('Todos los libros', () => ir('/todos'), { id: 'bib-todos', detalle: `${vivos.length} libros, por orden alfabético.` }));
    }
    caja.append(boton('Libros terminados', () => ir('/terminados'), { id: 'bib-terminados', clase: 'discreto', detalle: terminados ? cuantos(terminados, 'libro', 'libros') + '.' : 'Ninguno todavía.' }));
  }

  if (consejo && !vacia) caja.append(consejo);

  // Si se añade un libro mientras se mira la biblioteca, se vuelve a pintar con él.
  const quitar = escucharImportador((que) => {
    if (que === 'libro' || que === 'fin') repintar(); else pintarAnadir();
  });
  return { titulo: 'Biblioteca', alSalir: () => { quitar(); voces.oyentes.delete(pintarVoz); } };
}

// ---------- Todos los libros ----------

export async function pantallaTodos(caja) {
  const libros = (await Libros.listarLibros()).filter((l) => !l.terminado)
    .sort((a, b) => a.titulo.localeCompare(b.titulo, 'es', { sensitivity: 'base', numeric: true }));
  const llano = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  const campo = campoTexto('Buscar por título o autor', '', { id: 'todos-buscar', tipo: 'search', tecla: 'search', mayusculas: 'none' });
  const cuenta = parrafo(`${libros.length} libros.`, 'detalle', 'todos-cuenta');
  const lista = el('div', { class: 'lista' });
  const filas = libros.map((l) => { const b = botonDeLibro(l); lista.append(b); return { b, clave: llano(l.titulo + ' ' + (l.autor || '')) }; });
  let reloj = null;
  campo.casilla.addEventListener('input', () => {
    const q = llano(campo.casilla.value.trim());
    let n = 0;
    for (const f of filas) { const ver = !q || f.clave.includes(q); f.b.hidden = !ver; if (ver) n++; }
    const texto = q ? (n ? cuantos(n, 'libro coincide', 'libros coinciden') + '.' : 'Ningún libro coincide.') : `${libros.length} libros.`;
    ponerTexto(cuenta, texto);
    clearTimeout(reloj);
    reloj = setTimeout(() => decir(texto), 700);
  });
  caja.append(campo, cuenta, lista);
  return { titulo: 'Todos los libros', foco: filas.length ? filas[0].b : null, alSalir: () => clearTimeout(reloj) };
}

// ---------- Terminados ----------

export async function pantallaTerminados(caja) {
  const libros = (await Libros.listarLibros()).filter((l) => l.terminado).sort((a, b) => b.terminado - a.terminado);
  if (!libros.length) {
    const p = parrafo('Todavía no has terminado ningún libro. Cuando termines uno, o lo marques como terminado en sus opciones, aparecerá aquí.', null, 'ter-vacio');
    p.tabIndex = -1;
    caja.append(p);
    return { titulo: 'Libros terminados', foco: p };
  }
  caja.append(parrafo(`${cuantos(libros.length, 'libro', 'libros')}, del más reciente al más antiguo. Toca uno para abrirlo.`, 'detalle'));
  const lista = el('div', { class: 'lista' });
  for (const l of libros) lista.append(botonDeLibro(l));
  caja.append(lista);
  return { titulo: 'Libros terminados', foco: lista.firstChild };
}

// ---------- Añadir libros ----------

export async function pantallaAnadir(caja) {
  if (!importador.activo) await cargarTrabajos();
  importador.enPantalla = true;

  const estado = parrafo('', 'estado', 'an-estado');
  estado.tabIndex = -1;
  const consejo = parrafo('', 'detalle', 'an-consejo');
  const avance = el('div', { class: 'avance', 'aria-hidden': 'true' }, el('div', {}));
  const bParar = boton('Parar', () => pararDeAnadir(), { id: 'an-parar', clase: 'discreto' });
  const resultados = el('div', { class: 'lista', id: 'an-resultados' });
  const pendientes = el('div', { id: 'an-pendientes' });
  const bMas = boton('Añadir más libros', elegirArchivos, { id: 'an-mas' });
  const bBiblioteca = boton('Ir a la biblioteca', () => irAlInicio(), { id: 'an-biblioteca', clase: 'discreto' });
  caja.append(estado, consejo, avance, bParar, resultados, pendientes, bMas, bBiblioteca);

  let pintados = -1;
  let tanda = importador.resultados;
  const pintarResultados = () => {
    if (tanda !== importador.resultados) { tanda = importador.resultados; pintados = -1; }
    if (pintados === tanda.length) return;
    if (pintados < 0) { resultados.replaceChildren(); pintados = 0; }
    for (; pintados < tanda.length; pintados++) {
      const r = tanda[pintados];
      if (r.bien) resultados.append(boton(`Abrir ${r.titulo}`, () => ir('/libro/' + r.id), { clase: 'fila', id: 'an-libro-' + r.id + (r.repetido ? '-' + pintados : ''), detalle: (r.repetido ? '' : 'Añadido. ') + textoDeResultado(r) }));
      else resultados.append(el('p', { class: 'aviso', tabindex: '-1', id: 'an-fallo-' + pintados, text: `${r.nombre}: ${r.mensaje}` }));
    }
  };
  const pintarPendientes = () => {
    pendientes.replaceChildren();
    if (importador.activo || !importador.trabajos.length) return;
    pendientes.append(titulo2('A medio reconocer'));
    for (const t of importador.trabajos) {
      pendientes.append(
        boton(`Seguir reconociendo ${t.nombre}`, async () => { if (await continuarTrabajo(t.id)) enfocar(estado); }, { id: 'an-seguir-' + t.id, detalle: `Hechas ${t.hechas} de ${t.total} páginas.` }),
        boton(`Descartar ${t.nombre}`, () => ir('/anadir/descartar/' + t.id), { id: 'an-descartar-' + t.id, clase: 'discreto' }),
      );
    }
  };
  const pintar = () => {
    const a = importador.actual;
    if (importador.activo && a) {
      ponerTexto(estado, textoDeAvance());
      ponerTexto(consejo, !a.reconoce ? '' : a.despierto
        ? 'Puedes bloquear el teléfono o usar otras pantallas: sigue trabajando. Lo reconocido se va guardando.'
        : 'Deja la aplicación abierta y la pantalla encendida hasta que termine. Si se interrumpe, podrás continuar después donde se quedó.');
      const pc = a.total ? Math.round((100 * a.hechas) / a.total) : 0;
      avance.hidden = !(a.total > 1);
      avance.firstChild.style.width = pc + '%';
    } else {
      ponerTexto(estado, tanda.length ? 'Terminado.' : 'No se está añadiendo ningún libro.');
      ponerTexto(consejo, '');
      avance.hidden = true;
    }
    estado.hidden = !importador.activo && tanda.length > 0;
    bParar.hidden = !importador.activo;
    bMas.hidden = importador.activo;
    pintarResultados();
  };
  pintar();
  pintarPendientes();

  const primero = () => resultados.firstChild || pendientes.querySelector('button') || bMas;
  const quitar = escucharImportador((que) => {
    pintar();
    if (que !== 'fin') return;
    pintarPendientes();
    // Al terminar, el lector de pantalla va al resultado: el propio botón dice qué se ha añadido.
    enfocar(primero());
  });
  return {
    titulo: 'Añadir libros',
    foco: importador.activo ? estado : primero(),
    alSalir: () => { quitar(); importador.enPantalla = false; },
  };
}

export async function pantallaDescartar(caja, { params: [id] }) {
  const t = importador.trabajos.find((x) => x.id === id) || (await cargarTrabajos()).find((x) => x.id === id);
  if (!t) { caja.append(parrafo('Ese reconocimiento ya no está.'), boton('Volver', () => volver())); return { titulo: 'Descartar' }; }
  const pregunta = parrafo(`¿Descartar ${t.nombre}? Se perderán las ${t.hechas} páginas ya reconocidas. El archivo original no se toca: sigue donde lo tengas.`, 'estado', 'des-pregunta');
  pregunta.tabIndex = -1;
  caja.append(
    pregunta,
    boton('Sí, descartar', async () => { await descartarTrabajo(id); decir('Descartado.'); volver(); }, { id: 'des-si', clase: 'peligro' }),
    boton('No, conservarlo', () => volver(), { id: 'des-no' }),
  );
  return { titulo: 'Descartar', foco: pregunta };
}

export { resumenDeLaTanda };
