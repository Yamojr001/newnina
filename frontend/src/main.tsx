import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { registerServiceWorker } from './pwaRegister.ts';

const pathname = window.location.pathname;

if (pathname === '/') {
  window.location.replace('/official/');
} else {
  registerServiceWorker('/');

  let content = <App initialScope="official" />;
  if (pathname.startsWith('/cash')) {
    content = <App initialScope="cash" />;
  } else if (pathname.startsWith('/admin') || pathname.startsWith('/merged')) {
    content = <App initialScope="merged" />;
  }

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      {content}
    </StrictMode>
  );
}
