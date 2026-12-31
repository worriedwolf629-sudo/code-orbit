import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Local bundled fonts for 100% offline rendering (no external CDN requests)
import '@fontsource/geist-sans/latin-400.css';
import '@fontsource/geist-sans/latin-500.css';
import '@fontsource/geist-sans/latin-600.css';
import '@fontsource/geist-sans/latin-700.css';
import '@fontsource/geist-mono/latin-400.css';
import '@fontsource/fira-code/latin-400.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-400-italic.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import 'katex/dist/katex.min.css';
import './index.css';
import './viewer.css';
import './notes.css';
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { initAppTheme } from './utils/appTheme.js';
import { registerSW } from 'virtual:pwa-register';

initAppTheme();

// Register Service Worker for web PWA; skip inside bundled Android WebView APK & native desktop app
if (window.location.hostname !== 'appassets.androidplatform.net' && !window.__CODEORBIT_DESKTOP__) {
  registerSW({ immediate: true });
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
