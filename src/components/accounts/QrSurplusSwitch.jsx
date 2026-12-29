// Interruptor de la tarjeta QR de Cuentas → Resumen (solo Carreño y solo el
// admin, 2026-12-29): decide si los excedentes de QR suman en los cierres que se
// envíen desde ese momento. Los cierres ya enviados y los saldos no cambian
// (backend: app/services/qr_surplus.py).
import React, { useEffect, useState } from 'react';
import { getQrSurplus, saveQrSurplus } from '../../services/financeService';

export default function QrSurplusSwitch() {
  const [config, setConfig] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    getQrSurplus()
      .then((data) => { if (alive) setConfig(data.qr_surplus); })
      .catch(() => { if (alive) setError('No se pudo cargar el interruptor de excedentes QR'); });
    return () => { alive = false; };
  }, []);

  if (error && !config) return <p role="alert" className="mt-3 text-xs text-red-700">{error}</p>;
  if (!config?.available) return null;

  const toggle = async () => {
    setSaving(true);
    setError('');
    try {
      const data = await saveQrSurplus(!config.counts);
      setConfig(data.qr_surplus);
    } catch (e) {
      setError(e.message || 'No se pudo guardar');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-3 rounded-lg bg-gray-50 border border-gray-200 px-3 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <span id="qr-surplus-label" className="text-xs font-medium text-gray-800">Sumar excedentes QR del cierre</span>
        <button
          type="button"
          role="switch"
          aria-checked={config.counts}
          aria-labelledby="qr-surplus-label"
          onClick={toggle}
          disabled={saving}
          className={`relative h-6 w-11 flex-shrink-0 rounded-full transition-colors disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 ${config.counts ? 'bg-emerald-600' : 'bg-gray-400'}`}
        >
          <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${config.counts ? 'translate-x-5' : ''}`} />
        </button>
      </div>
      <p className="mt-1 text-[11px] text-gray-600" role="status">
        <b>{config.counts ? 'Activado: sí suman.' : 'Desactivado: no suman.'}</b> Aplica a los cierres que se envíen desde ahora; los anteriores no cambian.
      </p>
      {error && <p role="alert" className="mt-1 text-[11px] text-red-700">{error}</p>}
    </div>
  );
}
