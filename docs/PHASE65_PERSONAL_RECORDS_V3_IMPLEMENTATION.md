# Phase 65 — Personal Records v3 Persistence & Safe Migration

**Status:** Implemented and verified by automated regression tests.  
**Scope:** Canonical progression schema, version-aware parsing, migration, personal-record aggregation and storage recovery. HUD presentation is deferred to Phase 66.

## 1. Implementation delivered

- Added canonical personal-record data to progression envelope version 3.
- Kept the existing primary and backup storage keys to preserve the established storage protocol.
- The parser now accepts valid v2 and v3 envelopes, validates each against its own schema and checksum, and continues selecting the highest verified revision.
- A valid v2 envelope is read without an eager write. The next successfully journaled round completion normalizes it, adds records, and commits v3.
- Before replacing a verified v2 primary, the existing commit path preserves and reads back its exact serialized bytes as the backup.
- Legacy-only storage migration now initializes an empty records structure while preserving the old global best, lifetime statistics, recent history and achievements.
- The old `remix2048_best` key remains the all-mode aggregate and is never populated with a category-only record.

## 2. Record schema

The v3 payload adds:

- `records.byModeSize`: exactly nine fixed categories — Classic, Timed and Steps × 4×4, 5×5 and 6×6.
- `records.dailyByDate`: date-keyed Daily records using the local YYYYMMDD seed, bounded to the latest 30 dates.

Each record stores score, completion timestamp, highest tile, move count and best combo. Daily entries also store their date seed.

Only a strictly higher score replaces an existing record. Ties preserve the original timestamp and supporting metrics. Daily replay updates only the matching seed date; a different date is a separate puzzle record.

## 3. Completion and recovery integration

Personal records are updated inside the same canonical payload as lifetime stats, history, achievements and completion IDs. No separate localStorage commit was introduced.

The existing protocol remains unchanged:
1. Persist pending completion journal.
2. Update the progression payload.
3. Preserve/verify backup and commit the canonical envelope.
4. Clear and verify both active-session saves.
5. Remove and verify the pending journal.

Duplicate completion IDs remain idempotent. Invalid v3 data can fall back to a valid v2 backup. Legacy Daily completion journals without a seed remain readable; because their original puzzle date cannot always be proven, they are not assigned a potentially incorrect Daily date record.

## 4. Service Worker

Because `web/app.js` changed, the app-shell cache was bumped from `remix2048-web-v38` to `remix2048-web-v39`. Lifecycle tests now verify v39 activation and stale v38 cleanup.

## 5. Automated verification

Added regression coverage for:
- Exactly nine fixed mode/size categories.
- Mode and board-size isolation.
- Strictly-higher update behavior and tie preservation.
- Daily date isolation and 30-date retention.
- Impossible calendar dates, duplicate Daily dates and invalid record metrics.
- Valid v2 envelope readability.
- v2-to-v3 commit with exact old-primary backup preservation and monotonic revision increment.
- New Daily completion journal preserving the exact local date seed.
- Atomic/idempotent completion update of lifetime stats and personal records.
- Invalid v3 primary fallback to a valid v2 backup.

GitHub Actions: [Phase 65 regression run](https://github.com/Silence0926/remix-2048/actions/runs/46658111937)  
Result: **220 passed, 0 failed, 0 skipped**.  
Exact tested head: `477232a6ff20cc7cc927a557a708600c362222e0`.

## 6. Deferred to Phase 66

- Make the in-game BEST HUD context-aware.
- Add mode/size personal-best cards to the Progress section.
- Display the global all-mode best separately.
- Display Daily's current-date best and clear context labels.
- Add accessible announcements for newly achieved category records.

This phase deliberately implements persistence first. Category records are stored and tested but are not yet presented in the UI.

## 7. Verification boundaries

- Automated tests use a deterministic Node.js VM harness; they validate application logic, not actual browser localStorage quota behavior.
- No real-browser gameplay, screen-reader, multi-device or physical-device acceptance is claimed.
- No backend or legacy leaderboard compatibility file was changed.
- PR #1 remains open, draft and unmerged; production root remains unchanged.
