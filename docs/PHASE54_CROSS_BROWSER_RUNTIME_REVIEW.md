# Phase 54 — Cross-Browser Runtime Compatibility & Recovery Review

**Branch:** `redesign/visual-foundation`  
**Scope:** Web Locks failure semantics, browser storage access, Service Worker scope/update behavior, offline dependency closure and progressive enhancement.  
**Release boundary:** PR #1 remains open/draft; no merge or production deployment.

## Executive result

The source-level review found no new gameplay/runtime defect requiring an application-code change. It added regression coverage for Service Worker scope isolation and cache-busted app-asset URLs. The existing app-shell cache remains `remix2048-web-v31`; no runtime asset changed, so no cache namespace bump is required.

## Findings

### 1. Web Locks and multi-tab ownership

- `getWebLocksManager()` guards both a missing `navigator` and a throwing `navigator.locks` capability getter.
- `SessionLockCoordinator.acquire()` handles a missing manager, synchronous `request()` exceptions, and asynchronous request rejection by entering the explicit `unsupported` state.
- The application remains fail-closed when Web Locks is unavailable. It does not substitute BroadcastChannel or timestamp/localStorage leases as an exclusive lock.
- BroadcastChannel is advisory only. Runtime send failures disable the channel without transferring ownership authority away from Web Locks.
- This is source and deterministic-test evidence, not proof of browser-specific scheduling or lock behavior.

### 2. Browser storage lifecycle

- Storage reads, writes and removals are wrapped in exception handling, including restricted contexts where accessing the `localStorage` global itself throws.
- Critical recovery paths distinguish a failed read from an absent key and block recovery rather than silently treating inaccessible data as empty.
- Active-session and progression writes use read-back verification and preserve verified backups where required.
- If storage is denied, evicted, cleared, or unavailable for the lifetime of a private session, browser-local progress cannot be guaranteed. There is no server-side backup in this product configuration.
- No destructive storage test was run against a user profile.

### 3. Service Worker scope and cache behavior

- The worker derives app-asset paths relative to `self.registration.scope`, which allows the production root and the nested `/preview/` deployment to use their own scoped asset paths.
- Query strings do not change an asset's pathname, so cache-busted requests for an allowlisted asset should still match the app-shell allowlist.
- New deterministic tests cover query-string matching, nested preview-scope isolation, and bypass of same-origin files outside the explicit allowlist.
- Activation deletes only stale caches with the worker's own `remix2048-web-` prefix and claims clients after activation work completes.
- Installation uses `cache.addAll()`; if a required app-shell resource cannot be precached, installation fails rather than activating a partially populated shell. Online gameplay remains independent of successful optional Service Worker registration.
- Actual old/new worker handoff, browser update prompts, cache quota behavior and simultaneous root/preview registrations still require real-browser testing.

### 4. Offline dependency closure and progressive enhancement

- The document's local runtime dependencies are `styles.css`, `config.js`, `app.js`, `manifest.webmanifest`, and the two SVG icons; all are in the app-shell precache list.
- Google Fonts are external network resources and are intentionally not part of the offline shell. CSS fallback fonts must remain usable when those requests fail.
- Cloud leaderboard access remains opt-in through explicit API configuration; the local-only default avoids a runtime dependency on a remote API.
- Web Audio, Service Worker registration and installation prompts remain optional capabilities with guarded failure paths.

## Automated verification added

1. A cache-busted request to an allowlisted asset is still matched by pathname.
2. A worker registered under `/preview/` matches preview assets but does not intercept production-root app assets.
3. A same-origin file outside the explicit app-shell allowlist is not intercepted.

The existing Web Locks, persistence, PWA and Service Worker suites continue to cover their previously documented failure cases. The final branch-head CI run completed successfully on commit `e029f53510535e79ac94c2f119dae163a4106881`: **196 passed, 0 failed, 0 skipped**, with JavaScript syntax checks passing ([run 46471555687](https://github.com/Silence0926/remix-2048/actions/runs/46471555687)).

The initial cache-busted request test incorrectly expected the Cache API to match a query-bearing request against a query-free cache key. The test was corrected to verify the actual intended behavior: the scoped asset request is intercepted and its cache miss falls back to the network. The final run verifies this behavior without assuming `Cache.match()` ignores search parameters.

The isolated preview deployment completed successfully ([run 46471412531](https://github.com/Silence0926/remix-2048/actions/runs/46471412531)); it does not change the production root.

## Not verified in this phase

The following remain **PENDING** and must not be treated as passed:

- Chrome/Edge/Firefox/Safari real-browser execution.
- Actual multi-tab Web Locks contention and BFCache reacquisition.
- Real Service Worker update handoff while old pages remain open.
- Offline cold launch and browser-managed cache eviction.
- Private browsing behavior across browser vendors.
- Actual quota exhaustion, storage revocation and process termination.
- Screen-reader, keyboard, touch and physical mobile-device acceptance.

The manual matrix in `docs/PHASE48_BROWSER_ACCEPTANCE.md` remains the acceptance record. VM tests do not substitute for browser/device testing.

## Release status

- Runtime source changes: none.
- Service Worker cache namespace: `remix2048-web-v31` (unchanged).
- Production root: unchanged.
- PR #1: open, draft, unmerged.
- Preview deployment: completed successfully; preview remains at https://silence0926.github.io/remix-2048/preview/.
