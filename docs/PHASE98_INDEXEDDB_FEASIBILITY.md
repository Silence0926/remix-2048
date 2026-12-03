# Phase 98 — IndexedDB Transaction Feasibility Assessment

**Status:** Feasibility assessment completed; migration not authorized or performed  
**Branch:** `redesign/visual-foundation`  
**Baseline:** Phase 97 persistence boundary audit and current `web/app.js` on this branch  
**Decision:** Recommend a staged IndexedDB migration for canonical save state, subject to a compatibility prototype and acceptance tests. Do not remove the localStorage compatibility layer.

## 1. Executive decision

IndexedDB is a technically meaningful improvement for Remix 2048 because the current canonical save protocol spans several independent localStorage keys and must coordinate multi-step completion and import workflows.

The strongest benefit is not capacity or raw speed. It is the ability to commit related records atomically in one transaction. This can eliminate application-visible intermediate states such as:

- progression updated while the pending completion journal remains;
- completion journal removed before active-session snapshots are safely invalidated;
- only part of an imported save being written;
- primary and backup slots being left at different transaction stages.

IndexedDB does **not** make browser data permanent. It remains subject to origin storage quota, browser eviction policy, user deletion, profile deletion, device loss, and implementation/platform failure. The existing portable JSON backup remains necessary.

## 2. Current storage protocol and its complexity

The current application stores canonical data in separate localStorage keys:

| Record | Current key |
|---|---|
| Active session primary | `remix2048_active_session_v1` |
| Active session backup | `remix2048_active_session_backup_v1` |
| Progress primary | `remix2048_progress_v2` |
| Progress backup | `remix2048_progress_v2_backup` |
| Pending completion journal | `remix2048_pending_completion_v1` |

Compatibility mirrors include `remix2048_stats_v1`, `remix2048_history_v1`, `remix2048_achievements_v1`, and `remix2048_best`. Preferences and client configuration are also stored in localStorage but are not part of the canonical progression transaction.

The current implementation compensates for the absence of multi-key transactions with checksums, revisions, primary/backup copies, read-after-write verification, rollback logic, a pending completion journal, Web Locks, and cross-tab storage-event detection. These protections are valuable and must not be discarded during migration.

## 3. IndexedDB capability assessment

### 3.1 Atomic multi-record writes

IndexedDB operations are performed inside transactions. A readwrite transaction can cover multiple object stores, and its operations commit together or abort together. Overlapping readwrite transaction scopes are serialized by the IndexedDB transaction scheduling model.

This directly addresses the current multi-key partial-commit problem. The completion flow could atomically update canonical progression, invalidate the active session, and remove the pending completion record in one transaction.

### 3.2 Concurrency

IndexedDB provides transactional coordination for writers using the same database and overlapping object-store scopes. This is stronger than localStorage's read/check/write sequence, which cannot implement atomic compare-and-swap.

The existing Web Lock should nevertheless remain as the application-level active-game ownership mechanism. IndexedDB transactions protect database consistency; Web Locks express the product rule that only one tab may control the live game session. BroadcastChannel remains useful for observer-tab previews and user-facing coordination.

### 3.3 Durability is bounded

IndexedDB supports durability hints such as `strict`, `relaxed`, and `default`. A strict hint may ask the user agent to wait for stronger persistence confirmation before reporting transaction completion, with potential performance and power costs. It is a hint, not an absolute guarantee against every platform failure.

The application must continue to describe a successful transaction as a verified browser-local commit, not as permanent or independently backed-up storage. Persistent origin storage requests and the portable JSON backup remain relevant.

### 3.4 Asynchronous API and transaction lifetime

IndexedDB is asynchronous. Transactions are short-lived and may auto-commit when no further requests are queued. Application code must not await unrelated asynchronous work (network calls, timers, arbitrary promises) in the middle of a transaction and then attempt to issue more database requests. All required reads and writes should be queued through IndexedDB request events/promises while the transaction remains active; report success only after the transaction's `complete` event.

This is a significant implementation risk because the current localStorage helpers are synchronous. A migration requires an explicit async persistence boundary and call-site audit, not a mechanical replacement of `storageGet` / `storageSet`.

## 4. Recommended target data model

Prefer a deliberately small schema first. A single object store named `records` with stable keys can keep the critical completion protocol inside one transaction scope:

| Key | Value |
|---|---|
| `progress` | Canonical progression envelope, retaining schema version, revision and checksum |
| `progressBackup` | Last-known-good progression envelope |
| `activeSession` | Validated active-round snapshot |
| `activeSessionBackup` | Previous verified active-round snapshot |
| `pendingCompletion` | Pending round-completion journal, absent when no completion is pending |
| `migrationMetadata` | Migration version, source snapshot digest and completion status |

This one-store design is intentionally conservative. It avoids needing multi-store coordination for the critical path while allowing a later schema version to introduce separate stores if measured needs justify it.

Preferences, theme selection, mute state and optional service configuration should remain in localStorage initially. They do not need to be coupled to the progression transaction.

## 5. Transaction designs

### 5.1 Normal move / active-session checkpoint

1. Acquire/retain the active-session Web Lock.
2. Build and validate the next active-session snapshot in memory.
3. Open a short readwrite transaction on `records`.
4. Read the current active-session record if a revision check is required.
5. Preserve the previous validated snapshot as `activeSessionBackup`.
6. Write the new `activeSession` snapshot.
7. Resolve the save operation only after transaction completion.

Do not perform UI rendering, network requests, sound playback, or unrelated awaits inside the transaction.

### 5.2 Round completion

The completion journal must remain the recovery authority until the completion is committed. With IndexedDB, the ideal finalization is a single readwrite transaction that:

1. reads and validates `pendingCompletion`;
2. reads canonical `progress` and its revision;
3. checks the completion ID for idempotency;
4. computes and writes the next progression envelope;
5. preserves the previous progression envelope in `progressBackup`;
6. removes `activeSession` and `activeSessionBackup`;
7. removes `pendingCompletion`;
8. commits all changes together.

If the transaction aborts, none of these writes should become visible as a partial commit. The journal and prior active session remain available for retry. The completion ID remains necessary to protect against replay and imports.

The initial journal creation at game-over is a separate short transaction. If that transaction fails, progression must not be committed.

### 5.3 Portable backup import

Validate the complete JSON backup before opening a write transaction. Then use one readwrite transaction to replace the canonical progression, backup, active-session records and journal state. Any failure should abort the transaction rather than require a manual multi-key rollback algorithm.

Legacy compatibility mirrors should be updated only after the canonical IndexedDB transaction completes. Mirror failures must not invalidate a successfully committed canonical save; the canonical database remains authoritative.

## 6. Migration and compatibility strategy

Migration must be additive, restartable and non-destructive.

1. Open/create the IndexedDB database without deleting any localStorage keys.
2. Acquire the existing Web Lock before beginning migration so another cooperating game tab cannot simultaneously mutate the old save protocol.
3. Read all canonical localStorage slots, the pending journal, and required legacy mirrors. Distinguish unreadable storage from absent keys.
4. Validate each source using the existing validators and checksums. Preserve primary and backup provenance; do not silently promote invalid or stale legacy mirrors.
5. If a pending completion exists, preserve it and resolve it through the same idempotent recovery rules before normal play.
6. Write the validated snapshot and migration metadata in one IndexedDB transaction.
7. Read back and validate the IndexedDB records.
8. Mark migration complete only after the transaction has completed and read-back validation succeeds.
9. Keep localStorage canonical/legacy keys intact as a rollback and compatibility source during the transition period.
10. On later launches, use IndexedDB as the sole canonical authority once the migration marker is verified. Do not silently fall back to stale localStorage after an IndexedDB read/write failure; show a recovery state and offer explicit validated JSON import or a carefully specified recovery path.

A downgrade/rollback policy must be explicit. An older build that only understands localStorage cannot automatically see newer IndexedDB-only progress. During the transition, either dual-write a carefully versioned compatibility snapshot or require a portable JSON export before a downgrade. Dual-write introduces its own consistency risks and must not be assumed safe without dedicated tests.

## 7. Failure and compatibility matrix to test

| Scenario | Required result |
|---|---|
| IndexedDB unavailable / open rejected | No silent reset; show storage unavailable and preserve any readable legacy data |
| Database blocked by another tab during upgrade | Existing app remains usable or gives a clear retry path; do not delete data |
| Migration interrupted before transaction commit | No partial IndexedDB snapshot; migration can retry |
| Migration commits but tab closes before UI acknowledgement | Next launch detects completed migration and does not duplicate/import stale legacy data |
| Invalid canonical localStorage with stale legacy mirrors | Do not auto-promote stale mirrors |
| Pending completion exists at migration time | Completion ID remains idempotent; no duplicate round |
| IndexedDB quota error | Transaction aborts; previous canonical state remains; pending completion remains recoverable |
| Transaction abort during completion | Progress, active session and journal remain in their prior consistent state |
| Two tabs attempt writes | Web Lock enforces active-game ownership; IndexedDB serializes overlapping database writes |
| External tab changes localStorage after migration | Must not overwrite IndexedDB canonical state; compatibility mirrors are not authoritative |
| JSON export/import round trip | Existing backup format remains compatible |
| Existing localStorage-only user upgrades | Data migrates without requiring manual user action when all source data validates |
| Older app version opened after migration | Explicit downgrade policy; no silent divergence or false claim of synchronized saves |
| User clears site data / browser profile | Local database may be lost; external JSON backup remains the recovery mechanism |

## 8. Scope boundary

### Move to IndexedDB if migration is approved
- Canonical progression envelope and its backup.
- Active-session snapshot and its backup.
- Pending completion journal.
- Migration metadata and database schema version.

### Keep in localStorage initially
- Theme and presentation preferences.
- Mute and other lightweight UI settings.
- Player display name and non-critical client settings.
- Compatibility mirrors during the transition window.

### Keep outside the browser profile
- User-managed portable JSON backups.

Service Worker Cache Storage remains an application-shell cache and must never be treated as save storage.

## 9. Cost / benefit and recommendation

| Dimension | localStorage today | IndexedDB target |
|---|---|---|
| Multi-record atomic commit | No | Yes, within one transaction scope |
| Cross-tab write coordination | Web Locks + snapshot checks | IndexedDB transaction scheduling + Web Locks for session ownership |
| API shape | Synchronous | Asynchronous |
| Existing implementation complexity | High defensive rollback logic | More complex async boundary, simpler atomic commit/rollback |
| Data capacity | Small per-origin Web Storage limit | Browser-managed quota, generally more suitable for structured data |
| Durability against user deletion/device loss | No | No |
| Offline operation | Yes | Yes, once database is initialized |
| Backup independence | JSON export | JSON export still required |

**Recommendation:** Proceed to a controlled Phase 99 prototype, not a production migration yet. Build an isolated IndexedDB adapter and test the critical completion/import transactions against the current data contract. Keep the current localStorage implementation as the reference implementation until the prototype passes the complete failure matrix and cross-browser suite.

The migration is justified if the prototype demonstrates:
- one-transaction completion finalization;
- one-transaction import replacement;
- reliable upgrade/restart behavior;
- safe migration from all valid legacy states;
- no regression in offline startup or existing JSON backup compatibility;
- clean Chromium, Firefox and WebKit acceptance tests.

If the async refactor proves disproportionately invasive for this small offline game, retaining the current localStorage architecture is still a defensible product decision. IndexedDB is a targeted consistency improvement, not a mandatory rewrite.

## 10. Sources

- W3C Indexed Database API 3.0 — transactions, scopes, atomicity, durability and transaction lifecycle: https://www.w3.org/TR/IndexedDB/
- MDN — IDBDatabase.transaction(): transaction modes and durability options: https://developer.mozilla.org/en-US/docs/Web/API/IDBDatabase/transaction
- MDN — Using IndexedDB: transaction lifetime, abort behavior and why unload handlers cannot be relied on for asynchronous writes: https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB
- MDN — IndexedDB basic terminology: https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Basic_Terminology
- MDN — Storage quotas and eviction criteria: https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria

## 11. Repository and release state

- This phase adds an architecture assessment only; no runtime storage engine was changed.
- Existing localStorage save behavior remains authoritative in this branch.
- PR #1 remains open and draft.
- No merge or production deployment was performed.
