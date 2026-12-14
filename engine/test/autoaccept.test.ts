import { describe, expect, it } from 'vitest';

import type { Finding } from '../src/check/findings.ts';
import type { DecisionsFile } from '../src/decisions/decisions.ts';
import { applyAutoAccept, autoDecisions, bigDifference, colourGap } from '../src/ai/autoaccept.ts';
import type { Verdict } from '../src/ai/verdicts.ts';

const f = (o: Partial<Finding>): Finding => ({ id: 'f1', dimension: 'layout', component: 'Button', set: 'Button', nodeId: '1:2', property: 'width', expected: '74px (hug)', actual: '73px', class: 'generator', fix: 'none', status: 'open', reason: '', ...o } as Finding);
const v = (o: Partial<Verdict> = {}): Verdict => ({ verdict: 'accept', confidence: 0.9, reason: 'A pixel of rounding.', findings: ['f1'], by: 'ai:claude', date: '2026-12-13', ...o });

describe('what the AI may accept alone', () => {
  it('takes sizes within 2px (or 2%), and sends bigger ones to a person', () => {
    expect(bigDifference(f({}))).toBeUndefined();
    expect(bigDifference(f({ expected: '920px (fill)', actual: '903px' }))).toBeUndefined(); // 17px of 920: under 2%
    expect(bigDifference(f({ expected: '24px (hug)', actual: '32px' }))).toBe('width is 8px off');
  });

  it('takes a shade no one tells apart, not a different colour (the Avatar icon: white drawn #dcdcdc)', () => {
    expect(colourGap('#ffffff', '#f7f7f7')).toBe(8);
    expect(bigDifference(f({ dimension: 'style', property: 'background-color', expected: '#1677ff', actual: '#1a7aff' }))).toBeUndefined();
    expect(bigDifference(f({ dimension: 'visual', property: 'pixels', expected: "matches Figma's render", actual: '3.06% of pixels differ (colour: Figma #ffffff, Storybook #dcdcdc)' }))).toBe('a colour differs (#ffffff → #dcdcdc)');
    expect(bigDifference(f({ dimension: 'visual', property: 'pixels', actual: '1.2% of pixels differ (size: Figma 70×22, Storybook 69×22)' }))).toBeUndefined();
    expect(bigDifference(f({ dimension: 'visual', property: 'pixels', actual: '9.31% of pixels differ (colour: Figma #0f62fe, Storybook #0f62fe)' }))).toBe('9.31% of its pixels differ');
  });

  it('never takes what changes what the component does, or what waits for a font', () => {
    expect(bigDifference(f({ dimension: 'tokens', property: 'padding-top' }))).toMatch(/variable/);
    expect(bigDifference(f({ dimension: 'structure', property: 'present' }))).toMatch(/layer/);
    expect(bigDifference(f({ dimension: 'flexible', property: 'content-width' }))).toMatch(/grow/);
    expect(bigDifference(f({ dimension: 'a11y', property: 'color-contrast' }))).toMatch(/accessibility/);
    expect(bigDifference(f({ class: 'setup' }))).toMatch(/font/);
  });

  it('accepts a variant only when the AI says accept, is sure, and every difference is small', () => {
    const small = f({});
    const big = f({ id: 'f2', expected: '24px', actual: '32px' });
    const other = f({ id: 'f3', component: 'Tag', set: 'Tag', nodeId: '3:4' });
    const decided = autoDecisions([small, other], { 'Button|1:2': v(), 'Tag|3:4': v({ confidence: 0.6 }) });
    expect(decided.map((x) => [x.key, x.person])).toEqual([['Button|1:2', undefined], ['Tag|3:4', 'the AI is only 60% sure']]);
    expect(autoDecisions([small, big], { 'Button|1:2': v() })[0]!.person).toBe('width is 8px off');
    expect(autoDecisions([small], { 'Button|1:2': v({ verdict: 'fix-code' }) })[0]!.person).toBe('the AI says the code should change');
  });

  it('records each approval as a person\'s would be, with the AI\'s reason, once', () => {
    const d: DecisionsFile = { version: 1, sets: {} };
    const decided = autoDecisions([f({})], { 'Button|1:2': v() });
    expect(applyAutoAccept(d, decided, (x) => x.set, '2026-12-13')).toBe(1);
    expect(applyAutoAccept(d, decided, (x) => x.set, '2026-12-13')).toBe(0);
    expect(d.fixes!.Button!.accepted).toEqual([{ finding: 'f1', reason: 'Accepted by AI (small difference, 90% sure): A pixel of rounding.', summary: 'Button: width 74px (hug) → 73px', by: 'ai:claude (auto)', date: '2026-12-13' }]);
  });
});
