import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { codeMapEvidence, recordCodeMap, toCodeDecision, writeCodeMap, type CodeMapProposal } from '../src/ai/codemap.ts';
import { moduleExports, readComponentApis } from '../src/code/api.ts';
import { mapComponent } from '../src/code/map.ts';
import { decide, type DecisionsFile } from '../src/decisions/decisions.ts';
import type { IRComponentSet } from '../src/ir/types.ts';

const src = { from: './test/fixtures/code-lib/index.ts', root: '.' };
const exportsList = moduleExports(src);
const apis = readComponentApis(src, ['Popup', 'Search', 'Group2', 'Group2Item']);
const v = (name: string, options: string[], d = options[0]!) => ({ name, rawName: name, type: 'VARIANT' as const, default: d, options });
const popup: IRComponentSet = {
  targetId: 'P', nodeId: 'P:1', name: 'Popup', description: '', page: 'p', notes: [], hash: 'h1', docFrames: [], variants: [],
  properties: [v('Position', ['Top', 'Bottom']), v('Alignment', ['Center', 'Start']), v('Arrow', ['Yes', 'No'])],
};
const entry = mapComponent('Popup', [popup], apis.get('Popup')!, exportsList);
const ev = codeMapEvidence({ name: 'Popup', sets: [popup], entry, api: apis.get('Popup')!, from: '@acme/ui', exportsList });

const answer: CodeMapProposal = {
  confidence: 0.8,
  mappings: [
    { figma: 'Alignment', shape: 'enum', prop: 'align', values: [{ figma: 'Center', value: '{Position}' }, { figma: 'Start', value: '{Position}-start' }], reason: 'align combines side and alignment.', evidence: ["align: 'top' | 'top-start' | …"] },
    { figma: 'Arrow', shape: 'none', reason: 'No prop hides the caret.' },
    { figma: 'Position', shape: 'enum', prop: 'side', values: [{ figma: 'Top', value: 'top' }], reason: 'x' },
    { figma: 'Nope', shape: 'none', reason: 'x' },
  ],
  questions: ['Is the caret ever hidden?'],
};

describe('code map proposals (map-code skill)', () => {
  it('writes evidence: every Figma property with its mapping today, what is open, and the code API', () => {
    expect(ev).toMatchObject({ component: 'Popup', set: 'Popup', setHash: 'h1', export: 'Popup', open: [{ property: 'Alignment' }, { property: 'Arrow' }] });
    expect(ev.figma.find((f) => f.name === 'Position')!.now).toMatchObject({ prop: 'align', shape: 'enum' });
    expect(ev.code.props.find((p) => p.name === 'align')!.type).toBe("'top' | 'top-start' | 'bottom' | 'bottom-start'");
    expect(codeMapEvidence({ name: 'Search', sets: [{ ...popup, name: 'Search', properties: [] }], entry: { ...entry, mappings: [] }, api: apis.get('Search')!, from: '@acme/ui', exportsList }).code.related).toEqual(['ExpandableSearch']);
  });

  it('keeps only what the code can express, and reports the rest', () => {
    const { code, dropped } = toCodeDecision(ev, answer, 'ai:test');
    expect(Object.keys(code.props)).toEqual(['Alignment', 'Arrow']);
    expect(code).toMatchObject({ status: 'proposed', by: 'ai:test', setHash: 'h1', questions: ['Is the caret ever hidden?'] });
    expect(code.props.Alignment!.values).toEqual({ Center: { value: '{Position}' }, Start: { value: '{Position}-start' } });
    expect(dropped).toEqual(['"Position": Popup has no prop "side"', '"Nope": not a Figma property of this component']);
    expect(toCodeDecision(ev, { confidence: 1, mappings: [{ figma: 'Alignment', shape: 'enum', prop: 'align', values: [{ figma: 'Start', value: 'start' }], reason: 'r' }] }, 'x').dropped)
      .toEqual(['"Alignment": value "Start": "start" is not a value of align (top, top-start, bottom, bottom-start)']);
  });

  it('records a checked answer as a proposal, and never overwrites an accepted code map', () => {
    const file: DecisionsFile = { version: 1, sets: {} };
    const logs: string[] = [];
    expect(recordCodeMap(file, ev, answer, 'ai:test', { components: [popup] } as never, (m) => logs.push(m))).toBe('added (2 properties)');
    expect(logs).toContain('Code map: Popup: dropped "Nope": not a Figma property of this component');
    decide(file.sets.Popup!, 'accept');
    expect(file.sets.Popup!.code!.status).toBe('accepted');
    expect(recordCodeMap(file, ev, answer, 'ai:test', undefined, () => {})).toBe('kept (2 properties)');
  });

  it('runs the skill headless for components with open properties', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'codemap-'));
    mkdirSync(join(dir, 'code-map'));
    writeFileSync(join(dir, 'code-map', 'Popup.json'), JSON.stringify(ev));
    const calls: string[][] = [];
    const res = await writeCodeMap({
      dir: join(dir, 'code-map'), decisionsPath: join(dir, 'ds-sync.decisions.json'), cwd: dir, log: () => {},
      runner: async (args) => { calls.push(args); return { code: 0, stdout: JSON.stringify({ structured_output: answer, total_cost_usd: 0.02 }), stderr: '' }; },
    });
    expect(res).toMatchObject({ done: ['Popup'], failed: [], costUsd: 0.02 });
    expect(calls[0]!.slice(0, 2)).toEqual(['-p', `/ds-sync:map-code ${join(dir, 'code-map', 'Popup.json')}`]);
    expect(calls[0]).toEqual(expect.arrayContaining(['--allowedTools', 'Read', '--json-schema']));
    const written = JSON.parse(readFileSync(join(dir, 'ds-sync.decisions.json'), 'utf8')) as DecisionsFile;
    expect(Object.keys(written.sets.Popup!.code!.props)).toEqual(['Alignment', 'Arrow']);
  });
});
