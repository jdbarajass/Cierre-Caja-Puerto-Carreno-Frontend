import React, { useState } from 'react';
import LiveMoneyInput from './LiveMoneyInput';

/**
 * Pregunta al confirmar el cierre: cuánto se vendió ese día según Addi. Es el
 * único dato que no sale de Alegra, y por eso el que descubre una venta de
 * Addi registrada en otra cuenta (utils/addiCheck.js).
 *
 * @param {null | {reported: number} | {skipped: true}} answer
 * @param {Object|null} check - resultado de checkAddi (null si no hay respuesta con valor)
 * @param {(answer: Object|null) => void} onAnswer
 * @param {() => void} onRefresh - volver a consultar Alegra
 */
const AddiQuestion = ({ answer, check, formatCurrency, onAnswer, onRefresh, refreshing }) => {
  const [value, setValue] = useState(answer?.reported != null ? String(answer.reported) : '');
  const answerWith = (raw) => { setValue(raw); onAnswer({ reported: parseInt(raw, 10) || 0 }); };

  return (
    <div className="mb-6 rounded-xl border border-gray-200 p-4 text-left">
      <label htmlFor="addi-reportado" className="block text-sm font-semibold text-gray-900">
        ¿Cuánto se vendió ese día según Addi?
      </label>
      <p className="mt-0.5 text-xs text-gray-600">Míralo en Addi, no en Alegra.</p>
      <div className="mt-2 flex gap-2">
        <LiveMoneyInput
          id="addi-reportado" value={value}
          onChange={(v) => { setValue(v); onAnswer(null); }}
          className="flex-1 min-w-0 h-11 border border-gray-300 rounded-lg px-3 text-base tabular-nums focus:outline-none focus:ring-2 focus:ring-gray-400"
        />
        <button type="button" onClick={() => answerWith(value)} disabled={!value}
          className="h-11 px-4 rounded-lg bg-gray-900 text-white text-sm font-semibold hover:bg-gray-800 transition-colors disabled:opacity-50">
          Revisar
        </button>
      </div>
      {!answer && (
        <div className="mt-2 flex flex-wrap gap-x-4">
          <button type="button" onClick={() => answerWith('0')} className="min-h-[44px] text-sm font-medium text-gray-800 underline">
            No hubo ventas por Addi
          </button>
          <button type="button" onClick={() => { setValue(''); onAnswer({ skipped: true }); }} className="min-h-[44px] text-sm font-medium text-gray-600 underline">
            No puedo revisarlo ahora
          </button>
        </div>
      )}

      <div role="status">
        {answer?.skipped && (
          <p className="mt-3 text-sm text-amber-900 bg-amber-50 rounded-lg px-3 py-2">
            Queda pendiente: el aviso sigue arriba hasta que se escriba el valor.
          </p>
        )}
        {check?.status === 'ok' && (
          <p className="mt-3 text-sm text-emerald-800 bg-emerald-50 rounded-lg px-3 py-2">Addi coincide con Alegra.</p>
        )}
        {check && check.status !== 'ok' && (
          <div className="mt-3 text-sm text-red-900 bg-red-50 rounded-lg px-3 py-2">
            <p className="font-semibold">
              {check.status === 'falta'
                ? `En Alegra faltan ${formatCurrency(check.diff)} de Addi`
                : `En Alegra hay ${formatCurrency(-check.diff)} de más en Addi`}
            </p>
            <p className="mt-0.5">Addi {formatCurrency(check.reported)}, Alegra {formatCurrency(check.alegra)}.</p>
            {check.candidates.length > 0 ? (
              <>
                <p className="mt-1">{check.candidates.length === 1 ? 'Por el valor, parece ser:' : 'Por el valor, puede ser una de estas:'}</p>
                <ul className="list-disc list-inside">
                  {check.candidates.slice(0, 4).map((group) => (
                    <li key={group.map((p) => p.factura).join('+')}>
                      {group.map((p) => `${p.factura} (${formatCurrency(p.valor)}, quedó en ${p.label})`).join(' y ')}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="mt-1">Ninguna factura tiene ese valor: revisa las ventas de Addi una por una.</p>
            )}
            <p className="mt-1">Corrige el medio de pago en Alegra. Si no puedes, haz el cierre: el aviso le queda al administrador.</p>
            <button type="button" onClick={onRefresh} disabled={refreshing} className="min-h-[44px] font-semibold underline disabled:opacity-50">
              {refreshing ? 'Revisando Alegra…' : 'Ya lo corregí, revisar otra vez'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default AddiQuestion;
