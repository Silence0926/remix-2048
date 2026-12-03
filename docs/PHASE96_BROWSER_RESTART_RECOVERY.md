# Phase 96 — Browser Restart Recovery

**Status:** Implemented and CI-verified  
**Branch:** `redesign/visual-foundation`  
**Verified application/test commit:** `12e553747fa0f53e374068cfe284cc828787d028`

## 1. Objective

Verify that a pending round-completion journal survives the shutdown of the entire browser process and is recovered after a new browser process starts with the same on-disk browser profile.

This extends the earlier new-tab and reload recovery tests. Closing one tab is not treated as equivalent to restarting the browser.

## 2. Test design

A new Playwright browser acceptance test uses a real Chromium persistent context backed by a temporary on-disk user-data directory:

1. Launch Chromium with a fresh persistent profile.
2. Open Remix 2048 and wait until the active round is saved.
3. Ensure the active-round primary and a known-good backup snapshot exist.
4. Write a valid pending-completion journal to the same origin's localStorage, representing interruption after the journal is durable but before progress commit finishes.
5. Close the persistent context, which shuts down that browser process.
6. Launch a new Chromium process using the exact same user-data directory.
7. Open the application and wait for startup recovery to commit the pending round.
8. Verify the journal is removed, the completion is counted once, and the old active-round snapshots are not restored.
9. Reload again and verify the same completion remains counted exactly once.

The temporary browser profile is removed after the test.

## 3. Verified behavior

The test confirms:

- localStorage survives a full Chromium process shutdown and relaunch when the same persistent profile is reused;
- the pending completion journal is recovered on startup;
- progression records one completed game, one history row, and the expected score;
- the completion ID appears exactly once;
- the pending journal is removed after successful recovery;
- the stale active-round primary and backup are cleared before the app starts a fresh round;
- a subsequent reload does not duplicate the completion.

## 4. CI verification

All three workflows passed on application/test commit `12e553747fa0f53e374068cfe284cc828787d028`:

| Workflow | Run ID | Result |
|---|---:|---|
| Web Game Logic Tests | `47076606126` | 271 passed, 0 failed |
| Browser Acceptance Tests | `47076606074` | 50 passed, 0 failed; no flaky retry |
| Cross-browser Compatibility | `47076606090` | Chromium, Firefox, WebKit passed |

The full browser restart scenario passed in 1.2 seconds in the acceptance run.

## 5. Scope and limitations

This is a controlled browser-process restart test using a persistent Chromium profile. It is stronger than closing a tab or reloading a page, but it does not simulate:

- operating-system crash or power loss during a storage write;
- browser profile deletion or user-selected clear-browsing-data actions;
- storage eviction by the browser or operating system;
- hardware disk failure or filesystem corruption;
- restart behavior in every installed browser/version on physical user devices.

The test demonstrates recovery from a durable pending journal when the same browser profile remains intact. It does not promise recovery after the browser's site data has been deleted or lost.

## 6. Repository / release state

- Changes are on `redesign/visual-foundation`.
- PR #1 remains open and draft.
- No merge was performed.
- No production deployment was performed.
