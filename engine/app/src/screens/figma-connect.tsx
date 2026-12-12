// Connecting the Figma plugin, in three steps side by side: add the plugin to Figma (once per computer), open it in the
// design system file, type the code shown here. The code appears with one click and the card turns to "Connected" by
// itself when the plugin uses it. Connected files are listed, with Disconnect.
import { Text } from '@wix/design-system';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { post, type ProjectState } from '../api.ts';
import { FigmaLogo } from '../art.tsx';
import { href } from '../router.ts';
import { useApp } from '../store.tsx';
import { ago, Banner, Button, Card, copyText, Icon, Status } from '../ui.tsx';

function Step({ n, title, children, done }: { n: number; title: string; children: ReactNode; done?: boolean }) {
  return (
    <li className={`connect-step${done ? ' done' : ''}`}>
      <span className="connect-n" aria-hidden="true">{done ? <Icon name="check" size={16} /> : n}</span>
      <Text weight="bold" size="small">{title}</Text>
      <div className="connect-body">{children}</div>
    </li>
  );
}

export function FigmaConnect({ id, s, reload }: { id: string; s: ProjectState; reload: () => void }) {
  const { toast } = useApp();
  const [code, setCode] = useState<{ code: string; expires: number } | null>(null);
  const [now, setNow] = useState(Date.now());
  const [another, setAnother] = useState(false);
  useEffect(() => { if (!code) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [code]);
  const left = code ? Math.max(0, Math.round((code.expires - now) / 1000)) : 0;
  // A new connection means the code was used.
  const conns = s.pluginConnections.length;
  const seen = useRef(conns);
  useEffect(() => { if (code && conns > seen.current) { setCode(null); setAnother(false); toast('Connected. Designers can send changes from Figma now.'); } seen.current = conns; }, [conns, code, toast]);
  const create = async () => { try { const c = await post<{ code: string; expires: number }>(`/api/projects/${id}/pairing`); setNow(Date.now()); setCode(c); } catch (e) { toast((e as Error).message); } };
  const revoke = async () => { try { await post(`/api/projects/${id}/pairing/revoke`); toast('Disconnected. Each file connects again with a new code.'); reload(); } catch (e) { toast((e as Error).message); } };
  const steps = !conns || another;
  return (
    <Card title={<span className="row"><FigmaLogo size={20} />Figma plugin</span>} subtitle="Designers send changes from Figma straight to this project, to review in Changes. No files to export."
      actions={conns ? <Status tone="success" icon="check">Connected</Status> : <Status tone="neutral" icon="link_off">Not connected</Status>}>
      <div className="stack">
        {conns > 0 && (
          <ul className="connections">
            {s.pluginConnections.map((c, i) => (
              <li key={i}>
                <span className="connection-icon"><FigmaLogo size={18} /></span>
                <span className="grow min0"><Text size="small" weight="bold" ellipsis>{c.fileName ?? 'A Figma file'}</Text><Text size="tiny" secondary>Connected {ago(c.created)}{c.lastSeen ? ` · last seen ${ago(c.lastSeen)}` : ''}</Text></span>
              </li>
            ))}
          </ul>
        )}
        {steps && (
          <ol className="connect-steps">
            <Step n={1} title="Add the plugin to Figma">
              <Text size="small" secondary tagName="p">Once per computer, in Figma's desktop app: <b>Plugins → Development → Import plugin from manifest…</b>, then choose this file.</Text>
              {s.plugin ? (
                <div className="path-box">
                  <code className="break">{s.plugin}</code>
                  <Button kind="text" size="tiny" icon="copy" onClick={() => void copyText(s.plugin!, toast)}>Copy</Button>
                </div>
              ) : <Text size="small" tagName="p">The <code>manifest.json</code> in ds-sync's <code>plugin/</code> folder.</Text>}
              <Text size="tiny" secondary tagName="p">In the file dialog, press <kbd>⇧⌘G</kbd> and paste the path.</Text>
            </Step>
            <Step n={2} title="Open it in your design system file">
              <Text size="small" secondary tagName="p"><b>Plugins → Development → ds-sync</b>, then the <b>Connection</b> tab.</Text>
            </Step>
            <Step n={3} title="Type this code there">
              {code && left > 0 ? (
                <div className="pair-code" aria-live="polite">
                  <span className="code mono" aria-label={`Code ${code.code.split('').join(' ')}`}>{code.code}</span>
                  <Text size="tiny" secondary>Waiting for Figma · valid {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</Text>
                </div>
              ) : <Button icon="key" onClick={() => void create()}>{code ? 'Get a new code' : 'Get a code'}</Button>}
            </Step>
          </ol>
        )}
        {Number(location.port) > 4609 && <Banner tone="warning">The plugin looks for this app on ports 4600 to 4609; this one is on {location.port}. Close another ds-sync app so this one can use one of those, or use the plugin's <b>Save as .zip</b>.</Banner>}
        <div className="row wrap">
          {conns > 0 && !another && <Button kind="outline" icon="add" onClick={() => setAnother(true)}>Connect another file</Button>}
          {conns > 0 && <Button kind="text" icon="link_off" danger onClick={() => void revoke()}>Disconnect all</Button>}
          <span className="grow" />
          <Text size="small" secondary>No plugin? <a href={`${href(id, 'changes')}?upload=1`}>Upload an export</a> instead.</Text>
        </div>
      </div>
    </Card>
  );
}
