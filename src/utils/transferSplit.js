// Transferencias del cierre por cuenta (QR, Nequi, Daviplata, Addi) frente a los
// recibos de Alegra (`totales.transferencia.detalle` de la preconsulta).
// Misma regla que `comparar_transferencias_por_cuenta` del backend
// (app/services/cash_calculator.py): si cambia una, cambia la otra.

const ACCOUNTS = [
  { key: 'qr', label: 'QR', field: 'qr_julieth' },
  { key: 'nequi', label: 'Nequi', field: 'nequi_luz_helena' },
  { key: 'daviplata', label: 'Daviplata', field: 'daviplata_jose' },
  { key: 'addi', label: 'Addi', field: 'addi_datafono' },
];
const TOLERANCE = 100; // igual que la validación del cierre

const toInt = (value) => parseInt(value, 10) || 0;

/**
 * @param {Array<{key: string, total: number}>|undefined} detalle
 * @param {Object} metodosPago - campos del formulario (texto con solo dígitos)
 * @returns {null | {rows, alegraTotal, registradoTotal, sinCuenta, totalMatches, mismatch, canApply, signature}}
 *   null = Alegra no mandó el detalle. `mismatch` = algo está en otra cuenta.
 *   `canApply` = se puede separar como dice Alegra (mismo total y todo con cuenta).
 */
export const compareTransfers = (detalle, metodosPago) => {
  if (!Array.isArray(detalle)) return null;
  const alegra = {};
  detalle.forEach((d) => { alegra[d.key] = (alegra[d.key] || 0) + (Number(d.total) || 0); });

  const rows = ACCOUNTS.map(({ key, label, field }) => ({
    key, label, field, alegra: alegra[key] || 0, registrado: toInt(metodosPago[field]),
  }));
  const alegraTotal = Object.values(alegra).reduce((sum, v) => sum + v, 0);
  const sinCuenta = alegraTotal - rows.reduce((sum, r) => sum + r.alegra, 0);
  const registradoTotal = rows.reduce((sum, r) => sum + r.registrado, 0);

  // Lo que Alegra dejó sin cuenta puede ser de cualquiera: explica lo que sobra, nunca lo que falta
  const falta = rows.some((r) => r.registrado - r.alegra <= -TOLERANCE);
  const sobra = rows.reduce((sum, r) => sum + Math.max(0, r.registrado - r.alegra), 0);
  const mismatch = falta || sobra - sinCuenta >= TOLERANCE;
  const totalMatches = Math.abs(registradoTotal - alegraTotal) < TOLERANCE;

  return {
    rows, alegraTotal, registradoTotal, sinCuenta, totalMatches, mismatch,
    canApply: mismatch && totalMatches && sinCuenta === 0,
    // Identifica esta comparación: si cambia un valor, se vuelve a preguntar
    signature: rows.map((r) => `${r.alegra}/${r.registrado}`).join('|'),
  };
};

/** Copia de `metodosPago` con las transferencias repartidas como dice Alegra (lo demás queda igual). */
export const applyAlegraSplit = (metodosPago, comparison) => ({
  ...metodosPago,
  ...Object.fromEntries(comparison.rows.map((r) => [r.field, r.alegra ? String(r.alegra) : ''])),
});
