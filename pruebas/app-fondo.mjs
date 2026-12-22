// Prueba de aguante: un libro grande (más de un millón de letras), lectura larga con la página oculta
// (temporizadores frenados y sin repintado, como hace el teléfono con la pantalla apagada), botones de
// los cascos en ese estado y reconocimiento de un PDF escaneado sin pantalla.
// Uso: node pruebas/app-fondo.mjs [aparato] [segundos de lectura oculta] [segundos de pausa oculta]
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { abrir, bien, seccion, fin, espera } from './util.mjs';

const aparato = process.argv[2] || 'pixel';
const segundos = Number(process.argv[3] || 100);
const pausaLarga = Number(process.argv[4] || 150);
const TMP = '/tmp/claude-0/s/111385433838/scratchpad/fondo';
mkdirSync(TMP, { recursive: true });

// Un libro de 150 capítulos hecho repitiendo el cuento de prueba.
const cuento = JSON.parse(readFileSync(new URL('./libros/libro.json', import.meta.url), 'utf8'));
const lineas = ['La biblioteca interminable', ''];
let letras = 0;
for (let c = 1; c <= 150; c++) {
  lineas.push(`Capítulo ${c}`, '');
  for (let k = 0; k < 2; k++) for (const cap of cuento.capitulos) for (const p of cap.parrafos) { lineas.push(p, ''); letras += p.length; }
}
const grande = TMP + '/La biblioteca interminable.txt';
writeFileSync(grande, lineas.join('\n'), 'utf8');

const t = await abrir({
  aparato,
  antes: (contexto) => contexto.addInitScript(() => {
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
  }),
});
const { p } = t;
const L = (f, a) => p.evaluate(f, a);

seccion(`Libro grande (${Math.round(letras / 1000)} mil letras, 150 capítulos)`);
await t.ir();
await t.conVoz('pi-claude');
let t0 = Date.now();
await t.elegir(grande);
bien(await t.hasta(() => window.__lector.importador.resultados.length === 1 && !window.__lector.importador.activo, null, 60000), `se añade (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
const r = await L(() => window.__lector.importador.resultados[0]);
bien(r.bien && r.capitulos === 151 && r.letras > 1000000, `con sus 150 capítulos y la portada (${r.capitulos}) y ${r.letras} letras`);
await t.hastaRuta('/anadir');
await espera(300);
t0 = Date.now();
await p.locator('#an-resultados button').first().click();
bien(await t.hasta(() => !!document.getElementById('l-pausa'), null, 30000), `se abre (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
const id = await L(() => window.__lector.lector.libro.id);
const plan = await L(() => ({ unidades: window.__lector.lector.plan.unidades.length, bloques: window.__lector.lector.plan.bloques.length }));
bien(plan.unidades > 10000, `${plan.unidades} frases en ${plan.bloques} bloques`);
bien(/Quedan \d+ horas/.test(await t.texto('#l-estado')), `calcula lo que dura: «${await t.texto('#l-estado')}»`);
t0 = Date.now();
await t.tocar('#l-capitulos');
await t.hastaRuta(`/libro/${id}/capitulos`);
bien((await p.locator('#pantalla .lista button').count()) === 151, `la lista de capítulos se abre (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
await t.tocar('#cap-100');
await t.hastaRuta('/libro/' + id);
bien(await t.hastaModo('leyendo', 40000), 'se salta al capítulo 100 y lee');
bien((await t.estado()).capitulo === 100, 'está en el capítulo 100');
await espera(1200);
await t.tocar('#l-pausa');
await t.hastaModo('pausado');
await t.tocar('#l-buscar');
await t.hastaRuta(`/libro/${id}/buscar`);
await p.fill('#bus-texto', 'merluza');
t0 = Date.now();
await t.tocar('#bus-buscar');
await t.hasta(() => !!document.getElementById('bus-cuenta') && /resultados/.test(document.getElementById('bus-cuenta').textContent));
const ms = Date.now() - t0;
bien(ms < 3000 && /300 resultados/.test(await t.texto('#bus-cuenta')), `buscar en todo el libro tarda ${ms} ms: «${await t.texto('#bus-cuenta')}»`);
bien(/primeros 200/.test(await t.texto('#bus-nota')), 'con muchos resultados se muestran los primeros y se dice');
await t.tocar('#b-volver');
await t.hastaRuta('/libro/' + id);

seccion(`Lectura con la página oculta, ${segundos} segundos`);
// Cerca del final del capítulo, para que el cambio de capítulo ocurra con la página oculta.
await L(() => { const l = window.__lector.lector; l.irA(l.primeraUnidadDe(101) - 6); });
await t.tocar('#l-pausa');
await t.hastaModo('leyendo', 30000);
await L(() => window.__ocultar(true));
const antes = await L(() => ({ u: window.__lector.lector.unidad, oidos: window.__lector.lector.reproductor.datos.bloquesOidos, c: window.__lector.lector.capituloActual() }));
await espera(segundos * 1000);
let d = await L(() => { const l = window.__lector.lector; const x = l.reproductor.datos; return { u: l.unidad, c: l.capituloActual(), modo: l.modo(), oidos: x.bloquesOidos, huecos: x.huecos, huecoMaximo: Math.round(x.huecoMaximo), esperas: x.esperas, esperaTotal: Math.round(x.esperaTotal), ocultaSeg: Math.round(x.oculta.seg), ocultaMs: Math.round(x.oculta.ms) }; });
bien(d.modo === 'leyendo', 'sigue leyendo');
bien(d.oidos - antes.oidos >= Math.floor(segundos / 25), `va pasando de un trozo al siguiente (${d.oidos - antes.oidos} trozos oídos, de la frase ${antes.u} a la ${d.u})`);
bien(d.c === antes.c + 1, `pasa al capítulo siguiente sin ayuda (del ${antes.c + 1} al ${d.c + 1})`);
bien(d.huecos === 0 && d.esperas === 0, `sin cortes (huecos largos: ${d.huecos}; el mayor entre trozos: ${d.huecoMaximo} ms; esperas: ${d.esperas})`);
bien(d.ocultaSeg > 0 && d.ocultaSeg / (d.ocultaMs / 1000) > 1.5, `la voz se prepara por delante con holgura (${(d.ocultaSeg / (d.ocultaMs / 1000)).toFixed(1)} veces el tiempo real)`);
const guardado = await L(async (x) => { const m = await import('./js/libros.js'); return (await m.leerLibro(x)).pos; }, id);
bien(guardado.c === d.c, 'y la posición se va guardando');

seccion('Cascos con la página oculta');
await t.accion('pause');
bien(await t.hastaModo('pausado', 5000), 'pausa');
await espera(4000);
bien((await t.estado()).suena, 'en pausa sigue vivo el sonido de fondo');
await t.accion('play');
bien(await t.hastaModo('leyendo', 15000), 'continúa');
const u1 = (await t.estado()).unidad;
await t.accion('seekbackward');
await t.hastaModo('leyendo', 15000);
await espera(2500);
bien((await t.estado()).unidad <= u1, 'salto atrás');
await L(() => { window.__lector.ajustes.cascos = 'capitulos'; });
const c1 = (await t.estado()).capitulo;
await t.accion('nexttrack');
bien(await t.hasta((c) => window.__lector.lector.capituloActual() === c + 1, c1, 5000) && await t.hastaModo('leyendo', 20000), 'capítulo siguiente, y sigue leyendo');
await L(() => { window.__lector.ajustes.cascos = 'segundos'; });

seccion(`Pausa larga con la página oculta (${pausaLarga} segundos) y vuelta`);
await t.accion('pause');
await t.hastaModo('pausado', 5000);
const tPausa = Date.now();
bien(await t.hasta(() => !window.__lector.lector.motor.canal, null, 200000), `en pausa el motor de voz se suelta solo (a los ${Math.round((Date.now() - tPausa) / 1000)} s): es lo que más memoria ocupa`);
await espera(Math.max(0, pausaLarga * 1000 - (Date.now() - tPausa)));
d = await L(() => { const l = window.__lector.lector; const r = l.reproductor; const a = document.getElementById('audio'); return { modo: l.modo(), suena: !a.paused, clase: r.clase, hasta: r.pausaHasta, reloj: r.temporizadorPausa }; });
bien(d.modo === 'pausado' && d.suena && d.clase === 'silencio', `a los ${Math.round((Date.now() - tPausa) / 1000)} s sigue en pausa y con el sonido de fondo vivo`);
bien(d.hasta === Infinity && d.reloj === null, 'y nada la va a cortar: no hay hora de caducidad');
const tVuelta = Date.now();
await t.accion('play');
bien(await t.hastaModo('leyendo', 30000), `al pulsar reproducir en los cascos vuelve a leer (${((Date.now() - tVuelta) / 1000).toFixed(1)} s: suena lo que ya estaba preparado)`);
bien(await t.hasta(() => !!window.__lector.lector.motor.canal && !!window.__lector.lector.motor.info, null, 60000), 'y el motor se carga otra vez por detrás');
const oidosVuelta = await L(() => window.__lector.lector.reproductor.datos.bloquesOidos);
await espera(45000);
d = await L(() => { const l = window.__lector.lector; const x = l.reproductor.datos; return { modo: l.modo(), oidos: x.bloquesOidos, huecos: x.huecos, esperas: x.esperas }; });
bien(d.modo === 'leyendo' && d.oidos > oidosVuelta, 'la lectura sigue pasando de un trozo al siguiente');

seccion('Pausa con tiempo elegido en Ajustes');
await L(() => { const l = window.__lector.lector; l.ponerPausaViva(10); l.reproductor.pausar(); l.reproductor.armarPausa(400); });
bien(await t.hastaModo('dormido', 5000), 'pasado el tiempo elegido se suelta el sonido');
await espera(1500);
bien(await L(() => !window.__lector.lector.motor.canal), 'y también el motor de voz');
await L(() => window.__lector.lector.ponerPausaViva(0));
await t.accion('play');
bien(await t.hastaModo('leyendo', 30000), 'al pulsar reproducir en los cascos vuelve a leer');
await espera(6000);
d = await L(() => ({ modo: window.__lector.lector.modo(), motor: !!window.__lector.lector.motor.canal }));
bien(d.modo === 'leyendo' && d.motor, 'con el motor cargado otra vez');

seccion('Reconocer un PDF escaneado con la página oculta');
await t.accion('pause');
await t.hastaModo('pausado', 5000);
await t.elegir('libro-escaneado.pdf');
bien(await t.hasta(() => window.__lector.importador.resultados.length === 1 && !window.__lector.importador.activo, null, 120000), 'termina sin necesidad de pantalla');
const ocr = await L(() => window.__lector.importador.resultados[0]);
bien(ocr.bien, `y el libro queda añadido (${ocr.bien ? ocr.capitulos + ' capítulos' : ocr.mensaje})`);

seccion('Vuelta a la pantalla');
await L(() => window.__ocultar(false));
await espera(800);
bien(/de 151/.test(await t.texto('#l-estado').catch(() => '')) || (await t.estado()).ruta === '/anadir', 'la pantalla muestra el estado al día');
const informe = await L(() => window.__lector.construirInforme());
bien(/oculta voz|oculta audio|oculta boton/.test(informe), 'el registro distingue lo ocurrido con la página oculta');
bien(t.errores.length === 0, t.errores.length ? 'errores:\n      ' + t.errores.join('\n      ') : 'ningún error en la consola');
await t.cerrar();
fin();
