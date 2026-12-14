# ds-sync demo script

A live demo of every feature, in the order the deck tells the story. It takes about 25 minutes in full. A 12-minute cut is at the end.

Each part says:
- **Show:** what the audience sees;
- **Do:** exact clicks and commands;
- **Say:** the line to say, in your words.

Deck: https://claude.ai/artifact/7rFxxVutUFhZx5qjHpmMrw. Presenter notes are on every slide.

---

## 0. Set up before the meeting (30 minutes earlier)

Nothing in the live demo should wait on a long build. Prepare every project the day before, then only re-run small steps live.

1. **Start the app** for your projects folder, in a terminal you keep open:

   ```bash
   cd ~/ds-sync/design-system-ai && npx @shivanshu.mathur/ds-sync studio
   ```

   It opens `http://127.0.0.1:4600/` with a session key. Keep that tab. If it is already running, the same command opens it again.

2. **Check the projects list** shows: Design System AI, Carbon, Ant DS, Blade (and a website project if you will show one). Each should show **Up to date** or **n to review**, not **Building…** or **Run failed**.

3. **Start Storybook** for Design System AI: open the project, Home → **Start Storybook** (or **Open Storybook** if it is running). Keep its tab open at *Guides → Introduction*.

4. **Figma desktop:** open the Design System AI file (your duplicate in drafts). The ds-sync plugin must be imported once: *Plugins → Development → Import plugin from manifest…* → `engine/figma-plugin/manifest.json`. Run it once so it is in *Recents*.

5. **Prepare one small Figma change** you will make live, for example the Button's corner radius 8 → 12, or a new variant value. Don't make it yet.

6. **Claude (only if you show AI):** in the app, avatar menu → **AI & spending**, check **Connected**. Leave the caps at their defaults ($0.30 a call, $2 a run).

7. **Terminal 2**, for the agent part, in an empty app folder: `mkdir -p ~/demo-app && cd ~/demo-app`.

8. **Close** Gmail, Slack and other notifications. Set the browser zoom to 110% so the back row can read.

**Backups if something fails live:** screenshots of each screen, and the Storybook from `storybook-static` (`npx http-server ~/ds-sync/design-system-ai/storybook/storybook-static -p 6007`).

---

## 1. Opening: the deck (5 minutes)

**Do:** present the deck, slides 1 to 7: cover → start → architecture → run → stack ("How it is built") → checks → changes. For a non-technical room, skip "How it is built".

**Say:** the presenter notes. End the last slide with *"Now let me show you."*, then switch to the app.

---

## 2. The app and the projects (1 minute)

**Show:** the Projects page.

**Do:**
1. Point at the top bar: the logo (back to all projects), the job chip when something runs, and your menu (**Settings**, **AI & spending**, theme).
2. Point at one project card: its picture, source (Figma, screen or website), status badge (**Up to date**, **n to review**, **Building…**, **Run failed**) and how much matches the design.
3. Open **Recent activity** (the side panel) for what happened across projects.

**Say:** "Every design system is a project, a folder on this computer. Nothing here is in the cloud: the app listens only on this machine." Then open Design System AI: its own sidebar has **Home, Changes, Components, Quality, Activity, Integrations** and **Settings**; the switcher in the top bar jumps between projects.

---

## 3. Start a new project: the wizard (2 minutes)

**Show:** the three ways in, without waiting for a build.

**Do:**
1. **New project**.
2. **What do you have?** Point at the three cards: *A Figma design system*, *One Figma screen*, *A website*. Pick **A Figma design system**.
3. **The export from Figma:** show where the plugin's export goes (*Plugins → ds-sync → Export for ds-sync*).
4. Go **Back**, pick **A website**. Show **Address**, **Which pages** and **Pages to read**.
5. On the last step, point at **What happens**: the time and **Cost** estimate. Then **Cancel**; the prepared projects are already built.

**Say:** "Three starting points, one flow. Look at the cost line: building and checking costs nothing; AI is optional."

*Optional, if you have 3 spare minutes:* create the website project for real (for example a public docs site, 3 pages). It reads the pages in a browser, finds buttons, chips, tabs, fields and cards with their colours, type and spacing, and writes the same export a Figma file would. CLI equivalent:

```bash
npx @shivanshu.mathur/ds-sync from-website https://example.com/docs --pages 3
```

---

## 4. A project's Home (2 minutes)

**Show:** Design System AI → **Home**.

**Do:** walk the tiles from left to right:
1. **Match with the design:** the overall %, *n of 5 checks at 100%*, and the trend arrow since the last run.
2. **Waiting for you:** variants to decide, Figma changes, files to merge, Claude's suggestions. Each one is a link.
3. **The package:** its name, version, whether it is published, and the **Installation guide**.
4. **Latest release:** what changed in the last version (New, Changed, Removed).
5. **Recent activity:** the last builds and reviews.

**Say:** "Home answers three questions: how good is it, what is waiting for me, and what did developers get last."

---

## 5. Rebuild & check: deterministic first (3 minutes)

**Show:** the pipeline running, and that it needs no AI.

**Do:**
1. On **Home**, beside the project's name, open **⋯ (More actions)** → **Rebuild & check**, and confirm with **Start**.
2. The job chip appears in the top bar. Open **Activity**: the steps (generate, check & fix, story tests, visual check, quality) and the live **Job log** (**Follow the newest lines**).
3. While it runs, open the project folder in Finder or a terminal and show the files each step writes:

   ```bash
   cd ~/ds-sync/design-system-ai && ls storybook && ls .ds-sync/brain
   ```

   Point at `contract.json`, `AGENTS.md`, `ACCURACY.md`, `QUALITY.md`, `quality.json`, `CHANGELOG.md`, and `episodes.jsonl` / `policy.json` in `.ds-sync/brain`.

**Say:** "Every step here is a script: the same input gives the same output, every time, at zero cost. On IBM's Carbon, 830 fixes ran with no AI call and closed 2,570 differences."

*If the full run is too long for the room:* run one step only from the same **⋯** menu (**Refresh scores** takes seconds; **Story tests** or **Visual check** a few minutes), and show a finished run in **Activity → History**.

---

## 6. Storybook: what developers and designers see (3 minutes)

**Show:** the generated Storybook.

**Do:**
1. **Guides:** *Introduction*, *Installation*, *How to use*, *Theming*, *For AI agents*, *Component status*, *Changelog*.
2. Open **Button → Docs**: the description, *when to use* with its sources, the props table, every variant.
3. Open a story; toggle **light / dark** in the toolbar.
4. Open the **Interactions** and **Accessibility** panels: the story test passed, axe found nothing.
5. **Component status:** every component's checks in one table.

**Say:** "This is not a mock-up. These are real React components with tests, docs and themes, generated from the Figma file."

---

## 7. Quality: measured against Figma (3 minutes)

**Show:** Design System AI → **Quality**.

**Do:**
1. **The five checks:** Coverage, Story tests, Visual match, Usage docs, Layer match. Point at the arrows: how far each check moved since the last run.
2. Open **Layer match**: over 32,000 layer values, 99.9% equal to Figma.
3. **To decide:** open one variant that differs. Show **Compare**: Figma's picture beside Storybook's, and the measured differences.
4. Show the three answers: accept it as a design choice, fix it in Figma, or (if AI is on) **Check with AI** for a proposal.
5. **What the fixer learned:** the fix strategies, how often each worked, and which ones are skipped for a kind of difference.

**Say:** "This is the brain. Every fix is scored by the next measurement. What works is tried first; what keeps failing goes to a person; a revert counts against it. It is counts in a file you can read, not a black box."

---

## 8. Components (1 minute)

**Show:** **Components**.

**Do:**
1. Switch **Gallery / Table**. Filter by status.
2. Open one component: **Overview**, **Variants in Figma**, **Props**, **History**, and the open items.
3. If a **Claude suggested something** badge shows, open it: **Suggest names** or **Draft usage**, then **Accept** or **Reject**.

**Say:** "Every component keeps its Figma source next to its code, with its history of changes."

---

## 9. When the design changes: the Figma review (4 minutes)

**Show:** the designer's loop, live.

**Do:**
1. **Pair the plugin** (once): **Integrations** → **Keep it in step with Figma** → **Get a code**. In Figma, run the ds-sync plugin (*Plugins → Development → ds-sync*) → **Connection** tab, type the code.
2. **In Figma**, make the change you prepared (Button radius 8 → 12).
3. In the plugin, open **Changes**. It lists what changed since the last sync, per component, with **before → now**. **Approve** the Button change and press **Send review**.
4. Back in the app, open **Changes**: the change set arrived, marked as approved in Figma. Open it: **What changed**, per component.
5. Press **Apply**. Open **Activity** and watch it rebuild and check again.
6. **Home → Latest release:** a new version, with a changelog entry for the Button.
7. Point at **Your edits to the code**, the section for hand edits: an edit a developer made to a generated file is kept on every sync, merged, or listed to **Merge by hand** if it collides.

**Say:** "Designers decide in Figma, ds-sync rebuilds and re-measures, and developers run `npm update`. Removing a component or a prop counts as breaking, and the version says so."

*Without the plugin:* in **Changes**, **Upload an export** (drop a newer `figma-export.zip`).

---

## 10. Agent-ready: Claude Code uses your components (3 minutes)

**Show:** a coding agent building with the design system instead of guessing.

**Do:**
1. Show `storybook/AGENTS.md` and `storybook/contract.json` in an editor: the components, props, values and tokens.
2. The lookups an agent calls, in terminal 2:

   ```bash
   cd ~/ds-sync/design-system-ai && npx @shivanshu.mathur/ds-sync component Button
   ```

   ```bash
   npx @shivanshu.mathur/ds-sync tokens primary
   ```

3. Add the rules to an app:

   ```bash
   cd ~/demo-app && npx @shivanshu.mathur/ds-sync agents init --from ~/ds-sync/design-system-ai/storybook
   ```

4. With Storybook running, connect its MCP server to Claude Code (the exact command is in **Integrations → Connect your coding agent to the Storybook**, with your port):

   ```bash
   claude mcp add --transport http design-system-ai http://localhost:6006/mcp
   ```

5. In Claude Code in `~/demo-app`, ask: *"Build a settings form with a name field, a role select, a checkbox for emails, and Save and Cancel buttons, using our design system."* Show that it calls `docs-list` / `docs-show` and imports the generated components.

**Say:** "Every build ships the contract, the rules and an MCP server, so agents use your components, not new ones."

*Measured version:* **Integrations → Test it: can an agent build real screens with it?** → **Estimate**, then **Run the agent test** (it has its own cap).

---

## 11. Integrations: your app and Drupal (2 minutes)

**Show:** **Integrations**.

**Do:**
1. **Use it in your app:** **Add to my app** shows the install steps for React or Web Components; **Add Web Components** adds the second output to a React-only project.
2. **Use it in Drupal:** type a **Theme name** → **Build the Drupal theme**. Show the theme folder of Single-Directory Components. With a Drupal site: **Install it in the Drupal site**, then **Compare Drupal with Storybook** (every state, axe, pixels).
3. **Keep it in step with Figma:** the plugin connection (from part 9) and **Send a change from Figma**.

**Say:** "One design system, three ways to use it: React, Web Components for any framework, and Drupal."

---

## 12. AI, under control (1 minute)

**Show:** avatar menu → **AI & spending**.

**Do:** point at:
- **At most per call (USD)** and **At most per run (USD)**;
- **Fix rounds**;
- whether AI is part of check & fix.

**Say:** "AI only runs when Claude is connected, and the fix loop's AI is off unless you switch it on. It runs on Sonnet, every call has a cap, and if a call reaches its cap the run stops and says so. It never keeps spending."

---

## 13. Close (1 minute)

Back to the deck's last slide, or the Projects page.

**Say:**
- "Scripts first, so it is cheap and repeatable."
- "A brain that learns from every fix."
- "Agent-ready output, so AI tools build with your system."
- "What would you want to try it on first?"

---

## The 12-minute cut

1. Deck: cover, run, changes (3 min)
2. Home (1 min)
3. Storybook: Guides, Button docs, dark mode, accessibility (2 min)
4. Quality: the five checks, one variant compared, What the fixer learned (2 min)
5. The Figma review, live: change → plugin → Apply → new version (3 min)
6. Agent: `ds-sync component Button` and the MCP command (1 min)

## If something goes wrong live

| What happens | What to do |
| --- | --- |
| The app is not open | `npx @shivanshu.mathur/ds-sync studio` in the project folder opens the running one. |
| A job shows **Failed** | **Activity** shows the last error lines. Say "this is why it never hides a failure", and continue with a finished run from **History**. |
| Storybook does not start | Home → **Start Storybook**; or serve `storybook-static` (section 0). |
| The plugin cannot find the app | The app must be on port 4600. Pair again from **Integrations → Keep it in step with Figma → Get a code**. |
| Claude says it stopped at its cap | Expected with a low cap: raise **At most per call** in **AI & spending** and ask again. |
| A project says **Building…** for long | Open **Activity**; **Stop**, then **Run again**. |

## Numbers to quote (from the user's projects, 14 Dec 2026)

- **Design System AI:**
  - Layer match 32,668 of 32,677 values (99.9%);
  - 787 of 828 variants matched, explained or accepted (95%);
  - 616 of 616 story tests;
  - 43 of 44 components;
  - 27 of 27 with reviewed usage docs.
- **Carbon:**
  - 830 fixes by the brain, no AI call;
  - 709 kept;
  - 2,570 differences closed.
- **AI cost:** one call on Sonnet costs about $0.09. The default caps are $0.30 a call ($0.15 for a verdict) and $2 a run.

Check them again the morning of the demo, on each project's **Quality** tab.
