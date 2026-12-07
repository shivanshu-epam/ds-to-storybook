# Journey 7 — GitHub deployment

**Path:** approved changes → branch → PR → CI → quality gates → merge → deployment. **Release:** MVP (deployment status read-only).

The sequence is [github-architecture.md — Diagram 10](../04-architecture/github-architecture.md); this page lists the user-facing steps and failures.

| Step | User action | UI response | Backend | API calls | Data | Approval | Errors → recovery |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Branch + commit | Apply change set | Job progress | Worker + engine | Git Data API (blobs, trees, commits, refs) | Branch `ds-sync/chg_…` | Approved items only | Token expired → App refreshes (1 h tokens); default branch moved → rebase generation on new head |
| PR | — | PR link | PR create/update | `POST /repos/…/pulls` | PR | — | PR exists → update body and commits (idempotent) |
| CI | — | Checks live | Webhooks | `check_suite`, `workflow_run` | Status | — | No workflow installed → "Install checks" PR offered |
| Gates | Read results | Quality table in app and PR | CI artifacts / quality.json | — | Quality history | — | Gate fails → PR stays open; triage says why |
| Merge | Reviewer merges (GitHub) | Status "merged" | Webhook `pull_request` closed+merged | — | Baseline advanced; items merged | **Reviewer**; optional auto-merge via triage rules (existing, opt-in) | Merge conflict on GitHub → re-apply on new head |
| Deploy | (customer workflow) | "Deployed" when a deployment/status event names the commit | Webhook `deployment_status` (if used) | — | Sync status `deployed` | Customer's environment rules | No deployment events → status stops at "merged" |
| Rollback | "Revert sync" | Revert PR link | Revert commit via API | `POST …/pulls` | Baseline reverts with it | Reviewer | — |
