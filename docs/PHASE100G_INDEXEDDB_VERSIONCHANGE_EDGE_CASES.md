# Phase 100G — IndexedDB Version-Change Edge-Case Acceptance

**Status:** Test-only validation increment; all three required CI workflows passed  
**Parent implementation:** Phase 100F, commit `17d01b625a817bf4d3277554bd3c1bfc366caa6e`  
**Scope:** Browser acceptance tests for lifecycle cases not directly exercised by Phase 100F

## 1. Purpose

Phase 100F established the core contract for a live IndexedDB connection receiving a schema-upgrade `versionchange` event. This increment extends browser acceptance coverage to database deletion, explicit-close races, and operation without BroadcastChannel.

This phase does not change production application behavior or authorize IndexedDB adoption.

## 2. Added acceptance cases

| Scenario | Expected result |
|---|---|
| Another context requests database deletion | The live connection receives `versionchange`; `newVersion` is exactly `null`; connection closes |
| Read attempted after deletion notification | Operation fails with `STORAGE_VERSION_CHANGED` |
| Service explicitly closes before database deletion | Deletion completes without a stale lifecycle callback; service remains `closed` |
| BroadcastChannel is unavailable | Native IndexedDB lifecycle handling still closes the connection and emits the lifecycle event |

## 3. Safety boundaries

- No database is deleted by the storage service itself.
- The deletion test uses a uniquely named disposable test database created for that browser test.
- No LocalStorage v2/v3 player data is read, changed, or migrated.
- No schema version, migration registry, or production call site is changed.
- BroadcastChannel remains optional; it is not the authority for IndexedDB connection lifecycle.
- The existing Phase 100E `STORAGE_VERSION_MISMATCH` behavior remains unchanged.

## 4. Validation status

The three new cases are automated Playwright browser tests. All three required GitHub Actions workflows passed on commit `9680e7170d0c9fe424eb7b7ee675d1442bcc845a`:

- Web Game Logic Tests — run `47462998595`
- Browser Acceptance Tests — run `47462998517`
- Cross-browser Compatibility — run `47462998614`

Passing these tests does not establish real-device reliability, prove crash recovery, or authorize a production storage cutover.

## 5. Next boundary

The next increment is Phase 100H: a controlled in-flight transaction lifecycle test, followed by a broader IndexedDB multi-tab upgrade matrix. Any migration from LocalStorage v2/v3 remains a separate, explicitly reviewed project with backup, rollback, and data-integrity acceptance criteria.
