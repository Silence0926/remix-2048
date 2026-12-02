# Phase 72 — Timed Mode Completion and Recovery

## Findings

The first Phase 72 browser run exposed a lifecycle defect in the Service Worker refresh hook. On a page that had no controller at startup, the initial `controllerchange` event represents the first Service Worker claim, not an update. Reloading on that event interrupted the newly initialized game; active-session recovery correctly restored it paused. This made the baseline browser tests appear to fail: the initial shell showed “Resume”, Pause toggled in the opposite direction, keyboard moves were rejected while paused, and tools were disabled.

## Implementation

- Ignore exactly the first controller claim when the page starts uncontrolled.
- Continue to reload once when an already-controlled page receives a controller replacement.
- Add regression tests for both initial-claim and update paths.
- Bump the Service Worker cache from v42 to v43 because the app shell runtime changed.

## Validation results

All checks passed on runtime/test commit `dad84cb39a5e084f2d926bbc229ff32c92138ebf`:

- Chromium browser acceptance: **16 passed, 0 failed** ([run 46806355525](https://github.com/Silence0926/remix-2048/actions/runs/46806355525)).
- Node.js regression suite: **231 passed, 0 failed** ([run 46806355530](https://github.com/Silence0926/remix-2048/actions/runs/46806355530)).
- Both runs completed successfully against the same commit SHA.

Phase 72's Service Worker first-claim regression is verified. The broader Timed-mode lifecycle review continues into the next phase; these results do not claim physical-device or manual visual QA.

## Scope

No production branch merge or production deployment was performed. Existing active-session recovery semantics remain unchanged: a genuinely interrupted saved round is restored paused.

## Phase 73 — Multi-tab ownership acceptance

A Chromium end-to-end scenario was added for the Web Locks/BroadcastChannel ownership protocol:

1. The first tab acquires exclusive game ownership.
2. A second tab remains read-only and receives live board previews.
3. The owner makes a move; the observer reflects the updated move count.
4. After the owner tab closes, reloading the observer allows it to acquire ownership and recover the same active round.

The first run exposed an assertion that expected the initial ownership notice to remain unchanged after the live-preview handshake. The application correctly replaced it with the more specific live-preview notice. The test was corrected to assert the actual read-only/live-preview state; no application permissions or safeguards were weakened.

Validation on `00e4764cac29e4142347b38df0d818490dced36c`:

- Chromium browser acceptance: **17 passed, 0 failed** ([run 46808317889](https://github.com/Silence0926/remix-2048/actions/runs/46808317889)).
- Node.js regression suite: **231 passed, 0 failed** ([run 46808317794](https://github.com/Silence0926/remix-2048/actions/runs/46808317794)).
- Duplicate workflow executions for the same SHA also completed successfully.

The multi-tab read-only preview and owner-close/reload handoff are now verified in Chromium CI. Background freeze/resume, BFCache, and broader PWA lifecycle coverage remain open work. No production merge or deployment was performed.
