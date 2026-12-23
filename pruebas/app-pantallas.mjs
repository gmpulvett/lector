// Revisa todas las pantallas en varios aparatos y tamaños de letra: que nada se salga por los lados, que
// todos los controles tengan nombre y tamaño suficiente para el dedo, que la barra de abajo no tape nada
// y en qué orden lo recorre un lector de pantalla.
// Uso: node pruebas/app-pantallas.mjs [carpeta de capturas] [aparatos separados por comas]
import { abrir, bien, seccion, fin, espera, APARATOS } from './util.mjs';

const capturas = process.argv[2] || null;
const aparatos = (process.argv[3] || 'iphone-pequeno,android-pequeno,iphone,pixel,ipad,tableta,pixel-tumbado,tableta-tumbada').split(',');

// Lo que un lector de pantalla encuentra, en orden, al recorrer la página deslizando.
const recorrido = () => {
  const visible = (e) => {
    if (e.closest('[hidden]') || e.closest('[aria-hidden="true"]')) return false;
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const nombreDe = (e) => {
    if (e.getAttribute('aria-label')) return e.getAttribute('aria-label');
    if (e.tagName === 'INPUT' || e.tagName === 'SELECT' || e.tagName === 'TEXTAREA') {
      const l = e.id && document.querySelector(`label[for="${e.id}"]`);
      return l ? l.textContent.trim() : '';
    }
    return e.textContent.replace(/\s+/g, ' ').trim();
  };
  const papel = (e) => {
    const t = e.tagName;
    if (t === 'BUTTON') return 'botón';
    if (t === 'SELECT') return 'lista';
    if (t === 'INPUT') return 'casilla';
    if (t === 'H1') return 'título 1';
    if (t === 'H2') return 'título 2';
    if (t === 'A') return 'enlace';
    return 'texto';
  };
  const salida = [];
  for (const e of document.querySelectorAll('header button, main h1, main h2, main p, main button, main select, main input, main label, #mando button, main a')) {
    if (!visible(e)) continue;
    if (e.tagName === 'LABEL') continue;   // se lee con su casilla
    if (e.tagName === 'P' && !e.textContent.trim()) continue;
    const r = e.getBoundingClientRect();
    salida.push({ papel: papel(e), nombre: nombreDe(e), valor: e.tagName === 'SELECT' ? e.options[e.selectedIndex].textContent : e.tagName === 'INPUT' ? e.value : '',
      id: e.id || '', ancho: Math.round(r.width), alto: Math.round(r.height), control: /^(BUTTON|SELECT|INPUT|A)$/.test(e.tagName) });
  }
  return salida;
};

const medidas = (anchoDelAparato) => {
  const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
  const repetidos = ids.filter((x, i) => ids.indexOf(x) !== i);
  const mando = [...document.querySelectorAll('.mando')].find((m) => !m.hidden);
  const rm = mando ? mando.getBoundingClientRect() : null;
  const cabecera = document.querySelector('.barra').getBoundingClientRect();
  return {
    ancho: window.innerWidth, alto: window.innerHeight,
    // En un móvil, si algo no cabe a lo ancho la página entera se hace más ancha que la pantalla: se compara con el ancho del aparato.
    desborda: Math.max(document.documentElement.scrollWidth, window.innerWidth) - anchoDelAparato,
    repetidos,
    h1: document.querySelectorAll('h1').length,
    mando: rm ? { arriba: Math.round(rm.top), abajo: Math.round(rm.bottom), alto: Math.round(rm.height), izquierda: Math.round(rm.left), derecha: Math.round(rm.right) } : null,
    cabeceraAbajo: Math.round(cabecera.bottom), cabeceraFija: getComputedStyle(document.querySelector('.barra')).position === 'sticky',
    sobrantes: [...document.querySelectorAll('main *, .mando *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1); }).map((e) => e.tagName + (e.id ? '#' + e.id : '')).slice(0, 5),
  };
};

// ¿Queda cada control a la vista (ni bajo la barra de arriba ni bajo la de abajo) cuando recibe el foco?
const tapados = async () => {
  const fallos = [];
  const mando = [...document.querySelectorAll('.mando')].find((m) => !m.hidden);
  const barra = document.querySelector('.barra');
  for (const e of document.querySelectorAll('main button, main select, main input')) {
    if (e.closest('[hidden]') || e.closest('.mando')) continue;
    e.focus();
    await new Promise((ok) => requestAnimationFrame(() => ok()));
    const r = e.getBoundingClientRect();
    const techo = getComputedStyle(barra).position === 'sticky' ? barra.getBoundingClientRect().bottom : 0;
    const suelo = mando ? mando.getBoundingClientRect().top : window.innerHeight;
    const altoLibre = suelo - techo;
    // Un control más alto que el hueco no puede verse entero: basta con que se vea su principio.
    const cabe = r.height <= altoLibre;
    if ((cabe && (r.top < techo - 1 || r.bottom > suelo + 1)) || (!cabe && (r.top > suelo - 60 || r.bottom < techo + 60))) fallos.push(`${e.id || e.tagName} (de ${Math.round(r.top)} a ${Math.round(r.bottom)}; libre de ${Math.round(techo)} a ${Math.round(suelo)})`);
  }
  if (document.activeElement) document.activeElement.blur();
  return fallos;
};

let volcado = false;
for (const aparato of aparatos) {
  if (!APARATOS[aparato]) { console.log('aparato desconocido: ' + aparato); continue; }
  const t = await abrir({ aparato, capturas: capturas ? `${capturas}/${aparato}` : null });
  const { p } = t;
  await t.ir();
  await t.hasta(() => !!window.__lector.voces.modelos);
  await t.conVoz('pi-claude');
  await t.tocar('#bib-cuento');
  await t.hasta(() => /^#\/libro\//.test(location.hash) && !!document.getElementById('l-pausa'));
  const id = await p.evaluate(() => window.__lector.lector.libro.id);
  await p.evaluate(async () => { const l = window.__lector.lector; l.irA(20); await l.anadirMarcador(); l.irA(30); await l.anadirMarcador(); window.__lector.ajustes.pronunciaciones = [{ de: 'Aurelia', a: 'Aurelita' }]; });
  // Un segundo libro, terminado, para que esa lista tenga algo.
  await p.evaluate(async () => { const L = await import('./js/libros.js'); const c = await import('./js/cuento.js'); const f = await L.crearLibro(L.nuevoId(), c.cuentoDeEjemplo(), null); await L.cambiarLibro(f.id, { terminado: Date.now(), titulo: 'Un libro de título bastante largo para ver cómo se reparte en varias líneas' }); });

  const rutas = ['/', '/todos', '/terminados', '/anadir', '/menu', '/voces', '/voces/espacio', '/voces/borrar/piper-claude', '/ajustes', '/pronunciacion', '/ayuda',
    `/libro/${id}`, `/libro/${id}/capitulos`, `/libro/${id}/marcadores`, `/libro/${id}/buscar`, `/libro/${id}/opciones`, `/libro/${id}/renombrar`, `/libro/${id}/eliminar`];
  for (const letra of [0, 2]) {
    seccion(`${aparato}, letra ${letra === 0 ? 'normal' : 'muy grande'}`);
    await p.evaluate((n) => { window.__lector.ajustes.letra = n; document.documentElement.dataset.letra = String(n); window.dispatchEvent(new Event('resize')); }, letra);
    const problemas = [];
    for (const ruta of rutas) {
      await p.evaluate((r) => window.__lector.ir(r), ruta);
      await t.hastaRuta(ruta);
      if (/buscar$/.test(ruta)) { await p.fill('#bus-texto', 'faro'); await t.tocar('#bus-buscar'); await espera(300); }
      await espera(150);
      const m = await p.evaluate(medidas, APARATOS[aparato].viewport.width);
      const lista = await p.evaluate(recorrido);
      const nombre = ruta.replace('/libro/' + id, '/libro').replace(/^\/$/, '/biblioteca').slice(1).replace(/\//g, '-');
      if (m.desborda > 1) problemas.push(`${ruta}: se sale ${m.desborda} px por los lados (${m.sobrantes.join(', ')})`);
      if (m.sobrantes.length) problemas.push(`${ruta}: elementos fuera de la pantalla: ${m.sobrantes.join(', ')}`);
      if (m.repetidos.length) problemas.push(`${ruta}: identificadores repetidos: ${m.repetidos.join(', ')}`);
      if (m.h1 !== 1) problemas.push(`${ruta}: ${m.h1} títulos principales`);
      if (m.mando && (m.mando.abajo > m.alto + 1 || m.mando.izquierda < -1 || m.mando.derecha > m.ancho + 1)) problemas.push(`${ruta}: la barra de abajo se sale de la pantalla`);
      if (m.mando && m.mando.alto > m.alto * 0.42) problemas.push(`${ruta}: la barra de abajo ocupa demasiado (${m.mando.alto} de ${m.alto})`);
      for (const x of lista) {
        if (x.control && !x.nombre) problemas.push(`${ruta}: control sin nombre (${x.id || x.papel})`);
        if (x.control && (x.alto < 44 || x.ancho < 44)) problemas.push(`${ruta}: «${x.nombre.slice(0, 30)}» mide ${x.ancho} por ${x.alto}, pequeño para el dedo`);
      }
      const t2 = await p.evaluate(tapados);
      if (t2.length) problemas.push(`${ruta}: al recibir el foco quedan tapados: ${t2.join('; ')}`);
      // Al llegar al final de la página, lo último no queda debajo de la barra.
      const ultimo = await p.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight);
        const mando = [...document.querySelectorAll('.mando')].find((x) => !x.hidden);
        const hijos = [...document.querySelectorAll('#pantalla .pantalla > *')].filter((e) => !e.hidden && !e.classList.contains('mando') && e.getBoundingClientRect().height > 0);
        const u = hijos[hijos.length - 1];
        const r = u ? u.getBoundingClientRect() : null;
        window.scrollTo(0, 0);
        return { fin: r ? Math.round(r.bottom) : 0, suelo: mando ? Math.round(mando.getBoundingClientRect().top) : window.innerHeight };
      });
      if (ultimo.fin > ultimo.suelo + 1) problemas.push(`${ruta}: lo último de la página queda tapado por la barra de abajo (${ultimo.fin} > ${ultimo.suelo})`);
      await t.captura(`${nombre}-letra${letra}`, false);
      if (!volcado && letra === 0) {
        console.log(`  ${ruta.replace(id, 'ID')}`);
        for (const x of lista) console.log(`      ${x.papel}: ${x.nombre.slice(0, 110)}${x.valor ? ' [' + x.valor + ']' : ''}`);
      }
    }
    if (letra === 0) volcado = true;
    bien(problemas.length === 0, problemas.length ? `problemas:\n      ${problemas.join('\n      ')}` : `las ${rutas.length} pantallas, bien: nada se sale, todo tiene nombre y tamaño, la barra no tapa nada`);
  }
  bien(t.errores.length === 0, t.errores.length ? 'errores en la consola:\n      ' + t.errores.join('\n      ') : 'ningún error en la consola');
  await t.cerrar();
}
fin();
