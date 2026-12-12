import { describe, expect, it } from 'vitest';

import { failureReason } from '../src/studio/jobs.ts';

describe('why a job step failed', () => {
  it('quotes the command\'s own error line, not only the exit code', () => {
    expect(failureReason(['Reading Figma…', 'Error: Figma said 429: rate limited until 14:02', '    at fetch (node:internal/x)'], 1))
      .toBe('Figma said 429: rate limited until 14:02 (exit code 1)');
    expect(failureReason(['npm ERR! code ENOENT', 'npm ERR! missing script: build-storybook', 'done'], 1)).toMatch(/missing script: build-storybook \(exit code 1\)/);
  });

  it('falls back to the last line, then to the bare exit code', () => {
    expect(failureReason(['step one', 'Stopped at Button'], 2)).toBe('Stopped at Button (exit code 2)');
    expect(failureReason([], 1)).toBe('exit code 1');
  });
});
