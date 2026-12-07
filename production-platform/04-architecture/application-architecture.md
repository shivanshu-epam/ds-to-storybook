# Application architecture (the studio, evolved)

## 1. Option A vs Option B (the brief's question)

| Criterion | **A. Evolve the studio** | B. New application layer |
| --- | --- | --- |
| Reuse | Server, auth model, SSE, JobRunner, Storybook process mgmt, upload/validation, 14 tests | Engine only; studio code discarded or duplicated |
| Migration cost | Low: refactor in place, ship every step | High: new frontend + backend before any user value |
| Dependencies | Adds a build-time SPA toolchain; runtime stays near-zero until hosted | Typically framework + ORM + queue + Redis from day one |
| Risk | Server code grows; needs module boundaries | Two products to keep consistent (studio and app) |
| Scalability | Same code splits into `server` and `worker` roles; Postgres + queue when hosted | Similar end state |
| Local mode | Stays first-class (`npx ds-sync studio`) | Often lost or forked |
| Time to MVP (est., 2 engineers) | ~16–20 weeks (P0–P4 in the roadmap) | ~26–32 weeks (new app shell, auth, jobs and UI before the same P3/P4 work) |

**Recommendation: A (ADR-001).** Option B's only real advantage — a clean frontend — is achieved inside A by replacing the single HTML file with a built SPA served by the same server.

## Diagram 2 — Studio evolution

```mermaid
flowchart LR
    subgraph NOW["[E] Studio today"]
        H["index.html<br/>vanilla, 635 lines"]:::existing
        S["server.ts<br/>routes · auth · upload"]:::existing
        J["jobs.ts<br/>JobRunner · Storybook"]:::existing
        F["Files<br/>config · .env · .ds-sync"]:::existing
        H --> S --> J --> F
    end
    subgraph NEXT["[M]/[N] Application"]
        SPA["[N] SPA (React + Vite)<br/>static assets in the package"]:::new
        RT["[M] HTTP API modules<br/>projects · registry · changesets ·<br/>github · jobs · quality · ai"]:::modified
        SV["[N] Services<br/>approvals · audit · integrations"]:::new
        Q["[M] Job orchestrator<br/>persisted queue → workers"]:::modified
        W["[M] Worker<br/>JobRunner + CLI child processes"]:::modified
        ST["[N] Storage interface<br/>SQLite | PostgreSQL · fs | S3"]:::new
        G["[E] Git working copy<br/>per project"]:::existing
        SPA --> RT --> SV --> ST
        RT --> Q --> W --> G
        W --> ST
    end
    NOW ==> NEXT
    classDef existing fill:#e8f5e9,stroke:#2e7d32
    classDef modified fill:#fff8e1,stroke:#f9a825
    classDef new fill:#e3f2fd,stroke:#1565c0
```

| Component | Responsibility | From |
| --- | --- | --- |
| SPA | Screens in [06-product-experience](../06-product-experience/); talks only to the API; live updates over SSE | Replaces `index.html` |
| API modules | One file per area; shared auth/Host/Origin checks from today's server | `server.ts` split |
| Services | Business rules (approval gates, audit writes) independent of HTTP | New |
| Orchestrator | Enqueue, dedupe (one generate per project at a time), cancel, retry | `JobRunner` + persistence |
| Worker | Runs steps as CLI child processes (unchanged model), streams logs to storage | `JobRunner`, `StorybookServer` |
| Storage | `ProjectStore`, `JobStore`, `ChangeSetStore`, `AuditStore`, `BlobStore` interfaces | New |
| Git working copy | Each project has a checkout the worker generates into; commits go to branches via the GitHub App | New per project; today the folder is the project |

## 2. Modes (one codebase)

| Mode | Command / form | Storage | Auth | Workers |
| --- | --- | --- | --- | --- |
| Local (today, extended) | `npx @shivanshu.mathur/ds-sync studio` | SQLite in `~/.ds-sync/` + project folders | Session token (as today) | In-process `JobRunner` |
| Team self-hosted | `docker run ds-sync server` + `ds-sync worker` | PostgreSQL + S3/MinIO or volume | OIDC + roles | 1..n worker containers |
| SaaS (future) | Same image, multi-tenant | PostgreSQL (tenant column + RLS) + S3 | OIDC/GitHub login | Autoscaled workers |

## 3. Frontend structure (proposed)

| Route | Screen | Data |
| --- | --- | --- |
| `/` | Dashboard | `/api/projects`, `/api/activity` |
| `/p/:id/setup` | Project setup wizard | `/api/projects/:id/*` |
| `/p/:id/components` | Component registry | `/api/projects/:id/registry` |
| `/p/:id/components/:cid` | Component detail (lineage, history, quality) | `/api/projects/:id/registry/:cid` |
| `/p/:id/changes` | Change sets (Figma → code, code → Figma) | `/api/projects/:id/changesets` |
| `/p/:id/sync` | Sync dashboard | `/api/projects/:id/sync` |
| `/p/:id/quality` | Quality history | `/api/projects/:id/quality` |
| `/p/:id/ai` | AI proposals and spend | `/api/projects/:id/decisions` |
| `/p/:id/jobs` | Jobs with live logs | `/api/jobs`, SSE |
| `/settings` | Integrations, keys, members | `/api/settings` |

Build: Vite produces static files into `engine/studio/dist/`; the npm package ships them; no runtime dependency is added.
