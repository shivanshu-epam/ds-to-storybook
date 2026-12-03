import { describe, expect, it } from 'vitest';

import { moduleExports, readComponentApis } from '../src/code/api.ts';
import { mapComponent } from '../src/code/map.ts';
import { validateDecisions, type CodeDecision } from '../src/decisions/decisions.ts';
import { buildDocSpec, loadReferences } from '../src/docspec/build.ts';
import { codeStories } from '../src/generate/code/stories.ts';
import type { IRComponentSet } from '../src/ir/types.ts';

const src = { from: './test/fixtures/code-lib/index.ts', root: '.' };
const exportsList = moduleExports(src);
const apis = readComponentApis(src, ['Popup', 'Group2', 'Group2Item']);
const v = (name: string, options: string[], d = options[0]!) => ({ name, rawName: name, type: 'VARIANT' as const, default: d, options });
const variant = (id: string, values: Record<string, string>) => ({ nodeId: id, name: Object.entries(values).map(([k, x]) => `${k}=${x}`).join(', '), values, style: { width: 80 } as never, parts: [] });
const combos = (props: ReturnType<typeof v>[]) => props.reduce<Record<string, string>[]>((acc, p) => acc.flatMap((a) => p.options.map((o) => ({ ...a, [p.name]: o }))), [{}]);
const setOf = (name: string, props: IRComponentSet['properties']): IRComponentSet => ({
  targetId: name, nodeId: `${name}:1`, name, description: '', page: 'p', notes: [], hash: 'h', docFrames: [], properties: props,
  variants: combos(props.filter((p) => p.type === 'VARIANT') as ReturnType<typeof v>[]).map((vals, i) => variant(`${name}:v${i}`, vals)),
});

describe('code map decisions', () => {
  const popup = setOf('Popup', [v('Position', ['Top', 'Bottom']), v('Alignment', ['Center', 'Start']), v('Arrow', ['Yes', 'No'])]);
  const decided: CodeDecision = {
    status: 'accepted',
    props: {
      Alignment: { shape: 'enum', prop: 'align', values: { Center: { value: '{Position}' }, Start: { value: '{Position}-start' } }, reason: 'align combines side and alignment.' },
      Arrow: { shape: 'none', reason: 'Popup always draws its caret.' },
    },
  };

  it('applies reviewed decisions first, checks them against the API, and keeps name matching for the rest', () => {
    const e = mapComponent('Popup', [popup], apis.get('Popup')!, exportsList, { decided });
    const by = (f: string) => e.mappings.find((m) => m.figma === f)!;
    expect(by('Position')).toMatchObject({ code: 'align', shape: 'enum' });
    expect(by('Alignment')).toMatchObject({ code: 'align', decided: 'accepted', confidence: 'high' });
    expect(by('Arrow')).toMatchObject({ shape: 'none', confirmed: true });
    expect(e.conflicts.join(' ')).not.toMatch(/Arrow/);
    expect(e.mappings.map((m) => m.figma)).toEqual(['Position', 'Alignment', 'Arrow']);

    const wrong = mapComponent('Popup', [popup], apis.get('Popup')!, exportsList, { decided: { status: 'proposed', props: { Arrow: { shape: 'boolean', prop: 'caret', reason: 'x' }, Alignment: { shape: 'enum', prop: 'align', values: { Start: { value: 'start' } }, reason: 'y' } } } });
    expect(wrong.conflicts).toEqual(expect.arrayContaining([
      'Decision for Figma "Arrow" not applied: Popup has no prop "caret". Name matching is used instead.',
      'Decision for Figma "Alignment" not applied: "start" is not a value of align (top, top-start, bottom, bottom-start). Name matching is used instead.',
    ]));
  });

  it('resolves values made from another property in every story and variant, and counts confirmed gaps as reviewed', () => {
    const entry = mapComponent('Popup', [popup], apis.get('Popup')!, exportsList, { decided });
    const r = codeStories({ name: 'Popup', title: 'Popup', from: '@acme/ui', sets: [popup], entry, api: apis.get('Popup')!, fileKey: 'F' });
    const tsx = r.files[0]!.content;
    expect(tsx).toContain("<Labelled label='Start'><Component {...args} {...{ align: 'top-start' }} /></Labelled>");
    expect(tsx).toMatch(/title='Position=Bottom, Alignment=Start, Arrow=Yes'[^\n]*align: 'bottom-start'/);
    expect(tsx).not.toMatch(/Arrow=No/);
    const spec = buildDocSpec({ name: 'Popup', title: 'Popup', buildingBlock: false, sets: [popup], fileKey: 'F', version: '1', refs: loadReferences(), report: { name: 'Popup', figmaSets: [], files: [], props: entry.mappings.filter((m) => m.code).map((m) => ({ prop: m.code!, figma: m.figma })), assumptions: [], gaps: [], dependencies: {} }, stories: tsx, mdx: r.files[1]!.content, interactive: r.interactive, notInCode: { Arrow: { reason: 'Popup always draws its caret.' } } });
    expect(spec.properties.find((p) => p.figma === 'Arrow')).toMatchObject({ coverage: 'n/a', description: { text: 'Not in code: Popup always draws its caret. (ds-sync.decisions.json).' } });
    expect(spec.coverage.variants).toMatchObject({ total: 8, rendered: 4, notInCode: 4 });
    expect(spec.coverage.complete).toBe(true);
  });

  it('sets a prop on the parent component an item is rendered inside', () => {
    const item = setOf('Group2Item', [v('Size', ['Small', 'Large'], 'Large')]);
    const entry = mapComponent('Group2Item', [item], apis.get('Group2Item')!, exportsList, { decided: { status: 'accepted', props: { Size: { shape: 'enum', prop: 'size', on: 'parent', values: { Small: { value: 'sm' }, Large: { value: 'lg' } }, reason: 'Size is set on the group.' } } }, parent: apis.get('Group2')! });
    expect(entry.mappings[0]).toMatchObject({ code: 'size', on: 'parent' });
    const tsx = codeStories({ name: 'Group2Item', title: 'G', from: '@acme/ui', sets: [item], entry, api: apis.get('Group2Item')!, fileKey: 'F', parent: 'Group2' }).files[0]!.content;
    expect(tsx).toContain("const inParent: Decorator = (Story) => <Group2Story {...{ size: 'lg' }}><Story /></Group2Story>;");
    expect(tsx).toContain("<Labelled label='Small'><Group2Story {...{ size: 'sm' }}><Component {...args} {...{  }} /></Group2Story></Labelled>");
    expect(tsx).not.toMatch(/^    size: \{/m);
    // A component of the parent's family (a skeleton of the whole group) is not nested inside the group.
    const st = setOf('Group2Item', [v('State', ['Enabled', 'Skeleton'])]);
    const e2 = mapComponent('Group2Item', [st], apis.get('Group2Item')!, exportsList, { decided: { status: 'accepted', props: { State: { shape: 'state', values: { Enabled: { value: 'base' }, Skeleton: { component: 'Group2Skeleton' } }, reason: 'r' } } }, parent: apis.get('Group2')! });
    const t2 = codeStories({ name: 'Group2Item', title: 'G', from: '@acme/ui', sets: [st], entry: e2, api: apis.get('Group2Item')!, fileKey: 'F', parent: 'Group2' }).files[0]!.content;
    expect(t2).toContain("<Labelled label='Skeleton'><Group2SkeletonStory /></Labelled>");
  });

  it('validates the code block of the decisions file', () => {
    const problems = validateDecisions({ version: 1, sets: { Popup: { status: 'accepted', code: { status: 'proposed', props: {
      Alignment: { shape: 'enum', prop: 'align', values: { Start: { value: '{Side}-start' }, Middle: { value: 'x' } }, reason: 'r' },
      Arrow: { shape: 'boolean', reason: '' },
      Nope: { shape: 'none', reason: 'r' },
    } } } } }, { components: [popup] } as never).map((p) => p.message);
    expect(problems).toEqual([
      'code.props.Alignment: "{Side}" in "Start" is not a variant property of this set.',
      'code.props.Alignment: "Middle" is not a value of this Figma property.',
      'code.props.Arrow: says no reason.',
      'code.props.Arrow: shape "boolean" needs a prop.',
      'code.props.Nope: not a property of this Figma set.',
    ]);
  });
});
