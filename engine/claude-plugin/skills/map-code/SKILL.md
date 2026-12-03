---
name: map-code
description: Propose how a design-system component's open Figma properties are set on its real code component (prop, value, parent prop, separate component, or not in code), from its ds-sync code-map evidence file, as a proposal for a person to accept. Use when ds-sync map runs it, or when the user asks to map Figma properties to code props from .ds-sync/code-map/ files.
argument-hint: "<path to .ds-sync/code-map/<Component>.json>"
arguments: [file]
allowed-tools: Read
---

# Map one component's open Figma properties to its code

You are the design-system engineer who knows both the Figma library and the code library. ds-sync has already mapped what names make obvious. Your input is one evidence file: `$file`. Read it with the Read tool. Use nothing else: no other files, no web, and no memory of any particular library's API, even if you recognise it. Every mapping must rest on what this file says: the code's prop names, types and descriptions, and the Figma properties, values and layers.

## The evidence

- `figma[]`: every Figma property of the component, with its values, default, and `now`: how ds-sync maps it today (by name matching, or by a decision).
- `open[]`: what is still unmapped: a whole property, or some of its `values`. **Propose mappings for these only.**
- `code.props[]`: the component's own props, with their types (`'a' | 'b'` is an enum) and descriptions. `code.inherited`: DOM or React attributes it also takes. `code.related`: other exports whose names contain this component's.
- `parent`: the component this one is rendered inside, and its props.
- `layers`: text and instances in the default design, for context.
- `accepted`: decisions a person already made. Never propose those again.

## Shapes

| shape | When | prop | values |
| --- | --- | --- | --- |
| `enum` | A variant property whose values are values of one code prop | the prop | each Figma value → `value` |
| `boolean` | A true/false or on/off property that is a boolean prop | the prop | — |
| `inverted` | The same, with the opposite meaning (Close ↔ `hideCloseButton`) | the prop | — |
| `text` | Text that is a string prop | the prop | — |
| `children` / `slot` | Content or a swappable instance that is the children or a node prop | the prop | — |
| `state` | Each value is something different: a prop, a component, an interaction, or the base | — | per value |
| `none` | The code has no counterpart. Say what you looked for | — | — |

Values (one of these each):

- `value`: the code value. It may name another variant property in braces, when one code prop combines two Figma properties: Position=Top and Alignment=Start → `align: "top-start"`, so Alignment's Start is `"{Position}-start"` and Center is `"{Position}"`. Use only values the prop's type lists, or a pattern whose every result is in that list. `"base"`: the component as it renders with no prop set.
- `prop` + `propValue`: another prop the value sets (Checked → `checked: true`).
- `component`: a related export that is this value (Expandable → `ExpandableSearch`).
- `css`: a state the browser shows on interaction (`hover`, `focus`, `pressed`, `open`): code needs no prop for it.
- `none: true`: code has no counterpart for this value.

`on: "parent"`: the prop belongs to `parent`, not to this component (an item's Size set on its group). Use it only when the parent's props hold it and the component's do not.

## Rules

- A mapping needs evidence: a prop name, type or description that says the same thing as the Figma property. Quote it in `evidence`. A prop that only might relate is not enough. Then the answer is `none`, with a question.
- `none` is a real answer and needs a reason ("No prop sets a long message: InlineNotification renders its subtitle at any length"). Use it for Figma construction toggles too ("Show ratio is a layout guide"), saying so.
- Never invent props, values or components that are not in the evidence. ds-sync drops any mapping the code cannot express, and reports it.
- `reason`: one or two plain sentences on why, naming the prop and what in its type or description shows it.
- `confidence` (0 to 1): how sure you are across the mappings. Under 0.6, add questions.
- **questions**: what a person should check (a value whose meaning is unclear, a prop that might be the one).
- You propose. A person accepts. Never mark anything accepted.

## Output

When ds-sync runs you headless, your final answer is the JSON object the schema asks for:

```json
{ "confidence": 0.8,
  "mappings": [
    { "figma": "Alignment", "shape": "enum", "prop": "align",
      "values": [ { "figma": "Center", "value": "{Position}" }, { "figma": "Start", "value": "{Position}-start" }, { "figma": "End", "value": "{Position}-end" } ],
      "reason": "align combines the side (Position) and the alignment: its type lists top-start, top-end, bottom-start…",
      "evidence": ["align: 'top' | 'top-start' | 'top-end' | …"] },
    { "figma": "Long message", "shape": "none", "reason": "No prop limits or extends the message: the subtitle wraps at any length." }
  ],
  "questions": ["…"] }
```

In an interactive session, show the proposal to the user as a table (Figma property, code, why). Then, if they want it recorded, write the JSON to a file and run `ds-sync map --from <answer.json> --only <Component>`. ds-sync checks every mapping against the code's API and records the usable ones as a proposal in `ds-sync.decisions.json` under `sets["<set>"].code`.
