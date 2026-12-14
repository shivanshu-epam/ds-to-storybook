// What is left in one check, in a designer's words: each kind of problem once, how many components have it, who fixes
// it (Figma, you, or ds-sync) and what to do. It reads the check's groups (quality.json counts everything left by kind);
// results written before groups existed are read from the check's first open items instead, and say so.
import { Text } from '@wix/design-system';

import type { Gate, GateGroup } from '../api.ts';
import { Button, GATE_NAMES, plural, Status, type Tone } from '../ui.tsx';
import type { Check } from './checks.tsx';

export type Who = 'figma' | 'you' | 'ds-sync' | 'setup' | 'nobody';
export interface Plain { title: string; who: Who; todo: string }

export const WHO: Record<Who, { label: string; tone: Tone }> = {
  figma: { label: 'Fix in Figma', tone: 'warning' },
  you: { label: 'For you to decide', tone: 'primary' },
  'ds-sync': { label: 'ds-sync fixes it', tone: 'neutral' },
  setup: { label: 'Set up once', tone: 'info' },
  nobody: { label: 'Nothing to do', tone: 'success' },
};

/** What each check is, in one sentence a designer reads. */
const INTRO: Record<string, string> = {
  complete: 'Coverage asks whether everything in your Figma library is in Storybook: every component, property and variant, each with a docs page that says what it is.',
  works: 'Story tests open every component in a real browser, click through it, and check it can be used with a keyboard and a screen reader.',
  looks: 'Visual match puts a picture of each variant from Figma next to the same variant in Storybook, and compares them pixel by pixel.',
  sourced: 'Usage docs say when (and when not) to use each component. Optional: AI drafts them from your design, and you accept each.',
  accurate: 'Layer match measures every layer of every variant in Storybook (size, spacing, colour, type) and compares it with the same layer in Figma.',
};

const AXE: Record<string, string> = {
  'color-contrast': 'Text does not stand out enough from its background',
  'button-name': 'A button has no name a screen reader can say',
  'link-name': 'A link has no name a screen reader can say',
  'image-alt': 'An image has no text alternative',
  label: 'A form field has no label',
  'label-content-name-mismatch': 'What a screen reader says differs from the visible label',
  'label-title-only': 'A field is named only by its tooltip',
  'aria-command-name': 'A clickable element has no name a screen reader can say',
  'aria-toggle-field-name': 'A switch or checkbox has no name a screen reader can say',
  'aria-tab-name': 'A tab has no name a screen reader can say',
  'aria-required-children': 'A list or menu is missing the items it needs',
  'nested-interactive': 'A clickable element sits inside another clickable element',
  'scrollable-region-focusable': 'A scrolling area cannot be reached with the keyboard',
};

const PROPERTY: Record<string, string> = {
  width: 'Width', height: 'Height', x: 'Position', y: 'Position', present: 'A layer is missing', display: 'A layer is hidden or shown wrongly',
  'background-color': 'Fill colour', color: 'Text colour', stroke: 'Border colour', 'content-width': 'Width when the text gets longer',
  'padding-top': 'Padding', 'padding-right': 'Padding', 'padding-bottom': 'Padding', 'padding-left': 'Padding', gap: 'Spacing between items',
  'font-size': 'Font size', 'font-weight': 'Font weight', 'line-height': 'Line height', 'letter-spacing': 'Letter spacing', 'font-family': 'Font',
  'border-radius': 'Corner radius', opacity: 'Opacity',
};

/** A kind of open item, in plain words: what it is, who fixes it, and what to do. */
export function plain(check: string, kind: string): Plain {
  if (check === 'complete') {
    if (kind === 'description') return { title: 'No description', who: 'figma', todo: 'Add a description to the component set in Figma (select it, then Description in the right panel) and send the change again. It becomes the first lines of its docs page.' };
    if (kind === 'section:usage') return { title: 'No “when to use” guidance', who: 'you', todo: 'Write it, or let AI draft it from your design (Usage docs), then accept it.' };
    if (kind === 'section:variants') return { title: 'Its docs page does not show the variants', who: 'ds-sync', todo: 'ds-sync writes the docs pages: nothing to change in Figma.' };
    if (kind === 'section:api') return { title: 'Its docs page has no table of properties', who: 'ds-sync', todo: 'ds-sync writes the docs pages: nothing to change in Figma.' };
    if (kind.startsWith('section:')) return { title: `Its docs page has no “${kind.slice(8)}” section`, who: 'ds-sync', todo: 'ds-sync writes the docs pages: nothing to change in Figma.' };
    if (kind === 'variants') return { title: 'Some designed variants are in no story', who: 'ds-sync', todo: 'ds-sync writes the stories: nothing to change in Figma.' };
    if (kind === 'value') return { title: 'Some property values are in no story', who: 'ds-sync', todo: 'ds-sync writes the stories: nothing to change in Figma.' };
    return { title: 'A Figma property has no matching option in code', who: 'ds-sync', todo: 'ds-sync writes the code: nothing to change in Figma.' };
  }
  if (check === 'works') {
    if (kind === 'axe:color-contrast') return { title: AXE['color-contrast']!, who: 'figma', todo: 'Mostly the design\'s own colours, which ds-sync copies as they are: in Figma, give text at least 4.5:1 contrast with its background (3:1 for large text).' };
    if (kind.startsWith('axe:')) return { title: AXE[kind.slice(4)] ?? `An accessibility check fails (${kind.slice(4).replace(/-/g, ' ')})`, who: 'ds-sync', todo: 'This is in the generated code, not the design: ds-sync fixes it.' };
    return { title: 'A story does not open, or clicking through it fails', who: 'ds-sync', todo: 'This is in the generated code, not the design: ds-sync fixes it.' };
  }
  if (check === 'looks') {
    if (kind === 'colour') return { title: 'A colour looks different', who: 'you', todo: 'Compare the two pictures: accept it if Storybook is right, or fix the design in Figma if Figma is.' };
    if (kind === 'size') return { title: 'Its size is different', who: 'you', todo: 'Compare the two pictures: accept it if Storybook is right, or fix the design in Figma if Figma is.' };
    if (kind === 'error') return { title: 'Could not be compared', who: 'ds-sync', todo: 'The variant did not open in Storybook, so there is nothing to compare yet.' };
    if (kind === 'anti-aliasing' || kind === 'offset') return { title: 'Only the edges are drawn differently', who: 'nobody', todo: 'Figma and the browser smooth edges differently; it is not a difference in the design.' };
    return { title: 'Something looks different (text, an icon or a shape)', who: 'you', todo: 'Compare the two pictures: accept it if Storybook is right, or fix the design in Figma if Figma is.' };
  }
  if (check === 'accurate') {
    const [cls = 'generator', dim = '', prop = ''] = kind.split(':');
    const what = dim === 'tokens' ? `${PROPERTY[prop] ?? prop} does not use the design's variable` : dim === 'flexible' ? 'Does not grow like the design when its text gets longer' : dim === 'structure' ? (PROPERTY[prop] ?? 'A layer differs') : `${PROPERTY[prop] ?? prop.replace(/-/g, ' ')} is different`;
    if (cls === 'needs-decision') return { title: what, who: 'you', todo: 'Look at both: accept it if Storybook is right, or fix the design in Figma if Figma is.' };
    if (cls === 'design') return { title: what, who: 'figma', todo: 'The design contradicts itself here (for example a size that its own layout cannot reach): fix it in Figma.' };
    if (cls === 'setup') return { title: `${what} (a font is not loaded)`, who: 'setup', todo: 'The browser does not have a font the design uses, so its text cannot be measured yet. Load the font, then check again.' };
    if (cls === 'renderer') return { title: what, who: 'nobody', todo: 'Figma and the browser draw this differently; it is not a difference in the design.' };
    return { title: what, who: 'ds-sync', todo: 'The generated code gets this wrong, not the design. Fix with AI tries it now; otherwise ds-sync fixes it.' };
  }
  return { title: kind, who: 'you', todo: '' };
}

/** A check's groups; for results from before groups, read from its first open items (the second value says so). */
export function groupsOf(g: Gate): { groups: GateGroup[]; partial: boolean } {
  if (g.groups) return { groups: g.groups, partial: false };
  const by = new Map<string, { count: number; components: Set<string>; example?: string }>();
  for (const o of g.open ?? []) {
    const parsed = parseOpen(g.id, o);
    if (!parsed) continue;
    const x = by.get(parsed.kind) ?? { count: 0, components: new Set<string>(), example: parsed.example };
    x.count++; x.components.add(parsed.component); by.set(parsed.kind, x);
  }
  const groups = [...by].map(([kind, x]) => ({ kind, count: x.count, componentCount: x.components.size, components: [...x.components].sort(), ...(x.example ? { example: x.example } : {}) })).sort((a, b) => b.count - a.count);
  return { groups, partial: true };
}

function parseOpen(check: string, o: string): { kind: string; component: string; example?: string } | undefined {
  if (check === 'complete') {
    const m = /^([^:›]+?): (.+)$/.exec(o);
    if (!m) return undefined;
    const msg = m[2]!;
    const section = /no "([\w-]+)" section/.exec(msg)?.[1];
    const kind = section ? `section:${section}` : /^No description/.test(msg) ? 'description' : /variants are not rendered/.test(msg) ? 'variants' : /^Value "/.test(msg) ? 'value' : 'property';
    return { kind, component: m[1]!.trim() };
  }
  if (check === 'works') {
    const m = /^(.+?) › .+?: (.+)$/.exec(o);
    if (!m) return undefined;
    const rule = /^axe: ([\w-]+)$/.exec(m[2]!)?.[1];
    return { kind: rule ? `axe:${rule}` : 'error', component: m[1]!, ...(rule ? {} : { example: m[2]! }) };
  }
  if (check === 'looks') {
    const m = /^(.+?) › .+?: (?:[\d.]+% different, ([\w-]+(?: [\w-]+)*?)(?: \((.+)\))?|(.+))$/.exec(o);
    if (!m) return undefined;
    if (m[4]) return { kind: 'error', component: m[1]!, example: m[4] };
    return { kind: m[2] === 'cause not found' ? 'unknown' : m[2]!, component: m[1]!, ...(m[3] ? { example: m[3] } : {}) };
  }
  if (check === 'accurate') {
    const m = /^([^›(:]+?)(?: › [^:]*?)?(?: \([^)]*\))?: ([\w-]+), (Figma .+)$/.exec(o);
    if (!m) return undefined;
    return { kind: `generator:${/^(width|height|x|y)$/.test(m[2]!) ? 'layout' : 'style'}:${m[2]}`, component: m[1]!.trim(), example: m[3] };
  }
  return undefined;
}

/** One kind of problem: how many components, what it is, who fixes it and what to do, and which components. */
function LeftGroup({ check, g }: { check: string; g: GateGroup }) {
  const p = plain(check, g.kind);
  const unit = check === 'works' ? 'story test' : check === 'looks' ? 'variant' : check === 'accurate' ? 'layer value' : 'gap';
  return (
    <li className={`left-group who-${p.who}`}>
      <div className="left-head">
        <span className="left-count num">{g.componentCount.toLocaleString()}</span>
        <span className="grow min0">
          <Text weight="bold" tagName="p">{p.title}</Text>
          <Text size="small" secondary tagName="p">{plural(g.componentCount, 'component')}{g.count !== g.componentCount ? ` · ${plural(g.count, unit)}` : ''}{g.example && check !== 'works' ? ` · for example ${g.example}` : ''}</Text>
        </span>
        <Status tone={WHO[p.who].tone} size="tiny">{WHO[p.who].label}</Status>
      </div>
      {p.todo && <Text size="small" tagName="p" className="left-todo">{p.todo}</Text>}
      <details className="left-names">
        <summary><Text size="small" skin="primary">Which components</Text></summary>
        <ul className="name-chips">
          {g.components.map((c) => <li key={c}>{c}</li>)}
          {g.componentCount > g.components.length && <li className="muted">and {(g.componentCount - g.components.length).toLocaleString()} more</li>}
        </ul>
      </details>
    </li>
  );
}

/** What is left in one check: who has what to do, then each kind of problem. */
export function WhatsLeft({ gate, check }: { gate: Gate; check?: Check }) {
  const { groups, partial } = groupsOf(gate);
  const shown = groups.filter((g) => plain(gate.id, g.kind).who !== 'nobody');
  const byWho = new Map<Who, number>();
  for (const g of shown) { const w = plain(gate.id, g.kind).who; byWho.set(w, (byWho.get(w) ?? 0) + g.componentCount); }
  // The check's own button, unless it is the one that opened this panel.
  const act = check?.act && !(check.act.to && check.act.to.endsWith(`/quality/${gate.id}`)) ? check.act : undefined;
  return (
    <div className="stack">
      <Text size="small" secondary tagName="p">{INTRO[gate.id] ?? ''}</Text>
      {check && <Text tagName="p">{check.left}</Text>}
      {shown.length > 0 && (
        <div className="row wrap">
          {(['figma', 'you', 'setup', 'ds-sync'] as Who[]).filter((w) => byWho.has(w)).map((w) => <Status key={w} tone={WHO[w].tone}>{WHO[w].label}: {plural(byWho.get(w)!, 'component')}</Status>)}
        </div>
      )}
      {act && (
        <div className="row">
          {act.to ? <Button icon={act.icon} href={act.to} title={act.title}>{act.label}</Button> : <Button icon={act.icon} onClick={act.run} disabled={act.disabled} title={act.title}>{act.label}</Button>}
        </div>
      )}
      {shown.length ? <ul className="left-list">{shown.map((g) => <LeftGroup key={g.kind} check={gate.id} g={g} />)}</ul>
        : gate.status === 'not run' ? <Text size="small" secondary>Not checked yet.</Text>
        : <Text size="small" secondary>{gate.id === 'sourced' ? 'Nothing listed here: use the button above.' : `Nothing left in ${GATE_NAMES[gate.id] ?? gate.title}.`}</Text>}
      {partial && shown.length > 0 && <Text size="small" secondary tagName="p">These are counted from the first items of the last check only. The next Rebuild &amp; check counts every one.</Text>}
    </div>
  );
}
