# Low-level design (LLD)

> Modules, data models, files, interfaces and the main algorithms. The big picture: [HLD.md](HLD.md). Per feature, with sequence diagrams: [features/](features/README.md).

## 1. Repository layout

```text
ds-to-storybook/
├─ engine/                  the npm package @shivanshu.mathur/ds-sync
│  ├─ src/                  CLI and engine (TypeScript, run by tsx in development, tsc → dist/ for release)
│  ├─ app/                  the ds-sync app (React + Material 3), built into studio/app/
│  ├─ claude-plugin/        Claude Code plugin: skills, hooks
│  ├─ schemas/              JSON schemas (decisions, AI proposals, fix proposals)
│  ├─ archetypes/ standards/ references/   behaviour packs and documentation standards
│  ├─ brain/prior.json      the brain's shipped prior (counts only)
│  ├─ templates/            GitHub workflow template
│  └─ test/                 Vitest suite (55 files, 386 tests)
├─ plugin/                  Figma plugin (code.js, ui.html, manifest.json)
├─ docs/                    user and technical documentation
└─ production-platform/     product plan, ADRs, hard-test results
```

## 2. Engine modules

```mermaid
flowchart LR
  subgraph read[Read]
    figma[figma/<br/>client, export]
    discover[discover/]
    ir[ir/<br/>extract, build, project]
  end
  subgraph decide[Decide]
    decisions[decisions/]
    review[review/]
    ai[ai/<br/>interpret, usage, codemap]
  end
  subgraph make[Generate]
    generate[generate/<br/>index, templates, wc, styles,<br/>tokens, fonts, icons, docs, agents]
    drupal[generate/drupal/]
    docspec[docspec/]
  end
  subgraph verify[Verify]
    check[check/<br/>manifest, style, compare, findings, fixes, loop]
    visual[visual/]
    brain[brain/<br/>signature, arms, policy, memory, ai]
    quality[quality/ audit/ docs/]
  end
  subgraph sync[Sync and serve]
    changes[changes/<br/>changes, triage]
    studio[studio/<br/>server, jobs, project, store, changesets]
    agents[agents/lookup]
  end
  figma --> discover --> ir --> generate
  decisions --> generate
  review --> ai --> decisions
  generate --> check --> brain --> decisions
  generate --> visual --> quality
  check --> quality
  generate --> drupal
  ir --> changes
  studio --> generate
```

| Module | Responsibility | Key files |
| --- | --- | --- |
| `figma/` | Read Figma from the REST API or a plugin export, through one interface | `client.ts`, `export.ts` (`ExportReader`) |
| `discover/` | Find component sets, classify frames, choose a template per component | `discover.ts` |
| `ir/` | Normalized, deterministic snapshot of what the generator needs; multi-file project view | `extract.ts`, `build.ts`, `project.ts`, `types.ts` |
| `decisions/` | The judgement file: validate, apply, accept/reject, style fixes, lessons | `decisions.ts` |
| `generate/` | Components, CSS, stories, docs pages, tokens, fonts, icons, foundations, agent files, project files | `index.ts`, `templates/generic.ts`, `styles.ts`, `project.ts` |
| `generate/wc/` | The same model rendered as Lit Web Components | `components.ts`, `project.ts`, packs |
| `generate/drupal/` | SDC theme, showcase module, parity check | `index.ts`, `parity.ts` |
| `check/` | Layer-by-layer measurement against Figma, findings, fixes, the fix loop | `manifest.ts`, `style.ts`, `compare.ts`, `findings.ts`, `fixes.ts`, `loop.ts` |
| `brain/` | Which fix strategy to try, learnt from rewards; memory, prior, sharing, AI arm | `policy.ts`, `memory.ts`, `arms.ts`, `signature.ts`, `ai.ts` |
| `visual/` | Figma's render against Storybook's, pixel by pixel, with a cause | `visual.ts`, `browser.ts` |
| `quality/`, `audit/`, `docs/`, `docspec/` | Gates, scorecards, docs standard checks | `quality.ts`, `audit.ts`, `lint.ts`, `check.ts` |
| `changes/` | What changed between Figma versions; may it merge on its own | `changes.ts`, `triage.ts` |
| `studio/` | Local app server, job runner, projects, change sets, profile, SQLite store | `server.ts`, `jobs.ts`, `project.ts`, `changesets.ts`, `store.ts` |
| `agents/` | Lookups for AI agents; `agents init` | `lookup.ts` |
| `code/`, `enhance/`, `eval/` | Code mode: map Figma to an existing code library; add to existing stories; compare APIs | `map.ts`, `api.ts`, `existing.ts`, `eval.ts` |

## 3. Core data models

```mermaid
classDiagram
  class FigmaIR {
    fileKey, version
    components: IRComponentSet[]
    variables: IRVariable map
    missing[]
  }
  class IRComponentSet {
    name, key, properties[]
    variants: IRVariant[]
    docs: IRDocBlock[]
  }
  class DecisionsFile {
    sets: name → SetDecision
    fixes: set → styles StyleFix[], accepted[]
    lessons[]
  }
  class StyleFix {
    id, layer, variant, property, value
    findings[], arm, by, status
  }
  class Finding {
    id, dimension, component, variant, layer
    property, expected, actual
    class, fix, status, reason
  }
  class Episode {
    signature, arm, outcome, reward
    ids[], engine, figma, round, date
  }
  class Policy {
    arms: signature → arm → successes, failures
  }
  class Contract {
    designSystem, components[]
    props, accuracy per component
  }
  FigmaIR "1" o-- "*" IRComponentSet
  DecisionsFile "1" o-- "*" StyleFix
  StyleFix "*" --> "*" Finding : closes
  Episode "*" --> "1" StyleFix : tried
  Policy "1" <-- "*" Episode : aggregated from
```

| Model | Defined in | Written to |
| --- | --- | --- |
| `FigmaIR` | `ir/types.ts` | `.ds-sync/figma-ir.auto.json` (+ `ir-history/`) |
| `Discovery` / plan | `discover/discover.ts` | `.ds-sync/discovery.json`, `discovery.md` |
| `DecisionsFile` | `decisions/decisions.ts`, `schemas/decisions.schema.json` | `ds-sync.decisions.json` (`sets`, `fixes`, `lessons`) |
| Check manifest | `check/manifest.ts` | `.ds-sync/check/manifest.json` |
| `Finding`, `Accuracy` | `check/findings.ts` | `.ds-sync/check/findings.json`, `<storybook>/ACCURACY.md` |
| `Episode`, policy | `brain/memory.ts`, `brain/policy.ts` | `.ds-sync/brain/episodes.jsonl`, `policy.json` |
| Visual results | `visual/visual.ts` | `.ds-sync/visual/summary.json`, `report.html` |
| `DocSpec` | `docspec/types.ts` | `<storybook>/docspec/*.json` |
| Contract | `generate/agents.ts` | `<storybook>/contract.json`, `AGENTS.md` |
| Quality | `quality/quality.ts` | `<storybook>/QUALITY.md`, `quality.json` |
| Change set | `studio/changesets.ts`, `studio/store.ts` | `~/.ds-sync/studio.db` |

## 4. Files in a project

```text
my-design-system/
├─ ds-sync.config.json        what to read and what to generate
├─ ds-sync.decisions.json     names, roles, usage, style fixes, accepts (with who and why)
├─ ds-sync.baseline.json      the last approved sync
├─ figma-export.zip           the plugin export (or FIGMA_TOKEN in .env)
├─ .env                       keys, git-ignored
├─ .ds-sync/
│  ├─ figma-ir.auto.json      IR cache
│  ├─ discovery.md            what was found and how it is built
│  ├─ check/                  manifest.json, findings.json, style.json, ledger.json, engine-report.json
│  ├─ brain/                  episodes.jsonl, policy.json, promote.md, share.json, ai/
│  ├─ visual/                 summary.json, report.html, per-variant images
│  └─ baseline/               the approved export
├─ storybook/                 generated React Storybook
│  ├─ src/components/<Name>/  <Name>.tsx, .module.css, .stories.tsx, docs
│  ├─ src/tokens/             tokens.css (+ modes), tokens.json
│  ├─ .storybook/             config, modes, test-report.ts
│  ├─ contract.json AGENTS.md ACCURACY.md QUALITY.md GENERATION-REPORT.md
│  └─ visual-manifest.json docspec/ scorecard.json
├─ storybook-web-components/  same, as Lit elements (+ custom-elements.json, dist/ after build:lib)
└─ drupal/                    <theme>/ and ds_sync_showcase/
```

## 5. Interfaces

**CLI:** one binary, `ds-sync <command>`.

| Group | Commands |
| --- | --- |
| Set up | `init`, `studio [folder]` |
| Read | `discover`, `extract`, `status`, `changes`, `triage` |
| Make | `generate`, `drupal`, `enhance apply` |
| Verify | `check [--fix] [--ai]`, `visual`, `quality`, `audit`, `docs lint`, `docs check`, `drupal check`, `eval` |
| Learn | `brain status \| share \| prior \| reset` |
| Decide (AI optional) | `review`, `interpret`, `usage`, `map`, `decisions validate \| accept \| reject` |
| Agents | `component <Name>`, `components`, `tokens [query]`, `agents init`, `agent-test` |

**Studio HTTP** (127.0.0.1 only):
- `/api/*` needs the session token from the printed link. It serves projects, state, run/stop jobs, events (server-sent), settings, keys (write only), setup, export upload and proposals.
- `/plugin/*` is for the Figma plugin: pair, status, baseline and changes. Its bearer token comes from pairing.

**Claude Code:** `claude -p` with a skill and a JSON schema. Calls are capped by `--budget` (per call) and `--budget-total` (per run).

## 6. Key algorithms

### 6.1 Generation: one model, two renderers

```mermaid
flowchart LR
  set[IR component set] --> t{template<br/>from discovery<br/>or decision}
  t -->|action, checkbox, radio,<br/>disclosure, dialog, input| pack[Behaviour pack<br/>WAI-ARIA pattern]
  t -->|anything else| generic[Generic template<br/>from the layer tree]
  pack --> model[Component model<br/>props, layers, CSS]
  generic --> model
  model --> react[React + CSS Modules]
  model --> wc[Lit Web Component]
  model --> stories[Stories, docs page,<br/>Figma Variants story]
  model --> manifest[Check manifest<br/>expected values per layer]
```

Every rendered layer carries `data-layer`, so the check can find it. CSS values come from Figma variables where bound (CSS custom properties), otherwise from the raw value.

### 6.2 The fix loop

```mermaid
stateDiagram-v2
  [*] --> Measure
  Measure --> Decide: open findings
  Decide --> Act: arm per finding group
  Decide --> Report: nothing left to try
  Act --> Regenerate: write StyleFixes
  Regenerate --> Remeasure
  Remeasure --> Reward: compare before/after
  Reward --> Measure: keep winners, remove losers,<br/>record episodes
  Measure --> Report: accurate, idle, or round limit
  Report --> [*]
```

**Reward per fix:**
- kept with all its findings closed: +1, or a share for those closed;
- no change: −1;
- a new difference (regression): −2;
- reverted later by a person: −3.

**Choice:** UCB1 over Beta means per (signature, arm).

**Skip rules:**
- an arm is skipped after ≥5 weighted failures with <15% success;
- the prior alone rules an arm out at ≥20 tries with <5% success, unless the project has seen it work.

**Memory:**
- a failure on the same finding ids (same engine and Figma versions) is not repeated;
- the arm that won on them before is tried first.

### 6.3 Comparing values

| Property | Rule |
| --- | --- |
| Sizes, positions, spacing | Within 0.5 px |
| Colours | Within 2/255 per channel and 0.02 alpha |
| Strokes | Effective width per side within 0.5 px, then the colour; a fully transparent stroke counts as none |
| Shadows | Parsed lists: offset, blur and spread within 1 px, then the colour |
| Radius | Within 0.5 px; at or above half the box, any value draws the same pill |
| Pixels | pixelmatch at a 0.1 threshold; ≤2% of pixels and ≤1 px of size = match; otherwise a cause: size, offset, anti-aliasing, colour, other |

## 7. Errors and limits

| Situation | Behaviour |
| --- | --- |
| No Figma renders in the export | `visual` stops, says how to export with renders |
| Storybook stops between check rounds | `check` starts it again |
| Vitest's JSON report too large | The generated reporter writes it module by module, with capped messages |
| A fix changes nothing or breaks something | Removed in the same round, recorded as an episode |
| AI budget reached | The run stops calling Claude; what is left goes to a person |
| A Figma value the browser cannot show (missing font) | Finding explained as `renderer`, not open |

## 8. Testing

- **Unit and integration:** `cd engine && npx vitest run` (386 tests). It covers the IR, templates, WC, Drupal output, the check and the brain (with a fake measure), AI (with a scripted runner), the studio (HTTP, jobs, change sets), the multi-file view and the release packaging.
- **End to end on real systems:** [TEST-EVERY-FEATURE.md](../TEST-EVERY-FEATURE.md). Measured results: [13-hard-test.md](../../production-platform/13-hard-test.md).
