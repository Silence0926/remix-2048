# Phase 52 — Storage Quota, Retention & Data Lifecycle Audit

**Branch:** `redesign/visual-foundation`  
**Scope:** local progression growth, completion idempotency, active-round recovery data, migration compatibility and storage-pressure behavior.

## Executive findings

- Progression data has explicit structural limits: at most 20 history entries, 500 completion IDs, 128 JavaScript string code units per completion ID, and only the finite set of known achievement IDs.
- The maximum-shape version-2 progression envelope is covered by a deterministic size test. With the current schema and maximum retained counts, its JSON representation must remain below 80,000 UTF-16 code units. Since localStorage stores strings in browser-managed storage, this is a useful application-level bound, not a promise about browser quota accounting.
- The canonical progression primary and its last-known-good backup can each contain a full envelope. A conservative upper bound for those two serialized strings is therefore below approximately 320,000 bytes when counted as two bytes per UTF-16 code unit, excluding key metadata, legacy mirrors, active-round saves, pending journal and browser implementation overhead.
- No universal localStorage quota is assumed. The application does not currently call `navigator.storage.estimate()`; even an estimate would be advisory and would not guarantee the next write.
- On write failure, canonical progression commit fails closed. A pending completion journal is retained for retry, and startup blocks restoration/new-round mutation until completion commit, both active-save removals and journal removal are verified.

## Retention and lifecycle inventory

| Data | Current lifecycle | Pruning policy / risk |
|---|---|---|
| Completed-round history | Newest 20 records retained; UI shows newest 8 | Older history is intentionally pruned. Lifetime aggregate statistics remain. |
| Completion-ID ledger | Newest 500 unique IDs retained; each ID is limited to 128 code units | Oldest IDs are pruned. A replay older than this bounded ledger cannot be deduplicated by the ledger alone. |
| Achievements | Unique IDs from the finite achievement definition set | No unbounded growth; do not prune unlocked achievements without changing product semantics. |
| Lifetime statistics | Fixed set of non-negative safe-integer counters | Not safely prunable without losing lifetime totals. |
| Progression primary | Current canonical v2 envelope | Critical. Replace only after preserving/verifying the previous primary as backup. |
| Progression backup | Last-known-good canonical envelope | Critical for recovery; not a disposable cache. |
| Pending completion journal | At most one pending round completion in the normal protocol | Critical until progression commit, both active-save removals and journal absence are verified. Never quota-prune it. |
| Active-round primary and backup | Current in-progress round plus previous verified copy | Critical while a round is active or terminal recovery is incomplete. Remove only through verified lifecycle paths. |
| Legacy progression mirrors | Older stats/history/achievement/best keys | Kept for compatibility/migration. They are not authoritative once a valid canonical v2 envelope exists; do not delete automatically in this phase. |
| Preferences | Theme, mute and player preferences | Small fixed-key values; no growing collection identified in the audited paths. |

## The 500-ID boundary and recovery safety

The ledger is deliberately bounded. The existing stress test demonstrates that a synthetic direct call replaying an ID after it has been evicted can be counted again. This is a real property of a bounded idempotency ledger and must not be described as unlimited deduplication.

However, the normal terminal-recovery protocol has a stronger sequencing constraint:

1. A round completion is written to the single pending journal.
2. Startup/continuation must commit or recognize that completion.
3. Both active-round save slots must be removed and verified absent.
4. The pending journal must be removed and verified absent.
5. Only then can normal startup restore/create a writable round.

If any step fails, recovery is blocked and the old round cannot be resumed or replaced with a new writable round. Therefore, a pending journal cannot normally remain outstanding while 500 later rounds are completed. The 500-ID window is an additional replay buffer, not a 500-round recovery window.

The synthetic evicted-ID replay test remains valuable as an explicit boundary test. It must be interpreted as testing direct/stale invocation outside the normal journal lifecycle, not as evidence that ordinary recovery can progress past an uncleared journal.

## Storage-pressure behavior

- Canonical progression writes are synchronous and return failure when `localStorage.setItem` throws (including quota/security failures).
- Before replacing a verified primary, the implementation writes and reads back the backup. If preservation fails, it does not overwrite the primary.
- A failed canonical write leaves the pending journal available for retry; the game reports that progress could not be saved.
- Active-round save failures are contained and surfaced through the existing warning path; these saves are best-effort snapshots, not a transactional database.
- Legacy mirrors are best-effort and are not the canonical commit point.
- No automatic cleanup of critical records is introduced. Automatically deleting backups or pending journals to make room could turn a recoverable quota failure into permanent progress loss.

## Phase 52 automated coverage

1. Construct the maximum valid retained payload: 20 history records, 500 unique IDs at the 128-code-unit limit, and maximum safe-integer counters.
2. Verify the resulting v2 envelope stays below 80,000 UTF-16 code units and round-trips through the existing checksum/schema parser.
3. Verify payloads exceeding the history count, ID count or per-ID length limits are rejected.

Existing tests continue to cover 35/501-round retention behavior, duplicate detection, backup preservation, storage read/write/removal faults, journal retry and observer isolation.

## Limitations and manual acceptance still required

- The 80,000-code-unit threshold is an application-schema bound, not a browser quota guarantee.
- No browser-specific storage estimate or quota reservation is available from this implementation.
- Actual quota exhaustion, private-mode restrictions, storage eviction, profile/site-data clearing and process termination must still be tested in real browsers.
- localStorage is origin-scoped and user/browser controlled; clearing site data or losing a browser profile can remove both primary and backup.
- The app does not provide cloud backup or cross-device progression synchronization.
- This phase makes no claim of real-browser or physical-device quota acceptance.

**Status:** structural retention limits documented and maximum-envelope regression coverage added. No application runtime code changed; the Service Worker cache remains `remix2048-web-v30`. PR #1 remains draft and unmerged. Production remains untouched.
