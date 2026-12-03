# Phase 89 — Version 2 Portable Backup Import and Upgrade

**Status:** Regression test committed; CI pending  
**Branch:** `redesign/visual-foundation`  
**Test commit:** `06808a1911c60c1886665073b095eeaa27d8ec56`

## Objective

Verify that a portable save exported by the Version 2 progression format remains importable after Version 3 introduced personal-record data.

## Regression scenario

The test builds a valid Version 2 portable backup from a valid current payload, removes the Version 3-only `records` field, recalculates the inner and outer checksums, and imports it into an empty local store.

It verifies:

1. The Version 2 package passes validation and imports successfully.
2. Both canonical progression copies contain the Version 2 data and the expected imported revision.
3. Historical stats survive unchanged.
4. Missing Version 3 personal-record data resolves to the documented empty-record representation at read time; the Version 2 payload itself is not silently rewritten.
5. A subsequent Version 3 progression commit advances the revision, writes the Version 3 primary, and preserves the exact verified Version 2 envelope as the backup.

## Runtime changes

None. The test exercises existing Version 2 parsing, import, personal-record defaults, and Version 3 commit behavior.

## Validation

CI results for the exact test/documentation head will be recorded after workflows complete.

## Scope and limitations

- This is deterministic in-memory regression coverage.
- It does not simulate a real browser upgrade across deployed versions or physical storage eviction.
- PR #1 remains draft and unmerged. Production remains unchanged.
