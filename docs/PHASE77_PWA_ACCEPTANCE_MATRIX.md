# Phase 77 — PWA Acceptance Matrix & Release Readiness

**Status:** Acceptance matrix drafted from verified repository tests. Physical-device QA remains outstanding.

## Purpose

Consolidate the Service Worker, offline gameplay, session recovery, and multi-tab results into one release-readiness matrix. This phase does not authorize merging, releasing, or deploying the redesign.

## Verified automated coverage

| Area | Verified behavior | Evidence / limitation |
|---|---|---|
| Initial Service Worker claim | First controller claim does not trigger an unnecessary page reload | Phase 72 regression tests |
| Worker installation | App shell is precached before the new worker requests activation | Node Service Worker tests |
| Real browser update | Chromium performs a browser-managed Worker update using the native registration update mechanism | Phase 76 fixture test |
| Actual app update | Real game files run under v44, update to v45, reload, and restore the same active round | Phase 76 application test |
| Failed installation | Failed app-shell precache leaves the previous worker active; incomplete candidate cache cleanup is best-effort | Phase 76 browser + Node tests |
| Offline update check | Existing v44 controller remains authoritative during the offline check; later online retry updates the app | Phase 76 browser test |
| Offline gameplay | Cached shell reloads offline, accepts a move, and restores the interrupted round after another offline reload | Phase 74 browser test |
| Multi-tab observer | Second tab is read-only, receives live previews, and can acquire ownership after the first tab closes | Phase 73 browser test |
| Simultaneous app update | Two actual game tabs update together; both adopt v45, exactly one is writable, and both retain the same board | Phase 76-E browser test |
| Timed-mode suspension | Freeze/resume event handling reconciles the absolute deadline | Chromium-dispatched lifecycle events; not real OS suspension |
| Cache cleanup failure | Cache key enumeration/deletion failures do not block activation | Node Service Worker tests |
| Cache write failure | Network response remains usable when Cache Storage write fails | Node Service Worker tests |

## Final Phase 76 CI evidence

- Chromium: **25 passed, 0 failed** — https://github.com/Silence0926/remix-2048/actions/runs/46813730202
- Node.js: **236 passed, 0 failed** — https://github.com/Silence0926/remix-2048/actions/runs/46813730178
- Validated commit: `6980ea5177738bc1526c86c13bf4091fa59657ee`

These results are CI evidence from Chromium and Node.js. They are not physical-device certification.

## Not yet verified on physical devices

The following remain explicit release-readiness gaps:

1. Android Chrome installed-PWA update and relaunch behavior.
2. iOS Safari / Home Screen web app update behavior, if iOS remains a supported target.
3. Real operating-system background suspension, process termination, and resume.
4. Browser storage pressure and actual disk-quota exhaustion on a device.
5. Browser-specific behavior outside Chromium (Firefox and WebKit).
6. Long-running repeated upgrades across several deployed versions.
7. Update behavior when the browser is closed during installation and reopened later.

The automated tests simulate selected failure and lifecycle conditions; they do not claim to reproduce every operating-system or storage implementation.

## Device QA gate for a future isolated preview

When an isolated preview deployment workflow is available, use the following manual acceptance sequence on a physical device:

1. Open the preview online and wait until the app is controlled by its Service Worker.
2. Start a round and make several moves.
3. Install the preview as a Home Screen app where supported.
4. Publish a newer version to the isolated preview only.
5. Reopen or foreground the installed app and verify the update is adopted.
6. Verify the previous round is restored, paused, and has the same board and move count.
7. Open a second tab/window and verify only one session can mutate the game.
8. Disable network access, verify cached gameplay, then reconnect and verify update recovery.
9. Record device model, OS version, browser version, install mode, and result for each run.

Do not run this sequence against the production root before explicit release approval.

## Release policy

- PR #1 remains open and Draft.
- Production root remains unchanged.
- No merge, release, or production deployment is authorized.
- Preserve backend/leaderboard compatibility files and existing data contracts.
- Do not claim device QA complete until the physical-device checks above are actually performed.

## Next work

The next engineering phase should focus on storage-pressure resilience and browser compatibility strategy. Start with a targeted review of quota behavior and storage persistence APIs; do not change storage schema or progression contracts without a separately tested migration plan.
