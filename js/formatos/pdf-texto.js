// Convierte las líneas sueltas de las páginas de un PDF en párrafos y títulos.
// No depende del navegador: recibe lo que ya han sacado pdf.js (texto) o el reconocedor (páginas escaneadas).
//
// Página: { ancho, alto, ocr, lineas: [{ t, x, y, tam, fin, par }] }
//   x: borde izquierdo; fin: borde derecho; y: línea base, medida desde arriba; tam: cuerpo de la letra;
//   par: el reconocedor dice que aquí empieza un párrafo.
import { esTituloPorTexto } from './comun.js';

const FINAL_DE_FRASE = /[.!?…:»"”’)\]]$/;
const SOLO_PAGINA = /^(?:[-–—·•\s]*(?:p[aá]g(?:ina)?\.?\s*)?\d{1,4}(?:\s*(?:\/|de)\s*\d{1,4})?[-–—·•\s]*|[ivxlc]{1,7})$/i;

function mediana(v) {
  if (!v.length) return 0;
  const o = v.slice().sort((a, b) => a - b);
  return o[Math.floor(o.length / 2)];
}
function percentil(v, p) {
  if (!v.length) return 0;
  const o = v.slice().sort((a, b) => a - b);
  return o[Math.min(o.length - 1, Math.max(0, Math.floor(o.length * p)))];
}
const firma = (t) => t.toLowerCase().replace(/\d+/g, '#').replace(/[^\p{L}#]+/gu, ' ').trim();
const igualable = (t) => t.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '');

// Cuerpo de letra del texto corriente: el que más letras suma.
function cuerpoCorriente(paginas) {
  const suma = new Map();
  for (const p of paginas) for (const l of p.lineas) {
    const k = Math.round(l.tam * 2) / 2;
    suma.set(k, (suma.get(k) || 0) + l.t.length);
  }
  let mejor = 0;
  let mas = -1;
  for (const [k, n] of suma) if (n > mas) { mas = n; mejor = k; }
  return mejor || 10;
}

// Quita cabeceras, pies y números de página: lo que se repite arriba o abajo en varias páginas.
function sinCabeceras(paginas) {
  const veces = new Map();
  const candidatas = paginas.map((p) => {
    const arriba = [];
    const abajo = [];
    const orden = p.lineas.map((l, i) => i).sort((a, b) => p.lineas[a].y - p.lineas[b].y);
    for (const i of orden.slice(0, 2)) if (p.lineas[i].y <= p.alto * 0.11) arriba.push(i);
    for (const i of orden.slice(-2)) if (p.lineas[i].y >= p.alto * 0.89) abajo.push(i);
    for (const i of arriba) { const f = 'a|' + firma(p.lineas[i].t); veces.set(f, (veces.get(f) || 0) + 1); }
    for (const i of abajo) { const f = 'b|' + firma(p.lineas[i].t); veces.set(f, (veces.get(f) || 0) + 1); }
    return { arriba, abajo };
  });
  const minimo = paginas.length < 8 ? 2 : 3;
  return paginas.map((p, k) => {
    const fuera = new Set();
    for (const [zona, lista] of [['a', candidatas[k].arriba], ['b', candidatas[k].abajo]]) {
      for (const i of lista) {
        const t = p.lineas[i].t.trim();
        if (SOLO_PAGINA.test(t)) { fuera.add(i); continue; }
        const f = firma(t);
        if (f && t.length <= 90 && (veces.get(zona + '|' + f) || 0) >= minimo) fuera.add(i);
      }
    }
    return Object.assign({}, p, { lineas: p.lineas.filter((l, i) => !fuera.has(i)) });
  });
}

// Notas al pie: tramo final de la página en letra más pequeña que empieza con una llamada (1, *, †).
function sinNotas(pagina, cuerpo) {
  const ls = pagina.lineas;
  let corte = ls.length;
  for (let i = ls.length - 1; i >= 0; i--) {
    if (ls[i].tam <= cuerpo * 0.9 && ls[i].y >= pagina.alto * 0.45) corte = i; else break;
  }
  if (corte >= ls.length) return pagina;
  if (!/^(?:\d{1,3}|\*+|†|‡)[\s.)\]]/.test(ls[corte].t.trim())) return pagina;
  return Object.assign({}, pagina, { lineas: ls.slice(0, corte) });
}

function unir(a, b) {
  if (/[\p{L}]-$/u.test(a) && /^\p{Ll}/u.test(b)) return a.slice(0, -1) + b;
  return a + ' ' + b;
}

// paginas: todas las del PDF, en orden. inicios: números de página (desde 0) donde el índice del PDF dice que empieza un capítulo.
// Devuelve bloques { t, n, pagina }.
export function montarPaginas(paginas, { inicios = [] } = {}) {
  const cuerpo = cuerpoCorriente(paginas);
  const limpias = sinCabeceras(paginas).map((p) => sinNotas(p, cuerpo));
  const empieza = new Set(inicios);
  const bloques = [];
  let abierto = null;       // párrafo que puede seguir en la página siguiente
  let ultimaLinea = null;

  limpias.forEach((p, numero) => {
    const umbralTitulo = p.ocr ? 1.25 : 1.15;
    const normales = p.lineas.filter((l) => l.tam < cuerpo * umbralTitulo && l.tam > cuerpo * 0.8 && l.t.trim().length > 3);
    const izq = normales.length ? percentil(normales.map((l) => l.x), 0.1) : 0;
    const der = normales.length ? percentil(normales.map((l) => l.fin), 0.9) : p.ancho;
    const saltos = [];
    for (let i = 1; i < normales.length; i++) {
      const d = normales[i].y - normales[i - 1].y;
      if (d > normales[i].tam * 0.6 && d < normales[i].tam * 3) saltos.push(d);
    }
    const interlineado = mediana(saltos) || cuerpo * 1.3;

    let actual = null;      // bloque en curso dentro de la página
    let anterior = null;    // línea anterior de esta página
    const cerrar = () => { if (actual) { bloques.push(actual); actual = null; } };

    p.lineas.forEach((l, k) => {
      const t = l.t.replace(/\s+/g, ' ').trim();
      if (!t) return;
      const titulo = l.tam >= cuerpo * umbralTitulo && t.length <= 150;
      if (titulo) {
        // Dos líneas de título seguidas y del mismo cuerpo son un solo título.
        if (actual && actual.n > 0 && Math.abs(actual.tam - l.tam) <= l.tam * 0.06 && anterior && l.y - anterior.y < l.tam * 2.4 && l.y > anterior.y) {
          actual.t = unir(actual.t, t);
        } else {
          cerrar();
          if (abierto) abierto = null;
          const razon = l.tam / cuerpo;
          actual = { t, n: razon >= 1.6 ? 1 : razon >= 1.3 ? 2 : 3, pagina: numero, tam: l.tam };
        }
        anterior = l; ultimaLinea = l;
        return;
      }

      let nuevo = false;
      if (!actual || actual.n > 0) nuevo = true;
      else if (anterior) {
        const salto = l.y - anterior.y;
        const sangria = l.x > izq + l.tam * 0.9 && anterior.x <= izq + l.tam * 0.6;
        const corta = anterior.fin < der - l.tam * 3 && FINAL_DE_FRASE.test(anterior.t.trim());
        const otraColumna = salto < -l.tam * 0.5;
        if (l.par) nuevo = true;
        else if (salto > interlineado * 1.45) nuevo = true;
        else if (sangria && FINAL_DE_FRASE.test(anterior.t.trim())) nuevo = true;
        else if (corta) nuevo = true;
        else if (otraColumna && FINAL_DE_FRASE.test(anterior.t.trim())) nuevo = true;
        else if (esTituloPorTexto(anterior.t.trim()) || esTituloPorTexto(t)) nuevo = true;
      }

      // Primera línea de texto de la página: ¿sigue el párrafo que quedó abierto en la anterior?
      if (nuevo && !actual && abierto && !empieza.has(numero) && ultimaLinea) {
        const anteriorTexto = ultimaLinea.t.trim();
        const sigue = !FINAL_DE_FRASE.test(anteriorTexto) || /^\p{Ll}/u.test(t);
        if (sigue && !esTituloPorTexto(t) && !esTituloPorTexto(anteriorTexto)) {
          abierto.t = unir(abierto.t, t);
          actual = abierto;
          bloques.pop();          // vuelve a estar en curso
          abierto = null;
          anterior = l; ultimaLinea = l;
          return;
        }
      }

      if (nuevo) { cerrar(); abierto = null; actual = { t, n: 0, pagina: numero }; }
      else actual.t = unir(actual.t, t);
      anterior = l; ultimaLinea = l;
    });

    if (actual) {
      bloques.push(actual);
      abierto = actual.n === 0 ? actual : null;
      actual = null;
    }
  });
  for (const b of bloques) delete b.tam;
  return bloques;
}

// Capítulos según el índice del propio PDF. esquema: [{ titulo, pagina }] en orden.
// Devuelve null si el índice no sirve (menos de dos entradas útiles).
export function capitulosPorEsquema(bloques, esquema) {
  const cortes = [];
  const usados = new Set();
  for (const e of esquema) {
    let pos = bloques.findIndex((b) => b.pagina >= e.pagina);
    if (pos < 0) continue;
    // Mejor el párrafo de esa página que dice lo mismo que el índice.
    const meta = igualable(e.titulo);
    for (let i = pos; i < bloques.length && bloques[i].pagina === e.pagina; i++) {
      const a = igualable(bloques[i].t);
      if (meta && a && (a === meta || (a.length > 4 && meta.includes(a)) || (meta.length > 4 && a.startsWith(meta)))) { pos = i; break; }
    }
    if (usados.has(pos)) continue;
    usados.add(pos);
    cortes.push({ pos, titulo: e.titulo.replace(/\s+/g, ' ').trim() });
  }
  cortes.sort((a, b) => a.pos - b.pos);
  if (cortes.length < 2) return null;
  const capitulos = [];
  if (cortes[0].pos > 0) capitulos.push({ titulo: 'Inicio', parrafos: bloques.slice(0, cortes[0].pos).map((b) => b.t) });
  cortes.forEach((c, i) => {
    const hasta = i + 1 < cortes.length ? cortes[i + 1].pos : bloques.length;
    const trozo = bloques.slice(c.pos, hasta);
    const meta = igualable(c.titulo);
    // El título repetido al empezar el capítulo no se lee dos veces.
    for (let v = 0; v < 2 && trozo.length; v++) {
      const a = igualable(trozo[0].t);
      if (a && meta && trozo[0].t.length <= 160 && (a === meta || meta.includes(a) || a.includes(meta))) trozo.shift(); else break;
    }
    if (trozo.length) capitulos.push({ titulo: c.titulo, parrafos: trozo.map((b) => b.t) });
  });
  return capitulos.length >= 2 ? capitulos : null;
}

// ¿Tiene texto la página, o es una imagen (escaneada)?
export function paginaConTexto(lineas) {
  let letras = 0;
  for (const l of lineas) letras += l.t.replace(/[^\p{L}\p{N}]/gu, '').length;
  return letras >= 25;
}
