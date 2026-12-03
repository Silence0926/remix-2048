# Phase 94 — External Storage Mutation Detection

**Status:** Implemented and CI-verified  
**Branch:** `redesign/visual-foundation`  
**Verified application/test commit:** `3d1fb0cf87a731bbbb2c85b691581190a5fadc1c`  
**Documentation commit:** recorded separately after validation

## 1. Objective

Detect same-origin `localStorage` mutations initiated outside the active game tab. The owner tab must not continue gameplay or write saves after a critical canonical save key is changed or browser storage is cleared by another tab.

This phase is a defensive consistency boundary. It does not attempt to guess which external copy is correct or silently overwrite the external change.

## 2. Audit finding

The previous `bindStorageOwnershipListener()` implementation only displayed a read-only notice for non-owner tabs when the active-session primary key changed. The listener was bound after the tab acquired ownership, so the non-owner branch was not the relevant protection for the active owner. More importantly, the owner did not fail closed when receiving an external storage event.

The previous listener also did not handle `StorageEvent.key === null`, which is the event shape used for `localStorage.clear()`.

## 3. Runtime changes

The owner listener now:

1. Confirms that the event concerns `localStorage` when the browser exposes `event.storageArea`.
2. Treats `event.key === null` as a whole-storage clear/replacement event.
3. Monitors the critical canonical keys:
   - `remix2048_active_session_v1`
   - `remix2048_active_session_backup_v1`
   - canonical progression primary key (`remix2048_progress_v2`)
   - canonical progression backup key (`remix2048_progress_v2_backup`)
   - pending completion journal (`remix2048_pending_completion_v1`)
4. On an external clear or critical-key mutation, invokes the existing recovery-blocking path:
   - marks session recovery as blocked;
   - stops the game timer;
   - disables mutation controls;
   - prevents later session/progress writes through the existing mutation guard;
   - leaves the active Web Lock held, preventing another tab from taking ownership while this tab is in a blocked state;
   - tells the player to check or restore a validated backup before reloading.
5. Preserves the existing read-only observer notice for external active-session changes.

The handler intentionally does not attempt automatic rollback. The external write may be deliberate, and replacing it without user review could destroy the only remaining recoverable copy.

## 4. Browser regression coverage

Three real multi-tab Playwright tests were added:

- **External `localStorage.clear()`:** a second same-origin tab clears storage; the owner receives the clear event and becomes read-only.
- **External canonical active-session removal:** a second tab removes the active-session primary key; the owner blocks further mutation.
- **External canonical progression overwrite:** a second tab changes the progression primary key; the owner blocks further mutation.

The existing cleared-storage startup test remains separate. It verifies the behavior of a reload after storage is already gone; the new tests verify live detection while the owner tab remains open.

## 5. CI verification

All three workflows passed on application/test commit `3d1fb0cf87a731bbbb2c85b691581190a5fadc1c`:

| Workflow | Run ID | Result |
|---|---:|---|
| Web Game Logic Tests | `47071546015` | 268 passed, 0 failed |
| Browser Acceptance Tests | `47071546033` | 49 passed, 0 failed |
| Cross-browser Compatibility | `47071546009` | Chromium, Firefox, WebKit passed |

The browser acceptance run completed without a flaky retry. The first attempt at the new browser tests exposed a JavaScript string-escaping error in the test fixture; that fixture was corrected before the passing run. The initial failure was a test-source syntax error, not a runtime regression.

## 6. Boundaries and remaining risks

This mechanism detects storage events delivered to a currently open same-origin document. It does not provide:

- recovery after all tabs are closed and browser-managed site data is later evicted or cleared;
- detection while the application is not running;
- detection of arbitrary profile-directory deletion or disk-level corruption;
- protection against a malicious same-origin script that can also manipulate the running page;
- proof that an externally changed value is valid or recoverable.

A detected event blocks further writes; it does not restore the prior state. Recovery still depends on a validated portable backup or another verified copy.

## 7. Repository / release state

- Changes are on `redesign/visual-foundation`.
- PR #1 remains open and draft.
- No merge was performed.
- No production deployment was performed.
