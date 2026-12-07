import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';

import { agentArgs, agentPrompt, agentTestMarkdown, offSystem, rebuilt, runAgentTest, selectScreens, storyPath, tscErrors, type Screen } from '../src/agenttest/agenttest.ts';
import type { Discovery } from '../src/discover/discover.ts';
import { agentLines } from '../src/quality/quality.ts';

const frame = (id: string, name: string, page: string, kind: 'example' | 'documentation' = 'example') => ({ id, name, page, kind, confidence: 0.85, reason: '' });
const discovery = { frames: [
  frame('1:1', 'Example / Standard', '↳ breadcrumb'),
  frame('1:2', 'Responsive / Live viewport previews', '↳ breadcrumb'),
  frame('1:3', 'Examples', '↳ Form'),
  frame('1:4', 'Documentation / Usage', '↳ Form', 'documentation'),
  frame('1:5', 'Examples: Settings list', '↳ Switch'),
] } as unknown as Discovery;

const png = (w: number, h: number, grey = 255) => { const p = new PNG({ width: w, height: h }); p.data.fill(grey); return PNG.sync.write(p); };

describe('agent build test', () => {
  it('rebuilds the example screens, not documentation or viewport sheets', () => {
    const screens = selectScreens(discovery);
    expect(screens.map((s) => [s.id, s.name, s.slug])).toEqual([
      ['1:1', 'Breadcrumb / Example / Standard', 'BreadcrumbExampleStandard'],
      ['1:3', 'Form / Examples', 'FormExamples'],
      ['1:5', 'Switch / Examples: Settings list', 'SwitchExamplesSettingsList'],
    ]);
    expect(selectScreens(discovery, { only: ['form'] }).map((s) => s.id)).toEqual(['1:3']);
    expect(selectScreens(discovery, { screens: ['1:4'] }).map((s) => s.id)).toEqual(['1:4']);
  });

  it('lets the agent read anything and write only its story; the baseline gets no AGENTS.md, contract or MCP', () => {
    const s: Screen = { id: '1:1', name: 'Breadcrumb / Example / Standard', slug: 'BreadcrumbExampleStandard' };
    const ready = agentArgs(agentPrompt(s, '/x/figma.png', 'agent-ready'), s, 'agent-ready', { model: 'sonnet', budget: 0.5, url: 'http://localhost:6006/' });
    expect(ready[ready.indexOf('--allowedTools') + 1]).toBe('Read Glob Grep Edit(src/agent-test/BreadcrumbExampleStandard.stories.tsx) mcp__storybook');
    expect(JSON.parse(ready[ready.indexOf('--mcp-config') + 1]!)).toEqual({ mcpServers: { storybook: { type: 'http', url: 'http://localhost:6006/mcp' } } });
    expect(ready).toEqual(expect.arrayContaining(['--permission-mode', 'dontAsk', '--max-budget-usd', '0.5', '--model', 'sonnet', '--strict-mcp-config']));
    expect(ready[1]).toContain('Read AGENTS.md first');
    const base = agentArgs(agentPrompt(s, '/x/figma.png', 'baseline'), s, 'baseline', { model: 'sonnet', budget: 0.5, url: 'http://localhost:6006' });
    expect(base).not.toContain('--mcp-config');
    expect(base[base.indexOf('--disallowedTools') + 1]).toContain('Read(contract.json)');
    expect(base[1]).not.toContain('AGENTS.md');
  });

  it('finds what is not the design system: foreign imports, inline styles, raw colours, unknown components', () => {
    const src = `import type { Meta } from '@storybook/react-vite';
import { Button } from '../components/Button/Button';
import { Mystery } from '../components/Mystery/Mystery';
import styled from 'styled-components';
export default { title: 'Agent test/X' } satisfies Meta;
export const Screen = () => <div data-agent-screen><Button variant="primary">Go</Button><Mystery /><span style={{ color: '#ff0000' }}>x</span></div>;`;
    const r = offSystem(src, new Set(['Button']));
    expect(r.components).toEqual(['Button']);
    expect(r.offSystem).toEqual(['imports "styled-components"', '<Mystery> is not in contract.json', 'inline style at line 6', 'raw colour "#ff0000" at line 6']);
    expect(offSystem(`import { Button } from '../components/Button/Button';\nexport const Screen = () => <div data-agent-screen><Button /></div>;`, new Set(['Button'])).offSystem).toEqual([]);
  });

  it('reads typecheck errors per agent story', () => {
    const e = tscErrors(`src/agent-test/A.stories.tsx(4,20): error TS2322: Type '"huge"' is not assignable to type '"sm" | "md"'.\nsrc/components/X.tsx(1,1): error TS1: other\n`);
    expect([...e]).toEqual([['src/agent-test/A.stories.tsx', [`line 4: TS2322: Type '"huge"' is not assignable to type '"sm" | "md"'.`]]]);
  });

  it('runs each screen with a capped agent, scores it, removes the stories and writes the report', async () => {
    const root = mkdtempSync(join(tmpdir(), 'agent-test-'));
    const dir = join(root, 'storybook');
    mkdirSync(dir);
    writeFileSync(join(dir, 'contract.json'), JSON.stringify({ designSystem: { figma: { fileKey: 'F', version: '7' } }, components: [{ name: 'Button' }] }));
    const asked: string[][] = [];
    const runner = async (args: string[], cwd: string) => {
      asked.push(args);
      const file = args[args.indexOf('--allowedTools') + 1]!.match(/Edit\(([^)]+)\)/)![1]!;
      if (file.includes('Form')) return { code: 0, stdout: JSON.stringify({ subtype: 'error_max_budget_usd', total_cost_usd: 0.5 }), stderr: '' };
      mkdirSync(join(cwd, 'src', 'agent-test'), { recursive: true });
      writeFileSync(join(cwd, file), `import { Button } from '../components/Button/Button';\nexport const Screen = () => <div data-agent-screen><Button /></div>;\n`);
      return { code: 0, stdout: JSON.stringify({ subtype: 'success', total_cost_usd: 0.12 }), stderr: '' };
    };
    const summary = await runAgentTest({
      dir, url: 'http://localhost:6006', outDir: join(root, 'out'), discovery, log: () => {}, runner,
      source: { images: async (_k, ids) => ({ images: Object.fromEntries(ids.map((id) => [id, `u:${id}`])) }), fetchBinary: async () => png(40, 20) },
      typecheck: async () => `${storyPath({ id: '1:5', name: '', slug: 'SwitchExamplesSettingsList' })}(2,40): error TS2322: bad value\n`,
      render: async (stories) => new Map(stories.map((s) => [s.screen.id, { png: png(40, 20), size: [20, 10] as [number, number], a11y: [] }])),
    });
    expect(asked).toHaveLength(3);
    const by = (slug: string) => summary!.results.find((r) => r.screen.slug === slug)!;
    expect(rebuilt(by('BreadcrumbExampleStandard'))).toBe(true);
    expect(by('BreadcrumbExampleStandard').look).toMatchObject({ diff: 0, verdict: 'match' });
    expect(by('FormExamples')).toMatchObject({ written: false, error: 'error_max_budget_usd', costUsd: 0.5 });
    expect(by('SwitchExamplesSettingsList').typeErrors).toEqual(['line 2: TS2322: bad value']);
    // The agents' stories stay out of the generated Storybook; copies are kept with the report.
    expect(existsSync(join(dir, 'src', 'agent-test'))).toBe(false);
    expect(existsSync(join(root, 'out', 'BreadcrumbExampleStandard', 'agent-ready.stories.tsx'))).toBe(true);
    const md = readFileSync(join(root, 'out', 'report.md'), 'utf8');
    expect(md).toContain('| With ds-sync (AGENTS.md, contract.json, MCP) | 1/3 | 1/3 | 2/3 | 2/3 | 2/3 | $0.74 |');
    expect(md).toBe(agentTestMarkdown(summary!));
    expect(agentLines(summary)[0]).toMatch(/^With this Storybook: an agent \(sonnet\) rebuilt 1 of 3 Figma example screens correctly/);
  });

  it('lists the screens and the spending cap without running anything on a dry run', async () => {
    const lines: string[] = [];
    const r = await runAgentTest({ dir: '/nope', url: '', outDir: '/nope', discovery, log: (m) => lines.push(m), dryRun: true, baseline: true, budget: 0.25, source: { images: async () => { throw new Error('no'); }, fetchBinary: async () => Buffer.alloc(0) } });
    expect(r).toBeUndefined();
    expect(lines[0]).toBe('Agent test: 3 screen(s) × 2 run(s), model sonnet, at most $0.25 each: at most $1.50 in all');
  });
});
