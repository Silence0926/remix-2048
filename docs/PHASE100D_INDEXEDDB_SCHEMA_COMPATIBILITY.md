# Phase 100D — IndexedDB Schema Compatibility and Upgrade Failure Research

**Status:** Research and design gate only. No production integration, database version change, migration, cache policy change, or user-data mutation is authorized.

**Branch:** `phase100d/indexeddb-schema-compatibility`  
**Baseline:** Phase 100C head `a72d68b54cccf311682cc907350608d0bfb29f98`  
**Scope:** Establish the old-app/new-database compatibility rules and turn them into testable engineering requirements before any IndexedDB production cutover.

## 1. Executive finding

The existing IndexedDB implementation is an isolated prototype, not the production save backend:

- Database name: `remix2048-player-data-prototype`
- Requested database version: `1`
- Object store: `records`
- The production game still uses LocalStorage v2/v3; `web/app.js` does not currently open this IndexedDB database.

The current open routine already handles `blocked` requests with a timeout and closes its connection when it receives `versionchange`. However, its error normalization has a compatibility gap: `request.onerror` maps every non-blocked open failure to `STORAGE_UNAVAILABLE`, including a browser `VersionError`. If a future database schema is upgraded above version 1, this old prototype client will request version 1 and receive a `VersionError`; the caller will not receive a distinct version-compatibility diagnosis.

**Decision:** Before production integration, database version mismatch must become a first-class, fail-closed state. Never respond to it by deleting the database, silently opening a blank profile, or resetting user progress.

## 2. Source audit: current implementation

Audited source: `web/progress-storage.js`, `web/progress-record-validator.js`, and the Phase 100B storage contracts.

### 2.1 Current open sequence

1. Calls `indexedDB.open(databaseName, DB_VERSION)`, with `DB_VERSION = 1`.
2. In `onupgradeneeded`, creates `records` if absent.
3. On `blocked`, sets state to `blocked` and starts a configurable timeout (default 10 seconds).
4. On `success`, stores the connection and attaches `db.onversionchange`; that handler closes the connection, clears the in-memory reference, and changes state to `unavailable`.
5. On `error`, maps the failure to `STORAGE_BLOCKED` if a blocked event was observed, otherwise `STORAGE_UNAVAILABLE`.

### 2.2 Gaps and constraints

| Finding | Consequence | Required treatment |
|---|---|---|
| Fixed requested version 1 | A later schema version cannot be opened by this client with an explicit lower version | Detect and report version incompatibility; do not attempt automatic downgrade |
| `VersionError` is collapsed into `STORAGE_UNAVAILABLE` | Caller cannot distinguish unsupported newer schema from unavailable storage | Add a stable version-mismatch code and preserve the original DOMException as cause |
| `onversionchange` closes the connection but reports `unavailable` | Caller has no explicit signal that another tab/app requested a schema change | Add a distinct connection state/event for version-change closure; require a safe refresh/reopen policy |
| `blocked` timeout rejects while other tabs may remain open | Upgrade may remain blocked until old connections close | Keep startup fail-closed; provide actionable UI and retry only after user/tab coordination |
| `onupgradeneeded` only ensures one store exists | There is no explicit per-version migration registry yet | Use deterministic, version-by-version upgrade steps |
| Prototype DB is separate from production LocalStorage | Prototype test success does not establish production cutover safety | Keep all current production saves untouched |

## 3. IndexedDB lifecycle semantics established by standards

### 3.1 Upgrade is exclusive and waits for existing connections

An IndexedDB upgrade is a `versionchange` transaction. The browser notifies existing connections with `versionchange`; an upgrade request can emit `blocked` while any old connection remains open. The upgrade transaction does not begin until those connections are closed.

Engineering implications:

- Every successful connection must install `db.onversionchange` immediately.
- The handler must stop new work, finish or explicitly abort/settle in-flight application work, and close the connection.
- A tab must not keep a connection open indefinitely while waiting for user interaction.
- The upgrading tab must show a clear blocked state, not a blank game or false success.
- Cross-tab messaging can improve user experience, but it is only a coordination hint; the IndexedDB `blocked` event remains authoritative.

### 3.2 Upgrade transaction abort is atomic

Schema changes performed inside the upgrade transaction are transactional. If the upgrade transaction aborts, object-store/index changes and the database version change are rolled back by IndexedDB.

Engineering implications:

- Do all schema creation, index creation, and bounded record transformations inside the upgrade transaction when they are schema work.
- Do not start unrelated asynchronous work and await it from `onupgradeneeded`; the transaction may become inactive between tasks.
- Any request error that invalidates the migration must abort the upgrade transaction.
- The next open must observe the previously committed schema version and retry or report the failure; it must not assume the attempted version committed.
- A migration must be deterministic and safe to retry from the last committed version.

### 3.3 VersionError is not a generic storage outage

When a client explicitly requests a version lower than the database's current version, the open request fails with `VersionError`. This is an old-client/new-database compatibility signal, not proof that the database is corrupt or inaccessible.

Required behavior:

- Preserve the native exception name and operation.
- Return a stable application code such as `STORAGE_VERSION_MISMATCH`.
- Keep LocalStorage and IndexedDB records unchanged.
- Disable writes through the incompatible client.
- Offer a controlled reload/update path to a compatible application version.
- Never call `deleteDatabase()` as an automatic recovery action.

## 4. Old-app / new-database compatibility matrix

| Client version | Database schema | Expected behavior |
|---|---|---|
| Current LocalStorage-only app | No prototype DB | Existing LocalStorage v2/v3 behavior remains unchanged |
| Prototype client requesting DB v1 | DB v1 | Opens normally; validates records independently |
| Prototype client requesting DB v1 | DB v2+ | Receives explicit version mismatch; no writes and no reset |
| New client requesting DB v2 | DB v1 | Waits for old connections; runs v1→v2 upgrade transaction; commits only after all migration work succeeds |
| New client requesting DB v2 | DB v2 | Opens without running upgrade |
| New client requesting DB v2 | DB v3+ | Receives explicit version mismatch; do not downgrade |
| Old tab with DB v1 open | New tab requests DB v2 | Old tab receives `versionchange`, closes connection; new tab may proceed; if it does not close, new tab receives `blocked` |
| Upgrade transaction aborts | Existing DB v1 | Schema remains at v1; retry can run the same v1→v2 migration |
| New app writes v2 data, then old app is restored | DB v2 | Old client must fail closed on VersionError; old LocalStorage save must not be presented as current or writable |

**Critical:** Service Worker cache rollback does not reverse IndexedDB schema. Keeping an old app-shell cache cannot make an old client compatible with a newer database.

## 5. Required migration architecture

### 5.1 Versioned migration registry

Adopt explicit sequential migrations:

- `1 → 2`: additive schema changes only, unless a separately reviewed data transform is required.
- `2 → 3`: same rule.
- Each migration is deterministic, bounded, and safe to rerun after an aborted transaction.
- No migration may delete the only valid progress copy.
- Destructive cleanup must be a later release after a separately approved retention window.

Do not create a generic "upgrade to latest" transformation with hidden side effects. The current database version and each migration's old/new version must be observable in diagnostics.

### 5.2 Schema evolution policy

Preferred policy for the rollback window:

1. Add new object stores/indexes without deleting or renaming old structures.
2. Keep existing record fields readable; new fields must have explicit defaults or optional semantics.
3. Use versioned record envelopes independently from the IndexedDB schema version.
4. Keep migrations forward-only; IndexedDB does not provide a general schema downgrade operation.
5. If old application code cannot understand a newer schema, it must stop mutations and direct the user to a compatible application version.
6. Retain LocalStorage v2/v3 as the verified recovery source until cross-version read/write behavior and export/restore pass acceptance.

### 5.3 Data migration transaction rules

- Validate source records before opening a readwrite transaction.
- Keep all IndexedDB requests for a migration within the active upgrade transaction.
- Do not await Web Crypto, network, timers, UI prompts, or arbitrary promises inside `onupgradeneeded`.
- If cryptographic digest calculation is required, prepare it before the transaction only when the source snapshot is stable; recheck exact source identity/revision inside the transaction before committing.
- If the migration cannot finish synchronously through queued IndexedDB requests, use a staged data migration protocol with a durable checkpoint and bounded batches after schema upgrade. Do not leave a partially migrated record looking canonical.
- The migration completion marker and the final canonical record must commit atomically.
- An interrupted staged migration must resume idempotently or remain clearly marked as incomplete and read-only.

## 6. Error and recovery contract

Add or refine stable codes:

| Code | Trigger | Required caller behavior |
|---|---|---|
| `STORAGE_VERSION_MISMATCH` | Native `VersionError` | Fail closed; update/reload compatible client; preserve all records |
| `STORAGE_BLOCKED` | Existing connections prevent upgrade | Show blocked state; ask user to close/reload stale tabs; allow safe retry |
| `STORAGE_UPGRADE_ABORTED` | Upgrade transaction abort | Preserve previous schema; report migration failure; allow deterministic retry |
| `STORAGE_UPGRADE_FAILED` | Upgrade request fails for another reason | Preserve native cause; no blank initialization |
| `STORAGE_VERSIONCHANGE` | Existing connection is asked to close | Stop writes, close promptly, notify application lifecycle |
| `STORAGE_QUOTA_EXCEEDED` | Browser quota error during migration/write | Preserve previous committed state; no cleanup of source |
| `STORAGE_INVALID_DATA` | Record/domain validation fails | Preserve raw data; export/recovery only; no automatic reset |

The current `STORAGE_UNAVAILABLE` remains appropriate for missing IndexedDB or genuine access/open failures, not for a known higher-version database.

## 7. Phase 100D acceptance test matrix

### Open/version behavior
- Open a missing DB at v1; verify expected store creation and version 1.
- Open existing v1 at v1; verify no upgrade event.
- Open v1 at v2; verify `oldVersion=1`, `newVersion=2`, and successful commit.
- Open v2 while requesting v1; verify `VersionError` is surfaced as `STORAGE_VERSION_MISMATCH`.
- Verify the incompatible client performs no writes and does not delete the DB.
- Verify native error name/cause is retained.

### Multi-tab coordination
- Tab A opens v1; Tab B requests v2; verify A receives `versionchange` and closes.
- Keep Tab A open without closing; verify Tab B receives `blocked` and remains fail-closed.
- Close Tab A after `blocked`; verify Tab B proceeds without recreating or losing data.
- Test multiple old tabs and a worker-held connection if the application later uses IndexedDB in workers.
- Verify all open connections close on page lifecycle/disposal.

### Upgrade atomicity and retry
- Throw during `onupgradeneeded`; verify DB version and object stores remain at the previous committed version.
- Cause a request error and abort; verify no partial schema is visible.
- Retry the same migration; verify it completes once.
- Interrupt staged data migration between batches; verify resume is idempotent and does not double-apply completion IDs.
- Verify migration marker and canonical payload cannot disagree after commit/abort.

### Rollback and application compatibility
- New app v2 writes a record; old app v1 opens and fails closed on VersionError.
- Verify old app does not create a blank profile, overwrite LocalStorage, or delete IndexedDB.
- Restore compatible app v2; verify the v2 record remains readable and integrity-valid.
- Test v46→v47→v46 worker rollback while the database is at each supported schema version, online and offline.
- Test real edits made on both app versions before rollback; conflict resolution must be explicit, not revision-only.

### Failure modes
- Quota exhaustion during schema/data migration.
- Browser storage unavailable or denied.
- Database open request error with a native `VersionError`, `AbortError`, or `UnknownError`.
- Connection close during an in-flight operation.
- Two tabs attempting upgrades concurrently.
- Browser restart after upgrade transaction abort.
- Actual quota exhaustion on supported browser engines (not only injected exceptions).

## 8. Implementation findings to carry forward

1. Refine the current `request.onerror` mapping so `VersionError` is not collapsed into `STORAGE_UNAVAILABLE`.
2. Make `versionchange` a distinct application lifecycle event/state rather than generic `unavailable`.
3. Preserve the native DOMException name, code, operation, and cause for diagnostics.
4. Add a versioned migration registry before increasing `DB_VERSION` beyond 1.
5. Keep schema migrations additive and avoid destructive store deletion during the rollback window.
6. Keep the IndexedDB prototype separate from production until Phase 100A/100B compatibility and approval gates are satisfied.
7. Add the acceptance matrix above to Chromium, Firefox, and WebKit tests before proposing production integration.

## 9. Research references

- MDN, Using IndexedDB — version changes, blocked upgrades, and `versionchange` handling: https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB
- MDN, `IDBOpenDBRequest` `blocked` event: https://developer.mozilla.org/en-US/docs/Web/API/IDBOpenDBRequest/blocked_event
- MDN, `IDBDatabase` `versionchange` event: https://developer.mozilla.org/en-US/docs/Web/API/IDBDatabase/versionchange_event
- W3C, Indexed Database API 3.0 — upgrade and abort algorithms: https://www.w3.org/TR/IndexedDB/
- W3C, Indexed Database API 3.0 — upgrade transaction abort behavior: https://www.w3.org/TR/2026/WD-IndexedDB-3-20261030/

Standards references were reviewed on 2026-12-05. The W3C 2026-10-30 document is a Working Draft; use the current published specification and browser behavior as the implementation authority, and recheck the specification status before release.

## 10. Approval boundary

This phase is research and test planning only. It does not change the production app, database schema, LocalStorage authority, Service Worker behavior, or user saves. No database upgrade, production cutover, merge, release, or deployment is authorized by this document.
