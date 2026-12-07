# Target architecture

Labels: **[E]** existing · **[M]** modified · **[N]** new · **[F]** future. Green / amber / blue / grey-dashed in diagrams.

## Diagram 1 — Existing vs proposed

```mermaid
flowchart TB
    subgraph TODAY["Today"]
        direction LR
        T1["[E] Figma plugin<br/>export zip"]:::existing --> T2["[E] Studio (local)<br/>node:http · SSE · 1 folder"]:::existing
        T2 --> T3["[E] ds-sync CLI / engine"]:::existing
        T3 --> T4["[E] Storybooks<br/>React · Lit"]:::existing
        T5["[E] Actions workflow<br/>cron → PR"]:::existing --> T3
    end
    subgraph TARGET["Target"]
        direction LR
        P1["[M] Figma plugin v2<br/>change review · approvals · binding"]:::modified --> P2["[M] ds-sync application<br/>projects · registry · change sets"]:::modified
        P2 --> P3["[E] ds-sync engine<br/>(unchanged compiler)"]:::existing
        P2 --> P6["[N] Integrations<br/>GitHub App · Figma · Storybook"]:::new
        P3 --> P4["[E] Storybooks<br/>+ [M] markers · Storybook 11"]:::modified
        P6 --> P7["[E] customer Actions<br/>checks on PR"]:::existing
        P3 -.-> P8["[F] Drupal SDC"]:::future
        P2 -.-> P9["[F] code → Figma patches"]:::future
    end
    TODAY ~~~ TARGET
    classDef existing fill:#e8f5e9,stroke:#2e7d32
    classDef modified fill:#fff8e1,stroke:#f9a825
    classDef new fill:#e3f2fd,stroke:#1565c0
    classDef future fill:#f5f5f5,stroke:#9e9e9e,stroke-dasharray:4 3
```

| Element | Today | Target |
| --- | --- | --- |
| Entry for users | Local studio, CLI | Application (local or self-hosted), plugin v2; CLI kept |
| Engine | CLI processes | Same, invoked by workers |
| State | Files + memory | Git (approved state) + DB (operational) |
| Sync trigger | Cron | Approved change set, webhook, cron (kept) |
| PR creation | Actions token | GitHub App (Actions path kept) |

## Diagram 3 — Complete target system (7 layers)

```mermaid
flowchart TB
    subgraph L1["Layer 1 · Experience"]
        UI["[M] Web app (SPA)<br/>dashboard · registry · sync · quality"]:::modified
        PL["[M] Figma plugin v2"]:::modified
        CLI["[E] CLI"]:::existing
    end
    subgraph L2["Layer 2 · Application backend"]
        API["[M] HTTP API + SSE<br/>(studio server, refactored)"]:::modified
        AUTH["[N] Auth · roles"]:::new
        PROJ["[N] Projects · integrations"]:::new
        APPR["[N] Approval workflows"]:::new
        AUD["[N] Audit log · notifications"]:::new
        ORCH["[M] Job orchestration<br/>(JobRunner → queue)"]:::modified
    end
    subgraph L3["Layer 3 · Integration adapters"]
        AF["[M] Figma: plugin protocol · REST"]:::modified
        AG["[N] GitHub App"]:::new
        AS["[M] Storybook: build · MCP · status"]:::modified
        AC["[N] Code Connect emitter"]:::new
        AD["[F] Drupal adapter"]:::future
        AR["[F] Repository analysis"]:::future
    end
    subgraph L4["Layer 4 · ds-sync engine"]
        ENG["[E] readers · discover · IR · specs · decisions ·<br/>generate · verify · quality · changes · triage · AI proposals"]:::existing
    end
    subgraph L5["Layer 5 · Sync and reconciliation"]
        REG["[N] Registry (identity)"]:::new
        CS["[N] Change sets · baselines"]:::new
        OWN["[N] Ownership · 3-way merge"]:::new
        FP["[F] Figma patches (code → Figma)"]:::future
    end
    subgraph L6["Layer 6 · Agent orchestration"]
        AI["[E] Claude plugin skills via claude -p"]:::existing
        VAL["[E] Schema validation hook"]:::existing
        SBA["[M] Storybook MCP/skills in outputs"]:::modified
    end
    subgraph L7["Layer 7 · Data and infrastructure"]
        GIT["[E] Git repo<br/>config · decisions · [N] registry · baselines"]:::mix
        DB["[N] SQLite / PostgreSQL"]:::new
        OBJ["[N] File / object storage<br/>exports · reports"]:::new
        SEC["[M] Secrets: .env → encrypted store"]:::modified
        OBS["[N] Logs · metrics"]:::new
    end
    UI --> API
    PL --> AF
    CLI --> ENG
    API --> AUTH & PROJ & APPR & AUD & ORCH
    ORCH --> ENG
    ORCH --> AG
    AF --> CS
    CS --> REG
    REG --> ENG
    OWN --> AG
    ENG --> AS
    AI --> VAL --> ENG
    API --> DB
    ORCH --> OBJ
    REG --> GIT
    classDef existing fill:#e8f5e9,stroke:#2e7d32
    classDef modified fill:#fff8e1,stroke:#f9a825
    classDef new fill:#e3f2fd,stroke:#1565c0
    classDef mix fill:#e3f2fd,stroke:#2e7d32
    classDef future fill:#f5f5f5,stroke:#9e9e9e,stroke-dasharray:4 3
```

### Layer responsibilities

| Layer | Component | Responsibility | Reuses / new |
| --- | --- | --- | --- |
| 1 | Web app | Every everyday task: projects, registry, change sets, PRs, quality, AI proposals | Replaces `studio/index.html` in steps |
| 1 | Plugin v2 | Detect, review, approve Figma changes; bind the file; export; later apply code → Figma patches | Extends `plugin/` |
| 1 | CLI | Automation, CI, power users | Unchanged |
| 2 | API + SSE | HTTP routes, live events | Extends `studio/server.ts` |
| 2 | Auth, roles | Local: session token; hosted: OIDC + roles | New |
| 2 | Projects, integrations | Project config, Figma files, repos, secrets references | New over `ds-sync.config.json` |
| 2 | Approvals | Who approved what, when; gate to generation and to Figma | New |
| 2 | Audit, notifications | Append-only events; email/Slack later | New |
| 2 | Orchestration | Queue jobs, run steps (CLI), persist status, cancel, retry | Extends `JobRunner` |
| 3 | Adapters | Talk to Figma, GitHub, Storybook, (Drupal, repos) | New / extended |
| 4 | Engine | Compile, verify, diff, triage, propose | **Unchanged in role** |
| 5 | Registry | Stable ids across Figma files, code, Storybook, Drupal | New |
| 5 | Change sets | Item-level approved deltas; baselines | New over `diffIR` |
| 5 | Ownership | Markers, merge, eject | New |
| 6 | Agents | Existing skills; proposals only | Existing |
| 7 | Git | Record of approved state | Existing repo |
| 7 | DB / storage / secrets / observability | Operational state | New |

## Cross-cutting rules

1. **Only the engine writes generated code.** The platform decides *what* to generate (approved sets) and *where* (branch), never *how*.
2. **Approved state lives in git**: config, decisions, registry, baselines. A database can be rebuilt from git plus job history; git can't be rebuilt from the database. (ADR-003)
3. **Every external write is an approved, audited operation**: a commit to a branch, a PR, a Figma patch.
4. **Every AI output is a decision entry** validated by the existing schema and hook.
5. **Local mode is the same code** with SQLite, filesystem storage and one implicit admin.
