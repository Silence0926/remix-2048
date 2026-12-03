# Phase 57 — Reacquisition Listener Idempotency & Resource Lifecycle

## Scope

- Repeated Web Locks acquisition after BFCache restoration.
- BroadcastChannel lifecycle and reuse.
- Storage-event registration across owner reacquisition.
- Constructor-bound document/window listeners.
- Timer generation tokens and short-lived UI timeouts.
- Browser storage failure boundaries.

## Finding

Each successful call to `initializeSessionOwnership()` previously registered another `window` `storage` listener. The method is intentionally called again after a BFCache restoration when the prior page lifecycle released its Web Lock. The BroadcastChannel was already guarded and reused, but the storage listener was not. Repeated suspend/restore cycles could therefore accumulate duplicate callbacks for the lifetime of the restored document.

## Fix

Added `bindStorageOwnershipListener()`:
- Stores the handler on the game instance.
- Registers it only once.
- Reads the current `sessionOwnership` when the event fires, rather than capturing an outdated ownership state.
- Continues to ignore unrelated storage keys.

Added a deterministic regression test that calls the binder twice, asserts only one listener was installed, and verifies current owner/observer state handling.

## Other lifecycle review

- Constructor-bound document/window listeners are installed once per game instance. The current app does not remount the game instance within the same document, so a generic dispose framework would add complexity without a present lifecycle caller.
- BroadcastChannel is created once and reused after reacquisition; its messaging failure path closes and disables the advisory channel without changing Web Locks ownership.
- Timer stop/restart increments a generation token, making already-queued callbacks inert.
- UI animation and toast timeouts are short-lived and generation/clear guarded where they can outlive a round transition.
- Storage wrappers contain inaccessible storage and operation errors. Canonical progression and completion recovery fail closed when reads cannot be verified; browser profile deletion, site-data clearing, eviction, and private-session teardown can still remove local-only progress.

## Cache and tests

- Service Worker cache namespace advanced to `remix2048-web-v34` because `app.js` changed.
- Service Worker lifecycle tests now expect v34 and verify stale v25–v33 cleanup while preserving unrelated caches.
- Added one idempotent storage-listener regression test.

## Acceptance boundary

The controlled event-target test does not establish real BFCache behavior, actual browser Web Locks scheduling, repeated real-world handoffs, heap/memory profiling, storage revocation recovery, or mobile lifecycle behavior. No real-browser or physical-device QA is claimed.

Backend and legacy leaderboard compatibility files remain untouched. PR #1 remains open/draft/unmerged; production root remains unchanged.
