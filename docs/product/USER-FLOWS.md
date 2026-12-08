# User flows

> Who does what, step by step. Each flow names the screen or command used. For how each step works inside, see [../architecture/features/](../architecture/features/README.md).

## The people

```mermaid
flowchart LR
  D([Designer]) -->|edits, approves changes| FIG[Figma + ds-sync plugin]
  E([Design-system engineer]) -->|sets up, builds, checks, fixes| APP[ds-sync app / CLI]
  DEV([App developer]) -->|uses components| SB[Storybook]
  AG([AI agent]) -->|looks up, builds screens| SB
  SBD([Drupal site builder]) -->|places components| DR[Drupal]
  CI([CI]) -->|scheduled sync| APP
  FIG --> APP --> SB --> DR
```

## 1. First run: from a Figma file to a checked Storybook

**Who:** a design-system engineer. **Time:** about 15 minutes to set up, then the build runs on its own.

```mermaid
flowchart TD
  A[Figma: run the ds-sync plugin<br/>Export, with variant renders on] --> B[figma-export.zip]
  B --> C[Terminal: npx @shivanshu.mathur/ds-sync studio]
  C --> D[App: Projects → New project<br/>choose a folder]
  D --> E[Setup: drop figma-export.zip<br/>choose React, Web Components or both]
  E --> F[Overview: Build & verify]
  F --> G[Jobs: generate → install → story tests<br/>→ Storybook → visual → quality]
  G --> H[Quality: gates and open findings]
  H --> I[Accuracy: Check & fix]
  I --> J{Everything fixed<br/>or explained?}
  J -- no --> K[Review open findings:<br/>Accept with a reason, or fix in Figma]
  K --> I
  J -- yes --> L[Commit the folder<br/>Storybook + decisions + baseline]
```

## 2. Figma changed: review per component

**Who:** a designer and an engineer. Nothing reaches code until it is approved.

```mermaid
sequenceDiagram
  actor D as Designer
  participant P as Figma plugin
  participant A as ds-sync app
  actor E as Engineer
  E->>A: Setup → Create pairing code (once)
  D->>P: Connection tab → enter the code
  D->>P: Changes tab → scan
  P-->>D: changed components, kind of change (api, look, content, docs)
  D->>P: Approve or reject each component
  P->>A: Send review (export + decisions)
  E->>A: Changes → read the change set, approve the rest
  E->>A: Apply
  A->>A: generate approved items only, move the baseline
  A-->>E: Overview: checks for the new build
```

**Without the plugin:** drop a newer `figma-export.zip` on the Changes screen, then approve per component in the app.

## 3. Getting to "matches Figma" (check and fix)

```mermaid
flowchart LR
  A[Quality → Check & fix] --> B[Measure every layer<br/>of every variant]
  B --> C[Brain picks a strategy<br/>per finding]
  C --> D[Write Figma's values<br/>as style fixes]
  D --> E[Regenerate, measure again]
  E --> F{Closed?}
  F -- yes --> G[Kept, listed: by brain]
  F -- no / worse --> H[Removed, remembered:<br/>not tried again]
  G & H --> I[Open list:<br/>needs a person or the generator]
  I --> J[Accept with a reason<br/>or Revert a fix]
  J --> K[Brain learns from<br/>your accept and revert]
```

**Optional:** turn on AI for findings the strategies could not close. Each AI fix costs at most the per-call budget, the run stops at the total budget, and a fix is kept only if the next measurement confirms it.

## 4. App developer: use the components

```mermaid
flowchart LR
  A[Open Storybook] --> B[Find the component<br/>sidebar or search]
  B --> C[Docs page:<br/>props, values, Figma source,<br/>usage, accuracy]
  C --> D[Controls: try every variant<br/>and every Figma mode]
  D --> E[Copy the import + JSX<br/>or the custom element]
  E --> F[Tokens: CSS variables<br/>per mode]
```

## 5. AI agent: build a screen with the design system

```mermaid
sequenceDiagram
  actor Dev as Developer
  participant AG as AI agent
  participant R as App repo AGENTS.md
  participant L as ds-sync lookups
  participant M as Storybook MCP
  Dev->>R: ds-sync agents init (once)
  Dev->>AG: "Build the settings screen"
  AG->>R: read the rules
  AG->>L: ds-sync components --json
  AG->>L: ds-sync component Button --json
  L-->>AG: import, props, values, accuracy
  AG->>L: ds-sync tokens spacing
  AG->>M: stories and docs
  AG-->>Dev: screen built from real components and tokens
```

## 6. Drupal site builder: place the components

```mermaid
flowchart LR
  A[Engineer: npm run build:lib<br/>in the WC Storybook] --> B[ds-sync drupal]
  B --> C[Theme of SDC components<br/>+ showcase module]
  C --> D[Copy to the Drupal site,<br/>enable both]
  D --> E[Site builder: place components<br/>in layouts and blocks]
  D --> F[Engineer: ds-sync drupal check<br/>Drupal vs Storybook]
```

## 7. CI: stay in sync on a schedule

```mermaid
flowchart TD
  A[Schedule] --> B{New Figma version?}
  B -- no --> Z([stop])
  B -- yes --> C[generate, story tests, visual,<br/>audit, quality]
  C --> D[triage]
  D -- auto: safe kinds, all checks pass --> M[merge]
  D -- review / breaking --> P[pull request waits for a person]
```

Set it up with `ds-sync init --ci`. Nothing merges on its own until the team lists the safe kinds in `sync.autoMerge.kinds`.

## 8. Several Figma files

```mermaid
flowchart LR
  A[Foundations file] & B[Components file] & C[Icons file] --> D[ds-sync.config.json<br/>figma.files with roles]
  D --> E[One project view]
  E --> F[One Storybook]
  E --> G[ds-sync status:<br/>which file changed]
```
