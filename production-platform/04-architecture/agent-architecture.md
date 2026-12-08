# Agent architecture

**Rule:** the deterministic compiler is the only writer of generated code. Agents analyse, interpret, propose, explain. Every proposal is a decision entry validated by the existing schema and hook, and applied only after a person accepts it.

## Diagram 11 — Agent orchestration

```mermaid
flowchart TB
    subgraph TRIG["Triggers"]
        T1["User clicks 'Propose' in the app"]
        T2["Sync workflow (sync.interpret)"]
        T3["Conflict detected (R2)"]
    end
    subgraph ORCH["[M] Job orchestrator"]
        J["AI job<br/>budget cap · model · project key"]:::modified
    end
    subgraph CTX["[E] Context (deterministic)"]
        RV["review/ evidence files<br/>+ lessons"]:::existing
        CM["code map gaps"]:::existing
        VS["visual causes"]:::existing
        CF["[N] conflict pack<br/>base · figma · code"]:::new
    end
    subgraph AG["[E] Claude Code plugin (claude -p)"]
        S1["interpret-component"]:::existing
        S2["write-usage"]:::existing
        S3["map-code"]:::existing
        S4["diagnose-fidelity"]:::existing
        S5["review-decisions"]:::existing
        S6["[N] explain-conflict"]:::new
    end
    HK["[E] validate-decisions hook<br/>schema + Figma check"]:::existing
    DEC["[E] ds-sync.decisions.json<br/>status: proposed"]:::existing
    HUM{"Person<br/>accept · edit · reject"}
    GEN["[E] Generator applies accepted"]:::existing
    LES["[E] Lessons"]:::existing
    T1 & T2 & T3 --> J
    J --> RV & CM & VS & CF
    RV --> S1 & S2
    CM --> S3
    VS --> S4
    CF --> S6
    S1 & S2 & S3 & S4 & S6 --> HK --> DEC --> HUM
    S5 -. helps .-> HUM
    HUM -->|accept| GEN
    HUM -->|edit/reject| LES --> RV
    classDef existing fill:#e8f5e9,stroke:#2e7d32
    classDef modified fill:#fff8e1,stroke:#f9a825
    classDef new fill:#e3f2fd,stroke:#1565c0
```

| Component | Responsibility | Permission |
| --- | --- | --- |
| AI job | Runs one skill headless with a per-call budget; records cost | Reads project files; writes only `.ds-sync/review/answers/*` |
| Context builders | Deterministic evidence (exists) | — |
| Skills | Produce structured answers | No network except the model; no repo writes |
| Hook | Rejects invalid output before it reaches decisions | — |
| Person | The only path from `proposed` to `accepted` | Role-checked (DS owner / designer) |
| Generator | Applies accepted decisions | — |

## Consuming agents (outside our control)

| Surface | Serves | Ours to do |
| --- | --- | --- |
| Storybook MCP (`addon-mcp`) | Docs, stories, previews, tests | Correct content; enable for WC |
| Storybook 11 skills | Same, via shell | Install in generated projects after the upgrade PoC |
| `AGENTS.md`, `contract.json` | Rules, whole system in one read | Exists |
| Figma MCP + Code Connect | Real code in Figma context | Optional emitter (ADR-011) |

## Permissions matrix

| Actor | Read code | Write generated code | Write decisions | Accept decisions | Write Figma | Open PR |
| --- | --- | --- | --- | --- | --- | --- |
| Engine | ✓ | ✓ | — | — | — | — |
| AI skill | ✓ (project) | ✗ | proposed only | ✗ | ✗ | ✗ |
| Platform worker | ✓ | via engine | — | — | — | ✓ (approved only) |
| Designer | ✓ | ✗ | ✓ | Figma items | ✓ (plugin) | ✗ |
| DS owner | ✓ | ✗ | ✓ | all | ✓ | ✓ |
| Developer | ✓ | own files | ✓ | code items | ✗ | ✓ |
