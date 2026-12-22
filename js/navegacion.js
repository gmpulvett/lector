// Paso de una pantalla a otra. Cada pantalla tiene su dirección («#/voces», «#/libro/ID»): así el botón
// y el gesto de «atrás» del teléfono funcionan como en cualquier aplicación.
//
// Una pantalla es una función: pantalla(caja, { ruta, params, atras }) que llena «caja» y devuelve
// { titulo, foco?, alSalir? }. Puede ser asíncrona; mientras tanto sigue a la vista la pantalla anterior.
import { $, el, boton, enfocar, primerEnfocable, ponerTexto } from './ui.js';
import { anotar } from './informe.js';

let rutas = [];
let despues = () => {};
const pila = [];          // direcciones por las que se ha pasado, para saber cuándo se vuelve
const focos = new Map();  // dirección -> identificador del elemento donde estaba el lector de pantalla al salir
let actual = null;        // { ruta, alSalir }
let turno = 0;
let reemplazando = false;
let primeraVez = true;
let focoPedido = null;

// lista: [[expresión regular, pantalla]]. alMostrar(ruta): se llama cada vez que cambia la pantalla.
export function definirRutas(lista, alMostrar) {
  rutas = lista;
  if (alMostrar) despues = alMostrar;
}

export function rutaActual() {
  const h = location.hash.replace(/^#/, '');
  return h.startsWith('/') ? h : '/';
}

function pantallaDe(ruta) {
  for (const [re, pantalla] of rutas) {
    const m = re.exec(ruta);
    if (m) return { pantalla, params: m.slice(1).map((x) => decodeURIComponent(x)) };
  }
  return null;
}

// La pantalla de la que cuelga otra: adonde lleva «Volver» cuando no hay pantalla anterior
// (por ejemplo, si el teléfono ha vuelto a cargar la aplicación por su cuenta).
function madre(ruta) {
  const p = ruta.split('/').filter(Boolean);
  while (p.length) {
    p.pop();
    const r = '/' + p.join('/');
    if (pantallaDe(r)) return r;
  }
  return '/';
}

// foco: identificador del elemento al que debe ir el lector de pantalla en la pantalla nueva.
export function ir(ruta, { reemplazar = false, foco = null } = {}) {
  focoPedido = foco;
  if (rutaActual() === ruta) { mostrar({ atras: true }); return; }
  // Ir a una pantalla por la que ya se ha pasado es volver a ella: así «Volver» nunca da vueltas.
  const i = pila.lastIndexOf(ruta);
  if (!reemplazar && i >= 0 && i < pila.length - 1) { history.go(i - (pila.length - 1)); return; }
  if (reemplazar) { reemplazando = true; location.replace('#' + ruta); } else location.hash = '#' + ruta;
}

export function volver({ foco = null } = {}) {
  focoPedido = foco;
  if (pila.length > 1) { history.back(); return; }
  reemplazando = true;
  location.replace('#' + madre(rutaActual()));
}

export function irAlInicio({ foco = null } = {}) {
  ir('/', { foco, reemplazar: !pila.includes('/') });
}

// Vuelve a pintar la pantalla en la que se está, dejando el lector de pantalla en el mismo elemento.
export function repintar({ foco = null } = {}) {
  focoPedido = foco;
  return mostrar({ atras: true });
}

async function mostrar({ atras = false } = {}) {
  const ruta = rutaActual();
  const t = ++turno;
  const zona = $('pantalla');
  const titulo = $('titulo');
  const pedido = focoPedido;
  focoPedido = null;
  if (actual) {
    const a = document.activeElement;
    if (a && a.id && a !== document.body) focos.set(actual.ruta, a.id); else focos.delete(actual.ruta);
    if (actual.alSalir) { try { actual.alSalir(); } catch (e) { anotar('error', 'al salir de la pantalla: ' + e.message); } }
    actual = null;
  }
  const destinoDeRuta = pantallaDe(ruta);
  if (!destinoDeRuta) { reemplazando = true; location.replace('#/'); return; }

  const caja = el('div', { class: 'pantalla' });
  let lista = false;
  // Si la pantalla nueva tarda (un libro grande), se quita la anterior y se dice que se está abriendo.
  const reloj = setTimeout(() => {
    if (lista || t !== turno) return;
    zona.replaceChildren(el('p', { class: 'estado', text: 'Abriendo.' }));
    ponerTexto(titulo, 'Abriendo');
    if (!primeraVez) titulo.focus({ preventScroll: true });
  }, 300);
  let r = null;
  try {
    r = await destinoDeRuta.pantalla(caja, { ruta, params: destinoDeRuta.params, atras });
  } catch (e) {
    anotar('error', `pantalla ${ruta.replace(/\/libro\/[^/]+/, '/libro/…')}: ${(e && e.message) || e}`);
    caja.replaceChildren(
      el('p', { class: 'estado', text: 'No se ha podido abrir esta pantalla.' }),
      boton('Ir a la biblioteca', () => irAlInicio()),
    );
    r = { titulo: 'Lector' };
  }
  lista = true;
  clearTimeout(reloj);
  if (t !== turno) { if (r && r.alSalir) { try { r.alSalir(); } catch (e) { /* nada */ } } return; }
  r = r || {};
  actual = { ruta, alSalir: r.alSalir };
  const nombre = r.titulo || 'Lector';
  ponerTexto(titulo, nombre);
  document.title = nombre === 'Lector' ? 'Lector' : `${nombre} · Lector`;
  zona.replaceChildren(caja);
  try { despues(ruta); } catch (e) { anotar('error', 'tras mostrar: ' + e.message); }

  // Adónde va el lector de pantalla: al sitio pedido; al volver, donde se estaba; si no, a lo primero que se puede pulsar.
  let destino = null;
  if (pedido) destino = typeof pedido === 'string' ? document.getElementById(pedido) : pedido;
  if (!destino && atras && focos.has(ruta)) destino = document.getElementById(focos.get(ruta));
  if (!destino && r.foco && r.foco.isConnected) destino = r.foco;
  if (!destino) destino = primerEnfocable(caja) || titulo;
  if (primeraVez) { primeraVez = false; return; }   // al abrir la aplicación el lector de pantalla empieza arriba, como siempre
  if (!atras) window.scrollTo(0, 0);
  enfocar(destino);
}

function alCambiarDeDireccion() {
  const ruta = rutaActual();
  const i = pila.lastIndexOf(ruta);
  let atras = false;
  if (reemplazando) pila[Math.max(0, pila.length - 1)] = ruta;
  else if (i >= 0 && i < pila.length - 1) { pila.length = i + 1; atras = true; }
  else if (pila[pila.length - 1] !== ruta) pila.push(ruta);
  reemplazando = false;
  mostrar({ atras });
}

export function iniciar() {
  pila.push(rutaActual());
  window.addEventListener('hashchange', alCambiarDeDireccion);
  return mostrar({});
}

export const paraPruebas = { pila, focos };
