// Pantallas generales: menú, ajustes, corregir pronunciación y ayuda (con el informe técnico).
import { el, boton, parrafo, titulo2, campoLista, campoTexto, decir, decirLuego, enfocar, ponerTexto, megas, copiar } from '../ui.js';
import { ir, repintar } from '../navegacion.js';
import * as Libros from '../libros.js';
import { lector } from '../lector.js';
import { ajustes, guardarAjustes, VELOCIDADES, SALTOS, nombreDeVelocidad } from '../ajustes.js';
import { voces, vozElegida, vozLista } from '../voces.js';
import { faltaVoz } from '../mando.js';
import { elegirArchivos } from './biblioteca.js';
import { espacio } from '../almacen.js';
import { estadoSinConexion, buscarVersionNueva } from '../servicio.js';
import { ES_APPLE, desdeElIcono, instalacion } from '../plataforma.js';
import { anotar, guardarYa, lineasDelRegistro } from '../informe.js';
import { VERSION } from '../version.js';

// ---------- Menú ----------
// Es una lista: para añadir una opción basta una línea más.

export async function pantallaMenu(caja) {
  const v = vozElegida();
  const opciones = [];
  if (lector.libro) opciones.push({ texto: 'Volver al libro', detalle: lector.libro.titulo + '.', ruta: '/libro/' + lector.libro.id, id: 'menu-libro' });
  opciones.push(
    { texto: 'Biblioteca', ruta: '/', id: 'menu-biblioteca' },
    { texto: 'Añadir libro', hacer: elegirArchivos, id: 'menu-anadir' },
    { texto: 'Libros terminados', ruta: '/terminados', id: 'menu-terminados' },
    { texto: 'Voces', detalle: v ? v.nombre + '.' : 'Sin elegir.', ruta: '/voces', id: 'menu-voces' },
    { texto: 'Ajustes', detalle: 'Velocidad, saltos, cascos, pausa y tamaño de la letra.', ruta: '/ajustes', id: 'menu-ajustes' },
    { texto: 'Corregir pronunciación', ruta: '/pronunciacion', id: 'menu-pronunciacion' },
    { texto: 'Ayuda', ruta: '/ayuda', id: 'menu-ayuda' },
  );
  const lista = el('div', { class: 'lista' });
  for (const o of opciones) lista.append(boton(o.texto, o.hacer || (() => ir(o.ruta)), { clase: 'fila', id: o.id, detalle: o.detalle || '' }));
  caja.append(lista);
  return { titulo: 'Menú', foco: lista.firstChild };
}

// ---------- Ajustes ----------

export function aplicarLetra() {
  document.documentElement.dataset.letra = String(ajustes.letra || 0);
  window.dispatchEvent(new Event('resize'));   // las barras cambian de alto: que se vuelvan a medir
}

export async function pantallaAjustes(caja) {
  const v = vozElegida();
  const n = ajustes.pronunciaciones.length;
  caja.append(
    campoLista('Velocidad de la lectura', VELOCIDADES.map((x) => [x, nombreDeVelocidad(x)]), ajustes.velocidad,
      (x) => lector.ponerVelocidad(Number(x) || 1), { id: 'aj-velocidad' }),
    campoLista('Segundos que saltan Atrás y Adelante', SALTOS.map((x) => [x, `${x} segundos`]), ajustes.salto, (x) => {
      ajustes.salto = Number(x) || 15;
      guardarAjustes();
      lector.emitir();
    }, { id: 'aj-salto' }),
    campoLista('Pista siguiente y anterior de los cascos', [['segundos', 'Saltan segundos'], ['capitulos', 'Cambian de capítulo']], ajustes.cascos, (x) => {
      ajustes.cascos = x === 'capitulos' ? 'capitulos' : 'segundos';
      guardarAjustes();
    }, { id: 'aj-cascos' }),
    campoLista('En pausa, los cascos siguen respondiendo', [[0, 'Siempre'], [60, 'Durante una hora'], [10, 'Durante diez minutos']], ajustes.pausa,
      (x) => lector.ponerPausaViva(Number(x) || 0), { id: 'aj-pausa' }),
    parrafo('En pausa la aplicación sigue despierta, para poder continuar desde los cascos o la pantalla bloqueada. Con un tiempo elegido, pasado ese rato suelta el sonido: gasta menos batería y deja libres los cascos, pero para seguir hay que abrirla.', 'detalle', 'aj-pausa-nota'),
    campoLista('Tamaño de la letra', [[0, 'Normal'], [1, 'Grande'], [2, 'Muy grande']], ajustes.letra, (x) => {
      ajustes.letra = Number(x) || 0;
      guardarAjustes();
      aplicarLetra();
    }, { id: 'aj-letra' }),
    boton('Voz', () => ir('/voces'), { id: 'aj-voz', clase: 'fila', detalle: v ? v.nombre + '.' : 'Sin elegir.' }),
    boton('Corregir pronunciación', () => ir('/pronunciacion'), { id: 'aj-pronunciacion', clase: 'fila', detalle: n ? (n === 1 ? '1 corrección guardada.' : `${n} correcciones guardadas.`) : '' }),
  );
  return { titulo: 'Ajustes' };
}

// ---------- Corregir cómo se pronuncia una palabra ----------

export async function pantallaPronunciacion(caja) {
  const cDe = campoTexto('Palabra, tal como está escrita en el libro', '', { id: 'pro-de', mayusculas: 'none', tecla: 'next' });
  const cA = campoTexto('Cómo debe sonar, escrito como se pronuncia', '', { id: 'pro-a', mayusculas: 'none', tecla: 'done' });
  const lista = el('div', { id: 'pro-lista' });
  const limpio = (t) => t.replace(/\s+/g, ' ').trim().slice(0, 80);

  const probar = () => {
    const texto = limpio(cA.casilla.value) || limpio(cDe.casilla.value);
    if (!texto) { decir('Escribe antes la palabra.'); return; }
    if (!vozLista()) { faltaVoz(); return; }
    const m = lector.modo();
    if (m === 'leyendo' || m === 'esperando' || m === 'preparando') { decir('Pon la lectura en pausa para oír la prueba.'); return; }
    if (lector.suena()) lector.detener();
    if (!lector.hablar(vozElegida(), texto, { titulo: 'Prueba de pronunciación' })) decir('Ahora no se puede probar.');
  };

  const pintar = () => {
    lista.replaceChildren();
    if (!ajustes.pronunciaciones.length) { lista.append(parrafo('Todavía no hay ninguna.', 'detalle', 'pro-vacio')); return; }
    ajustes.pronunciaciones.forEach((x, n) => {
      const texto = el('p', { class: 'dato', id: 'pro-dato-' + n, tabindex: '-1', text: `«${x.de}» suena «${x.a}».` });
      const bBorrar = boton('Borrar esta corrección', () => {
        ajustes.pronunciaciones.splice(n, 1);
        guardarAjustes();
        lector.aplicarPronunciaciones();
        pintar();
        enfocar(lista.querySelector(`#pro-dato-${Math.min(n, ajustes.pronunciaciones.length - 1)}`) || cDe.casilla);
        decirLuego('Corrección borrada.');
      }, { clase: 'discreto', id: 'pro-borrar-' + n });
      bBorrar.setAttribute('aria-label', `Borrar esta corrección: ${x.de}`);
      lista.append(texto, bBorrar);
    });
  };

  const guardar = () => {
    const de = limpio(cDe.casilla.value);
    const a = limpio(cA.casilla.value);
    if (!de || !a) {
      decir(!de ? 'Falta la palabra tal como está escrita.' : 'Falta cómo debe sonar.');
      enfocar(!de ? cDe.casilla : cA.casilla);
      return;
    }
    ajustes.pronunciaciones = ajustes.pronunciaciones.filter((x) => x.de.toLowerCase() !== de.toLowerCase());
    ajustes.pronunciaciones.push({ de, a });
    ajustes.pronunciaciones.sort((x, y) => x.de.localeCompare(y.de, 'es', { sensitivity: 'base' }));
    guardarAjustes();
    lector.aplicarPronunciaciones();
    anotar('voz', `corrección de pronunciación guardada (hay ${ajustes.pronunciaciones.length})`);
    cDe.casilla.value = '';
    cA.casilla.value = '';
    pintar();
    decir(`Guardado: ${de} sonará ${a}.`);
  };

  const bGuardar = boton('Guardar la corrección', null, { id: 'pro-guardar', clase: 'principal' });
  bGuardar.type = 'submit';
  caja.append(
    parrafo('Si la voz dice mal una palabra o un nombre, escríbelo aquí y pon al lado cómo debe sonar. Vale para todos los libros.'),
    el('form', { onsubmit: (ev) => { ev.preventDefault(); guardar(); } },
      cDe, cA,
      boton('Escuchar cómo suena', probar, { id: 'pro-probar' }),
      bGuardar),
    titulo2('Correcciones guardadas'),
    lista,
  );
  pintar();
  return { titulo: 'Corregir pronunciación', foco: cDe.casilla };
}

// ---------- Ayuda e informe ----------

export async function construirInforme() {
  guardarYa();
  const e = await espacio();
  const sw = await estadoSinConexion().catch(() => null);
  let permanente = null;
  try { permanente = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null; } catch (err) { /* nada */ }
  let libros = [];
  try { libros = await Libros.listarLibros(); } catch (err) { /* nada */ }
  const v = vozElegida();
  const c = [];
  c.push('INFORME DEL LECTOR');
  c.push(`Versión ${VERSION}. ${new Date().toLocaleString('es-ES')}`);
  c.push(`Aparato: ${navigator.userAgent}`);
  c.push(`Abierta desde: ${desdeElIcono() ? 'el icono de la pantalla de inicio' : 'el navegador'}`);
  c.push(`Pantalla: ${screen.width} por ${screen.height}. Núcleos: ${navigator.hardwareConcurrency || '?'}. Conexión ahora: ${navigator.onLine ? 'sí' : 'no'}`);
  if (e) c.push(`Almacén: ${megas(e.usado)} usados de ${megas(e.cupo)}. Permanente: ${permanente === null ? 'no se sabe' : permanente ? 'sí' : 'no'}`);
  c.push(`Guardada para usarla sin internet: ${sw && sw.lista ? 'sí' : 'no'}${sw && sw.version ? ' (' + sw.version + ', ' + sw.archivos + ' archivos)' : ''}`);
  c.push(`Voces descargadas: ${voces.completos.size ? [...voces.completos].join(', ') : 'ninguna'}. Voz elegida: ${v ? v.nombre : 'ninguna'}`);
  c.push(`Libros: ${libros.length}, de ellos ${libros.filter((l) => l.terminado).length} terminados. Formatos: ${[...new Set(libros.map((l) => l.formato || '?'))].join(', ') || 'ninguno'}`);
  c.push(`Ajustes: velocidad ${ajustes.velocidad}, salto ${ajustes.salto} s, cascos ${ajustes.cascos}, letra ${ajustes.letra}, correcciones ${ajustes.pronunciaciones.length}`);
  c.push(`Mando de cascos: ${'mediaSession' in navigator ? 'sí' : 'no'}. Sesión de audio: ${navigator.audioSession ? navigator.audioSession.type : 'no disponible'}`);
  const r = lector.reproductor;
  if (r && r.activo()) c.push(`Ahora mismo: ${r.fuente ? r.fuente.etiqueta : ''}, «${r.modo}». ${r.resumen()}`);
  c.push('');
  c.push('REGISTRO');
  c.push(...lineasDelRegistro());
  return c.join('\n');
}

export async function pantallaAyuda(caja) {
  const guardada = parrafo('Comprobando si la aplicación ya está guardada en el teléfono.', null, 'ay-guardada');
  estadoSinConexion().then((sw) => {
    ponerTexto(guardada, sw && sw.lista
      ? 'La aplicación ya está guardada en el teléfono: se puede abrir y usar sin conexión.'
      : 'La aplicación todavía se está guardando en el teléfono. Déjala abierta con conexión un par de minutos antes de usarla sin internet.');
  }, () => {});

  caja.append(
    titulo2('Añadir libros'),
    parrafo('Toca «Añadir libro» y elige uno o varios archivos. Sirven PDF, también escaneados, EPUB, Word en formato docx, ODT, RTF, FB2, HTML, Markdown y texto. Los libros de Kindle y los Word antiguos, en formato doc, no se pueden leer.'),
    titulo2('Leer'),
    parrafo('Toca un libro para abrirlo y «Reproducir» para empezar. Cada libro recuerda dónde lo dejaste. «Seguir leyendo», arriba de la biblioteca, continúa el último en su punto exacto.'),
    titulo2('Cascos y pantalla bloqueada'),
    parrafo('La lectura sigue con el teléfono bloqueado. El botón de pausa de los cascos pausa y continúa. Los de pista siguiente y anterior saltan unos segundos o, si lo eliges en Ajustes, cambian de capítulo. Si cambias de capítulo sin querer, el botón contrario te devuelve donde estabas durante los veinte segundos siguientes.'),
    parrafo('Leyendo no hay límite de tiempo: sigue las horas que haga falta con la pantalla apagada. En pausa la aplicación también sigue despierta, y se continúa desde los cascos sin tocar el teléfono.'),
    parrafo('Si otra aplicación se queda con el sonido, como una llamada, un vídeo o un audio, al terminar la lectura puede seguir sola; si no sigue, hay que abrir esta aplicación para continuar.'),
    parrafo('Cuando el temporizador para la lectura, los cascos siguen respondiendo diez minutos, por si quieres seguir; después la aplicación se duerme. Si sigues desde los cascos, el temporizador vuelve a contar el mismo tiempo; si sigues desde la pantalla, queda apagado.'),
    titulo2('Sin internet'),
    parrafo('Los libros y las voces descargadas se guardan en este teléfono y no salen de él.'),
    guardada,
  );

  if (!desdeElIcono()) {
    caja.append(titulo2('Tenerla como una aplicación más'));
    if (ES_APPLE) caja.append(parrafo('Abre esta página con Safari, pulsa Compartir y elige «Añadir a pantalla de inicio». Úsala siempre desde ese icono: los libros y las voces se guardan ahí, aparte de Safari, y el teléfono no los borra por falta de uso.'));
    else if (instalacion.evento) {
      caja.append(boton('Instalar la aplicación', async () => {
        const ev = instalacion.evento;
        if (!ev) return;
        instalacion.evento = null;
        try { ev.prompt(); await ev.userChoice; } catch (e) { /* cancelado */ }
        repintar();
      }, { id: 'ay-instalar' }));
    } else caja.append(parrafo('En el menú del navegador hay una opción para instalarla o añadirla a la pantalla de inicio.'));
  }

  const compartir = async () => {
    const texto = await construirInforme();
    if (navigator.share) {
      try { await navigator.share({ title: 'Informe del Lector', text: texto }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    decir((await copiar(texto)) ? 'Informe copiado.' : 'No se ha podido copiar el informe.');
  };
  caja.append(
    titulo2('Si algo falla'),
    parrafo('El informe cuenta cómo va la aplicación en este teléfono: voces, velocidad, cortes y botones recibidos. No lleva ni los títulos ni el texto de tus libros.'),
    boton('Compartir el informe', compartir, { id: 'ay-compartir' }),
    boton('Copiar el informe', async () => decir((await copiar(await construirInforme())) ? 'Informe copiado.' : 'No se ha podido copiar el informe.'), { id: 'ay-copiar', clase: 'discreto' }),
    titulo2('Acerca de'),
    boton('Buscar versión nueva', async () => {
      decir('Buscando.');
      const r = await buscarVersionNueva();
      if (r === 'al-dia') decir(`Ya tienes la última versión, la ${VERSION}.`);
      else if (r === 'sin-conexion') decir('No hay conexión. Prueba cuando la tengas.');
      else if (r === 'sin-servicio') decir('Este navegador no guarda la aplicación, así que siempre abre la última versión.');
      else decir('No se ha podido descargar la versión nueva. Prueba más tarde.');
    }, { id: 'ay-version-nueva', clase: 'discreto', detalle: 'Si la hay, se descarga y la aplicación se abre de nuevo sola.' }),
    parrafo(`Lector, versión ${VERSION}. Voces Supertonic 3 y Piper, con el motor sherpa-onnx. Lectura de archivos con pdf.js, Tesseract y fflate. La voz Miro solo se puede usar sin fines comerciales.`, 'detalle', 'ay-version'),
  );
  return { titulo: 'Ayuda', foco: caja.querySelector('h2') };
}
