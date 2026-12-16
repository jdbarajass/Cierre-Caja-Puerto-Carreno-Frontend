import { lazy } from 'react';

/**
 * Recuperación cuando la pestaña quedó con una versión vieja de la app.
 *
 * Cada despliegue en Vercel cambia los nombres de los archivos JS de las
 * páginas (Dashboard-<hash>.js). Una pestaña abierta desde antes del despliegue
 * sigue pidiendo los nombres viejos, que ya no existen, y la página no carga
 * ("¡Ups! Algo salió mal" justo después de iniciar sesión). Recargar trae el
 * index.html nuevo con los nombres actuales.
 *
 * Para no entrar en un ciclo de recargas (por ejemplo sin internet), solo se
 * recarga una vez cada RELOAD_WINDOW_MS.
 */
const RELOAD_KEY = 'koaj-chunk-reload-at';
const RELOAD_WINDOW_MS = 30 * 1000;

export function isChunkLoadError(error) {
  const text = `${error?.name || ''} ${error?.message || ''}`;
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Loading chunk|Unable to preload CSS|MIME type/i.test(text);
}

/** Recarga la página si no se recargó hace poco por lo mismo. Devuelve true si recargó. */
export function reloadForNewVersion() {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
    if (Date.now() - last < RELOAD_WINDOW_MS) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    // sessionStorage no disponible: recargar igual (una sola vez por carga)
  }
  window.location.reload();
  return true;
}

/**
 * Igual que React.lazy, pero si el archivo de la página no carga por ser de
 * una versión vieja, recarga la página en vez de mostrar el error.
 */
export function lazyWithReload(factory) {
  return lazy(() =>
    factory().catch((error) => {
      if (isChunkLoadError(error) && reloadForNewVersion()) {
        // La página se está recargando: no resolver nunca para que no
        // alcance a mostrarse el error mientras tanto.
        return new Promise(() => {});
      }
      throw error;
    })
  );
}
