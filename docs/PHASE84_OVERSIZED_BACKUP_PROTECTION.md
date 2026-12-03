# Phase 84 — Oversized Portable Backup Protection

**Status:** Implemented; Node.js and Chromium acceptance passed; Firefox and WebKit compatibility jobs pending at documentation time  
**Branch:** `redesign/visual-foundation`  
**Implementation/test commit:** `1db92b330c7724e91cb3f151b140cf1b5d5b8997`

## Objective

Verify that a portable save file exceeding the import size limit is rejected before JSON parsing and cannot alter the user's existing canonical saves.

## Runtime behavior

The importer enforces a 2 MiB limit before reading or parsing the selected file:

```js
if (file.size > 2 * 1024 * 1024) {
  throw new Error("This backup file is larger than the 2 MB safety limit.");
}
```

The size guard was already present before this phase. Phase 84 adds browser-level regression coverage; it does not change runtime behavior or the save format.

## Browser acceptance test

Added:

- `a portable backup larger than 2 MB is rejected before parsing and leaves saves untouched`

The Playwright test opens the application in a loopback browser fixture, captures the four canonical storage slots, uploads a file of 2 MiB + 1 byte, and verifies:

1. The user-visible status reports the 2 MB safety limit.
2. The file input is cleared after handling.
3. All four canonical slots retain their exact pre-import values.

Canonical slots checked:

- `remix2048_active_session_v1`
- `remix2048_active_session_backup_v1`
- `remix2048_progress_v2`
- `remix2048_progress_v2_backup`

## CI evidence

On implementation/test commit `1db92b330c7724e91cb3f151b140cf1b5d5b8997`:

- Node.js regression workflow: **passed** — [run 46840155646](https://github.com/Silence0926/remix-2048/actions/runs/46840155646)
- Chromium browser acceptance: **passed** — [run 46840155634](https://github.com/Silence0926/remix-2048/actions/runs/46840155634)
- Cross-browser smoke workflow: [run 46840155662](https://github.com/Silence0926/remix-2048/actions/runs/46840155662)
  - Chromium: **passed**
  - Firefox: **pending** at documentation time; dependency installation still running
  - WebKit: **pending** at documentation time; dependency installation still running

Do not interpret pending browser jobs as passed. Update this section if the workflow completes.

## Scope and limitations

- The test verifies the exact boundary condition of 2 MiB + 1 byte in a deterministic Playwright fixture.
- It does not claim to measure browser memory pressure, device-specific file picker behavior, or storage quota exhaustion.
- The size cap protects the import path from unexpectedly large files; it is not a cryptographic security boundary.
- Existing checksum validation, schema validation, confirmation, owner-tab checks, canonical read-back verification, and best-effort rollback remain unchanged.
- No account, cloud-save, leaderboard, backend, or production deployment behavior was added or changed.
- PR #1 remains draft and unmerged; production remains unchanged.
