// Pruebas del normalizador para libros (números romanos, direcciones, mayúsculas) y del plan de lectura de un libro entero.
import { readFileSync } from 'node:fs';
import { normalizarTexto, romano, planificarLibro, unidadDePosicion, posicionDeUnidad, bloqueDeUnidad, compilarDiccionario, aplicarDiccionario, PAUSAS } from '../js/normalizar.js';

let fallos = 0, hechas = 0;
const bien = (c, t) => { hechas++; if (!c) { fallos++; console.log('FALLO  ' + t); } };
const igual = (entrada, esperado) => { const sale = normalizarTexto(entrada); bien(sale === esperado, `«${entrada}» -> «${sale}» (esperaba «${esperado}»)`); };

bien(romano('IV') === 4 && romano('XIX') === 19 && romano('MCMXCVIII') === 1998 && romano('XL') === 40 && romano('IIII') === 0 && romano('MIL') === 0 && romano('') === 0, 'valor de los números romanos');
igual('Capítulo IV', 'Capítulo cuatro');
igual('capítulo iv', 'capítulo cuatro');
igual('Capítulo XXI. El regreso', 'Capítulo veintiuno. El regreso');
igual('En el siglo XX todo cambió.', 'En el siglo veinte todo cambió.');
igual('Entre los siglos XVI y XVII.', 'Entre los siglos dieciséis y diecisiete.');
igual('Pintura del s. XIX.', 'Pintura del siglo diecinueve.');
igual('El tomo II es mejor.', 'El tomo dos es mejor.');
igual('Felipe II mandó construirlo.', 'Felipe segundo mandó construirlo.');
igual('Isabel II reinó mucho.', 'Isabel segunda reinó mucho.');
igual('Alfonso XIII se fue.', 'Alfonso trece se fue.');
igual('Juan Pablo II viajó.', 'Juan Pablo segundo viajó.');
igual('Carlos V, emperador.', 'Carlos quinto, emperador.');
igual('Tras la II Guerra Mundial.', 'Tras la segunda Guerra Mundial.');
igual('Durante el III Reich.', 'Durante el tercer Reich.');
igual('El XXI Congreso empezó.', 'El veintiún Congreso empezó.');
igual('La I República duró poco.', 'La primera República duró poco.');
igual('Toma vitamina C cada día.', 'Toma vitamina C cada día.');
igual('Malcolm X habló.', 'Malcolm X habló.');
igual('Una camiseta de la talla XL.', 'Una camiseta de la talla XL.');
igual('Envió su CV a Europa.', 'Envió su CV a Europa.');
igual('MI CASA ES GRANDE Y BONITA.', 'Mi casa es grande y bonita.');
igual('LA TORRE', 'La torre');
igual('La ONU y la OTAN se reunieron.', 'La ONU y la OTAN se reunieron.');
igual('Vive en el 1er piso.', 'Vive en el primer piso.');
igual('La 3ra edición.', 'La tercera edición.');
igual('Llegó 2do.', 'Llegó segundo.');
igual('Escribe a ana.perez@correo.es hoy.', 'Escribe a ana perez arroba correo punto es hoy.');
igual('Mira https://es.wikipedia.org/wiki/Faro_de_Alejandría para más.', 'Mira es punto wikipedia punto org para más.');
igual('Visita www.ejemplo.com.', 'Visita ejemplo punto com.');
igual('Lo dijo Aurelia[12] en su carta.', 'Lo dijo Aurelia en su carta.');
bien(normalizarTexto('Fin del capítulo.\n* * * * *\nOtro día.').replace(/\n+/g, '\n') === 'Fin del capítulo.\nOtro día.', 'una línea de asteriscos no se lee ni se come el punto anterior');
igual('Un *énfasis* y un _subrayado_.', 'Un énfasis y un subrayado.');
igual('—¿Vienes? —preguntó.', '¿Vienes? preguntó.');

// Diccionario de pronunciación.
{
  const d = compilarDiccionario([{ de: 'Telmo', a: 'Télmo' }, { de: 'San Telmo', a: 'Santelmo' }, { de: 'iPhone', a: 'aifon' }, { de: '', a: 'x' }]);
  bien(aplicarDiccionario('El cabo de San Telmo y Telmo solo. Santelmos no.', d) === 'El cabo de Santelmo y Télmo solo. Santelmos no.', 'diccionario: expresiones enteras, la larga primero');
  bien(aplicarDiccionario('Mi IPHONE nuevo y los iphones.', d) === 'Mi aifon nuevo y los iphones.', 'diccionario: sin distinguir mayúsculas, solo palabras enteras');
}

// Plan de un libro.
const libro = JSON.parse(readFileSync(new URL('./libros/libro.json', import.meta.url), 'utf8'));
const plan = planificarLibro(libro.capitulos);
bien(plan.partes === 8 && plan.inicioDeParte.length === 8, 'ocho capítulos en el plan');
bien(plan.unidades.every((u) => /[\p{L}\p{N}]/u.test(u.texto) && u.texto.length <= 440), 'todas las unidades tienen algo que decir y un tamaño razonable');
bien(plan.bloques.every((b, i) => b.unidades.length > 0 && (i === 0 || b.unidades[0] === plan.bloques[i - 1].unidades[plan.bloques[i - 1].unidades.length - 1] + 1)), 'los bloques recorren las unidades seguidas, sin huecos');
bien(plan.inicioDeParte.every((b, c) => plan.bloques[b].parte === c && plan.unidades[plan.bloques[b].unidades[0]].titulo), 'cada capítulo empieza por su título');
bien(plan.unidades[0].texto === 'Capítulo uno. La torre.', 'el título se dice con el número en letra: ' + plan.unidades[0].texto);
bien(plan.bloques.every((b) => plan.bloques[plan.inicioDeParte[b.parte]].parte === b.parte), 'ningún bloque mezcla capítulos');
bien(plan.letrasAntes[plan.bloques.length] === plan.letras && plan.letras === plan.bloques.reduce((s, b) => s + b.letras, 0), 'cuenta de letras');
{
  let mal = 0;
  plan.unidades.forEach((u, i) => { if (unidadDePosicion(plan, posicionDeUnidad(plan, i)) !== i) mal++; });
  bien(mal === 0, `posición guardada -> misma unidad (${mal} fallos)`);
  let malBloque = 0;
  plan.unidades.forEach((u, i) => { const r = bloqueDeUnidad(plan, i); if (plan.bloques[r.bloque].unidades[r.idx] !== i) malBloque++; });
  bien(malBloque === 0, 'unidad -> bloque que la contiene');
  bien(unidadDePosicion(plan, { c: 99, p: 0, k: 0 }) >= plan.bloques[plan.inicioDeParte[7]].unidades[0], 'una posición imposible cae dentro del libro');
  bien(unidadDePosicion(plan, { c: 2, p: 999, k: 0 }) < plan.bloques[plan.inicioDeParte[3]].unidades[0], 'un párrafo que ya no existe cae al final de su capítulo');
  bien(unidadDePosicion(plan, null) === 0, 'sin posición: principio');
}
{
  const ultimaDelPrimero = plan.bloques[plan.inicioDeParte[1]].unidades[0] - 1;
  bien(plan.unidades[ultimaDelPrimero].pausa === PAUSAS.parte, 'pausa larga al acabar un capítulo');
  bien(plan.unidades.some((u) => u.pausa === PAUSAS.parrafo) && plan.unidades.some((u) => u.pausa === PAUSAS.frase), 'pausas de párrafo y de frase');
}
{
  const p2 = planificarLibro([{ titulo: 'IV', parrafos: ['***', 'Hola.', '—'] }, { titulo: '', parrafos: [] }, { titulo: 'Fin', parrafos: ['x'.repeat(1200)] }]);
  bien(p2.unidades[0].texto === 'cuatro.' && p2.unidades.filter((u) => u.parte === 0).length === 2, 'título romano y párrafos sin letras fuera: ' + p2.unidades.filter((u) => u.parte === 0).map((u) => u.texto).join(' | '));
  bien(p2.bloques[p2.inicioDeParte[1]].parte === 1, 'un capítulo vacío conserva su sitio');
  bien(p2.unidades.filter((u) => u.parte === 2 && !u.titulo).every((u) => u.texto.length <= 440), 'una ristra sin espacios se trocea');
  const conDic = planificarLibro(libro.capitulos, { diccionario: compilarDiccionario([{ de: 'Aurelia', a: 'Aurelía' }]) });
  bien(conDic.unidades.some((u) => u.texto.includes('Aurelía')) && !conDic.unidades.some((u) => u.texto.includes('Aurelia ')), 'el plan aplica las correcciones de pronunciación');
}
// Velocidad: un libro de un millón de letras.
{
  const caps = [];
  for (let i = 0; i < 235; i++) caps.push({ titulo: 'Capítulo ' + (i + 1), parrafos: libro.capitulos.flatMap((c) => c.parrafos) });
  const letras = caps.reduce((s, c) => s + c.parrafos.reduce((x, p) => x + p.length, 0), 0);
  const t0 = performance.now();
  const grande = planificarLibro(caps);
  const ms = performance.now() - t0;
  console.log(`plan de ${letras} letras: ${grande.unidades.length} unidades, ${grande.bloques.length} bloques, ${ms.toFixed(0)} ms`);
  bien(ms < 4000, 'un libro de un millón de letras se planifica en menos de 4 segundos');
}
console.log(fallos ? `HAY ${fallos} FALLOS de ${hechas}` : `Todo bien: ${hechas} comprobaciones`);
process.exit(fallos ? 1 : 0);
