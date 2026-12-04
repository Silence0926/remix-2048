# Phase 100B — Legacy Completion Adapter Contract

**Status:** Implemented as an isolated, pure transformation module. It is not imported by `web/app.js`, does not read or write browser storage itself, and is not connected to IndexedDB finalization.

## Module

- Source: `web/legacy-completion-adapter.js`
- Browser API: `window.Remix2048LegacyCompletionAdapter.createLegacyCompletionAdapter(game)`
- Entry point: `adapter.prepare(input)`

The caller must provide explicit read outcomes. Each LocalStorage read is represented as `{ ok: true, value: string | null }`; a failed read is `{ ok: false }`. This prevents unavailable storage from being confused with a missing key.

## Input contract

- `primaryProgress`: raw primary canonical envelope string or null.
- `backupProgress`: raw backup canonical envelope string or null.
- `legacyBest`: raw legacy best-score value or null.
- `pendingCompletion`: raw pending completion journal string.
- `legacyProgress`: normalized result of the existing application's `buildLegacyProgressPayload()`, required only when both canonical envelopes are absent.

The adapter delegates envelope parsing/checksum validation, pending-round validation, legacy integer normalization, personal-record normalization/update, achievement definitions, and final payload validation to the supplied application-domain instance. This avoids introducing a second set of gameplay rules.

## Selection and transformation

1. Validate that every required storage read succeeded.
2. Parse and validate primary and backup envelopes through `game.parseUnifiedProgress`, which uses the application's exact FNV-1a checksum implementation.
3. Select the valid backup only when its revision is higher, matching the current application behavior. If both existing copies are invalid, fail closed.
4. Parse and validate the pending completion through `game.validatePendingCompletion`.
5. Use the selected canonical payload, or the supplied validated legacy payload at revision zero.
6. Preserve the legacy best-score mirror using the same normalization path as `recordLocalProgress`.
7. If the completion ID already exists in `completedRoundIds`, return `status: "already-applied"` and `requiresJournalCleanup: true` without incrementing counters again.
8. Otherwise reproduce the current application's counter, history (20 entries), achievement, completion-ID (500 entries), and personal-record update rules.
9. Validate the complete resulting v3 payload through `game.validateProgressPayload`.
10. Return both `baseProgress` (the pre-completion payload to migrate at the source revision) and the normalized IndexedDB journal `completion: { completionId, expectedRevision, progress, round }`. No storage writes occur in the adapter.

## Result states

- `prepared`: includes `completion` ready for the IndexedDB prepare/finalize protocol.
- `already-applied`: no duplicate progress application; caller must use a separately verified atomic journal/session cleanup path.
- Errors use stable codes such as `LEGACY_READ_UNAVAILABLE`, `LEGACY_PROGRESS_INVALID`, `LEGACY_COMPLETION_INVALID`, and `LEGACY_RESULT_INVALID`.

## Already-applied completion handling

The normal `finalizeCompletion` idempotency shortcut checks `progress.lastCompletionId`, while recovery validation recognizes IDs anywhere in `completedRoundIds`. An older already-applied completion therefore needs a separate cleanup path. The isolated storage service now implements `acknowledgeAlreadyAppliedCompletion(completionId, owner)` as one readwrite transaction:
- verifies the current IndexedDB progress contains the completion ID;
- verifies any pending journal matches that ID;
- atomically clears the matching pending journal and active-session primary/backup records;
- leaves progress and its revision unchanged;
- refuses to delete active-session records when the journal is absent.

This operation has browser contract coverage, but no production caller invokes it.

## Tests and limits

The browser test file `web/tests/browser/legacy-completion-adapter.spec.cjs` covers the deterministic adapter contract with fixtures: exact checksum selection, v2-to-v3 conversion, backup recovery, invalid-copy refusal, duplicate suppression, revision-zero legacy import, failed reads, malformed journals, bounded history/IDs, and deterministic retries.

Additional tests use the actual `Remix2048Web` instance. One validates the live domain methods; another runs the adapter, migration transaction, and completion finalization against a uniquely named isolated IndexedDB database. That end-to-end test verifies the base revision is staged first, the pending journal is finalized once, the resulting progress revision advances, and LocalStorage remains byte-for-byte unchanged during the migration operations.

This proves the adapter-to-service protocol in an isolated test database. It does **not** wire the adapter into the production application, switch the authoritative storage path, or migrate a user's existing saves. Those remain explicit release gates.

The adapter module itself performs no browser-storage reads or writes. It is not imported by the production app.

## Atomic duplicate-completion acknowledgement

The isolated storage service now exposes `acknowledgeAlreadyAppliedCompletion(completionId, owner)`. It uses one readwrite transaction to confirm the completion ID already exists in the current progress, ensure any pending journal belongs to that same ID, and clear the pending journal plus active-session primary/backup records without changing progress or its revision.

Safety rules:
- A mismatched pending journal aborts the transaction.
- If the journal is absent but either active-session record remains, the operation aborts rather than deleting a potentially live board.
- A retry after a successful cleanup returns `already-clean` only when progress still proves the completion was applied and both active-session records are absent.
- This method is still isolated from the live app; no production caller invokes it.

## Live application validator binding

A browser acceptance test now loads the real application page and captures the actual `Remix2048Web` instance at construction time in a test-only script interception. It passes that instance to `createApplicationProgressValidator` and exercises:
- a valid v3 progress record (including the live game's actual achievement and personal-record validation);
- a valid pending completion whose ID is already applied, classified as `cleanup-required`;
- an invalid active-session snapshot rejected by the live game's validator.

This closes the earlier test-double-only gap for validator binding. The legacy completion adapter's own domain calculations are still tested against a domain-contract fixture; it is not yet directly run against the live instance or connected to production storage.

The adapter now also has a browser test using the actual `Remix2048Web` instance and its own `buildLegacyProgressPayload()`, `validatePendingCompletion()`, achievement definitions, personal-record normalization/update, and v3 payload validator. It verifies a revision-zero legacy profile can be transformed into a valid v3 completion payload. This is still a pure preparation test: it does not call `prepareCompletion` or `finalizeCompletion` on the IndexedDB service and does not change live LocalStorage.

## Staged migration ordering

For a new migration, persist `baseProgress` as the canonical IndexedDB progress record with `revision: expectedRevision` using `migrateValidatedSnapshot`. Store the returned normalized `completion` as `pendingCompletion` in the same migration transaction. Only after migration commits should the caller invoke `finalizeCompletion(completion, owner)`. The adapter returns `baseProgress` separately from `completion.progress`. The latter is the **post-round** payload; it must not be written as the base migration progress before finalization, or the round would be counted twice.

For a legacy-only profile, the base revision is explicitly zero. For a canonical v2/v3 envelope, preserve its validated source revision. The migration snapshot and completion journal must use exactly the same revision. This ordering is designed so a retry after a successful migration but before caller acknowledgement can safely resume finalization without reapplying the round.

## Migration target isolation

The migration transaction now checks all object-store keys before its first write. An exact same-source retry is still recognized through migration metadata, but a database with any other pre-existing record is refused rather than having orphan active-session, backup, or journal records overwritten. The snapshot is also checked for JSON-safe data before the transaction begins. A browser contract test seeds an active-session-only target and verifies migration refuses while preserving that record.

Migration snapshots may represent absent optional active-session or completion records as either omitted or `null`; the service now omits null values rather than storing invalid null records in IndexedDB. The migration contract test covers all three null optional fields.
