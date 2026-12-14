# ds-sync app: UX review, user journeys and screen content

> A review of the app as it is on 12 Dec 2026, after the Wix redesign. Nothing here is implemented yet. It covers:
> - who uses the app and what they come to do;
> - the flaws still in it, each with the principle it breaks;
> - the journeys for a first-time and a returning user;
> - what each screen should show, what it should not, and which details matter;
> - a prioritised list of fixes.

---

## 1. Who uses the app, and what they come to do

| Person | Comes to… | How often | What they care about |
| --- | --- | --- | --- |
| **Design-system engineer** (owner) | Set up a project, build the Storybook, get it to match Figma, apply design changes | Daily or weekly | Is it built? Does it match? What's broken? What changed? |
| **Designer** | Send changes from Figma, see whether they landed, see how close code is to design | Weekly | "Did my change reach code?" and "Does code look like my design?" |
| **DS lead / reviewer** | Approve or reject changes, look at health across projects | Weekly | What's waiting on me? Is quality going up or down? |
| **App developer** (consumer) | Open the Storybook, connect a coding agent | Occasionally | Where is the Storybook? How do I use it in my app? |

**The jobs, in order of frequency** (this should drive layout and prominence):
1. Open the Storybook of a project (the most common returning-user action).
2. See what's waiting for me (changes to review, a failed run).
3. Bring the latest design in and rebuild (a refresh).
4. See how close code is to the design, and what to fix.
5. Set up a new project (once per project).
6. Connect agents, Drupal, the agent test (rare, advanced).

The app's layout today is roughly the reverse: setup and checks are the loudest, and opening the Storybook is buried under **More**.

---

## 2. Principles used for this review

1. **Visibility of system status:** one honest answer to "where does this stand?" (Nielsen #1).
2. **Match the user's words, not the engine's:** generate, gates, layer match and recount are engine words (Nielsen #2).
3. **One primary action per screen:** one obvious next step, never three copies of it.
4. **Progressive disclosure:** the summary first, the detail on demand, expert tools last.
5. **Recognition over recall:** don't make people remember a folder path, a port or which tab holds what.
6. **Consistency:** the same thing has the same name, colour and place everywhere.
7. **Error prevention and recovery:** confirm what is slow or costly, and say what failed and what to do next.
8. **Respect for time and money:** show how long a run takes and what it can cost *before* it starts.
9. **First-run vs returning:** teach once, then get out of the way.
10. **Accessibility (WCAG 2.2 AA):**
    - contrast of at least 4.5:1;
    - keyboard reach for every action;
    - names on every control;
    - status never told by colour alone;
    - text at least 12 px.
11. **Trust and safety:** keys, money and deleting are explicit, never surprising.

---

## 3. The flaws, cross-cutting

Severity: **S1** blocks or misleads, **S2** confuses or slows, **S3** polish.

### 3.1 Status and truth

| # | Flaw | Principle | Sev | Fix |
| --- | --- | --- | --- | --- |
| F1 | **"Ready" (green) sits next to "46% of layers match Figma, 3 of 5 checks have items".** The badge mixes *process state* (is it built?) with *quality* (is it good?), and green suggests "done, nothing to do". | 1, 6 | S1 | Split them. **State:** Not set up, Building…, Needs your review, Run failed, Up to date. **Quality:** one number with its own colour scale, e.g. "Match 46%". Never green for a state when quality is low. |
| F2 | **"Carbon Form screen" shows Ready, 42 components and Last run "Never"**, which is impossible to the user. It was probably built by the CLI or before job history existed. | 1 | S2 | Last run falls back to the build time from files ("Built 3 d ago, outside the app"). |
| F3 | **Meters use blue for one 100% and green for another 100%** (Coverage vs Story tests), and Coverage 100% gets an amber badge in Quality. Colour doesn't mean one thing. | 6, 10 | S2 | One scale for every check: green when passed, amber when there are open items (and say how many), red when failed, grey when not run. The bar colour and badge colour follow it. |
| F4 | **A website project shows "Plugin not paired"-style key cards ("Not set") on Settings** that read as errors, though they are optional. | 1, 7 | S3 | Show optional things as "Optional, not set" in neutral grey, or fold them under "Advanced". |

### 3.2 Too many doors, duplicate actions

| # | Flaw | Principle | Sev | Fix |
| --- | --- | --- | --- | --- |
| F5 | **New project Overview has the same action three times:** the header's *Connect a source*, Next step's *Connect* and the checklist's *Connect*. | 3 | S1 | When a Get started checklist is showing, it *is* the next step: hide the Next step card. The header shows no primary until the project is set up (or shows the same single action, and the body doesn't repeat it). |
| F6 | **The wizard asks for the source, then the project opens on Settings and asks "Connect a source" again** with the same three cards (when *I'll send it from the plugin later* was picked). | 3, 5 | S1 | After creation, land on **Overview** with the checklist's first step *in progress*: "Waiting for the export from the Figma plugin: pair it", with the pairing code right there. Never re-ask the source type. |
| F7 | **Screens in the sidebar is a second Projects list** ("Built from screens and websites" lists every project) and a second door to the same wizard. | 3, 6 | S2 | Remove **Screens** from the nav. Screen and website are *source types*; Projects can filter by source. The left nav becomes **Projects** (and later **Activity across projects**). |
| F8 | **Refreshing the source lives in project Settings** ("Read the website again", "Drop a newer export"), and the Changes tab sends you there with a banner. A frequent action is hidden in configuration. | 3, 4 | S1 | One header action per source type: **Get latest from Figma / Read the website again / Upload newer export**. It leads to Changes. Settings only *configures* the source. |
| F9 | **Run everything is everywhere but explained nowhere.** It takes ~20 min on a large DS, may run the AI fixer (money), and queues behind other projects. None of that is visible before you press it. | 7, 8 | S1 | The button says what it does and how long it took last time ("Rebuild & check, about 18 min"). The first time, and whenever AI is on, confirm with the budget. Show "Queued behind *X*" when another job runs. |
| F10 | **Opening the Storybook, the #1 returning action, is under More → Start Storybook**, and on Overview only as a small card. | 3, 4 | S1 | The header has **Open Storybook** (starts it if needed) as the primary action once the project is built and nothing waits for review. Run everything becomes secondary. |

### 3.3 Information overload and jargon

| # | Flaw | Principle | Sev | Fix |
| --- | --- | --- | --- | --- |
| F11 | **Quality repeats itself three times:** the Overview checks, then the Quality summary, then each fold's % badge. The Layer match fold holds an expert workspace (cause and dimension filters, variant cards, fixes in force, what the fixer learned). | 4 | S2 | Overview: one line per check. Quality: a list of **what to fix, ranked** (component · issue · action), with the checks as filters. Move "what the fixer learned" and fixes in force into a **Details** side panel or an *Advanced* tab. |
| F12 | **Engine words in menus:** Generate only, Recount quality, Story tests, Visual check, Layer match, Usage docs, Building blocks, Fix rounds, Drift. | 2 | S2 | Use task words. Generate → *Rebuild code only*; Recount quality → *Refresh scores*; Layer match → *Matches the design*; Usage docs → *Has usage guidance*. Add a one-line definition the first time each appears (an inline "What's this?" that remembers it was seen). |
| F13 | **Developer details shown by default:** the full folder path under every project title (`/private/tmp/…`), ports, `ds-sync.config.json`, `.env`. | 4 | S2 | Show the folder *name*. The full path goes in Settings → Project, with Copy and Reveal in Finder. |
| F14 | **Tiles and rows show bare numbers and icons** (Components: ⚠ 3, 🔀 2, 📄 1; Activity: a row of tiny coloured squares) with no labels. | 2, 10 | S2 | Label them ("3 open issues", "2 variants") or drop them. Activity: replace the dots with "8 of 9 steps passed". |
| F15 | **"2 d ago", "12:04 · 5 m" abbreviations.** | 2 | S3 | "2 days ago", "took 5 min". Hover shows the exact time. |

### 3.4 Money, keys and trust

| # | Flaw | Principle | Sev | Fix |
| --- | --- | --- | --- | --- |
| F16 | **Spend controls are scattered in 5 places:** Changes (Suggest, $0.50), Integrations (Agent test, USD), project Settings (Claude names parts), the wizard (Claude names, $0.50), app Settings (per call, per run). | 6, 8, 11 | S1 | One **AI & spending** section in app Settings (on/off, monthly cap, per-run cap, spent so far). Each paid action shows "Uses Claude, up to $0.50" on its button and asks once. No price inputs inside feature cards. |
| F17 | **"Suggested by AI" sits on the Changes tab** of every project, even website projects with nothing to suggest, with a dollar field always visible. | 4, 8 | S2 | Show AI suggestions *inside a component's review*, only when Figma's names are unclear, as an opt-in "Suggest better names". |
| F18 | **Keys (Anthropic, Figma token) are in project Settings, next to the source.** People think they're required. | 4, 11 | S3 | Move them to **Settings → Connections** (app-wide, overridable per project), marked optional with what each unlocks. |

### 3.5 Navigation and orientation

| # | Flaw | Principle | Sev | Fix |
| --- | --- | --- | --- | --- |
| F19 | **App Settings is hidden in the avatar menu**, and so is the Desktop launcher, which matters to non-terminal users. | 5 | S2 | A **Settings** item at the bottom of the left nav. The launcher is offered once after the first project is built ("Open ds-sync without the terminal next time"). |
| F20 | **Seven project tabs, some empty for the source type.** A website project has an empty Changes tab and Drupal in Integrations. | 4 | S2 | Hide or merge tabs that do nothing for the project: **Overview · Changes · Components · Quality · Activity · Settings**. Integrations moves into Settings → Integrations or stays a tab only once something is connected. |
| F21 | **A job's progress is only a small chip in the top bar.** When it ends, nothing tells you, unless you're on Activity. | 1 | S2 | A toast or notification on finish ("Acme DS rebuilt: 46% → 61% match. Open Storybook"), plus a badge on the Activity tab while it runs. |
| F22 | **Two projects with the same name** look identical in the switcher and Projects (the user has two "(v11) Carbon Design System (Community)"). | 5 | S2 | Disambiguate with the folder name or source file, and ask for a distinct name on creation if it collides. |

### 3.6 First run

| # | Flaw | Principle | Sev | Fix |
| --- | --- | --- | --- | --- |
| F23 | **The first launch needs a terminal** and the start page explains a security token. A designer can't start alone. | 9 | S2 | Ship the Desktop launcher (or a menu-bar app) as the default entry. The start page says "ds-sync is not running: double-click ds-sync on your Desktop" first, and the terminal line second. |
| F24 | **The wizard's last step promises "reads the source, then runs everything"** even when the source will come later from the plugin. | 1 | S2 | The summary says exactly what will happen: "Creates the project. Then pair the Figma plugin and send the export; the build starts when it arrives." |
| F25 | **The "Where" step shows a placeholder path, not the real default,** and the name and folder aren't linked. | 5 | S2 | Prefill: Name "Acme DS" → folder `~/ds-sync/acme-ds` (editable, with **Choose…**). Show "Will be created" or "Exists, has 120 files" under the field. |
| F26 | **The Get started checklist stays on a project that's been built for days** (2 of 3 done, waiting for "Open Storybook"). | 9 | S3 | It disappears when done or after the first successful build plus one visit. A returning user never sees onboarding again. |

### 3.7 Accessibility

| # | Flaw | Principle | Sev | Fix |
| --- | --- | --- | --- | --- |
| F27 | **Muted text `#767574` on the page background `#F7F7F7` is 4.3:1**, under AA for small text. It is used for every subtitle, hint and date. | 10 | S1 | Use `#5C5B5A` (≈ 6:1), or keep `#767574` only on white. |
| F28 | **Lots of 11–12 px text** ("tiny" Wix size) for important facts (dates, failure notes, counts). | 10 | S2 | 12 px minimum, and important facts at 14 px. |
| F29 | **Table rows are clickable `<tr>`s without links**: not reachable by Tab, no focus ring, and the screen reader says nothing is clickable. | 10 | S1 | Put a real link in the name cell (the row may still be clickable). |
| F30 | **Some controls have no accessible name** (wizard steps, Choose…, icon buttons in the collapsed sidebar). | 10 | S2 | Add `aria-label`s; labels on hover for icon-only nav. |
| F31 | **Status by colour alone** in meters, job dots and the left border of review items. | 10 | S2 | Add an icon or word to each. |

---

## 4. The user journeys

### 4.1 Overall flow (target)

```mermaid
flowchart LR
  A[Open ds-sync] --> B{Any projects?}
  B -- no --> W[Welcome: what do you have?] --> NP[New project wizard] --> P1[Project Overview: first build running]
  B -- yes --> PR[Projects: what needs me?]
  PR --> O[Project Overview]
  O -->|changes waiting| CH[Changes: review → apply]
  O -->|run failed| AC[Activity: why + retry]
  O -->|built, nothing waiting| SB[Open Storybook]
  O -->|want it closer to design| Q[Quality: ranked fixes]
  CH --> RB[Rebuild] --> O
  Q --> RB
```

### 4.2 First-time user: "I have a Figma design system"

| Step | User thinks | Screen should | Today |
| --- | --- | --- | --- |
| 1. Open | "What is this?" | Welcome: one sentence, three choices, no jargon | ✅ Good |
| 2. Choose *Figma design system* | "What do you need from me?" | Explain the export in 2 steps with a picture of the plugin menu, and offer *Send from the plugin instead* | ⚠ Text only |
| 3. Drop the export | "Did it work?" | Show what was read: "Acme Design: 48 components, 312 variants, 1,180 renders" | ⚠ No confirmation of what was read |
| 4. Where & what | "Where does the code go?" | Prefilled folder, React/Web Components with one-line meaning | ⚠ Placeholder path; no default (F25) |
| 5. Create | "How long? Will it cost?" | "First build takes about 15–25 min. No AI cost (AI is off)." Then go to Overview with live progress | ⚠ No time or cost (F9) |
| 6. Waiting | "Can I leave?" | Progress with steps, an estimate, "We'll notify you" | ⚠ Activity log only |
| 7. Done | "Now what?" | "Your Storybook is ready: 48 components, 61% match the design. **Open Storybook** · See what to improve" | ⚠ Next step says "46% match, see what is open" (focuses on the flaw, not the win) |

### 4.3 First-time user: "Only a screen" or "only a website"

The same as 4.2. The source step asks for the link or address, then shows a preview of what was found before creating ("Found 13 components on this screen: Button, Card…"). That's the moment of trust, and today it happens only after the build.

### 4.4 First-time user joining an existing project (developer, teammate)

| Step | Should | Today |
| --- | --- | --- |
| Start in a folder that already has `ds-sync.config.json` | The project is listed and opens on Overview with its last results | ✅ |
| "Where's the Storybook?" | **Open Storybook** in the header | ⚠ Under More (F10) |
| "How do I use it in my app / agent?" | Overview card: *Use in your app* → agent command, npm package | ⚠ In Integrations, mixed with Drupal and the agent test |

### 4.5 Returning user: "A designer sent changes"

| Step | Should | Today |
| --- | --- | --- |
| Open the app | Projects shows **"Acme DS: 12 changes to review"** at the top, sorted by "needs you" | ⚠ Sorted by name; the status badge is small |
| Open the project | Header: *Review 12 changes* (primary) | ✅ Status and tab badge |
| Review | Per component: before / after picture, what changed in words, Approve or Reject; progress "5 of 12" | ✅ Mostly; AI suggestions are on the same page (F17) |
| Apply | "Apply 9 approved: rebuilds those components, about 3 min" → progress → "Applied. Match 61% → 63%" | ⚠ No time; no before/after score |

### 4.6 Returning user: daily glance and health

| Should | Today |
| --- | --- |
| Projects shows, per project: state, match % with a trend arrow, what needs you, last activity in words | ⚠ No trend; "Last run" is the job name, not the outcome |
| One place for activity across projects | ⚠ A drawer on Projects only |

### 4.7 Returning user: "The run failed"

| Should | Today |
| --- | --- |
| Overview: "Rebuild failed at *Story tests*: 3 stories crash (Button, Card, Tag). **See details** · **Run again**" | ⚠ "The last run failed" → See why → Activity log |
| Activity: failed step expanded, the error in plain words first, then the log | ✅ Partly (the failure note shows) |

---

## 5. Screen by screen: what to show, what not to show

For each screen:
- the one question it answers;
- what to **show**;
- what to **move or hide** (and where it goes);
- the details that matter;
- the first-time and returning differences.

### 5.1 Start page (app not opened from its link)
- **Answers:** "How do I open ds-sync?"
- **Show:**
  - the logo and one line on what ds-sync does;
  - the double-click launcher first, the terminal command second;
  - why there's a link, in one plain sentence ("so other sites can't control your app").
- **Don't show:** port numbers, token formats.

### 5.2 Welcome (no projects)
- **Answers:** "Where do I start?"
- **Show:**
  - three source cards, each with *what you need* ("You need: the ds-sync Figma plugin");
  - "Already have a ds-sync folder? Add it";
  - a 30-second "How it works" strip: Figma → Storybook → checked against design → kept in sync.
- **Don't show:** the left nav's empty Screens; Settings prompts.

### 5.3 New project wizard
- **Answers:** "What do you need from me to make this?"
- **Steps:**
  1. **Source:** pick the type, then the source details. Merge the "What you have" and "Source" steps into one screen; the card choice opens the field below.
  2. **Check what we found:** "Acme Design · 48 components · 312 variants · renders included ✅". A screen or website shows thumbnails of what was detected. *This is the trust moment.*
  3. **Where and what:** a prefilled name and folder; React / Web Components / Both with one line each.
  4. **Create:** a truthful summary, time estimate and cost ("No AI").
- **Don't show:** keys, plugin pairing ports, AI caps (unless the user turned AI on), `ds-sync.config.json`.
- **After create:** go to **Overview** with the first build's live progress, never to Settings.

### 5.4 Projects
- **Answers:** "Which project needs me, and how is each doing?"
- **Show, per row:**
  - **Name** (+ folder name when duplicated) and source type icon;
  - **State:** *Needs review (12)*, *Run failed*, *Building… 40%*, *Up to date*;
  - **Match to design:** 61% with ↑3 since last week;
  - **Storybook:** *Open* link (if built);
  - **Last activity in words:** "Applied 9 changes · 2 days ago".
- **Sort:** projects that need you first, then the most recently active.
- **Header:** New project (primary), Activity (secondary).
- **Don't show:** full paths, Layer match jargon, job names ("Read the Figma screen"), components count (this belongs in the project).
- **First time:** Welcome instead. **Returning:** this is home; consider a compact "Needs you" strip above the table when more than 5 projects.

### 5.5 Project header (every tab)
- **Show:**
  - the name and a state badge;
  - one line: source (*Figma · Acme Design*) and when it was last updated from the source;
  - **one primary action, which depends on state:**

    | State | Primary action |
    | --- | --- |
    | Not set up | Connect source |
    | Changes waiting | Review *n* changes |
    | Run failed | See what failed |
    | Built | **Open Storybook** |

  - **Secondary:** *Get latest from source*, *Rebuild*;
  - **More:** single steps, Settings.
- **Don't show:** the folder path, more than one blue button, Run everything when the user just needs the Storybook.

### 5.6 Overview
- **Answers:** "Where does it stand, and what's my next step?"
- **Show, in order:**
  1. **Next step** (one card, one button). *Or* the Get started checklist on a new project, never both.
  2. **Health:** match to design (big number + trend), then one line each for tests, visual, docs and coverage, with "*n* to fix" links.
  3. **Latest activity:** the last 3 events in words ("Designer Dana sent 12 changes", "Rebuild passed").
  4. **Use it:** Storybook link, the agent connection one-liner, the npm package if any.
- **Don't show:** the long Get started list after the first build; repeated "Quality →" links on every card; raw job names.
- **First time:** the checklist with the current step expanded. **Returning:** Next step + health only, scannable in 5 seconds.

### 5.7 Changes
- **Answers:** "What changed in the design, and what reaches code?"
- **Show:**
  - **When nothing is waiting:** "Up to date with Acme Design version 42 (2 days ago)", a **Get latest** button and the history of past change sets (collapsed).
  - **When a change set is open:** the review list. Per component: a before/after picture, changes in words ("Corner radius 4 → 8 px", "New variant: Ghost"), Approve / Reject, and a progress "5 of 12 decided". Then **Apply *n* approved** with the time.
- **Don't show:**
  - the AI suggestions card (move it into a component's review, opt-in);
  - a dollar field;
  - the "this project is read from a website" banner. Replace it with the source-specific *Get latest* action.
- **Details that matter:** who sent it, from which file version, what will rebuild, and that nothing changes until Apply.

### 5.8 Components
- **Answers:** "What's in the system, and how good is each component?"
- **Show:**
  - search and a filter (All · Has issues · Changed recently);
  - **tiles:** the render, the name, a labelled status ("2 issues", "Matches design");
  - **detail:** the Figma render vs Storybook render, props and variants, issues with fixes, a link to its Storybook story and to Figma, and the change history.
- **Don't show:** unlabelled icon counts, Sync status jargon, building blocks mixed with real components (separate them or filter them out by default).

### 5.9 Quality
- **Answers:** "What should I fix to get closer to the design?"
- **Show:**
  - **A ranked to-do:** one row per issue group, e.g. "Button · padding differs on 6 variants · *Fix in Figma* / *Accept* / *Open story*";
  - filters: the 5 checks as chips with counts;
  - the trend over time (a small chart).
- **Hide behind "Details":** cause and dimension filters, the per-variant measurement cards, fixes in force, what the fixer learned, strategies.
- **Don't show:** the same % three times; badges in a colour that disagrees with the bar.

### 5.10 Activity
- **Answers:** "What happened, and is something running?"
- **Show:**
  - **the running job at the top:** steps with done / now / next, the elapsed time and an estimate, **Stop**;
  - the history in words, grouped by day, failed ones expanded with the reason and **Run again**;
  - the log behind "Show log".
- **Don't show:** coloured dot rows, internal step names (*build:lib*), the log by default.

### 5.11 Integrations (or Settings → Integrations)
- **Answers:** "How do I use this design system elsewhere?"
- **Show:** cards by audience. **Coding agents** (copy one command). **Drupal** (only for Web Components projects). **Agent test** (an experiment, marked *Uses Claude*).
- **Don't show:** cost inputs inline; Drupal for React-only projects.

### 5.12 Project Settings
- **Answers:** "How is this project configured?"
- **Show, in sections:**
  - **Source:** type, file or site, version, configure;
  - **Figma plugin:** paired files, pair or unpair;
  - **Output:** React / Web Components, folder;
  - **Project:** name, folder (Copy / Reveal), Remove from list.
- **Move out:** API keys (to app Settings → Connections), refresh actions (to the header), AI naming (to the source step, opt-in).

### 5.13 App Settings
- **Show:**
  - **You:** name, role;
  - **Appearance:** theme;
  - **AI & spending:** on/off, caps, spent this month;
  - **Connections:** Anthropic key, Figma token, each optional with what it unlocks;
  - **Open without terminal:** the launcher;
  - **About:** version, where data lives.
- **Don't show:** fixer internals (Fix rounds, Share learning) at the top. Put them under **Advanced**.

### 5.14 Figma plugin
- **Show:**
  - **the tab the designer needs:** Changes (scan → per component approve → send);
  - **the connection state in words:** "Connected to ds-sync · Acme DS project".
- **Don't show:** ports, the "not paired" chip as an error before the designer has tried to send.

---

## 6. Words: a short glossary

| Engine word | Say instead | One-line meaning to show once |
| --- | --- | --- |
| Run everything | **Rebuild & check** | Regenerates the code and checks it against the design (about 20 min) |
| Generate only | **Rebuild code only** | Regenerates components and stories, no checks |
| Layer match | **Matches the design** | Share of layers whose size, colour and spacing equal Figma's |
| Visual match | **Looks like the design** | Pixel comparison of each variant with Figma's render |
| Story tests | **Stories work** | Each story renders and passes interaction and accessibility checks |
| Usage docs | **Has usage guidance** | Each component has a description and how-to-use section |
| Coverage | **Everything is there** | Every Figma component, property and variant exists in code |
| Change set | **Changes from Figma** | A batch of design changes to approve before they reach code |
| Recount quality | **Refresh scores** | Recomputes the scores from the last results |
| Building blocks | **Inner parts** | Pieces used inside other components |

---

## 7. One status model

| State | When | Badge | Header primary |
| --- | --- | --- | --- |
| Not set up | No source yet | Grey "Not set up" | Connect source |
| Waiting for source | Created; the export is coming from the plugin | Grey "Waiting for Figma" | Pair plugin |
| Building | A job is running | Blue "Building… 40%" | View progress |
| Needs review | Changes are waiting | Amber "12 to review" | Review changes |
| Run failed | The last build or check failed | Red "Run failed" | See what failed |
| Up to date | Built, nothing waiting | Neutral "Up to date" (no green) | Open Storybook |

The quality score is shown **beside** the state, never as the state: e.g. *Up to date · 61% match ↑3*.

---

## 8. Accessibility checklist (to verify after fixes)

- [ ] All text at least 4.5:1 (muted text on `#F7F7F7` today is 4.3:1); large text at least 3:1.
- [ ] No informational text under 12 px.
- [ ] Every clickable row has a real link; everything is reachable by Tab with a visible focus ring.
- [ ] Every icon-only button has an accessible name; the collapsed nav shows labels on hover or focus.
- [ ] Status is never colour only (an icon or word with each colour).
- [ ] Live regions announce job start, finish and failure.
- [ ] Dialogs trap focus and return it; Esc closes.
- [ ] Respects reduced motion (already in CSS).
- [ ] Charts (meters, trend) have a text equivalent.

---

## 9. Prioritised fixes

**P0: misleading, or blocks the main jobs**
1. Split the state and quality badges; drop green "Ready" when quality is low (F1, §7).
2. **Open Storybook** becomes the header's primary action once built (F10).
3. One action per state: no triple CTAs on Overview; land new projects on Overview, not Settings (F5, F6).
4. Refreshing the source moves to the header and Changes (F8).
5. Time and cost shown and confirmed before Rebuild & check (F9).
6. One AI & spending place; no dollar fields in feature cards (F16, F17).
7. Contrast of muted text; links in clickable rows (F27, F29).

**P1: confusing or slow**
- Remove Screens from the nav (F7).
- Sort Projects by "needs you"; add a trend.
- Quality as a ranked to-do, with experts' detail behind *Details* (F11).
- Plain words (§6).
- Folder name instead of path (F13).
- A finish notification (F21).
- Tabs per source type (F20).
- Settings in the nav (F19).
- The wizard's "what we found" step and a truthful summary (F24, F25).

**P2: polish**
- Labels on icon counts.
- Full words for times.
- The checklist disappears after the first build.
- Optional keys in neutral grey.
- Disambiguate duplicate names.
- The plugin's connection wording.

---

## 10. Open questions for you

1. Who is the **primary** user? The DS engineer, or the designer? This decides whether Changes or Quality comes first in a project.
2. Should the app ever run AI **by default** (the fixer during Rebuild), or only on explicit request?
3. Is **Drupal** a core feature or an add-on for a few teams? (It decides whether it deserves a tab.)
4. Should Projects show **all** projects on this machine, or only a team's? (It affects sorting and the activity feed.)
5. Is the **Storybook** the product the user consumes, or is the app itself where they look at components? (If the Storybook, the Components tab can shrink to a health list with links into Storybook.)
