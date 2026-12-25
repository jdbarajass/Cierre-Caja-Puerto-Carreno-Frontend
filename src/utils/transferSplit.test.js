// Pruebas de src/utils/transferSplit.js: `npm test`. Valores reales del 24-dic-2026.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareTransfers, applyAlegraSplit } from './transferSplit.js';

const vacio = { qr_julieth: '', nequi_luz_helena: '', daviplata_jose: '', addi_datafono: '', tarjeta_debito: '219700', tarjeta_credito: '' };
const primavera = [{ key: 'qr', total: 1779810 }, { key: 'nequi', total: 3741265 }];
const carreno = [{ key: 'qr', total: 8772520 }, { key: 'addi', total: 197300 }];

test('todo en QR: propone separar y al aplicarlo queda como Alegra sin tocar las tarjetas', () => {
  const form = { ...vacio, qr_julieth: '5521075' };
  const c = compareTransfers(primavera, form);
  assert.equal(c.mismatch, true);
  assert.equal(c.canApply, true);
  const nuevo = applyAlegraSplit(form, c);
  assert.deepEqual(nuevo, { ...vacio, qr_julieth: '1779810', nequi_luz_helena: '3741265' });
  assert.equal(compareTransfers(primavera, nuevo).mismatch, false);
});

test('ya viene separado: no propone nada', () => {
  const c = compareTransfers(primavera, { ...vacio, qr_julieth: '1779810', nequi_luz_helena: '3741265' });
  assert.equal(c.mismatch, false);
  assert.equal(c.canApply, false);
});

test('diferencias de redondeo menores a $100 no molestan', () => {
  assert.equal(compareTransfers(primavera, { ...vacio, qr_julieth: '1779800', nequi_luz_helena: '3741275' }).mismatch, false);
});

test('Addi y QR (los $12.400 de Carreño): pregunta, no decide', () => {
  const c = compareTransfers(carreno, { ...vacio, qr_julieth: '8784920', addi_datafono: '184900' });
  assert.equal(c.canApply, true);
});

test('el total no coincide: no se ofrece separar', () => {
  const c = compareTransfers(primavera, { ...vacio, qr_julieth: '5000000' });
  assert.equal(c.totalMatches, false);
  assert.equal(c.canApply, false);
});

test('ventas sin cuenta en Alegra: nunca separa solo; avisa solo si no se explica', () => {
  const detalle = [{ key: 'qr', total: 100000 }, { key: 'sin_identificar', total: 50000 }];
  const explicado = compareTransfers(detalle, { ...vacio, qr_julieth: '150000' });
  assert.equal(explicado.mismatch, false);
  const falta = compareTransfers(detalle, { ...vacio, nequi_luz_helena: '150000' });
  assert.equal(falta.mismatch, true);
  assert.equal(falta.canApply, false);
  // BBVA, Bold, SisteCrédito no tienen casilla en el cierre: cuentan como sin cuenta
  assert.equal(compareTransfers([{ key: 'bbva', total: 5000 }], vacio).sinCuenta, 5000);
});

test('sin detalle de Alegra o sin transferencias: nada que preguntar', () => {
  assert.equal(compareTransfers(undefined, vacio), null);
  assert.equal(compareTransfers([], vacio).mismatch, false);
});

test('si cambia un valor, cambia la firma (se vuelve a preguntar)', () => {
  const a = compareTransfers(primavera, { ...vacio, qr_julieth: '5521075' });
  const b = compareTransfers(primavera, { ...vacio, qr_julieth: '5521000', nequi_luz_helena: '75' });
  assert.notEqual(a.signature, b.signature);
});
