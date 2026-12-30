// Venta de Addi que en Alegra quedó en otra cuenta (caso real: 29-dic-2026,
// KPC5766 por $148.000 en QR). Compara lo que dice Addi con los recibos de
// Alegra de la preconsulta (`pagos_facturas`) y busca la factura por el valor.
// El aviso que queda después del cierre lo calcula el backend (addi_check.py).

const TOLERANCE = 100; // igual que la validación del cierre
const MOVABLE = ['qr', 'nequi', 'daviplata']; // cuentas del formulario de transferencias

const near = (a, b) => Math.abs(a - b) < TOLERANCE;

/** Facturas (una, o dos si ninguna sola da) que explican la diferencia: [[pago], [pago, pago]...] */
export const findCandidates = (pagos, amount) => {
  const single = pagos.filter((p) => near(p.valor, amount)).map((p) => [p]);
  if (single.length) return single;
  const pairs = [];
  pagos.forEach((a, i) => pagos.slice(i + 1).forEach((b) => {
    if (near(a.valor + b.valor, amount)) pairs.push([a, b]);
  }));
  return pairs;
};

/**
 * @param {Array<{factura, key, label, valor}>|undefined} pagos - de la preconsulta
 * @param {number} reported - cuánto se vendió según Addi
 * @returns {{status: 'ok'|'falta'|'sobra', alegra, reported, diff, candidates, from}}
 *   'falta' = hay venta de Addi en otro medio. `from` = la cuenta de la que
 *   sale (solo si todas las candidatas están en la misma) y cuánto vale, o null.
 */
export const checkAddi = (pagos, reported) => {
  const list = pagos || [];
  const alegra = list.filter((p) => p.key === 'addi').reduce((sum, p) => sum + p.valor, 0);
  const diff = reported - alegra;
  if (near(reported, alegra)) return { status: 'ok', alegra, reported, diff, candidates: [], from: null };
  const status = diff > 0 ? 'falta' : 'sobra';
  const candidates = findCandidates(list.filter((p) => (p.key !== 'addi') === (diff > 0)), Math.abs(diff));
  const keys = new Set(candidates.flat().map((p) => p.key));
  const [key] = keys;
  const from = status === 'falta' && keys.size === 1 && MOVABLE.includes(key)
    ? { key, label: candidates[0][0].label, valor: candidates[0].reduce((sum, p) => sum + p.valor, 0) } : null;
  return { status, alegra, reported, diff, candidates, from };
};

/**
 * Detalle de transferencias de Alegra con la venta de Addi ya en su sitio (si se
 * sabe de dónde sale). Mueve el valor de la factura, no la diferencia: con un
 * redondeo en lo escrito, la otra cuenta quedaría mal (hasta en negativo).
 */
export const detailWithAddi = (detalle, check) => {
  if (!Array.isArray(detalle) || !check?.from) return detalle;
  const rows = detalle.map((d) => (d.key === check.from.key ? { ...d, total: d.total - check.from.valor } : d));
  return rows.some((d) => d.key === 'addi')
    ? rows.map((d) => (d.key === 'addi' ? { ...d, total: d.total + check.from.valor } : d))
    : [...rows, { key: 'addi', label: 'Addi', total: check.from.valor }];
};
