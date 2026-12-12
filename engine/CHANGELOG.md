# Changelog

All notable changes to ds-sync. The CLI (npm package `@shivanshu.mathur/ds-sync`, which installs the `ds-sync` command) and the Claude Code plugin (`ds-sync@ds-sync`) are released together under one version.

## Unreleased

### Website → Storybook: the site's whole design system, measured; Claude names it if you ask

- **Only the part of the site you gave.** `labs.google/disco` reads `/disco` and the pages under it, not the rest of labs.google (`from-website --scope section`, the default; `--scope site` for the whole host; the wizard and the project's Settings ask **Which pages**). Inside web components too (open shadow roots).
- **More of a design system is read.** Components: buttons, **icon buttons** (an icon and a name), links, **chips**, **tabs**, badges (also a "New" sticker pinned on another component), fields, selects, checks, radios, switches, avatars, cards; each with its **real icons** as SVG (inline SVG, `<use>` sprites, and Material Symbols glyphs fetched as SVG). Foundations: every **text style** the pages set text in (how much text, and where: h1, paragraph, button…), every **shadow**, colours, radii and spacing. The first page as a picture, and each of its **sections** (header, hero, gallery, footer…) as a picture.
- **Named like a design system.** Variants by how they are painted, so near-identical looks are one (Primary, Secondary, Outline, Ghost, Danger; Small/Medium/Large), with no numbered copies. Colours by role (`color/primary`, `color/text`, `color/text-muted`, `color/surface`, `color/border`) then by hue and shade (`color/blue-600`); near-identical colours are one token. A **type scale** (Display, Headline, Title, Body, Label, Caption; Large/Medium/Small), radii (`radius/full`, small…large) and a spacing scale. Each component's docs open with what it is for, then what the site uses it for, in its own words ("On labs.google/disco: 2 uses on 1 page, such as “Join the waitlist”, “Sign up for the waitlist”").
- **The Storybook has the whole system:** **Introduction › About** (what the site is, its picture, what was found with links, how it was named, the pages read), **Foundations** (Colors, **Typography** in the site's own words, largest first, Spacing, Radius, **Elevation**, **Icons**), **Components** directly under Components (no page level), **Patterns › Page sections**. Its docs and steps speak of the website, not Figma (code and story ids unchanged). Generated Storybooks no longer show Storybook's own "Get started" checklist or "What's new" pop-ups.
- **AI, only if you ask: a script measures, Claude names, the measurement checks.** `from-website --ai` (the wizard's and Settings' switch) runs the new **read-website** skill once on what the browser measured plus the picture: which parts are real components, their names, descriptions and variant names, colour roles, the type scale and the section names. Names and words only: every value stays as measured, and the visual check still compares every variant with its screenshot. One call, capped (`--budget`, default $0.50, at most $2), with the project's Anthropic key or Claude Code; the answer is kept in `.ds-sync/website/understanding.json` and reused at no cost while the site reads the same (`--refresh` asks again). Without an answer, ds-sync's own names are used.
- **Screenshots are the component, upright.** Each look's screenshot is the element at its own size, before transforms; a turned sticker is shot upright.
- **The project's Settings** says what was found (components, variants, colours, text styles, shadows, icons, sections) and who named it; a new website project's folder is named by the part of the site (`~/ds-sync-screens/labs-google-disco`) and never one a project already uses.

### The Figma plugin looks like the app

- **The same frame as the app:** the ds-sync logo, the file and the connection (a soft badge) at the top; Wix's tabs (the open one dark with a blue line under it, the number waiting as a blue count); white cards with Wix's soft shadow on the grey page; black main buttons (white in dark Figma), black outline secondary buttons, blue text buttons; filled fields; empty states with their icon in a soft circle.
- **Changes as a list in the app:** New, Changed and Removed are each a card of rows divided by lines. A row has its kinds, ⌖ (show on canvas) at its top right, and **What changed**, **Reject** and **Approve** (with words, no longer bare ✓ and ✕) on one line. Decided rows fold into **Reviewed**, where a rejected one now takes its reason (the field was unreachable before) and ↶ puts a row back.
- **Connection** says where it stands in a soft coloured notice, then **Pair this computer** as numbered steps pointing to the app's **Integrations → Figma plugin → Get a code**. **Export** puts the pages in their own card.
- **Fixed:** in dark Figma the change kinds were drawn in their light colours (the theme script read the wrong block of the app's tokens; it now fails instead of falling back).

### Quality sorts what's left by its cause

- **Three columns before the details:** *Your setup* (fonts the browser does not have, with how to load one), *The design* (differences that are yours to decide, and contrast in the design's own palette), *The code* (what the fixer left, with **Fix with AI** and its cap). `GET /api/projects/<id>/findings` returns the missing fonts.

### Each flow, one by one: pictures instead of text, one button per action, a simpler Figma connection

- **New project, shown not told.** The first step is three picture tiles in one row (A Figma design system · One Figma screen · A website), then *A folder already set up*; the page has the same width and margins as Projects. **Details** is one two-column form: name and folder (with **Choose…** inside the field) on the left, the picture on the right, then **Generate** as three tiles with the React and Web Components logos. **Create** shows from → to with the source's and the project's pictures, four small facts (folder, code, time, cost) and what happens (Generate → Check & fix → Test → Ready) as icons on a line.
- **While it runs.** "Running" is a small state badge with a turning hourglass (still when the system asks for less motion), never a button; **Stop** is a red outline button. Every card has the Wix Card's own soft shadow, so cards look the same on every page.
- **The sidebar folds** to icons (each says its name on hover) and remembers it. The Get started box no longer comes and goes in it.
- **Activity's history lines up:** each row is what ran · its steps as dots · time · how long, in fixed columns. The running job is not listed twice.
- **Delete a project** from its ⋯ on Projects (card or list) or from its Settings: it leaves the list with its history; its folder stays on disk, untouched, and the dialog says where.
- **Home: one button per action.** The facts strip has no buttons; the source's name wraps instead of being cut off. Storybook is only the heading's button (or in ⋯); a source's latest (Upload newer, Read again) is in ⋯. **Next step** has no coloured edge and repeats no button the heading already has. **How close to the design** lists the five checks in a sentence each (what was measured, how many are left to look at); each opens that check's details in Quality (`#/p/<id>/quality/<check>`).
- **AI fixes what's left, when you ask.** Quality has **Fix with AI** when differences are open: it shows what it does and its cap first, keeps a fix only when the next measurement confirms it, and leaves design-side differences to you. Rebuild & check stays free (no AI) unless AI is turned on in Settings.
- **Changes** opens with how a change reaches the code (Sent from Figma → You review → Applied to the code, with where each stands), then the updates with a **To review / All** filter; each row says which components it touches and the kinds of change (description, styles, variants…). An update with nothing in it says so and is not counted as waiting. *Check Figma for changes* and *Suggested by AI* sit side by side.
- **Connecting the Figma plugin** is one card on Integrations in three steps: add the plugin (the manifest path with Copy), open it in the file, type the code shown (it notices the connection itself). Connected files are listed there with Disconnect; no plugin? upload an export.
- **Fixed: *Check Figma for changes* failed on every project made from an export** ("No --since version"), and `ds-sync status` always said "regenerate" for them: the generated version of an export (`export-<hash>`) was not recognised. Tested.

### Laid out like Wix's dashboard; Quality is compare and decide

- **The frame.** A top bar across every page: the logo, the project you are in (a switcher to the others and **All projects**), the running job, and your avatar (Settings, AI & spending, theme). Inside a project, a **sidebar** like Wix's site menu: **Home · Changes · Components · Quality · Activity · Integrations**, then **Settings**, and **Open Storybook** at its foot. Under 1000 px it keeps only the icons. The row of tabs is gone.
- **No more "new project" in two places.** **Screens** is gone from the navigation: a screen or a website is one of the ways in of the one **New project** wizard, from **Projects**. Old `#/screens` links lead to Projects.
- **Projects, like Wix's Sites:** a grid of cards, each with the project's **picture**, its name, state and match; a ⋯ menu (Open, Review, Quality, Activity, Settings). One toolbar: a count, a filter (Needs you, Figma, Screens, Websites), search, and cards or list (remembered). **New project** is the page's one black button.
- **A picture per project.** The wizard's **Details** step asks for one (optional; PNG, JPEG, WebP or GIF, up to 4 MB); project **Settings** changes or removes it. Without one, the card shows the largest render in the project's export. Kept beside the app's database (`covers/<id>`), removed with the project (`GET /render/p/<id>/cover`, `POST /api/projects/<id>/cover`; tested).
- **Home, like Wix's site home:** the project's name and state, one main action, and ⋯ (Rebuild & check, a single step, Settings); a strip of four facts, each with its own link: the **source** (Read again / Upload newer), **built** (components, when), **matches the design** (See what differs), **Storybook** (Open / Start). A new project shows **Get started** as Wix does: the steps done struck through, the current one open with its button, the rest with a link; the sidebar shows its progress. Then the next step, the checks and the latest activity.
- **Quality shows what to look at and decide.** Five score tiles, then each variant that differs from its design as a card: **the design and Storybook side by side**, large; what differs in words (the first four, then "Show all"); **Looks right: accept** (with a reason), **Fix in Figma**, **Copy report**. Click the pictures to compare closely (side by side, swipe, difference) and accept from there. Filters: To review · Accepted · Fixed, and the kind of difference. What each check left open, the fixes ds-sync made (each can be reverted), what the fixer learned and the score history are in a **Details** panel.
- **Settings, like Wix's Account Settings:** your name and role on the left above **Profile · AI & spending · Appearance · Open ds-sync · About**, one page each (`#/settings/<section>`). A project's Settings puts its name and picture first.
- **Buttons:** a page's main action is black (white in dark mode), as in Wix; actions inside cards and links stay blue.
- **From the UX review** ([docs/UX-REVIEW.md](../docs/UX-REVIEW.md), P0): a project's state (Not set up, Building…, Needs review, Run failed, Not built yet, Up to date) is shown apart from its match to the design, and "Run failed" means the last build failed, not a low score; **Open Storybook** is the main action once built; **Run everything** is **Rebuild & check**, and it, like reading a source again, first says what it will do, how long it took last time and that it costs nothing, and waits while another job runs (jobs run one at a time); getting a source's latest (Read again, Upload newer) is on Home and Changes; AI caps live only in Settings → AI & spending; muted text is darker for contrast.

### A calmer app: one project at a time, a first run, on the Wix Design System

- **Navigation.** One project at a time, with its own pages (now a sidebar, above). Before, the rail mixed project pages into every page and quietly acted on a "home" project the page never named. Settings and the theme are in the avatar menu.
- **Where pages went.** Sync's *what changed in Figma* and AI proposals ("Suggested by AI") are in **Changes**; Jobs and the sync history are one list in **Activity**; Drupal, the agents card and the agent test are in **Integrations**; Setup is the project's **Settings** tab. Old links (`sync`, `jobs`, `drupal`, `ai`, `agents`, `setup`) lead there.
- **One status everywhere:** Not set up, Working…, *n* to review, Needs attention (a check or the last build failed), Ready. Red only for real failures. "Waiting" counts the same on every page: undecided items of a change set open for review.
- **Plain names:** Coverage, Story tests, Visual match, Usage docs, Layer match (was Complete, Works, Looks right, Sourced, Matches Figma); What the fixer learned (was Brain); Estimate (was Plan). Checks show %; a subtitle per page replaces the ⓘ icons.
- **Overview** leads with **Next step** (one button, from the project's state), then the checks as % bars, the last jobs and Storybook. **Quality** shows a summary, then each check folded.
- **First run.** A start page with the logo, a **Welcome** with three ways to start (Figma design system, one Figma screen, a website), one **New project** wizard (what you have → source → where → create) shared by Projects and Screens, and a **Get started** checklist on a new project's Overview that ticks itself.
- **The start folder is optional.** `ds-sync studio` lists the folder it started in only when it has `ds-sync.config.json`, so a first run opens on Welcome. Any project can be removed from the list (the folder stays), and a removed folder stays off the list when the app starts there again, until added by hand (`registerCwd` in `startStudio`; tests keep `always`).
- **A stuck "Applying" can't happen any more.** Applying a change set always ends applied or failed with the reason (the old export is put back), and the app repairs one left "applying" when it starts. A failed job shows the last error lines instead of "exit code 1".
- **Wix Design System** (`@wix/design-system`, MIT): its components, Business Manager light and dark themes, and Madefor (OFL), bundled, so the page still loads nothing from the internet. React 18 (Wix supports 16–18). Icons stay Material Symbols (Apache-2.0): Wix's icon package has no open licence. Material Web, Roboto and the colour picker are gone.
- **The new logo** in the sidebar, the start and Welcome pages, and the favicon.
- **Figma plugin:** Wix's colours (light and dark) and Madefor, inlined by `npm run plugin-theme` in `engine/app` (replaces `m3-tokens`).

### No design system yet: from Figma screens or a website, and Google's palette

- **Figma screens → components** (plugin, new **Components** tab): finds the parts the screens repeat (same layer structure, two or more times), groups their looks into variants (Primary, Secondary, Outline, Ghost, Danger… and Small / Medium / Large), guesses a name when the layers have none, and on the designer's say makes real component sets with a Label property on a page **Components (ds-sync)**; optionally swaps the screens' layers for instances. Then the normal export.
- **A website → components** (`ds-sync from-website <url> --pages 10`, and the app's **Setup → A website**): reads the site and up to 30 linked pages in a browser; finds buttons, links, fields, selects, checkboxes, radios, switches, badges, cards and avatars with their computed styles; the site's colours, radii and spacing become variables; writes the same `figma-export.zip` the plugin writes, with each variant's screenshot as its render. Everything after it (generate, tests, check & fix, visual) is unchanged.
- **Screen → Storybook** (`ds-sync from-screen <link>`, and its own section in the app, **Screens**, apart from projects: link, the file, Claude, where it goes, then **Build the Storybook** makes a project, reads the screen and runs everything): paste a screen's link; ds-sync finds the component sets the screen's instances use (every variant, and the icons and parts they use in turn), plus the parts the screen repeats that are not components yet. With **Claude picks and names the new parts** on, one capped Claude call (default $0.50, at most $2) decides which repeated parts are components and names them. Reads the plugin's export of the file (uploaded in Setup, or the project's own); the Figma API only without one, since Figma limits REST reads by plan. Writes `screen-export.zip`; the rest is unchanged. On Carbon's Form screen: 13 components used, 42 with what they use, 1,179 renders, in 5 seconds.
- **Google's colours** for the app and the plugin, from Google's brand palette: blue #174EA6 with light blue #D2E3FC, greys #F1F3F4 / #9AA0A6 / #202124 for secondary and surfaces (no tinted secondary), green #0D652D, red #A50E0E, orange #E37400 on light yellow; charts in Google's four (#4285F4, #34A853, #FBBC04, #EA4335). Settings still offers the calmer seeds; a project on an earlier default moves to Google blue once.
- **Screens → a website too:** the Screens section starts from a Figma screen *or* a website address (pages to read, where it goes); either way it makes the project, reads it and runs everything. *Built here* lists both.
- **Plugin review:** approved and rejected components leave the list for a folded **Reviewed** section (with Undo), so only what still needs a decision stays in view. **What changed** on a changed component shows each value before → now (sizes, fills with swatches, strokes, radius, padding, gap, fonts, texts, properties), from the app's last sync (`GET /plugin/summary`); the plugin and the engine compute the same summary (tested).
- **Run everything at the top:** on every page of a set-up project, the top bar has **Run everything** and **Run one step**.
- **Choose a folder:** Add project (and Screens) has **Choose…**: the system's folder dialog (Finder on a Mac, Windows' dialog, zenity on Linux), or the app's own folder browser where there is none. Typing a path still works.
- **Projects page:** one full-width tile per project with its own numbers (components, waiting for review, gates passing, drift) instead of four totals that did not say which project they came from; **Recent activity** moves into a side drawer that scrolls on its own.
- **Plugin:** "Cannot convert symbol to number" on real screens is fixed (a stroke weight that differs per side is `figma.mixed`; the heaviest side is used now).
- **Plugin export: Deselect all** next to Select all, with "N of M" pages; Export is off with no page ticked.
- **Drupal:** Compare checks the site answers first and says what to do when it does not; it no longer shows "done" when nothing was compared. The theme cannot take the showcase module's name.

### The app without a terminal

From a first run on Carbon by a designer.

- **Run everything:** one button generates, checks and fixes, runs the story tests, the visual check and the quality report, and leaves Storybook open. **Run one step** is a small menu next to it.
- **Open with a double-click:** Settings (or a banner on Projects) → **Create on Desktop** writes `ds-sync.command` (Windows `ds-sync.cmd`). Also `ds-sync launcher [folder] --dir <where>`. Starting the app again for a folder that already has one running opens that one.
- **Figma plugin pairing works when the app is not on 4600.** The plugin looks for the app on ports 4600–4609 (`GET /plugin/hello`), tries the code on each, and remembers the port per file. Before, a code from an app on 4601 always failed.
- **Matches Figma, visually:** one card per variant with the Figma render, the Storybook render and the difference; one row per difference with an icon and the values (`333.3 → 329.8 px −3.6`, colour swatches); compare side by side or swipe; **Accept all** with a reason, **Fix in Figma** (opens the node), **Report** (copies the differences).
- **Drupal screen:** add the Web Components, build the theme (generate, bundle, write, pack as a .zip to download), install steps to copy, and compare with Storybook from the site's address.
- **AI agents card:** the `claude mcp add` command, the AGENTS.md guide, and **Add to my app**.
- **Brain:** **Save learning to share** writes `share.json` from the app.
- **Setup:** the Figma link and token are optional, under "Automatic sync"; the export already carries the file's key.
- **Quality:** the page no longer overflows on narrow windows; the history table scrolls.

### Check & fix that learns, AI fixes, agents, Drupal, several Figma files

Measured on Ant Design and Carbon in `production-platform/13-hard-test.md`.

- **`ds-sync check --fix` learns which fix works.** Several fix strategies (restate, exact, important, grow, stretch, pin), all using Figma's own values. A bandit chooses among them per kind of finding, from what the next measurement shows. Memory lives in `.ds-sync/brain/`: a strategy that failed on the same findings is not repeated, and the one that fixed them is tried first, for the same engine and Figma versions. The engine ships a prior (`brain/prior.json`). `ds-sync brain status | share | prior | reset`, and a Brain card in the app. On Ant, a second run made 19 attempts instead of 32 and wasted none instead of 13. On Carbon, three runs wasted 204, then 5, then 0 attempts. The shipped prior is built from both systems: 40 kinds of finding, counts only.
- **`--ai`:** what the strategies leave goes to Claude Code, one capped call per component (`--budget`, `--budget-total`). Its fixes are kept only when the next measurement confirms them.
- **Strokes and shadows** are compared on every layer. A fully transparent Figma stroke counts as none.
- **The generator:**
  - repeated nested instances are kept as separate layers, in Figma's order;
  - negative item spacing works;
  - a size set on a nested instance applies to that copy.
- **Agents:**
  - `ds-sync component <Name>`, `components` and `tokens` look things up in the generated Storybook;
  - `ds-sync agents init` points an app's `AGENTS.md` at them;
  - Web Components get `AGENTS.md`, `contract.json` and `custom-elements.json`;
  - each component carries its accuracy from the last check.
- **Drupal:** `ds-sync drupal` writes a theme of Single-Directory Components from the Web Components (`npm run build:lib`), plus a showcase module. `ds-sync drupal check` compares every showcase state with Storybook: upgraded, axe, pixels.
- **Several Figma files** (`figma.files`, `tokenPrecedence`, `duplicates`): each file is read as one file is, then merged into one project view. Library instances are resolved by component key.
- **Profile:** role, AI budget defaults, check rounds and "share learning" (off by default). Fixes, accepts and reverts record who did them.
- **Story tests:** `npm run test:report` writes `test-results.json` with a compact reporter. Vitest's own JSON reporter fails on large design systems. A Figma mode runs only the components its tokens change.
- **Fixes:**
  - Web Components stories no longer write an empty attribute for an unset optional prop, which replaced the component's default (Carbon's Select field collapsed to 18 px);
  - the visual check stops with a clear message when the Figma export has no renders, instead of reporting every variant as different.

### The ds-sync app: Material 3, projects, and Figma changes approved per component

- **`ds-sync studio` opens the new ds-sync app**, built with Google Material 3 (Material Web components, a colour scheme generated from one seed colour, light, dark or the system's). Everything the studio did is still there.
- **Projects:** one app keeps several design systems (folders) on this computer. The dashboard shows each project's status, what is waiting for you, its quality gates and recent activity.
- **Changes, approved per component:** a newer Figma export (uploaded in the app or sent from the plugin) becomes a change set: what changed since the last sync, one item per component and per variable collection, described by the engine's own comparison. Approve or reject each one, with a note; **Apply** then generates the approved changes only. Everything else (rejected, waiting, new or removed components, and their renders and variables) stays as it was in the last sync.
- **The last sync is kept in git:** `ds-sync.baseline.json` in the project folder records what was approved and applied. A rejected change stays visible as drift on the Components and Sync pages.
- **Components:** every generated component with its Figma source, props, variants, open quality items, sync status and history.
- **Sync, Quality, AI, Jobs:** the versions (latest from Figma, last sync, generated code) and their history; quality gates with their history; AI proposals and the agent test; live jobs with their steps and log, and the job history.
- **History and decisions** (who approved what, in the app or in Figma, and when) are kept in `~/.ds-sync/studio.db` (`DS_SYNC_HOME` moves it), using Node's built-in SQLite. **Node 22.13 or newer** is now required.
- The app is built into the npm package; the engine's dependencies are unchanged, and the page loads nothing from the internet (fonts and icons are included).

### Figma plugin: review changes in Figma

- **Changes tab:** scans the file page by page (with progress and Cancel) and lists what changed since the last sync, grouped New / Changed / Removed with the kind of change. The designer approves or rejects each component (with a note), and locates it on the canvas.
- **Send review** to the app on this computer, after pairing once with a code from the app; or **Save as .zip** offline, to upload in the app. The decisions travel in the export (`ds-sync/figma-export@2`, which the engine also reads), and an approval only counts for the content the designer saw.
- **Network:** the plugin can reach only `localhost:4600` (the app); the app's plugin routes accept only the key from pairing, for its own project. **Permission:** `currentuser`, to record who approved.
- Material 3 look, following Figma's light or dark theme. The export (Export tab) works as before.

### ds-sync studio: the whole tool in the browser

- **New `ds-sync studio`:** opens a page in your browser that runs ds-sync for you, so a design-system team can use it without a terminal. It works in an empty folder.
  - **Connect Figma:** drop the Figma plugin export (`figma-export.zip`). It is checked, saved, and the config is written from it, with no Figma token. Or paste a Figma link and a token.
  - **Keys:** a Figma token and an Anthropic API key are saved to `.env` (owner-only, git-ignored) and never shown again. Without an API key, AI steps use your Claude Code login.
  - **Build & verify:** generate, story tests, Storybook (with its MCP server), the visual check and the quality report, with each step's progress and the live log. Single steps can be run too, and a job can be stopped.
  - **Results:** the four quality gates, links to Storybook, the quality page, the visual report and the MCP URL, what changed in Figma, and the triage verdict.
  - **AI proposals:** run `interpret` with a cap per component; then edit, accept or reject each proposal. Edits and rejections become lessons.
  - **Agent test:** plan it for free (the screens and the total cap); it only runs after you tick that you accept the cap.
- **The same commands:** every button runs the `ds-sync` command you could type, as a child process, so the studio and the terminal always agree.
- **Local only:** the server listens on 127.0.0.1. Every API call needs the session key in the link the studio printed, and requests from other host names or other sites are refused.
- **The npm package now ships the Figma plugin** (`figma-plugin/`). The studio shows where its `manifest.json` is, to import it in Figma.
- No new dependencies.

### Agent build test

- **New `ds-sync agent-test`:** can an AI coding agent build real screens with the generated design system? The design system's own Figma example screens ("Example / ..." frames) are the test set. For each one, Claude runs headless in the React Storybook with the screen's Figma render, and writes one story that rebuilds it. It may read anything, write only that story, and use only the Storybook's MCP server.
- **Each screen is scored on its own:**
  - builds (the project typechecks with the story, so an invented prop or value fails);
  - on-system (only the design system's components, no other libraries, raw colours or inline styles);
  - looks right (compared with Figma's render, as the visual check does);
  - accessible (axe).
  The report is `.ds-sync/agent-test/report.md`.
- **`--baseline`** runs the same screens without `AGENTS.md`, `contract.json` and the MCP server, to show what the agent-ready output adds.
- **The quality report** shows the last result for information. It is not a gate, because the test costs money.
- **Cost:** it runs only when asked, never inside `generate` or CI, with a spending cap per screen (`--budget`, default $0.50). `--dry-run` lists the screens and the total cap first. Configure it with `agentTest` (`screens`, `model`, `budget`) in `ds-sync.config.json`.

### Sync that decides how much it may do on its own

- **New `ds-sync triage`:** says whether a Figma update may merge on its own. The sync workflow runs it on every update and puts the answer at the top of the pull request: **Merged on its own**, **Needs a person**, or **Needs a person: breaking change**, with the reasons and labels (`ds-sync:auto`, `ds-sync:needs-review`, `breaking-change`).
- **Breaking API changes:** the components' API (`contract.json`) is compared before and after. A component, prop or value removed, a prop renamed (the same Figma property under a new code name), or a new required prop is listed as breaking. Added components, props and values are listed as additive.
- **Nothing merges on its own by default.** A team lists the kinds it trusts in `sync.autoMerge.kinds` (for example `["styles", "content", "docs"]`). Such an update merges only when:
  - nothing breaks;
  - the typecheck, story tests, visual check and docs check pass;
  - Looks right is not lower than before;
  - no AI proposal is waiting.
  Branch rules still apply.
- **AI only for what's new (optional):** with `sync.interpret` and an `ANTHROPIC_API_KEY` secret, the workflow asks Claude for code names and descriptions of components without an accepted decision. Each call is capped (`sync.interpretBudget`), and the answers arrive in the pull request as proposals for a person to accept.
- **Quality report in the workflow:** it now writes the quality report too, so each update's accuracy is compared with the last one.

### Learning from reviews

- **Corrections become lessons.** When a person edits an AI proposal before accepting it (another name, a shorter description) or rejects it, `ds-sync decisions accept` / `reject` keeps the correction in `lessons` in `ds-sync.decisions.json`, with who made it and when. For this, proposals keep the AI's original wording (`ai`) until a person decides.
- **Later proposals follow them.** `ds-sync review` puts the relevant lessons in each review file: corrections to properties with the same Figma name first, then the most recent, up to 20. The `interpret-component` skill follows the conventions they show and never proposes again what a person rejected. It costs nothing extra: no AI calls, a few lines of evidence.
- The file keeps the 200 most recent lessons, without repeats. Existing decisions files stay valid. The schema and `ds-sync decisions validate` know the new fields.

### Sizes as Figma resolves them

Found by the visual check's causes, and fixed in the generator, so every design system gets them:

- **Size limits:** Figma's auto-layout minimum and maximum sizes (`minHeight`, `minWidth`, `maxHeight`, `maxWidth`) are read and become `min-height`, `min-width`, `max-height` and `max-width`. Accordion's header is at least 40 px tall, as designed, and ListItem's and Alert's limits apply too.
- **Hugging frames with nothing to hug:** a frame set to hug its contents, whose visible children all fill it along that axis, keeps its Figma size, as Figma does. A date field stays 280 px wide instead of shrinking to its text.
- **Fixed root sizes:** a component whose Figma frame has a fixed width or height keeps it in the role-based templates (checkbox, radio, accordion, action) too. A checkbox field stays 320 px wide.
- **Variables with modes:** without variable ids, a bound value is matched to a token by its value. That match was kept per Figma variable, so a variable that is 16 px in one frame and 32 px in another (a viewport or density mode) rendered 16 px everywhere. It is now kept per variable and value. A radio group's items are 32 px apart, as in Figma, and each Viewports sheet gets its own spacing. Exporting the variables again with the ds-sync Figma plugin (which records their ids) also gives each value its own token name.
- **Read-only checkboxes:** when a read-only checkbox field in Figma places the control in another state (often Disabled), the read-only checkbox draws its box that way too, from the same rule.

### Nested components as Figma places them

Components placed inside other components (a form's fields, a menu's items, a dialog's buttons) now render as the parent's Figma design shows them:

- **Text that placements change becomes a prop:** a component whose text is not a Figma text property, but which other components change where they place it, gets a text prop for it, as if the designer had bound the layer. ListItem gets `headline` (DropdownMenu shows "Bubble tea", not "List item") and DropdownTrigger gets `value`. Where the sample text differs per variant ("Menu item" in the menu type), the prop defaults to that variant's text. The generation report notes each one; binding the layer to a text property in Figma makes it official.
- **States the parent's props give them:** a nested component that the parent puts in its Disabled state for some prop value is disabled there (a dialog's buttons while it is loading).
- **Checkboxes inside other components:** a placed checkbox field renders as the Checkbox component, with its label, heading, size, and checked, indeterminate, read-only, disabled or invalid state from Figma. It was an empty box.
- **Stretched and resized:** a nested component that Figma stretches to fill, or resizes, fills its box (a form's inputs span the form). An instance of a component that is not generated keeps its Figma size as an empty box, so the layout around it holds.
- **Fixed frames in role-based templates:** an auto-layout frame with a fixed width or height keeps it (a checkbox group's items).
- **Swapped icons** keep their own size (a 16 px check where the slot's default icon is 20 px).
- **Dialogs placed in a design** (a sheet showing one at each viewport) are drawn open in the page instead of as a closed modal.
- **Layers inside a layer a boolean shows** (a date picker's calendar) are no longer hidden themselves when it shows.
- **Text properties Figma binds to no layer:** a text property connected to nothing does nothing in Figma, so placements change the nested text directly. When its default is the text of exactly one layer inside a nested component, code passes it there, defaulting per variant to what Figma shows. InputField's `valueText` now sets its control's text (a form's name field shows "Jordan Lee"); InputControl gets a `value` prop for it. The generation report notes each one; binding the layer to the property in Figma makes it official.
- The generation report no longer lists each promoted text prop more than once.

## 0.4.0

Code mode for a whole library, and Storybooks ready for AI coding agents with their accuracy shown on a quality report. A Storybook of the team's real components shows everything Figma designs, and what name matching cannot settle is decided once and reviewed. Every generated Storybook has Storybook's MCP server, `AGENTS.md` and `contract.json`; the visual check gives each difference a cause; `ds-sync quality` shows the four accuracy gates; `scripts/demo.sh` runs it all. Upgrading needs no changes: the new configuration (`generate.code.knownIssues`) and the `code` block in `ds-sync.decisions.json` are optional, and existing decisions files stay valid.

### Agent-ready Storybooks

Every generated React Storybook, generated components or the team's own, is ready for AI coding agents, from the same verified data as the stories:

- **Storybook's MCP server** (`@storybook/addon-mcp`, at `/mcp` while Storybook runs). Its `docs-list` and `docs-show` tools give an agent each component's description, when to use it and when not, its props and its story snippets. `test-run` runs the story tests with axe.
- **JSDoc above each stories file's `meta`:** the description, usage guidance (marked draft until a person accepts it) and a `@summary`, which Storybook's component manifest passes to agents. Test-only stories, building blocks and Design review pages are left out.
- **`AGENTS.md`:**
  - rules: use only the real props and values, design tokens, accessible names, and the usage guidance;
  - how to connect the MCP server;
  - the component index.
- **`contract.json`** (`schemas/contract.schema.json`): every component with its import and its props (type, default, the Figma property each comes from), plus its usage guidance and review status, and whether every Figma item is in Storybook.

### Proving accuracy

- **The visual check gives every difference a cause.** Each variant that does not match is classified from the two renders:
  - **size:** the rendered box differs;
  - **anti-aliasing:** differences only on edges and text;
  - **offset:** a one or two pixel shift;
  - **colour:** a fill differs, named with both colours;
  - **other:** needs a person.

  The report leads with "matched or explained".
- **`ds-sync quality`** writes the four accuracy gates as the Storybook's first page (Introduction/Quality report), and as `QUALITY.md` and `quality.json`. It reads the results already on disk: doc specs, story-test results, the visual check and the decisions.
  - **Complete:** every Figma item is in Storybook.
  - **Works:** the story tests pass, with axe.
  - **Looks right:** every variant is matched or explained.
  - **Sourced:** descriptions and usage are reviewed.
- **`scripts/demo.sh [folder]`:** generate, story tests, Storybook with MCP, visual check and quality report, in one command.

### Fixes

- A component inherits the accepted design issues (`overrides.knownIssues`) of every component it renders, per mode, each reason naming its source.
- A bare radio control placed outside a radio field or group gets an accessible name from its Figma layer, in React and Web Components.
- A building block is not asked for usage guidance or a description of its own.
- The Claude Code plugin's decisions hook finds ds-sync next to it, built or from source in a checkout, before trying a copy installed in the project. Tests no longer need a build first.

### Code mode matches what a person would

The Figma-to-code map now finds properties whose names differ from the code's but mean the same, or the opposite. On Carbon's real components, the Figma properties in Storybook went from 211 to 258 of 353, the designed variants rendered from 330 to 744 of 1991 (plus 617 shown by interaction), and the passing story tests from 136 to 176.

- Opposites: "Close" is `hideCloseButton={false}`, "High contrast" is `lowContrast={false}`, "Overflow" is `disableOverflow={false}`. They now get stories and variant renders.
- Same meaning: Visible, Expanded and Open match `open` or `defaultOpen`; Selected matches `checked`; Show count matches `enableCounter`; Current matches `isCurrentPage` (one generic extra word, such as Button or Page, is allowed).
- A true/false property named after a value of an enum prop: "Horizontal" is `orientation="horizontal"`, and "Show text" on a password field is `type="text"`.
- Values that are props of their own: Unchecked / Checked / Indeterminate, Invalid / Warning / Read-only, and percentages ("25%" is `value={25}`).
- Field text: "Input text" is the field's `defaultValue`, shown only in the variants that fill it (Text filled=True, State=Filled).
- Variants that are separate components: "Expandable" on Search is `ExpandableSearch`, "Clickable" on Tile is `ClickableTile`; they get the same props.
- "Open" with no prop for it counts as reached by interaction, like hover and focus.

### Code map decisions and the map-code skill

What name matching cannot settle is decided once, reviewed, and checked against the code on every run. On Carbon's real components, with the proposals previewed: every Figma item is in Storybook for 47 of 54 components (was 9), 348 of 353 Figma properties (was 258), 4 values missing (was 70), and 1,064 designed variants rendered (was 744) plus 617 shown by interaction and 252 confirmed as not in code. All 209 story tests pass.

- `ds-sync.decisions.json` takes a `code` block per set, with its own status: for each Figma property, its shape (enum, boolean, inverted, text, children, slot, state, or none), the prop, per-value targets, a reason and evidence. A decision that names a prop, value or component the code does not have is not applied, and CODE-MAP.md says why.
- A value can be built from another property: Alignment=Start is `"{Position}-start"`, so Position=Top with Alignment=Start renders `align="top-start"`.
- A prop can live on the parent: `"on": "parent"` sets AccordionItem's Size on its Accordion.
- `"shape": "none"` (or a value set to null) confirms the code has no counterpart. It counts as reviewed in DOCS-COVERAGE.md, not as a gap, and the docs page says why.
- `ds-sync generate` writes one evidence file per component to `.ds-sync/code-map/`: every Figma property with its mapping today, what is still open, the code's props with their types and descriptions, the parent's props, and related exports. The new `map-code` skill proposes mappings from it. `ds-sync map` runs it headless (or records a session's answer with `--from`). Only mappings the code can express are kept, as a proposal for a person to accept.

### Every story test passes on Carbon's real components

- Figma's "Trigger" swap on a tooltip is its child: the stories render the designed trigger (a button around the designed icon).
- Labels and messages Figma has only as text layers ("Choose a time") fill `labelText`, `label`, `legendText` and the invalid and warning texts. The component's own layers come first, and every fill is logged with where it came from.
- Story cells take the Figma width when the design is fixed or fills its container, so fluid fields keep their size.
- Disabled copies are exempt from the text contrast check (WCAG 1.4.3 exempts inactive components), only inside the disabled cell.
- `generate.code.knownIssues` records reviewed accessibility issues in the team's own markup, per story and axe rule, with the reason. The docs page lists them, and every other rule is still checked.
- A separate component from the parent's family (BreadcrumbSkeleton for a BreadcrumbItem) is not nested inside the parent.

## 0.3.0

The first version published to npm, as `@shivanshu.mathur/ds-sync`: npm does not accept the unscoped name `ds-sync`, as too similar to `deasync`. The command it installs is still `ds-sync`. (0.2.0 was prepared but never published; its notes follow). It adds the documentation engine, code mode, usage guidance and enhance mode.

### Documentation engine, phase 1

- Each component gets a Component Doc Spec (`docspec/<Component>.json`, schema in `schemas/component-doc-spec.schema.json`) and the Storybook gets `DOCS-COVERAGE.md`. Together they check that every Figma property, value and designed variant is in Storybook, and that the docs page has the sections its kind requires. The standard is in `standards/production-ready.md`.
- Reference specs for 23 component kinds plus a generic fallback (`references/*.yaml`). The kind comes from the behaviour found in the Figma structure, then from the name.
- New stories, from the Carbon Button pilot (`docs/pilots/carbon-button.md`): one per value of the main appearance property (Secondary, Ghost, Danger and so on), one per state a prop sets (Disabled, Skeleton, Error and so on), and clicks shown in the Actions panel. Story exports never shadow JavaScript globals or the component's imports.
- Code mode (`generate.code`): the API of components that already exist in code is read from the module the team imports (TypeScript, including `forwardRef` and polymorphic components), and each Figma property is mapped to it. The generated components take the code's prop and value names (`kind`, `hasIconOnly`, `size: 'lg'`). The output is `CODE-MAP.md` and `code-map.json`, listing every mapping, the props that exist only in code, and the Figma items with no code counterpart, for review.
- The `react-code` target: a Storybook of the team's real components, imported from their package and set up from Figma through the code map. It writes stories for every Figma property, value and designed variant the code can express, controls from the code's types, and a docs page with the Figma-to-code table and the props that exist only in code. Hover, focus and pressed states count as interactive. Example data Figma lacks goes in `code.examples`, and parents in `code.parents`.
- Decisions can mark a Figma property `"role": "internal"` (a construction helper such as Carbon's Resizer). It keeps its Figma default and stays out of the controls, stories and props table. Decisions can also rename a variant property's `values` without code (`"Danger primary": "danger"`).
- Decisions can make a Figma value its own component: `"components": { "Skeleton": "ButtonSkeleton" }`. The value leaves the prop's public type and control, the component file exports `ButtonSkeleton` (which renders that design and takes every other prop), and its story renders it. Nested instances that use the value keep the exact design.
- Internal properties are also hidden in the Web Components Storybooks.
- Fidelity diagnostics (Figma links, visual check, scorecard, generation notes) moved off the developer page to a "Design review" page under each component. The developer page links to it.
- Enhance mode, for teams that already have a Storybook (code mode with `generate.code.stories` pointing at their stories). ds-sync reads their story files (CSF in JavaScript or TypeScript: title, component, args, controls and what each story renders) and checks every Figma value against them. Each value is reported as shown, only reachable through a control, shown by interaction, missing, or not in code. It writes the stories for whatever is missing to a `<Name>.figma.stories` file next to theirs, titled "<their title>/Figma coverage" and using their own import paths. Their files are never edited. It previews in `.ds-sync/enhance/` (with ENHANCE-REPORT.md), and `ds-sync enhance apply` adds the files.
- Usage guidance (roadmap phase 5). `ds-sync generate` writes one evidence file per component to `.ds-sync/usage/`: numbered sources from Figma (description, documentation frames, properties), the team's code (prop descriptions, in code mode), this system's components of the same kind, and new general guidance per kind in the reference specs. The `write-usage` skill drafts When to use, When not to use, per-variant and content guidance, with every sentence citing those sources. `ds-sync usage` runs it headless (or records a session's answer with `--from`), keeps only sentences whose citations exist, and stores them with the cited text in `ds-sync.decisions.json` as a proposal with its own status. Docs pages show the Usage section, marked as a draft until a person accepts it.
- `ds-sync docs check`: the documentation gate. It fails when a gap appears that the reviewed baseline (`ds-sync.docs-baseline.json`, committed) does not accept, and reports gaps that closed. `--update-baseline` records the current state, and `--strict` fails on any gap. The GitHub workflow runs it and reports the result in the pull request.

## 0.2.0

Not published to npm: its contents ship in 0.3.0. Version 0.1.0 was never published either.

### Read Figma without API limits

- The ds-sync Figma plugin saves `figma-export.zip`: the file as the REST API returns it, with styles, variables (on any plan) and renders. ds-sync reads it instead of the API (`figma.export` in the config; `--source api|export`). There are no API limits, and no token is needed. The GitHub workflow runs when a new export is committed.
- Tested on a third design system, Carbon v11, read only through the plugin export. The fixes it led to: tokens bound by variable id, CSS-safe variable names, reserved JavaScript and element names, unique icon names, valid Storybook toolbar keys, and per-mode story tests only for collections that hold colours.
- Accessibility from structure: a button or link whose label is hidden in a variant (icon-only) is named by its label text; a component that contains other controls is not itself made a button, link or switch; a disclosure whose header holds a control uses it as the trigger.
- When Figma's API asks for a long wait (its allowance is used up), ds-sync stops at once with an explanation instead of waiting for days.

### Generate

- Discovers every component set in a Figma file, including nested ones, and classifies frames as documentation, examples or other.
- Generates native React (TypeScript, CSS Modules) or Lit Web Components for any framework, or both from one run, with the same CSS.
- Design tokens from Figma variables: CSS custom properties with modes as attributes, W3C DTCG JSON and TypeScript. Without the Variables API (non-Enterprise plans), the ds-sync Figma plugin exports them.
- Behaviour from structure, tested with WAI-ARIA patterns: button, link, checkbox, switch, radio and radio group, disclosure, tabs, listbox, menu, menu button, select-only combobox, dialog and input.
- Nested components: exposed nested properties become the parent's API, per-variant values are checked against Figma, and repeated children become a `children` API.
- Content slots from instance swaps. A boolean that only shows a slot is merged into it: pass content to show it, `null` to hide it.
- Fonts from npm (Fontsource), or the team's own font files (`generate.fonts.<family>.files`), copied into the project with `@font-face` rules.
- Foundations pages (colours, typography, spacing, radius, sizing, borders, elevation, motion, opacity) from variables, or from the file's colour, text and effect styles.

### Check

- Every story renders and runs its interactions, and axe finds no violations, in every Figma mode. Known design issues are accepted per mode in the configuration.
- `ds-sync visual` compares every Figma variant with the Storybook, pixel by pixel. `--only` updates some components and keeps the others.
- `ds-sync audit` scores each component per fidelity measure, with no overall score that could hide a failure.
- `ds-sync docs lint` checks every docs page against the documentation standard (sections, properties table, plain labels, code example, Figma links).

### Interpret (optional, with Claude Code)

- `ds-sync review` writes one evidence file per component. `ds-sync interpret` runs the plugin's `interpret-component` skill headless and proposes code names, descriptions and behaviour as decisions in `ds-sync.decisions.json`. A person accepts them with `ds-sync decisions accept`; nothing is applied until then.
- The AI sees how the rest of the design system names the same concept, and keeps names consistent across components. Re-running proposes revisions to accepted decisions; it never overwrites them.
- `ds-sync eval` measures the generated API against an existing component library that the AI never sees.

### Keep in sync

- `ds-sync init --ci` installs a GitHub workflow. It checks Figma every weekday with one API call, and when Figma changed, it regenerates, tests, compares with Figma and opens a pull request that lists what changed, with before and after renders. The workflow installs this exact version of ds-sync.
- `ds-sync --version` prints the version.

Requires Node 22 or newer and a Figma personal access token with `file_content:read`.
