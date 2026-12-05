# Phase 100E — IndexedDB VersionError Classification

**Status:** Isolated implementation and browser regression test. No production storage cutover or schema upgrade.

## Scope

Phase 100D identified that the prototype's open handler collapsed a native IndexedDB `VersionError` into `STORAGE_UNAVAILABLE`. This phase makes the error classification precise without changing the requested database version or touching stored records.

## Implementation

In `web/progress-storage.js`, the open request's `onerror` handler now:

1. Captures the native request error once.
2. Maps `VersionError` to `STORAGE_VERSION_MISMATCH`.
3. Preserves the original DOMException as `StorageError.cause`.
4. Keeps `STORAGE_BLOCKED` for a request that was actually blocked.
5. Keeps `STORAGE_UNAVAILABLE` for other open failures.

No automatic retry, downgrade, database deletion, or data reset is performed.

## Regression coverage

Added a browser test in `web/tests/browser/progress-storage.spec.cjs` that injects a native `VersionError` and verifies:

- error code is `STORAGE_VERSION_MISMATCH`;
- operation is `open`;
- original cause name remains `VersionError`;
- `deleteDatabase()` is never called;
- connection state becomes `failed`.

## Remaining lifecycle work

This is intentionally a narrow correction. It does not yet implement a distinct `versionchange` application event/state, sequential migration registry, staged data migration, or old-client UI recovery. Those remain separate acceptance requirements from Phase 100D.

## Safety boundary

The prototype still requests database version 1 and remains separate from the production LocalStorage v2/v3 save path. No production app code, existing user save, IndexedDB schema, Service Worker, or deployed data was migrated or deleted.
