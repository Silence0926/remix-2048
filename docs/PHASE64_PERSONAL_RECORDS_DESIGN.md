# Phase 64 — Personal Records & Fair Comparison Design

**Status:** Design specification complete; no runtime implementation in this phase.  
**Scope:** Personal best records, comparability, local progression migration and backward compatibility.

## 1. Problem statement

The current HUD displays one global personal best sourced from `remix2048_best`. That value can combine Classic, Timed, Steps and Daily rounds across 4×4, 5×5 and 6×6 boards. Those conditions are not equivalent.

Completed-round history stores mode and board size, but only the newest 20 rounds are retained. Therefore the application cannot reconstruct a complete lifetime best for every mode/size category from existing history.

The canonical progression envelope is currently version 2 and contains lifetime stats, up to 20 history rows, achievements and up to 500 completion IDs. The legacy `remix2048_best` mirror is still written for compatibility.

## 2. Product decisions

### 2.1 Preserve the global legacy record

- Keep `stats.bestScore` and `remix2048_best` as the all-time global best.
- Do not reinterpret or delete the existing number.
- Do not silently replace it with a per-mode value in storage.
- Keep the global record available in the Progress section, labelled **All-time best (all modes)**.

### 2.2 Add context-specific personal bests

Use independent best-score categories for:
- Classic 4×4, 5×5, 6×6
- Timed 4×4, 5×5, 6×6
- Steps 4×4, 5×5, 6×6

Daily is a fixed 4×4 deterministic challenge whose seed changes by local calendar date. A single all-time Daily score would compare different puzzles. Therefore Daily should use **one best score per local challenge date**, not one cross-date Daily leaderboard-style record.

The current HUD's BEST value should show the active context's best:
- Classic / Timed / Steps: current mode + current board size.
- Daily: today's local-date challenge best.
- If the category has no result yet, show 0 and a clear “No record yet” accessible description.

The Progress section should continue showing the global best separately, so the old record is not hidden.

### 2.3 Record definition

A personal best is the highest final round score in its category. Ties do not replace the existing record. When a new record is set, retain:
- `score`
- `at` (completion timestamp)
- `highestTile`
- `moves`
- `bestCombo`

For Daily also retain:
- `date` as the same local YYYYMMDD seed used by the challenge

No score normalization or cross-mode ranking is proposed. These are personal records under clearly labelled conditions, not a common competitive rating.

## 3. Proposed canonical data schema

Introduce a progression payload schema version 3 with a bounded `records` member. Keep existing `stats`, `history`, `achievements` and `completedRoundIds` fields unchanged.

Illustrative shape:

```json
{
  "stats": {
    "games": 0,
    "totalMoves": 0,
    "bestScore": 0,
    "bestTile": 0,
    "totalScore": 0,
    "bestCombo": 0,
    "totalMerges": 0
  },
  "history": [],
  "achievements": [],
  "completedRoundIds": [],
  "records": {
    "byModeSize": {
      "Classic:4": null,
      "Classic:5": null,
      "Classic:6": null,
      "Timed:4": null,
      "Timed:5": null,
      "Timed:6": null,
      "Steps:4": null,
      "Steps:5": null,
      "Steps:6": null
    },
    "dailyByDate": []
  }
}
```

Each non-null mode/size record uses the record fields defined above. `dailyByDate` stores records keyed by the local YYYYMMDD seed, with at most 30 dates retained (most recent dates, not simply the 30 highest scores). A date record is updated only when a higher score is achieved for that same seed.

The record map is deliberately finite and fixed. Daily retention is bounded to avoid unbounded localStorage growth. The existing 20-round history and 500-ID completion ledger limits remain unchanged.

## 4. Migration strategy and data truthfulness

### Existing v2 envelope

- Continue to parse and read valid version-2 progression envelopes.
- Normalize a v2 payload in memory to include an empty records object.
- Do not write the migrated payload merely because the application starts.
- On the next successfully journaled round completion, commit the normalized v3 payload through the existing recovery protocol.
- Before replacing a verified v2 primary, preserve and read back its exact bytes as the backup, following the existing backup-preservation rule.
- Extend envelope parsing to accept valid v2 and v3 envelopes; validate each version with its own schema and checksum rules.
- Keep the existing primary key and backup key unless implementation review finds a concrete reason to introduce separate keys. A single monotonic revision sequence must remain authoritative across versions.

### Existing legacy mirrors

- Keep `remix2048_best`, `remix2048_stats_v1`, `remix2048_history_v1` and `remix2048_achievements_v1` as compatibility mirrors.
- Continue writing `remix2048_best` from the global all-time best only.
- Never write a mode-specific record into the legacy global key.

### Historical backfill limitation

Do **not** seed the new mode/size records from the latest 20 history entries. That history is truncated and cannot prove the historical maximum for any category. Doing so could create a lower “personal best” that appears authoritative despite older rounds being absent.

New categories therefore begin at zero when the feature is introduced and accumulate from that point forward. The old all-time global record remains intact and is displayed separately. The UI/specification should disclose that category records are tracked from feature activation, not reconstructed lifetime records.

## 5. Completion transaction integration

The record update must be part of the same canonical progression payload as the lifetime stats and history. It must not be written to an independent localStorage key.

The existing completion protocol remains authoritative:

1. Write and verify the pending completion journal.
2. Read current canonical progression or safely normalized legacy data.
3. Apply lifetime stats, history, achievements and context-specific record updates idempotently.
4. Commit the complete v3 envelope, preserving/verifying the previous primary as backup.
5. Clear and verify both active-round saves.
6. Remove and verify the pending completion journal.

If any required step fails, retain the pending journal and recovery block behavior. A record must never appear committed separately from the round's lifetime progression.

## 6. UI specification

### In-game HUD

- BEST becomes context-aware and shows the current mode/board-size record.
- Add a concise context label such as `CLASSIC · 5×5` or `DAILY · 20261201`.
- The value is read from canonical progression; it must not be written independently by the HUD.
- When mode or board size changes, refresh the displayed record only after session ownership permits the state change.
- Daily always displays today's local-date record; if the date changes while the page remains open, the date context must be reconciled before showing a record.

### Progress section

- Retain **All-time best (all modes)** using the legacy-compatible global stat.
- Add a compact **Personal bests** group listing the nine mode/size categories.
- Show Daily's current-day best and optionally the latest retained daily dates, clearly labelled by date.
- Show the category context beside every value; never present these scores as directly comparable across categories.
- Provide empty states for categories without a record.

### Accessibility

- Use explicit text labels; do not rely on color or icons alone.
- Announce record updates through the existing polite live region only when a new personal best is set, avoiding repetitive announcements on every render.
- Ensure the mode/size context is available to screen readers along with the number.

## 7. Compatibility and failure cases to test during implementation

1. Fresh install creates a valid v3 progression payload after the first completed round.
2. Valid v2 primary migrates on a successful completion and preserves exact v2 bytes in backup.
3. Valid v2 backup is recoverable if primary is corrupt.
4. v2 and v3 primary/backup selection follows monotonic revision ordering.
5. Invalid v3 records are rejected without discarding a valid v2 backup.
6. Legacy-only storage migrates without losing global best, lifetime stats, achievements or recent history.
7. Legacy global best remains unchanged by a lower mode-specific record.
8. New global best updates both canonical `stats.bestScore` and the legacy `remix2048_best` mirror.
9. Category records update only when score is strictly higher; ties preserve the earlier record.
10. Classic/Timed/Steps records are isolated by mode and board size.
11. Daily records are isolated by local YYYYMMDD seed; replaying the same date updates only that date.
12. Daily retention remains bounded to the latest 30 dates.
13. Duplicate completion recovery does not increment stats or update records twice.
14. Storage write/readback failures keep the completion journal and do not partially publish records.
15. Observer tabs cannot update records.
16. Existing active-round snapshots and their checksum format remain readable.
17. Existing leaderboard/backend compatibility hooks remain untouched.

## 8. Explicit non-goals

- No online account or cloud personal-record system is introduced.
- No score normalization between modes or board sizes.
- No deletion or rewrite of backend/leaderboard compatibility files.
- No changes to scoring, spawn probability, combo, tool charges, task rewards or mode limits.
- No automatic backfill pretending the last 20 history rows are a complete lifetime record archive.
- No production merge or deployment authorization.

## 9. Phase 64 conclusion

**Approved design direction for implementation:**
1. Preserve the legacy global best exactly as an all-mode aggregate.
2. Add nine mode/size personal bests for Classic, Timed and Steps.
3. Add date-keyed Daily records, retaining the latest 30 dates.
4. Introduce a version-3 canonical progression payload with safe v2 compatibility and lazy migration on the next successful completion.
5. Keep records inside the existing checksummed, journaled, backup-protected progression transaction.

**Phase 64 is a specification phase only.** No runtime code, storage values, backend, leaderboard compatibility files, service worker cache or production files are changed here.

## 10. Verification boundary

This specification is based on source inspection of the current branch, including the v2 envelope parser/validator, legacy migration path, 20-entry history retention, completion journal, backup protocol, HUD and local history rendering. No migration code or automated migration tests have been implemented yet. Real-browser storage behavior remains unverified.
