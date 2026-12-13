# Phase 100B — Recovery Validator Binding Contract

**Status:** The reusable binding factory is implemented in `web/progress-record-validator.js` and browser-tested. It is not wired into `web/app.js`; production LocalStorage recovery remains unchanged. No user data has been migrated and no production cutover is authorized.

## 1. Responsibility boundary

`web/progress-storage.js` owns IndexedDB transactions, owner checks, revision gates, completion journals, and atomicity. The game owns domain validation. The adapter receives the complete record map through `validateRecords(records)`. The factory `Remix2048ProgressRecordValidator.createProgressRecordValidator({ validateProgressPayload, validatePendingCompletion, validateActiveSession })` produces this callback. The convenience bridge `createApplicationProgressValidator(game)` binds the actual `Remix2048Web` instance methods `validateProgressPayload`, `validatePendingCompletion`, and `validateActiveSession`; it rejects instances missing any method. This bridge is implemented and browser-tested, but the app does not yet instantiate or pass it to IndexedDB.

Supported validator results:

- `true`: all present records are valid.
- `false`: the state is invalid.
- `{ status: "valid" | "recoverable" | "invalid", reason?, source? }`: explicit classification and optional diagnostics.

Without a validator, the adapter reports `unverified`. The factory also reports `unverified` when any required domain callback is missing. Read failures remain typed storage errors; they are never reclassified as empty.

## 2. Record-to-domain mapping

### Progress and progress backup

The `progress` and `progressBackup` records contain the progression payload plus adapter metadata:

- `revision`: non-negative safe integer.
- `lastCompletionId`: optional non-empty completion ID.
- Payload fields: `stats`, `history`, `achievements`, `completedRoundIds`, and optional version-3 `records`.

The bridge calls the existing `Remix2048Web.validateProgressPayload(payload, version)` with the game instance as `this`. This method validates the statistics counters, bounded history, unique completed-round IDs, achievement IDs, and version-3 personal-record structure. The record factory strips adapter metadata, then calls it with version 3 when `records` exists, otherwise version 2. Validate each copy independently before comparing revisions. Note: the current LocalStorage representation is a checksummed JSON envelope (`version`, `revision`, `checksum`, `data`); the new IndexedDB record map stores normalized records and does not carry that envelope checksum. The future integration must preserve equivalent integrity verification or formally replace it with a separately reviewed IndexedDB integrity scheme. If `lastCompletionId` exists, require it to appear in `completedRoundIds`. Never normalize invalid canonical data into an empty profile during recovery.

### Active session and backup

The bridge calls `Remix2048Web.validateActiveSession(snapshot)` with the game instance as `this`. This checks the actual board/session snapshot, including grid dimensions and tiles, numeric counters, game mode, tasks, frozen cells, RNG state, and optional checksum. Each IndexedDB checkpoint record wraps:

- `snapshot`: game session object validated by `validateActiveSession(snapshot)`.
- `sequence`: positive safe integer, monotonic within the epoch.
- `sessionEpoch` and `ownerId`: non-empty identifiers.
- `committedAt`: valid timestamp.

The backup may be absent before the first successful checkpoint; absence alone is not corruption.

### Pending completion

The adapter journal contains `completionId`, `expectedRevision`, and the full resulting `progress` payload. The bridge calls the existing `Remix2048Web.validatePendingCompletion(round)` with the game instance as `this`. The method checks the round ID, timestamp, mode, board size, score/move/tile/combo/merge/task counters, and optional daily seed. The factory requires the source round record (e.g. `round`) and requires `round.id === completionId`. **The current LocalStorage journal is only the round-completion record** (`id`, `at`, `score`, `mode`, etc.); it does not contain the new IndexedDB journal's `expectedRevision` and resulting `progress` payload. Therefore a migration adapter must construct the normalized journal atomically from the validated round and the validated next progress state. It must not copy the old journal object directly into `pendingCompletion`. Cross-check the ID against the resulting payload's `completedRoundIds`.

A valid pending journal means recovery work remains; it is not corruption. If progress already contains the same `lastCompletionId`, classify it as recoverable cleanup and do not apply the round twice.

### Migration metadata

Validate `version`, non-empty `sourceFingerprint`, and `migratedAt`. A retry is idempotent only for the exact same fingerprint. Changed fingerprints must be refused, and existing canonical progress must never be overwritten.

## 3. Recovery classification

| Situation | Verdict | Handling |
|---|---|---|
| No records | `empty` | Caller may evaluate first-run/legacy eligibility |
| Valid primary and optional valid backup | `valid` | Select higher valid revision |
| Primary missing/invalid, backup valid | `recoverable` | Select backup; repair only in a separate authorized transaction |
| Both progress copies invalid while either exists | `invalid` | Fail closed; do not initialize over data |
| Both valid, different revisions | `valid` | Select higher revision |
| Both valid, same revision, different payload | `invalid` | Conflict; do not guess |
| Valid pending completion journal | `recoverable` | Finalize idempotently before restoring active session |
| Completion applied but journal cleanup remains | `recoverable` | Verify ID and finish cleanup without duplicate progression |
| Valid active session without progress | `valid` or `recoverable` | Preserve the round; do not invent progression |
| Active primary invalid, backup valid | `recoverable` | Restore backup after journal recovery |
| Both active copies invalid while either exists | `invalid` | Do not resume the board |
| Storage unavailable/blocked | Storage error | Preserve data; fail closed; never classify as empty |

Required ordering:

1. Acquire and validate ownership.
2. Read/classify progress, backups, active-session records, and journal.
3. Finalize any valid pending journal idempotently and verify revision.
4. Clear completed active-session records and verify journal cleanup.
5. Restore a valid active session or start a new round.
6. Publish the session preview only after recovery completes.

## 4. Revision and transaction rules

- Completion journals capture `expectedRevision`; finalization compares it inside the same readwrite transaction.
- A mismatch returns `STORAGE_CONFLICT` without committing progression or journal changes.
- Import requires the exact previously-read record snapshot; the adapter compares it again inside the transaction.
- Import is refused while a completion journal is pending.
- Revisions must remain non-negative safe integers. Invalid or exhausted revisions fail closed.
- Migration initializes a missing revision; the value must remain stable on retry.

## 5. Binding tests required before production integration

1. Valid primary with older valid backup.
2. Missing/invalid primary with valid backup.
3. Both progress copies invalid.
4. Equal-revision divergent payloads.
5. Backup revision newer than primary.
6. Valid pending journal before active-session restoration.
7. Already-applied completion with pending cleanup.
8. Invalid completion journal.
9. Valid active session with no progression record.
10. Invalid active primary with valid backup.
11. Both active-session copies invalid.
12. Same-fingerprint migration retry and changed-fingerprint refusal.
13. Legacy-source eligibility established before migration.

## 6. Current implementation and test coverage

`web/progress-record-validator.js` currently validates progress records and revision metadata, backup precedence, active-session wrappers and snapshots, pending completion payloads, and migration metadata. It can classify a valid backup-only state as `recoverable`, recognize an already-applied completion that still needs journal cleanup, and reject equal-revision divergent progress copies. Browser tests exercise missing-validator `unverified`, valid, recoverable, and invalid outcomes. The 32-test storage contract suite passes in Chromium, Firefox, and WebKit; the separate Chromium acceptance suite reports 93 passing tests and game logic CI reports 271 passing tests.

The application bridge is tested with validator methods that enforce instance-bound calls and with a missing-method rejection case. The source app method names and contracts have been audited. A live `Remix2048Web` instance has not yet been passed into the bridge, and the bridge has not been wired into `createProgressStorage`; those remain separate integration gates.

## 7. Explicit boundary

This document specifies how Phase 92–98 rules should bind to the isolated Phase 100B service. It does not implement production binding. LocalStorage remains the production source of truth until a separately reviewed integration and migration plan is approved.
