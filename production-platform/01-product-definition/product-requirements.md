# Product requirements

Priority: **M** = MVP, **R2** = second release, **F** = future. Status: E (exists), M (modify existing), N (new).

## 1. Functional requirements

| ID | Requirement | Priority | Builds on |
| --- | --- | --- | --- |
| **Projects** | | | |
| PR-1 | Create, rename, archive a project (one design system) | M | N (`platform/`) |
| PR-2 | Connect one or more Figma files to a project, each with a role (foundations, components, patterns) | M (1 file), R2 (many) | M (`config.ts`) |
| PR-3 | Upload a plugin export to a project file | M | E (studio upload) |
| PR-4 | Connect a GitHub repository and branch | M | N |
| PR-5 | Choose targets: React, Web Components, code mode, Drupal SDC (future) | M | E |
| PR-6 | Run initial analysis and show the extracted system before generating | M | E (discover) + N (UI) |
| **Registry** | | | |
| RG-1 | List every component with Figma source (file, node id, component key), properties, variants, tokens, Storybook mapping, implementation status, last synced version, change history, quality | M | N (`registry/`) over E (IR, contract, quality) |
| RG-2 | Search and filter by status, file, quality gate | M | N |
| RG-3 | Show one component's lineage: Figma → decisions → code → stories → Drupal | R2 | N |
| **Change sets (Figma → code)** | | | |
| CS-1 | Plugin detects changes against the last approved baseline | M | N (plugin) + E (hash) |
| CS-2 | Designer approves/rejects per item and in bulk; sees before/after | M | N |
| CS-3 | Only approved items reach generation | M | N (`changesets/`) |
| CS-4 | Application re-verifies approved items against imported content | M | N |
| CS-5 | Incremental generation for affected components | R2 | M (`generate --only`) |
| **GitHub** | | | |
| GH-1 | Install a GitHub App on chosen repositories | M | N |
| GH-2 | Create a branch, commit generated changes, open/update a PR with change summary, triage, quality | M | E (summary, triage) + N (App) |
| GH-3 | Show CI status and merge state; update sync status after merge | M | N |
| GH-4 | Never overwrite developer-owned files; show conflicts | M | N (`ownership/`) |
| **Code → Figma** | | | |
| CF-1 | Detect code API changes (props, values, defaults) vs the last synced contract | R2 | M (`code/`) |
| CF-2 | Classify each change (exact, transformed, needs designer, not representable, manual) | R2 | N |
| CF-3 | Designer approves; plugin applies supported changes | R2 | N |
| **Quality and accuracy** | | | |
| QA-1 | Quality gates per run, history per project | M | E + N (storage) |
| QA-2 | Accuracy dimensions (§2) on the dashboard | R2 | M |
| **Agents** | | | |
| AG-1 | Agent-ready output for every target | R2 | E (React) / M (WC) |
| AG-2 | AI proposals in the app, with cost caps and approvals | M | E (interpret, usage, map) |
| **Drupal** | | | |
| DR-1 | Generate SDC wrappers + library definitions from the model | F | N |
| **Reverse engineering** | | | |
| RE-1 | Inventory components in an existing repo; review; generate stories | F | M (`code/analyze`) |

## 2. Accuracy: measurable dimensions (Rule 3)

"100% sync accuracy" is an aspiration. Each dimension is measured separately; none is averaged.

| Dimension | Metric | Measured by | Baseline today (Design System AI unless noted) | Target (proposal) |
| --- | --- | --- | --- | --- |
| Component completeness | Figma sets present in Storybook or reviewed as excluded | `quality` Complete | 43/44 | 100% or reviewed |
| Property completeness | Figma properties exposed, values reachable | `quality` Complete | 136/137 props; 297/297 values | 100% or reviewed |
| Visual fidelity | Variants matched (≤ 2%, ±1 px) **or** explained by a renderer cause | `visual` + `quality` Looks right | 791/828 (95.5%); strict 88.9% | ≥ 98% matched or explained; 0 unexplained "colour"/"size" |
| Behavioural correctness | Story play tests + axe per mode | `vitest` | 633/633 | 100% (known issues reviewed) |
| Token mapping | Bound Figma values that resolve to a token | `token-map.json` | 256/256 bound mapped (Carbon 81 of 285) | ≥ 95% of bound values |
| Sync correctness | Approved items that reach the PR exactly once; unapproved items that reach it (must be 0) | **new** change-set audit | not measured | 100% / 0 |
| Developer-work safety | Developer-owned lines overwritten without an approved merge | **new** ownership check | not measured (risk D1) | 0 |
| Provenance | Names, descriptions, usage from Figma, code or accepted decisions | `quality` Sourced | 27/27 | 100% |
| Reverse-sync coverage | Code changes classified; % applied in Figma after approval | **new** | n/a | report only |

## 3. Non-functional requirements

| Area | Requirement |
| --- | --- |
| Performance | Carbon-size system (218 components, 4,387 variants, 23 modes): full build ≤ 60 min, incremental (≤ 5 changed sets) ≤ 10 min, `GET` dashboard ≤ 300 ms |
| Reliability | Jobs resumable after a restart; idempotent PR updates; no partial writes to a branch |
| Security | Least-privilege integrations; secrets encrypted at rest (hosted); local mode keeps today's protections |
| Privacy | Customer data stays in customer infrastructure in self-hosted mode; SaaS only by choice |
| Cost | Everything except AI runs at $0 beyond hosting; AI capped per job |
| Compatibility | CLI and `figma-export@1` keep working |
| Accessibility | The application meets WCAG 2.2 AA (same axe checks we apply to customers) |
