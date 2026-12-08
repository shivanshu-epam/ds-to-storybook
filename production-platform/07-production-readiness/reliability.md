# Production readiness: reliability

| Concern | Today | Target design |
| --- | --- | --- |
| Background processing | In-process `JobRunner`, memory | Persisted jobs; workers consume from the DB queue |
| Retries | None (except Figma client: 429 Retry-After, 5xx backoff 2/6/18 s) | Network steps (GitHub, upload) retried with backoff; engine steps re-run whole on retry; max attempts per kind |
| Cancellation | Stop kills the process group (`killTree`) [E] | Same, from any server replica (cancel flag in DB → worker) |
| Idempotency | — | Idempotency keys per job; PR create = find-or-create by branch; commit only if tree differs |
| Failure recovery | Restart loses state | Worker heartbeat; jobs with stale heartbeats → re-queued; partial outputs discarded (generation happens in a scratch checkout, committed atomically) |
| Large files | 1 GB upload limit [E] | Same limit, streamed to storage; resumable upload (R2) |
| Queue management | One job at a time | Per-project write lock; priorities: interactive > scheduled; max queue age alerts |
| Timeouts | None per step (Carbon hang) | Per-step timeout by kind and system size; timeout = failed step with partial results |
| Consistency | Files | Git commit is the atomic unit for approved state; DB rows updated in transactions with audit |
| Backups | n/a | Postgres daily backup + point-in-time (hosted); git is its own backup |

## Failure scenarios

| Scenario | Behaviour |
| --- | --- |
| Worker dies mid-generate | Heartbeat expires → job re-queued (attempt 2); scratch checkout discarded |
| GitHub down | Open-PR step retries (exponential, 1 h max); job `waiting-retry` visible |
| Figma API 429 | Existing Retry-After handling; job shows "rate limited, resuming at …" |
| Plugin upload interrupted | Client retries; server dedupes by content hash |
| Two applies for one project | Second waits (per-project lock) — today's 409 semantics, now queued |
| DB unavailable | Server returns 503; workers pause; no git writes without a recorded job |
