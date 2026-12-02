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
