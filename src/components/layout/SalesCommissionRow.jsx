// Comisión de las vendedoras en la tarjeta "Venta del mes" (2026-12-28).
// Si la venta del mes SUPERA el tope de la tienda (Carreño $120.000.000,
// Primavera $85.000.000) ganan pct % de la venta del mes. Antes del tope se
// muestra lo que ganarían, en gris, con lo que falta. La configuración la
// guarda el backend por tienda (app/services/sales_commission.py); solo el
// admin (no el de solo lectura) cambia el porcentaje con el lápiz.
import React, { useEffect, useState } from 'react';
import { Pencil, Check, X } from 'lucide-react';
import { getSalesCommission, saveSalesCommissionPct } from '../../services/financeService';

const money = (v) => new Intl.NumberFormat('es-CO', {
  style: 'currency', currency: 'COP', minimumFractionDigits: 0, maximumFractionDigits: 0,
}).format(v || 0);

const pctText = (p) => `${Number(p).toLocaleString('es-CO', { maximumFractionDigits: 4 })} %`;

export default function SalesCommissionRow({ monthlySales, storeLabel, canEdit }) {
  const [config, setConfig] = useState(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    getSalesCommission()
      .then((data) => { if (alive) setConfig(data.commission); })
      .catch(() => { if (alive) setConfig(null); });
    return () => { alive = false; };
  }, []);

  if (!config) return null;

  const sales = Number(monthlySales) || 0;
  const commission = Math.round(sales * (Number(config.pct) || 0) / 100);
  const reached = sales > config.threshold;
  const missing = Math.max(0, config.threshold - sales);

  const startEdit = () => {
    setDraft(String(config.pct).replace('.', ','));
    setError('');
    setEditing(true);
  };

  const save = async (e) => {
    e?.preventDefault();
    const value = Number(String(draft).trim().replace(',', '.'));
    if (!String(draft).trim() || Number.isNaN(value) || value < 0 || value > 100) {
      setError('Escribe un porcentaje entre 0 y 100');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const data = await saveSalesCommissionPct(value);
      setConfig(data.commission);
      setEditing(false);
    } catch (err) {
      setError(err.message || 'No se pudo guardar');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="text-[13px]">
      <div className="flex items-center justify-between gap-3">
        <dt className="text-gray-500">Comisión {storeLabel}</dt>
        <dd className="flex items-center gap-2">
          {editing ? (
            <form onSubmit={save} className="flex items-center gap-1">
              <input
                autoFocus
                inputMode="decimal"
                aria-label="Porcentaje de comisión"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape') setEditing(false); }}
                className="w-16 rounded-md border border-gray-300 px-1.5 py-0.5 text-right text-[13px] focus:outline-none focus:ring-2 focus:ring-blue-500"
                disabled={saving}
              />
              <span className="text-gray-500">%</span>
              <button type="submit" disabled={saving} aria-label="Guardar porcentaje"
                className="rounded p-1 text-green-700 hover:bg-green-50 disabled:opacity-50">
                <Check className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => setEditing(false)} disabled={saving} aria-label="Cancelar"
                className="rounded p-1 text-gray-500 hover:bg-gray-100">
                <X className="w-3.5 h-3.5" />
              </button>
            </form>
          ) : (
            <>
              <span className="text-[11px] text-gray-500">{pctText(config.pct)}</span>
              {canEdit && (
                <button type="button" onClick={startEdit} aria-label="Cambiar el porcentaje de comisión"
                  title="Cambiar el porcentaje"
                  className="rounded p-0.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100">
                  <Pencil className="w-3 h-3" />
                </button>
              )}
              <span className={`font-semibold tabular-nums ${reached ? 'text-green-700' : 'text-gray-400'}`}>
                {money(commission)}
              </span>
            </>
          )}
        </dd>
      </div>
      <p className="mt-0.5 text-right text-[11px] text-gray-500">
        {reached
          ? `Ganada: pasaron ${money(config.threshold)}`
          : `Si pasan ${money(config.threshold)} · faltan ${money(missing)}`}
      </p>
      {error && <p className="mt-0.5 text-right text-[11px] text-red-700" role="alert">{error}</p>}
    </div>
  );
}
