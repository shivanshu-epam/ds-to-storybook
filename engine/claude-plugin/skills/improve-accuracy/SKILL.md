---
name: improve-accuracy
description: Make a ds-sync Storybook match Figma more closely. Runs Check & fix (the brain picks a fix strategy per kind of difference and keeps only what the next measurement confirms), reads the accuracy account and what the brain learned, and explains what is left and who should act on it. Use when the user asks how accurate the Storybook is, to fix differences from Figma, why a component still differs, or what the fix loop learned.
allowed-tools: Read Bash(npx ds-sync *) Bash(npx @shivanshu.mathur/ds-sync *) Bash(ds-sync *)
---

# Improve accuracy against Figma

ds-sync measures every layer of every Figma variant in the generated Storybook and fixes what Figma's own values can restate. Accurate means every difference is fixed or explained. You run it, read the results, and tell the person what is left and who acts on each part. You do not edit generated code or CSS: fixes live in `ds-sync.decisions.json` (`"fixes"`), written by the loop.

## 1. Run the loop

In the project folder (the one with `ds-sync.config.json`):

```
npx ds-sync check --fix
```

It starts the Storybook if none runs (`--url` to use one), measures, writes fixes, regenerates and measures again. Add `--rounds 5` when the log says it stopped at the round limit with findings still fixable.

**AI fixes cost money.** Only with the person's go-ahead and a budget they name: `--ai --budget-total <usd> --budget <usd per call>`. Say the total before you run it.

## 2. Read the account

- `<storybook>/ACCURACY.md`: per dimension (structure, layout, style, pixels, behaviour, accessibility), what matches, what was fixed, what is explained, what is open.
- `.ds-sync/check/findings.json`: every finding, with its class (`generator`, `design`, `renderer`, `needs-decision`), status and reason.
- `npx ds-sync brain status`: which strategies the brain tried, how often each was kept, and per kind of difference the one that works. `.ds-sync/brain/promote.md` lists kinds one strategy fixes reliably: candidates to build into ds-sync itself.

## 3. Explain what is left

Group the open findings by who acts, with counts and two or three examples each (component › layer: property, Figma's value, the Storybook's):

| Who | What | Typical findings |
| --- | --- | --- |
| The designer, in Figma | `design` and needs-decision findings the AI judged the design's: two variants that should match but do not, a palette that fails contrast | "Figma differs between Size=Small and Size=Large" |
| A person, in the app (Accuracy) | needs-decision: pixel differences no layer finding explains. Accept with a reason, or fix in Figma | `visual` findings with `differs` |
| ds-sync (the generator) | `generator` findings the strategies could not close: "Fixes restating Figma's values (…) did not change it" | Send `.ds-sync/check/engine-report.json` (no tokens or files) if the person agrees |
| Nobody | `renderer`, explained: anti-aliasing, sub-pixel text | Nothing |
| You | `setup`, open: a font the browser lacks, so the text is not measured yet | Load the font (published fonts come from npm on their own; others under "fonts" in ds-sync.config.json), then check again |
| Nobody, unless they install it | `setup`, `unmeasured`: text in a system font no Storybook may ship (Apple's SF Pro), which this computer lacks. Neither matching nor open | To measure it, install the font on this computer (SF Pro: developer.apple.com/fonts), then check again. Never put its files in the project |

When many open findings share one cause (the same layer in every variant, the same kind of difference across components), say so: one fix in Figma or one generator change closes all of them.

## 4. What not to do

- Do not edit `src/components/**` or the generated CSS: the next generate overwrites it.
- Do not accept findings for the person: acceptance needs their reason (the app's Accept, or `"fixes": { "<Set>": { "accepted": [...] } }` with their words).
- Do not revert fixes yourself unless asked; a reverted fix is never made again, and the brain counts it against its strategy.
