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

### ADR-014 — GitHub App for writes; customer Actions for checks

| | |
| --- | --- |
| Decision | App (contents RW, pull requests RW, checks R, actions R, metadata R; no workflows by default) commits via Git Data API and opens PRs; checks run in the customer's workflow on `pull_request`; the cron workflow stays for CLI users |
