# Phase 90 — Legacy Progression Migration Lifecycle

## Status

Phase 90 adds deterministic regression coverage for the existing legacy-to-canonical progression migration lifecycle. It does not change runtime behavior.

## Existing migration model

The game uses lazy migration rather than rewriting a legacy profile on page load:

1. If no valid canonical progression envelope exists, local statistics, history, achievements, and the legacy best-score key remain readable through the legacy readers.
2. The first successfully committed round completion builds a normalized payload from the legacy keys and incorporates that completion.
3. Because the completion payload includes personal records, the canonical envelope is Version 3, initially at revision 1.
4. The canonical primary key is the commit point. Legacy keys remain as compatibility mirrors; they are not deleted.
5. The pending-completion journal remains authoritative until the progression commit, active-round cleanup, and journal removal have been verified.

The canonical keys are `remix2048_progress_v2` and `remix2048_progress_v2_backup`. Legacy compatibility keys are `remix2048_best`, `remix2048_stats_v1`, `remix2048_history_v1`, and `remix2048_achievements_v1`.

## Concurrency model

Web Locks is the exclusive session-ownership authority. Only the owner can mutate session/progression state. Observer tabs are read-only. BroadcastChannel is informational and does not grant ownership.

The new observer regression test verifies the mutation guard runs before any legacy or canonical storage read/write, so an observer cannot independently initiate migration. This is a deterministic engine-level guard test; it is not a substitute for a real multi-tab browser scheduling test.

## Interruption and retry model

The pending completion journal is written before progression is finalized. If canonical migration fails or later cleanup fails, the current page enters a recovery-blocked state and asks the player to reload after storage becomes available. The pending journal remains available. A fresh page instance retries recovery. If canonical commit succeeded before the interruption, the completed-round ID ledger makes retry idempotent: the already committed completion is recognized and is not counted again.

The new tests cover:
- Legacy-only profile remains readable without eager canonical rewrite.
- First completed round migrates legacy stats/history/achievements into a Version 3 canonical envelope.
- Observer tabs cannot read or write storage to initiate migration.
- Canonical write failure preserves legacy data and leaves the pending completion retryable.
- Journal cleanup failure after successful migration can be retried without duplicating the completed round.

## Validation boundaries

These tests use deterministic in-memory storage and injected failures. They do not prove behavior under physical device power loss, browser process termination at every instruction boundary, real quota exhaustion, storage eviction, or real-world multi-tab scheduling. Existing browser acceptance and cross-browser suites provide separate coverage for the broader PWA/session lifecycle.

No legacy key is deleted. No backend, leaderboard, account, cloud-sync, or production deployment behavior is changed.

## Outcome

Phase 90 is test-only unless CI or later review reveals a runtime defect. Runtime changes should be made only when a reproducible correctness gap is demonstrated.
