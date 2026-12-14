// The five checks as one list a person can act on: for each, how far it is (a bar and a %), what is left in one
// sentence about this project, and the one button that closes it. Quality shows all five; Home shows those not at 100%
// ("To reach 100%"). The sentences come from the gates and the accuracy account, so they say who can fix what: you (a
// decision, a font), the fixer (the generated code), or Figma (the design's own colours).
import { Text } from '@wix/design-system';
import { useState } from 'react';

import type { FindingsInfo, Gate, ProjectState, QualityRow } from '../api.ts';
import { href } from '../router.ts';
import { useApi, useApp } from '../store.tsx';
import { Button, Dialog, GATE_NAMES, Icon, type IconName, plural, type Tone, when } from '../ui.tsx';
import { gatePct, gateTone, ratio } from '../viz.tsx';
import { confirmAiFix, runJob } from './run.tsx';
import { withAi } from './ai-setup.tsx';
import { groupsOf, plain } from './whats-left.tsx';

export interface CheckAction { label: string; icon: IconName; to?: string; run?: () => void; title?: string; disabled?: boolean }
export interface Check { id: string; name: string; pct: number | null; tone: Tone; done: boolean; optional?: boolean; left: string; act?: CheckAction }

const LAYER = new Set(['structure', 'layout', 'style', 'tokens', 'flexible']);
const n = (x: number) => x.toLocaleString();
const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

/** The checks of a project, with what is left and what closes it. */
export function useChecks(id: string, s: ProjectState | undefined, gates: Gate[], name?: string): { checks: Check[]; fonts: string[]; platform: string[]; fontHelp: boolean; setFontHelp: (v: boolean) => void } {
  const { toast, job, settings } = useApp();
  const { data: f } = useApi<FindingsInfo>(`/api/projects/${id}/findings`);
  const [fontHelp, setFontHelp] = useState(false);
  const running = job?.status === 'running';
  const all = f?.accuracy?.findings ?? [];
  // Variants with open differences the AI has not looked at yet (the verdicts hold only while their differences do).
  const unjudged = new Set(all.filter((x) => x.status === 'open').map((x) => `${x.component}|${x.nodeId ?? x.variant ?? ''}`).filter((k) => !f?.verdicts?.[k])).size;
  // Every AI button asks to connect Claude first when it is not ready (screens/ai-setup.tsx).
  const aiCheck: CheckAction = { label: 'Check with AI', icon: 'ai', run: () => void withAi(id, 'check the differences the scripts could not decide', () => void runJob(id, 'judge', {}, toast)), disabled: running, title: 'Claude compares each variant that differs: it accepts the small differences it judges right, and leaves the rest for you with its reason.' };
  const fonts = f?.fonts ?? [];
  // Text in a system font no Storybook may ship (Apple's SF Pro), which this computer does not have: not measured here,
  // so neither a match nor a difference. Each check says so, with the font, so its number reads right.
  const unmeasured = all.filter((x) => x.status === 'unmeasured');
  const platform = [...new Set(unmeasured.map((x) => x.font).filter((x): x is string => !!x))].sort();
  const notHere = (on: (dimension: string) => boolean, unit: string) => {
    const u = unmeasured.filter((x) => on(x.dimension));
    if (!u.length) return '';
    const fs = [...new Set(u.map((x) => x.font ?? 'a font'))];
    return ` ${plural(u.length, unit)} ${u.length === 1 ? 'is' : 'are'} not measured here: text in ${fs.join(', ')}, ${fs.length === 1 ? 'a system font' : 'system fonts'} no Storybook may ship, which this computer does not have. Not a difference in the code.`;
  };
  const whyNot: CheckAction = { label: 'Why not measured', icon: 'text_fields', run: () => setFontHelp(true) };
  const verdicts = Object.values(f?.verdicts ?? {});
  const site = !!s?.figma.export?.website;
  const decide = (label = 'Decide'): CheckAction => ({ label, icon: 'compare', to: href(id, 'quality', 'decide') });
  const details = (gid: string, label = 'See what is left'): CheckAction => ({ label, icon: 'checklist', to: href(id, 'quality', gid) });
  const run = (job: string, label: string, icon: IconName = 'play', title?: string): CheckAction => ({ label, icon, run: () => void runJob(id, job, {}, toast), disabled: running, ...(title ? { title } : {}) });

  const checks = gates.map((g): Check => {
    const r = ratio(g.value);
    const pct = gatePct(g.value, g.status);
    const base = { id: g.id, name: GATE_NAMES[g.id] ?? g.title, pct, tone: gateTone(g.status, g.id), done: g.status === 'pass' && (pct === null || pct === 100) };
    const missing = r ? r.of - r.n : 0;
    switch (g.id) {
      case 'complete': {
        if (base.done) return { ...base, left: 'Every component, with all its properties and variants, is in Storybook and documented.' };
        const top = groupsOf(g).groups[0];
        return { ...base, left: `${plural(missing, 'component')} miss${missing === 1 ? 'es' : ''} something${top ? `. Most often: ${lower(plain('complete', top.kind).title)}` : ''}.`, act: details('complete', 'See what is missing') };
      }
      case 'works': {
        if (g.status === 'not run') return { ...base, left: 'Not run yet: each story renders, runs its interactions and is checked for accessibility.', act: run('tests', 'Run the tests') };
        if (base.done) return { ...base, left: 'Every story renders, its interactions run, and it passes the accessibility checks.' };
        const top = groupsOf(g).groups[0];
        const palette = all.filter((x) => x.status === 'explained' && x.class === 'design').length;
        return {
          ...base,
          left: `${plural(missing, 'story test')} fail${missing === 1 ? 's' : ''}${top ? `. Most often: ${lower(plain('works', top.kind).title)}` : ''}.${palette ? ` ${plural(palette, 'colour pair')} in Figma's own palette fail${palette === 1 ? 's' : ''} contrast: only the design can fix ${palette === 1 ? 'it' : 'them'}.` : ''}`,
          act: details('works', 'See the failures'),
        };
      }
      case 'looks': {
        if (g.status === 'not run') return { ...base, left: g.value === 'out of date' ? 'Out of date: the design changed since the last visual check.' : 'Not run yet: each variant is compared with its design, pixel for pixel.', act: run('visual', 'Run the visual check') };
        if (base.done) return { ...base, left: 'Every variant looks like its design, or the difference is explained or accepted.' };
        const yes = verdicts.filter((v) => v.verdict === 'accept').length;
        return { ...base, left: `${plural(missing, 'variant')} look${missing === 1 ? 's' : ''} different. Accept what looks right, or ${site ? 'have the code fixed' : 'fix the design in Figma'}.${yes ? ` The AI suggests accepting ${n(yes)}.` : ''}${notHere((d) => d === 'visual', 'variant picture')}`, act: unjudged ? aiCheck : { label: 'Compare', icon: 'compare', to: href(id, 'quality', 'visual') } };
      }
      case 'sourced': {
        const drafts = s?.proposals.filter((p) => p.usage).length ?? 0;
        const left = r ? `${n(r.n)} of ${n(r.of)} components have usage guidance a person reviewed.` : 'Usage guidance: when (and when not) to use each component.';
        if (drafts) return { ...base, optional: true, tone: 'warning', left: `${left} ${plural(drafts, 'draft')} wait${drafts === 1 ? 's' : ''} for you.`, act: { label: 'Review the drafts', icon: 'description', to: href(id, 'components') } };
        if (base.done) return { ...base, optional: true, left };
        return {
          ...base, optional: true, tone: 'neutral', left: `${left} Optional: Claude drafts it from the design's own words, and you accept each.`,
          act: { label: 'Draft with AI', icon: 'ai', run: () => void withAi(id, 'draft usage guidance from your design', () => void runJob(id, 'usage', { budget: settings?.aiBudgetCall ?? 0.5 }, toast)), disabled: running || !s?.generated, title: `Up to $${(settings?.aiBudgetCall ?? 0.5).toFixed(2)} per component (Settings)` },
        };
      }
      case 'accurate': {
        if (g.status === 'not run') return { ...base, left: 'Not checked yet: Rebuild & check measures every layer against the design.' };
        const layerNotHere = notHere((d) => LAYER.has(d), 'layer value');
        if (base.done) return { ...base, left: `Every measured layer value (size, spacing, colour, type) matches the design, or is fixed, explained or accepted.${layerNotHere}`, ...(layerNotHere ? { act: whyNot } : {}) };
        const open = all.filter((x) => x.status === 'open' && LAYER.has(x.dimension));
        const setup = open.filter((x) => x.class === 'setup').length;
        const yours = open.filter((x) => x.class === 'needs-decision').length;
        const fixer = open.filter((x) => x.class === 'generator').length;
        // One count in one sentence: the open differences, split by who acts on them (the % above counts layer values,
        // which the open differences do not map one to one, so the sentence never puts the two side by side).
        const parts = [yours ? `${n(yours)} for you to decide` : '', fixer ? `${n(fixer)} in the generated code, for ds-sync` : '', setup ? `${n(setup)} waiting for ${fonts.length === 1 ? `the font ${fonts[0]}` : 'fonts'} to load` : ''].filter(Boolean);
        const total = open.length || missing;
        const lead = !open.length ? `${plural(total, 'layer value')} differ${total === 1 ? 's' : ''} from the design.`
          : parts.length === 1 && fixer === total ? `${plural(total, 'difference')} left, all in the generated code: nothing to change in Figma.`
          : parts.length === 1 && yours === total ? `${plural(total, 'difference')} left, for you to decide.`
          : `${plural(total, 'difference')} left${parts.length ? `: ${parts.join(', ')}` : ''}.`;
        const act: CheckAction = setup ? { label: 'Load the fonts', icon: 'text_fields', run: () => setFontHelp(true) }
          : yours ? (unjudged ? aiCheck : decide())
          : fixer ? { label: 'Fix with AI', icon: 'ai', run: () => void withAi(id, 'fix what the generated code gets wrong', () => confirmAiFix(id, name, fixer)), disabled: running, title: 'You see what it does and its cost cap first. A fix is kept only if the next measurement confirms it.' }
          : details('accurate');
        return { ...base, left: `${lead}${layerNotHere}`, act };
      }
      default:
        return { ...base, left: g.value };
    }
  });
  return { checks, fonts, platform, fontHelp, setFontHelp };
}

/** The scores before the last change: the latest earlier check whose numbers differ, so "since" names when they moved. */
export function previousScores(history: QualityRow[] | undefined): { at: number; gates: Gate[] } | undefined {
  const [now, ...before] = [...(history ?? [])].sort((a, b) => b.at - a.at);
  if (!now) return undefined;
  const key = (gs: Gate[]) => gs.map((g) => `${g.id}=${g.status}:${g.value}`).join('|');
  const prev = before.find((h) => key(h.gates) !== key(now.gates));
  return prev ? { at: prev.at, gates: prev.gates } : undefined;
}

/** One check: its name and bar, the sentence, and its button. */
export function CheckLine({ c, compact, was }: { c: Check; compact?: boolean; was?: { pct: number | null; at: number } }) {
  const pct = c.pct ?? 0;
  // How far it moved since the scores last changed (Quality's history), when it did.
  const moved = was && was.pct !== null && c.pct !== null ? c.pct - was.pct : 0;
  const tone = c.done ? 'success' : c.tone;
  return (
    <li className={`chk ${tone}${c.done ? ' done' : ''}${compact ? ' compact' : ''}`}>
      <span className="chk-mark"><Icon name={c.done ? 'check_circle' : c.pct === null ? 'schedule' : 'radio_button_unchecked'} size={20} /></span>
      <span className="chk-body">
        <span className="chk-top">
          <Text size="small" weight="bold">{c.name}{c.optional ? <span className="muted"> · optional</span> : null}</Text>
          <span className="chk-bar" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>
          <span className="chk-pct num">{c.pct === null ? '—' : `${c.pct}%`}</span>
          {moved !== 0 && was && <span className={`trend chk-trend ${moved > 0 ? 'up' : 'down'}`} title={`${was.pct}% on ${when(was.at)}`}><Icon name={moved > 0 ? 'arrow_upward' : 'arrow_downward'} size={12} />{Math.abs(moved)}</span>}
        </span>
        <Text size="small" secondary tagName="p">{c.left}</Text>
      </span>
      <span className="chk-act">
        {c.act && (c.act.to ? <Button kind="outline" icon={c.act.icon} href={c.act.to} title={c.act.title}>{c.act.label}</Button>
          : <Button kind="outline" icon={c.act.icon} onClick={c.act.run} disabled={c.act.disabled} title={c.act.title}>{c.act.label}</Button>)}
      </span>
    </li>
  );
}

/** How to load a font the design uses (the layer check sets its text aside until then). */
export function FontHelp({ open, onClose, fonts, platform = [] }: { open: boolean; onClose: () => void; fonts: string[]; platform?: string[] }) {
  // A system font (Apple's SF Pro) cannot be loaded into a Storybook: say what it means, and how to measure it anyway.
  const loadable = fonts.filter((f) => !platform.includes(f));
  if (platform.length && !loadable.length) {
    return (
      <Dialog open={open} onClose={onClose} headline="Why some text is not measured">
        <Text tagName="p">{`${platform.join(', ')} ${platform.length === 1 ? 'is a system font' : 'are system fonts'} (Apple's SF Pro comes with Apple devices). No Storybook may ship ${platform.length === 1 ? 'it' : 'them'}, so the generated code names ${platform.length === 1 ? 'it' : 'them'}, then the system's own font: on Apple devices your components draw as designed.`}</Text>
        <Text tagName="p">This computer's browser does not have {platform.length === 1 ? 'it' : 'them'}, so text in {platform.length === 1 ? 'it' : 'them'} is drawn in a stand-in whose letters are a little wider or narrower. The sizes and pictures that this alone explains are not counted as differences, nor as matching: they are listed as <b>Not measured here</b>. Anything else in the same components is still measured.</Text>
        <Text tagName="p">To measure {platform.length === 1 ? 'it' : 'them'} too, install {platform.join(', ')} on this computer (Apple publishes SF Pro for designers at developer.apple.com/fonts), then run <b>Rebuild &amp; check</b>. Do not put {platform.length === 1 ? 'its' : 'their'} files in the project: they would ship with the Storybook.</Text>
      </Dialog>
    );
  }
  return (
    <Dialog open={open} onClose={onClose} headline="Load a font the design uses">
      <Text tagName="p">{loadable.length ? `This browser doesn't have ${loadable.join(', ')}, so text in ${loadable.length === 1 ? 'it' : 'them'} is not measured yet.` : 'Every font the design uses is loaded.'}{platform.length ? ` (${platform.join(', ')}: a system font no Storybook may ship; install it on this computer to measure its text.)` : ''}</Text>
      <Text tagName="p">Fonts published on npm (Google Fonts and most open fonts, through Fontsource) are added by the next <b>Rebuild &amp; check</b> on their own.</Text>
      <Text tagName="p">For any other font, put its files (.woff2, .woff, .ttf or .otf) in the project folder and name them in <code>ds-sync.config.json</code>:</Text>
      <pre className="code-block">{`"generate": {\n  "fonts": {\n    "${loadable[0] ?? 'IBM Plex Sans'}": { "files": ["fonts/*.woff2"] }\n  }\n}`}</pre>
      <Text tagName="p">Then run <b>Rebuild &amp; check</b>.</Text>
    </Dialog>
  );
}
