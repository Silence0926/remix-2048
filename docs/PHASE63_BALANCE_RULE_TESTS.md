# Phase 63 — Balance Rules Regression Tests

**Status:** Complete; all automated checks passed.  
**Implementation scope:** Test-only. No gameplay runtime code changed.

## Objective

Convert source-grounded Phase 62 balance findings into executable regression guards so future gameplay changes cannot silently drift from the documented rules.

## Added tests

Five tests were added to `web/tests/app-engine.test.cjs`:

1. **Combo multiplier curve:** checks the +0.2 progression and ×2.5 cap across streak values, using a small floating-point tolerance.
2. **Combo turn semantics:** verifies that a move containing multiple merges increments the streak only once, a successful non-merge move resets it, and the next merge starts at the first tier.
3. **Double-merge task semantics:** verifies that a qualifying move increments task progress once even when it performs more than two merges.
4. **Freeze duration:** verifies the three-turn countdown behavior and removal after the final successful-move tick.
5. **Spawn distribution boundary:** verifies values below 0.9 produce a 2 tile and values at/above 0.9 produce a 4 tile.

## Test-development finding

The first combo-curve assertion used strict equality for floating-point values. JavaScript can represent the computed value as `2.4000000000000004` rather than the decimal literal `2.4`. The test was corrected to compare within a tolerance of `1e-12`. This is a test precision correction, not a gameplay formula change.

## Verification

- JavaScript syntax checks passed.
- GitHub Actions: [Web Game Logic Tests — Phase 63](https://github.com/Silence0926/remix-2048/actions/runs/46584883218).
- Final result: **212 passed, 0 failed**, 0 skipped.
- Exact tested head: `1dc25ff7d7778aec916ecd48e7358310f993e29b`.

## Boundaries

- These tests validate deterministic engine rules with controlled inputs.
- They do not establish player win rates, optimal strategies, human difficulty, or cross-device behavior.
- No Monte Carlo simulation, human playtest, real-browser gameplay or physical-device acceptance was performed.
- No app runtime, scoring formula, task reward, power-up balance, backend, leaderboard compatibility file, or production-root file was changed.
- PR #1 remains open, draft and unmerged.
