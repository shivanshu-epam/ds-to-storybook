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

export interface Config {
  figma: {
    fileKey: string;
    apiBase?: string;
    /** A ds-sync Figma plugin export (figma-export.zip): read instead of the REST API when present. */
    export?: string;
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
