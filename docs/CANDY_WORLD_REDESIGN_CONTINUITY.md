# Candy World Redesign — Continuity & Execution Record

Last updated: 2026-12-13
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
- On 2026-12-13 the user granted full project execution authorization, including routine PR cleanup and merging validated changes. Production release still requires a separate release-readiness decision; never represent a staging merge as production approval.
- Do not claim visual completion based on CI alone.
- User has not yet described the serious old-version bug; do not guess what it is.

## Figma design work already created

File: [2048 — Candy World Art Direction](https://www.figma.com/design/MQ5oz6OVRACK5fmrpI0lbt)

Pages / content:
- Initial page: desktop game composition, mobile composition, initial reusable tile components, motion and responsive principles.
- `Tile Lab & Motion`: six editable tile components — Gumdrop, Wrapped Bonbon, Jelly Crystal, Sugar Amethyst, Royal Citrine, Crown Prism — plus tier/material hierarchy and a four-beat merge storyboard.

Current limitation (checked 2026-12-13):
- The file and existing pages are present, but the authenticated Figma seat for the `Call of Silence` Starter plan is `View`, not `Full`/`Dev`. The Figma connector therefore cannot make further editable design changes under the current seat. Do not imply that the Figma design is complete or that new edits have been made. Continue implementation in the repository while awaiting an editable seat or restored write access.

## Repository baseline and branch

- v11 branch: `work/candy-world-visual-v11`
- v11 latest known commit at handoff: `7b3d4f183595a4b5d5f685d59d85c6ab439bc7a6`
- v11 was preserved as a historical baseline; PR #34 was closed on 2026-12-13 after v12 incorporated its relevant branch history.
- v12 was implemented on `work/candy-world-redesign-v12` and merged into `preview/theme-candy-visual` through PR #36 on 2026-12-13.
- PR #36 squash merge: `969e7cd19fd2fe712e491dd9dd4cd3cc1943cdb7`.
- The overflow-only PR #35 was closed as superseded because v12 contains the same `minmax(0, 1fr)` grid-track correction and responsive shrink constraints.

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
- [x] Inspect `renderCandyWorld()`, tile DOM render path, and companion SVG markup.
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

Status: **v12 merged into the Candy preview branch and promoted into the Remix candidate; the new candidate is live at the public root. Visual/art-direction acceptance remains pending.**
Figma: the art-direction file and Tile Lab & Motion page exist, but current Figma seat is View-only; further editable design work is blocked by permissions.
Game implementation: v12 is present in `preview/theme-candy-visual` and was integrated into `redesign/visual-foundation` through PR #22. The Remix candidate is now deployed at the public root; legacy is preserved under `/legacy/`.
User visual acceptance: pending; automated CI is not visual sign-off.
Production release: Google Play release not performed. The web beta is publicly deployed.


## Implementation log — 2026-12-10, v12 art pass 01

Branch: `work/candy-world-redesign-v12`

### Changes committed

- `f4583eb` — changed the generated board track definition from `repeat(n, 1fr)` to `repeat(n, minmax(0, 1fr))`. This prevents content-based minimum sizing from forcing long-number columns beyond the available board width.
- `1d064cf` — added a centralized v12 Candy World material layer at the end of `web/styles.css`:
  - 2–4: soft gumdrop silhouette, rounded asymmetric contour and soft confection gloss.
  - 8–16: wrapped bonbon family with diagonal wrapper striping and pinched contour.
  - 32–64: translucent jelly family with internal highlight and deeper lower rim.
  - 128–256: faceted sugar crystal family with angular contours and cut-face highlight.
  - 512–1024: royal hard-candy / citrine family with sharper geometry and deeper bevel.
  - 2048: unique crown-prism treatment with multi-hue facets, double rim and stronger reward halo.
  - Board and cell sizing now explicitly allow grid children to shrink (`min-width: 0`, `max-width: 100%`, `box-sizing: border-box`).
- No scoring, merge rules, storage, input handling, theme switching, or service-worker logic was changed.

### Verification status

- Source inspection confirms `createBoard()` sets the dynamic grid track count and `renderBoard()` updates text and `data-value` on existing cell buttons.
- Automated CI has **not yet been run for these commits**. The branch name `work/*` does not match the repository's push-trigger patterns (`redesign/**`); CI will be requested through a draft pull request.
- Visual acceptance is pending. These are implementation changes, not proof that the final art direction has passed.
- Required next checks: 4×4/5×5/6×6, long tile labels (8192/16384), no overlap with companion, theme switching, mobile viewport, and reduced-motion behavior.


Current PR: [#36 — Candy World v12 layered confection materials and board sizing](https://github.com/Silence0926/remix-2048/pull/36). Draft only; not merged. Latest implementation commit: `4114bdbb8e3151562017d36dfa716f9b2dc9caed`.


### Additional regression coverage — 2026-12-10

- Added a Playwright regression test to `web/tests/browser/gameplay-acceptance.spec.cjs`: select a 6×6 board, force the last cell to display `16384`, and assert that the final cell remains inside the board and the document does not gain horizontal overflow on desktop and a 375px mobile viewport.
- Web Game Logic Tests run #1217 completed successfully on the immediately preceding app/docs head (`ae80bfa`). This does not cover the newly added Playwright case.
- Browser Acceptance run #755 for the latest head (`28c761e`) is pending. Earlier Browser Acceptance #754 and Cross-browser Compatibility #583 are still running against the prior PR revision. No pass is claimed for the new regression test until the latest run completes.


## Execution update — 2026-12-13

### User authorization
The user explicitly authorized full project execution, including PR triage, code changes, testing, documentation and merging validated changes. This authorization permits routine staging-branch merges and cleanup; it does not justify skipping verification or calling a staging change a production release.

### PR actions completed
- PR #33 (live runtime evidence documentation) merged into `preview/theme-candy-visual`; squash commit: `470774201f2880e4c0f2566b83f4ca2b203c0b5b`.
- PR #36 (Candy World v12 materials and board sizing) merged into `preview/theme-candy-visual`; squash commit: `969e7cd19fd2fe712e491dd9dd4cd3cc1943cdb7`.
- PR #34 (v11 implementation branch) closed as superseded by the v12 branch history.
- PR #35 (board overflow-only fix) closed as superseded by the same correction already present in v12.

### Exact v12 CI evidence
All three required workflows passed on PR #36 head `acffea831aa09cf5dfda715cb075719351749f3e`:
- Web Game Logic Tests: run #1219, ID `48550945673`, success.
- Browser Acceptance Tests: run #756, ID `48550945646`, success.
- Cross-browser Compatibility: run #585, ID `48550945603`, success.

### Current integration state
- PR #22 remains open and now tracks the updated preview branch head `969e7cd19fd2fe712e491dd9dd4cd3cc1943cdb7` toward `redesign/visual-foundation`. Its Browser Acceptance workflow run #758 is still in progress; do not merge until it completes and the live preview is inspected.
- PR #23 and #30 remain open but are divergent/conflicted historical Candy implementations. They are not to be merged blindly; inspect their unique assets/behavior before deciding whether to archive them.
- The public Candy preview deployment has not yet been run for the v12 head. No v12 live-preview or user-visual-acceptance claim is made.
- The production/default branch `main` remains untouched by these Candy staging merges.


## 2026-12-13 — default web deployment and mobile toolbar correction

### Candidate integration
- PR #22 merged v12 into `redesign/visual-foundation`; integration commit `9dd2585e...`.
- QA coverage PRs #15, #17 and #18 were merged into the Remix candidate branch.
- The candidate source branch is `redesign/visual-foundation`; current code head after mobile correction is `467339d3a057ee0a9f7c8b7fc8c0263bdc75f3ad`.

### Public web deployment
- Deployment run #13 first promoted Remix to the root and preserved legacy under `/legacy/`.
- Deployment run #15 redeployed after the mobile toolbar fix: `https://github.com/Silence0926/remix-2048/actions/runs/49060222734`, success.
- Public root: `https://silence0926.github.io/remix-2048/`.
- Legacy: `https://silence0926.github.io/remix-2048/legacy/`.
- Compatibility route `/remix-preview/` resolves to the Remix root.

### Mobile toolbar defect
- Live browser acceptance found the Hammer/Freeze power-tools group expanding to 492px at 390px viewport width.
- PR #37 added mobile `width/min-width/max-width` constraints to the action row, grid groups and buttons, plus a dedicated 390px Playwright regression assertion.
- PR #37 merged as `467339d3a057ee0a9f7c8b7fc8c0263bdc75f3ad`.
- PR CI on the exact PR head passed: Browser Acceptance #764, Web Game Logic #1227, Cross-browser #593.
- Post-merge push CI on application commit `467339d3a057ee0a9f7c8b7fc8c0263bdc75f3ad` completed successfully: Browser Acceptance #765, Web Game Logic #1228, and Cross-browser Compatibility #594 all passed.
- The root was redeployed with the fix (Pages run #15 succeeded). A live mobile scrape returned HTTP 200 and the toolbar controls remained present. A second interactive live measurement could not be completed because the Firecrawl browser concurrency limit was reached; the 390px regression is therefore backed by the passing Playwright test, not a claimed post-deploy manual width measurement.

### Figma status
- The Figma file `Call of Silence` exists, but the current authenticated seat is View-only on Starter and the Figma MCP call limit has been reached. No additional editable Figma nodes or visual acceptance screenshots are claimed. Continue source implementation and keep the Figma design pending until editing access is available.

### Release boundary
- The new multi-theme web app is now the public default. This is not Google Play submission or final commercial release.
- User visual acceptance of the complete Candy World art direction remains pending.
