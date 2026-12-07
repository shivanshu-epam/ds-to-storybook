# Journey 1 — First-time project setup

**Actor:** DS owner (or designer/developer). **Outcome:** a project with Figma, GitHub and Storybook targets connected, ready for the first generation. **Release:** MVP.

```mermaid
sequenceDiagram
    actor U as DS owner
    participant UI as [N] App UI
    participant API as [M] Server
    participant FP as [M] Figma plugin
    participant GH as GitHub
    U->>UI: New project "Acme DS"
    UI->>API: POST /api/projects
    API-->>UI: project + pairing code
    U->>FP: Open plugin in the Figma file, paste pairing code
    FP->>API: POST /plugin/pair
    API-->>FP: plugin token · binding saved in the file
    U->>UI: Connect GitHub
    UI->>GH: Install GitHub App (choose repo)
    GH-->>API: installation webhook
    U->>UI: Targets: React (+ WC), folder, Storybook options
    UI->>API: PUT /api/projects/:id/config
    API->>API: buildConfig() → ds-sync.config.json (proposed, not committed yet)
    UI-->>U: Ready: "Run analysis"
```

| Step | User action | UI response | Backend | API calls | Data changes | Approval | Errors → recovery |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Create project | Wizard step 1 | Insert project | `POST /api/projects` | `projects` row, audit | — | Name clash → suggest another |
| 2 | Connect Figma (plugin) | Shows pairing code (10 min) | Create pairing | `POST /plugin/pair` | `figma_files` row; binding in file (shared plugin data) | — | Code expired → new code; plugin offline → use export upload (step 2b) |
| 2b | Or upload `figma-export.zip` | File name, date, renders included? | `ExportReader` validation (exists) | `POST /api/projects/:id/exports` | blob + `exports` row | — | Corrupt zip → message (exists); no renders → visual check warning (exists) |
| 2c | Or Figma link + token | Token status | REST `GET file?depth=1` | `PUT /api/projects/:id/figma` | encrypted secret | — | 403 → token scope help |
| 3 | Connect GitHub | Repo picker | App installation | GitHub install flow; webhook | `repositories` row | Org admin may need to approve the App | No permission → instructions for admin |
| 4 | Choose targets, folders | Preview of config | `buildConfig` (exists) | `PUT …/config` | Config draft | — | Folder exists with non-generated files → suggest code/enhance mode |
| 5 | Keys (optional AI) | Set / not set | `setEnvValue` (local) / secrets store | `POST /api/keys` | secret | — | Invalid key → test call fails, shown |
| 6 | Finish | "Run analysis" | — | — | Project status `configured` | — | — |

**Result:** project configured; nothing written to the repository yet (the config is committed with the first generation PR).
