# Phase 95 — Cross-tab Save Consistency

**Status:** Implemented and CI-verified  
**Branch:** `redesign/visual-foundation`  
**Verified application/test commit:** `4994ff7e73c710c151cef85817c0840a6fd03df5`

## 1. Objective

Prevent a progress transaction calculated from an older canonical revision from silently replacing a newer save. Extend the same snapshot discipline to portable-save imports and ensure rollback does not overwrite values written by another actor during the transaction.

## 2. Runtime changes

### 2.1 Canonical snapshot capture

`readUnifiedProgressEnvelope()` now returns the exact raw primary and backup values alongside the validated envelope and source. This gives a caller both the logical revision and the underlying storage snapshot from which it was selected.

### 2.2 Expected-revision validation

`commitUnifiedProgress(payload, expectedRevision)` accepts the revision on which the new payload was based.

- `recordLocalProgress()` passes the revision it read before computing the updated statistics.
- A mismatch sets an explicit conflict state and refuses the commit.
- The pending round-completion journal is retained when the completion cannot be committed.
- The player is told that another tab changed progress and that the latest save should be reviewed before reloading.

Direct callers may omit the optional argument for compatibility; the round-completion path now always supplies it.

### 2.3 Raw snapshot revalidation

Before committing the new primary envelope, the code re-reads both canonical slots and compares them to the original raw snapshot.

When the primary was the selected source, the previous primary is first preserved as the backup and verified. The primary and prepared backup are then rechecked before the new primary is written.

For a first canonical commit, the backup seed is written only if no other value appeared in the backup slot after the initial snapshot.

### 2.4 Portable import transaction protection

Portable import now:

- Rechecks all four canonical slots and the pending-completion journal immediately before starting writes.
- Rechecks each target slot immediately before changing it.
- During rollback, restores only values that still equal this transaction's own written value.
- Leaves a third-party value untouched if it differs from both the transaction's new value and the original snapshot.
- Retries one transient rollback read failure; if the value remains unreadable, it is left untouched and rollback is reported as unverified.

## 3. Regression coverage

Three new logic tests cover:

1. A stale expected revision is rejected without any writes.
2. A newer external primary revision appearing during backup preparation is preserved; the older transaction does not overwrite it.
3. A portable import interrupted by an external progression update restores only its own active-session writes and preserves the external progression revision.

Existing multi-tab browser tests continue to verify Web Lock ownership: only one same-origin game tab may mutate the active round at a time.

## 4. CI verification

All workflows passed on application/test commit `4994ff7e73c710c151cef85817c0840a6fd03df5`.

| Workflow | Run ID | Result |
|---|---:|---|
| Web Game Logic Tests | `47075588108` | 271 passed, 0 failed |
| Browser Acceptance Tests | `47075587577` | 48 passed, 0 final failures; 1 existing Service Worker update test was flaky on its first attempt and passed on retry |
| Cross-browser Compatibility | `47075587698` | Chromium, Firefox, WebKit passed |

The browser acceptance retry was in `pwa-update-acceptance.spec.cjs`: the browser-managed Service Worker update test observed one worker where it expected two, then passed on the automatic retry. This is recorded as a flaky retry, not represented as a clean no-retry run. The rollback-read-failure browser test passed after the one-retry recovery adjustment.

## 5. Consistency guarantees and limits

This implementation improves optimistic conflict detection but does not turn `localStorage` into a transactional database.

- Web Locks serialize cooperating Remix 2048 tabs that use the same lock protocol.
- Expected revisions and raw snapshot rechecks detect stale application transactions and many external modifications.
- `localStorage` does not expose atomic compare-and-swap. A non-cooperating writer can theoretically modify a key in the tiny interval between the final read and the following write.
- The storage event is asynchronous and remains a detection mechanism, not an atomic locking primitive.
- Full protection against arbitrary concurrent writers would require moving the canonical transaction boundary to a transactional store such as IndexedDB, or requiring every writer to cooperate with the same lock protocol.

No claim is made that this phase provides database-grade serializability against arbitrary scripts or other applications.

## 6. Repository / release state

- Changes are on `redesign/visual-foundation`.
- PR #1 remains open and draft.
- No merge was performed.
- No production deployment was performed.
