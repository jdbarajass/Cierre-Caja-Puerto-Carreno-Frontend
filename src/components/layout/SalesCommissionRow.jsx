// Comisión de las vendedoras en la tarjeta "Venta del mes" (2026-12-28).
// Si la venta del mes SUPERA el tope de la tienda (Carreño $120.000.000,
// Primavera $85.000.000) ganan pct % de la venta del mes. Antes del tope se
// muestra lo que ganarían, en gris, con lo que falta. La configuración la
// guarda el backend por tienda (app/services/sales_commission.py); solo el
// admin (no el de solo lectura) cambia el porcentaje y el tope con el lápiz.
import React, { useEffect, useState } from 'react';
import { Pencil, Check, X } from 'lucide-react';
import { getSalesCommission, saveSalesCommission } from '../../services/financeService';
import LiveMoneyInput from '../common/LiveMoneyInput';

const money = (v) => new Intl.NumberFormat('es-CO', {
  style: 'currency', currency: 'COP', minimumFractionDigits: 0, maximumFractionDigits: 0,
}).format(v || 0);

const pctText = (p) => `${Number(p).toLocaleString('es-CO', { maximumFractionDigits: 4 })} %`;

export default function SalesCommissionRow({ monthlySales, storeLabel, canEdit }) {
  const [config, setConfig] = useState(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [draftThreshold, setDraftThreshold] = useState('');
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
    setDraftThreshold(String(Math.round(config.threshold || 0)));
    setError('');
    setEditing(true);
  };

  const cancel = () => { setEditing(false); setError(''); };

  const save = async (e) => {
    e?.preventDefault();
    const value = Number(String(draft).trim().replace(',', '.'));
    if (!String(draft).trim() || Number.isNaN(value) || value < 0 || value > 100) {
      setError('Escribe un porcentaje entre 0 y 100');
      return;
    }
    const threshold = Number(draftThreshold);
    if (!draftThreshold || !(threshold > 0)) {
      setError('Escribe el tope de venta del mes (mayor que $ 0)');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const data = await saveSalesCommission({ pct: value, threshold });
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
          {!editing && (
            <>
              <span className="text-[11px] text-gray-500">{pctText(config.pct)}</span>
              {canEdit && (
                <button type="button" onClick={startEdit} aria-label="Cambiar el porcentaje y el tope de la comisión"
                  title="Cambiar el porcentaje y el tope"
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
      {editing && (
        <form onSubmit={save} className="mt-2 rounded-lg bg-gray-50 ring-1 ring-gray-900/[0.06] p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="commission-pct" className="text-[12px] text-gray-600">Porcentaje de la venta del mes</label>
            <span className="flex items-center gap-1">
              <input
                id="commission-pct"
                autoFocus
                inputMode="decimal"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape') cancel(); }}
                className="w-20 rounded-md border border-gray-300 bg-white px-1.5 py-0.5 text-right text-[13px] focus:outline-none focus:ring-2 focus:ring-blue-500"
                disabled={saving}
              />
              <span className="text-gray-500">%</span>
            </span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="commission-threshold" className="text-[12px] text-gray-600">Si la venta del mes supera</label>
            <span className="flex items-center gap-1">
              <span className="text-gray-500">$</span>
              <LiveMoneyInput
                id="commission-threshold"
                value={draftThreshold}
                onChange={setDraftThreshold}
                className="w-32 rounded-md border border-gray-300 bg-white px-1.5 py-0.5 text-right text-[13px] focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </span>
          </div>
          <div className="flex justify-end gap-2 pt-0.5">
            <button type="button" onClick={cancel} disabled={saving}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] text-gray-600 hover:bg-gray-100">
              <X className="w-3.5 h-3.5" /> Cancelar
            </button>
            <button type="submit" disabled={saving}
              className="inline-flex items-center gap-1 rounded-md bg-gray-900 px-2.5 py-1 text-[12px] font-medium text-white hover:bg-gray-800 disabled:opacity-50">
              <Check className="w-3.5 h-3.5" /> {saving ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </form>
      )}
      {!editing && (
        <p className="mt-0.5 text-right text-[11px] text-gray-500">
          {reached
            ? `Ganada: pasaron ${money(config.threshold)}`
            : `Si pasan ${money(config.threshold)} · faltan ${money(missing)}`}
        </p>
      )}
      {error && <p className="mt-0.5 text-right text-[11px] text-red-700" role="alert">{error}</p>}
    </div>
  );
}
