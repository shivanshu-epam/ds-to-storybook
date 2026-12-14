# Changelog

All notable changes to ds-sync. The CLI (npm package `@shivanshu.mathur/ds-sync`, which installs the `ds-sync` command) and the Claude Code plugin (`ds-sync@ds-sync`) are released together under one version.

## Unreleased

### Home and Quality each have their own job; hand edits survive a sync (phase 5)

- **Home no longer repeats Quality's list.** It answers "how is it doing, what waits for me, what do developers get": **Match with the design** (one number, the check furthest away, and how far it moved since the scores last changed), **Waiting for you** (a failed job, Figma changes, variants to decide, Claude's suggestions, files to merge, each with its count and link), **The package** (name, version, `npm install` to copy, private or ready to publish), the **latest release** (what changed, as the Changelog says it) and **recent activity**. **Quality** keeps the five checks with what is left and their buttons, and now shows how far each moved since the last change.
- **A developer's edit to the generated code survives the next sync.** Each build records what it wrote (`.ds-sync/written.json` and a base copy in the target). A file changed by hand is kept; when the design changed it too, the two are merged (`git merge-file`); when both changed the same lines, the developer's file stays and the design's version waits in `.ds-sync/incoming/`. Files a person adds are never deleted. Every edit is listed, read by its structure ("`.label`: letter-spacing 0 → 0.16px", "Story added: InAForm"), in `GENERATION-REPORT.md` and in the app (Changes › Your edits to the code). The quality command records its Component status page, so it is not taken for an edit. Targets built by an older ds-sync start recording on their next build.
- **The package stays publishable.** A sync no longer resets `"private": true`: the value the team set (or its absence) is kept, with the publishing fields (`license`, `repository`, `publishConfig`, `author`, `homepage`, `keywords`…).
- The generated code's headers now say edits are kept, instead of "Do not edit by hand"; How to use explains it.
- **The check waits for a large Storybook's first load.** Carbon's first story compiles every dependency in the dev server, longer than the browser's 30 seconds on a cold start, and the check stopped with "Start the Storybook first" while Storybook was running. It now waits up to 5 minutes, and asks to start Storybook only when it does not answer.
- A studio test that runs several jobs end to end has 20 seconds instead of 5 (it took 1.9 s alone, longer on a busy machine).

### AI steps that answer within their caps

- **The AI check spent its budget and answered nothing.** On Ant DS, 11 calls cost $1.97 together and every one stopped at its $0.15 cap before answering. Two causes: each `claude -p` call loaded the user's own MCP servers (Gmail, Figma, Claude Docs), whose tool lists made the first turn alone cost more than the cap; and with no model named, calls ran on the account's default (Opus).
- **Now every ds-sync call to Claude** (AI check, AI fixes, usage guidance, names and descriptions, code map, screens and websites) **loads only ds-sync's plugin** (`--strict-mcp-config`) and **runs on Sonnet** unless `--model` says otherwise (`aiArgs` in `src/ai/interpret.ts`). The connection test also leaves out the MCP servers. The same Ant DS call now answers in 5 turns for about $0.09.
- **When the first call reaches its cap before answering, the AI check stops** and says to raise the AI budget per call, instead of paying for every other call the same way.
- **The per-theme story test runs** no longer include stories that opt out of tests (the "Figma variants" overviews, kept for the picture check): Design System AI went from 702 of 704 to 616 of 616.
- **Visual match** leaves out variants that differ only because this computer lacks the font (SF Pro Text): Blade goes from 56% to 58.7%.

### For developers: a design system you can install, guides that say how, and a Storybook ordered for using it (phases 4 and 6)

The generated Storybook was a set of TypeScript files a developer could only copy: `private`, pointing at `src/index.ts`, with no build. Its sidebar copied Figma's pages (196 of Carbon's components sat under "Button", next to 88 internal parts), and its first page was our quality report.

- **An npm package, for both targets.** `npm run build` in the generated folder writes what an app installs:
  - one ES module with every component, and type definitions;
  - `styles.css`: the tokens in every Figma mode, the page base, and every component's styles;
  - `fonts.css`: the font packages' imports;
  - `tokens.css` and `tokens.json`.

  React (18 or later) is a peer dependency, written to `dist/`. Web Components keep Lit as a dependency and write to `lib/`; their `npm run build:lib` still writes `dist/components.js` for pages without a bundler (and the Drupal theme). `npm pack` and `npm publish` build first. `private` stays true until the team decides to publish (`src/generate/project.ts`, `src/generate/wc/project.ts`).

  A library build inlines every file a stylesheet points at, which put 5.9 MB of Inter into `styles.css`. The fonts' imports now go to `fonts.css` as written, so the app's bundler copies only the files it uses: React's `styles.css` is 437 KB (31 KB gzipped). A Storybook of a team's own components (`react-code`) is unchanged.

  **Checked:**
  - React: Design System AI packed to 134 KB. A brand-new Vite + React 19 + TypeScript app installed the `.tgz`, imported `fonts.css`, `styles.css` and `{ Badge, Button, Checkbox }`, type-checked against the package's types, built, and drew them in Inter with the design's colours. The same with React 18.3, rendered with `react-dom/server`.
  - Web Components: a brand-new plain Vite page with no framework installed the packed `.tgz`, registered `<ds-button>`, `<ds-badge>` and `<ds-checkbox>`, and drew them in Inter with the design's colours.
- **A version and a changelog on each sync** (`src/generate/release.ts`). Each build compares what it is about to write with what the last one wrote: components, their properties and values, the tokens, and the Figma version. When something changed, it bumps the package's version by semver: before 1.0, a breaking change (a component, property, value or token removed) bumps the minor version, anything else the patch. It also adds an entry to `CHANGELOG.md`, which ships in the package, and to the Changelog guide. The history lives in `changelog.json` next to `package.json`, and a build that changes nothing keeps the version.

  **Checked:** two builds in a row stayed at 0.1.0. A last build with one more property and one more component gave 0.2.0, with both marked breaking.
- **Guides, first in the sidebar** (`src/generate/guides.ts`), for React and Web Components:
  - **Introduction:** what the system is, how many components, tokens and modes, the package version, where it comes from, and the components with one line each (building blocks named apart).
  - **Installation:** `npm install`, or `npm pack` before it's published; the two stylesheets; a first component; picking a mode. Web Components also get the no-bundler files.
  - **How to use:** a first component with its Figma properties next to its code properties; every Figma component set next to the name to import; tokens as CSS variables.
  - **Theming:** each Figma collection's `<html>` attribute and its modes; following the system's dark mode (and setting it on a server render); the tokens in each mode, with what each reference comes to; tokens in CSS, Tailwind 4, CSS-in-JS and other platforms.
  - **For AI agents:** what `AGENTS.md` and `contract.json` give an agent, connecting the Storybook MCP server, and a prompt to start from.
  - **Changelog:** every release, breaking changes marked.
  - **Component status:** replaces the Quality report page. One row per component: ready, differences open or tests failing, how many variants look like Figma, open differences and story tests, with the gates in one line each. `ds-sync quality` writes it; the full report is in the app and `QUALITY.md`, and the app's "Status in Storybook" opens it.

  Each guide is titled with a plain string: Storybook can't index a title written as an expression, and the whole Storybook fails to load.
- **Storybook in the design system's look.** `.storybook/manager.ts` gives Storybook's frame the system's name, its main font and its brand colour. The colour is the design's "brand" or "primary" fill, not its text, border or state colours, and only when white text on it is readable, because Storybook puts white text on it.
- **The sidebar is ordered for a developer:** Guides, Foundations, Components, then a **Building blocks** section. Building blocks are Figma's `_`, `.` and "Base" sets and `internalComponents`; they stay in Storybook because the checks render them. A Figma page becomes a group only when it holds a family (15 components or fewer): Carbon's 196 are listed flat, while Design System AI's Radio keeps RadioControl, RadioField and RadioGroup together. A category set in `generate.categories` still wins.
- **The component page follows one order and says each thing once:** Import (one line), Playground (the live example with its code and controls), Properties, Examples, Usage, States, Behaviour, Composition and Accessibility.
  - The separate Preview, "Try it" and Code sections are merged into Import and Playground. The Code example no longer imports `tokens.css` alone, which has no component styles.
  - The "(Figma docs)" tag after every usage sentence is gone; the sources stay reviewable in the app.
  - Figma's own docs pages (Usage, Style, Accessibility) are folded under "In the design team's Figma docs", one click each, instead of repeated in full.
- **Types and defaults on every property.** The button, checkbox, accordion and dialog templates didn't record them, so those pages showed "—" and `contract.json` had no type, for example for Button's `variant`. They're now read from the generated component's own source. Design System AI's contract went from 110 to 149 typed properties of 177.
- **The docs check holds the standard** (`src/docs/lint.ts`):
  - every page has Import (or Code for Web Components) and Playground;
  - no section appears twice;
  - no story is named in Figma's syntax;
  - no building block is listed under Components;
  - the Installation and How to use guides exist;
  - links to the guides count as pages.

  Design System AI: 0 errors on both targets.

### For designers: each number once, what is left in plain words, icons as Figma draws them, and Claude that approves the small things

- **Home shows each check once.** The 99% ring ("Matches the design", which was only Layer match) sat beside the five checks, and "To reach 100%" repeated their bars and numbers. Now one card: how many checks are at 100%, then each check with its %, what is left in one sentence, and its button. The buttons share one column and one width (also on Quality).
- **"What is left" in a designer's words.** A check's button opened "Quality details": raw lines such as `AILabel: The docs page has no "usage" section (required for badge components)`. Now each check's panel groups what is left by kind ("No description", "Text does not stand out enough from its background"), with how many components, who fixes it (Fix in Figma, For you to decide, ds-sync fixes it) and what to do. The raw lists, fixes and history moved to **Technical details**. The quality results now count every open item by kind (`groups` in quality.json; before, only the first 20 were listed). Older results are read from their first items until the next check, and say so.
- **One count per sentence.** Layer match said "1,651 layer values differ: 2,325 the generated code still gets wrong". It now counts the differences left and splits them by who acts on them.
- **Icons were lighter than in Figma** (the Avatar's white icon came out #dcdcdc). Figma's SVG of an icon component writes its own paint's alpha as `fill-opacity` (Ant's icons: black at 0.45), but an instance's colour replaces the whole paint, alpha included, and the CSS already sets it. The 0.45 applied twice. Icons now keep only their tones relative to each other (42 of Ant's 44 icons drew lighter; none do now). Rebuild to get them.
- **Claude approves the small differences, a person the rest.** "Check with AI" (Visual match, Layer match, and the review list) asks Claude about each variant the scripts left open. With the new setting *Claude accepts on its own the small differences it judged right* (on by default), a variant is accepted without a person only when Claude says accept, at least 80% sure, and every difference is small:
  - sizes within 2px or 2%;
  - colours within 12 of 255 per channel;
  - other style values within 0.5px;
  - under 5% of pixels.

  A missing layer, a fixed value where Figma binds a variable, a layer that does not grow, a failing test, or anything waiting for a font always goes to a person (`src/ai/autoaccept.ts`, `ds-sync judge --auto-accept`). Each approval is recorded like a person's, by "ai:claude (auto)", with Claude's reason, and can be reopened.
- **Set up Claude, step by step.** An AI button no longer hides when Claude is not ready: until Claude has answered once on this computer, or when the last AI run could not sign in, it opens *Set up Claude*. First, which you have: a Claude subscription or an Anthropic API key. Then numbered steps, each saying what to type where:
  1. Install Claude Code: the command to copy, ticked off once it's installed.
  2. Sign in (`claude`, then `/login`), or paste the key, which goes to the project's `.env`.
  3. **Test the connection**: one tiny call (Haiku, one turn, at most 5 cents), as the AI steps make it.

  Continue runs what you pressed, and only once the test passes. A failure says which step to do again ("installed but not signed in: do step 2"). A passing test is recorded in Activity, and it clears an older sign-in warning (`src/ai/connect.ts`, `POST /api/projects/:id/ai/test`). A project's Settings has a **Claude** card that opens the same setup: *Not set up*, *Installed, not tested yet*, *Ready* or *Needs signing in again*. When a check couldn't ask Claude, Home says so, with **Set up Claude**.
- **One overall percentage on Home.** A ring with the average of the checks that count (Usage docs is optional), rounded down, so it reads 100% only when every check does. If a check isn't measured yet, the line under it says the average leaves it out.
- **Popups without a main action showed an empty blue button** (Wix draws one whenever it gets its props). Fixed for every popup.
- **No more blank pages.** Integrations went blank when the app was rebuilt while ds-sync kept running: the new page read a field the older server did not send. That page now copes without it. Any page that fails shows what happened and Try again, instead of a blank screen. And the app says when ds-sync was updated while running and needs a restart.

### SF Pro and other system fonts: not measured here, not counted as differences

Apple's SF Pro (Blade, Ant Design) cannot ship with any Storybook, and the check's browser does not have it, so it draws text in it with a stand-in whose letters are a little wider or narrower. Every size and picture that text touched was an open difference ("Load the font", which cannot be done), so a project never reached 100% and the code looked wrong where it is not.

- **Not measured here.** A difference that text in a system font no Storybook may ship explains (Apple's SF Pro, SF Compact, SF Mono and New York; Microsoft's Segoe UI; see `platformFont`) gets the status `unmeasured`. It counts neither as matching nor as open, it is left out of what was checked (so Layer match is the share of what this computer could measure), and the font is named: ACCURACY.md has a "Not measured here" section per font, Quality's list a **Not measured here** tab, and Layer match and Visual match say how many, with **Why not measured**. The generated CSS already names the font, then the system's own, so on Apple devices the components draw in SF. To measure them, install SF Pro on the computer that checks (developer.apple.com/fonts) and check again; its files never go in the project. A font that can be loaded (published, or the team's files) stays open until it is, as before.
- **The font hides nothing else.** Only what the font can cause is set aside: a size within 4px or 12% that follows text in it, and a picture whose layers otherwise match. A variant whose layers the generated code gets wrong now says so, even when it also has SF Pro text (it used to be put down to the font): 11 of Ant Design's pictures and 79 of Blade's.
- **Measured** (scratch copies, same generated Storybook): Ant Design 862 → 365 open (497 not measured here: 52 sizes, 445 pictures); Blade 2,210 → 2,009 open (201 not measured here: 25 sizes, 176 pictures). No other finding opened or closed.

### The generator: layers no longer stretch where Figma hugs, and text is as wide as Figma's, in the Inter Figma draws (phase 2)

Layers that look the same as the design but are not the same size: a label row 38px wide in Figma was 260px in Storybook, an Alert's close button 32px tall was 74px. The pictures matched because the extra space is transparent; the focus ring, the click area and anything placed beside them did not.

- **Alignment is always written.** Figma's export leaves out the default alignment of an auto layout's children (at the start), and CSS's default is to stretch them, so every layer that hugs or has a fixed size across its frame grew to the frame's width or height. The generated CSS now always says `align-items` (`flex-start` when Figma leaves it out); a layer Figma stretches is fill and keeps `align-self: stretch`.
- **A nested component Figma gives a fixed size gets that size** (a 28px slot, a 120px header), as the fixer used to restate it in a saved fix. Hug and fill stay the nested component's own, so nothing Figma works out from content is pinned; so does a slot Figma hides in that variant (its size is the placeholder's, not that of what a prop puts there).
- **Measured on the same three systems** (open layout differences): Design System AI 204 → 120, Blade 2,715 → 1,313, Carbon 1,745 → 1,739 (Carbon's export always writes the alignment, and its 711 saved fixes already sized its nested components). Styles, tokens and flexibility match as before; the one place the new size rule made worse (a dropdown option 2px taller, from a hidden slot) is fixed.
- **Inter is the version Figma draws.** Figma draws Inter 3.19; the Storybook loaded Inter 4 (`@fontsource-variable/inter`), which draws some letters narrower, so about a quarter of Blade's texts came out a pixel or more short, and the button, badge or row around them with them. A design system from Figma now loads `@fontsource/inter` 4.5.15 (Inter 3.19, in the weights the design uses); one built from a website keeps Inter 4, the version sites load; a font set in the config still wins. IBM Plex Sans (Carbon) has no such difference.
- **Text is as wide as Figma's box.** Figma's box for a text that hugs it is the text's width without the letter spacing after its last letter, rounded up to the whole pixel (all 5,837 such boxes in the three systems are whole numbers); the browser adds letter spacing after the last letter too, and keeps the fraction. Such a text's width is now `calc-size(fit-content, round(up, size - (letter spacing + 1/64)px, 1px))` (1/64px is the browser's layout step): it still follows its text, and comes out at Figma's width. Measured on the texts of the three systems that hug their content, that is Figma's exact width for 99.1% of Design System AI's, 97.2% of Blade's and 99.6% of Carbon's (with Inter 4: 95.3%, 72.2% and 99.6%; before rounding, even within half a pixel: 70.8%, 41.8% and 82.0%). The 0.09px allowance of the first version is gone: it stood in for the font and the letter spacing. The rule now applies in every template (a Dialog's button labels had been left out), but not to a native `<input>` standing in for a Figma text (an Input's value), which still fills its field. Browsers without `calc-size()` (before Chromium 129) keep the text's own width, as before.
- **Overlaps where the order changes per variant.** Figma's negative spacing (a tooltip's arrow 2px into its body) is a negative margin on every child after the first in the page. Where the generator reorders the children per variant, the first one drawn is not always the first in the page, so a Blade Tooltip's arrow sat 2px off in four placements. Each child of such a layer now gets its own margin per variant, a hidden one too, since a component that nests it can show it (Carbon's Toggletip shows its Link's second text, which Figma keeps out of the way with a -1,000,000px spacing).
- **Measured** (open layout differences, from before text rounding): Design System AI 120 → 74, Blade 1,313 → 652, Carbon 1,739 → 1,668. Value by value against that run: Design System AI closed 46 findings and none is new, Blade closed 661 and 1 is new, Carbon closed 71 and none is new. No layout difference under 1.5px is left in Design System AI or Carbon, and 2 in Blade. The two the first version made worse are fixed: Blade's badge group fits its row again, and Carbon's checkbox row is 410px. The new one: with three times its text, a Blade Spotlight Popover header reaches its 336px maximum, and its title, a pixel wider from rounding up, runs 1.13px past its box; Figma's header stops at 336px too, so the check should allow for a parent at its maximum (it allows only for the layer's own). Against the first version (the 0.09px allowance), Blade's Amount has 37 open where it had 34: display amounts are 2–3px short in TASA Orbiter Display, Blade's display font, which differs from Figma's as Inter did (next in phase 2). What is left is mostly larger: Design System AI's DatePicker, Dialog and Divider; Carbon's table rows, dropdowns and tags; Blade's text areas, table cells and list items.

### Nested components as Figma places them, colours that follow their mode, and saved fixes as tokens (phase 2.2)

What was left of the size differences the scripts can fix, cause by cause, and Carbon's colours that old saved fixes wrote as fixed values. Each cause has a test that fails without its fix.

- **A placement's own padding and spacing on a nested component.** An instance that changes the padding or spacing of the component it places now gets that change, on the nested component's root (`::part(root)` in Web Components). Carbon's tag places its resizer 16px apart instead of the resizer's own 160px; a table's select cell drops its 16px right padding.
- **A frame that hugs a child that fills it takes the child's own size.** The generator kept Figma's size for a frame that hugs only children that fill it ("nothing to hug"). Figma hugs such a child by what it holds when that has a width of its own: Carbon's button follows its text (174px for "Primary action", where the component is 124px). Only a text or a shape that fills has none, and keeps the frame's size (Design System AI's date field, 280px). Checked on every such layer of the four systems: in all 504 the generator now hugs, Figma's size is exactly what the layer holds.
- **A nested switch or radio gets the size Figma gives it in each variant.** Only a nested generic component got its settings per variant; a switch kept the default variant's. Blade's radio group placed small radios in every size (22px for 28px); Carbon's content switcher items came out 48px for 40px.
- **A setting two props decide.** A nested component's setting, or an icon, that follows two of the placing component's props is now a table on one inside a table on the other. Blade's ordered list shows the number style "Normal" at every level, an unordered one each level's own bullet (ListItem: 70 sizes). Design System AI's alert shows each sentiment's icon at each size, where it showed the 16px info icon in all of them.
- **A nested component from a sibling set.** A set drawn as the same component (Blade's white link, a set of its own, is the Link) is not in the component's set, so its size was read as the set's default ("Large", 32px for 24px). Its own variant name says it now.
- **A nested component only other states show follows the variants that show it.** Carbon's accordion places its skeleton item only in State=Skeleton; its size came from one of them, so every size got the large one (48px for 40px).
- **A layer the default variant does not show takes its settings from the base state,** not from whichever variant comes first in the file: Carbon's multi-select showed its count tag as the read-only state's grey tag, without its close button, in every state.
- **A nested component Figma turns.** Carbon's tooltip caret on the left or right is the 44 × 6 caret turned a quarter; CSS laid out the unturned caret, 44px wide, and squeezed the toggletip's content (250px for 288px), so its link wrapped. Its box now takes Figma's turned size and the caret turns inside it.
- **A frame that hugs only what a property shows keeps Figma's size while it is empty** (Carbon's inline select: its option text, shown by "Field text", 40px for 83px), and hugs what the property shows again.
- **Negative spacing overlaps the items fully and no further.** Figma never starts an item before its frame: Carbon's link stacks its two texts with −1,000,000px and hugs 27px, where the same margin in CSS took the link to 0px. The overlap no longer moves a layer placed absolutely (Carbon's tag focus ring sat 6px left).
- **The check measures a Figma shape without the stroke painted around it.** The generator paints a thick dashed line's stroke in padding; the check compared that box with Figma's geometry (Design System AI's 2px dotted divider measured 4px).
- **A colour drawn in another mode of its variable gets that mode's token.** Carbon's tag colours are modes of `tag-background` ("Color palette 2" → "Purple"). The export does not say which mode a variant sets, so every tag rendered the default blue. The resolver now follows the variable through its modes to the token with the colour Figma drew (`--Tag-Purple-tag-background`), only among tokens with modes of their own, so a layer drawn in another theme keeps its own token.
- **A 0 that Figma takes from a variable is written as its token.** A padding, gap or radius of 0 was written `0` even where Figma binds it, so it did not follow the theme (Ant's input paddings). An unbound 0 stays `0`, and so does a token that is 0 only in a mode other than its default (Carbon's modal text margin): writing it would change the size.
- **Saved fixes restate a colour as its token.** A style fix on a colour Figma takes from a variable is written as the token whose value it is, not the hex (`var(--Tag-Purple-tag-background)`; the comment keeps `Figma #e8daff`). Carbon's earlier fixes wrote 459 colours as fixed values; they follow the theme now. A fix whose colour is no token's value stays as it is.
- **The check reads a length token of 0.** Its token probe gives each token another value of its own kind and looks for what changes. A token written as a bare `0` (Ant's `paddingBlockSM`) got none, so a padding written with it read as a fixed value. Ant's input paddings: 72 → 0.
- **Measured** (scratch copies of the four systems, each generated and checked in full; open findings at the start of this work → now):

  | | All open | Sizes (width and height) | Fixed value where Figma uses a token | Not measured here (fonts) |
  |---|---|---|---|---|
  | Design System AI | 62 → 46 | 25 → 9 | 0 → 0 | 0 |
  | Blade | 2,210 → 1,813 | 437 → 216 | 0 → 0 | 201 |
  | Carbon | 1,975 → 661 | 1,272 → 507 | 459 → 42 | 0 |
  | Ant Design | 901 → 293 | 125 → 58 | 72 → 0 | 497 |

  Value by value, sizes: Design System AI closed 16, with none new; Blade 221, none new; Carbon 786, 21 new; Ant 79, 12 new. Blade's 201 and Ant's 497 "not measured here" (25 and 52 of them sizes) come from the SF Pro change above, not from this one. What is new is older differences that larger ones hid:
  - Carbon's select root is 8px too wide (130px for 122px, 20 findings), seen now that its inline field is right. The component draws its default and inline styles in one, and a layer the inline style hides still takes a gap.
  - Ant's tour button row is 2px short (12): both buttons' SF Pro Text is a pixel narrower in the stand-in font. Each button is within the check's pixel, the row is not, and "not measured here" does not look into nested buttons.
- **What is left is mostly not the generator's.**
  - Blade: the copy icon is missing from its export (table cell links, 48); display amounts in TASA Orbiter Display (37); slot placeholders (modal, card, bottom sheet, about 50).
  - Carbon tokens (42): 29 fills Figma binds to "Transparent" while the saved fix restates white, which no token can say without changing the picture; 5 modal margins whose token is 0 only in a mode other than its default; 8 table paddings (15, 11, 7px) that are no token's value.
  - Design System AI: the form's invalid email field (a nested field's Invalid state is not passed), and live viewport frames.

### The layer check sees icons inside Figma shapes, and layers that fill come out at Figma's width (phase 2.2)

- **Icons inside a Figma shape are measured.** Blade draws its icons inside a boolean shape ("Union") that holds the icon instance. The generated component rendered that icon, but the check reported it "not rendered" (569 findings: Button 200, CButton 120, CLink 112, Link 84, IconButton 30 and more). The check measures only its own component's layers, not those inside a nested component; a Figma shape counted as one, so everything inside it was skipped. Now only a layer that holds none of the component's own layers counts as another component (`boundaryRoles` in `src/check/style.ts`). Blade: "not rendered" 569 → 0; Button now measures 3,440 layers and 11,760 sizes and positions (before: 3,240 and 10,960), all matching Figma.
- **Size limits on every layer.** Figma's min and max width and height were written only for frames. A nested component, a text or an icon lost them: Blade's form label fills at most 120px beside its field, and without the limit the label and the field took 180px each. Ant's step description (at most 140px) is the same case.
- **A component that fills its parent takes its width** (`width: 100%`). Before, it shrank to its content: Carbon's structured list came out 402px wide for Figma's 480px, a file uploader item 151px for 288px.
- **A frame that hugs, whose children the variant all hides, keeps Figma's size.** Figma keeps such a frame's last size, as the generator already did for a frame whose children all fill it: Carbon's tile keeps a 40px box for its hidden AI icons, so its title is 320px, not 352px. This applies only when no property can show a child; a child a property can show is hugged again.
- **No spacing with space-between.** Figma spreads the items and ignores the spacing value, so a layer that fills takes all the room. CSS kept `gap` as the least space between items: a Design System AI dialog title came out 396px for 412px, a date field 240px for 248px, a Blade popover header 300px for 312px. The main-axis gap is now 0; lines that wrap keep their spacing.
- **Measured** (scratch copies, same engine otherwise; open findings before → after):

  | | All open | Not rendered | Widths | Heights | Fill sizes | Layout |
  |---|---|---|---|---|---|---|
  | Design System AI | 111 → 62 | 0 → 0 | 57 → 8 | 17 → 17 | 49 → 0 | 74 → 25 |
  | Blade | 2,993 → 2,210 | 569 → 0 | 414 → 206 | 237 → 231 | 244 → 62 | 652 → 438 |
  | Carbon | 2,327 → 1,975 | 26 → 25 | 1,242 → 954 | 369 → 318 | 605 → 413 | 1,668 → 1,325 |

  Value by value: Design System AI closed 49 with none new; Blade closed 783 with none new; Carbon closed 357 with 5 new. All 49 of Design System AI's fills were space-between. Carbon's tile, structured list, file uploader item and slot have no size difference left. Carbon's 5 new findings are not regressions:
  - 3 are the same cause moving between variants (an inline-loading text wraps in Figma's narrow column, not in ours; 3 of it closed in other variants);
  - 2 are a code snippet's spacer, which now gets the room its siblings leave and so shows a tooltip beside it that was already 16px short.
- **Next, a different cause.** An instance's changes to a nested component's own padding or spacing are not applied. Carbon's table select cell sets padding-right 16 → 0 (36px, renders 52px, so 8 columns are 2px short). Its tag's resizer sets spacing 160 → 16. About 400 Carbon findings: DataTable 180, multi-select dropdowns 148+, TagReadOnly 72.

### Scores you can reach, the AI's verdicts, and a calmer Home, Quality, Changes and Integrations

- **Every score can reach 100%, and none says 100% while failing.** Coverage counts a component with a docs gap as incomplete (Carbon showed "218 of 218" with 20 gaps; now 71 of 218). Usage guidance is its own score (Usage docs), no longer a required docs section, and a component with one design needs no Variants section (Disco went from 0 of 4 to 4 of 4 after a rebuild). Layer match is the share of measured layer values (each layer rendered, its size and place, styles, tokens and flexibility) that match the design or are fixed, explained or accepted (Design System AI: 32,161 of 32,365), no longer findings closed over findings found. Visual match counts a variant a person accepted.
- **The AI suggests accept or fix for each difference** (`ds-sync judge`, the new **judge-difference** skill). After each build or check, Claude looks at the design, Storybook and the difference picture of each variant it has not judged yet, with its measured differences, and suggests **accept**, **fix the code** or **fix the design**, with how sure it is and why. Only new differences; never past the run's AI cap (Settings); only with Claude Code or the project's Anthropic key; on by default, off in Settings. Kept in `.ds-sync/check/verdicts.json`, and dropped as soon as the variant's differences change. A suggestion only: the person still accepts. A run stops at the first error every call would hit (Claude Code signed out, a wrong key, no credit, a usage limit) instead of failing each variant, and To decide says what to do about it.
- **Quality is a checklist with two tabs.** The five checks as one list: how far each is, what is left in one sentence about this project (who can fix it: you, the generated code, the design, or a font), and the button that closes it (Decide, Fix with AI, Draft with AI, Load the fonts, Run the tests…). Under it, **To decide** (each variant that differs, with the AI's verdict, a filter by verdict and **Accept the AI's picks**, which lists them first) and **Visual report** (every variant the visual check compared: the design, Storybook and the difference side by side, filtered by result and cause; click to compare closely). The score tiles and the three cause cards are gone; fixes, learning and history stay in Details. Accepting or reopening refreshes the scores.
- **Home: one score and what is left.** "Matches the design" as one ring (Layer match) with the five checks as small meters; then **To reach 100%**: each check not at 100% with its sentence and button. The latest-activity card is gone: **Last built** is in the facts strip, and a failed job still shows as the next step.
- **Changes: Check Figma is a button, AI names moved.** **Check Figma** sits next to Upload, only with a Figma token; its result shows on top of the list ("Figma changed since the last build: 24 components", what changed, and whether it can merge on its own). Claude's name, description and usage suggestions moved to **Components**: a strip with **Suggest names** and **Draft usage**, an **AI** mark on each component with a suggestion waiting, and the suggestion on the component's own page.
- **Integrations: three goals, as steps.** **Keep it in step with Figma** (add the plugin, open it, type the code, send a change), **Use it in your app** (build, connect your coding agent, add it to your app's AGENTS.md, then optionally the agent test) and **Use it in Drupal** (optional). Each says which step you are on, with that step open and its one button; done steps show a check.
- **Fixed: accepting a pixels difference failed** with "not in the check manifest" when the layer check does not measure that component (Design System AI's Button); its Figma set now comes from the component registry.

### An honest accuracy score (phase 1 of PRODUCTION-READY.md)

"Accurate" now means the component matches Figma **and stays flexible**: it is not only a copy of each variant as drawn.

- **Pinned sizes count as open.** A fix that freezes a size Figma works out from the content (or from the space a layer fills) made that variant match and broke the component with any other label. The fixer no longer offers "Freeze a hug size", automatic pins in a decisions file are no longer applied, an AI fix that writes a px width or height on a layer that hugs or fills is dropped, and a pin a person accepted counts as open ("matches only because a fix pins…"). The `fix-finding` skill says so too.
- **Tokens check.** Every value Figma takes from a variable (fill, text colour, stroke, padding, gap, radius) must follow its token. The check gives every token another value at once in the browser; a value that stays the same is set as a fixed value in the CSS (by the generator or a fix) and is a finding. The manifest records which values Figma binds (`bound`) and the tokens' CSS properties (`tokens`).
- **Flexibility check.** Every text of the component is made three times as long in the browser; each layer Figma sizes by its content must still hold it, up to the first layer that does not hug. A layer that stays put while the text sticks out is a finding ("Stays 64px: with longer text, “Label” sticks out by 27px"). The story's cell, as large as the Figma frame, gives the component room on each axis it hugs, so the test finds what the component itself holds back. A layer squeezed by one Figma sizes (fixed or fill) once that one is full is not reported (Figma overflows there too), nor is a layer at Figma's own maximum size (the manifest now records `max`), a text Figma gives a width or truncates, or the ink large type already draws past its lines.
- **Fonts first.** A difference a missing font can cause is no longer "explained": it is *not measured yet* (class `setup`) and counts as open until the font is loaded. And a font loaded under another name now counts as loaded: Fontsource's variable fonts register as "IBM Plex Sans Variable", so Carbon's text was drawn in IBM Plex while the check said the font was missing. Before measuring, the check also asks the browser to load every family the variants name: a browser downloads a font only for text it draws, so a family used only by hidden layers read as missing (Blade's Heading, Display, Code). For the same reason a text set in "Inter Variable" now matches Figma's "Inter" (Design System AI had 546 font-family differences that were this alone).
- **Where it shows.** Quality → Details → Layer match lists Tokens and Flexibility; the filter has **Tokens and flexibility**; **The code** cause counts pins, fixed values and rigid layers under "for ds-sync's generator". Neither the fixer nor AI acts on token or flexibility findings: they are the generator's to fix (phase 2). ACCURACY.md counts the pins and what is not measured yet.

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
