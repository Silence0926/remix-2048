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

The multi-tab read-only preview and owner-close/reload handoff are now verified in Chromium CI. Timed-mode freeze/resume and simulated BFCache lifecycle-handler coverage are documented below. These checks do not constitute physical-device QA or a real browser BFCache navigation test. No production merge or deployment was performed.

## Phase 73 — Timed-mode background freeze/resume

A deterministic Playwright clock test verifies that a Timed session is persisted before suspension and reconciled against its absolute deadline after resume:

1. Start Timed mode with a 120-second clock.
2. Advance 2.1 seconds and verify 118 seconds remain.
3. Dispatch the document freeze lifecycle event and verify the active-session snapshot is persisted at 118 seconds.
4. Advance the test clock by five seconds while frozen; the suspended UI remains unchanged.
5. Dispatch resume and verify the deadline reconciliation changes the remaining time to 113 seconds and updates the persisted snapshot.
6. Advance another 1.1 seconds and verify the active countdown continues at 112 seconds.

Validation on runtime/test commit `4ad4b240fedb42c98015176f497be8af65371487`:

- Chromium browser acceptance: **18 passed, 0 failed** ([run 46808478133](https://github.com/Silence0926/remix-2048/actions/runs/46808478133)).
- Node.js regression suite: successful ([run 46808478342](https://github.com/Silence0926/remix-2048/actions/runs/46808478342)).

## Phase 73 — BFCache lifecycle-handler simulation

A browser acceptance test dispatches persisted `pagehide` and `pageshow` lifecycle events to exercise the app's ownership-release and ownership-reacquisition handlers. It verifies that the active round's board and move count are retained and that controls become available again after reacquisition.

**Coverage qualification:** this is a deterministic simulation of the persisted lifecycle events. It does not navigate away and back through a browser-managed back/forward cache, so it must not be interpreted as proof of an actual BFCache hit or cross-browser BFCache behavior.

Validation on commit `d2ca6d700654054d316865146df76bc37472edf6`:

- Chromium browser acceptance: **19 passed, 0 failed** ([run 46809391219](https://github.com/Silence0926/remix-2048/actions/runs/46809391219)).
- Node.js regression suite: successful ([run 46809391245](https://github.com/Silence0926/remix-2048/actions/runs/46809391245)).

The tests cover app-level timer persistence and recovery, plus the ownership lifecycle handlers. Real browser BFCache navigation and physical-device/PWA QA remain separate validation tasks.

### Why real BFCache navigation is not a Playwright CI assertion

An experimental same-origin back-navigation test was attempted. Chromium's DevTools Protocol reported `BackForwardCacheDisabled`, `BackForwardCacheDisabledByCommandLine`, and `BackForwardCacheDisabledForDelegate`. This is consistent with Playwright's documented behavior: Playwright disables BFCache by default, and explicitly enabling it still does not make BFCache restoration supported through `page.goBack()` / `page.goForward()` because those restores bypass the network navigation events on which Playwright's page state depends ([Playwright Page API — goBack](https://playwright.dev/docs/api/class-page)).

Accordingly, the unsupported real-navigation assertion and its fixture were removed. The deterministic lifecycle-handler simulation remains in CI, clearly labeled as a simulation. A genuine BFCache hit should be checked in a normal browser outside Playwright's navigation harness; it is not marked as passed by CI.

## Phase 74 — Offline gameplay and round recovery acceptance

The offline app-shell browser scenario now verifies the full local-play path:

1. Wait until the Service Worker controls the page.
2. Switch the browser context offline and reload the app from the cached shell.
3. Confirm the board and theme controls render.
4. Resume the interrupted round (reload recovery intentionally pauses active sessions) and make a valid keyboard move while still offline.
5. Reload again without restoring network access.
6. Verify the previous round is recovered with the same board and move count, and that it is paused until the player explicitly resumes.

Validation on commit `779fae2e6e378b83deac80e72a5fcdad0f92f763`:

- Chromium browser acceptance: **19 passed, 0 failed** ([run 46809862838](https://github.com/Silence0926/remix-2048/actions/runs/46809862838)).
- Node.js regression suite: **231 passed, 0 failed** ([run 46809862836](https://github.com/Silence0926/remix-2048/actions/runs/46809862836)).

This validates cached-shell startup, offline keyboard gameplay, and active-round recovery using local storage while offline. It does not claim that cloud/leaderboard features work offline; network-backed services remain outside the offline gameplay guarantee.

## Phase 75 — Service Worker upgrade and session integrity

### Lifecycle review

The v43 worker uses `skipWaiting()` during installation and `clients.claim()` during activation. Its install step precaches the complete declared app shell before the install event can complete. Old cache generations are only considered for deletion during activation. Game state remains in versioned Local Storage records, separate from Cache Storage; the active-round record includes a checksum and has a verified backup slot.

### Hardening change

The review identified one activation reliability issue: stale-cache deletion was part of a rejecting `Promise.all()`. If Cache Storage rejected a deletion (for example, due to a storage failure), that rejection could fail the activation event even though the new app shell had already been installed.

The worker was updated to v44:

- Old cache enumeration and deletion are now best-effort.
- A stale cache that cannot be deleted is retained rather than allowing cleanup failure to block activation.
- The new worker still proceeds to claim clients.
- Cache Storage cleanup remains restricted to the `remix2048-web-` namespace; unrelated origin caches are never targeted.
- Cache version v44 is distinct from v43, so the new worker precaches into a fresh cache before activation.

### Automated coverage

New Node.js tests verify:

1. The v42 and v43 caches remain untouched during v44 installation and are only removed during activation.
2. A failed app-shell precache rejects installation and never reaches activation/client claim.
3. A stale-cache deletion failure does not block activation or client claim.
4. Failure to enumerate Cache Storage keys does not block activation.
5. Unrelated cache namespaces remain untouched.

A Chromium browser test simulates the app's Service Worker `controllerchange` update signal, verifies the page reloads, and checks that the exact board and move count are restored. The recovered round remains paused until the player resumes it.

**Coverage qualification:** the controller-change scenario verifies the app's reload-and-recovery behavior, but does not install a second real Service Worker script or claim a real browser-managed update cycle. A true multi-version PWA update remains suitable for a separate browser/device smoke test.

### Validation

All checks passed on final Phase 75 runtime/test commit `f9af85605fce73cdbc83dbb0b9ac6be5d38cf774`:

- Node.js regression suite: **235 passed, 0 failed** ([run 46810711233](https://github.com/Silence0926/remix-2048/actions/runs/46810711233)).
- Chromium browser acceptance: **20 passed, 0 failed** ([run 46810711270](https://github.com/Silence0926/remix-2048/actions/runs/46810711270)).

No Local Storage schema migration was required. The active-session v1 format, backup slot, pending-completion journal, unified progression envelope, and compatibility mirrors were not changed. No production merge or deployment was performed.
