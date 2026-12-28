// Ventana del aviso "No se registró el cierre de caja del <día>" (2026-12-28).
// Por cada día sin cierre: "Hacer el cierre" (lleva a la pantalla principal
// con ese día y ya hace la consulta a Alegra) y, solo para el admin, "Ese día
// no se abrió" (POST /api/cash_closing/closed-days): el aviso deja de pedirlo
// en la tienda activa. Antes el aviso de un día sin venta (25-dic) se quedaba
// para siempre.
import React, { useState } from 'react';
import { CalendarX2, X, ArrowRight, DoorClosed } from 'lucide-react';
import { markStoreClosedDay } from '../../services/api';
import { formatDateStringToColombiaDate } from '../../utils/dateUtils';
import useDialog from '../../hooks/useDialog';

const PendingClosingsDialog = ({ open, dates, canMarkClosed, onClose: onCloseProp, onDoClosing, onMarked }) => {
  const [confirming, setConfirming] = useState(null);   // fecha que pide confirmación
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  // Al cerrar se olvida una confirmación a medias: al volver a abrir empieza limpia
  const onClose = () => {
    if (busy) return;
    setConfirming(null);
    setError(null);
    onCloseProp();
  };
  const ref = useDialog(open, onClose);

  if (!open) return null;

  const markClosed = async (date) => {
    setBusy(true);
    setError(null);
    try {
      await markStoreClosedDay(date);
      setConfirming(null);
      onMarked(date);
    } catch (e) {
      setError(e.message || 'No se pudo marcar el día');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] overflow-y-auto">
      <div className="flex items-end sm:items-center justify-center min-h-full sm:p-4">
        <div className="fixed inset-0 bg-gray-950/50 backdrop-blur-[2px] animate-backdrop" onClick={onClose} />
        <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="dlg-pending-closings" tabIndex={-1}
          className="relative w-full bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl sm:max-w-lg animate-sheet max-h-[92dvh] overflow-y-auto overscroll-contain">
          <div className="px-5 pt-5 pb-3 flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center flex-shrink-0">
                <CalendarX2 className="w-5 h-5" />
              </span>
              <div>
                <h3 id="dlg-pending-closings" className="text-lg font-semibold text-gray-900 leading-snug">
                  {dates.length === 1 ? 'Día sin cierre de caja' : `${dates.length} días sin cierre de caja`}
                </h3>
                <p className="text-sm text-gray-600 mt-0.5">
                  {canMarkClosed
                    ? 'Haz el cierre de ese día o, si la tienda no abrió, márcalo para quitar el aviso.'
                    : 'Haz el cierre de ese día. Si la tienda no abrió, avísale al administrador.'}
                </p>
              </div>
            </div>
            <button aria-label="Cerrar" onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500">
              <X className="w-5 h-5" />
            </button>
          </div>

          <ul className="px-5 pb-4 space-y-2">
            {dates.map(date => (
              <li key={date} className="rounded-xl border border-gray-200 p-3">
                <p className="text-sm font-semibold text-gray-900">{formatDateStringToColombiaDate(date)}</p>
                {confirming === date ? (
                  <div className="mt-2 space-y-2">
                    <p className="text-sm text-gray-700">
                      ¿Seguro que la tienda no abrió ese día? El aviso deja de pedir este cierre.
                    </p>
                    <div className="flex gap-2">
                      <button onClick={() => markClosed(date)} disabled={busy}
                        className="flex-1 px-3 py-2 bg-gray-900 text-white rounded-lg text-sm font-medium hover:bg-gray-800 disabled:opacity-50">
                        {busy ? 'Guardando…' : 'Sí, no se abrió'}
                      </button>
                      <button onClick={() => setConfirming(null)} disabled={busy}
                        className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-2 flex flex-col sm:flex-row gap-2">
                    <button onClick={() => onDoClosing(date)} disabled={busy}
                      className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 bg-gray-900 text-white rounded-lg text-sm font-medium hover:bg-gray-800 disabled:opacity-50">
                      Hacer el cierre <ArrowRight className="w-4 h-4" />
                    </button>
                    {canMarkClosed && (
                      <button onClick={() => { setError(null); setConfirming(date); }} disabled={busy}
                        className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                        <DoorClosed className="w-4 h-4" /> Ese día no se abrió
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
          {error && <p role="alert" className="px-5 pb-4 text-sm text-red-700">{error}</p>}
        </div>
      </div>
    </div>
  );
};

export default PendingClosingsDialog;
