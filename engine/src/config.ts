import { dirname, resolve } from 'node:path';

import type { GenerateConfig } from './generate/index.ts';
import { expandHome, readJson } from './util/core.ts';

/**
 * How a Figma component property maps to code:
 * - "propName": maps to that prop
 * - null: intentionally has no code equivalent (reported as info)
 * - false: a confirmed code gap — code should support it but does not (reported as a warning)
 */
export type PropMapEntry = string | null | false;

/** Role of a Figma variant axis. `state` axes become states, not props. */
export type AxisRole = 'variant' | 'state';

export interface ComponentTarget {
  /** Stable id of the spec, e.g. "ds.button". */
  id: string;
  archetype: string;
  figma: {
    page: string;
    componentSet: { id: string; name: string };
    docFrames?: string[];
  };
  /** Code to compare against (drift report). Optional: discovered components have none. */
  code?: {
    /** Path inside the repo. */
    file: string;
    export: string;
    stories?: string;
    css?: string;
    mdx?: string;
  };
  /** Figma property name (without the #id suffix) -> code prop name. */
  propMap?: Record<string, PropMapEntry>;
  /** Figma variant axis name -> role. Axes named State/Interaction default to `state`. */
  axisRoles?: Record<string, AxisRole>;
  /** Figma state value -> code expression, e.g. {"Disabled": "disabled", "Error-Selected": "error+checked"}. */
  stateMap?: Record<string, string | null>;
}

/** What a Figma file holds in a project of several: generated in this order (foundations first). */
export const FILE_ROLES = ['foundations', 'components', 'icons', 'patterns'] as const;
export type FileRole = (typeof FILE_ROLES)[number];

/** One Figma file of a project (figma.files). */
export interface FigmaFileRef {
  /** Short id, used in reports and token precedence, e.g. "core". */
  id: string;
  role: FileRole;
  fileKey: string;
  /** Its ds-sync plugin export; read instead of the REST API when present. */
  export?: string;
}

export interface Config {
  figma: {
    /** The file (or, with files, the primary components file: its name and version label the Storybook). */
    fileKey: string;
    apiBase?: string;
    /** A ds-sync Figma plugin export (figma-export.zip): read instead of the REST API when present. */
    export?: string;
    /** Several Figma files, one design system: foundations, components, icons, patterns. Read each as today and
     * generate one Storybook from all of them (library instances found by component key). */
    files?: FigmaFileRef[];
    /** File ids, first wins, when two files define a token of one name differently (default: role order). */
    tokenPrecedence?: string[];
    /** Two files with a component of one name: stop (error, the default) or keep the first file's (prefer-first). */
    duplicates?: 'error' | 'prefer-first';
  };
  /** Existing code repo to compare against (drift report). Optional for generation. */
  repo?: {
    path: string;
    /** Exported Figma variables (repo-relative), used when the Variables REST API is unavailable. */
    figmaVariables?: string;
    /** CSS files that define token custom properties (repo-relative). */
    tokenCss?: string[];
  };
  /** Hand-mapped components for the drift report. Optional. */
  components?: ComponentTarget[];
  /** Scenario 2: generate a fresh Storybook project from Figma. */
  generate?: GenerateConfig;
  /** ds-sync agent-test: can an AI agent rebuild the design system's example screens with it? Runs only on demand. */
  agentTest?: {
    /** Figma frames to rebuild (node ids or names). Default: the example frames named "Example ..." or "Examples ...". */
    screens?: string[];
    /** Claude model (default sonnet). */
    model?: string;
    /** Spending cap per screen and run, in USD (default 0.5). */
    budget?: number;
  };
  /** The scheduled sync workflow (.github/workflows/ds-sync.yml). */
  sync?: {
    /** Figma updates that may merge without a person (ds-sync triage). Empty (the default): every update waits for review. */
    autoMerge?: {
      /** Change kinds that are safe on their own, e.g. ["styles", "content", "docs"]. Breaking API changes never are. */
      kinds?: ('added' | 'removed' | 'api' | 'variants' | 'styles' | 'content' | 'docs')[];
    };
    /** Ask Claude for names and descriptions of new or changed components (needs ANTHROPIC_API_KEY); a person accepts them. */
    interpret?: boolean;
    /** Spending cap per component for that, in USD (default 0.5). */
    interpretBudget?: number;
  };
}

export interface LoadedConfig extends Config {
  components: ComponentTarget[];
  /** Absolute directory the config file lives in. */
  baseDir: string;
  /** Absolute repo path ("" when no repo is configured). */
  repoDir: string;
}

export function loadConfig(path: string): LoadedConfig {
  const abs = resolve(path);
  const config = readJson<Config>(abs);
  if (config.figma?.files?.length) {
    checkFiles(path, config.figma);
    config.figma.fileKey ||= primaryFile(config.figma.files).fileKey;
  }
  if (!config.figma?.fileKey) throw new Error(`${path}: figma.fileKey is required`);
  const baseDir = dirname(abs);
  return {
    ...config,
    components: config.components ?? [],
    baseDir,
    repoDir: config.repo?.path ? resolve(baseDir, expandHome(config.repo.path)) : '',
  };
}

/** Accepts a Figma link or a bare file key. */
export function parseFigmaFileKey(input: string): string | undefined {
  const s = input.trim();
  const m = /figma\.com\/(?:design|file|proto)\/([A-Za-z0-9]{10,})/.exec(s);
  if (m) return m[1];
  return /^[A-Za-z0-9]{10,}$/.test(s) ? s : undefined;
}

function checkFiles(path: string, f: Config['figma']): void {
  const files = f.files!;
  const ids = new Set<string>();
  for (const [i, x] of files.entries()) {
    const at = `${path}: figma.files[${i}]`;
    if (!x || typeof x.id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(x.id)) throw new Error(`${at}.id must be a short name (letters, digits, - or _).`);
    if (ids.has(x.id)) throw new Error(`${at}.id "${x.id}" is used twice.`);
    ids.add(x.id);
    if (!(FILE_ROLES as readonly string[]).includes(x.role)) throw new Error(`${at}.role must be one of ${FILE_ROLES.join(', ')}.`);
    if (typeof x.fileKey !== 'string' || !x.fileKey) throw new Error(`${at}.fileKey is required.`);
  }
  if (new Set(files.map((x) => x.fileKey)).size !== files.length) throw new Error(`${path}: figma.files names one Figma file twice.`);
  for (const id of f.tokenPrecedence ?? []) if (!ids.has(id)) throw new Error(`${path}: figma.tokenPrecedence names "${id}", which is not in figma.files.`);
  if (f.duplicates !== undefined && f.duplicates !== 'error' && f.duplicates !== 'prefer-first') throw new Error(`${path}: figma.duplicates must be "error" or "prefer-first".`);
}

/** The file whose name and version label the Storybook: the first components file (else the first file). */
export const primaryFile = (files: FigmaFileRef[]): FigmaFileRef => files.find((x) => x.role === 'components') ?? files[0]!;

/** The project's Figma files in build order (foundations, components, icons, patterns; config order within a role).
 * One file (no figma.files): that file as the only components file. */
export function figmaFiles(c: Pick<Config, 'figma'>): FigmaFileRef[] {
  if (!c.figma.files?.length) return [{ id: 'main', role: 'components', fileKey: c.figma.fileKey, ...(c.figma.export ? { export: c.figma.export } : {}) }];
  return c.figma.files.map((x, i) => ({ x, i })).sort((a, b) => FILE_ROLES.indexOf(a.x.role) - FILE_ROLES.indexOf(b.x.role) || a.i - b.i).map(({ x }) => x);
}
