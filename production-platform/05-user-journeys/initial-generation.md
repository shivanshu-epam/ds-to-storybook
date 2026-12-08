# Journey 2 — Initial Storybook generation

**Path:** plugin export → import → IR → mapping → generation → verification → GitHub PR. **Release:** MVP (mostly existing steps, now project-based).

```mermaid
sequenceDiagram
    actor U as DS owner
    participant UI as App
    participant W as Worker
    participant E as [E] Engine
    participant G as GitHub App
    U->>UI: Run analysis
    UI->>W: job analyse
    W->>E: discover + extractIR (export or API)
    E-->>W: discovery.md, IR, warnings
    W-->>UI: Registry preview: 44 components, 828 variants, tokens, open questions
    U->>UI: Review: exclude sets, confirm templates, (optional) propose names with AI
    U->>UI: Generate
    UI->>W: job build (existing Build & verify)
    W->>E: generate → install → tests → Storybook → visual → quality
    E-->>W: Storybook + quality.json
    W-->>UI: Gates: Complete · Works · Looks right · Sourced
    U->>UI: Open PR
    UI->>W: job open-pr
    W->>G: branch ds-sync/initial, commit (code + config + decisions + registry + baseline)
    G-->>UI: PR link, CI status
```

| Step | User action | UI response | Backend | Data | Approval | Errors → recovery |
| --- | --- | --- | --- | --- | --- | --- |
| Analyse | Run analysis | Live log, then registry preview | `discover`, `extractIR` (exist) | IR blob, registry draft | — | Figma API rate limit → suggest export; plugin warnings listed |
| Review | Exclude, rename, force template | Preview updates | Config overrides (exist) | Config draft | DS owner | — |
| AI (optional) | Propose names/descriptions | Cost estimate, cap | `interpret` (exists) | proposed decisions | Accept per component | Over budget → stops at cap |
| Generate & verify | Generate | Steps with time (exists) | `build` job (exists) | Storybook in checkout; quality | — | Test run too long → sharded runs (P2); failure → step log |
| PR | Open PR | Link, CI checks | GitHub App commit | Branch, PR | Reviewer merges | Branch protection blocks → shown; App lacks permission → admin prompt |
| Merge | (GitHub) | Status "merged" | Webhook | Baseline v1 = merged state | — | Closed → project back to "generated" |

**Result:** first Storybook in the repo; the baseline exists in git; the registry is populated.
