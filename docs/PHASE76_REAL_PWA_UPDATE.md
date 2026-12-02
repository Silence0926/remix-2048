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
