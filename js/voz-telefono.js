// Lectura con las voces que trae el propio teléfono (las que el navegador deja usar).
// No se descargan, pero el sistema puede cortarlas con la pantalla bloqueada:
// justo eso es lo que esta prueba quiere averiguar.

import { anotar, vigilarParadas } from './informe.js';

export function vocesDelTelefono() {
  return new Promise((ok) => {
    if (!('speechSynthesis' in window)) { ok([]); return; }
    const leer = () => speechSynthesis.getVoices().filter((v) => /^es([-_]|$)/i.test(v.lang || ''));
    const ya = leer();
    if (ya.length) { ok(ya); return; }
    let hecho = false;
    const fin = () => { if (!hecho) { hecho = true; ok(leer()); } };
    try { speechSynthesis.addEventListener('voiceschanged', fin, { once: true }); } catch (e) { /* nada */ }
    setTimeout(fin, 1500);
  });
}

const PAISES = { ES: 'España', MX: 'México', AR: 'Argentina', CO: 'Colombia', CL: 'Chile', US: 'Estados Unidos', VE: 'Venezuela', PE: 'Perú', 419: 'Latinoamérica' };

export function describirVoz(v) {
  const m = /^es[-_]([A-Za-z0-9]+)/.exec(v.lang || '');
  const pais = m ? (PAISES[m[1].toUpperCase()] || m[1]) : '';
  const nombre = String(v.name || 'Voz');
  return nombre + (pais && !nombre.includes(pais) ? ', ' + pais : '');
}

export class LectorTelefono {
  constructor({ alCambiar = () => {}, alTerminar = () => {}, mantenerVivo = () => {}, soltar = () => {} }) {
    this.alCambiar = alCambiar;
    this.alTerminar = alTerminar;
    this.mantenerVivo = mantenerVivo;
    this.soltar = soltar;
    this.modo = 'parado';
    this.plan = null;
    this.voz = null;
    this.i = 0;
    this.velocidad = 1;
    this.generacion = 0;
    this.actual = null;
    this.dichas = 0;
    this.dichasOculta = 0;
  }

  estado() {
    const u = this.plan && this.plan.unidades[this.i];
    return { modo: this.modo, parte: u ? u.parte : 0, partes: this.plan ? this.plan.partes : 0, velocidad: this.velocidad, etiqueta: this.voz ? describirVoz(this.voz) : '' };
  }

  activo() { return this.modo !== 'parado' && this.modo !== 'fin'; }

  avisar() {
    vigilarParadas(this.modo === 'leyendo' || this.modo === 'pausado');
    this.alCambiar(this.estado());
  }

  empezar({ plan, voz, desdeParte = 0 }) {
    this.generacion++;
    try { speechSynthesis.cancel(); } catch (e) { /* nada */ }
    this.plan = plan;
    this.voz = voz;
    this.i = Math.max(0, plan.unidades.findIndex((u) => u.parte === desdeParte));
    this.dichas = 0;
    this.dichasOculta = 0;
    this.modo = 'leyendo';
    this.mantenerVivo();
    anotar('telefono', `empieza «${voz.name}» (${voz.lang}${voz.localService ? ', local' : ', no local'})`);
    this.avisar();
    this.decir();
  }

  decir() {
    if (this.modo !== 'leyendo') return;
    if (this.i >= this.plan.unidades.length) { this.terminar(); return; }
    const g = this.generacion;
    const indice = this.i;
    const unidad = this.plan.unidades[indice];
    const u = new SpeechSynthesisUtterance(unidad.texto);
    u.voice = this.voz;
    u.lang = this.voz.lang;
    u.rate = this.velocidad;
    const oculta = document.hidden;
    u.onend = () => {
      if (g !== this.generacion || this.modo !== 'leyendo' || this.i !== indice) return;
      this.dichas++;
      if (oculta || document.hidden) this.dichasOculta++;
      this.i = indice + 1;
      if (this.plan.unidades[this.i] && this.plan.unidades[this.i].parte !== unidad.parte) this.avisar();
      setTimeout(() => { if (g === this.generacion) this.decir(); }, Math.round((unidad.pausa * 600) / this.velocidad));
    };
    u.onerror = (e) => {
      if (g !== this.generacion) return;
      if (e.error === 'interrupted' || e.error === 'canceled') return;
      anotar('telefono', `la voz del teléfono falla en la frase ${indice}: ${e.error || 'error'}`);
      this.detener('error');
    };
    this.actual = u; // se guarda para que el navegador no la descarte a medias
    try { speechSynthesis.speak(u); } catch (e) { anotar('telefono', 'no se pudo hablar: ' + e.message); this.detener('error'); }
  }

  pausar() {
    if (this.modo !== 'leyendo') return;
    this.modo = 'pausado';
    this.generacion++;
    try { speechSynthesis.cancel(); } catch (e) { /* nada */ }
    anotar('telefono', 'pausa');
    this.avisar();
  }

  continuar() {
    if (this.modo !== 'pausado') return;
    this.modo = 'leyendo';
    this.mantenerVivo();
    anotar('telefono', 'continuar');
    this.avisar();
    this.decir();
  }

  alternar() { if (this.modo === 'leyendo') this.pausar(); else if (this.modo === 'pausado') this.continuar(); }

  irAUnidad(i) {
    if (!this.activo()) return;
    this.i = Math.max(0, Math.min(this.plan.unidades.length - 1, i));
    this.generacion++;
    try { speechSynthesis.cancel(); } catch (e) { /* nada */ }
    this.avisar();
    const g = this.generacion;
    if (this.modo === 'leyendo') setTimeout(() => { if (g === this.generacion) this.decir(); }, 120);
  }

  // Sin audio propio no hay segundos exactos: quince segundos son unas dos frases.
  saltar(segundos) { this.irAUnidad(this.i + (segundos > 0 ? 2 : -2)); }

  irAParte(delta) {
    if (!this.activo()) return;
    const parte = this.plan.unidades[this.i].parte;
    const inicio = this.plan.unidades.findIndex((u) => u.parte === parte);
    let destino = parte + delta;
    if (delta < 0 && this.i > inicio + 1) destino = parte;
    destino = Math.max(0, Math.min(this.plan.partes - 1, destino));
    this.irAUnidad(this.plan.unidades.findIndex((u) => u.parte === destino));
  }

  ponerVelocidad(v) {
    this.velocidad = v;
    if (this.modo === 'leyendo') this.irAUnidad(this.i);
    else this.avisar();
  }

  terminar() {
    anotar('telefono', 'fin del texto');
    this.detener('fin');
    this.alTerminar();
  }

  detener(motivo = 'detenido') {
    if (this.modo === 'parado') return;
    this.generacion++;
    try { speechSynthesis.cancel(); } catch (e) { /* nada */ }
    if (this.voz) anotar('telefono', `${motivo}. Frases dichas: ${this.dichas}; de ellas, con la página oculta: ${this.dichasOculta}`);
    this.modo = motivo === 'fin' ? 'fin' : 'parado';
    this.voz = null;
    this.soltar();
    this.avisar();
  }
}
