// Voces locales que ofrece la prueba. Los archivos de cada modelo están en voces/modelos.json.
// ganancia: ajuste de volumen para que todas suenen igual de fuerte (medido en las pruebas).

export const GRUPOS = [
  {
    id: 'supertonic',
    titulo: 'Supertonic 3',
    nota: 'Diez voces en una sola descarga de 145 megas. Es el modelo más nuevo y natural. Exige más al teléfono y alguna vez pronuncia mal una palabra.',
  },
  {
    id: 'piper',
    titulo: 'Piper',
    nota: 'Siete voces; cada una se descarga aparte, entre 63 y 114 megas. Suenan algo más artificiales, pero son ligeras y pronuncian siempre igual.',
  },
];

// Orden de las Piper: de la que mejor se entiende a la que peor, según las pruebas.
export const VOCES = [
  { id: 'st-f1', grupo: 'supertonic', modelo: 'supertonic3', sid: 0, ganancia: 1.3, nombre: 'Supertonic, mujer 1' },
  { id: 'st-f2', grupo: 'supertonic', modelo: 'supertonic3', sid: 1, ganancia: 1.3, nombre: 'Supertonic, mujer 2' },
  { id: 'st-f3', grupo: 'supertonic', modelo: 'supertonic3', sid: 2, ganancia: 1.4, nombre: 'Supertonic, mujer 3' },
  { id: 'st-f4', grupo: 'supertonic', modelo: 'supertonic3', sid: 3, ganancia: 1.3, nombre: 'Supertonic, mujer 4' },
  { id: 'st-f5', grupo: 'supertonic', modelo: 'supertonic3', sid: 4, ganancia: 1.3, nombre: 'Supertonic, mujer 5' },
  { id: 'st-m1', grupo: 'supertonic', modelo: 'supertonic3', sid: 5, ganancia: 1.35, nombre: 'Supertonic, hombre 1' },
  { id: 'st-m2', grupo: 'supertonic', modelo: 'supertonic3', sid: 6, ganancia: 1.2, nombre: 'Supertonic, hombre 2' },
  { id: 'st-m3', grupo: 'supertonic', modelo: 'supertonic3', sid: 7, ganancia: 1.25, nombre: 'Supertonic, hombre 3' },
  { id: 'st-m4', grupo: 'supertonic', modelo: 'supertonic3', sid: 8, ganancia: 1.25, nombre: 'Supertonic, hombre 4' },
  { id: 'st-m5', grupo: 'supertonic', modelo: 'supertonic3', sid: 9, ganancia: 1.25, nombre: 'Supertonic, hombre 5' },
  { id: 'pi-claude', grupo: 'piper', modelo: 'piper-claude', sid: 0, ganancia: 1.05, nombre: 'Claude, mujer, México' },
  { id: 'pi-sharvard-m', grupo: 'piper', modelo: 'piper-sharvard', sid: 1, ganancia: 1.0, nombre: 'Sharvard, mujer, España' },
  { id: 'pi-sharvard-h', grupo: 'piper', modelo: 'piper-sharvard', sid: 0, ganancia: 1.35, nombre: 'Sharvard, hombre, España' },
  { id: 'pi-miro', grupo: 'piper', modelo: 'piper-miro', sid: 0, ganancia: 4.0, nombre: 'Miro, hombre, España' },
  { id: 'pi-davefx', grupo: 'piper', modelo: 'piper-davefx', sid: 0, ganancia: 0.63, nombre: 'Dave, hombre, España' },
  { id: 'pi-ald', grupo: 'piper', modelo: 'piper-ald', sid: 0, ganancia: 0.68, nombre: 'Ald, voz joven, México' },
  { id: 'pi-daniela', grupo: 'piper', modelo: 'piper-daniela', sid: 0, ganancia: 1.55, nombre: 'Daniela, mujer, Argentina' },
];

// Pasos de cálculo de Supertonic: más pasos, más fiel al texto y más lento.
// Se empieza por el primero; si el teléfono no llega a tiempo real, se baja al siguiente.
export const PASOS_SUPERTONIC = [8, 6, 5];

export const VELOCIDADES = [0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.6, 1.8, 2];
