import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    optimizeDeps: {
      include: ['react', 'react-dom', 'react/jsx-runtime'],
    },
    server: {
      port: 3000,
      host: true,
      hmr: process.env.DISABLE_HMR === 'true' ? false : {
        overlay: false,
      },
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    build: {
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, 'index.html'),
          official: path.resolve(__dirname, 'official/index.html'),
          cash: path.resolve(__dirname, 'cash/index.html'),
          admin: path.resolve(__dirname, 'admin/index.html'),
          merged: path.resolve(__dirname, 'merged/index.html'),
        },
      },
    },
  };
});
