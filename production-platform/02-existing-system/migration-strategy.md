# Migration strategy: from the local studio to the platform

**Principle:** every step ships something usable, and the CLI keeps working unchanged for existing users at every step.

```mermaid
flowchart LR
    S0["S0 today<br/>[E] local studio<br/>1 user · 1 folder · memory state"]:::existing
    S1["S1<br/>[M] local studio + SQLite<br/>projects · job history · registry view"]:::modified
    S2["S2<br/>[N] plugin v2 + change sets<br/>approvals · committed baselines"]:::new
    S3["S3<br/>[N] GitHub App + ownership<br/>branches · PRs · merge protection"]:::new
    S4["S4<br/>[N] self-hosted team server<br/>Docker · PostgreSQL · users · roles · audit"]:::new
    S5["S5<br/>[F] SaaS option<br/>multi-tenant"]:::future
    S0 --> S1 --> S2 --> S3 --> S4 --> S5
    classDef existing fill:#e8f5e9,stroke:#2e7d32
    classDef modified fill:#fff8e1,stroke:#f9a825
    classDef new fill:#e3f2fd,stroke:#1565c0
    classDef future fill:#f5f5f5,stroke:#9e9e9e,stroke-dasharray:4 3
```

| Step | What changes | Backward compatibility | Rollback |
| --- | --- | --- | --- |
| S1 | Storage interface (`ProjectStore`, `JobStore`) with a SQLite implementation; studio lists projects; jobs persisted | `ds-sync studio [folder]` still opens one folder as one project; files on disk stay the source | Delete the SQLite file: the studio falls back to folder mode |
| S2 | Plugin v2 (review, approvals, binding); `figma-export@2`; `changesets/`; baseline snapshots committed under `.ds-sync-baseline/` | `@1` exports still read; plugin keeps "Export everything" | Use `@1` export |
| S3 | GitHub App integration; ownership markers in generated files; merge before write | Without the App, the Actions workflow still opens PRs; files without markers are treated as fully generated (today's behaviour) | Uninstall the App |
| S4 | Same server image with PostgreSQL, auth (OIDC), roles, audit; workers as separate processes | Local mode = same code with SQLite and one implicit admin | Run locally again from the repo |
| S5 | Tenancy, billing, object storage | Self-hosted remains supported | — |

## Data migration

| Today | Becomes | How |
| --- | --- | --- |
| `ds-sync.config.json` (one file) | Same file; `figma.files[]` added; `figma.fileKey`/`figma.export` still accepted as a single-entry list | Loader normalises; no rewrite needed |
| `ds-sync.decisions.json` | Same file; new entry kinds | Schema version bump with defaults |
| `.ds-sync/ir-history/*.json` | Imported as the first baseline per file | One-off command `ds-sync baseline import` |
| `.env` keys | Local: unchanged. Hosted: encrypted secrets store | Re-entered by the admin; never copied automatically |
| Studio session token | Local: unchanged. Hosted: OIDC sessions | — |
