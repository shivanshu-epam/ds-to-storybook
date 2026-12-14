/** Static files for a Web Components (Lit) Storybook project. Works in any framework. */
import type { FoundationPage } from '../foundations.ts';
import type { IconAsset } from '../icons.ts';
import type { GeneratedFile } from '../templates/common.ts';
import { baseFont } from '../fonts.ts';
import { type Brand, FONTS_APART, managerFile, STORY_ORDER, TEST_REPORTER, testReporterSource, vitestConfig } from '../project.ts';

export const WC_VERSIONS = {
  lit: '3.3.1',
  storybook: '10.6.3',
  '@storybook/web-components-vite': '10.6.3',
  '@storybook/addon-docs': '10.6.3',
  '@storybook/addon-a11y': '10.6.3',
  '@storybook/addon-vitest': '10.6.3',
  // Storybook's MCP server, for AI coding agents (http://localhost:6007/mcp): its story and test tools.
  '@storybook/addon-mcp': '10.6.3',
  vite: '8.3.5',
  vitest: '5.0.5',
  '@vitest/browser': '5.0.5',
  '@vitest/browser-playwright': '5.0.5',
  playwright: '1.64.1',
  typescript: '5.9.3',
  '@types/node': '24.10.1',
} as const;

/** What `npm run build` writes (the package for apps with a bundler); `npm run build:lib` writes dist/ (no bundler). */
export const WC_LIBRARY = { js: 'lib/index.js', types: 'lib/types/index.d.ts', css: 'lib/styles.css', fontsCss: 'lib/fonts.css', tokensCss: 'lib/tokens.css', tokensJson: 'lib/tokens.json' } as const;

export interface WcProjectOptions {
  name: string;
  /** Storybook's own frame in the design system's look (brandOf). */
  brand?: Brand;
  figma: { fileKey: string; fileName: string };
  modes: Record<string, string[]>;
  modeAttributes: Record<string, string>;
  /** Collections that get one story-test run per mode (those holding colours); all when not set. */
  testCollections?: string[];
  /** Component name -> tag + module path. */
  components: { name: string; tags: string[]; module: string }[];
  icons: IconAsset[];
  /** Foundations pages (colours, typography, spacing, ...), framework-neutral HTML. */
  foundations: FoundationPage[];
  page?: { background?: string; text?: string };
  /** Font packages the Figma file needs (package -> version) and their CSS imports. */
  fonts?: { deps: Record<string, string>; imports: string[]; /** The Storybook's own text font (see baseFont); Figma's Inter when not set. */ base?: ReturnType<typeof baseFont> };
  /** Per tag: prop -> TS type, for the React JSX typings. */
  typings: { tag: string; className: string; props: { name: string; type: string }[] }[];
}

const j = (v: unknown) => JSON.stringify(v, null, 2) + '\n';
/** A Storybook globals key from a mode attribute ("Color-palette-1" → "colorPalette1"): always a valid identifier. */
export const camel = (s: string) => {
  const id = s.replace(/[^A-Za-z0-9]+(.)?/g, (_m, c: string | undefined) => (c ? c.toUpperCase() : '')).replace(/^./, (c) => c.toLowerCase());
  return /^[0-9]/.test(id) ? `_${id}` : id || 'mode';
};

export function wcProjectFiles(o: WcProjectOptions): GeneratedFile[] {
  const v = WC_VERSIONS;
  const base = o.fonts?.base ?? baseFont(true);
  const deps = { ...{ lit: v.lit }, ...base.deps, ...(o.fonts?.deps ?? {}) };
  const devDeps = Object.fromEntries(Object.entries(v).filter(([k]) => !(k in deps)));
  const toolbars = Object.entries(o.modes)
    .filter(([c]) => o.modeAttributes[c])
    .map(([collection, modes]) => ({ key: o.modeAttributes[collection]!.replace(/^data-/, ''), collection, modes }));

  return [
    {
      path: 'package.json',
      content: j({
        name: o.name,
        version: '0.1.0',
        private: true,
        type: 'module',
        description: `Web Components (Lit) generated from the Figma file "${o.figma.fileName}" (${o.figma.fileKey}) by ds-sync. Usable from any framework.`,
        // npm run build (lib/): the elements as one ES module with Lit as a dependency, for apps with a bundler; npm run
        // build:lib (dist/): one file with Lit inside, for pages without one. npm pack and npm publish build both.
        files: ['lib', 'dist', 'README.md', 'AGENTS.md', 'contract.json', 'custom-elements.json', 'CHANGELOG.md'],
        main: `./${WC_LIBRARY.js}`,
        module: `./${WC_LIBRARY.js}`,
        types: `./${WC_LIBRARY.types}`,
        exports: {
          '.': { types: `./${WC_LIBRARY.types}`, import: `./${WC_LIBRARY.js}` },
          './styles.css': `./${WC_LIBRARY.css}`,
          './fonts.css': `./${WC_LIBRARY.fontsCss}`,
          './tokens.css': `./${WC_LIBRARY.tokensCss}`,
          './tokens.json': `./${WC_LIBRARY.tokensJson}`,
          './dist/*': './dist/*',
          './source': './src/index.ts',
        },
        sideEffects: true,
        // The Custom Elements Manifest: editors and tools read the elements' attributes, slots and parts from it.
        customElements: 'custom-elements.json',
        scripts: {
          storybook: 'storybook dev -p 6007', 'build-storybook': 'storybook build', typecheck: 'tsc --noEmit', test: 'vitest run',
          'test:report': `vitest run --reporter=default --reporter=./${TEST_REPORTER}`,
          // The package an app installs with a bundler (lib/): see the Installation guide.
          build: `vite build --config vite.package.config.ts && tsc -p tsconfig.build.json && node -e "const fs=require('fs');fs.copyFileSync('src/tokens/tokens.css','${WC_LIBRARY.tokensCss}');fs.copyFileSync('src/tokens/tokens.json','${WC_LIBRARY.tokensJson}')"`,
          // One ES module with every element (Lit included) and the tokens: for pages without a bundler (Drupal, CMSs).
          'build:lib': 'vite build --config vite.lib.config.ts && node -e "require(\'fs\').copyFileSync(\'src/tokens/tokens.css\', \'dist/tokens.css\')"',
          prepack: 'npm run build && npm run build:lib',
        },
        dependencies: deps,
        devDependencies: devDeps,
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
          strict: true,
          noEmit: true,
          isolatedModules: true,
          skipLibCheck: true,
          resolveJsonModule: true,
          useDefineForClassFields: false,
          types: ['vite/client', 'node'],
        },
        include: ['src', '.storybook', 'vitest.config.ts'],
      }),
    },
    { path: '.gitignore', content: 'node_modules/\nstorybook-static/\ndist/\nlib/\n*.log\n# Story-test results of a local run (ds-sync quality reads them)\ntest-results.json\n' },
    { path: TEST_REPORTER, content: testReporterSource },
    ...(o.brand ? [managerFile(o.brand)] : []),
    {
      path: 'vite.package.config.ts',
      content: `// npm run build: the elements as one ES module (lib/index.js, Lit left to the app's bundler), their styles with the
// tokens and page base in lib/styles.css, the font imports in lib/fonts.css, and type definitions in lib/types.
import { defineConfig, type Plugin } from 'vite';

${FONTS_APART}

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
`,
    },
    {
      path: 'tsconfig.build.json',
      // Type definitions only (Vite writes the JavaScript).
      content: j({
        extends: './tsconfig.json',
        compilerOptions: { noEmit: false, declaration: true, emitDeclarationOnly: true, outDir: 'lib/types', rootDir: 'src' },
        include: ['src/index.ts'],
      }),
    },
    {
      path: 'vite.lib.config.ts',
      content: `// npm run build:lib: every custom element in one ES module (dist/components.js), and the page styles the Storybook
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
`,
    },
    {
      path: 'src/lib.ts',
      content: `// The library build's entry (npm run build:lib): the page styles, then every custom element.
import './styles/base.css';

export * from './index';
`,
    },
    {
      path: '.storybook/main.ts',
      content: `import type { StorybookConfig } from '@storybook/web-components-vite';

const config: StorybookConfig = {
  stories: ['../src/**/*.mdx', '../src/**/*.stories.ts'],
  addons: ['@storybook/addon-docs', '@storybook/addon-a11y', '@storybook/addon-vitest', '@storybook/addon-mcp'],
  framework: '@storybook/web-components-vite',
  // A design system's Storybook: no "Get started" checklist or "What's new" pop-ups for its readers.
  core: { disableWhatsNewNotifications: true },
  features: { sidebarOnboardingChecklist: false, menuOnboardingChecklist: false },
};

export default config;
`,
    },
    {
      path: '.storybook/preview.ts',
      content: `import type { Decorator, Preview } from '@storybook/web-components-vite';
import { configure, prettyDOM } from 'storybook/test';

import '../src/styles/base.css';
import '../src/index';

// A failing query names what it looked for and shows at most 1,500 characters of the page (Testing Library prints the
// whole page by default): a large library's results stay small enough for the JSON report.
configure({ getElementError: (message, container) => { const e = new Error([message, container ? prettyDOM(container, 1500) : ''].filter(Boolean).join('\\n\\n')); e.name = 'TestingLibraryElementError'; return e; } });

// Set by vitest.config.ts: the story tests run once per Figma mode.
const TEST_MODES: Record<string, string> = JSON.parse(import.meta.env.VITE_DS_MODES ?? '{}');

// Figma variable modes are applied as attributes on <html>; tokens are CSS custom properties, which cross Shadow DOM.
const withModes: Decorator = (story, { globals }) => {
  const html = document.documentElement;
${toolbars.map((t) => `  html.setAttribute('data-${t.key}', String(globals.${camel(t.key)} ?? ${JSON.stringify(t.modes[0])}));`).join('\n')}
  return story();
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
    // Accessibility violations fail the story tests (axe checks inside Shadow DOM).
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
${o.page?.background ? `  background: var(${o.page.background});\n` : ''}${o.page?.text ? `  color: var(${o.page.text});\n` : ''}}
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
      path: 'src/icons/icon.ts',
      content: `import { html } from 'lit';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';

import { icons, type IconName } from './icons';

/** A Figma icon that fills its parent box and takes the parent's text colour. Decorative. */
export function icon(name: string) {
  const svg = icons[name as IconName];
  return svg ? html\`<span aria-hidden="true" style="display:inline-flex;width:100%;height:100%">\${unsafeSVG(svg)}</span>\` : html\`\`;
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
      path: 'src/storybook/layout.ts',
      content: `import { html, type TemplateResult } from 'lit';

const caption = 'font: 12px/16px system-ui, sans-serif; opacity: .8;';

/**
 * A labelled grid for variant × state stories. Scrollable and keyboard-focusable when wider than the canvas. bleed
 * (top, right, bottom, left) pads each cell by how far the component paints outside its box, e.g. an open popover.
 */
export function matrix(label: string, rows: string[], columns: string[], cell: (row: string, column: string) => TemplateResult, bleed?: [number, number, number, number]) {
  const pad = bleed ? \`padding:\${bleed.map((n) => \`\${n}px\`).join(' ')}\` : '';
  return html\`<div role="region" aria-label=\${label} tabindex="0" style="overflow-x:auto;max-width:100%">
    <table style="border-collapse:separate;border-spacing:16px">
      <thead><tr><th scope="col" style=\${caption}><span style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)">Row</span></th>
        \${columns.map((c) => html\`<th scope="col" style="\${caption};text-align:left">\${c}</th>\`)}</tr></thead>
      <tbody>\${rows.map((r) => html\`<tr><th scope="row" style="\${caption};text-align:left;white-space:nowrap">\${r}</th>\${columns.map((c) => html\`<td style=\${pad}>\${cell(r, c)}</td>\`)}</tr>\`)}</tbody>
    </table>
  </div>\`;
}

export const row = (items: TemplateResult[]) => html\`<div style="display:flex;flex-wrap:wrap;align-items:flex-end;gap:24px">\${items}</div>\`;
export const stack = (items: TemplateResult[]) => html\`<div style="display:flex;flex-direction:column;align-items:stretch;gap:24px">\${items}</div>\`;
export const labelled = (label: string, content: TemplateResult) =>
  html\`<div style="display:flex;flex-direction:column;align-items:flex-start;gap:8px"><span style=\${caption}>\${label}</span>\${content}</div>\`;

/** Queries inside a component's Shadow DOM (testing-library does not cross shadow roots). */
export function shadowOf(root: Element, selector: string): ShadowRoot {
  const host = root.querySelector(selector);
  if (!host?.shadowRoot) throw new Error(\`\${selector} has no shadow root\`);
  return host.shadowRoot;
}
`,
    },
    ...o.foundations.map((f) => ({
      path: `src/foundations/${f.title}.stories.ts`,
      content: `import type { Meta, StoryObj } from '@storybook/web-components-vite';

/** ${f.intro} */
const HTML = ${JSON.stringify(f.html)};

const meta = { title: 'Foundations/${f.title}', parameters: { layout: 'padded' } } satisfies Meta;
export default meta;

export const ${f.title}: StoryObj = {
  render: () => {
    const el = document.createElement('div');
    el.innerHTML = HTML;
    return el;
  },
};
`,
    })),
    {
      path: 'src/index.ts',
      content: `// Importing this module registers every custom element.
${o.components.map((c) => `export * from './components/${c.name}/${c.module}';`).join('\n')}
export { icons, type IconName } from './icons/icons';
export { tokens, type TokenName } from './tokens/tokens';
`,
    },
    {
      path: 'types/react.d.ts',
      content: `// JSX typings for React 19+, which passes props to custom elements as properties.
// Add this file to your React app's tsconfig "include" (or copy it into your project).
import type * as React from 'react';
${o.typings.map((t) => `import type { ${t.className} } from '../src/index';`).join('\n')}

type El<T, P> = React.DetailedHTMLProps<React.HTMLAttributes<T>, T> & P;

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
${o.typings.map((t) => `      '${t.tag}': El<${t.className}, { ${t.props.map((p) => `${p.name}?: ${p.type}`).join('; ')} }>;`).join('\n')}
    }
  }
}
`,
    },
  ];
}
