import { describe, expect, it } from 'vitest';

import type { DocSpec } from '../src/docspec/types.ts';
import { qualityGates, qualityMarkdown, qualityMdx, type QualityInput } from '../src/quality/quality.ts';

const spec = (component: string, complete: boolean, gaps: DocSpec['gaps'] = []): DocSpec => ({
  component, buildingBlock: false, gaps, figma: { fileKey: 'F', version: '7', sets: [{ id: '1', name: component, page: 'p', variants: 2 }], docFrames: [] },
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
    expect(looks).toMatchObject({ status: 'fail', value: '2/3 variants matched or explained (66.7%)', open: ['Tag › C: 22% different, cause not found'] });
    expect(looks!.details).toContain('Differences by cause: 1 anti-aliasing, 1 other');
    expect(sourced).toMatchObject({ status: 'fail', value: '1/2 components with reviewed usage guidance' });
    expect(sourced!.details[0]).toBe('Described from Figma (description or documentation frames) or an accepted decision: 1/2');
  });

  it('says what has not run, and ignores a visual check of another Figma version', () => {
    const gates = qualityGates({ ...input, tests: undefined, visual: { version: '6', results: input.visual!.results! } });
    expect(gates[1]).toMatchObject({ status: 'not run' });
    expect(gates[2]).toMatchObject({ status: 'not run', value: 'out of date' });
  });

  it('writes the Storybook page and the markdown', () => {
    const gates = qualityGates(input);
    const mdx = qualityMdx(input, gates);
    expect(mdx).toContain(`<Meta title="Introduction/Quality report" tags={['!manifest']} />`);
    expect(mdx).toContain('{"✗ fail"}');
    expect(qualityMarkdown(input, gates)).toContain('| Looks right | ✗ fail | 2/3 variants matched or explained (66.7%) |');
  });
});
