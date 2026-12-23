// Lector de libros en voz alta. Arranque: pantallas, barra de abajo, botones de los cascos y versiones nuevas.
import { $, decir, conectarAvisos, ponerTexto, ultimoEnfocado, ultimosAvisos } from './ui.js';
import { ES_APPLE, desdeElIcono } from './plataforma.js';
import { definirRutas, iniciar, ir, volver, rutaActual, paraPruebas } from './navegacion.js';
import { lector } from './lector.js';
import { voces, cargarVoces } from './voces.js';
import { ajustes } from './ajustes.js';
import { anotar } from './informe.js';
import { registrarServicio } from './servicio.js';
import { importador, cargarTrabajos } from './importador.js';
import { etiquetaDePausa, pulsarReproducir, saltarSegundos } from './mando.js';
import { VERSION } from './version.js';
import { pantallaBiblioteca, pantallaTodos, pantallaTerminados, pantallaAnadir, pantallaDescartar, prepararArchivos } from './pantallas/biblioteca.js';
import { pantallaLectura, pantallaCapitulos, pantallaMarcadores, pantallaBuscar, pantallaOpciones, pantallaRenombrar, pantallaEliminar } from './pantallas/lectura.js';
import { pantallaVoces, pantallaEspacioVoces, pantallaBorrarVoz } from './pantallas/voces.js';
import { prepararMuestras, muestraSonando } from './muestras.js';
import { pantallaMenu, pantallaAjustes, pantallaPronunciacion, pantallaAyuda, aplicarLetra, construirInforme } from './pantallas/ajustes.js';

const RUTAS = [
  [/^\/$/, pantallaBiblioteca],
  [/^\/todos$/, pantallaTodos],
  [/^\/terminados$/, pantallaTerminados],
  [/^\/anadir$/, pantallaAnadir],
  [/^\/anadir\/descartar\/([^/]+)$/, pantallaDescartar],
  [/^\/menu$/, pantallaMenu],
  [/^\/voces$/, pantallaVoces],
  [/^\/voces\/espacio$/, pantallaEspacioVoces],
  [/^\/voces\/borrar\/([^/]+)$/, pantallaBorrarVoz],
  [/^\/ajustes$/, pantallaAjustes],
  [/^\/pronunciacion$/, pantallaPronunciacion],
  [/^\/ayuda$/, pantallaAyuda],
  [/^\/libro\/([^/]+)$/, pantallaLectura],
  [/^\/libro\/([^/]+)\/capitulos$/, pantallaCapitulos],
  [/^\/libro\/([^/]+)\/marcadores$/, pantallaMarcadores],
  [/^\/libro\/([^/]+)\/buscar$/, pantallaBuscar],
  [/^\/libro\/([^/]+)\/opciones$/, pantallaOpciones],
  [/^\/libro\/([^/]+)\/renombrar$/, pantallaRenombrar],
  [/^\/libro\/([^/]+)\/eliminar$/, pantallaEliminar],
];

// ---------- Barra de abajo ----------
// Con un libro abierto, en todas las pantallas hay abajo tres botones: atrás, reproducir o pausa, y adelante.
// La pantalla del libro lleva los suyos (los mismos, colocados antes del resto de sus opciones), así que ahí esta barra se quita.

const enPantallaDeLibro = () => /^\/libro\/[^/]+$/.test(rutaActual());

function pintarMando() {
  const mando = $('mando');
  const visible = !!lector.libro && !enPantallaDeLibro();
  if (mando.hidden === visible) { mando.hidden = !visible; medirBarras(); }
  document.body.classList.toggle('con-mando', visible || enPantallaDeLibro());
  ponerTexto($('b-pausa'), etiquetaDePausa(lector.modo()));
  ponerTexto($('b-atras'), `Atrás ${ajustes.salto} segundos`);
  ponerTexto($('b-adelante'), `Adelante ${ajustes.salto} segundos`);
}

// El contenido deja libres arriba y abajo justo lo que ocupan las barras, tengan la letra que tengan.
function medirBarras() {
  requestAnimationFrame(() => {
    const raiz = document.documentElement;
    const barra = document.querySelector('.barra');
    const fija = getComputedStyle(barra).position === 'sticky';
    raiz.style.setProperty('--barra-alto', (fija ? Math.ceil(barra.getBoundingClientRect().height) : 0) + 'px');
    let alto = 0;
    for (const m of document.querySelectorAll('.mando')) if (!m.hidden) alto = Math.max(alto, m.getBoundingClientRect().height);
    if (alto > 0) raiz.style.setProperty('--mando-alto', Math.ceil(alto) + 'px');
    raiz.classList.toggle('con-mando', alto > 0);
  });
}

function alMostrar(ruta) {
  $('b-volver').hidden = ruta === '/';
  $('b-menu').hidden = ruta === '/menu';
  pintarMando();
  medirBarras();
}

// ---------- Avisos al cambiar el estado de la lectura ----------

let modoAnterior = 'cerrado';
let relojPreparando = null;
let relojLenta = null;
let avisadaLenta = false;

function alCambiarElLector() {
  pintarMando();
  const modo = lector.modo();
  if (modo === modoAnterior) return;
  const antes = modoAnterior;
  modoAnterior = modo;
  clearTimeout(relojPreparando);
  const sonaba = antes === 'leyendo' || antes === 'esperando' || antes === 'preparando';
  clearTimeout(relojLenta);
  // La voz no da abasto en este teléfono (ya van varias esperas en mitad de la lectura): se dice una vez,
  // durante el propio silencio, y se sugiere una voz más ligera.
  if (modo === 'esperando' && antes === 'leyendo' && !avisadaLenta) {
    const d = lector.reproductor.datos;
    if (d.esperas >= 2 && d.esperaTotal >= 8000) {
      relojLenta = setTimeout(() => {
        if (lector.modo() !== 'esperando' || avisadaLenta) return;
        avisadaLenta = true;
        anotar('voz', 'aviso: la voz va más lenta que la lectura');
        decir('Esta voz va más lenta que la lectura en este teléfono. Si las esperas se repiten, elige en Voces una más ligera.');
      }, 2500);
    }
  }
  if (modo === 'pausado') {
    // La pausa del temporizador la anuncia el propio temporizador; y cuando el sistema devuelve el sonido de
    // fondo de una pausa (tras una llamada o un dictado), no hay nada nuevo que decir.
    if (antes !== 'dormido' && lector.reproductor.pausaDe !== 'temporizador') decir('En pausa.');
  } else if (modo === 'dormido' && sonaba) decir('La lectura se ha parado. Para seguir, toca Continuar.');
  else if ((modo === 'preparando' || modo === 'esperando') && !sonaba) {
    // Si la voz tarda en arrancar, se dice que se está preparando; si arranca enseguida, no hace falta.
    relojPreparando = setTimeout(() => {
      const m = lector.modo();
      if (m === 'preparando' || m === 'esperando') decir('Preparando la voz.');
    }, 1800);
  }
}

// ---------- Botones de los cascos y de la pantalla de bloqueo ----------

// Mientras la lectura está en pausa suena el relleno casi mudo, así que el teléfono y los cascos creen que
// seguimos sonando: el botón de los cascos manda «pausa» también para seguir. Por eso «pausa» recibida en pausa
// significa «sigue». El inconveniente: los cascos que pausan solos al quitárselos (y los AirPods al sacarlos de la
// oreja) mandan esa misma «pausa», y con el libro ya en pausa la lectura arrancaría sin nadie escuchando. Esos
// mismos cascos mandan «reproducir» al volver a ponérselos: si llega con la lectura en marcha y esa lectura la
// arrancó una «pausa» dudosa hace poco, se deshace: vuelve al punto de la pausa y se queda en pausa.
const DUDA_MAXIMA = 30 * 60 * 1000;
let duda = null;   // { libro, unidad, hora }: lectura arrancada por una «pausa» recibida en pausa

function prepararCascos() {
  if (!('mediaSession' in navigator)) { anotar('sistema', 'este navegador no ofrece mando de cascos (mediaSession)'); return; }
  const pista = (delta) => { duda = null; if (ajustes.cascos === 'capitulos') lector.capitulo(delta); else lector.saltar(delta * ajustes.salto); };
  const acciones = {
    play: () => {
      if (!lector.libro) return;
      const m = lector.modo();
      const d = duda;
      duda = null;
      if ((m === 'leyendo' || m === 'esperando') && d && d.libro === lector.libro.id && Date.now() - d.hora < DUDA_MAXIMA) {
        anotar('boton', 'llega «reproducir» con la lectura en marcha: los cascos se habían quitado con el libro en pausa. Se vuelve al punto de la pausa y se queda en pausa');
        lector.pausar();
        lector.irA(d.unidad);
        return;
      }
      lector.seguirDesdeCascos();
    },
    pause: () => {
      if (lector.muestra) { lector.callarMuestra(); return; }
      const m = lector.modo();
      if (m === 'pausado' || m === 'dormido') {
        duda = m === 'pausado' && lector.libro ? { libro: lector.libro.id, unidad: lector.unidad, hora: Date.now() } : null;
        lector.seguirDesdeCascos();
      } else {
        duda = null;
        lector.pausar();
      }
    },
    previoustrack: () => pista(-1),
    nexttrack: () => pista(1),
    // Los botones de salto de la pantalla de bloqueo dicen ellos mismos cuántos segundos saltan: se respeta.
    seekbackward: (d) => { duda = null; lector.saltar(-((d && d.seekOffset) || ajustes.salto)); },
    seekforward: (d) => { duda = null; lector.saltar((d && d.seekOffset) || ajustes.salto); },
    stop: () => { duda = null; if (lector.muestra) lector.callarMuestra(); else lector.detener(); },
  };
  // Cualquier toque en la pantalla aclara la duda: hay alguien con el teléfono en la mano.
  document.addEventListener('click', (ev) => { if (ev.isTrusted) duda = null; }, true);
  const puestas = [];
  for (const [nombre, hacer] of Object.entries(acciones)) {
    try {
      navigator.mediaSession.setActionHandler(nombre, (d) => {
        anotar('boton', `cascos o pantalla de bloqueo: ${nombre}${d && d.seekOffset ? ' ' + d.seekOffset : ''} (estábamos en «${lector.modo()}»)`);
        hacer(d);
      });
      puestas.push(nombre);
    } catch (e) { /* acción no admitida en este teléfono */ }
  }
  anotar('sistema', 'acciones de cascos admitidas: ' + puestas.join(', '));
}

// ---------- Arranque del sonido en iPhone y iPad ----------
// Aprendido con VoiceOver en otra aplicación: al arrancar el sonido el sistema cambia de modo de audio durante
// unas décimas; VoiceOver repite a veces el toque al no ver respuesta y deja su cursor fuera del botón.

let arranqueVisto = null;

function prepararArranque() {
  if (!ES_APPLE) return;
  // Mientras el sonido arranca no se atienden más toques.
  document.addEventListener('click', (ev) => {
    if (!ev.isTrusted || !lector.reproductor || !lector.reproductor.enArranque) return;
    ev.stopPropagation();
    ev.preventDefault();
    anotar('toque', 'no atendido: el sonido estaba arrancando');
  }, true);
  // Cuando termina de arrancar, el lector de pantalla vuelve a ponerse en su sitio.
  document.addEventListener('click', (ev) => {
    if (!ev.isTrusted) return;
    const pulsado = ev.target && ev.target.closest ? ev.target.closest('button') : null;
    setTimeout(() => {
      const arranque = lector.reproductor && lector.reproductor.enArranque;
      if (!arranque || arranque === arranqueVisto) return;
      arranqueVisto = arranque;
      arranque.then(() => {
        const a = document.activeElement;
        const destino = a && a !== document.body && a.isConnected ? a : ultimoEnfocado() || (pulsado && pulsado.isConnected ? pulsado : null);
        if (!destino || /^(INPUT|SELECT|TEXTAREA)$/.test(destino.tagName)) return;
        destino.blur();
        destino.focus({ preventScroll: true });
        anotar('toque', 'lector de pantalla devuelto a su sitio tras arrancar el sonido');
      });
    }, 0);
  });
}

// ---------- Arranque de la aplicación ----------

function arrancar() {
  anotar('sistema', `APLICACIÓN ABIERTA. Versión ${VERSION}, desde ${desdeElIcono() ? 'el icono' : 'el navegador'}, ${navigator.onLine ? 'con' : 'sin'} conexión`);

  // Lo primero, el servicio que guarda la aplicación y trae las versiones nuevas: así, aunque algo de lo demás
  // fallara, la siguiente versión llegaría igualmente.
  // Versión nueva: si aún no se ha tocado nada, se carga al momento; si no, la próxima vez que se abra.
  // «Tocar» es cualquier señal de que ya se está usando: un toque, una tecla o mover el lector de pantalla a un botón.
  let tocado = false;
  for (const suceso of ['pointerdown', 'touchstart', 'keydown', 'focusin']) {
    window.addEventListener(suceso, () => { tocado = true; }, { capture: true, once: true, passive: true });
  }
  try {
    registrarServicio({ puedeRecargar: () => !tocado && !lector.libro && !importador.activo });
  } catch (e) {
    anotar('error', 'servicio sin conexión: ' + ((e && e.message) || e));
  }

  aplicarLetra();
  lector.conectar({ audio: $('audio'), decir });
  conectarAvisos({ mientrasArranca: () => (lector.reproductor ? lector.reproductor.enArranque : null) });
  lector.escuchar(alCambiarElLector);

  $('b-volver').addEventListener('click', () => volver());
  $('b-menu').addEventListener('click', () => ir('/menu'));
  $('b-pausa').addEventListener('click', pulsarReproducir);
  $('b-atras').addEventListener('click', () => saltarSegundos(-1));
  $('b-adelante').addEventListener('click', () => saltarSegundos(1));
  window.addEventListener('resize', medirBarras);

  prepararArchivos();
  prepararCascos();
  prepararArranque();
  definirRutas(RUTAS, alMostrar);

  cargarVoces().catch((e) => anotar('error', 'no se pudo leer la lista de voces: ' + ((e && e.message) || e)));
  cargarTrabajos();
  iniciar();
  // Las muestras de las voces se traen con calma, para que en Voces suenen al instante.
  setTimeout(() => prepararMuestras(), 3000);
}

// Para las pruebas automáticas.
window.__lector = { lector, ajustes, voces, muestraSonando, importador, ir, construirInforme, ultimosAvisos, navegacion: paraPruebas, VERSION };

arrancar();
