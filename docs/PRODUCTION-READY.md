# From Figma to a production-ready design system: the plan

> Written 13 Dec 2026. It covers three asks: 100% accuracy (scripts plus Claude), a Storybook that developers can actually use, and an engine that learns from what people change. Numbers come from the last full check of Carbon v11 (`~/ds-test/carbon-e2e`), and from the Design System AI Storybook compared with Blade's public one.

## Decided

| Question | Decision |
| --- | --- |
| What "100%" means | Every value Figma states matches, in every variant and mode, **and components stay flexible**: no pinned sizes, no raw values where Figma uses a variable. Whatever is left is listed with its cause. |
| Claude | **On by default** after the scripts, capped per project, and it asks before spending more. |
| Storybook | **One standard** structure and page layout for every design system, branded per system. |
| Hand edits to generated code | **Kept, and learned from.** |

**Is "scripts plus a default Claude skill" the right approach?** Yes, with one change. Claude should not become the main fixer that runs on every build. The scripts stay the main road. Claude fixes what they leave, once per component, and each thing it gets right moves back into the scripts as a rule. Otherwise every run costs money, results drift between runs, and the tool never gets better.

---

## 1. Where we are

### 1.1 Accuracy (Carbon: 218 components, 4,387 variants)

**Visual check:**
- 2,646 variants (60%) match outright.
- 1,258 are close; for 603 of them the difference is anti-aliasing.
- 482 differ.

**Layer check (every Figma layer's values against the browser's): 5,948 findings.**

| Status | Count | What it really is |
| --- | --- | --- |
| Fixed by the fixer | 2,486 | The generator got these wrong first time. A later patch restated Figma's value: 1,449 widths, 574 heights, 350 colours, 87 shadows. About half of the kept fixes (346 of 709) **pin a size** that should come from the content. Colours are restated as raw values (`#ffffff`), not as the token Figma uses. |
| Explained: the design | 1,067 | Figma's own colour pairs fail WCAG contrast. This is right to report, and not ours to fix. |
| Explained: "the renderer" | 1,134 | 447 of these are not the renderer at all: the browser didn't have IBM Plex Sans or Inter, so every text width (and every size that hugs text) is unknown. |
| Open | 1,260 | 760 are generator problems. In the other 500, every measured layer matches but the pixels still differ, because the difference is in something the layer check doesn't measure yet (icon shapes, text baseline, clipping). |

**What the fixer already knows.** It has found 14 kinds of finding that a single strategy fixes 90–100% of the time (`.ds-sync/brain/promote.md`). None of them has been built into the generator, so every new project repeats the same patches.

### 1.2 The Storybook (ours compared with Blade's)

| | Blade | Ours |
| --- | --- | --- |
| Start | Guides: Intro, Installation, How to use, Theming, FAQs, Component status | The Introduction is our internal quality report. There is nothing on installing or using the system |
| Sidebar | Components flat, one entry each, internal parts marked | It copies Figma's pages: nearly all of Carbon sits under "Button", and internal parts (skeletons, AI layers) appear as components |
| Component page | Description, Figma link, import line, one playground with a properties table, then stories named as use cases ("Left icon", "Loading", "Button as link") | Usage and Accessibility each appear twice (once ours, once from Figma's docs page). Every line is tagged "(Figma docs)". Stories are named after Figma properties ("Size", "Optional parts"), and all 218 components end with a "Figma variants" dump |
| Brand | Blade's logo and colours | Storybook's default look |

This is why it feels dumped: everything we know is on the page, but nothing has been chosen or ordered for a developer.

---

## 2. Accuracy: getting to 100%

### 2.1 An honest score

A component is at 100% when all four of these hold:

1. **It matches.** Every property Figma states, on every layer, in every variant and every mode, matches: sizes within 0.5px, colours exact, and spacing, radius, border, shadow, type and layout all the same.
2. **It stays flexible.** The stretch test (below) passes.
3. **It uses tokens.** Where Figma binds a variable, the CSS uses the token, not a raw value.
4. **Every pixel difference has a proven cause.** It is either the design (accepted once per cause, not once per variant), or the renderer (the right font is present and the difference is within the noise model).

Pinned sizes and raw values count as **open**, not fixed. Today's numbers will go down before they go up; that's the point.

**New checks:**
- **Stretch test.** Each component is also rendered with a long label, a short one, one long unbroken word, and a narrower and a wider container. A layer that Figma sizes by its content must grow; a layer that fills must fill; nothing may overflow unless Figma says to truncate.
- **Token check.** Each CSS value is compared with the variable Figma binds. A raw value where Figma has a variable is a finding.
- **Fonts first.** Before measuring anything, the app finds every font the design uses: installed on the machine, from Google Fonts, or from Fontsource and npm (for example `@ibm/plex`). It then bundles them with the Storybook. If a font is missing, the app asks for the file, and doesn't count text differences until it has it.
- **What the layer check doesn't see yet:** icon shapes (compare SVG paths), text baseline and line height, clipping and overflow, opacity and blend modes, rotation. Once these are measured, the pixel comparison becomes a smoke alarm: every pixel difference must trace back to a layer finding or a known renderer cause.

### 2.2 Scripts first: fix the generator, not the output

Largest first:

1. **Layout compiler (about 2,000 findings).** Map Figma's auto layout onto CSS one to one:
   - hug, fill or fixed, per axis;
   - min and max sizes, wrap, space-between;
   - absolute children with constraints;
   - text sizing modes (auto width, auto height, truncate);
   - strokes included in the layout;
   - fractional fills (333.33px).

   **Started 13 Dec 2026:** the generator now always writes the counter-axis alignment (Figma leaves out its default, CSS stretches) and gives nested components Figma's fixed sizes. Open layout differences: Design System AI 204 → 120, Blade 2,715 → 1,313, Carbon 1,745 → 1,739. Then a text that hugs its content is as wide as Figma's box (its width without the letter spacing after its last letter, rounded up to the whole pixel), and overlaps follow the order Figma draws in: Design System AI 120 → 74, Blade 1,313 → 652, Carbon 1,739 → 1,668. No layout difference under 1.5px is left in Design System AI or Carbon, and 2 in Blade.

   **Fill, hug and limits, 13 Dec 2026:**
   - Every layer in auto layout gets Figma's min and max size, not only a frame: a nested component, a text, an icon.
   - A component that fills takes the width it is given.
   - A frame that hugs, whose children the variant all hides, keeps Figma's size.
   - Space-between leaves the spacing value out, as Figma does.

   The layer check now also measures layers of the component's own inside a Figma shape: Blade's icons in a boolean "Union" were all "not rendered", 569 → 0.

   Open sizes (widths + heights): Design System AI 74 → 25, Blade 651 → 437, Carbon 1,611 → 1,272. Layers that fill: 49 → 0, 244 → 62 and 605 → 413. Value by value: 49, 783 and 357 closed; 0, 0 and 5 new (Carbon's 5 are older differences seen from another side). Next by size: an instance's changes to a nested component's own padding or spacing are not applied (about 400 Carbon findings: DataTable, multi-select dropdowns, read-only tags).

   **Nested components, hugging and tokens by mode, 14 Dec 2026:**
   - A nested component gets what its placement sets: its own padding and spacing; a switch or radio its size per variant; a setting two props decide (a table inside a table); a sibling set's own variant; for a layer only other states show, the variants that show it; for one the default variant lacks, the base state's.
   - A frame that hugs a child that fills it takes what the child holds (Carbon's button follows its text); only a text or shape that fills keeps Figma's size. In all 504 such layers of the four systems, Figma's size is exactly that.
   - A nested component Figma turns a quarter gets the turned box; a frame that hugs only what a property shows keeps its size while empty; negative spacing overlaps fully and no further.
   - The check measures a Figma shape without the stroke painted in its padding, and reads a length token of 0.

   Open sizes, from the start of this work: Design System AI 25 → 9, Blade 437 → 216, Carbon 1,272 → 507, Ant Design 125 → 58 (Blade's 25 and Ant's 52 of these are now "not measured here", SF Pro). All open: 62 → 46, 2,210 → 1,813, 1,975 → 661, 901 → 293. Value by value, sizes closed: 16, 221, 786 and 79; new: 0, 0, 21 and 12, all older differences that larger ones hid. What is left is mostly not the generator's: SF Pro inside nested components (Ant's tour buttons), Blade's TASA Orbiter Display amounts (37) and the copy icon missing from its export (48), slot placeholders (about 50), and pictures waiting for a decision.

   Build in the 14 strategies the fixer proved, except "freeze a hug size". Instead of freezing, fix whatever made the hug size come out wrong: the font, the padding, the gap or the line height.
2. **Fonts.** 447 findings directly, plus most of the wrong hug widths.

   **Inter done 13 Dec 2026:** Figma draws Inter 3.19 and the Storybook loaded Inter 4, which draws some letters narrower. A design system from Figma now loads Inter 3.19 (`@fontsource/inter` 4.5.15); a website keeps the Inter 4 it loads. Exact text widths: Design System AI 95% → 99%, Blade 72% → 97%, Carbon 99.6% (IBM Plex Sans has no such difference). Next: Blade's TASA Orbiter Display (display amounts 2–3px short, 37 findings) and SF Pro Text, which the browser does not have (280 Blade findings).
3. **Colours and effects as tokens, per mode** (about 440 findings).

   **Done 14 Dec 2026:** a colour drawn in another mode of its variable gets that mode's token (Carbon's tags: "Color palette 2" → `--Tag-Purple-tag-background`), saved fixes restate a colour as its token, and a 0 Figma takes from a variable is written as the token. "Fixed value where Figma uses a token": Carbon 459 → 42, Ant Design 72 → 0. Carbon's 42 are not the generator's: 29 fills Figma binds to "Transparent" where the saved fix restates white, 5 margins whose token is 0 only in another mode, 8 table paddings that are no token's value.
4. **Measure what isn't measured yet** (the 500 pixel-only findings).

**Target:** Carbon's 2,486 patches fall to near zero, and what's open is mostly the design's own issues plus a few real edge cases.

### 2.3 Then Claude, by default

**Every build, per component:**
1. Generate (scripts plus rules).
2. Measure.
3. The scripted fixer tries its learned strategies.
4. **Claude fixes what's left.**
5. Measure again. A fix is kept only if it's confirmed and breaks nothing else.
6. Whatever is still left goes to a person, with its cause.

**How it runs:**
- **Key.** It uses the project's Anthropic key, which the app already keeps in the project's `.env` (never committed). The `fix-finding` skill runs without anyone writing a prompt.
- **Budget.**
  - Per project: $5 by default, and you can change it. Per component: $0.50.
  - It asks before going past either cap, and shows an estimate before the first run.
  - Today a first full Carbon run would cost roughly $30–45. Once the generator work (2.2) is done, much less.
- **Models.** Sonnet 5.5 first; Opus 5.5 only for findings Sonnet failed on twice.
- **Cache.** The same evidence never makes a second call. A component goes back to Claude only when Figma or its rules change, so a project pays once and then cents.
- **Guardrails** (written into the skill and enforced by ds-sync):
  - Claude returns JSON and never edits files.
  - Fixes must use tokens, may not pin a layer that is sized by its content, and may only touch allowed properties.
  - Every fix says in one line why the generator was wrong.

  ds-sync applies each fix, measures, and keeps it or drops it.
- **What a kept fix becomes.** A saved decision (reviewable, undoable) and a learning example (section 4).
- **The template's judgement work.** Claude also chooses prop names developers expect, descriptions, use-case story names and usage guidance. The existing skills (`interpret-component`, `write-usage`) fill the template's slots (section 3).

**Later, optional:** move from the `claude` command to the Claude Agent SDK, which loads the same skill files. Then the app needs only the key, not Claude Code installed.

---

## 3. Storybook: one standard

### 3.1 The sidebar, for every system

```
Guides
  Introduction        what this design system is; links to Figma, the code and the package; component status
  Installation        install, fonts, the styles and tokens to import
  How to use          the provider or theme, a first screen, Figma names → code names (components and tokens)
  Theming             modes (light, dark, brands), switching, CSS variables for any stack
  For AI agents       MCP, AGENTS.md
  Changelog           what each sync changed
Foundations
  Colors · Typography · Spacing · Radius · Elevation · Motion · Icons · Breakpoints   (only those the system has)
Components            flat, A–Z, one entry per public component
Patterns              compositions from the system's own example frames (forms, lists, settings), when Figma has them
```

- **Internal parts** are hidden: Figma names starting with `_` or `.`, and components used only inside others. Parts of a family sit under the family (Accordion › AccordionItem).
- **The quality report** moves out of Storybook into the app. In its place, a "Component status" table in Guides gives each component's status and match % in one row.

### 3.2 The component page

Sections always come in this order. An empty section is left out; no section ever appears twice.

1. **Name and one-line description**, with badges: status, View in Figma, version added.
2. **Import:** one line.
3. **Playground:** one live example with controls and Show code.
4. **Properties:** name, type, default and description, grouped as Appearance, Content, State and Events.
5. **Examples:** stories named as use cases ("With an icon", "Loading", "Full width", "As a link", "In a form"), each with its code.
6. **Usage:** When to use, When not to use, Do / Don't. Merged from Figma's docs and Claude's guidance, with duplicates removed and no source tags (the source stays visible in the app).
7. **Accessibility:** a keyboard table, roles, and contrast notes.
8. **All variants:** the full Figma matrix, folded, at the end, for visual QA.
9. **Related components.**

### 3.3 Making it hold

- **The template is a versioned spec.** It builds on `docspec`, which already exists. The generator only fills the template's slots.
- **The docs check (`src/docs/lint.ts`) enforces it.** Every required section is present and none appears twice. Story names aren't Figma property names, pages have no tool wording, descriptions are filled in, and the sidebar has no internal parts. "Docs ready" becomes one of the gates.
- **Branding.** Storybook's own frame takes the system's logo, name, brand colour and font.
- **Blade, Polaris and Primer** are references for structure only; nothing is copied from them.

---

## 4. The learning engine

### 4.1 What it learns from

| Signal | Today | New |
| --- | --- | --- |
| Fix outcomes: kept, no change, or broke something | ✅ the fixer's policy | Also feeds promotion (4.3) |
| Your reviews of Claude's names, docs and fixes | ✅ lessons | Same |
| Figma change reviews in the plugin | ✅ triage | Same |
| **Hand edits to generated code, stories or docs** | ❌ overwritten by the next build | **Captured as rules** |

### 4.2 Hand edits

1. Each build records what it wrote: a hash of each file, in the manifest.
2. On the next build, before generating, ds-sync compares the files with what it wrote last time. Any difference is a hand edit.
3. It reads the edit by its structure (CSS, TypeScript, MDX), not as text. For example:
   - "Button › label: letter-spacing 0 → 0.16px"
   - "Button: prop `kind` renamed to `variant`"
   - "Story added: In a form"
   - "Usage text changed"
4. It saves the edit as a rule for this project in `ds-sync.decisions.json`, next to Claude's kept fixes and your reviews, so everything learned lives in one place.
5. It generates with the rules, so the edit survives.
6. It measures as always. If the edit moves the code away from Figma, the app asks which is right: is Figma out of date (tell the designer), or is the edit wrong?
7. The app lists everything under "Learned from your edits", and each one can be undone.

### 4.3 Promotion: from one fix to every component

| Level | When | Effect |
| --- | --- | --- |
| Component rule | One edit or one fix | This component, this layer |
| Project rule | The same kind of change (the same signature the fixer already uses) on 3 or more components | Proposed once, for example "In this system, nested components that hug never shrink". Once accepted, it applies to every component, including future ones |
| Engine rule | Kept 90% of the time or more over 10 or more tries (today's `promote.md` threshold), or the same project rule found in several projects | Proposed for the next ds-sync release. Added only if Design System AI, Blade and Carbon don't get worse with it |

Rules are data, not code: *when* (a layer's signature) *then* (a CSS or API change). That makes moving a rule up a level a reviewed one-line change. A rule that stops helping (because Figma changed) retires itself.

### 4.4 What stays private

Learning is per project by default, and nothing leaves the machine. Sharing across projects is opt-in, and sends only counts, with no names or values (as `ds-sync brain share` already does).

---

## 5. Order of work

| Phase | What | Done when |
| --- | --- | --- |
| 1. Honest score | The new definition; pins and raw values count as open; stretch test; token check; fonts first | Design System AI, Blade and Carbon each have a baseline under the new rules |
| 2. Generator | Layout compiler, the 14 proven strategies, tokens per mode, rules as data, the new measures (icons, baseline, clipping) | Carbon's patches near zero; the open list is mostly the design's own issues |
| 3. Claude by default | Capped default run, model escalation, cache, the stricter skill, review of what's left in the app | Every component is at 100% or has a named cause |
| 4. Storybook standard | Sidebar, page layout, use-case stories, guides, branding, the docs gate | Three systems regenerated; a developer can install the system and use a component from the guides alone |
| 5. Learning engine | Hand-edit capture, rules, promotion, the app's list | A hand edit survives regeneration, and a repeated one becomes a project rule |
| 6. Ready to ship | Package build (ESM, types, CSS, tokens), an install test in a fresh app, versioning, changelog | `npm install` in a new app works exactly as the Installation guide says |

- **Phase 1 comes first:** 100% can't be claimed, or even aimed at, without an honest score.
- **Phase 4 can run alongside phases 2–3:** it touches the docs and story templates, while 2–3 touch the CSS and the check.

**Progress, 13 Dec 2026:**
- **Phase 6: done, for both targets.**
  - `npm run build` writes the package: one ES module, types, `styles.css`, `fonts.css`, tokens.
  - Each sync that changes the API, the tokens or the design bumps the version by semver and adds to `CHANGELOG.md` and the Changelog guide.
  - Design System AI's packed `.tgz` installed and drew in fresh apps: React 19, React 18, and plain Web Components with no framework.
- **Phase 4: done, except two items that need Claude or a design file to show them.**
  - **Done:**
    - the seven Guides (Introduction, Installation, How to use, Theming, For AI agents, Changelog, Component status in place of the Quality report);
    - the sidebar order (Guides, Foundations, Components, Building blocks; families kept, pages that aren't families listed flat);
    - branding (name, brand colour, font);
    - the page order (Import, Playground, Properties, Examples, Usage, Accessibility), with no source tags and Figma's docs folded;
    - types and defaults on every property;
    - the docs check enforcing it.
  - **Open:**
    - **Story names written by Claude for use cases.** Today's names are already in words ("With icons", "Disabled"); none of the three baselines uses Figma's syntax.
    - **Patterns**, from a system's example frames, when Figma has them.
- **Phase 5 (learning from hand edits): hand edits survive; promotion to rules is open.**
  - **Done (14 Dec 2026):**
    - each build records what it wrote under the generated folders (`.ds-sync/written.json` and a base copy in the target);
    - a file changed by hand is kept when the design did not change it, merged with the design's change when they touch different lines (`git merge-file`), and kept when both changed the same lines, with the design's version set aside in `.ds-sync/incoming/` until the developer merges it;
    - files a person adds are never deleted, nor edited files whose component left the design;
    - each edit is read by its structure where it can be ("Alert › .root .contentContainer: gap 2px → 13px", "Story added: InAForm"), in `GENERATION-REPORT.md`, `.ds-sync/hand-edits.json` and the app (Changes › Your edits to the code; Home when a file needs merging);
    - the package's `"private"` and publishing fields (license, repository, publishConfig…) are kept across syncs;
    - the generated headers say edits are kept, and How to use says how it works.
  - **Open:** turning an edit into a rule (4.2 steps 4–5: saved in `ds-sync.decisions.json` and applied by the generator), asking whether Figma or the edit is right when the edit moves the code away from the design (step 6: today the check simply reports the difference), and promotion (4.3).

---

## 6. Phase 1: done (13 Dec 2026)

What changed in the engine:

| Rule | How it is measured | Where |
| --- | --- | --- |
| A pinned size is open, not fixed | "Freeze a hug size" is no longer offered; automatic pins are not applied; an AI fix that writes px on a layer that hugs or fills is dropped; a pin a person accepted counts as open ("matches only because a fix pins…") | `pinsSize` in `decisions.ts`, `arms.ts`, `ai.ts`, `findings.ts` |
| Values follow their tokens | In the browser, every token takes another value at once; a value Figma binds to a variable must change with them | `compareTokens`, the probe in `style.ts`; `bound` and `tokens` in the manifest |
| Layers hold longer text | In the browser, every text becomes three times as long; each layer Figma sizes by its content must still hold it, up to the first that does not hug. The story's cell gives the component room on the axes it hugs. Not reported: a layer squeezed by a fixed or fill layer that is already full, a layer at Figma's own maximum size, a text Figma gives a width or truncates, and the ink large type already draws past its lines | `stretchVariant`, the longer-text pass in `style.ts`; `max` in the manifest |
| Fonts first | A difference a missing font can cause is "not measured yet" (class `setup`) and open; for a system font no Storybook may ship (Apple's SF Pro, Microsoft's Segoe UI) it is "not measured here" (status `unmeasured`): neither matching nor open, out of Checked, its font named, until a check runs where the font is installed. A variant whose layers the generated code gets wrong is never put down to the font. Every family the variants name is loaded before measuring (a browser downloads a font only for text it draws, so hidden text read as missing). A font loaded as its variable build ("IBM Plex Sans Variable", "Inter Variable") counts as loaded and as the same family | `browser.ts`, `style.ts`, `compare.ts`, `findings.ts` |

Checked with a negative control in the browser: a chip that hugs and follows its tokens passes both checks; a chip pinned at 40px with a fixed colour is reported for the colour and for staying 64px while its label sticks out by 27px; a chip in a story cell narrower than its text (Blade's Button) passes, because the cell lets go.

### Baselines under the new rules

All three regenerated and checked with the same engine (13 Dec 2026), in scratch copies, without the fixer. Saved fixes in each decisions file are applied as before, except automatic pins.

| | Design System AI | Blade | Carbon |
| --- | --- | --- | --- |
| Components checked (variants); saved fixes | 41 (622); none | 131 (4,001); none | 218 (4,387); 709 (346 automatic pins, no longer applied) |
| Structure (layers rendered) | 2,752 of 2,956 | 27,110 of 29,310 (570 open) | 24,545 of 26,286 (18 fixed, 47 open) |
| Layout (sizes and positions) | 9,217 of 9,421 (204 open) | 76,494 of 79,209 (2,715 open) | 78,030 of 79,775 (711 fixed, 1,745 open) |
| Style (values) | 15,345 of 15,345 | 139,327 of 139,338 (11 open) | 123,194 of 123,194 |
| **Tokens** (new) | 3,751 of 3,751 | not measurable: the export binds no variables (0 bound, 90 raw) | 12,075 of 12,534 (**459 open**) |
| **Flexibility** (new) | 892 of 892 | 8,315 of 8,319 (**4 open**) | 6,529 of 6,640 (**111 open**) |
| Pixels | 736 of 828 (55 explained, 37 open) | 2,246 of 4,001 (1,755 open) | not in this run: the copy has no saved visual report |
| **Your setup** (fonts) | none | 291: SF Pro Text (Apple's, not on npm) | none: IBM Plex now counts as loaded (was 447 "explained") |
| Open in all | 241 (223 for the generator, 18 to decide) | 5,055 (4,058 generator, 706 to decide, 291 setup) | 2,404 (all for the generator) |

**What the new rules show:**
- **Carbon's fixes were hiding a lot.** Without the 346 automatic pins, "fixed" falls from 2,486 to 729, and what the pins covered is open again (1,293 widths and 374 heights open). That is the generator's hug sizing (phase 2), not something to patch per variant.
- **Raw colours.** Carbon's 459 token findings are nearly all saved fixes that restate a colour as a hex value (145 fix rules in Tag Operational, Tag Close Button, Tag Read Only and Password Input), plus DataTable paddings written as 15px where Figma binds a spacing token. A fix must write the token (phase 2: fixes write `var(--…)`).
- **Layers that don't grow** are rare once measured fairly: Carbon's inline Link (108: Figma overlaps its two texts with −1,000,000px spacing, which the generated CSS turns into a negative margin that collapses the link to 0px), Carbon's AI label (3), Blade's status bar (4: the left side is pinned at 78 × 16 with overflow hidden, where Figma hugs).
- **Blade's tokens can't be checked** until its export carries its variables, and its iOS status bar text needs SF Pro Text loaded to be measured.

**False findings found and fixed while baselining** (each would have counted against the generator):
- 546 (Design System AI) and 3,000 (Blade) font-family differences that were only "Inter Variable" against Figma's "Inter".
- 16 Blade findings in 4 components (Heading, Display, Code, Pagination) blamed a missing font: their Inter text was all hidden, so the browser never downloaded it.
- "Layers that don't grow" that were not: 1,567 in Blade and 16 in Design System AI squeezed by the story cell or a full fixed container; 12 in Blade that were large type's normal overhang; 13 in Carbon (12 tooltips at Figma's own maximum width, 1 badge).

**Not run here:** the full visual comparison for Carbon (needs Figma renders, so the real token), and anything with AI.

