# Phase 87 — Save Import Revision Exhaustion Boundary

**Status:** Regression test committed; CI pending  
**Branch:** `redesign/visual-foundation`  
**Test commit:** `c57bcf2f8ae22284628c421ea0785718aced0c40`

## Finding

Save import assigns the incoming progression a new local revision greater than the currently selected local revision. This preserves monotonic local revision ordering and prevents an imported older backup from being treated as newer than the existing local state.

The implementation already rejects an import when incrementing the current revision would exceed JavaScript's safe-integer range. The existing suite did not explicitly prove that the rejection leaves all canonical save slots untouched.

## Regression test

Added a boundary test with a valid current version-3 progression envelope at `Number.MAX_SAFE_INTEGER`. It attempts to import a separately valid backup and verifies:

- Import returns `false`.
- The user-facing status identifies revision exhaustion.
- Active-round primary and backup bytes remain unchanged.
- Progression primary and backup bytes remain unchanged.

This is a test-only change; no runtime behavior was modified.

## CI

CI results for the exact final documentation head will be recorded after workflows complete. Earlier successful runs do not substitute for this head's results.

## Scope and limitations

- The test uses deterministic in-memory storage doubles.
- It does not simulate browser profile corruption, process termination, physical storage failure, or real quota pressure.
- Revision exhaustion is an exceptional boundary; the safe behavior is to stop import rather than wrap, reset, or reuse a revision.
- PR #1 remains draft and unmerged. Production remains unchanged.
