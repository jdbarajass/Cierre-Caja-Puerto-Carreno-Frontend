import React from 'react';

/**
 * Pregunta antes de guardar el cierre: el total de transferencias coincide con
 * Alegra, pero alguna está en otra cuenta. Nunca cambia nada sin el clic.
 *
 * @param {Object} comparison - de utils/transferSplit.js
 * @param {(n: number) => string} formatCurrency
 * @param {() => void} onApply - separar como dice Alegra
 * @param {() => void} onKeep - dejar los valores como están
 * @param {string} [addiFrom] - la venta de Addi está en esta cuenta en Alegra
 *   (utils/addiCheck.js): `comparison` ya la trae en Addi y no se dice "Alegra"
 */
const TransferSplitPrompt = ({ comparison, formatCurrency, onApply, onKeep, addiFrom }) => (
  <div role="alert" className="rounded-lg border border-yellow-300 bg-yellow-50 p-3 text-left">
    <h4 className="text-sm font-semibold text-yellow-900">
      {!comparison.canApply ? 'Revisa a qué cuenta entró cada transferencia'
        : addiFrom ? `¿Pasamos esa venta de ${addiFrom} a Addi en el cierre?`
          : '¿Separamos las transferencias como dice Alegra?'}
    </h4>
    <p className="mt-1 text-xs text-gray-700">
      El total coincide ({formatCurrency(comparison.alegraTotal)}), pero no la cuenta.
    </p>
    <table className="mt-2 w-full text-xs text-gray-900">
      <thead>
        <tr className="text-gray-600">
          <th scope="col" className="py-1 text-left font-medium">Cuenta</th>
          <th scope="col" className="py-1 text-right font-medium">En el cierre</th>
          <th scope="col" className="py-1 text-right font-medium">{addiFrom ? 'Quedaría' : 'Alegra'}</th>
        </tr>
      </thead>
      <tbody>
        {comparison.rows.filter((r) => r.alegra || r.registrado).map((r) => (
          <tr key={r.key}>
            <th scope="row" className="py-1 text-left font-medium">{r.label}</th>
            <td className="py-1 text-right tabular-nums">{formatCurrency(r.registrado)}</td>
            <td className="py-1 text-right font-bold tabular-nums">{formatCurrency(r.alegra)}</td>
          </tr>
        ))}
      </tbody>
    </table>
    {!comparison.canApply && (
      <p className="mt-2 text-xs text-gray-700">
        Alegra tiene {formatCurrency(comparison.sinCuenta)} sin una de estas cuentas: sepáralas a mano.
      </p>
    )}
    <div className="mt-3 flex flex-col sm:flex-row gap-2">
      {comparison.canApply && (
        <button type="button" onClick={onApply} className="flex-1 min-h-[44px] px-3 rounded-lg bg-gray-900 text-white text-sm font-semibold hover:bg-gray-800 transition-colors">
          {addiFrom ? 'Pasar a Addi' : 'Separar como dice Alegra'}
        </button>
      )}
      <button type="button" onClick={onKeep} className="flex-1 min-h-[44px] px-3 rounded-lg border border-gray-300 bg-white text-gray-800 text-sm font-semibold hover:bg-gray-50 transition-colors">
        Dejar como está
      </button>
    </div>
  </div>
);

export default TransferSplitPrompt;
