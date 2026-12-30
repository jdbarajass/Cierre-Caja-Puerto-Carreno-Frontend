// Pruebas de src/utils/addiCheck.js: `npm test`. Caso real del 29-dic-2026 (Carreño).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAddi, detailWithAddi } from './addiCheck.js';
import { compareTransfers, applyAlegraSplit } from './transferSplit.js';

const pago = (factura, key, valor) => ({ factura, key, label: key.toUpperCase(), valor });
const pagos = [pago('KPC5766', 'qr', 148000), pago('KPC5760', 'qr', 3044600), pago('KPC5761', 'addi', 369500), pago('KPC5762', 'efectivo', 90000)];
const detalle = [{ key: 'qr', total: 3192600 }, { key: 'addi', total: 369500 }];

test('encuentra la factura de Addi que quedó en QR', () => {
  const c = checkAddi(pagos, 517500);
  assert.equal(c.status, 'falta');
  assert.equal(c.diff, 148000);
  assert.deepEqual(c.candidates.map((x) => x.map((p) => p.factura)), [['KPC5766']]);
  assert.equal(c.from.key, 'qr');
});

test('un cierre copiado de Alegra: propone pasar el valor de QR a Addi y el total no cambia', () => {
  const form = { qr_julieth: '3192600', nequi_luz_helena: '', daviplata_jose: '', addi_datafono: '369500' };
  assert.equal(compareTransfers(detalle, form).mismatch, false); // así se pasó sin aviso
  const c = compareTransfers(detailWithAddi(detalle, checkAddi(pagos, 517500)), form);
  assert.equal(c.canApply, true);
  const nuevo = applyAlegraSplit(form, c);
  assert.equal(nuevo.qr_julieth, '3044600');
  assert.equal(nuevo.addi_datafono, '517500');
  // y ya no se ofrece volver a dejarlo como Alegra
  assert.equal(compareTransfers(detailWithAddi(detalle, checkAddi(pagos, 517500)), nuevo).mismatch, false);
});

test('coincide (o difiere por redondeo): no cambia nada', () => {
  assert.equal(checkAddi(pagos, 369500).status, 'ok');
  assert.equal(checkAddi(pagos, 369550).status, 'ok');
  assert.equal(detailWithAddi(detalle, checkAddi(pagos, 369500)), detalle);
});

test('la única venta de Addi quedó mal: Addi no venía en el detalle', () => {
  const solo = [pago('KPC1', 'nequi', 50000), pago('KPC2', 'nequi', 70000)];
  const d = detailWithAddi([{ key: 'nequi', total: 120000 }], checkAddi(solo, 50000));
  assert.deepEqual(d.map((x) => [x.key, x.total]), [['nequi', 70000], ['addi', 50000]]);
});

test('valor de Addi escrito con redondeo: se mueve lo de la factura y nada queda en negativo', () => {
  for (const reported of [147950, 148050]) {
    const d = detailWithAddi([{ key: 'qr', total: 148000 }], checkAddi([pago('A', 'qr', 148000)], reported));
    assert.deepEqual(d.map((x) => [x.key, x.total]), [['qr', 0], ['addi', 148000]]);
  }
});

test('dos facturas mal registradas', () => {
  const c = checkAddi([pago('A', 'qr', 30000), pago('B', 'qr', 45000), pago('C', 'qr', 99000)], 75000);
  assert.deepEqual(c.candidates.map((x) => x.map((p) => p.factura)), [['A', 'B']]);
});

test('no se sabe de qué cuenta sale: avisa pero no propone mover plata', () => {
  assert.equal(checkAddi(pagos, 400000).from, null);                                            // ninguna factura da
  assert.equal(checkAddi([pago('A', 'qr', 50000), pago('B', 'nequi', 50000)], 50000).from, null); // dos cuentas posibles
  assert.equal(checkAddi(pagos, 459500).from, null);                                            // quedó en efectivo
  assert.equal(detailWithAddi(detalle, checkAddi(pagos, 400000)), detalle);
});

test('en Alegra hay más Addi que en Addi: señala la factura, no mueve nada', () => {
  const c = checkAddi(pagos, 0);
  assert.equal(c.status, 'sobra');
  assert.equal(c.candidates[0][0].factura, 'KPC5761');
  assert.equal(c.from, null);
});

test('preconsulta sin los pagos: no se rompe', () => {
  assert.equal(checkAddi(undefined, 0).status, 'ok');
});
