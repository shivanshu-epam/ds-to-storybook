import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * Wix Design System CSS, made to work in this app:
 * - Wix's @font-face rules load Madefor from Wix's servers; the app loads nothing from the internet, so they go
 *   (theme/fonts.css serves the same families from the bundle).
 * - The dark theme's tokens are scoped to `:root.dark`, so light and dark ship together and one class switches them.
 */
function wixCss(): Plugin {
  return {
    name: 'ds-sync:wix-css',
    enforce: 'pre',
    transform(code, id) {
      if (!/@wix[\\/]design-system[\\/].*\.css$/.test(id)) return null;
      let out = code.replace(/@font-face\s*\{[^}]*parastorage[^}]*\}/g, '');
      if (/bm-dark\.global\.css$/.test(id)) out = out.replace(/:root,\s*\.wds-tokens\s*\{/, ':root.dark, .dark .wds-tokens {');
      return { code: out, map: null };
    },
  };
}

// The app is served by `ds-sync studio` from engine/studio/app/ (same origin as its API, so no proxy and no CORS).
// Everything it needs is bundled: fonts and icons included, the page loads nothing from the internet.
export default defineConfig({
  plugins: [wixCss(), react()],
  base: '/',
  define: { global: 'globalThis' },
  build: { outDir: '../studio/app', emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 4000, sourcemap: false },
});
