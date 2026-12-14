import { describe, expect, it } from 'vitest';

import { testArgs, testClaude, type TestRunner } from '../src/ai/connect.ts';

const runner = (res: { code: number; stdout?: string; stderr?: string }, seen?: { args?: string[]; key?: string }): TestRunner => async (args, o) => {
  if (seen) { seen.args = args; seen.key = o.env.ANTHROPIC_API_KEY; }
  return { code: res.code, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
};

describe('testing the connection to Claude', () => {
  it('asks the cheapest model for one word, capped, and with a key uses only the key', async () => {
    expect(testArgs(false)).toEqual(expect.arrayContaining(['--model', 'haiku', '--max-budget-usd', '0.05', '--max-turns', '1']));
    expect(testArgs(false)).not.toContain('--bare');
    const seen: { args?: string[]; key?: string } = {};
    const r = await testClaude({ cwd: '.', apiKey: 'sk-test', runner: runner({ code: 0, stdout: '{"is_error":false,"result":"OK"}' }, seen) });
    expect(r).toEqual({ ok: true, message: 'Claude answered, with this project\'s API key.' });
    expect(seen.args).toContain('--bare');
    expect(seen.key).toBe('sk-test');
  });

  it('says what to do when it is not installed or not signed in', async () => {
    expect(await testClaude({ cwd: '.', runner: runner({ code: 127, stderr: 'spawn claude ENOENT' }) })).toMatchObject({ ok: false, message: expect.stringMatching(/not installed/) });
    const signedOut = await testClaude({ cwd: '.', runner: runner({ code: 1, stdout: '{"is_error":true,"result":"Invalid API key · Please run /login"}' }) });
    expect(signedOut.ok).toBe(false);
    expect(signedOut.message).toMatch(/not signed in. Do step 2/);
    const badKey = await testClaude({ cwd: '.', apiKey: 'sk-bad', runner: runner({ code: 1, stdout: '{"is_error":true,"result":"Invalid API key · Please run /login"}' }) });
    expect(badKey.message).toMatch(/refused this key/);
  });
});
