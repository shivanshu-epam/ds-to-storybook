# Application information architecture

```mermaid
flowchart TB
    HOME["Dashboard (all projects)"]
    HOME --> PRJ["Project"]
    HOME --> SET["Settings<br/>members · integrations · keys · AI budget"]
    PRJ --> OV["Overview<br/>sync status · gates · pending approvals · failed jobs"]
    PRJ --> REG["Components (registry)"]
    REG --> CD["Component detail<br/>lineage · props · variants · tokens · history · quality"]
    PRJ --> CH["Changes<br/>Figma → code · code → Figma · conflicts"]
    CH --> CSD["Change set detail<br/>items · before/after · impact · approvals"]
    PRJ --> SY["Sync<br/>versions · PRs · builds · deployments"]
    PRJ --> QL["Quality<br/>gates over time · visual report · tests"]
    PRJ --> AI["AI proposals<br/>names · usage · code map · spend"]
    PRJ --> JB["Jobs<br/>live log · history"]
    PRJ --> PS["Project settings<br/>files · repo · targets · ownership · approvers"]
```

| Area | Primary persona | Top tasks | Existing studio equivalent |
| --- | --- | --- | --- |
| Dashboard | DS owner | See what needs attention across projects | — |
| Overview | All | Is everything in sync? What's waiting for me? | Results section |
| Components | DS owner, developer | Find a component; see its state and lineage | — |
| Changes | DS owner, developer | Review/apply change sets; resolve conflicts | — |
| Sync | DS owner | Versions, PRs, deployments | — |
| Quality | DS owner | Gate trends; open visual differences | Results tiles, quality page |
| AI proposals | DS owner | Run, review, accept proposals; spend | AI proposals section |
| Jobs | All | Watch a build; debug a failure | Build & verify + log |
| Settings | Owner | Members, integrations, keys | Keys section |

**Navigation rule:** every "waiting for you" count links straight to the filtered list where the action is.

**Figma plugin IA** (separate surface): `Changes` (default) · `Code changes` (Phase 5) · `Export` (today's buttons) · `Connection` (binding, pairing).
