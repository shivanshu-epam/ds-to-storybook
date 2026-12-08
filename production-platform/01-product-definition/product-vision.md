# Product vision

## One sentence

**ds-sync is the design-system infrastructure that keeps Figma, code, Storybook and Drupal in step, with every change reviewed by a person and every result measured.**

It is not another Figma-to-code plugin: the compiler is deterministic, the AI only proposes, and the platform's job is to coordinate, approve and prove.

## Who it is for

| Persona | Today's pain | What the platform gives them | Main surface |
| --- | --- | --- | --- |
| **Designer** (DS designer) | Doesn't know what their Figma change will do in code; can't stop an unfinished change going downstream | See their changes as a list, approve or reject each one, see the impact before it ships | Figma plugin |
| **Design-system owner** | Drift between Figma, code and docs; no evidence of quality | One registry of components, a sync dashboard, quality gates over time, approvals and audit | Web application |
| **Frontend developer** | Generated code overwrites their edits; Figma changes arrive as surprises | Reviewable PRs with change summaries; ownership rules; code changes proposed back to Figma | GitHub + application |
| **Drupal developer** (future) | Rebuilds every component in Twig by hand | SDC components generated from the same model, with tokens | Drupal codebase |
| **AI coding agent** | Guesses component APIs | Verified contract, Storybook MCP/skills, AGENTS.md | Storybook |

## The ecosystem

```mermaid
flowchart LR
    FIG["Figma<br/>[E] plugin export · [N] review + approvals"]:::mix
    APP["ds-sync application<br/>[M] studio → platform"]:::modified
    ENG["ds-sync engine<br/>[E] deterministic compiler"]:::existing
    GH["GitHub<br/>[E] Actions PRs · [N] GitHub App"]:::mix
    SB["Storybook<br/>[E] React · Lit · MCP"]:::existing
    DR["Drupal<br/>[F] SDC adapter"]:::future
    CODE["Existing code<br/>[F] reverse engineering"]:::future
    FIG -->|"approved change sets"| APP
    APP --> ENG
    ENG --> SB
    APP -->|"branch · PR"| GH
    GH -->|"merged"| SB
    ENG -.-> DR
    GH -->|"code changes"| APP
    APP -.->|"[N] proposals, designer applies"| FIG
    CODE -.-> APP
    classDef existing fill:#e8f5e9,stroke:#2e7d32
    classDef modified fill:#fff8e1,stroke:#f9a825
    classDef mix fill:#e3f2fd,stroke:#1565c0
    classDef future fill:#f5f5f5,stroke:#9e9e9e,stroke-dasharray:4 3
```

## Non-negotiable principles (from the brief, unchanged)

| # | Principle | How the architecture enforces it |
| --- | --- | --- |
| 1 | Preserve the ds-sync investment | The engine is the only compiler; the platform calls the CLI/engine (ADR-001) |
| 2 | Deterministic core | AI outputs are schema-checked data; generation never calls AI |
| 3 | Low/no cost | Customer-hosted first; no Redis; AI optional; Figma plugin instead of paid API tiers where possible |
| 4 | Application-first | Every everyday task in the app or the plugin; the CLI stays for automation |
| 5 | Controlled bidirectional sync | Change sets with item-level approval in both directions |
| 6 | Human approval | No change reaches a branch, or Figma, without an approval record |
| 7 | No silent overwrite of developer work | Ownership markers, three-way merge, eject (ADR-010) |
| 8 | Measurable quality | Quality gates per run, accuracy dimensions per project (see requirements) |
| 9 | Agent-ready | Contract + Storybook MCP/skills; agents propose, never apply |
| 10 | Extensible integrations | Adapters around one model: Figma, GitHub, Storybook, Drupal, code |

## What "success" looks like in 6 months (proposed, to confirm)

- A real design team runs Figma → approved change → PR → merged Storybook **without the terminal**, weekly.
- Zero developer edits lost (measured by the ownership check on every generation).
- Every component in the registry has a Figma identity, a Storybook mapping and a quality status.
- The agent test has a published baseline vs ds-sync number on at least one system.
