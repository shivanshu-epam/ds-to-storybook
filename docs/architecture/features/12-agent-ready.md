# 12. Agent-ready

**What:** AI coding agents (Claude Code, Cursor, Copilot) build UI with the design system **by looking things up, not guessing**. Every generated Storybook carries:
- a contract;
- the rules, in AGENTS.md;
- Storybook's MCP server.

The CLI answers lookups without calling Figma.

## Flow

```mermaid
flowchart LR
  GEN[generate] --> C[contract.json<br/>props, values, Figma source,<br/>usage, accuracy per component]
  GEN --> A[AGENTS.md<br/>rules + how to look up]
  GEN --> MCP["@storybook/addon-mcp<br/>stories and docs"]
  GEN --> CEM[custom-elements.json<br/>Web Components]
  C --> LK[ds-sync component / components / tokens]
  APP[your app repo] -->|ds-sync agents init| AM[AGENTS.md or CLAUDE.md section]
  AM --> AGENT((AI agent))
  LK --> AGENT
  MCP --> AGENT
```

## Sequence: an agent builds a screen

```mermaid
sequenceDiagram
  actor Dev as Developer
  participant Agent as AI agent
  participant CLI as ds-sync lookups
  participant SB as Storybook MCP
  Dev->>Agent: "build the settings page"
  Agent->>Agent: read AGENTS.md (from agents init)
  Agent->>CLI: ds-sync components --json
  CLI-->>Agent: components, purpose, matches Figma?
  Agent->>CLI: ds-sync component Button --json
  CLI-->>Agent: import, props, values, usage
  Agent->>CLI: ds-sync tokens spacing
  CLI-->>Agent: CSS variables per mode
  Agent->>SB: stories and docs for an example
  Agent-->>Dev: code using real props and tokens
```

## In the app

**Integrations → Connect your coding agent to the Storybook** has:
- the `claude mcp add --transport http <name> http://localhost:<port>/mcp` command to copy;
- AGENTS.md;
- **Add to my app**, which runs `agents init` on a folder the person picks.

**Test it: can an agent build real screens with it?** runs `agent-test`, after an **Estimate** and within its own cap.

## Commands

```bash
ds-sync components --json
ds-sync component Button --json
ds-sync tokens color --json
ds-sync agents init --dir ../my-app      # idempotent
ds-sync agent-test --dry-run             # the screens and the cap; costs nothing
```

**Agent test:** can an agent rebuild the design system's example screens? It is scored on whether the screen builds, stays on-system, looks right and is accessible. Each screen is one capped Claude call. `--baseline` runs the same screens without the agent files, to show what they add.

## Code

`engine/src/generate/agents.ts`, `engine/src/agents/lookup.ts`, `engine/src/agenttest/agenttest.ts`, `engine/app/src/screens/agents.tsx`.
