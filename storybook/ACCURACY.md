# Accuracy: Figma → Storybook

Figma file `I983NcgqSiY14YkpJbwjG8`, version 2432834690989025800. Checked 2026-12-25 by `ds-sync check`.

**Not yet accurate**: 0 findings open (0 for a person to decide, 0 reported to ds-sync).

| Dimension | What it checks | Checked | Matching | Fixed | Explained | Accepted | Open |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Structure | every Figma layer is rendered, and shown or hidden as in Figma | not run | | | | | |
| Layout | each layer has Figma's size and sits where Figma puts it | not run | | | | | |
| Style | spacing, corner radius, opacity, fills and text have Figma's values | not run | | | | | |
| Tokens | values Figma takes from a variable use its token, so they follow the theme | not run | | | | | |
| Flexibility | layers Figma sizes by their content still hold it when the text gets longer | not run | | | | | |
| Pixels | each variant's render matches Figma's own render | not run | | | | | |
| Behaviour | every story renders and its interactions pass | not run | | | | | |
| Accessibility | axe finds no violations, in every Figma mode | not run | | | | | |

Not measured layer by layer (their templates draw their own markup): Button, Checkbox, Accordion.

## Style fixes applied (0)

Each restates Figma's value where the generated CSS differed. They are in `ds-sync.decisions.json` ("fixes"); revert one in the app, or set its status to "rejected".

None.

## Needs a decision (0)

Nothing.

## Reported to ds-sync (0)

Differences in the generated code a style fix cannot restate. They are in `.ds-sync/check/engine-report.json`, which you can send to the ds-sync team (it holds layer names and values, no files).

Nothing.

## Explained or accepted (0)

Nothing.
