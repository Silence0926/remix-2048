# Phase 67 — v3 Persistence Stress & Recovery Audit

**Status:** Implemented; final automated regression run passed.  
**Scope:** Canonical progression v3 migration, primary/backup recovery, revision ordering, checksum validation, Daily retention, duplicate completion safety and legacy best-score preservation.

## 1. v2 → v3 migration under write failure

- Added fault-injection coverage for a denied backup-preservation write. Migration fails closed and leaves the verified v2 primary byte-for-byte unchanged.
- Added coverage for a successful v2 backup preservation followed by a denied v3 primary write. Both copies remain valid v2 envelopes, so the next retry can safely continue.
- No migration path treats a failed backup write as permission to overwrite the only verified primary.

## 2. v3 corruption, backup selection and revision continuity

- Added a v3-primary corruption scenario with a valid v3 backup. Recovery selects the backup and the next successful commit continues from its monotonic revision rather than resetting.
- Added conflicting valid primary/backup revisions: the higher revision is selected.
- Added checksum-mismatch fallback coverage: a checksum-invalid copy is ignored when the other copy is valid.
- Existing v2-backup fallback compatibility remains covered by Phase 65 tests.

## 3. Daily date transition and retention boundary

- Added a 31-date sequence spanning 2026-12-02 through 2027-01-01.
- Verified that exactly the newest 30 valid Daily dates remain, ordered newest-first, and that the year rollover does not disturb date comparison.
- Existing validation still rejects impossible dates and duplicate Daily date entries.

## 4. Legacy all-mode best preservation — defect found and fixed

- The audit found a compatibility edge case: if a valid canonical v2 envelope existed while the legacy `remix2048_best` mirror held a higher value, the next v3 completion could rewrite the mirror from the lower canonical statistic.
- `recordLocalProgress()` now reads and validates the legacy best before committing a completion against an existing canonical envelope, and carries the maximum of the canonical and legacy values into the v3 payload.
- If that legacy key cannot be read, the completion remains retryable and the canonical envelope is not changed.
- Category-specific personal records continue to use the actual mode/size score; preserving the global aggregate does not contaminate category records.

## 5. Duplicate completion and bounded idempotency

- Existing completion-ID journaling and duplicate-replay protections were re-reviewed; the completion ID is committed in the same canonical payload as statistics, history, achievements and personal records.
- The idempotency ledger remains intentionally bounded to the newest 500 completion IDs. Replay after an ID has been evicted is outside the documented guarantee; no broader guarantee is claimed.
- Existing restart-equivalent recovery tests continue to verify that a retained journal can be retried without double-counting a committed completion.

## 6. Cache and compatibility

- Because `web/app.js` changed, Service Worker app-shell cache advanced from `remix2048-web-v40` to `remix2048-web-v41`.
- Updated Service Worker lifecycle fixtures to expect v41 and to remove the previous v40 cache during activation.
- Backend and legacy leaderboard compatibility files were not changed or deleted.

## 7. Regression coverage and CI

Added seven Phase 67 tests covering:
1. Denied v2 backup-preservation write.
2. Denied v3 primary write after successful v2 backup preservation.
3. Corrupt v3 primary recovery from a valid v3 backup and revision continuation.
4. Newest-valid-revision selection and checksum-invalid copy rejection.
5. Daily retention across year rollover.
6. Preservation of a higher legacy all-mode best during canonical v2 → v3 migration.
7. Fail-closed behavior when the legacy best-score read is denied.

Final GitHub Actions run on exact head `012a490c2d6913d647b3048fb44af23f7dfe5a7b`:
- **230 passed, 0 failed**.
- JavaScript syntax checks passed.
- Push run: [46664247007](https://github.com/Silence0926/remix-2048/actions/runs/46664247007).
- Pull request run: [46664262577](https://github.com/Silence0926/remix-2048/actions/runs/46664262577).

## 8. Verification boundaries

- These results come from Node.js VM tests, fake storage and deterministic fault injection. They do not certify real browser localStorage quota behavior, physical process termination, browser eviction, or real-device recovery.
- No real interactive browser, screen-reader, audio-playback or physical-device acceptance is claimed.
- Preview deployment refresh is tracked separately from CI. PR #1 remains draft and unmerged; production root remains unchanged.
