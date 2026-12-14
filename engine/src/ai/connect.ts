// Is Claude ready? One short call, as the AI steps make them (Claude Code, with the project's API key when it has one),
// so "Test the connection" in the app says whether Claude is installed and signed in before any real work is asked of it.
// The cheapest model, one turn, at most 5 cents (nothing with a Claude subscription).
import { spawn } from 'node:child_process';

import { stopsTheRun } from './verdicts.ts';

export interface ClaudeTest { ok: boolean; message: string }

export type TestRunner = (args: string[], o: { cwd: string; env: NodeJS.ProcessEnv }) => Promise<{ code: number; stdout: string; stderr: string }>;

const run: TestRunner = (args, o) => new Promise((done) => {
  const child = spawn(process.env.DS_SYNC_CLAUDE ?? 'claude', args, { cwd: o.cwd, env: o.env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '', stderr = '';
  const timer = setTimeout(() => child.kill('SIGTERM'), 90_000);
  child.stdout.on('data', (d: Buffer) => (stdout += d.toString()));
  child.stderr.on('data', (d: Buffer) => (stderr += d.toString()));
  child.on('error', (e) => { clearTimeout(timer); done({ code: 127, stdout, stderr: `${stderr}${e.message}` }); });
  child.on('close', (code) => { clearTimeout(timer); done({ code: code ?? 1, stdout, stderr }); });
});

export const testArgs = (apiKey: boolean) => [
  '-p', 'Reply with the single word OK.', '--output-format', 'json', '--max-turns', '1', '--model', 'haiku', '--max-budget-usd', '0.05',
  // As the AI steps run (aiArgs in interpret.ts): none of the user's MCP servers.
  '--strict-mcp-config',
  // With a key, Claude Code uses that key and nothing else (as the AI steps do).
  ...(apiKey ? ['--bare'] : []),
];

export async function testClaude(o: { cwd: string; apiKey?: string; runner?: TestRunner }): Promise<ClaudeTest> {
  const env = { ...process.env, ...(o.apiKey ? { ANTHROPIC_API_KEY: o.apiKey } : {}) };
  const res = await (o.runner ?? run)(testArgs(!!o.apiKey), { cwd: o.cwd, env });
  if (res.code === 127 || /spawn \S+ ENOENT/.test(res.stderr)) {
    return { ok: false, message: 'Claude Code is not installed on this computer (the "claude" command was not found).' };
  }
  let out: { is_error?: boolean; result?: string; subtype?: string } | undefined;
  try { out = JSON.parse(res.stdout) as typeof out; } catch { /* below */ }
  if (res.code === 0 && out && !out.is_error) {
    return { ok: true, message: o.apiKey ? 'Claude answered, with this project\'s API key.' : 'Claude answered, with your Claude account.' };
  }
  const why = (out?.result ?? res.stderr ?? '').split('\n').find((l) => l.trim())?.trim().slice(0, 300) || `Claude Code stopped (exit ${res.code}).`;
  const stop = stopsTheRun(why);
  // Said as the setup's steps say it: which step to do again.
  if (stop && /sign in/i.test(stop)) {
    return { ok: false, message: o.apiKey ? 'Anthropic refused this key. Copy it again from the API keys page, paste it in step 2, then test again.' : 'Claude Code is installed but not signed in. Do step 2, then test again.' };
  }
  return { ok: false, message: stop ?? why };
}
