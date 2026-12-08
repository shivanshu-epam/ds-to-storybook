# Production readiness: scalability

**Reference load:** Carbon v11 — 218 components, 4,387 variants, 23 Figma modes, ~258k layers, 14 MB export without renders.

## 1. Where time goes (known)

| Stage | Carbon today | Bottleneck | Plan |
| --- | --- | --- | --- |
| Read export | seconds | Whole zip in memory | Fine to ~1 GB; streaming reader for larger (D7) |
| REST discovery | Blade ~25 min uncached | Figma rate limits by seat/plan | Prefer plugin export; cache (exists) |
| Generate | minutes | CPU, single process | Fine; `--only` for incremental |
| `npm install` | minutes, once | Network | Cache per project checkout |
| **Story tests** | **hangs after ~40 min** (218 × modes) | One browser per mode project; all modes for all stories | (1) shard by component across workers (`vitest --shard`); (2) modes only for components that use mode-dependent tokens; (3) incremental: changed components only; (4) per-step timeout + partial results |
| Visual check | Needs renders (Carbon export has none) | Screenshots per variant | Shard by component; incremental |

## 2. Targets

| Scenario | Target |
| --- | --- |
| Full build, Carbon size, 4 workers | ≤ 60 min |
| Incremental (≤ 5 sets), Carbon size | ≤ 10 min |
| Plugin scan of a Carbon-size file | ≤ 2 min to list changes (fingerprints only) |
| Dashboard API | ≤ 300 ms p95 |
| Projects per self-hosted instance | 50 projects, 200 users, 4–8 workers |
| Concurrent write jobs | 1 per project; N projects in parallel up to worker count |

## 3. Scaling model

| Component | Scales by |
| --- | --- |
| Server | Stateless; 2+ replicas behind a load balancer (hosted) |
| Workers | More containers; each job pinned to one worker; heavy steps sharded into sub-jobs |
| Database | Postgres; indexes on project/status/time; job logs in blob storage, not rows |
| Storage | Object storage; exports deduplicated by content hash |

## 4. Required proof

PoC **P-14**: Carbon full build on 4 workers with sharded story tests and mode reduction — must finish, with per-shard results, under 60 min.
