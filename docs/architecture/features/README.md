# Features: how each one works

Each page answers: what the feature does, the flow, the sequence of calls, inputs and outputs, where the code is, and its limits.

| # | Feature | One line |
| --- | --- | --- |
| 01 | [Figma input](01-figma-input.md) | Read a Figma file from the plugin export or the REST API |
| 02 | [Discover and IR](02-discover-and-ir.md) | Find the components and take a normalized snapshot |
| 03 | [Decisions and AI interpretation](03-decisions.md) | Names, roles and usage: proposed by AI, accepted by a person |
| 04 | [Generate the React Storybook](04-generate-react.md) | Components, CSS, tokens, stories and docs from the snapshot |
| 05 | [Web Components](05-web-components.md) | The same components as Lit custom elements, plus a bundle |
| 06 | [Story tests per Figma mode](06-story-tests.md) | Render, interaction and axe tests in every mode |
| 07 | [Visual check](07-visual-check.md) | Figma's render against Storybook's, pixel by pixel |
| 08 | [Check & fix](08-check-and-fix.md) | Every layer measured against Figma; fixes with Figma's values |
| 09 | [The brain](09-brain.md) | Learns which fix strategy works for which kind of difference |
| 10 | [AI fixes](10-ai-fixes.md) | Claude proposes fixes for what is left; kept only if measured |
| 11 | [Quality gates and reports](11-quality.md) | Coverage, story tests, visual match, usage docs, layer match |
| 12 | [Agent-ready](12-agent-ready.md) | Contract, AGENTS.md, MCP and lookups for AI coding agents |
| 13 | [The ds-sync app](13-app.md) | The whole tool in the browser, on this machine: React 18 on the Wix Design System, a local node:http server |
| 14 | [Figma change review](14-change-review.md) | Changes approved per component, in Figma or the app |
| 15 | [CI sync and triage](15-ci-sync.md) | A scheduled pull request when Figma changes; what may merge alone |
| 16 | [Drupal](16-drupal.md) | A theme of Single-Directory Components, and a parity check |
| 17 | [Several Figma files](17-multi-file.md) | Foundations, components and icons in separate files |
| 18 | [Code mode and enhance](18-code-mode.md) | Map Figma to an existing code library; add to existing stories |
| 19 | [A website or one Figma screen](19-website-and-screen.md) | No design system yet: a site's pages or one screen become one |

The diagrams are Mermaid. GitHub and most Markdown viewers draw them.
