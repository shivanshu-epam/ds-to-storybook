# Journey 3 — Designer modifies the design system (Figma → Storybook)

**Actors:** designer (approves in Figma), DS owner/developer (applies, reviews PR). **Release:** MVP.

```mermaid
sequenceDiagram
    actor D as Designer
    participant P as Plugin v2
    participant A as App
    participant W as Worker
    participant G as GitHub
    D->>D: Edit Button (padding) and Badge (new variant)
    D->>P: Open ds-sync plugin
    P->>A: GET baseline hashes
    P-->>D: 2 changed sets: Button (styles), Badge (variants +1)
    D->>P: Approve Button, reject Badge ("not ready")
    P->>A: POST incremental export @2 + decisions
    A->>A: Verify hashes · diffIR confirms · impact: Button used by Dialog, Form
    A-->>D: Change set chg_42: 1 approved, 1 rejected
    actor O as DS owner
    O->>A: Apply chg_42
    A->>W: apply-changeset
    W->>W: next IR = baseline + Button · generate --only Button, Dialog, Form
    W->>G: commit + PR (summary, triage, quality)
    G-->>A: checks pass · merged by reviewer
    A->>A: Button: merged · Badge: rejected (stays at baseline)
```

| Step | User action | UI response | Backend | Data | Approval | Errors → recovery |
| --- | --- | --- | --- | --- | --- | --- |
| Detect | Open plugin | List of changed sets with kinds | Fingerprint vs baseline | — | — | No binding → pair; no network → offline export |
| Review | Inspect before/after | Property/variant/token diff; render thumbnails | `diffIR` lines (exists) | — | — | Large file → page-by-page progress (exists) |
| Decide | Approve / reject / approve all | Status per item | Change set items | DB | **Designer** | Edits after approval → item `superseded`, re-review |
| Send | Send approved | Link to app | `/plugin/changes` or zip | blob + change set | — | Upload fails → retry; zip fallback |
| Apply | Apply in app | Job progress | Incremental generate | Branch | DS owner/developer | Merge conflict → draft PR |
| Merge | Review PR | Status updates | Webhooks | Baseline advanced | **Reviewer** | CI fails → fix forward or close (items back to pending) |

**Rejected items** stay visible as "drift: Figma differs from synced" until approved or reverted in Figma.
