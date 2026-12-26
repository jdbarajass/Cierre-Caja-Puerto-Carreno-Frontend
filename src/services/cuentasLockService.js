import { authenticatedFetch } from './api';
import { saveCuentasPass } from '../utils/cuentasLock';

/** Valida la contraseña de Cuentas en el servidor y guarda el pase. */
export const unlockCuentas = async (password) => {
  const res = await authenticatedFetch('/auth/cuentas-unlock', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.token) throw new Error(data.message || 'No se pudo validar la contraseña');
  saveCuentasPass(data.token);
};
