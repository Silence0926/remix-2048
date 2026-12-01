# Phase 68 — Browser-Level Gameplay Acceptance Preparation

**Status:** Browser automation scaffold added; CI execution pending.  
**Scope:** Real Chromium DOM/event/layout/PWA smoke tests, complementing the deterministic Node VM regression suite.

## Browser automation

- Added Playwright configuration using a temporary CI-only dependency. No runtime package or application dependency is added.
- GitHub Actions installs Chromium, serves the actual `web/` application over localhost (a secure context for Service Worker APIs), executes browser tests and uploads HTML/trace/screenshot artifacts on every run.
- CI covers the actual browser DOM and event lifecycle rather than only evaluating game methods in a Node VM.

## Initial Chromium acceptance scenarios

1. Initial application shell, board cells and accessible action controls render.
2. All five themes cycle and persist after a reload.
3. 5×5 and 6×6 board-size selections rebuild the expected number of cells.
4. Pause overlay appears and clears when resumed.
5. 320px mobile viewport has no horizontal page overflow and retains a usable board width.
6. Manifest loads and a Service Worker becomes active under localhost.

## Boundaries

- These are initial smoke tests, not exhaustive gameplay acceptance. They do not yet certify all keyboard/touch paths, full round completion, audio playback, screen-reader output, install prompts, offline behavior after process termination, browser quota/eviction or physical devices.
- Chromium CI does not represent Firefox, Safari, iOS WebKit or Android hardware.
- The browser workflow installs Playwright only in the CI job; no new production/runtime dependency or user-side installation is required.
- Production root remains unchanged. PR #1 stays draft/unmerged until the user explicitly approves release.
