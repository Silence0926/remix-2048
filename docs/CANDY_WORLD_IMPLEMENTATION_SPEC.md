# Candy World — Accepted Visual & Experience Specification

**Status:** All 10 visual review items accepted by the user; implementation in progress.
**Repository:** `Silence0926/remix-2048`
**Review branch:** `preview/theme-candy-visual`
**Production:** Unchanged. This specification is not merge approval.

## Product objective

Deliver a genuinely playable 2048 experience whose Candy World theme is a cohesive, recognizable confectionery environment. It must be more than a recolored conventional 2048 board. The legacy game remains available as fallback; the Remix multi-theme game remains the intended default after acceptance.

## Accepted visual direction

| Area | Accepted direction |
|---|---|
| Tile silhouettes | Mixed confectionery forms: jelly bonbons, gummy pieces, lollipops, faceted candy gems |
| Numerals | Tier-aware candy typography with immediate high-contrast readability |
| Materials | Tangible depth, thickness, bevels, layered edges, highlights, reflections and material-specific response |
| Value progression | Multi-dimensional rarity progression; 1024 premium and 2048 unmistakably legendary |
| Board | Dimensional candy tray, polished layered rim; board remains the visual focus |
| Environment | Animated candy sky / kingdom / stage with floating candies, clouds, sparkles and ambient light |
| Spawn | Distinct elastic pop, squash-and-stretch and attractive particles; never delay input |
| Merge | Visible two-to-one fusion choreography, impact beat and tier-escalating spectacle |
| Combo / records | Combo multiplier, tiered particles, companion reaction and world response; new records get special treatment |
| End states | Distinct victory, defeat, new-record and 2048-ultimate sequences; celebratory yet skippable |

## Companion system

- A small original candy creature inhabits a peripheral area beside the board.
- Its growth is driven by the current run's score / milestone progression, not by lifetime score alone.
- Growth stages must be visually legible and increasingly impressive; the final stage should feel earned.
- It has idle movement, combo reactions, milestone reactions, victory celebration and gentle defeat encouragement.
- It must never cover the board, obscure tile values, intercept input, or break narrow-screen layouts.
- If a layout cannot safely place it beside the board, it may move to a compact status area below / above the board.

## Score-reactive world

- Ambient candy elements (floating sweets, clouds, sparkles and light) animate continuously but subtly.
- World presentation evolves at score milestones, with clear but restrained stage changes.
- Combo and record moments can trigger short localized bursts / lighting changes.
- Ambient motion and milestone effects must respect reduced-motion preferences and avoid competing with tile readability.

## Motion and performance contract

- Spawn and merge effects are material- and tier-aware.
- Animation must not make a move feel unresponsive. Input should not be held solely to wait for decorative effects.
- Particle counts, blur, shadows and continuous animations must be bounded for mobile devices.
- Respect `prefers-reduced-motion`; retain state feedback without requiring animation.
- Effects must not cause layout shifts or alter board geometry.

## End-state contract

- Victory: grand candy-world celebration with companion and environmental response.
- Defeat: gentle, encouraging presentation; restart remains immediately accessible.
- New record: visually distinct milestone celebration.
- 2048 ultimate merge: unique premium evolution / reward moment, distinct from ordinary merge.
- All sequences are brief or skippable; game controls remain accessible.

## Verification matrix

| Verification | Required evidence |
|---|---|
| Existing game rules | Automated regression suite passes; merge, spawn, undo, restart, save/load unchanged |
| Theme selection | Candy theme can be selected and remains distinct from other themes |
| Visual implementation | Actual rendered branch preview inspected, not inferred from CSS source |
| Keyboard | Arrow keys / supported shortcuts work |
| Touch | Swipe works on mobile viewport; no scroll / gesture conflict |
| Responsive layout | Desktop, tablet and narrow mobile; companion never overlaps board |
| Accessibility | Reduced motion, contrast, focus visibility and readable numerals |
| Performance | No excessive particle accumulation or long blocking animation |
| Production safety | Review branch only; no merge or deployment without explicit user acceptance |

## Current implementation state

The implementation branch now contains:
- Dimensional candy tile treatments with distinct silhouette / material tiers and a visible spawn sprinkle ring.
- Tier-scaled merge choreography, including prismatic / legendary impact.
- Five-stage original SVG companion with score-based growth, idle animation, cheer reaction and reduced-motion handling.
- Score-reactive ambient lighting, combo bursts and 2048 ultimate feedback.
- New-record and defeat-specific end-of-round presentation.
- Mobile companion placement below the board, with a browser assertion that the two regions do not overlap.

The automated browser suite has exercised the new theme-scoping and narrow-screen companion layout. The screenshots captured by CI are being reviewed separately; automated layout assertions do not substitute for human visual acceptance.

## Release gate

Deliver a stable playable preview and show it to the user. Only after explicit visual acceptance may the work be considered for merging. Production branch and deployment remain unchanged until separate explicit approval.

## Implementation progress — 2026-12-06

### Implemented on the isolated implementation branch
- Added a companion panel beneath the board, outside the interactive playfield.
- Added five current-run score stages with stage name, original inline-SVG candy mascot, status message and progress bar. The mascot gains horns, wings and a crown as the run progresses; it is no longer an emoji placeholder.
- Added idle float / sparkle motion, merge cheer, and responsive compact layout.
- Added reduced-motion fallbacks.
- Added subtle ambient particle drift and score-stage lighting changes.
- Added tier-scaled merge choreography: soft, bright, prismatic and legendary tiers.
- Added localized combo burst and a distinct 2048 ultimate-merge burst / message.
- Added distinct end-of-round presentation for new personal records versus ordinary defeat.
- Shortened the gameplay input lock to 260 ms while keeping decorative merge animation separate, so visual polish does not force a long input delay.

### Automated validation
- The first CI pass exposed DOM-mock compatibility errors and stale freeze-timeout expectations. DOM guards and test assertions were corrected.
- The next CI pass exposed move-animation tests that still expected the former 740 ms input lock. The implementation now uses 260 ms and those assertions were updated accordingly.
- The new companion stage tests initially exposed an incorrect test assertion; it was corrected, and the subsequent logic run passed 273 / 273.
- Browser acceptance passed 51 / 51, including theme isolation and mobile layout. The latest run additionally stores full-page desktop / mobile screenshots for visual inspection.
- Cross-browser smoke checks passed on Chromium, Firefox and WebKit.
- Actual human visual acceptance and physical touch-device testing remain pending.

### Known visual limitation\n- The companion is now an original vector prototype rather than emoji, but it is not yet a production-grade illustrated character set; its silhouette and expression still require rendered visual review.\n\n### Still outstanding before visual acceptance
- Inspect actual rendered output at desktop and narrow mobile sizes.
- Verify tile materials / silhouettes and board presentation against the accepted art direction, not just the new effects.
- Verify companion growth and score-reactive world progression in a real browser.
- Verify win / defeat / new-record sequences and reduced-motion behavior.
- Review browser test artifacts and address any regressions; visual rendering of the theme has not yet been signed off.
- No production merge or deployment is authorized by this progress entry.


## Visual rebuild — 2026-12-07

The first user preview was rejected as materially worse than the previous version. The response is to correct the visual foundation rather than add more feature effects.

### Audit findings
- The earlier Candy theme's generic theme selectors flattened tile faces into broad gradients shared by multiple values.
- The later silhouette pass changed outlines but did not provide convincing material rendering: layered specular highlights, recessed shading, bevel/edge depth and grounded cast shadows.
- The companion was a simple vector prototype with limited form language and facial detail.
- Existing CI coverage validated game logic and layout behavior, not whether the art direction was visually successful.

### Changes made on the implementation branch
- Commit 628e88790f508015a08aaa757da23bde5f041929: Added a Candy Atelier material layer that overrides generic Candy tile fills with tier-specific highlight, body, shadow, edge and numeral treatments. Rebuilt the board as a layered candy tray with a raised rim and shallow perspective. Tile families progress from pearl / wafer to wrapped taffy, fruit jelly, hard-candy medallions, premium sugar crystal and an opalescent 2048 prism.
- Commit 8b7e503a4b68b42ea3e85ec1f404362998e8df79: Replaced the simple mascot SVG with a more dimensional sugar-sprite illustration using layered body shading, a defined silhouette, tail, wings, candy markings, facial details and milestone accessories.

### Verification status
- Web Game Logic Tests: PASS — https://github.com/Silence0926/remix-2048/actions/runs/47759834070, triggered for the tile-material commit.
- Browser Acceptance Tests: IN PROGRESS — https://github.com/Silence0926/remix-2048/actions/runs/47759834202, triggered for the tile-material commit.
- Cross-browser Compatibility: IN PROGRESS — https://github.com/Silence0926/remix-2048/actions/runs/47759834129, triggered for the tile-material commit.
- The mascot redraw commit followed those runs; its final CI results must be checked separately.
- Rendered visual quality has NOT been signed off. CSS improvements and passing logic tests do not prove the design is attractive.
- User visual acceptance: PENDING. Production merge / release: NOT AUTHORIZED.


## Scene and material hierarchy pass — 2026-12-07

- Commit `774f87149e0f36560a8bfec34a32d880ca12264a` adds Candy Atelier v3 styling: a confectionery environment with layered lollipop forms, striped candy accents, restrained ambient gradients, deeper board tray shading, recessed empty wells, and stronger per-tier tile material separation. The 2048 prism has a dedicated opalescent face and inset facet line.
- The automated browser report for the prior visual commit `d7eba134593596ed0bf27e9de6d13ac03f5dfb5a` was inspected. It showed the page still reading as a pastel dashboard with overly empty/soft board wells; that screenshot is the reason for this scene/material hierarchy pass. The prior commit's logic, browser and cross-browser workflows all passed, but those passes do not certify the new CSS commit.
- A fresh CI run was not created for commit `774f871...` through the GitHub contents integration. The successful preview deployment below confirms site assembly and Pages deployment, not browser acceptance for this latest CSS.
- Preview deployment: workflow run `47646214394`, attempt 2, SUCCESS. The deploy log confirms it checked out Candy branch commit `774f87149e0f36560a8bfec34a32d880ca12264a` and published the review route `https://silence0926.github.io/remix-2048/candy-world-preview/`.
- The deployed route contains the Candy preview only; production root and `/legacy/` are copied unchanged from their existing source branches. Preview service-worker cache namespace remains isolated.
- User visual acceptance: PENDING. Production merge / release: NOT AUTHORIZED.


## Visual evidence review and v4 correction — 2026-12-07

- Latest PR-head CI was checked directly for commit `351398c2acb19cbfafb0b8a5ab40641d5c476fb4`: logic, browser acceptance, and Chromium/Firefox/WebKit smoke jobs all concluded successfully.
- The browser report nevertheless contains a failed attempt in the two-tab Service Worker update test: after requesting an update, the controlled worker remained at version 1 instead of reaching version 2 within 15 seconds. Treat the green workflow result as a final retried success with a flakiness warning, not as evidence that the update path is robust.
- Screenshot review at 1280×720 and 375×812 found the current composition still overly pastel: the large background lollipops compete with the playfield; empty board wells are too bright; the first occupied tile looks like a smooth bubble. This is a visual acceptance failure even though functional CI is green.
- Corrective commit `a4c525e6bdd2209b75cc93a76a3fafaf5e5f4cc0` introduces Candy Atelier v4: lower background ornament prominence, stronger board/well contrast, and more distinctive per-value surface patterns and facets.
- v4 has not yet been tested. Required next gates: fresh CI on the v4 commit, inspect new browser screenshots, fix the Service Worker test flake, and only then request user visual acceptance. No production merge/release is authorized.


## v4 preview redeployment — 2026-12-07

- Preview workflow run `47646214394`, rerun attempt 3, completed SUCCESS.
- Deployment job `146650933636` checked out Candy branch head `50f8fa5e6dc229bbfe06df098afdcf96932eff53`, which includes the v4 CSS commit `a4c525e6bdd2209b75cc93a76a3fafaf5e5f4cc0` and its implementation / visual audit documentation.
- Preview route redeployed: https://silence0926.github.io/remix-2048/candy-world-preview/
- This confirms the deployment job completed against the latest branch head. It does not replace the missing v4 browser regression run or human visual acceptance.
- PR #23 remains open / draft / unmerged; production merge and release remain unauthorized.


## v5 correction from real mobile screenshot review — 2026-12-07

- Review of browser artifact `16062328744` found the v4 mobile board still had overly glossy/high-contrast empty wells and a value-2 tile that read as a generic sphere.
- Browser acceptance workflow run `47825515523` was CANCELLED; its artifact is useful for visual review but cannot be counted as a successful full browser test. Logic and Chromium/Firefox/WebKit smoke jobs passed on the same pre-v5 commit.
- Candy Atelier v5 commit: `51b991af120161608bea5307fd65dd0b936e2563`. It recedes empty wells, changes the low-tier gumdrop geometry, and assigns more distinct silhouettes/material patterns to wafer, taffy, jelly and crystal tiers.
- v5 remains unverified. Require a fresh exact-commit browser run and screenshot review before acceptance.


## Candy Atelier v5 — exact commit test results — 2026-12-07

- Exact tested commit: `44700755f917c45485ab5eeace9c0d39d4a1f67d`.
- Browser Acceptance run `47827999592`: SUCCESS; report artifact `16062438276`.
- Web Game Logic run `47827999524`: SUCCESS.
- Cross-browser run `47827999426`: Chromium, Firefox and WebKit all SUCCESS.
- Visual review of the v5 mobile screenshot shows darker empty wells and improved tile separation. The value-2 object remains a rounded gumdrop, not yet accepted by the user.
- The Browser Acceptance report records a failed first attempt in the two-tab Service Worker update test: the controlled worker remained on v1 after update() and timed out at 15 seconds. Overall workflow SUCCESS is due to retry; treat this as a flaky test requiring investigation, not a clean first-pass result.
- v5 preview deployment run `47646214394`, attempt 4: SUCCESS; branch head `44700755f917c45485ab5eeace9c0d39d4a1f67d`.
- PR #25 was a temporary draft PR solely to trigger CI for the exact v5 commit; it was closed after results were collected. PR #23 remains open/draft/unmerged.


## Service Worker test lifecycle instrumentation — 2026-12-07

- Commit `87dee839871403eb4bd688e7b65578db6e34ea8d` changes only the browser acceptance fixture: explicitly observe `updatefound`, wait for the new worker to become `activated`, and then verify controller takeover in both tabs and localStorage preservation.
- Browser Acceptance exact-commit run `47829295317`: SUCCESS on first execution, **52 passed (1.1m)**; the formerly flaky two-tab Service Worker test passed in 1.2s.
- Logic tests run `47829295297`: SUCCESS.
- Chromium / Firefox / WebKit compatibility run `47829295337`: all SUCCESS.
- A second browser acceptance execution of the same commit is running for repeatability. Do not yet declare the intermittent issue permanently resolved.
- This is test-fixture instrumentation, not a modification to production Service Worker behavior.
- Visual review still identifies undersized tile numerals and an overly pale / flat Candy scene; final visual acceptance remains outstanding.


### Repeat-run qualification

- First exact-commit Browser Acceptance execution passed 52/52 tests, including the updated two-tab Service Worker update test.
- A manual repeat execution was cancelled by GitHub Actions during the test step; it is inconclusive and is not counted as either pass or fail.
- Therefore the test instrumentation has one clean passing execution, but repeated-run stability is not yet established.
- Temporary validation PR #26 was closed without merging. Main implementation PR #23 remains draft / unmerged.


## Candy Atelier v6 — numeral and silhouette refinement — 2026-12-07

- Screenshot review of v5 at 375px showed the value numeral was too small relative to its tile and the value-2 candy still read as an oversized rounded bubble.
- CSS commit `0cbd218794f4338fbdac6e83ef7d44511bdfbd9e` (v6) increases numeral size / weight / contrast, tightens the value-2 gumdrop silhouette, and refines the wafer, taffy and crystal corner profiles.
- v6 has not yet been browser-tested or deployed. The next required step is a fresh exact-commit browser run and isolated preview deployment, followed by screenshot review.
- No production merge / release is authorized.


## Candy Atelier v6 validation and preview — 2026-12-07

- Exact implementation + documentation head tested: `d58442b46a07d7f45fdae23b275056f735b79359` (includes CSS v6 commit `0cbd218794f4338fbdac6e83ef7d44511bdfbd9e`).
- [Browser Acceptance run 47830380774](https://github.com/Silence0926/remix-2048/actions/runs/47830380774) — SUCCESS; job log confirms **52 passed (1.0m)**, including the updated two-tab Service Worker update test passing in 1.2s.
- [Web Game Logic run 47830380735](https://github.com/Silence0926/remix-2048/actions/runs/47830380735) — SUCCESS.
- [Cross-browser run 47830380874](https://github.com/Silence0926/remix-2048/actions/runs/47830380874) — Chromium, Firefox and WebKit all SUCCESS.
- Preview deployment [run 47646214394, attempt 5](https://github.com/Silence0926/remix-2048/actions/runs/47646214394) — SUCCESS; checkout log confirms Candy branch head `d58442b46a07d7f45fdae23b275056f735b79359`.
- v6 screenshot review at 375px confirms the value numeral is more legible and the value-2 silhouette is less circular. However the overall scene still reads as a soft pastel UI with a fairly plain board; this remains an iterative visual build, not final visual acceptance.
- The second manual rerun of the previous test workflow was cancelled and is documented as inconclusive; the exact v6 test run is a fresh successful run.
- Preview URL remains `https://silence0926.github.io/remix-2048/candy-world-preview/`. Production root and `/legacy/` were assembled unchanged.
- PR #23 remains draft / unmerged; no production merge or release is authorized.


## Candy Atelier v7 — confectionery atelier art direction — 2026-12-07

- CSS commit `b255e7d39f03d2b2c261910a10d5767e44f29376` changes the Candy theme's visual foundation rather than adding another layer of pastel decoration.
- Palette shifts to warm confectioner's ivory, berry lacquer, toasted wafer and dark cocoa. The board becomes a deeper lacquered tray with recessed cocoa wells and a more substantial layered rim.
- Value families now have stronger material separation: sugar pearl, toasted wafer, striped hard candy, fruit taffy, berry jelly, faceted sugar crystal, premium gold crystal and a distinct opalescent 2048 prism.
- Companion panel, HUD, controls and action buttons are restyled to belong to the same confectionery atelier rather than the generic light dashboard.
- This is a CSS-only visual change. It has not yet passed a fresh browser run, screenshot review or preview deployment. The exact source commit must be tested before it is shown as a verified update.
- User visual acceptance remains pending. No production merge / release is authorized.


## Candy Atelier v7 — exact-commit verification and preview — 2026-12-07

- Exact tested implementation + documentation head: `c7b90fd7a90db5b92aef085478735225bdeb9c9d`.
- [Browser Acceptance run 47832234086](https://github.com/Silence0926/remix-2048/actions/runs/47832234086) — SUCCESS; **52 passed (1.2m)**, including the two-tab Service Worker update test (1.2s).
- [Web Game Logic run 47832234072](https://github.com/Silence0926/remix-2048/actions/runs/47832234072) — SUCCESS.
- [Cross-browser run 47832234055](https://github.com/Silence0926/remix-2048/actions/runs/47832234055) — Chromium, Firefox and WebKit all SUCCESS.
- Preview deployment [run 47646214394, attempt 6](https://github.com/Silence0926/remix-2048/actions/runs/47646214394) — SUCCESS; deployment checkout log confirms Candy source commit `c7b90fd7a90db5b92aef085478735225bdeb9c9d`.
- Screenshot artifact `16064767697` reviewed at desktop and 375px mobile. The board now has a dark cocoa recess, a layered berry-lacquer tray, cream rim and stronger tile-value contrast. The new mobile capture shows substantially clearer board / empty-cell separation than v6.
- Remaining visual work: the environment and mascot still lean strongly toward a soft illustrated pastel style; tile 2 still reads as a glossy rounded confection rather than a highly distinctive premium object. The user has not yet accepted v7; this is a better review candidate, not final art sign-off.
- Preview URL: `https://silence0926.github.io/remix-2048/candy-world-preview/`. Main production root and `/legacy/` remain unchanged.
- Temporary validation PR #27 was closed without merging. Main PR #23 remains draft / unmerged. No production merge / release is authorized.


## Candy Atelier v8 — material identity and score-reactive evolution

- The value-2 sugar pearl now has a sculpted shell silhouette, inset shell line, micro-sugar highlights and a deeper grounded bevel; it should read as a crafted confection rather than a generic sphere.
- Values 4, 8, 16 and 32–64 use separate wafer, radial hard-candy, folded taffy and cut-jelly signatures. Crystal tiers use different cuts rather than a shared octagon; 1024 is the gold rarity tier and 2048 is a 16-point crown prism with an inset diamond facet.
- Companion presentation scales its creature, orbit, lighting and shadow across the five score stages. The late-run environment shifts its ambient palette at stages 4 and 5.
- All visual flourishes remain CSS-only and retain a reduced-motion override. Gameplay logic and persistence are not changed.
- This is an implementation iteration, not final art acceptance. Exact-head browser / logic / cross-browser CI, preview deployment and rendered screenshot review are required before requesting visual sign-off.


### v8 verification record

- CSS implementation: `97f0d632481a235abaae291338f9b6bcb0c9bd61`.
- Exact validation head: `8db6c7574399bca930add977020fd9c429557d12`.
- Browser Acceptance: run `47838235496`, SUCCESS, 52 passed (1.5m).
- Web Game Logic: run `47838235526`, SUCCESS.
- Cross-browser: run `47838235821`, Chromium / Firefox / WebKit all SUCCESS.
- Isolated preview deployment: run `47646214394`, attempt 7, SUCCESS; source checkout confirmed the exact validation head above.
- Screenshot evidence: artifact `16068905755`, desktop 1280×720 and mobile 375×812. Mobile board / tile rendering and all five companion stage cards were reviewed.
- Remaining visual gates: capture a genuine 2048 merge / high-tier board state; improve the early-stage environment beyond a mostly light pastel presentation; evolve the companion's silhouette more substantially instead of relying mainly on size, wings, crown and aura. User acceptance remains pending.


### v8 ultimate-merge acceptance

- Added test commit: `e2b6ffe01695825c0e278f575571b7e8abe656fb`.
- The browser acceptance test creates a real 1024 + 1024 merge and checks the ultimate prism clip-path, crown animation, board ultimate-burst class and mobile board bounds.
- Browser Acceptance run `47839296715`: SUCCESS, 53 passed (1.6m); new test passed in 2.2s.
- Cross-browser run `47839285039`: Chromium / Firefox / WebKit all SUCCESS.
- Web Game Logic run `47839285272`: SUCCESS.
- Screenshot artifact `16067638117` includes the full tier board, desktop and mobile evidence. The 2048 tile and mobile layout were visually inspected.
- Remaining sign-off items: improve the companion's underlying silhouette and early-stage world environment; visual acceptance by the user is still pending.


### Preview deployment retry note

- The application build containing v8 CSS was deployed successfully at run `47646214394`, attempt 7, from Candy source `8db6c7574399bca930add977020fd9c429557d12`.
- Attempts 8 and 9 uploaded their Pages artifacts successfully but failed during `actions/deploy-pages@v4` artifact-metadata retrieval. They did not replace the current preview.
- The subsequent branch changes were limited to browser acceptance tests and documentation; the runtime application content in the current preview remains the v8 build from attempt 7.


### v9 companion and world progression

- Companion stage progression now adds distinct SVG silhouette structures at stages 2–5: jelly fins, bonbon shoulder/frill forms, guardian fins/feet and a prism mantle / crest. The original face remains recognizable as the same companion while its body outline changes materially.
- Stage 1–3 receive separate Candy Kingdom environmental palettes; stage 4–5 retain the established late-game palette treatment.
- New SVG transitions honor `prefers-reduced-motion`.
- Validation pending: inspect all five stages at desktop and mobile sizes; confirm no clipping, overlap or board contrast regression; run gameplay, browser acceptance and cross-browser suites.

## v10 implementation record — companion silhouette evolution — 2026-12-09

### Scope
Strengthen the score-reactive companion's five-stage form language so each milestone changes the creature's actual outline. This iteration addresses the v9 review finding that stage forms still looked too similar.

### Runtime behavior
- Stage 1 / Gumdrop: base companion form.
- Stage 2 / Jellybean (score 256): reveal lateral jelly fins and broaden the outline.
- Stage 3 / Bonbon (score 1024): reveal larger bonbon frills.
- Stage 4 / Lolli (score 4096): reveal guardian shoulder fins and lower armor / feet.
- Stage 5 / Prism (score 12000): reveal a large prism mantle, crest and facet details.
- `renderCandyWorld()` continues to set the stage data attributes from the current score; CSS uses these attributes to reveal the corresponding SVG groups.
- Evolution transitions are disabled / reduced under `prefers-reduced-motion: reduce`.

### Verification evidence
- Tested application head: `742e5ddebf2e67a1a834d0f449f9a998ad729e96`.
- Logic workflow: [48090420507](https://github.com/Silence0926/remix-2048/actions/runs/48090420507) — SUCCESS.
- Browser acceptance workflow: [48090420655](https://github.com/Silence0926/remix-2048/actions/runs/48090420655) — SUCCESS.
- Cross-browser workflow: [48090420444](https://github.com/Silence0926/remix-2048/actions/runs/48090420444) — SUCCESS on Chromium, Firefox and WebKit; Firefox passed on the rerun.
- Browser screenshot artifact: `16181526407`; five stage portraits reviewed, alongside desktop and mobile page captures.

### Acceptance status and limitations
- Automated behavior and browser compatibility checks pass on the tested head.
- Stage silhouettes are visibly more differentiated than v9; this is a visual inspection finding, not user sign-off.
- Full theme acceptance remains pending, including tile materials, environment polish, live companion behavior, reduced-motion inspection and physical-device review.
- This entry does not authorize merging PR #31 or changing production. Preview deployment must be performed and verified separately.
