import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { installAudioUnlock } from './utils/audioUnlock';

installAudioUnlock();

const STORAGE_VERSION = '9';
const storedVersion = localStorage.getItem('echoza-storage-version');
if (storedVersion !== STORAGE_VERSION) {
  localStorage.setItem('echoza-storage-version', STORAGE_VERSION);
  try {
    localStorage.removeItem('echoza-token');
    localStorage.removeItem('echoza-refresh-token');
  } catch {}
  if ('serviceWorker' in navigator) {
    caches.keys().then(names => names.forEach(n => caches.delete(n)));
    navigator.serviceWorker.getRegistrations().then(regs => regs.forEach(r => r.unregister()));
  }
}

const SW_URL = '/sw.js?v=22';
async function reRegisterServiceWorker() {
  const regs = await navigator.serviceWorker.getRegistrations();
  await Promise.all(regs.map(r => r.unregister()));
  await navigator.serviceWorker.register(SW_URL, { scope: '/', updateViaCache: 'none' });
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const register = () => {
    navigator.serviceWorker.register(SW_URL, { scope: '/', updateViaCache: 'none' }).then(reg => {
      setTimeout(() => {
        reg.update().catch(() => {
          reRegisterServiceWorker().catch(() => {});
        });
      }, 3000);
    }).catch(() => {
      reRegisterServiceWorker().catch(() => {});
    });
  };
  if (document.readyState === 'complete') {
    setTimeout(register, 1500);
  } else {
    window.addEventListener('load', () => setTimeout(register, 1500), { once: true });
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
