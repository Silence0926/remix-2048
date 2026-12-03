# Phase 100B — Phase 92–98 Recovery Validation Mapping

**Status:** source audit complete; production validator binding remains a required integration gate. This document records the recovery invariants that the isolated IndexedDB service must preserve before it can be connected to the live application.

## 1. Source of truth audited

The behavior was inspected in `web/app.js` on the `redesign/visual-foundation` branch, specifically:

- `parseUnifiedProgress()` and `readUnifiedProgressEnvelope()`
- `validateProgressPayload()` and `validatePersonalRecords()`
- `parseActiveSession()` and `validateActiveSession()`
- `validatePendingCompletion()` and `recoverPendingRoundCompletion()`
- `recordLocalProgress()` and `commitUnifiedProgress()`
- `validateSaveBackup()` and `importSaveBackup()`

The live app currently stores these logical records in LocalStorage. The isolated IndexedDB adapter uses its own record keys (`progress`, `progressBackup`, `activeSession`, `activeSessionBackup`, `pendingCompletion`, and `migrationMetadata`). The mapping below defines semantic compatibility, not a claim that the adapter is already wired to those application validators.

## 2. Canonical progress envelope

A valid progress envelope must satisfy all of the following:

- `version` is 2 or 3.
- `revision` is a safe integer greater than or equal to 1.
- `checksum` is a string and equals the FNV-1a checksum of `JSON.stringify(data)`, using the application's `checksumProgressPayload` algorithm.
- `data` passes `validateProgressPayload(data, version)`.

Payload invariants:

- `stats` contains non-negative safe integers for `games`, `totalMoves`, `bestScore`, `bestTile`, `totalScore`, `bestCombo`, and `totalMerges`.
- `history` is an array of at most 20 valid round records. Each round has a parseable timestamp, supported mode, size 3–6, and non-negative safe-integer score/move/tile/combo/merge/task metrics.
- `completedRoundIds` is unique, contains at most 500 non-empty strings, and each ID is at most 128 characters.
- `achievements` is a unique array of IDs known to the application's achievement definitions.
- Version 2 must not contain `records`; version 3 must contain valid personal records.
- Personal records must include exactly the nine mode/size keys (Classic, Timed, Steps × sizes 4, 5, 6), each null or a valid entry. Daily records are capped at 30, use valid YYYYMMDD seeds, and have no duplicate dates.

### Canonical/backup selection precedence

1. If the primary envelope is valid and the backup is absent/invalid, select primary.
2. If both are valid, select the envelope with the greater revision. On equal revisions, select primary.
3. If primary is invalid and backup valid, select backup as recoverable state; repair primary only without destroying the backup.
4. If both copies are absent, the canonical store is empty and legacy migration may be considered under the migration eligibility rules.
5. If either read is unavailable, recovery is unavailable—not empty.
6. If one or both canonical copies exist but neither validates, classify as invalid. Do not silently treat this as first-run data or fall back to stale legacy counters.

A successful progress mutation increments revision by exactly one, refuses revision overflow, and uses an expected-revision check. The existing LocalStorage implementation also compares exact primary/backup raw values before committing to detect concurrent changes.

## 3. Active-session snapshots

A valid active-session snapshot has:

- `version === 1`, supported mode, integer board size 3–6 (Daily requires size 4), and a finite positive `savedAt` no more than 60 seconds in the future.
- Optional checksum for backward compatibility with older version-1 snapshots. When present, it must match the application's payload checksum.
- A square grid matching the board size. Tiles are non-negative safe integers and are either zero or powers of two.
- All required state counters are non-negative safe integers; RNG state is nonzero; remaining time is at most 86,400 seconds; hammer/freeze uses are at most two.
- State mode matches session mode; saved state is not game-over.
- One or two supported tasks with valid target/reward combinations; completed-task count must equal `tasksCompleted`.
- Selected tool is null, hammer, or freeze. Frozen-cell coordinates and durations must be valid. Milestones are non-negative safe integers. Daily seed is null or a string.

### Active-session primary/backup precedence

- Prefer a valid primary snapshot.
- If primary is invalid/absent but backup is valid, restore from backup and attempt a best-effort primary repair while retaining backup.
- If neither snapshot validates but one or both slots contain data, invalidate both copies and verify their removal before starting a new board. If either removal cannot be verified, block recovery.
- A timed session that has expired is cleared and must not be resumed.

Unlike progress envelopes, active-session snapshots currently do not have a monotonic revision field. The app relies on Web Locks ownership, checksummed snapshots, and preserving the previous exact primary bytes in the backup before replacing primary. The IndexedDB adapter's sequence + session-epoch contract is the intended stronger replacement, but its stored snapshot payload still needs the application-level validator.

## 4. Pending completion journal

A valid pending completion record requires:

- `id`: non-empty string, maximum 128 characters.
- `at`: parseable timestamp string.
- `mode`: Classic, Timed, Steps, or Daily.
- `size`: integer 3–6.
- `score`, `moves`, `highestTile`, `bestCombo`, `merges`, and `tasksCompleted`: non-negative safe integers.
- `dailySeed`: absent, null, or a valid calendar YYYYMMDD integer.

Recovery ordering is strict:

1. Read and validate the pending journal. Storage read failure blocks recovery.
2. If journal JSON or its schema is invalid, clear both active-session copies and then remove the journal; verify each operation. If cleanup cannot be verified, block recovery.
3. If valid, apply completion to canonical progress idempotently using `completedRoundIds`.
4. Keep the journal authoritative until progress commit succeeds.
5. Clear and verify both active-session copies.
6. Remove and verify the journal only after progress commit and active-session cleanup succeed.
7. If any stage fails, retain the journal or block recovery; never restore the finished board as a fresh active round.

The IndexedDB equivalent must retain atomic completion semantics. The adapter's journal additionally records `expectedRevision`; finalization must compare this with the current canonical progress revision inside the same transaction. A mismatch is a conflict, not permission to overwrite newer progress.

## 5. Migration and import constraints

- Legacy migration is eligible only when canonical progress copies are genuinely absent—not when reads fail or existing canonical data is invalid.
- Migration must be guarded by a lease that rechecks source eligibility/fingerprint during the transaction.
- An already-migrated marker is idempotent only when its source fingerprint matches the current source. A changed fingerprint is refused.
- Target canonical progress must be empty before migration.
- Imported backups must pass outer backup checksum, progression-envelope checksum/schema, and active-session validation before any write.
- Import must be refused while a completion journal is pending.
- Import must compare the exact source snapshot again immediately before mutation; in IndexedDB this check must occur inside the readwrite transaction.
- Preserve previous canonical progress as backup and atomically replace progress and associated active-session records.

## 6. Adapter verifier contract

The current service intentionally returns `unverified` when no `validateRecords(records)` callback is supplied. This is correct and must remain fail-closed. A record-presence check is not a validator.

Before production integration, bind a domain verifier that:

1. Validates every present record using the rules above and verifies progress/active-session checksums.
2. Returns `valid` only when all present canonical records are structurally and cryptographically consistent.
3. Returns `recoverable` when a valid backup can safely replace an invalid/missing primary without losing the only good copy.
4. Returns `invalid` when present data is corrupt or mutually inconsistent and cannot be safely selected.
5. Returns `unverified` when a required verifier capability or source-of-truth input is unavailable.
6. Distinguishes an empty first-run database from a failed read or a database containing malformed records.
7. Checks cross-record invariants: pending completion versus completed IDs, active-session epoch/sequence metadata, migration fingerprint/marker consistency, and revision monotonicity.

Do not put an approximate validator into the live application. The checksum algorithm, achievement-ID registry, task definitions, and daily-seed calendar validator must be reused from the canonical application domain logic, not reimplemented with drifting copies.

## 7. Open implementation gates

- Extract or expose canonical validators from `web/app.js` without changing current LocalStorage behavior.
- Define whether the IndexedDB adapter stores the existing progress envelope intact or stores its `data` payload with revision metadata separately; do not mix both representations.
- Define explicit active-session backup metadata and the cross-record rule for session epoch/sequence.
- Specify behavior when a pending completion exists but its expected revision is stale: preserve journal, block recovery, and require conflict reconciliation rather than auto-discarding it.
- Add fixtures for every valid/invalid/recoverable state above, including primary-valid/backup-valid with both revision orderings, backup-only recovery, invalid-both, pending completion already applied, and pending completion not yet applied.

**Approval boundary:** This is an implementation mapping and test plan. It does not authorize LocalStorage migration, production integration, merge, release, or deployment.
