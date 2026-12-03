# Phase 53 — Browser Runtime Acceptance & Offline App-Shell Audit

**Branch:** `redesign/visual-foundation`  
**Scope:** preview runtime acceptance readiness, offline startup dependency closure, Service Worker app-shell behavior and browser/device test evidence.  
**Release boundary:** PR #1 remains open/draft; no merge or production deployment.

## Executive result

Phase 53 found and fixed a concrete offline-startup dependency omission. The HTML shell loads both `config.js` and `app.js`, but the Service Worker precache list previously omitted `config.js`. The worker only intercepts same-origin requests explicitly listed in its app-asset allowlist; therefore, an offline reload could serve cached HTML and app code while the runtime configuration script was unavailable.

The Service Worker now precaches and handles `./config.js`, and its cache namespace is `remix2048-web-v31`. A deterministic regression test verifies that the configuration file is included in installation precache and served from cache when the network is unavailable.

## Finding and correction

### Before

- `web/index.html` includes `<script src="config.js">` followed by `<script src="app.js">`.
- The Service Worker precached the document, styles, app bundle, manifest and icons, but not `config.js`.
- `isAppAssetRequest()` only recognizes entries in the `ASSETS` array. A missing configuration entry therefore bypassed the app-shell cache route.

### After

- Added `./config.js` to the Service Worker `ASSETS` precache list.
- Bumped the app-shell cache namespace from `remix2048-web-v30` to `remix2048-web-v31`.
- Updated the Service Worker lifecycle test to verify v31 installation and removal of stale v25–v30 caches while preserving unrelated caches.
- Added a test that loads the cached `config.js` response while the network fetch path is offline.

This change does not alter the configuration semantics, cloud leaderboard compatibility hooks, gameplay logic or persistence format.

## Automated verification

The Service Worker VM suite now checks:
1. v31 app-shell installation includes `config.js`.
2. Activation removes only stale caches in the app's namespace, including v30.
3. Same-origin configuration requests are recognized as app assets.
4. Cached `config.js` is served while the network is unavailable.
5. Existing navigation fallback, static asset handling and request isolation remain covered.

The broader Node.js test suite and JavaScript syntax check must pass on the final branch head before this phase is considered code-verified.

## Browser execution status

The connected browser session currently exposes read-only tab inspection. Its open tabs do not include the 2048 preview, and no authorized interactive browser-control/handoff tool is available in this session. Consequently, I did not navigate, click, execute gameplay, inspect DevTools, change network conditions or manipulate browser storage.

The following remain **PENDING**, not passed:
- Real Chrome/Edge cold start and console/network inspection.
- Keyboard and pointer/touch gameplay.
- Actual offline cold launch with Service Worker installed.
- Multi-tab Web Locks ownership and owner handoff.
- Actual quota exhaustion, storage denial and process termination recovery.
- PWA installation/update behavior.
- Firefox/Safari and physical Android/iOS/iPadOS checks.

The browser acceptance matrix in `docs/PHASE48_BROWSER_ACCEPTANCE.md` remains the authoritative manual test plan. A successful CI run, deployment run, HTTP 200 response or VM test is not a substitute for real-browser observation.

## Acceptance evidence required to close Phase 53

For each browser/device run, record exact browser version, OS/device, viewport, scenario, PASS/FAIL/BLOCKED, observed behavior, console/network errors and screenshot/recording reference. Storage and crash tests must use a disposable profile and must never risk the user's only production data.

## Current status

- Offline app-shell dependency gap: **FIXED in source and regression-tested**.
- Automated code verification: **pending final CI result**.
- Preview deployment: **pending final deployment result**.
- Interactive browser/device acceptance: **BLOCKED by unavailable interactive browser control in this session**.
- Production root: **unchanged**.
- PR #1: **open, draft, unmerged**.
