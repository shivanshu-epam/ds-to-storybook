# Synchronization dashboard

| Panel | Fields | Source |
| --- | --- | --- |
| Versions | Per Figma file: latest seen version (API) or last export (id, date) · baseline version · generated version · merged commit · deployed commit | Exports, baselines, GitHub |
| Change sets | Pending · Approved · Rejected · Conflicts (counts, list) | Change sets |
| PRs | Open ds-sync PRs: checks, triage verdict, age | GitHub webhooks |
| Last commit | Last ds-sync commit on default branch, author, change set | GitHub |
| Last successful build | Job, duration, gates | Jobs, quality |
| Quality gates | Latest + sparkline of last 20 runs per gate | Quality history |
| Drift | Components where Figma ≠ synced (pending/rejected) or code ≠ synced (code → Figma pending) | Registry |

## Timeline view

```mermaid
flowchart LR
    F1["Figma edit<br/>Button padding"] --> C1["Change set chg_42<br/>approved (designer)"] --> P1["PR #57<br/>checks ✓"] --> M1["Merged<br/>baseline v13"] --> D1["Deployed<br/>storybook.acme.dev"]
```

Every node is clickable (Figma link, change set, PR, commit, deployment).

## Alerts

| Condition | Alert |
| --- | --- |
| Change set approved but not applied for > 7 days | Reminder to DS owner |
| PR checks failing | Notify applier |
| Figma file edited after approval | Item superseded |
| Webhook silence > 24 h with open PRs | Integration health warning |
| Looks right dropped vs previous merge | Quality regression |
