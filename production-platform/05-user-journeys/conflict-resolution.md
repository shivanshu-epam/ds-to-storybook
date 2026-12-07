# Journey 5 — Conflicting changes

**Situation:** the designer changed Button's padding and default size in Figma; a developer changed Button's default size in code and hand-edited `Button.module.css`. **Release:** detection in MVP (file-level, via ownership); aspect-level conflicts with code → Figma in Phase 5.

```mermaid
sequenceDiagram
    actor D as Designer
    actor Dev as Developer
    participant A as App
    participant W as Worker
    actor O as DS owner
    D->>A: Approved change set: Button padding, default size md→lg
    Dev->>A: (merged earlier) Button default size md→sm · CSS hand edit
    A->>W: apply change set
    W->>W: 3-way merge Button.module.css (base = last generated)
    W-->>A: CSS conflict (padding lines) · API conflict: default size (figma lg vs code sm)
    A-->>O: Conflict card: aspect, base, Figma, code, ownership rule suggestion
    O->>A: Padding → Figma wins (visual owner) · default size → keep code (sm), tell designer
    A->>A: merge decisions recorded
    A->>W: regenerate with decisions · PR (no conflict markers)
    A-->>D: "Default size kept as sm by DS owner" (drift note)
```

| Step | User action | UI response | Backend | Data | Approval | Errors → recovery |
| --- | --- | --- | --- | --- | --- | --- |
| Detect | — | Conflict badge on component | Ownership merge + aspect diff | Conflict record | — | — |
| Explain | Open conflict | Base / Figma / code side by side; rule suggestion; optional AI explanation | `explain-conflict` skill (R2) | — | — | AI unavailable → no explanation, same choices |
| Resolve | Choose per aspect: Figma, code, edit, eject | Preview of the result | `merge` decision | Decisions file | **DS owner** (+ designer for visuals) | — |
| Apply | Apply | PR | Generate with decisions | Branch | Reviewer | New conflicts → repeat |
| Follow-up | — | Designer task if code wins on a Figma-owned aspect, or vice versa | Notification / figma-patch | — | — | — |

**Policies available:** `figma-wins`, `code-wins`, `ask` per aspect (default from ownership table), and **eject** when a component has become developer-owned.
