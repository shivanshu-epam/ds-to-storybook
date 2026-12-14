import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { listFolders, pickFolder } from '../src/studio/folders.ts';

describe('choosing a folder', () => {
  it('macOS: Finder\'s dialog gives the path; Cancel and a missing dialog say so', async () => {
    let args: string[] = [];
    const ok = await pickFolder({ os: 'darwin', start: '/nowhere', exec: async (cmd, a) => { args = [cmd, ...a]; return { code: 0, stdout: '/Users/dana/design-system/\n', stderr: '' }; } });
    expect(ok).toEqual({ dir: '/Users/dana/design-system' });
    expect(args[0]).toBe('osascript');
    expect(args[2]).toContain('choose folder');
    expect(await pickFolder({ os: 'darwin', exec: async () => ({ code: 1, stdout: '', stderr: 'execution error: User canceled. (-128)' }) })).toEqual({ cancelled: true });
    expect(await pickFolder({ os: 'darwin', exec: async () => ({ code: 1, stdout: '', stderr: 'not allowed' }) })).toEqual({ unavailable: 'not allowed' });
  });

  it('Windows and Linux use their own dialogs', async () => {
    expect(await pickFolder({ os: 'win32', exec: async () => ({ code: 0, stdout: 'C:\\Users\\dana\\ds\r\n', stderr: '' }) })).toEqual({ dir: 'C:\\Users\\dana\\ds' });
    expect(await pickFolder({ os: 'win32', exec: async () => ({ code: 0, stdout: 'CANCELLED', stderr: '' }) })).toEqual({ cancelled: true });
    expect(await pickFolder({ os: 'linux', exec: async () => ({ code: 127, stdout: '', stderr: 'spawn zenity ENOENT' }) })).toMatchObject({ unavailable: expect.stringMatching(/zenity/) });
  });

  it('lists the folders inside one (not hidden ones, not files), and climbs to the nearest that exists', () => {
    const root = mkdtempSync(join(tmpdir(), 'folders-'));
    for (const d of ['b', 'a', '.git']) mkdirSync(join(root, d));
    writeFileSync(join(root, 'file.txt'), 'x');
    const l = listFolders(root);
    expect(l.folders).toEqual(['a', 'b']);
    expect(l.parent).toBeTruthy();
    expect(listFolders(join(root, 'a', 'missing', 'deeper')).dir).toBe(join(root, 'a'));
  });
});
