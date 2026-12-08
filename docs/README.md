# ds-sync documentation

> **ds-sync** turns a Figma design system into a tested Storybook, proves the Storybook matches Figma, fixes what does not, and keeps the two in sync.

## Where to start

```mermaid
flowchart LR
  Q{What do you need?} --> W[Why it exists,<br/>when to use it]
  Q --> U[Use it]
  Q --> T[Test every feature]
  Q --> A[How it works inside]
  Q --> S[What is done and next]
  W --> W1[product/WHY.md]
  U --> U1[GETTING-STARTED.md<br/>product/USER-FLOWS.md]
  T --> T1[TEST-EVERY-FEATURE.md]
  A --> A1[architecture/HLD.md<br/>architecture/LLD.md<br/>architecture/features/]
  S --> S1[STATUS.md]
```

## Product

| Document | Answers |
| --- | --- |
| [product/WHY.md](product/WHY.md) | Why ds-sync was built, who it is for, when to use it and when not |
| [product/HOW-IT-WAS-BUILT.md](product/HOW-IT-WAS-BUILT.md) | The approach, the order, the big choices and the lessons |
| [product/USER-FLOWS.md](product/USER-FLOWS.md) | Designer, engineer, developer, agent, Drupal and CI flows |
| [STATUS.md](STATUS.md) | What is done, what waits on you, what is next |

## Use and test

| Document | Answers |
| --- | --- |
| [GETTING-STARTED.md](GETTING-STARTED.md) | Set up a design system and keep it in sync (CLI and app) |
| [TEST-EVERY-FEATURE.md](TEST-EVERY-FEATURE.md) | Every feature, end to end, on one design system, with what you should see |
| [RELEASING.md](RELEASING.md) | How a release of the CLI and the Claude plugin is made |

## Architecture

| Document | Answers |
| --- | --- |
| [architecture/HLD.md](architecture/HLD.md) | System context, building blocks, main flow, principles, data, deployment |
| [architecture/LLD.md](architecture/LLD.md) | Modules, data model, files, interfaces, algorithms, errors, testing |
| [architecture/features/](architecture/features/README.md) | One page per feature (18), with flows and sequence diagrams |
| [ADRs](../production-platform/10-decisions-and-risks/architecture-decision-records.md) | The 20 architecture decisions and what would change them |

## Evidence and history

| Document | Answers |
| --- | --- |
| [13-hard-test.md](../production-platform/13-hard-test.md) | Measured on Ant and Carbon: what works, how well, what breaks |
| [PROJECT-JOURNEY.md](PROJECT-JOURNEY.md) | The whole project from the first commit to the app |
| [production-platform/](../production-platform/README.md) | The plan for the production product: research, architecture, costs, roadmap |
| [pilots/carbon-button.md](pilots/carbon-button.md) | Carbon's Button, story by story, against Carbon's own Storybook |
| [fidelity/](fidelity/README.md) | The fidelity audit, standard and quality framework |

## Earlier strategy (for background)

[STRATEGY.md](STRATEGY.md) (the original strategy), [HYBRID.md](HYBRID.md) (Blade benchmark, hybrid AI), [REFERENCE-MODE.md](REFERENCE-MODE.md) (rejected), [DOCS-ENGINE.md](DOCS-ENGINE.md), [FUTURE-READY.md](FUTURE-READY.md) and [END-TO-END.md](END-TO-END.md).
