# Phase 80 — Storage Persistence and Eviction Resilience

**Status:** Runtime support implemented. Current-branch automated coverage passed in the later Phase 81 CI; one earlier Chromium run exposed a test-fixture issue that is recorded below.

## Objective

Expose the browser's storage-persistence decision to the player without implying that local saves are permanent or guaranteed.

## Product behavior

A collapsed **Local save protection** disclosure now explains the local-only save boundary. When opened, it:

- Checks `navigator.storage.persisted()` without prompting.
- Displays a storage-usage / quota estimate when `navigator.storage.estimate()` is available.
- Offers **Request protection** as an explicit user action.
- Calls `navigator.storage.persist()` only after the player clicks the button.
- Reports grant, denial, unsupported API, and API failure separately.
- Never blocks gameplay or mutates the existing active-round save format.

The request is deliberately not automatic. Firefox may present a permission prompt; Safari and Chromium-family browsers may make an automatic decision based on browser policy and engagement signals. The browser remains the authority.

## Important limitations

1. Persistent storage reduces automatic eviction risk; it does not prevent users from clearing site data or guarantee recovery from device failure.
2. `estimate()` reports approximate usage and quota values, not a precise free-space guarantee.
3. A complete origin-data eviction can remove localStorage, Cache Storage, and other origin data together. A backup stored in the same origin cannot survive deletion of that entire origin bucket.
4. Because this game is intentionally local-first and has no active remote account/cloud-save product, it cannot distinguish a first visit from a return visit after a complete origin wipe with certainty. It must not claim that a cleared save can be reconstructed.
5. No cloud backup, account system, or new persistence dependency was introduced.

## References

- MDN `StorageManager.persist()`: https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist
- MDN `StorageManager.persisted()` / `estimate()`: https://developer.mozilla.org/en-US/docs/Web/API/StorageManager
- MDN storage quotas and eviction criteria: https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria

## Validation coverage

Browser acceptance covers:

- No persistence request before an explicit click.
- Browser grant and subsequent persistent status.
- Browser denial with gameplay still available.
- API rejection and graceful degradation.
- Approximate storage usage display.
- Missing StorageManager capability without blocking gameplay.
- Clearing the app's localStorage records and starting a clean round without falsely claiming recovery.

Cross-browser smoke checks the protection disclosure in Chromium, Firefox, and WebKit.

## Historical CI record and follow-up

- Node.js run [46821956925](https://github.com/Silence0926/remix-2048/actions/runs/46821956925): passed.
- Cross-browser run [46821957082](https://github.com/Silence0926/remix-2048/actions/runs/46821957082): Chromium, Firefox and WebKit passed.
- Chromium acceptance run [46821956996](https://github.com/Silence0926/remix-2048/actions/runs/46821956996): failed one cleared-save scenario. The test expected a zero-step clean round but observed one step after reload. The failure was in the test's clearing/reload ordering, not evidence of a failed persistence API; it was retained as an unresolved test result rather than relabeled as passing.
- The cleared-save fixture was subsequently adjusted to clear localStorage at next-document initialization, before app scripts run.
- Latest Phase 81 browser acceptance [46824663073](https://github.com/Silence0926/remix-2048/actions/runs/46824663073) passed the current branch's full Chromium acceptance suite, including the cleared-save scenario and the new save export/import lifecycle coverage. This validates the corrected current-branch test path; it does not retroactively change the historical Phase 80 run's failure status.

## Safety

- Active-session v1 schema and backup keys unchanged by this phase.
- No existing progression or leaderboard files removed.
- No automatic permission prompt.
- No cloud backup or account system.
- No merge, release, or production deployment.
- PR #1 remains Draft.
