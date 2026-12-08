# 14. Figma change review

**What:** when Figma changes, nothing reaches the Storybook until someone approves it, **per component**. A designer can approve in Figma (the plugin's Changes tab), an engineer in the app. Only approved changes are generated. The last approved sync is a file in git.

## Lifecycle of a change set

```mermaid
stateDiagram-v2
  [*] --> Ingested: new export (upload or plugin "Send review")
  Ingested --> Analysed: diff against the baseline (diffIR)<br/>one item per component / variable collection
  Analysed --> Deciding
  Deciding --> Deciding: approve / reject items (who, when, note)
  Deciding --> Composed: Apply
  Composed --> Generated: effective export =<br/>new, with unapproved items put back
  Generated --> Baseline: success → ds-sync.baseline.json moves forward
  Ingested --> Superseded: a newer export arrives
  Baseline --> [*]
```

## Sequence: a designer approves in Figma

```mermaid
sequenceDiagram
  actor Designer
  participant Plugin as Figma plugin
  participant S as Studio server
  actor Engineer
  Engineer->>S: Setup → Create pairing code (10 min, once)
  Designer->>Plugin: Connection tab → code
  Plugin->>S: GET /plugin/hello on ports 4600–4609 (which apps run?)
  Plugin->>S: POST /plugin/pair (each app that answered, until one knows the code)
  S-->>Plugin: bearer token (this project only)
  Plugin->>S: GET /plugin/baseline (fingerprints)
  Plugin->>Plugin: scan pages, compare fingerprints
  Designer->>Plugin: approve / reject per component
  Plugin->>S: POST /plugin/changes (export + decisions)
  S->>S: change set, where a plugin approval holds only if the fingerprint matches
  Engineer->>S: review, Apply
  S->>S: generate approved items, move baseline
```

## Fingerprints

Each component set has five parts. A change in a part says what kind of change it is:
- **api:** property definitions;
- **variants:** variant names;
- **look:** everything else, relative to the set;
- **content:** texts;
- **docs:** the description.

Moving a set on the canvas changes nothing. The engine's diff is the proof; the fingerprint says "this is what was reviewed".

## Code

`engine/src/studio/changesets.ts`, `fingerprint.ts`, `plugin-api.ts`; `plugin/code.js` (Changes tab); `engine/src/changes/changes.ts`.
