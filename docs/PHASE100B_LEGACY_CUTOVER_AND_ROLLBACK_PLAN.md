# Phase 100B — Legacy Cutover, Integrity, and Service Worker Rollback Plan

**Status:** Engineering audit and migration contract only. This document does not authorize production integration, migration, cache-policy changes, LocalStorage deletion, merge, or deployment.

## 1. Audited current behavior

### 1.1 Local progress integrity

The current application stores canonical progress in the LocalStorage envelope:

`{ version, revision, checksum, data }`

The envelope supports versions 2 and 3. `Remix2048Web.checksumProgressPayload(payload)` computes 32-bit FNV-1a over JavaScript `JSON.stringify(payload)`, returning an eight-character hexadecimal string. The read path validates the domain payload and recomputes the checksum before accepting it. Primary and backup envelopes are independently validated; the higher valid revision wins. An invalid primary may fall back to a valid backup, while two invalid existing copies fail closed.

This checksum is a compatibility/corruption-detection mechanism, **not a cryptographic authenticity guarantee**. It is sensitive to JSON property serialization order. A migration must validate the original envelope using the exact legacy algorithm before transforming its payload. It must not assume a sorted-key serialization produces the same legacy checksum.

### 1.2 Legacy completion journal

The LocalStorage completion journal contains the round result itself:

- `id`, `at`, `score`, `mode`, `size`
- `moves`, `highestTile`, `bestCombo`, `merges`, `tasksCompleted`
- optional `dailySeed`

The current `recordLocalProgress(completion)` logic:
1. Reads the best validated canonical progress envelope, or builds a legacy payload when canonical progress is empty.
2. Preserves the legacy best score as a compatibility value.
3. Returns without applying the round if `completedRoundIds` already contains the completion ID.
4. Updates game/stat counters, the bounded 20-round history, achievements, the bounded 500-ID completion set, and personal records.
5. Commits the next progress envelope with an incremented revision and checksum.
6. Leaves the pending journal in place until the caller verifies both active-session slots are cleared; only then is the journal removed.

The new IndexedDB completion journal is a different protocol: it requires `completionId`, `expectedRevision`, and the complete resulting `progress` payload, plus the source round record. Copying the LocalStorage round object directly into the IndexedDB journal is invalid.

### 1.3 Service Worker cache lifecycle

The current production worker declares cache `remix2048-web-v46`. Its install handler precaches the app shell and calls `skipWaiting()`. Its activate handler concurrently calls `clients.claim()` and deletes **every other cache** with the `remix2048-web-` prefix. The fetch handler prefers the current worker's cache for navigation and app assets, then falls back to network; offline navigation can use the cached index shell.

Consequences:
- An update can take control without waiting for old controlled tabs to close.
- The previous app-shell cache is removed during activation, so it is not a retained rollback artifact.
- A deployment rollback cannot assume the previous worker cache is still available offline.
- Cache cleanup is separate from LocalStorage and IndexedDB data deletion; the worker currently does not delete either database.

The existing PWA update acceptance test uses a dedicated fixture worker to verify two-tab takeover and origin LocalStorage persistence. It does **not** exercise the exact production worker source or prove an app-version rollback.

## 2. Required legacy-to-IndexedDB adapter contract

Implement the adapter as a deterministic transformation layer that can be tested without opening IndexedDB or writing browser storage. Reuse existing game-domain rules rather than maintaining a second copy of achievement and personal-record logic.

### Inputs

- The exact raw primary and backup LocalStorage progress strings (including `null` when absent).
- The validated selected legacy envelope and its source/revision.
- The exact raw pending-completion journal string and parsed completion object.
- The current application domain validator instance/callbacks.
- The expected IndexedDB destination state (must be empty for first migration, or an exact idempotent same-source migration).

### Transformation rules

1. Read failures are not equivalent to missing values. Any unavailable read aborts preparation.
2. Parse and validate primary and backup independently with the current v2/v3 domain validator and exact FNV-1a checksum algorithm.
3. Select the highest-revision valid envelope using the existing recovery precedence. If existing canonical copies are present but all invalid, stop; never construct an empty profile over them.
4. Validate the pending completion with `validatePendingCompletion`. Malformed JSON or an invalid round must be quarantined/reported for recovery; the adapter must not silently discard it.
5. If the completion ID is already in `completedRoundIds`, do not apply the round again. Prepare only the required journal-cleanup/recovery classification.
6. Otherwise derive the next payload using the same domain logic as `recordLocalProgress`: preserve the best-score compatibility value; update all counters; prepend and cap history at 20; recalculate achievement unlocks; append/cap completion IDs at 500; update personal records; preserve all v3 fields.
7. Capture the selected source revision as `expectedRevision`. If there is no canonical envelope and the validated legacy builder is the source, use the documented initial revision (currently 0 before first commit).
8. Return a normalized journal containing the completion ID, expected revision, validated source round, and complete resulting progress payload. Do not write anything in the adapter.
9. Validate the resulting payload with the application validator before returning it.
10. During IndexedDB finalization, compare the expected revision and apply progress plus journal cleanup in one readwrite transaction. Any conflict aborts the whole transaction.
11. Keep the original LocalStorage progress, backup, active-session saves, and completion journal unchanged throughout migration and the rollback window. Verify the committed IndexedDB records by reading them back before recording migration completion.
12. Cross-database atomicity does not exist between LocalStorage and IndexedDB. Therefore, never delete or rewrite the LocalStorage source as part of an IndexedDB transaction. A retry must be safe when IndexedDB commit succeeded but the browser closed before the caller received confirmation.

### Required adapter test matrix

- Valid v2 and v3 envelopes with exact legacy checksum.
- Primary invalid / backup valid; primary older / backup newer.
- Both canonical copies invalid; unavailable reads; empty canonical state with legacy payload.
- Invalid checksum, reordered serialization, malformed JSON, unsupported envelope version.
- Valid completion with all counters, achievements, personal-record updates, and daily seed.
- Already-applied completion ID (no duplicate increment).
- Completion ID absent from the result, invalid round, and mismatched expected revision.
- Existing v3 personal records preserved and updated.
- Retry after IndexedDB commit but before LocalStorage source acknowledgement.
- Same-source migration retry; changed-source fingerprint refusal.
- No mutation of any LocalStorage key during adapter preparation or IndexedDB migration.

## 3. Integrity strategy decision gate

The existing FNV-1a value must be preserved as a **legacy format verifier** for reading v2/v3 envelopes. Do not silently reinterpret it as a secure digest.

Before production cutover, choose and version an IndexedDB integrity representation. The preferred design is:
- retain the validated legacy checksum and its algorithm/version as migration provenance;
- calculate a separate digest over a canonical, explicitly versioned representation for normalized IndexedDB records;
- use Web Crypto SHA-256 for corruption detection, with digest calculation completed before opening the IndexedDB readwrite transaction;
- include the digest, algorithm identifier, and canonicalization version in the record schema;
- verify the digest when reading/recovering records, and validate domain fields independently.

SHA-256 here detects accidental corruption and inconsistent records; it does not protect against malicious same-origin script execution or a compromised browser profile. The digest must not be described as authentication or encryption.

Do not mix legacy FNV and new canonical SHA-256 values in one unlabelled `checksum` field. Schema versioning and explicit algorithm identifiers are mandatory.

## 4. Service Worker rollback policy proposal

The current immediate-activation + delete-all-older-caches policy is suitable for ordinary cache freshness but is insufficient as a rollback strategy for a storage-format transition.

Before any IndexedDB production cutover:
1. Introduce an explicit app-shell compatibility/version policy, including a retained previous cache during a defined rollback window.
2. Avoid deleting prior app-shell caches during the first activation that introduces a new persistent-data format. Cleanup must be a later, separately gated operation.
3. Keep IndexedDB schema changes additive and backward-compatible for the rollback window. Do not delete or destructively rewrite stores during an app update.
4. Keep LocalStorage as a verified recovery source. Do not remove its primary, backup, active-session, or completion-journal keys during the rollback window.
5. If the new application writes to IndexedDB, define how the previous application version behaves when it is reopened. A rollback must not expose stale LocalStorage as if it were newer than IndexedDB.
6. Prefer a staged dual-read/verified-copy phase before changing the authoritative read path. If dual-write is selected, define conflict resolution and transaction-failure behavior first; do not assume LocalStorage and IndexedDB can commit atomically.
7. Make rollback an explicit application/worker release procedure. A cache rollback alone is not enough if a newer database schema has already been written.
8. Keep user data preservation independent from cache retention. Cache retention is not a substitute for save backups.

### Compatibility matrix to complete before cutover

| App/worker version | LocalStorage | IndexedDB | Required behavior |
|---|---|---|---|
| Current v46 / current app | Existing v2/v3 saves | No production data expected | Existing behavior remains authoritative |
| New app, migration staged | Existing v2/v3 saves retained | New records copied and verified | No destructive source cleanup; retry safely |
| New app, cutover candidate | Existing saves retained as recovery | New schema authoritative only after explicit gate | Conflict/recovery policy tested |
| Previous app after rollback | Existing saves retained | May contain newer schema | Previous app must ignore unknown stores safely; new app data must remain recoverable |
| Future cleanup release | Retention period elapsed | Verified new records | Remove old caches/data only after separate approval and backup verification |

The matrix is a release gate, not a claim that backward compatibility is already implemented.

## 5. Production cutover gates

All of the following must be satisfied before proposing production integration:

- [ ] Pure legacy adapter implemented and unit/browser tested.
- [ ] Exact FNV legacy envelope verification covered by fixtures from v2 and v3.
- [ ] Versioned IndexedDB digest format implemented and verified.
- [ ] Completion journal conversion and finalization proven idempotent.
- [ ] Live `Remix2048Web` instance validator binding tested (not a fake interface object).
- [ ] Actual production Service Worker update/rollback behavior tested with two tabs.
- [ ] Old-app/new-database and new-app/old-database compatibility tested.
- [ ] Real quota exhaustion and blocked-upgrade recovery tested where browser automation permits.
- [ ] Export/restore path verified before any authoritative storage switch.
- [ ] Separate user approval obtained for production integration, migration, merge, and deployment.

## 6. Current boundary

This is a source audit and implementation contract. No production Service Worker behavior has been changed. No LocalStorage key has been modified or deleted. The IndexedDB service remains isolated and prototype-scoped. PR #3 remains Draft and unmerged.
