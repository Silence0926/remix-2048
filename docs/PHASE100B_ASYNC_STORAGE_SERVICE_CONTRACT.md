# Phase 100B — Asynchronous Storage Service Contract

**Status:** Contract specification; no production runtime changes  
**Branch:** `phase100/production-storage-integration-design`  
**Parent design:** Phase 100A production storage integration design and call-site inventory  
**Scope:** Define the API and behavioral contract for a future production adapter. This document does not authorize cutover.

## 1. Contract objectives

The production adapter must preserve the current save/recovery guarantees while exposing asynchronous domain operations. It must:
- distinguish missing, invalid, unavailable, blocked, conflicted, and failed data states;
- resolve write operations only after the IndexedDB transaction completes;
- keep the previous known-good snapshot until the replacement transaction commits;
- make round completion idempotent and atomic;
- serialize or reject stale active-session checkpoints;
- require explicit ownership for mutations;
- never silently create a blank profile when existing data cannot be read;
- retain LocalStorage as the current production source of truth until a separate cutover approval.

The adapter is not a generic key/value wrapper. Game code must call domain operations that encode the save protocol.

## 2. Proposed public interface

The following is a contract sketch, not production code. Names may be refined during implementation, but semantics are normative.

```js
const storage = createProgressStorage({
  indexedDB: window.indexedDB,
  databaseName: "remix2048-player-data",
  schemaVersion: 1,
  onStateChange(state) {},
  onBlockedUpgrade() {}
});

await storage.open();
const state = await storage.inspect();
await storage.migrateValidatedSnapshot(snapshot, sourceFingerprint);
const result = await storage.checkpointActiveSession(snapshot, ownership, sequence);
await storage.prepareCompletion(completionRecord, ownership);
const completion = await storage.finalizeCompletion(record, ownership);
const imported = await storage.replaceSaveState(validatedBackup, ownership);
const progress = await storage.readProgress();
await storage.close();
```

The production factory must be dependency-injectable. Tests must be able to provide a fake IndexedDB implementation or controlled database name without patching global browser state.

### 2.1 Lifecycle

| Method | Result | Contract |
|---|---|---|
| `open()` | `{ status: "opened", schemaVersion }` | Opens the expected database; rejects on unavailable, blocked timeout/policy, version, or open failure |
| `inspect()` | Storage inspection result | Reads the complete canonical record set in one readonly transaction; never mutates |
| `close()` | `void` | Idempotently closes the connection and stops accepting new operations |
| `getStatus()` | Current in-memory status | Returns connection/initialization state; not a substitute for a durable read |

No method may return a success-shaped empty profile when opening or reading fails.

### 2.2 Domain operations

| Method | Inputs | Success result | Required transaction |
|---|---|---|---|
| `readProgress()` | none | `{ status: "found", progress, revision }`, `{ status: "empty" }`, or `{ status: "invalid" }` for malformed revision envelopes | readonly |
| `readRecoveryState()` | none | Progress, backup, active session, journal, migration metadata and integrity status | readonly |
| `checkpointActiveSession()` | validated snapshot, owner token, checkpoint sequence | `{ status: "committed", sequence }` | active primary + previous snapshot |
| `prepareCompletion()` | completion journal including `expectedRevision`, owner token | `{ status: "prepared" | "already-prepared", completionId }` | owner-gated journal transaction |
| `finalizeCompletion()` | validated completion including `expectedRevision`, owner token | `{ status: "committed" | "already-completed", completionId, progress }` | progress + backup + active records + completion journal; revision must still match inside transaction |
| `replaceSaveState()` | validated portable backup, owner token, exact previously-read record snapshot | `{ status: "committed", revision }` | compare exact source snapshot, reject pending journal, then replace canonical records atomically |
| `migrateValidatedSnapshot()` | validated source snapshot, fingerprint, verifier-approved migration lease | `{ status: "migrated" | "already-migrated" }` | progress + optional active records + migration metadata |
| `subscribe()` | callback | unsubscribe function | Local post-commit event plus optional cross-tab invalidation hint; never a durable source of truth |

When BroadcastChannel is available, other instances for the same database receive a `remote-commit` invalidation hint containing only operation and database identity. Consumers must reread IndexedDB; messages never carry progress snapshots and are not authoritative. If BroadcastChannel is unavailable or fails, local operations continue normally and consumers may refresh on focus/visibility.

A read result must distinguish `empty` from `unavailable` and `invalid`. A write result must never resolve before transaction completion.

## 3. Typed state and error model

### 3.1 Inspection state

```text
uninitialized
  -> opening
  -> ready
  -> closing
  -> closed

opening -> blocked
opening -> unavailable
opening -> failed
ready   -> failed (connection lost / unrecoverable request failure)
```

The data inspection result is separate from connection state:

| Data status | Meaning | Permitted behavior |
|---|---|---|
| `empty` | No canonical records exist and read completed successfully | Eligible for validated migration or first-run initialization |
| `valid` | Canonical records pass schema and integrity checks | Read and mutate only with ownership |
| `recoverable` | Primary is invalid/missing but a valid backup or journal permits deterministic recovery | Run the specified recovery transaction only with ownership |
| `invalid` | Records exist but no valid canonical state can be selected | Read-only diagnosis/export where possible; no automatic reset |
| `unavailable` | Database could not be opened/read or browser storage is unavailable | Fail closed; do not interpret as empty |
| `blocked` | Schema upgrade cannot proceed because another connection is still open | Show recovery/loading state; do not start a blank game |

The isolated adapter's `validateRecords(records)` callback may return `true`, `false`, or a structured verdict with `status: "valid" | "recoverable" | "invalid"`. If no domain validator is injected, non-empty records are `unverified`, not `valid`. The callback must apply the Phase 92–98 game validators; record presence alone is not an integrity check. Read failures remain typed storage errors.

`readRecoveryState()` reports the complete record map and presence of progress, backup, active-session, journal, and migration records. A `recoverable` verdict means a deterministic backup or journal recovery path exists; it does not authorize an automatic repair outside the owner-gated recovery transaction.

Connection lifecycle callbacks and data subscriptions are separate. `onStateChange` reports connection states. `subscribe()` reports committed data changes only, after the IndexedDB transaction's `complete` event; it does not emit connection-state notifications and is not a durable source of truth.

### 3.2 Error codes

The adapter should reject with a stable error object carrying `name`, `code`, `operation`, and optional `cause`. Completion finalization must reject with `STORAGE_CONFLICT` if the current progress revision differs from the journal's expected revision. Import replacement must reject if the current record snapshot differs from the caller's previously-read snapshot or a completion journal is pending. Do not depend on browser-specific message strings for application decisions.

| Code | Meaning | Caller action |
|---|---|---|
| `STORAGE_UNAVAILABLE` | IndexedDB missing or inaccessible | Keep current production store; do not silently cut over |
| `STORAGE_BLOCKED` | Open/upgrade blocked | Keep startup pending or offer a clear retry instruction |
| `STORAGE_CLOSED` | Operation attempted after close | Reopen explicitly or surface failure |
| `STORAGE_READ_FAILED` | Read request or readonly transaction failed | Fail closed; never map to empty |
| `STORAGE_WRITE_FAILED` | Request or transaction failed/aborted | Preserve prior committed records; retain recoverable journal |
| `STORAGE_QUOTA_EXCEEDED` | Browser reports quota exhaustion | Preserve prior state; show actionable warning |
| `STORAGE_INVALID_DATA` | Schema/checksum/domain validation failed | Block automatic mutation and preserve raw data |
| `STORAGE_CONFLICT` | Expected revision/snapshot/owner no longer matches | Reload current state; do not overwrite |
| `STORAGE_NOT_OWNER` | Caller lacks active session ownership | Reject mutation |
| `STORAGE_STALE_CHECKPOINT` | Checkpoint sequence is older than committed sequence | Ignore/reject without changing stored snapshot |
| `STORAGE_MIGRATION_REFUSED` | Migration preconditions fail or canonical data already exists | Keep LocalStorage sources unchanged |
| `STORAGE_ROLLBACK_REQUIRED` | Import or recovery could not be verified | Block gameplay mutation and preserve diagnostic state |

The implementation should preserve the original browser exception as `cause`, including `QuotaExceededError`, `AbortError`, `DataCloneError`, and `VersionError`.

## 4. Transaction semantics

### 4.1 General rule

A successful individual `IDBRequest` is not a committed save. The public operation resolves only from the transaction's `complete` event. It rejects on `abort` or transaction failure, retaining the original request/validation cause when available.

All payload validation, normalization, checksum calculation, and serialization preparation happen before opening a readwrite transaction. Once a transaction is active, only IndexedDB requests and synchronous deterministic work needed to queue those requests may run. Do not await unrelated promises inside a transaction.

### 4.2 Active-session checkpoint

Inputs:
- validated snapshot;
- current owner token;
- monotonically increasing checkpoint sequence.

Atomic steps:
1. read current active-session record and committed sequence;
2. compare ownership and sequence inside the transaction;
3. if incoming sequence is stale, abort or return a non-mutating stale result;
4. preserve the current valid primary as the previous snapshot;
5. write the new snapshot and sequence;
6. resolve only after transaction completion.

The adapter must not allow an older asynchronous write to complete after a newer write and replace the newer state. A serialized per-instance queue is acceptable for one tab, but the transaction must still compare a stored sequence/owner token to protect against another tab or a delayed operation.

The sequence must be monotonically increasing within a session epoch. A new owner/session epoch must not reuse the previous epoch's sequence namespace.

### 4.3 Round completion

The completion record is the authoritative idempotency key. One readwrite transaction must:
1. verify the owner token/epoch;
2. read the pending completion journal and current progression;
3. reject if the journal does not match the requested completion;
4. return `already-completed` if the completion ID is already committed;
5. preserve the prior valid progression as backup;
6. write the new progression with the completion ID and incremented revision;
7. clear active-session primary and backup;
8. clear the pending completion journal;
9. commit all changes together.

If the transaction aborts, none of these mutations is considered committed. The caller must not display a durable-progress success message. Recovery must be able to retry from the still-persisted journal or report an explicit unresolved state.

### 4.4 Save import

The application validates the entire backup, format version, bounds, and ownership before opening the transaction. The transaction replaces all canonical records as one unit and increments a revision. An abort preserves the old canonical set. The adapter must not perform a sequence of independent commits and attempt best-effort rollback as its normal path.

### 4.5 Migration

Migration is allowed only when:
- source LocalStorage inspection completed successfully;
- existing canonical state is genuinely empty under Phase 92 rules;
- legacy snapshot passes the existing domain validators;
- the source fingerprint matches the exact validated snapshot;
- caller holds the migration lease/serialization mechanism.

The service must validate the migration lease through an injected synchronous verifier; a caller-supplied boolean flag is not proof of eligibility. The migration transaction must refuse to overwrite any existing canonical progress. It writes migration metadata and the canonical records together. LocalStorage source keys are never removed by the adapter. A retry with the same completed fingerprint returns `already-migrated`; a changed fingerprint must be inspected and explicitly reconciled rather than silently treated as the same source.

## 5. Ownership and multi-tab contract

Web Locks remain the primary exclusive game-session ownership mechanism. IndexedDB atomicity does not grant a tab permission to control a round.

Each owner token should contain:
- a unique owner ID;
- a session epoch ID;
- an ownership generation/lease value;
- the lock identity or equivalent validated ownership context.

Mutating methods require the token. A missing, expired, stale, or observer token is rejected with `STORAGE_NOT_OWNER` or `STORAGE_CONFLICT`.

BroadcastChannel is advisory:
- it may announce committed revisions, owner changes, and invalidation notices;
- messages are not authoritative and may be lost;
- on receiving a notification, a tab must re-read canonical data before changing its view;
- database records and Web Locks, not BroadcastChannel messages, determine the truth.

On `versionchange`, the adapter closes the connection and marks itself unavailable until a controlled reopen. It must not continue writing through a stale connection.

## 6. Bootstrap integration contract

The future app bootstrap must have an explicit readiness gate:

```text
constructed
  -> preferences loaded synchronously from LocalStorage
  -> storage capability inspected
  -> selected save backend initialized
  -> canonical data inspected / migration eligibility decided
  -> session ownership acquired
  -> owner performs pending completion recovery
  -> owner restores active session or starts a new round
  -> gameplay enabled
```

The exact backend selection remains unresolved until the cutover policy is approved. During the first adapter implementation, production remains LocalStorage-backed. The new service can be exercised in isolation and in a preview-only harness.

The UI must distinguish:
- loading;
- recoverable save found;
- invalid save requiring user action;
- storage unavailable;
- another tab owns the active session;
- migration in progress;
- recovery completed.

A failed bootstrap must not call `restartGame()` or create a new round over unknown data.

## 7. Checkpoint scheduling and backpressure

The current `renderAll()` path can trigger active-session persistence repeatedly. A future adapter must not issue an unbounded number of independent transactions.

Required policy:
- one in-flight checkpoint per game instance;
- at most one coalesced pending checkpoint containing the newest snapshot;
- each snapshot receives a monotonically increasing sequence before enqueue;
- older queued snapshots are superseded, not written after a newer snapshot;
- a failed write remains observable and does not advance the committed sequence;
- completion journal preparation and finalization are serialized with checkpoints and imports;
- completion finalization supersedes and drains/cancels pending checkpoints before its transaction starts;
- after completion, no stale checkpoint may recreate an active session.

Lifecycle handlers such as `pagehide`, `freeze`, and `visibilitychange` are best-effort triggers. The app must not assume they can await a transaction to completion. Correctness depends on previously committed checkpoints and the atomic completion journal protocol.

## 8. Conformance test requirements

A production adapter is not contract-complete until the following tests exist and pass.

### Lifecycle and reads
- open success, explicit IndexedDB absence, open throw, blocked open, version change and reopen;
- empty database versus read failure;
- readonly request failure and transaction abort;
- close is idempotent; operations after close reject predictably.

### Checkpoint concurrency
- first checkpoint creates primary;
- second checkpoint preserves previous valid primary;
- two rapid checkpoints commit newest sequence;
- delayed older checkpoint cannot overwrite newer sequence;
- stale owner epoch is rejected;
- observer tab cannot checkpoint;
- checkpoint transaction abort preserves old primary and backup.

### Completion
- normal completion commits progress and clears active/journal records atomically;
- duplicate completion returns already-completed without incrementing twice;
- mismatched journal refuses completion;
- transaction abort leaves old progress and journal intact;
- pending checkpoint cannot recreate active state after completion;
- backup is preserved and revision increases exactly once.

### Import and migration
- validated import replaces all canonical records atomically;
- invalid import never opens a write transaction;
- import abort leaves old canonical state intact;
- migration only from genuinely empty canonical state;
- corrupt canonical data blocks migration even if legacy mirrors exist;
- migration retries are idempotent;
- changed source fingerprint is not silently accepted;
- migration transaction abort leaves source keys untouched and database retryable.

### Browser lifecycle and cross-tab
- reload and full process restart preserve committed data;
- versionchange closes stale connections;
- owner/observer behavior across two tabs;
- BroadcastChannel loss does not bypass ownership or revision checks;
- database deletion/corruption is an explicit recovery state;
- Chromium, Firefox and WebKit run critical transaction and restart tests.

### Failure injection
- `QuotaExceededError`, `DataCloneError`, `AbortError`, request error, transaction abort, connection close during transaction;
- verify each failed operation rejects and never reports commit;
- verify the last known-good records remain readable after abort.

## 9. Implementation sequence

| Subphase | Work | Exit condition |
|---|---|---|
| 100B-1 | Finalize stable record schema and ownership token shape | Schema and key invariants reviewed |
| 100B-2 | Implement isolated service factory and lifecycle/read API | Deterministic open/inspect/close and error mapping tests pass |
| 100B-3 | Implement checkpoint queue and sequence checks | Stale/out-of-order writes cannot replace newer snapshots |
| 100B-4 | Implement durable completion-journal preparation and finalization transactions | Idempotency, ownership and abort recovery tests pass |
| 100B-5 | Implement import/migration domain transactions | Atomic replacement and non-destructive migration tests pass |
| 100B-6 | Run cross-browser conformance suite | Critical acceptance tests pass in Chromium, Firefox and WebKit |

## 10. Explicit non-goals

This contract does not:
- change `web/app.js`;
- import the Phase 99 prototype into production;
- migrate a user's real save;
- delete or rewrite any LocalStorage key;
- implement dual authoritative writes;
- promise that browser storage cannot be evicted or user-deleted;
- authorize PR merge, release, or deployment.

## 11. Phase 100B exit decision

Phase 100B is ready for isolated implementation only after the team accepts:
1. domain-specific async methods instead of a generic async key/value wrapper;
2. transaction completion as the only success boundary;
3. mandatory owner token for all mutating methods;
4. monotonically sequenced/coalesced active-session checkpoints;
5. atomic completion, import and migration transactions;
6. no silent fallback from invalid/unavailable data to an empty profile.

The production cutover and downgrade strategy remain separate approval gates.
