# 19. A website or one Figma screen as the source

**What:** two ways in for a team with no Figma design system yet. Both write the same `figma-export.zip` the Figma plugin writes, so everything after it is unchanged: generate, story tests, check & fix, visual check, quality and release.

- **A website** (`ds-sync from-website <url>`):
  - reads public pages in a real browser and finds the components (buttons, icon buttons, links, chips, tabs, badges, fields, selects, checks, radios, switches, avatars, cards) with their computed styles and real SVG icons;
  - reads the foundations the pages use: colours, the type scale, shadows, radii and spacing.
- **One Figma screen** (`ds-sync from-screen <link>`):
  - finds the component sets the screen's instances use (whole sets, every variant, and what they use in turn);
  - finds the parts the screen repeats that are not components yet, grouped into variants by look and size.

## Flow

```mermaid
flowchart LR
  subgraph W[Website]
    U[URL + up to N pages<br/>same part of the site] --> C[crawl.ts<br/>Chromium via Playwright:<br/>elements, styles, SVGs,<br/>a screenshot per look]
    C --> UND{"AI on?"}
    UND -- yes --> AI["understand.ts<br/>claude -p read-website,<br/>names and words only,<br/>cached by a hash"]
    UND -- no --> B
    AI --> B[build.ts<br/>sets by kind, variants by look,<br/>foundations, icons]
  end
  subgraph S[One Figma screen]
    L["Screen link<br/>figma.com/design/…?node-id"] --> R[screen.ts<br/>Figma API or the plugin export:<br/>instances → sets,<br/>repeated structures → new parts]
    R --> SAI{"AI on?"}
    SAI -- yes --> SC[Claude names the new parts,<br/>drops layout-only ones]
    SAI -- no --> Z2
    SC --> Z2[screen-export.zip]
  end
  B --> Z1["figma-export.zip<br/>the screenshots are the renders"]
  Z1 --> G[generate → checks → release<br/>the same code as Figma]
  Z2 --> G
```

## In the app

**New project → What do you have?** → **A website** or **One Figma screen**:
1. the address and the pages to read, or the screen link;
2. the folder, the name and React, Web Components or both;
3. **Create and build**.

The project's ⋯ menu and Settings tab then offer **Read the website again** or **Read the screen again**.

For a website project, the steps and docs speak of the website, not Figma (`website/wording.ts`). The Storybook's first page shows the site, what was found and the pages read (`website/intro.ts`).

## Commands

```bash
npx @shivanshu.mathur/ds-sync from-website https://example.com/docs --pages 10 --scope section
```

```bash
npx @shivanshu.mathur/ds-sync from-screen "https://www.figma.com/design/<file>/<name>?node-id=1-2"
```

**`from-website` options:**
- `--pages`: how many linked pages to read (default 10);
- `--scope section|site`: the same part of the site (default), or the whole host;
- `--ai`, with `--budget` (default $0.50), and `--refresh` to ask Claude again;
- `--export`: where to write the zip.

**`from-screen` options:**
- `--from <plugin export>`: otherwise it uses the API, with `FIGMA_TOKEN`;
- `--ai`, with `--budget`;
- `--export`: where to write the zip.

## Limits

- **Websites:**
  - Public pages only: nothing is submitted or clicked, and there is no sign-in.
  - Interactive states the page does not show (hover, open menus) are not read.
  - Reading needs Playwright and Chromium. The app installs them in `~/.ds-sync/browser`.
- **AI** only names and describes. Values stay as measured, and the visual check still compares every component with the site.
- **A screen** reads only that screen's subtree and the sets it uses. Variables come through the Variables API, which needs Figma Enterprise; without it, colours stay as values.

## Code

- **Website:** `engine/src/website/`
  - `crawl.ts`: reads the pages;
  - `build.ts`: writes the export;
  - `understand.ts`: the optional AI naming;
  - `intro.ts`, `wording.ts`: the Storybook's first page and its wording.
- **Screen:** `engine/src/fromscreen/screen.ts`.
- **In the app:** the job plans in `studio/project.ts` (`websitePlan`, `screenPlan`).
- **Skill:** `engine/claude-plugin/skills/read-website/`.
