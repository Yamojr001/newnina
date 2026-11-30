import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { PortalGateway } from './components/Navigation/PortalGateway.tsx';
import './index.css';
import { registerServiceWorker } from './pwaRegister.ts';

registerServiceWorker('/');

const pathname = window.location.pathname;

let content = <PortalGateway />;
if (pathname.startsWith('/official')) {
  content = <App initialScope="official" />;
} else if (pathname.startsWith('/cash')) {
  content = <App initialScope="cash" />;
} else if (pathname.startsWith('/admin') || pathname.startsWith('/merged')) {
  content = <App initialScope="merged" />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {content}
  </StrictMode>
);
