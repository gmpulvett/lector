// Pantalla de voces: elegir la voz (vale para todos los libros), descargarla y borrar las que no se usen.
import { el, boton, parrafo, titulo2, decir, decirLuego, detallar, ponerTexto, megas } from '../ui.js';
import { ir, volver, repintar } from '../navegacion.js';
import { lector } from '../lector.js';
import { voces, VOCES, GRUPOS, cargarVoces, vozPorId, vozElegida, vozLista, elegirVoz, descargarVoz, cancelarDescarga, borrarVoz, mensajeDeError } from '../voces.js';
import { anotar } from '../informe.js';

const MUESTRA = 'Hola. Con esta voz te leeré los libros. Así sueno cuando leo en voz alta.';

let pendiente = null;   // voz que quedará elegida cuando termine su descarga

const vocesDe = (modeloId) => VOCES.filter((v) => v.modelo === modeloId);
const leyendo = () => { const m = lector.modo(); return m === 'leyendo' || m === 'esperando' || m === 'preparando'; };

// Deja elegida una voz ya descargada. Si se está leyendo, la lectura sigue con ella; si no, dice una muestra.
function ponerVoz(v) {
  elegirVoz(v.id);
  anotar('voz', `elegida «${v.nombre}»`);
  if (leyendo()) { lector.cambiarVoz(); return; }
  if (lector.suena()) lector.cambiarVoz();   // en pausa: al continuar ya sonará la nueva
  if (!lector.hablar(v, MUESTRA)) decir(`Voz elegida: ${v.nombre}.`);
}

// Toque en una voz. Dentro del toque.
async function tocarVoz(v) {
  if (!voces.modelos) return;
  if (voces.completos.has(v.modelo)) { pendiente = null; ponerVoz(v); return; }
  const modelo = voces.modelos[v.modelo];
  if (voces.enDescarga.has(v.modelo)) {
    pendiente = v.id;
    decir(`Se está descargando: ${voces.enDescarga.get(v.modelo)} por ciento. Al terminar quedará elegida ${v.nombre}.`);
    return;
  }
  pendiente = v.id;
  lector.callarMuestra();
  // Dentro del toque: mantiene despierta la aplicación mientras descarga y deja el sonido abierto para la muestra.
  lector.mantenerDespierto({ enToque: true });
  decir(`Descargando ${modelo.nombre}, ${megas(modelo.bytes)}.`);
  let dicho = 0;
  try {
    await descargarVoz(v.modelo, (pc) => {
      const cuarto = Math.floor(pc / 25);
      if (cuarto > dicho) { dicho = cuarto; if (!leyendo()) decir(`${cuarto * 25} por ciento.`); }
    });
  } catch (e) {
    if (!voces.enDescarga.size) lector.soltar();
    if (e && e.name === 'AbortError') return;
    if (pendiente === v.id) pendiente = null;
    anotar('error', `descarga de ${v.modelo}: ${(e && e.message) || e}`);
    decir(`No se ha podido descargar: ${mensajeDeError(e)}. Lo ya descargado se conserva.`);
    return;
  }
  const elegida = pendiente ? vozPorId(pendiente) : null;
  if (elegida && elegida.modelo === v.modelo) { pendiente = null; ponerVoz(elegida); } else if (!voces.enDescarga.size) lector.soltar();
}

function textoDeBorrar(modeloId) {
  const lista = vocesDe(modeloId);
  return lista.length === 1 ? `la voz ${lista[0].nombre}` : `las ${lista.length} voces de ${voces.modelos[modeloId].nombre}`;
}

export async function pantallaVoces(caja) {
  try {
    await cargarVoces();
  } catch (e) {
    const p = parrafo('No se ha podido cargar la lista de voces. Comprueba la conexión y vuelve a intentarlo.', 'estado', 'v-estado');
    p.tabIndex = -1;
    caja.append(p, boton('Reintentar', () => repintar(), { id: 'v-reintentar' }));
    return { titulo: 'Voces', foco: p };
  }

  const estado = parrafo('', 'estado', 'v-estado');
  estado.tabIndex = -1;
  const descarga = parrafo('', 'detalle', 'v-descarga');
  const bCancelar = boton('Cancelar la descarga', () => {
    pendiente = null;
    cancelarDescarga();
    decir('Descarga cancelada. Lo ya descargado se conserva.');
  }, { id: 'v-cancelar', clase: 'discreto' });
  caja.append(estado, parrafo('La voz que elijas vale para todos los libros, y la puedes cambiar siempre que quieras. Toca una: si hace falta se descarga y, después, dice una frase de muestra.'), descarga, bCancelar);

  const botones = new Map();
  for (const g of GRUPOS) {
    caja.append(titulo2(g.titulo), parrafo(g.nota, 'detalle'));
    const lista = el('div', { class: 'lista' });
    for (const v of VOCES.filter((x) => x.grupo === g.id)) {
      const b = boton(v.nombre, () => tocarVoz(v), { clase: 'fila voz', id: 'voz-' + v.id });
      botones.set(v.id, b);
      lista.append(b);
    }
    caja.append(lista);
  }
  caja.append(titulo2('Espacio en el teléfono'));
  const espacio = el('div', { id: 'v-espacio' });
  caja.append(espacio);

  let descargadosPintados = null;
  const pintar = () => {
    const elegida = vozElegida();
    ponerTexto(estado, vozLista() ? `Voz elegida: ${elegida.nombre}.`
      : elegida ? `La voz elegida, ${elegida.nombre}, no está descargada. Tócala para descargarla, o elige otra.`
        : 'Todavía no has elegido voz. Hace falta una para leer.');
    for (const v of VOCES) {
      const b = botones.get(v.id);
      const bajando = voces.enDescarga.has(v.modelo);
      const lista = voces.completos.has(v.modelo);
      const es = bajando ? 'descargando' : lista ? (elegida && elegida.id === v.id ? 'elegida' : 'lista') : 'falta';
      if (b.dataset.estado !== es) b.dataset.estado = es;
      // El texto del botón no cambia durante la descarga (el porcentaje se dice aparte y se ve en el fondo del botón).
      detallar(b, es === 'descargando' ? 'Descargando.' : es === 'elegida' ? 'Elegida.' : es === 'lista' ? 'Descargada.'
        : v.grupo === 'supertonic' ? 'Sin descargar.' : `Sin descargar, ${megas(voces.modelos[v.modelo].bytes)}.`);
      const fondo = bajando ? voces.enDescarga.get(v.modelo) + '%' : '';
      if (b.style.getPropertyValue('--avance') !== fondo) { if (fondo) b.style.setProperty('--avance', fondo); else b.style.removeProperty('--avance'); }
    }
    const bajando = [...voces.enDescarga.entries()][0];
    ponerTexto(descarga, bajando ? `Descargando ${voces.modelos[bajando[0]].nombre}: ${bajando[1]} por ciento. Puedes seguir usando la aplicación.` : '');
    bCancelar.hidden = !bajando;

    const descargados = Object.keys(voces.modelos).filter((id) => voces.completos.has(id));
    const firma = descargados.join(',');
    if (firma !== descargadosPintados) {
      descargadosPintados = firma;
      espacio.replaceChildren();
      if (!descargados.length) espacio.append(parrafo('No hay ninguna voz descargada.', 'detalle'));
      else {
        const total = descargados.reduce((s, id) => s + voces.modelos[id].bytes, 0);
        espacio.append(parrafo(`Las voces descargadas ocupan ${megas(total)}. Las que no uses se pueden borrar y volver a descargar cuando quieras.`, 'detalle'));
        for (const id of descargados) {
          const texto = textoDeBorrar(id);
          espacio.append(boton('Borrar ' + texto, () => ir('/voces/borrar/' + id), { clase: 'discreto', id: 'v-borrar-' + id, detalle: megas(voces.modelos[id].bytes) + '.' }));
        }
      }
    }
  };
  pintar();
  voces.oyentes.add(pintar);
  const elegida = vozElegida();
  return { titulo: 'Voces', foco: vozLista() && elegida ? botones.get(elegida.id) : estado, alSalir: () => voces.oyentes.delete(pintar) };
}

export async function pantallaBorrarVoz(caja, { params: [modeloId] }) {
  try { await cargarVoces(); } catch (e) { /* se trata abajo */ }
  const modelo = voces.modelos && voces.modelos[modeloId];
  if (!modelo || !voces.completos.has(modeloId)) {
    const p = parrafo('Esa voz ya no está descargada.', 'estado', 'vb-nada');
    p.tabIndex = -1;
    caja.append(p, boton('Volver', () => volver(), { id: 'vb-volver' }));
    return { titulo: 'Borrar voz', foco: p };
  }
  const elegida = vozElegida();
  const enUso = !!(elegida && elegida.modelo === modeloId);
  const pregunta = parrafo(`¿Borrar del teléfono ${textoDeBorrar(modeloId)}? Se liberan ${megas(modelo.bytes)}. Se puede volver a descargar cuando quieras.`
    + (enUso ? ' Es la voz que tienes elegida: para leer tendrás que descargarla otra vez o elegir otra.' : ''), 'estado', 'vb-pregunta');
  pregunta.tabIndex = -1;
  caja.append(
    pregunta,
    boton('Sí, borrar', async () => {
      if (lector.motor.modeloId === modeloId) {
        if (lector.suena() || lector.preparando || lector.muestra) lector.detener();
        lector.motor.cerrarMotor();
      }
      await borrarVoz(modeloId);
      decirLuego('Voz borrada.');
      volver();
    }, { id: 'vb-si', clase: 'peligro' }),
    boton('No, conservarla', () => volver(), { id: 'vb-no' }),
  );
  return { titulo: 'Borrar voz', foco: pregunta };
}
