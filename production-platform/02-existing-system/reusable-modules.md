# Reusable modules: what the platform reuses, extends or adds

Rule 1 of the brief: every platform feature says whether it **reuses**, **extends**, **adds** or **replaces**. Nothing in the engine is replaced.

| Engine module (today) | Platform use | Action | Change needed |
| --- | --- | --- | --- |
| `figma/client.ts` | Read Figma by API for projects with a token or OAuth | **Extend** | Accept an OAuth access token as well as a PAT; per-tenant cache dir |
| `figma/export.ts` (`ExportReader`) | Read uploaded exports | **Extend** | Read `figma-export@2` (incremental + change set); stream large zips |
| `discover/` | Same | **Reuse** | — |
| `ir/` (`extractIR`, `buildComponentSet`, `hash`) | Per-file IR; hashes for change detection | **Reuse** | Optional: export the hash function for the plugin's quick diff (shared normalisation doc) |
| `spec/`, `docspec/` | Same | **Reuse** | — |
| `decisions/` | Approvals of AI proposals; lessons | **Reuse** + **extend** | New entry kinds: `figma-patch` (code → Figma), `merge` (conflict resolutions) |
| `generate/` | Same compiler | **Reuse** + **extend** | Generated-file headers (ownership markers); `--only <sets>` incremental generation; a new `drupal-sdc` target |
| `generate/agents.ts` (`contract.json`) | Registry's code side; Code Connect emitter input | **Reuse** | — |
| `code/analyze.ts`, `code/api.ts`, `code/map.ts` | Code → Figma detection; reverse engineering | **Extend** | Diff two code API snapshots; discover components in an unknown repo (future) |
| `enhance/` | Protect developer-owned Storybooks | **Reuse** | Generalise "add next to, never edit" to ejected components |
| `changes/changes.ts` (`diffIR`) | Change sets (Figma → code) | **Reuse** | Serialise `ChangeSet` with ids/hashes per item so items can be approved individually |
| `changes/triage.ts` | PR verdicts | **Reuse** | — |
| `visual/`, `quality/`, `audit/`, `docs/` | Verification and dashboards | **Reuse** | Read results per project from storage |
| `agenttest/` | Agent benchmark | **Reuse** | — |
| `review/`, `ai/`, `eval/` | AI proposals | **Reuse** | Run as jobs with the project's key; costs recorded per job |
| `studio/jobs.ts` (`JobRunner`, `killTree`, `StorybookServer`, `freePort`) | Local worker | **Extend** | Persist jobs; run several projects; queue instead of "Busy" |
| `studio/server.ts` | Application server | **Extend** | Routes for projects, registry, change sets, GitHub, auth; storage abstraction |
| `studio/index.html` | UI | **Replace in steps** | Becomes a built SPA (see ADR-001); the single page keeps working until then |
| `init.ts` (`buildConfig`, `ensureIgnored`) | Project creation | **Reuse** | — |
| `plugin/` | Designer surface | **Extend** | Change review, approvals, project binding, incremental export, optional upload, apply code → Figma patches |
| `.github/workflows/ds-sync.yml`, `engine/templates/github-workflow.yml` | CI checks on PRs | **Extend** | Triggered by the app's branch push (`pull_request`), not only cron |
| `engine/claude-plugin/` (6 skills, 1 agent, 1 hook) | Agent roles | **Reuse** | Maybe one new skill (conflict explanation) |

## New modules (none duplicate an engine function)

| New module | Responsibility | Why it can't live in an existing module |
| --- | --- | --- |
| `registry/` | Project-level identity map: Figma (file, node, component key) ↔ code export ↔ Storybook ids ↔ Drupal component | The IR is per file and per version; identity must survive both |
| `changesets/` | Item-level change sets, approval state, baselines, apply order | `diffIR` produces a report, not an approvable unit |
| `ownership/` | Generated-file markers, three-way merge, eject | Generation is write-only today |
| `figmapatch/` | Code → Figma proposals (`figma-patch` schema) and their classification | New direction |
| `platform/` (server side) | Projects, users, roles, audit, integrations, storage, queue | Application concerns, not compiler concerns |
| `integrations/github/` | GitHub App auth, branches, commits, PRs, webhooks | Replaces the Actions-only PR path for app users (Actions path kept) |
| `generate/drupal/` | SDC wrapper renderer (future) | A new target, same model as React/Lit |
