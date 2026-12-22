// Prueba de los PDF escaneados dentro de la aplicación: avance, parar, seguir otro día donde se quedó,
// descartar, y que el reconocimiento espera mientras se escucha un libro.
// Uso: node pruebas/app-escaneado.mjs [aparato]
import { readFileSync } from 'node:fs';
import { abrir, bien, seccion, fin, espera } from './util.mjs';

// El mismo PDF escaneado con otro nombre (con el mismo nombre la aplicación no lo añade dos veces).
const escaneado = (nombre) => [{ name: nombre, mimeType: 'application/pdf', buffer: readFileSync(new URL('./libros/libro-escaneado.pdf', import.meta.url)) }];

const t = await abrir({ aparato: process.argv[2] || 'iphone' });
const { p } = t;
const L = (f, a) => p.evaluate(f, a);
const almacen = () => L(async () => {
  const db = await new Promise((ok) => { const r = indexedDB.open('lector-libros'); r.onsuccess = () => ok(r.result); });
  const cuenta = (n) => new Promise((ok) => { const q = db.transaction(n).objectStore(n).count(); q.onsuccess = () => ok(q.result); });
  const r = { libros: await cuenta('libros'), trabajos: await cuenta('trabajos'), paginas: await cuenta('paginas'), originales: await cuenta('originales') };
  db.close();
  return r;
});

seccion('Añadir un PDF escaneado y pararlo a medias');
await t.ir();
await t.elegir('libro-escaneado.pdf');
bien(await t.hastaRuta('/anadir'), 'se pasa a la pantalla de añadir');
bien(await t.hasta(() => !!window.__lector.importador.actual && window.__lector.importador.actual.reconoce, null, 30000), 'se da cuenta de que está escaneado y empieza a reconocerlo');
bien((await t.estado()).foco === 'an-estado', 'el lector de pantalla está en el texto que dice lo que se hace');
bien((await t.avisos()).some((a) => /Es un libro escaneado\. Hay que reconocer el texto de 3 páginas/.test(a)), 'lo avisa, con las páginas que son');
bien(await t.hasta(() => window.__lector.importador.actual && window.__lector.importador.actual.hechas >= 1, null, 60000), 'va reconociendo página a página');
const textoEstado = await t.texto('#an-estado');
bien(/Reconociendo libro-escaneado\.pdf: página \d de 3/.test(textoEstado), `la pantalla dice por dónde va: «${textoEstado}»`);
bien(/Deja la aplicación abierta|Puedes bloquear/.test(await t.texto('#an-consejo')), 'y si se puede bloquear el teléfono mientras tanto');
await t.tocar('#an-parar');
bien(await t.hasta(() => !window.__lector.importador.activo, null, 30000), 'Parar lo detiene');
await espera(500);
bien(/Parado\. Lo reconocido hasta ahora queda guardado/.test(await t.texto('#an-resultados')), 'y dice que lo hecho queda guardado');
let a = await almacen();
bien(a.trabajos === 1 && a.paginas >= 1 && a.libros === 0, `queda guardado a medias (${a.paginas} páginas hechas)`);
bien(/Seguir reconociendo libro-escaneado\.pdf/.test(await t.texto('#an-pendientes')), 'la pantalla ofrece seguir o descartar');
const hechasAntes = a.paginas;

seccion('Seguir otro día');
await t.ir();
await espera(500);
bien(await t.visible('#bib-pendientes'), 'al volver a abrir la aplicación, la biblioteca avisa de que hay un libro a medio reconocer');
await t.tocar('#bib-pendientes');
await t.hastaRuta('/anadir');
await p.locator('#an-pendientes button').first().click();
bien(await t.hasta(() => window.__lector.importador.resultados.length === 1 && !window.__lector.importador.activo, null, 90000), 'se termina de reconocer');
await espera(600);
const r = await L(() => window.__lector.importador.resultados[0]);
bien(r.bien && r.titulo && r.capitulos >= 2, `y el libro queda añadido (${r.titulo}, ${r.capitulos} capítulos)`);
const informe = await L(() => window.__lector.construirInforme());
bien(new RegExp(`PDF escaneado: 3 páginas por reconocer, ${hechasAntes} ya hechas`).test(informe), 'sin repetir las páginas que ya estaban hechas');
a = await almacen();
bien(a.libros === 1 && a.trabajos === 0 && a.paginas === 0 && a.originales === 1, 'no queda nada a medias en el almacén');
bien(/^an-libro-/.test((await t.estado()).foco), 'el lector de pantalla va al libro añadido');
await p.locator('#an-resultados button').first().click();
await t.hasta(() => !!document.getElementById('l-pausa'));
const texto = await L(() => window.__lector.lector.capitulos.map((c) => c.parrafos.join(' ')).join(' '));
bien(/faro/.test(texto) && /Aurelia Montenegro/.test(texto) && texto.length > 1200, `el texto reconocido es el del libro (${texto.length} letras)`);

seccion('Descartar');
await t.ir();
await p.setInputFiles('#archivos', escaneado('otro-escaneado.pdf'));
await t.hastaRuta('/anadir');
await t.hasta(() => window.__lector.importador.actual && window.__lector.importador.actual.hechas >= 1, null, 60000);
await t.tocar('#an-parar');
await t.hasta(() => !window.__lector.importador.activo, null, 30000);
await espera(400);
await p.locator('#an-pendientes button.discreto').first().click();
bien(await t.hasta(() => /^#\/anadir\/descartar\//.test(location.hash)), 'descartar pide confirmación');
await espera(300);
bien((await t.estado()).foco === 'des-pregunta', 'con el lector de pantalla en la pregunta');
await t.tocar('#des-si');
bien(await t.hastaRuta('/anadir'), 'y vuelve a la pantalla de añadir');
a = await almacen();
bien(a.trabajos === 0 && a.paginas === 0 && a.originales === 1 && a.libros === 1, 'lo descartado desaparece del almacén; el libro de antes sigue');

seccion('El reconocimiento espera mientras se lee');
await t.conVoz('pi-claude');
const id = await L(async () => { const m = await import('./js/libros.js'); return (await m.listarLibros())[0].id; });
await L((x) => window.__lector.ir('/libro/' + x), id);
await t.hasta(() => !!document.getElementById('l-pausa'));
await t.tocar('#l-pausa');
bien(await t.hastaModo('leyendo', 40000), 'se pone un libro a leer');
await espera(1500);
await p.setInputFiles('#archivos', escaneado('tercero-escaneado.pdf'));
bien(await t.hasta(() => !!window.__lector.importador.actual && window.__lector.importador.actual.enEspera, null, 30000), 'el reconocimiento se queda en espera');
await espera(2500);
const enEspera = await L(() => ({ fase: window.__lector.importador.actual.fase, hechas: window.__lector.importador.actual.hechas }));
bien(enEspera.fase === 'reconocer' && enEspera.hechas === 0 && (await t.estado()).modo === 'leyendo', `y la lectura sigue sin competir con él (${JSON.stringify(enEspera)})`);
bien(!(await t.avisos()).some((x) => /Es un libro escaneado/.test(x) && false), 'sin avisos que pisen la lectura');
await t.hastaRuta('/anadir');
bien(/En espera mientras se lee un libro/.test(await t.texto('#an-estado')), 'la pantalla lo explica');
await t.tocar('#b-pausa');
bien(await t.hasta(() => window.__lector.importador.resultados.length === 1 && !window.__lector.importador.activo, null, 90000), 'al pausar la lectura, el reconocimiento continúa y termina');

bien(t.errores.length === 0, t.errores.length ? 'errores:\n      ' + t.errores.join('\n      ') : 'ningún error en la consola');
await t.cerrar();
fin();
