# Example: Carbon v11, real components (code mode)

ds-sync on IBM's Carbon Design System: the Figma community file, and Carbon's own React components from `@carbon/react`. This folder holds what a team reviews and keeps in git; the Figma export and the generated Storybooks are not committed.

| File | What it is |
| --- | --- |
| `ds-sync.config.json` | Three targets from one Figma file: generated React and Web Components Storybooks, and `storybook-code`, a Storybook of `@carbon/react` set up from Figma. `code.knownIssues` lists accessibility issues in Carbon's own markup, each with its story, axe rule and reason; `code.examples` gives data Figma does not have |
| `ds-sync.decisions.json` | How the Figma properties name matching could not settle are set on `@carbon/react` (the `code` block of each set), drafted with the map-code skill. They are **proposed**: the config previews them (`decisions.apply: "proposed"`) until a person accepts them |
| `ds-sync.docs-baseline.json` | The documentation gate's reviewed baseline |
| `code/` | The npm packages the real components come from |

## Run it

1. Get the Figma export. Open the Carbon community file, *(v11) Carbon Design System (Community)*, duplicate it to your drafts, run the ds-sync Figma plugin (`plugin/` in this repository) with renders on, and save `figma-export.zip` here.
2. Install Carbon: `cd code && npm ci && cd ..`
3. From the repository root: `scripts/demo.sh examples/carbon`

The demo generates the three Storybooks, runs the story tests of `storybook-code`, writes the quality report, and starts Storybook with its MCP server for agents.

## Review the decisions

```bash
npx ds-sync decisions validate
npx ds-sync decisions accept --only Tooltip
```

Read each proposal in `ds-sync.decisions.json` first: the reason, the evidence, and the open questions. Low-confidence ones (AILabel's sizes, FluidPasswordInput's "Show text") have questions for a person.
