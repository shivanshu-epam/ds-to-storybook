import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The app is served by `ds-sync studio` from engine/studio/app/ (same origin as its API, so no proxy and no CORS).
// Everything it needs is bundled: fonts and icons included, the page loads nothing from the internet.
export default defineConfig({
  plugins: [react()],
  base: '/',
  build: { outDir: '../studio/app', emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 1200, sourcemap: false },
});
