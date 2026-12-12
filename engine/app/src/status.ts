// One answer to "where does this project stand, and what should I do next?", used by the project header, the project
// switcher, Projects and Overview, so they never disagree.
import type { JobSnapshot, ProjectSummary } from './api.ts';
import type { IconName } from './icons.ts';
import { href } from './router.ts';
import { gatePct } from './viz.tsx';

export type NextKind = 'setup' | 'working' | 'review' | 'apply' | 'failed' | 'build' | 'improve' | 'storybook';
export interface NextStep { kind: NextKind; icon: IconName; title: string; text: string; action?: { label: string; href?: string; run?: 'check' | 'storybook' } }

/** The share of layers that match Figma (fixed or explained count), as the one quality number. */
export function layerMatch(p: ProjectSummary): number | null {
  const g = p.gates.find((x) => x.id === 'accurate');
  return g ? gatePct(g.value, g.status) : null;
}

export function sourceOf(p: ProjectSummary): { label: string; icon: IconName } {
  return p.website ? { label: 'Website', icon: 'language' } : p.screen ? { label: 'Figma screen', icon: 'web' } : { label: 'Figma', icon: 'figma_file' };
}

export function nextStep(p: ProjectSummary, job: JobSnapshot | null, jobProject: string | null, storybook?: string | null): NextStep {
  const running = job?.status === 'running' && jobProject === p.id;
  if (p.status === 'not-set-up') {
    return { kind: 'setup', icon: 'link', title: 'Connect a source', text: 'Tell ds-sync where the components come from: a Figma design system, a Figma screen or a website.', action: { label: 'Connect', href: href(p.id, 'settings') } };
  }
  if (running || p.status === 'working') {
    return { kind: 'working', icon: 'hourglass', title: 'Working on it', text: 'A job is running for this project. You can keep working; this page updates when it ends.', action: { label: 'Watch it', href: href(p.id, 'activity') } };
  }
  if (p.failedJob) {
    return { kind: 'failed', icon: 'error', title: 'The last run failed', text: 'See what went wrong and run it again.', action: { label: 'See why', href: href(p.id, 'activity') } };
  }
  if (p.pending) {
    return { kind: 'review', icon: 'pending', title: `${p.pending.toLocaleString()} change${p.pending === 1 ? '' : 's'} from Figma to review`, text: 'Approve what should reach the code, reject what should not. Nothing changes until you apply.', action: { label: 'Review', href: href(p.id, 'changes', p.changeSet?.id) } };
  }
  if (p.changeSet?.status === 'open' && p.changeSet.approved) {
    return { kind: 'apply', icon: 'rocket', title: 'Approved changes are ready to apply', text: 'Applying regenerates the Storybook with them and checks it again.', action: { label: 'Open the review', href: href(p.id, 'changes', p.changeSet.id) } };
  }
  if (!p.components) {
    return { kind: 'build', icon: 'play', title: 'Build the Storybook', text: 'Generates the components and their stories, checks every layer against the source and fixes what differs, then tests them.', action: { label: 'Run everything', run: 'check' } };
  }
  const open = p.gates.filter((g) => g.status !== 'pass' && g.status !== 'not run');
  if (open.length) {
    const m = layerMatch(p);
    return { kind: 'improve', icon: 'quality', title: m !== null ? `${m}% of layers match Figma` : 'Some checks have open items', text: `${open.length} of ${p.gates.length} checks have items to look at. Quality lists them, most important first.`, action: { label: 'See what is open', href: href(p.id, 'quality') } };
  }
  return { kind: 'storybook', icon: 'check_circle', title: 'Everything checks out', text: 'The Storybook matches its source. Open it, or connect your coding agents to it (Integrations).', action: storybook ? { label: 'Open Storybook', href: storybook } : { label: 'Start Storybook', run: 'storybook' } };
}
