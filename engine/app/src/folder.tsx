// A folder field with Choose…: the system's folder dialog (Finder on a Mac) opened by the app's server, and where there is
// none, the app's own folder browser. Typing the path still works.
import { useEffect, useState } from 'react';

import { api, post } from './api.ts';
import { Button, Dialog, Icon, Loading, TextField } from './ui.tsx';

type Picked = { dir: string } | { cancelled: true } | { unavailable: string };
interface Listing { dir: string; parent: string | null; home: string; folders: string[] }

export function FolderField({ label = 'Folder', value, onValue, placeholder, supporting, error, className, autoFocus, onEnter }: {
  label?: string; value: string; onValue: (v: string) => void; placeholder?: string; supporting?: string; error?: string; className?: string; autoFocus?: boolean; onEnter?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [browse, setBrowse] = useState<string>();
  const choose = async () => {
    setBusy(true);
    try {
      const r = await post<Picked>('/api/pick-folder', { start: value.trim() || undefined, prompt: `Choose: ${label}` });
      if ('dir' in r) onValue(r.dir);
      else if ('unavailable' in r) setBrowse(value.trim() || '~');
    } catch { setBrowse(value.trim() || '~'); } finally { setBusy(false); }
  };
  return (
    <div className={`folder-field ${className ?? ''}`}>
      <TextField className="grow" label={label} value={value} onValue={onValue} placeholder={placeholder} supporting={supporting} error={error} icon="folder" autoFocus={autoFocus} onEnter={onEnter} />
      <Button kind="tonal" icon="folder_open" onClick={() => void choose()} disabled={busy}>{busy ? 'Choosing…' : 'Choose…'}</Button>
      <FolderBrowser start={browse} onClose={() => setBrowse(undefined)} onPick={(d) => { onValue(d); setBrowse(undefined); }} />
    </div>
  );
}

/** The app's own folder browser: for systems without a folder dialog. */
function FolderBrowser({ start, onClose, onPick }: { start?: string; onClose: () => void; onPick: (dir: string) => void }) {
  const [at, setAt] = useState<string>();
  const [list, setList] = useState<Listing>();
  useEffect(() => { if (start !== undefined) setAt(start); }, [start]);
  useEffect(() => {
    if (at === undefined) return;
    setList(undefined);
    void api<Listing>(`/api/folders?dir=${encodeURIComponent(at)}`).then(setList).catch(() => setList({ dir: at, parent: null, home: at, folders: [] }));
  }, [at]);
  return (
    <Dialog open={start !== undefined} onClose={onClose} icon="folder_open" headline="Choose a folder"
      actions={<><Button kind="text" onClick={onClose}>Cancel</Button><Button onClick={() => list && onPick(list.dir)} disabled={!list}>Use this folder</Button></>}>
      {!list ? <Loading /> : (
        <div className="stack">
          <p className="body-medium mono break">{list.dir}</p>
          <div className="row wrap">
            <Button kind="text" icon="arrow_upward" onClick={() => list.parent && setAt(list.parent)} disabled={!list.parent}>Up</Button>
            <Button kind="text" icon="home" onClick={() => setAt(list.home)}>Home</Button>
          </div>
          <ul className="folder-list">
            {list.folders.length ? list.folders.map((f) => (
              <li key={f}><button type="button" onClick={() => setAt(`${list.dir}/${f}`)}><Icon name="folder" size={20} /><span className="ellipsis">{f}</span><Icon name="chevron_right" size={18} /></button></li>
            )) : <li className="body-small muted">No folders inside.</li>}
          </ul>
        </div>
      )}
    </Dialog>
  );
}
