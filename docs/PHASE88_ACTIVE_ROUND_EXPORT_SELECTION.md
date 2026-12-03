# Phase 88 — Active-Round Export Selection Integrity

**Status:** Regression coverage committed; CI pending  
**Branch:** `redesign/visual-foundation`  
**Test commit:** `e1c692cb4dc29b21fe1127555f40bb1c03229d8e`

## Review finding

The portable-save exporter reads both active-round slots and selects a validated primary copy, falling back to the validated backup when the primary is corrupt. If both non-empty copies are invalid, export must stop rather than silently package a profile with no unfinished round.

The implementation already follows this fail-closed selection policy. The gap was test coverage: existing tests covered active-round recovery and progression export integrity, but did not directly prove that portable export preserves the valid active round across these primary/backup states.

## Regression coverage

Added three tests:

1. When both copies are valid, export selects the primary active-round snapshot.
2. When the primary is corrupt and the backup is valid, export includes the backup snapshot and produces a valid package.
3. When both non-empty copies are invalid, export throws instead of omitting the unfinished round.

No runtime behavior or save schema changed.

## Validation

CI results for the exact test/documentation head will be recorded after workflows complete.

## Scope and limitations

- Tests use deterministic in-memory storage doubles.
- They do not simulate physical browser storage loss, process termination, quota pressure, or a real device.
- The primary slot remains authoritative when both copies are valid; the backup is a last-known-good fallback, not a timestamp-based competing writer.
- PR #1 remains draft and unmerged. Production remains unchanged.
