// npm run build: the components as one ES module (dist/index.js, React left to the app), their styles with the tokens
// and page base in dist/styles.css, the font imports in dist/fonts.css, and type definitions in dist/types. This is what
// an app installs.
import { defineConfig, type Plugin } from 'vite';

// A library build inlines every file a stylesheet points at, so the font packages' imports (every weight and alphabet)
// would put megabytes of fonts in styles.css. They go to fonts.css as they are, and the app's bundler resolves them.
const FONT_PACKAGES = /^@import ['"]@fontsource[^'"]*['"];[ \t]*\n?/gm;
const fontsApart = (): Plugin => ({
  name: 'ds-sync:fonts-apart',
  enforce: 'pre',
  transform(code, id) {
    if (!id.replace(/\\/g, '/').endsWith('/src/styles/base.css')) return;
    this.emitFile({ type: 'asset', fileName: 'fonts.css', source: (code.match(FONT_PACKAGES) ?? []).map((l) => l.trim()).join('\n') + '\n' });
    return code.replace(FONT_PACKAGES, '');
  },
});
export default defineConfig({
  plugins: [fontsApart()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
    cssCodeSplit: false,
    lib: { entry: 'src/lib.ts', formats: ['es'], fileName: () => 'index.js', cssFileName: 'styles' },
    rollupOptions: { external: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom/client'] },
  },
});
