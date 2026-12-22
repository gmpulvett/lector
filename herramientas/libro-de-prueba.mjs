// Saca a JSON el cuento de ejemplo, repartido en capítulos y párrafos, para fabricar los libros de prueba.
import { PARTES_EJEMPLO, TITULO_EJEMPLO } from '../js/texto-ejemplo.js';
const TITULOS = ['Capítulo 1. La torre', 'Capítulo 2. El registro', 'Capítulo 3. El forastero', 'Capítulo 4. Las voces nuevas',
  'Capítulo 5. La tormenta', 'Capítulo 6. Las cuentas', 'Capítulo 7. Lo que queda', 'Epílogo'];
const capitulos = PARTES_EJEMPLO.map((p, i) => {
  // Un párrafo por cada raya de diálogo o cada dos frases.
  const frases = p.texto.split(/(?<=[.?!»])\s+(?=[—¿¡«A-ZÁÉÍÓÚÑ])/u);
  const parrafos = [];
  let actual = [];
  for (const f of frases) {
    if (f.startsWith('—')) { if (actual.length) parrafos.push(actual.join(' ')); actual = []; parrafos.push(f); continue; }
    actual.push(f);
    if (actual.length === 2) { parrafos.push(actual.join(' ')); actual = []; }
  }
  if (actual.length) parrafos.push(actual.join(' '));
  return { titulo: TITULOS[i], parrafos };
});
process.stdout.write(JSON.stringify({ titulo: TITULO_EJEMPLO, autor: 'Aurelia Montenegro', capitulos }, null, 1));
