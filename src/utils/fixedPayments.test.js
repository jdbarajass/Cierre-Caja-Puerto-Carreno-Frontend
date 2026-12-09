// Pruebas de src/utils/fixedPayments.js: `npm test` (node --test, sin dependencias).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distinctConcept } from './fixedPayments.js';

const labels = (concepts) => {
  const all = concepts.map(concept => ({ concept }));
  return all.map(p => distinctConcept(p, all));
};

test('distinctConcept deja solo lo que distingue a cada pago', () => {
  assert.deepEqual(labels([
    'Cuota Don Miguel (BBVA) · Préstamo de $37.000.000',
    'Cuota Don Miguel (BBVA) · Préstamo de $10.000.000',
  ]), ['$37.000.000', '$10.000.000']);
  assert.deepEqual(labels(['Sueldo monica', 'Sueldo Rita']), ['monica', 'Rita']);
});

test('distinctConcept deja el concepto completo si son iguales o uno contiene al otro', () => {
  assert.deepEqual(labels(['Luz', 'Luz']), ['Luz', 'Luz']);
  assert.deepEqual(labels(['Agua', 'Agua extra']), ['Agua', 'Agua extra']);
  assert.deepEqual(labels(['Internet']), ['Internet']);
  assert.deepEqual(labels(['', 'Algo']), ['', 'Algo']);
});
