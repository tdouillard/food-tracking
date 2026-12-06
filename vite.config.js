import { resolve } from 'node:path';
import { defineConfig } from 'vite';

/* Served from the root of https://food.tdouillard.fr/ (public/CNAME). The Hub sign-in comes back to auth/callback.html. */
export default defineConfig({
  base: '/',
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
