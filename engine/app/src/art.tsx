// Logos and small pictures: what each source and each output looks like, so a choice reads at a glance (New project,
// Welcome, a project's source). Drawn here as SVG (nothing loads from the internet); colours that follow the theme
// come from classes in app.css (.art-*).
import type { ReactNode } from 'react';

/** Figma's mark. */
export function FigmaLogo({ size = 24 }: { size?: number }) {
  return (
    <svg width={size * (38 / 57)} height={size} viewBox="0 0 38 57" aria-hidden="true" focusable="false">
      <path fill="#1abcfe" d="M19 28.5a9.5 9.5 0 1 1 19 0 9.5 9.5 0 0 1-19 0z" />
      <path fill="#0acf83" d="M0 47.5A9.5 9.5 0 0 1 9.5 38H19v9.5a9.5 9.5 0 1 1-19 0z" />
      <path fill="#ff7262" d="M19 0v19h9.5a9.5 9.5 0 1 0 0-19H19z" />
      <path fill="#f24e1e" d="M0 9.5A9.5 9.5 0 0 0 9.5 19H19V0H9.5A9.5 9.5 0 0 0 0 9.5z" />
      <path fill="#a259ff" d="M0 28.5A9.5 9.5 0 0 0 9.5 38H19V19H9.5A9.5 9.5 0 0 0 0 28.5z" />
    </svg>
  );
}

/** React's atom. */
export function ReactLogo({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.89} viewBox="-11.5 -10.23 23 20.46" aria-hidden="true" focusable="false">
      <circle r="2.05" fill="#149eca" />
      <g stroke="#149eca" strokeWidth="1" fill="none">
        <ellipse rx="11" ry="4.2" />
        <ellipse rx="11" ry="4.2" transform="rotate(60)" />
        <ellipse rx="11" ry="4.2" transform="rotate(120)" />
      </g>
    </svg>
  );
}

/** Web Components: a custom element, </>, in a hexagon. */
export function WebComponentsLogo({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 1.6 21 6.8v10.4L12 22.4 3 17.2V6.8z" fill="#2a9d8f" />
      <path d="M9.6 8.6 6.4 12l3.2 3.4M14.4 8.6l3.2 3.4-3.2 3.4M12.9 7.8l-1.8 8.4" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

/** Storybook's bookmark. */
export function StorybookLogo({ size = 24 }: { size?: number }) {
  return (
    <svg width={size * 0.8} height={size} viewBox="0 0 20 25" aria-hidden="true" focusable="false">
      <path d="M1.2 1.7 16.6.7a2 2 0 0 1 2.1 2v19.8a2 2 0 0 1-2.1 2L1.9 23.8A1.9 1.9 0 0 1 .1 22L0 3.6a1.9 1.9 0 0 1 1.2-1.9z" fill="#ff4785" />
      <path d="M14.3.8 14.2 4l1.1-.9 1 .8V.7z" fill="#fff" />
      <path d="M11.6 9.3c0-.5-3.1-.6-3.1.1 0 1.9 5.9 1.7 5.9 5.6 0 2.4-2 3.8-4.4 3.8-2.6 0-4.6-1.2-4.5-4.3 0-.4 2.1-.4 2.1 0 0 1.9 2.5 1.9 2.5.2 0-1.9-5.8-1.7-5.8-5.6 0-2.4 1.8-3.7 4.1-3.7 2.5 0 4.2.8 4.2 3.9z" fill="#fff" />
    </svg>
  );
}

/** A tile's picture: a soft panel with a scene and, at its corner, the logo of where it comes from. */
function Scene({ tone, badge, children }: { tone: 'blue' | 'violet' | 'green' | 'teal'; badge?: ReactNode; children: ReactNode }) {
  return (
    <span className={`art art-${tone}`}>
      <svg className="art-scene" viewBox="0 0 200 104" aria-hidden="true" focusable="false">{children}</svg>
      {badge && <span className="art-badge">{badge}</span>}
    </span>
  );
}

/** A Figma design system: a library of components. */
export function DesignSystemArt() {
  return (
    <Scene tone="blue" badge={<FigmaLogo size={22} />}>
      <rect className="art-card" x="34" y="14" width="132" height="76" rx="8" />
      <rect className="art-accent" x="46" y="26" width="44" height="14" rx="7" />
      <rect className="art-line" x="98" y="26" width="56" height="14" rx="4" />
      <rect className="art-soft" x="46" y="48" width="22" height="12" rx="6" />
      <circle className="art-accent" cx="62" cy="54" r="4" />
      <rect className="art-line" x="76" y="48" width="78" height="12" rx="4" />
      <rect className="art-soft" x="46" y="68" width="36" height="12" rx="3" />
      <rect className="art-soft" x="88" y="68" width="30" height="12" rx="3" />
      <rect className="art-soft" x="124" y="68" width="30" height="12" rx="3" />
    </Scene>
  );
}

/** One Figma screen: a frame with the parts it repeats. */
export function ScreenArt() {
  return (
    <Scene tone="violet" badge={<FigmaLogo size={22} />}>
      <rect className="art-card" x="60" y="8" width="80" height="90" rx="8" />
      <rect className="art-accent" x="70" y="18" width="34" height="6" rx="3" />
      <rect className="art-soft" x="70" y="30" width="60" height="22" rx="4" />
      <rect className="art-line" x="70" y="58" width="60" height="6" rx="3" />
      <rect className="art-line" x="70" y="68" width="44" height="6" rx="3" />
      <rect className="art-accent" x="70" y="80" width="28" height="10" rx="5" />
      <rect className="art-dash" x="66" y="26" width="68" height="30" rx="6" />
    </Scene>
  );
}

/** A website: a browser window. */
export function WebsiteArt() {
  return (
    <Scene tone="green" badge={<span className="art-globe"><svg width="18" height="18" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M480-80q-82 0-155-31.5t-127.5-86Q143-252 111.5-325T80-480q0-83 31.5-155.5t86-127Q252-817 325-848.5T480-880q83 0 155.5 31.5t127 86q54.5 54.5 86 127T880-480q0 82-31.5 155t-86 127.5q-54.5 54.5-127 86T480-80Zm0-82q26-36 45-75t31-83H404q12 44 31 83t45 75Zm-104-16q-18-33-31.5-68.5T322-320H204q29 50 72.5 87t99.5 55Zm208 0q56-18 99.5-55t72.5-87H638q-9 38-22.5 73.5T584-178ZM170-400h136q-3-20-4.5-39.5T300-480q0-21 1.5-40.5T306-560H170q-5 20-7.5 39.5T160-480q0 21 2.5 40.5T170-400Zm216 0h188q3-20 4.5-39.5T580-480q0-21-1.5-40.5T574-560H386q-3 20-4.5 39.5T380-480q0 21 1.5 40.5T386-400Zm268 0h136q5-20 7.5-39.5T800-480q0-21-2.5-40.5T790-560H654q3 20 4.5 39.5T660-480q0 21-1.5 40.5T654-400Zm-16-240h118q-29-50-72.5-87T584-782q18 33 31.5 68.5T638-640Zm-234 0h152q-12-44-31-83t-45-75q-26 36-45 75t-31 83Zm-200 0h118q9-38 22.5-73.5T376-782q-56 18-99.5 55T204-640Z" /></svg></span>}>
      <rect className="art-card" x="24" y="12" width="152" height="82" rx="8" />
      <rect className="art-soft" x="24" y="12" width="152" height="16" rx="8" />
      <circle className="art-dot" cx="36" cy="20" r="3" /><circle className="art-dot" cx="46" cy="20" r="3" /><circle className="art-dot" cx="56" cy="20" r="3" />
      <rect className="art-line" x="70" y="17" width="90" height="6" rx="3" />
      <rect className="art-accent" x="38" y="38" width="60" height="8" rx="4" />
      <rect className="art-line" x="38" y="52" width="80" height="5" rx="2.5" />
      <rect className="art-line" x="38" y="61" width="64" height="5" rx="2.5" />
      <rect className="art-accent" x="38" y="74" width="34" height="11" rx="5.5" />
      <rect className="art-soft" x="128" y="38" width="36" height="46" rx="5" />
    </Scene>
  );
}

/** A folder that is already a ds-sync project. */
export function FolderArt() {
  return (
    <Scene tone="teal">
      <path className="art-accent" d="M58 24h30l8 10h46a6 6 0 0 1 6 6v46a6 6 0 0 1-6 6H58a6 6 0 0 1-6-6V30a6 6 0 0 1 6-6z" />
      <rect className="art-card" x="62" y="42" width="76" height="42" rx="4" />
      <rect className="art-line" x="70" y="52" width="48" height="5" rx="2.5" />
      <rect className="art-line" x="70" y="62" width="36" height="5" rx="2.5" />
    </Scene>
  );
}

/** The output's picture: React, Web Components or both. */
export function TargetArt({ targets, size = 32 }: { targets: 'react' | 'web-components' | 'both'; size?: number }) {
  return (
    <span className="target-art">
      {targets !== 'web-components' && <ReactLogo size={size} />}
      {targets !== 'react' && <WebComponentsLogo size={size} />}
    </span>
  );
}
