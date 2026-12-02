# Phase 72 — Timed Mode Completion and Recovery

## Findings

The first Phase 72 browser run exposed a lifecycle defect in the Service Worker refresh hook. On a page that had no controller at startup, the initial `controllerchange` event represents the first Service Worker claim, not an update. Reloading on that event interrupted the newly initialized game; active-session recovery correctly restored it paused. This made the baseline browser tests appear to fail: the initial shell showed “Resume”, Pause toggled in the opposite direction, keyboard moves were rejected while paused, and tools were disabled.

## Implementation

- Ignore exactly the first controller claim when the page starts uncontrolled.
- Continue to reload once when an already-controlled page receives a controller replacement.
- Add regression tests for both initial-claim and update paths.
- Bump the Service Worker cache from v42 to v43 because the app shell runtime changed.

## Validation status

The fix is committed on `redesign/visual-foundation`. Full Chromium and Node CI results are pending; Phase 72 is not marked complete until both pass on the same final runtime revision.

## Scope

No production branch merge or production deployment was performed. Existing active-session recovery semantics remain unchanged: a genuinely interrupted saved round is restored paused.
