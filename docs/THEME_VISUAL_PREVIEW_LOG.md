# Theme Visual Preview Log

## Candy World — redesign iteration 2

- **Review branch:** `preview/theme-candy-visual`
- **Base:** `redesign/visual-foundation`
- **Production branch changed:** No
- **Production deployment changed:** No
- **Review status:** In development; not yet accepted by the user.
- **Preview status:** No durable user-playable hosted preview has been delivered. The earlier CSS-injected browser session was only a temporary inspection and must not be described as a deployed branch preview.

### User feedback driving this iteration

The user rejected the previous direction because the effects were not attractive enough, the theme was not sufficiently recognizable, and the tiles needed a redesign. The earlier implementation was judged to be too close to conventional numbered squares with a pastel recolor.

### Iteration 2 visual specification

Candy World tiles are being redesigned as physical confectionery objects rather than flat color cards:

- Low values: soft jelly bonbons with translucent highlights, rounded candy contours, a raised lower bevel, and distinct strawberry / peach flavor palettes.
- Mid values: saturated gummy pieces with deeper internal shading and stronger dimensional edges.
- High values: hard-candy / spiral-lollipop inspired surfaces with radial striping and rounder silhouettes.
- 1024 and 2048: rare premium candy-gem pieces with a multi-color shell and stronger glow.
- Spawn: a more expressive elastic arrival with blur, rotation, squash, and overshoot.
- Merge: a longer squash-and-stretch fusion with a large expanding sugar ring.
- Spawn feedback: dotted sprinkle ring.
- Board: deeper pink candy tray with a raised rim and stronger depth separation from the tiles.

### Implementation in this iteration

- `web/styles.css`: appended Candy World v2 sculpted tile surfaces, value-specific material palettes, gloss highlights, raised bevels, distinct high-value candy forms, stronger spawn/merge animation, and a raised tray treatment. The fusion animation runs for 680ms; the gameplay animation lock was extended to 740ms so the class is not cleared early.
- Existing gameplay engine and save formats are unchanged.
- Existing production deployment is unchanged.
- No theme has been merged into `main`.

### Verification status

| Check | Result | Evidence / limitation |
|---|---|---|
| CSS source update committed | Pass | Review branch commit |
| Candy tile material redesign authored | Pass | Value-specific CSS rules |
| Spawn / merge effects authored | Pass | Dedicated keyframes and animation selectors |
| Browser rendering of iteration 2 | Pending | Must inspect the actual complete branch build |
| Keyboard / touch gameplay on iteration 2 | Pending | Must test a durable playable preview |
| Automated CI for iteration 2 | Not yet reported | No workflow run was returned for the latest head commit at the time of this check |
| Physical-device acceptance | Pending | Requires user/device review |
| User visual acceptance | Pending | Do not proceed to the next theme before review |

### Acceptance gate

Do not merge into `main`, replace the production theme, or begin the next theme's final visual implementation until the user can play this Candy World build and explicitly accepts its visual direction.


## User visual review — item 01

- **Review item:** Overall tile silhouette / shape language
- **User selection:** **E — Mixed design**
- **User feedback (original):** “更精致一点的话能做到吗？目前已经可以了，但毕竟要吸引人”
- **Interpretation:** The current direction is acceptable as a baseline, but the final art direction must be more polished and compelling. This is approval of the mixed-shape direction only, not final acceptance of the entire Candy World theme or permission to merge.
- **Implementation guidance:**
  - Use a deliberate mix of jelly bonbons, candy-shaped pieces, lollipops, and faceted candy gems across tile tiers.
  - Refine silhouettes, edge treatment, bevels, material response, highlights, reflections, shadows, and micro-detail.
  - Make each tile tier visually distinctive while preserving legibility and gameplay readability.
  - Match spawn, merge, and combo feedback to the physical material; avoid relying only on generic scale animations.
- **Next review:** Item 02 — number typography / numeral treatment.
- **Production impact:** None. This review does not authorize merging PR #22 or changing production.

## User visual review — item 02

- **Review item:** Number typography / numeral treatment
- **User selection:** **E — Mixed typography**
- **User feedback (original):** “数字必须清晰易读，同时有糖果质感。”
- **Interpretation:** Numeral treatment may vary with tile tier and confectionery material, but immediate readability is mandatory. Candy styling must enhance, not obscure, the value.
- **Implementation guidance:**
  - Keep numerals high-contrast and legible at all supported board sizes.
  - Integrate candy-like depth, gloss, soft highlights, embossing, or material response without distorting digit recognition.
  - Allow tier-specific treatment while maintaining a coherent typographic system.
- **Next review:** Item 03 — tile material / surface finish.
- **Production impact:** None. This review does not authorize merging PR #22 or changing production.


## User visual review — item 03

- **Review item:** Tile materials / surface finish
- **User selection:** **E — Mixed materials by tile tier**
- **User feedback (original):** “希望材质有真实的光泽、厚度和细节，不要只是平面渐变。”
- **Interpretation:** Materials should read as tangible confectionery, with dimensional construction and convincing surface response; flat color gradients alone are insufficient.
- **Implementation guidance:**
  - Assign distinct material families to different tile tiers, coordinated with the mixed silhouette system.
  - Add visible thickness, bevels, layered edges, highlights, reflections, shadows, and material-specific micro-details.
  - Use translucency/refraction for jelly, polished reflections for hard candy, soft diffuse response for marshmallow, and crisp facets for sugar crystal where appropriate.
  - Preserve strong numeral contrast and avoid visual clutter.
- **Next review:** Item 04 — visual differentiation between tile values.
- **Production impact:** None. This review does not authorize merging PR #22 or changing production.

## User visual review — item 04

- **Review item:** Visual differentiation and progression across tile values
- **User selection:** **E — Comprehensive progression**
- **User feedback (original):** “数字越高，糖果应该越华丽、越稀有，2048 要有明显的终极奖励感。”
- **Interpretation:** Progression must be multi-dimensional, not a simple hue shift. Higher values should feel increasingly elaborate and rare, culminating in a distinctive 2048 reward.
- **Implementation guidance:**
  - Progressively evolve silhouette, material, ornamentation, lighting, and rarity cues.
  - Keep low-value tiles charming and readable; reserve stronger visual complexity for higher tiers.
  - Give 1024 and especially 2048 a clearly premium, celebratory identity.
  - Ensure the 2048 tile is visually unmistakable without compromising board readability.
- **Next review:** Item 05 — board / cell design.
- **Production impact:** None. This review does not authorize merging PR #22 or changing production.


## User visual review — item 05

- **Review item:** Board / cell design
- **User selection:** **E — Hybrid board design**
- **User feedback (original):** “棋盘也需要有立体感和精致边框，但不能让背景抢走方块的注意力。我希望背景是动态的，或者可以放个小宠物或是什么生物在旁边当局积分越高其成长越惊人。”
- **Interpretation:** The board should combine a refined candy tray foundation with selective cream / glass / candy-world details. It needs dimensional depth and a polished frame, while the playfield remains the visual priority. The surrounding environment may be animated, and a companion creature beside the board is a strong candidate feature.
- **New companion-system direction:** A small pet / creature can accompany the player and visibly evolve as the current game score increases. Its growth should become increasingly impressive at higher scores. Treat this as a proposed Candy World feature requiring its own design and gameplay-readability review; do not let it obscure the board or tiles.
- **Implementation guidance:**
  - Give the board a dimensional tray structure, refined border, layered edge highlights, and restrained supporting decoration.
  - Keep background motion low-contrast and peripheral so it does not distract from tile recognition.
  - Explore a score-reactive companion with clear growth stages, expressive idle animations, and a memorable high-score evolution.
  - Ensure the companion's position and animation do not interfere with board interaction, responsive layouts, or accessibility.
- **Next review:** Item 06 — background / environment visual direction.
- **Production impact:** None. This review does not authorize merging PR #22 or changing production.


## User visual review — item 06

- **Review item:** Animated background / environment
- **User selection:** **E — Complete animated Candy World**
- **User feedback (original):** “希望背景有持续的动态，例如漂浮糖果、光点、云朵，宠物可以在旁边活动，积分越高环境也可以逐渐变化。”
- **Interpretation:** The environment should feel alive through continuous, layered ambient motion, with the companion visibly inhabiting the space. The world itself should respond to score progression.
- **Implementation guidance:**
  - Build a cohesive candy-world environment combining sky, kingdom, and presentation-stage elements.
  - Include restrained continuous motion such as floating candies, drifting clouds, sparkles, and ambient light.
  - Let the companion move and idle in a designated peripheral area without obscuring gameplay.
  - Progressively evolve environmental elements with the current run's score, creating a sense of journey and achievement.
  - Preserve board contrast, performance, reduced-motion accessibility, and responsive layout.
- **Next review:** Item 07 — tile spawn animation.
- **Production impact:** None. This review does not authorize merging PR #22 or changing production.


## User visual review — item 07

- **Review item:** Tile spawn animation
- **User selection:** **E — Mixed, material-aware spawn animation**
- **User feedback (original):** “希望新糖果出现时有明显的弹出感和漂亮的粒子效果，但不能拖慢游戏。”
- **Interpretation:** New tiles should have a satisfying, clearly visible entrance with attractive particles, while input responsiveness and game pacing remain immediate.
- **Implementation guidance:**
  - Select spawn motion according to tile material and tier: jelly bounce, candy burst, magical condensation, or a restrained spin where appropriate.
  - Use a crisp scale / squash-and-stretch entrance with polished particle accents.
  - Keep animation duration short and non-blocking; never delay the next player input solely for visual flourish.
  - Respect reduced-motion settings and avoid excessive particle load on mobile devices.
- **Next review:** Item 08 — tile merge animation.
- **Production impact:** None. This review does not authorize merging PR #22 or changing production.


## User visual review — item 08

- **Review item:** Tile merge animation
- **User selection:** **E — Tier-based mixed fusion**
- **User feedback (original):** “希望合并有明显的融合过程和冲击感，尤其高等级糖果合并时更华丽。”
- **Interpretation:** A merge must read as a complete physical / magical fusion event, not a simple pop or scale change. Its impact and visual complexity should increase with the resulting tile's tier.
- **Implementation guidance:**
  - Use tier- and material-aware fusion choreography: show the two source candies reacting, compressing / stretching or releasing energy, then visibly combining into the resulting candy.
  - Give the fusion a clear impact beat, such as a restrained shockwave, sugar particles, light burst, or material-specific effect.
  - Escalate the spectacle for high-tier merges; reserve the strongest refraction, glow, ornamentation, and celebratory impact for rare tiers.
  - Keep the resulting numeral immediately readable, preserve board clarity, and respect reduced-motion and mobile performance.
  - The effect must remain responsive and must not block subsequent player input.
- **Next review:** Item 09 — combo / high-score feedback.
- **Production impact:** None. This review does not authorize merging PR #22 or changing production.

## User visual review — item 09

- **Review item:** Combo / high-score feedback
- **User selection:** **E — Complete combination**
- **User feedback:** User confirmed the default E selection.
- **Interpretation:** Combo and high-score events should trigger a coordinated response across the interface and Candy World environment, rather than relying on a counter alone.
- **Implementation guidance:**
  - Show a clear combo counter / multiplier with candy-styled typography and escalating emphasis as the chain grows.
  - Add tiered particle celebrations, such as candy fragments, stars, sparkles, and confetti, with intensity scaled to the achievement.
  - Make the companion react to combos and milestones through expressive actions, growth cues, or special abilities, without obstructing gameplay.
  - Let the environment respond to major combos and high-score milestones through lighting, sky, kingdom, and ambient animation changes.
  - Distinguish ordinary combo feedback from major milestones / new records; reserve the most elaborate celebration for meaningful achievements.
  - Preserve numeral readability, board focus, responsive performance, reduced-motion support, and immediate input responsiveness.
- **Next review:** Item 10 — win / lose and overall game atmosphere.
- **Production impact:** None. This review does not authorize merging PR #22 or changing production.

## User visual review — item 10

- **Review item:** Victory, defeat, and overall game atmosphere
- **User selection:** **E — Complete combination**
- **User feedback:** User selected E.
- **Interpretation:** End-state presentation should complete the Candy World experience through coordinated celebration / story beats, companion behavior, and environment transitions. Victory, defeat, new records, and the 2048 ultimate merge should remain visually distinct events.
- **Implementation guidance:**
  - Create distinct, polished sequences for victory, defeat, new records, and the 2048 ultimate merge; do not reuse one generic overlay for every event.
  - Combine celebratory effects, concise story-like presentation, companion reactions, and responsive world-environment changes.
  - Make victory feel rewarding and grand; make defeat gentle and encouraging rather than punitive, with a clear path to restart.
  - Give the companion meaningful end-state behavior, including celebration on success and supportive behavior after defeat.
  - Coordinate lighting, ambient motion, particles, and sound-ready visual cues with each state while preserving user control.
  - Keep all sequences skippable or brief, avoid blocking restart / gameplay controls, and respect reduced-motion settings and mobile performance.
- **Review milestone:** All 10 Candy World visual review items have now been selected. Consolidate the accepted direction into an implementation specification, then implement and test a genuinely playable Candy World preview for user visual acceptance.
- **Production impact:** None. This review does not authorize merging PR #22 or changing production.


## Automated verification update — 2026-12-06

- **Tested commit:** `6656c9244a4707cedbd9d16dbd57792ca444e6d1`
- **Branch:** `implementation/candy-world-complete`
- **Web Game Logic Tests:** PASS — [run 47637146279](https://github.com/Silence0926/remix-2048/actions/runs/47637146279)
- **Browser Acceptance Tests:** PASS — [run 47637146275](https://github.com/Silence0926/remix-2048/actions/runs/47637146275)
- **Cross-browser Compatibility:** PASS — [run 47637146284](https://github.com/Silence0926/remix-2048/actions/runs/47637146284)
- **Specific regression addressed:** Companion growth dimensions are animated with a 400ms CSS transition. The browser test previously sampled computed width immediately after changing stages and could observe an intermediate width. It now polls until the expected computed width is reached (up to 1.5s), then checks desktop and mobile stage sizes.
- **Interpretation:** The three automated suites pass on this commit. This verifies automated gameplay, browser acceptance, and cross-browser checks represented by those workflows; it does not constitute visual acceptance by the user, physical-device acceptance, or a hosted playable preview.
- **Production impact:** None. No merge to `main`; no production deployment.
- **Next work:** Deliver an isolated, durable playable preview, then address the remaining visual gap: tile silhouettes/materials must look like distinct confectionery forms rather than mostly similar rounded squares. Capture and inspect actual desktop/mobile renders before asking for visual acceptance.


## Automated verification update — Candy tile silhouette pass

- **Tested commit:** `adbb089a9f1fd2df9f4c1643f1ab7b40f61b581e`
- **Branch:** `implementation/candy-world-complete`
- **Web Game Logic Tests:** PASS — [run 47639197614](https://github.com/Silence0926/remix-2048/actions/runs/47639197614)
- **Browser Acceptance Tests:** PASS — [run 47639197538](https://github.com/Silence0926/remix-2048/actions/runs/47639197538)
- **Cross-browser Compatibility:** PASS — [run 47639197547](https://github.com/Silence0926/remix-2048/actions/runs/47639197547)
- **Change under test:** Added value-tier-specific candy silhouettes (jelly/bonbon, wrapped-candy, polygonal crystal, round hard-candy, and ultimate prism profiles) while retaining tier color/material treatments.
- **Scope of evidence:** These automated suites pass; they do not prove the silhouettes are visually attractive or sufficiently distinct at actual device sizes. Human visual acceptance remains pending.
- **Production impact:** None. Feature branch only; no merge and no deployment.


## Automated verification update — latest Candy World branch commit

- **Tested commit:** `e20341bc330d2657c8a5f84068cc251ba1bdcbe4`
- **Branch:** `implementation/candy-world-complete`
- **Web Game Logic Tests:** PASS — [run 47644554458](https://github.com/Silence0926/remix-2048/actions/runs/47644554458)
- **Browser Acceptance Tests:** PASS — [run 47644554448](https://github.com/Silence0926/remix-2048/actions/runs/47644554448)
- **Cross-browser Compatibility:** PASS — [run 47644554463](https://github.com/Silence0926/remix-2048/actions/runs/47644554463)
- **Interpretation:** All three automated suites pass on the latest branch commit. This still does not replace visual review or physical-device testing.
- **Production impact:** None. PR #23 remains open and unmerged.

## Isolated preview deployment investigation — 2026-12-06

- **Workflow:** `.github/workflows/deploy-preview.yml` on `main`.
- **Run 47644571352:** Assembly failed because the workflow checked out the implementation branch into `redesign/` but attempted to copy from `preview/web/`. This was a workflow path mismatch, not an application failure.
- **Run 47644617442:** Checkout and artifact assembly succeeded; the Pages artifact was uploaded (artifact ID `15985696690`), but `actions/deploy-pages@v4` reported `Deployment failed, try again later.` The job did not publish a confirmed preview URL.
- **Safety observation:** The preview workflow currently uses the same `github-pages` environment and `github-pages` concurrency group as the production Pages workflow. This is not a sufficiently isolated deployment boundary and must be corrected before another attempt.
- **Hosting constraint:** The official `actions/deploy-pages@v4` `preview: true` input is documented as alpha and not publicly available; it is not a viable assumption for this repository.
- **Decision:** Do not retry a deployment to the production Pages site as a workaround. Establish a genuinely separate preview hosting target or dedicated Pages repository, then verify the resulting URL and that the production URL remains unchanged.
- **Production impact:** No successful preview deployment was reported. PR #23 remains unmerged. The existing production deployment workflow was not modified by this investigation.


## Preview deployment safety correction — 2026-12-06

- **Root cause confirmed from run 47644617442 logs:** The preview artifact assembled and uploaded successfully (artifact ID `15985696690`), but the workflow then called `actions/deploy-pages@v4` with `preview: false`. GitHub attempted to create a Pages deployment for commit `cd48fbed61e7ff353523e035fb551265e8ec7674` and returned `Deployment failed, try again later.` No preview URL was confirmed.
- **Important correction:** This was not a confirmed isolated Pages deployment. The action targeted the repository's regular Pages endpoint and used the `github-pages` concurrency group/environment. It must not be described as an independent hosting environment.
- **Safety change:** Main-branch workflow `.github/workflows/deploy-preview.yml` was changed in commit `6998f5bfe6c3767633dc764a341480c5ea1d3ec8` to build and upload a seven-day review artifact only. It no longer requests Pages write / OIDC permissions, no longer uses the production Pages environment/concurrency group, and no longer calls `actions/deploy-pages`.
- **Current limitation:** A GitHub Actions artifact is downloadable but is not a public, directly playable website. A separate hosting target is still required before providing a browser-playable preview URL.
- **Production safety:** The existing `deploy-pages.yml` workflow and production Pages content were not modified. PR #23 remains open and unmerged.


## Verification after preview safety correction — 2026-12-06

- **Candy World branch commit:** `8f7e7ca0f1d0854a7e767596761f5d2690d006b4`
- **Web Game Logic Tests:** PASS — [run 47644794790](https://github.com/Silence0926/remix-2048/actions/runs/47644794790)
- **Browser Acceptance Tests:** PASS — [run 47644794617](https://github.com/Silence0926/remix-2048/actions/runs/47644794617)
- **Cross-browser Compatibility:** PASS — [run 47644794618](https://github.com/Silence0926/remix-2048/actions/runs/47644794618)
- **Artifact-only workflow:** PASS — [run 47644981573](https://github.com/Silence0926/remix-2048/actions/runs/47644981573), on main commit `6998f5bf`. This verifies static-site assembly and artifact upload, not hosted playability.
- **Production impact:** No Pages deployment was performed by the corrected preview workflow. Production deployment workflow was not changed.


## Candy World visual rebuild — 2026-12-07

- Reason: User rejected the hosted preview as worse than the previous version and clarified that the delivered work had not met the accepted visual requirements. This is treated as a delivery-quality failure, not as excessive user scope.
- Audit: Generic Candy theme gradients overrode tier-specific material identity; the previous silhouette pass mainly changed outlines; the companion remained a simple vector prototype. Automated tests had not measured visual quality.
- Tile + board rebuild: https://github.com/Silence0926/remix-2048/commit/628e88790f508015a08aaa757da23bde5f041929 adds tier-specific layered candy materials (specular highlight, shaded body, recessed edge and cast shadow), a raised tray rim and shallow board perspective. The 2048 tile receives a separate opalescent prism treatment.
- Companion redraw: https://github.com/Silence0926/remix-2048/commit/8b7e503a4b68b42ea3e85ec1f404362998e8df79 replaces the basic blob mascot with a more dimensional sugar-sprite SVG and retains the existing score-stage accessory hooks.
- Automated status: Logic tests passed for the tile-material commit (run 47759834070). Browser acceptance (47759834202) and cross-browser compatibility (47759834129) were still running when this record was written. The later mascot commit still requires its own CI confirmation.
- Acceptance: Actual rendered desktop/mobile review and user visual acceptance remain pending. No production merge or release is authorized.


## Candy Atelier v3 and refreshed preview deployment — 2026-12-07

- Commit `774f87149e0f36560a8bfec34a32d880ca12264a`: replaced the flat ambient composition with a layered confectionery scene, detailed lollipop forms and striped candy accents; deepened the board tray, made empty wells recede, and refined the per-tier candy material treatment including the 2048 prism.
- Visual audit of the prior browser report exposed a real weakness: the page read like a pastel dashboard and the board wells dominated as empty soft shapes. This pass targets scene depth, board hierarchy and material contrast instead of adding more feature widgets.
- Previous commit `d7eba134593596ed0bf27e9de6d13ac03f5dfb5a` passed logic, browser acceptance and cross-browser workflows (runs 47760001370, 47760001381, 47760001420). These results predate v3 and must not be represented as tests of `774f871`.
- Preview deployment was rerun successfully: [workflow run 47646214394, attempt 2](https://github.com/Silence0926/remix-2048/actions/runs/47646214394). Deployment logs confirm the Candy source checked out at `774f87149e0f36560a8bfec34a32d880ca12264a` and Pages deployment succeeded.
- Preview URL: https://silence0926.github.io/remix-2048/candy-world-preview/
- Root production and `/legacy/` are preserved by the deployment assembly. Candy preview service-worker cache prefix remains isolated.
- Latest CSS commit still needs a fresh browser run and human visual inspection. User acceptance remains PENDING; no production merge/release is authorized.


## Browser-evidence correction and Candy Atelier v4 — 2026-12-07

- Latest implementation PR head before v4: `351398c2acb19cbfafb0b8a5ab40641d5c476fb4`.
- Fresh workflow runs for that exact PR head all completed successfully:
  - [Browser Acceptance Tests run 47802079333](https://github.com/Silence0926/remix-2048/actions/runs/47802079333)
  - [Web Game Logic Tests run 47802078253](https://github.com/Silence0926/remix-2048/actions/runs/47802078253)
  - [Cross-browser Compatibility run 47802078441](https://github.com/Silence0926/remix-2048/actions/runs/47802078441), with Chromium, Firefox and WebKit jobs all successful.
- Important qualification: the browser report artifact `16050683642` contains a failed attempt for the real Service Worker two-tab update test. The failure timed out waiting for the active worker to advance from version 1 to version 2. The workflow's final conclusion is success, but the report exposes a retry/flakiness signal; this must be investigated and not hidden behind the green status.
- Rendered screenshot review of that exact PR head confirmed that the visual target was still not met: background candy ornaments competed with the board, empty wells remained too bright and dominant, and the occupied tile read as a smooth pastel bubble rather than a clearly tactile confection. Automated success does not override this visual finding.
- New corrective CSS commit: `a4c525e6bdd2209b75cc93a76a3fafaf5e5f4cc0` (Candy Atelier v4). It reduces the size/opacity of background ornaments, strengthens the board tray hierarchy, makes empty wells recede, and adds value-specific material patterning for pearl, wafer, taffy, jelly, sugar crystal and 2048 prism tiers.
- v4 is not yet browser-tested or visually accepted. Its commit must receive fresh CI and a fresh rendered screenshot review before calling the result improved.
- Preview deployment URL remains `https://silence0926.github.io/remix-2048/candy-world-preview/`; the existing deployed preview currently predates v4 until a new deployment is confirmed.
- PR #23 remains open, draft and unmerged. Production remains unchanged. No production merge or release is authorized.


## v4 preview redeployment — 2026-12-07

- Preview workflow run `47646214394`, rerun attempt 3, completed SUCCESS.
- Deployment job `146650933636` checked out Candy branch head `50f8fa5e6dc229bbfe06df098afdcf96932eff53`, which includes the v4 CSS commit `a4c525e6bdd2209b75cc93a76a3fafaf5e5f4cc0` and its implementation / visual audit documentation.
- Preview route redeployed: https://silence0926.github.io/remix-2048/candy-world-preview/
- This confirms the deployment job completed against the latest branch head. It does not replace the missing v4 browser regression run or human visual acceptance.
- PR #23 remains open / draft / unmerged; production merge and release remain unauthorized.


## v4 screenshot findings and Candy Atelier v5 — 2026-12-07

- Inspected the Playwright artifact `16062328744` from workflow run `47825515523`, tied to implementation commit `50f8fa5e6dc229bbfe06df098afdcf96932eff53`.
- The report contains mobile screenshots and companion-stage captures. The 375px mobile gameplay screenshot still showed high-gloss empty wells competing with the occupied tiles; the value-2 tile read as a near-spherical pink bubble. Therefore v4 did not pass visual acceptance.
- Workflow state for that exact commit: logic tests SUCCESS; Chromium, Firefox and WebKit compatibility jobs SUCCESS; full Browser Acceptance job CANCELLED (not PASS). The screenshot artifact exists despite cancellation.
- Corrective commit `51b991af120161608bea5307fd65dd0b936e2563` (Candy Atelier v5): darkens and de-glosses empty wells; changes the value-2 silhouette toward a flattened gumdrop; gives 4 / 8 / 16 / 32 / 64 and crystal tiers more distinct silhouettes and surface patterns; preserves a separate 2048 prism silhouette.
- v5 is not yet browser-tested. The GitHub connector's contents-API commit did not create a new PR workflow run for the v5 commit; no test result is claimed for it.
- Next gates: deploy the latest branch head to isolated preview, run browser acceptance on the exact v5 code, inspect screenshots at mobile and desktop sizes, and resolve the existing Service Worker two-tab update flake. Production remains untouched; PR #23 remains draft and unmerged.


## Candy Atelier v5 exact-commit validation and preview — 2026-12-07

- Exact tested source commit: `44700755f917c45485ab5eeace9c0d39d4a1f67d` (includes Candy Atelier v5).
- Validation was triggered through temporary draft PR #25, then collected and the temporary PR was closed after validation:
  - [Browser Acceptance Tests run 47827999592](https://github.com/Silence0926/remix-2048/actions/runs/47827999592) — SUCCESS.
  - [Web Game Logic Tests run 47827999524](https://github.com/Silence0926/remix-2048/actions/runs/47827999524) — SUCCESS.
  - [Cross-browser Compatibility run 47827999426](https://github.com/Silence0926/remix-2048/actions/runs/47827999426) — Chromium, Firefox and WebKit all SUCCESS.
- Browser artifact `16062438276` inspected. The mobile capture confirms empty wells are now darker and less glossy, so the occupied pieces are more legible. The value-2 tile still reads as a rounded gumdrop / domed candy; visual quality remains subject to user acceptance. Desktop capture still retains the pastel candy environment and companion layout.
- Important test-quality qualification: the browser report includes a failed first attempt in `pwa-update-acceptance.spec.cjs` — the two-tab Service Worker update test timed out after 15 seconds while the controlled worker remained on v1 instead of v2. The workflow eventually concluded SUCCESS after retry, so this test is flaky and not yet robust. Track and fix the underlying fixture/update race before release.
- Latest isolated preview deployment [run 47646214394, attempt 4](https://github.com/Silence0926/remix-2048/actions/runs/47646214394) completed SUCCESS and checked out branch head `44700755f917c45485ab5eeace9c0d39d4a1f67d`.
- Preview URL: https://silence0926.github.io/remix-2048/candy-world-preview/
- PR #25 was temporary validation-only and was closed after CI collection. Main implementation PR #23 remains draft / open / unmerged. Production is unchanged; no release is authorized.


## Service Worker lifecycle test correction — 2026-12-07

- Root test gap located in `web/tests/browser/pwa-update-acceptance.spec.cjs`: the test invoked `registration.update()` and immediately polled the controller version without explicitly observing the registration's update lifecycle. That made the timeout diagnostically ambiguous.
- Test-only correction commit: `87dee839871403eb4bd688e7b65578db6e34ea8d`. The test now registers an `updatefound` observer before calling `update()`, waits for the installing worker to reach `activated`, then separately verifies both existing tabs are controlled by v2 and that origin storage survives.
- Exact-commit CI: [Browser Acceptance run 47829295317](https://github.com/Silence0926/remix-2048/actions/runs/47829295317) — first execution SUCCESS; job log reports **52 passed (1.1m)**, including the two-tab Service Worker update test passing in 1.2s.
- [Web Game Logic run 47829295297](https://github.com/Silence0926/remix-2048/actions/runs/47829295297) — SUCCESS.
- [Cross-browser run 47829295337](https://github.com/Silence0926/remix-2048/actions/runs/47829295337) — Chromium, Firefox and WebKit all SUCCESS.
- A second Browser Acceptance execution of the same exact commit is running to check repeatability. One passing run is encouraging but does not yet prove the flake is eliminated.
- The test change is on the Candy implementation branch; it does not alter the production Service Worker implementation.
- Visual review of v5 mobile capture still shows the number glyph is undersized relative to the tile and the overall scene remains too pale / flat for final visual acceptance. Visual redesign is still required; no claim of finished art direction.
- Temporary validation PR #26 is being used only to trigger CI and will be closed after the repeat run is collected. Main PR #23 remains draft / unmerged.


### Repeat-run note

- A second manual rerun of the same Browser Acceptance job was attempted as a repeatability check, but GitHub Actions cancelled that rerun during the test step (`run_attempt=2`). It is not counted as a pass or failure of the test itself.
- The first execution remains a clean pass: 52/52 browser tests, including the two-tab Service Worker update case. The repeatability check is inconclusive; keep the historical flakiness item open until repeated independent runs pass.
- Temporary validation PR #26 has been closed without merging. No code from it was merged; the lifecycle test commit remains on the implementation branch through PR #23.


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


## Candy Atelier v8 — material identity and score-reactive evolution — 2026-12-07

- Implementation commit: `97f0d632481a235abaae291338f9b6bcb0c9bd61`.
- The value-2 tile is redesigned as a sculpted sugar pearl with a defined shell line, inset gloss and a darker grounded bevel rather than a smooth generic bubble.
- The value tiers now use more distinguishable physical signatures: pressed wafer, radial hard-candy spiral, folded taffy, cut jelly, differentiated crystal silhouettes, premium gold crystal and a multi-cut 2048 crown prism.
- The 2048 tile receives a dedicated 16-point crown silhouette, inset diamond facet, stronger warm halo and a restrained breathing highlight. Numeral contrast remains dark and high-contrast.
- Companion score stages now have a clearer size / lift / shadow progression and increasingly prominent orbit effects. The environment shifts at the final two stages so the world itself responds to the player's run.
- This is a CSS-only presentation pass; game rules, scoring, persistence and input handling are unchanged.
- **Verification status at commit time:** pending fresh exact-head Browser Acceptance, Web Game Logic and Chromium / Firefox / WebKit CI; pending updated preview deployment and screenshot inspection. Do not treat the source changes as visually accepted until reviewed.
- **User acceptance:** pending. **Production merge / release:** not authorized.


### v8 exact-head verification and isolated preview deployment

- Exact tested implementation + documentation head: `8db6c7574399bca930add977020fd9c429557d12`; v8 CSS implementation commit: `97f0d632481a235abaae291338f9b6bcb0c9bd61`.
- Browser Acceptance run [47838235496](https://github.com/Silence0926/remix-2048/actions/runs/47838235496): **SUCCESS, 52 passed (1.5m)**. The two-tab Service Worker update test passed in 1.2s.
- Web Game Logic run [47838235526](https://github.com/Silence0926/remix-2048/actions/runs/47838235526): **SUCCESS**.
- Cross-browser run [47838235821](https://github.com/Silence0926/remix-2048/actions/runs/47838235821): Chromium, Firefox and WebKit jobs all **SUCCESS**.
- Browser screenshot artifact `16068905755` was inspected. The 375×812 mobile capture confirms the redesigned sugar-pearl tile and recessed cocoa board render without breaking the 4×4 layout. The 1280×720 capture confirms the desktop board / page composition renders. Stage captures 1–5 show the companion's milestone presentation; the final stage includes its crown and stronger aura.
- Visual qualification: the preview still has a light illustrated background at early score stages, and the companion retains the same base creature silhouette across stages. v8 improves material cues and scale / aura progression, but it is not final visual sign-off. The 2048 ultimate tile still needs a dedicated rendered screenshot / in-game merge review; the standard acceptance suite does not itself demonstrate that event.
- Isolated preview deployment [run 47646214394, attempt 7](https://github.com/Silence0926/remix-2048/actions/runs/47646214394): **SUCCESS**. Deployment log confirms Candy source checkout `8db6c7574399bca930add977020fd9c429557d12` and preview route `/candy-world-preview/`.
- Preview URL: https://silence0926.github.io/remix-2048/candy-world-preview/
- The deployment workflow assembles the review route separately from the root and `/legacy/` routes and applies the isolated Candy service-worker cache prefix. No production merge or release occurred.
- User visual acceptance remains pending. PR #23 remains draft / unmerged.


### v8 ultimate-merge browser acceptance addendum

- Added browser test commit: `e2b6ffe01695825c0e278f575571b7e8abe656fb`.
- The new test performs a real 1024 + 1024 keyboard merge into 2048, verifies the 2048 tile has a cut-prism clip path and the `candy-ultimate-crown` animation, verifies the board's `candy-ultimate-burst` feedback, and checks that the tile remains within the mobile board bounds.
- [Browser Acceptance run 47839296715](https://github.com/Silence0926/remix-2048/actions/runs/47839296715): **SUCCESS, 53 passed (1.6m)**; the new ultimate-merge test passed in 2.2s.
- [Cross-browser run 47839285039](https://github.com/Silence0926/remix-2048/actions/runs/47839285039): Chromium, Firefox and WebKit all **SUCCESS**.
- [Web Game Logic run 47839285272](https://github.com/Silence0926/remix-2048/actions/runs/47839285272): **SUCCESS**.
- Screenshot artifact `16067638117` reviewed: the 560×561 board-stage capture shows the 2048 prism together with the pearl, wafer, radial hard candy, taffy, jelly and crystal tiers; the 375×812 mobile capture confirms the 4×4 board remains inside the viewport.
- The test demonstrates the 2048 merge / ultimate presentation and layout bounds. It does not establish final aesthetic acceptance; the companion's base silhouette and early-stage pastel environment remain candidates for a further art pass.
- PR #29 was closed without merging after evidence collection. PR #23 remains draft / unmerged.


### Preview deployment retry qualification

- The v8 application source was successfully deployed by run `47646214394`, attempt 7, with Candy checkout `8db6c7574399bca930add977020fd9c429557d12`. This is the deployed v8 CSS / application build currently available at the preview URL.
- After the browser-only acceptance test and documentation commits, deployment attempts 8 and 9 assembled the site successfully and uploaded their Pages artifacts, but `actions/deploy-pages@v4` failed to retrieve artifact metadata. Both logs reported: “Fetching artifact metadata failed” and “No artifacts named ... were found for this workflow run.”
- These are deployment-service / artifact-metadata failures after successful artifact upload, not application build or browser-test failures. The successful attempt-7 deployment remains the current preview. The later branch commits changed browser tests and documentation only; no application runtime files changed after the deployed v8 source.
- Do not claim attempt 8 or 9 deployed. A future deployment retry is required only if the deployed source needs to advance beyond `8db6c7574399bca930add977020fd9c429557d12`.


### v9 — Candy Kingdom companion evolution and environment pass

- Branch: `work/candy-kingdom-evolution-v9`; based on v8 PR head `478fbbb4053fd529b1f26d8a387b8bf24159cd23`.
- Reworked the companion's milestone evolution as layered SVG silhouette additions instead of relying only on scale, hue and accessories:
  - Stage 1: original small gumdrop sprout.
  - Stage 2: jelly side-fins and mint candy details.
  - Stage 3: bonbon shoulder/frill silhouette and radial candy accents.
  - Stage 4: guardian fins plus visible lower sugar-armor / feet shapes.
  - Stage 5: expanded prism mantle and faceted crest.
- Added score-reactive environment palettes for stages 1–3; stages 4–5 retain their established late-game palettes. Board remains the focal point; the environmental changes are page-level gradients rather than high-frequency animated decoration.
- Added reduced-motion handling for the new SVG evolution transitions.
- This is an implementation pass, not a final visual acceptance. It must pass browser / logic / cross-browser checks and be inspected in stage screenshots before being described as complete.

## Candy World v10 — companion silhouette evolution and verification — 2026-12-09

- **Implementation branch:** `work/candy-kingdom-evolution-v10`; review PR [#31](https://github.com/Silence0926/remix-2048/pull/31), still draft / unmerged.
- **Validated implementation head before this documentation update:** `742e5ddebf2e67a1a834d0f449f9a998ad729e96`.
- **Companion evolution:** stage 1 retains the base Gumdrop form; stage 2 adds prominent jelly fins; stage 3 expands the bonbon frills; stage 4 adds a wider guardian silhouette with lower armor / feet; stage 5 adds the large prism mantle, crest and facets. These are structural silhouette changes, not only scale or recolor changes.
- The stage selector remains score-driven through `renderCandyWorld()`; the panel and document stage attributes drive the CSS reveal rules. Existing stage thresholds remain Gumdrop (0), Jellybean (256), Bonbon (1024), Lolli (4096), Prism (12000).
- New evolution transitions honor `prefers-reduced-motion`. No gameplay rules, scoring, persistence or input behavior were intentionally changed.
- **Web Game Logic:** PASS — run [48090420507](https://github.com/Silence0926/remix-2048/actions/runs/48090420507).
- **Browser Acceptance:** PASS — run [48090420655](https://github.com/Silence0926/remix-2048/actions/runs/48090420655).
- **Cross-browser:** PASS — run [48090420444](https://github.com/Silence0926/remix-2048/actions/runs/48090420444); Chromium, Firefox and WebKit all completed successfully. Firefox passed after its cancelled job was rerun.
- **Screenshot evidence:** Browser Acceptance artifact `16181526407`; desktop and mobile captures plus five stage portraits were inspected. The portraits show a progressively broader and more elaborate companion silhouette. Some auxiliary banner captures include the session-restore prompt; the five stage portrait captures remain usable for silhouette comparison.
- **Visual qualification:** v10 materially improves the companion's evolution readability compared with v9. It does not establish final art acceptance. Tile-material quality, full scene polish, companion animation behavior in a live session, and physical-device review remain separate acceptance gates.
- **Preview / production:** This v10 head has not yet been deployed by this record. Production root and `/legacy/` remain unchanged. No merge or production release is authorized.
