// Casos menos habituales de la aplicación: biblioteca con muchos libros, libro de un solo capítulo, descarga de
// voz cancelada o sin conexión, compartir cuando el navegador no deja, prueba de pronunciación, direcciones
// que no existen y recarga en mitad de una pantalla.
// Uso: node pruebas/app-extras.mjs [aparato]
import { abrir, bien, seccion, fin, espera } from './util.mjs';

const t = await abrir({ aparato: process.argv[2] || 'pixel' });
const { p } = t;
const L = (f, a) => p.evaluate(f, a);

seccion('Descarga de voz sin conexión y cancelada');
await t.ir();
await t.hasta(() => !!window.__lector.voces.modelos);
await L(() => window.__lector.ir('/voces'));
await t.hastaRuta('/voces');
await t.contexto.setOffline(true);
await t.tocar('#v-descargar-piper-davefx');
bien(await t.hasta(() => window.__lector.ultimosAvisos.some((a) => /No se ha podido descargar: no hay conexión/.test(a)), null, 15000), 'sin conexión, la descarga de una voz lo explica');
bien(!(await t.estado()).suena, 'y no deja sonando nada');
await t.contexto.setOffline(false);
// Se frena la red para que dé tiempo a cancelar.
await p.route('**/voces/piper-davefx/**', async (ruta) => { await espera(400); ruta.continue(); });
await t.tocar('#v-descargar-piper-davefx');
bien(await t.hasta(() => window.__lector.voces.enDescarga.size === 1, null, 5000), 'con conexión, empieza a descargar');
bien(/^Cancelar la descarga de Dave/.test(await t.texto('#v-descargar-piper-davefx')) && /Descargando Dave: \d+ por ciento/.test(await t.texto('#v-descarga')), 'la pantalla dice qué se descarga y el mismo botón sirve para cancelar');
bien((await L(() => document.getElementById('voz-pi-davefx').dataset.estado)) === 'descargando', 'el botón de la voz lo indica');
await t.tocar('#voz-pi-davefx');
bien(await t.hasta(() => window.__lector.muestraSonando() === 'pi-davefx', null, 1500), 'mientras se descarga, la voz se puede oír');
await espera(900);
await t.tocar('#v-descargar-piper-davefx');
bien(await t.hasta(() => window.__lector.voces.enDescarga.size === 0, null, 8000), 'Cancelar la descarga la para');
await espera(600);
bien(/Descarga cancelada/.test(await t.ultimoAviso()) && !(await L(() => window.__lector.voces.completos.has('piper-davefx'))), 'y lo dice');
await t.hasta(() => !window.__lector.muestraSonando(), null, 15000);
bien(!(await t.estado()).suena, 'sin dejar el sonido de fondo encendido');
bien(/^Descargar Dave/.test(await t.texto('#v-descargar-piper-davefx')), 'el botón vuelve a ser el de descargar');
await p.unroute('**/voces/piper-davefx/**');
await t.tocar('#v-descargar-piper-davefx');
bien(await t.hasta(() => window.__lector.voces.completos.has('piper-davefx'), null, 120000), 'al tocarlo otra vez, termina de descargarse');
bien(await t.hasta(() => window.__lector.ajustes.voz === 'pi-davefx', null, 5000), 'y queda elegida');
// Toques seguidos en una voz ya descargada: la muestra vuelve a empezar sin atascarse.
await t.tocar('#voz-pi-davefx');
await espera(700);
await t.tocar('#voz-pi-davefx');
bien(await t.hasta(() => window.__lector.muestraSonando() === 'pi-davefx', null, 1500), 'tocar la voz otra vez repite la muestra');
bien(await t.hasta(() => !window.__lector.muestraSonando(), null, 30000), 'y termina');
bien(!(await t.estado()).suena, 'sin dejar nada sonando');

seccion('Biblioteca con muchos libros');
await L(async () => {
  const Libros = await import('./js/libros.js');
  const { cuentoDeEjemplo } = await import('./js/cuento.js');
  const nombres = ['Zaragoza', 'Ágata y el mar', 'bodas de sangre', 'Cien años', 'El Aleph', 'Ficciones', 'La Regenta', 'Niebla', 'Ñandú', 'Platero y yo', 'Rayuela', 'Tiempo de silencio', 'Episodios 2', 'Episodios 10'];
  let n = 0;
  for (const titulo of nombres) {
    const f = await Libros.crearLibro(Libros.nuevoId(), cuentoDeEjemplo(), null);
    await Libros.cambiarLibro(f.id, { titulo, autor: n % 2 ? 'Autora Par' : 'Autor Impar', anadido: Date.now() - (nombres.length - n) * 60000 });
    n++;
  }
});
await L(() => window.__lector.ir('/'));
await t.hastaRuta('/');
await espera(300);
let filas = await p.locator('#pantalla .lista button.fila .nombre').allInnerTexts();
bien(filas.length === 10, `en recientes salen solo los 10 últimos (${filas.length})`);
bien(filas[0] === 'Episodios 10' && filas[9] === 'El Aleph', 'del más reciente al más antiguo');
bien(/14 libros/.test(await t.texto('#bib-todos')), 'y aparece «Todos los libros» con la cuenta');
await t.tocar('#bib-todos');
bien(await t.hastaRuta('/todos'), 'se abre la lista completa');
filas = await p.locator('#pantalla .lista button.fila .nombre').allInnerTexts();
bien(filas.length === 14 && filas[0] === 'Ágata y el mar' && filas[1] === 'bodas de sangre' && filas[filas.length - 1] === 'Zaragoza', `por orden alfabético, sin que importen tildes ni mayúsculas (${filas.slice(0, 3).join(', ')}…)`);
bien(filas.indexOf('Episodios 2') < filas.indexOf('Episodios 10') && filas.indexOf('Niebla') < filas.indexOf('Ñandú'), 'los números y la eñe, en su sitio');
await p.fill('#todos-buscar', 'episodios');
await espera(1100);
filas = await p.locator('#pantalla .lista button.fila:visible .nombre').allInnerTexts();
bien(filas.length === 2 && /2 libros coinciden/.test(await t.ultimoAviso()), 'el buscador filtra y dice cuántos quedan');
await p.fill('#todos-buscar', 'autora par');
await espera(1100);
bien((await p.locator('#pantalla .lista button.fila:visible').count()) === 7, 'también busca por autor');
await p.fill('#todos-buscar', 'xyzxyz');
await espera(1100);
bien(/Ningún libro coincide/.test(await t.texto('#todos-cuenta')), 'y dice cuándo no hay ninguno');
await p.fill('#todos-buscar', '');

seccion('Libro corto, de un solo capítulo');
await p.setInputFiles('#archivos', [{ name: 'Nota breve.txt', mimeType: 'text/plain', buffer: Buffer.from('Esto es una nota breve.\n\nTiene dos párrafos y nada más, pero se puede leer igual que un libro.\n', 'utf8') }]);
await t.hasta(() => window.__lector.importador.resultados.length === 1 && !window.__lector.importador.activo);
await t.hastaRuta('/anadir');
await espera(400);
bien(/1 capítulo, menos de un minuto/.test(await t.texto('#an-resultados')), `se añade: «${(await t.texto('#an-resultados')).replace(/\n/g, ' ')}»`);
await p.locator('#an-resultados button').first().click();
await t.hasta(() => !!document.getElementById('l-pausa'));
bien(!(await p.locator('#l-capitulos').count()) && !(await p.locator('#l-cap-siguiente').count()), 'sin botones de capítulos, que no pintan nada');
bien(/^0 por ciento del libro\. Queda menos de un minuto\.$/.test(await t.texto('#l-estado')), `el estado no habla de capítulos: «${await t.texto('#l-estado')}»`);
bien((await p.locator('#l-temporizador option').count()) === 10, 'ni el temporizador ofrece «al acabar el capítulo»');
const idNota = await L(() => window.__lector.lector.libro.id);
await t.tocar('#l-pausa');
bien(await t.hasta(() => !!window.__lector.lector.libro.terminado, null, 60000), 'se lee entero y queda terminado');
await t.hasta(() => !window.__lector.lector.muestra && !window.__lector.lector.suena(), null, 20000);

seccion('Compartir cuando el navegador no deja');
await L(() => { delete Navigator.prototype.share; delete Navigator.prototype.canShare; });
await L((id) => window.__lector.ir(`/libro/${id}/opciones`), idNota);
await t.hastaRuta(`/libro/${idNota}/opciones`);
await espera(300);
const descarga = p.waitForEvent('download', { timeout: 8000 }).catch(() => null);
await t.tocar('#op-compartir');
const d = await descarga;
bien(d && d.suggestedFilename() === 'Nota breve.txt', 'el archivo se entrega como descarga');
await espera(300);
bien(/se ha guardado una copia en las descargas/.test(await t.ultimoAviso()), 'y se explica');

seccion('Probar una pronunciación');
await L(() => window.__lector.ir('/pronunciacion'));
await t.hastaRuta('/pronunciacion');
await t.tocar('#pro-probar');
await espera(300);
bien(/Escribe antes la palabra/.test(await t.ultimoAviso()), 'sin palabra, lo pide');
await p.fill('#pro-a', 'Yon Esmiz');
await t.tocar('#pro-probar');
bien(await t.hasta(() => !!window.__lector.lector.muestra && window.__lector.lector.reproductor.modo === 'leyendo', null, 30000), 'dice lo escrito con la voz elegida');
await t.hasta(() => !window.__lector.lector.muestra, null, 20000);

seccion('Direcciones y recargas');
await p.goto((await p.url()).split('#')[0] + '#/no-existe');
await espera(600);
bien((await t.estado()).ruta === '/' && (await t.estado()).titulo === 'Biblioteca', 'una dirección que no existe lleva a la biblioteca');
await p.goto((await p.url()).split('#')[0] + '#/libro/noexiste/capitulos');
await p.reload();
await espera(900);
bien(/ya no está en la biblioteca/.test(await t.texto('#pantalla')), 'un libro que ya no existe se explica');
await t.tocar('#l-biblioteca');
bien(await t.hastaRuta('/'), 'y deja volver a la biblioteca');
const id = await L(async () => { const m = await import('./js/libros.js'); return (await m.listarLibros()).find((l) => l.titulo === 'Rayuela').id; });
await p.goto((await p.url()).split('#')[0] + `#/libro/${id}/capitulos`);
await p.reload();
bien(await t.hasta(() => document.getElementById('titulo').textContent === 'Capítulos' && !!document.getElementById('cap-0'), null, 15000), 'al recargar en la lista de capítulos, se abre el libro y la lista');
await t.tocar('#b-volver');
bien(await t.hastaRuta('/libro/' + id), 'Volver, sin pantalla anterior, sube a la pantalla del libro');
await t.tocar('#b-volver');
bien(await t.hastaRuta('/'), 'y de ahí a la biblioteca');

bien(t.errores.length === 0, t.errores.length ? 'errores:\n      ' + t.errores.join('\n      ') : 'ningún error en la consola');
await t.cerrar();
fin();
