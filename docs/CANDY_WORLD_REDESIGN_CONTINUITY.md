# Candy World Redesign — Continuity & Execution Record

Last updated: 2026-12-10
Repository: `Silence0926/remix-2048`
Active implementation branch: `work/candy-world-redesign-v12`
Design workspace: [Call of Silence — Candy World Art Direction](https://www.figma.com/design/MQ5oz6OVRACK5fmrpI0lbt)

## Non-negotiable product direction

The target is the **new multi-theme version**, not the old single-theme version. Candy World must become a visibly distinct, polished game world. Passing CI is not visual acceptance. A CSS recolor or a few decorative gradients do not count as completion.

User-approved visual direction (E):
- Distinctive candy tile shapes and refined detailing.
- Clear, readable numerals with candy material treatment.
- Real depth, gloss, bevels and surface detail; not flat gradients alone.
- Increasing rarity and luxury by tile value; 2048 must feel like an ultimate reward.
- A refined, dimensional board that keeps the tiles visually dominant.
- A living candy environment with floating sweets, light particles and score-reactive ambience.
- A companion that visibly evolves, with distinct forms rather than scale-only changes.
- Fast but noticeable spawn feedback; fusion/impact effects become more spectacular at higher tiers.
- Effects must not delay input; honor `prefers-reduced-motion`.

## User's working preferences and approval boundary

- Continue autonomously inside this repository; do not create another repo/account for Candy World.
- User primarily reviews and accepts results; do not ask them to perform development work.
- Record implementation, verification evidence, failures and remaining work in GitHub so a future collaborator can resume.
- Keep the old version untouched and preserve v11 as a baseline.
- Use an isolated branch for the redesign.
- Do not merge or release without explicit user approval.
- Do not claim visual completion based on CI alone.
- User has not yet described the serious old-version bug; do not guess what it is.

## Figma design work already created

File: [2048 — Candy World Art Direction](https://www.figma.com/design/MQ5oz6OVRACK5fmrpI0lbt)

Pages / content:
- Initial page: desktop game composition, mobile composition, initial reusable tile components, motion and responsive principles.
- `Tile Lab & Motion`: six editable tile components — Gumdrop, Wrapped Bonbon, Jelly Crystal, Sugar Amethyst, Royal Citrine, Crown Prism — plus tier/material hierarchy and a four-beat merge storyboard.

Important limitation:
- Figma MCP Starter-plan write quota was reached on 2026-12-10. Do not imply further Figma edits have happened. Resume Figma work when the tool becomes available; do not wait idly for it.

## Repository baseline and branch

- v11 branch: `work/candy-world-visual-v11`
- v11 latest known commit at handoff: `7b3d4f183595a4b5d5f685d59d85c6ab439bc7a6`
- v11 PR #34 remains unmerged; preserve it as a baseline.
- New isolated branch created for the next iteration: `work/candy-world-redesign-v12`
- This branch currently starts from the v11 commit above. No app code changes have yet been made on v12.

## Initial code inspection (2026-12-10)

Additional confirmed details:
- The current web game is implemented in `web/index.html`, `web/styles.css`, and `web/app.js`; there is no `web/game.js`.
- The board is rendered into `#board`; each cell receives `data-value` and accessible text in `renderBoard()`.
- Existing companion score thresholds are 0, 256, 1024, 4096 and 12000, with names Gumdrop, Jellybean, Bonbon, Lolli and Prism. These thresholds and names are current behavior, not yet approved changes.
- The companion SVG contains two overlapping evolution layer groups (`.mascot-evolution` and `.mascot-form-evolution`) with Jelly, Bonbon, Guardian and Prism shapes. The base creature remains largely the same across stages; inspect and consolidate before adding more layers.
- Existing merge feedback already adds tier classes, a board-stage burst, a combo pulse and a 2048 toast. Do not duplicate these effects; improve the visual system around the existing hooks.
- The stylesheet contains many historical duplicate overrides for Candy tile values. The v12 pass must avoid further uncontrolled stacking and should consolidate the final Candy-specific rules into one clearly labelled section where feasible.


Relevant implementation files:
- `web/index.html`: board, companion panel, SVG mascot, scene decorations.
- `web/styles.css`: existing Candy World styles and accumulated v8–v11 overrides.
- `web/app.js`: game rendering and `renderCandyWorld()` score-stage logic.

Initial findings:
- Existing CSS already contains multiple layers of Candy World overrides, including repeated selectors for the same tile values. Future changes should consolidate/override intentionally and avoid appending another unstructured duplicate block.
- Existing tile feedback classes include `.tile-spawn` and `.tile-merge`; current generic animations are short but visually modest.
- The current companion SVG already contains evolution-related vector layers; inspect its actual group IDs and stage rendering before changing it.
- `renderCandyWorld()` is called by `renderStats()`; inspect its full logic before changing thresholds or stage behavior.
- v11 was a presentation-only CSS iteration and its subjective visual result was not accepted as finished.

## Execution sequence

### A. Establish implementation baseline
- [x] Confirm v11 branch head and create isolated v12 branch.
- [x] Inspect repository tree and identify real web app files.
- [x] Create this continuity record before implementation work.
- [ ] Read complete `renderCandyWorld()`, tile DOM render path, and companion SVG markup.
- [ ] Confirm which source directory the Candy World preview workflow actually deploys.
- [ ] Capture a reproducible v11 baseline screenshot and runtime behavior.

### B. Visual implementation — in this order
1. **Tile material system**: distinct silhouettes/material families for 2–4, 8–16, 32–64, 128–256, 512–1024 and a unique 2048 crown-prism reward. Keep numerals high-contrast.
2. **Board construction**: dimensional tray, inset cells, layered rim and controlled shadow; retain square geometry and responsive fit.
3. **Companion evolution**: five visually distinct silhouettes using existing SVG layers where viable; avoid mere scaling/filter changes.
4. **Living environment**: score-reactive background, subtle floating candy/light particles and stage ambience. Avoid visual noise and heavy JS loops.
5. **Spawn and merge feedback**: visible spawn pop; fusion compression, flash, impact ring and tier-scaled particles; 2048 gets a special reward beat. No gameplay input lock.

### C. Verification and delivery
- Run existing logic/browser/cross-browser tests.
- Add targeted tests for tile rendering, 2048 presentation, reduced motion, desktop/mobile layout and theme switching.
- Capture and inspect actual screenshots; compare against baseline.
- Record exact commands, commit SHAs, test run IDs, screenshots and known limitations in this document and a PR.
- Keep PR in draft until visual and functional evidence is ready.
- User must approve before merge or production release.

## Current status

Status: **v12 branch and continuity record created; code inspection underway.**
Figma: initial design + tile lab created; further Figma edits blocked temporarily by tool quota.
Game implementation: not yet changed on v12.
User visual acceptance: pending.
Production release: not authorized.
