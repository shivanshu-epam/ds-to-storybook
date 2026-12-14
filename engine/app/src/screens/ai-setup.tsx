// Setting up Claude, as one guided popup: pick how Claude is paid for (a Claude subscription, or an Anthropic API key),
// then two or three numbered steps, each saying exactly what to type where, and a real test at the end ("Test the
// connection" makes one tiny call). It opens where an AI button is pressed and Claude is not ready (the action runs
// once it passes), and from a project's Settings. ds-sync's AI runs through Claude Code, so other providers are not
// offered. The person types their key themselves; it is kept in the project's .env (git-ignored).
import { Text } from '@wix/design-system';
import { type ReactNode, useEffect, useState } from 'react';

import { api, post, type ProjectState } from '../api.ts';
import { useApp } from '../store.tsx';
import { Banner, Button, copyText, Dialog, Icon, type IconName, Status, TextField } from '../ui.tsx';

const INSTALL = 'npm install -g @anthropic-ai/claude-code';
const KEYS_PAGE = 'https://console.anthropic.com/settings/keys';

type Way = 'account' | 'key';
interface AiAsk { projectId: string; what?: string; run?: () => void; after?: () => void }
let ask: ((r: AiAsk) => void) | null = null;

/** A sign-in or billing problem from the last AI run: Claude has to be connected again before it can help. */
export const aiBlocked = (p: string | null | undefined) => !!p && /sign in|credit|log ?in/i.test(p);
const blocking = aiBlocked;

/**
 * Runs an AI action, or first opens the setup: until Claude has answered once, or when the last AI run could not sign in.
 * `what` says what the AI will do ("check the differences the scripts could not decide").
 */
export async function withAi(projectId: string, what: string, run: () => void) {
  try {
    const s = await api<ProjectState>(`/api/projects/${projectId}/state?refresh=claude`);
    // Ready only once Claude has answered here (a passed test, or an AI step that finished): until then, the setup first.
    if (s.claude === true && s.aiReady && !blocking(s.aiProblem)) { run(); return; }
  } catch { /* set up below */ }
  ask?.({ projectId, what, run });
}

/** Opens the setup on its own (a project's Settings, Home's warning); `after` runs when it closes. */
export const openAiSetup = (projectId: string, after?: () => void) => ask?.({ projectId, after });

function Step({ n, title, done, children }: { n: number; title: string; done?: boolean; children?: ReactNode }) {
  return (
    <li className={`ai-step${done ? ' done' : ''}`}>
      <span className="ai-step-n" aria-hidden="true">{done ? <Icon name="check" size={16} /> : n}</span>
      <div className="ai-step-body">
        <Text weight="bold" tagName="p">{title}</Text>
        {children}
      </div>
    </li>
  );
}

function Choice({ icon, title, text, onPick }: { icon: IconName; title: string; text: string; onPick: () => void }) {
  return (
    <button type="button" className="ai-choice" onClick={onPick}>
      <span className="ai-choice-icon"><Icon name={icon} size={22} /></span>
      <span className="grow min0"><Text weight="bold" tagName="p">{title}</Text><Text size="small" secondary tagName="p">{text}</Text></span>
      <Icon name="chevron_right" size={20} />
    </button>
  );
}

export function AiSetupHost() {
  const { toast, settings } = useApp();
  const [r, setR] = useState<AiAsk | null>(null);
  const [s, setS] = useState<ProjectState | null>(null);
  const [way, setWay] = useState<Way | null>(null);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState<{ state: 'idle' | 'testing' | 'ok' | 'fail'; message?: string }>({ state: 'idle' });
  useEffect(() => { ask = (x) => { setR(x); setKey(''); setWay(null); setTest({ state: 'idle' }); }; return () => { ask = null; }; }, []);
  const load = async (id: string) => { try { setS(await api<ProjectState>(`/api/projects/${id}/state?refresh=claude`)); } catch (e) { toast((e as Error).message); } };
  useEffect(() => { if (r) void load(r.projectId); else setS(null); }, [r]);
  if (!r) return null;

  const close = () => { setR(null); r.after?.(); };
  const installed = s?.claude === true;
  const hasKey = !!s?.keys.anthropic;
  const saveKey = async (value = key.trim()) => {
    setBusy(true);
    try { await post(`/api/projects/${r.projectId}/keys`, { anthropicKey: value }); setKey(''); setTest({ state: 'idle' }); toast(value ? 'Key saved for this project.' : 'Key removed.'); await load(r.projectId); }
    catch (e) { toast((e as Error).message); }
    finally { setBusy(false); }
  };
  const runTest = async () => {
    setTest({ state: 'testing' });
    try { const t = await post<{ ok: boolean; message: string }>(`/api/projects/${r.projectId}/ai/test`); setTest({ state: t.ok ? 'ok' : 'fail', message: t.message }); if (t.ok) await load(r.projectId); }
    catch (e) { setTest({ state: 'fail', message: (e as Error).message }); }
  };
  const finish = () => { const run = r.run; close(); run?.(); };

  // 1. How Claude is paid for.
  if (!way) {
    return (
      <Dialog open onClose={close} headline="Set up Claude" subtitle={r.what ? `So the AI can ${r.what}. Once per computer, about two minutes.` : 'Once per computer, about two minutes.'}>
        <div className="stack">
          <Text size="small" tagName="p">
            The AI checks what the scripts cannot decide on their own: it compares Figma's picture with Storybook's, accepts
            the small differences it judges right, and leaves the rest for you with its reason. It never spends more than
            your cap{settings ? ` ($${settings.aiBudgetRun.toFixed(2)} a run)` : ''}.
          </Text>
          {s?.aiProblem && <Banner tone="warning" title="The last AI run stopped">{s.aiProblem}</Banner>}
          <Text weight="bold" tagName="p">Which do you have?</Text>
          <div className="ai-choices">
            <Choice icon="person" title="A Claude subscription" text="Claude Pro, Max or Team. Nothing more to pay." onPick={() => setWay('account')} />
            <Choice icon="key" title="An Anthropic API key" text={hasKey ? 'A key is already saved for this project.' : 'Paid per use, from console.anthropic.com.'} onPick={() => setWay('key')} />
          </div>
          <Text size="small" secondary tagName="p">Neither? A Claude subscription is the simplest: sign up at claude.ai, then come back.</Text>
        </div>
      </Dialog>
    );
  }

  // 2. The steps for that way, then the test.
  const ready = installed && (way === 'account' || hasKey);
  return (
    <Dialog open onClose={close} headline={way === 'account' ? 'Set up Claude with your subscription' : 'Set up Claude with an API key'}
      subtitle="Do the steps in order. The last one checks that it works."
      primary={{ label: r.run ? 'Continue' : 'Done', onClick: finish, disabled: test.state !== 'ok' }}
      secondary={{ label: 'Back', onClick: () => { setWay(null); setTest({ state: 'idle' }); } }}>
      <ol className="ai-steps">
        <Step n={1} title="Install Claude Code" done={installed}>
          {s === null ? <Text size="small" secondary tagName="p">Checking this computer…</Text>
            : installed ? <Text size="small" secondary tagName="p">Installed on this computer.</Text>
            : <>
              <Text size="small" tagName="p">Open the <b>Terminal</b> app (press <kbd>⌘</kbd> <kbd>Space</kbd>, type <i>Terminal</i>, press <kbd>Return</kbd>). Paste this line and press <kbd>Return</kbd>:</Text>
              <div className="command"><code>{INSTALL}</code><Button kind="text" icon="copy" onClick={() => void copyText(INSTALL, toast)}>Copy</Button></div>
              <Text size="small" secondary tagName="p">It takes a minute. No “npm”? Install Node.js from nodejs.org first.</Text>
              <div className="row"><Button kind="outline" icon="refresh" onClick={() => void load(r.projectId)}>I installed it: check again</Button></div>
            </>}
        </Step>
        {way === 'account' ? (
          <Step n={2} title="Sign in to your Claude account" done={test.state === 'ok'}>
            <Text size="small" tagName="p">In Terminal, type <code>claude</code> and press <kbd>Return</kbd>. When it opens, type <code>/login</code> and press <kbd>Return</kbd>, then pick <i>Claude account with subscription</i>. Your browser opens: sign in and allow. Back in Terminal, type <code>/exit</code>.</Text>
          </Step>
        ) : (
          <Step n={2} title="Paste your API key" done={hasKey}>
            <Text size="small" tagName="p">Create a key on Anthropic's <a href={KEYS_PAGE} target="_blank" rel="noreferrer">API keys page</a> (Create Key, then copy it), and paste it here. It stays in this project's <code>.env</code> file on this computer: never in git, never shown again.</Text>
            <div className="row align-end">
              <TextField className="grow" label={hasKey ? 'Replace the saved key' : 'Your key'} type="password" value={key} onValue={setKey} placeholder="sk-ant-…" onEnter={() => key.trim() && void saveKey()} />
              <Button kind="tonal" onClick={() => void saveKey()} disabled={!key.trim() || busy}>Save</Button>
            </div>
            {hasKey && !key && <div className="row"><Status tone="success" icon="check" size="tiny">A key is saved</Status><Button kind="text" size="tiny" danger onClick={() => void saveKey('')} disabled={busy}>Remove it</Button></div>}
          </Step>
        )}
        <Step n={3} title="Test the connection" done={test.state === 'ok'}>
          <Text size="small" secondary tagName="p">One tiny question to Claude, to be sure it answers. {way === 'key' ? 'It costs well under a cent.' : 'Free with a subscription.'}</Text>
          <div className="row">
            <Button icon="play" onClick={() => void runTest()} disabled={!ready || test.state === 'testing'}>{test.state === 'testing' ? 'Testing…' : 'Test the connection'}</Button>
            {!ready && <Text size="small" secondary>{installed ? 'Save a key first.' : 'Install Claude Code first.'}</Text>}
          </div>
          {test.state === 'ok' && <Banner tone="success" title="Connected">{test.message} {r.run ? 'Press Continue.' : ''}</Banner>}
          {test.state === 'fail' && <Banner tone="error" title="Not connected yet">{test.message}</Banner>}
        </Step>
      </ol>
    </Dialog>
  );
}
