# Phase 68 — Browser-Level Gameplay Acceptance

**Status:** Initial Chromium acceptance suite passing — 8/8 scenarios.  
**Verified commit:** `1f2790948d879c68a2319fc28c607ff6591bdfe3`  
**Scope:** Real Chromium DOM, event, responsive-layout and PWA smoke tests, complementing the deterministic Node VM regression suite.

## Browser automation

- Playwright is installed temporarily inside GitHub Actions; it is not a production dependency and requires no local installation from the user.
- GitHub Actions uses Ubuntu 24.04, installs Chromium, serves the actual `web/` application over localhost and uploads HTML/trace/screenshot artifacts.
- Browser tests run sequentially with fresh local/session storage per test to prevent persisted rounds from leaking state between scenarios.
- CI workflow: [Browser Acceptance Tests](https://github.com/Silence0926/remix-2048/actions/runs/46675497221).

## Verified Chromium scenarios

1. Initial application shell, initialized board and accessible controls render.
2. All five themes cycle and persist after reload.
3. 5×5 and 6×6 board-size selections rebuild the expected grid dimensions.
4. Pause overlay appears and the round resumes.
5. 320px mobile and 768px tablet viewports retain a usable board without horizontal page overflow.
6. Keyboard movement, undo and restart preserve a playable round.
7. Manifest loads and a Service Worker becomes active under localhost.
8. After the Service Worker controls the page, the cached app shell reloads and remains playable with the browser network set offline.

The final run reported **8 passed, 0 failed**. Node regression CI also passed on the same functional test revision before the final CSS-only tablet width correction.

## Findings and fixes

- First Chromium execution exposed stale assumptions in accessible-name selectors and a CSS Grid assertion. Tests now target stable control IDs and count computed grid tracks.
- Persisted session recovery can intentionally reopen a previous round paused. Each browser test now clears local/session storage before app startup, and the suite runs with one worker to avoid hidden-tab/lifecycle interference.
- A real 320px overflow was traced to the top action controls; the header now wraps at narrow widths.
- A further 6px overflow at 768px was traced to the sound control's fixed width despite its text label. Its width now follows content, and the 320px/768px assertions both pass.
- Service Worker cache namespace advanced from v41 to v42 for the runtime CSS change; the regression fixture verifies that v41 is retired.

## Boundaries and remaining acceptance work

- Offline coverage proves a cached app-shell reload in an offline browser context. It does **not** certify browser-process termination/relaunch, operating-system network transitions, cache eviction or storage-quota behavior.
- These tests do not yet certify complete game-over/2048 victory paths, all game modes, touch hardware, audio playback, screen-reader output, install prompts, Firefox, Safari/WebKit, iOS or Android devices.
- The workflow tests Chromium in GitHub Actions; it is not a substitute for hands-on testing on physical phones/tablets.
- Production root remains unchanged. PR #1 remains draft/unmerged until explicit user approval.
