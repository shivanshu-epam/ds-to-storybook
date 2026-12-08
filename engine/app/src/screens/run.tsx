// One button runs everything (generate → check & fix → story tests → visual check → quality, with Storybook started),
// and a small menu runs a single step for people who want just one.
import { useId, useState } from 'react';

import { Button, Icon, type IconName, on } from '../ui.tsx';
import { useApp } from '../store.tsx';
import { runJob } from './overview.tsx';

export const RUN_ALL_HELP = 'Generates the Storybook from Figma, checks every layer against Figma and fixes what differs, then runs the story tests, the visual check and the quality report. Storybook stays open.';

export const STEPS: { job: string; label: string; icon: IconName; help: string }[] = [
  { job: 'generate', label: 'Generate the Storybook', icon: 'code', help: 'Figma → code only, no checks' },
  { job: 'tests', label: 'Story tests', icon: 'fact_check', help: 'Render, interactions and accessibility, in every Figma mode' },
  { job: 'visual', label: 'Visual check', icon: 'compare', help: 'Every variant\'s pixels against Figma\'s render' },
  { job: 'quality', label: 'Recount quality', icon: 'quality', help: 'The gates from the last results' },
  { job: 'storybook', label: 'Start Storybook', icon: 'open_in_new', help: 'With its MCP server for agents' },
];

export function RunEverything({ id, disabled, label = 'Run everything' }: { id: string; disabled?: boolean; label?: string }) {
  const { toast } = useApp();
  return <Button icon="play" onClick={() => void runJob(id, 'check', {}, toast)} disabled={disabled} title={RUN_ALL_HELP}>{label}</Button>;
}

/** "Run one step": the single steps, out of the way. */
export function StepMenu({ id, disabled }: { id: string; disabled?: boolean }) {
  const { toast } = useApp();
  const [open, setOpen] = useState(false);
  const anchor = `steps-${useId().replace(/:/g, '')}`;
  return (
    <span className="menu-anchor">
      <md-text-button id={anchor} disabled={disabled || undefined} has-icon trailing-icon aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        Run one step
        <Icon name="expand_more" slot="icon" size={18} />
      </md-text-button>
      <md-menu anchor={anchor} open={open} positioning="popover" ref={on('closed', () => setOpen(false))}>
        {STEPS.map((s) => (
          <md-menu-item key={s.job} onClick={() => { setOpen(false); void runJob(id, s.job, {}, toast); }}>
            <Icon name={s.icon} slot="start" size={20} />
            <div slot="headline">{s.label}</div>
            <div slot="supporting-text">{s.help}</div>
          </md-menu-item>
        ))}
      </md-menu>
    </span>
  );
}
