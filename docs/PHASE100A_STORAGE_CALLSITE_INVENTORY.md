# Phase 100A — Production Storage Call-Site Inventory

**Status:** Static source audit; no runtime changes  
**Audited source:** `web/app.js` on `redesign/visual-foundation` at Phase 99 base  
**Purpose:** Map the current LocalStorage contract before designing an asynchronous production adapter.

> Line numbers below refer to the audited Phase 99 base snapshot. Method names and key names are the more stable anchors for follow-up implementation.

## 1. Executive result

The main game runtime has three low-level LocalStorage wrappers:
- `storageGet(key, fallback)` — synchronous read, with `lastStorageReadSucceeded` to distinguish read failure from missing data;
- `storageSet(key, value)` — synchronous write returning a boolean;
- `storageRemove(key)` — synchronous removal returning a boolean.

The audit found the following direct wrapper call sites in `web/app.js`:
- 42 `storageGet` calls;
- 23 `storageSet` calls (including conditional/dynamic-key writes);
- 6 `storageRemove` calls.

There are only three direct native LocalStorage calls, all inside these wrappers (`getItem`, `setItem`, `removeItem`). The migration surface is therefore centralized at the primitive layer, but the *behavioral contract* is spread across the caller methods and cannot be preserved by making these wrappers return promises.

## 2. Key classification

| Key / key family | Current role | Initial storage recommendation | Notes |
|---|---|---|---|
| `remix2048_progress_v2` | Canonical progression envelope | IndexedDB candidate | Versions 2/3; checksum and revision validation |
| `remix2048_progress_v2_backup` | Canonical progression recovery copy | IndexedDB candidate | Selected by existing validity/revision rules |
| `remix2048_active_session_v1` | Active round snapshot | IndexedDB candidate | Checksum, board state and mode validation |
| `remix2048_active_session_backup_v1` | Previous active-round snapshot | IndexedDB candidate | Must remain recoverable until new checkpoint commits |
| `remix2048_pending_completion_v1` | Completion journal | IndexedDB candidate | Must be transactionally coupled to progression finalization |
| `remix2048_stats_v1` | Legacy stats mirror | Migration input only | Do not let stale mirror override valid canonical progress |
| `remix2048_history_v1` | Legacy history mirror | Migration input only | Current normalization retains at most 20 entries |
| `remix2048_achievements_v1` | Legacy achievement mirror | Migration input only | IDs filtered against current definitions |
| `remix2048_best` | Legacy best-score compatibility value | Migration input / compatibility only | Preserve the maximum historical best score |
| `remix2048_theme` | Visual theme preference | Keep in LocalStorage initially | Constructor reads synchronously; `applyTheme()` writes |
| `remix2048_muted_v1` | Audio preference | Keep in LocalStorage initially | Constructor reads synchronously; `toggleMute()` writes |
| `remix2048_player_name` | Player display name | Keep in LocalStorage initially | Used by local/online leaderboard presentation |
| `remix2048_client_id` | Client identity | Keep in LocalStorage initially | Generated once and persisted |
| `remix2048_api_base` | API endpoint override | Keep in LocalStorage initially | Query override is persisted |
| `remix2048_daily_<seed>` | Local daily leaderboard | Separate follow-up decision | Not part of canonical personal progression |
| `remix2048_all_time_board` | Local all-time leaderboard | Separate follow-up decision | Not part of canonical personal progression |

The candidate IndexedDB record set should initially contain only canonical progression, its recovery copy, active-session state, its recovery copy, pending completion, and migration metadata. Do not migrate preferences or local leaderboard caches in the first cutover.

## 3. Read call-site inventory

### 3.1 Synchronous constructor reads

| Approx. line | Method / site | Key | Purpose |
|---:|---|---|---|
| 200 | `Remix2048Web.constructor` | `remix2048_theme` | Initial theme selection |
| 206 | constructor | `remix2048_best` | Legacy best-score fallback |
| 217 | constructor | `remix2048_muted_v1` | Audio preference |
| 249 | constructor | `remix2048_player_name` | Player display name |
| 1323 | `getOrCreateClientId()` | `remix2048_client_id` | Read-or-create client identity |
| 1340 | `resolveApiBase()` | `remix2048_api_base` | API endpoint override |

These reads happen before the asynchronous `initializeSessionOwnership()` flow completes. If progression moves to IndexedDB, the constructor must not assume asynchronous save data is already available. Preferences can stay synchronous in LocalStorage for the first phase.

### 3.2 Export and import

| Method | Keys read | Why |
|---|---|---|
| `createSaveBackupPayload()` | active primary/backup; canonical progress primary/backup; legacy mirrors and best key when no canonical envelope exists | Build a complete portable backup without treating corrupt/unavailable canonical data as empty |
| `importSaveBackup()` | pending journal; active primary/backup; progress primary/backup; latest canonical pair and journal re-check | Ownership check, conflict preflight, exact-snapshot comparison, rollback safety |
| `clearActiveSessionSaves()` | active primary/backup after removal | Verify both copies are actually absent |
| `removePendingCompletionJournal()` | pending journal after removal | Verify journal cleanup |

Portable import is already a multi-key transaction implemented with preflight, write/read-back verification, and rollback. The IndexedDB implementation must preserve the user confirmation and validation boundary while replacing the multi-key LocalStorage sequence with one IndexedDB readwrite transaction.

### 3.3 Active-session recovery and checkpoint

| Method | Keys read | Purpose |
|---|---|---|
| `saveActiveSession()` | active primary, then backup read-back, then primary read-back | Preserve previous known-good snapshot before replacing current snapshot |
| `restoreActiveSession()` | active primary and backup | Select valid snapshot, repair primary from backup where possible, reject unsafe recovery |
| `clearActiveSessionSaves()` | active primary and backup after removal | Verify both slots cleared |
| `recoverPendingRoundCompletion()` | pending journal | Validate and recover completion before restoring or creating a board |

Important ordering: pending completion recovery occurs before active-session restoration. That order is enforced after the Web Lock owner is established.

### 3.4 Canonical progression and legacy migration reads

| Method | Keys read | Purpose |
|---|---|---|
| `readUnifiedProgressEnvelope()` | canonical primary and backup | Select valid envelope; return `empty`, `invalid`, `unavailable`, `primary`, or `backup` state |
| `buildLegacyProgressPayload()` | `remix2048_best`, stats, history, achievements | Normalize legacy-only profile; best score is maximum of legacy stats and compatibility key |
| `commitUnifiedProgress()` | canonical pair before write and after write; backup read-back | Revision check, raw snapshot conflict check, backup preservation and commit verification |
| `recordLocalProgress()` | selected canonical envelope; legacy best compatibility key | Build completion result, preserve best score, prevent duplicate completion ID |

The IndexedDB adapter must retain the semantic distinction between missing, invalid, and unavailable source data. It must not convert rejected reads or transaction failures into empty records.

### 3.5 Local leaderboard reads

- `readBoard(key)` reads a dynamic key.
- `getDailyBoardKey()` generates `remix2048_daily_<seed>`.
- `getAllTimeBoardKey()` returns `remix2048_all_time_board`.

These local leaderboard caches are separate from the canonical personal progress envelope. Keep them out of the first IndexedDB migration unless a later phase explicitly defines their ownership, retention and synchronization semantics.

## 4. Write and remove call-site inventory

### 4.1 Core progression and recovery writes

| Method / site | Writes | Required semantics |
|---|---|---|
| `saveActiveSession()` | active backup, active primary | Preserve old snapshot and verify new checkpoint |
| `endGame()` | pending completion journal | Journal must be durable before progression mutation |
| `commitUnifiedProgress()` | canonical backup, canonical primary, compatibility mirrors | Revision/conflict checks; preserve previous valid envelope |
| `recordLocalProgress()` | indirect via commit | Completion ID idempotency and no double-counting |
| `importSaveBackup()` | active primary/backup and progress primary/backup; legacy mirrors | Atomic replacement or verified rollback |
| `restoreActiveSession()` | primary repair from backup | Best-effort repair without discarding valid backup |
| `clearActiveSessionSaves()` | remove active primary and backup | Verify both removals |
| `removePendingCompletionJournal()` | remove pending journal | Verify journal removal |

**Asynchronous ordering hazard:** `renderAll()` invokes `saveActiveSession()` on non-terminal renders, and gameplay actions can trigger repeated renders. If IndexedDB writes become asynchronous, multiple snapshots could complete out of order. The production adapter needs per-session write serialization or monotonic checkpoint revisions, plus a defined policy for coalescing redundant checkpoints. A later stale write must never overwrite a newer board snapshot.

### 4.2 Preferences, identity and endpoint configuration

| Method | Key | Operation |
|---|---|---|
| `updatePlayerName()` | `remix2048_player_name` | Write |
| `getOrCreateClientId()` | `remix2048_client_id` | Read then write if absent |
| `resolveApiBase()` | `remix2048_api_base` | Read; persist query override |
| `applyTheme()` | `remix2048_theme` | Write |
| `toggleMute()` | `remix2048_muted_v1` | Write |

These remain LocalStorage-backed in the initial integration to avoid expanding the migration surface and to preserve synchronous preference initialization.

### 4.3 Local leaderboard writes

- `writeBoard(key, list)` writes a dynamic local leaderboard key and retains at most five entries.
- `recordLeaderboardResult()` updates daily and all-time local board caches.
- These are not part of the canonical save transaction and should not be accidentally folded into progression completion.

## 5. External mutation detection and cross-tab invalidation

`bindStorageOwnershipListener()` currently listens to the browser `storage` event and treats:
- `clear()` events (`event.key === null`);
- changes to active-session primary/backup;
- changes to canonical progression primary/backup;
- changes to pending completion journal

as reasons to block the owner tab from further mutation.

IndexedDB does not emit the LocalStorage `storage` event. Replacing this mechanism is mandatory before production cutover. Candidate design:
- continue using Web Locks for exclusive game-session ownership;
- use BroadcastChannel for advisory cross-tab notifications and owner/observer state;
- publish committed record revisions/change tokens after transaction completion;
- have tabs compare the current canonical revision before writes;
- treat missing database, unexpected database deletion, version changes, and failed reads as explicit recovery states.

BroadcastChannel is not a durable transaction log and must not be the source of truth. IndexedDB records and Web Locks remain authoritative for persistence and ownership respectively.

## 6. Browser lifecycle and write frequency

The application persists active-session state through `saveActiveSession()`, which is called from `renderAll()` and other gameplay/lifecycle paths. A future asynchronous adapter must account for:
- multiple writes requested before the previous transaction completes;
- pagehide/freeze handlers that cannot reliably await arbitrary asynchronous work;
- visibility/resume restoration;
- Web Lock release and owner transitions;
- timed-mode deadline reconciliation.

Lifecycle events are best-effort signals, not guaranteed durability boundaries. Correctness must come from committed checkpoints and the completion journal/transaction protocol, not from assuming pagehide always finishes.

## 7. Proposed migration work breakdown

| Work item | Scope | Exit criterion |
|---|---|---|
| 100A-1 | Introduce bootstrap readiness state without changing storage | Game cannot restore/start a round before bootstrap resolves |
| 100A-2 | Define async domain service contract | UI/game methods no longer depend on raw synchronous save primitives |
| 100A-3 | Map every current storage call to domain operation | No unclassified progression key or write path |
| 100A-4 | Design storage-change notification replacement | External mutations and tab transitions remain fail-closed |
| 100A-5 | Define checkpoint serialization/backpressure | Out-of-order async writes cannot overwrite newer state |
| 100A-6 | Define downgrade and old-Service-Worker behavior | One authoritative store and tested recovery path |

## 8. Audit conclusion

The first production integration should not migrate every LocalStorage key. It should migrate only the canonical personal progression and round-recovery records, while leaving preferences and local leaderboard caches untouched.

The most significant new integration risks revealed by this call-site audit are:
1. synchronous constructor dependencies;
2. the LocalStorage `storage` event being used for external-mutation detection;
3. repeated checkpoint writes triggered by `renderAll()`;
4. multi-step recovery/import workflows that must become single IndexedDB transactions;
5. the need to preserve the existing distinction between empty, invalid, and unavailable storage.

No runtime code was changed by this audit.
