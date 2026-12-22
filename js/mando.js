// Lo que hacen los botones de leer: el de la pantalla, el de la barra de abajo y los de los cascos.
import { lector, tituloCorto } from './lector.js';
import { ajustes } from './ajustes.js';
import { decir } from './ui.js';
import { ir } from './navegacion.js';
import { vozLista } from './voces.js';

export function etiquetaDePausa(modo) {
  if (modo === 'pausado' || modo === 'dormido') return 'Continuar';
  if (modo === 'leyendo' || modo === 'esperando' || modo === 'preparando') return 'Pausa';
  return 'Reproducir';
}

const leyendo = () => { const m = lector.modo(); return m === 'leyendo' || m === 'esperando' || m === 'preparando'; };

// Lleva a elegir voz cuando todavía no hay ninguna lista.
export function faltaVoz() {
  ir('/voces', { foco: 'v-estado' });
}

// Reproducir o pausar el libro abierto. Dentro de un toque.
export function pulsarReproducir() {
  if (!lector.libro) return;
  if (!lector.alternar()) faltaVoz();
}

// Abre un libro y sigue leyéndolo donde se dejó. Dentro de un toque.
export function seguirLeyendo(id) {
  if (!vozLista()) { ir('/libro/' + id); return; }
  lector.abrirYLeer(id);
  ir('/libro/' + id, { foco: 'l-pausa' });
}

export function saltarSegundos(signo) {
  if (!lector.libro) return;
  lector.saltar(signo * ajustes.salto);
}

// Capítulo anterior (-1) o siguiente (+1). Si no está sonando, dice dónde ha quedado.
export function cambiarDeCapitulo(delta) {
  if (!lector.libro) return;
  const r = lector.capitulo(delta);
  if (r === 'ultimo') { decir('Es el último capítulo.'); return; }
  if (r === 'vuelta') { decir('De vuelta donde estabas.'); return; }
  if (leyendo()) return;   // lo dice la propia voz del libro
  const c = lector.capituloActual();
  const nombre = lector.capitulos[c] ? tituloCorto(lector.capitulos[c].titulo) : '';
  decir(r === 'principio' ? `Principio de ${nombre}.` : `${nombre}.`);
}

// Va a una frase del libro y empieza a leer desde ella. Dentro de un toque. Devuelve false si falta la voz.
export function leerDesde(unidad) {
  if (lector.irA(unidad, { sonar: true })) return true;
  faltaVoz();
  return false;
}
