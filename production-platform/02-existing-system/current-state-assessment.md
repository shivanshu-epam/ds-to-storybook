# Current state assessment (checked against the code, 7 Dec 2026)

Every claim in [PROJECT-JOURNEY.md](../../docs/PROJECT-JOURNEY.md) that this plan depends on was checked in the source. Findings that the docs did not state are marked **(new finding)**.

## 1. Inventory by status

| Capability | Status | Evidence in code | Notes |
| --- | --- | --- | --- |
| Figma REST reader (cache, retries, version pinning) | **Implemented** | `engine/src/figma/client.ts` | Uses a personal access token; no OAuth |
| Plugin export reader | **Implemented** | `engine/src/figma/export.ts`, format `ds-sync/figma-export@1` | Whole zip read into memory; no zip64 **(new finding)** |
| Export "version" | **Implemented, limited** | `export.ts:83`: `export-<sha256 of pages + manifest>` | A content hash, **not** a Figma version id; can't be linked to Figma's version history **(new finding)** |
| Discovery, IR, per-set content hash | **Implemented** | `discover/`, `ir/build.ts:372` (`hash: sha256(body)`) | The hash is the natural change-detection key |
| Change summary between versions | **Implemented** | `changes/changes.ts` `diffIR()`; kinds: added, removed, api, variants, styles, content, docs | Needs the earlier IR in `.ds-sync/ir-history/` (git-ignored); for exports the baseline is lost on a fresh clone **(new finding)** |
| Triage (auto-merge rules, API diff) | **Implemented** | `changes/triage.ts` `contractDiff()`, `triage()` | Needs `--before <folder>` with the previous `contract.json` |
| Generators (React, Lit, tokens, docs, agents) | **Implemented** | `generate/` | Storybook 10.6.3 in both outputs |
| Owned folders rebuilt on every run | **Implemented (a risk)** | `generate/index.ts:187` `OWNED = ['src', '.storybook', 'types', 'docspec']`, deleted with `rmSync` | Any hand edit inside them is lost on the next run |
| Code mode (team's components) | **Implemented** | `code/analyze.ts` (TypeScript compiler API), `code/api.ts`, `code/map.ts` | React/TS only |
| Enhance mode (existing Storybooks) | **Implemented** | `enhance/` writes `<Name>.figma.stories.*` next to the team's files; never edits theirs | The model for "protect developer work" |
| Decisions, lessons, schema validation | **Implemented** | `decisions/decisions.ts`, `engine/schemas/`, hook `validate-decisions.mjs` | Statuses: proposed / accepted / rejected |
| AI steps (interpret, usage, map) | **Implemented** | `ai/` via `claude -p` + the Claude plugin | Budget per call |
| Agent test | **Implemented, not benchmarked** | `agenttest/agenttest.ts` | No real run yet (your decision) |
| Visual check | **Implemented** | `visual/visual.ts`, causes `size, anti-aliasing, offset, colour, other` | Needs PNG renders in the export, or the API |
| Quality gates | **Implemented** | `quality/quality.ts` | Complete, Works, Looks right, Sourced |
| Agent-ready output | **Implemented (React)**, partial (WC) | `generate/agents.ts`; `@storybook/addon-mcp` only in the React `package.json` | WC Storybook has no MCP addon **(new finding)** |
| Studio | **Implemented, local-only** | `studio/server.ts` (529 lines), `studio/jobs.ts` (292), `studio/index.html` (635) | One user, one project folder, one job at a time, state in memory and files |
| Figma plugin | **Implemented, export-only** | `plugin/code.js` (381 lines) | `networkAccess: none`; uses `enablePrivatePluginApi` for `figma.fileKey` **(new finding, see §3)** |
| GitHub sync | **Implemented via Actions** | `.github/workflows/ds-sync.yml`: cron, `GITHUB_TOKEN` with `contents: write`, `pull-requests: write`, `peter-evans/create-pull-request@v8` | No GitHub App, no webhooks, no app-side state |
| Multi-file design systems | **Not implemented** | Config has one `figma.fileKey` / `figma.export` | — |
| Projects, users, roles, audit | **Not implemented** | — | — |
| Code → Figma | **Not implemented** | Plugin has no write paths | — |
| Three-way merge | **Not implemented** | — | — |
| Drupal | **Not implemented** | — | Lit output is the likely foundation |
| Reverse engineering (code → Storybook without Figma) | **Partially implemented** | `code/analyze.ts` reads props, CSS vars, stories, MDX for named targets | No discovery of components in an unknown repo |
| Code Connect | **Not implemented** | Code map has the needed prop/value mappings | — |
| Large-system test runs | **Known problem** | Carbon: 218 components × 23 modes hangs after ~40 min | Open session card |

## 2. Status categories (as the brief asks)

| Category | Items |
| --- | --- |
| **Already implemented** | Readers, discovery, IR, specs, decisions, generators (React, Lit, tokens), code mode, enhance mode, story tests per mode, visual check, quality gates, change summary, triage, agent-ready files, CLI, local studio, export plugin, Actions workflow |
| **Partially implemented** | Agent test (built, not benchmarked); WC parity (docs engine features and MCP missing); reverse engineering (analysis of known components only); export versioning (content hash only); change baselines (local `ir-history` only) |
| **Not implemented** | Projects, users, roles, audit log, hosted mode, multi-file, plugin change review, approvals in Figma, code → Figma, three-way merge, GitHub App, Drupal, Code Connect output |
| **Requires research** | Plugin network/identity limits per Figma plan; Code Connect value; Storybook 11 skills vs MCP; Drupal approach; very large test runs |
| **Requires architectural redesign** | Studio's single-user in-memory state → persistent multi-project state; "owned folders" → ownership with merge; one-file config → multi-file project |

## 3. Findings that change the plan

| # | Finding | Impact | Where handled |
| --- | --- | --- | --- |
| F1 | `figma.fileKey` is only available to **private plugins** (Organization/Enterprise plans) and needs `enablePrivatePluginApi` ([Figma docs](https://developers.figma.com/docs/plugins/api/figma/)) | A Community-published plugin on Starter/Professional cannot know its file key. File identity must come from a **project binding** stored in the file (shared plugin data), not from `fileKey` | [figma-plugin-and-api.md](../03-research/figma-plugin-and-api.md), ADR-008 |
| F2 | Plugin iframes have a **null origin**; requests need `networkAccess.allowedDomains` and the server must answer CORS with `*` ([Figma docs](https://developers.figma.com/docs/plugins/making-network-requests/)) | Direct plugin → app upload is possible but needs a token-based protocol, not cookies | ADR-008 |
| F3 | Export version = content hash; `ir-history` is git-ignored | No durable baseline for change sets in CI or a new machine | ADR-006: baselines committed as compact snapshots |
| F4 | Owned folders are deleted on every generate | Hand edits are silently lost today (documented, but unprotected) | ADR-010 |
| F5 | Only React has `addon-mcp`; Storybook's Web Components framework needs `componentsManifest` turned on for MCP docs ([Storybook manifests](https://storybook.js.org/docs/ai/reference/manifests)) | WC teams (and Drupal via WC) get weaker agent support | [technical-debt.md](technical-debt.md) |
| F6 | Storybook 11 is out with official agent **skills**; outputs are on 10.6.3 ([Storybook 11](https://storybook.js.org/blog/storybook-11/)) | Upgrade evaluation before adding any agent tooling | ADR-012 |
| F7 | Studio state (jobs, events) lives in memory; restart loses history | Not acceptable for a team platform | ADR-003/004 |
| F8 | The REST API can't create or edit nodes; variables write is Enterprise-only ([variables endpoints](https://developers.figma.com/docs/rest-api/variables-endpoints/)) | Code → Figma must go through the Plugin API (or Figma MCP `use_figma`, beta) | ADR-009 |

## 4. What works well and must be preserved

- **Deterministic, reproducible output** (same Figma version → same files).
- **Child-process execution of the CLI** from the studio: one code path for terminal, studio and CI.
- **Decisions as data** with schema validation and human acceptance.
- **Measured quality** (four gates) and evidence in PRs.
- **Zero-dependency runtime** (4 runtime dependencies: `pixelmatch`, `pngjs`, `typescript`, `yaml`).
- **No server of ours**: customer data stays with the customer (decision 8, 24 Nov).

## 5. Status update: local MVP slice built (7 Dec 2026, not yet committed)

The first build round implemented the local slice of the MVP. The table in §1 is the snapshot it started from; this is what changed.

| Capability | Now | Where | Still open |
| --- | --- | --- | --- |
| Projects | **Implemented, local** | `engine/src/studio/store.ts` (SQLite, `~/.ds-sync/studio.db`), `project.ts` | One user per computer; no team login or roles |
| Change sets, approval per component, apply only what was approved | **Implemented** | `engine/src/studio/changesets.ts`: ingest → analyse (`diffIR`) → decide → compose the approved export → `generate` → baseline advances | Icons and documentation pages follow the latest export (not gated); no three-way merge |
| Durable baseline (F3) | **Implemented** | `ds-sync.baseline.json` in the project folder (for git), with per-set fingerprints | CI does not read it yet |
| Audit of decisions | **Implemented, local** | `approvals` and `events` tables; shown on each change set and the dashboard | Not exportable yet |
| Persistent jobs and quality history (F7) | **Implemented** | `jobs` and `quality` tables; one job at a time, analyses queue behind it | — |
| Plugin change review, approvals in Figma | **Implemented** | `plugin/code.js` (scan with fingerprints, binding in shared plugin data), `plugin/ui.html` (Changes / Export / Connection) | A real run in Figma desktop is still to be done by a person |
| Plugin ↔ app protocol (F1, F2) | **Implemented** | `engine/src/studio/plugin-api.ts`: pairing code → project-scoped key; `/plugin/*` accepts `Origin: null` with CORS `*` and Private Network Access; binding in the file, not `fileKey` | — |
| Export format `@2` (ADR-008) | **Implemented** | `engine/src/figma/export.ts` reads `@1` and `@2` | — |
| App in Material 3 | **Implemented** | `engine/app/` (React 19, Material Web 2.5, `material-color-utilities`), built into `engine/studio/app/` | Material Web is in maintenance mode: watch for its successor before a major upgrade |

Not started in this round, as decided: the GitHub App, team login, Docker/Postgres, code → Figma, multi-file projects, Drupal, Code Connect, and any change to the example Storybooks.
