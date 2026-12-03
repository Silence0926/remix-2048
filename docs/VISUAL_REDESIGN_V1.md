# 2048 Remix — Visual Foundation V1

This branch introduces the first visual redesign foundation while preserving the existing game engine and legacy score compatibility.

## Visual direction

The interface is organized around the board as the primary focus. The player sees round score, personal best, combo and steps above the board; game actions and tools sit immediately below it. Tasks and tips are secondary content.

## Themes

Theme selection cycles through five complete color systems and persists in local storage:

- Candy World — warm pastel pink and peach.
- Ocean Dream — airy aqua and blue.
- Forest Garden — botanical green.
- Sunset Dream — warm coral and lavender.
- Neon Arcade — dark indigo with luminous accents.

Tile colors are now driven by data-value attributes and theme CSS rather than hard-coded inline styles.

## Asset strategy

The visual foundation intentionally uses CSS gradients, shadows, typography and simple geometric marks. This keeps the first release lightweight and avoids depending on large raster images. Future theme illustrations or decorative assets can be added as optimized SVG or generated image assets when they provide clear value.

## Compatibility notes

- Existing game mechanics, controls, game modes, local storage keys, and legacy leaderboard DOM hooks remain in place.
- Legacy leaderboard controls are moved into a collapsed disclosure section rather than deleted.
- The PWA cache version is incremented to avoid stale styling after deployment.
- This is Phase 1 (visual foundation), not the completed animation and experience redesign.

## Phase 2 — Initial feedback animations

- Changed tiles receive a subtle pop animation.
- Newly spawned tiles use a spring-like scale-in.
- Merge destinations receive a brighter scale pulse and ring accent.
- The combo statistic receives a short pulse when a merge occurs.
- Reduced-motion preferences shorten the animation lock and CSS motion is minimized by the stylesheet.

These are first-pass feedback animations. Full directional movement interpolation and dedicated hammer/freeze effects remain in the next iteration.

## Phase 3 — Round results and tool effects

- Replaced the browser-native `alert()` game-over summary with a branded, accessible dialog.
- Added a replay action that starts a fresh round without changing the existing mode or grid selection behavior.
- Added a brief break/flash effect for Hammer and a frost pulse for Freeze.
- Kept the existing score-record compatibility calls unchanged in this phase.

## Phase 4 — Offline personal progression

- Added local lifetime statistics: completed rounds, total moves, best score, best tile, average score, and total merges.
- Added a bounded recent-round history (latest 20 stored; latest 8 displayed).
- Added seven local achievements: first completed round, 512, 1024, 2048, a 3-merge streak, 50 lifetime merges, and completing Daily mode.
- New records use namespaced localStorage keys: `remix2048_stats_v1`, `remix2048_history_v1`, and `remix2048_achievements_v1`.
- Existing local leaderboard keys and cloud compatibility code are left unchanged.
- Undo snapshots include the per-round merge counter so undone merges are not counted in lifetime totals.
- Data is browser-local and is not synchronized across devices or browsers.

## Phase 5 — Feedback, sound and input accessibility

- Added optional synthesized Web Audio feedback for merges, combo streaks, new tiles, Hammer, Freeze, achievement unlocks and round completion. No audio files or remote assets are required.
- The sound preference persists locally in `remix2048_muted_v1`; the control label and accessible name reflect the current state.
- Textual toast messages remain visible when sound is muted.
- Keyboard shortcuts no longer intercept typing or selection inside input, textarea, select or content-editable controls, and ignore modified shortcut combinations.
- Multi-touch gestures are ignored rather than interpreted as board swipes.
- Added visible keyboard focus styles and a global reduced-motion override for animations and transitions.
- Audio is optional and fails silently if Web Audio is unavailable or blocked; core gameplay does not depend on it.
- Static source checks are not a substitute for testing actual browser audio policies, screen readers, or physical touch devices.

- Bumped the service-worker cache name to `remix2048-web-v3` so clients can install the Phase 5 assets instead of retaining the previous cached bundle.

## Phase 6 — Quality review and automated regression coverage

- Added a dependency-free Node.js test suite at `web/tests/app-engine.test.cjs`. It loads the production game class in an isolated VM context and tests the existing game logic without changing the browser runtime architecture.
- Expanded the suite to 21 regression tests. In addition to merge/movement/game-over/RNG coverage, it now tests complete state snapshot restoration, timed-mode undo timer restart, timer countdown/expiry/pause/cleanup, undo guards while paused/animating, frozen-cell turn countdown, one-time task rewards, and no-op turn invariants.
- Added `.github/workflows/test-web.yml` to run JavaScript syntax checks and the game logic suite on relevant pushes and pull requests.
- Latest GitHub Actions run completed successfully with all 21 tests: [Web Game Logic Tests](https://github.com/Silence0926/remix-2048/actions/runs/46231387038).
- Hardened browser storage access with guarded read/write helpers. If browser storage is blocked or unavailable, reads fall back safely and writes fail without throwing into gameplay. This protects initialization and progression/record writes from storage access exceptions.
- No new runtime dependency was introduced.

### Phase 6 validation boundaries

- Automated tests validate deterministic game-engine methods, not the complete DOM event lifecycle.
- Browser interaction, visual rendering across viewport sizes, actual Web Audio playback, screen-reader behavior, PWA installation/update behavior and physical-device touch behavior remain unverified and require browser/device QA.
- Undo, timer expiry, tool animation timing, progression persistence under real browser quota pressure and full end-to-end round completion remain on the manual QA checklist.
- The legacy leaderboard/backend compatibility code remains untouched.


## Phase 6 — Third quality-review pass

- Found and fixed a game-over edge case: a full board with no directional moves was ending the round even when the player still had Hammer charges and at least one occupied, non-frozen tile that could be broken.
- `checkGameOver()` now treats an available Hammer recovery action as a valid continuation. It still ends the round when Hammer is exhausted or every occupied tile is frozen and therefore unbreakable.
- Added two deterministic regression tests: one verifies that a usable Hammer prevents premature game over; the other verifies that Hammer does not keep an entirely frozen, immovable board alive.
- The automated suite now contains 23 tests. Browser/device QA remains outstanding; these tests validate engine logic only.


## Phase 6 — Fourth quality-review pass

- Reviewed Daily mode initialization and round-completion side effects.
- Added a deterministic regression test proving that restarting Daily mode with the same date seed reproduces the same initial board, generated tasks and RNG state.
- Added an idempotency regression test proving that duplicate round-end calls do not duplicate local progression records, leaderboard writes, online refreshes or final rendering.
- The automated suite now contains 25 tests. These are engine-level tests; browser interaction and device QA remain outstanding.


## Phase 6 — Fifth quality-review pass

- Found a UI-state defect in the restart flow: restarting while paused reset `isPaused` but did not hide the pause overlay, leaving the fresh board visually covered.
- `restartGame()` now explicitly hides the pause mask while resetting the round.
- Added a regression test that simulates restart from a paused state and verifies the overlay is cleared, the new round is unpaused, and the initial two tiles are spawned.
- The automated suite now contains 26 tests. Browser/device QA remains outstanding.


## Phase 6 — Sixth quality-review pass

- Added integration-level engine tests for using Hammer and then undoing: the removed tile, Hammer charge, and one-step undo slot must restore consistently.
- Added the corresponding Freeze/undo test: the temporary frozen-cell marker and Freeze charge must restore, including preservation of any previously frozen cells.
- These tests exercise the actual tool methods and snapshot restoration together, rather than testing snapshot serialization in isolation.
- The suite now contains 28 tests. Browser UI and physical-device testing remain outstanding.


## Phase 6 — Seventh quality-review pass

- Found a Timed-mode fairness issue: Undo restored `remainingTime` from the pre-move snapshot, effectively refunding elapsed time whenever a player undid a move.
- Updated `undoMove()` to preserve the live remaining-time value while restoring the board, score, tasks, tools and RNG state. The timer is stopped before restoration and restarted afterward.
- Added a guard against attempting Undo after the round has ended.
- Added two regression tests covering no time refund and the game-over undo guard. The suite now contains 30 tests; browser/device QA remains outstanding.


## Phase 6 — Eighth quality-review pass

- Found an asynchronous lifecycle race: a delayed animation callback from the previous round could run after Restart and clear `isAnimating` on the new round, potentially unlocking input while a new animation was still active.
- Added a monotonically increasing `animationGeneration` token. Restart invalidates callbacks from prior rounds; move-feedback and Hammer callbacks now verify their generation before changing current-round state.
- Added deterministic regression tests for stale move-animation and Hammer callbacks. The Freeze callback only removes a CSS class from its captured tile node and does not mutate current-round state; it remains a cosmetic callback.
- Automated regression suite expanded to 32 tests. Browser/device QA remains outstanding.


## Phase 6 — Ninth quality-review pass

- Found a terminal-state animation edge case: after a move, `renderAll()` can detect game over and display the results dialog, while the caller would still start that move's feedback animation. The move pipeline now skips animation startup once the round is terminal.
- Found a timer lifecycle race: an interval callback already queued by the browser could run after Restart and decrement the new Timed round. Added a timer-generation token; stopping/restarting a timer invalidates callbacks from its previous generation.
- Added deterministic regression tests for both cases, plus a check that a queued timer callback cannot mutate a finished round.
- These are engine-level tests; browser/device QA remains outstanding.


## Phase 6 — Tenth quality-review pass

- Hardened touch gesture lifecycle: touchend now always clears its pending origin, multi-touch endings cannot leave stale coordinates, and touchcancel explicitly resets the gesture.
- Recognized swipes now cancel the browser's native click and temporarily suppress the synthetic click during capture, preventing a swipe from accidentally activating a selected Hammer/Freeze tile.
- Kept ordinary short taps eligible for normal cell-click behavior.
- Added three deterministic event-handler regression tests for touch cancellation, multi-touch cleanup and swipe-click suppression.
- These tests exercise registered handlers in a simulated event environment; physical-device and real-browser touch QA remains outstanding.

## Phase 6 — Eleventh quality-review pass

- Found a control-state mismatch during move animations: game methods correctly rejected tool, Undo and Pause actions while animating, but the corresponding controls could still appear enabled.
- Updated renderTools() to disable Hammer, Freeze, Undo and Pause while an animation is active.
- Move-feedback animation now refreshes control availability both when the animation starts and when it completes, so controls return to the correct state without waiting for another unrelated render.
- Added two regression tests covering the disabled/enabled control state and animation lifecycle refresh.
- The automated suite now contains 40 tests. Browser/device QA remains outstanding.


## Phase 6 — Twelfth quality-review pass

- Found a stale visual-timeout race in Freeze: if a player freezes a tile, immediately Undoes, then freezes the same tile again, the first 420 ms callback could remove the second Freeze animation early.
- Added per-cell DOM-node animation tokens. A timeout now removes the visual class only if it still owns the latest token for that cell.
- Added a deterministic regression test for Freeze → Undo → Freeze on the same cell, verifying the stale callback cannot clear the newer effect.
- Browser/device visual QA remains outstanding.

## Phase 6 — Thirteenth quality-review pass

- Hardened the tool execution boundary: useHammer() and useFreeze() now independently reject execution when the round is paused, animating, or already over, rather than relying only on the board-click entry point.
- Added two regression tests covering all three invalid states for both tools. They verify that blocked calls do not change the board, consume tool charges, create/replace the Undo snapshot, or proceed into rendering/tile effects.
- The automated suite now contains 43 tests. GitHub Actions passed on commit d775e4f3efb58b58f3b556075d4a3977864901d5 (43 passed, 0 failed).
- Browser/device visual QA remains outstanding.

## Phase 6 — Fourteenth quality-review pass

- Added an end-to-end engine regression test for a score-threshold task completed by a merge: the task reward is included in the score, Undo restores the pre-move score/task state/completion count/merge count/step count, and replaying the same move awards the task reward exactly once again.
- The test also exercises the combo bonus in the same move, so its expected score includes both merge scoring and the combo multiplier before the task reward.
- No production-code change was required in this pass; the existing snapshot/restore path correctly rolls back task progress and its reward.
- GitHub Actions passed on commit e79b5483923f25228a971a2490b3011bdf451f5d: 44 tests passed, 0 failed. JavaScript syntax checks passed.
- Browser/device visual QA remains outstanding.

## Phase 6 — Fifteenth quality-review pass: local progression and persistence integrity

- Hardened lifetime-statistics parsing: malformed JSON, non-object values, missing fields, negative values, non-numeric values, NaN, infinity and unsafe integers now fall back to safe non-negative integer values instead of contaminating displayed totals.
- Preserved the legacy remix2048_best key as a migration/compatibility source. Its value is parsed defensively and merged into the new statistics view; invalid or negative legacy values cannot initialize the personal best as NaN.
- Validated history records before rendering: malformed rows, invalid dates, unsupported game modes and invalid board sizes are discarded. Numeric fields are normalized, and the 20-record storage bound remains in place.
- Achievement storage now accepts only known achievement IDs and removes duplicates/unknown values.
- Local progression writes still use the three established keys for backward compatibility. Since browser localStorage does not provide multi-key transactions, writes now check each result and attempt to roll back earlier writes if a later key fails. A save failure is reported to the player instead of silently presenting the operation as successful.
- Round-end idempotency and the existing Undo boundary remain unchanged: progression is recorded only by the guarded round-completion path, not by ordinary moves or Undo.
- Added seven regression tests for corrupt statistics, legacy best-score migration, malformed history, achievement ID validation, invalid numeric parsing, rollback after a failed write, and successful consistent persistence.
- Latest automated run: https://github.com/Silence0926/remix-2048/actions/runs/46245260842 — 51 passed, 0 failed. The run tested exact head commit 759999eedf059dae505745fc8c25992e0f416eff.
- Rollback is best-effort because browser storage offers no true transaction primitive; if the browser refuses both the original write and rollback writes (for example, under severe quota/storage failure), complete atomicity cannot be guaranteed. Real-browser quota behavior still requires manual QA.

## Phase 6 — Sixteenth quality-review pass: cross-session persistence and recovery

- Added a versioned active-round save at remix2048_active_session_v1. The current round is saved after rendered state changes and pause/resume transitions; Timed mode refreshes the save during each timer tick.
- Startup now validates and attempts to restore a saved round instead of always discarding it by immediately starting a new game. A recovered round opens paused, so the player explicitly resumes it; transient animation state is not restored.
- Timed-mode recovery deducts elapsed wall-clock time since the last save. Expired timed sessions are discarded rather than receiving free time after a reload.
- Added structural validation for save version, timestamp, board dimensions, tile values, game mode, counters, task definitions/completion counts, frozen-cell coordinates/durations, RNG state and milestone values. Malformed or unsupported saves are removed and the game safely starts a fresh round.
- The previous one-move Undo snapshot is intentionally not persisted across reloads. This avoids restoring a stale transient snapshot; Undo remains available for actions performed in the current page session.
- Completed rounds remove the active-session save, preventing a finished round from reappearing after reload. The existing lifetime statistics/history/achievement records remain separate.
- Restored sessions rebuild the board and refresh the legacy online leaderboard display. The service-worker cache was bumped from remix2048-web-v3 to remix2048-web-v4 so the updated recovery code can be fetched as a new app asset set.
- Added ten regression tests for valid/invalid saves, paused recovery, timed elapsed-time deduction, expired sessions, save cleanup, malformed tasks, frozen-cell validation, invalid tile/task counters, and implausible future timestamps.
- Latest automated run: https://github.com/Silence0926/remix-2048/actions/runs/46246424566 — 61 passed, 0 failed. The run tested exact PR head commit 333e646295f2e3fb76f355866628eecc02b26b97.
- Limitations: no real-browser reload, browser-tab crash, PWA lifecycle, multi-device, or storage-quota testing has been performed. Saves are local to the browser profile and are not synchronized across devices. The single-step Undo snapshot is intentionally session-scoped.


## Phase 6 — Seventeenth quality-review pass: runtime reliability and browser lifecycle

- Replaced Timed-mode's callback-countdown assumption with a wall-clock deadline. Timer callbacks now calculate remaining seconds from the deadline, so background-tab throttling cannot silently grant extra game time.
- Timed-mode clock reconciliation runs when the document visibility state changes. The latest state is saved on visibility changes and on the page-hide lifecycle event; returning after the deadline ends the round instead of allowing a delayed interval to preserve stale time.
- Pausing captures the current remaining time before stopping the timer. Resuming creates a new deadline from the preserved remaining time, so paused wall-clock time is not charged.
- Scoped Service Worker cache cleanup to cache names beginning with `remix2048-web-`. Activating this app no longer deletes unrelated Cache Storage entries belonging to other applications on the same origin.
- Changed offline fallback behavior: only navigation requests may fall back to the cached app shell. A missing offline image/script/style now receives an explicit 503 text response rather than incorrectly receiving `index.html`.
- The app cache version is now `remix2048-web-v5`.
- Added five regression tests covering delayed Timed-mode callbacks, expiration while backgrounded, expiry racing with a Pause input, app-only cache cleanup, and correct handling of missing offline assets. Updated existing timer race tests to model elapsed wall-clock time.
- GitHub Actions passed on commit `c923c5b4faa6b15b75844ee2314bf5cee843aaf5`: 66 tests passed, 0 failed. Both push and pull-request workflow runs passed.
- Remaining limitations: browser-tab crash and PWA install/update flows still require real-browser/device testing. Multi-tab active-session coordination is not implemented; two tabs using the same browser profile may overwrite the same active-session save. Browser storage quota and private-mode behavior remain covered only by guarded code and simulated tests, not physical browser QA.

- Additional edge-case fix: if the Timed deadline expires during the Pause button handler, the handler now returns immediately after game-over processing so it cannot reapply a paused state over the finished-round UI.


## Phase 6 — Eighteenth quality-review pass: PWA update consistency and storage failure boundaries

- Added a one-time page reload when the Service Worker `controllerchange` event fires. This makes a page controlled by a newly activated worker reload once, reducing the chance that an already-running document continues using old JavaScript while the new worker serves the updated asset cache.
- The reload handler is guarded so repeated controller-change notifications cannot trigger repeated reload calls within the same document.
- Extended automated coverage for the controller-change handler, blocked storage removal, and active-session save failure caused by unavailable/quota-limited storage. A failed active-session write produces one warning, does not crash gameplay, and does not repeatedly spam the player.
- GitHub Actions passed on exact code/test commit `0e0160f25d53c093c86aff26a3a26de1cdeb242f`: 69 tests passed, 0 failed.
- Multi-tab ownership is deliberately not implemented in this pass. A correct cross-tab lock needs a defined ownership and stale-lock recovery protocol; a naïve localStorage timestamp lock can race during simultaneous startup and incorrectly block a tab after a crash. The active-round key is still shared by tabs in the same browser profile, so concurrent tabs can overwrite one another's save. This remains an explicit limitation pending a separately designed Web Locks/BroadcastChannel strategy and browser-level validation.
- Browser storage quota, private-mode restrictions, browser crash recovery, and PWA update/reload behavior have not been exercised in a real browser/device. The new tests use a simulated environment and do not replace that QA.


## Phase 6 — Nineteenth quality-review pass: Service Worker request isolation and cache lifecycle

- Identified that the previous fetch handler applied cache-first handling to every GET request controlled by the worker. This could cache dynamic same-origin API responses (for example, leaderboard data) as if they were static app assets.
- Restricted interception and Cache Storage writes to same-origin app-shell navigation requests and an explicit allowlist of versioned application assets. Dynamic API requests and cross-origin resources now pass through without being cached by this worker.
- Kept the offline app-shell fallback for navigation requests. A missing allowlisted static asset that cannot be fetched offline returns 503 instead of receiving unrelated HTML.
- Moved `clients.claim()` into the activation event's `waitUntil(Promise.all(...))` lifecycle promise so activation waits for both obsolete app-cache cleanup and client claiming.
- Bumped the cache namespace version from `remix2048-web-v5` to `remix2048-web-v6`.
- Added regression coverage proving same-origin API requests and cross-origin resources are not intercepted, the activation lifecycle awaits client claiming, and unavailable allowlisted assets return 503.
- GitHub Actions passed on exact code/test commit `bb339c8acaa940319b27aa206a59000fda94ab3e`: 71 tests passed, 0 failed. JavaScript syntax checks also passed.
- Limitations: the allowlist intentionally means newly introduced static assets must be added to the Service Worker asset list and accompanied by a cache-version bump. Real-browser PWA update, offline navigation, cache eviction and API freshness still require browser/device QA.


## Phase 6 — Twentieth quality-review pass: Multi-tab session ownership design

### Finding
- The active-round snapshot is stored under one origin-wide localStorage key. Two tabs can restore and mutate independent in-memory boards, then overwrite the same key. The current schema validates data integrity but does not establish writer ownership or resolve concurrent edits.
- A timestamp-only localStorage lease is not a sufficient lock: two tabs can read an expired/missing lease simultaneously and both claim it; suspended tabs can also miss heartbeat deadlines and later resume as stale writers.

### Architecture decision
- Use the Web Locks API as the primary exclusive ownership primitive for the active game session, with a stable origin-scoped lock name such as `remix2048-active-session-v1`. Request the lock with `ifAvailable: true` so a second tab does not queue and unexpectedly take over later.
- A tab that receives no lock must enter an explicit read-only/observer state: it must not restore the active board as a writable game, start a Timed-mode clock, write the active-session key, or record round progression. It should explain that another tab owns the active round.
- Hold the lock for the lifetime of the owning page using a promise that resolves on `pagehide`; release it naturally when the page closes or crashes. Do not persist a lock token in localStorage.
- Use BroadcastChannel only for user-facing coordination messages (owner presence, observer notification, optional request-to-close/refresh). It is not the lock authority and must not override Web Locks ownership.
- Listen for the active-session localStorage `storage` event as a defensive signal. If a non-owner tab observes a new snapshot, it may refresh its read-only preview; it must never write back. The owner ignores its own writes (the browser does not dispatch storage events to the writing document).
- If Web Locks is unavailable, fail safely rather than pretending a localStorage timestamp is an equivalent lock. The fallback should clearly communicate that safe multi-tab editing cannot be guaranteed and should offer a single-tab-only mode; this behavior must be designed and tested before release.

### Implementation sequence / acceptance criteria
1. Introduce a small session-ownership coordinator isolated from the game engine; make lock acquisition asynchronous and gate restore/game startup until ownership outcome is known.
2. Define explicit owner, observer, unsupported-lock and released states. Ensure only the owner can start/resume a game, run Timed mode, use tools/Undo, restart into a writable round, save/remove active-session data, or record round-end progression.
3. Add BroadcastChannel presence messages without treating them as mutual exclusion.
4. Handle `pagehide`, `pageshow`, visibility changes and BFCache restoration without duplicating lock acquisition or timers.
5. Add deterministic unit tests for simultaneous acquisition, unavailable lock, release after pagehide, owner-only writes, observer read-only controls, and owner crash/reacquisition. Add a real-browser two-tab test before declaring this feature complete.
6. Preserve existing active-session schema and legacy leaderboard/backend compatibility.

### Status
- Research and architecture decision documented; production multi-tab locking is not yet implemented.
- The nineteenth-round implementation remains covered by GitHub Actions on exact code/test commit `bb339c8acaa940319b27aa206a59000fda94ab3e`: 71 passed, 0 failed. The subsequent documentation-only update is not a code/test change.
- Draft PR remains open and unmerged. No production deployment or interactive two-tab browser test has been performed.


## Phase 6 — Twenty-first quality-review pass: Initial multi-tab ownership implementation

### Implemented
- Added an asynchronous active-session ownership gate using the browser Web Locks API with the exclusive lock name `remix2048-active-session-v1` and `ifAvailable: true`.
- The game restores or creates a writable round only after the current tab acquires the lock. A tab that cannot acquire it enters an observer/read-only state and is shown an accessible ownership notice.
- Added mutation guards to active-session save/restore, restart, movement, tool activation, cell interaction, pause and round completion. This prevents a non-owner tab from writing the active round or recording round completion.
- Added best-effort BroadcastChannel owner-presence/releasing messages. BroadcastChannel is informational only; Web Locks remains the authority.
- Added a storage-event signal so a non-owner tab can be informed when the active-session snapshot changes.
- Added a pagehide handler that saves only for the owner and releases the Web Lock. The browser also releases the lock when the owning execution context terminates.
- Added styling for the read-only ownership notice and bumped the Service Worker cache to `remix2048-web-v7` for the updated app shell.
- Preserved compatibility with isolated engine test instances that do not construct the browser ownership coordinator.

### Verification
- GitHub Actions passed on exact code commit `74628d3a9bdbf97482fa249417c07a5f69388ffa`: 71 tests passed, 0 failed; JavaScript syntax checks passed.
- The existing 71-test suite is regression coverage for the game engine and prior Service Worker behavior. It does not yet contain dedicated Web Locks concurrency tests.

### Known limitations / next work
- Browsers without Web Locks currently fail closed and display a compatibility notice; a dedicated single-tab fallback is not yet implemented.
- The second tab currently receives a read-only notice rather than a synchronized live board preview.
- Owner takeover after close/crash relies on the browser releasing the Web Lock; a real two-tab/browser crash test remains outstanding.
- BroadcastChannel messages are informational and are not used as proof of ownership.
- The ownership coordinator still needs dedicated deterministic tests for concurrent acquisition, lock release, unsupported API behavior, owner-only writes, observer restrictions and BFCache/page lifecycle.
- Timed-mode suspension, BFCache restoration, and actual PWA multi-tab behavior still require real-browser validation.


## Phase 6 — Twenty-second quality-review pass: Lock coordination and lifecycle hardening

### Engineering changes
- Extracted Web Locks handling into a dedicated `SessionLockCoordinator` with explicit `pending`, `owner`, `observer`, `unsupported` and `released` states.
- The coordinator requests an exclusive origin-scoped lock with `ifAvailable: true`; a contending tab does not queue and unexpectedly become the writer later.
- Added deterministic tests using a controllable exclusive-lock test double:
  - concurrent tab contention grants only one owner;
  - a later tab can acquire after the owner releases;
  - missing Web Locks support fails closed;
  - observer/released states fail the mutation guard;
  - observer tabs cannot read, write or remove the active-session snapshot.
- Added BFCache restoration handling: a page that released its lock during `pagehide` attempts a fresh acquisition on a persisted `pageshow`. It must regain ownership before restoring or creating a writable round.
- Updated the observer notice to instruct users to reload after closing the owning tab; automatic promotion is deliberately not performed.

### Verification
- CI on code commit `bcd6798302ee563e435572d96095b697c33240f5`: 75 tests passed, 0 failed; syntax checks passed.
- CI on exact code/test commit `a85c87fabf3c44cc8ea9c0444d1d0c8005fab9e9`: 76 tests passed, 0 failed; JavaScript syntax checks passed.
- No real-browser two-tab, crash, BFCache or PWA lifecycle test has been performed.

### Remaining limitations
- Observer tabs do not yet receive a live board preview.
- A read-only tab does not automatically retry ownership after the current owner closes; user must reload.
- Web Locks unsupported browsers remain fail-closed; no unsafe localStorage lease fallback is provided.
- Deterministic test doubles validate the coordinator contract but cannot reproduce every browser scheduling, process suspension or BFCache behavior.


## Phase 6 — Twenty-third quality-review pass: Read-only live observer preview

### Implemented
- The owner tab publishes versioned `session-preview` messages over the existing `remix2048-session-v1` BroadcastChannel. The payload contains a timestamp, board size, mode, game snapshot, pause state, animation state and terminal state.
- Observer tabs subscribe to the same channel and render the incoming board, score, tasks, tools and mode status as a live read-only preview. Observer controls are re-disabled after every preview render.
- Added an `observer-ready` handshake. When a read-only tab joins after the owner has already started, the owner immediately sends the current snapshot instead of waiting for the next move.
- Timed mode publishes countdown updates; normal game changes publish through the render cycle.
- Preview messages require protocol version 1, a supported mode, valid board size, valid timestamp and a snapshot that passes the existing active-session validator. Older/out-of-order messages are rejected.
- Owner release and round completion are communicated to observers. These notifications never grant ownership; Web Locks remains the only authority.
- Bumped the Service Worker app-shell cache to `remix2048-web-v8`.

### Verification
- CI on latest production-code commit `d5706e430334ba6327a086ad3aae4880f6ebd7a6`: 79 tests passed, 0 failed; JavaScript syntax checks passed.
- Added tests for malformed protocol messages, stale snapshots, valid observer preview application, read-only enforcement and owner-only publication.
- Automated tests do not replace actual two-tab browser verification. No interactive browser test has been performed.

### Remaining limitations
- Live preview requires BroadcastChannel; browsers without it remain safely read-only but cannot display a synchronized board preview.
- Preview messages are transient and not durable; a newly opened observer receives the latest snapshot through the handshake.
- Network/device synchronization is not provided; this feature is same-origin, same-browser-profile tab coordination only.
- Browser process crashes, suspended tabs, actual BFCache behavior, and message scheduling still require real-browser testing.


## Phase 6 — Twenty-fourth quality-review pass: Browser lifecycle and ownership epochs

### Issues identified and corrected
- Fixed a cross-tab notification defect: previously every tab sent `owner-releasing` on `pagehide`, including read-only observers. Only the lock owner now persists, announces release and releases the coordinator.
- Timed sessions now synchronize their wall-clock deadline before suspension, persist the latest state, and stop the interval during page freeze/page hide.
- Added a resume path for browser page lifecycle `resume` events and visible-tab restoration. A non-paused owner in Timed mode recalculates its deadline, restarts the interval if needed, persists and republishes the preview.
- BFCache `pageshow` recovery is routed through explicit lifecycle handlers and attempts a fresh Web Lock acquisition before restoring a writable session.
- A BroadcastChannel instance is reused across BFCache ownership reacquisition instead of creating duplicate listeners.
- Added a per-owner session epoch ID and monotonic preview revision. Observers accept snapshots only from the currently announced owner epoch and reject stale revisions, reducing the risk of delayed messages from a previous owner overwriting the current preview.
- Late observers now receive an explicit owner-epoch announcement before the initial snapshot. This fixes a handshake edge case where a tab that opened after the owner announcement could reject the owner's first preview because it had not yet learned the owner ID.
- Service Worker app-shell cache namespace bumped to `remix2048-web-v9`.

### Verification
- Added deterministic tests for observer-only pagehide behavior, owner release, timed-state persistence on suspension, BFCache reacquisition gating, stale owner-epoch rejection, late-observer handshake order and Timed-mode resume after freeze.
- CI on final lifecycle/cache code commit `8e7cc98f39e2049b884d72bc679e90dfb89b2d6b`: 86 tests passed, 0 failed; JavaScript syntax checks passed.
- Real-browser BFCache, freeze/resume, process-crash and multi-tab scheduling tests remain outstanding; automated tests validate the implemented contracts but do not reproduce browser lifecycle scheduling.

### Lifecycle policy
- Web Locks remains the only authority for writable ownership.
- A tab that loses or releases ownership does not silently promote itself. It must reacquire the lock through the defined page lifecycle path or a user reload.
- Observer messages are display-only and never authorize writes to the active-session key or progression records.


## Phase 6 — Twenty-fifth quality-review pass: Active-session backup recovery

### Implemented
- Added a second active-session slot: `remix2048_active_session_backup_v1`.
- Before replacing a valid primary snapshot, the game attempts to preserve the previous known-good snapshot in the backup slot.
- Startup recovery validates the primary and backup independently. If the primary is corrupt or invalid but the backup is valid, the game restores the backup and attempts to repair the primary.
- If neither slot contains a valid snapshot, both are cleared and a new round can be initialized.
- Expired Timed-mode recovery clears both slots; it does not grant extra time.
- Terminal rounds clear both primary and backup snapshots so a completed round cannot reappear.
- Service Worker app-shell cache namespace bumped to `remix2048-web-v10`.

### Storage guarantees and limitations
- The backup is best-effort, not a transactional or durable database. Browser quota exhaustion, storage eviction, private-browsing restrictions or device failure can still prevent both writes.
- The backup intentionally represents the previous known-good save, not necessarily the latest in-memory board. A crash may therefore roll the round back to the last successful save.
- localStorage has no atomic multi-key transaction. Primary and backup updates can be interrupted between writes; recovery validates both independently.
- Browser storage remains local to the browser profile and is not cloud-synchronized.

### Verification
- Added regression tests for corrupt-primary/valid-backup fallback, both-copies-invalid cleanup and primary-write failure preserving the backup.
- CI on final code/test commit `b0144956805b257f679e9658f45bc090cf112c85`: 89 tests passed, 0 failed; JavaScript syntax checks passed.

## QA test matrix — status baseline

| Area | Automated coverage | Real-browser/device status |
|---|---|---|
| Game engine and scoring | Covered by Node.js suite | Not manually verified |
| Session schema validation | Covered | Not manually verified |
| Primary/backup save recovery | Covered by Phase 25 tests | Quota exhaustion still needs browser test |
| Multi-tab Web Locks ownership | Coordinator contract covered | Real two-tab test outstanding |
| BroadcastChannel live preview | Protocol and validation covered | Real multi-tab preview test outstanding |
| Timed mode wall-clock deadline | Unit tests cover deadline logic | Background throttling/device sleep test outstanding |
| BFCache and freeze/resume | Handler contracts covered | Browser lifecycle test outstanding |
| PWA install/update/offline | Service Worker logic has regression coverage | Install/update/offline device test outstanding |
| Audio and reduced motion | Logic and CSS rules reviewed | Playback and OS preference test outstanding |
| Keyboard, touch and accessibility | Selected event paths covered | Screen-reader and physical mobile QA outstanding |

Status terms: **Automated** means covered by the repository's CI suite; **Real-browser/device outstanding** means not yet manually exercised in an actual browser or device. Passing CI must not be interpreted as completion of those manual checks.


## Phase 26 — Unified local progression integrity and migration

### Architecture
- Introduced canonical version-2 progression envelope at `remix2048_progress_v2`.
- The envelope contains `version`, monotonically increasing `revision`, a deterministic FNV-1a checksum, and one payload containing statistics, round history and achievement IDs.
- A single successful `localStorage.setItem` to the canonical key is the progression commit point. This avoids relying on three independent writes as if they were one transaction.
- Before replacing a valid canonical record, the previous verified envelope is copied best-effort to `remix2048_progress_v2_backup`.
- Reads validate the primary envelope and payload checksum first, then fall back to the verified backup. If neither validates, the reader falls back to the legacy records.
- Existing keys `remix2048_stats_v1`, `remix2048_history_v1`, `remix2048_achievements_v1`, and `remix2048_best` remain as compatibility mirrors. They are written only after the canonical commit succeeds. Runtime readers prefer canonical data, so a partial mirror update does not split the displayed progression state.
- Legacy data is normalized into the new payload when reading and becomes canonical on the next successful completed-round commit. No existing legacy data is deleted as part of migration.
- Payload validation checks all required non-negative safe-integer statistics, history row shape/date/mode/board size/numeric fields, known achievement IDs and duplicate achievement IDs.
- The checksum is intended to detect accidental corruption, not malicious tampering or cryptographic authenticity.

### Failure policy and limitations
- If the canonical primary write fails, progression commit fails and existing canonical/legacy records remain authoritative.
- Backup preservation and legacy mirror writes are best-effort. A browser can fail or evict storage; no browser localStorage design can guarantee durability.
- The single-key canonical commit is the consistency boundary; the separate backup and compatibility mirrors are not a multi-key transaction.
- If the canonical record and backup are both unusable, legacy records are used as a recovery source. Legacy records may reflect a partially completed historical write from an older application version.
- Revision counter wraps to 1 only at the theoretical safe-integer ceiling.
- The service-worker app-shell cache namespace is now `remix2048-web-v11`.

### Verification
- Added tests for canonical envelope version/revision/checksum, checksum mismatch fallback, legacy compatibility, failed canonical commit, best-effort mirror failure, malformed payload rejection and backup restoration.
- CI on final code/test commit `6cad31d5e05be46d00dcba731bbd58b27d4bfebe`: 95 tests passed, 0 failed; JavaScript syntax checks passed.


## Phase 27 — Storage failure handling and idempotent round completion

### Storage API failure containment
- Confirmed the shared `storageGet`, `storageSet` and `storageRemove` wrappers catch failures from both the `localStorage` property access and the individual storage methods.
- Added deterministic tests for `SecurityError`, `QuotaExceededError`, and a throwing `localStorage` getter.
- Storage wrapper failures return safe fallback values and do not throw into game logic.

### Durable pending-completion journal
- Added a single pending completion journal key: `remix2048_pending_completion_v1`.
- When a round ends, the game captures an immutable completion record (ID, timestamp, mode, board size, score, moves, highest tile, combo, merges and completed tasks).
- The pending journal is written before the canonical progression commit. If the canonical commit fails but the journal succeeds, the completion remains recoverable on the next owner-tab startup.
- Pending recovery runs only after the tab has acquired the Web Lock. Observer tabs cannot process or write pending completions.
- Added `completedRoundIds` to the canonical progression payload. A completion ID already committed is treated as success without incrementing statistics or adding a duplicate history row.
- A successful canonical commit removes the pending journal. If journal removal itself fails, the next startup sees the already-committed ID and safely removes the stale journal without double-counting.
- Invalid pending records are discarded without changing progression.
- If journal storage fails but the canonical commit succeeds, the round is still recorded. If both journal and canonical commit fail, the UI distinguishes unavailable storage from a recoverable pending record; browser storage cannot guarantee persistence when the browser refuses all writes.
- The game-over guard remains idempotent, so duplicate terminal events do not record the same in-memory round twice.
- Service Worker app-shell cache namespace bumped to `remix2048-web-v13`.

### Migration and compatibility
- Legacy progression is normalized with an empty completion-ID ledger when no canonical record exists.
- Existing statistics/history/achievement compatibility keys remain intact.
- Completion IDs are retained in the canonical payload up to the most recent 500 records. This bounds storage growth; the pending journal is a single in-flight record.

### Verification
- Added tests for duplicate completion IDs, pending journal recovery, invalid pending records, storage method exceptions and inaccessible storage getter.
- CI on final implementation/cache commit `f2546ec90f01d6ffd63a7712e779905a3e2d69fd`: 100 tests passed, 0 failed, 0 skipped; JavaScript syntax checks passed.
- Real-browser quota exhaustion, private-mode storage behavior, browser crash during the journal/commit boundary and actual restart recovery remain manual QA items.


## Phase 28 — Progression revision continuity and recovery selection

### Highest verified envelope selection
- Added `readUnifiedProgressEnvelope()`, which validates Primary and Backup independently and selects the valid envelope with the highest revision.
- Equal revisions prefer Primary. If Primary is invalid or absent, a valid Backup is selected. If Backup has a higher valid revision than Primary, Backup is authoritative for reads and the next commit.
- `readUnifiedProgress()` now returns the payload from the selected envelope, rather than always preferring any valid Primary regardless of revision.
- This handles interrupted writes and recovery states where Backup can legitimately contain a newer verified snapshot than Primary.

### Monotonic revision continuity
- New commits increment from the highest verified Primary/Backup revision.
- If the selected source is Backup, it is retained while the new snapshot is written to Primary; it is not overwritten with a corrupt or older Primary record.
- If the selected source is Primary, that exact verified Primary envelope is copied to Backup before replacing Primary (best-effort).
- If neither canonical slot is valid, legacy migration still starts a new canonical revision at 1.
- At `Number.MAX_SAFE_INTEGER`, commits fail closed rather than wrapping the revision to 1 and making newer data appear older. This boundary is practically unreachable but preserves the monotonic invariant.

### Verification
- Added tests for corrupt Primary + valid Backup revision continuation, Backup newer than Primary, and revision exhaustion.
- CI on implementation/test commit `43df83c5ef8e35962fb78a53360c2450ae60f6c7`: 103 tests passed, 0 failed, 0 skipped; JavaScript syntax checks passed.
- Service Worker cache namespace bumped to `remix2048-web-v14`.
- Browser-level crash timing and real storage quota behavior remain unverified; deterministic tests validate selection and revision rules, not browser process scheduling or physical storage durability.


## Phase 29 — Fail-closed backup preservation under storage pressure

### Commit safety refinement
- A verified Primary envelope is the only known-good copy when no valid Backup exists. Replacing it without first preserving it would turn a recoverable storage failure into permanent loss.
- Progression commit now requires the best-effort backup write to succeed before replacing a selected verified Primary envelope.
- If backup preservation fails (for example, quota exhaustion or write denial), the commit aborts and leaves the current Primary untouched.
- If the selected source is Backup because Primary is corrupt or older, Backup remains untouched while the new envelope is written to Primary. If that Primary write fails, the selected Backup remains available.
- This establishes a fail-closed ordering for canonical progression writes. It does not make localStorage a transactional database; it narrows the destructive failure window.

### Verification
- Added a deterministic test proving a denied Backup write prevents Primary replacement and leaves the only verified snapshot intact.
- Service Worker app-shell cache namespace bumped to `remix2048-web-v15`.
- CI on final implementation/cache commit `bfc0036be97cd9f5aac910518217000dae9710bb`: 104 tests passed, 0 failed, 0 skipped; JavaScript syntax checks passed.
- Actual quota exhaustion and browser storage eviction still require manual browser QA.


## Phase 30 — Combined storage failure matrix

### Recovery invariants under overlapping failures
- Added combined-path regression coverage rather than testing each storage failure only in isolation.
- Corrupt Primary + valid Backup + pending completion: the verified Backup remains authoritative; recovery commits the pending completion into a newer Primary revision and retains the previous Backup.
- Valid Primary + denied Backup write + pending completion: recovery fails closed; the Primary is not replaced and the pending journal remains available for a later retry.
- Backup preservation succeeds + Primary write fails: both the original Primary and its verified Backup remain intact; the pending journal is retained.
- Canonical commit succeeds + pending-journal cleanup fails: a subsequent startup recognizes the completion ID and does not increment statistics or add a duplicate history row.
- Backup preservation succeeds + one Primary write fails: a later recovery retry commits the completion exactly once and removes the journal.
- Observer ownership: recovery returns before reading the pending journal; a non-owner cannot inspect or mutate pending-completion state through this recovery path.

### Completion-ID retention boundary
- The canonical payload retains at most the latest 500 completion IDs. Idempotency is therefore guaranteed while a completion ID remains in that bounded ledger.
- A pending journal is a single in-flight completion, so normal recovery occurs immediately after the corresponding canonical commit and before hundreds of later completions can evict its ID.
- The 500-ID bound is a storage-growth trade-off, not an unlimited historical deduplication guarantee. If an old journal were externally restored after its ID had been evicted, the current bounded ledger alone could no longer prove it had already been committed. This is outside the normal single-pending-journal lifecycle and remains an explicit limitation.

### Failure matrix

| Initial state | Injected failure / operation | Expected authoritative state | Recovery result |
|---|---|---|---|
| Primary corrupt; Backup valid; pending journal valid | Commit pending record | Backup remains valid; new Primary advances from Backup revision | Completion committed once; journal removed |
| Primary valid; Backup absent; pending journal valid | Backup write denied | Original Primary remains authoritative | No progression change; journal retained |
| Primary valid; pending journal valid | Backup succeeds; Primary write denied | Original Primary and matching Backup remain valid | No progression change; journal retained |
| Canonical commit already contains completion ID; journal remains | Journal removal denied | Canonical record remains authoritative | Next startup recognizes ID; no double count |
| Primary valid; pending journal valid | First Primary write denied after Backup preservation | Verified Backup remains available | Retry commits once when storage permits |
| Any state; observer tab | Recovery invoked without ownership | No pending-journal read or write | Recovery exits immediately |

### Verification and remaining limits
- Added six deterministic regression tests for the combined paths and owner-only recovery boundary.
- These tests use controlled storage doubles; they do not simulate actual browser quota eviction, process termination, private-mode restrictions, or filesystem durability.
- Real-browser multi-tab, restart/crash, and quota-pressure QA remains outstanding.


## Phase 31 — Migration and cross-store consistency audit

### Canonical read failure is not an absent record
- The previous storage wrapper returned the same fallback value for a missing key and a thrown localStorage.getItem() operation. This made a transient read denial indistinguishable from first-run migration.
- storageGet() now records whether the last underlying read succeeded. A genuinely missing key remains a normal null/fallback result; an exception is explicitly marked as an unavailable read.
- readUnifiedProgressEnvelope() now checks both Primary and Backup read outcomes. If either read is unavailable, it returns an explicit unavailable state rather than selecting a partial view.
- commitUnifiedProgress() fails closed when canonical state cannot be read. It does not write a new revision based on an assumption that the existing records are absent.
- recordLocalProgress() also stops before legacy migration when canonical reads are unavailable. A pending completion remains in its journal for a later retry rather than being applied to an incomplete or stale view.
- UI read helpers may still fall back to legacy display data when no valid canonical envelope is available; the write path is stricter and distinguishes unavailable from absent.

### Cross-store lifecycle review
- A round completion first writes its immutable pending-completion journal, then commits the canonical progression envelope, then best-effort removes the journal.
- The active-round snapshots are cleared after terminal completion. If progression persistence fails but the pending journal succeeds, the completed round is recoverable without reopening the finished board.
- If pending-journal creation itself fails but canonical commit succeeds, the canonical record remains the commit point. If both journal and canonical commit fail, browser storage cannot promise durable recovery; the UI reports the limitation.
- Recovery remains gated by Web Locks ownership before reading the pending journal. Observer tabs do not read or mutate completion-recovery state.
- Legacy statistics/history/achievement keys remain compatibility mirrors. Canonical progression is authoritative when its envelope validates; a partial mirror update cannot supersede it.

### New regression coverage
- Primary canonical read throws: no canonical write is attempted.
- Backup read throws while Primary is readable: commit fails closed because the highest verified revision cannot be established.
- Pending completion exists while canonical reads fail: the pending journal remains untouched for a later retry.
- Existing legacy migration, checksum, revision-selection, backup-preservation, and pending-journal idempotency tests remain in the same suite.

### Remaining audit boundary
- This phase does not introduce a separate durable database or browser storage transaction. It prevents a read exception from being mistaken for an empty database.
- Actual browser storage revocation, profile corruption, browser crash timing, and quota exhaustion still require real-browser/device QA.


### Cross-store issue carried into Phase 32
- The terminal path attempts to remove both active-session snapshots after recording a completed round, but removal can fail under storage restrictions. The current startup sequence invokes pending-completion recovery and then proceeds to active-session restoration without making successful removal of both session slots a prerequisite.
- Therefore, if a pending completion is committed but stale active-session removal is denied, a prior in-progress snapshot may still be eligible for restoration. The pending completion ID prevents duplicate progression only for that completion record; it does not itself invalidate the old active-session snapshot.
- This is a distinct cross-store lifecycle gap, not covered by the 113 deterministic tests. Phase 32 must make terminal completion recovery and active-session invalidation a coordinated startup gate, preserve the pending journal until both active-session slots are safely invalidated, and add regression coverage for denied primary/backup removal plus restart recovery. If safe invalidation cannot be established, startup must fail closed rather than restore or overwrite the stale snapshot.


## Phase 32 — Terminal completion and active-session recovery coordination

### Coordinated terminal lifecycle
- Terminal completion now writes the immutable pending-completion journal before attempting the canonical progression commit. If journal creation fails, progression is not committed through this path.
- The active-session primary and backup are removed independently and then read back. Cleanup is considered successful only when both reads succeed and both keys are absent.
- A pending completion is not removed until its canonical completion ID is committed or already recognized, and both active-session slots have been verified absent.
- Startup acquires Web Locks ownership first, then runs completion recovery. Active-session restoration and new-round initialization are gated on successful recovery. A blocked recovery shows a read-only notice and disables session mutations.
- If the canonical commit succeeded but active-session cleanup failed, the journal remains. The next owner startup recognizes the completion ID idempotently, retries both removals, and only then removes the journal.
- If journal removal fails after both saves were cleared, startup remains blocked until the journal can be verified absent; retry does not double-count.

### Failure handling and explicit limits
- Primary removal denied: pending journal retained; startup does not restore the old primary or backup.
- Backup removal denied: pending journal retained; startup does not restore the old primary or backup.
- Storage read failure while checking the journal or either save slot: recovery fails closed.
- Observer tabs never read the pending journal or remove active-session saves.
- If the initial journal write itself fails, the game does not commit progression through the terminal path. It still attempts to clear both active-session slots. If storage simultaneously refuses journal creation and one or both removals, browser localStorage offers no durable transaction/tombstone mechanism capable of guaranteeing cross-key recovery; the current tab is blocked, but a reload after all writes are denied cannot be made provably safe. This remains an explicit browser-storage limitation, not a claimed guarantee.

### Verification
- Added regression tests for denied primary/backup removal, journal retention, retry after cleanup becomes available, idempotent progression, removal ordering, and observer isolation.
- GitHub Actions passed on exact code/test SHA `61459bc4d07055e3b46109e284f35d459ef60314`: 119 passed, 0 failed, 0 skipped; JavaScript syntax checks passed ([run 46254814702](https://github.com/Silence0926/remix-2048/actions/runs/46254814702)).
- Real-browser storage denial, quota exhaustion, crash timing and multi-tab recovery remain manual QA items.


## Phase 33 — Persistence and recovery path audit

### Active-session read/write hardening
- `restoreActiveSession()` checks primary and backup reads independently. A read exception is not treated as an absent save; startup is blocked instead of initializing a fresh writable round over unknown persisted state.
- Invalid saved-round records may be discarded only after both primary and backup slots are removed and verified absent. Failed cleanup leaves the recovery gate closed.
- Expired Timed-mode snapshots follow the same verified cleanup rule; a failed cleanup cannot silently fall through into a new round.
- `saveActiveSession()` aborts if the existing primary cannot be read. If a valid primary exists, its exact previous bytes must be written to and read back from the backup slot before the primary can be replaced.
- New primary snapshots are read back and compared byte-for-byte after writing. A failed or unverifiable write is reported without claiming the round was saved.
- Startup distinguishes “no saved round exists” from “recovery was blocked”; only the former may initialize a fresh writable round.

### Regression coverage
- Added tests for primary and backup read denial, primary preservation when the read fails, backup preservation failure, and invalid-save cleanup denial.
- This audit is limited to browser localStorage active-session persistence and recovery. Real-browser storage permission changes, quota exhaustion, crash timing, multi-tab scheduling and PWA lifecycle remain manual QA requirements.
- GitHub Actions passed on exact implementation/test SHA `4776f01b6abad060d25f96da6f628cc1be27018e`: 127 passed, 0 failed, 0 skipped; JavaScript syntax checks passed ([run 46256149784](https://github.com/Silence0926/remix-2048/actions/runs/46256149784)).


### Legacy migration read-failure protection
- Legacy migration previously treated a denied read of one of the pre-v2 compatibility keys as an empty/default value. That could have caused a new canonical progression record to be committed without the unreadable legacy history.
- Legacy reads for best score, statistics, history and achievements now each check storage-read success. Any unavailable key aborts migration and leaves the pending completion journal intact for retry.
- Display-only accessors use safe empty presentation values when legacy storage cannot be read; they do not authorize a progression write.
- Added a regression test proving a denied legacy statistics read cannot create a canonical progression record or remove the pending completion journal.


### Canonical progression backup verification
- The canonical progression commit path re-reads the selected primary envelope before preserving it. A denied read or changed/malformed revision now aborts the commit instead of treating the missing reread as permission to overwrite.
- The backup write is read back and compared byte-for-byte before the canonical primary can be replaced.
- Added regression tests for a denied preservation reread and a backup write that reports success without persisting the exact previous envelope.


## Phase 34 — Cross-System State Consistency Audit

### Engine-level ownership invariants
- The cross-system review traced the Web Locks ownership boundary from tab initialization through preview rendering and into direct game-engine mutation methods.
- The UI and several high-level event paths already enforced owner-only mutation, but the engine methods `useHammer()`, `useFreeze()` and `undoMove()` did not independently call the shared ownership/recovery guard.
- This left an inconsistent defense-in-depth boundary: a non-owner could not normally reach these operations through the rendered controls, but direct method invocation could still mutate board/tool/undo state if a stale or future caller bypassed the event layer.
- Hammer, Freeze and Undo now reject calls unless `canMutateSession()` is true. The same defensive boundary is applied to `startTimer()` and `syncTimedClock()`, preventing Observer or recovery-blocked tabs from starting a clock or mutating their countdown through lifecycle callbacks.
- Added regression tests that invoke these methods directly from Observer state and verify the board, Hammer/Freeze charges, frozen-cell map, Undo snapshot, remaining time and timer handle remain unchanged.

### Cross-system review findings and boundaries
- Game engine versus progression: round completion remains idempotent through the pending-completion journal and canonical completion-ID ledger; Undo remains a within-round snapshot operation and does not write lifetime progression directly.
- Undo versus task rewards/merge totals: prior regression tests continue to cover rollback and exactly-once re-awarding; the Phase 34 ownership guard closes the remaining direct-call mutation gap for Observer tabs.
- Timed mode versus lifecycle: the current implementation uses a wall-clock deadline and synchronizes on visibility, freeze/resume, pagehide and BFCache pageshow. Deterministic unit coverage exists, but browser scheduling and actual suspension behavior remain unverified.
- Web Locks versus BroadcastChannel: Web Locks remains the exclusive authority; BroadcastChannel is preview/notification only. Observer preview application clears its Undo slot and selected tool, and does not acquire write authority.
- Service Worker coexistence: app-shell assets are explicitly allowlisted and versioned. The cache namespace is advanced to `remix2048-web-v16` for this engine change so a newly activated worker does not intentionally retain the prior app.js bundle.
- Terminal completion versus restoration: startup continues to recover the completion journal before restoring or creating an active round; journal removal remains gated on canonical completion and verified removal of both active-session slots.

### Verification scope
- Added direct Observer-call regression coverage for Hammer, Freeze and Undo.
- Automated CI is required on the final implementation/test commit before this phase can be marked verified.
- No interactive browser, real multi-tab, PWA update, visual, screen-reader or physical-device QA is claimed by this phase. Those remain manual acceptance items.


## Phase 35 — Real-World Lifecycle & Failure-Scenario Audit

### Code-level finding: overlapping ownership initialization
- Lifecycle callbacks can request ownership initialization more than once, notably around BFCache restoration and repeated lifecycle transitions.
- The previous implementation stored a new coordinator on `this.sessionCoordinator` and then awaited its acquisition. If a second initialization replaced that property before the first acquisition resolved, the stale first continuation could call `release()` on the second coordinator instead of the coordinator that actually acquired the Web Lock.
- That sequence could leave the original Web Lock held while the instance's current coordinator no longer represented the lock owner. The stale continuation now retains a local coordinator reference and releases that exact instance when its generation is obsolete.
- Added a deterministic overlapping-initialization regression test. It starts two initialization attempts before the first continuation resumes and verifies the stale owner releases its own lock.

### Service Worker install lifecycle
- The install handler previously called `skipWaiting()` outside the install event's `waitUntil()` promise.
- The install lifetime now explicitly awaits both app-shell cache population and `skipWaiting()` through one `Promise.all`. A failed asset precache therefore rejects installation rather than allowing an apparently successful update with an incomplete cache.
- Bumped the app-shell cache namespace to `remix2048-web-v17`.

### Manual browser acceptance matrix (not executed by CI)
| ID | Scenario | Procedure | Expected result |
|---|---|---|---|
| B-01 | Two-tab lock contention | Open the game in two tabs; reload the second while the first owns a round | Exactly one writable owner; the other tab is read-only |
| B-02 | Owner closes | Close the owner tab, then reload the observer tab | Observer can acquire the lock and restore the last verified save |
| B-03 | BFCache back/forward | Navigate away and use browser Back where BFCache applies | Restored page reacquires a fresh lock before enabling mutation |
| B-04 | Rapid lifecycle callbacks | Trigger repeated pagehide/pageshow or rapid back/forward transitions | Obsolete acquisition attempts release only their own locks; no split-brain owner |
| B-05 | Timed background tab | Start Timed mode, background the tab for a known interval, then return | Remaining time follows wall-clock elapsed time; no interval-count bonus |
| B-06 | Freeze/resume | Use a browser/device that supports Page Lifecycle freeze/resume | Save is attempted before suspension; owner recalculates deadline on resume |
| B-07 | Service Worker update | Keep an old page open, publish a new worker, then activate it | New worker precaches all allowlisted assets, claims clients and refreshes the page once |
| B-08 | Offline navigation/assets | Load once online, go offline, navigate/reload and request a missing asset | Cached app shell works; uncached allowlisted asset returns 503, not HTML |
| B-09 | Storage denied/quota | Deny or exhaust site storage during save/completion | Game does not claim persistence succeeded; recovery stays fail-closed where required |
| B-10 | Close during terminal completion | Close/reload around game-over journal and cleanup steps | Completion is committed at most once; unfinished journal gates restore until recovery |
| B-11 | Reduced motion / mobile | Enable reduced motion and test touch input on a physical device | Animations shorten/disable appropriately; gestures do not create accidental tool clicks |
| B-12 | Unsupported Web Locks | Test in a browser/context without Web Locks | Game refuses writable multi-tab operation and explains the limitation |

### Verification boundary
- The overlapping-lock race fix is covered by deterministic Node.js regression testing.
- Service Worker install ordering is covered by code review and syntax/automated checks; actual browser update/activation remains manual.
- This repository environment does not provide a real interactive browser session for the above acceptance matrix. None of B-01 through B-12 is claimed as physically executed by this phase.


## Phase 36 — Browser Compatibility & Progressive Enhancement Audit

### Capability-based support policy

The application uses feature detection rather than browser user-agent allowlists. Core puzzle rules and rendering remain the primary experience; optional platform capabilities must not be prerequisites for basic online play.

| Capability | Required for core gameplay? | Supported behavior | Degraded / unsupported behavior |
|---|---:|---|---|
| Web Locks API | Yes, for writable session ownership | One tab obtains the exclusive origin-scoped lock and may restore or mutate the active round | If missing, denied, or rejected, the tab fails closed as read-only/unsupported. It must not invent a localStorage lease or start a competing writable round |
| BroadcastChannel | No | Owner publishes live read-only previews and coordination notices | Without it, the owner can still play; another tab remains safely read-only but cannot receive a live board preview |
| localStorage | Not required by the tile engine, but required by the current safe session-start/recovery gate | Active rounds and progression are validated and stored with backup/recovery rules | Getter or method failures are contained. If storage cannot be verified during startup/recovery, the application blocks writable session initialization rather than risking overwrite of unknown state; volatile-only play is not currently offered as a fallback |
| Service Worker / Cache API | No, for online gameplay | App shell can be cached for offline navigation and versioned updates | Missing API or registration failure leaves the online app available without offline/PWA guarantees |
| Web Audio API | No | Optional synthesized effects are created on demand and resume is attempted after user interaction | Missing API, blocked autoplay, or playback exceptions are swallowed; mute state and gameplay remain functional |
| crypto.randomUUID | No | Generates session/client identifiers | Falls back to timestamp plus random data; this is an identifier fallback, not a cryptographic security token |
| Keyboard events | No, when pointer/touch is available | Arrow keys and documented shortcuts operate the board | Pointer/touch remains available; shortcuts ignore editable fields and modified key combinations |
| Touch events | No, when pointer/keyboard is available | Single-touch swipes move tiles; cancellation and multi-touch are ignored | Keyboard and click/tap interaction remain available |
| prefers-reduced-motion | No | CSS and JavaScript shorten or suppress non-essential animation | Browsers without the media query use the normal animation profile |
| CSS layout/media queries | Rendering enhancement | Responsive grid, flexible layout and reduced-motion styles adapt to viewport/preferences | Older engines may render a simplified layout; no browser-engine visual certification is claimed |

### Phase 36 code review and fixes

- Found that `SessionLockCoordinator.acquire()` handled Promise rejection from `navigator.locks.request()` but did not handle a synchronous exception thrown before a Promise was returned. This could reject the async initialization path rather than entering the documented fail-closed state.
- Wrapped the request invocation itself in `try/catch` and normalized asynchronous results through `Promise.resolve(...).catch(...)`. Both synchronous exceptions and asynchronous rejections now resolve acquisition as false and set the coordinator state to `unsupported`.
- Clarified the read-only notice when BroadcastChannel is absent: the owner remains usable, but a second tab cannot receive a live preview and must reload after the owner closes.
- Added deterministic tests for synchronous Web Locks exceptions, asynchronous rejection, missing Web Locks, missing Web Audio, and the `crypto.randomUUID` fallback.
- Bumped the Service Worker app-shell cache namespace to `remix2048-web-v18` because the application script changed.

### Compatibility boundaries and manual verification

- Feature detection is based on API presence/behavior rather than user-agent strings.
- Service Worker registration failure is intentionally non-fatal to online gameplay; offline/PWA behavior is an enhancement, not a boot prerequisite.
- localStorage remains browser-local and cannot provide transactional durability. If storage is inaccessible during the current owner/recovery startup gate, the application may block writable session initialization; it must not report a successful durable save or bypass the existing recovery gates. A future volatile-only mode would require a separately designed ownership and completion policy.
- The automated suite uses controlled Node.js browser/API doubles. It does not certify actual browser engines, autoplay policies, private browsing, storage quota behavior, touch hardware, assistive technology, or PWA lifecycle behavior.
- Browser-specific support claims remain provisional until the manual acceptance matrix is executed on current Chromium, Firefox and Safari desktop/mobile versions. No real-browser compatibility run is claimed in this phase.


## Phase 37 — Runtime Compatibility & Fault Injection Testing

### Runtime fault findings and fixes

- **BroadcastChannel post failure:** initialization guarded channel construction, and preview publication had a local catch, but several owner/observer lifecycle notifications called `postMessage()` directly. A channel that became closed or invalid after initialization could therefore throw during ownership initialization, pagehide, or round completion.
- Added `postSessionMessage(message)` as the single guarded send boundary. It catches runtime send failures, best-effort closes the failed channel, clears the channel reference, and returns false. It does not change `sessionOwnership`, release the Web Lock, or block local gameplay; BroadcastChannel remains advisory rather than an ownership authority.
- Replaced direct session-channel sends throughout owner handshake, observer-ready, owner-present, pagehide release, preview, and round-ended paths with the guarded boundary.
- Added two deterministic fault-injection tests: a closed channel send is contained and disabled; loss of the channel does not revoke a valid Web Locks owner.
- Bumped the app-shell Service Worker cache to `remix2048-web-v19`.

### Fault-injection coverage and remaining scope

| Fault scenario | Automated coverage / expected invariant |
|---|---|
| BroadcastChannel throws during runtime send | Covered: channel is disabled; Web Locks owner remains writable |
| localStorage getter/method throws | Covered by existing storage-wrapper tests; persistence/recovery fails closed |
| Pending completion journal cannot be written | Existing terminal-completion tests verify progression is not committed without the journal |
| Progression write or backup verification fails | Existing recovery matrix verifies the pending journal remains retryable and previous known-good state is preserved |
| Web Locks request throws/rejects | Covered in Phase 36; coordinator becomes unsupported/read-only |
| Owner/observer cross-tab contention and browser lifecycle interruption | Deterministic coordinator/lifecycle logic tests exist; real browser scheduling still requires manual testing |
| Browser process termination between individual storage operations | Not fully reproducible in the Node harness; manual browser/device testing remains required |
| Actual quota exhaustion and storage permission revocation mid-session | Storage failures are simulated; real browser quota/permission behavior remains unverified |
| BroadcastChannel constructor/addEventListener failure | Constructor/listener setup is guarded; runtime send failure is now additionally covered |

### Runtime integrity boundaries

- Web Locks is the sole authority for writable session ownership. Losing BroadcastChannel does not grant ownership to an observer or release the active lock.
- BroadcastChannel messages are best-effort UI synchronization only. A missed preview may leave an observer display stale, but observer mutation guards remain in force.
- If storage becomes unavailable during terminal completion, the game must not claim durable progress. The completion journal and active-session cleanup rules continue to gate recovery.
- Node.js fault injection validates controlled exception paths, not actual browser process crashes, storage quotas, permission transitions, cross-tab event ordering, or operating-system suspension. Those remain explicit manual QA items.


## Phase 38 — Data Integrity & Recovery Stress Testing

### Defect found and fixed

- The normal call paths already gated terminal completion and pending recovery through canMutateSession(), but four lower-level persistence mutators did not enforce that invariant themselves: recordLocalProgress(), commitUnifiedProgress(), clearActiveSessionSaves(), and removePendingCompletionJournal().
- This was a defense-in-depth gap: an Observer tab or a recovery-blocked owner could invoke one of those methods directly and reach storage mutation even though normal UI/terminal paths were guarded.
- Added canMutateSession() checks at each mutation boundary. Calls from Observer or recovery-blocked states now return without reading, writing, or removing storage. Existing owner flows remain unchanged.
- Bumped the Service Worker app-shell cache namespace to remix2048-web-v20 because app.js changed.

### Stress coverage added

- Repeated 35 completion cycles with duplicate replay attempts; verifies exactly-once stats/history and the 20-record history bound.
- Exercised 501 distinct completions; verifies the completion ledger remains capped at 500 IDs and records the documented idempotency horizon.
- Tested conflicting Primary/Backup revisions where the higher revision contains the duplicate completion ID.
- Tested checksum-corrupt Primary fallback to a valid Backup.
- Tested both canonical copies corrupt with legacy mirror recovery and canonical revision reinitialization.
- Injected simultaneous canonical read failures and simultaneous backup/primary write failures; pending journal and active saves remain preserved.
- Injected sequential backup-save cleanup and journal-removal failures across three recovery attempts; completion remains counted exactly once.
- Added direct-call tests proving Observer and recovery-blocked owner states cannot invoke the four persistence mutators.

### Guarantees and limits

- The newest valid Primary/Backup revision remains authoritative; equal revisions continue to prefer Primary.
- Completion retries are idempotent while the completion ID remains in the latest 500-ID ledger.
- The ledger is intentionally bounded: after an ID is evicted by 500 newer completions, an extremely stale replay of that old ID can be counted again. This is a known retention boundary, not an unlimited exactly-once guarantee.
- Game history remains capped at the latest 20 rounds.
- All new stress scenarios are deterministic Node.js tests using controlled storage doubles. They do not replace real-browser crash, quota, storage-permission, multi-tab scheduling, PWA, or physical-device QA.


### Phase 38 follow-up — Offline preview isolation

- Browser smoke testing of the branch preview exposed a default API resolution to localhost:8787 when no cloud endpoint was configured. That caused unnecessary local-network requests even though the redesigned product is intended to work offline-first.
- Changed the default API base to empty. Cloud leaderboard fetch and score submission now short-circuit when no explicit API endpoint is configured; local leaderboard compatibility and records remain available.
- Explicit API configuration through the existing query, local-storage, or global override remains supported. No backend or leaderboard source files were removed.
- Added regression coverage for empty default API resolution and zero outbound fetches in local-only mode.
- Bumped the app-shell Service Worker cache namespace to remix2048-web-v21.


## Phase 39 — Distinct Theme Identity Pass

### Scope delivered

The five theme choices are now treated as separate visual identities rather than palette variants. The game engine, board dimensions, scoring, storage keys, and input model are unchanged.

- **Candy World:** candy-swirl ambient ornaments, sprinkle-pattern board surface, glossy rounded tile finish, jelly-like merge pulse, and candy-pop spawn motion.
- **Ocean Dream:** translucent bubble scenery, dotted underwater board texture, glass/water tile highlights, ripple merge feedback, and buoyant bubble spawn motion.
- **Forest Garden:** leaf-shaped ambient scenery, organic striped board texture, softly beveled botanical tile finish, bloom merge feedback, and upward growth spawn motion.
- **Sunset Dream:** warm sun-disc and horizon scenery, layered sunset atmosphere, softly glowing tile finish, flare merge feedback, and sunrise-style tile arrival.
- **Neon Arcade:** rotated luminous panel scenery, electronic grid atmosphere and board, scanline-like tile texture, energy-pulse merge feedback, and digital materialization spawn motion.
- Added a decorative scene layer with `aria-hidden="true"` and `pointer-events:none`; it does not intercept game input or add focusable controls.
- All theme-specific animation rules remain subject to the existing global `prefers-reduced-motion` override.
- No external image assets, fonts, runtime libraries, or network requests were added for the theme effects.

### Automated coverage

- Added source-level regression tests confirming all five themes define separate environment, scenery, board, tile, merge, and spawn rules.
- Added markup and pointer-isolation checks for the decorative scenery layer.
- Existing game-engine tests remain in place to guard gameplay and persistence behavior.

### Explicit remaining work

- Theme-specific synthesized sound profiles are not included in this pass; the existing shared sound toggle and sound effects remain unchanged.
- Visual polish still requires human review at desktop and mobile breakpoints. The automated suite verifies authored theme rules, not rendered screenshots, color contrast in every browser, or actual animation appearance.
- This phase does not claim real-browser or physical-device QA.


## Phase 40 — Theme-Specific Synthesized Sound Profiles

### Scope delivered

- Kept the existing sound toggle, persisted mute preference, and event vocabulary. No audio files, external services, or additional runtime dependencies were introduced.
- Each theme now selects its own synthesized sound profile whenever a game event is played:
  - **Candy World:** bright triangle-wave tones, slightly raised register, quick rhythmic spacing and short playful envelopes.
  - **Ocean Dream:** soft sine-wave tones, lower register, slower spacing and longer rounded envelopes.
  - **Forest Garden:** warm triangle-wave tones, slightly lower register and measured note spacing.
  - **Sunset Dream:** smooth sine-wave tones, brighter register and longer, softer note envelopes.
  - **Neon Arcade:** square-wave electronic tones, higher register, rapid spacing and deliberately lower output gain.
- The same event vocabulary (spawn, merge, combo, hammer, freeze, achievement, game over and toggle) is retained; the selected theme changes its timbre and musical envelope.
- Sound remains optional. Muting avoids AudioContext creation; missing/blocked Web Audio continues to fail silently without affecting game state.

### Automated coverage

- Added a fake Web Audio implementation to verify waveform, transposed frequency, rhythm spacing and note duration for all five themes.
- Added checks that muted playback does not initialize audio and missing Web Audio does not throw.
- Existing gameplay, persistence, and theme visual tests remain unchanged.

### Verification boundaries

- Automated tests validate oscillator instructions and fail-safe behavior, not subjective sound quality on physical speakers/headphones.
- Actual volume balance, browser autoplay/resume policy, and listening tests remain part of manual desktop/mobile QA.


## Phase 41 — Theme Visual Consistency & Responsive Polish

### Scope delivered

- Added a clearer high-value tile ladder (128, 256, 512, 1024 and 2048) for each theme. The final 2048 tile receives a theme-specific finish and emphasis rather than sharing one generic highlight.
- Styled the game-over result card, score panel, unlocked achievement rows and toast feedback to match each theme's visual language. Neon uses dark glass-like surfaces and cyan energy accents; the other themes use their own candy, water, botanical and sunset treatments.
- Kept the existing game engine, tile values, score calculations, achievement data, and event flow unchanged.
- Improved result-dialog scrolling and viewport sizing, including mobile dynamic viewport units and safe-area insets.
- Added compact-screen HUD behavior for very narrow screens and protected long score/stat values from overflowing.
- Extended reduced-motion handling to result dialogs and transient feedback surfaces.
- Bumped the Service Worker cache namespace to v24 for the updated stylesheet.

### Automated coverage

- Added source-level checks for all five themes' high-value tile ladders and theme-specific result/achievement/toast surfaces.
- Added checks for mobile dialog sizing, safe-area handling, narrow-screen HUD layout and reduced-motion suppression.
- Existing game-engine and persistence regression tests remain unchanged.

### Verification boundary

- These tests verify authored CSS rules and responsive constraints, not screenshot rendering or subjective visual quality.
- No interactive browser, physical mobile device, screen-reader or real audio QA is claimed. Those remain manual acceptance items.


## Phase 42 — Visual Quality & Accessibility Audit

### Findings and changes

- Darkened the theme-specific secondary text tokens in Candy, Ocean, Forest and Sunset for improved readability on their light page backgrounds. Neon retains its light-on-dark token.
- Darkened completed/failed task status text and removed opacity reduction from the failed state.
- Added consistent visible keyboard focus treatment for board cells and primary interactive controls, plus a forced-colors focus fallback.
- Added accessible names to each board cell, including its value, row/column position and frozen state. The board references its keyboard instruction text and can receive focus after a new round begins.
- The round-end dialog now has an explicit accessible description and hidden-state semantics. While it is open, the application main region becomes inert; Tab navigation is trapped within the dialog and Escape does not dismiss a completed-round result. Starting a new round restores the application and moves focus to the board.
- Added pressed-state semantics for Pause, Hammer and Freeze controls, and a polite announcement for the changing score.

### Automated verification

- Added WCAG contrast-ratio checks for all five themes' secondary text tokens and task status colors (4.5:1 minimum for normal text).
- Added checks for board-cell accessible labels, dialog semantics/focus containment hooks and pressed-state attributes.
- Game rules and persistence formats were not changed.

### Verification boundary

- Automated contrast checks cover declared secondary text and task-status foreground/background pairs, not every tile gradient, icon, border or decorative element.
- Automated tests do not replace a full WCAG 2.2 AA audit. Screen-reader announcements, real keyboard navigation, browser inert behavior, forced-colors mode, zoom/reflow and human visual inspection still require manual acceptance testing.


## Phase 43 — Cross-Browser Compatibility & Progressive Enhancement

### Compatibility fixes

- Extracted reduced-motion preference detection into a guarded capability helper. If `matchMedia` is missing or throws, animation timing falls back to the normal non-reduced profile rather than interrupting a move.
- Hardened optional Web Audio resume handling. A missing resume method, a synchronous exception, a rejected Promise, or a non-Promise return value cannot escape the sound-effects boundary and interrupt gameplay.
- Hardened Service Worker startup. Registration is attempted only when the API and its `register` method exist; both synchronous access/registration failures and asynchronous registration rejection are contained. The game still initializes when offline/PWA support is unavailable.
- Kept Web Locks as the only authority for writable session ownership. BroadcastChannel remains advisory; no localStorage lease or unsafe writable fallback was introduced.
- Kept offline caching optional. Failure to register a Service Worker does not imply that offline startup is available, and this phase does not claim offline behavior has been browser-tested.

### Automated regression coverage

- Added tests for absent, throwing, matching and non-matching `matchMedia` implementations.
- Added Web Audio resume fault-injection tests for synchronous failure and non-Promise return values.
- Existing Web Locks unsupported/rejection, BroadcastChannel failure, storage failure and audio-unavailable tests remain in place.

### Verification boundaries

- The Node.js suite uses controlled browser/API doubles. It does not execute Chromium, Edge, Firefox or Safari.
- PWA installation prompts, real offline cold-start, Service Worker update activation, cache eviction, private browsing, browser storage policy, real audio output and multi-tab scheduling remain manual acceptance tasks.
- No browser-engine compatibility certification or physical-device test is claimed.


## Phase 44 — Service Worker Lifecycle & Offline Routing Regression Coverage

### Scope delivered

- Added a dedicated Node.js VM harness for the production Service Worker script. The harness supplies controlled Cache Storage, lifecycle events, client claiming, network responses and offline failures without requiring a browser runtime.
- Added regression coverage for installation: the declared app-shell assets are precached and the worker requests activation.
- Added activation coverage proving that only stale caches under the `remix2048-web-` namespace are removed; unrelated origin caches are preserved and the worker claims its clients.
- Added request-isolation coverage proving that non-GET requests, API paths and cross-origin resources bypass the app-shell cache.
- Added offline-routing coverage for cached static assets, navigation fallback to the cached app shell, and an explicit HTTP 503 response when a requested static asset is not cached and the network is unavailable.
- No production Service Worker behavior, app-shell asset list, cache namespace or gameplay behavior was changed in this test-only phase.

### Automated verification

- Added `web/tests/service-worker.test.cjs` with five lifecycle and routing tests.
- Existing GitHub Actions workflow already discovers all `web/tests/*.test.cjs` files, so the new suite runs alongside the game-engine tests without changing the workflow.
- GitHub Actions passed on commit `70068bee5d3d4c67ed7099ef7eb61f8a0f1d2219`: 169 tests passed, 0 failed, 0 skipped; JavaScript syntax checks passed.

### Verification boundaries

- The VM harness validates the authored Service Worker logic against controlled API doubles. It does not install a worker in Chromium, Firefox or Safari, and it does not prove browser-specific Cache Storage quota, eviction, update activation timing, offline cold-start or PWA installation behavior.
- Real-browser and physical-device PWA acceptance testing remains outstanding.


## Phase 45 — PWA Installation & Update Lifecycle Hardening

### Findings and changes

- The deferred `beforeinstallprompt` event is treated as a one-use capability. `installApp()` now captures and clears the event before awaiting, preventing repeated clicks from trying to consume the same prompt more than once.
- The install flow now contains synchronous exceptions from `prompt()` and rejected prompt/user-choice promises. It reports a recoverable browser-menu fallback message instead of leaking an unhandled rejection. The install control is hidden in the finalization path; an accepted choice is the only outcome reported as an installation start.
- The Web App Manifest now explicitly declares a relative app identity (`id: ./`), relative navigation scope (`scope: ./`), standalone display mode and generic icon purpose. The manifest theme color is aligned with the document's default theme-color metadata.
- Added manifest/app-shell integrity tests: manifest identity and scope, standalone mode, icon files and intrinsic dimensions, manifest/icon precache coverage, and existence of every declared Service Worker app-shell asset.
- Added install-prompt tests for accepted, dismissed, missing, synchronous-throw and rejected-promise paths.
- Bumped the Service Worker app-shell cache namespace to `remix2048-web-v27` because `app.js` and the manifest changed. Updated lifecycle test expectations to verify both prior cache versions are removed and the current cache is retained.

### Automated verification

- Added `web/tests/pwa.test.cjs` with seven PWA manifest and install lifecycle tests.
- Updated `web/tests/service-worker.test.cjs` for cache v27 lifecycle expectations.
- GitHub Actions passed on commit `36157d1a5c01513981922797297199a7653a0929`: 176 tests passed, 0 failed, 0 skipped; JavaScript syntax checks passed.

### Verification boundaries

- The test suite validates manifest structure and authored install-prompt behavior, not browser installability certification.
- The `beforeinstallprompt` event is browser-specific and is not consistently exposed by Firefox or Safari. Those browsers may require users to use their own browser menu or share/add-to-home-screen flow; the app does not claim to provide a custom install prompt everywhere.
- SVG manifest icons are present at 192x192 and 512x512. Browser-specific icon acceptance and install UI presentation still require real-browser testing; PNG fallbacks may be considered if a target browser rejects SVG icons.
- Service Worker update activation, offline cold-start, storage eviction, install banners and actual home-screen launch behavior remain unverified on physical browsers/devices.
- No real-browser or physical-device PWA test is claimed in this phase.


## Phase 46 — PWA Reliability & Data Recovery Audit

### Active-round integrity

- Added an FNV-1a integrity checksum to newly written active-round snapshots. The checksum covers the complete snapshot payload (including board, mode, timer, task state, RNG state and save timestamp), so structurally valid but altered/corrupted primary data is rejected.
- Existing version-1 active-round snapshots without a checksum remain readable for backward compatibility. New writes always include the checksum.
- Primary/backup recovery continues to validate copies independently. A checksum-invalid primary can fall back to a checksum-valid backup; the backup remains available if primary repair fails.
- Bumped the app-shell Service Worker cache namespace to `remix2048-web-v29` for the changed application bundle.

### Reliability review findings

- Active-round snapshots are synchronously written and read back after board-changing render paths, including normal moves and Hammer/Freeze operations. Page lifecycle hooks add another best-effort save before suspension/pagehide. A hard process kill between a state mutation and its next synchronous save can still lose the most recent action; localStorage is not a transactional journal for every instruction.
- Web Locks remains the sole writable-session authority. Observer tabs do not restore or write the active round or pending completion journal. BroadcastChannel is advisory and may fail without granting ownership to another tab.
- Service Worker Cache Storage and game progression localStorage are separate stores. Updating/removing an app-shell cache does not itself erase localStorage progression. Browser “clear site data”, private-session teardown, profile deletion, storage eviction, or origin changes may remove both; if the browser removes localStorage, this app has no server-side copy from which to reconstruct it.
- Timed-mode recovery subtracts wall-clock elapsed time from the saved deadline and does not grant free time after an offline interval. Other modes can restore an old valid snapshot paused.
- Quota/security failures are contained and existing backup/journal fail-closed rules remain in force. The game cannot promise durable writes when the browser denies storage; a failed save must not be interpreted as a successful backup.
- The Service Worker currently requests immediate activation and the page reloads once on controller change. This is safe against ordinary action loss because game mutations save synchronously in their render path, but a browser-level update during an in-flight script task cannot be simulated by the Node harness. No claim of browser-specific update timing validation is made.

### Automated regression coverage

- Added tests for active-round checksum generation, checksum mismatch rejection, fallback from a corrupted primary to a valid backup, backward compatibility with older checksum-free version-1 saves, and checksum presence on newly written snapshots.
- Updated Service Worker lifecycle expectations to cache v28 and verify that all prior v25–v27 caches are removed while unrelated caches remain untouched.

### Verification boundaries and remaining manual QA

- Node.js VM tests validate deterministic corruption and storage-failure paths, not actual browser process termination, Cache Storage eviction, operating-system suspension, quota thresholds, private browsing, or cross-tab scheduling.
- Clearing only the browser cache is distinct from clearing site data. Users should avoid “clear all site data” if they intend to preserve local-only game progression.
- A browser-level test matrix is still required for Chrome/Edge/Firefox/Safari: abrupt process termination, update while a round is active, two tabs contending for ownership, offline reload, storage quota/permission changes, and clearing cache versus clearing site data.
- No real-browser or physical-device QA is claimed in this phase.


## Phase 47 — Cross-Browser Capability Detection & Runtime Compatibility

- Bumped the app-shell cache namespace to `remix2048-web-v29` because `app.js` changed.

### Changes

- Added guarded Web Locks capability detection. Access to `navigator.locks` is now isolated behind `getWebLocksManager()`, which safely handles missing `navigator`, missing Web Locks, and browser/security contexts where the capability getter itself throws.
- The session coordinator continues to fail closed when Web Locks is unavailable. It does not substitute localStorage heartbeats or BroadcastChannel messages as a false lock, because those are not a safe exclusive ownership primitive.
- Game shell initialization remains independent of Web Locks detection; unsupported browsers can still load the interface and receive the explicit read-only/unsupported notice rather than crashing during capability access.
- Added deterministic regression tests for missing, available, and throwing Web Locks capability access.

### Browser compatibility findings

- Web Locks is the hard requirement for safe multi-tab write ownership. Browsers without it cannot safely participate in simultaneous writable sessions under the current design. A future compatibility path would need a genuinely exclusive transactional primitive (for example IndexedDB transactions), not a best-effort localStorage lease.
- BroadcastChannel remains optional and advisory. Its absence removes live observer previews but does not grant write ownership.
- Web Audio is optional and guarded; browsers that block audio or lack AudioContext retain silent gameplay.
- `beforeinstallprompt` is not a universal PWA installation API. Browsers without it must use their native browser install/add-to-home-screen UI; the app does not falsely report that its own install prompt is available.
- Service Worker registration is optional and guarded; the game shell still initializes if registration is unavailable or rejected. Offline functionality depends on a secure context and browser Service Worker support.
- SVG icons, viewport safe-area handling, touch behavior, and PWA manifest acceptance still require manual device/browser verification.

### Verification boundaries

- Automated VM tests now exercise the capability-detection failure paths. They do not certify actual Safari/Firefox/Chrome/Edge behavior or browser version support.
- No real browser session, assistive technology, physical device, or PWA installation test is claimed in this phase.
- Cross-browser acceptance should explicitly test a Web Locks-capable browser for multi-tab ownership, and a browser without Web Locks for fail-closed behavior and clear user messaging.


## Phase 48 — Real-Browser Acceptance Readiness

- Added `docs/PHASE48_BROWSER_ACCEPTANCE.md`, a structured desktop and mobile acceptance matrix covering core gameplay, theme persistence, round recovery, Timed-mode wall-clock recovery, Web Locks ownership, offline app-shell routing, Service Worker updates, storage restrictions and PWA installation.
- Confirmed the public preview endpoint returned HTTP 200 on 2026-11-30. Page metadata and extracted game content were readable, including the declared responsive viewport and default theme color.
- A remote interactive-browser attempt exceeded its execution timeout. No interactive gameplay, console, viewport, multi-tab, offline, installation or device result is marked as passed.
- Current status is **acceptance readiness / partial reachability check**, not cross-browser certification. Chrome, Edge, Firefox, Safari and physical mobile-device execution remain pending.
- No application runtime files changed in this phase; the Service Worker cache namespace remains `remix2048-web-v29`.
- No production deployment or PR merge was performed.


## Phase 49 — Session Initialization & Input Integrity

- Audited the asynchronous Web Locks initialization boundary and found that `changeMode()` assigned the requested mode before the ownership guard in `restartGame()`; `changeSize()` also left a staged select value visible when the session was not writable.
- Updated both change handlers to check session ownership before mutating authoritative state. Pending, observer, unsupported and recovery-blocked sessions restore the selectors to the current game state and do not restart the round.
- Added three regression tests for pending/observer/unsupported mode and size changes, plus the owning-session success path.
- Bumped the Service Worker app-shell cache namespace from v29 to v30 because `app.js` changed; updated lifecycle tests to verify stale v25–v29 cleanup without deleting unrelated caches.
- Detailed audit: `docs/PHASE49_SESSION_INITIALIZATION_AUDIT.md`.
- Automated verification is being run against the final branch head. Real-browser timing and cross-tab tests remain pending under Phase 48.

## Phase 56 — Runtime Lifecycle & Recovery Consistency

- Audited Timed-mode interval behavior across document visibility changes, suspension/resume events, pagehide/BFCache restoration, and the absolute wall-clock deadline.
- Found that the visibility handler reconciled the deadline and saved state when a tab became hidden, but left the one-second polling interval running. This caused avoidable background wakeups and repeated storage writes while the browser throttled the tab.
- Extracted the visibility transition into handleVisibilityChange(). On hide, the owner synchronizes the absolute deadline, persists the active round, and stops the interval. On return to visible, it synchronizes the same deadline, persists the reconciled state, and starts one interval if needed. The deadline is never paused or extended by hiding the tab; an expired round still ends immediately on visibility restoration.
- Added two deterministic regression tests for hidden-tab timer shutdown and visible-tab timer restart. Existing generation-token tests continue to protect against queued callbacks from a stopped timer mutating a later timer session.
- Bumped the Service Worker app-shell cache namespace from remix2048-web-v32 to remix2048-web-v33 because app.js changed. Updated Service Worker lifecycle tests to verify v25–v32 cleanup while preserving unrelated caches.
- Service Worker source review confirmed: installation precaches the versioned app shell before activation completes; activation removes only caches in the app's own namespace and claims clients; the page registers its controllerchange reload listener before registration; the reload is guarded to happen once. Cache Storage failures remain isolated from online fetches, and offline fallback remains best-effort.
- Session lifecycle review confirmed that pagehide persists best-effort and releases the Web Lock even if persistence fails; BFCache pageshow.persisted starts a fresh ownership attempt; stale asynchronous ownership acquisitions are invalidated by the initialization generation; BroadcastChannel remains advisory and is not used to grant ownership.
- Verification boundary: Node.js VM tests validate the authored visibility/timer and Service Worker behavior against controlled doubles. They do not establish browser scheduling, actual battery impact, real Cache Storage update timing, BFCache behavior, crash recovery, or multi-tab lock behavior in Chromium/Firefox/Safari. No interactive browser or physical-device acceptance is claimed.
- No backend, leaderboard, progression schema, or production-root files were changed. PR #1 remains draft and unmerged.

## Phase 57 — Reacquisition Listener Idempotency & Resource Lifecycle

- Audited repeated Web Locks acquisition after BFCache restoration, BroadcastChannel reuse, storage-event registration, document/window lifecycle listeners, interval generation tokens, and short-lived UI timeouts.
- Found a concrete listener accumulation defect: every successful call to initializeSessionOwnership() registered a new window storage listener. BFCache page restoration can legitimately reacquire ownership through the same initialization path, so repeated suspend/restore cycles accumulated duplicate listeners on one live document.
- Added bindStorageOwnershipListener() with a retained handler reference and an idempotent registration guard. The handler reads the current ownership state when an event arrives, so it remains correct if the tab transitions between owner and observer without registering another callback.
- Added a regression test that invokes the binding method twice, verifies exactly one listener is installed, then checks that the same listener responds to the current observer state and ignores unrelated storage keys.
- Reviewed the other long-lived event listeners: they are registered once in the single-page game constructor; BFCache reacquisition does not re-register them. The existing BroadcastChannel is reused rather than recreated on every reacquisition, and timer generation tokens invalidate queued interval callbacks after stop/restart. No broad event-listener teardown framework was added because the game instance has no in-document remount/dispose lifecycle.
- Bumped the Service Worker app-shell cache namespace from remix2048-web-v33 to remix2048-web-v34 because app.js changed. Updated cache cleanup tests to remove v25–v33 while preserving unrelated caches.
- Storage behavior review: storage wrappers contain blocked getters and operation failures; canonical progression and completion recovery fail closed when reads cannot be verified. This does not make browser storage durable: clearing site data, eviction, private-session teardown, or profile loss can still remove local progress.
- Verification boundary: the new test validates idempotent registration with a controlled event target. It does not simulate actual browser BFCache, repeated real Web Locks handoffs, memory profiling, browser storage revocation, or mobile lifecycle behavior. No interactive browser or physical-device acceptance is claimed.
- No backend or legacy leaderboard files were changed. PR #1 remains draft and unmerged; production root remains unchanged.


## Phase 58 — Ownership Initialization Coalescing & Recovery Fault Matrix

### Defect found and fixed

- Reproduced a lifecycle race in which two overlapping calls to `initializeSessionOwnership()` created separate Web Lock coordinators. The earlier attempt could acquire the exclusive lock, while the newer attempt observed it as unavailable. Generation invalidation then released the earlier lock, leaving the current page in read-only observer state even though no other tab owned the lock.
- This can occur when lifecycle/reacquisition paths invoke initialization more than once before the first asynchronous lock request settles. The previous regression test encoded the undesirable end state (observer with no lock held).
- Added a single in-flight initialization promise. Concurrent callers now share the same attempt and only one Web Lock request is issued. The existing generation guard remains in place for genuinely superseded attempts.
- Added a regression test that invokes initialization twice in the same pending window and verifies one lock request, one writable owner, and a retained lock until explicit release.

### Storage and crash-recovery audit

- Re-reviewed active-round primary/backup snapshots, checksums, read-back verification, and the rule that a known-good primary is not replaced unless its exact bytes have first been preserved in the backup.
- Re-reviewed terminal completion ordering: persist pending journal; commit canonical progression idempotently; clear and verify both active-round slots; remove and verify the journal last. Existing fault-injection tests cover backup-write failure, canonical-primary failure after backup preservation, active-save cleanup failure, journal removal that lies about success, and repeated recovery without double-counting.
- Confirmed storage getter/read failures are distinguished from absent values, and canonical progression writes fail closed when the primary or backup cannot be verified. Existing tests cover storage API exceptions, a throwing localStorage getter, mid-commit storage revocation, and denied journal/progression reads.
- A hard browser/process kill can still lose the most recent action between an in-memory board mutation and its next synchronous snapshot write. localStorage is not a transactional per-move journal. If the browser removes all site data or denies every storage operation, local-only progression cannot be reconstructed from a server copy.
- No new storage or completion-ordering defect was found in this source-level/fault-injection review. This is not a real browser crash test or proof of browser quota behavior.

### Verification changes

- Added the Phase 58 ownership-initialization regression test.
- Bumped the app-shell Service Worker cache namespace from `remix2048-web-v34` to `remix2048-web-v35` because `app.js` changed. Updated Service Worker lifecycle expectations to remove v25–v34 while preserving unrelated caches.
- No game rules, progression schema, backend, leaderboard compatibility files, or production-root files were changed.

### Verification boundaries

- Automated Node.js VM tests use controlled Web Locks and Storage doubles. They do not certify actual Chromium/Edge/Firefox/Safari scheduling, BFCache timing, browser process termination, physical-device storage eviction, or private-browsing behavior.
- Interactive browser and physical-device acceptance remains outstanding. No such test is claimed in this phase.
- Draft PR remains unmerged; production deployment is not authorized or performed.


## Phase 59 — Result-Dialog Focus Return & Interaction Lifecycle Audit

### Accessibility defect found and fixed

- The game-over flow correctly moves focus into the result dialog and makes the main game surface inert. However, restarting hid the dialog and removed `inert` from the main surface without returning focus to a meaningful control. Focus could remain on a control that had just become hidden, leaving keyboard users without a predictable continuation point.
- `restartGame()` now detects whether it is closing a visible game-over dialog. After rebuilding and rendering the fresh board, it moves focus to the board container (which already has `tabindex="-1"`). Initial startup and ordinary manual restarts do not steal focus.
- Added two regression tests: focus returns to the board when restarting from the result dialog, and initial startup does not unexpectedly move focus.

### State and resource lifecycle review

- Normal moves, Hammer, Freeze, Undo, Pause and Timed-mode reconciliation all pass through the existing active-round persistence path after their state mutation. Undo restores the gameplay snapshot while preserving elapsed wall-clock time in Timed mode.
- Restart increments the animation generation, invalidating queued move/Hammer animation callbacks from the prior round. Timer generation similarly prevents queued callbacks from an old interval mutating a later round.
- The app registers its long-lived document/window listeners once during its single-page game-instance construction. Timer intervals are explicitly stopped on pause, page suspension, game completion and round restart. Toast and animation effects use bounded timeouts; Web Audio oscillators are scheduled to stop.
- No new data-consistency or unbounded recurring-timer defect was found in this source review. The application currently has no in-document remount/dispose lifecycle, so a general event-listener teardown framework was not introduced.

### Verification and limits

- Added two deterministic focus-regression tests. Automated tests verify authored focus calls and lifecycle state transitions, not actual screen-reader announcements, browser focus behavior, or keyboard usability across browsers.
- Full WCAG 2.2 AA conformance and real assistive-technology acceptance remain outstanding. No real browser/device test is claimed.
- No game rules, persistence schema, backend, leaderboard compatibility files, or production-root files were changed.
- Because `app.js` changed, the Service Worker app-shell cache namespace is bumped from `remix2048-web-v35` to `remix2048-web-v36`; lifecycle tests are updated to clean up v25–v35 while preserving unrelated caches.
- Draft PR remains unmerged and production deployment remains untouched.


## Phase 60 — Interaction Acceptance Preparation & Responsive Accessibility Audit

- Reviewed the five-theme layout, 320px/narrow viewport rules, modal sizing, keyboard shortcuts, focus styling, board controls, touch gesture handling, task/status output and dynamic result surfaces.
- Confirmed board cells are native buttons with per-cell accessible names that include tile value, row/column coordinates and frozen state. Existing keyboard movement and shortcuts remain bound at window level; editable fields are excluded. The game-over dialog retains its modal semantics, focus entry, Tab boundary handling, inert background and focus return on restart.
- Confirmed touch handling rejects multi-touch starts/ends, clears its pending origin on `touchcancel`, and suppresses the synthetic click after a recognized swipe. The board intentionally uses `touch-action:none`; real-device scroll/gesture coexistence still requires manual validation.
- Fixed a semantic-state gap: the pause overlay now synchronizes `aria-hidden` with its visual visibility through one `setPauseMaskVisible()` method. The initial HTML state is hidden from assistive technology; pause, resume, restore, observer preview, restart and game-over paths use the same state boundary.
- Added explicit `input:focus-visible` styling so the legacy player-name field has the same visible keyboard-focus treatment as buttons, links and selects.
- Improved narrow-header resilience: at widths up to 390px, the top bar can wrap and the action group retains its intrinsic width, preventing a visible install prompt from forcing the brand/actions into a single cramped row.
- Added regression tests for pause-overlay ARIA/visual state synchronization, initial hidden semantics, input focus styling and narrow-header wrapping.
- Bumped the Service Worker app-shell cache from `remix2048-web-v36` to `remix2048-web-v37` because the app runtime and shell styles changed.
- Automated tests are source/VM/CSS-structure checks. They do not emulate actual 200% browser zoom, text-only zoom, screen-reader announcements, operating-system forced-colors rendering, touch hardware, browser pinch zoom, or real viewport reflow. These remain explicit manual acceptance items; no real browser, screen reader or physical-device certification is claimed.


## Phase 61 — End-to-End Gameplay & Failure-Scenario Audit

### Gameplay paths reviewed

- Reviewed the state transitions for Classic, Timed, Steps and Daily modes; board-size selection; Daily's fixed 4×4 deterministic seed; move/no-op behavior; combo and task progression; Hammer/Freeze; one-step Undo; pause/resume; timer deadlines; round completion; and active-round restoration.
- Confirmed existing regression coverage for no-op moves, daily seed determinism, Hammer and Freeze Undo, Timed Undo without refunding wall-clock time, pause/restart, stale animation/timer callbacks, task reward replay, completion idempotency, checksum-backed active-session recovery, and Web Locks ownership.
- Found a Steps-mode completion-order defect: when the final allowed move also left no legal moves, the Steps branch called renderAll() before endGame("Step limit reached"). renderAll() could detect the terminal board and end the round first with the generic "No more valid moves" reason. The subsequent step-limit completion was ignored because the round was already marked complete.
- Fixed the ordering: the Steps limit now calls endGame("Step limit reached") directly. endGame() owns the final render, so the authoritative mode-specific reason is preserved while the final board and completion record are still rendered/committed. No extra spawn or frozen-cell tick occurs after the final allowed step.
- Added a regression test that exercises the overlap between the Steps limit and a terminal board and verifies the recorded reason is "Step limit reached", with no post-limit spawn or freeze-duration tick.
- Bumped the Service Worker app-shell cache from `remix2048-web-v37` to `remix2048-web-v38` because app.js changed; updated stale-cache lifecycle expectations accordingly.
- No game scoring formula, Daily seed algorithm, task definitions, power-up charges, undo policy, progression schema, backend, or legacy leaderboard compatibility hooks were changed.
- Verification is based on deterministic Node.js VM tests and source review. It does not certify real browser gameplay, real multi-tab contention, device timing, online service availability, or physical-device behavior. These remain manual acceptance tasks.


## Phase 62 — Game Balance & Replayability Research

- Audited the live game rules in source: five themes are presentation-only; board sizes share a 90% 2 / 10% 4 spawn distribution; Daily is fixed at 4×4; combo increments once per successful merge-producing move and caps at ×2.5; Hammer and Freeze each start with two charges; Freeze lasts three subsequent successful moves.
- Documented the 4×4, 5×5 and 6×6 initial occupancy difference, current score formula, all four mode constraints, task pool/reward bands, achievement set and local progression model.
- Identified a record-comparability caveat: the current overall personal best aggregates different modes and board sizes, although history entries preserve mode and size. Recommendation is to retain the legacy overall best and add mode/size-specific records in a future UI/data enhancement.
- Clarified that Daily is a deterministic, repeatable local-date seed challenge, not a one-attempt-per-day competition. Same-date restarts reproduce the same seeded sequence when actions are identical.
- Recommended no balance-value changes without controlled playtest or simulation evidence. No runtime code, backend, leaderboard compatibility or production-root files changed.
- Full source-grounded report: [Phase 62 — Game Balance & Replayability Research](PHASE62_GAME_BALANCE_RESEARCH.md).
- Verification boundary: source review only; no human playtest, Monte Carlo simulation or real-browser/device acceptance is claimed. PR #1 remains draft and unmerged.


## Phase 63 — Balance Rules Regression Tests

- Added five deterministic regression tests for the documented combo multiplier curve/cap, per-move combo increment/reset behavior, double-merge task progress semantics, Freeze countdown, and the 90%/10% tile-spawn threshold.
- Corrected the combo test to use a floating-point tolerance after JavaScript represented 2.4 as 2.4000000000000004. No gameplay formula was changed.
- GitHub Actions passed on exact latest test head `1dc25ff7d7778aec916ecd48e7358310f993e29b`: **212 passed, 0 failed, 0 skipped** ([run 46584883218](https://github.com/Silence0926/remix-2048/actions/runs/46584883218)).
- Full record: [Phase 63 — Balance Rules Regression Tests](PHASE63_BALANCE_RULE_TESTS.md).
- Test-only phase: no app runtime, Service Worker cache, gameplay balance, backend, leaderboard compatibility or production-root changes. No human playtest or real-browser/device acceptance is claimed.


## Phase 64 — Personal Records & Fair Comparison Design

- Audited the global legacy `remix2048_best`, canonical checksummed progression v2, compatibility mirrors, 20-round history retention, completion journal and backup-preservation protocol.
- Confirmed that current global best combines different modes and board sizes, while the last-20-round history cannot reconstruct complete lifetime mode/size records.
- Specified nine separate personal-best categories: Classic, Timed and Steps × 4×4/5×5/6×6. Daily is date-keyed by its local YYYYMMDD seed, with the latest 30 dates retained, avoiding misleading comparisons across different daily puzzles.
- Preserve the existing all-mode global best and legacy mirror unchanged. New category records begin at feature activation; do not backfill them from truncated history and misrepresent them as lifetime bests.
- Specified a canonical progression v3 payload, version-aware v2/v3 parsing, lazy migration on the next successfully journaled completion, and preservation/readback of the previous verified v2 primary as backup.
- Records remain inside the same checksummed, idempotent completion transaction; no independent storage key or partial commit is permitted.
- Full specification: [Phase 64 — Personal Records & Fair Comparison Design](PHASE64_PERSONAL_RECORDS_DESIGN.md).
- Specification only: no runtime code, storage values, Service Worker cache, backend/leaderboard compatibility or production files changed. No real-browser acceptance claimed.


## Phase 65 — Personal Records v3 Persistence & Safe Migration

- Implemented version-3 canonical progression records while retaining v2 parsing, existing primary/backup keys, checksums, monotonic revisions and journaled completion recovery.
- Added nine fixed mode/size personal-best categories for Classic, Timed and Steps (4×4/5×5/6×6), plus Daily records keyed by the exact local YYYYMMDD seed and bounded to the latest 30 dates.
- Records update only on a strictly higher score; ties preserve prior record details. Legacy Daily completion journals without a verifiable seed remain readable and do not receive a guessed date record.
- A valid v2 envelope is migrated lazily on the next successfully journaled completion. The previous verified v2 primary is preserved byte-for-byte as backup before v3 replaces it. Legacy global `remix2048_best` remains the all-mode aggregate.
- Personal records are committed atomically with lifetime stats, history, achievements and completion IDs. Invalid v3 primary can fall back to a valid v2 backup.
- Bumped Service Worker app-shell cache v38→v39 for the app runtime change.
- GitHub Actions on exact tested head `477232a6ff20cc7cc927a557a708600c362222e0`: **220 passed, 0 failed, 0 skipped** ([run 46658111937](https://github.com/Silence0926/remix-2048/actions/runs/46658111937)).
- Full implementation report: [Phase 65 — Personal Records v3 Persistence & Safe Migration](PHASE65_PERSONAL_RECORDS_V3_IMPLEMENTATION.md).
- HUD and Progress-section presentation are deferred to Phase 66. No backend/legacy leaderboard compatibility file changed. PR #1 remains draft/unmerged; production root unchanged. No real-browser/device acceptance claimed.


## Phase 66 — Contextual Personal Best HUD & Progress UI

- BEST HUD now displays the active category record: Classic/Timed/Steps by board size, or Daily by the active local-date seed. Context label is shown beside the value.
- Progress statistics explicitly label the preserved legacy global record as **All-time best (all modes)**.
- Added Personal bests panel for all nine mode/size categories and the active Daily date, including score, highest tile, moves and empty states.
- Category records are explicitly marked as starting from feature introduction; no incomplete backfill from the last-20-round history is performed.
- A new-record toast appears only after a higher category score is successfully committed in the journaled progression transaction.
- Bumped Service Worker app-shell cache v39→v40 for app.js, HTML and CSS changes.
- GitHub Actions on exact tested head `c479b99fcce5a258b72f998e1f5d5577e84b9ebb`: **223 passed, 0 failed, 0 skipped** ([run 46658816198](https://github.com/Silence0926/remix-2048/actions/runs/46658816198)).
- Full report: [Phase 66 — Contextual Personal Best HUD & Progress UI](PHASE66_PERSONAL_RECORD_UI.md).
- Automated fake-DOM tests do not replace real browser visual/accessibility/device acceptance. Backend/legacy leaderboard compatibility remains untouched; PR #1 remains draft/unmerged.

## Phase 67 — v3 Persistence Stress & Recovery Audit

- Added fault-injection tests for v2→v3 migration when backup preservation or the subsequent primary write is denied; verified the only known-good v2 bytes remain recoverable.
- Added v3 corrupt-primary / valid-backup recovery, monotonic revision continuation, higher-revision selection and checksum-mismatch fallback tests.
- Added a Daily retention test spanning the 2026→2027 year boundary; the newest 30 valid dates remain in newest-first order.
- Found and fixed a compatibility edge case where a higher legacy `remix2048_best` could be overwritten during a v2→v3 completion if the canonical v2 statistic was lower. The v3 completion now preserves the maximum global best; a denied legacy-key read fails closed and retains retryability.
- Personal records remain mode/size/date scoped and are committed with the same completion transaction. Completion-ID idempotency remains bounded to the newest 500 IDs.
- Bumped the Service Worker app-shell cache from `remix2048-web-v40` to `remix2048-web-v41`; updated cache lifecycle tests and cleanup fixtures.
- GitHub Actions passed on exact final head `012a490c2d6913d647b3048fb44af23f7dfe5a7b`: **230 passed, 0 failed**; JavaScript syntax checks passed ([push run 46664247007](https://github.com/Silence0926/remix-2048/actions/runs/46664247007), [PR run 46664262577](https://github.com/Silence0926/remix-2048/actions/runs/46664262577)).
- Full report: [Phase 67 — v3 Persistence Stress & Recovery Audit](PHASE67_V3_PERSISTENCE_STRESS_AUDIT.md).
- Verification remains deterministic Node.js VM/fake-storage coverage. Real-browser quota/crash/PWA, audio, accessibility and physical-device acceptance remain outstanding. PR #1 remains draft/unmerged; production root unchanged.

## Phase 68 — Browser-Level Gameplay Acceptance Preparation

- Added Playwright Chromium smoke tests against the actual web app served on localhost, complementing Node VM logic tests.
- Added `playwright.config.cjs` and `.github/workflows/browser-acceptance.yml`. CI installs Playwright temporarily, installs Chromium, runs browser acceptance and uploads HTML/trace/screenshot artifacts. No runtime dependency or local user installation is introduced.
- Initial browser scenarios cover application shell and accessible controls, all five theme cycles and persistence after reload, 5×5/6×6 board resizing, pause/resume overlay, 320px mobile overflow and PWA manifest/Service Worker activation.
- Full report: [Phase 68 — Browser Acceptance Preparation](PHASE68_BROWSER_ACCEPTANCE_PREPARATION.md).
- Chromium browser acceptance now passes **8/8 scenarios** on the current Phase 68 runtime revision. Coverage includes theme persistence, 5×5/6×6 resizing, pause/resume, keyboard move/undo/restart, 320px mobile and 768px tablet overflow, Service Worker activation and offline cached-shell reload.
- The first browser runs exposed and fixed a narrow-screen header overflow plus a tablet sound-control width overflow. Service Worker cache namespace is now v42.
- Full report: [Phase 68 — Browser-Level Gameplay Acceptance](PHASE68_BROWSER_ACCEPTANCE_PREPARATION.md); [successful Chromium run](https://github.com/Silence0926/remix-2048/actions/runs/46675497221).
- Remaining scope includes full victory/game-over paths, all modes, audio playback, screen-reader output, install prompts, offline process restart, quota/eviction, Firefox/Safari, iOS/Android and physical touch hardware.
- Production root remains unchanged; PR #1 remains draft and unmerged.
