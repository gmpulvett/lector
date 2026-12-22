// Prueba de aguante de horas: lectura larga con la página oculta (como con la pantalla apagada), midiendo
// cada medio minuto que la lectura sigue, que no hay cortes y que la memoria no crece; después una pausa
// larga, también oculta, y la vuelta desde los cascos.
// Uso: node pruebas/app-aguante.mjs [aparato] [minutos de lectura] [minutos de pausa] [velocidad] [voz]
// Debe ejecutarse sola (mide la memoria del navegador). Hace falta el servidor: node pruebas/servidor.mjs 8765 .
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { abrir, bien, seccion, fin, espera } from './util.mjs';

const aparato = process.argv[2] || 'iphone';
const minutosLectura = Number(process.argv[3] || 30);
const minutosPausa = Number(process.argv[4] || 6);
const velocidad = Number(process.argv[5] || 2);
const voz = process.argv[6] || 'pi-claude';
const TMP = '/tmp/claude-0/s/111385433838/scratchpad/aguante';
mkdirSync(TMP, { recursive: true });

// Un libro de 150 capítulos hecho repitiendo el cuento de prueba (más de un millón de letras).
const cuento = JSON.parse(readFileSync(new URL('./libros/libro.json', import.meta.url), 'utf8'));
const lineas = ['La biblioteca interminable', ''];
for (let c = 1; c <= 150; c++) {
  lineas.push(`Capítulo ${c}`, '');
  for (let k = 0; k < 2; k++) for (const cap of cuento.capitulos) for (const p of cap.parrafos) lineas.push(p, '');
}
const grande = TMP + '/La biblioteca interminable.txt';
writeFileSync(grande, lineas.join('\n'), 'utf8');

const marca = 'aguante-' + Date.now();
const t = await abrir({
  aparato,
  args: ['--enable-precise-memory-info', '--js-flags=--expose-gc', `--lector-marca=${marca}`],
  antes: (contexto) => contexto.addInitScript(() => {
    // Página «oculta»: temporizadores frenados a un segundo y sin repintado.
    let oculta = false;
    const st = window.setTimeout.bind(window);
    const si = window.setInterval.bind(window);
    const raf = window.requestAnimationFrame.bind(window);
    Object.defineProperty(document, 'hidden', { get: () => oculta, configurable: true });
    Object.defineProperty(document, 'visibilityState', { get: () => (oculta ? 'hidden' : 'visible'), configurable: true });
    window.setTimeout = (f, ms, ...a) => st(f, oculta ? Math.max(1000, ms || 0) : ms, ...a);
    window.setInterval = (f, ms, ...a) => si(f, oculta ? Math.max(1000, ms || 0) : ms, ...a);
    window.requestAnimationFrame = (f) => (oculta ? 0 : raf(f));
    window.__ocultar = (v) => { oculta = v; document.dispatchEvent(new Event('visibilitychange')); };
    // Cuenta de los enlaces internos de sonido que siguen vivos (si creciera sin parar, habría una fuga).
    window.__enlaces = { vivos: new Set(), creados: 0 };
    const crear = URL.createObjectURL.bind(URL);
    const soltar = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (x) => { const u = crear(x); window.__enlaces.vivos.add(u); window.__enlaces.creados++; return u; };
    URL.revokeObjectURL = (u) => { window.__enlaces.vivos.delete(u); return soltar(u); };
  }),
});
const { p } = t;
const L = (f, a) => p.evaluate(f, a);

// Memoria de todo el navegador de la prueba (página, motor de voz y sonido), en megas.
function memoriaDelNavegador() {
  try {
    const raiz = execSync(`pgrep -f -- "--lector-marca=${marca}" | head -1`, { encoding: 'utf8' }).trim();
    if (!raiz) return 0;
    const todos = execSync('ps -eo pid=,ppid=,rss=', { encoding: 'utf8' }).trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number));
    const hijos = new Map();
    for (const [pid, ppid, rss] of todos) { if (!hijos.has(ppid)) hijos.set(ppid, []); hijos.get(ppid).push([pid, rss]); }
    const rssDe = new Map(todos.map(([pid, , rss]) => [pid, rss]));
    let total = 0;
    const cola = [Number(raiz)];
    const vistos = new Set();
    while (cola.length) {
      const x = cola.pop();
      if (vistos.has(x)) continue;
      vistos.add(x);
      total += rssDe.get(x) || 0;
      for (const [h] of hijos.get(x) || []) cola.push(h);
    }
    return Math.round(total / 1024);
  } catch (e) { return 0; }
}

const muestra = () => L(() => {
  const l = window.__lector.lector;
  const r = l.reproductor;
  const x = r.datos;
  const a = document.getElementById('audio');
  if (window.gc) window.gc();
  let hechos = 0;
  let delante = 0;
  r.bloques.forEach((b, i) => { if (b.estado === 2) { hechos++; if (i > r.actual) delante += b.dur; } });
  return {
    modo: l.modo(), unidad: l.unidad, capitulo: l.plan ? l.capituloActual() : -1, oidos: x.bloquesOidos, huecos: x.huecos,
    huecoMaximo: Math.round(x.huecoMaximo), esperas: x.esperas, esperaTotal: Math.round(x.esperaTotal),
    monton: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : 0,
    enlaces: window.__enlaces.vivos.size, creados: window.__enlaces.creados, hechos, delante: Math.round(delante),
    motor: !!l.motor.canal, suena: !a.paused, clase: r.clase, t: a.currentTime,
    registro: JSON.parse(localStorage.getItem('lector-informe-v1') || '[]').length,
  };
});

seccion(`Preparación (${aparato}, voz ${voz}, velocidad ${velocidad})`);
await t.ir();
await t.conVoz(voz);
await t.elegir(grande);
bien(await t.hasta(() => window.__lector.importador.resultados.length === 1 && !window.__lector.importador.activo, null, 60000), 'se añade el libro grande');
await t.hastaRuta('/anadir');
await espera(300);
await p.locator('#an-resultados button').first().click();
bien(await t.hasta(() => !!document.getElementById('l-pausa'), null, 30000), 'se abre');
await L((v) => window.__lector.lector.ponerVelocidad(v), velocidad);
await t.tocar('#l-pausa');
bien(await t.hastaModo('leyendo', 60000), 'empieza a leer');
await L(() => window.__ocultar(true));

seccion(`Lectura con la página oculta, ${minutosLectura} minutos`);
const serie = [];
const inicio = Date.now();
let anterior = await muestra();
let paradas = 0;
while (Date.now() - inicio < minutosLectura * 60000) {
  await espera(30000);
  const m = await muestra();
  m.min = (Date.now() - inicio) / 60000;
  m.rss = memoriaDelNavegador();
  serie.push(m);
  // «Parada»: medio minuto entero sin avanzar ni una frase.
  if (m.unidad === anterior.unidad && m.oidos === anterior.oidos) paradas++;
  anterior = m;
  console.log(`  ${m.min.toFixed(1).padStart(5)} min  ${m.modo.padEnd(9)} frase ${String(m.unidad).padStart(6)}  cap. ${String(m.capitulo + 1).padStart(3)}  trozos ${String(m.oidos).padStart(4)}  huecos ${m.huecos}  esperas ${m.esperas}  preparado ${String(m.delante).padStart(3)} s  enlaces ${String(m.enlaces).padStart(2)}  página ${String(m.monton).padStart(3)} MB  navegador ${m.rss} MB  registro ${m.registro}`);
}
const ultima = serie[serie.length - 1];
const primera = serie[0];
bien(ultima.modo === 'leyendo' || ultima.modo === 'esperando', `al cabo de ${minutosLectura} minutos sigue leyendo`);
bien(paradas === 0, `ni un solo medio minuto sin avanzar (${paradas} parados)`);
bien(ultima.oidos - primera.oidos >= serie.length - 2, `ha ido pasando de un trozo a otro todo el rato (${ultima.oidos} trozos, hasta la frase ${ultima.unidad}, capítulo ${ultima.capitulo + 1})`);
// Las voces Supertonic van más lentas que el tiempo real en la máquina de pruebas: ahí las esperas son de esperar
// y solo se anotan; lo que se comprueba con ellas es que, aun con esperas, la lectura nunca se queda parada.
const lenta = voz.startsWith('st-');
const cortes = `huecos de más de 1,2 s: ${ultima.huecos}; el mayor: ${ultima.huecoMaximo} ms; esperas por falta de voz: ${ultima.esperas}, ${(ultima.esperaTotal / 1000).toFixed(1)} s`;
if (lenta) console.log(`  nota   voz lenta en esta máquina (${cortes})`);
else bien(ultima.huecos === 0, `sin cortes entre trozos (${cortes})`);
const maxEnlaces = Math.max(...serie.map((m) => m.enlaces));
bien(maxEnlaces <= 16, `el sonido ya oído se va soltando: nunca más de ${maxEnlaces} trozos en memoria (se han creado ${ultima.creados})`);
const tercio = Math.max(1, Math.floor(serie.length / 3));
const media = (lista, campo) => lista.reduce((s, m) => s + m[campo], 0) / lista.length;
const montonAntes = media(serie.slice(0, tercio), 'monton');
const montonDespues = media(serie.slice(-tercio), 'monton');
bien(montonDespues - montonAntes < 15, `la memoria de la página no crece (primer tercio ${montonAntes.toFixed(0)} MB, último tercio ${montonDespues.toFixed(0)} MB)`);
const rssAntes = media(serie.slice(0, tercio), 'rss');
const rssDespues = media(serie.slice(-tercio), 'rss');
bien(rssDespues - rssAntes < 120, `la memoria de todo el navegador tampoco (primer tercio ${rssAntes.toFixed(0)} MB, último tercio ${rssDespues.toFixed(0)} MB)`);
bien(ultima.registro <= 450, `el registro interno no pasa de su tope (${ultima.registro} líneas)`);

seccion(`Pausa con la página oculta, ${minutosPausa} minutos`);
await t.accion('pause');
bien(await t.hastaModo('pausado', 5000), 'pausa desde los cascos');
const inicioPausa = Date.now();
const uPausa = (await muestra()).unidad;
let vivaSiempre = true;
let motorSoltado = false;
let tAnterior = -1;
let relojAnda = true;
const seriePausa = [];
while (Date.now() - inicioPausa < minutosPausa * 60000) {
  await espera(30000);
  const m = await muestra();
  m.rss = memoriaDelNavegador();
  seriePausa.push(m);
  if (m.modo !== 'pausado' || !m.suena || m.clase !== 'silencio') vivaSiempre = false;
  if (m.t === tAnterior) relojAnda = false;   // el sonido de fondo dura 20 s y se repite: su reloj tiene que moverse
  tAnterior = m.t;
  if (!m.motor) motorSoltado = true;
  console.log(`  ${((Date.now() - inicioPausa) / 60000).toFixed(1).padStart(5)} min  ${m.modo.padEnd(9)} fondo ${m.suena ? 'sonando' : 'PARADO'}  motor ${m.motor ? 'cargado' : 'soltado'}  navegador ${m.rss} MB`);
}
bien(vivaSiempre && relojAnda, `la pausa sigue viva todo el rato: en pausa, con el sonido de fondo andando`);
bien(motorSoltado, 'el motor de voz se suelta durante la pausa');
if (seriePausa.length > 3) bien(seriePausa[seriePausa.length - 1].rss < ultima.rss, `con lo que el navegador ocupa menos que leyendo (${seriePausa[seriePausa.length - 1].rss} MB frente a ${ultima.rss} MB)`);
const caducidad = await L(() => { const r = window.__lector.lector.reproductor; return { hasta: r.pausaHasta, reloj: r.temporizadorPausa }; });
bien(caducidad.hasta === Infinity && caducidad.reloj === null, 'y no hay nada programado que la vaya a cortar');
const t0 = Date.now();
await t.accion('play');
bien(await t.hastaModo('leyendo', 30000), `«reproducir» en los cascos vuelve a leer en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
const trasVolver = await muestra();
bien(Math.abs(trasVolver.unidad - uPausa) <= 1, 'en la misma frase en la que se quedó');
await espera(60000);
const final = await muestra();
bien((final.modo === 'leyendo' || final.modo === 'esperando') && final.unidad > trasVolver.unidad && final.motor, `y un minuto después sigue leyendo, con el motor cargado otra vez (frase ${final.unidad})`);
if (!lenta) bien(final.huecos === ultima.huecos, 'sin cortes a la vuelta');

const informe = await L(() => window.__lector.construirInforme());
writeFileSync(TMP + '/informe.txt', informe);
bien(!/ error: /.test(informe), 'el informe no recoge ningún error');
bien(t.errores.length === 0, t.errores.length ? 'errores:\n      ' + t.errores.join('\n      ') : 'ningún error en la consola');
await t.cerrar();
fin();
