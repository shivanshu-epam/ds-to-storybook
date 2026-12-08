# Technical backlog (MVP, ordered)

Legend: **R** reuse, **E** extend, **N** new module. Size: S ≤ 2 d, M ≤ 1 w, L ≤ 2 w.

| # | Item | Phase | Module | R/E/N | Size | Depends on |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | PoC P-1: fileKey vs binding on Professional | P0 | plugin | E | S | — |
| 2 | PoC P-2: plugin → localhost upload with pairing token | P0 | plugin, studio | E | S | — |
| 3 | PoC P-3: plugin fingerprint vs `diffIR` on 20 edits | P0 | plugin, changes | E | M | — |
| 4 | PoC P-14: Carbon sharded story tests | P0 | studio jobs, generated vitest config | E | M | — |
| 5 | Storage interfaces + SQLite impl (`node:sqlite`, Node ≥ 24.15 for the server; decide engines) | P1 | platform/store | N | M | — |
| 6 | Project model; studio opens N projects; folder mode kept | P1 | studio server | E | M | 5 |
| 7 | Registry v1: identity map file + DB index builder | P1 | registry | N | M | 5 |
| 8 | Baseline format, `baseline import` from `ir-history`, commit layout | P1 | changesets | N | M | — |
| 9 | Change set schema + builder from `diffIR` with item hashes | P1 | changesets | N | M | 8 |
| 10 | `figma-export@2` schema; `ExportReader` reads @1/@2 | P1 | figma/export | E | S | — |
| 11 | Persisted jobs; per-project write lock; queue in DB | P2 | studio jobs | E | M | 5 |
| 12 | SPA scaffold (Vite, React) built into the package; auth from existing token | P2 | studio | N | M | — |
| 13 | Screens: dashboard, setup wizard, registry list/detail, jobs, quality history, AI | P2 | studio SPA | N | L | 12 |
| 14 | GitHub App: manifest registration flow, install, tokens, repo picker | P2 | integrations/github | N | L | 6 |
| 15 | Git Data API commit (blobs/tree/commit/ref), PR create/update, labels, body | P2 | integrations/github | N | M | 14 |
| 16 | Status: webhooks (hosted) / polling (local) | P2 | integrations/github | N | M | 15 |
| 17 | Test sharding + per-step timeouts + partial results | P2 | studio jobs, project.ts | E | M | 4 |
| 18 | Docker image (server+worker roles, Chromium) | P2 | packaging | N | M | 11 |
| 19 | Plugin: pairing + binding in shared plugin data | P3 | plugin | E | M | 2 |
| 20 | Plugin: per-set fingerprints; Changes tab; review UI | P3 | plugin | E | L | 3, 19 |
| 21 | Plugin: approve/reject, bulk, send online, export @2 offline | P3 | plugin | E | M | 10, 20 |
| 22 | `/plugin/*` endpoints with CORS `*` + token; hash re-verification | P3 | studio server | N | M | 9, 19 |
| 23 | Apply job: next IR = baseline + approved sets | P4 | changesets | N | M | 9 |
| 24 | `generate --only <sets>` + dependants from registry | P4 | generate | E | M | 7 |
| 25 | Generated-file headers with content hash | P4 | generate | E | S | — |
| 26 | Ownership: classify files, 3-way merge (`git merge-file` semantics), conflict report | P4 | ownership | N | L | 25 |
| 27 | Eject to code mode (button + CLI) | P4 | ownership, config | N | M | 26 |
| 28 | Draft PR on conflict; revert-sync PR | P4 | integrations/github | E | M | 15, 26 |
| 29 | Baseline advance in the PR commit; status on merge | P4 | changesets | N | S | 16, 23 |
| 30 | Sync dashboard + change set screens | P4 | studio SPA | N | M | 13, 23 |
| 31 | Safety tests: unapproved-never-in-PR (property-based), developer-lines-never-overwritten | P4 | tests | N | M | 23, 26 |
