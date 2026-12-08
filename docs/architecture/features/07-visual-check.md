# 07. Visual check

**What:** each Figma variant's own render (PNG from Figma) is compared with the same variant in Storybook, pixel by pixel. Every difference gets a cause, so a person reads causes, not raw percentages.

## Flow

```mermaid
flowchart LR
  VM[visual-manifest.json<br/>variant → story, size] --> F[Figma renders<br/>export or API]
  VM --> S[Storybook<br/>Figma Variants story]
  F --> C[compare<br/>pixelmatch, best of ±1 px]
  S --> C
  C --> K{classify}
  K -->|≤2% and ≤1 px size| M[match]
  K -->|offset, anti-aliasing| E[explained<br/>renderer]
  K -->|size, colour, other| O[open]
  M & E & O --> R[(summary.json, report.html,<br/>figma/code/diff PNGs)]
```

## Sequence

```mermaid
sequenceDiagram
  participant CLI as ds-sync visual
  participant Src as Figma source
  participant B as Chromium (Playwright)
  participant SB as Storybook
  CLI->>Src: images(variant ids, png, @2x)
  Src-->>CLI: render URLs (or none: stop with a message)
  loop each component
    CLI->>B: open the Figma Variants story
    B->>SB: load
    loop each variant
      CLI->>B: screenshot the variant's box (+ Figma's effect margin)
      CLI->>CLI: compare, classify, save images
    end
  end
  CLI-->>CLI: report.html
```

## Run it

```bash
cd storybook && npm run storybook       # in one terminal
ds-sync visual --url http://localhost:6006
```

## Code

`engine/src/visual/visual.ts`, `browser.ts`.

## Limits

- **Needs Figma's renders.** Use an export made with "Include variant renders", or a token.
- **Icons and images** are compared only here, not in the layer check.
