// Interruptor "los excedentes de QR suman" (solo Carreño, 2026-12-29). La regla
// la aplica el backend al enviar el cierre (app/services/qr_surplus.py); aquí
// solo se usa para que el formulario muestre el mismo total.
export const isUncountedQr = (exc, qrCounts) =>
  !qrCounts && exc.tipo === 'qr_transferencias' && exc.subtipo === 'qr';

const amount = (exc) => parseInt(exc.valor, 10) || 0;

export const sumExcedentes = (excedentes, qrCounts) =>
  excedentes.reduce((sum, exc) => sum + (isUncountedQr(exc, qrCounts) ? 0 : amount(exc)), 0);

export const uncountedQrTotal = (excedentes, qrCounts) =>
  excedentes.reduce((sum, exc) => sum + (isUncountedQr(exc, qrCounts) ? amount(exc) : 0), 0);
