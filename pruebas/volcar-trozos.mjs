// Escribe el plan de lectura del texto de ejemplo en JSON (para las pruebas en Python).
import { planificar } from '../js/normalizar.js';
import { PARTES_EJEMPLO } from '../js/texto-ejemplo.js';
import { writeFileSync } from 'node:fs';
const plan = planificar(PARTES_EJEMPLO);
writeFileSync(process.argv[2], JSON.stringify(plan, null, 1));
console.log(plan.unidades.length, 'unidades,', plan.bloques.length, 'bloques');
