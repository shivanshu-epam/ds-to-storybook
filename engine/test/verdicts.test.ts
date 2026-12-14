import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { currentVerdicts, judge, judgeArgs, readVerdicts, stopsTheRun, toJudge, type VerdictsFile } from '../src/ai/verdicts.ts';
import type { Accuracy, Finding } from '../src/check/findings.ts';

const f = (id: string, component: string, nodeId: string, status: Finding['status'] = 'open'): Finding =>
  ({ id, dimension: 'layout', component, set: component, nodeId, variant: `V ${nodeId}`, property: 'y', expected: '4px', actual: '0px', class: 'generator', fix: 'override', status, reason: 'moved' }) as Finding;
const acc = (findings: Finding[]) => ({ figma: { fileKey: 'F', version: '1' }, date: '', accurate: false, dimensions: {}, findings, fixes: [] }) as unknown as Accuracy;

describe('AI verdicts', () => {
  it('judges each variant with open differences once, pictures first, and keeps a verdict only while the same differences are open', () => {
    const a = acc([f('a1', 'Button', '1:1'), f('a2', 'Button', '1:1'), f('b1', 'Tag', '2:2'), f('c1', 'Chip', '3:3', 'fixed')]);
    const file: VerdictsFile = { version: 1, verdicts: { 'Button|1:1': { verdict: 'accept', confidence: 0.9, reason: 'same', findings: ['a1', 'a2'], by: 'ai', date: '' } } };
    expect(toJudge(a, file, () => true).map((g) => g.key)).toEqual(['Tag|2:2']);
    // Tag has pictures, Button does not: Tag first.
    expect(toJudge(a, file, (id) => id === '2:2', { all: true }).map((g) => g.key)).toEqual(['Tag|2:2', 'Button|1:1']);
    // A new difference on Button: its verdict no longer holds, and it is judged again.
    const b = acc([f('a1', 'Button', '1:1'), f('a2', 'Button', '1:1'), f('a3', 'Button', '1:1')]);
    expect(currentVerdicts(file, b)).toEqual({});
    expect(toJudge(b, file, () => false).map((g) => g.key)).toEqual(['Button|1:1']);
  });

  it('asks Claude with the skill, read-only, within the per-call budget', () => {
    const args = judgeArgs('/x/v.json', { budget: 0.15 });
    expect(args.slice(0, 2)).toEqual(['-p', '/ds-sync:judge-difference /x/v.json']);
    expect(args).toEqual(expect.arrayContaining(['--allowedTools', 'Read', '--max-budget-usd', '0.15']));
    expect(JSON.parse(args[args.indexOf('--json-schema') + 1]!).required).toEqual(['verdict', 'confidence', 'reason']);
  });

  it('records each verdict with the differences it judged, and never starts a call that could pass the cap', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'verdicts-'));
    const visual = join(dir, 'visual');
    mkdirSync(join(visual, 'Tag'), { recursive: true });
    writeFileSync(join(visual, 'Tag', '2_2-figma.png'), '');
    const a = acc([f('a1', 'Button', '1:1'), f('b1', 'Tag', '2:2'), f('c1', 'Chip', '3:3')]);
    const seen: string[] = [];
    const runner = async (args: string[]) => {
      const ev = JSON.parse(readFileSync(args[1]!.split(' ')[1]!, 'utf8')) as { component: string; images: Record<string, string> };
      seen.push(`${ev.component}:${Object.keys(ev.images).join('+')}`);
      return { code: 0, stderr: '', stdout: JSON.stringify({ total_cost_usd: 0.1, structured_output: { verdict: ev.component === 'Tag' ? 'accept' : 'fix-code', confidence: 0.8, reason: 'Looks the same.' } }) };
    };
    // $0.25 in all, $0.10 a call, one at a time: two calls fit, the third could pass the cap.
    const r = await judge({ checkDir: dir, visualDir: visual, accuracy: a, budget: 0.1, budgetTotal: 0.25, concurrency: 1, cwd: dir, log: () => {}, runner, now: () => 'T' });
    expect(r).toMatchObject({ judged: 2, failed: 0, left: 1 });
    expect(seen[0]).toBe('Tag:figma');
    const v = readVerdicts(dir).verdicts;
    expect(v['Tag|2:2']).toEqual({ verdict: 'accept', confidence: 0.8, reason: 'Looks the same.', findings: ['b1'], by: 'ai:claude', date: 'T' });
    // The next run judges only what is left.
    const again = await judge({ checkDir: dir, visualDir: visual, accuracy: a, budget: 0.1, budgetTotal: 1, concurrency: 2, cwd: dir, log: () => {}, runner });
    expect(again).toMatchObject({ judged: 1, left: 0 });
    expect(Object.keys(readVerdicts(dir).verdicts).sort()).toEqual(['Button|1:1', 'Chip|3:3', 'Tag|2:2']);
  });

  it('stops at the first sign-in error instead of failing every variant the same way', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'verdicts-'));
    const visual = join(dir, 'visual');
    const a = acc([f('a1', 'Button', '1:1'), f('b1', 'Tag', '2:2'), f('c1', 'Chip', '3:3')]);
    let calls = 0;
    const runner = async () => {
      calls++;
      return { code: 1, stdout: JSON.stringify({ is_error: true, result: 'Failed to authenticate: OAuth session expired and could not be refreshed', total_cost_usd: 0 }), stderr: '' };
    };
    const lines: string[] = [];
    const r = await judge({ checkDir: dir, visualDir: visual, accuracy: a, budget: 0.1, budgetTotal: 5, concurrency: 1, cwd: dir, log: (l) => lines.push(l), runner });
    expect(calls).toBe(1);
    expect(r.judged).toBe(0);
    expect(r.stopped).toMatch(/\/login/);
    expect(r.left).toBeGreaterThan(0);
    expect(lines.filter((l) => /OAuth/.test(l))).toHaveLength(1);
    expect(stopsTheRun('Your credit balance is too low')).toMatch(/credit/);
    expect(stopsTheRun('The corner radius is off')).toBeUndefined();
  });

  it('runs on Sonnet unless told otherwise, with none of the user\'s MCP servers', () => {
    const args = judgeArgs('/x/v.json', { budget: 0.15 });
    expect(args[args.indexOf('--model') + 1]).toBe('sonnet');
    expect(args).toContain('--strict-mcp-config');
    expect(judgeArgs('/x/v.json', { budget: 0.15, model: 'opus' })[args.indexOf('--model') + 1]).toBe('opus');
  });

  it('stops when the first call reaches its cap before answering, instead of paying for every other the same way', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'verdicts-'));
    const visual = join(dir, 'visual');
    const a = acc([f('a1', 'Button', '1:1'), f('b1', 'Tag', '2:2'), f('c1', 'Chip', '3:3')]);
    let calls = 0;
    // What Claude Code answers then: paid for one turn, no answer (an AI check of Ant DS, Dec 2026: $0.32 a call).
    const runner = async () => {
      calls++;
      return { code: 1, stdout: JSON.stringify({ is_error: true, subtype: 'error_max_budget_usd', result: '', total_cost_usd: 0.32 }), stderr: '' };
    };
    const lines: string[] = [];
    const r = await judge({ checkDir: dir, visualDir: visual, accuracy: a, budget: 0.15, budgetTotal: 2, concurrency: 1, cwd: dir, log: (l) => lines.push(l), runner });
    expect(calls).toBe(1);
    expect(r.judged).toBe(0);
    expect(r.stopped).toMatch(/cap of \$0\.15 a call/);
    expect(lines.join('\n')).toContain('stopped at its cap of $0.15 a call before it answered');
  });
});
