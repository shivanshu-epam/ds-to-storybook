# Backend architecture

## Diagram 4 — Application and backend

```mermaid
flowchart TB
    subgraph CLIENTS["Clients"]
        SPA["[N] SPA"]:::new
        PLG["[M] Figma plugin v2"]:::modified
        GHW["GitHub webhooks"]:::ext
        CLI["[E] CLI (local)"]:::existing
    end
    subgraph SERVER["[M] ds-sync server (role: server)"]
        MW["[E]/[M] Middleware<br/>Host/Origin · token/OIDC · CORS for /plugin only"]:::modified
        R1["Projects API"]:::new
        R2["Registry API"]:::new
        R3["Change sets API"]:::new
        R4["Plugin API (/plugin/*)<br/>pairing · upload · baseline"]:::new
        R5["GitHub webhook receiver"]:::new
        R6["[E] Jobs API + SSE"]:::existing
        R7["[E] Keys · quality · decisions API"]:::existing
        SVC["[N] Services: approvals · audit · notifications"]:::new
    end
    subgraph WORKER["[M] ds-sync worker (role: worker)"]
        QW["[N] Queue consumer"]:::new
        JR["[E] JobRunner · killTree · StorybookServer"]:::existing
        ENG["[E] ds-sync CLI (child processes)"]:::existing
        GHA["[N] GitHub client (App tokens)"]:::new
    end
    subgraph DATA["Data"]
        DB[("[N] SQLite / PostgreSQL")]:::new
        BL[("[N] Blob store<br/>exports · logs · reports")]:::new
        GIT[("[E] Git checkout per project")]:::existing
    end
    SPA --> MW
    PLG --> MW
    GHW --> R5
    MW --> R1 & R2 & R3 & R4 & R6 & R7
    R1 & R2 & R3 & R4 & R5 --> SVC --> DB
    R6 --> DB
    R3 -->|"enqueue"| DB
    QW -->|"poll / LISTEN"| DB
    QW --> JR --> ENG --> GIT
    JR --> BL
    QW --> GHA
    CLI --> ENG
    classDef existing fill:#e8f5e9,stroke:#2e7d32
    classDef modified fill:#fff8e1,stroke:#f9a825
    classDef new fill:#e3f2fd,stroke:#1565c0
    classDef ext fill:#ffffff,stroke:#616161
```

## 1. Responsibilities

| Component | Does | Does not |
| --- | --- | --- |
| Middleware | Today's Host/Origin checks; session token (local) or OIDC session (hosted); CORS `*` **only** on `/plugin/*`, authenticated by a pairing token | Serve cookies to the plugin (null origin) |
| Projects API | CRUD projects, files, repos, targets; writes `ds-sync.config.json` through `buildConfig` | Store secrets in config |
| Registry API | Read the registry (from git + DB index); identity edits are decisions | Generate anything |
| Change sets API | List, show, approve/reject items; enqueue apply | Apply unapproved items |
| Plugin API | Pair a file; receive incremental exports and approvals; serve the baseline hashes | Accept writes without a valid pairing token |
| Webhook receiver | Verify signature; record PR/check/merge events; update sync status | Run builds itself |
| Jobs API + SSE | Today's events, now persisted | — |
| Worker | Run engine steps as child processes; commit via GitHub App; upload logs/reports | Talk to the SPA directly |

## 2. Job model

| Field | Notes |
| --- | --- |
| `id`, `projectId`, `kind` | Kinds = today's studio jobs + `apply-changeset`, `open-pr`, `sync-status`, `figma-patch-propose` |
| `idempotencyKey` | e.g. `apply:<changesetId>:<hash>`; a duplicate enqueue returns the existing job |
| `status` | `queued → running → done / failed / cancelled` (+ `waiting-approval` for gated jobs) |
| `steps[]` | Today's step model (title, status, started, ended, note) |
| `attempt`, `maxAttempts` | Retries only for idempotent steps (network, GitHub); engine steps are re-run from the start |
| `logRef` | Blob path; SSE streams from it |
| `costUsd` | AI spend recorded from `ai/usage.ts` |

Concurrency: one **write** job (generate/apply/PR) per project at a time (today's "Busy" rule, now per project); read-only jobs (quality, visual) may run in parallel up to worker capacity.

## 3. API style

- JSON over HTTP; SSE for streams (today's design, proven).
- Versioned under `/api/v1` once hosted; the local studio keeps `/api/*` as an alias.
- Errors: `{ error: { code, message, details } }`; 409 for per-project write conflicts (today's Busy semantics).
- Every mutating route writes an audit event in the same transaction.
