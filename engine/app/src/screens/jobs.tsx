// Jobs: the running (or last) job live, step by step, with its log; Stop; and the project's job history.
import { useEffect, useRef, useState } from 'react';

import { post, type JobRow, type StepState } from '../api.ts';
import { useApi, useApp } from '../store.tsx';
import { Button, Card, dur, Empty, Icon, type IconName, JOB_NAMES, JOB_STATUS, PageHeader, Status, Switch, when } from '../ui.tsx';

const STEP: Record<StepState['status'], { icon: IconName; label: string }> = {
  waiting: { icon: 'schedule', label: 'Waiting' }, running: { icon: 'hourglass', label: 'Running' }, done: { icon: 'check_circle', label: 'Done' },
  warning: { icon: 'warning', label: 'Done with warnings' }, failed: { icon: 'error', label: 'Failed' }, skipped: { icon: 'block', label: 'Skipped' }, cancelled: { icon: 'cancel', label: 'Cancelled' },
};

export function Steps({ steps }: { steps: StepState[] }) {
  const [, setNow] = useState(0);
  const running = steps.some((s) => s.status === 'running');
  useEffect(() => { if (!running) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [running]);
  return (
    <ol className="steps-list">
      {steps.map((s, i) => (
        <li key={i} className={s.status}>
          <span className={`step-icon ${s.status}`} aria-label={STEP[s.status].label}>{s.status === 'running' ? <md-circular-progress indeterminate style={{ '--md-circular-progress-size': '24px' } as React.CSSProperties} /> : <Icon name={STEP[s.status].icon} size={20} />}</span>
          <span className="body-medium grow">{s.title}{s.note && <span className="body-small muted step-note">{s.note}</span>}</span>
          <span className="body-small muted">{s.status === 'skipped' ? 'skipped' : dur(s.started, s.ended)}</span>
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
    <div className="stack tight">
      <div className="row"><span className="label-large grow">Log</span><Switch selected={follow} onChange={setFollow} label="Follow" /></div>
      <pre className="log" ref={ref} tabIndex={0} aria-label="Job log">{lines.length ? lines.join('\n') : 'No output yet.'}</pre>
    </div>
  );
}

export function JobsScreen({ id }: { id: string }) {
  const { job, jobProject, log, toast, queued } = useApp();
  const { data: history } = useApi<JobRow[]>(`/api/projects/${id}/jobs`);
  const mine = job && (jobProject === id || job.status !== 'running');
  const st = job ? JOB_STATUS(job.status) : null;
  const stop = async () => { try { await post('/api/stop'); toast('Stopping…'); } catch (e) { toast((e as Error).message); } };
  return (
    <>
      <PageHeader title="Jobs" subtitle="One job runs at a time; the comparison of a new change set waits for it." />
      {job && mine && st ? (
        <Card title={JOB_NAMES[job.name] ?? job.name} icon="jobs"
          subtitle={`${when(job.started)} · ${dur(job.started, job.ended)}${queued ? ` · ${queued} queued` : ''}`}
          actions={<>{job.status === 'running' && <Button kind="outlined" icon="stop" onClick={() => void stop()}>Stop</Button>}<Status tone={st.tone} icon={st.icon}>{st.label}</Status></>}>
          <Steps steps={job.steps} />
          <Log lines={log} />
        </Card>
      ) : job?.status === 'running' ? (
        <Card><p className="body-medium">Another project's job is running ({JOB_NAMES[job.name] ?? job.name}).</p></Card>
      ) : <Empty icon="jobs" title="No job running">Start one from Overview (Build & verify), Changes (Apply) or AI.</Empty>}
      <Card title="History" icon="history" variant="outlined">
        {!history?.length ? <p className="body-medium muted">No jobs yet.</p> : (
          <table className="table">
            <thead><tr><th>Job</th><th>Started</th><th>Took</th><th>Status</th><th>Steps</th></tr></thead>
            <tbody>
              {history.map((h) => {
                const s = JOB_STATUS(h.status);
                const failed = h.steps.find((x) => x.status === 'failed');
                return (
                  <tr key={h.id}>
                    <td><b>{JOB_NAMES[h.name] ?? h.name}</b>{failed && <div className="body-small muted">{failed.title}{failed.note ? `: ${failed.note}` : ''}</div>}</td>
                    <td>{when(h.started)}</td><td>{dur(h.started, h.ended)}</td>
                    <td><Status tone={s.tone} icon={s.icon}>{s.label}</Status></td>
                    <td className="body-small">{h.steps.filter((x) => x.status === 'done' || x.status === 'warning').length}/{h.steps.length} done</td>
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
