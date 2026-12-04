# Phase 100B — Production Service Worker Rollback Acceptance

**Status:** Automated browser acceptance passed. This test does not authorize a production cache-policy change or storage cutover.

## Test implementation

`web/tests/browser/pwa-production-rollback.spec.cjs` loads the actual production `web/service-worker.js` source. The test changes only its cache version constant to simulate a newer app-shell release, then serves the original production worker source again to simulate rollback.

The browser test verifies:

1. Production worker v46 installs and creates `remix2048-web-v46`.
2. A simulated v47 worker activates and removes the previous v46 cache under the current `cleanupOldCaches()` policy.
3. A localStorage marker and legacy progress envelope remain unchanged.
4. A prototype IndexedDB progress record and its SHA-256 descriptor remain unchanged.
5. The original v46 worker can be reinstalled when the network is available; it recreates its cache and removes v47.
6. LocalStorage and IndexedDB records still exist after the rollback.

The fixture page deliberately does not load `app.js`. This isolates the production worker lifecycle from the application's optional controller-change reload behavior. The test is about worker/cache behavior and origin-storage preservation, not gameplay UI restoration.

## Result

Latest verified run on branch commit `de963e073231a780416b44d6149c9db857424ff1`:

- Web Game Logic Tests: 271 passed.
- Browser Acceptance Tests: 116 passed.
- Cross-browser Storage Contract: 43 passed in Chromium, Firefox, and WebKit.

These are GitHub Actions browser tests, not physical-device tests.

## Rollback limitation confirmed

The current worker deletes all older `remix2048-web-*` caches during activation. Therefore:

- The previous app-shell cache is **not** retained for offline rollback.
- An older worker can be reinstalled and can repopulate its cache when network access is available.
- A rollback attempted while offline cannot rely on the old cache still being present.
- This test proves origin LocalStorage and IndexedDB are not deleted by worker activation; it does not prove old app code is compatible with future IndexedDB schemas.

## Required future decision

Before any production storage cutover, choose an explicit app-shell retention policy and define the rollback window. A cache retention change is a separate production behavior change and must be tested and approved independently. Do not treat cache rollback as database rollback, and do not delete legacy LocalStorage saves as part of worker activation.
