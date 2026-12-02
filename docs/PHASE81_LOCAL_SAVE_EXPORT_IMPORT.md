# Phase 81 — Local Save Export and Import

**Status:** Implementation committed; automated validation in progress.

## Objective

Provide a portable, user-controlled backup that can survive browser-origin storage eviction without introducing accounts, cloud synchronization, or remote dependencies.

## Player workflow

- **Export save** downloads a JSON backup containing the validated current round (when one exists) and canonical personal progression.
- **Choose backup to import** accepts a JSON file up to 2 MB.
- The app validates format marker, schema version, export timestamp, active-round schema, progression envelope schema, both integrity checksums, and compatibility before showing a confirmation prompt.
- Confirmation clearly states that the current local round and personal progress will be replaced.
- A successful restore writes both primary and backup copies for the active round and unified progression, verifies each write, updates legacy compatibility mirrors, then reloads so the existing recovery path restores the imported round paused.
- A rejected, corrupt, unsupported, oversized, or unconfirmed file does not intentionally modify current saves.

## Backup format v1

The top-level package contains:

- `format`: `remix2048-save-backup`
- `schemaVersion`: `1`
- `exportedAt`: ISO-8601 timestamp
- `activeSession`: validated active-session v1 object or `null`
- `progression`: validated canonical unified-progress envelope (v2 or v3)
- `checksum`: FNV-1a integrity checksum over the complete package excluding this checksum field

The inner active-session and progression checksums remain intact. Export selects the newest valid active-session copy and the canonical valid progression envelope; when no unified progression envelope exists, it migrates the validated legacy view into a v3 package without modifying local storage.

## Restore safeguards

- Requires this tab to own the active game through the existing Web Locks ownership mechanism.
- Refuses import while a pending round-completion journal exists.
- Validates the entire package before confirmation or storage writes.
- Preserves pre-import primary/backup bytes in memory and attempts rollback if a write or read-back verification fails.
- Writes the same imported canonical envelope to both progression slots so an older local backup cannot win revision selection after restore.
- Writes the imported active round to both active-session slots; a null round clears both.
- The imported progression is assigned a new local revision greater than the current local revision.
- Legacy statistics/history/achievement/best-score keys are updated as compatibility mirrors only; the unified envelope remains canonical.
- The existing startup recovery flow restores an imported active round paused and applies Timed-mode elapsed-time rules.

## Limitations

- The checksum detects accidental corruption; it is not a cryptographic signature and does not prove who created the file.
- A user-selected backup is a full replacement, not a merge.
- Browser storage APIs cannot provide a true multi-key transaction. The implementation verifies writes and attempts rollback, but a browser crash or device failure during the operation can still interrupt recovery.
- Importing an old Timed-mode round does not reset its deadline; elapsed time since the original save remains accounted for.
- Cloud/leaderboard server data and player identity settings are not included. The backup is for local round state and personal progression.
- No production deployment or PR merge is part of this phase.

## Validation

Automated coverage added for package creation, checksum/version rejection, safe canonical replacement, invalid-import preservation, pending-completion refusal, browser download, confirmed restore/reload, and corrupt-file rejection. CI results will be recorded after the current branch checks complete.
