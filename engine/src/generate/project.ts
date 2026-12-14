/** Static files for a fresh Storybook project (no existing code or Storybook assumed). */
import type { FoundationPage } from './foundations.ts';
import type { IconAsset } from './icons.ts';
import type { GeneratedFile } from './templates/common.ts';
import { baseFont } from './fonts.ts';
import type { TokenRow } from './tokens.ts';

/** Versions known to work together (taken from a working Storybook 10 repo). */
export const VERSIONS = {
  react: '19.3.1',
  'react-dom': '19.3.1',
  storybook: '10.6.3',
  '@storybook/react-vite': '10.6.3',
  '@storybook/addon-docs': '10.6.3',
  '@storybook/addon-a11y': '10.6.3',
  '@storybook/addon-vitest': '10.6.3',
  // Storybook's MCP server and component manifest, for AI coding agents (http://localhost:6006/mcp).
  '@storybook/addon-mcp': '10.6.3',
  vite: '8.3.5',
  vitest: '5.0.5',
  '@vitest/browser': '5.0.5',
  '@vitest/browser-playwright': '5.0.5',
  playwright: '1.64.1',
  typescript: '5.9.3',
  '@types/react': '19.3.0',
  '@types/react-dom': '19.3.0',
  '@types/node': '24.10.1',
} as const;

export interface ProjectOptions {
  name: string;
  /** Storybook's own frame in the design system's look: its name, brand colour and font (brandOf). */
  brand?: Brand;
  figma: { fileKey: string; fileName: string; version: string };
  modes: Record<string, string[]>;
  modeAttributes: Record<string, string>;
  /** Collections that get one story-test run per mode (those holding colours); all when not set. */
  testCollections?: string[];
  components: string[];
  icons: IconAsset[];
  /** Foundations pages (colours, typography, spacing, ...), framework-neutral HTML. */
  foundations: FoundationPage[];
  /** Page background and text tokens, when the variables have them (so mode switches restyle the canvas). */
  page?: { background?: string; text?: string };
  /** Font packages the Figma file needs (package -> version) and their CSS imports. */
  fonts?: { deps: Record<string, string>; imports: string[]; /** The Storybook's own text font (see baseFont); Figma's Inter when not set. */ base?: ReturnType<typeof baseFont> };
  /** The components are ours, so the project is also an npm package (npm run build → dist/). False for a Storybook of a
   * team's own components (react-code), which have their own package. Default true. */
  library?: boolean;
}

/** The sidebar's order, for both targets: the guides, then Foundations, Components and the building blocks. A website's
 * Introduction › About (and an old Quality report) come after the guides. */
export const STORY_ORDER = ['Guides', ['Introduction', 'Installation', 'How to use', 'Theming', 'For AI agents', 'Changelog', 'Component status'], 'Introduction', ['About', 'Quality report'], 'Foundations', 'Components', 'Building blocks', '*'];

export interface Brand { title: string; color?: string; font?: string }

const hexRgb = (h: string) => { const x = h.replace('#', ''); const f = x.length === 3 ? [...x].map((c) => c + c).join('') : x.slice(0, 6); return [0, 2, 4].map((i) => Number.parseInt(f.slice(i, i + 2), 16) / 255); };
const lum = (h: string) => { const [r, g, b] = hexRgb(h).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };

/** The brand colour: the design's "brand" or "primary" fill (not its text, border or state colours), when white text on
 * it is readable (3:1), since Storybook puts white text on it in the sidebar. */
export function brandOf(name: string, tokens: TokenRow[], font?: string): Brand {
  const byKey = new Map(tokens.map((t) => [`${t.collection}:${t.name}`, t]));
  const resolve = (v: unknown, hops = 0): string | undefined => {
    if (v && typeof v === 'object') return resolve(Object.values(v as Record<string, unknown>)[0], hops);
    if (typeof v !== 'string') return undefined;
    if (v.startsWith('@')) return hops < 6 ? resolve(byKey.get(v.slice(1))?.value, hops + 1) : undefined;
    return /^#[0-9a-f]{3,8}$/i.test(v) ? v.slice(0, 7) : undefined;
  };
  const score = (t: TokenRow) => (/(^|[/._-])(bg|background|fill|surface|default|base|500|600)([/._-]|$)/i.test(t.name) ? 0 : 1) + t.name.split(/[/.]/).length / 100;
  const candidates = tokens
    .filter((t) => t.type === 'C' && /(^|[/._ -])(brand|primary)([/._ -]|$)/i.test(t.name) && !/(text|on[-_]|foreground|fg|border|stroke|outline|hover|pressed|active|disabled|focus|subtle|weak|muted|light|lighter|tint|alpha|transparent)/i.test(t.name))
    .sort((a, b) => score(a) - score(b));
  const color = candidates.map((t) => resolve(t.value)).find((c): c is string => !!c && (1.05 / (lum(c) + 0.05)) >= 3);
  return { title: name, ...(color ? { color } : {}), ...(font ? { font } : {}) };
}

/** .storybook/manager.ts: Storybook's frame (sidebar, toolbar) with the design system's name, brand colour and font. */
export function managerFile(b: Brand): GeneratedFile {
  return {
    path: '.storybook/manager.ts',
    content: `// Storybook's own frame in the design system's look, from its tokens. Generated by ds-sync: edit the design, not this.
import { addons } from 'storybook/manager-api';
import { create } from 'storybook/theming';

addons.setConfig({
  theme: create({
    base: 'light',
    brandTitle: ${JSON.stringify(b.title)},
    brandUrl: './',
    brandTarget: '_self',
${b.color ? `    colorSecondary: ${JSON.stringify(b.color)},
    barSelectedColor: ${JSON.stringify(b.color)},
` : ''}${b.font ? `    fontBase: ${JSON.stringify(b.font)},
` : ''}  }),
});
`,
  };
}

/** What `npm run build` writes: the files an app installs (see the Installation guide). */
export const LIBRARY = { js: 'dist/index.js', types: 'dist/types/index.d.ts', css: 'dist/styles.css', fontsCss: 'dist/fonts.css', tokensCss: 'dist/tokens.css', tokensJson: 'dist/tokens.json' } as const;

/** The package parts of package.json: built files, what they export, React as a peer, and the build. */
export function libraryFields(deps: Record<string, string>) {
  const runtime = Object.fromEntries(Object.entries(deps).filter(([k]) => k !== 'react' && k !== 'react-dom'));
  return {
    // AGENTS.md points agents at contract.json; CHANGELOG.md says what each version changed.
    files: ['dist', 'README.md', 'AGENTS.md', 'contract.json', 'CHANGELOG.md'],
    main: `./${LIBRARY.js}`,
    module: `./${LIBRARY.js}`,
    types: `./${LIBRARY.types}`,
    exports: {
      '.': { types: `./${LIBRARY.types}`, import: `./${LIBRARY.js}` },
      // Every component's styles, the tokens in every Figma mode and the page base, in one file.
      './styles.css': `./${LIBRARY.css}`,
      // The fonts the design uses, from their font packages (the app's bundler copies only the files it needs).
      './fonts.css': `./${LIBRARY.fontsCss}`,
      './tokens.css': `./${LIBRARY.tokensCss}`,
      './tokens.json': `./${LIBRARY.tokensJson}`,
      // The TypeScript source, for an app whose bundler compiles it (and for the Storybook's own tools).
      './source': './src/index.ts',
    },
    sideEffects: ['**/*.css'],
    peerDependencies: { react: '>=18', 'react-dom': '>=18' },
    runtime,
  };
}

/** The Vite plugin both library builds use: the font packages' @imports go to fonts.css instead of being inlined. */
export const FONTS_APART = `// A library build inlines every file a stylesheet points at, so the font packages' imports (every weight and alphabet)
// would put megabytes of fonts in styles.css. They go to fonts.css as they are, and the app's bundler resolves them.
const FONT_PACKAGES = /^@import ['"]@fontsource[^'"]*['"];[ \\t]*\\n?/gm;
const fontsApart = (): Plugin => ({
  name: 'ds-sync:fonts-apart',
  enforce: 'pre',
  transform(code, id) {
    if (!id.replace(/\\\\/g, '/').endsWith('/src/styles/base.css')) return;
    this.emitFile({ type: 'asset', fileName: 'fonts.css', source: (code.match(FONT_PACKAGES) ?? []).map((l) => l.trim()).join('\\n') + '\\n' });
    return code.replace(FONT_PACKAGES, '');
  },
});`;

const LIB_CONFIG = `// npm run build: the components as one ES module (dist/index.js, React left to the app), their styles with the tokens
// and page base in dist/styles.css, the font imports in dist/fonts.css, and type definitions in dist/types. This is what
// an app installs.
import { defineConfig, type Plugin } from 'vite';

${FONTS_APART}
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
`;

const LIB_ENTRY = `// The package's entry (npm run build): the page styles (fonts, tokens in every Figma mode) and every component.
import './styles/base.css';

export * from './index';
`;


const j = (v: unknown) => JSON.stringify(v, null, 2) + '\n';

export function projectFiles(o: ProjectOptions): GeneratedFile[] {
  const v = VERSIONS;
  const base = o.fonts?.base ?? baseFont(true);
  const deps = { ...{ react: v.react, 'react-dom': v['react-dom'] }, ...base.deps, ...(o.fonts?.deps ?? {}) };
  const devDeps = Object.fromEntries(Object.entries(v).filter(([k]) => !(k in deps)));
  const library = o.library !== false;
  const lib = libraryFields(deps);
  const toolbars = Object.entries(o.modes)
    .filter(([c]) => o.modeAttributes[c])
    .map(([collection, modes]) => ({ key: o.modeAttributes[collection]!.replace(/^data-/, ''), collection, modes }));

  return [
    {
      path: 'package.json',
      content: j({
        name: o.name,
        version: '0.1.0',
        // Not published by accident: set "private" to false (or remove it) when the team publishes it; syncs keep that.
        private: true,
        type: 'module',
        description: `${library ? 'Design system' : 'Storybook'} generated from the Figma file "${o.figma.fileName}" (${o.figma.fileKey}) by ds-sync.`,
        ...(library
          ? { files: lib.files, main: lib.main, module: lib.module, types: lib.types, exports: lib.exports, sideEffects: lib.sideEffects }
          // TypeScript source: apps import it through a bundler that compiles TS and CSS Modules (Vite, Next.js).
          : { main: 'src/index.ts', exports: { '.': './src/index.ts', './tokens.css': './src/tokens/tokens.css', './tokens.json': './src/tokens/tokens.json' } }),
        scripts: {
          storybook: 'storybook dev -p 6006',
          'build-storybook': 'storybook build',
          ...(library ? {
            // The package an app installs (dist/): see the Installation guide. npm pack and npm publish build it first.
            build: `vite build --config vite.lib.config.ts && tsc -p tsconfig.build.json && node -e "const fs=require('fs');fs.copyFileSync('src/tokens/tokens.css','${LIBRARY.tokensCss}');fs.copyFileSync('src/tokens/tokens.json','${LIBRARY.tokensJson}')"`,
            prepack: 'npm run build',
          } : {}),
          typecheck: 'tsc --noEmit',
          test: 'vitest run',
          // The story tests, with the report ds-sync reads (test-results.json).
          'test:report': `vitest run --reporter=default --reporter=./${TEST_REPORTER}`,
        },
        // React comes from the app (one copy); the fonts the styles load stay dependencies.
        ...(library ? { peerDependencies: lib.peerDependencies, dependencies: lib.runtime } : { dependencies: deps }),
        devDependencies: library ? { ...devDeps, react: deps.react, 'react-dom': deps['react-dom'] } : devDeps,
      }),
    },
    {
      path: 'tsconfig.json',
      content: j({
        compilerOptions: {
          target: 'ES2022',
          lib: ['ES2022', 'DOM', 'DOM.Iterable'],
          module: 'ESNext',
          moduleResolution: 'bundler',
          jsx: 'react-jsx',
          strict: true,
          noEmit: true,
          isolatedModules: true,
          skipLibCheck: true,
          resolveJsonModule: true,
          types: ['vite/client', 'node'],
        },
        include: ['src', '.storybook', 'vitest.config.ts'],
      }),
    },
    ...(library ? [
      { path: 'vite.lib.config.ts', content: LIB_CONFIG },
      { path: 'src/lib.ts', content: LIB_ENTRY },
      {
        path: 'tsconfig.build.json',
        // Type definitions only (Vite writes the JavaScript), for the components an app imports.
        content: j({
          extends: './tsconfig.json',
          compilerOptions: { noEmit: false, declaration: true, emitDeclarationOnly: true, outDir: 'dist/types', rootDir: 'src' },
          include: ['src/index.ts'],
        }),
      },
    ] : []),
    { path: '.gitignore', content: `node_modules/\nstorybook-static/\n${library ? 'dist/\n' : ''}*.log\n# Story-test results of a local run (ds-sync quality reads them)\ntest-results.json\n` },
    { path: TEST_REPORTER, content: testReporterSource },
    ...(o.brand ? [managerFile(o.brand)] : []),
    {
      path: '.storybook/main.ts',
      content: `import type { StorybookConfig } from '@storybook/react-vite';

const config: StorybookConfig = {
  stories: ['../src/**/*.mdx', '../src/**/*.stories.@(ts|tsx)'],
  // addon-mcp: an MCP server at /mcp and a component manifest, so AI coding agents use the real props (AGENTS.md).
  addons: ['@storybook/addon-docs', '@storybook/addon-a11y', '@storybook/addon-vitest', '@storybook/addon-mcp'],
  framework: '@storybook/react-vite',
  // A design system's Storybook: no "Get started" checklist or "What's new" pop-ups for its readers.
  core: { disableWhatsNewNotifications: true },
  features: { sidebarOnboardingChecklist: false, menuOnboardingChecklist: false },
};

export default config;
`,
    },
    {
      path: '.storybook/preview.tsx',
      content: `import { useEffect } from 'react';
import type { Decorator, Preview } from '@storybook/react-vite';
import { configure, prettyDOM } from 'storybook/test';

import '../src/styles/base.css';

// A failing query names what it looked for and shows at most 1,500 characters of the page (Testing Library prints the
// whole page by default): a large library's results stay small enough for the JSON report.
configure({ getElementError: (message, container) => { const e = new Error([message, container ? prettyDOM(container, 1500) : ''].filter(Boolean).join('\\n\\n')); e.name = 'TestingLibraryElementError'; return e; } });

// Set by vitest.config.ts: the story tests run once per Figma mode.
const TEST_MODES: Record<string, string> = JSON.parse(import.meta.env.VITE_DS_MODES ?? '{}');

// Figma variable modes are applied as attributes on <html>, so every token resolves in the chosen mode.
const withModes: Decorator = (Story, { globals }) => {
  useEffect(() => {
    const html = document.documentElement;
${toolbars.map((t) => `    html.setAttribute('data-${t.key}', String(globals.${camel(t.key)} ?? ${JSON.stringify(t.modes[0])}));`).join('\n')}
  }, [${toolbars.map((t) => `globals.${camel(t.key)}`).join(', ')}]);
  return <Story />;
};

const preview: Preview = {
  decorators: [withModes],
  globalTypes: {
${toolbars.map((t) => `    ${camel(t.key)}: {
      description: ${JSON.stringify(`Figma mode: ${t.collection}`)},
      toolbar: { title: ${JSON.stringify(t.key)}, icon: 'paintbrush', items: [${t.modes.map((m) => JSON.stringify(m)).join(', ')}], dynamicTitle: true },
    },`).join('\n')}
  },
  initialGlobals: { ${toolbars.map((t) => `${camel(t.key)}: TEST_MODES[${JSON.stringify(t.key)}] ?? ${JSON.stringify(t.modes[0])}`).join(', ')} },
  parameters: {
    controls: { expanded: true },
    // Accessibility violations fail the story tests.
    a11y: { test: 'error' },
    // Guides first, then a website's About, Foundations, Components and the building blocks (STORY_ORDER).
    options: { storySort: { order: ${JSON.stringify(STORY_ORDER).replace(/"/g, "'").replace(/,/g, ', ')} } },
  },
};

export default preview;
`,
    },
    {
      path: 'vitest.config.ts',
      // A story's tests (render, interactions, axe contrast) change only where colours change: one run per mode of each
      // collection that holds colours. Collections of sizes (breakpoints, grids, spacing) stay at their default mode.
      content: vitestConfig(toolbars.filter((t) => !o.testCollections || o.testCollections.includes(t.collection))),
    },
    {
      path: 'src/styles/base.css',
      content: `${[...new Set([...base.imports, ...(o.fonts?.imports ?? [])])].map((i) => `@import '${i}';\n`).join('')}@import '../tokens/tokens.css';

body {
  margin: 0;
  font-family: ${base.stack};
${o.page?.background ? `  background: var(${o.page.background});
` : ''}${o.page?.text ? `  color: var(${o.page.text});
` : ''}}
`,
    },
    {
      path: 'src/icons/icons.ts',
      content: `// Generated by ds-sync: SVG exports of the Figma icon components the generated components use.
// Colours are replaced with currentColor, so CSS \`color\` drives them.
export const icons = {
${o.icons.map((i) => `  /** Figma: ${i.figmaName} (${i.nodeId}) */\n  ${i.name}: ${JSON.stringify(i.svg)},`).join('\n')}
} as const;

export type IconName = keyof typeof icons;
`,
    },
    {
      path: 'src/icons/Icon.tsx',
      content: `import { icons, type IconName } from './icons';

/** A Figma icon. It fills its parent box and takes the parent's text colour. Decorative by default. */
export function Icon({ name, label }: { name: IconName; label?: string }) {
  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{ display: 'inline-flex', width: '100%', height: '100%' }}
      dangerouslySetInnerHTML={{ __html: icons[name] }}
    />
  );
}
`,
    },
    {
      path: 'src/storybook/modes.ts',
      content: `// The Figma modes of the current story-test run (set per Vitest project in vitest.config.ts; empty = the defaults).
export const testModes: Record<string, string> = JSON.parse(import.meta.env.VITE_DS_MODES ?? '{}');

/** True when this run uses one of these mode sets. {} means the default modes. */
export function inModes(...sets: Record<string, string>[]): boolean {
  return sets.some((set) => (Object.keys(set).length ? Object.entries(set).every(([k, v]) => testModes[k] === v) : Object.keys(testModes).length === 0));
}
`,
    },
    {
      path: 'src/storybook/layout.tsx',
      content: `import type { CSSProperties, ReactNode } from 'react';

const caption: CSSProperties = { fontSize: 12, lineHeight: '16px', color: 'inherit', opacity: 0.8, fontFamily: 'system-ui, sans-serif' };

/**
 * A labelled grid for variant × state stories. Scrollable and keyboard-focusable when wider than the canvas. bleed
 * (top, right, bottom, left) pads each cell by how far the component paints outside its box, e.g. an open popover.
 */
export function Matrix({ label, rows, columns, cell, bleed }: { label: string; rows: string[]; columns: string[]; cell: (row: string, column: string) => ReactNode; bleed?: [number, number, number, number] }) {
  const pad: CSSProperties | undefined = bleed ? { padding: bleed.map((n) => \`\${n}px\`).join(' ') } : undefined;
  return (
    <div role="region" aria-label={label} tabIndex={0} style={{ overflowX: 'auto', maxWidth: '100%' }}>
      <table style={{ borderCollapse: 'separate', borderSpacing: 16 }}>
        <thead>
          <tr>
            <th scope="col" style={caption}><span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)' }}>Row</span></th>
            {columns.map((c) => <th key={c} scope="col" style={{ ...caption, textAlign: 'left' }}>{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r}>
              <th scope="row" style={{ ...caption, textAlign: 'left', whiteSpace: 'nowrap' }}>{r}</th>
              {columns.map((c) => <td key={c} style={pad}>{cell(r, c)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 24 }}>{children}</div>;
}

export function Stack({ children }: { children: ReactNode }) {
  // Children stretch to the story width (e.g. an accordion fills its Figma width); their own content keeps its alignment.
  return <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 24 }}>{children}</div>;
}

/**
 * One labelled copy in a row. width: the Figma design's width, for components that fill their container (a fluid
 * field shrinks to nothing without it). inactive: a disabled copy, which WCAG 1.4.3 exempts from text contrast.
 */
export function Labelled({ label, children, width, inactive }: { label: string; children: ReactNode; width?: number; inactive?: boolean }) {
  return (
    <div data-inactive={inactive ? '' : undefined} style={{ display: 'flex', flexDirection: 'column', alignItems: width ? 'stretch' : 'flex-start', gap: 8, ...(width ? { width } : {}) }}>
      <span style={caption}>{label}</span>
      {children}
    </div>
  );
}
`,
    },
    {
      path: 'src/storybook/FigmaDocs.tsx',
      content: `interface DocSection { heading?: string; level: 3 | 4; paragraphs: string[] }
interface DocTab { title: string; nodeId: string; sections: DocSection[] }
interface Docs {
  component: string;
  figma: { fileKey: string; sets: { name: string; nodeId: string }[] };
  mapping: { prop: string; figma: string; note?: string }[];
  /** Generation caveats: what Figma did not specify, approximations. */
  notes?: string[];
  tabs: DocTab[];
}

const link = (fileKey: string, nodeId: string) => \`https://www.figma.com/design/\${fileKey}?node-id=\${nodeId.replace(':', '-')}\`;

function Tab({ tab, folded }: { tab: DocTab; folded?: boolean }) {
  const body = tab.sections.map((s, i) => (
    <div key={i}>
      {s.heading && (s.level === 3 ? <h3>{s.heading}</h3> : <h4>{s.heading}</h4>)}
      {s.paragraphs.map((p, k) => <p key={k} style={{ whiteSpace: 'pre-line' }}>{p}</p>)}
    </div>
  ));
  // Folded on a component's page: its own Usage and Accessibility come first, and these are the design team's pages as written.
  if (folded) return <details style={{ margin: '8px 0' }}><summary style={{ cursor: 'pointer', fontWeight: 600 }}>{tab.title}</summary>{body}</details>;
  return (
    <section>
      <h2>{tab.title}</h2>
      {tab.sections.map((s, i) => (
        <div key={i}>
          {s.heading && (s.level === 3 ? <h3>{s.heading}</h3> : <h4>{s.heading}</h4>)}
          {s.paragraphs.map((p, k) => <p key={k} style={{ whiteSpace: 'pre-line' }}>{p}</p>)}
        </div>
      ))}
    </section>
  );
}

/** Renders the component's Figma documentation frames verbatim, plus the Figma-to-code mapping. */
export function FigmaDocs({ docs, only, folded }: { docs: Docs; only?: 'tabs'; folded?: boolean }) {
  if (only === 'tabs') return <div>{docs.tabs.map((tab) => <Tab key={tab.nodeId} tab={tab} folded={folded} />)}</div>;
  return (
    <div>
      {docs.notes && docs.notes.length > 0 && (
        <>
          <h2>Generation notes</h2>
          <ul>{docs.notes.map((n) => <li key={n}>{n}</li>)}</ul>
        </>
      )}
      <h2>Figma to code</h2>
      <table>
        <thead><tr><th scope="col">Figma</th><th scope="col">Prop</th><th scope="col">Note</th></tr></thead>
        <tbody>
          {docs.mapping.map((m) => (
            <tr key={m.figma + m.prop}><td>{m.figma}</td><td><code>{m.prop}</code></td><td>{m.note ?? ''}</td></tr>
          ))}
        </tbody>
      </table>
      <p>
        Source: {docs.figma.sets.map((s, i) => (
          <span key={s.nodeId}>{i > 0 ? ', ' : ''}<a href={link(docs.figma.fileKey, s.nodeId)}>{s.name}</a></span>
        ))}. Generated from the Figma version recorded in GENERATION-REPORT.md.
      </p>
      {docs.tabs.map((tab) => <Tab key={tab.nodeId} tab={tab} />)}
    </div>
  );
}
`,
    },
    ...o.foundations.map((f) => ({
      path: `src/foundations/${f.title}.stories.tsx`,
      content: `import type { Meta, StoryObj } from '@storybook/react-vite';

/** ${f.intro} */
const HTML = ${JSON.stringify(f.html)};

const meta = { title: 'Foundations/${f.title}', parameters: { layout: 'padded' } } satisfies Meta;
export default meta;

export const ${f.title}: StoryObj = {
  render: () => <div dangerouslySetInnerHTML={{ __html: HTML }} />,
};
`,
    })),
    {
      path: 'src/index.ts',
      content: `${o.components.map((c) => `export * from './components/${c}/${c}';`).join('\n')}
export { Icon } from './icons/Icon';
export type { IconName } from './icons/icons';
`,
    },
  ];
}

/** A Storybook globals key from a mode attribute ("Color-palette-1" → "colorPalette1"): always a valid identifier. */
function camel(s: string): string {
  const id = s.replace(/[^A-Za-z0-9]+(.)?/g, (_m, c: string | undefined) => (c ? c.toUpperCase() : '')).replace(/^./, (c) => c.toLowerCase());
  return /^[0-9]/.test(id) ? `_${id}` : id || 'mode';
}

/** One test run per Figma mode: the defaults, then each other mode once (other collections at their defaults). */
export function modeRuns(toolbars: { key: string; modes: string[] }[]): { name: string; modes: Record<string, string> }[] {
  return [
    { name: 'storybook', modes: {} },
    ...toolbars.flatMap((t) => t.modes.slice(1).map((m) => ({ name: `storybook (${t.key}: ${m})`, modes: { [t.key]: m } }))),
  ];
}

/** The story tag that names a component (every story of it carries it): a mode run includes only the components that
 * can look different in that mode. */
export const componentTag = (name: string) => `ds-c-${name}`;

/** The story-test report ds-sync reads (quality, audit, check), written by a reporter of the generated project: the
 * shape of Vitest's JSON report, each failure message cut to 8,000 characters and written one test file at a time.
 * Vitest's own JSON reporter builds the whole report as one string, which a large design system passes (Carbon: axe
 * lists every node that fails, in every Figma mode) and then writes nothing. */
export const TEST_REPORTER = '.storybook/test-report.ts';
export const testReporterSource = `/**
 * Story-test results for ds-sync (quality, audit, check). Generated by ds-sync: do not edit by hand.
 *
 * The shape of Vitest's JSON report, with each failure message cut to 8,000 characters and written one test file at a
 * time: a large design system's full report (axe lists every node that fails, in every Figma mode) can pass the
 * longest string Node can hold, and Vitest's own JSON reporter then writes nothing.
 *
 *   npm run test:report                                   → test-results.json
 *   npx vitest run --reporter=./${TEST_REPORTER} --outputFile.json=<file>
 */
import { closeSync, mkdirSync, openSync, writeSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { Reporter, TestModule, Vitest } from 'vitest/node';

const MAX = 8000;

export default class DsSyncTestReport implements Reporter {
  private file = 'test-results.json';
  private root = process.cwd();

  onInit(vitest: Vitest): void {
    this.root = vitest.config.root;
    const o = vitest.config.outputFile as string | Record<string, string> | undefined;
    const file = typeof o === 'string' ? o : (o?.json ?? o?.['ds-sync']);
    if (file) this.file = file;
  }

  onTestRunEnd(modules: ReadonlyArray<TestModule>): void {
    const path = resolve(this.root, this.file);
    mkdirSync(dirname(path), { recursive: true });
    const fd = openSync(path, 'w');
    let total = 0;
    let passed = 0;
    let failed = 0;
    try {
      writeSync(fd, '{"testResults":[');
      modules.forEach((m, i) => {
        const assertionResults = [...m.children.allTests()].map((t) => {
          const r = t.result();
          total++;
          if (r.state === 'passed') passed++;
          if (r.state === 'failed') failed++;
          const ancestorTitles: string[] = [];
          for (let p = t.parent; p.type === 'suite'; p = p.parent) ancestorTitles.unshift(p.name);
          const failureMessages = r.state === 'failed' ? r.errors.slice(0, 3).map((e) => String(e.stack || e.message || '').slice(0, MAX)) : [];
          return { title: t.name, fullName: t.fullName, ancestorTitles, status: r.state, failureMessages };
        });
        const status = assertionResults.some((a) => a.status === 'failed') ? 'failed' : 'passed';
        writeSync(fd, \`\${i ? ',' : ''}\${JSON.stringify({ name: m.moduleId, status, assertionResults })}\`);
      });
      writeSync(fd, \`],"numTotalTests":\${total},"numPassedTests":\${passed},"numFailedTests":\${failed},"success":\${failed === 0}}\\n\`);
    } finally {
      closeSync(fd);
    }
  }
}
`;


/**
 * Per mode run (not the defaults): the components that can look different in it. A component can when its CSS (or its
 * own markup's inline styles) uses a token the mode redefines, directly or through tokens that refer to it, or when it
 * places a component that can. The others render exactly as in the defaults, so their story tests need not run again:
 * a library with many modes (Carbon: 23) would otherwise run every story in each.
 */
export function modeAffected(files: { path: string; content: string }[], toolbars: { key: string; modes: string[] }[]): Map<string, string[]> {
  const css = files.find((f) => /(^|\/)src\/tokens\/tokens\.css$/.test(f.path))?.content ?? '';
  const refs = (t: string) => [...t.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]!);
  // Token → the tokens whose value refers to it.
  const users = new Map<string, Set<string>>();
  for (const m of css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) for (const r of refs(m[2]!)) { if (!users.has(r)) users.set(r, new Set()); users.get(r)!.add(m[1]!); }
  // Each component: the tokens it uses, the components it places.
  const comps = new Map<string, { uses: Set<string>; places: Set<string> }>();
  for (const f of files) {
    const m = /(?:^|\/)src\/components\/([^/]+)\/\1(?:\.module\.css|\.css|\.tsx|\.ts)$/.exec(f.path);
    if (!m) continue;
    const c = comps.get(m[1]!) ?? { uses: new Set<string>(), places: new Set<string>() };
    for (const r of refs(f.content)) c.uses.add(r);
    for (const i of f.content.matchAll(/(?:from |import )'\.\.\/([^/']+)\/\1(?:\.tsx?|\.js)?'/g)) if (i[1] !== m[1]) c.places.add(i[1]!);
    comps.set(m[1]!, c);
  }
  const out = new Map<string, string[]>();
  for (const r of modeRuns(toolbars).slice(1)) {
    const [key, mode] = Object.entries(r.modes)[0]!;
    const sel = `[data-${key}="${mode.replace(/"/g, '\\"')}"]`;
    const changed = new Set<string>();
    for (let i = css.indexOf(sel); i >= 0; i = css.indexOf(sel, i + 1)) {
      const body = css.slice(css.indexOf('{', i) + 1, css.indexOf('}', i));
      for (const d of body.matchAll(/(--[\w-]+)\s*:/g)) changed.add(d[1]!);
    }
    for (const queue = [...changed]; queue.length;) for (const u of users.get(queue.pop()!) ?? []) if (!changed.has(u)) { changed.add(u); queue.push(u); }
    const hit = new Set([...comps].filter(([, c]) => [...c.uses].some((v) => changed.has(v))).map(([n]) => n));
    for (let grew = true; grew;) {
      grew = false;
      for (const [n, c] of comps) if (!hit.has(n) && [...c.places].some((p) => hit.has(p))) { hit.add(n); grew = true; }
    }
    out.set(r.name, [...hit].sort());
  }
  return out;
}

/** vitest.config.ts with one browser project per mode run. The mode reaches the preview through VITE_DS_MODES. With
 * affected (modeAffected), a mode run tests only the components that can look different in it, and a mode that
 * changes none is not run. */
export function vitestConfig(toolbars: { key: string; modes: string[] }[], affected?: Map<string, string[]>): string {
  const all = modeRuns(toolbars);
  const runs = affected ? all.filter((r, i) => i === 0 || (affected.get(r.name)?.length ?? 0) > 0) : all;
  const skipped = all.length - runs.length;
  const only = (name: string) => (affected?.get(name) ?? []).map(componentTag);
  return `import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

const dirname = path.dirname(fileURLToPath(import.meta.url));

// Every story is a test: it must render, its play function must pass, and axe must find no violations.
// Stories run once per Figma mode (${runs.map((r) => Object.entries(r.modes).map(([k, v]) => `${k}=${v}`).join(' ') || 'defaults').join(', ')}), so contrast is checked in every theme.${affected ? `
// In a mode other than the defaults, only the components whose tokens that mode changes run (their stories carry the
// tag ds-c-<Component>); the others look exactly as in the defaults.${skipped ? ` ${skipped} mode(s) change no component's tokens and do not run.` : ''}` : ''}
// Run one mode: npx vitest run --project "${runs[runs.length - 1]?.name ?? 'storybook'}"
const run = (name: string, modes: Record<string, string>, only?: string[]) => ({
  extends: true,
  plugins: [storybookTest({ configDir: path.join(dirname, '.storybook'), ...(only ? { tags: { include: only } } : {}) })],
  define: { 'import.meta.env.VITE_DS_MODES': JSON.stringify(JSON.stringify(modes)) },
  test: {
    name,
    // Large libraries: the first story of a file includes browser start-up, which can pass 15 s under full-suite load.
    testTimeout: 30000,
    browser: { enabled: true, headless: true, provider: playwright({}), instances: [{ browser: 'chromium' as const }] },
  },
});

export default defineConfig({
  test: {
    projects: [
${runs.map((r, i) => `      run(${JSON.stringify(r.name)}, ${JSON.stringify(r.modes)}${affected && i > 0 ? `, ${JSON.stringify(only(r.name))}` : ''}),`).join('\n')}
    ],
  },
});
`;
}

/** Tags every story of a component with its name (componentTag), in the stories meta: a mode run includes by it. */
export function tagStories(stories: string, name: string): string {
  const tag = componentTag(name);
  const start = stories.search(/^const meta = \{\n/m);
  if (start < 0 || stories.includes(`'${tag}'`)) return stories;
  const open = stories.indexOf('\n', start) + 1;
  const end = stories.slice(open).search(/^\}( satisfies [^\n]*)?;?\s*$/m);
  const block = stories.slice(open, end < 0 ? undefined : open + end);
  const own = /^ {2}tags: \[/m.exec(block);
  const tagged = own
    ? `${stories.slice(0, open + own.index)}  tags: ['${tag}', ${stories.slice(open + own.index + own[0].length)}`
    : `${stories.slice(0, open)}  tags: ['${tag}'],\n${stories.slice(open)}`;
  // A story that opts out of the tests ('!test', like Figma variants, kept for the picture check) drops the tag too:
  // a mode run includes by the tag alone, which would bring it back.
  return tagged.replace(/^( {2}tags: \[)([^\]\n]*'!test'[^\]\n]*\])/gm, (line, head: string, rest: string) => (line.includes(`'${tag}'`) ? line : `${head}'!${tag}', ${rest}`));
}
