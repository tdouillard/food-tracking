import { resolve } from 'node:path';
import { defineConfig } from 'vite';

/* Served from https://tdouillard.github.io/food-tracking/. The Hub sign-in comes back to <base>auth/callback.html. */
export default defineConfig({
  base: '/food-tracking/',
  publicDir: 'public',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        callback: resolve(import.meta.dirname, 'auth/callback.html'),
      },
    },
  },
  server: { port: 5173, open: false },
});
