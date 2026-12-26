import { createContext, useContext, useState, useEffect } from 'react';
import { secureGetItem, secureSetItem, secureRemoveItem } from '../utils/secureStorage';
import { authenticatedFetch } from '../services/api';
import { getActiveStoreCode, setActiveStoreCode, clearActiveStore } from '../utils/activeStore';
import { clearCuentasPass } from '../utils/cuentasLock';
import logger from '../utils/logger';

const AuthContext = createContext(null);

// Constantes de seguridad
const SESSION_TIMEOUT = 8 * 60 * 60 * 1000; // 8 horas en milisegundos
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_TIME = 15 * 60 * 1000; // 15 minutos

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loginAttempts, setLoginAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState(null);
  // Multi-tienda: código de la tienda activa (ver utils/activeStore.js)
  const [activeStoreCode, setActiveStoreCodeState] = useState(null);

  // Verificar si hay una sesión guardada al cargar
  useEffect(() => {
    const savedToken = secureGetItem('authToken');
    const savedUser = secureGetItem('authUser');

    if (savedToken && savedUser) {
      try {
        const userData = typeof savedUser === 'string' ? JSON.parse(savedUser) : savedUser;

        // Verificar si la sesión ha expirado
        if (userData.loginTime) {
          const loginTime = new Date(userData.loginTime).getTime();
          const now = Date.now();

          if (now - loginTime > SESSION_TIMEOUT) {
            logger.warn('Sesión expirada');
            logout();
          } else {
            setToken(savedToken);
            setUser(userData);
            setActiveStoreCodeState(getActiveStoreCode(userData));
            // Sesión sin lista de tiendas (iniciada antes del multi-tienda, o
            // mientras el backend todavía no estaba actualizado): se completa
            // en segundo plano.
            if (!userData.stores?.length) {
              refreshUserStores(userData);
            }
          }
        }
      } catch (error) {
        logger.error('Error al restaurar sesión:', error);
        logout();
      }
    }
    setLoading(false);
  }, []);

  /**
   * Valida el formato de email
   */
  const isValidEmail = (email) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  };

  /**
   * Verifica si el usuario está bloqueado por intentos fallidos
   */
  const isLockedOut = () => {
    if (!lockoutUntil) return false;
    const now = Date.now();
    if (now < lockoutUntil) {
      return true;
    } else {
      setLockoutUntil(null);
      setLoginAttempts(0);
      return false;
    }
  };

  const login = async (email, password, onRetryUpdate = null) => {
    // Verificar bloqueo por intentos fallidos
    if (isLockedOut()) {
      const timeLeft = Math.ceil((lockoutUntil - Date.now()) / 1000 / 60);
      return {
        success: false,
        error: `Cuenta bloqueada. Intenta nuevamente en ${timeLeft} minutos.`
      };
    }

    // Validaciones básicas
    if (!email || !password) {
      return { success: false, error: 'Email y contraseña son requeridos' };
    }

    if (!isValidEmail(email)) {
      return { success: false, error: 'Formato de email inválido' };
    }

    if (password.length < 8) {
      return { success: false, error: 'La contraseña debe tener al menos 8 caracteres' };
    }

    // Configuración de reintentos para servidor que puede estar en sleep mode
    const MAX_RETRIES = 4; // Total 4 intentos (1 inicial + 3 reintentos)
    const RETRY_DELAYS = [3000, 5000, 8000]; // Delays en ms entre reintentos

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      // Notificar el intento actual (incluido el primero, para no dejar la
      // pantalla "congelada" mientras Render sale de cold-start la primera vez)
      if (onRetryUpdate) {
        onRetryUpdate({
          attempt,
          maxAttempts: MAX_RETRIES,
          message: attempt === 1
            ? 'Conectando con el servidor...'
            : `Reintentando conexión... (${attempt}/${MAX_RETRIES})`,
          isWaiting: attempt > 1
        });
      }

      // Si el primer intento tarda, es probable que el servidor esté en
      // cold-start (plan gratuito de Render). Avisar sin cancelar la petición.
      const coldStartTimer = attempt === 1 && onRetryUpdate
        ? setTimeout(() => {
            onRetryUpdate({
              attempt,
              maxAttempts: MAX_RETRIES,
              message: 'El servidor está iniciando (puede tardar hasta 45s la primera vez del día)...',
              isWaiting: true
            });
          }, 7000)
        : null;

      try {
        logger.info(`Intento de login ${attempt}/${MAX_RETRIES} para:`, email);

        // Llamar al backend para autenticación real con JWT
        const response = await authenticatedFetch('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });

        clearTimeout(coldStartTimer);

        const data = await response.json();

        if (!response.ok) {
          // Si es un error de credenciales (400, 401), NO reintentar
          if (response.status === 400 || response.status === 401) {
            // Incrementar intentos fallidos
            const newAttempts = loginAttempts + 1;
            setLoginAttempts(newAttempts);

            if (newAttempts >= MAX_LOGIN_ATTEMPTS) {
              const lockout = Date.now() + LOCKOUT_TIME;
              setLockoutUntil(lockout);
              logger.warn(`Cuenta bloqueada después de ${MAX_LOGIN_ATTEMPTS} intentos fallidos`);
              return {
                success: false,
                error: `Demasiados intentos fallidos. Cuenta bloqueada por 15 minutos.`
              };
            }

            logger.warn(`Intento de login fallido (${newAttempts}/${MAX_LOGIN_ATTEMPTS})`);
            return {
              success: false,
              error: data.message || `Credenciales incorrectas (${newAttempts}/${MAX_LOGIN_ATTEMPTS} intentos)`
            };
          }

          // Cuenta bloqueada o inactiva (403): el servidor sí responde, no
          // reintentar ni mostrar "El servidor no responde"
          if (response.status === 403) {
            return {
              success: false,
              error: data.message || 'Cuenta bloqueada temporalmente. Intenta más tarde.'
            };
          }

          // Para otros errores HTTP, continuar con reintentos
          throw new Error(data.message || 'Error del servidor');
        }

        // Login exitoso - resetear intentos
        setLoginAttempts(0);
        setLockoutUntil(null);

        // Guardar token JWT y datos del usuario del backend
        const jwtToken = data.token;
        // Admin de solo lectura: se guarda como admin para que vea todo (ver
        // utils/auth.js isReadOnly)
        const readOnly = data.user.role === 'viewer' || data.user.read_only === true;
        const userData = {
          email: data.user.email,
          name: data.user.name,
          role: readOnly ? 'admin' : data.user.role,
          readOnly,
          store_code: data.user.store_code,
          stores: data.user.stores,
          loginTime: new Date().toISOString()
        };

        // Guardar en almacenamiento seguro
        clearCuentasPass(); // cada sesión pide de nuevo la contraseña de Cuentas
        secureSetItem('authToken', jwtToken);
        secureSetItem('authUser', userData);

        setToken(jwtToken);
        setUser(userData);
        setActiveStoreCodeState(getActiveStoreCode(userData));

        logger.info('Login exitoso para:', email);
        return { success: true };

      } catch (error) {
        clearTimeout(coldStartTimer);
        logger.error(`Error en intento ${attempt}/${MAX_RETRIES}:`, error.message);

        // Si es el último intento, retornar error
        if (attempt === MAX_RETRIES) {
          return {
            success: false,
            error: 'El servidor no responde. Por favor verifica tu conexión o intenta más tarde.'
          };
        }

        // Si no es el último intento, esperar antes de reintentar
        const delay = RETRY_DELAYS[attempt - 1];
        logger.info(`Esperando ${delay}ms antes del próximo intento...`);

        if (onRetryUpdate) {
          onRetryUpdate({
            attempt,
            maxAttempts: MAX_RETRIES,
            message: `Servidor iniciando... Reintentando en ${delay / 1000}s`,
            isWaiting: true
          });
        }

        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }

    // Este código no debería alcanzarse, pero por seguridad
    return {
      success: false,
      error: 'Error al conectar con el servidor. Por favor intente nuevamente.'
    };
  };

  const logout = async () => {
    try {
      // Llamar al endpoint de logout para eliminar la cookie httpOnly
      await authenticatedFetch('/auth/logout', {
        method: 'POST',
      });
    } catch (error) {
      logger.error('Error en logout:', error);
    } finally {
      // Limpiar almacenamiento seguro (por compatibilidad)
      secureRemoveItem('authToken');
      secureRemoveItem('authUser');
      clearActiveStore();
      clearCuentasPass();

      setToken(null);
      setUser(null);
      setActiveStoreCodeState(null);
    }
  };

  /**
   * Trae del backend las tiendas que puede operar el usuario (sesiones
   * guardadas antes del multi-tienda no las tienen).
   */
  const refreshUserStores = async (userData) => {
    try {
      const response = await authenticatedFetch('/auth/verify');
      if (!response.ok) return;
      const data = await response.json();
      if (!data.user?.stores) return;
      const updated = { ...userData, store_code: data.user.store_code, stores: data.user.stores };
      secureSetItem('authUser', updated);
      setUser(updated);
      setActiveStoreCodeState(getActiveStoreCode(updated));
    } catch (error) {
      logger.warn('No se pudieron cargar las tiendas del usuario:', error);
    }
  };

  /**
   * Cambia la tienda activa. Las páginas protegidas se vuelven a montar
   * (ver ProtectedRoute) y recargan sus datos desde la tienda nueva.
   */
  const switchStore = (code) => {
    const stores = user?.stores || [];
    if (!stores.some((s) => s.code === code)) return;
    setActiveStoreCode(code);
    setActiveStoreCodeState(code);
  };

  const stores = user?.stores || [];
  const activeStore = stores.find((s) => s.code === activeStoreCode) || null;

  const isAuthenticated = () => {
    return !!token && !!user;
  };

  const value = {
    user,
    token,
    login,
    logout,
    isAuthenticated,
    loading,
    stores,
    activeStore,
    switchStore
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth debe ser usado dentro de un AuthProvider');
  }
  return context;
};
