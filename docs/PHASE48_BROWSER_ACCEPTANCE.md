# Phase 48 — Real-Browser Acceptance Plan

**Status:** Acceptance plan prepared; live preview reachability checked; interactive browser and physical-device acceptance remains pending.  
**Scope:** Redesign branch preview only. This document does not authorize merging PR #1 or changing the production deployment.

## 1. Evidence collected

| Check | Result | Evidence boundary |
|---|---|---|
| Public preview endpoint | HTTP 200 | Live page fetch returned HTML successfully for `https://silence0926.github.io/remix-2048/preview/` on 2026-11-30. |
| Page metadata | Readable | Document title: `2048 Remix — A little puzzle break`; viewport metadata includes `width=device-width, initial-scale=1.0, viewport-fit=cover`; theme color `#fff3e9`. |
| Main content extraction | Readable | Page extraction identified the 2048 board-game content, score/combo UI, Daily challenges, Hammer/Freeze tools and local progression messaging. |
| Interactive gameplay | NOT VERIFIED | A remote interactive-browser attempt exceeded its execution timeout. No keyboard/touch action or resulting board state is claimed. |
| Console/runtime errors | NOT VERIFIED | No browser DevTools console session was available. |
| Responsive rendering at 390 × 844 | NOT VERIFIED | Metadata declares a responsive viewport; that is not proof of a usable mobile layout. |
| Chrome / Edge / Firefox / Safari | NOT CERTIFIED | No engine-specific test session was completed. |
| Android / iOS physical devices | NOT TESTED | No physical device was connected. |

A successful HTTP response and readable page content prove that the preview is reachable; they do not prove that its JavaScript initializes correctly or that gameplay works in a real browser.

## 2. Desktop browser matrix

Run the following matrix against the preview URL. Record the exact browser version, operating system, date, tester, result and evidence for every row.

| Browser | Core gameplay | Multi-tab ownership | Offline reload | SW update | PWA install |
|---|---|---|---|---|---|
| Chrome (current stable) | Pending | Pending | Pending | Pending | Pending |
| Edge (current stable) | Pending | Pending | Pending | Pending | Pending |
| Firefox (current stable) | Pending | Pending | Pending | Pending | Native install flow / N/A |
| Safari (current stable, macOS) | Pending | Pending | Pending | Pending | Native install flow / N/A |

### Desktop scenarios

1. **Cold load:** Open the preview in a clean profile; confirm the page renders, no uncaught exception occurs, the board is usable and no missing app-shell asset is reported.
2. **Keyboard gameplay:** Use all four arrow keys. Confirm valid moves change the board, merges update score, no-op moves do not spawn a tile, and keyboard shortcuts do not hijack text-entry controls.
3. **Touch / pointer:** Confirm a single swipe maps to one move, a tap does not become a swipe, multi-touch does not accidentally move the board, and touch cancellation does not leave stale gesture state.
4. **Theme persistence:** Switch through Candy World, Ocean Dream, Forest Garden, Sunset Dream and Neon Arcade. Confirm each theme changes the scene and tile presentation, then reload and confirm the selected theme persists.
5. **Round persistence:** Make several moves, reload, and verify a valid active round restores paused with the expected board and score. Repeat with a deliberately interrupted tab/process where safe.
6. **Timed mode recovery:** Save a Timed round, wait while the page is closed, reopen and verify elapsed wall-clock time is deducted rather than refunded.
7. **Two-tab ownership:** Open the same preview in two tabs. Confirm exactly one tab can mutate the active session; the observer remains read-only. Close the owner and verify the remaining tab only becomes writable after acquiring the actual Web Lock.
8. **Web Locks unavailable:** In a controlled test profile/context where Web Locks is unavailable, verify the game fails closed for writable ownership and does not fall back to a localStorage heartbeat or BroadcastChannel message as a lock.
9. **Offline app shell:** After a successful online load and Service Worker installation, switch offline and reload. Confirm cached app shell navigation succeeds. Request an uncached asset and verify the documented failure behavior.
10. **Service Worker update:** Publish a preview update while a round is active. Verify update activation/reload does not silently corrupt saved progress and that the new cache namespace is active.
11. **Storage restrictions:** Test blocked storage and quota/security exceptions in a disposable profile. Confirm the UI remains usable where possible, does not claim failed writes were saved, and preserves recoverable backups.
12. **PWA installation:** In browsers that expose an install prompt, test accept, dismiss and repeated-click behavior. In browsers without that API, verify the browser-native install/add-to-home-screen route instead.

## 3. Mobile acceptance matrix

| Platform | Browser | Viewport/device | Status |
|---|---|---|---|
| Android | Chrome | 360 × 800 and a current physical phone | Pending |
| Android | Edge | Current physical phone, if supported in target coverage | Pending |
| iOS | Safari | Current iPhone; include a small and a large viewport | Pending |
| iPadOS | Safari | Tablet viewport and orientation changes | Pending |

### Mobile scenarios

- Verify no horizontal page overflow at 360 CSS px and 390 CSS px widths.
- Verify board cells remain square, readable and individually tappable.
- Verify safe-area insets do not cover the header, toolbar, modal actions or bottom content.
- Verify portrait/landscape rotation does not lose the current round.
- Verify touch gestures do not scroll the page unintentionally while moving tiles.
- Verify result dialogs and history remain scrollable with the on-screen keyboard absent/present as applicable.
- Verify Add to Home Screen / standalone launch where the platform supports it.
- Verify offline relaunch from the installed app after a successful online install.

## 4. Pass / fail criteria

A scenario passes only when the expected behavior is observed in the named browser/device and recorded with evidence. A source-code test, VM fake, HTTP 200 response, or page-content extraction cannot be substituted for that observation.

A browser/device row is **Blocked** when the required hardware, browser, permissions or test environment is unavailable. It must not be marked Passed by inference.

Any data loss, duplicate writable ownership, uncaught runtime exception, unusable core controls, broken offline shell after successful installation, or false “saved” confirmation is a release-blocking failure.

## 5. Known architectural constraints to verify

- Web Locks is the sole authority for writable multi-tab ownership. Browsers without Web Locks must fail closed; do not weaken this invariant to improve nominal compatibility.
- BroadcastChannel is advisory only and may be absent.
- Web Audio is optional. Blocked or unavailable audio must not block gameplay.
- Service Worker and offline behavior require a secure context and browser support.
- `beforeinstallprompt` is not universal; Firefox and Safari may require native browser installation flows.
- Progression is local to the browser origin. Clearing site data, private-session teardown, profile deletion or storage eviction can remove local saves; there is no server-side recovery copy.
- SVG icon acceptance and PWA install presentation require platform-specific verification.

## 6. Completion record template

For every test execution, append a dated record containing:

- Browser / version:
- OS / device:
- Viewport / display scale:
- Test scenario:
- Result: PASS / FAIL / BLOCKED
- Steps and observed result:
- Console/network errors:
- Screenshot or recording reference:
- Follow-up issue / owner:

**Current conclusion:** Preview availability is confirmed. Interactive real-browser acceptance, browser-engine certification and physical-device testing remain open.
