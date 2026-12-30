// Ventana del aviso de Addi (pending-dates.addi_checks, 2026-12-30): días en
// que lo vendido según Addi no coincide con Alegra, o que quedaron sin revisar.
// El aviso se quita solo al corregir el medio de pago en Alegra o en Cuentas →
// Mes; aquí solo se escribe (o el admin corrige) el valor que dice Addi.
import React, { useState } from 'react';
import { CreditCard, X } from 'lucide-react';
import { saveAddiReported } from '../../services/api';
import { formatDateStringToColombiaDate } from '../../utils/dateUtils';
import useDialog from '../../hooks/useDialog';
import LiveMoneyInput from '../common/LiveMoneyInput';

const money = (n) => `$${Math.round(n).toLocaleString('es-CO')}`;

const AddiChecksDialog = ({ open, checks, isAdmin, readOnly, onClose, onSaved, onGoToMonth }) => {
  const [values, setValues] = useState({});       // fecha -> texto escrito
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const ref = useDialog(open, onClose);

  if (!open) return null;

  const save = async (date) => {
    setBusy(date);
    setError(null);
    try {
      await saveAddiReported(date, parseInt(values[date], 10) || 0);
      setValues((prev) => ({ ...prev, [date]: '' }));
      await onSaved();
    } catch (e) {
      setError(e.message || 'No se pudo guardar');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] overflow-y-auto">
      <div className="flex items-end sm:items-center justify-center min-h-full sm:p-4">
        <div className="fixed inset-0 bg-gray-950/50 backdrop-blur-[2px] animate-backdrop" onClick={onClose} />
        <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="dlg-addi" tabIndex={-1}
          className="relative w-full bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl sm:max-w-lg animate-sheet max-h-[92dvh] overflow-y-auto overscroll-contain">
          <div className="px-5 pt-5 pb-3 flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center flex-shrink-0">
                <CreditCard className="w-5 h-5" />
              </span>
              <h3 id="dlg-addi" className="text-lg font-semibold text-gray-900 leading-snug pt-1.5">Ventas de Addi por revisar</h3>
            </div>
            <button aria-label="Cerrar" onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500">
              <X className="w-5 h-5" />
            </button>
          </div>

          <ul className="px-5 pb-4 space-y-2">
            {checks.map((c) => {
              const pending = c.status === 'sin_revisar';
              return (
                <li key={c.date} className="rounded-xl border border-gray-200 p-3 text-sm text-gray-800">
                  <p className="font-semibold text-gray-900">{formatDateStringToColombiaDate(c.date)}</p>
                  {pending ? (
                    <p className="mt-1">No se revisó Addi al hacer el cierre.</p>
                  ) : (
                    <div className="mt-1 space-y-1">
                      <p>Addi {money(c.reportado)}, Alegra {money(c.alegra)}: {c.diferencia > 0 ? 'faltan' : 'sobran'} <b>{money(Math.abs(c.diferencia))}</b> en la cuenta de Addi.</p>
                      {c.candidatas.length > 0 && (
                        <p>Por el valor, puede ser {c.candidatas.slice(0, 4).map((x) => `${x.factura} (quedó en ${x.label})`).join(' o ')}.</p>
                      )}
                      {isAdmin ? (
                        <>
                          <p>
                            Corrige el medio de pago en Alegra <b>o</b> en Cuentas → Mes, solo en uno de los dos.
                            Si el cierre ya pasó a Cuentas con la plata en otra cuenta, ajusta también ese saldo.
                          </p>
                          <button onClick={onGoToMonth} className="min-h-[44px] font-semibold text-gray-900 underline">Ir a Cuentas → Mes</button>
                        </>
                      ) : !readOnly && <p>Si puedes, corrige el medio de pago en Alegra. Si no, avísale al administrador.</p>}
                    </div>
                  )}
                  {!readOnly && (pending || isAdmin) && (
                    <div className="mt-2">
                      <label htmlFor={`addi-${c.date}`} className="block text-xs text-gray-600">
                        {pending ? '¿Cuánto se vendió ese día según Addi? (0 si no hubo)' : '¿El valor de Addi quedó mal escrito? Corrígelo:'}
                      </label>
                      <div className="mt-1 flex gap-2">
                        <LiveMoneyInput id={`addi-${c.date}`} value={values[c.date] || ''} placeholder={pending ? '0' : ''}
                          onChange={(v) => setValues((prev) => ({ ...prev, [c.date]: v }))}
                          className="flex-1 min-w-0 h-11 border border-gray-300 rounded-lg px-3 text-base tabular-nums focus:outline-none focus:ring-2 focus:ring-gray-400" />
                        <button onClick={() => save(c.date)} disabled={!values[c.date] || busy !== null}
                          className="h-11 px-4 rounded-lg bg-gray-900 text-white font-semibold hover:bg-gray-800 disabled:opacity-50">
                          {busy === c.date ? 'Guardando…' : 'Guardar'}
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {error && <p role="alert" className="px-5 pb-4 text-sm text-red-700">{error}</p>}
        </div>
      </div>
    </div>
  );
};

export default AddiChecksDialog;
