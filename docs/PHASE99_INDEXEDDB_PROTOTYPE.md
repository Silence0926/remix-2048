# Phase 99 — IndexedDB Prototype

**Status:** Isolated browser prototype added; not integrated into the game runtime  
**Branch:** `phase99/indexeddb-prototype`  
**Base:** Phase 98 feasibility commit `a7e52e1172fdd6b3100a64b05266eed2965ce5c0`

## Scope

This phase introduces an independent IndexedDB adapter at `web/indexeddb-store.js`. It is deliberately not imported by `web/app.js`, is not registered as a service-worker asset, and does not open or mutate the production save database.

The prototype uses its own database name, schema version 1 and a single `records` object store. Its API supports:
- opening a versioned database;
- reading records;
- checkpointing active-session state with a previous snapshot;
- finalizing a pending completion in one readwrite transaction;
- replacing imported canonical save state in one readwrite transaction;
- importing a pre-validated localStorage snapshot once, with migration metadata and no overwrite of existing canonical progress.

## Important boundary

The adapter accepts already-validated progression and migration snapshots. It does not yet call the application's production validators or read production localStorage keys itself. This separation is intentional: Phase 99 validates transaction mechanics without coupling an unproven asynchronous store to the live game.

The prototype's migration helper requires a caller-supplied source digest and a normalized snapshot. It never deletes or modifies localStorage keys. Production integration must add source validation, storage-read failure distinctions, lock ownership and downgrade policy.

## Browser acceptance tests

`web/tests/browser/indexeddb-prototype.spec.cjs` exercises:
1. database creation and versioning;
2. atomic round completion and duplicate completion idempotency;
3. transaction abort after a structured-clone failure, verifying old canonical data remains;
4. additive, idempotent migration and refusal to overwrite existing progress;
5. explicit unavailable-IndexedDB behavior.

**Verified CI result (2026-12-03):** the Browser Acceptance Tests workflow completed successfully on commit `229520980c8cf6ea96590f827c91d8fb2b58e90f`. Playwright reported **55 passed, 0 failed** in Chromium, including the five IndexedDB prototype tests and the existing browser acceptance coverage. The test report artifact was uploaded as `remix-2048-browser-acceptance-report` (artifact ID `15707091233`, retained until 2026-12-17).

## Extended boundary tests (new; awaiting CI)

The current branch adds four additional Playwright cases:
1. A blocked schema upgrade resumes after the older connection closes; the adapter now accepts an explicit positive schema version and an optional `onBlocked` notification callback.
2. Committed data survives closing the database connection and reloading the page.
3. Two tabs concurrently checkpoint active-session state; both the latest snapshot and its predecessor must remain present.
4. Deleting the isolated prototype database and reopening it creates a clean empty database.

These additions are committed but **not yet validated by CI**. They are not production runtime integration.

## Known prototype limitations

- The prototype has no production data-shape adapter yet.
- No actual localStorage migration is performed.
- No multi-tab Web Lock integration is included.
- Cross-browser compatibility workflow completed successfully on the same commit: Chromium, Firefox and WebKit smoke-test jobs all passed. This is compatibility smoke coverage, not a full execution of the IndexedDB acceptance suite in all three engines.
- Quota exhaustion, blocked upgrades, process restart and database deletion remain for later test expansion. Multi-tab concurrency and production data-shape mapping also remain unverified.
- The structured-clone abort test verifies transaction rollback, not browser quota behavior.

## Release state

- No changes to `web/app.js`, `web/index.html`, Service Worker or production storage behavior.
- No existing save keys are deleted, renamed or rewritten.
- No merge or production deployment.

## CI evidence

| Workflow | Run | Result |
|---|---:|---|
| Web Game Logic Tests | [47081552331](https://github.com/Silence0926/remix-2048/actions/runs/47081552331) | 271 passed, 0 failed |
| Browser Acceptance Tests | [47081552310](https://github.com/Silence0926/remix-2048/actions/runs/47081552310) | 55 passed, 0 failed (Chromium) |
| Cross-browser Compatibility | [47081552318](https://github.com/Silence0926/remix-2048/actions/runs/47081552318) | Chromium, Firefox, WebKit smoke jobs passed |

The cross-browser workflow is a smoke test matrix; it should not be interpreted as proof that all IndexedDB acceptance cases ran in every engine.
