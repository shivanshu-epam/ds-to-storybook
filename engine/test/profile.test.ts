// The profile: who is working and Check & fix's defaults, kept in the studio's settings and read (read-only) by the CLI.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { cliProfile, DEFAULTS, profileOf, saveProfile } from '../src/studio/profile.ts';
import { Store } from '../src/studio/store.ts';

const home = () => mkdtempSync(join(tmpdir(), 'ds-profile-'));
const storeIn = (dir: string) => Store.open(join(dir, 'studio.db'));

describe('profile', () => {
  it('has defaults: AI off, $0.30 a call, $2 a run, 3 rounds, sharing off', () => {
    const p = profileOf(() => undefined);
    expect(p).toMatchObject({ role: '', ...DEFAULTS });
    expect(p.name).not.toBe('');
    expect(profileOf((k) => ({ role: 'nobody', checkRounds: '40', aiBudgetCall: '-1' })[k] as string | undefined)).toMatchObject({ role: '', checkRounds: 10, aiBudgetCall: 0.3 });
  });

  it('saves what is valid and refuses the rest, saving nothing from a refused request', async () => {
    const s = await storeIn(home());
    saveProfile(s, { role: 'ds-owner', aiBudgetCall: 0.5, aiBudgetRun: 3, checkRounds: 5, checkAi: true, shareLearning: true });
    expect(profileOf((k) => s.setting(k))).toMatchObject({ role: 'ds-owner', aiBudgetCall: 0.5, aiBudgetRun: 3, checkRounds: 5, checkAi: true, shareLearning: true });

    expect(() => saveProfile(s, { role: 'boss' })).toThrow(/role must be one of/);
    expect(() => saveProfile(s, { aiBudgetCall: 0 })).toThrow(/more than \$0/);
    expect(() => saveProfile(s, { aiBudgetCall: 6 })).toThrow(/at most \$5/);
    expect(() => saveProfile(s, { aiBudgetRun: 0.2 })).toThrow(/per call cannot be more than the budget per run/);
    expect(() => saveProfile(s, { checkRounds: 1.5 })).toThrow(/whole number from 1 to 10/);
    expect(() => saveProfile(s, { checkAi: 'yes' })).toThrow(/true or false/);
    expect(() => saveProfile(s, { role: 'designer', checkRounds: 0 })).toThrow();
    expect(s.setting('role')).toBe('ds-owner'); // the refused request changed nothing
    saveProfile(s, { role: '' });
    expect(profileOf((k) => s.setting(k)).role).toBe('');
    s.close();
  });

  it('the CLI reads the studio\'s settings read-only; DS_SYNC_USER and DS_SYNC_SHARE_LEARNING win', async () => {
    const dir = home();
    expect((await cliProfile({}, dir)).name).not.toBe(''); // no studio: the computer's user
    const s = await storeIn(dir);
    s.setSetting('name', 'Ada');
    saveProfile(s, { role: 'designer', checkRounds: 4 });
    s.close();
    expect(await cliProfile({}, dir)).toMatchObject({ name: 'Ada', role: 'designer', checkRounds: 4, shareLearning: false });
    expect(await cliProfile({ DS_SYNC_USER: 'ci-bot', DS_SYNC_SHARE_LEARNING: '1' }, dir)).toMatchObject({ name: 'ci-bot', role: 'designer', shareLearning: true });
  });
});
