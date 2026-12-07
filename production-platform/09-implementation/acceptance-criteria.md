# Acceptance criteria

Given/When/Then for the MVP journeys. Each maps to an automated test where possible.

## Project setup (J1)

| # | Criterion |
| --- | --- |
| AC-1.1 | Given an empty folder, when a user creates a project and uploads a valid export, then `ds-sync.config.json` is created exactly as `init` would create it (existing test extended) |
| AC-1.2 | Given a pairing code older than 10 minutes, when the plugin submits it, then pairing fails and no binding is written |
| AC-1.3 | Given a bound file, when the plugin opens, then it shows the project name without asking again |

## Change approval (J3)

| # | Criterion |
| --- | --- |
| AC-3.1 | Given two changed sets, when the designer approves one and rejects the other, then the PR contains only generated changes caused by the approved set |
| AC-3.2 | Given an approved set, when the designer edits it again before sending, then the item is `superseded` and can't be applied |
| AC-3.3 | Given an upload whose content hash for an approved set differs from the approval's hash, then the app rejects that approval and keeps the item pending |
| AC-3.4 | Given a token change, the review shows every component that uses the changed variables |
| AC-3.5 | Given a removal of a property, the item requires designer **and** DS-owner approval |

## Developer safety (J5)

| # | Criterion |
| --- | --- |
| AC-5.1 | Given a generated file edited by a developer, when its component is regenerated without overlapping changes, then the developer's lines remain and the new generated lines are added |
| AC-5.2 | Given overlapping edits, then the PR is opened as draft with a conflict list and no file contains conflict markers |
| AC-5.3 | Given an ejected component, regeneration never writes its files; enhance-mode stories are added beside them |
| AC-5.4 | Given a file in `ownership.protected`, no job writes it |

## GitHub (J7)

| # | Criterion |
| --- | --- |
| AC-7.1 | Re-running the same apply job does not create a second PR or an empty commit |
| AC-7.2 | When the PR is merged, the change set items become `merged` and the baseline in git equals the approved hashes |
| AC-7.3 | When the PR is closed unmerged, the items return to `pending` |
| AC-7.4 | "Revert sync" opens a revert PR; after merge the baseline returns to the previous hashes |

## Scale and reliability

| # | Criterion |
| --- | --- |
| AC-S.1 | Carbon full build completes ≤ 60 min with 4 workers, with per-shard results |
| AC-S.2 | Killing a worker mid-job re-queues the job and leaves no partial commit |
| AC-S.3 | The dashboard API answers ≤ 300 ms p95 with 10 projects |

## Compatibility

| # | Criterion |
| --- | --- |
| AC-C.1 | All 245 existing engine tests and the 14 studio tests pass unchanged |
| AC-C.2 | `figma-export@1` zips generate identical output before and after |
| AC-C.3 | `ds-sync studio [folder]` still works with no database present |
