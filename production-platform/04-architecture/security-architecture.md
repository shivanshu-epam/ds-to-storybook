# Security architecture

## Diagram 15 — Authentication and permissions

```mermaid
flowchart TB
    subgraph ID["Identities"]
        U1["Person (browser)"]
        U2["Figma plugin instance"]
        U3["GitHub (webhooks)"]
        U4["Worker"]
    end
    subgraph AUTHN["Authentication"]
        L["[E] Local: random session token<br/>(URL #t=, header, HttpOnly cookie)"]:::existing
        O["[N] Hosted: OIDC (customer IdP) or GitHub login"]:::new
        PT["[N] Plugin pairing token<br/>per file, revocable, scoped /plugin/*"]:::new
        WH["[N] Webhook HMAC signature"]:::new
        AT["[N] GitHub App JWT → installation token (1 h)"]:::new
    end
    subgraph AUTHZ["Authorisation"]
        RB["[N] Project roles<br/>owner · ds-owner · designer · developer · viewer"]:::new
        GA["[N] Approval gates<br/>per change kind, per file"]:::new
    end
    subgraph SECRETS["Secrets"]
        ENV["[E] Local .env (0600, never echoed)"]:::existing
        KMS["[N] Hosted: envelope-encrypted secrets<br/>(key from KMS or env)"]:::new
    end
    U1 --> L
    U1 --> O
    U2 --> PT
    U3 --> WH
    U4 --> AT
    L & O --> RB --> GA
    PT --> GA
    AT --> KMS
    ENV -. local .- KMS
    classDef existing fill:#e8f5e9,stroke:#2e7d32
    classDef new fill:#e3f2fd,stroke:#1565c0
```

## 1. Roles and permissions

| Action | Owner | DS owner | Designer | Developer | Viewer |
| --- | --- | --- | --- | --- | --- |
| Manage members, integrations, secrets | ✓ | — | — | — | — |
| Create/configure project | ✓ | ✓ | — | — | — |
| Approve Figma change items | ✓ | ✓ | ✓ (their files) | — | — |
| Approve removals / breaking items | ✓ | ✓ (+ designer) | — | — | — |
| Accept AI decisions | ✓ | ✓ | names/usage | code map | — |
| Apply change set (open PR) | ✓ | ✓ | — | ✓ | — |
| Approve Figma patches (code → Figma) | ✓ | ✓ | ✓ | — | — |
| Eject a component | ✓ | ✓ | — | ✓ | — |
| Run AI jobs (spend) | ✓ | ✓ | — | — | — |
| View everything | ✓ | ✓ | ✓ | ✓ | ✓ |

Local mode: one implicit owner (today's behaviour).

## 2. Threats and controls

| Threat | Control | Status |
| --- | --- | --- |
| Another website drives the local server | 127.0.0.1, session token, Host/Origin checks | [E] |
| DNS rebinding | Host allow-list | [E] |
| Path traversal | `/files` limited to `.ds-sync/` | [E] |
| Stolen plugin token | Scoped to one file's `/plugin/*`, revocable, short-lived refresh; uploads re-verified | [N] |
| CORS misuse | `*` only on `/plugin/*`, token in header, no cookies there | [N] |
| Forged webhooks | HMAC verification, replay window | [N] |
| Over-privileged GitHub access | App with minimal permissions; no `workflows` write by default | [N] |
| Secret leakage | Never returned by APIs; encrypted at rest (hosted); redacted in logs | [E] local / [N] hosted |
| Tenant data mix | Self-hosted = single tenant; SaaS = tenant id on every row + Postgres row-level security + per-tenant storage prefix | [F] |
| Malicious export zip | Size cap (1 GB today), zip-slip checks, JSON parse limits, no code execution | [E]/[M] |
| AI prompt injection via Figma text | AI output is data checked by schema; never executed; human acceptance | [E] |
| Agent writes code | Not possible by design (permissions matrix) | [E] |

## 3. Data ownership and retention

| Data | Owner | Retention (default, configurable) |
| --- | --- | --- |
| Figma exports | Customer | Last 10 per file; older deleted |
| Generated code, baselines, decisions | Customer (git) | Forever (their repo) |
| Job logs | Customer | 90 days |
| Audit log | Customer | 1 year minimum |
| AI prompts/answers | Customer | With the decision (evidence) |
