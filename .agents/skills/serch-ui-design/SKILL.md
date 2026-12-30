---
name: serch-ui-design
description: Design, refine, critique, and polish Serch Code's web and desktop UI surfaces and Horizon themes. Use when building new user-facing features, simplifying dense panels/modals/sidebar rows, auditing visual hierarchy or clutter, adjusting Serch theme tokens/surfaces, or creating before/after feature packs, visual review galleries, and marketing-ready handoffs. Pairs with test-t3-app for live light/dark browser verification.
---

# Serch UI Design

Use this skill for visual hierarchy, component restraint, and surface polish in `apps/web`. It complements code-level rules rather than repeating them.

## Precedence

1. **Shipped code wins for values and contracts:** `apps/web/src/index.css`, `apps/web/src/horizon.css`, `packages/shared/src/themePalettes.ts`, and `apps/web/src/components/ui/`. Never copy CSS token values into Markdown.
2. **Technical & lint rules win for implementation:** `docs/internals/10_web-ui.md`, `@shadcn/lint` (`shadcn/no-restyle`, `shadcn/no-raw-colors`, `shadcn/no-arbitrary-values`), and React Compiler rules in `vite.config.ts`.
3. **This skill owns visual judgement:** restraint, clutter budgets, hierarchy, and critique/polish loops.

## Workspace Visual Rules

- **Neutral chrome first:** Keep layout chrome, panels, and borders neutral. Reserve accent and provider colors for focus rings, active selections, brand marks, and explicit status signals.
- **One primary action per surface:** Use at most one default-variant `Button` per view or overlay. Secondary actions use `outline`, `secondary`, or `ghost`.
- **Flat in-flow surfaces:** In-flow panels and rows use borders or subtle surface steps, not drop shadows. Reserve shadows and backdrop blur for floating overlays (`Dialog`, `Sheet`, `Popover`, `Menu`) and the Horizon composer shell.
- **Restraint on density:** Avoid bordered boxes nested inside bordered boxes, decorative icons on section headings, redundant helper copy, and uppercase eyebrow labels on operational surfaces.
- **Compose, never clone:** Follow the slot pattern in `apps/web/src/components/chat/ComposerBanner.tsx`. Use `Button` for controls and `InlineButton` (from `apps/web/src/components/ui/button.tsx`) for inline text actions instead of raw `<button>`. Inspect live primitives with `controls.mjs` before choosing props.
- **Motion and GPU discipline:** Never add continuously repainting animations. Animate HTML elements rather than SVG elements (Chrome on macOS fails to composite SVG transform animations). Respect `prefers-reduced-motion`.
- **Fork theme discipline:** Scope Serch themes (`serch-horizon`, `serch-horizon-planet`) to tokens and surfaces in `horizon.css` and `packages/shared/src/themePalettes.ts`. Keep `apps/mobile` unchanged per `AGENTS.md`.

## Workflow Modes

Pick one mode before editing:

### Build / Refine Mode

1. Run `controls.mjs` for the primitives you need so you use real `variant` and `size` props.
2. Implement using `components/ui` primitives and semantic `@theme inline` tokens from `apps/web/src/index.css` (`bg-background`, `bg-card`, `bg-popover`, `bg-muted`, `text-foreground`, `text-muted-foreground`, `border-border`).
3. Run `clutter.mjs --diff` on every touched `.tsx` file.

### Critique / Quieter / Polish Mode

1. Target **one surface at a time** (a sidebar row, banner, modal, or panel).
2. Run `clutter.mjs --all <file.tsx>` to measure boxes, buttons, eyebrows, and fields.
3. Rank findings:
   - **P0 (Blocking):** broken keyboard/focus order, unreadable contrast, clipped text, or RTL breakage.
   - **P1 (Hierarchy):** competing primary buttons, nested bordered boxes, noisy status badges.
   - **P2 (Restraint):** redundant helper text, unnecessary dividers, decorative icons.
   - **P3 (Polish):** spacing rhythm, alignment, hover/pressed state consistency.
4. Delete unnecessary chrome and copy before adding anything.

## Verification Gate

Run these checks before finishing any UI or theme change:

```bash
# 1. Inspect live primitive variants before/during edits
node .agents/skills/serch-ui-design/scripts/controls.mjs [filter]

# 2. Check changed TSX surfaces against the clutter budget (hunk-scoped; skips *.test.tsx)
#    Use --all in Critique / Quieter / Polish Mode.
node .agents/skills/serch-ui-design/scripts/clutter.mjs --diff <changed .tsx files>

# 3. Format, then run Oxlint (@shadcn/lint + React Compiler) and typecheck in one pass
#    (avoids repeating astro check per package; never run concurrently with Playwright tests)
vp fmt --no-error-on-unmatched-pattern <changed files>
vp exec effect-tsgo vp check --no-fmt --no-error-on-unmatched-pattern <changed code files>

# 4. Verify Serch Horizon light/dark WCAG contrast (only when touching themes, horizon.css, or dock opacity)
vp test run apps/web/src/serchThemeContrast.test.ts

# 5. Only if you edit controls.mjs, clutter.mjs, or capture.mjs, verify their self-tests (capture.mjs covers batch, sheet, and compare)
node .agents/skills/serch-ui-design/scripts/controls.mjs --self-test
node .agents/skills/serch-ui-design/scripts/clutter.mjs --self-test
node .agents/skills/serch-ui-design/scripts/capture.mjs --self-test
```

Note: `clutter.mjs` scans static JSX, so mutually exclusive ternary branches in a single footer or surface can be discounted when only one branch renders at runtime.

## Live Browser & Batch Capture Loop

Run a live browser pass using `test-t3-app` and verify **Default**, **Horizon**, and **Horizon Planet** in both **light** and **dark** modes. `serchThemeContrast.test.ts` checks token colors and dock opacity only, so readability over `serch-horizon-planet` raster artwork (`horizon-planet-*.webp`) must be verified visually in the browser:

- **Windows isolated server:** When starting `apps/server` locally for Browser panel verification on Windows, set `T3CODE_SERVER_BROWSER_SANDBOX=0` so headless Chrome launches cleanly on the first try.
- **Preview MCP hygiene:** Use `preview_snapshot({ save: true, includeImage: false })` to write PNGs to disk without flooding context with multi-MB base64 payloads; pass `includeImage: true` only when inspecting a single view. Pass a short `timeoutMs` (e.g. `3000`) on `preview_act` clicks so stuck controls fail fast instead of stalling 15s.
- **Exact theme `localStorage` keys:**
  - `t3code:theme`: `"light"` / `"dark"` for Default, `"serch-horizon"`, or `"serch-horizon-planet"`
  - `t3code:theme-appearance-mode`: `"light"` | `"dark"`
  - `t3code:theme-follow-system`: `"false"`
  - Remove `t3code:theme-halves:v1` before switching themes
  - `serch-code:priority-sidebar`: `"true"` | `"false"`
- **Batch captures & contact sheets (`capture.mjs`):** Run multi-theme/viewport/interaction sweeps in one process instead of one-click-per-LLM-turn (`node .agents/skills/serch-ui-design/scripts/capture.mjs batch --url "<pairing-or-app-url>" --out <dir> --preset full`, or `--manifest <shots.json>`). Stitch saved PNGs into one labeled contact sheet (`node .agents/skills/serch-ui-design/scripts/capture.mjs sheet --dir <dir> --out <dir>/proof-sheet.png`) to inspect all states in one image read.
- **Current-HEAD & context discipline:** Capture only from current `HEAD` (never reuse older checkpoint/archive PNGs as current state). Start a fresh thread or compact before building large galleries/proof packs.
- **Two-tier test loop:** Iterate with fast unit tests and `-t "<case>"` browser filters; run the full focused browser suite once right before committing, never in parallel with `effect-tsgo`.

## Feature Pack Workflow (Review, Implementation & Marketing)

Save a self-contained Feature Pack outside the Git repository at `C:\dev\serch-features\<YYYY-MM-DD>-<slug>\` (permanent local archive, safe from Temp cleanup; never commit feature packs into the repo).

Pick a track based on scope—do not overengineer simple changes:

- **Prototype-first** (non-trivial new UX, layout redesigns, multi-state interactions): build or update a lightweight standalone Current-vs-Proposed HTML preview in `<pack>/prototype/index.html` (or an active review gallery such as `C:\temp\serch-better-t3-review`), show rendered proposals in chat, and wait for explicit approval before editing product code.
- **Standard** (clear or small UI/feature changes): skip prototyping and start at Step 1.

Follow this 4-step loop:

1. **Define reusable shots:** Create `<pack>/shots.json` (or choose `--preset themes|responsive|full`) using clean, fictional isolated dev state (never `~/.t3/userdata`, personal repos, or tokens) so every PNG is marketing-safe.
2. **Capture `before/` before coding:**
   ```bash
   node .agents/skills/serch-ui-design/scripts/capture.mjs batch --url "<url>" --manifest <pack>/shots.json --out <pack>/before
   ```
3. **Implement & verify:** Build in `c:\dev\t3code` and pass the Verification Gate above.
4. **Capture `after/` + build review/marketing pack:** Re-run the exact same manifest into `<pack>/after`, generate the interactive Before/After viewer, and write `<pack>/HANDOFF.md`:
   ```bash
   node .agents/skills/serch-ui-design/scripts/capture.mjs compare \
     --before <pack>/before \
     --after <pack>/after \
     --out <pack>/index.html \
     --title "<Feature Title>" \
     --summary "<1-line user-facing summary>"
   ```

Keep `<pack>/HANDOFF.md` short and structured for post-ship review and marketing:

- **Links:** `./index.html`, `./before/`, `./after/`, and optional `./prototype/` (plus any `375 px | 320 px` side-by-side notes when responsive layout matters).
- **Marketing & release angle:** 1–2 plain-language sentences on what users can now do, the best `after/` hero PNGs, and whether it fits `record-feature-clip` or `launch-video`.
- **What changed & approved decisions:** concise bullets.
- **Verification & limits:** commands run, themes/widths checked, and any simulated or unverified edges.

### Motion Clips (On Demand)

Only generate motion previews or before/after videos when the user explicitly requests them. Do not generate videos by default for static UI changes.

Pick the style that matches the request:

1. **Interaction / Gesture Clips (Before & After):** For live drag/hover/click behavior comparisons, save matching `<pack>/before/<name>.mp4` (+ `.gif`) before coding and `<pack>/after/<name>.mp4` (+ `.gif`) after finishing (or `<pack>/prototype/<name>.mp4` + `.gif` before approval). `capture.mjs compare` automatically pairs them into `<pack>/index.html` with **Replay synced** and lists the companion `.gif`.
   - For tight surface crops or custom pointer paths, capture at `deviceScaleFactor: 2` and pipe 30 fps frames to `ffmpeg` (`-crf 13`, `+faststart`, plus palette-tuned `.gif`).
   - For quick live-app click recordings in the Browser panel, use `record-feature-clip` (`vp run clip:whats-new`).
2. **Design-Craft Spec Morph Videos (Marketing / Launch):** For single continuous 60 fps `720×720` Before → After design-craft videos (studio backdrop, camera zoom/pull-back, real-UI morphs, pink `before` → charcoal `after` Figma-style measurement overlays):
   - **Real UI only (task-agnostic):** Never hand-sketch fake UI HTML. Freeze real 1:1 `before` and `after` (plus any key interactive state) DOM beats from the live app or approved gallery with `capture.mjs freeze` (with `--selector` and `--measure` so spec redlines use real pixel measurements):
     ```bash
     node .agents/skills/serch-ui-design/scripts/capture.mjs freeze \
       --url "<url-or-file>" --selector "<css>" --measure "<sel1,sel2>" \
       --out <pack>/marketing/beats/before.html
     ```
   - **Native 1:1 top-left framing:** Anchor the frozen 1:1 window at `(44px, 44px)` inside `720×720` (bleeding cleanly off right/bottom edges with gentle `1.16x → 1.0x` camera pull-back; never shrink a full window into tiny letterboxed margins).
   - **Gutter-only minimal spec pills, zero subtitle bars:** Put short labels (`60px`, `Before`, `Groups`, `1`) only in the outer `44px` studio margin gutter connected by crisp translucent guide bands — never cover UI text and never add a floating bottom subtitle bar over the app.
   - **Smooth aligned blur-morphs:** Use fast `0.45s` blur-dissolves between aligned 1:1 frozen beats (never `clip-path` wipes that slice rows in half).
   - **Thesis first:** Before composing beats, write a 1-sentence thesis stating the UX benefit (e.g. _"Make it easier to view all chats at a glance and distinguish groups"_), and make every camera move, morph beat, and redline serve that thesis.
   - **Mandatory `ffmpeg` review gate:** Before presenting any rendered video, extract a `1 fps` contact sheet directly from the final encoded `.mp4` with `ffmpeg` and inspect every tile with `read_file`; fix and re-render if any pill overlaps text, any layout clips, or any transition glitches.
   - Copy `.agents/skills/serch-ui-design/templates/spec-morph.html` to `<pack>/marketing/<slug>-morph.html` and load the frozen `beats/*.html` in its stacked `<iframe>` layers (`capture.mjs motion` serves them over a local HTTP server so fonts and assets load cleanly).
   - Iterate fast with a contact-sheet probe:
     ```bash
     node .agents/skills/serch-ui-design/scripts/capture.mjs motion \
       --html <pack>/marketing/<slug>-morph.html \
       --size 720x720 --dpr 2 --probe 0.2,2.5,5,8 --sheet <pack>/marketing/probe-sheet.png
     ```
   - Render the final 60 fps MP4 (+ optional looping GIF):
     ```bash
     node .agents/skills/serch-ui-design/scripts/capture.mjs motion \
       --html <pack>/marketing/<slug>-morph.html \
       --out <pack>/marketing/<slug>-morph.mp4 \
       --size 720x720 --fps 60 --dpr 2 --gif
     ```
