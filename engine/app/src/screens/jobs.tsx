// Jobs: the running (or last) job live, step by step with how long each took, its log, Stop; and the project's history
// with each job's steps at a glance.
import { useEffect, useRef, useState } from 'react';

import { post, type JobRow, type StepState } from '../api.ts';
import { useApi, useApp } from '../store.tsx';
import { ago, Button, Card, dur, Empty, Icon, type IconName, JOB_NAMES, JOB_STATUS, MetaChip, PageHeader, Status, Switch, type Tone, when } from '../ui.tsx';

const STEP: Record<StepState['status'], { icon: IconName; label: string; tone: Tone }> = {
  waiting: { icon: 'schedule', label: 'Waiting', tone: 'neutral' }, running: { icon: 'hourglass', label: 'Running', tone: 'info' }, done: { icon: 'check_circle', label: 'Done', tone: 'success' },
  warning: { icon: 'warning', label: 'Done with warnings', tone: 'warning' }, failed: { icon: 'error', label: 'Failed', tone: 'error' },
  skipped: { icon: 'block', label: 'Skipped', tone: 'neutral' }, cancelled: { icon: 'cancel', label: 'Cancelled', tone: 'neutral' },
};
const ms = (s: StepState, now: number) => (s.started ? (s.ended ?? now) - s.started : 0);

export function Steps({ steps }: { steps: StepState[] }) {
  const [now, setNow] = useState(Date.now());
  const running = steps.some((s) => s.status === 'running');
  useEffect(() => { if (!running) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [running]);
  const longest = Math.max(1, ...steps.map((s) => ms(s, now)));
  return (
    <ol className="steps-list">
      {steps.map((s, i) => (
        <li key={i} className={s.status}>
          <span className={`step-icon ${s.status}`} aria-label={STEP[s.status].label}>{s.status === 'running' ? <md-circular-progress indeterminate style={{ '--md-circular-progress-size': '24px' } as React.CSSProperties} /> : <Icon name={STEP[s.status].icon} size={20} />}</span>
          <span className="body-medium min0">{s.title}{s.note && <span className="body-small muted step-note clamp" title={s.note}>{s.note}</span>}</span>
          <span className={`dur-bar ${STEP[s.status].tone}`} aria-hidden="true"><span style={{ width: `${(100 * ms(s, now)) / longest}%` }} /></span>
          <span className="body-small muted num">{s.status === 'skipped' ? '—' : dur(s.started, s.ended)}</span>
        </li>
      ))}
    </ol>
  );
}

function Log({ lines }: { lines: string[] }) {
  const ref = useRef<HTMLPreElement>(null);
  const [follow, setFollow] = useState(true);
  useEffect(() => { if (follow && ref.current) ref.current.scrollTop = ref.current.scrollHeight; }, [lines, follow]);
  return (
    <details className="more" open={lines.length > 0}>
      <summary className="row"><span className="grow">Log · {lines.length} lines</span></summary>
      <div className="stack tight">
        <Switch selected={follow} onChange={setFollow} label="Follow" />
        <pre className="log" ref={ref} tabIndex={0} aria-label="Job log">{lines.length ? lines.join('\n') : 'No output yet.'}</pre>
      </div>
    </details>
  );
}

export function JobsScreen({ id }: { id: string }) {
  const { job, jobProject, log, toast, queued } = useApp();
  const { data: history } = useApi<JobRow[]>(`/api/projects/${id}/jobs`);
  const mine = job && (jobProject === id || job.status !== 'running');
  const st = job ? JOB_STATUS(job.status) : null;
  const stop = async () => { try { await post('/api/stop'); toast('Stopping…'); } catch (e) { toast((e as Error).message); } };
  const longest = Math.max(1, ...(history ?? []).map((h) => (h.ended ?? h.started) - h.started));
  return (
    <>
      <PageHeader title="Jobs" tip="One job runs at a time; comparing a new change set waits for it." />
      {job && mine && st ? (
        <Card title={JOB_NAMES[job.name] ?? job.name} icon="jobs"
          actions={<>{job.status === 'running' && <Button kind="outlined" icon="stop" onClick={() => void stop()}>Stop</Button>}<Status tone={st.tone} icon={st.icon}>{st.label}</Status></>}>
          <div className="meta">
            <MetaChip icon="schedule" title={when(job.started)}>{ago(job.started)}</MetaChip>
            <MetaChip icon="hourglass">{dur(job.started, job.ended)}</MetaChip>
            <MetaChip icon="check_circle">{job.steps.filter((x) => x.status === 'done' || x.status === 'warning').length} of {job.steps.length} steps</MetaChip>
            {queued ? <MetaChip icon="pending">{queued} queued</MetaChip> : null}
          </div>
          <Steps steps={job.steps} />
          <Log lines={log} />
        </Card>
      ) : job?.status === 'running' ? (
        <Card><p className="body-medium row"><Icon name="info" size={18} /> Another project's job is running ({JOB_NAMES[job.name] ?? job.name}).</p></Card>
      ) : history?.length ? <p className="body-medium muted row"><Icon name="info" size={18} /> No job running. Start one from Overview, Changes (Apply) or AI.</p>
        : <Empty icon="jobs" title="No job running">Start one from Overview, Changes (Apply) or AI.</Empty>}
      <Card title="History" icon="history">
        {!history?.length ? <p className="body-medium muted">No jobs yet.</p> : (
          <table className="table">
            <thead><tr><th>Job</th><th>When</th><th>Steps</th><th>Took</th><th>Status</th></tr></thead>
            <tbody>
              {history.map((h) => {
                const s = JOB_STATUS(h.status);
                const failed = h.steps.find((x) => x.status === 'failed');
                return (
                  <tr key={h.id}>
                    <td style={{ maxWidth: 360 }}><b>{JOB_NAMES[h.name] ?? h.name}</b>{failed && <div className="body-small muted clamp" title={`${failed.title}${failed.note ? `: ${failed.note}` : ''}`}>{failed.title}{failed.note ? `: ${failed.note}` : ''}</div>}</td>
                    <td className="body-small" title={when(h.started)}>{ago(h.started)}</td>
                    <td><span className="job-dots" aria-label={h.steps.map((x) => `${x.title}: ${STEP[x.status].label}`).join(', ')}>{h.steps.map((x, i) => <span key={i} className={STEP[x.status].tone} title={`${x.title}: ${STEP[x.status].label}`} />)}</span></td>
                    <td style={{ width: 160 }}><div className="row"><span className={`dur-bar grow ${s.tone}`}><span style={{ width: `${(100 * ((h.ended ?? h.started) - h.started)) / longest}%` }} /></span><span className="body-small muted num">{dur(h.started, h.ended)}</span></div></td>
                    <td><span className={`dot-label ${s.tone}`}>{s.label}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
