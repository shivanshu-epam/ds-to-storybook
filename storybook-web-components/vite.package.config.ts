// npm run build: the elements as one ES module (lib/index.js, Lit left to the app's bundler), their styles with the
// tokens and page base in lib/styles.css, the font imports in lib/fonts.css, and type definitions in lib/types.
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
    outDir: 'lib',
    emptyOutDir: true,
    sourcemap: true,
    cssCodeSplit: false,
    lib: { entry: 'src/lib.ts', formats: ['es'], fileName: () => 'index.js', cssFileName: 'styles' },
    rollupOptions: { external: (id) => id === 'lit' || id.startsWith('lit/') || id.startsWith('@lit/') },
  },
});
