# ds-sync Production Platform: blueprint

> **Status:** architecture and research (7 Dec 2026). Built since 8 Dec (see [12-customer-solution.md](12-customer-solution.md)):
> - the validation and fix loop, with a brain that learns which fix works;
> - the AI tier;
> - agent-ready lookups;
> - the profile;
> - several Figma files;
> - Drupal.
>
> Measured in [13-hard-test.md](13-hard-test.md). Hosting and sign-in are not implemented yet.
> **Scope:** turn the existing ds-sync engine and local studio into a production design-system sync platform: **Figma ↔ application ↔ GitHub ↔ Storybook → Drupal**, plus code → Figma where Figma allows it.

## Read in this order

| # | Document | Answers |
| --- | --- | --- |
| 1 | [02-existing-system/current-state-assessment.md](02-existing-system/current-state-assessment.md) | What exists today, checked against the code |
| 2 | [01-product-definition/product-vision.md](01-product-definition/product-vision.md) | What we are building and for whom |
| 3 | [04-architecture/target-architecture.md](04-architecture/target-architecture.md) | The target system, existing vs new |
| 4 | [10-decisions-and-risks/architecture-decision-records.md](10-decisions-and-risks/architecture-decision-records.md) | The 20 decisions and what would change them |
| 5 | [09-implementation/mvp-scope.md](09-implementation/mvp-scope.md) | What to build first |
| 6 | [10-decisions-and-risks/open-questions.md](10-decisions-and-risks/open-questions.md) | What only you (or a customer) can answer |
| 7 | [12-customer-solution.md](12-customer-solution.md) | The self-service product: the 11 brainstorm points, what was decided on 8 Dec 2026, what was built |
| 8 | [13-hard-test.md](13-hard-test.md) | What works and how well, measured on Ant Design and Carbon; what breaks; what to improve next |

## Headline recommendations

| Topic | Recommendation | ADR |
| --- | --- | --- |
| Studio | **Evolve it** (Option A) into a modular monolith; the engine stays the only compiler | ADR-001 |
| Deployment | Local → **customer self-hosted (Docker)** → SaaS last | ADR-002 |
| State | **Git is the record of approved state** (config, decisions, registry, baselines); a database holds operational state (users, jobs, audit, pending change sets) | ADR-003 |
| Database / jobs | SQLite locally, PostgreSQL when hosted; Postgres-backed queue, no Redis | ADR-004 |
| Canonical model | Keep the per-file IR; add a **project registry** that joins files, code, Storybook and Drupal by stable ids | ADR-005 |
| Change detection | **Snapshot comparison** of per-set hashes against the last approved baseline; the engine's `diffIR` stays the authority | ADR-006 |
| Approvals | Authoritative in the application; the plugin is the designer's review surface; imports re-verify hashes | ADR-007 |
| Export contract | Keep `figma-export@1`; add `@2` (incremental, change set, approvals, project binding); the reader accepts both | ADR-008 |
| Code → Figma | **Proposals applied by the plugin** after designer approval; the REST API cannot write nodes | ADR-009 |
| Developer work | Generated-file markers + three-way merge + **"eject to code mode"** for components developers own | ADR-010 |
| Code Connect | **Hybrid, emitter only**: generate Code Connect files from our code map when the customer's plan has it; it does not replace our mapping | ADR-011 |
| Agents | No new MCP server. Reuse Storybook MCP/skills and the existing Claude plugin; add at most 2 new AI roles | ADR-012 |
| Drupal | **SDC wrappers around the existing Lit Web Components** (+ tokens); native Twig later | ADR-013 |
| GitHub | A **GitHub App** for branches/PRs/webhooks; checks keep running in the customer's Actions | ADR-014 |
| Frameworks | Angular and Vue as **generated wrappers over the Web Components core** | ADR-015 |
| Fixing | The fix loop and AI write **decisions and overrides only**; fixes that restate Figma's value apply automatically and can be reverted | ADR-016 |
| Accuracy | **Every finding fixed or explained**, per dimension | ADR-017 |

## Folder map

| Folder | Contents |
| --- | --- |
| [01-product-definition](01-product-definition/) | Vision, requirements, scope and non-goals |
| [02-existing-system](02-existing-system/) | Current state, reusable modules, technical debt, migration |
| [03-research](03-research/) | Figma, Code Connect, Storybook agents, GitHub, multi-file, bidirectional sync, Drupal, reverse engineering, technology evaluation, with sources |
| [04-architecture](04-architecture/) | Target, application, backend, sync engine, registry, schema, multi-file, agents, GitHub, Drupal, security |
| [05-user-journeys](05-user-journeys/) | Nine journeys with sequence diagrams |
| [06-product-experience](06-product-experience/) | Information architecture and the main screens |
| [07-production-readiness](07-production-readiness/) | Security, scalability, reliability, observability, deployment |
| [08-cost-analysis](08-cost-analysis/) | Small / medium / enterprise costs |
| [09-implementation](09-implementation/) | Roadmap, MVP, backlog, acceptance criteria, testing |
| [10-decisions-and-risks](10-decisions-and-risks/) | ADRs, risks, open questions |
| [11-future-capabilities](11-future-capabilities/) | Existing software → Storybook |
| [12-customer-solution.md](12-customer-solution.md) | The self-service product: decisions of 8 Dec 2026, and what was built |
| [13-hard-test.md](13-hard-test.md) | The hard test of 8 Dec 2026: results, what breaks, what next |

## Conventions

**Labels.** Every diagram and table marks components as:

| Label | Meaning | Diagram style |
| --- | --- | --- |
| **[E] Existing** | In the repository today, checked in code | green |
| **[M] Modified** | Exists, and this plan changes it | amber |
| **[N] New** | Proposed for the platform | blue |
| **[F] Future** | Proposed, after the MVP | grey, dashed |

**Evidence.** Major recommendations list: *existing capability · verified external capability (with source and date) · proposed implementation · uncertainty · proof of concept needed*.

**Research date.** All external facts were checked on **7 Dec 2026** against official documentation (sources are listed in each research file). Several official pages disagree with each other; where they do, both are cited.

**Sources of truth for this repo's facts:** the code on branch `studio` (commit `56915db`) and [docs/PROJECT-JOURNEY.md](../docs/PROJECT-JOURNEY.md).
