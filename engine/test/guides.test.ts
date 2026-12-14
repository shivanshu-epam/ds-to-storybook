import { describe, expect, it } from 'vitest';

import type { Contract, ContractComponent } from '../src/generate/agents.ts';
import { exampleOf, guideFiles } from '../src/generate/guides.ts';
import { keepTeamFields } from '../src/generate/index.ts';
import { brandOf, libraryFields, managerFile, projectFiles } from '../src/generate/project.ts';
import { changelogMarkdown, changesBetween, nextVersion, release, tokenNames } from '../src/generate/release.ts';
import type { TokenRow } from '../src/generate/tokens.ts';
import { wcProjectFiles } from '../src/generate/wc/project.ts';

const comp = (name: string, x: Partial<ContractComponent> = {}): ContractComponent => ({
  name, title: `Components/${name}`, import: `import { ${name} } from 'acme-ds';`, buildingBlock: false, props: [], figma: { fileKey: 'K', nodeIds: [] }, complete: true, ...x,
});
const contract = (components: ContractComponent[]): Contract => ({
  $schema: '', version: '1', mode: 'generate', components,
  designSystem: { name: 'Acme', package: 'acme-ds', figma: { fileKey: 'K', fileName: 'Acme UI', version: '1' }, generatedBy: 'ds-sync 0.4.0', framework: 'react' },
});
const tokens: TokenRow[] = [
  { collection: 'primitives', name: 'grey/900', type: 'C', value: '#111111', cssVar: '--grey-900' },
  { collection: 'semantic.color', name: 'surface/bg/default', type: 'C', value: { light: '#ffffff', dark: '@primitives:grey/900' }, cssVar: '--surface-bg-default' },
  { collection: 'spacing', name: 'space/4', type: 'F', value: 16, cssVar: '--space-4' },
];
const options = (components: ContractComponent[], website = false) => ({
  contract: contract(components), tokens, website,
  modes: { 'semantic.color': ['light', 'dark'], spacing: ['default'] }, modeAttributes: { 'semantic.color': 'data-theme' },
  figmaNames: new Map([['Button', ['Button']], ['_Base', ['_Base']]]),
});

describe('the Storybook guides', () => {
  const button = comp('Button', { description: 'Starts an action. More text.', props: [
    { name: 'variant', type: "'primary' | 'secondary'", default: "'primary'", figma: 'Variant (variant)' },
    { name: 'children', figma: 'Label (text)' },
  ] });
  const files = guideFiles(options([button, comp('_Base', { buildingBlock: true })]));
  const page = (name: string) => files.find((f) => f.path === `src/guides/${name}.mdx`)!.content;

  it('writes the six guides, each titled with a plain string Storybook can index', () => {
    expect(files.map((f) => f.path)).toEqual(['src/guides/Introduction.mdx', 'src/guides/Installation.mdx', 'src/guides/HowToUse.mdx', 'src/guides/Theming.mdx', 'src/guides/ForAIAgents.mdx', 'src/guides/Changelog.mdx']);
    // Storybook rejects a title written as an expression (title={"…"}): the whole Storybook fails to load.
    expect(page('Introduction')).toContain('<Meta title="Guides/Introduction" ');
    expect(page('HowToUse')).toContain('<Meta title="Guides/How to use" ');
    for (const f of files) expect(f.content).not.toMatch(/<Meta title=\{/);
  });

  it('tells a developer exactly what to install and import, with the modes as attributes', () => {
    const inst = page('Installation');
    expect(inst).toContain('npm install acme-ds');
    expect(inst).toContain("import 'acme-ds/fonts.css';");
    expect(inst).toContain("import 'acme-ds/styles.css';");
    expect(inst).toContain(`setAttribute('data-theme', 'dark')`);
    expect(inst).toContain('guides-theming--docs');
    expect(inst).toContain('<Button variant=\\"secondary\\">Save changes</Button>');
  });

  it('lists the public components and names the building blocks apart; a website keeps its own Introduction', () => {
    expect(page('Introduction')).toContain('Starts an action.');
    expect(page('Introduction')).not.toContain('More text.');
    expect(page('Introduction')).toMatch(/1 building block the components above are made of[^"]*_Base/);
    expect(page('HowToUse')).toContain('A building block of other components');
    expect(guideFiles(options([button], true)).map((f) => f.path)).not.toContain('src/guides/Introduction.mdx');
  });

  it('explains theming: the modes, following the system dark mode, the tokens in each mode, any stack', () => {
    const t = page('Theming');
    expect(t).toContain(`setAttribute('data-theme', dark.matches ? 'dark' : 'light')`);
    expect(t).toContain('<html data-theme=\\"light\\">');
    // Values per mode; a reference shows the token it points to.
    expect(t).toMatch(/\{"surface\/bg\/default"\}.*\{"#ffffff"\}.*\{"grey\/900 \(#111111\)"\}/);
    expect(t).toContain('@theme inline');
  });

  it('tells an agent where to look: AGENTS.md, contract.json and the MCP server', () => {
    const a = page('ForAIAgents');
    expect(a).toContain('claude mcp add --transport http acme-ds-storybook http://localhost:6006/mcp');
    expect(a).toContain('contract.json');
  });

  it('lists every release in the Changelog, breaking changes marked', () => {
    const history = { releases: [{ version: '0.2.0', date: '2026-12-13', figmaVersion: '2', changes: [{ kind: 'removed' as const, text: 'Removed: Tag.', breaking: true }] }] };
    const c = guideFiles({ ...options([button]), version: '0.2.0', history }).find((f) => f.path.endsWith('Changelog.mdx'))!.content;
    expect(c).toContain('{"0.2.0"}');
    expect(c).toContain('<strong>{"Breaking: "}</strong>{"Removed: Tag."}');
  });

  it('writes Web Components guides with tags and the no-bundler bundle', () => {
    const tagged = comp('Button', { tag: 'ds-button', props: [{ name: 'buttonType', type: '"primary" | "dashed"', figma: 'Type (variant)' }] });
    const w = guideFiles({ ...options([tagged]), framework: 'wc', labelled: new Set(['Button']) });
    const inst = w.find((f) => f.path.endsWith('Installation.mdx'))!.content;
    expect(inst).toContain('<ds-button button-type=\\"primary\\">Save changes</ds-button>');
    expect(inst).toContain('components.js');
    expect(w.find((f) => f.path.endsWith('ForAIAgents.mdx'))!.content).toContain('http://localhost:6007/mcp');
    // ds-sync quality writes Component status in the React Storybook only.
    expect(w.find((f) => f.path.endsWith('Introduction.mdx'))!.content).not.toContain('guides-component-status');
    expect(page('Introduction')).toContain('guides-component-status');
  });

  it('picks a button for the first example, with a value other than its default', () => {
    expect(exampleOf([comp('Card'), button])).toEqual({ name: 'Button', jsx: '<Button variant="secondary">Save changes</Button>' });
    expect(exampleOf([comp('Card')])).toEqual({ name: 'Card', jsx: '<Card />' });
    expect(exampleOf([comp('_Base', { buildingBlock: true })])).toBeUndefined();
  });
});

describe('the design system as an npm package', () => {
  const base = { name: 'acme-ds', figma: { fileKey: 'K', fileName: 'Acme', version: '1' }, modes: {}, modeAttributes: {}, components: [], icons: [], foundations: [] };
  const pkgOf = (library?: boolean) => JSON.parse(projectFiles({ ...base, ...(library === undefined ? {} : { library }) }).find((f) => f.path === 'package.json')!.content);

  it('builds to dist with types and one stylesheet, React from the app, fonts apart', () => {
    const pkg = pkgOf();
    expect(pkg.exports['.']).toEqual({ types: './dist/types/index.d.ts', import: './dist/index.js' });
    expect(Object.keys(pkg.exports)).toEqual(['.', './styles.css', './fonts.css', './tokens.css', './tokens.json', './source']);
    expect(pkg.peerDependencies).toEqual({ react: '>=18', 'react-dom': '>=18' });
    expect(pkg.dependencies.react).toBeUndefined();
    expect(pkg.devDependencies.react).toBeDefined();
    expect(pkg.files).toEqual(['dist', 'README.md', 'AGENTS.md', 'contract.json', 'CHANGELOG.md']);
    expect(pkg.scripts.build).toMatch(/^vite build --config vite.lib.config.ts && tsc -p tsconfig.build.json/);
    expect(pkg.scripts.prepack).toBe('npm run build');
    const files = projectFiles(base).map((f) => f.path);
    expect(files).toEqual(expect.arrayContaining(['vite.lib.config.ts', 'src/lib.ts', 'tsconfig.build.json']));
    const config = projectFiles(base).find((f) => f.path === 'vite.lib.config.ts')!.content;
    // The font packages' files would be inlined (megabytes): they go to fonts.css as imports.
    expect(config).toContain("fileName: 'fonts.css'");
    expect(config).toContain("external: ['react', 'react-dom', 'react/jsx-runtime'");
  });

  it("keeps a Storybook of a team's own components as source, with no build", () => {
    const pkg = pkgOf(false);
    expect(pkg.main).toBe('src/index.ts');
    expect(pkg.scripts.build).toBeUndefined();
    expect(pkg.dependencies.react).toBeDefined();
    expect(projectFiles({ ...base, library: false }).map((f) => f.path)).not.toContain('vite.lib.config.ts');
    expect(libraryFields({ react: '19', '@fontsource/inter': '4' }).runtime).toEqual({ '@fontsource/inter': '4' });
  });
});

describe('a version and a changelog entry on each sync', () => {
  const v1 = contract([comp('Button', { props: [{ name: 'variant', type: "'primary' | 'secondary'", default: "'primary'" }] }), comp('Tag')]);

  it('records the first version, and adds nothing when nothing changed', () => {
    const first = release({ contract: v1, tokens: ['--a'], date: '2026-12-13' });
    expect(first.version).toBe('0.1.0');
    expect(first.history.releases[0]!.changes[0]!.text).toBe('First version: 2 components and 1 tokens, from Figma version 1.');
    const again = release({ contract: v1, tokens: ['--a'], date: '2026-12-14', previous: { contract: v1, tokens: ['--a'], history: first.history } });
    expect(again.released).toBeUndefined();
    expect(again.history.releases).toHaveLength(1);
  });

  it('bumps the patch for additions and the minor for breaking changes before 1.0', () => {
    const added = contract([...v1.components, comp('Card')]);
    expect(changesBetween(v1, added, { before: [], after: [] })).toEqual([{ kind: 'added', text: 'New component: Card.' }]);
    // A type recorded now where the last build had none is not a change.
    const untyped = contract([comp('Button', { props: [{ name: 'variant' }] }), comp('Tag')]);
    expect(changesBetween(untyped, v1, { before: [], after: [] })).toEqual([]);
    const narrowed = contract([comp('Button', { props: [{ name: 'variant', type: "'primary'" }] })]);
    const changes = changesBetween(v1, narrowed, { before: ['--a', '--b'], after: ['--a'] });
    expect(changes.filter((c) => c.breaking).map((c) => c.text)).toEqual([
      'Removed: Tag. Apps that import it have to change.',
      'Button: variant no longer takes "secondary".',
      '1 token removed: --b. CSS that uses it falls back to nothing.',
    ]);
    expect(nextVersion('0.1.0', changes)).toBe('0.2.0');
    expect(nextVersion('0.1.3', [{ kind: 'added', text: '' }])).toBe('0.1.4');
    expect(nextVersion('1.2.3', [{ kind: 'added', text: '' }])).toBe('1.3.0');
    expect(nextVersion('1.2.3', changes)).toBe('2.0.0');
    const first = release({ contract: v1, tokens: ['--a', '--b'], date: '2026-12-13' });
    const next = release({ contract: narrowed, tokens: ['--a'], date: '2026-12-14', previous: { contract: v1, tokens: ['--a', '--b'], history: first.history } });
    expect(next.version).toBe('0.2.0');
    expect(changelogMarkdown('Acme', next.history)).toMatch(/## 0\.2\.0 \(2026-12-14\)[\s\S]*\*\*Breaking:\*\* Removed: Tag\.[\s\S]*## 0\.1\.0/);
  });

  it('notes a design update when only the styles changed', () => {
    const v2 = { ...v1, designSystem: { ...v1.designSystem, figma: { ...v1.designSystem.figma, version: '2' } } };
    expect(changesBetween(v1, v2, { before: [], after: [] })).toEqual([{ kind: 'design', text: 'Design updated (Figma version 2): styles changed, no component or property did.' }]);
    expect(tokenNames(':root {\n  --a: 1px;\n  --b: var(--a);\n}\n[data-theme="dark"] {\n  --a: 2px;\n}')).toEqual(['--a', '--b']);
  });
});

describe('the team\'s own package.json choices survive a sync', () => {
  const generated = JSON.stringify({ name: 'acme-ds', version: '0.3.0', private: true, type: 'module' }, null, 2) + '\n';

  it('keeps "private" as the team set it, and their publishing fields', () => {
    const out = JSON.parse(keepTeamFields(generated, { name: 'acme-ds', version: '0.2.0', private: false, license: 'MIT', publishConfig: { access: 'public' }, repository: 'github:acme/ds' }));
    expect(out).toMatchObject({ version: '0.3.0', private: false, license: 'MIT', publishConfig: { access: 'public' }, repository: 'github:acme/ds' });
  });

  it('leaves "private" out once the team removed it, and keeps it on a first build', () => {
    expect(JSON.parse(keepTeamFields(generated, { name: 'acme-ds', version: '0.2.0' }))).not.toHaveProperty('private');
    expect(keepTeamFields(generated, undefined)).toBe(generated);
    expect(JSON.parse(keepTeamFields(generated, { private: true })).private).toBe(true);
  });

  it('never keeps a field the generator writes (scripts, exports, dependencies stay the generator\'s)', () => {
    const out = JSON.parse(keepTeamFields(generated, { private: false, type: 'commonjs', scripts: { old: 'x' } }));
    expect(out.type).toBe('module');
    expect(out).not.toHaveProperty('scripts');
  });
});

describe('Storybook in the design system\'s look, and the Web Components package', () => {
  it('takes the brand fill (not its text or hover colour) when white text on it is readable', () => {
    const rows: TokenRow[] = [
      { collection: 'primitives', name: 'blue/600', type: 'C', value: '#1d4ed8', cssVar: '--blue-600' },
      { collection: 'semantic', name: 'brand/text', type: 'C', value: '#0f172a', cssVar: '--brand-text' },
      { collection: 'semantic', name: 'brand/bg/hover', type: 'C', value: '#1e40af', cssVar: '--brand-bg-hover' },
      { collection: 'semantic', name: 'brand/bg/default', type: 'C', value: { light: '@primitives:blue/600', dark: '#60a5fa' }, cssVar: '--brand-bg-default' },
    ];
    expect(brandOf('Acme', rows, '"Inter", sans-serif')).toEqual({ title: 'Acme', color: '#1d4ed8', font: '"Inter", sans-serif' });
    // A yellow brand: white text on it is unreadable, so Storybook keeps its own colour.
    expect(brandOf('Acme', [{ collection: 's', name: 'primary', type: 'C', value: '#ffd60a', cssVar: '--primary' }]).color).toBeUndefined();
    const m = managerFile({ title: 'Acme', color: '#1d4ed8' }).content;
    expect(m).toContain("brandTitle: \"Acme\"");
    expect(m).toContain('colorSecondary: "#1d4ed8"');
  });

  it('builds the Web Components package to lib/, with Lit left to the bundler and the no-bundler file kept', () => {
    const files = wcProjectFiles({ name: 'acme-wc', figma: { fileKey: 'K', fileName: 'Acme' }, modes: {}, modeAttributes: {}, components: [], icons: [], foundations: [], typings: [], brand: { title: 'Acme' } });
    const pkg = JSON.parse(files.find((f) => f.path === 'package.json')!.content);
    expect(pkg.exports['.']).toEqual({ types: './lib/types/index.d.ts', import: './lib/index.js' });
    expect(pkg.scripts.prepack).toBe('npm run build && npm run build:lib');
    expect(pkg.files).toContain('custom-elements.json');
    const config = files.find((f) => f.path === 'vite.package.config.ts')!.content;
    expect(config).toContain("id.startsWith('lit/')");
    expect(config).toContain("fileName: 'fonts.css'");
    expect(files.map((f) => f.path)).toEqual(expect.arrayContaining(['vite.lib.config.ts', 'tsconfig.build.json', '.storybook/manager.ts']));
    expect(files.find((f) => f.path === '.storybook/preview.ts')!.content).toContain("'Guides', ['Introduction', 'Installation', 'How to use', 'Theming'");
  });
});
