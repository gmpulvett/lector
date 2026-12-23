// Prueba del servicio que guarda la aplicación en el teléfono: uso sin conexión, paso de una versión a otra
// (también desde la primera versión publicada, la de la prueba de voces) y que una actualización a medias no rompe nada.
// Uso: node pruebas/app-sin-conexion.mjs   (arranca sus propios servidores en los puertos 8771 a 8773)
import { spawn, execSync } from 'node:child_process';
import { mkdirSync, rmSync, readFileSync, writeFileSync, existsSync, symlinkSync, unlinkSync, readdirSync, cpSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { abrir, bien, seccion, fin, espera, LIBROS } from './util.mjs';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
// Versión que hay en el código: las versiones «nuevas» de la prueba se numeran a partir de ella.
const V = Number(readFileSync(RAIZ + '/js/version.js', 'utf8').match(/VERSION = (\d+)/)[1]);
const TMP = process.env.TMPDIR_PRUEBA || '/tmp/claude-0/s/111385433838/scratchpad/sitios';
rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });
const servidores = [];

// Copia de la aplicación en una carpeta aparte (las voces, que pesan mucho, van enlazadas).
function copiar(destino, { deGit = null } = {}) {
  mkdirSync(destino, { recursive: true });
  for (const n of readdirSync(destino)) if (n !== 'voces') rmSync(destino + '/' + n, { recursive: true, force: true });
  if (deGit) execSync(`git -C "${RAIZ}" archive ${deGit} -- . ':!voces' ':!pruebas' | tar -x -C "${destino}"`, { shell: '/bin/bash' });
  else for (const n of readdirSync(RAIZ)) { if (!['voces', 'pruebas', '.git', 'herramientas'].includes(n)) cpSync(RAIZ + '/' + n, destino + '/' + n, { recursive: true }); }
  if (!existsSync(destino + '/voces')) symlinkSync(RAIZ + '/voces', destino + '/voces');
}

function servir(puerto, carpeta, registro) {
  const s = spawn('node', [RAIZ + '/pruebas/servidor.mjs', String(puerto), carpeta], { env: { ...process.env, CADUCA: '600', REGISTRO: registro || '' }, stdio: 'ignore' });
  servidores.push(s);
  return espera(700);
}

const cambiarVersion = (carpeta, n) => {
  writeFileSync(carpeta + '/sw.js', readFileSync(carpeta + '/sw.js', 'utf8').replace(/const VERSION = 'lector-\d+'/, `const VERSION = 'lector-${n}'`));
  writeFileSync(carpeta + '/js/version.js', readFileSync(carpeta + '/js/version.js', 'utf8').replace(/VERSION = \d+/, `VERSION = ${n}`));
};

const estadoSw = (p) => p.evaluate(async () => { const m = await import('./js/servicio.js'); return m.estadoSinConexion(); });
const hastaGuardada = async (p, version, ms = 90000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const e = await estadoSw(p).catch(() => null);
    if (e && e.lista && (!version || e.version === version)) return e;
    await espera(500);
  }
  return null;
};

try {
  // ---------- 1. Uso sin conexión ----------
  seccion('Sin conexión');
  const sitio = TMP + '/actual';
  copiar(sitio);
  await servir(8771, sitio);
  let t = await abrir({ aparato: 'iphone', sw: true, url: 'http://127.0.0.1:8771/' });
  let { p } = t;
  await t.ir();
  let e = await hastaGuardada(p, 'lector-' + V);
  bien(!!e, `la aplicación queda guardada en el teléfono (${e ? e.archivos + ' archivos' : 'no'})`);
  await t.conVoz('pi-claude');
  await t.elegir('libro.epub');
  await t.hasta(() => window.__lector.importador.resultados.length === 1 && !window.__lector.importador.activo);
  await t.contexto.setOffline(true);
  await t.ir();
  bien((await t.estado()).titulo === 'Biblioteca', 'sin conexión, la aplicación se abre');
  bien(/El faro de los libros/.test(await t.texto('#pantalla')), 'con sus libros');
  bien(await t.hasta(() => !!window.__lector.voces.modelos && window.__lector.voces.completos.has('piper-claude')), 'y sus voces');
  await p.locator('#pantalla .lista button.fila').first().click();
  await t.hasta(() => !!document.getElementById('l-pausa'));
  await t.tocar('#l-pausa');
  bien(await t.hastaModo('leyendo', 40000), 'sin conexión, lee');
  await espera(1500);
  await t.tocar('#l-pausa');
  await t.elegir(['libro.pdf', 'libro.docx', 'libro-escaneado.pdf']);
  bien(await t.hasta(() => window.__lector.importador.resultados.length === 3 && !window.__lector.importador.activo, null, 120000), 'sin conexión, se pueden añadir libros');
  const res = await p.evaluate(() => window.__lector.importador.resultados.map((r) => (r.bien ? 'bien' : r.mensaje)));
  bien(res.every((r) => r === 'bien'), `también PDF, Word y PDF escaneado (${res.join(' | ')})`);
  await p.evaluate(() => window.__lector.ir('/ayuda'));
  await espera(1200);
  bien(/ya está guardada/.test(await t.texto('#ay-guardada')), 'la ayuda dice que ya está guardada');
  bien(t.errores.length === 0, t.errores.length ? 'errores:\n      ' + t.errores.join('\n      ') : 'ningún error en la consola');
  await t.contexto.setOffline(false);

  // ---------- 2. Versión nueva ----------
  seccion('Versión nueva');
  cambiarVersion(sitio, V + 1);
  await t.ir();   // se abre todavía la versión guardada; por detrás se baja la nueva y, sin haber tocado nada, se carga sola
  bien(await t.hasta((v) => window.__lector && window.__lector.VERSION === v, V + 1, 40000), 'al abrir la aplicación con una versión nueva publicada, se carga sola sin tocar nada');
  e = await hastaGuardada(p, 'lector-' + (V + 1));
  bien(!!e, 'y queda guardada la nueva');
  bien(/El faro de los libros/.test(await t.texto('#pantalla')), 'los libros siguen ahí');
  // Si el usuario ya está usando la aplicación, no se le recarga debajo de los dedos.
  cambiarVersion(sitio, V + 2);
  await t.ir();
  await t.tocar('#b-menu');
  await espera(9000);
  bien((await p.evaluate(() => window.__lector.VERSION)) === V + 1 && (await t.estado()).ruta === '/menu', 'si ya se ha tocado algo, la versión nueva no interrumpe');
  await t.ir();
  bien(await t.hasta((v) => window.__lector && window.__lector.VERSION === v, V + 2, 20000), 'y se usa la próxima vez que se abre');

  // Botón «Buscar versión nueva» de la Ayuda.
  await p.evaluate(() => window.__lector.ir('/ayuda'));
  await t.hastaRuta('/ayuda');
  await t.tocar('#ay-version-nueva');
  bien(await t.hasta((v) => window.__lector.ultimosAvisos.some((a) => a.includes('Ya tienes la última versión, la ' + v)), V + 2, 15000), '«Buscar versión nueva», sin nada nuevo, lo dice');
  cambiarVersion(sitio, V + 3);
  await t.tocar('#ay-version-nueva');
  bien(await t.hasta((v) => window.__lector && window.__lector.VERSION === v, V + 3, 60000), 'y, si la hay, la descarga y la aplicación se abre sola con ella');
  e = await hastaGuardada(p, 'lector-' + (V + 3));
  bien(!!e, 'que queda guardada');

  // Una actualización rota (falta un archivo) no debe estropear la que ya funciona.
  seccion('Actualización a medias');
  cambiarVersion(sitio, V + 4);
  unlinkSync(sitio + '/js/mando.js');
  await t.ir();
  await espera(8000);
  await t.contexto.setOffline(true);
  await t.ir();
  e = await t.estado();
  bien(e.titulo === 'Biblioteca' && (await p.evaluate(() => window.__lector.VERSION)) === V + 3, 'si la versión nueva no se puede bajar entera, sigue funcionando la anterior, también sin conexión');
  await p.evaluate(() => window.__lector.ir('/ayuda'));
  await t.hastaRuta('/ayuda');
  await t.tocar('#ay-version-nueva');
  bien(await t.hasta(() => window.__lector.ultimosAvisos.some((a) => /No hay conexión/.test(a)), null, 10000), 'sin conexión, «Buscar versión nueva» lo dice');
  await t.contexto.setOffline(false);
  bien(t.errores.length === 0, t.errores.length ? 'errores:\n      ' + t.errores.join('\n      ') : 'ningún error en la consola');
  await t.cerrar();

  // ---------- 3. Desde la primera versión publicada ----------
  seccion('Paso desde la primera versión publicada (la prueba de voces)');
  const viejo = TMP + '/publicado';
  const registro = TMP + '/peticiones.txt';
  copiar(viejo, { deGit: '2c278d6' });
  await servir(8772, viejo, registro);
  t = await abrir({ aparato: 'iphone', sw: true, url: 'http://127.0.0.1:8772/' });
  p = t.p;
  await p.goto('http://127.0.0.1:8772/');
  await p.waitForFunction(() => window.__lector && window.__lector.modelos, null, { timeout: 20000 });
  // En la versión de prueba: se descarga una voz tocándola, y se espera a que la aplicación quede guardada.
  await p.locator('button.voz', { hasText: 'Claude' }).click();
  await p.waitForFunction(() => window.__lector.completos.has('piper-claude'), null, { timeout: 120000 });
  await espera(2000);
  await p.evaluate(() => window.__lector.orden('detener'));
  let guardadaVieja = false;
  for (let i = 0; i < 120 && !guardadaVieja; i++) {
    guardadaVieja = await p.evaluate(() => new Promise((ok) => {
      navigator.serviceWorker.getRegistration().then((r) => {
        if (!r || !r.active) { ok(false); return; }
        const c = new MessageChannel();
        const plazo = setTimeout(() => ok(false), 1500);
        c.port1.onmessage = (ev) => { clearTimeout(plazo); ok(!!(ev.data && ev.data.lista)); };
        r.active.postMessage({ tipo: 'estado' }, [c.port2]);
      });
    }));
    if (!guardadaVieja) await espera(500);
  }
  bien(guardadaVieja, 'la versión de prueba queda instalada, con una voz descargada');
  // Se publica la aplicación nueva en el mismo sitio.
  writeFileSync(registro, '');
  copiar(viejo);
  await p.goto('http://127.0.0.1:8772/');
  bien(await t.hasta((v) => window.__lector && window.__lector.VERSION === v && !!document.getElementById('bib-anadir'), V, 40000), 'al abrirla después, aparece la aplicación nueva');
  e = await hastaGuardada(p, 'lector-' + V, 60000);
  bien(!!e, 'y queda guardada para usarla sin conexión');
  await espera(1500);
  const pedidas = readFileSync(registro, 'utf8').split('\n').filter(Boolean);
  const motor = pedidas.filter((x) => /^\/(motor|fonetizador)\//.test(x));
  bien(motor.length === 0, motor.length ? `se ha vuelto a bajar el motor de voz: ${motor.join(', ')}` : 'el motor de voz, que ya estaba guardado, no se baja otra vez');
  bien(pedidas.some((x) => /lib\/pdfjs\/pdf\.min\.js/.test(x)), 'sí se bajan las piezas nuevas (el lector de PDF)');
  await t.hasta(() => !!window.__lector.voces.modelos);
  bien(await p.evaluate(() => window.__lector.voces.completos.has('piper-claude')), 'la voz descargada con la versión de prueba sigue descargada');
  const claves = await p.evaluate(() => new Promise((ok) => { const r = indexedDB.open('lector-app'); r.onsuccess = () => { const q = r.result.transaction('archivos').objectStore('archivos').getAllKeys(); q.onsuccess = () => ok(q.result); }; }));
  bien(claves.every((c) => c.startsWith('lector-' + V + '|') || c.startsWith('pesado-1|')), `no queda nada guardado de la versión anterior (${claves.length} archivos)`);
  await t.contexto.setOffline(true);
  await p.goto('http://127.0.0.1:8772/');
  await t.hasta(() => window.__lector && !!document.getElementById('bib-anadir'));
  await t.tocar('#bib-cuento');
  await t.hasta(() => !!document.getElementById('l-pausa'));
  await t.tocar('#l-pausa');
  bien(await t.hastaRuta('/voces'), 'sin conexión: como aún no hay voz elegida en la aplicación nueva, la pide');
  await t.tocar('#voz-pi-claude');
  bien(await t.hasta(() => window.__lector.muestraSonando() === 'pi-claude', null, 3000), 'sin conexión, la muestra de la voz suena (está guardada con la aplicación)');
  await t.hasta(() => !window.__lector.muestraSonando(), null, 15000);
  await p.evaluate(() => history.back());
  await t.hasta(() => /^#\/libro\//.test(location.hash) && !!document.getElementById('l-pausa'));
  await t.tocar('#l-pausa');
  bien(await t.hasta(() => window.__lector.lector.suena() && window.__lector.lector.reproductor.modo === 'leyendo', null, 40000), 'y la voz que ya estaba descargada lee sin conexión, con el motor heredado');
  bien(t.errores.length === 0, t.errores.length ? 'errores:\n      ' + t.errores.join('\n      ') : 'ningún error en la consola');
  await t.cerrar();
} finally {
  for (const s of servidores) s.kill();
}
fin();
