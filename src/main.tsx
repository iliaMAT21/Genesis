import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { MemoryProvider } from './ui/MemoryContext';
import './styles/fonts.css';
import './styles/global.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MemoryProvider>
      <App />
    </MemoryProvider>
  </StrictMode>,
);

// Service worker: офлайн-доступ к приложению и урокам. Только в production-сборке.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW не зарегистрирован', e));
  });
}
