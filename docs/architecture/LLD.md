# Low-level design (LLD)

> Modules, data models, files, interfaces and the main algorithms. Engine 0.4.0, 14 Dec 2026.
> - The big picture, layers and main calls: [HLD.md](HLD.md).
> - Per feature, with sequence diagrams: [features/](features/README.md).

## 1. Repository layout

```text
ds-to-storybook/
├─ engine/                  the npm package @shivanshu.mathur/ds-sync
│  ├─ src/                  CLI and engine (TypeScript, run by tsx in development, tsc → dist/ for release)
│  ├─ app/                  the ds-sync app (React 18 + Wix Design System, Vite), built into studio/app/
│  ├─ claude-plugin/        Claude Code plugin: skills, hooks
│  ├─ schemas/              JSON schemas (decisions, AI proposals, fix proposals)
│  ├─ archetypes/ standards/ references/   behaviour packs and documentation standards
│  ├─ brain/prior.json      the brain's shipped prior (counts only)
│  ├─ templates/            GitHub workflow template
│  ├─ figma-plugin/         a copy of plugin/, made by the build, shipped in the package
│  └─ test/                 Vitest suite (66 files, 525 tests)
├─ plugin/                  Figma plugin (code.js, ui.html, manifest.json)
├─ docs/                    user and technical documentation
└─ production-platform/     product plan, ADRs, hard-test results
```

## 2. Engine modules

```mermaid
flowchart LR
  subgraph read[Read]
    figma[figma/<br/>client, export]
    website[website/<br/>crawl, build, understand]
    fromscreen[fromscreen/<br/>screen]
    discover[discover/]
    ir[ir/<br/>extract, build, project]
  end
  subgraph decide[Decide]
    decisions[decisions/]
    review[review/]
    ai[ai/<br/>interpret, usage, codemap,<br/>verdicts, autoaccept, connect]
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
    agenttest[agenttest/]
  end
  figma --> discover --> ir --> generate
  website -->|figma-export.zip| figma
  fromscreen -->|screen-export.zip| figma
  check --> ai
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
| `website/` | A website as a design system: read pages in Chromium (computed styles, real SVG icons, a screenshot per look), group looks into component sets, write the same export the plugin writes; optional AI naming, cached by a hash of the reading | `crawl.ts`, `build.ts`, `understand.ts`, `intro.ts`, `wording.ts` |
| `fromscreen/` | One Figma screen's components: the sets its instances use, and the parts it repeats that are not components yet | `screen.ts` |
| `discover/` | Find component sets, classify frames, choose a template per component | `discover.ts` |
| `ir/` | Normalized, deterministic snapshot of what the generator needs; multi-file project view | `extract.ts`, `build.ts`, `project.ts`, `types.ts` |
| `decisions/` | The judgement file: validate, apply, accept/reject, style fixes, lessons | `decisions.ts` |
| `generate/` | Components, CSS, stories, docs pages, guides, tokens, fonts, icons, foundations, agent files, project files, the release (version and changelog); writes them keeping hand edits (kept, merged with `git merge-file`, or set aside in `.ds-sync/incoming/`) and the package's publishing fields | `index.ts`, `templates/generic.ts`, `styles.ts`, `project.ts`, `handedits.ts`, `release.ts` |
| `generate/wc/` | The same model rendered as Lit Web Components | `components.ts`, `project.ts`, packs |
| `generate/drupal/` | SDC theme, showcase module, parity check | `index.ts`, `parity.ts` |
| `check/` | Layer-by-layer measurement against Figma, findings, fixes, the fix loop | `manifest.ts`, `style.ts`, `compare.ts`, `findings.ts`, `fixes.ts`, `loop.ts` |
| `brain/` | Which fix strategy to try, learnt from rewards; memory, prior, sharing, AI arm | `policy.ts`, `memory.ts`, `arms.ts`, `signature.ts`, `ai.ts` |
| `visual/` | Figma's render against Storybook's, pixel by pixel, with a cause | `visual.ts`, `browser.ts` |
| `quality/`, `audit/`, `docs/`, `docspec/` | Gates, scorecards, docs standard checks | `quality.ts`, `audit.ts`, `lint.ts`, `check.ts` |
| `changes/` | What changed between Figma versions; may it merge on its own | `changes.ts`, `triage.ts` |
| `ai/` | Every Claude call: `claude -p` with a skill, a JSON schema, `--model sonnet --strict-mcp-config` and a cap. Interpretation, usage drafts, code maps, verdicts on differences, the auto-accept rules, the connection test | `interpret.ts` (`aiArgs`, `AI_MODEL`), `verdicts.ts`, `autoaccept.ts`, `usage.ts`, `codemap.ts`, `connect.ts` |
| `studio/` | Local app server and everything behind it | `server.ts` (routes, SSE, job queue), `http.ts` (Host/Origin/token checks), `plugin-api.ts` (`/plugin/*`), `jobs.ts` (runner, Storybook process), `project.ts` (state, job plans), `changesets.ts`, `store.ts` (SQLite), `profile.ts` (settings, AI caps), `renders.ts` (Figma renders for thumbnails), `fingerprint.ts` (what the plugin reviewed), `folders.ts` (folder picker), `launcher.ts` (Desktop file) |
| `agenttest/` | Can an agent rebuild the design system's example screens with it: builds, on-system, looks right, accessible | `agenttest.ts` |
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
| What a build wrote, and the hand edits it kept | `generate/handedits.ts` | `<storybook>/.ds-sync/written.json`, `.ds-sync/base/`, `.ds-sync/incoming/`, `.ds-sync/hand-edits.json` |
| Quality | `quality/quality.ts` | `<storybook>/QUALITY.md`, `quality.json` |
| AI verdicts | `ai/verdicts.ts` | `.ds-sync/check/verdicts.json`, `verdicts/` (evidence per variant) |
| Website reading | `website/crawl.ts`, `website/understand.ts` | `.ds-sync/website/` (`understanding.json` keyed by a hash of the reading) |
| Release history | `generate/release.ts` | `<storybook>/changelog.json`, `CHANGELOG.md`, the Changelog guide |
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
│  ├─ check/                  manifest.json, findings.json, style.json, ledger.json, verdicts.json, engine-report.json
│  ├─ brain/                  episodes.jsonl, policy.json, promote.md, share.json, ai/
│  ├─ visual/                 summary.json, report.html, per-variant images
│  ├─ website/                a website's reading and its AI naming (website projects)
│  └─ baseline/               the approved export
├─ storybook/                 generated React Storybook
│  ├─ src/components/<Name>/  <Name>.tsx, .module.css, .stories.tsx, docs
│  ├─ src/tokens/             tokens.css (+ modes), tokens.json
│  ├─ .storybook/             config, modes, test-report.ts
│  ├─ src/guides/             Introduction, Installation, How to use, Theming, For AI agents, Component status, Changelog
│  ├─ .ds-sync/               written.json, base/, incoming/, hand-edits.json (hand edits kept across syncs)
│  ├─ package.json changelog.json CHANGELOG.md
│  ├─ contract.json AGENTS.md ACCURACY.md QUALITY.md GENERATION-REPORT.md
│  └─ visual-manifest.json docspec/ scorecard.json
├─ storybook-web-components/  same, as Lit elements (+ custom-elements.json, dist/ after build:lib)
└─ drupal/                    <theme>/ and ds_sync_showcase/
```

## 5. Interfaces

**CLI:** one binary, `ds-sync <command>`.

| Group | Commands |
| --- | --- |
| Set up | `init`, `studio [folder]`, `launcher` |
| Read | `discover`, `extract`, `status`, `changes`, `triage`, `from-website <url>`, `from-screen <link>` |
| Make | `generate`, `drupal`, `enhance apply` |
| Verify | `check [--fix] [--ai]`, `visual`, `quality`, `audit`, `docs lint`, `docs check`, `drupal check`, `eval` |
| Learn | `brain status \| share \| prior \| reset` |
| Decide (AI optional) | `review`, `interpret`, `usage`, `judge`, `map`, `decisions validate \| accept \| reject` |
| Agents | `component <Name>`, `components`, `tokens [query]`, `agents init`, `agent-test` |

**Studio HTTP** (`node:http`, 127.0.0.1 only, port 4600 or the next free one up to 4609):

| Route | Method | Auth | What |
| --- | --- | --- | --- |
| `/`, `/assets/*` | GET | none | The built app |
| `/api/events` | GET | session token (query) | Server-sent events: job steps, progress, log lines, state changes |
| `/api/projects`, `/api/activity`, `/api/jobs`, `/api/settings`, `/api/folders`, `/api/launcher` | GET | session token | Lists and settings |
| `/api/projects`, `/api/settings`, `/api/stop`, `/api/pick-folder`, `/api/launcher` | POST | session token | Add a project, save settings, stop the job, the system folder dialog, write the Desktop file |
| `/api/projects/<id>/state`, `/summary`, `/registry[/<name>]`, `/sync`, `/findings`, `/brain`, `/visual`, `/drupal`, `/agents`, `/jobs`, `/activity`, `/quality/history`, `/changesets[/<id>]`, `/pairing` | GET | session token | One project's views |
| `/api/projects/<id>/run` | POST | session token | Start a job: `{job, options}`; the plan is built in `project.ts` |
| `/api/projects/<id>/export`, `/cover`, `/screen-source`, `/changesets`, `/setup`, `/keys`, `/proposal`, `/ai/test`, `/analyse`, change-set `/decide`, `/apply`, `/discard` | POST | session token | Uploads, setup, keys (write only), proposals, change-set decisions |
| `/files/*`, `/render/*` | GET | session token (cookie or `?t=`, for `<img>`) | Report images and Figma renders |
| `/plugin/hello` | GET | none | `{app: 'ds-sync'}`, so the plugin can find the app on 4600–4609 |
| `/plugin/pair` | POST | pairing code (10 min, once) | Returns the plugin's bearer token |
| `/plugin/status`, `/plugin/summary`, `/plugin/baseline` | GET | plugin token | What the app has, for the plugin's Changes tab |
| `/plugin/changes` | POST | plugin token | A review: the export plus the designer's decisions per component |

Every request is checked in `http.ts`: the Host must be `localhost` or `127.0.0.1`, and no foreign Origin is allowed.

**Jobs:**
- One job runs at a time; others wait in a queue.
- A job is a list of steps. Each step is either a CLI command, spawned in the project folder, or a short task in the server.
- Storybook is a process of its own that outlives jobs (`npx storybook dev --exact-port --ci`).

**Studio store** (`~/.ds-sync/studio.db`, `node:sqlite`, no dependency):

| Table | Rows |
| --- | --- |
| `projects` | id, name, folder |
| `changesets`, `items`, `approvals` | A change set per export, one item per component or variable collection, each decision with who and when |
| `events` | Activity per project |
| `jobs` | Each job, its steps, status and log |
| `quality` | The scores after each run (the trend on Home and Quality) |
| `pairing_codes`, `plugin_tokens` | Plugin pairing (tokens stored as hashes) |
| `settings`, `meta` | Profile, AI caps, theme; schema version |

**The app** (`engine/app/src`):
- **`main.tsx`** mounts `WixDesignSystemProvider`. Its theme is light, dark or the system's.
- **`router.ts`:** hash routes.
  - `#/` is Projects, `#/settings/<page>` is Settings.
  - `#/p/<id>/<tab>`, where the tab is `overview` (shown as Home), `changes`, `components`, `quality`, `activity`, `integrations` or `settings`.
  - Old links (`sync`, `jobs`, `drupal`, `ai`, `agents`, `setup`) redirect.
- **`store.tsx`** holds the projects, the current job and its queue, fed by `/api/events`.
- **`api.ts`** makes typed calls with the session token.
- **`shell.tsx`** draws the sidebar, the top bar with the job chip, the project header with its main action and the ⋯ menu, and the tabs.
- **`screens/*`** has one file per page or part.

**Claude Code:**
- **The call:** `claude -p "/ds-sync:<skill> <evidence file>" --plugin-dir <engine/claude-plugin> --output-format json --json-schema <schema> --allowedTools Read --model sonnet --strict-mcp-config --max-budget-usd <cap>` (`ai/interpret.ts`, `aiArgs`).
  - `--bare` is added in CI with `ANTHROPIC_API_KEY`.
- **The caps:** `--budget` per call and `--budget-total` per run.
  - The app's defaults (`studio/profile.ts`) are $0.30 a call, $0.15 for a verdict, and $2 a run.
- **Hitting a cap:** a result with subtype `error_max_budget_usd` is a call that stopped at its cap. If no call has answered yet, the run stops and says to raise the cap.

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
| An AI call stops at its per-call cap before answering | Reported as "stopped at its cap"; if it was the run's first call, the run stops and says to raise the cap per call (`ai/verdicts.ts`) |
| A person edited a generated file | Kept when the source did not change it; merged with `git merge-file` when both did; set aside in `.ds-sync/incoming/` on a conflict, listed under Changes → Your edits to the code (`generate/handedits.ts`) |
| A Figma value the browser cannot show (missing font) | Finding open as `setup` (not measured yet) until the font loads; a system font no Storybook may ship (`platformFont`: Apple's SF Pro, Microsoft's Segoe UI) leaves it `unmeasured`, out of Checked and Open, its font named, and a variant with a real layer difference is never put down to the font; every family the variants name is loaded before measuring (hidden text included), and a font loaded under another name ("… Variable") counts as loaded and as the same family |
| A size matched only by a fix that pins it (hug or fill in Figma) | Automatic pins are not applied; an accepted one counts as open (`debt: pinned`) |
| A value Figma binds to a variable, set as a fixed value in the CSS | Tokens finding, open (the probe gives every token another value; the value must change) |
| A layer Figma sizes by content that does not hold longer text | Flexibility finding, open (texts three times as long, the story's cell letting go of what the component hugs; the hug chain must contain them, unless a layer Figma sizes above it is already full) |

## 8. Testing

- **Unit and integration:** `cd engine && npx vitest run` (525 tests in 66 files).
  - **Covered:**
    - the IR, templates, WC and Drupal output;
    - the check and the brain, with a fake measure;
    - AI, with a scripted runner: verdicts, caps, auto-accept;
    - websites and screens;
    - the studio: HTTP, jobs, change sets, folders, profile;
    - hand edits, the release and packaging, and the multi-file view.
  - **Types:** `npx tsc --noEmit` in `engine/` and in `engine/app/`.
- **End to end on real systems:** [TEST-EVERY-FEATURE.md](../TEST-EVERY-FEATURE.md). Measured results: [13-hard-test.md](../../production-platform/13-hard-test.md).
