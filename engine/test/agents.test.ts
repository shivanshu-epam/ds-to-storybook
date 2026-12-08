import { describe, expect, it } from 'vitest';

import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { agentsInit, componentsText, componentText, findComponent, readTokens, searchTokens } from '../src/agents/lookup.ts';
import { accuracyByComponent, agentsGuide, CONTRACT_VERSION, customElementsManifest, metaDoc, usageOf, type Contract } from '../src/generate/agents.ts';

const contract: Contract = {
  $schema: 'x', version: CONTRACT_VERSION, mode: 'generate',
  designSystem: { name: 'Acme DS', package: '@acme/ui', figma: { fileKey: 'F', fileName: 'Acme DS', version: '42' }, generatedBy: 'ds-sync 0.4.0' },
  tokens: { css: '@acme/ui/tokens.css', json: '@acme/ui/tokens.json' },
  components: [
    { name: 'Button', title: 'Components/Button', import: "import { Button } from '@acme/ui';", buildingBlock: false, description: 'A button starts an action. It is the main control.', usage: { status: 'accepted', whenToUse: ['Use a button to start an action.'], whenNotToUse: ['Do not use it to navigate: use a link.'] }, props: [{ name: 'variant', type: "'primary' | 'ghost'", figma: 'Variant' }, { name: 'children', figma: 'Label' }], figma: { fileKey: 'F', nodeIds: ['1:1'] }, complete: true },
    { name: 'Tag', title: 'Components/Tag', import: "import { Tag } from '@acme/ui';", buildingBlock: false, usage: { status: 'proposed', whenToUse: ['Use a tag to label an item.'], whenNotToUse: [] }, props: [], figma: { fileKey: 'F', nodeIds: ['2:1'] }, complete: false },
    { name: 'ButtonBase', title: 'Components/Button/ButtonBase', import: "import { ButtonBase } from '@acme/ui';", buildingBlock: true, props: [], figma: { fileKey: 'F', nodeIds: ['3:1'] }, complete: true },
  ],
};

describe('agent-ready output', () => {
  it('writes AGENTS.md: rules, how to look things up, the component index, drafts marked, building blocks last', () => {
    const md = agentsGuide(contract);
    expect(md).toContain('# Acme DS: instructions for AI coding agents');
    expect(md).toContain('imported from `@acme/ui`');
    expect(md).toContain('Never invent a prop, variant, size or colour name');
    expect(md).toContain('(`@acme/ui/tokens.css`)');
    expect(md).toContain('claude mcp add --transport http acme-ui-storybook http://localhost:6006/mcp');
    expect(md).toContain('| `Button` | Use a button to start an action. | `variant`, `children` | not checked |');
    expect(md).toContain('| `Tag` | Use a tag to label an item. (draft) | — | not checked |');
    expect(md).toMatch(/## Building blocks \(do not use directly\)\n\n`ButtonBase`/);
    expect(md).not.toMatch(/\| `ButtonBase` \|/);
  });

  it('writes the meta JSDoc Storybook gives agents: description, usage with its status, and a summary', () => {
    const doc = metaDoc({ description: contract.components[0]!.description, usage: contract.components[0]!.usage });
    expect(doc).toBe('/**\n * A button starts an action. It is the main control.\n *\n * When to use:\n * - Use a button to start an action.\n *\n * When not to use:\n * - Do not use it to navigate: use a link.\n *\n * @summary A button starts an action.\n */\n');
    expect(metaDoc({ usage: contract.components[1]!.usage })).toContain('When to use (draft, not reviewed yet):');
    expect(metaDoc({ description: 'A part. */ evil', buildingBlock: true })).toContain('A part. *\\/ evil');
    expect(metaDoc({})).toBe('');
    expect(usageOf({ status: 'rejected', sources: {} })).toBeUndefined();
  });
});

describe('agent-ready: accuracy, Web Components, lookups', () => {
  const acc = accuracyByComponent({ date: '2026-12-08', findings: [{ component: 'Button', status: 'fixed' }, { component: 'Tag', status: 'open' }, { component: 'Tag', status: 'accepted' }], notChecked: [{ name: 'ButtonBase' }] }, ['Button', 'Tag', 'ButtonBase']);
  const checked: Contract = { ...contract, components: contract.components.map((c) => (acc.get(c.name) ? { ...c, accuracy: acc.get(c.name)! } : c)) };

  it('counts each component\'s account from the last check, and tells agents which to trust', () => {
    expect(acc.get('Button')).toEqual({ accurate: true, open: 0, fixed: 1, explained: 0, checked: '2026-12-08' });
    expect(acc.get('Tag')).toEqual({ accurate: false, open: 1, fixed: 0, explained: 1, checked: '2026-12-08' });
    expect(acc.has('ButtonBase')).toBe(false);
    const md = agentsGuide(checked);
    expect(md).toContain('| `Button` | Use a button to start an action. | `variant`, `children` | accurate |');
    expect(md).toContain('| `Tag` | Use a tag to label an item. (draft) | — | 1 open |');
    expect(md).toContain('6. Prefer components marked accurate');
    expect(md).toContain('For the 1 with open differences, `ACCURACY.md` lists what differs');
  });

  it('writes the Web Components guide with tags and attributes, and says what the MCP server serves for them', () => {
    const wc: Contract = { ...checked, designSystem: { ...checked.designSystem, framework: 'web-components' }, components: checked.components.map((c) => ({ ...c, tag: `acme-${c.name.toLowerCase()}`, import: "import '@acme/ui';", props: c.props.map((p) => (p.name === 'children' ? { ...p, name: 'hasIcon' } : p)) })) };
    const md = agentsGuide(wc);
    expect(md).toContain('Build UI from these custom elements (`<acme-button>`');
    expect(md).toContain('| `<acme-button>` | Use a button to start an action. | `variant`, `has-icon` | accurate |');
    expect(md).toContain('http://localhost:6007/mcp');
    expect(md).toMatch(/its docs tools are not there: read `contract.json` and `custom-elements.json`/);
    expect(componentText(wc, findComponent(wc, '<acme-button>')!)).toMatch(/Button <acme-button>[\s\S]*Attributes:\n  variant +'primary' \| 'ghost'  ← Figma "Variant"\n  has-icon/);
  });

  it('writes a Custom Elements Manifest: attributes, slots, parts and the element definitions', () => {
    const m = JSON.parse(customElementsManifest({ components: [{ name: 'Button', module: 'Button', description: 'A button.', typings: [{ tag: 'acme-button', className: 'AcmeButton', props: [{ name: 'hasIcon', type: 'boolean' }] }], source: '<span part="label"><slot></slot></span><slot name="icon"></slot>', figma: { hasIcon: 'Icon (boolean)' } }] }));
    expect(m.schemaVersion).toBe('2.1.0');
    const d = m.modules[0].declarations[0];
    expect(d).toMatchObject({ kind: 'class', name: 'AcmeButton', tagName: 'acme-button', customElement: true, description: 'A button.' });
    expect(d.attributes).toEqual([{ name: 'has-icon', fieldName: 'hasIcon', type: { text: 'boolean' }, description: 'Figma: Icon (boolean)' }]);
    expect(d.slots.map((s: { name: string }) => s.name)).toEqual(['', 'icon']);
    expect(d.cssParts).toEqual([{ name: 'label' }]);
    expect(m.modules[0].exports.map((e: { kind: string }) => e.kind)).toEqual(['js', 'custom-element-definition']);
  });

  it('looks components and tokens up from the generated files, and adds its own section to an app\'s AGENTS.md once', () => {
    const sb = mkdtempSync(join(tmpdir(), 'sb-'));
    writeFileSync(join(sb, 'contract.json'), JSON.stringify(checked));
    mkdirSync(join(sb, 'src', 'tokens'), { recursive: true });
    writeFileSync(join(sb, 'src', 'tokens', 'tokens.json'), JSON.stringify({ Colors: { Blue: { 6: { $type: 'color', $value: '#1677ff', $extensions: { 'com.ds-sync.css': '--Colors-Blue-6', 'com.ds-sync.modes': { Light: '#1677ff', Dark: '#1668dc' } } } }, Red: { 6: { $type: 'color', $value: '#ff4d4f' } } } }));
    expect(componentsText(checked)).toMatch(/Button +accurate +Use a button to start an action\./);
    expect(findComponent(checked, 'button')?.name).toBe('Button');
    expect(componentText(checked, findComponent(checked, 'Tag')!)).toContain('Matches Figma: 1 open difference (ACCURACY.md), 0 fixed');
    const tokens = readTokens(sb);
    expect(searchTokens(tokens, 'blue 6')).toEqual([{ name: 'Colors/Blue/6', css: '--Colors-Blue-6', type: 'color', value: '#1677ff', modes: { Light: '#1677ff', Dark: '#1668dc' } }]);
    const app = mkdtempSync(join(tmpdir(), 'app-'));
    writeFileSync(join(app, 'CLAUDE.md'), '# App\n\nKeep this.\n');
    expect(agentsInit({ appDir: app, storybookDir: sb }).action).toBe('added');
    expect(agentsInit({ appDir: app, storybookDir: sb }).action).toBe('unchanged');
    const text = readFileSync(join(app, 'CLAUDE.md'), 'utf8');
    expect(text.startsWith('# App\n\nKeep this.\n\n<!-- ds-sync:start')).toBe(true);
    expect(text).toContain('npx @shivanshu.mathur/ds-sync component <Name> --dir');
    writeFileSync(join(app, 'CLAUDE.md'), text.replace('Build UI with', 'Build all UI with') + '\nAfter.\n');
    expect(agentsInit({ appDir: app, storybookDir: sb }).action).toBe('updated');
    expect(readFileSync(join(app, 'CLAUDE.md'), 'utf8')).toMatch(/Build UI with[\s\S]*ds-sync:end -->\n\nAfter\.\n$/);
  });
});
