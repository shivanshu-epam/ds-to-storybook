// Connecting the Figma plugin: a pairing code the plugin types in, and the files connected with it. The steps are laid
// out by Integrations ("Keep it in step with Figma"); this file holds the code's state and its pieces.
import { Text } from '@wix/design-system';
import { useEffect, useRef, useState } from 'react';

import { post, type ProjectState } from '../api.ts';
import { FigmaLogo } from '../art.tsx';
import { useApp } from '../store.tsx';
import { ago, Button, copyText } from '../ui.tsx';

/** The pairing code (with its countdown), and Disconnect. A new connection means the code was used. */
export function usePairing(id: string, s: ProjectState, reload: () => void) {
  const { toast } = useApp();
  const [code, setCode] = useState<{ code: string; expires: number } | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!code) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [code]);
  const left = code ? Math.max(0, Math.round((code.expires - now) / 1000)) : 0;
  const conns = s.pluginConnections.length;
  const seen = useRef(conns);
  useEffect(() => { if (code && conns > seen.current) { setCode(null); toast('Connected. Designers can send changes from Figma now.'); } seen.current = conns; }, [conns, code, toast]);
  const create = async () => { try { const c = await post<{ code: string; expires: number }>(`/api/projects/${id}/pairing`); setNow(Date.now()); setCode(c); } catch (e) { toast((e as Error).message); } };
  const revoke = async () => { try { await post(`/api/projects/${id}/pairing/revoke`); toast('Disconnected. Each file connects again with a new code.'); reload(); } catch (e) { toast((e as Error).message); } };
  return { conns, code: code && left > 0 ? code.code : null, left, create, revoke };
}

export function PluginPath({ s }: { s: ProjectState }) {
  const { toast } = useApp();
  return s.plugin ? (
    <div className="path-box">
      <code className="break">{s.plugin}</code>
      <Button kind="text" size="tiny" icon="copy" onClick={() => void copyText(s.plugin!, toast)}>Copy</Button>
    </div>
  ) : <Text size="small" tagName="p">The <code>manifest.json</code> in ds-sync's <code>plugin/</code> folder.</Text>;
}

export function PairCode({ code, left, onCreate }: { code: string | null; left: number; onCreate: () => void }) {
  return code ? (
    <div className="pair-code" aria-live="polite">
      <span className="code mono" aria-label={`Code ${code.split('').join(' ')}`}>{code}</span>
      <Text size="tiny" secondary>Waiting for Figma · valid {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</Text>
    </div>
  ) : <Button icon="key" onClick={onCreate}>Get a code</Button>;
}

export function Connections({ s }: { s: ProjectState }) {
  return (
    <ul className="connections">
      {s.pluginConnections.map((c, i) => (
        <li key={i}>
          <span className="connection-icon"><FigmaLogo size={18} /></span>
          <span className="grow min0"><Text size="small" weight="bold" ellipsis>{c.fileName ?? 'A Figma file'}</Text><Text size="tiny" secondary>Connected {ago(c.created)}{c.lastSeen ? ` · last seen ${ago(c.lastSeen)}` : ''}</Text></span>
        </li>
      ))}
    </ul>
  );
}
