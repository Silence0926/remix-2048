# Phase 91 — Initial Canonical Backup Seeding

## Finding

The canonical progression writer already preserves a verified Primary envelope to Backup before replacing an existing Primary. The first canonical commit is a special case: there is no previous canonical envelope to preserve, so the original implementation wrote only the new Primary and then attempted legacy compatibility mirrors.

If the first Primary later became corrupt and one or more legacy mirror writes had failed, recovery could fall back to stale legacy values. The first successful migration commit could therefore have less redundancy than subsequent commits.

## Runtime change

When `commitUnifiedProgress()` commits the first canonical envelope (no valid prior Primary or Backup was selected):

1. Write the new canonical envelope to Primary. This remains the commit point.
2. Best-effort write the same serialized envelope to Backup.
3. Read Backup back and verify the exact serialized bytes when the write reports success.
4. Continue writing legacy compatibility mirrors best-effort.

A failed Backup seed or failed Backup read-back does not undo or invalidate a successful Primary commit. This preserves the established single-key commit semantics while adding an initial recovery copy when browser storage permits it.

Later commits retain the existing ordering: preserve the verified previous Primary to Backup before replacing Primary. When the selected source is already Backup, it remains intact while Primary is advanced.

## Regression coverage

- A first canonical commit seeds a matching Backup envelope.
- Corrupting Primary after a successful seed causes the reader to recover the committed data from Backup.
- If Backup seeding and legacy mirror writes are denied, a successful Primary commit remains authoritative and usable.
- Existing progression revision, import, rollback, storage-failure, and legacy migration tests remain in the suite.

## PWA cache

The app-shell cache namespace advances from `remix2048-web-v45` to `remix2048-web-v46` so clients receive the updated `app.js`. The isolated PWA update fixture advances from v45→v46 to v46→v47 to avoid overlapping the production cache version.

## Limitations

Backup seeding is best-effort. Browser quota, storage revocation, or a process interruption between Primary and Backup writes can still prevent the second copy from being established. This does not provide transactional localStorage or protection against complete origin-data eviction. Manual portable save export remains the independent user-controlled backup path.

No backend, leaderboard, account, cloud-sync, or production deployment behavior is changed. PR remains unmerged pending user approval.
