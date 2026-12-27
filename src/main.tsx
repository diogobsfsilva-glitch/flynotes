import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { installThemes } from './lib/themes';

installThemes();

createRoot(document.getElementById('root')!).render(<App />);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  // Versão nova instalada em segundo plano: avisa (só recarrega quando a pessoa quiser)
  let known = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (known) window.dispatchEvent(new Event('fn:update')); known = true; });
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').then((reg) => {
    let last = Date.now();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - last > 3600000) { last = Date.now(); reg.update().catch(() => {}); }
    });
  }).catch(() => {}));
}
