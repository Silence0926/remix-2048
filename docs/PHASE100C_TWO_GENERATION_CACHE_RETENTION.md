# Phase 100C — Two-Generation Service Worker Cache Retention

**Status:** Implemented on an isolated branch; automated CI validation pending. No merge, release, deployment, or production storage cutover is authorized.

## Objective

Retain the active app-shell cache and the immediately preceding numeric app-shell cache. This provides a bounded rollback asset window while preventing unbounded Cache Storage growth.

## Policy

- Cache names must follow `remix2048-web-vN`, where `N` is a non-negative safe integer.
- On activation, retain the current worker's cache.
- Also retain the highest recognized cache version strictly lower than the current version, if one exists.
- Delete other recognized numeric caches under the Remix 2048 cache prefix. This removes older generations and stale future-version caches after a rollback.
- Preserve cache names under the prefix that do not match the recognized numeric format. The worker must not guess whether an unknown cache belongs to a migration or another subsystem.
- Do not touch caches outside the `remix2048-web-` namespace.
- If cache enumeration fails, activation continues and cleanup is skipped. If deletion of one stale cache fails, activation continues and that cache remains.

## Rollback semantics and limitations

This is **app-shell cache retention**, not a complete offline rollback mechanism.

- When v47 activates over v46, both v47 and v46 app-shell caches remain.
- When v48 activates over v47, v48 and v47 remain; v46 is removed. Retention is therefore bounded to two recognized generations.
- If the worker is explicitly rolled back to v46 while online, it can install/activate and use the retained v46 cache; activation removes the newer v47 cache.
- Retaining v46 assets does not itself cause a v47 worker to execute v46 code.
- A browser cannot be assumed to download/reinstall an older Service Worker script while offline. Therefore this policy does not claim that a user can initiate a full worker rollback without network access.
- Cache Storage is best-effort and may be evicted by the browser or unavailable in restricted/private contexts.
- This policy does not roll back IndexedDB schema changes or guarantee that old application code can interpret a newer database. Database compatibility must be independently enforced and tested before any production cutover.

## Automated acceptance added

The production-worker browser fixture now checks:

1. v46 installs.
2. v47 activates while retaining v46.
3. LocalStorage and IndexedDB records survive the update.
4. A network-available rollback to v46 activates and removes v47 without deleting origin storage.
5. A subsequent v47 → v48 progression retains v47 and removes v46, proving the two-generation bound.

The test uses the production Service Worker source with only its cache-version constant varied by the fixture. It does not load the production game application in the rollback fixture.

The unit regression suite also verifies that the immediately preceding numeric cache is retained, only generations older than that predecessor are deletion candidates, and a failed stale-cache deletion does not block activation. The shared application-engine Service Worker harness applies the same retention expectation.

## Remaining validation

- Confirm the browser acceptance workflow passes on this branch.
- Confirm Chromium, Firefox, and WebKit compatibility workflow passes.
- Test cache enumeration/deletion failure behavior where feasible.
- Continue to Phase 100D only after CI passes. Phase 100D must define old-app/new-database schema compatibility; it must not infer compatibility from cache retention.

## Approval boundary

This change remains isolated in a review branch. Do not merge it into the production branch, deploy it, switch the authoritative progress store, or delete legacy LocalStorage saves without separate explicit approval.


## Final CI verification — 2026-12-05

Verified on PR #4 head commit `a72d68b54cccf311682cc907350608d0bfb29f98`:

- Web Game Logic Tests: workflow completed successfully.
- Browser Acceptance Tests: workflow completed successfully.
- Cross-browser Compatibility: workflow completed successfully in Chromium, Firefox, and WebKit.
- Each cross-browser job reported **43 passed** (129 browser-engine test executions across the three jobs).

Workflow runs:
- Web Game Logic Tests: https://github.com/Silence0926/remix-2048/actions/runs/47459954177
- Browser Acceptance Tests: https://github.com/Silence0926/remix-2048/actions/runs/47459954319
- Cross-browser Compatibility: https://github.com/Silence0926/remix-2048/actions/runs/47459954186

These results establish automated CI coverage on the PR head; they are not physical-device testing, actual browser quota-exhaustion testing, or approval for production cutover. PR #4 remains Draft and unmerged.
