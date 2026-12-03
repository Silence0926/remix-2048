# Phase 71 — Deterministic Terminal-State Browser Acceptance

**Date:** 2026-12-01  
**Branch:** `redesign/visual-foundation`  
**Verified code/test head:** `409195d0bd95b36b894e3c9b5ca5f97d312ec497`  
**Scope:** Browser test infrastructure and acceptance tests only. No production runtime changes.

## Objective

Exercise terminal and milestone states in Chromium without adding a production-only state mutation API or relying on random gameplay to reach rare board configurations.

## Deterministic fixture strategy

The browser suite now seeds a valid version-1 active-session recovery record before the app initializes. The fixture uses the same state shape, validation constraints and checksum algorithm as the application's persisted active-round format.

The test fixture is supplied through the browser tab's navigation name and materialized by the test's initialization script before `app.js` runs. This avoids modifying production code and exercises the normal recovery and rendering path.

The fixture is intentionally a valid persisted session, not an arbitrary in-memory mutation.

## Browser tests added

1. **Restored full checkerboard — no valid moves**
   - Seeds a 4×4 checkerboard with no empty cells and no equal orthogonal neighbors.
   - Sets remaining Hammer charges to zero because the game correctly treats a remaining Hammer charge on a breakable tile as a valid recovery action.
   - Reloads through the normal active-session recovery path.
   - Verifies the result dialog appears immediately with reason `No more valid moves` and zero moves recorded.

2. **2048 milestone — round remains playable**
   - Seeds a paused 4×4 round with two adjacent 1024 tiles.
   - Resumes through the normal Pause control and merges them using the keyboard.
   - Verifies a 2048 tile is rendered, the result dialog remains hidden, and gameplay controls remain available.

## Product behavior clarification

The current game treats **2048 as a milestone, not a terminal win condition**. The milestone list includes 2048, and the round continues after that tile is reached. This is consistent with the common “continue playing after 2048” behavior and avoids unexpectedly ending a casual session.

The browser test therefore verifies milestone achievement and continued playability; it does not label 2048 as a completed round or claim a separate victory settlement.

## Verification

### Chromium browser acceptance

- **14 passed, 0 failed**.
- Workflow: [Browser Acceptance Tests — run 46679824030](https://github.com/Silence0926/remix-2048/actions/runs/46679824030).
- A second run on the same exact code/test head also passed: [run 46679840267](https://github.com/Silence0926/remix-2048/actions/runs/46679840267).
- Exact tested head: `409195d0bd95b36b894e3c9b5ca5f97d312ec497`.

The suite includes the Phase 68–71 coverage:
- Core shell, themes, board dimensions, pause/resume, mobile/tablet layout.
- Keyboard movement, Undo, Restart.
- Timed countdown and pause/resume.
- Steps budget, Daily reproducibility, and exact 30th-move settlement.
- Deterministic no-valid-moves settlement.
- 2048 milestone and continued playability.
- Hammer/Freeze/Undo state and charge consistency.
- Manifest, Service Worker activation, and cached app-shell reload while offline.

### Node regression suite

- **230 passed, 0 failed**.
- Workflow: [Web Game Logic Tests — run 46679840466](https://github.com/Silence0926/remix-2048/actions/runs/46679840466).
- Exact tested head: `409195d0bd95b36b894e3c9b5ca5f97d312ec497`.

## Important limitations

Still not certified:
- Timed-mode expiry and journaled completion recovery in a real browser.
- Persistence recovery after process termination, browser restart, quota exhaustion or private-mode storage behavior.
- Live two-tab Web Locks ownership and BroadcastChannel observer synchronization.
- Physical touch hardware, audio output, install prompts, screen-reader output, Firefox, Safari/WebKit, iOS and Android.

The offline test remains limited to cached app-shell reload in a browser context with network disabled.

## Deployment and release

- No production runtime files changed; Service Worker cache remains **v42**.
- No preview refresh was needed for test/documentation-only changes.
- Production root remains unchanged.
- PR #1 remains draft and unmerged.

## Next phase

Proceed to Timed-mode expiry and completion-journal recovery in Chromium, then test that persisted progression is committed exactly once and remains intact after a reload. Continue to keep browser/device limitations explicit.
