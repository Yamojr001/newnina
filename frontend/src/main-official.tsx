import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { registerServiceWorker } from './pwaRegister.ts';

registerServiceWorker('/official/');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App initialScope="official" />
  </StrictMode>
);
