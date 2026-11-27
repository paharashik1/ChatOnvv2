import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

declare global {
  interface Window {
    __chatonDeferredPrompt?: Event | null;
  }
}

// Capture beforeinstallprompt immediately so it is never missed before React mounts
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.__chatonDeferredPrompt = e;
});

if ('serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onRegisterError() {
      // Gracefully ignore SW registration failures inside restricted sandbox frames
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
