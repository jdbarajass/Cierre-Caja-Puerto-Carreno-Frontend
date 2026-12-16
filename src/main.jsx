import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
// Fuentes auto-hospedadas (sin Google Fonts): quedan en /assets con hash y el
// service worker las cachea, así la app sigue viéndose igual sin conexión.
import '@fontsource-variable/geist'
import '@fontsource-variable/schibsted-grotesk'
import './index.css'
import { reloadForNewVersion } from './utils/chunkReload'

// Vite avisa con este evento cuando no puede cargar un archivo de la app
// (pestaña abierta desde antes de un despliegue): recargar trae la versión nueva.
window.addEventListener('vite:preloadError', (event) => {
  if (reloadForNewVersion()) event.preventDefault()
})

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

// Service worker solo en producción: cachea el app shell para que la app
// siga cargando sin conexión (el borrador del cierre se recupera desde
// localStorage). Nunca intercepta llamadas a la API.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Si falla el registro, la app sigue funcionando normalmente sin PWA.
    });
  });
}