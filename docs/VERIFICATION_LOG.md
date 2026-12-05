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
