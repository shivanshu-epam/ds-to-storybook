# Dashboard requirements

## Global dashboard (all projects)

| Widget | Content | Source | Release |
| --- | --- | --- | --- |
| Projects | Name, design system, files (n), repo, last sync, status chip (in sync / changes pending / failing / conflict) | Projects + sync status | MVP |
| Waiting for you | Approvals by role, conflicts, failed jobs | Change sets, jobs | MVP |
| Quality | Four gates per project (latest), arrow vs previous | Quality history | MVP |
| Activity | Last 20 audit events | Audit | MVP |
| Integrations health | Figma (token/plugin last seen), GitHub App (installed, webhook last received), AI key | Integrations | R2 |

## Project overview

| Block | Fields |
| --- | --- |
| Sync status | Latest Figma version (per file) · latest generated · latest merged · deployed |
| Pending | Change sets pending (Figma → code, code → Figma), conflicts |
| Last build | Job, result, duration, link to log |
| Quality | Complete · Works · Looks right · Sourced (value, pass/fail, open items count) |
| Warnings | Export without renders, stale baseline, Figma token expiring, CI missing |
| PRs | Open ds-sync PRs with check state |

## Acceptance

- Loads in ≤ 300 ms with 10 projects (DB index, no engine calls).
- Every number links to the list behind it.
- Empty states explain the next action ("Pair your Figma file").
