# Phase 86 — Fail-Closed Export When Legacy Progress Reads Are Denied

**Status:** Runtime guard and regression coverage committed; CI verification pending  
**Branch:** `redesign/visual-foundation`  
**Runtime commit:** `b78769114a57a1451d10463e6353a81771043444`  
**Test commit:** `eea4fdd31710779d39965c629e9cc2be0d9a29f7`

## Finding

Phase 85 prevented an export from silently replacing damaged canonical progress with an empty fallback. A further audit found that the legacy-only path still conflated two states: genuinely absent legacy records and denied reads while collecting legacy records.

`buildLegacyProgressPayload()` returns `null` when one of its storage reads fails. The exporter previously treated that null result as an empty legacy profile, which could create a syntactically valid but incomplete backup.

## Runtime change

The exporter now checks the storage-read status immediately after attempting to build the legacy payload. If any legacy key read was denied, export stops with an explicit error rather than substituting an empty payload.

The empty profile fallback remains available when legacy reads succeed and no legacy data exists. No import behavior, storage schema, progression revision, active-round data, cloud service, leaderboard, or production deployment was changed.

## Regression coverage

Added a regression test that injects a denied read independently for each legacy key:

- `remix2048_best`
- `remix2048_stats_v1`
- `remix2048_history_v1`
- `remix2048_achievements_v1`

Each case verifies export fails closed and the underlying stored value remains unchanged.

## CI

Results will be appended after the workflows for the exact current PR head complete. Do not infer success from earlier commits.

## Limitations

- Tests use deterministic storage doubles; they do not simulate physical browser profile corruption, OS-level storage loss, process termination, or device failure.
- Legacy-only export is still supported when reads succeed.
- Backup checksums detect accidental corruption; they are not cryptographic authenticity proofs.
- PR #1 remains draft and unmerged. Production remains unchanged.
