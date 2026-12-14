// npm run build:lib: every custom element in one ES module (dist/components.js), and the page styles the Storybook
// preview loads (fonts, tokens with every Figma mode) in dist/styles.css, for pages without a bundler (a Drupal theme,
// a CMS). Lit is bundled in; fonts are inlined.
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    lib: { entry: 'src/lib.ts', formats: ['es'], fileName: () => 'components.js', cssFileName: 'styles' },
  },
});
