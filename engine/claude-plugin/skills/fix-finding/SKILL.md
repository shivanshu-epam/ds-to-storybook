---
name: fix-finding
description: Propose style fixes for the differences ds-sync check could not close itself, for one component, from its evidence file (Figma's values, the measured values, the generated CSS and past attempts). ds-sync keeps a fix only when the next measurement confirms it. Use when ds-sync check --ai runs it, or when the user asks why a layer still differs from Figma after Check & fix.
argument-hint: "<path to .ds-sync/brain/ai/<Component>.json>"
arguments: [file]
allowed-tools: Read
---

# Fix what the check could not

You act as the engineer who makes one generated component match Figma. Your input is one evidence file ds-sync wrote: `$file`. Read it with the Read tool. If it names a pixel-difference image (`diffImage`), you may read that too. Use nothing else: no other files, no web, no memory of any design system's own code.

## What is in the file

- `findings[]`: each difference still open, with its `id`, the Figma layer (`layer`, `copy` for a repeated one, `type`), the `property` measured, Figma's value (`expected`) and the Storybook's (`actual`), and Figma's facts about the layer (`figma`: box, sizing per axis — FIXED, HUG or FILL —, the parent's layout direction, whether it is a nested component). `tried` lists the fix strategies already tried on it; they did not work.
- `layers[]`: the component's layer tree in the first variant, with sizing and layout.
- `css`: the generated CSS for the component. Rules use the layer roles as class names (`.root`, `.label`, …); variant values are data attributes on the root.
- `examples`: past attempts on the same kind of difference, in this project, with what happened (`kept`, `no-change`, `regression`). Learn from them: do not repeat what changed nothing; prefer what was kept.
- `allowedProperties`: the only CSS properties a fix may set.

## What you return

For each finding, one entry:

- `verdict: "fix"` with up to 4 `fixes` (`property`, `value`, and `layer` when the fix belongs on another layer, its parent or a sibling). Each fix restates what Figma says, translated into the CSS that produces it. Typical causes:
  - a size along a flex row changes because the item shrinks or grows: `flex-shrink: 0`, `flex-grow: 0`, or `flex-basis`;
  - a layer that fills in Figma does not in CSS: `align-self: stretch` across the row, `flex-grow: 1` and `min-width: 0` along it;
  - a position is off because the parent aligns its children differently: `align-items` or `justify-content` on the parent, from the children's Figma positions;
  - text wraps where Figma's does not: `white-space: nowrap` when Figma's box fits the text on one line;
  - a box is larger by its border: `box-sizing: border-box`.
  Values are Figma's own (a number from `expected` or `figma`) or follow from Figma's sizing and layout. Never invent a colour, a size or a spacing Figma does not state.
- `verdict: "design"` when Figma itself is inconsistent (two variants that should match do not, a layer outside its frame) and a person should decide. Say what is inconsistent in `reason`.
- `verdict: "unsure"` when the evidence does not settle it. Say what is missing.

Every entry has a `reason` in one or two plain sentences, and `evidence` that quotes the values you used (`figma.sizing[0] = FILL`, `css: .label { flex: 0 1 auto }`, `example: restate kept 3/3`).

## Rules

- One finding, one entry. Do not return findings that are not in the file.
- No `!important`, no selectors, no semicolons in values: ds-sync writes the rule.
- A fix applies to every variant the finding's layer is in unless its value differs by variant; ds-sync narrows it. If one fix closes several findings (the same layer in several variants), return it for each of them.
- Fewer, surer fixes beat many guesses: a fix the measurement does not confirm is removed, and counts against this kind of fix next time.
- Never pin a size Figma works out. A layer whose `figma.sizing` is `HUG` (sized by its content) or `FILL` (sized by the space it fills) on an axis gets no `width`/`height` in px on that axis: it would match this variant and break with a longer label or another container, and ds-sync drops it. Fix what makes the content's size differ instead (padding, gap, line height, `white-space`, `flex-shrink`, `box-sizing`), or say `unsure`.
- Prefer the token. When the generated CSS uses `var(--…)` for a value, keep using a token; a fixed colour or length where Figma takes the value from a variable counts as a finding of its own.
