// Cuento de ejemplo («El faro de los libros»), para probar la aplicación sin buscar un archivo.
import { PARTES_EJEMPLO, TITULO_EJEMPLO } from './texto-ejemplo.js';

const TITULOS = ['Capítulo 1. La torre', 'Capítulo 2. El registro', 'Capítulo 3. El forastero', 'Capítulo 4. Las voces nuevas',
  'Capítulo 5. La tormenta', 'Capítulo 6. Las cuentas', 'Capítulo 7. Lo que queda', 'Epílogo'];

export function cuentoDeEjemplo() {
  const capitulos = PARTES_EJEMPLO.map((parte, i) => {
    // Cada intervención del diálogo es un párrafo; el resto, párrafos de dos o tres frases.
    const parrafos = [];
    for (const trozo of parte.texto.split(/\s+(?=—[¿¡\p{Lu}])/u)) {
      if (trozo.startsWith('—')) { parrafos.push(trozo); continue; }
      const frases = trozo.replace(/([.?!»])\s+(?=[¿¡«\p{Lu}])/gu, '$1\u0001').split('\u0001');
      for (let k = 0; k < frases.length; k += 3) parrafos.push(frases.slice(k, k + 3).join(' '));
    }
    return { titulo: TITULOS[i] || `Capítulo ${i + 1}`, parrafos, letras: parrafos.reduce((s, p) => s + p.length, 0) };
  });
  return {
    titulo: TITULO_EJEMPLO, autor: 'Cuento de ejemplo', formato: 'ejemplo', capitulos,
    letras: capitulos.reduce((s, c) => s + c.letras, 0), avisos: [],
  };
}
