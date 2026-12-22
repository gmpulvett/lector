// Pantallas de un libro: la de leer, los capítulos, los marcadores, la búsqueda y las opciones.
import { el, boton, parrafo, titulo2, campoLista, campoTexto, decir, decirLuego, enfocar, detallar, renombrar, ponerTexto, porCiento, megas, haceCuanto } from '../ui.js';
import { ir, volver, irAlInicio } from '../navegacion.js';
import * as Libros from '../libros.js';
import { lector, duracionHablada, tituloCorto } from '../lector.js';
import { ajustes, VELOCIDADES, nombreDeVelocidad } from '../ajustes.js';
import { voces, vozElegida } from '../voces.js';
import { etiquetaDePausa, pulsarReproducir, saltarSegundos, cambiarDeCapitulo, leerDesde, faltaVoz } from '../mando.js';
import { NOMBRES_DE_FORMATO } from '../importar.js';
import { anotar } from '../informe.js';

const TEMPORIZADORES = [[0, 'Apagado'], [5, '5 minutos'], [10, '10 minutos'], [15, '15 minutos'], [20, '20 minutos'], [30, '30 minutos'],
  [45, '45 minutos'], [60, '1 hora'], [90, '1 hora y media'], [120, '2 horas'], ['capitulo', 'Al acabar el capítulo']];

function noEsta(caja) {
  const p = parrafo('Ese libro ya no está en la biblioteca.', 'estado', 'l-falta');
  p.tabIndex = -1;
  caja.append(p, boton('Ir a la biblioteca', () => irAlInicio(), { id: 'l-biblioteca' }));
  return { titulo: 'Libro', foco: p };
}

// Deja abierto el libro de la pantalla. Devuelve su ficha, o null si no existe.
async function abrirLibro(id) {
  try { return await lector.abrir(id); } catch (e) { return null; }
}

// Dónde está el libro, cuánto lleva y cuánto queda. Todo en un párrafo: un solo paso para el lector de pantalla.
function textoDeEstado() {
  const n = lector.plan.partes;
  const c = lector.capituloActual();
  const t = lector.tiempoRestante();
  const partes = [];
  if (lector.libro.terminado && lector.unidad === 0) partes.push('Libro terminado. Si lo reproduces, empieza otra vez por el principio.');
  if (n > 1 && lector.capitulos[c]) partes.push(`${tituloCorto(lector.capitulos[c].titulo)}, ${c + 1} de ${n}.`);
  partes.push(`${porCiento(lector.avance())} del libro.`);
  partes.push(n > 1 ? `Quedan ${duracionHablada(t.libro)}; de este capítulo, ${duracionHablada(t.capitulo)}.` : `Quedan ${duracionHablada(t.libro)}.`);
  return partes.join(' ');
}

// ---------- Leer ----------

export async function pantallaLectura(caja, { params: [id] }) {
  const ficha = await abrirLibro(id);
  if (!ficha || !lector.plan) return noEsta(caja);
  const varios = lector.plan.partes > 1;

  const estado = parrafo('', 'estado', 'l-estado');
  const bAtras = boton('Atrás', () => saltarSegundos(-1), { id: 'l-atras' });
  const bPausa = boton('Reproducir', pulsarReproducir, { id: 'l-pausa', clase: 'principal' });
  const bAdelante = boton('Adelante', () => saltarSegundos(1), { id: 'l-adelante' });
  caja.append(estado, el('div', { class: 'mando', id: 'l-mando' }, bAtras, bPausa, bAdelante));

  if (varios) {
    caja.append(el('div', { class: 'pareja' },
      boton('Capítulo anterior', () => cambiarDeCapitulo(-1), { id: 'l-cap-anterior' }),
      boton('Capítulo siguiente', () => cambiarDeCapitulo(1), { id: 'l-cap-siguiente' })));
    caja.append(boton('Capítulos', () => ir(`/libro/${id}/capitulos`), { id: 'l-capitulos', clase: 'fila', detalle: `Lista de los ${lector.plan.partes} capítulos.` }));
  }

  caja.append(campoLista('Velocidad', VELOCIDADES.map((v) => [v, nombreDeVelocidad(v)]), ajustes.velocidad,
    (v) => lector.ponerVelocidad(Number(v) || 1), { id: 'l-velocidad' }));

  const valorTemporizador = () => (lector.temporizador.tipo === 'capitulo' ? 'capitulo' : lector.temporizador.tipo === 'minutos' ? String(lector.temporizador.minutos) : '0');
  const cTemporizador = campoLista('Temporizador para apagar', TEMPORIZADORES.filter(([v]) => varios || v !== 'capitulo'), valorTemporizador(), (v) => {
    lector.ponerTemporizador(v === 'capitulo' ? 'capitulo' : Number(v) || 0);
    decir(lector.temporizadorHablado());
  }, { id: 'l-temporizador' });
  const pTemporizador = parrafo('', 'detalle', 'l-apagado');
  caja.append(cTemporizador, pTemporizador);

  const bMarcadores = boton('Marcadores', () => ir(`/libro/${id}/marcadores`), { id: 'l-marcadores', clase: 'fila' });
  caja.append(
    boton('Añadir marcador aquí', async () => { if (await lector.anadirMarcador()) decir('Marcador añadido.'); }, { id: 'l-marcar' }),
    bMarcadores,
    boton('Buscar en el libro', () => ir(`/libro/${id}/buscar`), { id: 'l-buscar', clase: 'fila' }),
  );
  const bVoz = boton('Voz', () => ir('/voces'), { id: 'l-voz', clase: 'fila' });
  caja.append(
    bVoz,
    boton('Corregir una pronunciación', () => ir('/pronunciacion'), { id: 'l-pronunciacion', clase: 'fila' }),
    boton('Opciones del libro', () => ir(`/libro/${id}/opciones`), { id: 'l-opciones', clase: 'fila', detalle: 'Compartir, cambiar el nombre, marcar como terminado o eliminar.' }),
  );

  const pintar = () => {
    if (!lector.libro || lector.libro.id !== id || !lector.plan) return;
    ponerTexto(estado, textoDeEstado());
    renombrar(bPausa, etiquetaDePausa(lector.modo()));
    renombrar(bAtras, `Atrás ${ajustes.salto} segundos`);
    renombrar(bAdelante, `Adelante ${ajustes.salto} segundos`);
    const n = (lector.libro.marcadores || []).length;
    detallar(bMarcadores, n ? (n === 1 ? 'Hay 1.' : `Hay ${n}.`) : 'Ninguno todavía.');
    const v = vozElegida();
    detallar(bVoz, v ? v.nombre + '.' : 'Sin elegir.');
    ponerTexto(pTemporizador, lector.temporizador.tipo === 'no' ? '' : lector.temporizadorHablado());
    if (cTemporizador.lista.value !== valorTemporizador() && document.activeElement !== cTemporizador.lista) cTemporizador.lista.value = valorTemporizador();
  };
  pintar();
  const quitar = lector.escuchar(pintar);
  voces.oyentes.add(pintar);
  const reloj = setInterval(pintar, 30000);
  return { titulo: lector.libro.titulo, foco: bPausa, alSalir: () => { quitar(); voces.oyentes.delete(pintar); clearInterval(reloj); } };
}

// ---------- Capítulos ----------

export async function pantallaCapitulos(caja, { params: [id] }) {
  const ficha = await abrirLibro(id);
  if (!ficha || !lector.plan) return noEsta(caja);
  const actual = lector.capituloActual();
  const lista = el('div', { class: 'lista' });
  lector.capitulos.forEach((cap, c) => {
    const detalle = `${c === actual ? 'Estás aquí. ' : ''}Dura ${duracionHablada(lector.duracionDeCapitulo(c))}.`;
    lista.append(boton(cap.titulo, () => { if (leerDesde(lector.primeraUnidadDe(c))) volver({ foco: 'l-pausa' }); },
      { clase: c === actual ? 'fila aqui' : 'fila', id: 'cap-' + c, detalle }));
  });
  caja.append(parrafo(`${lector.capitulos.length} capítulos. Toca uno para leerlo desde su principio.`, 'detalle'), lista);
  return { titulo: 'Capítulos', foco: lista.children[actual] || lista.firstChild };
}

// ---------- Marcadores ----------

export async function pantallaMarcadores(caja, { params: [id] }) {
  const ficha = await abrirLibro(id);
  if (!ficha || !lector.plan) return noEsta(caja);
  const vacio = parrafo('No hay marcadores. Para guardar el punto en el que estás, toca «Añadir marcador aquí» en la pantalla del libro.', null, 'mar-vacio');
  vacio.tabIndex = -1;
  const lista = el('div', { class: 'lista' });
  const pintar = () => {
    const marcadores = lector.libro.marcadores || [];
    vacio.hidden = marcadores.length > 0;
    lista.replaceChildren();
    marcadores.forEach((m, n) => {
      const capitulo = lector.plan.partes > 1 && lector.capitulos[m.c] ? tituloCorto(lector.capitulos[m.c].titulo) + '.' : '';
      const bBorrar = boton('Borrar este marcador', async () => {
        await lector.borrarMarcador(m.id);
        pintar();
        const quedan = lista.querySelectorAll('button.fila');
        enfocar(quedan[Math.min(n, quedan.length - 1)] || vacio);
        decirLuego('Marcador borrado.');
      }, { clase: 'discreto', id: 'mar-borrar-' + m.id });
      bBorrar.setAttribute('aria-label', `Borrar este marcador: ${m.texto}`);
      lista.append(
        boton(`«${m.texto}»`, () => { if (lector.irAMarcador(m, { sonar: true })) volver({ foco: 'l-pausa' }); else faltaVoz(); },
          { clase: 'fila', id: 'mar-' + m.id, detalle: capitulo }),
        bBorrar,
      );
    });
  };
  pintar();
  caja.append(vacio, lista);
  return { titulo: 'Marcadores', foco: lista.firstChild || vacio };
}

// ---------- Buscar ----------

let busqueda = { id: null, consulta: '', resultados: [], total: 0, elegido: -1 };

export async function pantallaBuscar(caja, { params: [id] }) {
  const ficha = await abrirLibro(id);
  if (!ficha || !lector.plan) return noEsta(caja);
  if (busqueda.id !== id) busqueda = { id, consulta: '', resultados: [], total: 0, elegido: -1 };

  const campo = campoTexto('Palabra o frase que buscas', busqueda.consulta, { id: 'bus-texto', tipo: 'search', tecla: 'search', mayusculas: 'none' });
  const bBuscar = boton('Buscar', null, { id: 'bus-buscar', clase: 'principal' });
  bBuscar.type = 'submit';
  const cuenta = titulo2('', 'bus-cuenta');
  const nota = parrafo('', 'detalle', 'bus-nota');
  const lista = el('div', { class: 'lista' });

  const pintar = () => {
    const { resultados, total, consulta } = busqueda;
    cuenta.hidden = !consulta;
    ponerTexto(cuenta, !total ? 'Ningún resultado' : total === 1 ? '1 resultado' : `${total} resultados`);
    ponerTexto(nota, !consulta ? '' : !total ? 'Prueba con otra palabra, o con menos letras.'
      : total > resultados.length ? `Se muestran los primeros ${resultados.length}. Toca uno para leer desde ahí.` : 'Toca uno para leer desde ahí.');
    lista.replaceChildren();
    resultados.forEach((r, n) => {
      const b = el('button', { type: 'button', class: 'fila', id: 'bus-res-' + n },
        el('span', { class: 'nombre' }, `…${r.antes}`, el('b', { text: r.hallado }), `${r.despues}…`),
        el('span', { class: 'sub', text: lector.plan.partes > 1 ? ` ${tituloCorto(r.capitulo)}.` : '' }));
      b.addEventListener('click', () => { busqueda.elegido = n; if (leerDesde(r.u)) volver({ foco: 'l-pausa' }); });
      lista.append(b);
    });
  };

  const buscar = () => {
    const q = campo.casilla.value.replace(/\s+/g, ' ').trim();
    if (q.length < 2) { decir('Escribe al menos dos letras.'); return; }
    const r = lector.buscar(q, 200);
    busqueda = { id, consulta: q, resultados: r.resultados, total: r.total, elegido: -1 };
    pintar();
    campo.casilla.blur();
    enfocar(cuenta);
  };
  const formulario = el('form', { role: 'search', onsubmit: (ev) => { ev.preventDefault(); buscar(); } }, campo, bBuscar);
  pintar();
  caja.append(formulario, cuenta, nota, lista);
  const elegido = busqueda.elegido >= 0 ? lista.children[busqueda.elegido] : null;
  return { titulo: 'Buscar en el libro', foco: elegido || campo.casilla };
}

// ---------- Opciones del libro ----------

export async function pantallaOpciones(caja, { params: [id] }) {
  const ficha = await Libros.leerLibro(id);
  if (!ficha) return noEsta(caja);
  const datos = [`«${ficha.titulo}».`];
  if (ficha.autor) datos.push(ficha.autor + '.');
  if (NOMBRES_DE_FORMATO[ficha.formato]) datos.push(`Archivo ${NOMBRES_DE_FORMATO[ficha.formato]}${ficha.bytes ? ' de ' + megas(ficha.bytes) : ''}.`);
  if (ficha.reconocidas) datos.push(`Escaneado: ${ficha.reconocidas} páginas reconocidas.`);
  datos.push(`Añadido ${haceCuanto(ficha.anadido)}.`);
  caja.append(parrafo(datos.join(' '), 'detalle', 'op-datos'));

  // El archivo se deja preparado al entrar: el teléfono solo deja compartir justo en el momento del toque.
  let original = null;
  const preparado = !ficha.bytes ? Promise.resolve() : Libros.leerOriginal(id).then((o) => {
    if (o && o.datos) original = new File([o.datos], o.nombre || 'libro', { type: o.tipo || 'application/octet-stream' });
  }).catch(() => {});
  const compartir = async () => {
    if (!original) await preparado;
    if (!original) { decir('No está guardado el archivo original de este libro.'); return; }
    const envio = { files: [original], title: ficha.titulo };
    let puede = false;
    try { puede = !!(navigator.share && navigator.canShare && navigator.canShare(envio)); } catch (e) { puede = false; }
    if (puede) {
      try { await navigator.share(envio); return; } catch (e) {
        if (e && e.name === 'AbortError') return;
        anotar('error', 'compartir: ' + ((e && e.name) || e));
      }
    }
    // Sin «compartir» del sistema para este archivo: se entrega como descarga.
    const enlace = el('a', { href: URL.createObjectURL(original), download: original.name });
    document.body.append(enlace);
    enlace.click();
    enlace.remove();
    setTimeout(() => URL.revokeObjectURL(enlace.href), 120000);
    decir('Este navegador no deja compartir el archivo con otra aplicación: se ha guardado una copia en las descargas.');
  };
  if (ficha.bytes) caja.append(boton('Compartir el archivo', compartir, { id: 'op-compartir', detalle: 'Con la aplicación que elijas.' }));

  caja.append(boton('Cambiar el nombre', () => ir(`/libro/${id}/renombrar`), { id: 'op-renombrar' }));

  const abierto = () => lector.libro && lector.libro.id === id;
  caja.append(boton(ficha.terminado ? 'Marcar como no terminado' : 'Marcar como terminado', async () => {
    if (ficha.terminado) {
      await Libros.cambiarLibro(id, { terminado: 0 });
      if (abierto()) { lector.libro.terminado = 0; lector.emitir(); }
      decirLuego('El libro vuelve a la biblioteca.');
      volver();
    } else {
      if (abierto()) await lector.cerrar();
      await Libros.cambiarLibro(id, { terminado: Date.now() });
      decirLuego('Marcado como terminado. Está en Libros terminados.');
      irAlInicio();
    }
  }, { id: 'op-terminar' }));

  caja.append(boton('Eliminar el libro', () => ir(`/libro/${id}/eliminar`), { id: 'op-eliminar', clase: 'peligro' }));
  return { titulo: 'Opciones del libro' };
}

export async function pantallaRenombrar(caja, { params: [id] }) {
  const ficha = await Libros.leerLibro(id);
  if (!ficha) return noEsta(caja);
  const campo = campoTexto('Nombre del libro', ficha.titulo, { id: 'ren-nombre', tecla: 'done' });
  const bGuardar = boton('Guardar', null, { id: 'ren-guardar', clase: 'principal' });
  bGuardar.type = 'submit';
  const guardar = async () => {
    const nuevo = campo.casilla.value.replace(/\s+/g, ' ').trim().slice(0, 150);
    if (!nuevo) { decir('Escribe un nombre.'); enfocar(campo.casilla); return; }
    if (nuevo !== ficha.titulo) {
      if (lector.libro && lector.libro.id === id) await lector.renombrar(nuevo); else await Libros.cambiarLibro(id, { titulo: nuevo });
      decirLuego('Nombre cambiado.');
    }
    volver();
  };
  caja.append(el('form', { onsubmit: (ev) => { ev.preventDefault(); guardar(); } }, campo, bGuardar),
    boton('Cancelar', () => volver(), { id: 'ren-cancelar', clase: 'discreto' }));
  return { titulo: 'Cambiar el nombre', foco: campo.casilla };
}

export async function pantallaEliminar(caja, { params: [id] }) {
  const ficha = await Libros.leerLibro(id);
  if (!ficha) return noEsta(caja);
  const n = (ficha.marcadores || []).length;
  const pregunta = parrafo(`¿Eliminar «${ficha.titulo}» de la biblioteca?${n ? ' Se borrarán también sus marcadores.' : ''} No se puede deshacer. El archivo que tengas fuera de esta aplicación no se toca.`, 'estado', 'eli-pregunta');
  pregunta.tabIndex = -1;
  caja.append(
    pregunta,
    boton('Sí, eliminar', async () => {
      if (lector.libro && lector.libro.id === id) await lector.cerrar();
      await Libros.borrarLibro(id);
      if (busqueda.id === id) busqueda = { id: null, consulta: '', resultados: [], total: 0, elegido: -1 };
      anotar('libro', 'libro eliminado');
      decirLuego('Libro eliminado.');
      irAlInicio();
    }, { id: 'eli-si', clase: 'peligro' }),
    boton('No, conservarlo', () => volver(), { id: 'eli-no' }),
  );
  return { titulo: 'Eliminar el libro', foco: pregunta };
}
