// Gives the Figma plugin (plugin/ui.html) the app's look: Wix's light and dark Business Manager colours, the Madefor font,
// the app's logo and the Material Symbols icons it uses, all inlined, because a plugin's window cannot load files or fonts.
// Run with `npm run plugin-theme` after changing the app's theme or the plugin's icons; it rewrites only the blocks
// between the theme:start/end and icons:start/end markers.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const modules = here('../node_modules/');

// ---- Wix's tokens, resolved to plain values -----------------------------------------------------------------------
/** Every `--wds-*` declared in a Wix theme's top `:root, .wds-tokens { … }` blocks. */
function wixTokens(file) {
  const css = readFileSync(`${modules}@wix/design-system/dist/statics/themes/${file}`, 'utf8');
  const vars = new Map();
  for (const block of css.matchAll(/:root,\s*\.wds-tokens\s*\{([^}]*)\}/g)) {
    for (const m of block[1].matchAll(/(--wds-[\w-]+)\s*:\s*([^;]+)/g)) vars.set(m[1], m[2].trim());
  }
  const resolve = (value, depth = 0) => depth > 20 ? value
    : value.replace(/var\((--wds-[\w-]+)(?:\s*,\s*([^)]+))?\)/g, (_, name, fallback) => {
      const v = vars.get(name) ?? fallback;
      if (v === undefined) throw new Error(`${file}: ${name} is not defined`);
      return resolve(v, depth + 1);
    });
  return (name) => {
    const v = vars.get(`--wds-${name}`);
    if (v === undefined) throw new Error(`${file}: --wds-${name} is not defined`);
    return resolve(v);
  };
}

/** The plugin's variables, from one Wix theme. Names are the plugin's own (see plugin/ui.html). */
function scheme(t, dark) {
  return {
    '--c-primary': t('color-fill-standard-primary'),
    '--c-on-primary': dark ? t('color-black-750') : '#ffffff',
    '--c-primary-container': t('color-blue-500'),
    '--c-on-primary-container': t('color-text-primary'),
    '--c-secondary': t('color-black-400'),
    '--c-secondary-container': t('color-blue-600'),
    '--c-on-secondary-container': t('color-text-standard-primary'),
    '--c-error': t('color-red-100'),
    '--c-on-error': dark ? t('color-red-600') : '#ffffff',
    '--c-error-container': t('color-red-600'),
    '--c-on-error-container': t('color-red-0'),
    '--c-surface': t('color-fill-surface-default'),
    '--c-on-surface': t('color-text-standard-primary'),
    '--c-on-surface-variant': t('color-black-300'),
    '--c-surface-variant': t('color-black-600'),
    '--c-surface-container-lowest': t('color-fill-surface-default'),
    '--c-surface-container-low': t('color-black-750'),
    '--c-surface-container': t('color-black-750'),
    '--c-surface-container-high': t('color-black-700'),
    '--c-surface-container-highest': t('color-black-600'),
    '--c-outline': t('color-black-500'),
    '--c-outline-variant': t('color-black-600'),
    '--c-inverse-surface': t('color-black-100'),
    '--c-inverse-on-surface': t('color-fill-surface-default'),
    '--ds-color-success': t('color-green-100'),
    '--ds-color-success-container': t('color-green-500'),
    '--ds-color-on-success-container': t('color-green-0'),
    '--ds-color-warning': t('color-yellow-0'),
    '--ds-color-warning-container': t('color-yellow-500'),
    '--ds-color-on-warning-container': t('color-yellow-0'),
    '--shadow-1': t('shadow-100'),
    '--shadow-3': t('shadow-300'),
    // The app's frame: a grey stage with white cards, black main buttons, filled fields.
    '--c-page': t('color-fill-surface-stage'),
    '--c-card-subtitle': t('card-subtitle-color'),
    '--c-label': t('color-text-standard-secondary'),
    '--c-divider': t('color-black-600'),
    '--c-dark': t('color-fill-dark-primary'),
    '--c-dark-hover': t('color-fill-dark-primary-hover'),
    '--c-dark-disabled': t('color-fill-dark-primary-disabled'),
    '--c-on-dark': t('color-fill-surface-default'),
    '--c-dark-soft': t('color-fill-dark-secondary-hover'),
    '--c-field': t('color-black-750'),
    '--c-field-hover': t('color-border-standard-primary-hover'),
    '--c-focus': t('color-border-standard-primary-active'),
    '--c-selected': t('color-blue-600'),
    '--c-danger-text': t('color-text-destructive'),
    '--shadow-card': t('card-base-shadow'),
  };
}
const light = scheme(wixTokens('bm-light.global.css'), false);
const dark = scheme(wixTokens('bm-dark.global.css'), true);

// The colours of change kinds: the app's own (src/theme/tokens.css), light and dark.
const tokens = readFileSync(here('../src/theme/tokens.css'), 'utf8');
/** Every block whose whole selector is `selector` (so `:root, :root.dark { … }` is not one of `:root.dark`'s). */
const kinds = (selector) => {
  const blocks = [...tokens.matchAll(new RegExp(`(?:^|\\n)${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`, 'g'))].map((m) => m[1]).join('\n');
  const found = Object.fromEntries([...blocks.matchAll(/(--ds-kind-[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
  if (!Object.keys(found).length) throw new Error(`src/theme/tokens.css: no --ds-kind-* colours under ${selector}`);
  return found;
};
Object.assign(light, kinds(':root'));
Object.assign(dark, kinds(':root.dark'));

const fixed = {
  '--font': "Madefor, 'Helvetica Neue', Helvetica, Arial, sans-serif",
  '--ds-font-mono': 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  '--type-body-large-size': '16px', '--type-body-medium-size': '14px', '--type-body-medium-line-height': '20px', '--type-body-small-size': '12px',
  '--type-label-large-size': '14px', '--type-label-medium-size': '12px',
  '--type-title-small-size': '14px', '--type-title-medium-size': '16px', '--type-title-large-size': '20px', '--type-title-large-line-height': '28px',
  '--radius-extra-small': '4px', '--radius-small': '6px', '--radius-medium': '8px', '--radius-full': '999px',
  '--motion-duration-short': '100ms', '--motion-duration-medium': '200ms', '--motion-easing-standard': 'cubic-bezier(0.2, 0, 0, 1)',
  '--state-hover-opacity': '0.08', '--state-pressed-opacity': '0.12',
};
const decls = (o) => Object.entries(o).map(([k, v]) => `${k}: ${v};`).join(' ');

// Madefor (SIL Open Font License), Latin, one variable file for every weight.
const font = readFileSync(`${modules}@fontsource-variable/wix-madefor-text/files/wix-madefor-text-latin-wght-normal.woff2`).toString('base64');
const fontFace = `@font-face { font-family: Madefor; font-style: normal; font-display: swap; font-weight: 400 800; src: url(data:font/woff2;base64,${font}) format('woff2-variations'); }`;

// ---- icons: Material Symbols (Apache-2.0), as SVG paths -------------------------------------------------------------
// Name in the plugin → Material Symbols file (where they differ).
const FILES = { remove_circle: 'do_not_disturb_on', expand_more: 'keyboard_arrow_down' };
const ICONS = ['check', 'close', 'my_location', 'sync', 'upload', 'download', 'link', 'link_off', 'refresh', 'add_circle', 'remove_circle', 'edit', 'error', 'cloud_done', 'cloud_off', 'done_all', 'block', 'schedule', 'palette', 'info',
  'tune', 'grid_view', 'format_paint', 'text_fields', 'notes', 'data_object', 'expand_more', 'undo', 'computer'];
const icons = Object.fromEntries(ICONS.map((n) => {
  const svg = readFileSync(`${modules}@material-symbols/svg-400/outlined/${FILES[n] ?? n}.svg`, 'utf8');
  return [n, [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).join(' ')];
}));

// ---- write ----------------------------------------------------------------------------------------------------------
const plugin = here('../../../plugin/ui.html');
let ui = readFileSync(plugin, 'utf8');
const block = (start, end, content) => {
  const re = new RegExp(`(${start})[\\s\\S]*?(${end})`);
  if (!re.test(ui)) throw new Error(`plugin/ui.html: markers ${start} … ${end} not found`);
  ui = ui.replace(re, (_, a, b) => `${a}\n${content}\n${b}`);
};
// The app's logo, the same file as its sidebar's.
const logo = readFileSync(here('../public/assets/brand/logo-64.png')).toString('base64');
block('/\\* theme:start \\*/', '/\\* theme:end \\*/', [
  fontFace,
  `.logo { background: url(data:image/png;base64,${logo}) center / contain no-repeat; }`,
  `:root { ${decls(fixed)} ${decls(light)} }`,
  `.figma-dark { ${decls(dark)} }`,
  `@media (prefers-color-scheme: dark) { :root:not(.figma-light) { ${decls(dark)} } }`,
].join('\n'));
block('// icons:start', '// icons:end', `const ICONS = ${JSON.stringify(icons)};`);
writeFileSync(plugin, ui);
console.log(`Plugin theme: plugin/ui.html (Wix light and dark, Madefor, ${ICONS.length} icons).`);
