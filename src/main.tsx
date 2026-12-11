import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Google Maps Platform Case A quota/auth fallback hooks (registered BEFORE React render)
declare global {
  interface Window {
    gm_authFailure?: () => void;
  }
}

const QUOTA_PATTERN =
  /ApiNotActivatedMapError|BillingNotEnabledMapError|QuotaExceeded|OverQueryLimit|OVER_QUERY_LIMIT|RESOURCE_EXHAUSTED|MapsRequestError.*\b429\b/i;

window.gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};

const originalConsoleError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  try {
    const joined = args.map((a) => (typeof a === 'string' ? a : a instanceof Error ? a.message : '')).join(' ');
    if (QUOTA_PATTERN.test(joined)) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
  } catch {
    // Ignore inspection error
  }
  originalConsoleError(...args);
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
