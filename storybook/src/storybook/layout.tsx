import type { CSSProperties, ReactNode } from 'react';

const caption: CSSProperties = { fontSize: 12, lineHeight: '16px', color: 'inherit', opacity: 0.8, fontFamily: 'system-ui, sans-serif' };

/**
 * A labelled grid for variant × state stories. Scrollable and keyboard-focusable when wider than the canvas. bleed
 * (top, right, bottom, left) pads each cell by how far the component paints outside its box, e.g. an open popover.
 */
export function Matrix({ label, rows, columns, cell, bleed }: { label: string; rows: string[]; columns: string[]; cell: (row: string, column: string) => ReactNode; bleed?: [number, number, number, number] }) {
  const pad: CSSProperties | undefined = bleed ? { padding: bleed.map((n) => `${n}px`).join(' ') } : undefined;
  return (
    <div role="region" aria-label={label} tabIndex={0} style={{ overflowX: 'auto', maxWidth: '100%' }}>
      <table style={{ borderCollapse: 'separate', borderSpacing: 16 }}>
        <thead>
          <tr>
            <th scope="col" style={caption}><span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)' }}>Row</span></th>
            {columns.map((c) => <th key={c} scope="col" style={{ ...caption, textAlign: 'left' }}>{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r}>
              <th scope="row" style={{ ...caption, textAlign: 'left', whiteSpace: 'nowrap' }}>{r}</th>
              {columns.map((c) => <td key={c} style={pad}>{cell(r, c)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 24 }}>{children}</div>;
}

export function Stack({ children }: { children: ReactNode }) {
  // Children stretch to the story width (e.g. an accordion fills its Figma width); their own content keeps its alignment.
  return <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 24 }}>{children}</div>;
}

/**
 * One labelled copy in a row. width: the Figma design's width, for components that fill their container (a fluid
 * field shrinks to nothing without it). inactive: a disabled copy, which WCAG 1.4.3 exempts from text contrast.
 */
export function Labelled({ label, children, width, inactive }: { label: string; children: ReactNode; width?: number; inactive?: boolean }) {
  return (
    <div data-inactive={inactive ? '' : undefined} style={{ display: 'flex', flexDirection: 'column', alignItems: width ? 'stretch' : 'flex-start', gap: 8, ...(width ? { width } : {}) }}>
      <span style={caption}>{label}</span>
      {children}
    </div>
  );
}
