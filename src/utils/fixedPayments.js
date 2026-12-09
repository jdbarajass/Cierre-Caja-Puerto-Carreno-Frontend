// Pagos de un gasto fijo (Cuentas → Gastos). Pruebas: fixedPayments.test.js.

// Varios pagos del mismo gasto fijo en un mes (sueldo por empleada, cuota por
// préstamo): solo lo que los distingue, cortando el comienzo común en un
// espacio ("Cuota Don Miguel (BBVA) · Préstamo de $37.000.000" -> "$37.000.000",
// "Sueldo Rita" -> "Rita"). Si no queda nada, el concepto completo.
export const distinctConcept = (p, all) => {
  const names = all.map(x => x.concept || '');
  let n = 0;
  while (names.every(s => s[n] !== undefined && s[n] === names[0][n])) n++;
  if (names.some(s => s.length === n)) n = 0; // uno es el comienzo de otro
  const cut = names[0].lastIndexOf(' ', n);
  const start = cut >= 0 && n > 0 ? cut + 1 : 0;
  return (p.concept || '').slice(start).replace(/^[·\-–—:,\s]+/, '') || p.concept;
};
