// Contraseña de Cuentas, solo para el admin de solo lectura (2026-12-25). Sin
// ella no se monta la página, así que no se pide ningún dato. El bloqueo real
// está en el backend (app/services/cuentas_lock.py).
import { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { unlockCuentas } from '../../services/cuentasLockService';
import { CUENTAS_LOCKED_EVENT, getCuentasPass } from '../../utils/cuentasLock';
import { isReadOnly } from '../../utils/auth';

const CuentasGate = ({ children }) => {
  const [open, setOpen] = useState(() => !isReadOnly() || Boolean(getCuentasPass()));
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const lock = () => setOpen(false);
    window.addEventListener(CUENTAS_LOCKED_EVENT, lock);
    return () => window.removeEventListener(CUENTAS_LOCKED_EVENT, lock);
  }, []);

  if (open) return children;

  const submit = async (e) => {
    e.preventDefault();
    if (busy || !password.trim()) return;
    setBusy(true);
    setError('');
    try {
      await unlockCuentas(password);
      setOpen(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setPassword('');
      setBusy(false);
    }
  };

  return (
    <section className="mx-auto mt-8 max-w-md rounded-2xl bg-white p-6 sm:p-8 ring-1 ring-gray-200">
      <Lock className="w-6 h-6 text-gray-700" aria-hidden="true" />
      <h1 className="mt-4 text-2xl font-bold text-gray-900">Cuentas está protegida</h1>
      <p className="mt-2 text-sm text-gray-600">Escribe la contraseña de Cuentas para ver esta información. No es la de tu usuario.</p>
      <form onSubmit={submit} className="mt-6">
        <label htmlFor="cuentas-password" className="block text-sm font-medium text-gray-700">Contraseña de Cuentas</label>
        <div className="relative mt-1.5">
          <input
            id="cuentas-password"
            type={show ? 'text' : 'password'}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={busy}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'cuentas-password-error' : undefined}
            className="w-full h-12 rounded-xl border border-gray-300 px-4 pr-12 text-base text-gray-900"
          />
          <button
            type="button"
            onClick={() => setShow(!show)}
            aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-lg text-gray-500 hover:text-gray-700"
          >
            {show ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
          </button>
        </div>
        {error && <p id="cuentas-password-error" role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
        <button
          type="submit"
          disabled={busy || !password.trim()}
          className="mt-5 w-full h-12 rounded-xl bg-gray-900 font-semibold text-white hover:bg-gray-800 disabled:opacity-50"
        >
          {busy ? 'Validando…' : 'Entrar a Cuentas'}
        </button>
      </form>
    </section>
  );
};

export default CuentasGate;
