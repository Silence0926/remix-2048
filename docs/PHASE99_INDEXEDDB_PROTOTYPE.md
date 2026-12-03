# Phase 99 — IndexedDB Prototype

**Status:** Isolated browser prototype added; not integrated into the game runtime  
**Branch:** `phase99/indexeddb-prototype`  
**Base:** Phase 98 feasibility commit `a7e52e1172fdd6b3100a64b05266eed2965ce5c0`

## Scope

This phase introduces an independent IndexedDB adapter at `web/indexeddb-store.js`. It is deliberately not imported by `web/app.js`, is not registered as a service-worker asset, and does not open or mutate the production save database.

The prototype uses its own database name, schema version 1 and a single `records` object store. Its API supports:
- opening a versioned database;
- reading records;
- checkpointing active-session state with a previous snapshot;
- finalizing a pending completion in one readwrite transaction;
- replacing imported canonical save state in one readwrite transaction;
- importing a pre-validated localStorage snapshot once, with migration metadata and no overwrite of existing canonical progress.

## Important boundary

The adapter accepts already-validated progression and migration snapshots. It does not yet call the application's production validators or read production localStorage keys itself. This separation is intentional: Phase 99 validates transaction mechanics without coupling an unproven asynchronous store to the live game.

The prototype's migration helper requires a caller-supplied source digest and a normalized snapshot. It never deletes or modifies localStorage keys. Production integration must add source validation, storage-read failure distinctions, lock ownership and downgrade policy.

## Browser acceptance tests

`web/tests/browser/indexeddb-prototype.spec.cjs` exercises:
1. database creation and versioning;
2. atomic round completion and duplicate completion idempotency;
3. transaction abort after a structured-clone failure, verifying old canonical data remains;
4. additive, idempotent migration and refusal to overwrite existing progress;
5. explicit unavailable-IndexedDB behavior;
6. blocked schema upgrade resumes after the older connection closes;
7. committed records survive database connection closure and page reload;
8. concurrent tabs checkpoint active-session state without losing the previous snapshot;
9. database deletion followed by recreation yields a clean empty database;
10. an injected quota-style write exception is propagated as `QuotaExceededError` and is never reported as a successful commit.

**Verified CI result (2026-12-03):** the Browser Acceptance Tests workflow completed successfully on commit `47b115f79cc68ed785645c8a1f2874dfe9131c80`. Playwright reported **61 passed, 0 failed** in Chromium. This includes the dedicated full Chromium process close/relaunch test, which reopened the exact same persistent profile and verified progression, backup, active-session, and pending-completion records. The report artifact is `remix-2048-browser-acceptance-report` (artifact ID `15707078420`).

## Extended boundary tests (verified)

The current branch adds four additional Playwright cases:
1. A blocked schema upgrade resumes after the older connection closes; the adapter now accepts an explicit positive schema version and an optional `onBlocked` notification callback.
2. Committed data survives closing the database connection and reloading the page.
3. Two tabs concurrently checkpoint active-session state; both the latest snapshot and its predecessor must remain present.
4. Deleting the isolated prototype database and reopening it creates a clean empty database.

All four additions passed in the Chromium browser acceptance run. The run on commit `47b115f79cc68ed785645c8a1f2874dfe9131c80` passed the full browser suite (61 passed, 0 failed). They remain prototype tests and do not constitute production runtime integration.


## Production LocalStorage mapping inventory (research only)

The current application source on `redesign/visual-foundation` uses the following keys. This is an inventory for a future adapter; it does **not** authorize or perform migration.

| Existing LocalStorage key | Current role | Proposed IndexedDB record |
|---|---|---|
| `remix2048_progress_v2` | Canonical progression envelope, schema version 2 or 3 | `progress` |
| `remix2048_progress_v2_backup` | Canonical progression recovery envelope | `progressBackup` |
| `remix2048_active_session_v1` | Active round snapshot, version 1 | `activeSession` |
| `remix2048_active_session_backup_v1` | Previous active-round snapshot | `activeSessionBackup` |
| `remix2048_pending_completion_v1` | Durable pending round-completion journal | `pendingCompletion` |
| `remix2048_stats_v1` | Legacy stats mirror | Read only as migration input; fold into `progress.data.stats` |
| `remix2048_history_v1` | Legacy history mirror | Read only as migration input; fold into `progress.data.history` |
| `remix2048_achievements_v1` | Legacy achievement mirror | Read only as migration input; fold into `progress.data.achievements` |
| `remix2048_best` | Legacy best-score compatibility value | Merge by maximum into `progress.data.stats.bestScore`; do not discard a higher value |
| `remix2048_theme` | User-selected visual theme | Remain in LocalStorage during the first migration |
| Other UI/audio preferences | Client preferences, not progression | Remain in LocalStorage during the first migration |

### Canonical data contracts

- Progress envelope: `{ version, revision, checksum, data }`; accepted envelope versions are 2 and 3. The data payload contains `stats`, `history`, `completedRoundIds`, and `achievements`; version 3 additionally contains validated `records`.
- Stats fields: `games`, `totalMoves`, `bestScore`, `bestTile`, `totalScore`, `bestCombo`, `totalMerges`.
- History is capped at 20 entries in the current validator. Completed round IDs are unique and capped at 500. Achievement IDs must match the game's current achievement definitions.
- Active session: version 1 with `savedAt`, `size`, `modeName`, and `state`, with an optional checksum. The application validator also checks board dimensions, mode-specific constraints and state values.
- Pending completion: `id`, `at`, `score`, `mode`, `size`, `moves`, `highestTile`, `bestCombo`, `merges`, `tasksCompleted`, and optional `dailySeed`.

### Migration constraints derived from the current runtime

1. Migration must run only after the application has read all canonical and legacy keys successfully. A storage read failure is not an empty profile.
2. If either canonical progression key exists but neither validates, do not silently rebuild from legacy mirrors. Preserve the existing recovery/export path and require an explicit recovery decision.
3. If the canonical primary/backup envelope is valid, migrate the selected valid canonical envelope and preserve the alternate valid copy as the IndexedDB backup. Do not let a stale legacy mirror override it.
4. When canonical progression is genuinely absent, build the legacy payload using the application's normalization rules, including the maximum of legacy stats best score and `remix2048_best`.
5. Validate active-session primary/backup independently and retain the valid copy/previous snapshot. Validate the pending completion journal before importing it.
6. Keep all LocalStorage source keys untouched through migration and verification. Do not delete compatibility mirrors until a separately reviewed rollback and downgrade plan exists.
7. The current prototype helper accepts a caller-validated normalized snapshot; it does not yet implement these application-specific source reads, validation or precedence rules.

## Known prototype limitations

- The prototype has no production data-shape adapter yet.
- Transaction result/error metadata is held in a module-private `WeakMap`; the adapter does not attach custom expando properties to native `IDBTransaction` objects. Synchronous write failures, including migration-write failures, are preserved as the originating error when the transaction aborts.
- No actual localStorage migration is performed.
- No multi-tab Web Lock integration is included.
- Cross-browser compatibility workflow completed successfully on the same commit: Chromium, Firefox and WebKit smoke-test jobs all passed. This is compatibility smoke coverage, not a full execution of the IndexedDB acceptance suite in all three engines.
- The fake-store quota-style test injects a `QuotaExceededError`; it verifies adapter error propagation and fail-closed reporting but is **not** a browser quota enforcement test. An attempted Chromium DevTools Protocol approach was removed: although `Storage.overrideQuotaForOrigin` changes the quota reported by `Storage.getUsageAndQuota`, Chromium's implementation inspected applies that override in its usage/quota reporting helper, while the actual `GetQuotaForStorageKey` calculation used for storage enforcement does not consult the DevTools override. Therefore it is not a valid way to force an IndexedDB write to exceed quota. References: [CDP method](https://chromedevtools.github.io/devtools-protocol/tot/Storage/#method-overrideQuotaForOrigin), [Chromium quota reporting path](https://chromium.googlesource.com/chromium/src/+/main/storage/browser/quota/quota_manager_impl.cc#250), and [Chromium actual per-origin quota calculation](https://chromium.googlesource.com/chromium/src/+/main/storage/browser/quota/quota_manager_impl.cc#1659). Chromium's own browser tests set quota through an internal test-only QuotaManager interface, not the public CDP command ([IndexedDB browser test](https://chromium.googlesource.com/chromium/src/+/main/content/browser/indexed_db/indexed_db_browsertest.cc)). A genuine browser-enforced quota test therefore requires a browser test harness or a purpose-built Chromium test build; it is not currently claimed by this Playwright prototype.
- A Playwright test added in commit `47b115f79cc68ed785645c8a1f2874dfe9131c80` closes a dedicated persistent Chromium context (and its browser process), relaunches Chromium with the exact same on-disk profile, and verifies IndexedDB records. It passed in 1.2 seconds. Earlier connection-close/page-reload coverage remains distinct from this process-restart test.
- Production data-shape mapping and integration with the application's Web Locks ownership protocol also remain unverified.
- The structured-clone abort test verifies transaction rollback, not browser quota behavior.

## Release state

- No changes to `web/app.js`, `web/index.html`, Service Worker or production storage behavior.
- No existing save keys are deleted, renamed or rewritten.
- No merge or production deployment.

## CI evidence

| Workflow | Run | Result |
|---|---:|---|
| Web Game Logic Tests | [47085889212](https://github.com/Silence0926/remix-2048/actions/runs/47085889212) | 271 tests passed |
| Browser Acceptance Tests | [47085889199](https://github.com/Silence0926/remix-2048/actions/runs/47085889199) | 61 passed, 0 failed (Chromium) |
| Cross-browser Compatibility | [47085889193](https://github.com/Silence0926/remix-2048/actions/runs/47085889193) | Chromium, Firefox, WebKit smoke jobs passed |

The cross-browser workflow is a smoke test matrix; it should not be interpreted as proof that all IndexedDB acceptance cases ran in every engine. The run IDs in the table validate code commit `47b115f79cc68ed785645c8a1f2874dfe9131c80`; the unsupported DevTools quota experiment has been removed, and the current branch's final regression run is tracked separately.
