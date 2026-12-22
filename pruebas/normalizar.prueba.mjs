// Pruebas del normalizador de texto. Uso: node pruebas/normalizar.prueba.mjs
import { normalizarTexto, numeroALetras, partirEnFrases, planificar } from '../js/normalizar.js';
import { PARTES_EJEMPLO } from '../js/texto-ejemplo.js';

let fallos = 0, total = 0;
function igual(real, esperado, nombre) {
  total++;
  if (real !== esperado) { fallos++; console.log(`FALLO ${nombre}\n  esperado: ${esperado}\n  real:     ${real}`); }
}
const N = [[0,'cero'],[1,'uno'],[15,'quince'],[16,'dieciséis'],[21,'veintiuno'],[22,'veintidós'],[30,'treinta'],[31,'treinta y uno'],
  [99,'noventa y nueve'],[100,'cien'],[101,'ciento uno'],[147,'ciento cuarenta y siete'],[200,'doscientos'],[555,'quinientos cincuenta y cinco'],
  [1000,'mil'],[1001,'mil uno'],[1923,'mil novecientos veintitrés'],[1987,'mil novecientos ochenta y siete'],[2000,'dos mil'],[2026,'dos mil veintiséis'],
  [3200,'tres mil doscientos'],[21000,'veintiún mil'],[58412,'cincuenta y ocho mil cuatrocientos doce'],[100000,'cien mil'],
  [1000000,'un millón'],[2500000,'dos millones quinientos mil'],[1000000000,'mil millones']];
for (const [n, t] of N) igual(numeroALetras(n), t, 'número ' + n);
igual(numeroALetras(21, 'un'), 'veintiún', '21 un');
igual(numeroALetras(201, 'una'), 'doscientas una', '201 una');

const T = [
  ['una biblioteca de 3.200 volúmenes', 'una biblioteca de tres mil doscientos volúmenes'],
  ['empieza el 14 de marzo de 1923 y termina el 2 de noviembre de 1987.', 'empieza el catorce de marzo de mil novecientos veintitrés y termina el dos de noviembre de mil novecientos ochenta y siete.'],
  ['En esos 64 años se anotaron 58.412 préstamos.', 'En esos sesenta y cuatro años se anotaron cincuenta y ocho mil cuatrocientos doce préstamos.'],
  ['de 8:30 a 13:00 y de 16:00 a 19:45; los domingos', 'de ocho treinta a trece horas y de dieciséis horas a diecinueve cuarenta y cinco; los domingos'],
  ['La cuota costaba 2,50 pesetas al mes, y el Sr. Ibáñez', 'La cuota costaba dos coma cincuenta pesetas al mes, y el señor Ibáñez'],
  ['bajaron un 10 %, luego un 25 %, y', 'bajaron un diez por ciento, luego un veinticinco por ciento, y'],
  ['—¿Y usted ha leído todos estos libros? —preguntó un día un forastero.', '¿Y usted ha leído todos estos libros? preguntó un día un forastero.'],
  ['—Todos no —respondió Aurelia, sin levantar la vista—. Solo los que me han hecho falta.', 'Todos no, respondió Aurelia, sin levantar la vista. Solo los que me han hecho falta.'],
  ['alguien escribió: «Aquí no se multa a nadie; se le recomienda otro libro».', 'alguien escribió: Aquí no se multa a nadie; se le recomienda otro libro.'],
  ['no correr en los finales... y, sobre todo, no fingir.', 'no correr en los finales, y, sobre todo, no fingir.'],
  ['Se fue... Nadie lo vio.', 'Se fue. Nadie lo vio.'],
  ['Tenía 21 libros y 1 perro.', 'Tenía veintiún libros y un perro.'],
  ['Había 21 personas y 200 páginas.', 'Había veintiuna personas y doscientas páginas.'],
  ['El 1 de mayo. Página 21.', 'El uno de mayo. Página veintiuno.'],
  ['Corrió 5 km en 1 km/h a 20 °C.', 'Corrió cinco kilómetros en un kilómetro por hora a veinte grados.'],
  ['Cuesta 15 € y pesa 2,5 kg.', 'Cuesta quince euros y pesa dos coma cinco kilos.'],
  ['Vea las páginas 12-15 (cap. 3).', 'Vea las páginas doce a quince, capítulo tres.'],
  ['Trajo pan, vino, etc. Después se fue.', 'Trajo pan, vino, etcétera. Después se fue.'],
  ['Nació el 14/03/1923.', 'Nació el catorce de marzo de mil novecientos veintitrés.'],
  ['Llame al 600123456.', 'Llame al seis cero cero uno dos tres cuatro cinco seis.'],
  ['El 1.º y la 2.ª.', 'El primero y la segunda.'],
  ['Pi vale 3,14159 y en México 3.5.', 'Pi vale tres coma uno cuatro uno cinco nueve y en México tres punto cinco.'],
  ['Ganó $1,250,000 en EE. UU. Luego volvió.', 'Ganó un millón doscientos cincuenta mil dólares en Estados Unidos. Luego volvió.'],
  ['¡¡Nadie bajaba!! ¿¿Seguro??', '¡¡Nadie bajaba! ¿¿Seguro?'],
];
for (const [a, b] of T) igual(normalizarTexto(a), b, a);

igual(JSON.stringify(partirEnFrases('Hola. ¿Qué tal? Bien, gracias. El señor J. R. Jiménez llegó. Fin')),
  JSON.stringify(['Hola.', '¿Qué tal?', 'Bien, gracias.', 'El señor J. R. Jiménez llegó.', 'Fin']), 'frases');

const plan = planificar(PARTES_EJEMPLO);
igual(plan.bloques.filter((b, i) => i === 0 || plan.bloques[i - 1].parte !== b.parte).length, PARTES_EJEMPLO.length, 'cada parte empieza bloque');
igual(plan.bloques.flatMap((b) => b.unidades).join(','), plan.unidades.map((u, i) => i).join(','), 'los bloques cubren todas las unidades en orden');
igual(plan.unidades.every((u) => u.texto.length > 0 && u.texto.length <= 290), true, 'unidades de tamaño razonable');
if (process.argv.includes('--ver')) {
  plan.bloques.forEach((b, i) => {
    console.log(`\nBloque ${i} (parte ${b.parte + 1}, ${b.letras} letras)`);
    for (const u of b.unidades) console.log(`   [${plan.unidades[u].texto.length}, pausa ${plan.unidades[u].pausa}] ${plan.unidades[u].texto}`);
  });
  console.log(`\n${plan.unidades.length} unidades, ${plan.bloques.length} bloques`);
}
console.log(fallos ? `${fallos} fallos de ${total}` : `Todo bien: ${total} comprobaciones`);
process.exit(fallos ? 1 : 0);
