# Phase 100B — Phase 99 Prototype Contract Gap Audit

**Status:** Static code review; no runtime changes  
**Reviewed:** `web/indexeddb-store.js` and `web/tests/browser/indexeddb-prototype.spec.cjs` on Phase 99  
**Purpose:** Identify what must change before the isolated prototype can become a production-facing adapter.

## 1. Executive decision

The Phase 99 prototype demonstrates useful IndexedDB transaction mechanics, but it does **not** yet satisfy the Phase 100B production contract. This is expected: Phase 99 was deliberately isolated and did not implement production ownership, sequencing, error taxonomy, or cutover behavior.

Do not import the current prototype into `web/app.js`. Treat it as a transaction experiment and test reference until the gaps below are closed.

## 2. Gap matrix

| Area | Phase 99 prototype behavior | Phase 100B requirement | Severity |
|---|---|---|---|
| Active-session ownership | `writeActiveSession(db, snapshot)` has no owner token | Every mutation requires validated owner/session epoch | Critical |
| Checkpoint ordering | Writes current active snapshot, then new snapshot | Monotonic sequence and stale-write rejection | Critical |
| Concurrent writes | No per-instance queue or coalescing | One in-flight plus newest pending checkpoint | Critical |
| Completion ownership | `finalizeCompletion(db, id, progress)` has no owner context | Owner token checked in transaction | Critical |
| Completion revision | Stores completion ID, but no explicit revision precondition | Revision increments and expected state validation | High |
| Migration fingerprint | Stores `sourceDigest`, but any metadata with sufficient version returns `already-migrated` | Same fingerprint returns idempotently; changed fingerprint must be refused/reconciled | Critical |
| Migration eligibility | Checks existing progress only | Caller must prove canonical state genuinely empty under Phase 92 rules | Critical |
| Error taxonomy | Mostly raw browser exceptions / generic errors | Stable operation-specific error codes with causes | High |
| Blocked open | Calls `onBlocked`, leaves promise pending until upgrade resolves | Explicit blocked state, retry/timeout policy and startup UX | High |
| Connection lifecycle | Closes on `versionchange`; no explicit service closed/unavailable state | Controlled close/reopen and rejection of new operations | Medium |
| Data validation | Shallow object checks at API boundary | Production domain validators and schema/checksum checks before transaction | Critical |
| Import transaction | Atomic object-store update, but no owner token or explicit revision check | Owner-gated, validated, revisioned replacement | High |
| Checkpoint completion result | Transaction-complete is awaited | Correct boundary already demonstrated; retain it | Pass |
| Abort cause retention | Uses private WeakMap for transaction metadata | Preserve browser/request cause and stable error code | Partial |
| Cross-tab invalidation | No owner notifications/revision subscription | Web Locks + advisory notifications + canonical re-read | Critical |
| Read semantics | `readRecord` maps missing record to `null` | Distinguish missing from invalid/unavailable at domain layer | Partial |

## 3. Detailed findings

### 3.1 Ownership is not enforced

The prototype methods accept a raw `IDBDatabase` and do not receive or validate the Web Lock owner identity. A caller that holds a database connection can call checkpoint, completion, import, or migration regardless of whether the tab is an owner or observer.

**Required change:** the production service should own the database connection and require a validated ownership context for every mutating domain operation. Do not expose the raw database object to gameplay code.

### 3.2 Active-session writes can complete out of order

`writeActiveSession()` reads the current primary and writes the new snapshot in one transaction. This is atomic per transaction, but there is no checkpoint sequence or stale-writer comparison. Two transactions may serialize in database order, but an older snapshot submitted later can still become the final state.

**Required change:** assign a monotonic sequence before enqueue, serialize writes per owner, coalesce redundant pending snapshots, and compare sequence plus session epoch inside the readwrite transaction.

### 3.3 Migration metadata does not validate the incoming fingerprint

Current code checks whether `metadata.version >= MIGRATION_VERSION` and returns `already-migrated`. It does not compare the stored `sourceDigest` with the caller's `sourceDigest`. Therefore a different legacy snapshot can be reported as already migrated without detecting that the source changed.

**Required change:** same version + same fingerprint may return `already-migrated`; same version + different fingerprint must return a typed conflict/refusal. A newer migration schema needs an explicit migration plan, not a silent success.

### 3.4 Migration does not establish source eligibility

The prototype checks that the target database lacks a progress record. It cannot establish whether the production LocalStorage canonical primary/backup are genuinely empty, invalid, or unavailable.

**Required change:** keep source inspection and Phase 92 precedence logic outside the adapter. Pass a validated migration authorization/snapshot only after the caller proves canonical LocalStorage is genuinely empty and legacy data is valid. The adapter must still re-check that IndexedDB has no canonical progress inside the write transaction.

### 3.5 Import and completion lack ownership and revision gates

The prototype has atomic write transactions, but no owner token or expected revision/snapshot parameter. A future production adapter must reject observer writes and stale imports/completions before changing canonical state.

### 3.6 Error semantics are too broad for production UI

The prototype can reject with native browser exceptions or generic `Error`/ `TypeError`. This is sufficient for a prototype, but production UI needs stable codes to distinguish quota, blocked upgrade, unavailable storage, invalid data, conflict, and ownership loss.

### 3.7 Blocked open is observable but not a complete state

The prototype invokes `onBlocked` and leaves the open promise pending until the older connection closes. That is valid IndexedDB event behavior, but the production app needs an explicit startup state, cancellation/retry policy, and user-visible explanation. A blocked upgrade must not silently leave the game looking frozen.

## 4. Existing prototype strengths to preserve

- One readwrite transaction groups logically related writes.
- Public write methods await transaction completion, not only request success.
- Abort cause metadata is stored in a private WeakMap rather than mutating native transaction objects.
- `readAllRecords()` queues both requests while the transaction is active.
- `versionchange` closes the old database connection.
- The prototype tests transaction abort, duplicate completion, reload persistence, blocked upgrade recovery, multi-tab checkpoint behavior, database deletion/recreation, and injected quota-style failure.
- The process-restart acceptance test uses a persistent Chromium profile and verifies records after closing and relaunching the browser process.

These behaviors should be retained and strengthened, not discarded.

## 5. Required remediation order

| Order | Change | Why first |
|---|---|---|
| 1 | Introduce service-owned DB connection and owner/session epoch token | Prevent observer or stale owner writes |
| 2 | Add checkpoint sequence and queue/coalescing policy | Prevent old board snapshots replacing newer state |
| 3 | Make migration fingerprint comparison strict | Prevent changed source being silently accepted |
| 4 | Add explicit migration eligibility input and target-empty check | Preserve Phase 92 source precedence |
| 5 | Add revision preconditions to completion/import | Prevent stale state overwrite |
| 6 | Add typed error model and blocked lifecycle states | Make failure behavior safe and actionable |
| 7 | Add cross-tab invalidation/re-read contract | Replace LocalStorage storage-event assumption |
| 8 | Add adapter-level contract suite across browser engines | Verify the service, not just low-level transaction primitives |

## 6. Decision

Phase 99 remains a successful isolated feasibility prototype. It is **not** a production adapter and must not be represented as one. Phase 100B will build a new service boundary around proven transaction patterns while closing the ownership, sequencing, migration fingerprint, revision, and error-model gaps.

No production runtime code or player save data was changed during this audit.
