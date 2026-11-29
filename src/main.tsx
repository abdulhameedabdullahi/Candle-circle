import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ServiceWorkerUpdate } from './pwa/UpdateBanner';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <ServiceWorkerUpdate />
      <App />
    </StrictMode>,
  );
}