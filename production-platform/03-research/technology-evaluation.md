# Research: technology evaluation

Research date: 7 Dec 2026. Rule: choose by requirement, not popularity. "Selected" means recommended for the stage shown; every choice has a condition that would change it.

## 1. Summary

| Area | Selected | Stage | Rejected / deferred | Condition to revisit |
| --- | --- | --- | --- | --- |
| Frontend | **React + TypeScript SPA built with Vite**, shipped as static files inside the npm package | MVP | Next.js (needs a Node SSR server or Vercel; we don't need SSR or SEO); keep vanilla (doesn't scale to ~10 screens) | If a hosted marketing/docs site is needed (separate project) |
| Backend | **Existing `node:http` server**, refactored into route modules | MVP (local + self-hosted) | NestJS (heavy, decorators, many deps); Fastify (good, but not needed yet) | Adopt **Fastify** when hosted SaaS needs schema validation/plugins at scale |
| Database | **SQLite** (local, single user/team) → **PostgreSQL** (self-hosted teams, SaaS) behind one repository interface | MVP: SQLite | MongoDB (relational data), Redis as DB | — |
| SQLite driver | `node:sqlite` (built in: **release candidate** since Node 24.15/25.7; still "active development" on Node 22) | MVP | `better-sqlite3` (native build) | If the engine must keep Node 22 support: raise `engines` to ≥ 24 for the server, or use `better-sqlite3` |
| Jobs | **Existing `JobRunner`** (local) → **Postgres-backed queue (pg-boss, MIT)** for workers | MVP → S4 | BullMQ + Redis (extra service; Redis licence changes in 2024; Valkey is the BSD fork) | If job throughput needs priorities/flows beyond pg-boss |
| Worker isolation | Child process per step (exists) → container per job (hosted) | S4 | Serverless functions (time limits too short for 40-min builds) | — |
| Object storage | Local filesystem → **S3-compatible** (AWS S3, MinIO self-hosted, R2) | S4 | Storing zips in Postgres | — |
| Auth | Local: today's session token. Self-hosted/SaaS: **OIDC** (customer's IdP) + GitHub login | S4 | Own password store | — |
| Figma | **Plugin API** (primary), REST (optional, token/OAuth), Code Connect (opt-in emitter) | MVP | Figma MCP `use_figma` as a backend (not headless, beta pricing) | If Figma ships a headless write API |
| Storybook | **Storybook 11** (upgrade from 10.6.3), addon-mcp, official skills | R2 | Own MCP server | — |
| Code analysis | **TypeScript compiler API** (exists) + Custom Elements Manifest (WC) | R2/F | Babel AST (no types) | Vue/Angular support |
| GitHub | **GitHub App** (Octokit) + customer Actions | MVP | OAuth App, PATs | GitLab demand |
| Tokens | **DTCG Format 2025.10** (stable, 28 Oct 2025) | Exists (tokens.json) — check conformance | Style Dictionary as a dependency | If customers need many platforms (iOS/Android) |
| Testing | Vitest (browser mode) + Playwright + axe (exist) | Exists | — | — |
| Visual | **Existing pixelmatch** | Exists | Chromatic (free tier 5,000 snapshots/month, Chrome only; paid above) as an optional customer choice | If customers already pay for Chromatic: export to it |
| Deployment | **Docker image** (one image: server + worker roles); npm for local | S4 | Vercel (serverless limits, vendor lock-in for long jobs) | — |
| Drupal | **SDC + Twig wrappers over Lit** | F | React via Canvas code components | See Drupal research |

## 2. Assessment matrix

| Technology | Licence | Free tier limits | Paid needed for | Maturity | Lock-in | Integration effort |
| --- | --- | --- | --- | --- | --- | --- |
| React + Vite | MIT | — | — | High | Low | Low |
| Next.js | MIT | — | Vercel hosting features | High | Medium (Vercel-optimised) | Medium |
| node:http | Node (MIT) | — | — | High | None | Exists |
| Fastify | MIT | — | — | High | Low | Medium |
| NestJS | MIT | — | — | High | Medium (framework style) | High |
| SQLite / node:sqlite | Public domain / Node | — | — | High / RC | None | Low |
| PostgreSQL | PostgreSQL licence | Managed tiers vary | Managed hosting | High | Low | Medium |
| pg-boss | MIT | — | — | Medium-high | Low (tables in our DB) | Low |
| BullMQ | MIT | — | Redis/Valkey hosting | High | Medium (Redis) | Medium |
| Figma Plugin API | Figma terms | All plans | Private plugins: Org/Enterprise | High | Figma (inherent) | Exists |
| Figma REST | Figma terms | Rate limits by seat/plan | Variables: Enterprise | High | Figma | Exists |
| Code Connect | Figma terms (CLI MIT on GitHub) | — | Plan-gated (sources disagree) | Medium (format churn) | Medium | Low (emitter) |
| Storybook 11 | MIT | — | — | High | Low | Upgrade |
| GitHub App | GitHub terms | 5,000+/h per installation | Actions minutes on private repos | High | Medium (GitHub) | Medium |
| DTCG 2025.10 | W3C CG report | — | — | Stable (CG report, not a W3C standard) | None | Low |
| pixelmatch | ISC | — | — | High | None | Exists |
| Chromatic | Commercial | 5,000 snapshots/month | Above that, other browsers | High | High | Medium |
| Docker | Apache-2.0 (engine) | — | Docker Desktop for large companies | High | Low | Low |

## 3. Architecture style

| Option | Verdict | Why |
| --- | --- | --- |
| **Modular monolith** (one codebase, one image, roles: `server`, `worker`) | **Selected** | One small team; jobs are CPU-heavy but few; shared types with the engine |
| Microservices | Rejected | Operational cost with no scaling need; Carbon-size jobs scale by more workers, not more services |
| Event-driven internally | Partially | Job events (SSE today) become rows + `LISTEN/NOTIFY` in Postgres; no broker |

## Sources (accessed 7 Dec 2026)

- Node.js SQLite (stability): https://nodejs.org/docs/latest-v24.x/api/sqlite.html , https://nodejs.org/docs/latest-v22.x/api/sqlite.html
- pg-boss: https://github.com/timgit/pg-boss
- BullMQ PostgreSQL backend: https://docs.bullmq.io/guide/postgresql
- DTCG 2025.10: https://www.designtokens.org/tr/2025.10/format/ , https://www.w3.org/community/design-tokens/2025/10/28/design-tokens-specification-reaches-first-stable-version/
- Chromatic pricing/billing: https://www.chromatic.com/pricing , https://www.chromatic.com/docs/billing/
- GitHub App rate limits: https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api
- Figma and Storybook sources: see the other research files.
