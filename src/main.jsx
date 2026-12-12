import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import { ErrorBoundary } from './components/system/ErrorBoundary.jsx';
import './styles/globals.css';
import '@fontsource/bebas-neue/latin-400.css';
import '@fontsource/yellowtail/latin-400.css';
import './styles/vice.css';

const reportRendererError = (source, error) => {
  const value = error instanceof Error ? error : new Error(String(error || 'Unknown renderer error'));
  window.vastra?.app?.reportRendererError?.({
    source,
    message: value.message,
    stack: value.stack || '',
  });
};

window.addEventListener('error', (event) => reportRendererError('window-error', event.error || event.message));
window.addEventListener('unhandledrejection', (event) => reportRendererError('unhandled-rejection', event.reason));

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
