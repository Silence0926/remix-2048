# Phase 49 — Session Initialization & Input Integrity Audit

**Status:** Source-level finding fixed; automated regression coverage added; CI verification pending for the final cache-version commit.  
**Scope:** Redesign branch only. No production deployment or PR merge is authorized by this work.

## 1. Finding

The game correctly guarded most mutating operations through `canMutateSession()`, but the UI change handlers had a small ordering gap:

- `changeMode()` assigned the selected DOM value to `modeName` before `restartGame()` performed its ownership guard.
- `changeSize()` delegated to the guarded restart method, but did not restore the changed select value when the session was still pending or read-only.

This created a transient state-integrity gap while asynchronous Web Locks initialization was unresolved, or if a change event was dispatched against a read-only observer. It did not establish that a saved game had been corrupted, and it did not bypass the engine's guarded move/restart operations.

## 2. Fix

Both handlers now check `canMutateSession()` before changing authoritative game state:

- Non-owner mode changes restore the selector from the current `modeName` and restore the size selector from the current `size`.
- Non-owner size changes restore the size selector from the authoritative game size.
- Neither handler restarts a round when ownership is pending, observer-only, unsupported or recovery-blocked.
- An owning session retains the existing mode/size change behavior.

The Service Worker app-shell cache namespace was bumped from `remix2048-web-v29` to `remix2048-web-v30` because `app.js` changed. The lifecycle test now verifies removal of stale v25–v29 caches while preserving unrelated caches.

## 3. Regression coverage

Three new tests cover:

1. Pending, observer and unsupported sessions cannot change `modeName` or leave a staged mode/size selection behind.
2. Pending, observer and unsupported sessions cannot change the active board size through the size selector.
3. An owning session can still change mode and size.

Existing game-engine, Service Worker and PWA suites remain in the CI run.

## 4. Verification boundary

- These are deterministic Node.js VM regression tests. They prove the handler guard behavior under controlled object state, not the timing or presentation of a real browser UI.
- Actual browser lock acquisition timing, focus/disabled state, keyboard and touch interaction, cross-tab scheduling, offline reload and physical-device behavior remain part of the Phase 48 acceptance matrix.
- No claim of browser-engine or device certification is made.

## 5. Release boundary

- Redesign branch only.
- PR #1 remains open and draft.
- Production root remains unchanged.
- Preview deployment must be refreshed after the final app-shell/cache changes and verified independently.
