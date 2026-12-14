// Visual building blocks: rings, stacked bars, sparklines, KPI stats, the sync pipeline, change-kind chips, Figma's
// renders (thumbnails, galleries, before/after) and change lines drawn as before → after. Colours come from the calm
// palette (src/theme/tokens.css): --ds-viz-*, --ds-kind-*, and Wix's status colours.
import { Fragment, type ReactNode, useEffect, useId, useRef, useState } from 'react';

import { Icon, type IconName, Inline, Segmented, type Tone } from './ui.tsx';

const pct = (v: number, total: number) => (total > 0 ? Math.max(0, Math.min(1, v / total)) : 0);

/** A ring meter: value of total, as a percentage in the middle (or `center`). */
export function Ring({ value, total, size = 56, tone = 'primary', center, label }: {
  value: number; total: number; size?: number; tone?: Tone; center?: ReactNode; label: string;
}) {
  const stroke = Math.max(4, Math.round(size / 10));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = pct(value, total);
  return (
    <span className={`ring ${tone}`} style={{ width: size, height: size }} role="img" aria-label={`${label}: ${value} of ${total}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" />
        {p > 0 && <circle className="ring-bar" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={`${Math.max(0.001, p * c - (p < 1 ? stroke * 0.6 : 0))} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}
      </svg>
      <span className="ring-center" style={{ fontSize: Math.max(11, Math.round(size / 4.2)) }}>{center ?? `${Math.floor(p * 100)}%`}</span>
    </span>
  );
}

export interface Part { value: number; label: string; tone: Tone | 'viz1' | 'viz2' | 'viz3' | 'viz4' | 'viz5' | 'viz6' }

/** A stacked horizontal bar, with an optional legend (dot, label, value). */
export function StackBar({ parts, legend = true, height = 8, label }: { parts: Part[]; legend?: boolean; height?: number; label: string }) {
  const shown = parts.filter((p) => p.value > 0);
  return (
    <div className="stackbar">
      <div className="stackbar-track" style={{ height }} role="img" aria-label={`${label}: ${shown.map((p) => `${p.value} ${p.label}`).join(', ') || 'none'}`}>
        {shown.map((p) => <span key={p.label} className={`seg ${p.tone}`} style={{ flexGrow: p.value }} title={`${p.value} ${p.label}`} />)}
      </div>
      {legend && (
        <div className="legend">
          {parts.map((p) => <span key={p.label} className={`legend-item ${p.value ? '' : 'zero'}`}><span className={`ldot ${p.tone}`} />{p.label}<b>{p.value.toLocaleString()}</b></span>)}
        </div>
      )}
    </div>
  );
}

/** A sparkline of values (oldest first), with the last point marked. */
export function Spark({ values, width = 120, height = 32, tone = 'primary', label, max }: { values: number[]; width?: number; height?: number; tone?: Tone; label: string; max?: number }) {
  if (values.length < 2) return <span className="spark-empty body-small muted">{values.length ? 'one run' : 'no runs yet'}</span>;
  const hi = max ?? Math.max(...values, 1);
  const lo = 0;
  const x = (i: number) => 2 + (i / (values.length - 1)) * (width - 4);
  const y = (v: number) => height - 3 - ((v - lo) / (hi - lo || 1)) * (height - 6);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <svg className={`spark ${tone}`} width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${label}: ${values.join(', ')}`}>
      <path className="spark-area" d={`${d} L${x(values.length - 1)},${height} L${x(0)},${height} Z`} />
      <path className="spark-line" d={d} fill="none" />
      <circle className="spark-dot" cx={x(values.length - 1)} cy={y(values[values.length - 1]!)} r={3} />
    </svg>
  );
}

/** A KPI: a big number with its label (and an icon, a hint, a link). */
export function Stat({ icon, value, label, hint, tone = 'neutral', href }: { icon: IconName; value: ReactNode; label: string; hint?: ReactNode; tone?: Tone; href?: string }) {
  const body = (
    <>
      <span className={`stat-icon ${tone}`}><Icon name={icon} size={20} /></span>
      <span className="stat-text">
        <span className="stat-value">{value}</span>
        <span className="stat-label">{label}</span>
        {hint && <span className="stat-hint">{hint}</span>}
      </span>
    </>
  );
  return href ? <a className="stat link" href={href}>{body}</a> : <div className="stat">{body}</div>;
}

export interface Stage { icon: IconName; label: string; value: ReactNode; hint?: ReactNode; state: 'done' | 'attention' | 'idle' | 'error' | 'working'; href?: string }

/** The way a change travels: Figma → review → last sync → code → Storybook, each stage with its state. */
export function Pipeline({ stages, label = 'Sync pipeline', mini }: { stages: Stage[]; label?: string; mini?: boolean }) {
  return (
    <ol className={`pipeline ${mini ? 'mini' : ''}`} aria-label={label}>
      {stages.map((s, i) => {
        const inner = (
          <>
            <span className={`pipe-node ${s.state}`}><Icon name={s.state === 'done' ? 'check' : s.state === 'error' ? 'error' : s.state === 'working' ? 'hourglass' : s.icon} size={18} /></span>
            <span className="pipe-label">{s.label}</span>
            <span className="pipe-value" title={typeof s.value === 'string' ? s.value : undefined}>{s.value}</span>
            {s.hint && <span className="pipe-hint">{s.hint}</span>}
          </>
        );
        return (
          <li key={s.label} className={`pipe-stage ${s.state}`}>
            {i > 0 && <span className={`pipe-link ${stages[i - 1]!.state === 'done' ? 'done' : ''}`} aria-hidden="true" />}
            {s.href ? <a className="pipe-body" href={s.href}>{inner}</a> : <div className="pipe-body">{inner}</div>}
          </li>
        );
      })}
    </ol>
  );
}

// ---- change kinds ------------------------------------------------------------------------------------------------

/** One name, icon and colour per kind of change, in the app and in the plugin. */
export const KINDS: Record<string, { label: string; icon: IconName; color: string }> = {
  added: { label: 'New', icon: 'add_circle', color: 'added' },
  removed: { label: 'Removed', icon: 'remove_circle', color: 'removed' },
  api: { label: 'Properties', icon: 'tune', color: 'api' },
  variants: { label: 'Variants', icon: 'grid_view', color: 'variants' },
  styles: { label: 'Styles', icon: 'format_paint', color: 'styles' },
  content: { label: 'Text', icon: 'text_fields', color: 'content' },
  docs: { label: 'Description', icon: 'notes', color: 'docs' },
  tokens: { label: 'Values', icon: 'data_object', color: 'tokens' },
  collection: { label: 'Variables', icon: 'palette', color: 'tokens' },
};
export const kindOf = (k: string) => KINDS[k] ?? { label: k, icon: 'info' as IconName, color: 'docs' };

export function KindChip({ kind }: { kind: string }) {
  const k = kindOf(kind);
  return <span className={`kind k-${k.color}`}><Icon name={k.icon} size={14} />{k.label}</span>;
}

// ---- Figma renders -----------------------------------------------------------------------------------------------

export const renderUrl = (project: string, set: string, from = 'current', variant?: string) =>
  `/render/p/${project}?set=${encodeURIComponent(set)}&from=${encodeURIComponent(from)}${variant ? `&variant=${encodeURIComponent(variant)}` : ''}`;

/** Figma's render of a component (from its export), on a checkerboard; an icon when the export has no render. */
export function Thumb({ src, alt, size = 'md', fit = 'contain' }: { src: string | null; alt: string; size?: 'sm' | 'md' | 'lg' | 'fill'; fit?: 'contain' | 'cover' }) {
  const [failed, setFailed] = useState<string | null>(null);
  const missing = !src || failed === src;
  return (
    <span className={`thumb ${size} ${missing ? 'missing' : ''}`}>
      {missing ? <Icon name="image" size={size === 'sm' ? 18 : 28} /> : <img src={src} alt={alt} loading="lazy" decoding="async" style={{ objectFit: fit }} onError={() => setFailed(src)} />}
    </span>
  );
}

type CompareMode = 'side' | 'swipe' | 'diff';
const STAGE_H = 220;

/** The width an element has, kept current. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/**
 * Before and after, three ways: side by side, a swipe slider, and the difference (changed pixels light up). Both renders
 * are drawn at one scale (as large as fits, at most the render's own pixels), so a component that grew looks bigger, and
 * the layers line up.
 */
export function Compare({ before, after, label, labels = ['Last sync', 'From Figma'], only = ['Last sync (removed in Figma)', 'New in Figma'], height = STAGE_H }: {
  before: string | null; after: string | null; label: string;
  /** The stage's height in px (larger in a dialog). */
  height?: number;
  /** What the two renders are (default: the last sync and Figma); `only` when just one exists. */
  labels?: [string, string]; only?: [string, string];
}) {
  const [mode, setMode] = useState<CompareMode>('side');
  const [at, setAt] = useState(50);
  const [broken, setBroken] = useState<Record<string, boolean>>({});
  const [dims, setDims] = useState<Record<string, [number, number]>>({});
  const [ref, width] = useWidth<HTMLElement>();
  const id = useId();
  const ok = (u: string | null) => !!u && !broken[u];
  const b = ok(before) ? before! : null;
  const a = ok(after) ? after! : null;
  const loaded = [b, a].filter(Boolean).map((u) => dims[u!]).filter(Boolean) as [number, number][];
  const maxW = Math.max(1, ...loaded.map((d) => d[0]));
  const maxH = Math.max(1, ...loaded.map((d) => d[1]));
  const room = (mode === 'side' && b && a ? (width - 12) / 2 : width) - 24;
  const scale = Math.min(1, room / maxW, (height - 24) / maxH); // at most Figma's @2x pixels, one to one
  const img = (u: string) => {
    const d = dims[u];
    return (
      <img src={u} alt="" style={d && width ? { width: d[0] * scale, height: d[1] * scale } : { maxWidth: '100%', maxHeight: '100%' }}
        onError={() => setBroken((x) => ({ ...x, [u]: true }))}
        onLoad={(e) => { const i = e.currentTarget; setDims((x) => ({ ...x, [u]: [i.naturalWidth, i.naturalHeight] })); }} />
    );
  };
  if (!b && !a) return null;
  if (!b || !a) {
    return (
      <figure className="compare single" ref={ref}>
        <div className="compare-stage checker" style={{ height }}>{img((a ?? b)!)}</div>
        <figcaption><span className={`compare-tag ${a ? 'after' : 'before'}`}>{a ? only[1] : only[0]}</span></figcaption>
      </figure>
    );
  }
  return (
    <figure className="compare" aria-label={label} ref={ref}>
      <div className="compare-modes">
        <Segmented<CompareMode> label="Compare" size="tiny" value={mode} onChange={setMode}
          options={[{ value: 'side', label: 'Side by side', icon: 'compare' }, { value: 'swipe', label: 'Swipe', icon: 'swap_horiz' }, { value: 'diff', label: 'Difference', icon: 'contrast' }]} />
      </div>
      {mode === 'side' && (
        <div className="compare-side">
          <div><span className="compare-tag before">{labels[0]}</span><div className="compare-stage checker" style={{ height }}>{img(b)}</div></div>
          <div><span className="compare-tag after">{labels[1]}</span><div className="compare-stage checker" style={{ height }}>{img(a)}</div></div>
        </div>
      )}
      {mode === 'swipe' && (
        <div className="compare-swipe">
          <div className="compare-stage checker layered" style={{ height }}>
            <div className="layer">{img(b)}</div>
            <div className="layer" style={{ clipPath: `inset(0 0 0 ${at}%)` }}>{img(a)}</div>
            <span className="swipe-handle" style={{ left: `${at}%` }} aria-hidden="true" />
          </div>
          <label className="swipe-range" htmlFor={id}><span className="compare-tag before">{labels[0]}</span>
            <input id={id} type="range" min={0} max={100} value={at} onChange={(e) => setAt(Number(e.target.value))} aria-label={`Swipe between ${labels[0]} and ${labels[1]}`} />
            <span className="compare-tag after">{labels[1]}</span></label>
        </div>
      )}
      {mode === 'diff' && (
        <div className="compare-diff">
          <div className="compare-stage black layered" style={{ height }}><div className="layer">{img(b)}</div><div className="layer diff">{img(a)}</div></div>
          <p className="body-small muted">Unchanged pixels are black; what changed lights up.</p>
        </div>
      )}
    </figure>
  );
}

// ---- change lines ------------------------------------------------------------------------------------------------

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

const SOME = /^(\d+) of (\d+) variants \((.*)\)$/;
const isVariant = (t: string) => t.split(', ').every((p) => /^[^=]+=[^=]+$/.test(p));

/** Where a change applies: a variant ("Size=Large, State=Hover") as compact chips, "3 of 12 variants", or a label. */
function Scope({ text }: { text: string }) {
  const some = SOME.exec(text);
  if (text === 'all variants') return <span className="scope label">All variants</span>;
  if (some) return <span className="scope label" title={some[3]!.split('; ').join('\n')}>{some[1]} of {some[2]} variants</span>;
  if (isVariant(text)) return <span className="scope" title={text}>{text.split(', ').map((p) => { const [k, v] = p.split('='); return <span key={k} className="scope-pair" title={p}>{v}</span>; })}</span>;
  return <span className="scope label"><Inline text={text} /></span>;
}

/** The variant a change set's lines name first (for its before/after render), if any. */
export function variantOf(lines: string[]): string | undefined {
  for (const l of lines) {
    const scope = /^([^`"]+?): /.exec(l)?.[1];
    if (!scope) continue;
    const some = SOME.exec(scope);
    if (some) return some[3]!.split('; ')[0];
    if (isVariant(scope)) return scope;
  }
  return undefined;
}

/**
 * One line of the engine's change summary, drawn: `before` → `after` as struck and highlighted values (colours get a
 * swatch), "text" → "text" the same, the variant or property it applies to as chips.
 */
export function ChangeLine({ text }: { text: string }) {
  const clean = text.replace(/\.$/, '');
  const m = /^([^`"]+?): (.+)$/s.exec(clean);
  const scope = m?.[1];
  const body = m ? m[2]! : clean;
  const parts = body.split(/(`[^`]+`|"[^"]*"| → )/g).filter((p) => p !== '');
  return (
    <div className="change-line">
      {scope && <Scope text={scope} />}
      <span className="change-body">
        {parts.map((p, i) => {
          if (p === ' → ') return <Icon key={i} name="arrow_forward" size={14} className="change-arrow" />;
          const role = parts[i + 1] === ' → ' ? 'before' : parts[i - 1] === ' → ' ? 'after' : '';
          if (p.length > 1 && p.startsWith('`') && p.endsWith('`')) {
            const v = p.slice(1, -1);
            return <code key={i} className={`val ${role}`}>{HEX.test(v) && <span className="swatch-dot" style={{ background: v }} />}{v}</code>;
          }
          if (p.length > 1 && p.startsWith('"') && p.endsWith('"')) return <q key={i} className={`val text ${role}`}>{p.slice(1, -1)}</q>;
          return <Fragment key={i}><Inline text={p} /></Fragment>;
        })}
      </span>
    </div>
  );
}

// ---- gates and project stages ------------------------------------------------------------------------------------

/** "45/52 components" → 45 of 52 and the rest of the text. */
export const ratio = (v: string | undefined) => {
  const m = /^(\d+)\s*\/\s*(\d+)\s*(.*)$/.exec(v ?? '');
  return m ? { n: Number(m[1]), of: Number(m[2]), rest: m[3] ?? '' } : null;
};
/** Red only for what actually failed (story tests); other checks with items still open are amber. */
export const gateTone = (status: string, id?: string): Tone => (status === 'pass' ? 'success' : status === 'not run' ? 'neutral' : id === 'works' ? 'error' : 'warning');
/** A gate's share done, 0–100, when its value counts items ("45/52 components"). */
export const gatePct = (value: string | undefined, status?: string): number | null => {
  const r = ratio(value);
  if (r) return r.of ? Math.floor((r.n / r.of) * 100) : 100;
  return status === 'pass' ? 100 : null;
};

/** A quality check as a ring: the share of its items done, as a percentage. */
export function GateRing({ status, value, label, size = 56, id }: { status: string; value: string; label: string; size?: number; id?: string }) {
  const r = ratio(value);
  const tone = gateTone(status, id);
  if (!r) return <Ring value={status === 'pass' ? 1 : 0} total={1} size={size} tone={tone} label={label} center={<Icon name={status === 'pass' ? 'check' : status === 'not run' ? 'schedule' : 'pending'} size={Math.round(size / 2.6)} />} />;
  return <Ring value={r.n} total={r.of} size={size} tone={tone} label={label} center={`${gatePct(value)}%`} />;
}
