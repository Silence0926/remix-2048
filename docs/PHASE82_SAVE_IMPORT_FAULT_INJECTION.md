# Phase 82 — Save Import Fault-Injection and Rollback Integrity

**Status:** Automated validation passed on the redesign branch. No production runtime behavior was changed in this phase; this phase adds targeted regression coverage and records the failure boundaries.

## Objective

Exercise the local save restore path under storage failures rather than validating only successful imports. The import path replaces four canonical localStorage slots:

1. `remix2048_active_session_v1`
2. `remix2048_active_session_backup_v1`
3. `remix2048_progress_v2`
4. `remix2048_progress_v2_backup`

Before writing, the implementation reads and retains the previous values. It then writes/removes each replacement, reads it back, and attempts to restore the previous values if any operation fails.

## Added fault-injection coverage

### 1. One-shot failure at each canonical slot

The test iterates through all four canonical keys and injects a one-shot storage operation failure at the selected key. It verifies that:

- the import reports failure;
- the injected failure was actually triggered;
- the original key count is preserved; and
- every original key/value pair is restored.

The test uses a one-shot failure so the rollback operations can succeed after the injected write/removal failure. It does not simulate permanent storage unavailability during rollback.

### 2. Pre-import read failure

A storage read is made to throw while the importer is snapshotting the existing canonical slots. The importer must fail closed before attempting replacement, and the existing values must remain unchanged.

### 3. Local progression revision monotonicity

An incoming backup carrying revision 3 is imported over a local revision 17. The resulting local revision must be 18, rather than reusing the older revision embedded in the backup.

### 4. Existing coverage retained

The suite also retains checks for package checksum validation, incompatible schema rejection, canonical primary/backup consistency, invalid package non-mutation, pending completion journal protection, and successful restore behavior.

## Implementation boundary and residual risks

- The importer snapshots the four canonical values before mutation, verifies each replacement, and attempts rollback on failure.
- Browser localStorage does not provide a multi-key transaction. Rollback is best-effort, not an atomicity guarantee.
- This phase's one-shot failure tests demonstrate recovery when a transient operation fails and subsequent storage operations succeed.
- A persistent quota/security/device failure can also prevent rollback. The UI correctly reports that the app attempted restoration; it must not claim guaranteed recovery.
- Legacy compatibility mirrors are written after the four canonical slots commit. They are non-canonical compatibility copies and do not participate in the four-slot rollback transaction. Canonical unified progression remains the source of truth.
- The tests use a deterministic storage mock. They do not reproduce physical disk failure, browser process termination, or real device quota pressure.
- No account, cloud-save, server, leaderboard, or remote storage behavior was added.

## Validation

All three required GitHub Actions workflows completed successfully on commit `82ada600e6dd9fae444e1acdbca029cdb7439823`:

- Node.js game logic tests: [run 46826061899](https://github.com/Silence0926/remix-2048/actions/runs/46826061899) — passed (244 tests).
- Chromium browser acceptance: [run 46826061908](https://github.com/Silence0926/remix-2048/actions/runs/46826061908) — passed (33 tests).
- Cross-browser compatibility: [run 46826061926](https://github.com/Silence0926/remix-2048/actions/runs/46826061926) — Chromium, Firefox, and WebKit all passed.

Superseded workflow attempts `46826053610`, `46826053615`, and `46826053654` were cancelled by branch workflow concurrency after a newer test commit. They are not counted as failures or as final validation.

These are automated CI results. They are not physical-device storage-failure tests or manual mobile QA.

## Release boundary

- PR #1 remains open and in draft.
- No merge, release, or production deployment was performed.
- Production root and existing leaderboard/backend files remain untouched.
