# Phase 76 — Real PWA Update & Multi-version Compatibility

**Status:** Test implementation committed; GitHub Actions validation pending at the time this record was written.

## Objective

Move beyond synthetic `controllerchange` dispatch and verify a browser-managed Service Worker update using Chromium's actual installation, update check, activation, and client-claim lifecycle.

## Implemented

Added `web/tests/browser/pwa-update-acceptance.spec.cjs`.

The test starts an isolated ephemeral HTTP server from the Playwright test process. It serves a scoped fixture page and a Service Worker script whose response can be advanced from version 1 to version 2 without changing the script URL.

The scenario:

1. Open a first tab and register/activate Worker v1.
2. Open a second tab under the same origin and scope; verify both tabs are controlled by v1.
3. Write representative active-round and progression records to origin-local `localStorage`.
4. Change the server-served Worker script to v2.
5. Call the browser's native `ServiceWorkerRegistration.update()` concurrently from both tabs, exercising simultaneous update checks against the same registration.
6. Verify both existing tabs are controlled by v2 after `skipWaiting()` and `clients.claim()`.
7. Verify the active-round and progression records remain unchanged in both tabs.
8. Verify v2's cache exists and v1's scoped cache has been removed during activation.

This is a real browser-managed update lifecycle test, not a synthetic event dispatch. It uses an isolated fixture Worker rather than replacing the application's production Worker script, so it validates browser lifecycle semantics and same-origin storage continuity without modifying application runtime behavior.

## Commit

- Test commit: `3bcb2f8226582cff39b026aeea5cf0b8c6c2303e`
- Branch: `redesign/visual-foundation`

## Validation boundary

- The test is included in the existing Chromium Playwright workflow because it matches `web/tests/browser/**/*.spec.cjs`.
- CI result must be recorded after the workflow completes; do not infer success from the commit alone.
- This fixture validates browser-managed v1→v2 update, multi-tab takeover, cache cleanup, and origin-storage preservation.
- It does not yet prove that the actual application page reload handler, game-engine session recovery, or production v44→v45 worker upgrade works end-to-end under a real two-version deployment.
- It does not yet cover failed update installation, offline update recovery, quota failures during install, or real OS-level background suspension.
- Physical mobile/PWA installation checks remain outside this automated Chromium scenario.

## Safety

- The fixture server binds only to loopback on an ephemeral port and is closed after the test.
- No production endpoint, production cache, production Service Worker, or production Pages deployment is changed.
- PR #1 remains draft and unmerged; no release or production deployment is authorized by this phase.

## First CI finding and test correction

The first Chromium run completed with 20 passing tests and this new test failing only at the immediate old-cache-absence assertion. Both tabs had already switched to Worker v2 and origin-local active-round/progression data remained intact. The old v1 cache was still visible at the instant of the assertion.

Cause: the fixture activation handler intentionally starts stale-cache cleanup and `clients.claim()` concurrently. A page can observe the new controller before the independent cache-cleanup promise has finished. The test was asserting cleanup completion at the controller-takeover boundary, which is not a valid ordering assumption for this implementation.

Correction: the cache assertion now polls until v2 exists and v1 is absent. This preserves the actual requirement (eventual cleanup) without changing production runtime code or weakening storage assertions.

- Initial Chromium run: 20 passed, 1 failed; failure was the immediate cache-cleanup timing assertion.
- Corrected test commit: `9b2f88ae5211a1c2196d2844bb4b0b5fcf926e8b`.
- Rerun status: pending; no pass claim until GitHub Actions completes.

## Phase 76-B — Actual application v44→v45 update scenario

Added `web/tests/browser/application-pwa-update-acceptance.spec.cjs`.

Unlike the isolated lifecycle fixture above, this test serves the repository's actual `web/` application files. Its loopback-only HTTP server dynamically changes only the version constant returned for `/service-worker.js`, while serving the real `index.html`, `app.js`, styles, manifest, and icons from the checked-out application.

Scenario:

1. Start the real game under a test origin with the repository's v44 Service Worker.
2. Wait for the real app to become controlled and playable.
3. Make a real keyboard move and capture the rendered board plus active-session storage.
4. Change the served worker cache namespace to v45 and call the browser's native registration update.
5. Let the application's actual `controllerchange` listener reload the page.
6. Verify the real game recovery path restores the same board and move count in its intentionally paused state.
7. Verify the active-session payload and progression record are unchanged.
8. Verify the app's v45 cache exists and its v44 cache is eventually removed.

This exercises the application's own reload/recovery code against a browser-managed Worker update. The test server binds only to loopback on an ephemeral port and does not modify the production Worker source or deployment.

- New application-level test commit: `67d343be83d62ae48c59110d578a8552e77c4252`.
- Cache-migration assertion commit: `c3ecffe30f7b13484a200470addd72aa669815a3`.
- CI result: pending; do not report as passed until the browser workflow completes.

The existing synthetic controllerchange regression test remains useful for a narrow handler test, but this new test is the stronger end-to-end application update check.

## Phase 76-C — Failed app-shell installation and retry

Extended `web/tests/browser/application-pwa-update-acceptance.spec.cjs` with a second real-application scenario.

The loopback fixture can now deliberately return HTTP 503 for `/app.js` while the new worker runs its real `cache.addAll(ASSETS)` install step. The test verifies:

1. The game starts and saves a real active round under v44.
2. The server begins serving v45 but deliberately fails one required app-shell asset.
3. The browser detects and attempts the update; the new worker reaches `redundant` after install failure.
4. The previous v44 worker remains activated and continues controlling the game.
5. The v44 cache remains; no v45 cache is activated; the active board remains unchanged and playable.
6. The fixture restores the app-shell response and a second native update check is issued.
7. The actual app reloads under v45 and recovers the same active round.
8. The v45 cache is present and the old v44 cache is eventually removed.

This is a browser-managed failed-install/retry scenario using the actual application Service Worker source and actual app shell. It is not a quota-exhaustion simulation and does not claim to reproduce every browser storage failure mode.

- Test commit: `53d352f675d05bd1765004ae049ab30955b59164`.
- CI validation: pending.

### Failed-install finding: incomplete candidate cache

The first browser run of the failed-install scenario correctly confirmed that v44 remained active, but it found that a cache named v45 could remain after the new worker's `cache.addAll(ASSETS)` failed. Cache Storage creates the named cache before all assets have been successfully precached; the failed install can therefore leave a partial candidate cache even though that worker never activates.

This is not an active-data-loss defect: v44 remains the controller and its cache remains available. It is nevertheless undesirable cache hygiene and can waste storage.

### Runtime hardening

Updated `web/service-worker.js` so installation now:

1. Opens the candidate cache and precaches all app-shell assets.
2. If precaching fails, attempts to delete only the candidate cache name.
3. Preserves and rethrows the original install error even if candidate cleanup itself fails.
4. Calls `skipWaiting()` only after the full app shell has been precached successfully.

The previous active cache is never deleted during install. Stale-version cleanup remains activation-only.

Updated Node tests verify both successful candidate cleanup and best-effort cleanup failure without masking the original precache error. The real-browser failed-install scenario continues to assert that v44 remains active, the v45 candidate cache is absent after failed install, and a later successful retry updates the actual app and restores the round.

- Runtime fix commit: `f0c0749f82c2d17b62eb1e345c7d5c2b28da8eb1`.
- Node regression test commit: `5690584c3c573b2e094eb5cd0931840c0cff3f51`.
- Final browser/Node validation: pending.

## Phase 76-D — Offline update check and online retry

Added a third real-application scenario to `web/tests/browser/application-pwa-update-acceptance.spec.cjs`.

The scenario saves a live game round under v44, changes the server-served worker to v45, then takes the browser offline before calling the native update check. It verifies that the failed update check does not replace the active v44 controller or remove its cache. The page is reloaded while offline to prove that the cached app shell still starts and restores the saved round. Once connectivity returns, the test retries the update, verifies the application's own reload/recovery path again, and confirms eventual v45 cache activation and v44 cleanup.

This is a browser network-offline simulation in Chromium, not a claim about every mobile operating system's PWA background behavior.

- Offline-retry test commit: `e6ab755d574a293c10f558fb0479eb93cc6f3921`.
- CI validation: pending.

### Offline update-check observation

The first offline-retry browser run showed that Chromium may resolve the `ServiceWorkerRegistration.update()` promise even when the browser is offline and no new worker is installed. Therefore, a resolved update-check promise is not treated as proof that an update activated. The corrected test checks the authoritative runtime state instead: the existing controller remains active, v44 cache remains available, no v45 cache appears, and the cached app shell still restores the round. The test then reconnects and verifies a successful v45 takeover.

- Initial offline assertion was too strict: it assumed an offline update check must reject.
- Corrected test commit: `409a1226dabb4571aa4dac7f99e54f7118a8894d`.
- Final CI validation: pending.

### Offline test race correction

The first offline scenario still observed a v45 candidate cache because the test changed the server's worker response immediately before switching the browser offline. Chromium's automatic background update check could begin in that narrow interval, independently of the explicit `registration.update()` call.

The scenario now switches the browser offline first and only then changes the server-served script. This isolates the intended condition: no network is available at the moment the new worker version becomes available from the server. The assertion continues to verify active controller/cache state rather than interpreting the `update()` promise result as an activation signal.

- Race correction commit: `3929f3514b26c8d8629fd58c3e4c1d63a6d16a88`.
- Final CI validation: pending.

### Offline update identity assertion refinement

The next offline run showed that a v45 cache key can appear while the v44 worker is still active, due to an update job that may have started independently of the explicit test call. A cache key alone therefore cannot identify the controller that currently owns the page.

The fixture now adds a test-only message response to the served worker source so the page can query the actual active controller's cache namespace. The offline test asserts that the controlling worker is still v44 and that its cache remains available. It no longer treats the mere presence of a candidate cache key as proof of activation. The subsequent online retry still requires the active app to reload and confirms v45 controls the page through its resulting cache state.

This instrumentation exists only in the ephemeral test server response; the repository's production Service Worker does not gain a diagnostic message API.
- Test instrumentation update commits: `b83f7586339540423da09a012394792e3e5d4771`, `206e583890a22f4bb1e9661673c7336504cba898`.
- CI validation: pending.

## Phase 76 validation record

The following automated results are confirmed:

| Coverage | Result | Workflow |
|---|---:|---|
| Browser-managed fixture update, two tabs and storage preservation | 22/22 passed | [Run 46811952868](https://github.com/Silence0926/remix-2048/actions/runs/46811952868) |
| Actual application v44→v45 update and failed-install recovery | 23/23 passed | [Run 46812258165](https://github.com/Silence0926/remix-2048/actions/runs/46812258165) |
| Node.js regression suite after install-cache cleanup | 236/236 passed | [Run 46812428745](https://github.com/Silence0926/remix-2048/actions/runs/46812428745) |
| Offline update attempt, offline reload and online retry | 24/24 passed | [Run 46812930316](https://github.com/Silence0926/remix-2048/actions/runs/46812930316) |
| Node.js regression suite including offline-test follow-up | 236/236 passed | [Run 46812920943](https://github.com/Silence0926/remix-2048/actions/runs/46812920943) |

The 24-test Chromium run validates the active worker identity directly via a test-only message added to the ephemeral served Worker. The test proves v44 remains the active controller during the offline scenario, cached gameplay restores, and a later online update upgrades the real app to v45.

These results are automated Chromium CI results. They do not represent physical Android/iOS installation testing or real operating-system background suspension. The latest documentation-only follow-up commit is `e2a66a735216106512decbb5b350acd2b8207fe0`; its own CI rerun was still in progress when this record was prepared.

### Offline retry navigation race correction

A later rerun exposed that the test's explicit offline `page.reload()` could race with the app's own automatic reload if a previously-started Worker update completed at the same time. The browser correctly navigated due to `controllerchange`, causing Playwright's manual reload to be aborted.

The offline update test now checks that the current board remains playable and unchanged while offline, then reconnects and waits for the application's update-triggered navigation. Offline app-shell reload and restoration are already independently covered by the Phase 74 browser acceptance scenario, so duplicating that reload inside this race-sensitive update test was unnecessary.

- Navigation-race correction commit: `5983f42e44e453ed4b67d2a2658eae3869054235`.
- CI validation: pending.

### Final Phase 76-D rerun

After removing the manual offline reload that could collide with an application-triggered controller takeover, the latest complete run passed:

- Chromium browser acceptance: **24 passed, 0 failed** — [Run 46813181051](https://github.com/Silence0926/remix-2048/actions/runs/46813181051).
- Node.js regression suite: **236 passed, 0 failed** — [Run 46813181175](https://github.com/Silence0926/remix-2048/actions/runs/46813181175).
- Validated source/documentation commit: `f111296d8fc6075858f6196140fa30b582f2b49c`.

The offline update scenario now confirms the v44 controller remains authoritative during the offline check, the current game board remains unchanged, and a later online update completes the real v45 application takeover and session restoration. Offline app-shell reload remains covered by the separate Phase 74 acceptance test.

## Phase 76-E — Simultaneous update of the actual game in two tabs

Added a further browser acceptance scenario to `web/tests/browser/application-pwa-update-acceptance.spec.cjs`.

This extends the earlier isolated two-tab fixture to the actual game application:

1. Open the real game in an owner tab and a second read-only observer tab.
2. Make a real game move and verify the observer receives the live board preview.
3. Change the actual app's served Worker from v44 to v45.
4. Invoke native update checks from both tabs concurrently.
5. Verify both pages reload after the real controller replacement.
6. Verify exactly one tab reacquires writable Web Locks ownership and the other remains read-only.
7. Verify both tabs display the same restored board and move count.
8. Query both active controllers through test-only instrumentation and verify both are controlled by v45.

This test is specifically intended to detect multi-tab ownership races or duplicate writable sessions during simultaneous application upgrades.

- Test commit: `c439b7efbd225aa11162406522bf8a4f7e7c3e09`.
- CI validation: pending.

### Actual multi-tab test assertion correction

The first Phase 76-E Chromium run reached the intended observer state, but the test expected the initial notice wording. The app had already completed its live-preview handshake and correctly changed the notice to `Live preview: another tab controls this game. This tab is read-only.`. The assertion has been aligned with that established runtime state; no application behavior or ownership protection was changed.

- Assertion correction commit: `813519be92be6151affb132145aba6d637fd9267`.
- CI validation: pending.

### Phase 76-E validation and fixture timing adjustment

The actual two-tab game update test passed: both tabs upgraded to v45, exactly one tab reacquired writable ownership, and both tabs retained the same restored board and move count.

The first run also exposed a timing-sensitive message timeout in the independent Worker fixture test; its retry passed. The fixture's worker-version message timeout has been increased from 3s to 10s to avoid false failures under a busy CI runner. This changes only the test timeout, not application behavior.

- Actual multi-tab scenario was green in the 25-test Chromium run: [Run 46813561789](https://github.com/Silence0926/remix-2048/actions/runs/46813561789).
- Fixture timeout adjustment commit: `602b8f463e0db1e4cd56e1cc6832666e3a9ba3e3`.
- Final validation after this adjustment: pending.

### Final Phase 76-E validation

The final simultaneous real-application update scenario is green:

- Chromium browser acceptance: **25 passed, 0 failed** — [Run 46813730202](https://github.com/Silence0926/remix-2048/actions/runs/46813730202).
- Node.js regression suite: **236 passed, 0 failed** — [Run 46813730178](https://github.com/Silence0926/remix-2048/actions/runs/46813730178).
- Validated commit: `6980ea5177738bc1526c86c13bf4091fa59657ee`.

The real application test verifies both tabs are controlled by v45 after simultaneous update, exactly one tab owns the writable game session, the other remains read-only, and both display the same restored board and move count.

### Offline update observation hardening

A later full-suite run showed that the application may receive `controllerchange` from an update job already in flight, causing a page navigation during a DOM assertion in the offline test. The test now starts observing main-frame navigation before entering the offline window and verifies the persisted active-session snapshot directly during the offline check. It no longer performs DOM reads or a manual reload while an update-triggered navigation may be pending.

- Test hardening commit: `11ec28f26edef10230b0ea816556258d0d3422d0`.
- CI validation: pending.

### Fixture update-poll timing adjustment

A later full-suite run showed that the independent two-tab Worker fixture can occasionally take longer than Playwright's default 5-second polling window to deliver both controller version messages under concurrent CI load. The fixture test's version polling allowance is now 15 seconds; the message-level timeout remains 10 seconds. The application code is unchanged.

- Polling adjustment commit: `e7047dda6b3805ee9f4b10458990ef20a6ed7122`.
- CI validation: pending.
