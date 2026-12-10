// Shared pieces: Material Web wrappers (controlled values, custom events), M3 parts Material Web does not have
// (status chips, segmented buttons, cards, empty states, snackbar), and formatting helpers.
import { Fragment, type ReactNode, useEffect, useRef } from 'react';

import { iconPath, type IconName } from './icons.ts';
import type { ChangeSetStatus, ItemStatus, ProjectStatus } from './api.ts';
import { useApp } from './store.tsx';

export type { IconName };

export function Icon({ name, size = 24, className, slot }: { name: IconName; size?: number; className?: string; slot?: string }) {
  return (
    <svg className={className} slot={slot} width={size} height={size} viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true" focusable="false">
      <path d={iconPath(name)} />
    </svg>
  );
}

/** A ref that listens to a (custom) event on a Material Web element. */
export function on<T extends HTMLElement = HTMLElement>(type: string, handler: (el: T, e: Event) => void) {
  return (el: T | null) => {
    if (!el) return;
    const f = (e: Event) => handler(el, e);
    el.addEventListener(type, f);
    return () => el.removeEventListener(type, f);
  };
}

type Kind = 'filled' | 'tonal' | 'outlined' | 'text';
const TAG: Record<Kind, string> = { filled: 'md-filled-button', tonal: 'md-filled-tonal-button', outlined: 'md-outlined-button', text: 'md-text-button' };

export function Button({ kind = 'filled', icon, children, onClick, href, disabled, title, target, className, trailing }: {
  kind?: Kind; icon?: IconName; children: ReactNode; onClick?: () => void; href?: string; disabled?: boolean; title?: string; target?: string; className?: string; trailing?: boolean;
}) {
  const Tag = TAG[kind] as 'md-filled-button';
  return (
    <Tag onClick={disabled ? undefined : onClick} href={href} target={target} disabled={disabled || undefined} title={title} className={className} has-icon={icon ? true : undefined} trailing-icon={trailing || undefined}>
      {icon && <Icon name={icon} size={18} slot="icon" />}
      {children}
    </Tag>
  );
}

export function IconButton({ icon, label, onClick, href, disabled, selected, tonal, target }: {
  icon: IconName; label: string; onClick?: () => void; href?: string; disabled?: boolean; selected?: boolean; tonal?: boolean; target?: string;
}) {
  const Tag = (tonal ? 'md-filled-tonal-icon-button' : 'md-icon-button') as 'md-icon-button';
  return (
    <Tag aria-label={label} title={label} onClick={disabled ? undefined : onClick} href={href} target={target} disabled={disabled || undefined} toggle={selected !== undefined || undefined} selected={selected}>
      <Icon name={icon} />
    </Tag>
  );
}

export function TextField({ label, value, onValue, type = 'text', supporting, error, required, disabled, placeholder, className, autoFocus, onEnter, rows, icon, maxLength }: {
  label: string; value: string; onValue: (v: string) => void; type?: string; supporting?: string; error?: string; required?: boolean; disabled?: boolean;
  placeholder?: string; className?: string; autoFocus?: boolean; onEnter?: () => void; rows?: number; icon?: IconName; maxLength?: number;
}) {
  const ref = useRef<HTMLElement & { focus: () => void }>(null);
  useEffect(() => { if (autoFocus) setTimeout(() => ref.current?.focus(), 50); }, [autoFocus]);
  return (
    <md-outlined-text-field
      ref={(el: (HTMLElement & { value: string; focus: () => void }) | null) => {
        (ref as { current: unknown }).current = el;
        if (!el) return;
        const input = () => onValue(el.value);
        const key = (e: Event) => { if ((e as KeyboardEvent).key === 'Enter' && onEnter && type !== 'textarea') onEnter(); };
        el.addEventListener('input', input);
        el.addEventListener('keydown', key);
        return () => { el.removeEventListener('input', input); el.removeEventListener('keydown', key); };
      }}
      label={label} value={value} type={type} supporting-text={error ? undefined : supporting} error={!!error || undefined} error-text={error}
      required={required || undefined} disabled={disabled || undefined} placeholder={placeholder} className={className} rows={rows} maxlength={maxLength}
    >
      {icon && <Icon name={icon} slot="leading-icon" />}
    </md-outlined-text-field>
  );
}

export function Switch({ selected, onChange, label, disabled }: { selected: boolean; onChange: (v: boolean) => void; label: ReactNode; disabled?: boolean }) {
  return (
    <label className="switch-row">
      <md-switch selected={selected} disabled={disabled || undefined} icons ref={on<HTMLElement & { selected: boolean }>('change', (el) => onChange(el.selected))} />
      <span>{label}</span>
    </label>
  );
}

export function Checkbox({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; disabled?: boolean }) {
  return (
    <label className="check-row">
      <md-checkbox checked={checked} disabled={disabled || undefined} touch-target="wrapper" ref={on<HTMLElement & { checked: boolean }>('change', (el) => onChange(el.checked))} />
      <span>{label}</span>
    </label>
  );
}

export function Radio({ name, value, checked, onChange, label }: { name: string; value: string; checked: boolean; onChange: (v: string) => void; label: ReactNode }) {
  return (
    <label className="check-row">
      <md-radio name={name} value={value} checked={checked} touch-target="wrapper" ref={on('change', () => onChange(value))} />
      <span>{label}</span>
    </label>
  );
}

export function Select({ label, value, options, onValue, className }: { label: string; value: string; options: { value: string; label: string }[]; onValue: (v: string) => void; className?: string }) {
  return (
    <md-outlined-select label={label} value={value} className={className} ref={on<HTMLElement & { value: string }>('change', (el) => onValue(el.value))}>
      {options.map((o) => (
        <md-select-option key={o.value} value={o.value} selected={o.value === value || undefined}>
          <div slot="headline">{o.label}</div>
        </md-select-option>
      ))}
    </md-outlined-select>
  );
}

export function Dialog({ open, onClose, headline, icon, children, actions, wide }: { open: boolean; onClose: () => void; headline: ReactNode; icon?: IconName; children: ReactNode; actions: ReactNode; wide?: boolean }) {
  return (
    <md-dialog open={open} className={wide ? 'wide' : undefined} ref={on('closed', () => onClose())}>
      {icon && <Icon name={icon} slot="icon" />}
      <div slot="headline">{headline}</div>
      <div slot="content" className="dialog-content">{children}</div>
      <div slot="actions">{actions}</div>
    </md-dialog>
  );
}

export function Tabs({ tabs, active, onChange, secondary }: { tabs: { id: string; label: string; icon?: IconName; badge?: number }[]; active: string; onChange: (id: string) => void; secondary?: boolean }) {
  const Tab = (secondary ? 'md-secondary-tab' : 'md-primary-tab') as 'md-primary-tab';
  const index = Math.max(0, tabs.findIndex((t) => t.id === active));
  return (
    <md-tabs activeTabIndex={index} ref={on<HTMLElement & { activeTabIndex: number }>('change', (el) => onChange(tabs[el.activeTabIndex]!.id))}>
      {tabs.map((t) => (
        <Tab key={t.id} inline-icon={t.icon ? true : undefined} aria-label={t.badge ? `${t.label}, ${t.badge}` : undefined}>
          {t.icon && <Icon name={t.icon} slot="icon" />}
          {t.label}{t.badge ? <span className="badge inline">{t.badge}</span> : null}
        </Tab>
      ))}
    </md-tabs>
  );
}

/** M3 segmented button (single select). Material Web does not have one. */
export function Segmented<T extends string>({ options, value, onChange, label }: { options: { value: T; label: string; icon?: IconName }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
          <md-ripple />
          {o.value === value ? <Icon name="check" size={18} /> : o.icon ? <Icon name={o.icon} size={18} /> : null}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export type Tone = 'success' | 'warning' | 'error' | 'info' | 'neutral' | 'primary';
export function Status({ tone, icon, children, title }: { tone: Tone; icon?: IconName; children: ReactNode; title?: string }) {
  return <span className={`status ${tone}`} title={title}>{icon && <Icon name={icon} size={16} />}<span>{children}</span></span>;
}
export const Tag = ({ children, title }: { children: ReactNode; title?: string }) => <span className="tag" title={title}>{children}</span>;

export function Card({ title, subtitle, icon, actions, children, className, variant = 'outlined', id, tip }: {
  title?: ReactNode; subtitle?: ReactNode; icon?: IconName; actions?: ReactNode; children?: ReactNode; className?: string; variant?: 'filled' | 'outlined' | 'elevated'; id?: string; tip?: ReactNode;
}) {
  return (
    <section className={`card ${variant} ${className ?? ''}`} id={id}>
      {(title || actions) && (
        <header className="card-head">
          {icon && <span className="card-icon"><Icon name={icon} /></span>}
          <div className="grow">
            {title && <h2 className="title-medium row">{title}{tip && <InfoTip text={tip} />}</h2>}
            {subtitle && <p className="body-medium muted">{subtitle}</p>}
          </div>
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

/** An info icon with its explanation on hover or focus, instead of a paragraph on the page. */
export function InfoTip({ text }: { text: ReactNode }) {
  return (
    <span className="tip" tabIndex={0} role="note">
      <Icon name="info" size={16} />
      <span className="tip-text" role="tooltip">{text}</span>
    </span>
  );
}

/** A small fact next to a page title: icon and text, optionally a link; the long form on hover. */
export function MetaChip({ icon, children, title, href, target, onClick }: { icon: IconName; children: ReactNode; title?: string; href?: string; target?: string; onClick?: () => void }) {
  const body = <><Icon name={icon} size={16} /><span>{children}</span></>;
  if (href) return <a className="meta-chip" href={href} target={target} title={title}>{body}</a>;
  if (onClick) return <button type="button" className="meta-chip" style={{ border: 0, cursor: 'pointer', font: 'inherit' }} onClick={onClick} title={title}>{body}</button>;
  return <span className="meta-chip" title={title}>{body}</span>;
}

/** A folder by its name; the full path on hover. */
export const folderName = (dir: string) => dir.split(/[\\/]/).filter(Boolean).pop() ?? dir;

export function Empty({ icon, title, children, action }: { icon: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty-icon"><Icon name={icon} size={32} /></span>
      <p className="title-medium">{title}</p>
      {children && <div className="body-medium muted">{children}</div>}
      {action}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions, back, meta, tip }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; back?: string; meta?: ReactNode; tip?: ReactNode }) {
  return (
    <div className="page-head">
      {back && <IconButton icon="arrow_back" label="Back" href={back} />}
      <div className="grow">
        <h1 className="headline-small row">{title}{tip && <InfoTip text={tip} />}</h1>
        {subtitle && <p className="body-medium muted">{subtitle}</p>}
        {meta && <div className="meta">{meta}</div>}
      </div>
      {actions && <div className="row wrap">{actions}</div>}
    </div>
  );
}

export const Loading = ({ label = 'Loading' }: { label?: string }) => <div className="loading" role="status"><md-circular-progress indeterminate aria-label={label} /></div>;
export const ErrorBanner = ({ children }: { children: ReactNode }) => <div className="banner error" role="alert"><Icon name="error" size={20} /><div>{children}</div></div>;
export function Banner({ tone = 'info', icon, children, action }: { tone?: Tone; icon?: IconName; children: ReactNode; action?: ReactNode }) {
  const i: IconName = icon ?? (tone === 'error' ? 'error' : tone === 'warning' ? 'warning' : tone === 'success' ? 'check_circle' : 'info');
  return <div className={`banner ${tone}`} role={tone === 'error' ? 'alert' : undefined}><Icon name={i} size={20} /><div className="grow">{children}</div>{action}</div>;
}

/** Text with `code` and **bold**, as React nodes (never as HTML). */
export function Inline({ text }: { text: string }) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return <>{parts.map((p, i) => (p.startsWith('`') && p.endsWith('`') && p.length > 1 ? <code key={i}>{p.slice(1, -1)}</code> : p.startsWith('**') && p.endsWith('**') && p.length > 3 ? <b key={i}>{p.slice(2, -2)}</b> : <Fragment key={i}>{p}</Fragment>))}</>;
}

export function SnackbarHost() {
  const { snack } = useApp();
  return (
    <div className={`snackbar ${snack ? 'show' : ''}`} role="status" aria-live="polite">
      {snack && <><span className="grow">{snack.text}</span>{snack.action && <md-text-button className="inverse" onClick={snack.action.run}>{snack.action.label}</md-text-button>}</>}
    </div>
  );
}

// ---- statuses ---------------------------------------------------------------------------------------------------------

export const PROJECT_STATUS: Record<ProjectStatus, { label: string; tone: Tone; icon: IconName }> = {
  'not-set-up': { label: 'Not set up', tone: 'neutral', icon: 'schedule' },
  working: { label: 'Working', tone: 'info', icon: 'hourglass' },
  'changes-pending': { label: 'Changes to review', tone: 'warning', icon: 'pending' },
  failing: { label: 'Needs a fix', tone: 'error', icon: 'error' },
  'not-generated': { label: 'Not generated yet', tone: 'neutral', icon: 'code' },
  drift: { label: 'Drift', tone: 'warning', icon: 'warning' },
  'in-sync': { label: 'In sync', tone: 'success', icon: 'check_circle' },
};
export const CS_STATUS: Record<ChangeSetStatus, { label: string; tone: Tone; icon: IconName }> = {
  analysing: { label: 'Comparing', tone: 'info', icon: 'hourglass' },
  open: { label: 'In review', tone: 'warning', icon: 'pending' },
  applying: { label: 'Applying', tone: 'info', icon: 'hourglass' },
  applied: { label: 'Applied', tone: 'success', icon: 'check_circle' },
  failed: { label: 'Failed', tone: 'error', icon: 'error' },
  superseded: { label: 'Superseded', tone: 'neutral', icon: 'history' },
  discarded: { label: 'Discarded', tone: 'neutral', icon: 'block' },
};
export const ITEM_STATUS: Record<ItemStatus, { label: string; tone: Tone; icon: IconName }> = {
  pending: { label: 'Waiting', tone: 'neutral', icon: 'schedule' },
  approved: { label: 'Approved', tone: 'success', icon: 'check' },
  rejected: { label: 'Rejected', tone: 'error', icon: 'block' },
  applied: { label: 'In code', tone: 'primary', icon: 'task_alt' },
};
export const GATE_STATUS = (s: string): { tone: Tone; icon: IconName; label: string } =>
  s === 'pass' ? { tone: 'success', icon: 'check_circle', label: 'Pass' } : s === 'not run' ? { tone: 'neutral', icon: 'schedule', label: 'Not run' } : { tone: 'error', icon: 'error', label: s === 'fail' ? 'Fail' : s };
export const GATE_NAMES: Record<string, string> = { complete: 'Complete', works: 'Works', looks: 'Looks right', sourced: 'Sourced', accurate: 'Matches Figma' };
export const JOB_NAMES: Record<string, string> = {
  build: 'Build & verify', check: 'Run everything', generate: 'Generate', tests: 'Story tests', visual: 'Visual check', quality: 'Quality report', storybook: 'Storybook',
  changes: 'What changed in Figma', review: 'Review files', interpret: 'AI proposals', decisions: 'Decision', 'agent-test-plan': 'Agent test plan',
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
