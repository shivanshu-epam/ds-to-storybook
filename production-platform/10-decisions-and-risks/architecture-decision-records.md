# Architecture decision records

Status: **Proposed** (all), awaiting your review. Format: context · options · decision · consequences · cost · what would change it.

---

### ADR-001 — Evolve the studio into a modular monolith

| | |
| --- | --- |
| Context | Local studio works (server, SSE, JobRunner, upload, 14 tests). The platform needs projects, persistence, integrations, better UI |
| Options | A. Evolve the studio · B. New frontend + backend around the engine |
| Decision | **A.** Split `server.ts` into API modules; replace `index.html` with a Vite-built SPA shipped as static files; add storage interfaces; keep the CLI-as-child-process execution model; one image with `server` and `worker` roles |
| Pros | Reuse; local mode stays; fastest to value; no runtime framework |
| Cons | Need discipline on module boundaries |
| Cost | ~16–20 weeks to MVP vs ~26–32 for B |
| Revisit if | Hosted SaaS needs features that a framework (Fastify) clearly simplifies — adopt it for the API layer only |

### ADR-002 — Deployment order: local → customer self-hosted → SaaS

| | |
| --- | --- |
| Context | Decision 8 (24 Nov): no server of ours; customer data (Figma, code, tokens) stays with them |
| Options | SaaS first · self-hosted first · local only |
| Decision | **Local and single-team self-hosted first**; SaaS only on customer demand |
| Consequences | Customers register their own GitHub App; plugin reaches their server domain |
| Revisit if | Pilots reject self-hosting effort |
| Note (8 Dec 2026) | Hosting and sign-in are **parked**. The product works on the customer's machine (CLI and the local app) until the validation and fix loop, profile and settings are done |

### ADR-003 — Git is the record of approved state

| | |
| --- | --- |
| Decision | Config, decisions, registry identity map, baselines and generated code live in the repo and change only by PR. The DB holds users, jobs, pending change sets, audit, caches |
| Why | Reviewable, revertible, survives the platform; matches "changes arrive as PRs" |
| Consequence | Baseline advances only on merge; revert = git revert |
| Revisit if | Customers need approvals without a repo (unlikely: GitHub is core) |

### ADR-004 — SQLite locally, PostgreSQL hosted, Postgres-backed queue

| | |
| --- | --- |
| Options | Postgres + BullMQ/Redis · Postgres + pg-boss · SQLite only |
| Decision | `node:sqlite` locally (release candidate on Node ≥ 24.15; still experimental on 22 → the server requires Node ≥ 24 or falls back to `better-sqlite3`); Postgres + pg-boss for teams |
| Why | No extra service (Redis); MIT licences; enough throughput (jobs are long, few) |
| Revisit if | Job features (flows, priorities at scale) outgrow pg-boss |

### ADR-005 — Keep the IR; add a registry and a project view

| | |
| --- | --- |
| Options | Merge into one IR · per-file IRs + registry · new canonical schema |
| Decision | **Per-file IRs unchanged + registry (identity) + project view (for the generator)** |
| Why | No evidence the IR is wrong; per-file versions/diffs keep working |
| Revisit if | P-9 shows remote references can't be resolved without IR changes |

### ADR-006 — Change detection by snapshot comparison against committed baselines

| | |
| --- | --- |
| Options | Snapshot vs baseline · Figma version history · webhooks · plugin events |
| Decision | Plugin fingerprints for UX; **engine `diffIR` is authoritative**; baselines committed in git; webhooks/version polling only as triggers |
| Why | Works on every plan and offline; deterministic |
| Revisit if | P-3 shows fingerprint/diff disagreement > 5% (then the plugin asks the app to diff before showing) |

### ADR-007 — Approval state in the application, surfaced in the plugin

| | |
| --- | --- |
| Options | Plugin only · app only · both |
| Decision | **App is authoritative**; the plugin records designer decisions and sends them; offline zip carries them; the app re-verifies hashes. Shared plugin data holds only the binding and last-synced hashes |
| Why | One audited record; works with several designers and files |

### ADR-008 — Export contract `figma-export@2`, binding-based identity, pairing tokens

| | |
| --- | --- |
| Decision | Keep `@1`; add `@2` (incremental scope, baseline, change set, binding). Identity by binding (shared plugin data) because `figma.fileKey` is private-plugin-only. Plugin ↔ app over HTTPS with a pairing token; CORS `*` only on `/plugin/*`; no cryptographic signing in the plugin |
| Revisit if | Figma exposes file keys to all plugins, or offers signed plugin requests |

### ADR-009 — Code → Figma via plugin-applied patches

| | |
| --- | --- |
| Options | REST (Enterprise variables only) · Figma MCP `use_figma` (beta, interactive, paid later) · plugin |
| Decision | **Plugin applies `figma-patch` decisions** after designer approval; REST variables write optional for Enterprise |
| Consequence | Not headless; designers stay in control (a feature, not a limit) |

### ADR-010 — Protect developer work: markers, three-way merge, eject

| | |
| --- | --- |
| Decision | Generated files carry a content-hash header; untouched files are overwritten, edited files are merged against the last generated version; conflicts → draft PR; developer-owned components are ejected to code mode (existing) with enhance-mode stories (existing) |
| Why | Reuses code/enhance mode; never silent |

### ADR-011 — Code Connect as an optional emitter

| | |
| --- | --- |
| Decision | Generate template files from our code map/registry; publish only with the customer's plan/token; proceed beyond PoC only if the agent test shows ≥ 10 points gain or pilots use snippets |

### ADR-012 — No new MCP server; minimal new AI roles

| | |
| --- | --- |
| Decision | Reuse Storybook MCP/skills (upgrade to 11 after P-6), existing Claude plugin skills; add `explain-conflict` only |

### ADR-013 — Drupal via SDC wrappers over Lit Web Components

| | |
| --- | --- |
| Decision | New `drupal-sdc` target reading `contract.json` + Lit output; native Twig later for no-JS needs |
| Implemented (8 Dec) | `ds-sync drupal` reads the generated Web Components (`contract.json`, `custom-elements.json`, the default story's args) and the library build (`npm run build:lib`: `dist/components.js`, one ES module with Lit bundled, and `dist/styles.css`, the fonts and tokens the Storybook preview loads). It writes a theme of Single-Directory Components (one `component.yml` per element: Figma's variant axes as `enum`, booleans, text; slots from the element's slots; a Twig template that only sets attributes) and a `ds_sync_showcase` module rendering every component in its default state and with each attribute value. `ds-sync drupal check` measures Drupal against the Storybook: every element upgrades, axe, and pixels per state |
| Status | Generated and measured on Carbon against a stand-in page with the same markup (70 of 80 sampled states pixel-identical; the rest within 4%, sub-pixel offsets). The real Drupal 11 run waits on PHP (Homebrew) on the test machine |

### ADR-014 — GitHub App for writes; customer Actions for checks

| | |
| --- | --- |
| Decision | App (contents RW, pull requests RW, checks R, actions R, metadata R; no workflows by default) commits via Git Data API and opens PRs; checks run in the customer's workflow on `pull_request`; the cron workflow stays for CLI users |

### ADR-015 — Angular and Vue from the Web Components core, through generated wrappers

| | |
| --- | --- |
| Context | Customers ask for frameworks beyond React. ds-sync already generates Lit Web Components from the same IR and CSS as React |
| Options | A. A native generator per framework · B. Web Components as the one core, thin generated wrappers per framework |
| Decision | **B.** The Web Components are the core; each framework gets a generated wrapper (props, events, slots, types) over them. React stays native (its Storybook is the reference the check measures) |
| Consequences | One set of markup and CSS to keep right per component; a fix (and a style fix from `ds-sync check`) reaches every framework at once. Wrappers are thin and tested by rendering the core |
| Revisit if | A customer needs server rendering in a framework without Web Components support |

### ADR-016 — AI writes decisions and overrides only; Figma-value fixes are automatic

| | |
| --- | --- |
| Context | Customers need mismatches fixed without us. Changing generated code by hand (or by AI) is lost on the next generate and cannot be reviewed as a decision |
| Options | A. AI edits generated code · B. AI and the loop write entries in `ds-sync.decisions.json` only |
| Decision | **B.** The deterministic loop (`ds-sync check --fix`) writes style fixes that restate Figma's own value (an allow-listed property, one class stronger, only the variants where Figma states that value); they apply automatically and are listed for review, and a person can revert any (it is never made again). AI, next round, writes decisions for findings that need judgement, through the same file |
| Consequences | Every fix is a reviewable, revertible line with its reason and date. A fix that changes nothing is removed again. What no fix can restate is reported (engine report) rather than patched |
| Revisit if | A class of findings needs code changes no decision can express |

### ADR-017 — Accuracy means every finding is fixed or explained, per dimension

| | |
| --- | --- |
| Context | "Looks right" (pixels) says that a variant differs, not which layer or property, nor whether it matters |
| Decision | `ds-sync check` measures every layer of every variant (structure, layout, style), and the account adds the story tests (behaviour, accessibility) and the pixel check. Each finding is **fixed** (a style fix in force), **explained** (the renderer, e.g. a missing font; the design itself, e.g. Figma's own colours failing contrast), **accepted** by a person with a reason, or **open**. Accurate = nothing open. The quality report has a "Matches Figma" gate |
| Consequences | Open findings are real gaps for ds-sync to fix (reported in `engine-report.json`, which stays with the customer unless they send it). Explanations are rules in code with tests, not judgement calls |
| Revisit if | Customers want a tolerance (a share of findings open) instead of zero |

### ADR-018 — The fix loop learns: a contextual bandit over fix strategies, with in-context learning for the AI

| | |
| --- | --- |
| Context | The loop knew one move (restate Figma's value) and did not learn: a fix that failed on one component was tried the same way on the next, and nothing carried to the next project. "Reinforcement learning" was asked for; training model weights is neither possible here nor needed |
| Options | A. Train a model on fix outcomes · B. A contextual bandit: per kind of difference, the strategy that has worked, learnt from measured rewards · C. Hand-tuned rules only |
| Decision | **B.** The *signature* of a finding (dimension/property family, layer kind, sizing, parent axis, nested or own, copy, flow; no names or values) is the context; the *arms* are fix strategies (restate, exact, important, grow, stretch, pin, ai, ask); the *reward* is what the next measurement shows (+closed share, −1 no change, −2 regression, −3 a person reverted). UCB1 over Beta means chooses; an arm that keeps failing for a signature is skipped and the finding goes to a person. Memory is per project (`.ds-sync/brain/`), seeded by a prior shipped with the engine (counts only, weight 0.3). The prior alone rules an arm out when its own counts show ≥20 tries and <5% success, unless this project has seen the arm work. Memory is also exact, per finding: an attempt that failed (no change, regression) on the same findings is not repeated, and the arm that closed the same findings in an earlier run is tried first; both only while the engine version and the Figma version are the same as when it was learnt, so a new release or a new design gets a fresh try. A strategy with ≥10 tries and ≥90% success is a promotion candidate: built into the generator in the next release. For the AI arm, past episodes with the same signature go into the prompt as examples (in-context learning). Sharing what was learnt is opt-in and counts only |
| Consequences | Each project learns from its own runs: on Ant the second run made 19 attempts instead of 32 and wasted none instead of 13, in 161 s instead of 391 s, ending at the same accuracy; on Carbon 372 instead of 580, 5 wasted instead of 204, and a third run, remembering wins, 369 attempts with none wasted, in 968 s instead of 1,379 s (`13-hard-test.md`). Exact memory also keeps a false failure: Modal fixes that one run misjudged as regressions are not retried until the engine or the Figma version changes. No weights, no data leaves the machine. The generator improves by promotion, release by release, so the brain needs less over time |
| Revisit if | Signatures stop separating strategies well (many kinds with mixed results), or a customer wants learning across their projects without sharing files |

### ADR-019 — AI fixes are kept only when the measurement confirms them

| | |
| --- | --- |
| Context | Some findings no restating strategy closes (a layout that needs `align-items`, `min-width: 0`). An AI can propose such fixes, but it can be wrong and it costs money |
| Decision | `check --fix --ai` sends what the strategies could not close to Claude (`claude -p`, the `fix-finding` skill), one call per component, with the evidence (findings, Figma facts, the CSS rule, past episodes), a JSON schema for the answer, a per-call budget and a run budget checked before each call. It may write style fixes on a wider allow-list (sizes, flex, alignment, margins, borders, overflow; no `;{}<>!`), or say a finding is the design's. AI fixes go through the same judge as every other arm: kept only if the next measurement closes the finding without breaking anything; findings judged "design" go to a person (needs-decision), never accepted by the AI. Each kept fix is listed `by: ai:<model>` and can be reverted |
| Consequences | The AI cannot make accuracy worse than the measurement allows; its cost is bounded per call and per run; every result is reviewable like any fix. Off by default; on per run or in the profile |
| Revisit if | A measured AI fix is later found wrong by people often enough to need a second check |

### ADR-020 — Several Figma files: per-file IRs and a project view

| | |
| --- | --- |
| Context | Real design systems span files: foundations (variables), components, icons, patterns that place components from a library file. Node ids differ per file; a library instance points at an id that exists only in the other file |
| Options | A. Merge the files before reading · B. Read each file exactly as one file is read, then a project view merges the IRs for the generator (research option B) |
| Decision | **B.** `figma.files` lists each file (id, role, fileKey, export). Each is discovered and extracted as today; the project view orders sets by role (foundations, components, icons, patterns), stops on a component two files define (or keeps the first: `duplicates: prefer-first`), merges variables by precedence (`tokenPrecedence`, else role order; a different definition is a conflict), and points library instances at the owning file's variant by **component key**. A reader routes every Figma call (nodes, renders, variables) to the file owning the node. The versions read are a snapshot (`.ds-sync/project.json`); `ds-sync status` says which files changed |
| Consequences | One Storybook from many files with no change to the generator; contract and story links name each component's own file. Not yet: per-file change summaries and per-file approvals in the plugin |
| Revisit if | Files need different generation settings, or projects grow past a handful of files (then incremental per-file regeneration) |

