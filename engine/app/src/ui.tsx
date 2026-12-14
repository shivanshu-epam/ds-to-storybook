// Shared pieces on the Wix Design System: buttons, fields, cards, dialogs, menus, badges, empty states and the toast,
// with the small props the screens use. Icons stay our own SVG set (icons.ts), sized like Wix's.
import {
  Badge, Box, Button as WixButton, Card as WixCard, Checkbox as WixCheckbox, CustomModalLayout, Dropdown, EmptyState, FloatingNotification,
  FormField, Heading, IconButton as WixIconButton, InfoIcon, Input, InputArea, Loader, Modal, PopoverMenu, RadioGroup, SectionHelper,
  SegmentedToggle, Tabs as WixTabs, Text, TextButton, ToggleSwitch, Tooltip,
} from '@wix/design-system';
import { Component, Fragment, type ReactNode, useEffect, useRef } from 'react';

import { iconPath, type IconName } from './icons.ts';
import type { ChangeSetStatus, ItemStatus, ProjectStatus } from './api.ts';
import { useApp } from './store.tsx';

export type { IconName };

export function Icon({ name, size = 24, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true" focusable="false">
      <path d={iconPath(name)} />
    </svg>
  );
}

type Kind = 'filled' | 'tonal' | 'outlined' | 'text' | 'dark' | 'outline';

/** filled (or dark) = the one main action, black as in Wix's dashboard; tonal/outlined/outline = secondary, a black
 *  outline; danger = red (Stop, Remove); text = a quiet link-like action, in blue. */
export function Button({ kind = 'filled', icon, children, onClick, href, disabled, title, target, className, trailing, danger, size = 'small', fullWidth }: {
  kind?: Kind; icon?: IconName; children: ReactNode; onClick?: () => void; href?: string; disabled?: boolean; title?: string; target?: string;
  className?: string; trailing?: boolean; danger?: boolean; size?: 'tiny' | 'small' | 'medium' | 'large'; fullWidth?: boolean;
}) {
  const ic = icon ? <Icon name={icon} size={size === 'tiny' ? 16 : 18} /> : undefined;
  const link = href ? { as: 'a' as const, href, target, rel: target === '_blank' ? 'noreferrer' : undefined } : {};
  const body = kind === 'text'
    ? <TextButton {...(link as object)} size={size === 'large' ? 'medium' : size === 'tiny' ? 'tiny' : 'small'} skin={danger ? 'destructive' : 'standard'} prefixIcon={trailing ? undefined : ic} suffixIcon={trailing ? ic : undefined} onClick={disabled ? undefined : onClick} disabled={disabled} className={className}>{children}</TextButton>
    : <WixButton {...(link as object)} size={size} priority={kind === 'filled' || kind === 'dark' ? 'primary' : 'secondary'} skin={danger ? 'destructive' : 'dark'} prefixIcon={trailing ? undefined : ic} suffixIcon={trailing ? ic : undefined} onClick={disabled ? undefined : onClick} disabled={disabled} className={className} fullWidth={fullWidth}>{children}</WixButton>;
  return title ? <Tooltip content={title} size="small" inline>{body}</Tooltip> : body;
}

export function IconButton({ icon, label, onClick, href, disabled, target, size = 'small', priority = 'tertiary', skin }: {
  icon: IconName; label: string; onClick?: () => void; href?: string; disabled?: boolean; target?: string; size?: 'tiny' | 'small' | 'medium'; priority?: 'primary' | 'secondary' | 'tertiary';
  /** A secondary icon button is a black outline, like the other secondary buttons. */ skin?: 'standard' | 'dark';
}) {
  const link = href ? { as: 'a' as const, href, target } : {};
  return (
    <Tooltip content={label} size="small" inline>
      <WixIconButton {...(link as object)} size={size} priority={priority} skin={skin ?? (priority === 'secondary' ? 'dark' : 'standard')} ariaLabel={label} onClick={disabled ? undefined : onClick} disabled={disabled}>
        <Icon name={icon} size={size === 'medium' ? 24 : 18} />
      </WixIconButton>
    </Tooltip>
  );
}

export function TextField({ label, value, onValue, type = 'text', supporting, error, required, disabled, placeholder, className, autoFocus, onEnter, rows, icon, maxLength, info, end, optional }: {
  label?: string; value: string; onValue: (v: string) => void; type?: string; supporting?: ReactNode; error?: string; required?: boolean; disabled?: boolean;
  placeholder?: string; className?: string; autoFocus?: boolean; onEnter?: () => void; rows?: number; icon?: IconName; maxLength?: number; info?: string;
  /** Inside the field, at its end (a Choose… button). */ end?: ReactNode; optional?: boolean;
}) {
  return (
    <div className={`field ${className ?? ''}`}>
      <FormField label={label} required={required} status={error ? 'error' : undefined} statusMessage={error} infoContent={info} suffix={optional ? <Text size="small" secondary>Optional</Text> : undefined}>
        {rows ? (
          <InputArea value={value} onChange={(e) => onValue(e.target.value)} rows={rows} placeholder={placeholder} disabled={disabled} maxLength={maxLength} autoFocus={autoFocus} status={error ? 'error' : undefined} />
        ) : (
          <Input value={value} onChange={(e) => onValue(e.target.value)} type={type} placeholder={placeholder} disabled={disabled} maxLength={maxLength} autoFocus={autoFocus}
            onEnterPressed={onEnter ? () => onEnter() : undefined} status={error ? 'error' : undefined} size="medium"
            prefix={icon ? <Input.IconAffix><Icon name={icon} size={18} /></Input.IconAffix> : undefined} suffix={end ? <Input.Affix>{end}</Input.Affix> : undefined} />
        )}
      </FormField>
      {supporting && !error && <Text size="tiny" secondary tagName="p" className="field-help">{supporting}</Text>}
    </div>
  );
}

export function Switch({ selected, onChange, label, disabled }: { selected: boolean; onChange: (v: boolean) => void; label: ReactNode; disabled?: boolean }) {
  return (
    <label className="switch-row">
      <ToggleSwitch checked={selected} onChange={(e) => onChange(e.target.checked)} disabled={disabled} size="small" />
      <Text size="small">{label}</Text>
    </label>
  );
}

export function Checkbox({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; disabled?: boolean }) {
  return <WixCheckbox checked={checked} onChange={(e) => onChange(e.target.checked)} disabled={disabled} size="small">{label}</WixCheckbox>;
}

/** One of a few options, side by side (radio buttons). */
export function Choice<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; label?: string }) {
  const group = <RadioGroup value={value} onChange={(v) => onChange(v as T)} display="horizontal" spacing="24px">{options.map((o) => <RadioGroup.Radio key={o.value} value={o.value}>{o.label}</RadioGroup.Radio>)}</RadioGroup>;
  return label ? <FormField label={label}>{group}</FormField> : group;
}

export function Select({ label, value, options, onValue, className }: { label?: string; value: string; options: { value: string; label: string }[]; onValue: (v: string) => void; className?: string }) {
  const dd = <Dropdown size="medium" selectedId={value} options={options.map((o) => ({ id: o.value, value: o.label }))} onSelect={(o) => onValue(String(o.id))} />;
  return <div className={className}>{label ? <FormField label={label}>{dd}</FormField> : dd}</div>;
}

export interface DialogAction { label: string; onClick: () => void; disabled?: boolean; danger?: boolean }

/** A Wix modal: title, content, and up to two buttons (the main one on the right). */
export function Dialog({ open, onClose, headline, subtitle, children, primary, secondary, side, wide, footnote }: {
  open: boolean; onClose: () => void; headline: ReactNode; subtitle?: ReactNode; children: ReactNode;
  primary?: DialogAction; secondary?: DialogAction | false; side?: ReactNode; wide?: boolean; footnote?: ReactNode;
}) {
  const sec = secondary === false ? undefined : secondary ?? (primary ? { label: 'Cancel', onClick: onClose } : undefined);
  return (
    <Modal isOpen={open} onRequestClose={onClose} shouldCloseOnOverlayClick screen="desktop">
      <CustomModalLayout
        title={headline} subtitle={subtitle} onCloseButtonClick={onClose} width={wide ? '880px' : '560px'} maxHeight="86vh" overflowY="auto"
        // Wix draws a main button whenever it gets its props, even without a label: none when there is no main action.
        {...(primary ? { primaryButtonText: primary.label, primaryButtonOnClick: primary.onClick, primaryButtonProps: { disabled: primary.disabled, skin: primary.danger ? 'destructive' as const : 'standard' as const } } : {})}
        secondaryButtonText={sec?.label} secondaryButtonOnClick={sec?.onClick} sideActions={side} footnote={footnote} showHeaderDivider
        content={<div className="dialog-content">{children}</div>}
      />
    </Modal>
  );
}

export function Tabs({ tabs, active, onChange }: { tabs: { id: string; label: string; badge?: number }[]; active: string; onChange: (id: string) => void }) {
  return (
    <WixTabs activeId={active} hasDivider={false} type="compact" onClick={(t) => onChange(String(t.id))}
      items={tabs.map((t) => ({ id: t.id, title: t.badge ? <span className="tab-title">{t.label}<Badge size="tiny" skin="general" uppercase={false}>{t.badge > 999 ? '999+' : t.badge}</Badge></span> : t.label }))} />
  );
}

/** A segmented control (single select). */
/** A segmented toggle. An option with an icon and no label needs a name (read out, and shown on hover). */
export function Segmented<T extends string>({ options, value, onChange, label, size = 'small' }: { options: { value: T; label: string; icon?: IconName; name?: string }[]; value: T; onChange: (v: T) => void; label: string; size?: 'tiny' | 'small' | 'medium' }) {
  return (
    <SegmentedToggle selected={value} onClick={(_e, v) => onChange(v as T)} size={size} ariaLabel={label}>
      {options.map((o) => <SegmentedToggle.Button key={o.value} value={o.value} prefixIcon={o.icon ? <Icon name={o.icon} size={16} /> : undefined}
        {...(!o.label && o.name ? { 'aria-label': o.name, title: o.name } : {})}>{o.label}</SegmentedToggle.Button>)}
    </SegmentedToggle>
  );
}

export type Tone = 'success' | 'warning' | 'error' | 'info' | 'neutral' | 'primary';
/** A state, never an action: soft colours (Wix's light and neutral skins), so a badge never looks like a button. */
const SKIN: Record<Tone, 'neutralSuccess' | 'warningLight' | 'neutralDanger' | 'neutralStandard' | 'neutralLight'> = {
  success: 'neutralSuccess', warning: 'warningLight', error: 'neutralDanger', info: 'neutralStandard', neutral: 'neutralLight', primary: 'neutralStandard',
};
export function Status({ tone, icon, children, title, size = 'small' }: { tone: Tone; icon?: IconName; children: ReactNode; title?: string; size?: 'tiny' | 'small' | 'medium' }) {
  // Something in progress turns its hourglass.
  const b = <Badge skin={SKIN[tone]} size={size} uppercase={false} prefixIcon={icon ? <Icon name={icon} size={14} className={icon === 'hourglass' ? 'turning' : undefined} /> : undefined}>{children}</Badge>;
  return title ? <Tooltip content={title} size="small" inline>{b}</Tooltip> : b;
}
export const Tag = ({ children, title }: { children: ReactNode; title?: string }) => <span className="tag" title={title}>{children}</span>;

/** A Wix card: an optional header (title, subtitle, actions on the right) and its content. */
export function Card({ title, subtitle, icon, actions, children, className, id, flush, tip }: {
  title?: ReactNode; subtitle?: ReactNode; icon?: IconName; actions?: ReactNode; children?: ReactNode; className?: string; id?: string; flush?: boolean; tip?: ReactNode;
}) {
  return (
    <div id={id} className={`ds-card ${className ?? ''}`}>
      <WixCard stretchVertically>
        {(title || actions) && (
          <WixCard.Header
            title={<span className="card-title">{icon && <Icon name={icon} size={20} className="card-title-icon" />}{title}</span>}
            subtitle={subtitle ?? tip} suffix={actions ? <Box gap="SP2" verticalAlign="middle">{actions}</Box> : undefined}
          />
        )}
        {(title || actions) && children ? <WixCard.Divider /> : null}
        {children !== undefined && children !== null && children !== false && (flush ? <div className="card-flush">{children}</div> : <WixCard.Content>{children}</WixCard.Content>)}
      </WixCard>
    </div>
  );
}

/** An info icon with its explanation on hover or focus, instead of a paragraph on the page. */
export function InfoTip({ text }: { text: ReactNode }) {
  return <span className="tip"><InfoIcon content={text} size="small" /></span>;
}

/** A small fact next to a page title: icon and text, optionally a link; the long form on hover. */
export function MetaChip({ icon, children, title, href, target, onClick }: { icon: IconName; children: ReactNode; title?: string; href?: string; target?: string; onClick?: () => void }) {
  const body = <><Icon name={icon} size={16} /><span>{children}</span></>;
  if (href) return <a className="meta-chip" href={href} target={target} title={title}>{body}</a>;
  if (onClick) return <button type="button" className="meta-chip" onClick={onClick} title={title}>{body}</button>;
  return <span className="meta-chip" title={title}>{body}</span>;
}

/** A folder by its name; the full path on hover. */
export const folderName = (dir: string) => dir.split(/[\\/]/).filter(Boolean).pop() ?? dir;

export function Empty({ icon, title, children, action, page }: { icon: IconName; title: string; children?: ReactNode; action?: ReactNode; page?: boolean }) {
  return (
    <EmptyState theme={page ? 'page-no-border' : 'section'} title={title} subtitle={children} image={<span className="empty-icon"><Icon name={icon} size={32} /></span>}>
      {action}
    </EmptyState>
  );
}

/** A page's heading: title, one line saying what the page is for, and its actions. */
export function PageHeader({ title, subtitle, actions, back, meta, tip }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; back?: string; meta?: ReactNode; tip?: ReactNode }) {
  return (
    <header className="page-head">
      {back && <IconButton icon="arrow_back" label="Back" href={back} priority="secondary" />}
      <div className="grow min0">
        <Heading size="extraLarge" as="h1">{title}</Heading>
        {(subtitle ?? tip) && <Text secondary size="medium" tagName="p" className="page-sub">{subtitle ?? tip}</Text>}
        {meta && <div className="meta">{meta}</div>}
      </div>
      {actions && <div className="row wrap page-actions">{actions}</div>}
    </header>
  );
}

/** A section's heading inside a page. */
export function SectionTitle({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="section-title">
      <div className="grow min0">
        <Heading size="medium" as="h2">{title}</Heading>
        {subtitle && <Text secondary size="small" tagName="p">{subtitle}</Text>}
      </div>
      {actions && <div className="row wrap">{actions}</div>}
    </div>
  );
}

export const Loading = ({ label = 'Loading' }: { label?: string }) => <div className="loading" role="status" aria-label={label}><Loader size="small" /></div>;

const APPEARANCE: Record<Tone, 'danger' | 'warning' | 'success' | 'standard' | 'preview' | 'premium'> = {
  error: 'danger', warning: 'warning', success: 'success', info: 'standard', neutral: 'preview', primary: 'standard',
};
export const ErrorBanner = ({ children }: { children: ReactNode }) => <Banner tone="error">{children}</Banner>;
export function Banner({ tone = 'info', title, children, action }: { tone?: Tone; icon?: IconName; title?: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="banner" role={tone === 'error' ? 'alert' : undefined}>
      <SectionHelper appearance={APPEARANCE[tone]} title={title} fullWidth>
        <span className="banner-body"><span className="grow">{children}</span>{action && <span className="banner-actions">{action}</span>}</span>
      </SectionHelper>
    </div>
  );
}

/** A menu behind a button: the items run actions or open links. */
export interface MenuItem { label: string; subtitle?: string; icon?: IconName; onClick?: () => void; href?: string; danger?: boolean; disabled?: boolean; divider?: boolean }
export function Menu({ trigger, items, placement = 'bottom-end' }: { trigger: ReactNode; items: MenuItem[]; placement?: 'bottom-end' | 'bottom-start' | 'bottom' }) {
  return (
    <PopoverMenu triggerElement={trigger} placement={placement} textSize="small" minWidth={220} maxWidth={360} appendTo="window">
      {items.map((it, i) => it.divider ? <PopoverMenu.Divider key={`d${i}`} /> : (
        <PopoverMenu.MenuItem key={`${it.label}${i}`} text={it.label} subtitle={it.subtitle} skin={it.danger ? 'destructive' : 'dark'} disabled={it.disabled}
          prefixIcon={it.icon ? <Icon name={it.icon} size={18} /> : undefined}
          onClick={() => { if (it.href) { if (/^https?:/.test(it.href)) window.open(it.href, '_blank', 'noreferrer'); else location.hash = it.href.replace(/^#/, ''); } it.onClick?.(); }} />
      ))}
    </PopoverMenu>
  );
}

/** Text with `code` and **bold**, as React nodes (never as HTML). */
export function Inline({ text }: { text: string }) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return <>{parts.map((p, i) => (p.startsWith('`') && p.endsWith('`') && p.length > 1 ? <code key={i}>{p.slice(1, -1)}</code> : p.startsWith('**') && p.endsWith('**') && p.length > 3 ? <b key={i}>{p.slice(2, -2)}</b> : <Fragment key={i}>{p}</Fragment>))}</>;
}

/** The toast: one at a time, bottom centre, with an optional action. */
export function SnackbarHost() {
  const { snack } = useApp();
  const last = useRef(snack);
  useEffect(() => { if (snack) last.current = snack; }, [snack]);
  const s = snack ?? last.current;
  return (
    <div className={`toast-host ${snack ? 'show' : ''}`} role="status" aria-live="polite">
      {s && <FloatingNotification type="dark" text={s.text} showCloseButton={false} textButtonProps={s.action ? { label: s.action.label, onClick: s.action.run } : undefined} />}
    </div>
  );
}

// ---- statuses ---------------------------------------------------------------------------------------------------------

/** One state per project, the same everywhere (header, switcher, Projects). It says where the work stands, never how
 *  good the result is: that is the match score, shown beside it. So "Up to date" is neutral, not green. */
export const PROJECT_STATUS: Record<ProjectStatus, { label: string; tone: Tone; icon: IconName }> = {
  'not-set-up': { label: 'Not set up', tone: 'neutral', icon: 'schedule' },
  working: { label: 'Building…', tone: 'info', icon: 'hourglass' },
  'changes-pending': { label: 'Needs review', tone: 'warning', icon: 'pending' },
  failing: { label: 'Run failed', tone: 'error', icon: 'error' },
  'not-generated': { label: 'Not built yet', tone: 'neutral', icon: 'code' },
  drift: { label: 'Up to date', tone: 'neutral', icon: 'check' },
  'in-sync': { label: 'Up to date', tone: 'neutral', icon: 'check' },
};
export const CS_STATUS: Record<ChangeSetStatus, { label: string; tone: Tone; icon: IconName }> = {
  analysing: { label: 'Comparing', tone: 'info', icon: 'hourglass' },
  open: { label: 'In review', tone: 'warning', icon: 'pending' },
  applying: { label: 'Applying', tone: 'info', icon: 'hourglass' },
  applied: { label: 'Applied', tone: 'success', icon: 'check_circle' },
  failed: { label: 'Failed', tone: 'error', icon: 'error' },
  superseded: { label: 'Replaced', tone: 'neutral', icon: 'history' },
  discarded: { label: 'Discarded', tone: 'neutral', icon: 'block' },
};
export const ITEM_STATUS: Record<ItemStatus, { label: string; tone: Tone; icon: IconName }> = {
  pending: { label: 'Waiting', tone: 'neutral', icon: 'schedule' },
  approved: { label: 'Approved', tone: 'success', icon: 'check' },
  rejected: { label: 'Rejected', tone: 'error', icon: 'block' },
  applied: { label: 'In code', tone: 'primary', icon: 'task_alt' },
};
export const GATE_STATUS = (s: string): { tone: Tone; icon: IconName; label: string } =>
  s === 'pass' ? { tone: 'success', icon: 'check_circle', label: 'Pass' } : s === 'not run' ? { tone: 'neutral', icon: 'schedule', label: 'Not run' } : { tone: 'warning', icon: 'pending', label: s === 'fail' ? 'Open items' : s };
/** The checks, in plain words. */
export const GATE_NAMES: Record<string, string> = { complete: 'Coverage', works: 'Story tests', looks: 'Visual match', sourced: 'Usage docs', accurate: 'Layer match' };
export const GATE_HELP: Record<string, string> = {
  complete: 'Every Figma component, property and variant is in the code, and documented.',
  works: 'Every story renders, its interactions run, and accessibility checks pass, in every Figma mode.',
  looks: 'Every variant\'s pixels match Figma\'s render, or the difference is explained.',
  sourced: 'Components have reviewed guidance on when (and when not) to use them.',
  accurate: 'Every layer\'s size, spacing, colour and type match Figma, or the difference is explained.',
};
export const JOB_NAMES: Record<string, string> = {
  build: 'Build & check', check: 'Rebuild & check', generate: 'Rebuild code only', tests: 'Story tests', visual: 'Visual check', quality: 'Refresh scores', storybook: 'Start Storybook',
  changes: 'Check Figma for changes', review: 'Review files', interpret: 'AI suggestions', judge: 'AI check', usage: 'Draft usage with AI', decisions: 'Decision', 'agent-test-plan': 'Agent test: plan',
  'agent-test': 'Agent test', analyse: 'Compare with the last sync', apply: 'Apply approved changes',
  drupal: 'Drupal theme', 'drupal-check': 'Drupal vs Storybook', 'agents-init': 'Add to my app', 'brain-share': 'Save learning to share', 'from-website': 'Read the website', 'from-screen': 'Read the Figma screen',
};
export const JOB_STATUS = (s: string): { tone: Tone; icon: IconName; label: string } =>
  s === 'done' ? { tone: 'success', icon: 'check_circle', label: 'Done' } : s === 'failed' ? { tone: 'error', icon: 'error', label: 'Failed' } : s === 'stopped' ? { tone: 'warning', icon: 'stop', label: 'Stopped' } : { tone: 'info', icon: 'hourglass', label: 'Running' };

// ---- formatting -------------------------------------------------------------------------------------------------------

export function when(v: number | string | null | undefined): string {
  if (v === null || v === undefined || v === '') return '';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
export function ago(v: number | string | null | undefined): string {
  if (!v) return '';
  const s = Math.round((Date.now() - new Date(v).getTime()) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.round(s / 86400)} d ago`;
  return when(v);
}
export function dur(a?: number | null, b?: number | null): string {
  if (!a) return '';
  const s = Math.max(0, Math.round(((b ?? Date.now()) - a) / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
}
export const fmtSize = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} kB`);
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

export async function copyText(text: string, toast: (t: string) => void) {
  try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast(text); }
}

/** A panel that slides in from the right (Recent activity, Quality's details); Esc or the scrim closes it. */
export function SidePanel({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [open, onClose]);
  return (
    <>
      <div className={`scrim${open ? ' open' : ''}`} onClick={onClose} aria-hidden="true" />
      <aside className={`drawer${open ? ' open' : ''}${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} hidden={!open}>
        <header className="drawer-head">
          <Heading size="medium" as="h2">{title}</Heading>
          <span className="grow" />
          <button type="button" className="icon-plain" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button>
        </header>
        <div className="drawer-body">{open ? children : null}</div>
      </aside>
    </>
  );
}

/** One screen that throws shows what happened and how to recover, instead of a blank page (React unmounts the whole tree
 * on an uncaught render error). Keyed by the route, so moving to another tab tries again. */
export class ScreenBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <Banner tone="error" title="This page could not be shown" action={<Button kind="outline" onClick={() => this.setState({ error: null })}>Try again</Button>}>
        If ds-sync was updated while it was running, restart it (Ctrl-C where it runs, then start it again). Otherwise, copy this for a bug report: {this.state.error.message}
      </Banner>
    );
  }
}
