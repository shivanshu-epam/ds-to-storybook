# 18. Code mode and enhance

**What:** for a team that already has components or stories:
- **Code mode:** the stories render the team's own components. Code wins for the API (prop and value names); Figma keeps visuals and tokens. Every Figma property is mapped to a prop, or listed as unmapped.
- **Enhance mode:** the team's existing stories are read and checked against Figma. Only what is missing is added, as `.figma.stories` files.
- **Eval:** how close the generated API is to a reference library, prop by prop.

## Flow

```mermaid
flowchart LR
  CODE[your components<br/>TypeScript] --> API[read the public API<br/>TypeScript checker]
  IR[(IR)] --> MAP[name matching<br/>Figma property → prop]
  API --> MAP
  MAP -->|left open| AI[ds-sync map<br/>Claude proposes, capped]
  AI --> DEC[(decisions: proposed → accepted)]
  MAP --> ST[stories that render your components]
  DEC --> ST
  STX[your stories] --> EX[read with the TS parser]
  EX --> EN[compare with Figma<br/>shown / control only / missing]
  EN --> ADD[.figma.stories previews<br/>ds-sync enhance apply]
```

## Config

```json
{ "generate": { "code": { "from": "../app/src/components", "stories": "../app/src" } } }
```

## Commands

```bash
ds-sync generate                       # code map and enhance previews
ds-sync map --only Button              # AI proposals for what matching left open
ds-sync decisions accept --only Button --by Sam
ds-sync enhance apply                  # add the previewed .figma.stories files next to yours
ds-sync eval --reference ../lib/src/components
```

## Code

`engine/src/code/` (api, map, analyze), `engine/src/enhance/`, `engine/src/ai/codemap.ts`, `engine/src/eval/eval.ts`, `engine/src/generate/code/stories.ts`.
