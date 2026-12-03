import { describe, expect, it } from 'vitest';

import { readComponentApis, moduleExports } from '../src/code/api.ts';
import { mapComponent } from '../src/code/map.ts';
import { codeStories } from '../src/generate/code/stories.ts';
import type { IRComponentSet } from '../src/ir/types.ts';

const src = { from: './test/fixtures/code-lib/index.ts', root: '.' };
const exportsList = moduleExports(src);
const apis = readComponentApis(src, ['Button']);
const variant = (id: string, values: Record<string, string>) => ({ nodeId: id, name: Object.entries(values).map(([k, v]) => `${k}=${v}`).join(', '), values, style: { width: 80 } as never, parts: [] });
const set: IRComponentSet = {
  targetId: 'B', nodeId: 'B:1', name: 'Button', description: 'Buttons start actions.', page: 'p', notes: [], hash: '', docFrames: [],
  properties: [
    { name: 'Style', rawName: 'Style', type: 'VARIANT', default: 'Primary', options: ['Primary', 'Secondary'] },
    { name: 'State', rawName: 'State', type: 'VARIANT', default: 'Enabled', options: ['Enabled', 'Hover', 'Skeleton'] },
    { name: 'Button text', rawName: 'Button text#1', type: 'TEXT', default: 'Save' },
  ],
  variants: [variant('V:1', { Style: 'Primary', State: 'Enabled' }), variant('V:2', { Style: 'Secondary', State: 'Hover' }), variant('V:3', { Style: 'Primary', State: 'Skeleton' })],
};

describe('code mode: stories of the real component', () => {
  const entry = mapComponent('Button', [set], apis.get('Button')!, exportsList);
  const r = codeStories({ name: 'Button', title: 'Components/Button', from: '@acme/ui', sets: [set], entry, api: apis.get('Button')!, fileKey: 'F', parent: 'Toolbar', examples: { size: 'md' } });
  const tsx = r.files[0]!.content;
  const mdx = r.files[1]!.content;

  it('imports the real component and sets it up from Figma through the map', () => {
    expect(tsx).toContain("import { Button, ButtonSkeleton, Toolbar } from '@acme/ui';");
    expect(tsx).toContain("  args: { kind: 'primary', children: 'Save', size: 'md' },");
    expect(tsx).toMatch(/export const Secondary: Story = \{\n  name: 'Secondary',\n  args: \{ kind: 'secondary' \},\n  decorators: \[inParent\],/);
    expect(tsx).toMatch(/    children: \{ control: [^,]+, description: 'Figma: Button text\.' \},/);
    expect(tsx).toMatch(/kind: \{ control: 'inline-radio', options: \['primary', 'secondary', 'danger--primary', 'ghost'\], description: 'Figma: Style\. The kind of button\.' \}/);
  });

  it('shows states the way code sets them: a skeleton component, and hover by interaction', () => {
    expect(tsx).toContain("<Labelled label='Skeleton'><ToolbarStory><ButtonSkeletonStory /></ToolbarStory></Labelled>");
    expect(tsx).toContain('Hover: real interactions on the component');
    expect(r.interactive).toEqual({ values: { State: ['Hover'] }, variants: ['V:2'] });
    expect(tsx).toMatch(/data-figma-variant='V:1'/);
    expect(tsx).not.toMatch(/data-figma-variant='V:2'/);
  });

  it('writes a docs page with the Figma-to-code table and code-only props', () => {
    expect(mdx).toContain('<Title>Button</Title>');
    expect(mdx).toContain('Buttons start actions.');
    expect(mdx).toMatch(/## Figma to code[\s\S]*Style[\s\S]*kind/);
    expect(mdx).toMatch(/### Only in code/);
  });

  it('sets opposite toggles the other way round, and passes props to a variant component', () => {
    const more = readComponentApis(src, ['Notice', 'Search']);
    const tf = (name: string) => ({ name, rawName: name, type: 'VARIANT' as const, default: 'False', options: ['False', 'True'] });
    const notice: IRComponentSet = { ...set, name: 'Notice', properties: [tf('High contrast'), { name: 'Close', rawName: 'Close#1', type: 'BOOLEAN', default: true }], variants: [variant('N:1', { 'High contrast': 'False' }), variant('N:2', { 'High contrast': 'True' })] };
    const n = codeStories({ name: 'Notice', title: 'Notice', from: '@acme/ui', sets: [notice], entry: mapComponent('Notice', [notice], more.get('Notice')!, exportsList), api: more.get('Notice')!, fileKey: 'F' }).files[0]!.content;
    expect(n).toContain('args: { lowContrast: true, hideCloseButton: false }');
    expect(n).toContain("<Labelled label='True'><Component {...args} {...{ lowContrast: false }} /></Labelled>");
    expect(n).toContain("<Labelled label='Close: off'><Component {...args} hideCloseButton={true} /></Labelled>");
    expect(n).toMatch(/data-figma-variant='N:2'.*lowContrast: false/);

    const search: IRComponentSet = { ...set, name: 'Search', properties: [tf('Expandable')], variants: [variant('S:1', { Expandable: 'False' }), variant('S:2', { Expandable: 'True' })] };
    const t = codeStories({ name: 'Search', title: 'Search', from: '@acme/ui', sets: [search], entry: mapComponent('Search', [search], more.get('Search')!, exportsList), api: more.get('Search')!, fileKey: 'F' }).files[0]!.content;
    expect(t).toContain("import { ExpandableSearch, Search } from '@acme/ui';");
    expect(t).toContain("<Labelled label='True'><ExpandableSearchStory {...args} /></Labelled>");
    expect(t).toMatch(/data-figma-variant='S:2'[^\n]*<ExpandableSearchStory \{\.\.\.args\}/);
  });

  it('renders the designed trigger, fills labels and messages from Figma copy, and keeps tests precise', () => {
    const more = readComponentApis(src, ['Hint', 'Picker']);
    const part = (over: Record<string, unknown>) => ({ path: String(over.name), parent: '', style: {} as never, type: 'FRAME', ...over }) as never;
    const hint: IRComponentSet = {
      ...set, name: 'Hint',
      properties: [{ name: 'Position', rawName: 'Position', type: 'VARIANT', default: 'Top', options: ['Top', 'Bottom'] }, { name: 'Trigger', rawName: 'Trigger#1', type: 'INSTANCE_SWAP', default: '1:2' }],
      variants: ['Top', 'Bottom'].map((v, i) => ({ ...variant(`H:${i}`, { Position: v }), parts: [part({ name: 'Content', type: 'INSTANCE', instanceProps: { 'Hint text': 'Saved to drafts' } }), part({ name: 'Trigger', type: 'INSTANCE', instanceOf: 'Help', refs: { mainComponent: 'Trigger' } })] })),
    };
    const h = codeStories({ name: 'Hint', title: 'Hint', from: '@acme/ui', sets: [hint], entry: mapComponent('Hint', [hint], more.get('Hint')!, exportsList), api: more.get('Hint')!, fileKey: 'F', icons: { from: '@acme/icons', names: new Set(['Help']) } });
    const t = h.files[0]!.content;
    expect(t).toContain("import { Help } from '@acme/icons';");
    expect(t).toMatch(/children: <button type="button" aria-label='Help'[^>]*><Help \/><\/button>/);
    expect(t).toContain("children: { control: false,");
    expect(t).toContain("label: 'Saved to drafts'");
    expect(h.copied).toEqual(['label = "Saved to drafts" (Figma "Hint text" on "Content")']);

    const states = ['Enabled', 'Error', 'Disabled'];
    const picker: IRComponentSet = {
      ...set, name: 'Picker',
      properties: [{ name: 'State', rawName: 'State', type: 'VARIANT', default: 'Enabled', options: states }],
      variants: states.map((v, i) => ({ ...variant(`P:${i}`, { State: v }), style: { width: 288, sizingH: 'FIXED' } as never, parts: [part({ name: 'Choose a time', parent: 'Label margin', type: 'TEXT', text: 'Choose a time' }), part({ name: 'Menu', type: 'INSTANCE', instanceProps: { 'Label text': 'Label', 'Error text': 'Pick a valid time' } })] })),
    };
    const known = [{ story: 'State', rules: ['aria-allowed-attr'], reason: 'Upstream markup.' }, { story: 'Nope', rules: ['x'], reason: 'y' }];
    const pk = codeStories({ name: 'Picker', title: 'Picker', from: '@acme/ui', sets: [picker], entry: mapComponent('Picker', [picker], more.get('Picker')!, exportsList), api: more.get('Picker')!, fileKey: 'F', knownIssues: known });
    const ps = pk.files[0]!.content;
    expect(ps).toContain("labelText: 'Choose a time'");
    expect(ps).toContain("invalidText: 'Pick a valid time'");
    expect(ps).toContain("<Labelled label='Disabled' width={288} inactive>");
    expect(ps).toContain("{ id: 'color-contrast', selector: '*:not([data-inactive] *)' }, { id: 'aria-allowed-attr', enabled: false }");
    expect(ps).toContain('// Known issue (config code.knownIssues): aria-allowed-attr: Upstream markup.');
    expect(pk.unknownIssues).toEqual(['Nope']);
    expect(pk.files[1]!.content).toMatch(/## Known issues[\s\S]*aria-allowed-attr[\s\S]*Upstream markup\./);
  });
});
