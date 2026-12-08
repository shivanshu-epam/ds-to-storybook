# Production readiness: security

Architecture and threat model: [security-architecture.md](../04-architecture/security-architecture.md). This page is the checklist.

| Area | Requirement | Local | Self-hosted | SaaS |
| --- | --- | --- | --- | --- |
| User auth | Session token (exists) / OIDC | ✓ [E] | OIDC | OIDC + GitHub login |
| Figma auth | Plugin pairing token; PAT or Figma OAuth for REST | pairing | pairing + OAuth | same |
| GitHub auth | App installation tokens (1 h) | App or Actions path | App (customer-owned App registration) | Our App |
| RBAC | Project roles (5) | implicit owner | ✓ | ✓ |
| Secrets | `.env` 0600 [E] / encrypted at rest | ✓ | envelope encryption, key from env/KMS | KMS |
| Token encryption | AES-256-GCM, per-tenant data keys | — | ✓ | ✓ |
| Export storage | Size limit, zip checks, retention 10/file | ✓ | ✓ | ✓ + per-tenant prefix |
| Tenant isolation | Single tenant | n/a | n/a | tenant id + RLS + storage prefix + per-tenant worker sandbox |
| Data ownership | Customer owns everything; export on request; delete on offboarding | ✓ | ✓ | ✓ (contract) |
| Dependency hygiene | Minimal runtime deps (4 today); lockfiles; `npm audit` in CI | ✓ | ✓ | ✓ |
| Supply chain | npm provenance (release workflow has it); signed container images | — | ✓ | ✓ |
| Audit | Append-only audit table; export | basic | ✓ | ✓ |
| Pen test | Before SaaS launch | — | recommended | required |

**Do not ship hosted mode without:** OIDC, RBAC, encrypted secrets, webhook signature checks, audit log, and the plugin token scope tests.
