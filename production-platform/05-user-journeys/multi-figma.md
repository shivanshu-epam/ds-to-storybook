# Journey 6 — Several Figma files, one design system

**Release:** R2 (data model ready in MVP). Architecture: [multi-figma-architecture.md](../04-architecture/multi-figma-architecture.md).

```mermaid
sequenceDiagram
    actor O as DS owner
    participant A as App
    participant W as Worker
    O->>A: Add files: Foundations (role foundations), Core (components), Patterns
    A-->>O: Pairing codes per file
    Note over A: Each file paired from its own plugin session
    O->>A: Run analysis
    A->>W: extract IR per file
    W-->>A: Conflicts: color/primary defined in Foundations and Core · "Card" in Core and Patterns (different keys)
    O->>A: Token precedence = Foundations · Card: keep both, namespace Patterns/Card
    A->>W: build project view → generate one Storybook
    W-->>A: Storybook with sections per file role · project snapshot {F:v12, C:v40, P:v3}
```

| Step | User action | UI response | Backend | Data | Approval | Errors → recovery |
| --- | --- | --- | --- | --- | --- | --- |
| Add files | Add file, choose role | Pairing code | Pairing | `figma_files` rows | — | Same file twice → rejected (binding) |
| Analyse | Run | Per-file progress | IR per file | IR blobs | — | One file fails → others continue; build blocked until fixed |
| Resolve | Token precedence; duplicates | Conflict list | Identity decisions | Config + decisions | DS owner | Unresolved → generate blocked (`duplicates: error`) |
| Generate | Generate | One Storybook | Project view | Branch | Reviewer | — |
| Later change | Designer edits Core | Only Core's items | Incremental | — | Core's approvers | Change in Foundations → impact across files shown |
