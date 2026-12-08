# GitHub architecture

Research: [github-integration.md](../03-research/github-integration.md). Decision: ADR-014 (GitHub App for repo writes; checks stay in the customer's Actions).

## Diagram 10 — Pull request workflow

```mermaid
sequenceDiagram
    participant U as DS owner (app)
    participant A as [N] App server
    participant W as [M] Worker
    participant E as [E] Engine (CLI)
    participant G as [N] GitHub App → GitHub
    participant CI as [E] Customer Actions
    participant R as Reviewer
    U->>A: Apply approved change set
    A->>W: job apply-changeset (idempotency key)
    W->>G: fetch default branch head (sha B0)
    W->>E: generate --only … into checkout at B0
    E-->>W: files + tests/visual/quality (local run optional)
    W->>W: [N] ownership: 3-way merge vs developer files
    W->>G: create blobs → tree → commit → ref ds-sync/<changeset>
    W->>G: open or update PR (body: changes.md + triage + quality)
    G-->>CI: pull_request event
    CI->>CI: typecheck · story tests · visual · quality · triage
    CI-->>G: check runs
    G-->>A: webhook check_suite / pull_request
    A-->>U: status: checks passed / failed
    R->>G: review and merge (branch protection)
    G-->>A: webhook pull_request closed+merged
    A->>A: change set items → merged · registry + sync status updated
```

## 1. Branch and commit model

| Item | Convention |
| --- | --- |
| Branch | `ds-sync/<changeset-id>` (one per change set) — today's `ds-sync/figma-update` stays for the cron path |
| Commit | Single commit per apply; author = App bot; trailer `DS-Sync-Changeset: chg_…`, `DS-Sync-Approved-By: …` |
| Re-apply | Force-update of the same branch only if the PR has no human commits; otherwise a new commit on top |
| PR body | `changes.md` + triage verdict + quality table + approvals list |
| Labels | Today's kinds (`component-api`, `components`, `styles`, `content`, `docs`) + `breaking` |

## 2. Ownership: protecting developer work (ADR-010)

| File class | How identified | On regeneration |
| --- | --- | --- |
| **Generated** | Header `// @ds-sync-generated <hash>`; hash = content hash at generation | Overwrite if the current content hash equals the header hash (untouched) |
| **Generated, edited** | Header present, hash differs | **Three-way merge** (base = file at the last generated commit, ours = repo, theirs = new). Clean → commit. Conflict → draft PR, conflict list, no markers committed silently |
| **Developer-owned** | No header, or listed in `ownership.developer` globs, or component **ejected** | Never written. Enhance-mode files (`*.figma.stories.*`) next to them |
| **Configuration** | `ds-sync.config.json`, decisions, registry | Written only through approved operations (PR diff) |
| **Protected** | `ownership.protected` globs (e.g. `.github/**`) | Never written |

**Eject:** `ds-sync eject <Component>` (app button) moves a component from generated to code mode: removes the header, adds the component to `generate.code.components`; from then on ds-sync documents and checks it (code mode + enhance mode, both existing) instead of generating it.

## 3. Rollback

| Situation | Action |
| --- | --- |
| Bad merge | App offers "Revert sync": opens a revert PR of the merge commit; baseline reverts with it (same commit) |
| Bad change set before merge | Close PR; items return to pending |
| Deployed Storybook | Customer's deploy workflow redeploys from main after the revert merge |
