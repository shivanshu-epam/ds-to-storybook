# Why ds-sync exists

> **In one line:** a design system lives in Figma, but teams build with code. ds-sync turns the Figma file into a tested Storybook, **proves** it matches Figma, fixes what does not, and keeps it in sync.

## The problem

```mermaid
flowchart LR
  F[Figma design system<br/>the designers' truth] -. hand-built, by people .-> S[Storybook + components<br/>the developers' truth]
  S -. drifts .-> X[Two truths:<br/>colours, spacing, states,<br/>props that differ]
  F -- changes every week --> X
  X --> C[Cost: rework, review cycles,<br/>bugs found by users,<br/>AI agents that guess]
```

| Pain today | Why it hurts |
| --- | --- |
| Building a Storybook from Figma by hand | Weeks of work per design system, and it is never finished |
| Figma changes after the build | Nobody knows what changed, so code drifts silently |
| "Does it match Figma?" | Answered by eye, one screen at a time. Never proven |
| AI writing components | Cheap once, then the cost and the risk come back on every run. The output differs from run to run and cannot be proven right |
| AI agents building app screens | Agents guess props and tokens when no contract tells them |

## What ds-sync does instead

```mermaid
flowchart LR
  A[Figma file] --> B[Compiler<br/>deterministic, ~$0 per run]
  B --> C[Storybook<br/>React or Web Components]
  C --> D[Measure<br/>tests, pixels, every layer]
  D --> E{Matches Figma?}
  E -- no --> F[Brain fixes it<br/>with Figma's own values]
  F --> B
  E -- yes, or explained --> G[Ship<br/>Storybook, agent files,<br/>Drupal theme, PR]
  A -- next change --> H[Review per component<br/>only approved changes generate]
  H --> B
```

**Principles:**
1. **A compiler, not an agent:** the same Figma file always gives the same code. AI only gives judgement (names, usage text, hard fixes), always as data a person can accept or reject.
2. **Figma is the source for looks;** WAI-ARIA patterns are the source for behaviour.
3. **Proof, not claims:** every story is a test, and every layer is measured against Figma. "Accurate" means every difference is either fixed or explained.
4. **Nothing reaches code unreviewed:** changes arrive as pull requests, or are approved per component.
5. **Local and private:** it runs on your machine or CI. Nothing is sent anywhere except Figma calls and, only if turned on, Claude calls.

## Who it is for

| Person | What they get |
| --- | --- |
| Design-system team | A Storybook generated from Figma in hours, with a measured accuracy report |
| Designer | Approves Figma changes per component, inside Figma, before they reach code |
| App developer | Real components with typed props, docs per prop, and tokens in every Figma mode |
| AI agent (Claude Code, Cursor…) | `AGENTS.md`, `contract.json`, the Storybook MCP and lookup commands, so it builds with the system instead of guessing |
| Drupal site builder | The same components as Drupal Single-Directory Components |
| Engineering manager | A gate in CI: an update merges only when it is safe and checked |

## When to use it

```mermaid
flowchart TD
  Q1{Is your design system<br/>in Figma, with components<br/>and variants?} -- no --> N1[Not a fit yet:<br/>ds-sync reads Figma components]
  Q1 -- yes --> Q2{Do you have code<br/>for these components?}
  Q2 -- no --> G[Generate mode<br/>ds-sync builds the components<br/>and the Storybook]
  Q2 -- yes --> Q3{Do you have a Storybook?}
  Q3 -- no --> CM[Code mode<br/>stories render your components;<br/>Figma gives the visuals]
  Q3 -- yes --> EN[Enhance mode<br/>adds only what is missing<br/>as .figma.stories]
  G & CM & EN --> K[Keep in sync:<br/>change review, CI, triage]
```

**Use it when:**
- you are starting a component library from a Figma design system;
- your Storybook and Figma have drifted and you need to know where;
- Figma changes often and you want reviewed, automatic updates;
- AI agents in your team build UI and need a reliable contract;
- you need the same components in React, Web Components and Drupal.

**Do not use it when:**
- your design lives in Figma frames with no components or variants (draw components first);
- the code, not Figma, is your source of truth for looks (use your own Storybook, perhaps with enhance mode only);
- you need a pixel copy of a live site that was not built from the Figma file (ds-sync matches Figma, not the site).

## How it compares

| Approach | Cost per run | Same output every run | Proven match | Stays in sync |
| --- | --- | --- | --- | --- |
| Hand-built Storybook | People-weeks | Yes | No | By hand |
| Agent writes components (Figma MCP) | High, every run | No | No | Re-run, re-review |
| Figma Code Connect | Low | Yes | No: maps to existing code | Mapping only |
| **ds-sync** | **About $0 (AI optional and capped)** | **Yes** | **Yes: tests, pixels, every layer** | **Change review + CI** |

## Read next

- How it was built: [HOW-IT-WAS-BUILT.md](HOW-IT-WAS-BUILT.md)
- Who does what, step by step: [USER-FLOWS.md](USER-FLOWS.md)
- How it works inside: [../architecture/HLD.md](../architecture/HLD.md)
- Try every feature: [../TEST-EVERY-FEATURE.md](../TEST-EVERY-FEATURE.md)
