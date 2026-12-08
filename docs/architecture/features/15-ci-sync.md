# 15. CI sync and triage

**What:** a scheduled GitHub workflow (written by `ds-sync init --ci`) checks Figma for a new version. When there is one, it:
- regenerates;
- runs the checks;
- opens a pull request that describes the change;
- merges it on its own only if every change is of a kind the team listed as safe.

## Flow

```mermaid
flowchart TB
  CRON[schedule / manual] --> ST[ds-sync status<br/>new Figma version?]
  ST -- no --> END([stop])
  ST -- yes --> GEN[ds-sync generate]
  GEN --> CHG[ds-sync changes<br/>what changed, in words]
  CHG --> AI[interpret new components<br/>optional, capped]
  AI --> T[story tests]
  T --> V[ds-sync visual]
  V --> AU[audit, docs check, quality]
  AU --> TR[ds-sync triage]
  TR --> PRQ[pull request<br/>description = changes + triage]
  TR -->|auto| MG[merge]
  TR -->|review / breaking| WAIT[wait for a person]
```

## Triage rules

| Verdict | When |
| --- | --- |
| breaking | A component, prop or value was removed, or a prop renamed. Code using it would break |
| review | Anything not listed as safe, a failing check, accuracy that dropped, AI proposals |
| auto | Every change is of a kind in `sync.autoMerge.kinds`, nothing is breaking, all checks pass, accuracy did not drop |

The default list of safe kinds is empty, so nothing merges on its own until the team says so:

```json
{ "sync": { "autoMerge": { "kinds": ["styles", "content", "docs"] } } }
```

## Code

`engine/templates/github-workflow.yml`; `engine/src/changes/changes.ts`, `triage.ts`; `engine/src/init.ts`.

## Not yet in the workflow

`ds-sync check` (layer by layer) runs in the app and the CLI, but not yet in CI. See [STATUS.md](../../STATUS.md).
