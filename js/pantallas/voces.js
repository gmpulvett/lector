// Pantalla de voces. Tocar una voz la hace sonar al instante (muestra grabada); si está descargada, además queda elegida.
// Cada descarga tiene su propio botón junto a sus voces. Borrar voces va aparte, en «Borrar voces descargadas».
import { el, boton, parrafo, titulo2, decir, decirLuego, detallar, renombrar, ponerTexto, megas, enfocar } from '../ui.js';
import { ir, volver, repintar } from '../navegacion.js';
import { lector } from '../lector.js';
import { voces, VOCES, GRUPOS, cargarVoces, vozPorId, vozElegida, vozLista, elegirVoz, descargarVoz, cancelarDescarga, borrarVoz, mensajeDeError } from '../voces.js';
import { prepararMuestras, sonarMuestra, callarMuestras } from '../muestras.js';
import { anotar } from '../informe.js';

let pendiente = null;    // voz que quedará elegida cuando termine su descarga
let ultimaOida = null;   // última voz sin descargar que se ha escuchado

const vocesDe = (modeloId) => VOCES.filter((v) => v.modelo === modeloId);
const leyendo = () => { const m = lector.modo(); return m === 'leyendo' || m === 'esperando' || m === 'preparando'; };

function nombreDeModelo(modeloId) {
  const lista = vocesDe(modeloId);
  if (lista.length === 1) return lista[0].nombre.split(',')[0];
  return lista[0].grupo === 'supertonic' ? 'las diez voces Supertonic' : `las ${lista.length === 2 ? 'dos' : lista.length} voces ${lista[0].nombre.split(',')[0]}`;
}

function textoDeBorrar(modeloId) {
  const lista = vocesDe(modeloId);
  return lista.length === 1 ? `la voz ${lista[0].nombre}` : nombreDeModelo(modeloId);
}

// Deja elegida una voz ya descargada. Si se está leyendo, la lectura sigue con ella; si no, suena su muestra.
function ponerVoz(v, { conMuestra = true } = {}) {
  elegirVoz(v.id);
  anotar('voz', `elegida «${v.nombre}»`);
  if (leyendo()) { lector.cambiarVoz(); return; }
  if (lector.suena()) lector.cambiarVoz();   // en pausa: al continuar ya sonará la nueva
  if (conMuestra) sonarMuestra(v);
}

// Toque en una voz. Dentro del toque. No descarga nada.
function tocarVoz(v) {
  if (!voces.modelos) return;
  if (voces.completos.has(v.modelo)) { pendiente = null; ponerVoz(v); return; }
  ultimaOida = v.id;
  if (voces.enDescarga.has(v.modelo)) pendiente = v.id;
  if (leyendo()) { decir('Para oír esta voz, pausa antes la lectura.'); return; }
  sonarMuestra(v);
}

// Botón de descarga de un modelo (o de cancelar, si ya se está descargando). Dentro del toque.
async function tocarDescarga(modeloId) {
  if (!voces.modelos) return;
  if (voces.completos.has(modeloId)) return;
  if (voces.enDescarga.has(modeloId)) {
    pendiente = null;
    cancelarDescarga();
    decir('Descarga cancelada. Lo ya descargado se conserva.');
    return;
  }
  const modelo = voces.modelos[modeloId];
  const oida = ultimaOida && vozPorId(ultimaOida);
  const destino = oida && oida.modelo === modeloId ? oida : vocesDe(modeloId)[0];
  pendiente = destino.id;
  callarMuestras();
  // Dentro del toque: mantiene despierta la aplicación mientras descarga.
  lector.mantenerDespierto({ enToque: true });
  decir(`Descargando ${nombreDeModelo(modeloId)}, ${megas(modelo.bytes)}. Puedes seguir usando la aplicación.`);
  let mitad = false;
  try {
    await descargarVoz(modeloId, (pc) => {
      if (pc >= 50 && !mitad) { mitad = true; if (!leyendo()) decir('Descarga a la mitad.'); }
    });
  } catch (e) {
    if (!voces.enDescarga.size) lector.soltar();
    if (e && e.name === 'AbortError') return;
    if (pendiente === destino.id) pendiente = null;
    anotar('error', `descarga de ${modeloId}: ${(e && e.message) || e}`);
    decir(`No se ha podido descargar: ${mensajeDeError(e)}. Lo ya descargado se conserva.`);
    return;
  }
  if (!voces.enDescarga.size) lector.soltar();
  const elegida = pendiente ? vozPorId(pendiente) : null;
  if (elegida && elegida.modelo === modeloId) {
    pendiente = null;
    ponerVoz(elegida, { conMuestra: false });
    decir(`Descarga terminada. Voz elegida: ${elegida.nombre}.`);
  } else decir(`Descarga terminada: ${nombreDeModelo(modeloId)}.`);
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
  prepararMuestras();

  const estado = parrafo('', 'estado', 'v-estado');
  estado.tabIndex = -1;
  const descarga = parrafo('', 'detalle', 'v-descarga');
  caja.append(estado, parrafo('Toca una voz para oírla al momento. Si ya está descargada, queda elegida para todos los libros. Las demás se descargan una sola vez con su botón «Descargar».'), descarga);

  const botones = new Map();     // voz -> botón
  const descargas = new Map();   // modelo -> botón de descargar o cancelar
  for (const g of GRUPOS) {
    caja.append(titulo2(g.titulo), parrafo(g.nota, 'detalle'));
    const lista = el('div', { class: 'lista' });
    const delGrupo = VOCES.filter((x) => x.grupo === g.id);
    const modelosDelGrupo = [...new Set(delGrupo.map((v) => v.modelo))];
    const ponerDescarga = (modeloId) => {
      const b = boton('', () => tocarDescarga(modeloId), { clase: 'descarga', id: 'v-descargar-' + modeloId });
      descargas.set(modeloId, b);
      lista.append(b);
    };
    // Un modelo con muchas voces (Supertonic): su descarga va delante. Los demás, justo después de sus voces.
    for (const m of modelosDelGrupo) if (vocesDe(m).length > 2) ponerDescarga(m);
    delGrupo.forEach((v, i) => {
      const b = boton(v.nombre, () => tocarVoz(v), { clase: 'fila voz', id: 'voz-' + v.id });
      botones.set(v.id, b);
      lista.append(b);
      const ultimaDelModelo = !delGrupo[i + 1] || delGrupo[i + 1].modelo !== v.modelo;
      if (ultimaDelModelo && !descargas.has(v.modelo)) ponerDescarga(v.modelo);
    });
    caja.append(lista);
  }
  const bEspacio = boton('Borrar voces descargadas', () => ir('/voces/espacio'), { clase: 'discreto menor', id: 'v-espacio' });
  caja.append(bEspacio);

  const pintar = () => {
    const elegida = vozElegida();
    ponerTexto(estado, vozLista() ? `Voz elegida: ${elegida.nombre}.`
      : elegida ? `La voz elegida, ${elegida.nombre}, no está descargada. Descárgala con su botón, o elige otra.`
        : 'Todavía no has elegido voz. Hace falta una para leer.');
    for (const v of VOCES) {
      const b = botones.get(v.id);
      const bajando = voces.enDescarga.has(v.modelo);
      const lista = voces.completos.has(v.modelo);
      const es = bajando ? 'descargando' : lista ? (elegida && elegida.id === v.id ? 'elegida' : 'lista') : 'falta';
      if (b.dataset.estado !== es) b.dataset.estado = es;
      detallar(b, es === 'descargando' ? 'Descargando. Toca para oírla.' : es === 'elegida' ? 'Elegida.' : es === 'lista' ? 'Descargada.' : 'Sin descargar. Toca para oírla.');
    }
    for (const [modeloId, b] of descargas) {
      const lista = voces.completos.has(modeloId);
      const bajando = voces.enDescarga.has(modeloId);
      if (lista && !b.hidden) {
        // La descarga ha terminado: el botón desaparece y el lector de pantalla pasa a la voz.
        const conFoco = document.activeElement === b;
        b.hidden = true;
        if (conFoco) { const e = vozElegida(); enfocar(botones.get(e && e.modelo === modeloId ? e.id : vocesDe(modeloId)[0].id)); }
      } else if (!lista) {
        b.hidden = false;
        const es = bajando ? 'descargando' : 'falta';
        if (b.dataset.estado !== es) b.dataset.estado = es;
        renombrar(b, (bajando ? 'Cancelar la descarga de ' : 'Descargar ') + nombreDeModelo(modeloId));
        detallar(b, bajando ? `${voces.enDescarga.get(modeloId)} por ciento.` : megas(voces.modelos[modeloId].bytes) + '.');
        const fondo = bajando ? voces.enDescarga.get(modeloId) + '%' : '';
        if (b.style.getPropertyValue('--avance') !== fondo) { if (fondo) b.style.setProperty('--avance', fondo); else b.style.removeProperty('--avance'); }
      }
    }
    const bajando = [...voces.enDescarga.entries()][0];
    ponerTexto(descarga, bajando ? `Descargando ${nombreDeModelo(bajando[0])}: ${bajando[1]} por ciento.` : '');
    const descargados = Object.keys(voces.modelos).filter((id) => voces.completos.has(id));
    bEspacio.hidden = !descargados.length;
    if (descargados.length) detallar(bEspacio, `Ocupan ${megas(descargados.reduce((s, id) => s + voces.modelos[id].bytes, 0))}.`);
  };
  pintar();
  voces.oyentes.add(pintar);
  // Si empieza la lectura (barra de abajo o cascos), la muestra se calla.
  const quitar = lector.escuchar(() => { if (lector.suena() || lector.preparando) callarMuestras(); });
  const elegida = vozElegida();
  return {
    titulo: 'Voces',
    foco: vozLista() && elegida ? botones.get(elegida.id) : estado,
    alSalir: () => { voces.oyentes.delete(pintar); quitar(); callarMuestras(); },
  };
}

// Lista de voces descargadas, para borrar las que no se usen.
export async function pantallaEspacioVoces(caja) {
  try { await cargarVoces(); } catch (e) { /* se trata abajo */ }
  const descargados = voces.modelos ? Object.keys(voces.modelos).filter((id) => voces.completos.has(id)) : [];
  const total = descargados.reduce((s, id) => s + voces.modelos[id].bytes, 0);
  const p = parrafo(descargados.length
    ? `Las voces descargadas ocupan ${megas(total)}. Una voz borrada se puede volver a descargar cuando quieras.`
    : 'No hay ninguna voz descargada.', 'estado', 've-estado');
  p.tabIndex = -1;
  caja.append(p);
  const elegida = vozElegida();
  for (const id of descargados) {
    const enUso = !!(elegida && elegida.modelo === id);
    caja.append(boton('Borrar ' + textoDeBorrar(id), () => ir('/voces/borrar/' + id), { clase: 'fila', id: 'v-borrar-' + id, detalle: megas(voces.modelos[id].bytes) + (enUso ? '. Es la que tienes elegida.' : '.') }));
  }
  caja.append(boton('Volver a las voces', () => volver(), { id: 've-volver', clase: 'discreto' }));
  return { titulo: 'Borrar voces', foco: p };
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
