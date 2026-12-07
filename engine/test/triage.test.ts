import { describe, expect, it } from 'vitest';

import type { ChangeSet } from '../src/changes/changes.ts';
import { contractDiff, triage, triageMarkdown, type TriageInput } from '../src/changes/triage.ts';

const contract = (props: { name: string; type?: string; required?: boolean; figma?: string }[], extra: string[] = []) => ({
  components: [{ name: 'Button', props }, ...extra.map((name) => ({ name, props: [] }))],
});
const base = [
  { name: 'variant', type: "'primary' | 'secondary' | 'ghost'", figma: 'Variant (variant)' },
  { name: 'size', type: "'sm' | 'md'", figma: 'Size (variant)' },
  { name: 'showIcon', type: 'boolean', figma: 'Show icon (boolean)' },
];
const quality = (looks: string, works = 'pass') => ({ gates: [{ id: 'works', status: works, value: '633/633 story tests' }, { id: 'looks', status: 'fail', value: looks }] });
const changes = (...kinds: ChangeSet['components'][number]['kinds']): ChangeSet => ({ fileKey: 'F', fileName: 'DS', from: '1', to: '2', components: [{ component: 'Button', kinds, lines: [], changedVariants: [] }], labels: [] });
const input = (over: Partial<TriageInput> = {}): TriageInput => ({
  changes: changes('styles'),
  contract: { before: contract(base), after: contract(base) },
  quality: { before: quality('791/828 variants'), after: quality('792/828 variants') },
  checks: 'success',
  autoKinds: ['styles', 'content', 'docs'],
  proposals: [],
  ...over,
});

describe('contract diff', () => {
  it('finds what breaks code that uses the components, and what only adds', () => {
    const after = contract([
      { name: 'variant', type: "'primary' | 'secondary' | 'danger'", figma: 'Variant (variant)' },
      { name: 'iconVisible', type: 'boolean', figma: 'Show icon (boolean)' },
      { name: 'label', type: 'string', figma: 'Label (text)' },
    ], ['Chip']);
    expect(contractDiff(contract(base, ['Tag']), after)).toEqual([
      { kind: 'breaking', text: 'Component Tag removed.' },
      { kind: 'breaking', text: 'Button: prop `size` removed.' },
      { kind: 'breaking', text: 'Button: prop `showIcon` renamed to `iconVisible`.' },
      { kind: 'breaking', text: "Button: `variant` no longer takes 'ghost'." },
      { kind: 'additive', text: "Button: `variant` also takes 'danger'." },
      { kind: 'additive', text: 'Button: new prop `label`.' },
      { kind: 'additive', text: 'Component Chip added.' },
    ]);
    expect(contractDiff(undefined, after)).toEqual([]);
  });
});

describe('triage', () => {
  it('lets a styles-only update with passing checks merge on its own, when the repository allows it', () => {
    const t = triage(input());
    expect(t.level).toBe('auto');
    expect(t.labels).toEqual(['ds-sync:auto']);
    expect(t.reasons[0]).toContain('(791/828 → 792/828)');
    expect(triageMarkdown(t)).toMatch(/^## Merged on its own/);
  });

  it('waits for a person by default: nothing merges until kinds are listed', () => {
    expect(triage(input({ autoKinds: [] }))).toMatchObject({ level: 'review', reasons: [expect.stringContaining('sync.autoMerge.kinds')] });
  });

  it('waits for a person for other kinds, failing checks, lower accuracy and AI proposals', () => {
    expect(triage(input({ changes: changes('styles', 'variants') })).reasons).toEqual([expect.stringContaining('variants')]);
    expect(triage(input({ checks: 'failure' })).reasons).toEqual(['A check failed (typecheck, story tests or the visual check).']);
    expect(triage(input({ checks: undefined })).level).toBe('review');
    expect(triage(input({ quality: { before: quality('791/828 variants'), after: quality('780/828 variants') } })).reasons).toEqual(['Looks right dropped: 791/828 → 780/828.']);
    expect(triage(input({ quality: { before: quality('791/828'), after: quality('791/828', 'fail') } })).reasons).toEqual(['Works: 633/633 story tests.']);
    expect(triage(input({ proposals: ['Chip'] })).reasons).toEqual([expect.stringContaining('ds-sync decisions accept')]);
  });

  it('flags a breaking API change, even of an allowed kind', () => {
    const t = triage(input({ contract: { before: contract(base), after: contract(base.slice(0, 2)) } }));
    expect(t.level).toBe('breaking');
    expect(t.labels).toEqual(['ds-sync:needs-review', 'breaking-change']);
    expect(triageMarkdown(t)).toContain('- **Breaking:** Button: prop `showIcon` removed.');
  });
});
