# Verification Log

## 2026-12-05 — Remix default-entry migration prepared

- **Repository:** `Silence0926/remix-2048`
- **Target PR:** [#21](https://github.com/Silence0926/remix-2048/pull/21), Draft / open / unmerged
- **Base branch:** `main`
- **Base SHA:** `75cdbd9536e550a1dc8afb49b831ed8906bc8347`
- **Remix source:** `redesign/visual-foundation` at `a7e52e1172fdd6b3100a64b05266eed2965ce5c0`
- **Legacy source:** `main:web/`

### Prior deployment evidence retained

- PR #19 merged to main.
- Pages workflow run [47498836653](https://github.com/Silence0926/remix-2048/actions/runs/47498836653) completed successfully.
- The prior artifact put the legacy app at root and Remix under `/remix-preview/`.
- Live HTTP fetches of both prior routes and Remix static resources returned 200.
- Static source inspection confirmed five Remix theme identifiers and local-only leaderboard guards when no API base is configured.
- Interactive gameplay, browser network trace, and physical-device acceptance remain pending.

### Migration design and checks performed

1. Confirmed current deployment workflow copies `main:web/` to root and `redesign/visual-foundation:web/` to `/remix-preview/`.
2. Confirmed Remix uses relative paths for its manifest, styles, scripts, icons, and service-worker app shell, making root placement the natural deployment target.
3. Confirmed legacy HTML uses relative resource and legal-page links, so copying its web tree under `/legacy/` preserves those path relationships.
4. Identified a critical service-worker issue: the legacy worker previously deleted every Cache Storage entry during activation. That could remove Remix caches on the same origin.
5. Updated the legacy worker to a dedicated `remix2048-legacy-web-` cache prefix and restricted cleanup to that prefix.
6. Designed the combined artifact to place Remix at root, legacy at `/legacy/`, and retain `/remix-preview/` as a redirect to avoid breaking old preview bookmarks.
7. Added an explicit legacy-version link to the generated Remix footer.
8. Added build-time assertions for both app shells, core assets, and the legacy cache namespace.
9. Kept deployment triggers for both `main` and `redesign/visual-foundation`, plus manual dispatch.

### Important compatibility finding

Both applications share the same origin. Source inspection found overlapping LocalStorage keys for at least best score, player name, and API-base preference. This migration does not rewrite or delete LocalStorage. The two apps' save stores are therefore not yet proven independent; key isolation/migration requires a separate compatibility test before claiming full data separation.

### Current result

- **Source and path review:** completed.
- **Service-worker cache isolation change:** implemented in this Draft branch; automated execution still pending.
- **Artifact assembly assertions:** added.
- **Dedicated PR CI workflow:** added at `.github/workflows/test-pages-layout.yml`; it assembles the proposed layout, asserts both app shells and the redirect, checks JavaScript syntax, verifies legacy cache isolation, and checks local HTML references. Workflow execution result is pending.
- **Live root/legacy route verification after migration:** pending merge/deploy approval.
- **Interactive browser acceptance:** pending.
- **Physical-device acceptance:** pending.
- **Production/store release:** not performed.

### Pull request and approval boundary

This change is prepared on `release/remix-default-entry`. It must remain Draft until CI and review evidence are available. No merge or public deployment is performed by this preparation step.

### Next verification steps

1. Run PR checks and fix any workflow or service-worker test failures.
2. Inspect the generated artifact layout.
3. After owner approval and merge, verify root Remix, `/legacy/`, and the old preview redirect.
4. Run interactive gameplay and PWA update checks in a real browser.
5. Test LocalStorage compatibility and confirm no save loss or unintended overwrite.
6. Repeat touch/swipe acceptance on a physical phone/tablet.
7. Record run IDs, deployed SHA, test environment, results, and fixes here.


## 2026-12-05 — Live Remix browser acceptance on the current preview

- **Target tested:** `https://silence0926.github.io/remix-2048/remix-preview/`
- **Environment:** isolated hosted browser session; this is not a physical phone/tablet.
- **Page load:** passed. The page title, board, game controls, progression sections, and legal links rendered.
- **Initial board:** 4×4 grid rendered 16 cell buttons.
- **Theme cycling:** passed. The browser cycled through Ocean Dream, Forest Garden, Sunset Dream, Neon Arcade, Candy World, and back to Ocean Dream; all five theme names were observed.
- **Theme persistence:** passed. After selecting Forest Garden and reloading, the theme control still reported Forest Garden.
- **Grid sizes:** passed. 5×5 rendered 25 cell buttons; 6×6 rendered 36; returning to 4×4 rendered 16.
- **Game modes:** Classic, Timed, Steps, and Daily were each selectable; returning to Classic succeeded.
- **Keyboard movement:** passed. ArrowLeft changed the board; a 4 tile was created by merging two 2 tiles, and a new 2 tile appeared.
- **Undo:** passed. Undo restored the previous board (two 2 tiles in their prior positions) and became disabled again.
- **Pause/resume:** passed in a controlled follow-up. Resume hid the pause overlay and restored the Pause label; subsequent movement was accepted.
- **Reload while paused:** the app reopened with the pause overlay still active and a Resume control. This was observed behavior; whether pause state should persist across reload remains a product decision, not marked as a defect yet.
- **Console:** the browser interaction report did not detect console errors during the initial page inspection.
- **Not tested in this session:** export/import, durable save recovery across browser restarts, runtime network trace, PWA installation/update, actual touch hardware, and legacy route after the proposed migration.

### Interpretation

The current deployed Remix preview passed this round of basic interactive browser smoke tests. This does **not** verify the not-yet-deployed root/legacy migration in PR #21, does not establish physical-device acceptance, and does not constitute store-release approval.


### CI failure found and correction

- First Pages-layout CI attempt: [run 47506155968](https://github.com/Silence0926/remix-2048/actions/runs/47506155968) — failed at the artifact assertion step.
- Root cause: the test workflow checked out the legacy app from `main`, which still contains the pre-migration service worker. The assertion correctly rejected that old worker because it globally deletes Cache Storage entries.
- Corrected the test workflow to assemble the legacy tree from the migration branch, where the isolated cache-prefix fix is present. The production deployment workflow still checks out `main`; after PR #21 is approved and merged, main will contain that fix.
- Added shell tracing and fixed-string assertions to make any subsequent failure easier to locate.
- Corrected test workflow commit: see current head of `release/remix-default-entry`. Re-run result pending.


### Corrected CI result

The corrected Pages-layout validation passed on both push and pull-request events:

- Push run [47506462558](https://github.com/Silence0926/remix-2048/actions/runs/47506462558) — completed / success.
- Pull-request run [47506467255](https://github.com/Silence0926/remix-2048/actions/runs/47506467255) — completed / success.
- Tested commit: `6059267b229df60340cc714d471fe42a33d3a20f`.
- Passed steps: assemble proposed layout; assert root Remix, legacy app and compatibility redirect; syntax-check both app scripts and service workers with Node; verify local HTML references in both root and `/legacy/`.


### Live runtime network and PWA scope check

- **Target:** current deployed Remix preview at `/remix-preview/`.
- **Resource inspection:** no requests containing `localhost` or `127.0.0.1` were observed.
- **Observed resources:** Remix stylesheet, runtime config, app script, manifest, icon, favicon, and Google Fonts CSS.
- **Service Worker:** one registration was observed, scoped to `/remix-preview/`, with script URL `/remix-preview/service-worker.js`.
- **Limit:** this is a resource-entry inspection of the current preview session, not a full long-duration network audit and not evidence about the proposed post-migration root/legacy scopes.


## 2026-12-05 — Remix default migration deployed and live-verified

- **Migration PR:** [#21](https://github.com/Silence0926/remix-2048/pull/21) — merged after owner approval.
- **Merge commit:** `6ad3f2cbdc268dbd99fe3ee629494a14fde6b220`.
- **Deployment workflow:** [run 47508528608](https://github.com/Silence0926/remix-2048/actions/runs/47508528608) — completed / success.
- **Deployment workflow job:** the combined Pages artifact was assembled and uploaded, then the GitHub Pages deployment completed successfully.

### Live route checks

Performed live fetches after the deployment workflow completed:

| Route | HTTP result | Observed result |
|---|---:|---|
| `/` | 200 | New multi-theme Remix app shell and gameplay UI |
| `/legacy/` | 200 | Preserved old single-theme app |
| `/remix-preview/` | 200 | Compatibility route resolved to the root URL; served the new Remix app |

- The root page title is `2048 Remix — A little puzzle break`.
- The root app includes the five-theme selector, 4×4/5×5/6×6 grid choices, Classic/Timed/Steps/Daily modes, Undo/Restart/Pause, Hammer/Freeze, progress sections, save export/import controls, and a Legacy version link.
- The legacy route retains its own game UI, grid/mode controls, theme control, tasks, leaderboard, and legal links.

### Live browser runtime checks

- **Environment:** isolated hosted browser session; not a physical device.
- **Root game render:** passed; 4×4 board exposed 16 accessible cell buttons.
- **Theme interaction:** passed; the theme selector changed from Candy World to Ocean Dream after a click.
- **Root service worker:** active, scope `https://silence0926.github.io/remix-2048/`, script `/service-worker.js`.
- **Legacy app render:** passed; old app title `2048 Remix Web`, 4×4 board, controls, task and leaderboard sections rendered.
- **Service-worker coexistence:** passed in the same browser origin. Both registrations were present and active:
  - Root Remix: scope `https://silence0926.github.io/remix-2048/`, script `/service-worker.js`.
  - Legacy: scope `https://silence0926.github.io/remix-2048/legacy/`, script `/legacy/service-worker.js`.
- The legacy worker's narrower scope and dedicated cache prefix are therefore present in the deployed runtime; this browser check observed both workers active at once without either registration disappearing.
- **Preview compatibility:** the old `/remix-preview/` URL resolved to the root URL in the live fetch metadata and served the new app.
- **Limitations:** this smoke test did not test physical touch/swipe hardware, PWA installation/update flow, storage eviction, cross-version LocalStorage key collision behavior, or long-duration offline use. The two apps still share an origin and some LocalStorage keys; independent save isolation remains unproven.

### Migration status

- **New multi-theme version as default:** deployed and live-verified.
- **Legacy version preserved:** deployed and live-verified at `/legacy/`.
- **Former preview URL:** compatibility path live-verified.
- **Service-worker registration coexistence:** observed and passed.
- **Production web/store readiness:** not yet established. This migration is a default-site deployment, not a Google Play or Apple App Store submission.


### Post-deployment gameplay smoke test on the new root

- **Target:** `https://silence0926.github.io/remix-2048/`.
- **Environment:** isolated hosted browser session; not a physical device.
- **Grid selection:** passed. Selected 5×5 (25 cells), 6×6 (36 cells), and returned to 4×4 (16 cells).
- **Mode selection:** passed. Switched through Timed, Steps, Daily, and back to Classic; the selected mode and board updated.
- **Keyboard move:** passed. ArrowLeft changed the board and spawned a new tile after the move.
- **Undo:** passed. Undo became enabled after the move, restored the prior board state, and became disabled again.
- **Pause/resume:** passed. Pause changed the control to Resume and disabled Hammer/Freeze; Resume restored the Pause control and re-enabled the power-ups.
- **Result:** core grid, mode, keyboard, undo, and pause controls passed this root-route smoke test. No browser interaction error was reported.
- **Limit:** automated hosted-browser interaction does not replace physical keyboard/touch, mobile viewport, assistive-technology, or extended-session testing.


## 2026-12-05 — Initial production/store-readiness audit after default deployment

This is a source/configuration audit, not a production compliance approval.

### Confirmed release blockers

1. **Privacy policy contact placeholder remains.**
   - Reviewed the deployed Remix source at `redesign/visual-foundation:web/privacy.html` and the legacy source at `main:web/privacy.html`.
   - Both still instruct the operator to replace the Contact section with a support email or contact page.
   - The final operator contact channel and the actual data-controller identity have not been supplied/confirmed. Do not publish a store submission with this placeholder.

2. **Leaderboard persistence is conditional and not verified in production.**
   - `render.yaml` sets `LEADERBOARD_DB_FILE=/tmp/remix2048_leaderboard.sqlite3`.
   - The API code uses PostgreSQL only when `DATABASE_URL` is present; otherwise it falls back to SQLite at `LEADERBOARD_DB_FILE`.
   - The Render blueprint declares `DATABASE_URL` with `sync: false`, so a persistent PostgreSQL connection must be explicitly configured in the hosting environment. If it is absent, the configured SQLite fallback is under `/tmp` and is not a durable production data store.
   - No live production API/database configuration, backup, restore, or persistence test has been established in this audit.

3. **Android wrapper is a scaffold, not a release artifact.**
   - `android-wrapper/capacitor.config.ts` identifies the package as `com.remix2048.game` and points Capacitor at the web directory.
   - `android-wrapper/package.json` provides Capacitor add/sync/copy/open commands; it does not contain a completed signed-release build pipeline.
   - No signed AAB, keystore process verification, Play Console internal-test upload, or physical Android-device acceptance evidence is present in the reviewed files.

4. **Store policy and device acceptance remain incomplete.**
   - The existing Android release guide is dated 2026-07-28 and is a procedural checklist, not evidence that the listed steps have been completed.
   - Privacy/Data Safety declarations, content rating, store listing assets, internal test results, and final submission remain unverified.

### Scope distinction

- The new multi-theme web game is now deployed as the public default and has passed the route and core gameplay smoke tests recorded above.
- This does not mean the backend, persistent leaderboard, privacy/legal readiness, PWA install/update lifecycle, Android package, or app-store submission is production-ready.
- No API activation, database migration, operator contact detail, signing key, or store submission was changed as part of this audit.

### Next work

1. Verify whether a production `DATABASE_URL` and persistent database are actually configured before enabling cloud leaderboard.
2. Prepare a complete privacy/terms revision based on the exact data flows and hosting setup; leave operator contact details as an explicit owner input rather than inventing them.
3. Add automated PWA/installability and mobile viewport tests, then test on physical Android hardware when available.
4. Build and validate a signed Android AAB only after the web/API and legal blockers are resolved.


## 2026-12-13 — Remix root deployment and mobile regression discovery

- **Candidate source branch:** `redesign/visual-foundation`
- **Candidate application commit:** `74881f32b371a478295d9f128c9fb381969ec2d1`
- **Deployment workflow commit:** `c08bf115f387aa0b1effb2ca9fd30c3d7ad60199`
- **Pages run:** [#13 / 49059724474](https://github.com/Silence0926/remix-2048/actions/runs/49059724474), success.
- **Live routes:** Remix root `/`; legacy single-theme app `/legacy/`; compatibility route `/remix-preview/`.
- **Live content check:** root returned HTTP 200 and exposed Candy World, multi-theme controls, 4×4/5×5/6×6, Undo/Restart, and the Legacy version link. `/legacy/` returned HTTP 200 with the older single-theme UI. `/remix-preview/` resolved to the new Remix root.
- **Isolated live browser checks:** grid size changes, theme cycling, keyboard merge/spawn, Undo and Restart passed; no JavaScript console errors were reported.
- **Defect found:** at a 390px viewport, Hammer/Freeze action controls exceeded the available width (reported width 492px). This is a real mobile responsive defect; the public site is deployed, but mobile acceptance is not complete.
- **Fix branch / PR:** `fix/mobile-action-tools-overflow`, PR #37. Added constrained mobile grid sizing and a dedicated Playwright regression test. Await CI and live retest before marking resolved.
- **Release interpretation:** successful Pages deployment is not Google Play release readiness, physical-device acceptance, or subjective visual sign-off.


## 2026-12-13 — mobile toolbar fix deployed

- **PR #37:** merged mobile action toolbar overflow fix; commit `467339d3a057ee0a9f7c8b7fc8c0263bdc75f3ad`.
- **PR-head CI:** Browser Acceptance #764, Web Game Logic #1227 and Cross-browser Compatibility #593 all passed on `8edfd7b0cffbe2075aa6db9e88a85dce4e7aa614`.
- **Pages deployment:** [run #15](https://github.com/Silence0926/remix-2048/actions/runs/49060222734) succeeded. It checks out the updated `redesign/visual-foundation` branch and publishes Remix at root with legacy under `/legacy/`.
- **Mobile live fetch:** 390px mobile scrape returned HTTP 200 and included the board and Hammer/Freeze controls. The interactive Firecrawl session was unavailable because the service concurrency limit was reached, so no post-deploy exact DOM width measurement is claimed.
- **Post-merge CI:** Web Game Logic #1228 passed; Browser Acceptance #765 and Cross-browser #594 were still running when this note was written.
- The isolated Playwright regression added by PR #37 explicitly asserts the action row, power-tools group, Hammer and Freeze buttons fit within a 390px viewport.

## Current public status

- Remix multi-theme game: https://silence0926.github.io/remix-2048/
- Legacy single-theme game: https://silence0926.github.io/remix-2048/legacy/
- Google Play: no AAB submitted; no Play Console submission made.
- Candy World user art-direction sign-off: pending.


### Post-merge confirmation
The push workflows on merged application commit `467339d3a057ee0a9f7c8b7fc8c0263bdc75f3ad` have now all completed successfully:
- Browser Acceptance Tests #765 — success.
- Web Game Logic Tests #1228 — success.
- Cross-browser Compatibility #594 — success.
