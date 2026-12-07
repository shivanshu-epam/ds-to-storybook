# Production readiness: deployment

Decision: ADR-002 — local → customer self-hosted → SaaS.

## Diagram 14 — Deployment architecture

```mermaid
flowchart TB
    subgraph LOCAL["Local mode [E]/[M]"]
        L1["npx ds-sync studio<br/>server + in-process worker"]:::modified
        L2[("SQLite ~/.ds-sync")]:::new
        L3["Project folders / git checkouts"]:::existing
        L1 --> L2
        L1 --> L3
    end
    subgraph SELF["Customer self-hosted [N]"]
        LB["Reverse proxy (TLS)"]:::new
        S1["ds-sync server ×2"]:::new
        W1["ds-sync worker ×N<br/>(Chromium, Node)"]:::new
        PG[("PostgreSQL")]:::new
        OS[("Object storage<br/>S3 / MinIO / volume")]:::new
        IDP["Customer IdP (OIDC)"]
        LB --> S1
        S1 --> PG
        W1 --> PG
        W1 --> OS
        S1 --> OS
        S1 --> IDP
    end
    subgraph EXT["External services"]
        FG["Figma (plugin in designers' apps; REST optional)"]
        GH["GitHub (App, Actions)"]
        AN["Anthropic API (optional)"]
    end
    subgraph SAAS["SaaS [F]"]
        SA["Same image, multi-tenant<br/>autoscaled workers"]:::future
    end
    W1 --> GH
    S1 --> GH
    W1 --> AN
    FG --> LB
    L1 --> GH
    classDef existing fill:#e8f5e9,stroke:#2e7d32
    classDef modified fill:#fff8e1,stroke:#f9a825
    classDef new fill:#e3f2fd,stroke:#1565c0
    classDef future fill:#f5f5f5,stroke:#9e9e9e,stroke-dasharray:4 3
```

| Component | Responsibility | Notes |
| --- | --- | --- |
| Server | API, SSE, plugin endpoints, webhooks | Stateless; needs public HTTPS for webhooks and plugin (or tunnel) |
| Worker | Engine jobs, Storybook builds, Chromium tests | CPU/RAM heavy: 4 vCPU / 8 GB per worker for Carbon-size runs (to confirm in P-14) |
| PostgreSQL | Operational state | 1 small instance |
| Object storage | Exports, logs, reports | Retention policies |
| Proxy | TLS, routing | Customer's standard |

## Packaging

| Artifact | Contents |
| --- | --- |
| npm `@shivanshu.mathur/ds-sync` | CLI + local studio (+ SPA assets) — today's channel |
| Container image `ds-sync` | Same package + Chromium + Playwright deps; entrypoints `server`, `worker` |
| Helm chart / docker-compose | Self-hosted reference deployment |
| GitHub App manifest | Customers register their own App (self-hosted) so tokens never leave their infrastructure |

## Environments

| Env | Use |
| --- | --- |
| Local | Development, single users, demos |
| Staging (customer) | Plugin pairing + GitHub App against a test repo |
| Production (customer) | Real repos; protected branches |

**Network note:** the plugin must reach the server over HTTPS from designers' machines (`networkAccess.allowedDomains` lists the customer's server). For local mode, `http://localhost:4600` (PoC P-2).
