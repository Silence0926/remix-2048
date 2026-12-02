# Phase 80 — Storage Persistence and Eviction Resilience

**Status:** Runtime support and browser acceptance coverage added; CI validation pending.

## Objective

Expose the browser's storage-persistence decision to the player without implying that local saves are permanent or guaranteed.

## Product behavior

A collapsed **Local save protection** disclosure now explains the local-only save boundary. When opened, it:

- Checks \`navigator.storage.persisted()\` without prompting.
- Displays a storage-usage / quota estimate when \`navigator.storage.estimate()\` is available.
- Offers **Request protection** as an explicit user action.
- Calls \`navigator.storage.persist()\` only after the player clicks the button.
- Reports grant, denial, unsupported API, and API failure separately.
- Never blocks gameplay or mutates the existing active-round save format.

The request is deliberately not automatic. Firefox may present a permission prompt; Safari and Chromium-family browsers may make an automatic decision based on browser policy and engagement signals. The browser remains the authority.

## Important limitations

1. Persistent storage reduces automatic eviction risk; it does not prevent users from clearing site data or guarantee recovery from device failure.
2. \`estimate()\` reports approximate usage and quota values, not a precise free-space guarantee.
3. A complete origin-data eviction can remove localStorage, Cache Storage, and other origin data together. A backup stored in the same origin cannot survive deletion of that entire origin bucket.
4. Because this game is intentionally local-first and has no active remote account/cloud-save product, it cannot distinguish a first visit from a return visit after a complete origin wipe with certainty. It must not claim that a cleared save can be reconstructed.
5. No cloud backup, account system, or new persistence dependency was introduced.

## References

- MDN \`StorageManager.persist()\`: https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist
- MDN \`StorageManager.persisted()\` / \`estimate()\`: https://developer.mozilla.org/en-US/docs/Web/API/StorageManager
- MDN storage quotas and eviction criteria: https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria

## Validation plan

Browser acceptance covers:
- No persistence request before an explicit click.
- Browser grant and subsequent persistent status.
- Browser denial with gameplay still available.
- API rejection and graceful degradation.
- Approximate storage usage display.

Cross-browser smoke also opens the protection disclosure and verifies the status/control render in Chromium, Firefox, and WebKit.

## Safety

- Active-session v1 schema and backup keys unchanged.
- No existing progression or leaderboard files removed.
- No automatic permission prompt.
- No merge, release, or production deployment.
- PR #1 remains Draft.

## Validation

- Runtime implementation commit: \`c22dd05ac8044e435b437fa92555d159eef9c986\`.
- Browser tests commit: \`2a691026a270d9e4f216a3150b00b2e0cd6a9541\`.
- Cross-browser smoke commit: \`c4ca629e5aa476856040506519cf5cf671e0120f\`.
- CI validation: pending.

### Error-state hardening

Reviewing the new browser scenarios exposed an important feedback-order requirement: the post-request status refresh must not overwrite the explicit denial or API-failure message. The request flow now refreshes the underlying persisted state and then preserves the accurate result message. It also distinguishes an unavailable persistence-status check from a confirmed best-effort result.

Added explicit coverage for a browser with no `StorageManager` support.

- Feedback hardening commit: `746e41c1229d2628e3a6cfe0d463abe98c9a6a01`.
- Missing-capability test commit: `902ea0aa8415d8df0b62b18c330120c4bd35b756`.
- CI validation: pending.

### CI queue management

Repeated pushes to the redesign branch and PR synchronization were producing duplicate workflow runs. Added branch/PR-aware concurrency groups to the three non-production test workflows. Newer commits supersede older test runs for the same PR, and push/PR events share the same group. This keeps CI capacity focused on the latest source rather than stale commits.

- Workflow concurrency commits: `508e3e33a6d4a0acc932d9608f0e250b12915ea9`, `d39c3c90523e812b11873fdc8b4fa5e689a90126`, `d5b77928b2d533a2eb8f6b33e85095a1c1151cf4`, `0f1b43dc907fe3ef9c3266d0eed7b8b64b388f1f`, `7718c9ea1dd6afc27474365fd51cdf3c72c6b327`, `9b096cacfc8149aaaaf16f0df70fee9e248cc986`.
- Superseded run cancellations are intentional, not test failures.
- CI validation: pending.

The concurrency key was tightened once more to use the pull request head branch name (or `github.ref_name` on push events), so the same branch's push and PR workflows share one cancellation group rather than running duplicate suites.

### Cleared-save recovery boundary test

Added a browser test that creates a round, clears the local save records, reloads, and verifies the app starts a clean round without falsely claiming that the previous round was restored. This simulates loss of the app's localStorage records only; it is not a full browser origin-bucket eviction test. A full origin wipe also removes Service Worker/Cache Storage data and cannot be reliably forced through standard cross-browser automation.

- Cleared-save test commit: `06f74dc54ddd81985898807cb9d478d7de4df921`.
- CI validation: pending.
