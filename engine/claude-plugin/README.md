# ds-sync Claude Code plugin

Skills that run the ds-sync CLI and handle the judgement calls Figma leaves open. The CLI works without them; see [docs/HYBRID.md](../../docs/HYBRID.md) for why the work is split this way.

| Part | What it does |
| --- | --- |
| Skill `ds-sync` | Sets up and runs ds-sync, asks the questions only a person can answer, explains the reports |
| Skill `interpret-component` | Proposes code names and descriptions for one component from its review file (Figma evidence only) |
| Skill `write-usage` | Drafts usage guidance (when to use, when not, per variant, content) for one component from its usage evidence file; every sentence cites a numbered source |
| Skill `judge-difference` | Suggests accept, fix the code or fix the design for one variant that differs from its design, from its three pictures (design, Storybook, difference) and its measured differences; a suggestion a person confirms |
| Skill `map-code` | Code mode: proposes how the Figma properties name matching left open are set on the real component (prop, value, parent prop, separate component, or not in code), from its code-map evidence file |
| Skill `read-website` | Names what `ds-sync from-website` read from a website: which parts are real components, their names, descriptions and variant names, colour roles and the type scale (names only; every value stays as measured) |
| Skill `review-decisions` | Walks a person through the proposals to accept, edit or reject them |
| Skill `diagnose-fidelity` | Sorts failing tests and visual differences into design, generator, decision and rendering issues |
| Skill `improve-accuracy` | Runs Check & fix (the brain's fix strategies, kept only when measured), reads the accuracy account and what the brain learned, and says who acts on what is left |
| Skill `fix-finding` | Proposes style fixes for the differences the strategies could not close, for one component, from its evidence file and past attempts (`ds-sync check --ai`) |
| Agent `component-interpreter` | Runs `interpret-component` on a batch in its own context |
| Hook (after Write or Edit) | Validates `ds-sync.decisions.json` and shows errors to Claude |

## Install

In Claude Code:

```
/plugin marketplace add shivanshu-epam/ds-to-storybook
/plugin install ds-sync@ds-sync
```

From a checkout, for development: `claude --plugin-dir engine/claude-plugin`.

## Headless and CI

`ds-sync interpret` runs `claude -p "/ds-sync:interpret-component <file>" --plugin-dir <this folder> --output-format json --json-schema schemas/proposal.schema.json --allowedTools Read --permission-mode dontAsk --model sonnet --strict-mcp-config`, one call per open component, and merges the schema-checked answers into `ds-sync.decisions.json` as proposals. Extra flags go in `DS_SYNC_CLAUDE_ARGS` (for example `--bare` in CI with `ANTHROPIC_API_KEY`).

Every call ds-sync makes uses Sonnet unless `--model` says otherwise. It also passes `--strict-mcp-config`, so the MCP servers in a person's own Claude settings are not loaded into the call. Those servers can raise a call's cost past its cap. A result with subtype `error_max_budget_usd` means the call stopped at its cap before it answered; if that happens to the run's first call, the run stops and says to raise the cap per call.

`ds-sync from-website <url> --ai` runs `/ds-sync:read-website <.ds-sync/website/evidence.json>` with `schemas/website.schema.json`, capped by `--budget` (default $0.50), and keeps the answer in `.ds-sync/website/understanding.json`: reading the same site again reuses it at no cost. Without `--ai`, ds-sync's own rules name everything.

`ds-sync usage` runs `/ds-sync:write-usage <.ds-sync/usage/<Component>.json>` the same way with `schemas/usage.schema.json`. The engine keeps only sentences whose cited sources exist, stores the cited text with them, and merges the result into `ds-sync.decisions.json` under `sets[<set>].usage` as a proposal. An answer written in a session is recorded with `ds-sync usage --from <answer.json> --only <Component>`.

`ds-sync judge --budget-total <usd>` runs `/ds-sync:judge-difference <.ds-sync/check/verdicts/<variant>.json>` the same way with `schemas/verdict.schema.json`, one call per variant with open differences it has not judged yet (pictures first), each capped (`--budget`, default $0.15), and never starts a call that could pass the total. Verdicts go to `.ds-sync/check/verdicts.json` with the differences they judged, and hold only while those are still what is open. The app runs it after each build and check when **AI & spending** allows it and Claude is connected.

`ds-sync map` runs `/ds-sync:map-code <.ds-sync/code-map/<Component>.json>` the same way with `schemas/code-map.schema.json`, for components with open Figma properties. The engine keeps only mappings the code's API can express and merges them into `ds-sync.decisions.json` under `sets[<set>].code` as a proposal. A session's answer is recorded with `ds-sync map --from <answer.json> --only <Component>`.

`ds-sync check --ai --budget-total <usd>` runs `/ds-sync:fix-finding <.ds-sync/brain/ai/<Component>.json>` the same way with `schemas/fix-proposal.schema.json`, after the deterministic strategies, for what they could not close. Each call is capped (`--budget`, default $0.30) and the run stops before a call could pass the total. The evidence holds the findings, the component's CSS and up to five past attempts per kind of difference from `.ds-sync/brain/episodes.jsonl`. The engine keeps only allowed properties and plain values, writes the fixes with `by: "ai:<model>"`, and removes every one the next measurement does not confirm.

In GitHub Actions, the same skills run through `anthropics/claude-code-action@v1` with `plugin_marketplaces` and `plugins` inputs, or through `ds-sync interpret` in a step that has Claude Code installed. Proposals go into the pull request for a person to review; nothing is accepted automatically.
