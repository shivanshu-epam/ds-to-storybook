# Hard test: what works, how well, what breaks (8 Dec 2026)

> **What this is:** the round-2 features measured on two real design systems: Ant Design (Figma community file, 92 components with something to measure) and Carbon v11 (IBM's community file, about 300 components, 4,387 variants).
> **Where:** scratch copies only; the repository's Storybooks were not touched. One machine: Apple M1 Pro, 16 GB, Node 24, ds-sync 0.4.0.
> **What was not possible here:**
> - the AI run (the Claude Code login on this machine had expired);
> - a real Drupal 11 (no PHP or Homebrew on the machine);
> - a real two-file Figma project (needs two files from you).
>
> Section 10 says what each needs.

## Summary

| Area | Works | How well (measured) | What breaks | Next |
| --- | --- | --- | --- | --- |
| Generator gaps (repeated instances, negative spacing, sizes on copies) | Yes | Ant: structure 84 → **0** open, style 4 → **0**, layout 123 → 72 | Ant's last 72: 61 are Steps items, whose widths no strategy changed (the markup decides them) | Fix Steps in the generator (§2) |
| Check & fix on Carbon | Yes | 1,807 open → **550** (structure 47, layout 503, style **0**); 2,000 findings fixed with Figma's own values | Tag (110), Link (54), Modal's footer (36): generator and check gaps | §2, §10 |
| Strokes and shadows in the check | Yes | Every layer's strokes and shadows are now compared. On Carbon, **6** real stroke differences found (Tag read-only), and the brain fixed all 6 | 160 more were false: Figma strokes that are fully transparent | Fixed: a transparent stroke counts as none |
| The brain, within a project | Yes | Ant pass 2: **19** attempts instead of 32, **0** wasted instead of 13, **161 s** instead of 391 s, same accuracy. Carbon pass 2: 372 instead of 580, **5** wasted instead of 204 | Carbon pass 2 ended 13 findings worse. Pass 3 (wins remembered) wasted **0** of 369 attempts; 7 Modal findings stay open because Modal measures differently from run to run | §3 |
| The brain, across projects (shipped prior) | Partly | Carbon's prior saved Ant **1** wasted attempt of 13 | Ant's failures are kinds Carbon never saw | More projects in the prior (§4) |
| AI tier | Not run | $0 spent | Claude Code login expired on this machine | You log in again; one Carbon run under $2 (§5) |
| Story tests per Figma mode | Yes | Carbon: **918** component runs instead of 5,014; **1,062 s**, 3.0 GB, report written, instead of out of memory after 37 min. 5,998 tests: 5,299 pass, 699 fail | Vitest's own JSON report could not be written (too large); 641 axe and 58 interaction failures | Fixed: a compact report (§6). Failures: §6 |
| Visual (pixels) | Yes on Ant | Ant: 719 of 1,957 variants match, 1,032 differ only in rendering, **205 open** (226 before) | Carbon's export has no renders, and the check said "4,387 differ" | Fixed: it now stops and says why (§7) |
| Drupal | Stand-in only | Theme and showcase for **130** Carbon components, **1,140** states. Parity on 28 components: **233** of 283 states the same, 38 close, **none differ**; 12 (Modal) not compared | Overlays (Modal), and no real Drupal yet | Real Drupal 11 once PHP is installed (§8) |
| Several Figma files | Tests only | Merge, precedence conflicts, duplicates, a library instance found by key: all pass in tests | Not run on two real files | Two files from you (§9) |
| Agent-ready | Yes | `component`, `components`, `tokens`, `agents init`; WC `custom-elements.json`; accuracy per component in `contract.json` | — | — |
| Profile and app | Yes | Settings round-trip; `by` on fixes, accepts and reverts; Brain card | The Brain card's tables overflowed the card | Fixed (scrolls) |

## 1. How it was run

Each system ran in a scratch copy, from the same decisions file each time (the state before any fix), so the passes can be compared:

```bash
ds-sync check --fix --rounds 3      # measure, fix, regenerate, measure again; the brain chooses the fixes
cd storybook && npm run test:report # story tests in every Figma mode → test-results.json
ds-sync visual --url http://localhost:6031
ds-sync quality --tests storybook/test-results.json
```

Pass 1 starts with an empty memory (`.ds-sync/brain/` removed); pass 2 starts from pass 1's memory. The engine was the same for both passes, and so was the Figma export.

## 2. Accuracy, before and after this round

"Open" means the check found a difference that is neither fixed nor explained. The **before** column is the engine at the start of this round, after its own fix loop.

**Ant Design** (Figma export `export-f08a1f48602a64de`):

| Dimension | Checked | Open before | Open now | Fixed now | Explained now |
| --- | --- | --- | --- | --- | --- |
| Structure (every layer rendered, shown or hidden as in Figma) | 6,948 layers | 84 | **0** | 0 | 0 |
| Layout (sizes and positions) | 16,433 | 123 | **72** | 71 | 155 |
| Style (spacing, radius, opacity, fills, text, strokes, shadows) | 34,163 values | 4 | **0** | 0 | 0 |
| Pixels (each variant against Figma's render) | 1,957 variants | 226 | **205** | 0 | 1,032 (+1 accepted) |
| Behaviour (story tests) | 806 → 887 ¹ | 0 | 0 | — | — |
| Accessibility (axe, every mode) | 806 → 887 ¹ | 2 | 6 | — | 336 |
| **All** | | **439** | **283** | | |

¹ The story tests and the visual check were run again at the end of this round, after the generator fixes. The generated stories now hold 887 tests (806 before), because repeated instances are kept as their own layers.

What is left on Ant:
- **Layout (72):**
  - 61 are in the Steps items. Each strategy (stretch, grow, pin) was tried and changed nothing: the markup decides these widths, so the fix belongs in the generator.
  - The rest are the Skeleton paragraph (4), Breadcrumb (3) and Steps itself (5).
- **Layout explained (155):** Figma sets the text in SF Pro Text, which the browser does not have. Text in a fallback font has other widths, so these are explained rather than verified.
- **Pixels (205, was 226):**
  - **172 need a person:** the layers match Figma, so the difference is in what the layer check does not measure (icons, images). Button 73, Tour 24 and FloatButton 19 are most of them.
  - **33 are the generator's:** Image with a fixed ratio has 29. The menus went from 12 to 0, and Pagination from 4 to 1.
- **Accessibility (6, was 2):** all are colour contrast in Menu's dark theme (`#6c7883` on `#001529`, 4.08:1).
  - That colour is not one of Figma's, so the account counts it as the generator's.
  - More Menu stories are tested now, so more of them show.
  - The other 336 contrast failures are Figma's own colours, explained per mode.
- **Story tests:** all 261 failures are axe colour contrast; no interaction test fails.

**Carbon** (Figma export `export-18612c60da137044`):

| Dimension | Checked before → now | Open before | Open after pass 1 | Open after pass 2 | Open after pass 3 |
| --- | --- | --- | --- | --- | --- |
| Structure | 26,181 → 26,286 layers | 178 | 47 | 47 | **47** |
| Layout | 78,776 → 84,264 | 1,506 | 496 | 503 | **503** |
| Style | 120,879 → 123,192 values | 123 | 160 | 166 | **0** |
| **All three** | | **1,807** | **703** | **716** | **550** |

- More is checked now: repeated instances are kept as separate layers (they were collapsed before), and strokes and shadows are measured.
- In passes 1 and 2, style's open count went up (160, then 166) because Figma strokes that are fully transparent counted as differences. Carbon's fields carry one as a placeholder.
  - With that fixed, pass 3 starts from 1,717 findings instead of 1,877.
  - Only 6 strokes really differ (Tag read-only), and the brain fixed all 6.
  - Style is now at **0 open**.
- **Fixed:** in pass 1, 1,945 layout values, 43 style values and 19 structure findings; in pass 3, 1,938, 43 and 19. All use Figma's own values.
- **Where the 550 are:**
  - **Tag (110):** its focus border, spacer and skeleton layers sit 6 px left of where Figma puts them. All three are layers that Figma positions freely.
  - **Link (54):** the inline link's text is measured about a million pixels to the left (an off-screen technique), one cause for 50 findings.
  - **Modal's footer (36):** buttons that should fill the row hug their text.
  - **Mosaic grid (30):** fill widths are 3.5 px short.
  - **Structured list:** 24.
  - Widths and x positions are most of it (254 and 175); 47 are structure (26 layers missing, 21 shown or hidden differently).

## 3. The brain learns: the same project, run again

| Run | Attempts | Kept | Wasted (removed again) | Open at the end | Check time |
| --- | --- | --- | --- | --- | --- |
| Ant, pass 1 (empty memory) | 32 | 19 | 13 | 72 | 391 s |
| Ant, pass 2 (pass 1's memory) | **19** | 19 | **0** | 72 | **161 s** |
| Carbon, pass 1 (empty memory) | 580 | 376 | 204 | 703 | 1,379 s |
| Carbon, pass 2 (pass 1's memory) | **372** | 367 | **5** | 716 | 1,134 s |
| Carbon, pass 3 (pass 2's memory, wins remembered) | **369** | 369 | **0** | 550 ¹ | **968 s** |

¹ Pass 3 starts from 160 fewer findings than passes 1 and 2, because a fully transparent stroke no longer counts as a difference. Compare its waste and time, not its open count.

What made the difference:
- **The strategies' record per kind of finding.** Pass 1 on Ant tried `stretch` 7 times and kept none; pass 2 did not try it.
- **Memory of each finding.** An attempt that failed on the same findings, with the same engine and the same Figma version, is not repeated. Carbon pass 2 skipped 683 such attempts; Ant pass 2 skipped 66.

What went wrong, and the fix:
- Carbon pass 2 ended with **13 more findings open** than pass 1 (716 against 703).
  - **5** were Modal height fixes that pass 1 kept and pass 2 judged regressions. Modal's overlay measures slightly differently from run to run.
  - **The other 8** were fixes pass 1 kept with a strategy whose record for that kind was poor overall. The bandit did not choose that strategy again.
- So the brain now also **remembers wins**: the strategy that closed the same findings before is tried first, whatever the kind's record says.
- **Pass 3** tried 369 fixes, kept all 369 and wasted none, in 968 s.
- It did not win back the 7 layout findings pass 2 lost, and all 7 are Modal:
  - Pass 2 recorded Modal's 5 height fixes as regressions, and exact memory does not repeat a recorded failure.
  - The other 2 Modal fixes depend on those 5.
  - The cause is Modal's measurement, not the brain (§10, row 3). Once overlays are measured after they settle, those findings get a fresh try with the next engine version.
- **A fix can break a component that nests it.**
  - In round 2 of passes 2 and 3, width fixes to Select closed 20 findings and changed 8 values in Pagination's table bar, which nests Select.
  - The judge blames a regression only on fixes in the same component, so it kept the Select fixes. It reports the 8 as "values that matched before now differ", and round 3 closed 4 of them.
  - Blame should follow nesting (§10, row 12).

Over the run, the bandit concentrates on what works. On Carbon, `pin` (a layer that hugs its content gets Figma's size where it differs) was kept 340 times out of 365, and `grow` 29 of 61. `exact` was kept once in 16 tries, and `important` never in 42. `brain status` lists these, and `promote.md` names the kinds where one strategy wins reliably: those are what to build into the generator next.

## 4. Learning across projects: the shipped prior

A new project starts from counts that ship with the engine (`engine/brain/prior.json`), at 0.3 of their weight.

| Ant run | Prior | Attempts | Wasted | Open at the end |
| --- | --- | --- | --- | --- |
| a1 | none | 32 | 13 | 72 |
| a3 | Carbon's counts, as first built | 32 | 13 | 72 |
| a4 | Carbon's counts, with the new rule | 31 | **12** | 72 |

- **As first built, the prior changed nothing.** At 0.3 of its weight, it never outweighed the exploration bonus of an untried strategy.
- **The new rule:** the prior alone rules a strategy out when its own counts show 20 tries or more and under 5% kept, unless this project has seen it work. With it, Ant avoided one `stretch` that Carbon had shown fails for that kind.
- **Why not more:** Ant's other 12 failures are kinds of finding Carbon does not have. The prior gets better with every project it is built from. The prior shipped in this round is built from both systems, Ant and Carbon.

## 5. The AI tier: not run

- `check --fix --ai` calls Claude Code (`claude -p`) once per component, for what the strategies could not close.
- On this machine the call failed with "OAuth session expired and could not be refreshed". Nothing was spent.
- The code path is tested with a scripted runner: budgets, the answer's schema, fixes kept only when measured, and "this is the design" going to a person.
- **To run it** (Carbon only, under $2, as agreed): log in again (`claude`, then `/login`), then:

```bash
ds-sync check --fix --ai --budget-total 1.8 --budget 0.25 --model sonnet
```

## 6. Story tests on Carbon

| Run | Story runs | Time | Memory | Result |
| --- | --- | --- | --- | --- |
| Every Figma mode, every component (before) | 5,014 | 2,241 s | out of memory | crashed |
| A mode runs only the components its tokens change | 918 | 935 s | 3.1 GB | ran; Vitest's JSON report failed ("Invalid string length") |
| The same, with the compact report (`npm run test:report`) | 918 | **1,062 s** | **3.0 GB** | ran; report written (5 MB): 5,998 tests, 5,299 pass, 699 fail |

- Vitest builds its JSON report as one string. With Carbon's failure messages, which include rendered DOM, that string is longer than Node allows.
- Generated projects now carry `.storybook/test-report.ts`. It writes the same JSON shape module by module, and caps each failure message at 8,000 characters.
- `npm run test:report` uses it, and so do the app, the GitHub workflow and the demo script.
- **What fails (699):**
  - **axe, 641 stories:** colour contrast in 501, aria-command-name 72, label-content-name-mismatch 54, and 55 across five other rules. A story can break more than one rule.
    - The contrast failures use Figma's own colours, for example Carbon's placeholder grey `#a8a8a8` on `#f4f4f4`.
    - Most are in the filterable multiselects (245), Slider (43) and the fluid fields.
  - **Interaction tests, 58:** the filterable multiselects' `onOpenChange` 38, Dropdown's `aria-expanded` 12, TextInput's value 4, and "role textbox" 4. These are generator gaps.

## 7. Pixels

- **Ant**, run again at the end of this round: 1,957 variants, 259 s.
  - 719 match, and 1,032 differ only in rendering (anti-aliasing, a pixel of offset, a missing font). 1 is accepted, and **205 are open**, down from 226.
  - The generator's share fell from 56 to 33. The menus (12) are fixed, because repeated items are now kept in Figma's order. Image with a fixed ratio (29) is what remains.
  - The other 172 need a person: their layers match Figma, so the difference is in icons or images, which the layer check does not measure.
- **Carbon:** not measured.
  - Carbon's plugin export was made with "Include variant renders" off. It has 6,757 SVG renders and no PNGs.
  - The visual check used to report that as "4,387 variants differ". It now stops and says the export has no renders, so the Pixels row shows "not run" instead of false differences.
  - To measure Carbon's pixels: export again with renders on, or set `FIGMA_TOKEN`.

## 8. Drupal: a stand-in, not Drupal yet

- **Real Drupal 11 needs PHP.** This machine has no PHP, Homebrew or Docker.
- **What ran:** a small stand-in server, built to the generated Twig templates (`scratchpad/drupal-standin/serve.mjs`). It writes the same markup, with the theme's `dist/` files.
  - The parity check (`ds-sync drupal check`) is unchanged; only the site is a stand-in.
  - What the stand-in **cannot** show: that Drupal accepts the `component.yml` files, renders the Twig, attaches the library, and applies the Figma modes through `data-*` attributes.
- **Output:** for Carbon, 130 components and 1,140 showcase states. The library (`dist/components.js`) is 2.8 MB (279 KB gzipped). `styles.css` is 724 KB, because the fonts are inlined.

| Parity run | Components | States the same | Close (≤10%) | Differ | Not compared |
| --- | --- | --- | --- | --- | --- |
| First 6 components | 6 | 70 of 80 | 10 | 0 | 0 |
| 28 components, before the fixes below | 28 | 197 of 283 | 43 | 31 | 12 |
| 28 components, after | 28 | **233 of 283** | 38 | **0** | 12 |

Found by parity, and fixed:
- **A generator bug in the Web Components stories.**
  - Optional props were bound as `attr=${args.x}`. Lit writes `undefined` as an *empty* attribute, which replaced the component's own default with `''`.
  - Example: Carbon's Select passes its size to the nested field. The empty attribute dropped the size, and the field collapsed to 18 px instead of 48 px.
  - The stories now bind optional props as `${args.x ?? nothing}`. Drupal had been right all along.
  - Select alone went from 6 of 29 states the same to 28 of 29.
- **Overlays painted over neighbouring states.** On the showcase page, a toggletip's body reaches over the state next to it. Parity now hides every other state while it captures one. Toggletip went from 3 of 15 states the same to 15 of 15.
- **A pixel of offset counted as a difference.** Tooltip's icon sits one device pixel lower in the showcase's inline box, which on a 16 px icon is 11% of the pixels. Parity now grades a difference that is only offset or anti-aliasing as close, as the visual check does. That covers Tooltip's 17 states.
- **Accessibility, found on the plain page.** axe reports violations on 5 component pages:
  - Text input: contrast, and a label given only as a title;
  - Search and Text area: contrast;
  - Radio button: its label and its accessible name differ;
  - Tabs: a tab list without tabs, and tabs without names.

  They come from the generated elements: the stand-in page adds only a wrapper around each one.

Still open:
- **Modal (12 states):** the Storybook story keeps the dialog closed behind a button, so there is nothing to compare. The fix: dialogs get a showcase state and a story that render the dialog open in place.
- **Inline Select:** it fills its container: 1,248 px in Storybook's root, 87 px in the showcase's inline box. The pixels match where both exist.

## 9. Several Figma files, agent-ready, profile

- **Several Figma files** (ADR-020).
  - Tested with fixtures: two files (foundations and components), a library instance resolved by component key, variables merged by precedence (a conflict is reported), and a component defined twice (an error, or the first kept).
  - Not run on two real files: that needs two files where one uses the other as a library (open question Q24).
- **Agent-ready.**
  - `ds-sync component <Name> --json` matches `contract.json`.
  - `custom-elements.json` is written for Web Components.
  - `ds-sync agents init` is idempotent.
  - `contract.json` and `AGENTS.md` carry each component's accuracy from the last check, so an agent knows which components match Figma.
- **Profile.** Name, role, AI budget defaults, check rounds and "share learning" (off by default) round-trip through the app. Fixes, accepts and reverts record who did them.

## 10. What breaks, ranked, and what to do next

| # | What | Effect | Next step | Who |
| --- | --- | --- | --- | --- |
| 1 | Fonts Figma uses that the browser lacks (SF Pro Text on Ant, IBM Plex Sans on Carbon) | Ant's 155 layout findings that can only be explained, not verified, and Carbon's text sizes | Bundle the font in the generated Storybook when its licence allows; otherwise map it, as a recorded decision | Engine |
| 2 | Carbon's Tag family and Link (164 of the 550 open) | Tag: layers Figma positions freely (focus border, skeleton) sit 6 px off. Link: the inline link's text is measured off-screen | Position free layers from the same edge as Figma, and measure the inline link's visible text, in the generator and the check | Engine |
| 3 | Overlays: Modal, and measuring overlay heights | Modal can't be compared in parity; its height measures differently from run to run (5 false regressions, which memory then keeps from being retried) | Open dialogs in place for parity; measure overlays after they settle | Engine |
| 4 | The AI tier is untested on a real project | Unknown value per dollar | Log in again, then one Carbon run under $2 | You, then me |
| 5 | Real Drupal 11 | Twig, `component.yml` validation and modes not proven in Drupal | Install Homebrew (`brew install php composer`); then the run takes about 20 minutes | You, then me |
| 6 | Two real Figma files | Multi-file proven only on fixtures | Choose two files (or let me create them in your drafts) | You |
| 7 | The prior is thin | One wasted attempt saved on Ant | Build it from more projects; customers may share counts (opt-in, `ds-sync brain share`) | Over time |
| 8 | `styles.css` inlines fonts (724 KB) | Heavy for a Drupal theme | Ship fonts as files next to the CSS | Engine |
| 9 | Carbon's pixels | Not measured | Export again with renders on | You |
| 10 | Ant's Steps items (61 open) | Widths no strategy can change | Fix Steps' item layout in the generator | Engine |
| 11 | Carbon's story tests: 58 interaction failures, 641 axe | Filterable multiselects, Dropdown and TextInput behave differently from the tests; contrast is Figma's | Fix the behaviour in the generator; accept contrast per mode with a reason, or report it to design | Engine, then you |
| 12 | Blame across nesting | A fix to a nested component (Select) can change the component that holds it (Pagination's table bar), and the fix is still kept | Blame a regression on fixes in the components it nests, too | Engine |

**The full suite:** 55 test files, **386 tests, all passing** (`cd engine && npx vitest run`, 7 s). This includes a new test that the shipped prior holds counts only. The engine and the app typecheck, and the app builds.
