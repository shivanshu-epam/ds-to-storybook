# Journey 4 — Developer modifies component code (code → Figma)

**Release:** Phase 5 (after MVP). Feasibility and limits: [bidirectional-sync.md](../03-research/bidirectional-sync.md).

```mermaid
sequenceDiagram
    actor Dev as Developer
    participant G as GitHub
    participant A as App
    participant W as Worker
    participant E as Engine
    actor D as Designer
    participant P as Plugin v2
    Dev->>G: Merge PR: Button gains size "xl" · token color/primary changed
    G-->>A: push webhook (main)
    A->>W: job code-snapshot
    W->>E: code/analyze + contract + tokens.json
    E-->>W: diff vs synced contract
    W->>W: classify: token = exact (1) · new enum value = transform (2)
    W-->>A: figma-patch proposal fp_7 (2 ops)
    A-->>D: Notification: 2 code changes for Figma
    D->>P: Open plugin → "Code changes" tab
    P->>A: GET patch fp_7
    D->>P: Preview, approve both
    P->>P: setValueForMode(color/primary) · clone Size=Lg → Size=Xl
    P-->>D: "Restyle Size=Xl" task (visuals are the designer's)
    P->>A: POST applied + new fingerprints
    A->>A: Baseline updated · drift cleared for applied items
```

| Step | User action | UI response | Backend | Data | Approval | Errors → recovery |
| --- | --- | --- | --- | --- | --- | --- |
| Detect | Merge code | — | Code snapshot job on push | Code snapshot | — | Code not analysable (non-TS) → report only |
| Classify | — | App lists items by class 1–5 | `figmapatch/` classifier | Patch proposal | — | Unknown change → class 5 task |
| Notify | — | Designer notified | Notification | — | — | — |
| Review | Preview in plugin | Before/after, affected instances | Plugin reads patch | — | **Designer** | Target set missing (deleted) → item invalid |
| Apply | Apply | Progress, undo hint | Plugin API writes | Figma file | — | API error → partial-apply report; Figma undo; re-run is idempotent per op |
| Confirm | — | Drift cleared | New fingerprints → baseline | Baseline | — | Hash mismatch → re-export required |

**Not done automatically:** visual restyling, layout, behaviour, ARIA (class 4/5 → tasks or docs).
