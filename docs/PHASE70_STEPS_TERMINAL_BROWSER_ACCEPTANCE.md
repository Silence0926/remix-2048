# Phase 70 — Steps Terminal Settlement Browser Acceptance

**Date:** 2026-12-01  
**Branch:** `redesign/visual-foundation`  
**Verified code/test head:** `c9c330b00b673aa6784d9ae6aefa3f4b928c934d`  
**Scope:** Browser test only; no production runtime changes.

## Objective

Close a key terminal-flow gap identified in Phase 69: verify that Steps mode settles on the exact final permitted successful move, and that the result dialog reports the authoritative terminal reason and move count.

## Test added

Updated `web/tests/browser/gameplay-acceptance.spec.cjs` with:

**Steps mode settles the round on exactly the 30th successful move**

- Emulates reduced-motion preference to keep the browser test fast while still exercising the rendered UI and real event handlers.
- Selects a 6×6 Steps-mode board to provide additional board space during the 30-move sequence.
- Uses keyboard input and checks the rendered move counter after each direction.
- Tries available directions until one successful move is registered; no-op directions do not count toward the budget.
- Verifies the round ends at 30 successful moves.
- Verifies the result dialog is visible, the terminal reason is exactly `Step limit reached`, the final move count is 30, and Pause is disabled after settlement.

This test does not inject game state or add a production-only test hook.

## Verification

### Chromium browser acceptance

- **12 passed, 0 failed**.
- Workflow: [Browser Acceptance Tests — run 46677607295](https://github.com/Silence0926/remix-2048/actions/runs/46677607295)
- A second run on the same exact head also passed: [run 46677620509](https://github.com/Silence0926/remix-2048/actions/runs/46677620509).
- Exact tested head: `c9c330b00b673aa6784d9ae6aefa3f4b928c934d`.

### Node regression suite

- **230 passed, 0 failed**.
- Workflow: [Web Game Logic Tests — run 46677620544](https://github.com/Silence0926/remix-2048/actions/runs/46677620544).
- Exact tested head: `c9c330b00b673aa6784d9ae6aefa3f4b928c934d`.

## What this proves — and does not prove

Proven in Chromium:
- A Steps-mode session can complete 30 successful moves through the normal keyboard/UI path.
- No-op directions do not consume the step budget.
- The final allowed move settles the round with the correct terminal reason and final move count.

Not yet proven:
- Deterministic 2048-tile victory settlement.
- No-valid-moves terminal settlement in the browser.
- Timed-mode expiry settlement and completion-journal recovery in a live browser.
- Modal focus behavior and persisted progression after all terminal reasons.
- Multi-tab, touch hardware, audio, assistive technology and cross-browser/device behavior.

## Deployment and release

- No runtime files changed; Service Worker cache remains **v42**.
- Preview refresh was not required for a test-only change.
- Production root is unchanged.
- PR #1 remains draft and unmerged.

## Next

Continue with deterministic browser coverage for the 2048 milestone (which does not terminate the round), no-valid-moves game over, Timed expiry and post-settlement progression recovery. Prefer deterministic test setup that does not introduce a public or production-only state mutation API.
