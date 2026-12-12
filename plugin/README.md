# ds-sync Figma plugin

Three jobs, inside Figma:

- **Review changes** (tab **Changes**): what changed in this file since the last sync, per component, for a designer to approve or reject before it reaches code. The review goes to the ds-sync app on this computer, or into a .zip.
- **Make components** (tab **Components**): for a file of screens with no components yet. It finds the parts the screens repeat (buttons, fields, cards…), shows them with their variants, and makes the ones you tick into real component sets on a page **Components (ds-sync)**, optionally replacing the screens' layers with instances. Then export as usual.
- **Export** (tab **Export**): reads the design system file and saves what ds-sync needs, so ds-sync does not call the Figma REST API. It works on every Figma plan with no API limits, and includes Figma variables, which the REST API only gives on Enterprise.

Why the export exists: Figma limits REST reads by plan and seat. On some plans a token can read a file only a few times a month, and a design system file needs many reads. Read through the plugin, the same file costs no API calls at all.

The plugin follows Figma's light or dark theme, in Google Material 3 with Google's palette (Google blue), the same as the app.

## Install (once)

1. Open the Figma **desktop** app.
2. **Plugins › Development › Import plugin from manifest…** and choose `plugin/manifest.json` from this repository, or `figma-plugin/manifest.json` from the npm package (the app's project setup page shows the full path).

## Review changes

1. **Pair (once per file).** Start the app (`npx @shivanshu.mathur/ds-sync studio`). In the app, open the project → **Integrations** → **Figma plugin** → **Get a code**. In the plugin, **Connection**: type the code (valid 10 minutes, once). The plugin keeps the pairing in the file and its key in Figma's storage on this computer.
2. **Scan for changes.** The plugin reads every page, one at a time (Cancel stops it), and compares each component set and variable collection with the last sync it got from the app. Changes are grouped **New**, **Changed** and **Removed**, with the kind of change, named and coloured as in the app: Properties, Variants, Styles, Text, Description (and Values or Modes for variables). **Locate** selects the component on the canvas.
3. **Approve or reject** each one (or Approve all). A rejection can carry a note for the app. Decisions are saved in the file, and an approval holds only while the component is what you saw: if it changes, it waits for a new decision.
4. **Send review.** The plugin exports the file with your decisions and sends it to the app, where it becomes a change set "from the plugin". The app compares it again with its own engine (that comparison decides), keeps your decisions ("approved in Figma"), and shows what happens to each change; the plugin shows that status too ("applied to code", "rejected in the app").

**Offline**, or without pairing: review the same way, then **Save as .zip**, and upload the file in the app (**Changes → Upload export**). The decisions inside it are kept the same way. Without a pairing, the last sync is the one saved in the file from the last time the app was reachable; with none, every component counts as new.

### Network and permissions

- **Network:** only the ds-sync app on this computer, `http://localhost:4600` to `4609` (`networkAccess` in `manifest.json`; Figma accepts host names there, not IP addresses). The app takes the first free port from 4600; the plugin asks each of those ports (`/plugin/hello`), tries a pairing code on every app it finds, and remembers the port on this computer. Nothing else is reachable, and nothing leaves the computer.
- **The app's plugin routes** (`/plugin/*`) accept the plugin's key from pairing and nothing else; that key opens only its own project, and is refused everywhere else in the app. **Unpair** (Connection) forgets it in the plugin; **Remove all connections** on the app's project setup page disconnects every paired file.
- **`currentuser`:** your Figma name is recorded with your approvals.

## Export

1. Open the design system file. A Community file must be duplicated into your drafts first; plugins run in files you can open.
2. **Plugins › Development › ds-sync**, tab **Export**. Leave every page selected (ds-sync discovers components on any page). Keep **Include variant renders** on for the visual check; turn it off for a faster export when you only need code.
3. Save **figma-export.zip** next to `ds-sync.config.json` and point the config at it:

   ```json
   "figma": { "fileKey": "<file key>", "export": "figma-export.zip" }
   ```

4. Run `npx @shivanshu.mathur/ds-sync generate` as usual. It reads the export when it is there (`--source api` forces the REST API, `--source export` the export).

Re-export when the design changes. With the ds-sync GitHub workflow, committing a new `figma-export.zip` starts a run that regenerates, tests and opens a pull request. No Figma token is needed in that case.

## What the export contains

`figma-export.zip`:

| Entry | Content |
| --- | --- |
| `export.json` | Format `ds-sync/figma-export@1`: file name and key, pages, the component and component-set maps, local styles and their definitions, variables (in the REST API's shape), and the list of renders. A review (Send review, Save as .zip) is `ds-sync/figma-export@2`: the same, plus the pairing, the last sync it was compared with, and the decisions (`changeSet.items`: set, status, the fingerprint of what was reviewed, by, at, note). ds-sync reads both. |
| `pages/<n>.json` | Each page as the REST API returns it (`GET /v1/files/:key`): the same node fields, so ds-sync reads it unchanged |
| `svg/<id>.svg` | Icons and vector shapes inside components |
| `png/<id>@2x.png` | Every variant, rendered by Figma (visual check, change summary) |

**Export variables only** saves `figma-variables.json`, the older variables-only format (`generate.variablesExport`).

## Large files

The plugin reads one page at a time and pauses regularly, so Figma stays usable. Progress shows a running layer count, and **Cancel** stops the export.

Instances outside components (doc pages, example screens) are saved without their contents, because ds-sync never reads them. That is most of a large file.

A layer Figma cannot read, such as an instance of a component set Figma reports as having errors, is skipped and listed under `warnings` in `export.json`. It never stops the export.

On a very large file, export once without variant renders first: it is much faster, and everything except the visual check works.

## Limits

- The change summary (`changes.md`) compares with the IR kept from the previous generation. An export has no Figma version history, and its "before" renders are not available.
- A few REST values are computed differently: a text layer with automatic line height, and text with mixed styles, which reports its first run. Those layers can show small differences.
