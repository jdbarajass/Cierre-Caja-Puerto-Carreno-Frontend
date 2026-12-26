/**
 * Contraseña de Cuentas para el admin de solo lectura (backend:
 * app/services/cuentas_lock.py). Aquí solo se guarda el pase que entrega el
 * servidor, nunca la contraseña. Vive en sessionStorage: se borra al cerrar
 * sesión o la pestaña. Quien protege los datos es el backend (responde 423).
 */
import { secureGetItem, secureRemoveItem, secureSetItem } from './secureStorage';

const KEY = 'cuentasPass';
export const CUENTAS_LOCKED_EVENT = 'cuentas-locked';

export const getCuentasPass = () => secureGetItem(KEY);
export const saveCuentasPass = (token) => secureSetItem(KEY, token);
export const clearCuentasPass = () => secureRemoveItem(KEY);

/** Pase vencido o contraseña cambiada: se borra y CuentasGate la vuelve a pedir. */
export const handleCuentasLocked = (response) => {
  if (response?.status !== 423) return;
  clearCuentasPass();
  window.dispatchEvent(new CustomEvent(CUENTAS_LOCKED_EVENT));
};
