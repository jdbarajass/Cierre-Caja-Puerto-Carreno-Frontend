import logger from '../utils/logger';
import { secureGetItem, secureRemoveItem } from '../utils/secureStorage';
import { getActiveStoreCode } from '../utils/activeStore';
import { reportAlegraFailedDays } from '../utils/dataWarnings';
import { isReadOnly } from '../utils/auth';
import { getCuentasPass, handleCuentasLocked } from '../utils/cuentasLock';

// URLs de los backends
const API_LOCALS = [
  'http://10.28.168.57:5000',
  'http://localhost:5000'
];
const API_DEPLOYED = 'https://cierre-caja-api.onrender.com';
const API_TIMEOUT = 15000; // 15 segundos de timeout para backends locales cuando ya está configurado
const API_TIMEOUT_INITIAL = 45000; // 45 segundos para la PRIMERA conexión (descubrimiento)

// Variable para almacenar qué backend está funcionando
let workingApiBase = null;

// Contador de fallos consecutivos por backend
// Un backend solo se considera "caído" después de fallar múltiples veces
const backendFailureCount = new Map();
const MAX_FAILURES_BEFORE_BLACKLIST = 3; // Número de fallos antes de marcar como no disponible

// Blacklist de backends locales que NO están disponibles en esta sesión
// Esto evita intentar conectar con backends que ya sabemos que no responden
let failedLocalBackends = new Set();

/**
 * Limpia la blacklist de backends locales fallidos y contadores
 * Útil si se quiere reintentar con todos los backends
 */
export const clearBackendBlacklist = () => {
  failedLocalBackends.clear();
  backendFailureCount.clear();
  logger.info('🔄 Blacklist y contadores de fallos limpiados - Se reintentará con todos los backends');
};

/**
 * Detecta si el frontend está corriendo en un entorno local
 * @returns {boolean} - true si es local, false si está desplegado
 */
const isLocalEnvironment = () => {
  const hostname = window.location.hostname;

  // PRIMERO: Verificar si es un dominio de producción conocido
  // Si es un dominio de producción, SIEMPRE retornar false (no es local)
  const productionDomains = [
    'onrender.com',
    'netlify.app',
    'vercel.app',
    'github.io',
    'herokuapp.com',
    'railway.app',
    'fly.dev'
  ];

  const isProductionDomain = productionDomains.some(domain =>
    hostname.endsWith(domain) || hostname.includes(domain)
  );

  if (isProductionDomain) {
    return false; // Es producción, NO es local
  }

  // SEGUNDO: Verificar si es una IP/hostname local
  const isLocal = (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname.startsWith('192.168.') ||
    hostname.startsWith('10.') ||
    hostname.startsWith('172.16.') ||
    hostname.startsWith('172.17.') ||
    hostname.startsWith('172.18.') ||
    hostname.startsWith('172.19.') ||
    hostname.startsWith('172.2') ||
    hostname.startsWith('172.30.') ||
    hostname.startsWith('172.31.')
  );

  return isLocal;
};

/**
 * Función para hacer fetch con timeout
 * @param {string} url - URL completa
 * @param {object} options - Opciones de fetch
 * @param {number} timeout - Timeout en milisegundos
 * @returns {Promise} - Promesa con la respuesta
 */
const fetchWithTimeout = async (url, options, timeout) => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      credentials: 'include',  // Enviar cookies en todas las peticiones
    });
    clearTimeout(timeoutId);
    return response;
  } catch (error) {
    clearTimeout(timeoutId);
    throw error;
  }
};

/**
 * Función helper para hacer peticiones autenticadas a la API con fallback inteligente
 * - Si el frontend está en LOCAL: Prioridad backends locales -> fallback a desplegado
 * - Si el frontend está DESPLEGADO: Solo usa backend desplegado
 * @param {string} endpoint - El endpoint de la API (ej: '/api/sum_payments')
 * @param {object} options - Opciones de fetch (method, body, etc.)
 * @param {number} customTimeout - Timeout personalizado en milisegundos (opcional)
 * @returns {Promise} - Promesa con la respuesta de la API
 */
const rawAuthenticatedFetch = async (endpoint, options = {}, customTimeout = null) => {
  // Obtener el token del almacenamiento seguro
  const token = secureGetItem('authToken');

  // Preparar los headers
  const headers = {
    ...(options.headers || {}),
  };

  // Solo agregar Content-Type si no es FormData
  // FormData necesita que el navegador establezca el Content-Type automáticamente
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  // Agregar el token si existe
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  // Multi-tienda: la tienda activa viaja en cada petición de datos (ver
  // utils/activeStore.js). Las rutas /auth/* no la necesitan.
  const storeCode = getActiveStoreCode();
  if (storeCode && !endpoint.startsWith('/auth/')) {
    headers['X-Store'] = storeCode;
  }

  // Admin de solo lectura: pase de Cuentas (ver utils/cuentasLock.js)
  const cuentasPass = isReadOnly() ? getCuentasPass() : null;
  if (cuentasPass && !endpoint.startsWith('/auth/')) {
    headers['X-Cuentas-Token'] = cuentasPass;
  }

  // Si Content-Type es undefined, eliminarlo
  if (headers['Content-Type'] === undefined) {
    delete headers['Content-Type'];
  }

  // Opciones de fetch con headers
  const fetchOptions = {
    ...options,
    headers,
  };

  // En el propio login, un 401 significa "credenciales incorrectas", no
  // "sesión expirada": se devuelve la respuesta a AuthContext para que muestre
  // el mensaje y cuente el intento, en vez de recargar /login (lo que borraba
  // el formulario, ocultaba el error y reiniciaba el contador de intentos).
  const isLoginRequest = endpoint.startsWith('/auth/login');

  let response = null;
  let lastError = null;

  // Detectar si estamos en entorno local o desplegado
  const isLocal = isLocalEnvironment();

  if (isLocal) {
    logger.info('Frontend en entorno LOCAL - Prioridad: backends locales');
  } else {
    logger.info('Frontend en entorno DESPLEGADO - Usando solo backend desplegado');
  }

  // Si ya sabemos qué backend funciona, usar ese EXCLUSIVAMENTE
  if (workingApiBase) {
    // Si estamos desplegados, solo usar el backend desplegado
    if (!isLocal && workingApiBase !== API_DEPLOYED) {
      workingApiBase = null; // Resetear si cambiamos de entorno
    } else {
      try {
        const isLocalBackend = API_LOCALS.includes(workingApiBase);
        const timeout = customTimeout || (isLocalBackend ? API_TIMEOUT : 80000);
        response = await fetchWithTimeout(
          `${workingApiBase}${endpoint}`,
          fetchOptions,
          timeout
        );

        // Si la conexión fue exitosa (incluso con errores HTTP), retornar la respuesta
        // Solo resetear workingApiBase si hay error de CONEXIÓN (timeout, red, etc.)
        if (response.status === 401 && !isLoginRequest) {
          secureRemoveItem('authToken');
          secureRemoveItem('authUser');
          window.location.href = '/login';
          throw new Error('Sesión expirada. Por favor inicia sesión nuevamente.');
        }
        if (response.status === 403 && !isLoginRequest) {
          window.location.href = '/unauthorized';
          throw new Error('No tienes permisos para acceder a este recurso.');
        }

        // Retornar la respuesta (exitosa o con error HTTP)
        // No resetear workingApiBase porque el backend SÍ está disponible
        logger.info(`✅ Usando backend configurado ${workingApiBase} - No se intentará con otros backends`);
        return response;
      } catch (error) {
        // Solo resetear si hay error de CONEXIÓN (no error HTTP)
        logger.warn(`Error de conexión con ${workingApiBase}:`, error.message);
        lastError = error;

        // Si el backend que estaba funcionando ahora falla, limpiar blacklist y contadores
        // Las condiciones de red pueden haber cambiado
        if (API_LOCALS.includes(workingApiBase)) {
          failedLocalBackends.clear();
          backendFailureCount.clear();
          logger.info('🔄 Backend configurado falló - Limpiando blacklist y contadores para reintentar');
        }

        workingApiBase = null; // Resetear solo si hay error de conexión
      }
    }
  }

  // LÓGICA PARA ENTORNO LOCAL: Intentar backends locales primero
  if (isLocal) {
    // Filtrar backends locales que NO están en la blacklist
    const availableLocalBackends = API_LOCALS.filter(api => !failedLocalBackends.has(api));

    if (availableLocalBackends.length === 0) {
      logger.warn('⚠️ Todos los backends locales están en blacklist - Saltando a backend desplegado');
    } else if (failedLocalBackends.size > 0) {
      logger.info(`ℹ️ Backends en blacklist (no se intentarán): ${Array.from(failedLocalBackends).join(', ')}`);
    }

    for (const localApi of availableLocalBackends) {
      try {
        // Usar timeout más largo si aún no tenemos backend configurado (primera conexión)
        const isInitialDiscovery = !workingApiBase;
        const timeout = customTimeout || (isInitialDiscovery ? API_TIMEOUT_INITIAL : API_TIMEOUT);

        if (isInitialDiscovery) {
          logger.info(`🔄 Descubriendo backend local (timeout ${timeout/1000}s):`, localApi);
        } else {
          logger.info(`🔄 Intentando conectar con backend local (timeout ${timeout/1000}s):`, localApi);
        }

        response = await fetchWithTimeout(
          `${localApi}${endpoint}`,
          fetchOptions,
          timeout
        );

        // ✅ ÉXITO: Resetear contador de fallos y guardar como backend funcionando
        backendFailureCount.delete(localApi);
        workingApiBase = localApi;
        logger.info(`✅ Backend local configurado: ${localApi} - Peticiones futuras usarán este backend exclusivamente`);

        // Si la respuesta es 401 (no autorizado), limpiar la sesión
        if (response.status === 401 && !isLoginRequest) {
          secureRemoveItem('authToken');
          secureRemoveItem('authUser');
          window.location.href = '/login';
          throw new Error('Sesión expirada. Por favor inicia sesión nuevamente.');
        }

        // Si la respuesta es 403 (sin permisos), redirigir a unauthorized
        if (response.status === 403 && !isLoginRequest) {
          window.location.href = '/unauthorized';
          throw new Error('No tienes permisos para acceder a este recurso.');
        }

        return response;
      } catch (localError) {
        // Incrementar contador de fallos
        const currentFailures = (backendFailureCount.get(localApi) || 0) + 1;
        backendFailureCount.set(localApi, currentFailures);

        // Solo agregar a blacklist después de múltiples fallos consecutivos
        if (currentFailures >= MAX_FAILURES_BEFORE_BLACKLIST) {
          failedLocalBackends.add(localApi);
          logger.warn(`❌ Backend local ${localApi} falló ${currentFailures} veces - AGREGADO A BLACKLIST`);
        } else {
          logger.warn(`⚠️ Backend local ${localApi} falló (intento ${currentFailures}/${MAX_FAILURES_BEFORE_BLACKLIST}) - Reintentará en próxima petición`);
        }

        lastError = localError;
        // Continuar con el siguiente backend local disponible
      }
    }

    // Si todos los backends locales fallaron, intentar con el desplegado como fallback
    logger.warn('⚠️ TODOS los backends locales fallaron - Intentando con backend desplegado como último recurso');
  }

  // Intentar con el backend desplegado (solo si estamos en producción O si los backends locales fallaron)
  try {
    logger.info('🌐 Conectando con backend desplegado:', API_DEPLOYED);
    const timeout = customTimeout || 30000; // Timeout más largo para el backend desplegado (30 segundos por defecto)
    response = await fetchWithTimeout(
      `${API_DEPLOYED}${endpoint}`,
      fetchOptions,
      timeout
    );

    // Si la conexión fue exitosa, guardar que el backend desplegado funciona
    workingApiBase = API_DEPLOYED;
    logger.info('Conectado exitosamente con backend desplegado');

    // Si la respuesta es 401 (no autorizado), limpiar la sesión
    if (response.status === 401 && !isLoginRequest) {
      secureRemoveItem('authToken');
      secureRemoveItem('authUser');
      window.location.href = '/login';
      throw new Error('Sesión expirada. Por favor inicia sesión nuevamente.');
    }

    // Si la respuesta es 403 (sin permisos), redirigir a unauthorized
    if (response.status === 403 && !isLoginRequest) {
      window.location.href = '/unauthorized';
      throw new Error('No tienes permisos para acceder a este recurso.');
    }

    return response;
  } catch (deployedError) {
    const errorDetails = isLocal
      ? {
        locales: API_LOCALS.join(', '),
        deployed: API_DEPLOYED,
        lastError: deployedError.message,
      }
      : {
        deployed: API_DEPLOYED,
        lastError: deployedError.message,
      };

    logger.error('Error de conexión:', errorDetails);

    throw new Error(
      'No se pudo conectar con el servidor. Por favor verifica tu conexión a internet.'
    );
  }
};

/**
 * Fetch autenticado (con X-Store y descubrimiento de backend). Además avisa si
 * el backend reporta días que Alegra no entregó (ver utils/dataWarnings.js).
 */
// Lo único que el admin de solo lectura puede mandar además de GET: subir el
// archivo de inventario (no guarda nada) y Gestión → Ajustes de inventario completo
// (pedido del usuario 2026-11-09; el backend lo permite en READ_ONLY_ALLOWED_BLUEPRINTS)
const READ_ONLY_ALLOWED = ['/api/inventory/upload-file'];
const READ_ONLY_ALLOWED_PREFIXES = ['/api/inventory-requests'];

export const authenticatedFetch = async (endpoint, options = {}, customTimeout = null) => {
  const method = (options.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && isReadOnly()
      && !endpoint.startsWith('/auth/') && !READ_ONLY_ALLOWED.includes(endpoint)
      && !READ_ONLY_ALLOWED_PREFIXES.some(p => endpoint.startsWith(p))) {
    // Misma respuesta que da el backend: cada pantalla muestra su mensaje de error
    return new Response(JSON.stringify({
      success: false, read_only: true, message: 'Usuario de solo lectura: no puede modificar nada',
    }), { status: 403, headers: { 'Content-Type': 'application/json' } });
  }
  const response = await rawAuthenticatedFetch(endpoint, options, customTimeout);
  reportAlegraFailedDays(response);
  handleCuentasLocked(response);
  return response;
};

/**
 * Función para enviar el cierre de caja
 * @param {object} payload - Los datos del cierre
 * @returns {Promise} - Promesa con los resultados
 */
export const submitCashClosing = async (payload) => {
  const response = await authenticatedFetch('/api/sum_payments', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.message || 'Error al procesar el cierre de caja');
  }

  return await response.json();
};

/**
 * Función para realizar preconsulta a Alegra
 * Obtiene resumen de ventas antes de hacer el cierre de caja
 * @param {string} date - Fecha en formato YYYY-MM-DD
 * @returns {Promise} - Promesa con los datos de la preconsulta
 */
export const getPreconsulta = async (date) => {
  const response = await authenticatedFetch(`/api/preconsulta?date=${date}`, {
    method: 'GET',
  }, 60000); // Timeout de 60 segundos

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || 'Error al realizar la preconsulta');
  }

  return await response.json();
};

/**
 * Lee el Excel del cierre de las vendedoras (Formato Cierre Caja) y devuelve
 * los valores para llenar el formulario. No guarda el archivo ni el cierre.
 * @param {File} file - Excel .xlsx
 * @param {string} date - Fecha del cierre (YYYY-MM-DD), para avisar si es de otro día
 */
export const parseClosingExcel = async (file, date) => {
  const form = new FormData();
  form.append('file', file);
  if (date) form.append('date', date);
  const response = await authenticatedFetch('/api/cash_closing/parse-excel', {
    method: 'POST',
    body: form,
  }, 60000);
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) {
    throw new Error(data.error || 'No se pudo leer el Excel del cierre');
  }
  return data;
};

/**
 * Función para obtener las fechas pasadas sin cierre de caja registrado
 * (alimenta el aviso recordatorio fijo del dashboard)
 * @returns {Promise} - Promesa con { success, missing_dates: string[] }
 */
export const getPendingClosingDates = async () => {
  const response = await authenticatedFetch('/api/cash_closing/pending-dates', {
    method: 'GET',
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.message || 'Error al consultar cierres pendientes');
  }

  return await response.json();
};

/**
 * "Ese día no se abrió" (solo admin): el aviso de cierre pendiente deja de
 * pedir ese día en la tienda activa (POST /api/cash_closing/closed-days).
 * @param {string} date - YYYY-MM-DD
 */
export const markStoreClosedDay = async (date) => {
  const response = await authenticatedFetch('/api/cash_closing/closed-days', {
    method: 'POST',
    body: JSON.stringify({ date }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'No se pudo marcar el día como no abierto');
  }
  return data;
};

/**
 * Guarda cuánto se vendió un día según Addi, después de enviado el cierre
 * (PUT /api/cash_closing/addi-check). No toca el cierre ni los saldos.
 */
export const saveAddiReported = async (date, value) => {
  const response = await authenticatedFetch('/api/cash_closing/addi-check', {
    method: 'PUT',
    body: JSON.stringify({ date, addi_reportado: value }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'No se pudo guardar el valor de Addi');
  }
  return data;
};

/**
 * Función para obtener comparación de ventas año sobre año
 * @param {string} date - Fecha opcional en formato YYYY-MM-DD (si no se proporciona, usa la fecha actual)
 * @returns {Promise} - Promesa con los datos de comparación
 */
export const getSalesComparisonYoY = async (date = null) => {
  const endpoint = date ? `/api/sales_comparison_yoy?date=${date}` : '/api/sales_comparison_yoy';

  const response = await authenticatedFetch(endpoint, {
    method: 'GET',
  }, 60000); // Timeout de 60 segundos para esta petición

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || 'Error al obtener comparación de ventas');
  }

  return await response.json();
};

/**
 * Obtiene la URL de la documentación de la API (Swagger)
 * @returns {string} - URL completa de la documentación
 */
export const getApiDocsUrl = () => {
  if (isLocalEnvironment()) {
    // En local, intentar con la IP de red primero, luego localhost
    return `${API_LOCALS[0]}/api/docs`;
  } else {
    // En producción, usar el backend desplegado
    return `${API_DEPLOYED}/api/docs`;
  }
};

export default {
  authenticatedFetch,
  submitCashClosing,
  getPreconsulta,
  getSalesComparisonYoY,
  getApiDocsUrl,
  clearBackendBlacklist,
};
