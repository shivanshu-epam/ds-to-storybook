// Activity: the job running now (or the last one), step by step with its log and Stop, and why it failed when it did;
// then everything that happened in this project, newest first: jobs and the change sets that arrived from Figma.
import { Box, Loader, Text } from '@wix/design-system';
import { useEffect, useRef, useState } from 'react';

import { post, type JobRow, type JobSnapshot, type StepState, type SyncInfo } from '../api.ts';
import { href } from '../router.ts';
import { useApi, useApp } from '../store.tsx';
import { ago, Banner, Button, Card, CS_STATUS, dur, Empty, Icon, type IconName, JOB_NAMES, JOB_STATUS, plural, Status, Switch, type Tone, when } from '../ui.tsx';
import { runJob } from './run.tsx';

const STEP: Record<StepState['status'], { icon: IconName; label: string; tone: Tone }> = {
  waiting: { icon: 'radio_button_unchecked', label: 'Waiting', tone: 'neutral' }, running: { icon: 'hourglass', label: 'Running', tone: 'info' }, done: { icon: 'check_circle', label: 'Done', tone: 'success' },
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
          <span className={`step-icon ${STEP[s.status].tone}`} aria-label={STEP[s.status].label}>{s.status === 'running' ? <Loader size="tiny" /> : <Icon name={STEP[s.status].icon} size={20} />}</span>
          <span className="min0">
            <Text size="small" weight={s.status === 'running' ? 'bold' : 'normal'}>{s.title}</Text>
            {s.note && <Text size="tiny" secondary={s.status !== 'failed'} skin={s.status === 'failed' ? 'error' : 'standard'} tagName="p" className="step-note">{s.note}</Text>}
          </span>
          <span className={`dur-bar ${STEP[s.status].tone}`} aria-hidden="true"><span style={{ width: `${(100 * ms(s, now)) / longest}%` }} /></span>
          <Text size="tiny" secondary className="num">{s.status === 'skipped' ? '—' : dur(s.started, s.ended)}</Text>
        </li>
      ))}
    </ol>
  );
}

function Log({ lines, open }: { lines: string[]; open: boolean }) {
  const ref = useRef<HTMLPreElement>(null);
  const [follow, setFollow] = useState(true);
  useEffect(() => { if (follow && ref.current) ref.current.scrollTop = ref.current.scrollHeight; }, [lines, follow]);
  return (
    <details className="more" open={open}>
      <summary>Log · {plural(lines.length, 'line')}</summary>
      <div className="stack tight">
        <Switch selected={follow} onChange={setFollow} label="Follow the newest lines" />
        <pre className="log" ref={ref} tabIndex={0} aria-label="Job log">{lines.length ? lines.join('\n') : 'No output yet.'}</pre>
      </div>
    </details>
  );
}

/** What to do about a failed step, from the words of its reason. */
function advice(note: string | undefined): string {
  const n = note ?? '';
  if (/ENFILE|EMFILE|too many open files|file table/i.test(n)) return 'The computer ran out of open files. Close some apps (or restart ds-sync) and run it again.';
  if (/429|rate.?limit/i.test(n)) return 'Figma is limiting requests for this token. Use the plugin export instead (Settings → Source), or try again later.';
  if (/ENOSPC|no space/i.test(n)) return 'The disk is full. Free some space and run it again.';
  if (/ECONNREFUSED|fetch failed|ENOTFOUND|network/i.test(n)) return 'A server did not answer. Check the address and your connection, then run it again.';
  if (/npm|install/i.test(n)) return 'Installing packages failed. Check your connection; the log has the details.';
  return 'The log below has the details. Fix what it names, then run it again.';
}

function LiveJob({ id, job }: { id: string; job: JobSnapshot }) {
  const { log, toast, queued } = useApp();
  const st = JOB_STATUS(job.status);
  const failed = job.steps.find((s) => s.status === 'failed');
  const stop = async () => { try { await post('/api/stop'); toast('Stopping…'); } catch (e) { toast((e as Error).message); } };
  return (
    <Card title={JOB_NAMES[job.name] ?? job.name} icon="jobs"
      subtitle={`${job.status === 'running' ? 'Started' : 'Ran'} ${ago(job.started)} · ${dur(job.started, job.ended)} · ${job.steps.filter((x) => x.status === 'done' || x.status === 'warning').length} of ${job.steps.length} steps${queued ? ` · ${queued} queued` : ''}`}
      actions={<>{job.status === 'running' && <Button kind="tonal" icon="stop" onClick={() => void stop()}>Stop</Button>}<Status tone={st.tone} icon={st.icon}>{st.label}</Status></>}>
      <div className="stack">
        {failed && (
          <Banner tone="error" title={`${failed.title} failed`} action={<Button kind="tonal" icon="restart" onClick={() => void runJob(id, job.name, {}, toast)}>Run again</Button>}>
            {failed.note && <span className="mono-inline">{failed.note}</span>} {advice(failed.note)}
          </Banner>
        )}
        <Steps steps={job.steps} />
        <Log lines={log} open={job.status === 'running' || !!failed} />
      </div>
    </Card>
  );
}

const day = (t: number) => {
  const d = new Date(t); const today = new Date(); const y = new Date(Date.now() - 86400e3);
  return d.toDateString() === today.toDateString() ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
};

type Entry = { at: number; key: string } & ({ kind: 'job'; j: JobRow } | { kind: 'cs'; c: SyncInfo['changeSets'][number] });

function History({ id, jobs, sync }: { id: string; jobs: JobRow[]; sync: SyncInfo | undefined }) {
  const [all, setAll] = useState(false);
  const entries: Entry[] = [
    ...jobs.map((j) => ({ at: j.started, key: `j${j.id}`, kind: 'job' as const, j })),
    ...(sync?.changeSets ?? []).map((c) => ({ at: c.created, key: `c${c.id}`, kind: 'cs' as const, c })),
  ].sort((a, b) => b.at - a.at);
  const shown = all ? entries : entries.slice(0, 25);
  if (!entries.length) return <Empty icon="history" title="Nothing has happened yet">Jobs you run and changes that arrive from Figma are listed here.</Empty>;
  let last = '';
  return (
    <>
      <ol className="history">
        {shown.flatMap((e) => {
          const d = day(e.at);
          const head = d !== last ? [<li key={`d-${e.key}`} className="history-day"><Text size="tiny" weight="bold" secondary>{d}</Text></li>] : [];
          last = d;
          if (e.kind === 'job') {
            const s = JOB_STATUS(e.j.status);
            const failed = e.j.steps.find((x) => x.status === 'failed');
            return [...head, (
              <li key={e.key} className="history-row">
                <span className={`history-icon ${s.tone}`}><Icon name={s.icon} size={18} /></span>
                <div className="grow min0">
                  <Text size="small" weight="bold">{JOB_NAMES[e.j.name] ?? e.j.name}</Text>
                  {failed && <Text size="tiny" skin="error" tagName="p" className="clamp">{failed.title}{failed.note ? `: ${failed.note}` : ''}</Text>}
                </div>
                <span className="job-dots" aria-label={e.j.steps.map((x) => `${x.title}: ${STEP[x.status].label}`).join(', ')}>{e.j.steps.map((x, i) => <span key={i} className={STEP[x.status].tone} title={`${x.title}: ${STEP[x.status].label}${x.note ? ` (${x.note})` : ''}`} />)}</span>
                <Text size="tiny" secondary className="history-when" title={when(e.at)}>{new Date(e.at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })} · {dur(e.j.started, e.j.ended)}</Text>
              </li>
            )];
          }
          const c = e.c;
          const st = CS_STATUS[c.status];
          const pending = c.items.filter((i) => i.status === 'pending').length;
          return [...head, (
            <li key={e.key} className="history-row">
              <span className={`history-icon ${st.tone}`}><Icon name={c.source === 'plugin' ? 'plugin' : 'upload'} size={18} /></span>
              <div className="grow min0">
                <Text size="small" weight="bold"><a href={href(id, 'changes', c.id)}>Changes from {c.fileName}</a></Text>
                <Text size="tiny" secondary tagName="p">{plural(c.items.length, 'change')}{pending ? `, ${pending} waiting` : ''}{c.createdBy ? ` · sent by ${c.createdBy}` : ''}{c.note ? ` · ${c.note}` : ''}</Text>
              </div>
              <Status tone={st.tone} size="tiny">{st.label}</Status>
              <Text size="tiny" secondary className="history-when" title={when(e.at)}>{new Date(e.at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</Text>
            </li>
          )];
        })}
      </ol>
      {entries.length > shown.length && <Box marginTop="SP2"><Button kind="text" onClick={() => setAll(true)}>Show all {entries.length}</Button></Box>}
    </>
  );
}

export function ActivityScreen({ id }: { id: string }) {
  const { job, jobProject } = useApp();
  const { data: jobs } = useApi<JobRow[]>(`/api/projects/${id}/jobs`);
  const { data: sync } = useApi<SyncInfo>(`/api/projects/${id}/sync`);
  // The live job when it is this project's; otherwise this project's last job, so a failure stays visible here.
  const live = job && (jobProject === id || (job.status !== 'running' && jobs?.[0]?.id === job.id)) ? job : null;
  const lastFailed = !live && jobs?.[0]?.status === 'failed' ? jobs[0] : null;
  return (
    <div className="stack">
      {live ? <LiveJob id={id} job={live} />
        : lastFailed ? <LiveJob id={id} job={{ id: lastFailed.id, name: lastFailed.name, status: 'failed', started: lastFailed.started, ended: lastFailed.ended ?? undefined, steps: lastFailed.steps }} />
          : job?.status === 'running' ? <Banner tone="info">Another project's job is running ({JOB_NAMES[job.name] ?? job.name}). Jobs run one at a time; a job you start here waits for it.</Banner> : null}
      <Card title="History" icon="history" subtitle="Jobs and changes from Figma, newest first.">
        {jobs ? <History id={id} jobs={jobs} sync={sync} /> : <Loader size="small" />}
      </Card>
    </div>
  );
}
