# Production readiness: observability

| Signal | What | How (low cost) |
| --- | --- | --- |
| Application logs | Structured JSON (request id, project id, job id, user id); secrets redacted | stdout → customer's log stack (self-hosted); one log service (SaaS) |
| Job logs | Today's step logs (ANSI stripped — exists) | Blob storage, streamed over SSE |
| Job monitoring | Queue depth, age, duration by kind, failure rate | DB queries → `/metrics` (Prometheus format) |
| Error tracking | Unhandled errors with context | Optional Sentry-compatible DSN (self-hosted GlitchTip possible) |
| Integration health | Last successful Figma read/plugin contact, GitHub webhook last received, App token errors, AI key validity | Integrations table + dashboard widget |
| Sync metrics | Change sets by status, time approve→merge, items superseded, conflicts, unapproved-items-in-PR (must be 0), developer lines overwritten (must be 0) | Derived from change sets + ownership checks |
| Quality metrics | Gates per run per project | Quality history |
| AI spend | Cost per job, per project, per month vs cap | `ai/usage.ts` records → DB |
| Performance | API latency p50/p95, job step durations (Carbon reference) | `/metrics` |
| Health checks | `/healthz` (process), `/readyz` (DB + storage reachable) | — |

## Alert rules (initial)

| Alert | Condition |
| --- | --- |
| Sync safety breach | Unapproved item reached a PR, or developer-owned lines overwritten (> 0) — **page** |
| Job stuck | Running > 2× p95 for its kind |
| Queue backlog | Oldest queued job > 15 min |
| Webhook silence | No GitHub events 24 h with open PRs |
| AI budget | 80% of monthly cap |
