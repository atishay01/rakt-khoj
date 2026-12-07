import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter-tight';
import '@fontsource/noto-sans-ol-chiki';
import '@fontsource/noto-sans-meetei-mayek';
import './styles.css';
import { App } from './App.tsx';

createRoot(document.getElementById('root')!).render(<App />);

// The service worker lets the installed app open without a connection. Vite's dev server does not build it.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
