import { describe, expect, it } from 'vitest';

import { normalizeSvg, iconExportName } from '../src/generate/icons.ts';
import { generateStyles, type StyleModel } from '../src/generate/styles.ts';
import { docTabs } from '../src/generate/templates/common.ts';
import { modeRuns, vitestConfig } from '../src/generate/project.ts';
import { loadTokens, TokenResolver, tokensCss } from '../src/generate/tokens.ts';
import type { IRVariant } from '../src/ir/types.ts';
import { genericTemplate, instanceRef, type RegistryEntry } from '../src/generate/templates/generic.ts';
import { buildComponentSet } from '../src/ir/build.ts';
import type { FigmaNode } from '../src/figma/types.ts';

const tokens = loadTokens({
  variables: {
    'primitives.color': [['blue/600', 'C', { a: '#4f46e5', b: '#ff7a00' }, 'var(--color-blue-600)']],
    'primitives.dimension': [['size/4', 'F', 16, 'var(--size-4)'], ['size/8', 'F', 32, 'var(--size-8)']],
    'semantic.color': [
      ['interactive/bg/primary/default', 'C', { light: '@primitives.color:blue/600', dark: '@primitives.color:blue/600' }, 'var(--interactive-bg-primary-default)'],
      ['border/interactive/focus', 'C', { light: '@primitives.color:blue/600', dark: '@primitives.color:blue/600' }, 'var(--border-interactive-focus)'],
    ],
    'semantic.dimension': [
      ['space/inline/lg', 'F', '@primitives.dimension:size/4', 'var(--space-inline-lg)'],
      ['space/stack/lg', 'F', '@primitives.dimension:size/4', 'var(--space-stack-lg)'],
    ],
  },
});

describe('tokens', () => {
  it('writes the default mode to :root and other modes to attribute blocks', () => {
    const css = tokensCss(tokens, { 'semantic.color': 'data-theme', 'primitives.color': 'data-project' });
    expect(css).toContain('--color-blue-600: #4f46e5;');
    expect(css).toContain('--interactive-bg-primary-default: var(--color-blue-600);');
    expect(css).toContain('--space-inline-lg: var(--size-4);');
    expect(css).toContain('[data-project="b"] {\n  --color-blue-600: #ff7a00;');
    expect(css).toContain('[data-theme="dark"] {');
  });

  it('matches values to semantic tokens, guided by property hints over variant words', () => {
    const r = new TokenResolver(tokens);
    // Same value, different variables: the property hint decides.
    expect(r.css('#4f46e5', 'v:bg', ['bg', 'surface'], ['primary', 'default'])).toBe('var(--interactive-bg-primary-default)');
    expect(r.css('#4f46e5', 'v:ring', ['border', 'focus'], ['primary', 'default'])).toBe('var(--border-interactive-focus)');
    // Hint order: "inline" before "stack".
    expect(r.css('16px', 'v:pad', ['inline', 'space'])).toBe('var(--space-inline-lg)');
    // One Figma variable keeps its first token everywhere.
    expect(r.css('16px', 'v:pad', ['stack', 'space'])).toBe('var(--space-inline-lg)');
    // …for that value: a variable with modes that Figma resolves to 32px elsewhere renders 32px there, not its 16px token.
    expect(r.css('32px', 'v:pad', ['stack', 'space'])).toBe('var(--size-8)');
    // Raw in Figma stays raw; bound but unmatched stays raw and is reported.
    expect(r.css('#123456', null, ['bg'])).toBe('#123456');
    expect(r.css('#abcdef', 'v:x', ['bg'])).toBe('#abcdef');
    expect(r.decisions.map((d) => d.reason)).toEqual(expect.arrayContaining(['bound', 'raw-in-figma', 'no-matching-token']));
  });
});

function v(values: Record<string, string>, fill: string, padding: number): IRVariant {
  return {
    nodeId: Object.values(values).join('-'),
    name: Object.entries(values).map(([k, x]) => `${k}=${x}`).join(', '),
    values,
    style: { fills: [{ value: fill, variableId: null }], strokes: [], paddingLeft: { value: padding, variableId: null }, paddingRight: { value: padding, variableId: null } },
    parts: [],
  };
}

describe('generateStyles', () => {
  const variants: IRVariant[] = [];
  for (const variant of ['Primary', 'Secondary']) {
    for (const size of ['Sm', 'Md']) {
      for (const state of ['Default', 'Hover']) {
        const fill = variant === 'Primary' ? (state === 'Hover' ? '#111111' : '#222222') : '#eeeeee';
        variants.push(v({ Variant: variant, Size: size, State: state }, fill, size === 'Sm' ? 12 : 16));
      }
    }
  }
  const model: StyleModel = {
    axes: [
      { figma: 'Variant', attr: 'variant', values: { Primary: 'primary', Secondary: 'secondary' } },
      { figma: 'Size', attr: 'size', values: { Sm: 'sm', Md: 'md' } },
    ],
    stateAxes: [{ figma: 'State', states: { Default: null, Hover: { target: 'root', selector: ':hover' } } }],
    roles: [{ role: 'root', kind: 'box', find: (x) => ({ style: x.style }) }],
  };
  const out = generateStyles(variants, model, new TokenResolver(tokens));

  it('finds the smallest set of axes each property depends on', () => {
    expect(out.dependencies['root.background']).toEqual(['Variant', 'State']);
    expect(out.dependencies['root.padding']).toEqual(['Size']);
    expect(out.dependencies['root.opacity']).toEqual([]);
  });

  it('emits one rule per combination and skips states equal to their base', () => {
    expect(out.css).toContain('.root:where([data-size="sm"]) {\n  padding: 0 12px 0 12px;\n}');
    expect(out.css).toContain('.root:where([data-variant="primary"]:hover) {\n  background: #111111;\n}');
    // Secondary hover equals secondary default: inherited, not emitted.
    expect(out.css).not.toContain('.root:where([data-variant="secondary"]:hover)');
  });
});

describe('generateStyles: a value set on the base state only', () => {
  // Carbon's Button after a designer widened one variant: padding 8 on Size=Lg, State=Enabled only.
  const model: StyleModel = {
    axes: [{ figma: 'Size', attr: 'size', values: { Sm: 'sm', Md: 'md', Lg: 'lg' } }],
    stateAxes: [{ figma: 'State', states: { Enabled: null, Hover: { target: 'root', selector: ':hover' }, Disabled: { target: 'root', selector: '[data-disabled]' }, Skeleton: { target: 'root', selector: '[data-state="skeleton"]' } } }],
    roles: [{ role: 'root', kind: 'box', find: (x) => ({ style: x.style }) }],
  };
  const build = (make: (values: Record<string, string>, padding: number) => IRVariant) => {
    const variants: IRVariant[] = [];
    for (const size of ['Sm', 'Md', 'Lg']) for (const state of ['Enabled', 'Hover', 'Disabled', 'Skeleton']) variants.push(make({ Size: size, State: state }, size === 'Lg' && state === 'Enabled' ? 8 : 0));
    return generateStyles(variants, model, new TokenResolver(tokens));
  };
  const LG_STATES = ['[data-size="lg"]:hover', '[data-size="lg"][data-disabled]', '[data-size="lg"][data-state="skeleton"]'];

  it('resets it on the other states of that variant, where Figma sets no padding', () => {
    // No padding at all in Figma (0 is not written): the Enabled rule has no state condition, so it reaches every
    // state of Size=Lg; each other state resets it, after it.
    const out = build((values, padding) => { const x = v(values, '#0f62fe', padding); if (!padding) { delete x.style.paddingLeft; delete x.style.paddingRight; } return x; });
    expect(out.css).toContain('.root:where([data-size="lg"]) {\n  padding: 0 8px 0 8px;\n}');
    for (const sel of LG_STATES) {
      const rule = `.root:where(${sel}) {\n  padding: unset;\n}`;
      expect(out.css).toContain(rule);
      expect(out.css.indexOf(rule)).toBeGreaterThan(out.css.indexOf('padding: 0 8px 0 8px;'));
    }
    expect(out.dependencies['root.padding']).toEqual(['+1 variant override', '+3 state overrides']);
    expect(out.css).not.toContain('[data-size="md"]:hover');
  });

  it("restates the other states' own value where Figma sets one", () => {
    const out = build((values, padding) => v(values, '#0f62fe', padding));
    expect(out.css).toContain('.root {\n  background: #0f62fe;\n  box-shadow: none;\n  opacity: 1;\n  padding: 0 0 0 0;\n}');
    for (const sel of LG_STATES) expect(out.css).toContain(`.root:where(${sel}) {\n  padding: 0 0 0 0;\n}`);
  });
});

describe('icons and docs', () => {
  it('names icons and makes SVGs currentColor and inert', () => {
    expect(iconExportName('Icon/nav/chevron-down/20')).toBe('navChevronDown20');
    const svg = normalizeSvg('<svg width="20" height="20" viewBox="0 0 20 20" onload="x()"><path fill="#111827" stroke="none"/><script>bad()</script></svg>');
    expect(svg).toBe('<svg width="100%" height="100%" aria-hidden="true" focusable="false" viewBox="0 0 20 20"><path fill="currentColor" stroke="none"/></svg>');
  });

  it('drops the icon component\'s own alpha, which the instance\'s colour replaces (Ant\'s icons are black at 0.45)', () => {
    // The Avatar's icon: white in Figma; with the 0.45 kept, white at 45% over the grey drew #dcdcdc.
    expect(normalizeSvg('<svg viewBox="0 0 24 24" fill="none"><path d="M1" fill="black" fill-opacity="0.45"/></svg>'))
      .toBe('<svg width="100%" height="100%" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none"><path d="M1" fill="currentColor"/></svg>');
    // Two tones keep their relation to the most opaque one.
    expect(normalizeSvg('<svg viewBox="0 0 24 24"><path fill="#000" fill-opacity="0.85"/><path fill="#000" fill-opacity="0.17"/></svg>'))
      .toContain('<path fill="currentColor"/><path fill="currentColor" fill-opacity="0.2"/>');
    // A fully opaque shape next to a see-through one: nothing to change.
    const both = '<svg viewBox="0 0 24 24"><path fill="currentColor"/><path fill="currentColor" fill-opacity="0.3"/></svg>';
    expect(normalizeSvg(both)).toContain('<path fill="currentColor"/><path fill="currentColor" fill-opacity="0.3"/>');
  });

  it('structures doc frames by font size and drops Figma-only sections', () => {
    const tabs = docTabs(
      [{ nodeId: '1:1', name: 'Documentation / Usage', blocks: [
        { nodeId: 'a', text: 'Button', fontSize: 36 },
        { nodeId: 'b', text: 'Usage', fontSize: 14 },
        { nodeId: 'c', text: 'Live demo', fontSize: 24 },
        { nodeId: 'd', text: 'No Storybook is linked yet.', fontSize: 12 },
        { nodeId: 'e', text: 'Overview', fontSize: 24 },
        { nodeId: 'f', text: 'A button triggers an action.', fontSize: 14 },
      ] }],
      'Button',
    );
    expect(tabs).toEqual([{ title: 'Usage', nodeId: '1:1', sections: [{ heading: 'Overview', level: 3, paragraphs: ['A button triggers an action.'] }] }]);
  });
});

describe('one odd variant', () => {
  it('becomes a single override rule instead of multiplying every rule', () => {
    const variants: IRVariant[] = [];
    for (const variant of ['Primary', 'Danger']) {
      for (const size of ['Sm', 'Md', 'Lg']) {
        for (const state of ['Default', 'Hover']) {
          let fill = variant === 'Primary' ? '#222222' : '#cc0000';
          if (state === 'Hover') fill = variant === 'Primary' ? '#111111' : '#990000';
          // The designer recoloured one combination.
          if (variant === 'Danger' && size === 'Md' && state === 'Default') fill = '#00cc66';
          variants.push(v({ Variant: variant, Size: size, State: state }, fill, 16));
        }
      }
    }
    const model: StyleModel = {
      axes: [
        { figma: 'Variant', attr: 'variant', values: { Primary: 'primary', Danger: 'danger' } },
        { figma: 'Size', attr: 'size', values: { Sm: 'sm', Md: 'md', Lg: 'lg' } },
      ],
      stateAxes: [{ figma: 'State', states: { Default: null, Hover: { target: 'root', selector: ':hover' } } }],
      roles: [{ role: 'root', kind: 'box', find: (x) => ({ style: x.style }) }],
    };
    const out = generateStyles(variants, model, new TokenResolver(tokens));
    expect(out.dependencies['root.background']).toEqual(['Variant', 'State', '+1 variant override']);
    const rules = out.css.split('\n\n').filter((r) => r.includes('background'));
    expect(rules).toHaveLength(5); // 2 variants × 2 states (hover for danger and primary) + 1 override
    // Order: base, then the override, then hover (which must still win on the overridden combination).
    const order = rules.map((r) => r.split(' {')[0]);
    expect(order.indexOf('.root:where([data-variant="danger"][data-size="md"])')).toBeGreaterThan(order.indexOf('.root:where([data-variant="danger"])'));
    expect(order.indexOf('.root:where([data-variant="danger"]:hover)')).toBeGreaterThan(order.indexOf('.root:where([data-variant="danger"][data-size="md"])'));
  });
});

describe('mode test runs', () => {
  const toolbars = [{ key: 'theme', modes: ['light', 'dark'] }, { key: 'project', modes: ['project-a', 'project-b'] }];
  it('runs the defaults once, then every other mode once', () => {
    expect(modeRuns(toolbars).map((r) => r.name)).toEqual(['storybook', 'storybook (theme: dark)', 'storybook (project: project-b)']);
  });
  it('passes the mode to the preview through VITE_DS_MODES', () => {
    const config = vitestConfig(toolbars);
    expect(config).toContain('run("storybook (theme: dark)", {"theme":"dark"}),');
    expect(config).toContain("'import.meta.env.VITE_DS_MODES'");
    expect(config).toContain('(defaults, theme=dark, project=project-b)');
  });
});

describe('known issues per mode', () => {
  const stories = "import type { Meta, StoryObj } from '@storybook/react-vite';\n\nconst meta = {\n  parameters: { figma: {} },\n};\n";
  it('accepts an issue only in the listed modes', async () => {
    const { acceptKnownIssue, parseModeKey } = await import('../src/generate/index.ts');
    expect(parseModeKey('theme=dark project=b')).toEqual({ theme: 'dark', project: 'b' });
    expect(parseModeKey('default')).toEqual({});
    const out = acceptKnownIssue(stories, { 'theme=dark': 'low contrast' });
    expect(out).toContain("import { inModes } from '../../storybook/modes';");
    expect(out).toContain(`a11y: { test: inModes({"theme":"dark"}) ? 'todo' : 'error' },\n    figma: {}`);
    expect(acceptKnownIssue(stories, 'always')).toContain("a11y: { test: 'todo' },");
  });

  it('applies the accepted issues of the components a component renders, naming each source', async () => {
    const { inheritedIssue } = await import('../src/generate/index.ts');
    const issues = { Button: { 'project=b': 'orange is 3.28:1' }, Badge: { 'theme=dark': 'dark text is 3.5:1' }, Page: { 'theme=dark': 'own issue' }, Icon: 'always low' };
    expect(inheritedIssue('Page', issues, ['Button', 'Badge', 'Spacer'])).toEqual({ 'theme=dark': 'own issue; Badge: dark text is 3.5:1', 'project=b': 'Button: orange is 3.28:1' });
    expect(inheritedIssue('Card', issues, ['Button'])).toEqual({ 'project=b': 'Button: orange is 3.28:1' });
    expect(inheritedIssue('Card', issues, ['Spacer'])).toBeUndefined();
    expect(inheritedIssue('Toolbar', issues, ['Icon', 'Button'])).toBe('project=b: Button: orange is 3.28:1; Icon: always low');
  });
});

describe('variants that share their values', () => {
  it('fall back to every axis with overrides instead of failing', () => {
    // A variant whose name lacks a property reads the same values as another but is styled differently.
    // Three variants with the same values and three fills: more overrides than any axis set allows (the old search had no answer).
    const variants = [v({ Variant: 'Primary' }, '#111111', 12), v({ Variant: 'Primary' }, '#eeeeee', 12), v({ Variant: 'Primary' }, '#444444', 12), v({ Variant: 'Secondary' }, '#222222', 12)];
    const model: StyleModel = { axes: [{ figma: 'Variant', attr: 'variant', values: { Primary: 'primary', Secondary: 'secondary' } }], stateAxes: [], roles: [{ role: 'root', kind: 'box', find: (x) => ({ style: x.style }) }] };
    const out = generateStyles(variants, model, new TokenResolver(tokens));
    expect(out.dependencies['root.background']![0]).toBe('Variant');
    expect(out.css).toContain('#222222');
    expect(out.dependencies['root.background']!.at(-1)).toMatch(/variant overrides?$/);
  });
});

describe('sizes Figma resolves that CSS would not', () => {
  const r = new TokenResolver(tokens);
  const one = (style: IRVariant['style'], parts: IRVariant['parts'], roles: StyleModel['roles']) =>
    generateStyles([{ nodeId: '1', name: 'A=B', values: { A: 'B' }, style, parts }], { axes: [], stateAxes: [], roles }, r).css;
  const base = { fills: [], strokes: [] };

  it('keeps the width of a hugging frame whose children all fill it', () => {
    const style = { ...base, layoutMode: 'VERTICAL', sizingH: 'HUG', sizingV: 'HUG', width: 280, height: 40 } as IRVariant['style'];
    const row = { path: 'row', parent: '', name: 'row', type: 'FRAME', style: { ...base, sizingH: 'FILL', width: 280 } } as IRVariant['parts'][number];
    const css = one(style, [row], [{ role: 'root', kind: 'node', find: (x) => ({ style: x.style }) }]);
    expect(css).toMatch(/width: 280px/);
    // A child that hugs gives the frame its width: nothing to fix.
    expect(one(style, [{ ...row, style: { ...row.style, sizingH: 'HUG' } }], [{ role: 'root', kind: 'node', find: (x) => ({ style: x.style }) }])).not.toMatch(/width: 280px/);
  });

  it('keeps layers that hug or have a fixed size from stretching across the frame, as Figma does', () => {
    const node: StyleModel['roles'] = [
      { role: 'root', kind: 'node', find: (x) => ({ style: x.style }) },
      { role: 'row', kind: 'node', find: (x) => { const p = x.parts.find((q) => q.path === 'row')!; return { style: p.style, part: p, parentStyle: x.style }; } },
    ];
    // Figma leaves counterAxisAlignItems out when it is MIN: the frame must still say flex-start, not CSS's stretch.
    const column = { ...base, layoutMode: 'VERTICAL', sizingH: 'FIXED', sizingV: 'HUG', width: 260, height: 60 } as IRVariant['style'];
    const hug = { path: 'row', parent: '', name: 'row', type: 'FRAME', style: { ...base, layoutMode: 'HORIZONTAL', counterAlign: 'CENTER', sizingH: 'HUG', sizingV: 'HUG', width: 38, height: 16 } } as IRVariant['parts'][number];
    const css = one(column, [hug], node);
    expect(css).toMatch(/\.root \{[^}]*align-items: flex-start/);
    expect(css).not.toMatch(/align-self: stretch/);
    // A layer that fills across still stretches.
    expect(one(column, [{ ...hug, style: { ...hug.style, sizingH: 'FILL' } }], node)).toMatch(/align-self: stretch/);
    // Figma's own alignment wins when it is given.
    expect(one({ ...column, counterAlign: 'CENTER' }, [hug], node)).toMatch(/\.root \{[^}]*align-items: center/);
  });

  it('rounds a text box that hugs its text up to the whole pixel, without the trailing letter spacing, as Figma does', () => {
    const roles: StyleModel['roles'] = [
      { role: 'root', kind: 'node', find: (x) => ({ style: x.style }) },
      { role: 'label', kind: 'node', find: (x) => { const p = x.parts.find((q) => q.path === 'label')!; return { style: p.style, part: p, parentStyle: x.style }; } },
    ];
    const row = { ...base, layoutMode: 'HORIZONTAL', sizingH: 'HUG', sizingV: 'HUG', width: 38, height: 16 } as IRVariant['style'];
    const text = { path: 'label', parent: '', name: 'label', type: 'TEXT', style: { ...base, sizingH: 'HUG', sizingV: 'HUG', width: 29, height: 16 } } as IRVariant['parts'][number];
    expect(one(row, [text], roles)).toMatch(/\.label \{[^}]*width: calc-size\(fit-content, round\(up, size - 0\.015625px, 1px\)\)/);
    // Figma leaves out the letter spacing after the last letter (Carbon's 0.32px).
    const spaced = { ...text, style: { ...text.style, text: { fontFamily: 'Inter', fontSize: 12, fontWeight: 400, lineHeightPx: 16, letterSpacing: 0.32 } } } as typeof text;
    expect(one(row, [spaced], roles)).toMatch(/\.label \{[^}]*width: calc-size\(fit-content, round\(up, size - 0\.335625px, 1px\)\)/);
    const tight = { ...text, style: { ...text.style, text: { fontFamily: 'Inter', fontSize: 12, fontWeight: 400, lineHeightPx: 16, letterSpacing: -0.05 } } } as typeof text;
    expect(one(row, [tight], roles)).toMatch(/round\(up, size \+ 0\.034375px, 1px\)/);
    // Templates that write text as text roles (a button's label) round it too; a native input in a text's place does not.
    const asText = (extra: Partial<StyleModel['roles'][number]>): StyleModel['roles'] => [roles[0]!, { ...roles[1]!, kind: 'text', ...extra }];
    expect(one(row, [text], asText({}))).toMatch(/\.label \{[^}]*width: calc-size\(/);
    expect(one(row, [text], asText({ nativeInput: true }))).not.toMatch(/calc-size/);
    expect(one(row, [text], [roles[0]!, { ...roles[1]!, nativeInput: true }])).not.toMatch(/calc-size/);
    // A text Figma gives a width (fill or fixed) is not rounded.
    expect(one(row, [{ ...text, style: { ...text.style, sizingH: 'FILL' } }], roles)).not.toMatch(/calc-size/);
  });

  it('gives a nested component the size Figma fixes for it, and leaves a hugging one its own', () => {
    const node: StyleModel['roles'] = [
      { role: 'root', kind: 'node', find: (x) => ({ style: x.style }) },
      { role: 'slot', kind: 'node', find: (x) => { const p = x.parts.find((q) => q.path === 'slot')!; return { style: p.style, part: p, parentStyle: x.style }; } },
    ];
    const column = { ...base, layoutMode: 'VERTICAL', sizingH: 'FIXED', sizingV: 'HUG', width: 260, height: 60 } as IRVariant['style'];
    const slot = { path: 'slot', parent: '', name: 'slot', type: 'INSTANCE', instanceOf: 'Header', style: { ...base, sizingH: 'FIXED', sizingV: 'FIXED', width: 120, height: 28 } } as IRVariant['parts'][number];
    const fixed = one(column, [slot], node);
    expect(fixed).toMatch(/\.slot \{[^}]*width: 120px/);
    expect(fixed).toMatch(/\.slot \{[^}]*height: 28px/);
    const hugging = one(column, [{ ...slot, style: { ...slot.style, sizingH: 'HUG', sizingV: 'HUG' } }], node);
    expect(hugging).not.toMatch(/width: 120px/);
    expect(hugging).not.toMatch(/height: 28px/);
    // A slot Figma hides here keeps the size of what a prop puts in it.
    const optional = node.map((x) => (x.role === 'slot' ? { ...x, includeHidden: true, presence: true } : x));
    const hidden = one(column, [{ ...slot, hidden: true }], optional);
    expect(hidden).toMatch(/\.slot \{/);
    expect(hidden).not.toMatch(/width: 120px/);
  });

  describe('fill, hug and limits per axis (phase 2.2)', () => {
    const role = (name: string): StyleModel['roles'][number] => ({ role: name, kind: 'node', find: (x) => { const p = x.parts.find((q) => q.path === name)!; return { style: p.style, part: p, parentStyle: p.parent ? x.parts.find((q) => q.path === p.parent)!.style : x.style }; } });
    const rootRole: StyleModel['roles'][number] = { role: 'root', kind: 'node', find: (x) => ({ style: x.style }) };
    const rule = (css: string, sel: string) => css.match(new RegExp(`\\.${sel} \\{([^}]*)\\}`))?.[1] ?? '';

    it('gives a nested component, a text and an icon Figma\'s min and max sizes, not only a frame (Blade: a 120px label beside its field)', () => {
      // Blade's text input, label on the left: the label (a nested component) and the body both fill the row; the label
      // at most 120px, so the body takes the other 240px. Without the limit on the label's wrapper, 180px each.
      const row = { ...base, layoutMode: 'HORIZONTAL', sizingH: 'FIXED', sizingV: 'HUG', width: 376, height: 56, itemSpacing: { value: 16, variableId: null } } as IRVariant['style'];
      const header = { path: 'header', parent: '', name: 'header', type: 'INSTANCE', instanceOf: 'FormGroup Header', style: { ...base, sizingH: 'FILL', sizingV: 'FIXED', width: 120, height: 36, maxWidth: 120 } } as IRVariant['parts'][number];
      const body = { path: 'body', parent: '', name: 'body', type: 'FRAME', style: { ...base, layoutMode: 'VERTICAL', sizingH: 'FILL', sizingV: 'HUG', width: 240, height: 56 } } as IRVariant['parts'][number];
      const label = { path: 'note', parent: '', name: 'note', type: 'TEXT', style: { ...base, sizingH: 'FILL', sizingV: 'HUG', width: 140, height: 20, maxWidth: 140, minWidth: 60 } } as IRVariant['parts'][number];
      const css = one(row, [header, body, label], [rootRole, { ...role('header'), layoutOnly: true }, role('body'), role('note')]);
      expect(rule(css, 'header')).toMatch(/flex: 1 1 0;[^}]*max-width: 120px/);
      expect(rule(css, 'body')).not.toMatch(/max-width/);
      expect(rule(css, 'note')).toMatch(/max-width: 140px/);
      expect(rule(css, 'note')).toMatch(/min-width: 60px/);
    });

    it('keeps a layer that fills across up to its max width where the parent aligns it (Ant: a step description centred in its column)', () => {
      const column = { ...base, layoutMode: 'VERTICAL', counterAlign: 'CENTER', sizingH: 'FIXED', sizingV: 'HUG', width: 180, height: 48 } as IRVariant['style'];
      const text = { path: 'note', parent: '', name: 'note', type: 'TEXT', style: { ...base, sizingH: 'FILL', sizingV: 'HUG', width: 140, height: 22, maxWidth: 140 } } as IRVariant['parts'][number];
      const held = rule(one(column, [text], [rootRole, role('note')]), 'note');
      expect(held).toMatch(/width: 100%/);
      expect(held).not.toMatch(/align-self: stretch/);
      // Without a max width it stretches, as before.
      expect(rule(one(column, [{ ...text, style: { ...text.style, maxWidth: undefined } }], [rootRole, role('note')]), 'note')).toMatch(/align-self: stretch/);
    });

    it('lets a component that fills its parent take the width it is given (Carbon: a structured list 480px wide)', () => {
      const fill = { ...base, layoutMode: 'VERTICAL', sizingH: 'FILL', sizingV: 'HUG', width: 480, height: 334 } as IRVariant['style'];
      expect(rule(one(fill, [], [rootRole]), 'root')).toMatch(/width: 100%/);
      // A root that hugs or has a fixed width is unchanged.
      expect(rule(one({ ...fill, sizingH: 'HUG' }, [], [rootRole]), 'root')).not.toMatch(/width/);
      expect(rule(one({ ...fill, sizingH: 'FIXED' }, [], [rootRole]), 'root')).toMatch(/width: 480px/);
    });

    it('keeps the size of a hugging frame whose children the variant all hides for good, as Figma does (Carbon: a tile\'s AI icons)', () => {
      const row = { ...base, layoutMode: 'HORIZONTAL', sizingH: 'FIXED', sizingV: 'HUG', width: 360, height: 50 } as IRVariant['style'];
      const icons = { path: 'icons', parent: '', name: 'icons', type: 'FRAME', style: { ...base, layoutMode: 'HORIZONTAL', sizingH: 'HUG', sizingV: 'HUG', width: 40, height: 40 } } as IRVariant['parts'][number];
      const button = { path: 'icons/button', parent: 'icons', name: 'button', type: 'INSTANCE', hidden: true, style: { ...base, sizingH: 'HUG', sizingV: 'HUG', width: 32, height: 32 } } as IRVariant['parts'][number];
      const hidden = rule(one(row, [icons, button], [rootRole, role('icons')]), 'icons');
      expect(hidden).toMatch(/width: 40px/);
      expect(hidden).toMatch(/height: 40px/);
      // A child a property can show (a boolean): the frame still hugs it. A shown child: it hugs as before.
      const bound = { ...button, refs: { visible: 'Show AI#1:2' } } as IRVariant['parts'][number];
      expect(rule(one(row, [icons, bound], [rootRole, role('icons')]), 'icons')).not.toMatch(/width: 40px/);
      expect(rule(one(row, [icons, { ...button, hidden: false } as IRVariant['parts'][number]], [rootRole, role('icons')]), 'icons')).not.toMatch(/width: 40px/);
    });

    it('leaves out the spacing where Figma spreads items with space-between (DSAI: a dialog title beside its close icon)', () => {
      const header = { ...base, layoutMode: 'HORIZONTAL', primaryAlign: 'SPACE_BETWEEN', sizingH: 'FIXED', sizingV: 'HUG', width: 480, height: 64, itemSpacing: { value: 16, variableId: null } } as IRVariant['style'];
      const css = rule(one(header, [], [rootRole]), 'root');
      expect(css).toMatch(/justify-content: space-between/);
      expect(css).toMatch(/gap: 0;/);
      // Wrapped lines keep the spacing between them (rows: row-gap first).
      expect(rule(one({ ...header, wrap: true } as IRVariant['style'], [], [rootRole]), 'root')).toMatch(/gap: 16px 0;/);
      expect(rule(one({ ...header, primaryAlign: 'MIN' }, [], [rootRole]), 'root')).toMatch(/gap: 16px;/);
    });
  });

  it('keeps a fixed root size in the role-based templates, and Figma\'s min and max sizes', () => {
    const style = { ...base, layoutMode: 'VERTICAL', sizingH: 'FIXED', sizingV: 'HUG', width: 320, height: 48, minHeight: 40, maxWidth: 480 } as IRVariant['style'];
    const css = one(style, [], [{ role: 'root', kind: 'box', find: (x) => ({ style: x.style }) }]);
    expect(css).toMatch(/width: 320px/);
    expect(css).toMatch(/min-height: 40px/);
    expect(css).toMatch(/max-width: 480px/);
    expect(css).not.toMatch(/\bheight: 48px/);
  });
});

describe('overlapping items the template reorders', () => {
  // A tooltip: the arrow is drawn above the body (Placement=Bottom) or below it (Top), overlapping it by 2px. The DOM has
  // one order, so the overlap cannot go on "the second child": each item says whether it overlaps the one before it.
  const frame = (id: string, name: string, w: number, h: number, visible = true): FigmaNode => ({ id, name, type: 'FRAME', layoutMode: 'HORIZONTAL', visible, absoluteBoundingBox: { x: 0, y: 0, width: w, height: h } }) as FigmaNode;
  const variant = (id: string, placement: string, arrowFirst: boolean, arrow = true): FigmaNode => ({
    id, name: `Placement=${placement}`, type: 'COMPONENT', layoutMode: 'VERTICAL', itemSpacing: -2, paddingTop: arrowFirst ? 4 : 0,
    absoluteBoundingBox: { x: 0, y: 0, width: 100, height: 50 },
    children: arrowFirst ? [frame(`${id}a`, 'arrow', 14, 8, arrow), frame(`${id}b`, 'body', 100, 40)] : [frame(`${id}b`, 'body', 100, 40), frame(`${id}a`, 'arrow', 14, 8, arrow)],
  }) as FigmaNode;
  // Placement=None hides the arrow; a component that nests this one can show it again, and then it overlaps the body.
  const node = { id: '7:1', name: 'Tip', type: 'COMPONENT_SET', componentPropertyDefinitions: { Placement: { type: 'VARIANT', defaultValue: 'Top', variantOptions: ['Top', 'Bottom', 'None'] } }, children: [variant('7:2', 'Top', false), variant('7:3', 'Bottom', true), variant('7:4', 'None', false, false)] } as FigmaNode;
  const set = buildComponentSet({ target: { id: 't', archetype: 'generic', figma: { page: 'p', componentSet: { id: '7:1', name: 'Tip' } } }, set: node, docFrames: [], componentNames: {}, resolve: () => undefined });
  const out = genericTemplate({ fileKey: 'F', version: '1', sets: { main: set }, resolver: new TokenResolver(loadTokens({ variables: {} })), icons: new Map() }, 'Tip', { title: 'Components/Tip', instance: () => undefined });
  const css = out.files.find((f) => f.path.endsWith('Tip.module.css'))!.content;
  const rule = (sel: string) => css.match(new RegExp(`${sel.replace(/[[\]().*+?^$|]/g, '\\$&')} \\{([^}]*)\\}`))?.[1] ?? '';

  it('puts the overlap on the item Figma draws second, whatever the DOM order', () => {
    expect(css).not.toMatch(/\.root > \* \+ \*/);
    const bottomArrow = rule('.root:where([data-placement="bottom"]) .arrow') + rule('.root .arrow');
    const bottomBody = rule('.root:where([data-placement="bottom"]) .body') + rule('.root .body');
    const topArrow = rule('.root:where([data-placement="top"]) .arrow') + rule('.root .arrow');
    const topBody = rule('.root:where([data-placement="top"]) .body') + rule('.root .body');
    // Bottom: the arrow is first, the body overlaps it. Top: the body is first, the arrow overlaps it.
    expect(bottomArrow).toMatch(/margin-top: 0px/);
    expect(bottomBody).toMatch(/margin-top: -2px/);
    expect(topBody).toMatch(/margin-top: 0px/);
    expect(topArrow).toMatch(/margin-top: -2px/);
  });

  it('keeps the overlap on an item a variant hides, for a nesting component that shows it', () => {
    const noneArrow = rule('.root:where([data-placement="none"]) .arrow');
    expect(noneArrow).toMatch(/display: none/);
    expect(noneArrow + rule('.root .arrow')).toMatch(/margin-top: -2px/);
  });
});

describe('a placement that changes a nested component\'s own spacing (Carbon: a tag\'s resizer, a table\'s select cell)', () => {
  const box = (w: number, h: number) => ({ x: 0, y: 0, width: w, height: h });
  const target = (id: string, name: string) => ({ id, archetype: 'generic', figma: { page: 'p', componentSet: { id, name } } });
  const names = { 'R:2': 'Size=Default' };
  const build = (node: FigmaNode) => buildComponentSet({ target: target(node.id, node.name), set: node, docFrames: [], componentNames: names, resolve: () => undefined });
  // The resizer: two empty frames 160px apart, 16px padding on the right.
  const resizer = build({ id: 'R:1', name: 'Resizer', type: 'COMPONENT_SET', children: [{ id: 'R:2', name: 'Size=Default', type: 'COMPONENT', layoutMode: 'HORIZONTAL', itemSpacing: 160, paddingRight: 16, absoluteBoundingBox: box(176, 0), children: [
    { id: 'R:3', name: 'Start', type: 'FRAME', absoluteBoundingBox: box(0, 0) }, { id: 'R:4', name: 'End', type: 'FRAME', absoluteBoundingBox: box(0, 0) }] }] } as FigmaNode);
  // A tag places it: small, 16px apart with no padding; large, as the resizer is.
  const tag = build({ id: 'T:1', name: 'Tag', type: 'COMPONENT_SET', componentPropertyDefinitions: { Size: { type: 'VARIANT', defaultValue: 'Small', variantOptions: ['Small', 'Large'] } },
    children: ([['Small', 16, 0], ['Large', 160, 16]] as const).map(([size, gap, right], i) => ({ id: `T:${i + 2}`, name: `Size=${size}`, type: 'COMPONENT', layoutMode: 'HORIZONTAL', absoluteBoundingBox: box(gap + right, 24),
      children: [{ id: `T:${i + 2}r`, name: 'Resizer', type: 'INSTANCE', componentId: 'R:2', layoutMode: 'HORIZONTAL', itemSpacing: gap, paddingRight: right, absoluteBoundingBox: box(gap + right, 0), children: [] }] })) } as FigmaNode);
  const registry = new Map<string, RegistryEntry>([['R:2', { component: 'Resizer', importPath: '../Resizer/Resizer', kind: 'generic', set: resizer, template: 'generic' }]]);
  const lookup = (id: string) => registry.get(id);
  const out = genericTemplate({ fileKey: 'F', version: '1', sets: { main: tag }, resolver: new TokenResolver(loadTokens({ variables: {} })), icons: new Map() }, 'Tag',
    { title: 'Tag', lookup, instance: ((part: { instanceComponentId?: string }) => { const e = part.instanceComponentId ? registry.get(part.instanceComponentId) : undefined; return e ? instanceRef(e, part as never, new Map(), lookup) : undefined; }) as never });
  const css = out.files.find((f) => f.path.endsWith('Tag.module.css'))!.content;

  it('restates the spacing and padding the placement gives the nested component\'s root, in React and Web Components', () => {
    const small = css.match(/\.root:where\(\[data-size="small"\]\) \.resizer > \*, [^{]*::part\(root\) \{([^}]*)\}/)?.[1] ?? '';
    expect(small).toMatch(/gap: 16px/);
    expect(small).toMatch(/padding: 0( 0 0 0)?;/);
    const large = css.match(/\.root:where\(\[data-size="large"\]\) \.resizer > \*, [^{]*::part\(root\) \{([^}]*)\}/)?.[1] ?? '';
    expect(large).toMatch(/gap: 160px/);
    expect(large).toMatch(/padding: 0 16px 0 0/);
  });
});

describe('a switch placed in each size of a group (Blade: a radio group\'s radios)', () => {
  const box = (w: number, h: number) => ({ x: 0, y: 0, width: w, height: h });
  const target = (id: string, name: string) => ({ id, archetype: 'generic', figma: { page: 'p', componentSet: { id, name } } });
  const radioNames: Record<string, string> = {};
  const radioVariants = (['Small', 'Large'] as const).flatMap((size, i) => (['False', 'True'] as const).map((checked, j) => {
    const id = `R:${i * 2 + j + 2}`;
    radioNames[id] = `size=${size}, isChecked=${checked}`;
    return { id, name: radioNames[id], type: 'COMPONENT', layoutMode: 'HORIZONTAL', absoluteBoundingBox: box(100, size === 'Small' ? 22 : 28), children: [] };
  }));
  const build = (node: FigmaNode) => buildComponentSet({ target: target(node.id, node.name), set: node, docFrames: [], componentNames: radioNames, resolve: () => undefined });
  const radio = build({ id: 'R:1', name: 'Radio', type: 'COMPONENT_SET', componentPropertyDefinitions: { size: { type: 'VARIANT', defaultValue: 'Small', variantOptions: ['Small', 'Large'] }, isChecked: { type: 'VARIANT', defaultValue: 'False', variantOptions: ['False', 'True'] } }, children: radioVariants } as FigmaNode);
  // The group: each size places three radios of its own size (unchecked: R:2 small, R:4 large).
  const group = build({ id: 'G:1', name: 'Radio Group', type: 'COMPONENT_SET', componentPropertyDefinitions: { size: { type: 'VARIANT', defaultValue: 'Small', variantOptions: ['Small', 'Large'] } },
    children: (['Small', 'Large'] as const).map((size, i) => ({ id: `G:${i + 2}`, name: `size=${size}`, type: 'COMPONENT', layoutMode: 'VERTICAL', absoluteBoundingBox: box(100, 90),
      children: [0, 1, 2].map((k) => ({ id: `G:${i + 2}r${k}`, name: 'Radio', type: 'INSTANCE', componentId: size === 'Small' ? 'R:2' : 'R:4', layoutMode: 'HORIZONTAL', absoluteBoundingBox: box(100, size === 'Small' ? 22 : 28), children: [] })) })) } as FigmaNode);
  const registry = new Map<string, RegistryEntry>(radioVariants.map((v) => [v.id, { component: 'Radio', importPath: '../Radio/Radio', kind: 'switch', set: radio, template: 'switch' }]));
  const lookup = (id: string) => registry.get(id);
  const out = genericTemplate({ fileKey: 'F', version: '1', sets: { main: group }, resolver: new TokenResolver(loadTokens({ variables: {} })), icons: new Map() }, 'RadioGroup',
    { title: 'RadioGroup', lookup, instance: ((part: { instanceComponentId?: string }) => { const e = part.instanceComponentId ? registry.get(part.instanceComponentId) : undefined; return e ? instanceRef(e, part as never, new Map(), lookup) : undefined; }) as never });
  const tsx = out.files.find((f) => f.path.endsWith('RadioGroup.tsx'))!.content;

  it('gives every copy the size Figma places in that size of the group', () => {
    const radios = tsx.match(/<Radio\b[^>]*\/>/g) ?? [];
    expect(radios.length).toBeGreaterThanOrEqual(3);
    for (const r of radios) expect(r).toMatch(/size=\{size\}/);
  });
});

describe('children Figma overlaps (negative spacing)', () => {
  const box = (x: number, w: number, h: number) => ({ x, y: 0, width: w, height: h });
  const node = { id: 'O:1', name: 'Chip', type: 'COMPONENT_SET', componentPropertyDefinitions: { Size: { type: 'VARIANT', defaultValue: 'Small', variantOptions: ['Small', 'Large'] } },
    children: (['Small', 'Large'] as const).map((size, i) => ({ id: `O:${i + 2}`, name: `Size=${size}`, type: 'COMPONENT', layoutMode: 'HORIZONTAL', itemSpacing: -6, absoluteBoundingBox: box(0, 36, 24),
      children: [
        { id: `O:${i + 2}a`, name: 'Icon', type: 'FRAME', absoluteBoundingBox: box(0, 22, 24) },
        { id: `O:${i + 2}b`, name: 'Content', type: 'FRAME', absoluteBoundingBox: box(16, 20, 24) },
        // Carbon's focus ring: placed over the tag, 3px outside it.
        { id: `O:${i + 2}c`, name: 'Ring', type: 'RECTANGLE', layoutPositioning: 'ABSOLUTE', absoluteBoundingBox: box(-3, 42, 30) },
      ] })) } as FigmaNode;
  const set = buildComponentSet({ target: { id: 'O:1', archetype: 'generic', figma: { page: 'p', componentSet: { id: 'O:1', name: 'Chip' } } }, set: node, docFrames: [], componentNames: {}, resolve: () => undefined });
  const css = genericTemplate({ fileKey: 'F', version: '1', sets: { main: set }, resolver: new TokenResolver(loadTokens({ variables: {} })), icons: new Map() }, 'Chip', { title: 'Chip', instance: () => undefined })
    .files.find((f) => f.path.endsWith('Chip.module.css'))!.content;

  it('overlaps the items fully and no further when the spacing is larger than they are (Carbon: a link\'s two texts at -1,000,000px)', () => {
    const text = (id: string, name: string) => ({ id, name, type: 'TEXT', characters: 'Link', fills: [{ type: 'SOLID', color: { r: 0, g: 0, b: 0, a: 1 } }], style: { fontFamily: 'Inter', fontSize: 14, fontWeight: 400, lineHeightPx: 18 }, absoluteBoundingBox: box(0, 27, 18) });
    const link = { id: 'L:1', name: 'Link', type: 'COMPONENT_SET', componentPropertyDefinitions: { Size: { type: 'VARIANT', defaultValue: 'Small', variantOptions: ['Small', 'Large'] } },
      children: (['Small', 'Large'] as const).map((size, i) => ({ id: `L:${i + 2}`, name: `Size=${size}`, type: 'COMPONENT', layoutMode: 'HORIZONTAL', itemSpacing: -1000000, layoutSizingHorizontal: 'HUG', absoluteBoundingBox: box(0, 27, 18),
        children: [text(`L:${i + 2}a`, 'Label'), text(`L:${i + 2}b`, 'Inline label')] })) } as FigmaNode;
    const ls = buildComponentSet({ target: { id: 'L:1', archetype: 'generic', figma: { page: 'p', componentSet: { id: 'L:1', name: 'Link' } } }, set: link, docFrames: [], componentNames: {}, resolve: () => undefined });
    const out = genericTemplate({ fileKey: 'F', version: '1', sets: { main: ls }, resolver: new TokenResolver(loadTokens({ variables: {} })), icons: new Map() }, 'Link', { title: 'Link', instance: () => undefined })
      .files.find((f) => f.path.endsWith('Link.module.css'))!.content;
    expect(out).toContain('--ds-overlap-x: -27px;');
    expect(out).not.toContain('-1000000px');
  });

  it('overlaps the layers in the flow, never one placed absolutely (Carbon: a tag\'s focus ring)', () => {
    expect(css).toMatch(/\.root > \* \+ \*:where\(:not\(\.ring\)\) \{\n  margin-left: var\(--ds-overlap-x, 0px\);/);
  });
});

describe('a nested component the default variant does not show (Carbon: a multi-select\'s count tag)', () => {
  const box = (w: number, h: number) => ({ x: 0, y: 0, width: w, height: h });
  const target = (id: string, name: string) => ({ id, archetype: 'generic', figma: { page: 'p', componentSet: { id, name } } });
  const names: Record<string, string> = { 'G:2': 'Color=Blue', 'G:3': 'Color=Gray' };
  const build = (node: FigmaNode) => buildComponentSet({ target: target(node.id, node.name), set: node, docFrames: [], componentNames: names, resolve: () => undefined });
  const tag = build({ id: 'G:1', name: 'Tag', type: 'COMPONENT_SET', componentPropertyDefinitions: { Color: { type: 'VARIANT', defaultValue: 'Blue', variantOptions: ['Blue', 'Gray'] } },
    children: [['G:2', 'Blue'], ['G:3', 'Gray']].map(([id, c]) => ({ id, name: `Color=${c}`, type: 'COMPONENT', layoutMode: 'HORIZONTAL', absoluteBoundingBox: box(40, 24), children: [] })) } as FigmaNode);
  // The field shows the tag only when something is selected: the Disabled state's grey tag comes first in the file.
  const variant = (id: string, state: string, selected: string, tagId?: string) => ({ id, name: `State=${state}, Selected=${selected}`, type: 'COMPONENT', layoutMode: 'HORIZONTAL', absoluteBoundingBox: box(200, 40),
    children: tagId ? [{ id: `${id}t`, name: 'Tag', type: 'INSTANCE', componentId: tagId, layoutMode: 'HORIZONTAL', absoluteBoundingBox: box(40, 24), children: [] }] : [] });
  const field = build({ id: 'F:1', name: 'Field', type: 'COMPONENT_SET', componentPropertyDefinitions: { State: { type: 'VARIANT', defaultValue: 'Enabled', variantOptions: ['Enabled', 'Hover', 'Disabled'] }, Selected: { type: 'VARIANT', defaultValue: 'False', variantOptions: ['False', 'True'] } },
    children: [variant('F:2', 'Disabled', 'True', 'G:3'), variant('F:3', 'Disabled', 'False'), variant('F:4', 'Enabled', 'False'), variant('F:5', 'Enabled', 'True', 'G:2'), variant('F:6', 'Hover', 'False'), variant('F:7', 'Hover', 'True', 'G:2')] } as FigmaNode);
  const registry = new Map<string, RegistryEntry>([['G:2', { component: 'Tag', importPath: '../Tag/Tag', kind: 'generic', set: tag, template: 'generic' }], ['G:3', { component: 'Tag', importPath: '../Tag/Tag', kind: 'generic', set: tag, template: 'generic' }]]);
  const lookup = (id: string) => registry.get(id);
  const tsx = genericTemplate({ fileKey: 'F', version: '1', sets: { main: field }, resolver: new TokenResolver(loadTokens({ variables: {} })), icons: new Map() }, 'Field',
    { title: 'Field', lookup, instance: ((part: { instanceComponentId?: string }) => { const e = part.instanceComponentId ? registry.get(part.instanceComponentId) : undefined; return e ? instanceRef(e, part as never, new Map(), lookup) : undefined; }) as never })
    .files.find((f) => f.path.endsWith('Field.tsx'))!.content;

  it('takes its settings from the base state, not from the first state that shows it', () => {
    const placed = tsx.split('\n').find((l) => l.includes('<Tag')) ?? '';
    expect(placed).toMatch(/<Tag\b/);
    expect(placed).not.toMatch(/gray/);
  });
});

describe('a nested component Figma turns in the flow (Carbon: a tooltip\'s caret on its left)', () => {
  const box = (w: number, h: number) => ({ x: 0, y: 0, width: w, height: h });
  const target = (id: string, name: string) => ({ id, archetype: 'generic', figma: { page: 'p', componentSet: { id, name } } });
  const build = (node: FigmaNode) => buildComponentSet({ target: target(node.id, node.name), set: node, docFrames: [], componentNames: { 'C:2': 'Size=Default' }, resolve: () => undefined });
  const caret = build({ id: 'C:1', name: 'Caret', type: 'COMPONENT_SET', componentPropertyDefinitions: { Size: { type: 'VARIANT', defaultValue: 'Default', variantOptions: ['Default'] } },
    children: [{ id: 'C:2', name: 'Size=Default', type: 'COMPONENT', layoutMode: 'VERTICAL', absoluteBoundingBox: box(44, 6), children: [] }] } as FigmaNode);
  // On top the caret sits under the body as drawn; on the left Figma turns it a quarter: its box is 6 × 44.
  const variant = (id: string, position: string, turned: boolean) => ({ id, name: `Position=${position}`, type: 'COMPONENT', layoutMode: turned ? 'HORIZONTAL' : 'VERTICAL', absoluteBoundingBox: box(turned ? 294 : 288, turned ? 100 : 106),
    children: [
      { id: `${id}b`, name: 'Body', type: 'FRAME', layoutMode: 'VERTICAL', layoutSizingHorizontal: 'FIXED', absoluteBoundingBox: box(288, 100), children: [] },
      { id: `${id}c`, name: 'Caret', type: 'INSTANCE', componentId: 'C:2', layoutMode: 'VERTICAL', ...(turned ? { rotation: Math.PI / 2 } : {}), absoluteBoundingBox: box(turned ? 6 : 44, turned ? 44 : 6), children: [] },
    ] });
  const tip = build({ id: 'T:1', name: 'Tip', type: 'COMPONENT_SET', componentPropertyDefinitions: { Position: { type: 'VARIANT', defaultValue: 'Top', variantOptions: ['Top', 'Left'] } },
    children: [variant('T:2', 'Top', false), variant('T:3', 'Left', true)] } as FigmaNode);
  const registry = new Map<string, RegistryEntry>([['C:2', { component: 'Caret', importPath: '../Caret/Caret', kind: 'generic', set: caret, template: 'generic' }]]);
  const lookup = (id: string) => registry.get(id);
  const css = genericTemplate({ fileKey: 'F', version: '1', sets: { main: tip }, resolver: new TokenResolver(loadTokens({ variables: {} })), icons: new Map() }, 'Tip',
    { title: 'Tip', lookup, instance: ((part: { instanceComponentId?: string }) => { const e = part.instanceComponentId ? registry.get(part.instanceComponentId) : undefined; return e ? instanceRef(e, part as never, new Map(), lookup) : undefined; }) as never })
    .files.find((f) => f.path.endsWith('Tip.module.css'))!.content;
  const rule = (selector: string) => css.split('\n}\n').find((r) => r.includes(`${selector} {`)) ?? '';

  it('gives its box the turned size and turns the component in it', () => {
    const left = rule('.root:where([data-position="left"]) .caret');
    expect(left).toContain('width: 6px;');
    expect(left).toContain('height: 44px;');
    expect(left).toContain('justify-content: center;');
    expect(rule('.root:where([data-position="left"]) .caret > *, .root:where([data-position="left"]) .caret ::part(root)')).toContain('transform: rotate(-90deg);');
    expect(rule('.root:where([data-position="top"]) .caret')).not.toContain('width: 44px;');
  });
});

describe('a nested component\'s setting that two props decide (Blade: a list item\'s bullet)', () => {
  const box = (w: number, h: number) => ({ x: 0, y: 0, width: w, height: h });
  const target = (id: string, name: string) => ({ id, archetype: 'generic', figma: { page: 'p', componentSet: { id, name } } });
  const styles = ['Level 1', 'Level 2', 'Normal', 'Custom'];
  const names: Record<string, string> = Object.fromEntries(styles.map((st, i) => [`A:${i + 2}`, `style=${st}`]));
  const build = (node: FigmaNode) => buildComponentSet({ target: target(node.id, node.name), set: node, docFrames: [], componentNames: names, resolve: () => undefined });
  const assets = build({ id: 'A:1', name: 'Assets', type: 'COMPONENT_SET', componentPropertyDefinitions: { style: { type: 'VARIANT', defaultValue: 'Level 1', variantOptions: styles } },
    children: styles.map((st, i) => ({ id: `A:${i + 2}`, name: `style=${st}`, type: 'COMPONENT', layoutMode: 'VERTICAL', absoluteBoundingBox: box(10, 16), children: [] })) } as FigmaNode);
  // Unordered lists show each level's own bullet; ordered ones the "Normal" number at every level, and "Custom" as is.
  const assetFor = (variant: string, style: string) => `A:${styles.indexOf(variant === 'Ordered' && style !== 'Custom' ? 'Normal' : style) + 2}`;
  const combos = ['Unordered', 'Ordered'].flatMap((variant) => ['Level 1', 'Level 2', 'Custom'].map((style) => [variant, style] as const));
  const item = build({ id: 'I:1', name: 'List Item', type: 'COMPONENT_SET', componentPropertyDefinitions: { variant: { type: 'VARIANT', defaultValue: 'Unordered', variantOptions: ['Unordered', 'Ordered'] }, style: { type: 'VARIANT', defaultValue: 'Level 1', variantOptions: ['Level 1', 'Level 2', 'Custom'] } },
    children: combos.map(([variant, style], i) => ({ id: `I:${i + 2}`, name: `variant=${variant}, style=${style}`, type: 'COMPONENT', layoutMode: 'HORIZONTAL', absoluteBoundingBox: box(200, 24),
      children: [{ id: `I:${i + 2}a`, name: 'Assets', type: 'INSTANCE', componentId: assetFor(variant, style), layoutMode: 'VERTICAL', absoluteBoundingBox: box(10, 16), children: [] }] })) } as FigmaNode);
  const registry = new Map<string, RegistryEntry>(styles.map((_, i) => [`A:${i + 2}`, { component: 'Assets', importPath: '../Assets/Assets', kind: 'generic', set: assets, template: 'generic' }]));
  const lookup = (id: string) => registry.get(id);
  const out = genericTemplate({ fileKey: 'F', version: '1', sets: { main: item }, resolver: new TokenResolver(loadTokens({ variables: {} })), icons: new Map() }, 'ListItem',
    { title: 'ListItem', lookup, instance: ((part: { instanceComponentId?: string }) => { const e = part.instanceComponentId ? registry.get(part.instanceComponentId) : undefined; return e ? instanceRef(e, part as never, new Map(), lookup) : undefined; }) as never });

  it('follows both: the bullet of each level, the number in an ordered list', () => {
    expect(out.report.gaps.join(' ')).not.toMatch(/Nested consistency/);
    const placed = out.files.find((f) => f.path.endsWith('ListItem.tsx'))!.content.split('\n').find((l) => l.includes('<Assets')) ?? '';
    expect(placed).toMatch(/String\(variant\) === "(un)?ordered" \?/);
    expect(placed).toContain('"level-1": "normal"');
  });
});

describe('a frame that hugs only what a property shows (Carbon: an inline select\'s option text)', () => {
  const box = (w: number, h: number) => ({ x: 0, y: 0, width: w, height: h });
  const node = { id: 'E:1', name: 'Inline', type: 'COMPONENT_SET', componentPropertyDefinitions: { Size: { type: 'VARIANT', defaultValue: 'Large', variantOptions: ['Large', 'Small'] }, 'Field text#1:0': { type: 'BOOLEAN', defaultValue: false } },
    children: (['Large', 'Small'] as const).map((size, i) => ({ id: `E:${i + 2}`, name: `Size=${size}`, type: 'COMPONENT', layoutMode: 'HORIZONTAL', itemSpacing: 8, absoluteBoundingBox: box(83, 48),
      children: [
        // Figma keeps the frame 43px wide with its text hidden.
        { id: `E:${i + 2}a`, name: 'Text overflow', type: 'FRAME', layoutMode: 'HORIZONTAL', layoutSizingHorizontal: 'HUG', layoutSizingVertical: 'FIXED', absoluteBoundingBox: box(43, 18),
          children: [{ id: `E:${i + 2}t`, name: 'Option', type: 'TEXT', characters: 'Option', visible: false, componentPropertyReferences: { visible: 'Field text#1:0' }, style: { fontFamily: 'Inter', fontSize: 14, fontWeight: 400, lineHeightPx: 18 }, absoluteBoundingBox: box(43, 18) }] },
        { id: `E:${i + 2}b`, name: 'Chevron', type: 'FRAME', absoluteBoundingBox: box(16, 16) },
      ] })) } as FigmaNode;
  const set = buildComponentSet({ target: { id: 'E:1', archetype: 'generic', figma: { page: 'p', componentSet: { id: 'E:1', name: 'Inline' } } }, set: node, docFrames: [], componentNames: {}, resolve: () => undefined });
  const files = genericTemplate({ fileKey: 'F', version: '1', sets: { main: set }, resolver: new TokenResolver(loadTokens({ variables: {} })), icons: new Map() }, 'Inline', { title: 'Inline', instance: () => undefined }).files;
  const css = files.find((f) => f.path.endsWith('Inline.module.css'))!.content;

  it('keeps Figma\'s size while the property hides them, and hugs them when it shows them', () => {
    expect(files.find((f) => f.path.endsWith('Inline.tsx'))!.content).toMatch(/\{fieldText && \(/);
    expect(css).toContain('.root .textOverflow:not(:has(> *)) {\n  width: 43px;\n}');
    expect(css).not.toMatch(/\.root \.textOverflow \{[^}]*width: 43px/);
  });
});

describe('a nested component from a sibling set (Blade: an alert\'s white link)', () => {
  const box = (w: number, h: number) => ({ x: 0, y: 0, width: w, height: h });
  const target = (id: string, name: string) => ({ id, archetype: 'generic', figma: { page: 'p', componentSet: { id, name } } });
  const names: Record<string, string> = { 'L:2': 'size=Large', 'L:3': 'size=Small', 'W:2': 'size=Small' };
  const build = (node: FigmaNode) => buildComponentSet({ target: target(node.id, node.name), set: node, docFrames: [], componentNames: names, resolve: () => undefined });
  const link = build({ id: 'L:1', name: 'Link', type: 'COMPONENT_SET', componentPropertyDefinitions: { size: { type: 'VARIANT', defaultValue: 'Large', variantOptions: ['Large', 'Small'] } },
    children: [['L:2', 'Large', 32], ['L:3', 'Small', 24]].map(([id, size, w]) => ({ id, name: `size=${size}`, type: 'COMPONENT', layoutMode: 'VERTICAL', absoluteBoundingBox: box(w as number, 18), children: [] })) } as FigmaNode);
  // The intense alert places the white link, a set of its own that the generator draws as the same Link.
  const variant = (id: string, emphasis: string, linkId: string) => ({ id, name: `emphasis=${emphasis}`, type: 'COMPONENT', layoutMode: 'HORIZONTAL', absoluteBoundingBox: box(200, 32),
    children: [{ id: `${id}l`, name: 'Link', type: 'INSTANCE', componentId: linkId, layoutMode: 'VERTICAL', absoluteBoundingBox: box(24, 18), children: [] }] });
  const alert = build({ id: 'A:1', name: 'Alert', type: 'COMPONENT_SET', componentPropertyDefinitions: { emphasis: { type: 'VARIANT', defaultValue: 'Subtle', variantOptions: ['Subtle', 'Intense'] } },
    children: [variant('A:2', 'Subtle', 'L:3'), variant('A:3', 'Intense', 'W:2')] } as FigmaNode);
  const entry: RegistryEntry = { component: 'Link', importPath: '../Link/Link', kind: 'generic', set: link, template: 'generic' };
  const registry = new Map<string, RegistryEntry>([['L:2', entry], ['L:3', entry], ['W:2', entry]]);
  const lookup = (id: string) => registry.get(id);
  const tsx = genericTemplate({ fileKey: 'F', version: '1', sets: { main: alert }, resolver: new TokenResolver(loadTokens({ variables: {} })), icons: new Map() }, 'Alert',
    { title: 'Alert', lookup, instance: ((part: { instanceComponentId?: string }) => { const e = part.instanceComponentId ? registry.get(part.instanceComponentId) : undefined; return e ? instanceRef(e, part as never, new Map(), lookup) : undefined; }) as never })
    .files.find((f) => f.path.endsWith('Alert.tsx'))!.content;

  it('reads its settings from its own variant, not the set\'s default', () => {
    const placed = tsx.split('\n').find((l) => l.includes('<Link')) ?? '';
    expect(placed).toMatch(/<Link\b/);
    expect(placed).not.toMatch(/large/);
  });
});

describe('a frame that hugs a child that fills it (Carbon: a button around its content)', () => {
  const base = { fills: [], strokes: [] };
  const css = (inner: 'HUG' | 'FILL') => {
    const style = { ...base, layoutMode: 'VERTICAL', sizingH: 'HUG', sizingV: 'HUG', width: 124, height: 48 } as IRVariant['style'];
    const parts = [
      { path: 'content', parent: '', name: 'content', type: 'FRAME', style: { ...base, layoutMode: 'HORIZONTAL', sizingH: 'FILL', sizingV: 'HUG', width: 124, height: 48, paddingLeft: { value: 16 }, paddingRight: { value: 64 } } },
      { path: 'content/label', parent: 'content', name: 'label', type: 'TEXT', style: { ...base, sizingH: inner, sizingV: 'HUG', width: 44, height: 18 } },
    ] as IRVariant['parts'];
    return generateStyles([{ nodeId: '1', name: 'A=B', values: { A: 'B' }, style, parts }], { axes: [], stateAxes: [], roles: [{ role: 'root', kind: 'node', find: (x) => ({ style: x.style }) }] }, new TokenResolver(tokens)).css;
  };

  it('hugs it when what is inside has a width of its own: the button follows its text (174px for "Primary action")', () => {
    expect(css('HUG')).not.toMatch(/width: 124px/);
  });

  it('keeps Figma\'s size when nothing inside has one (Design System AI: a date field around a text that fills it)', () => {
    expect(css('FILL')).toMatch(/width: 124px/);
  });
});

describe('a nested component only a state shows (Carbon: an accordion\'s skeleton item)', () => {
  const box = (w: number, h: number) => ({ x: 0, y: 0, width: w, height: h });
  const target = (id: string, name: string) => ({ id, archetype: 'generic', figma: { page: 'p', componentSet: { id, name } } });
  const names: Record<string, string> = { 'K:2': 'Size=Large', 'K:3': 'Size=Medium' };
  const build = (node: FigmaNode) => buildComponentSet({ target: target(node.id, node.name), set: node, docFrames: [], componentNames: names, resolve: () => undefined });
  const skeleton = build({ id: 'K:1', name: 'Skeleton item', type: 'COMPONENT_SET', componentPropertyDefinitions: { Size: { type: 'VARIANT', defaultValue: 'Large', variantOptions: ['Large', 'Medium'] } },
    children: [['K:2', 'Large', 48], ['K:3', 'Medium', 40]].map(([id, size, h]) => ({ id, name: `Size=${size}`, type: 'COMPONENT', layoutMode: 'VERTICAL', absoluteBoundingBox: box(400, h as number), children: [] })) } as FigmaNode);
  // Only the Skeleton state shows the skeleton item, at the item's size.
  const variant = (id: string, size: string, state: string) => ({ id, name: `Size=${size}, State=${state}`, type: 'COMPONENT', layoutMode: 'VERTICAL', absoluteBoundingBox: box(400, size === 'Large' ? 48 : 40),
    children: state === 'Skeleton' ? [{ id: `${id}s`, name: 'Skeleton item', type: 'INSTANCE', componentId: size === 'Large' ? 'K:2' : 'K:3', layoutMode: 'VERTICAL', absoluteBoundingBox: box(400, size === 'Large' ? 48 : 40), children: [] }] : [] });
  const item = build({ id: 'I:1', name: 'Accordion item', type: 'COMPONENT_SET', componentPropertyDefinitions: { Size: { type: 'VARIANT', defaultValue: 'Large', variantOptions: ['Large', 'Medium'] }, State: { type: 'VARIANT', defaultValue: 'Enabled', variantOptions: ['Enabled', 'Hover', 'Skeleton'] } },
    children: ['Large', 'Medium'].flatMap((size, i) => ['Enabled', 'Hover', 'Skeleton'].map((state, j) => variant(`I:${i * 3 + j + 2}`, size, state))) } as FigmaNode);
  const entry: RegistryEntry = { component: 'SkeletonItem', importPath: '../SkeletonItem/SkeletonItem', kind: 'generic', set: skeleton, template: 'generic' };
  const registry = new Map<string, RegistryEntry>([['K:2', entry], ['K:3', entry]]);
  const lookup = (id: string) => registry.get(id);
  const tsx = genericTemplate({ fileKey: 'F', version: '1', sets: { main: item }, resolver: new TokenResolver(loadTokens({ variables: {} })), icons: new Map() }, 'AccordionItem',
    { title: 'AccordionItem', lookup, instance: ((part: { instanceComponentId?: string }) => { const e = part.instanceComponentId ? registry.get(part.instanceComponentId) : undefined; return e ? instanceRef(e, part as never, new Map(), lookup) : undefined; }) as never })
    .files.find((f) => f.path.endsWith('AccordionItem.tsx'))!.content;

  it('follows the variant that shows it: the medium item\'s skeleton is medium', () => {
    const placed = tsx.split('\n').find((l) => l.includes('<SkeletonItem')) ?? '';
    expect(placed).toMatch(/<SkeletonItem\b/);
    expect(placed).toMatch(/size=\{size\}/);
  });
});

describe('a value of 0 that Figma takes from a variable (Ant: an input\'s padding)', () => {
  const set = loadTokens({ variables: { 'primitives.dimension': [['size/0', 'F', 0, 'var(--size-0)'], ['size/4', 'F', 16, 'var(--size-4)']] } });
  const r = new TokenResolver(set, { 'VariableID:0': 'primitives.dimension:size/0', 'VariableID:4': 'primitives.dimension:size/4' });
  const style = { fills: [], strokes: [], layoutMode: 'HORIZONTAL', paddingTop: { value: 0, variableId: 'VariableID:0' }, paddingRight: { value: 16, variableId: 'VariableID:4' }, paddingBottom: { value: 0, variableId: 'VariableID:0' }, paddingLeft: { value: 0 } } as unknown as IRVariant['style'];
  const css = generateStyles([{ nodeId: '1', name: 'A=B', values: { A: 'B' }, style, parts: [] }], { axes: [], stateAxes: [], roles: [{ role: 'root', kind: 'node', find: (x) => ({ style: x.style }) }] }, r).css;

  it('is written as its token, so it follows the theme; an unbound 0 stays 0', () => {
    expect(css).toContain('padding: var(--size-0) var(--size-4) var(--size-0) 0;');
  });
});
