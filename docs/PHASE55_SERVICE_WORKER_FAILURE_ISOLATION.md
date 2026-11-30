# Phase 55 — Service Worker Cache Failure Isolation

**Branch:** `redesign/visual-foundation`  
**Scope:** Cache Storage access failures, quota/write failures, network fallback and offline degradation.  
**Release boundary:** PR #1 remains open/draft; no merge or production deployment.

## Defect found

The fetch handler previously awaited `caches.open(CACHE_NAME)` and `cache.match()` before entering the network error boundary. If Cache Storage access was denied or threw, the intercepted request could reject before attempting the network. This made an optional PWA optimization a dependency of online asset delivery.

## Fix implemented

- Cache open and cache read are now best-effort operations.
- A Cache Storage open/read failure falls through to the normal network fetch.
- A successful network response is returned even when Cache Storage cannot be opened or written.
- Cache writes remain best-effort and do not replace a successful network response with a cache error.
- Offline navigation still attempts the cached app-shell fallback when Cache Storage is readable.
- If both Cache Storage and network are unavailable, the worker returns the existing explicit HTTP 503 offline response.

## Regression tests added

1. Cache Storage open failure + successful network fetch returns HTTP 200 and the network body.
2. Cache Storage open failure + network failure returns the explicit HTTP 503 response rather than an unhandled rejection.
3. Cache Storage write/quota failure does not discard a successful network response.

## Cache lifecycle

The Service Worker script changed, so the app-shell cache namespace was bumped from `remix2048-web-v31` to `remix2048-web-v32`. Activation now removes the stale v31 cache in addition to previously retired versions. The isolated preview deployment workflow rewrites the prefix to its separate `remix2048-preview-web-v32` namespace.

## Verification

The branch-head CI result is recorded after the final commit completes. The VM harness verifies deterministic exception paths; it does not prove browser-vendor-specific Cache Storage behavior or actual quota exhaustion.

## Still pending

- Real browser private-mode and storage-denial tests.
- Actual Cache Storage quota pressure and eviction.
- Offline cold launch after a failed/partial installation.
- Old/new Service Worker handoff while a game tab remains open.
- Chrome, Edge, Firefox, Safari and physical mobile acceptance.

## Release status

- Runtime fix: `web/service-worker.js`.
- Service Worker cache namespace: `remix2048-web-v32`.
- Production root: unchanged.
- PR #1: open, draft, unmerged.
