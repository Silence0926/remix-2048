# Phase 78 — Browser Storage Pressure Resilience

**Status:** Initial browser-level quota-failure scenario added; CI validation pending.

## Objective

Verify that an actual browser \`QuotaExceededError\` during active-session backup does not overwrite the last verified game save, crash the current round, or prevent later recovery.

## Scenario added

Added \`web/tests/browser/application-pwa-update-acceptance.spec.cjs\` test:

\`a browser storage quota failure preserves the last verified round and recovers when writes resume\`

The test uses a test-only Storage API wrapper to throw a real \`DOMException\` with name \`QuotaExceededError\` for writes to the active-session backup key after one valid round snapshot has already been saved.

It verifies:

1. The game creates a valid active round and saves a verified snapshot.
2. The next move encounters the simulated quota failure while preserving the existing primary save.
3. The game remains interactive and advances in memory.
4. The UI warns that the previous save could not be backed up.
5. Reload restores the last verified board and move count, paused for explicit resume.
6. After storage writes are re-enabled, gameplay resumes and the next active-session save succeeds.

This is a browser-level API failure simulation, not a claim that the test exhausts the physical disk quota. Existing Node tests continue to cover wrapper exceptions, quota errors, blocked reads/removals, and best-effort Cache Storage failures.

## Safety boundary

- No storage schema or progression envelope was changed.
- No primary save is overwritten when its backup cannot be preserved and verified.
- The test uses an ephemeral loopback server and isolated browser context.
- PR #1 remains Draft; production is unchanged.

## Validation

- Test commit: \`08bb5a29c28a1eca1bf12a3be401f86a9e72b93b\`.
- CI validation: pending.

### First browser run: animation timing correction

The first Chromium run reached the quota-failure scenario but did not register the second move because the test attempted input while the first move's animation lock was still active. The failure was in test sequencing, not storage handling. The test now waits for the first move animation window to finish before enabling the simulated quota failure and issuing the next move.

- Timing correction commit: `f463708a00418da7453125a4632e9ee9dcbff346`.
- CI validation: pending.

## Validation result

- Chromium browser acceptance: **26 passed, 0 failed** — https://github.com/Silence0926/remix-2048/actions/runs/46814238479
- Node.js regression suite: **236 passed, 0 failed** — https://github.com/Silence0926/remix-2048/actions/runs/46814238519
- Validated commit: `3e99597429e45a271f9b53d579f5c6070b0b7663`

The browser test confirms the last verified primary session remains byte-for-byte intact when the backup write throws `QuotaExceededError`, the active game can continue in memory, reload recovers the prior saved board, and normal saving resumes after the injected failure is removed.

### User-visible warning priority correction

A later full-suite run exposed a real presentation issue: a successful merge's transient score toast could overwrite the storage-recovery warning emitted during `renderAll()`. The game and primary-save protection were correct, but the user-facing warning was not reliably visible.

Updated `applyMoveResults()` to show score feedback before rendering/persisting the new state. If active-session persistence then fails, the recovery warning is the final visible toast for that move.

- Runtime fix commit: `cb454765fdb01b72e839d363fa7318bb4231e062`.
- The browser quota test retains its assertion that the backup failure warning is visible.
- CI validation: pending.

### Final warning-visibility validation

After moving score feedback before the render/persist pass, the storage warning is no longer overwritten by the score toast.

- Chromium browser acceptance: **26 passed, 0 failed** — https://github.com/Silence0926/remix-2048/actions/runs/46815232510
- Node.js regression suite: **236 passed, 0 failed** — https://github.com/Silence0926/remix-2048/actions/runs/46815250910
- Validated source commit: `cb454765fdb01b72e839d363fa7318bb4231e062`.

The browser quota test now verifies both data preservation and visibility of the user-facing warning.
