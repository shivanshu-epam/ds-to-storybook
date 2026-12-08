import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { toAiFixes } from '../src/brain/ai.ts';
import { ARMS, armDeclarations, armsFor } from '../src/brain/arms.ts';
import { Brain, learnFromPeople, loadPrior, PRIOR_FILE, writeShare } from '../src/brain/memory.ts';
import { emptyPolicy, mergePolicies, Policy, promotions, PRIOR_WEIGHT } from '../src/brain/policy.ts';
import { describeSignature, signatureOf } from '../src/brain/signature.ts';
import { comparedKey } from '../src/check/compare.ts';
import { fixesCss } from '../src/check/fixes.ts';
import { fromDifference, type Finding, type StyleRun } from '../src/check/findings.ts';
import { checkLoop } from '../src/check/loop.ts';
import type { CheckManifest, ExpectedLayer, ExpectedVariant } from '../src/check/manifest.ts';
import { emptyDecisions, validateDecisions, type DecisionsFile, type StyleFix } from '../src/decisions/decisions.ts';

// A card: padded root (padding 8 / 16 by size), a title that fills the row, and a nested icon of 16px.
const layers = (pad: number): ExpectedLayer[] => [
  { role: 'root', layer: '', copy: 0, type: 'COMPONENT', box: [0, 0, 200, 40], sizing: ['FIXED', 'HUG'], parent: '', parentLayout: '', styles: { 'padding-left': pad } },
  { role: 'icon', layer: 'Icon', copy: 0, type: 'INSTANCE', box: [pad, 12, 16, 16], sizing: ['FIXED', 'FIXED'], parent: 'root', parentLayout: 'HORIZONTAL', nested: true, styles: {} },
  { role: 'title', layer: 'Title', copy: 0, type: 'TEXT', box: [pad + 20, 9, 172 - 2 * pad, 22], sizing: ['FILL', 'HUG'], parent: 'root', parentLayout: 'HORIZONTAL', styles: {} },
];
const variants: ExpectedVariant[] = [
  { nodeId: 'C:1', name: 'Size=Small', values: { Size: 'Small' }, layers: layers(8) },
  { nodeId: 'C:2', name: 'Size=Large', values: { Size: 'Large' }, layers: layers(16) },
];
const comp = { set: 'Card', name: 'Card', story: 'components-card--figma-variants', axes: ['Size'], unreachable: {}, fonts: [], variants };
const manifest: CheckManifest = { note: '', fileKey: 'F', version: '1', components: [comp], notChecked: [] };
const at = (v: ExpectedVariant) => ({ component: 'Card', set: 'Card', variant: v.name, nodeId: v.nodeId, values: v.values });
const large = variants[1]!;

const padding = () => fromDifference({ dimension: 'style', role: 'root', layer: '', copy: 0, type: 'COMPONENT', property: 'padding-left', expected: '16px', actual: '8px', figma: 16 }, at(large));
const titleWidth = () => variants.map((v) => fromDifference({ dimension: 'layout', role: 'title', layer: 'Title', copy: 0, type: 'TEXT', property: 'width', expected: `${v.layers[2]!.box[2]}px (fill)`, actual: '60px' }, at(v)));
const iconWidth = () => fromDifference({ dimension: 'layout', role: 'icon', layer: 'Icon', copy: 0, type: 'INSTANCE', property: 'width', expected: '16px (fixed)', actual: '20px', figma: 16 }, at(large));
const titleX = () => fromDifference({ dimension: 'layout', role: 'title', layer: 'Title', copy: 0, type: 'TEXT', property: 'x', expected: '36px', actual: '40px' }, at(large));

/**
 * A fake Storybook. What it shows depends on the fixes in force:
 *   padding-left differs until a fix restates it over every other rule ("important"): a state rule wins otherwise
 *   the title is too narrow until it grows along the row
 *   the icon is 20px; any fix to its width also moves the title (which matched before): a regression
 */
const fake = (o: { iconFindings?: boolean } = {}) => {
  let file: DecisionsFile = emptyDecisions();
  let measured = 0;
  const has = (pred: (x: StyleFix) => boolean) => (file.fixes?.Card?.styles ?? []).some((x) => x.status !== 'rejected' && pred(x));
  const deps = {
    date: '2026-12-08', log: () => {},
    generate: async () => manifest,
    measure: async (): Promise<StyleRun> => {
      measured++;
      const findings: Finding[] = [];
      if (!has((x) => x.property === 'padding-left' && x.arm === 'important')) findings.push(padding());
      if (!has((x) => x.layer === 'Title' && x.arm === 'grow')) findings.push(...titleWidth());
      const iconFixed = has((x) => x.layer === 'Icon');
      if (o.iconFindings && !iconFixed) findings.push(iconWidth());
      if (iconFixed) findings.push(titleX());
      const compared = variants.flatMap((v) => v.layers.flatMap((l) => ['width', 'height', 'x', 'y', 'padding-left'].map((p) => comparedKey({ nodeId: v.nodeId, layer: l.layer, copy: 0, property: p }))));
      return { fileKey: 'F', version: '1', date: '', components: [{ name: 'Card', set: 'Card', variants: 2, measured: 2, fontsMissing: [], stats: { layers: 6, layersMatching: 4, boxes: 12, boxesMatching: 10, values: 2, valuesMatching: 1 } }], findings, compared: { Card: compared } };
    },
    readDecisions: () => JSON.parse(JSON.stringify(file)) as DecisionsFile,
    writeDecisions: (f: DecisionsFile) => { file = f; },
  };
  return { deps, file: () => file, measured: () => measured };
};
const sigPadding = signatureOf(padding(), large.layers[0]);

describe('the brain: signatures', () => {
  it('name the kind of finding without names or values', () => {
    expect(sigPadding).toBe('style/padding|frame|-|none|own|first|flow');
    const sig = signatureOf(titleWidth()[0]!, variants[0]!.layers[2]);
    expect(sig).toBe('layout/width|text|fill|main|own|first|flow');
    expect(describeSignature(sig)).toBe('width of a text that fills on its row\'s main axis');
    expect(signatureOf(iconWidth(), large.layers[1])).toBe('layout/width|instance|fixed|main|nested|first|flow');
  });

  it('give each finding the arms that can act on it', () => {
    expect(armsFor(padding(), large.layers[0])).toEqual(['restate', 'important']);
    expect(armsFor(titleWidth()[0]!, variants[0]!.layers[2])).toEqual(['grow']);
    expect(armsFor(iconWidth(), large.layers[1])).toEqual(['restate', 'exact']);
    expect(armsFor(titleX(), large.layers[2])).toEqual([]);
  });
});

describe('the brain: policy', () => {
  it('chooses by UCB1: the arm that works, a bonus for arms tried less, and skips an arm that keeps failing', () => {
    const p = new Policy();
    expect(p.choose('s|x', ['restate', 'exact']).arm).toBe('restate');
    p.update('s|x', 'restate', -1);
    expect(p.choose('s|x', ['restate', 'exact']).arm).toBe('exact');
    p.update('s|x', 'exact', 1);
    p.update('s|x', 'exact', 1);
    expect(p.choose('s|x', ['restate', 'exact']).arm).toBe('exact');
    for (let i = 0; i < 4; i++) p.update('s|x', 'restate', -1);
    const c = p.choose('s|x', ['restate']);
    expect(c).toMatchObject({ arm: 'ask', skipped: ['restate'] });
  });

  it('counts the shipped prior at 0.3, and the coarse kind for a signature never seen', () => {
    const prior = emptyPolicy();
    prior.arms['style/padding|frame|-|none|own|first|flow'] = { important: { s: 10, f: 0, n: 10 } };
    const p = new Policy(emptyPolicy(), prior);
    expect(p.effective('style/padding|frame|-|none|own|first|flow', 'important')).toEqual({ s: 10 * PRIOR_WEIGHT, f: 0, n: 10 * PRIOR_WEIGHT });
    expect(p.choose('style/padding|frame|-|none|own|first|flow', ['restate', 'important']).arm).toBe('important');
    const q = new Policy();
    q.update('style/padding|text|-|none|own|first|flow', 'important', 1);
    // Another layer kind, same coarse kind: the coarse counts tip the choice.
    expect(q.choose('style/padding|frame|-|none|own|first|flow', ['restate', 'important']).arm).toBe('important');
  });

  it('lets a strong prior rule an arm out before the project tries it, until the project sees it work', () => {
    const sig = 'layout/width|shape|fill|cross|own|first|flow';
    const prior = emptyPolicy();
    prior.arms['layout/width'] = { stretch: { s: 0, f: 35, n: 35 } }; // other projects: never worked for this coarse kind
    prior.arms['layout/height|frame|fixed|main|own|first|flow'] = { restate: { s: 0, f: 7, n: 7 } }; // too few tries to rule out
    const p = new Policy(emptyPolicy(), prior);
    expect(p.choose(sig, ['stretch'])).toMatchObject({ arm: 'ask', skipped: ['stretch'] });
    expect(p.choose('layout/height|frame|fixed|main|own|first|flow', ['restate']).arm).toBe('restate');
    p.update(sig, 'stretch', 1); // this project saw it work: the prior no longer rules it out
    expect(p.choose(sig, ['stretch']).arm).toBe('stretch');
  });

  it('turns rewards into counts: a share of a success, a weighted failure', () => {
    const p = new Policy();
    p.update('a|b', 'restate', 0.5);
    p.update('a|b', 'restate', -2);
    p.update('a|b', 'restate', -3);
    expect(p.own.arms['a|b']!.restate).toEqual({ s: 0.5, f: 5.5, n: 3 });
    expect(p.own.arms.a!.restate).toEqual({ s: 0.5, f: 5.5, n: 3 });
  });

  it('promotes a kind of finding one arm fixes at least 90% of the time over at least 10 tries', () => {
    const p = new Policy();
    for (let i = 0; i < 9; i++) p.update('layout/width|text|fill|main|own|first|flow', 'grow', 1);
    expect(promotions(p.own)).toEqual([]);
    p.update('layout/width|text|fill|main|own|first|flow', 'grow', 1);
    p.update('layout/width|text|fill|main|own|first|flow', 'stretch', -1);
    expect(promotions(p.own)).toEqual([{ signature: 'layout/width|text|fill|main|own|first|flow', arm: 'grow', rate: 1, n: 10 }]);
    expect(mergePolicies([p.own, p.own]).arms['layout/width|text|fill|main|own|first|flow']!.grow).toEqual({ s: 20, f: 0, n: 20 });
  });
});

describe('the brain in the loop', () => {
  it('tries strategies in turn and keeps what the next measurement confirms', async () => {
    const f = fake();
    const r = await checkLoop({ fix: true, rounds: 4 }, { ...f.deps, brain: Brain.open(undefined, null) });
    expect(r.episodes.map((e) => [e.layer, e.arm, e.outcome])).toEqual([['', 'restate', 'no-change'], ['Title', 'grow', 'kept'], ['', 'important', 'kept']]);
    expect(r.run.findings.filter((x) => x.status === 'open')).toEqual([]);
    expect(r.stopped).toBe('nothing left to fix');
    expect(f.file().fixes?.Card?.styles?.map((x) => [x.layer, x.arm, x.by])).toEqual([['Title', 'grow', 'brain'], ['', 'important', 'brain']]);
    expect(r.rounds[1]!.arms).toEqual({ restate: { tried: 1, kept: 0 }, grow: { tried: 1, kept: 1 } });
  });

  it('learns across runs: the next run tries what worked first, and wastes fewer fixes', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'brain-'));
    const first = await checkLoop({ fix: true, rounds: 4 }, { ...fake().deps, brain: Brain.open(dir, null) });
    expect(first.failed).toHaveLength(1);
    const second = await checkLoop({ fix: true, rounds: 4 }, { ...fake().deps, brain: Brain.open(dir, null) });
    expect(second.failed).toHaveLength(0);
    expect(second.episodes.find((e) => e.layer === '')?.arm).toBe('important');
    expect(second.rounds).toHaveLength(2);
    const lines = readFileSync(join(dir, 'episodes.jsonl'), 'utf8').trim().split('\n');
    expect(lines).toHaveLength(5);
    expect(readFileSync(join(dir, 'promote.md'), 'utf8')).toMatch(/None yet/);
  });

  it('removes a fix that broke more than it fixed, and remembers it as a regression', async () => {
    const f = fake({ iconFindings: true });
    const r = await checkLoop({ fix: true, rounds: 4 }, { ...f.deps, brain: Brain.open(undefined, null) });
    const icon = r.episodes.filter((e) => e.layer === 'Icon');
    expect(icon.map((e) => [e.arm, e.outcome, e.reward, e.regressed])).toEqual([['restate', 'regression', -2, 1], ['exact', 'regression', -2, 1]]);
    expect(f.file().fixes?.Card?.styles?.some((x) => x.layer === 'Icon')).toBe(false);
    // The title's position is back where Figma has it; the icon's width is left to a person, with what was tried.
    expect(r.run.findings.filter((x) => x.status === 'open').map((x) => [x.layer, x.property])).toEqual([['Icon', 'width']]);
    expect(r.run.findings.find((x) => x.layer === 'Icon')!.reason).toMatch(/\(restate, exact\)/);
    expect(r.asked).toBe(1);
  });

  it('does not repeat an attempt that failed on the same findings, until the engine or the Figma version changes', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'brain-'));
    const first = await checkLoop({ fix: true, rounds: 4 }, { ...fake({ iconFindings: true }).deps, brain: Brain.open(dir, null) });
    expect(first.episodes.filter((e) => e.layer === 'Icon').map((e) => e.outcome)).toEqual(['regression', 'regression']);
    expect(first.episodes.find((e) => e.layer === 'Icon')).toMatchObject({ ids: [iconWidth().id], figma: '1' });
    const logs: string[] = [];
    const again = fake({ iconFindings: true });
    const second = await checkLoop({ fix: true, rounds: 4 }, { ...again.deps, log: (m: string) => logs.push(m), brain: Brain.open(dir, null) });
    expect(second.episodes.filter((e) => e.layer === 'Icon')).toEqual([]);
    expect(second.failed.filter((x) => x.layer === 'Icon')).toEqual([]);
    expect(second.asked).toBe(1);
    // The padding's "restate" changed nothing last time: this run goes straight to what worked, and wastes nothing.
    expect(second.failed).toEqual([]);
    expect(second.episodes.map((e) => [e.layer, e.arm, e.outcome])).toEqual([['', 'important', 'kept'], ['Title', 'grow', 'kept']]);
    expect(logs.join('\n')).toMatch(/3 attempts that failed on the same findings in an earlier run are not repeated \(engine [\d.]+, Figma 1\)/);
    // A new Figma version: the design may have changed, so the same attempts are made again.
    const changed = fake({ iconFindings: true });
    const third = await checkLoop({ fix: true, rounds: 4 }, { ...changed.deps, generate: async () => ({ ...manifest, version: '2' }), brain: Brain.open(dir, null) });
    expect(third.episodes.filter((e) => e.layer === 'Icon').length).toBeGreaterThan(0);
  });

  it('tries first the arm that closed the same findings in an earlier run, even where the kind\'s counts favour another', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'brain-'));
    await checkLoop({ fix: true, rounds: 4 }, { ...fake().deps, brain: Brain.open(dir, null) });
    // Elsewhere, "restate" has since worked many times for this kind of finding and "important" failed.
    const brain = Brain.open(dir, null);
    for (let i = 0; i < 6; i++) { brain.policy.update(sigPadding, 'restate', 1); brain.policy.update(sigPadding, 'important', -1); }
    const again = await checkLoop({ fix: true, rounds: 4 }, { ...fake().deps, brain });
    expect(again.episodes.find((e) => e.layer === '')).toMatchObject({ arm: 'important', outcome: 'kept' });
    expect(again.failed).toEqual([]);
  });

  it('counts a fix a person reverted against its arm, once, and never makes it again', async () => {
    const f = fake();
    f.deps.writeDecisions({ version: 1, sets: {}, fixes: { Card: { styles: [{ layer: '', when: { Size: 'Large' }, property: 'padding-left', value: '16px', figma: 16, findings: [padding().id], arm: 'important', signature: sigPadding, status: 'rejected', reason: '', by: 'Ana', date: '' }] } } });
    const brain = Brain.open(undefined, null);
    const r = await checkLoop({ fix: true, rounds: 3 }, { ...f.deps, brain });
    expect(brain.policy.own.arms[sigPadding]!.important).toEqual({ s: 0, f: 3, n: 1 });
    expect(r.episodes.some((e) => e.layer === '')).toBe(false);
    expect(r.run.findings.find((x) => x.layer === '')).toMatchObject({ status: 'open' });
    expect(learnFromPeople(brain, f.file(), manifest, r.run.findings, '2026-12-08')).toEqual({ reverted: 0, accepted: 0 });
  });

  it('marks the kind of a finding a person accepted as a design choice', () => {
    const brain = Brain.open(undefined, null);
    const file: DecisionsFile = { version: 1, sets: {}, fixes: { Card: { accepted: [{ finding: padding().id, reason: 'Figma is right to differ here', date: '' }] } } };
    expect(learnFromPeople(brain, file, manifest, [padding()], '2026-12-08')).toEqual({ reverted: 0, accepted: 1 });
    expect(brain.policy.own.design).toEqual({ [sigPadding]: 1 });
  });

  it('shares counts only: no component, layer or value', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'brain-'));
    const brain = Brain.open(dir, null);
    await checkLoop({ fix: true, rounds: 4 }, { ...fake({ iconFindings: true }).deps, brain });
    const text = readFileSync(writeShare(dir, brain.policy.own, '0.4.0', '2026-12-08'), 'utf8');
    for (const name of ['Card', 'Title', 'Icon', '16px', 'C:2', 'Size']) expect(text).not.toContain(name);
    expect(JSON.parse(text).arms[sigPadding].important.n).toBe(1);
  });
});

describe('the brain\'s fixes as CSS', () => {
  const model = { axes: [{ figma: 'Size', attr: 'size', values: { Small: 'small', Large: 'large' } }], stateAxes: [], roles: [] };
  const base = { when: { Size: 'Large' }, findings: ['f1'], status: 'auto' as const, reason: '', date: '' };

  it('write each arm\'s declarations, and target one copy of a repeated layer', () => {
    const grow: StyleFix = { ...base, layer: 'Title', property: 'width', value: 'fill', figma: 'FILL', arm: 'grow' };
    const important: StyleFix = { ...base, layer: '', property: 'padding-left', value: '16px', figma: 16, arm: 'important' };
    const css = fixesCss([grow, important], { model, check: comp, roleOf: (l) => (l === 'Title' ? 'title' : 'root') }).css;
    expect(css).toContain('.root.root:where([data-size="large"]) .title { flex: 1 1 0px; min-width: 0; max-width: none; } /* Figma fill (grow) */');
    expect(css).toContain('.root.root:where([data-size="large"]) { padding-left: 16px !important; }');
    const items: ExpectedVariant = { nodeId: 'M:1', name: 'Default', values: {}, layers: [
      { role: 'root', layer: '', copy: 0, type: 'COMPONENT', box: [0, 0, 100, 60], sizing: ['FIXED', 'HUG'], parent: '', parentLayout: 'VERTICAL', styles: {} },
      { role: 'item', layer: 'Item', copy: 0, type: 'INSTANCE', box: [0, 0, 100, 20], sizing: ['FILL', 'FIXED'], parent: 'root', parentLayout: 'VERTICAL', nested: true, styles: {} },
      { role: 'item', layer: 'Item', copy: 1, type: 'INSTANCE', box: [0, 20, 100, 32], sizing: ['FILL', 'FIXED'], parent: 'root', parentLayout: 'VERTICAL', nested: true, styles: {} },
    ] };
    const copy: StyleFix = { layer: 'Item', type: 'INSTANCE', when: {}, property: 'height', value: '32px', figma: 32, copy: 1, findings: ['f2'], status: 'auto', reason: '', date: '' };
    const c2 = fixesCss([copy], { model: { axes: [], stateAxes: [], roles: [] }, check: { set: 'Menu', axes: [], unreachable: {}, fonts: [], variants: [items] }, roleOf: () => 'item' }).css;
    expect(c2).toContain('.root.root .item[data-copy="1"] { height: 32px; flex-shrink: 0; }');
    expect(c2).toContain('.root.root .item[data-copy="1"] > * { height: 100%; }');
  });

  it('are dropped when Figma stops filling, and checked in the decisions file', () => {
    const grow: StyleFix = { ...base, layer: 'Icon', property: 'width', value: 'fill', figma: 'FILL', arm: 'grow' };
    expect(fixesCss([grow], { model, check: comp, roleOf: () => 'icon' }).dropped[0]!.why).toMatch(/Figma has another value now/);
    expect(armDeclarations('stretch', 'height', 'fill', { parentLayout: 'HORIZONTAL', nested: true })).toEqual({ decls: ['align-self: stretch;', 'height: auto;', 'max-height: none;'], inner: ['height: 100%;'] });
    const file: DecisionsFile = { version: 1, sets: {}, fixes: { Card: { styles: [{ ...base, layer: '', property: 'padding-left', value: '16px !important', figma: 16, arm: 'magic' as never, copy: -1 }] } } };
    const problems = validateDecisions(file).map((p) => p.message).join(' ');
    expect(problems).toMatch(/plain CSS value.*"magic" is not a fix strategy.*copy must be a whole number/);
  });
});

describe('the AI arm', () => {
  /** A fake Claude: answers from a script, with a cost. */
  const runner = (answer: (file: string) => unknown, cost = 0.12) => {
    const calls: string[][] = [];
    const run = async (args: string[]) => {
      calls.push(args);
      const file = args[1]!.split(' ')[1]!;
      return { code: 0, stdout: JSON.stringify({ structured_output: answer(file), total_cost_usd: cost }), stderr: '' };
    };
    return { run, calls };
  };

  it('sends what the other strategies could not close, with past attempts as examples, and keeps what the measurement confirms', async () => {
    const f = fake();
    const brain = Brain.open(undefined, null);
    // An earlier attempt on the same kind of finding: an example for the AI.
    brain.record({ date: '2026-12-01', round: 1, component: 'Tabs', set: 'Tabs', layer: 'Label', property: 'margin-left', signature: signatureOf(titleX(), large.layers[2]), arm: 'ai', findings: 1, closed: 0, regressed: 0, reward: -1, outcome: 'no-change', by: 'ai:sonnet', expected: '12px', actual: '8px' });
    // The title's x: no deterministic arm acts on a position. The fake Storybook closes it when the root aligns its items.
    const deps = { ...f.deps, measure: async () => {
      const r = await f.deps.measure();
      const aligned = (f.file().fixes?.Card?.styles ?? []).some((x) => x.arm === 'ai' && x.property === 'align-items');
      return { ...r, findings: [...r.findings, ...(aligned ? [] : [titleX()])] };
    } };
    let evidence: Record<string, unknown> = {};
    const ai = runner((file) => {
      evidence = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
      const fs = evidence.findings as { id: string }[];
      return { findings: fs.map((x) => ({ finding: x.id, verdict: 'fix', fixes: [{ layer: '(root)', property: 'align-items', value: 'center' }, { property: 'transform', value: 'none' }], reason: 'The root centres its children in Figma.' })) };
    });
    const dir = mkdtempSync(join(tmpdir(), 'ai-'));
    const r = await checkLoop({ fix: true, rounds: 4, ai: { budget: 0.25, total: 1, dir, cwd: dir, model: 'sonnet', runner: ai.run, cssOf: () => '.root { display: flex; }' } }, { ...deps, brain });
    expect(ai.calls).toHaveLength(1);
    expect(ai.calls[0]).toEqual(expect.arrayContaining(['--max-budget-usd', '0.25', '--model', 'sonnet', '--allowedTools', 'Read']));
    // The evidence: the open findings with what was tried, Figma's facts, the CSS, and past attempts of the same kind.
    expect((evidence.findings as { layer: string; property: string; figma: { sizing: string[] } }[]).map((x) => [x.layer, x.property, x.figma.sizing])).toEqual([['Title', 'x', ['FILL', 'HUG']]]);
    expect(evidence.css).toBe('.root { display: flex; }');
    expect(Object.values(evidence.examples as Record<string, { arm: string; outcome: string }[]>).flat()).toEqual([expect.objectContaining({ arm: 'ai', outcome: 'no-change', expected: '12px' })]);
    expect(r.ai).toMatchObject({ spent: 0.12, tried: 1, kept: 1 });
    const fix = f.file().fixes?.Card?.styles?.find((x) => x.arm === 'ai');
    expect(fix).toMatchObject({ layer: '', property: 'align-items', value: 'center', by: 'ai:sonnet', when: { Size: 'Large' } });
    expect(r.run.findings.filter((x) => x.status === 'open')).toEqual([]);
    expect(r.episodes.at(-1)).toMatchObject({ arm: 'ai', outcome: 'kept', by: 'ai:sonnet' });
  });

  it('turns an answer into fixes: allowed properties, plain values, known layers; the design\'s goes to a person', () => {
    const sent = [padding(), iconWidth()];
    const r = toAiFixes(comp, { findings: [
      { finding: padding().id, verdict: 'fix', fixes: [{ property: 'padding-left', value: '16px' }, { property: 'position', value: 'absolute' }, { property: 'margin-left', value: '4px;color:red' }, { layer: 'Nope', property: 'width', value: '1px' }], reason: 'r' },
      { finding: iconWidth().id, verdict: 'design', reason: 'Figma differs from the icon\'s own size.' },
      { finding: 'f-unknown', verdict: 'fix', fixes: [], reason: 'r' },
    ] }, sent, { layerOf: () => large.layers[0], date: '2026-12-08', by: 'ai:x' });
    expect(r.fixes).toEqual([expect.objectContaining({ layer: '', property: 'padding-left', value: '16px', arm: 'ai', when: { Size: 'Large' } })]);
    expect(r.design.map((x) => x.finding.id)).toEqual([iconWidth().id]);
    expect(r.dropped).toEqual([expect.stringMatching(/"position" is not allowed/), expect.stringMatching(/not a plain value/), expect.stringMatching(/no layer "Nope"/), expect.stringMatching(/was not sent/)]);
  });

  it('stops before a call that could pass the total budget', async () => {
    const f = fake({ iconFindings: true });
    const ai = runner(() => ({ findings: [] }));
    const dir = mkdtempSync(join(tmpdir(), 'ai-'));
    const r = await checkLoop({ fix: true, rounds: 4, ai: { budget: 0.5, total: 0.4, dir, cwd: dir, runner: ai.run } }, { ...f.deps, brain: Brain.open(undefined, null) });
    expect(ai.calls).toHaveLength(0);
    expect(r.ai).toMatchObject({ spent: 0, tried: 0 });
  });
});

describe('the prior the engine ships', () => {
  it('is there, and holds counts per kind of finding only: no component, layer, value or person', () => {
    expect(existsSync(PRIOR_FILE)).toBe(true);
    const prior = loadPrior()!;
    expect(prior.version).toBe(1);
    expect(prior.seen).toBeUndefined();
    const ids = new Set<string>(ARMS.map((a) => a.id));
    const sigs = Object.keys(prior.arms);
    expect(sigs.length).toBeGreaterThan(10);
    for (const sig of sigs) {
      // dimension/property, then six describing parts (layer kind, sizing, axis, nested, copy, flow), or the coarse kind alone.
      expect(sig).toMatch(/^[a-z]+\/[a-z-]+(\|[a-z0-9-]+){6}$|^[a-z]+\/[a-z-]+$/);
      for (const [arm, x] of Object.entries(prior.arms[sig]!)) {
        expect(ids.has(arm)).toBe(true);
        expect(x!.n).toBeGreaterThan(0);
        expect(x!.s + x!.f).toBeGreaterThan(0);
      }
    }
  });
});
