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

These are Playwright browser tests and require the existing browser acceptance workflow to execute them. They have not been represented as passed until CI reports actual results.

## Known prototype limitations

- The prototype has no production data-shape adapter yet.
- No actual localStorage migration is performed.
- No multi-tab Web Lock integration is included.
- No cross-browser run has yet been observed for this new test file.
- Quota exhaustion, blocked upgrades, process restart and database deletion remain for later test expansion.
- The structured-clone abort test verifies transaction rollback, not browser quota behavior.

## Release state

- No changes to `web/app.js`, `web/index.html`, Service Worker or production storage behavior.
- No existing save keys are deleted, renamed or rewritten.
- No merge or production deployment.
