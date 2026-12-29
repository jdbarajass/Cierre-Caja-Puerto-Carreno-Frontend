import test from 'node:test';
import assert from 'node:assert/strict';
import { sumExcedentes, uncountedQrTotal } from './qrSurplus.js';

const EXC = [
  { tipo: 'efectivo', subtipo: '', valor: '600' },
  { tipo: 'qr_transferencias', subtipo: 'qr', valor: '5000' },
  { tipo: 'qr_transferencias', subtipo: 'nequi', valor: '700' },
  { tipo: 'datafono', subtipo: '', valor: '' },
];

test('apagado: solo el QR queda por fuera del total', () => {
  assert.equal(sumExcedentes(EXC, false), 1300);
  assert.equal(uncountedQrTotal(EXC, false), 5000);
});

test('prendido: todo suma como siempre', () => {
  assert.equal(sumExcedentes(EXC, true), 6300);
  assert.equal(uncountedQrTotal(EXC, true), 0);
});
