import { describe, expect, it } from 'vitest';

import type { DocSpec } from '../src/docspec/types.ts';
import type { Accuracy, DimensionCount, Finding } from '../src/check/findings.ts';
import { componentStatus, qualityGates, qualityMarkdown, statusMdx, type QualityInput } from '../src/quality/quality.ts';

const spec = (component: string, complete: boolean, gaps: DocSpec['gaps'] = []): DocSpec => ({
  component, title: `Components/${component}`, buildingBlock: false, gaps, figma: { fileKey: 'F', version: '7', sets: [{ id: '1', name: component, page: 'p', variants: 2 }], docFrames: [] },
  coverage: { properties: { total: 2, covered: complete ? 2 : 1 }, values: { total: 4, shown: 3, control: complete ? 1 : 0, missing: complete ? 0 : 1 }, variants: { total: 2, rendered: 2 }, sections: { required: 3, present: 3 }, complete },
} as unknown as DocSpec);

const input: QualityInput = {
  name: 'Acme', figma: { fileKey: 'F', version: '7' },
  specs: [spec('Button', true), spec('Tag', false, [{ item: 'description', message: 'No description.' }])],
  docsCheck: { dir: 'storybook', components: 2, complete: 1, added: [], fixed: [], known: 2 },
  tests: { testResults: [{ name: '/x/src/components/Button/Button.stories.tsx', assertionResults: [{ status: 'passed', title: 'Default' }, { status: 'failed', title: 'Hover', failureMessages: ['Expected … "Elements must meet minimum color contrast ratio thresholds (color-contrast)"'] }] }] },
  visual: { version: '7', results: [{ component: 'Button', name: 'A', verdict: 'match', diff: 0.4, explained: true }, { component: 'Button', name: 'B', verdict: 'check', diff: 4, cause: 'anti-aliasing', explained: true }, { component: 'Tag', name: 'C', verdict: 'differs', diff: 22, cause: 'other', explained: false }] },
  decisions: { version: 1, sets: { Button: { status: 'accepted', usage: { status: 'accepted', sources: {} } }, Tag: { status: 'proposed', usage: { status: 'proposed', sources: {} } } } },
};

describe('quality report', () => {
  it('scores the four gates from the results on disk, with what is open', () => {
    const [complete, works, looks, sourced] = qualityGates(input);
    expect(complete).toMatchObject({ status: 'pass', value: '1/2 components' });
    expect(works).toMatchObject({ status: 'fail', value: '1/2 story tests', open: ['Button › Hover: axe: color-contrast'] });
    expect(looks).toMatchObject({ status: 'fail', value: '2/3 variants matched, explained or accepted (66.7%)', open: ['Tag › C: 22% different, other'] });
    expect(looks!.details).toContain('Differences by cause: 1 anti-aliasing, 1 other');
    expect(sourced).toMatchObject({ status: 'fail', value: '1/2 components with reviewed usage guidance' });
    expect(sourced!.details[0]).toBe('Described from Figma (description or documentation frames) or an accepted decision: 1/2');
  });

  it('says what has not run, and ignores a visual check of another Figma version', () => {
    const gates = qualityGates({ ...input, tests: undefined, visual: { version: '6', results: input.visual!.results! } });
    expect(gates[1]).toMatchObject({ status: 'not run' });
    expect(gates[2]).toMatchObject({ status: 'not run', value: 'out of date' });
  });

  it('writes the markdown, and a Component status guide with one row per component', () => {
    const gates = qualityGates(input);
    expect(qualityMarkdown(input, gates)).toContain('| Looks right | ✗ fail | 2/3 variants matched, explained or accepted (66.7%) |');
    const rows = componentStatus(input);
    // Button: both variants match or are explained, but a story test fails; Tag: a variant differs.
    expect(rows.map((r) => [r.component, r.status, r.visual, r.tests])).toEqual([
      ['Button', 'Tests failing', { match: 2, total: 2 }, { failed: 1, total: 2 }],
      ['Tag', 'Differences open', { match: 0, total: 1 }, undefined],
    ]);
    const mdx = statusMdx(input, gates, rows);
    expect(mdx).toContain(`<Meta title="Guides/Component status" tags={['!manifest']} />`);
    expect(mdx).toContain('{"0 of 2 components are ready');
    expect(mdx).toContain('<a href={"./?path=/docs/components-button--docs"} target="_top">{"Button"}</a>');
    expect(mdx).toContain('{"100% (2/2)"}');
    expect(componentStatus({ ...input, tests: undefined, visual: undefined }).map((r) => r.status)).toEqual(['Not checked', 'Not checked']);
  });

  it('reaches 100% the ways a person can: docs gaps count against coverage, an accepted variant counts as looking right', () => {
    const withGap = qualityGates({ ...input, docsCheck: { dir: 'storybook', components: 2, complete: 1, added: [{ component: 'Button', item: 'section:api', message: 'no api' }], fixed: [], known: 0 } as never });
    // Button is complete in code, but its docs page has a gap: 0 of 2, not 1 of 2 (and never 100% while it fails).
    expect(withGap[0]).toMatchObject({ status: 'fail', value: '0/2 components' });
    const visual: Finding = { id: 'v', dimension: 'visual', component: 'Tag', set: 'Tag', nodeId: 'T:1', property: 'pixels', expected: '', actual: '', class: 'needs-decision', fix: 'none', status: 'accepted', reason: 'Accepted: looks right' } as Finding;
    const acc = account([visual]);
    const looks = qualityGates({ ...input, accuracy: acc, visual: { version: '7', results: input.visual!.results!.map((r) => (r.name === 'C' ? { ...r, nodeId: 'T:1' } : r)) } })[2]!;
    expect(looks).toMatchObject({ status: 'pass', value: '3/3 variants matched, explained or accepted (100%)' });
  });

  it('leaves out of Visual match a variant drawn in a platform font this computer lacks (neither match nor open)', () => {
    const visual: Finding = { id: 'v', dimension: 'visual', component: 'Tag', set: 'Tag', nodeId: 'T:1', property: 'pixels', expected: '', actual: '', class: 'setup', fix: 'none', status: 'unmeasured', reason: "Not measured here: SF Pro Text is Apple's font, which no Storybook may ship." } as Finding;
    const x = { ...input, accuracy: account([visual]), visual: { version: '7', results: input.visual!.results!.map((r) => (r.name === 'C' ? { ...r, nodeId: 'T:1' } : r)) } };
    const looks = qualityGates(x)[2]!;
    expect(looks).toMatchObject({ status: 'pass', value: '2/2 variants matched, explained or accepted (100%)' });
    expect(looks.details.join('\n')).toContain('Not measured here: 1 variant with text in a font this computer does not have (SF Pro Text)');
    expect(componentStatus(x).find((r) => r.component === 'Tag')?.visual).toBeUndefined();
  });

  it('scores Layer match over the layer values measured, not over the differences found', () => {
    const open: Finding = { id: 'o', dimension: 'layout', component: 'Badge', set: 'Badge', property: 'y', expected: '4px', actual: '0px', class: 'generator', fix: 'override', status: 'open', reason: '' } as Finding;
    const pixels: Finding = { ...open, id: 'p', dimension: 'visual', property: 'pixels' };
    const gates = qualityGates({ ...input, accuracy: account([open, pixels], { structure: [8, 7, 0], layout: [10, 9, 1], style: [56, 56, 0] }) });
    // 8 layers rendered + 9 of 10 sizes + 56 of 56 values: 73 of 74. The pixels finding belongs to Visual match.
    expect(gates[4]).toMatchObject({ id: 'accurate', status: 'fail', value: '73/74 layer values match (98.6%)' });
    expect(gates[4]!.open).toEqual(['Badge: y, Figma 4px, Storybook 0px']);
    expect(gates[4]!.groups).toEqual([{ kind: 'generator:layout:y', count: 1, componentCount: 1, components: ['Badge'], example: 'Figma 4px, Storybook 0px' }]);
  });

  it('counts everything left by kind, not only the first few it lists', () => {
    const added = Array.from({ length: 30 }, (_, i) => ({ component: `C${String(i).padStart(2, '0')}`, item: i % 3 ? 'section:api' : 'description', message: 'gap' }));
    const tests = { testResults: Array.from({ length: 25 }, (_, i) => ({ name: `/x/src/components/C${i % 5}/C.stories.tsx`, assertionResults: [{ status: 'failed', title: `S${i}`, failureMessages: [i < 24 ? '"… (color-contrast)"' : 'Error: boom'] }] })) };
    const [complete, works, looks] = qualityGates({ ...input, docsCheck: { dir: 'storybook', components: 30, complete: 0, added, fixed: [], known: 0 }, tests });
    expect(complete!.open).toHaveLength(20);
    expect(complete!.groups!.map((g) => [g.kind, g.count, g.componentCount])).toEqual([['section:api', 20, 20], ['description', 10, 10]]);
    expect(works!.groups!.map((g) => [g.kind, g.count, g.componentCount])).toEqual([['axe:color-contrast', 24, 5], ['error', 1, 1]]);
    expect(works!.groups![1]!.example).toBe('Error: boom');
    expect(looks!.groups).toEqual([{ kind: 'other', count: 1, componentCount: 1, components: ['Tag'] }]);
  });
});

function account(findings: Finding[], dims: Record<string, [number, number, number]> = {}): Accuracy {
  const d = (id: string): DimensionCount => { const x = dims[id]; return x ? { checked: x[0], matching: x[1], fixed: 0, explained: 0, accepted: 0, open: x[2], run: true } : { checked: 0, matching: 0, fixed: 0, explained: 0, accepted: 0, open: 0, run: false }; };
  return { figma: { fileKey: 'F', version: '7' }, date: '', accurate: false, dimensions: Object.fromEntries(['structure', 'layout', 'style', 'tokens', 'flexible', 'visual', 'behaviour', 'a11y'].map((k) => [k, d(k)])), findings, fixes: [] } as unknown as Accuracy;
}
