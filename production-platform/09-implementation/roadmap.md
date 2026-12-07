# Implementation roadmap

**Assumed team:** 2 full-stack engineers (TypeScript) + a part-time designer for plugin/app UX + a pilot design team. Estimates are engineer-weeks of elapsed time with that team, including testing; they are planning ranges, not commitments.

```mermaid
gantt
    title ds-sync platform (proposed; start date illustrative)
    dateFormat YYYY-MM-DD
    axisFormat %b %Y
    section MVP
    P0 Assessment + PoCs          :p0, 2027-01-04, 2w
    P1 Foundation                 :p1, after p0, 3w
    P2 Production app (core)      :p2, after p1, 7w
    P3 Plugin v2 (core)           :p3, after p1, 5w
    P4 Production sync (core)     :p4, after p3, 6w
    MVP pilot with a design team  :milestone, after p4, 0d
    section After MVP
    P2b Team server (OIDC, roles, Postgres) :p2b, after p4, 4w
    P5 Code → Figma               :p5, after p2b, 7w
    P6 Agent ecosystem            :p6, after p4, 3w
    P3b Multi-file                :p3b, after p5, 5w
    P7 Drupal adapter             :p7, after p3b, 5w
    P8 Reverse engineering        :p8, after p7, 10w
```

## Phase 0 — Existing product assessment

| | |
| --- | --- |
| Scope | This blueprint (done) + the PoCs that decide risky points |
| Dependencies | None |
| Deliverables | `production-platform/` docs; PoC reports P-1 (fileKey/binding), P-2 (plugin → app upload), P-3 (fingerprint vs `diffIR`), P-14 (Carbon sharded tests) |
| Tasks | Review docs with you; run the 4 PoCs; update ADRs with results |
| Acceptance | Each PoC has a pass/fail and an ADR update |
| Risks | P-14 fails → scalability redesign before P2 |
| Effort | 2 weeks |
| Done when | ADR-006/008/009 confirmed or revised; MVP scope signed off |

## Phase 1 — Architecture and product foundation

| | |
| --- | --- |
| Scope | Storage interfaces; project model; registry v1 (identity map); baseline format and `baseline import`; change set schema; `figma-export@2` schema + reader support |
| Dependencies | P0 |
| Deliverables | `platform/store` (SQLite impl), `registry/`, `changesets/` (schema + diff from `diffIR`), JSON schemas, engine tests |
| Acceptance | Existing 245 tests pass; new schemas validated; `@1` exports still read; baseline round-trips for Design System AI |
| Risks | Over-design of the registry → keep to identity map + derived index |
| Effort | 3 weeks |
| Done when | A change set can be computed from two exports of Design System AI and serialised |

## Phase 2 — Production application (core)

| | |
| --- | --- |
| Scope | SPA (dashboard, project setup, registry list/detail, jobs, quality history, AI proposals); multi-project local studio; persisted jobs; GitHub App (install, repo pick, branch, commit, PR, status by webhook or polling); test sharding + step timeouts |
| Dependencies | P1 |
| Deliverables | `engine/studio/` SPA build, API modules, GitHub integration, Docker image (single-team) |
| Acceptance | Journeys 1, 2 and 7 end to end on Design System AI and Carbon (Carbon build finishes) |
| Risks | UI scope creep; GitHub App setup friction for self-hosters |
| Effort | 7 weeks |
| Done when | A new user goes from export upload to an open PR without the terminal |

## Phase 3 — Figma plugin evolution (core)

| | |
| --- | --- |
| Scope | Pairing/binding; Changes tab (fingerprints vs baseline); approve/reject per set and bulk; send online or export `@2` offline; keep `@1` export |
| Dependencies | P1 (schemas); P2 server endpoints for online mode |
| Deliverables | Plugin 0.5.0; `/plugin/*` endpoints; docs |
| Acceptance | P-3 gap ≤ 5% false positives, 0 false negatives on the 20-edit test; Carbon-size scan ≤ 2 min |
| Risks | Figma plugin limits (identity, network) — mitigated by P-1/P-2 |
| Effort | 5 weeks (parallel with P2) |
| Done when | A designer approves 1 of 2 changes and only that one reaches the change set |

## Phase 4 — Production synchronization (core)

| | |
| --- | --- |
| Scope | Apply change sets (baseline + approved sets); incremental generation (`--only`) and incremental tests; ownership markers; three-way merge; eject; conflict detection (file level); revert sync; baseline advance on merge |
| Dependencies | P2, P3 |
| Deliverables | `ownership/`, apply job, generator headers + `--only`, sync dashboard |
| Acceptance | Journeys 3 and 5 (file-level); 0 developer lines overwritten in the merge test suite; unapproved items never in PRs (property-based test) |
| Risks | Merge edge cases (renames, deleted files) |
| Effort | 6 weeks |
| Done when | **MVP pilot** runs weekly with a real team for 4 weeks |

## Phase 2b — Team server (after MVP)

OIDC, five roles, audit UI, PostgreSQL + pg-boss, object storage, Helm/compose. **4 weeks.** Done when a 15-person team uses one instance with roles enforced.

## Phase 5 — Bidirectional synchronization

| | |
| --- | --- |
| Scope | Code snapshots on merge; contract/token diff; classifier (5 classes); `figma-patch` decisions; plugin "Code changes" tab applying ops; aspect-level conflicts |
| Dependencies | P4, P-4 PoC |
| Acceptance | Journey 4 for tokens, descriptions, boolean/text props, defaults, enum values (clone); classes 4/5 produce tasks |
| Risks | Figma API limits on property descriptions; designer adoption |
| Effort | 7 weeks |
| Done when | A token change in code reaches Figma after one designer approval |

## Phase 6 — Agent ecosystem

| | |
| --- | --- |
| Scope | Storybook 11 upgrade of outputs (P-6); WC `componentsManifest` + MCP (P-7); install Storybook skills; agent test arms (P-8); `explain-conflict` skill; Code Connect emitter PoC (P-5) |
| Dependencies | P4 |
| Acceptance | Agent test published: baseline vs ds-sync (skills, MCP) on Design System AI |
| Effort | 3 weeks |
| Done when | "Agent-ready" has a number |

## Phase 3b — Multi-file

Per-file IRs + project view + duplicate/token rules + per-file approvers (P-9/P-10). **5 weeks.** Done when Design System AI split into 2 files generates the same Storybook.

## Phase 7 — Drupal

`drupal-sdc` target over Lit (P-11..P-13). **5 weeks.** Done when Button, Checkbox, Dialog work in Drupal 11 + Canvas with axe passing.

## Phase 8 — Reverse engineering

Inventory → review → code-mode stories → registry → optional Figma mapping. **8–12 weeks.** Done when an open-source React app's components become a reviewed Storybook.

## Ordering rationale

1. Safety first: change sets + ownership before any bidirectional feature.
2. One Figma file before many: multi-file adds rules, not new mechanisms.
3. Drupal and reverse engineering are new targets/inputs on a stable platform.
