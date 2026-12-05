# Phase 100H — In-Flight Transaction During Version Change

**Status:** Browser acceptance test added; all three required CI workflows passed  
**Parent:** Phase 100G edge-case acceptance  
**Branch:** `phase100h/inflight-transaction-versionchange`  
**Scope:** Test-only; no production storage behavior changed

## 1. Objective

Verify the IndexedDB connection lifecycle when a schema upgrade is requested while the existing service has a readwrite transaction in flight.

Calling `IDBDatabase.close()` does not synchronously abort transactions that have already started. It prevents new transactions from being created on that connection and allows existing transactions to finish before the connection is fully closed. The storage adapter must not report a successful checkpoint until its transaction completes, and the upgrade must not be treated as proof that the prior transaction was rolled back.

## 2. Test design

The browser test:

1. Opens a uniquely named disposable Phase 100H database through the isolated storage adapter.
2. Observes creation of the adapter's readwrite transaction without modifying the adapter implementation.
3. Starts a checkpoint write containing a bounded 512 KiB payload.
4. Requests schema version 2 from a second connection and adds a marker object store.
5. Awaits both the checkpoint result and successful upgrade.
6. Opens the upgraded database and verifies that the checkpoint record survived.
7. Verifies the original adapter is in `versionchange`, rejects stale reads with `STORAGE_VERSION_CHANGED`, and emitted exactly one lifecycle event.

## 3. Acceptance criteria

- The in-flight checkpoint reports `committed`; it is not reported as aborted or silently lost.
- The version 2 upgrade completes.
- The upgraded database contains the checkpoint written by the old connection.
- The old adapter remains in the explicit `versionchange` state.
- Further operations through the old adapter fail closed.
- The lifecycle event preserves `oldVersion: 1` and `newVersion: 2`.
- The test does not access production LocalStorage keys or the production database name.

## 4. Safety boundaries

- Test uses a random database name and only its own fixture records.
- No production migration or IndexedDB adoption.
- No LocalStorage v2/v3 changes.
- No database deletion/reset by application code.
- No automatic reopen or retry.
- No user data mutation.

## 5. Validation

The test must pass Web Game Logic Tests, Browser Acceptance Tests, and Chromium/Firefox/WebKit compatibility workflows. A passing CI result establishes behavior only in those automated browser environments; real-device and prolonged multi-tab testing remain separate.

## 6. Validation evidence

All three required GitHub Actions workflows passed on commit `fa5b4dfcd4f2238d13a682410faf61fba0348aee`:

- Web Game Logic Tests — run `47468471254`
- Browser Acceptance Tests — run `47468471197`
- Cross-browser Compatibility — run `47468471290`

This confirms the automated test matrix passed for this commit. It does not establish real-device reliability, long-duration multi-tab behavior, or production migration readiness.

## 7. Next boundary

After this test passes, extend the multi-tab upgrade matrix to cover two simultaneous old clients, one upgrade requester, blocked timeout behavior, and reopening only after the new schema is known. Production migration remains a separate gated project.
