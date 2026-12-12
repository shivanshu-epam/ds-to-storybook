// Running jobs: Run everything (in the project header) and the single steps (its More menu).
import { post } from '../api.ts';
import { go, href } from '../router.ts';
import { type IconName, JOB_NAMES } from '../ui.tsx';

export const RUN_ALL_HELP = 'Generates the Storybook from the source, checks every layer against it and fixes what differs, then runs the story tests, the visual check and the quality report. Storybook stays open.';

export const STEPS: { job: string; label: string; icon: IconName; help: string }[] = [
  { job: 'generate', label: 'Generate only', icon: 'code', help: 'Source → code, no checks' },
  { job: 'tests', label: 'Story tests', icon: 'fact_check', help: 'Render, interactions and accessibility' },
  { job: 'visual', label: 'Visual check', icon: 'compare', help: 'Every variant\'s pixels against Figma' },
  { job: 'quality', label: 'Recount quality', icon: 'quality', help: 'From the last results' },
  { job: 'storybook', label: 'Start Storybook', icon: 'open_in_new', help: 'With its MCP server for agents' },
];

export async function runJob(id: string, job: string, options: Record<string, unknown>, toast: (t: string, a?: { label: string; run: () => void }) => void) {
  try {
    await post(`/api/projects/${id}/run`, { job, options });
    toast(`${JOB_NAMES[job] ?? job}: started.`, { label: 'Watch', run: () => go(href(id, 'activity')) });
    return true;
  } catch (e) { toast((e as Error).message); return false; }
}
