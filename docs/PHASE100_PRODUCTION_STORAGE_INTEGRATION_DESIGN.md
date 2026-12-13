# Phase 100 — Production Storage Integration Design

**Status:** Architecture and migration design only; no production runtime changes  
**Branch:** `phase100/production-storage-integration-design`  
**Parent:** Phase 99 IndexedDB prototype head `8f2806583ad092532614fa5e9a63c6eeddb707d7`  
**Decision:** Do not replace LocalStorage with IndexedDB by changing storage calls one-for-one.

## 1. Purpose

Phase 99 demonstrated isolated IndexedDB transaction mechanics. Phase 100 audits the production application's synchronous storage assumptions and defines a safe integration path.

This phase does not:
- import the prototype into `web/app.js`;
- open, migrate, rewrite, or delete any existing player save;
- change the Service Worker or production persistence behavior;
- make IndexedDB the production source of truth;
- authorize merge or deployment.

The current production implementation remains authoritative until a separately reviewed integration and rollback plan passes its acceptance gates.

## 2. Findings from the production runtime audit

The production application is not currently compatible with a drop-in asynchronous storage replacement.

### 2.1 Synchronous construction and reads

The `Remix2048Web` constructor reads the theme, best-score compatibility key, mute preference, player name, and client ID synchronously. It then binds UI events, applies the theme, and starts asynchronous session ownership initialization.

IndexedDB reads return promises. Making the existing `storageGet()` function asynchronous would affect constructor state, rendering, event handlers, save validation, import/export, and recovery. Returning placeholder values while reads are pending would create a startup race.

**Required direction:** introduce an explicit asynchronous bootstrap barrier. The game must not restore or create a round until storage initialization, data selection/migration, and session ownership have reached a known state.

### 2.2 Ownership and recovery order

Current startup order after Web Lock acquisition is:
1. establish owner/observer state and BroadcastChannel coordination;
2. bind external LocalStorage mutation detection;
3. recover a pending completion journal;
4. restore the active session, or create a new round;
5. publish the session preview.

This order is a safety invariant. An IndexedDB bootstrap must not restore a board before ownership is established, and an observer tab must not run migration or recovery writes.

### 2.3 Existing synchronous save contracts

The production runtime has synchronous methods for:
- selecting canonical progress primary/backup envelopes;
- validating and normalizing legacy progress;
- committing progression with revision and raw-slot conflict checks;
- recovering a pending completion;
- importing portable backups with rollback and read-back verification;
- clearing active-session snapshots and removing the completion journal.

These methods encode recovery rules that must be preserved, not replaced by a simpler CRUD layer.

### 2.4 Existing canonical and legacy data

The LocalStorage inventory and validation precedence are recorded in Phase 99. Canonical progress versions 2 and 3, active-session version 1, the pending completion journal, legacy mirrors, best-score compatibility key, and user preferences have different roles.

Preferences such as theme, mute, and player name should remain in LocalStorage during the first IndexedDB integration. Progression and round-recovery records are the candidate transactional dataset.

## 3. Target architecture

### 3.1 Bootstrap lifecycle

Introduce a controlled startup sequence, conceptually:

```text
DOMContentLoaded
  -> create storage bootstrap
  -> detect IndexedDB capability
  -> open/version-check database
  -> read migration metadata and canonical records
  -> inspect existing LocalStorage sources
  -> select canonical source or validated migration candidate
  -> perform additive migration only when permitted
  -> verify committed IndexedDB records
  -> acquire/confirm session ownership
  -> recover pending completion transactionally
  -> restore active session or start a new round
  -> enable gameplay and publish preview
```

The exact placement of Web Lock acquisition is a design constraint: migration may be read-only for observers, but only the owner may perform game-session recovery or mutation. If migration changes player data, it must also be serialized and idempotent across tabs.

The UI should expose a loading/recovery state while bootstrap is pending. It must not silently start a blank round when storage is unavailable, corrupt, blocked, or still migrating.

### 3.2 Storage service boundary

Create a production-facing asynchronous storage service rather than exposing raw IndexedDB transactions to the game UI. It should provide typed operations such as:
- `initialize()` and `close()`;
- `readProgress()`;
- `checkpointActiveSession(snapshot)`;
- `finalizeCompletion(completionId, updatedProgress)`;
- `replaceSaveState(validatedBackup)`;
- `readRecoveryState()`;
- `migrateLegacySnapshot(validatedSnapshot, sourceFingerprint)`.

The service owns transaction creation, request/transaction completion, schema versioning, idempotency, error classification, and connection lifecycle. UI/gameplay code should receive domain results, not `IDBRequest` or `IDBTransaction` objects.

Do not perform unrelated asynchronous work inside an active IndexedDB transaction. Compute and validate payloads before opening the readwrite transaction; queue all required store requests while the transaction is active.

### 3.3 Record layout

Retain Phase 99's single object store as a prototype only. Before production use, define a versioned production database and stable record keys for:
- canonical progression envelope;
- progression recovery copy;
- active-session snapshot;
- previous active-session snapshot;
- pending completion journal;
- migration metadata and source fingerprint.

Preferences remain in LocalStorage in the first cut. The schema must be versioned and upgrade handlers must be deterministic, additive where possible, and covered by blocked-upgrade/version-change tests.

## 4. Migration state machine

Migration is additive and non-destructive. LocalStorage keys are not removed in this phase or by the first production cutover.

| Source state | Required behavior |
|---|---|
| Canonical primary/backup valid | Select the valid envelope using existing revision rules; preserve a recovery copy in IndexedDB |
| Canonical key exists but neither copy validates | Stop automatic migration; preserve manual export/recovery route |
| Canonical read throws/unavailable | Stop; never interpret as empty |
| Both canonical keys genuinely absent | Validate and normalize legacy mirrors using existing application rules |
| Legacy source read fails | Stop; retain original keys untouched |
| IndexedDB unavailable/blocked/open fails | Do not silently fall back to a new empty IndexedDB profile; retain the current production LocalStorage behavior until a reviewed rollout policy says otherwise |
| Migration transaction aborts | Treat migration as uncommitted; keep LocalStorage unchanged and retryable |
| IndexedDB commit succeeds but read-back fails | Mark state unverified and block cutover; do not delete or rewrite source keys |
| Migration already completed for the same source fingerprint | Return idempotently without duplicating or overwriting progress |

The migration fingerprint must be derived from the exact source snapshot that was validated. A stale or changed LocalStorage snapshot must not be mistaken for the one already migrated.

**Important unresolved cutover decision:** after migration, there must be exactly one authoritative write path. Dual-writing LocalStorage and IndexedDB is not an atomic transaction and can create divergent copies. A final production proposal must choose and test a downgrade strategy (for example, a verified export/restore route or a journaled compatibility mirror) before IndexedDB becomes authoritative.

## 5. Transaction boundaries

### 5.1 Active-session checkpoint

One IndexedDB readwrite transaction should preserve the prior valid active-session snapshot and write the new snapshot. The API resolves only after transaction completion, not merely after an individual request succeeds.

### 5.2 Round completion

The production completion protocol currently keeps the pending journal authoritative until progression is committed, active-session snapshots are invalidated, and journal removal is verified.

With IndexedDB, the target atomic transaction should:
1. check the completion ID for idempotency;
2. read and validate current progression;
3. preserve the prior progression envelope as backup;
4. write the updated progression envelope;
5. clear active-session primary/backup records;
6. remove the pending completion journal;
7. commit all changes together.

If the transaction aborts, none of these writes may be treated as committed. The completion journal remains recoverable. User-visible success and achievement notifications occur only after transaction completion.

### 5.3 Portable save import

Validate the entire portable backup before opening a write transaction. Then replace progression, backup, active session, and journal state in one readwrite transaction. An abort must leave the previous canonical IndexedDB records intact. Preserve the existing explicit confirmation and ownership requirements.

### 5.4 Multi-tab behavior

Web Locks remain the application-level ownership protocol. IndexedDB transactions provide atomic record updates but do not replace the game-session ownership lock.

Observers must remain read-only. Version changes should close stale database connections. The app must handle blocked upgrades, `versionchange`, tab suspension, and lock release without creating a second active writer.

## 6. Compatibility and rollback policy

The following decisions are required before production cutover:
- Which application version first treats IndexedDB as authoritative?
- How does an older cached Service Worker/app version behave if it only understands LocalStorage?
- Is LocalStorage maintained as a compatibility mirror, and if so, what protocol prevents it from being mistaken for an equally authoritative copy?
- What happens when IndexedDB is deleted, blocked, unavailable, or corrupt after cutover?
- How can users export or restore data if the database is inaccessible?
- When, if ever, may LocalStorage migration sources be removed? This requires a separate explicit approval and must not be part of initial cutover.

The Service Worker should continue caching only the app shell and static assets. It must not cache player save data or treat Cache Storage as a backup for IndexedDB.

## 7. Required test plan before implementation approval

### Bootstrap and migration
- first run with no canonical or legacy records;
- valid canonical primary, valid backup, and newer backup revision;
- invalid canonical copies with valid legacy mirrors (must stop automatic migration);
- LocalStorage read exception (must not appear empty);
- blocked IndexedDB open and later recovery;
- concurrent tab migration attempts with one idempotent result;
- migration abort at each write boundary;
- committed migration with failed read-back;
- source fingerprint mismatch after a prior migration.

### Gameplay persistence
- checkpoint retains the previous active snapshot;
- completion atomically updates progress, backup, and journal/session records;
- duplicate completion ID does not double-count;
- transaction abort preserves the pre-completion state;
- reload, tab close, full browser restart, and offline startup;
- quota-style write failure and real browser-enforced quota testing in an appropriate browser-level harness.

### Import/export and compatibility
- valid import, invalid import, cancellation, and transaction abort;
- export after migration matches the selected canonical data;
- old app version / Service Worker compatibility;
- database deletion, corruption, schema upgrade, and downgrade/recovery behavior;
- Chromium, Firefox, and WebKit acceptance coverage for critical paths.

### Non-regression
- all current LocalStorage save/recovery tests remain passing during the adapter stage;
- current gameplay, PWA update, offline, and session ownership tests remain passing;
- no migration test is allowed to delete or mutate source LocalStorage keys.

## 8. Phase gates

| Gate | Deliverable | Exit condition |
|---|---|---|
| 100A | Async bootstrap design | Startup state machine and UI loading/error states reviewed |
| 100B | Production data adapter | Domain API, schema, error model, and transaction boundaries tested in isolation |
| 100C | Migration rehearsal | Read-only source inspection, validated snapshot, idempotent additive migration, no source deletion |
| 100D | Compatibility and rollback proof | Old app behavior, downgrade, export/restore, and interrupted migration tested |
| 100E | Production integration proposal | Explicit cutover, rollout, and rollback plan approved before runtime changes |

No gate authorizes merge, production deployment, or deletion of existing LocalStorage data by itself.

## 9. Current recommendation

Proceed with **100A first**. Before implementing the adapter, map every production storage read/write call to a domain operation and identify which UI paths must become asynchronous. Keep the Phase 99 prototype isolated until the production adapter contract is independently testable.

The most important design decision is not the IndexedDB schema. It is the cutover and downgrade policy: the application must never have two competing authoritative save stores or silently replace recoverable progress with an empty profile.
