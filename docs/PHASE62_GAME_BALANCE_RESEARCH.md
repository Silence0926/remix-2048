# Phase 62 — Game Balance & Replayability Research

**Status:** Source audit complete; no gameplay balance values changed.  
**Branch:** `redesign/visual-foundation`  
**Scope:** Existing gameplay rules, scoring, board-size effects, power-up economy, modes, tasks, achievements and replayability.

## 1. Executive findings

The current game has a coherent lightweight casual-puzzle foundation. The five visual themes do not alter gameplay rules in the inspected runtime path. The most important balance caveat is not a broken scoring formula: it is that board sizes and game modes share a single personal-best score, even though their playing conditions differ.

The current design also makes Daily a deterministic, repeatable seed challenge rather than a one-attempt-per-day competition. That is a valid casual design, but the UI and future product documentation should describe it accurately.

**Phase 62 decision:** retain current gameplay values. Do not tune multipliers, tool charges, time limits, step limits or task rewards without controlled playtest evidence. Record the rules and the known comparability issues first.

## 2. Theme neutrality

The runtime theme list contains Candy, Ocean, Forest, Sunset and Neon. Theme changes update the document theme attribute, persisted preference and theme button label. The inspected theme path does not modify the board, RNG state, score, task generation, spawn distribution, tool charges or mode limits.

**Finding:** themes are presentation and feedback variants, not gameplay modifiers. This is the preferred fairness contract. Future theme work must preserve that separation unless a clearly labelled variant mode is deliberately introduced.

## 3. Board sizes and difficulty

The selectable board dimensions are 4×4, 5×5 and 6×6. Daily forces 4×4.

All sizes use the same tile-generation rule:
- A new tile is selected uniformly from currently empty, non-frozen cells.
- The spawned value is 2 with probability 90% and 4 with probability 10%.
- A new round begins with two spawned tiles.

Initial occupied-cell density, before any move or additional spawn:

| Board | Cells | Initial tiles | Initial occupied density |
|---|---:|---:|---:|
| 4×4 | 16 | 2 | 12.50% |
| 5×5 | 25 | 2 | 8.00% |
| 6×6 | 36 | 2 | 5.56% |

This is a structural difficulty difference. Larger boards start with more free space and offer more possible empty spawn positions. They are therefore expected to be more forgiving in terms of board congestion, although larger boards can also create longer planning horizons and larger score totals. The source audit does not establish exact win rates or average scores; those require reproducible simulation or human playtest data.

**Recommendation:**
1. Keep all three board sizes available in Classic, Timed and Steps unless later playtests identify a concrete issue.
2. Keep Daily fixed at 4×4 so each date has one consistent board-size baseline.
3. Do not compare raw high scores across board sizes as if they represented identical difficulty.
4. Consider a future personal-record breakdown by mode and board size while retaining the legacy overall best score for compatibility.

## 4. Merge scoring and combo curve

For each successful move, the engine sums the values of all tiles created by merges during that move. This is the move's base merge score.

A move containing at least one merge increments the combo streak by exactly one, regardless of whether that move performs one merge or several. A successful move with no merge resets the streak to zero.

The multiplier is:

\[
M(n)=\min(2.5,\ 1+0.2n)
\]

where \(n\) is the consecutive successful-move merge streak after the current move has incremented it.

The awarded move score is:

\[
S_{move}=B+\lfloor B(M(n)-1)\rfloor
\]

where \(B\) is the total base merge score for the move.

Examples:
- First consecutive merge move: ×1.2.
- Second consecutive merge move: ×1.4.
- Third: ×1.6.
- Eighth and later consecutive merge moves: capped at ×2.5.
- A successful non-merge move resets the next merge move to ×1.2.

The multiplier applies to the aggregate base score of the move, not separately to each merge. This avoids multiplying the combo bonus once per pair in a multi-merge move.

**Balance assessment:** the curve is bounded, easy to explain and rewards maintaining a sequence of merge-producing moves. It does not compound the previous move's total score; each move's bonus is calculated only from that move's base merge score. No mathematical exploit was identified in the inspected formula. However, board size affects how often players can sustain the streak, so cross-size score comparisons remain non-equivalent.

**Recommendation:** retain the 0.2 increment and 2.5 cap for now. Future balancing should measure combo-length distribution and score contribution by mode and board size before changing either value.

## 5. Power-up economy

Each round starts with:
- **Hammer: 2 charges.** Select a non-empty, non-frozen tile and remove it. It does not add score, spawn a replacement tile or consume a movement step.
- **Freeze: 2 charges.** Select a non-empty, non-frozen tile and freeze that cell for three subsequent successful movement turns. Frozen cells act as movement barriers. The duration decreases after a successful move; no-op moves and tool activation do not consume a freeze turn.

Both tools are optional, do not consume a movement step, and can be undone through the one-step Undo mechanism. Hammer cannot break a frozen tile. Freeze cannot target an empty or already-frozen cell.

**Strategic implications:**
- Hammer is a limited congestion-recovery resource. It can create an empty cell without forcing a spawn, but removing a large tile can sacrifice future merge structure.
- Freeze is a temporary board-shaping tool, not an unconditional benefit. A frozen cell blocks movement through that position and can constrain a line; it can help preserve a tile or create a temporary anchor, but poor placement can obstruct merges.
- Because both tools are free in step/time accounting, they have different strategic value in Steps and Timed modes than a normal movement. Timed mode still charges real elapsed wall-clock time while the player chooses and uses a tool.

**Recommendation:** retain two charges each and the current three-successful-move Freeze duration pending playtests. Test whether players understand Freeze's movement-barrier behavior and whether Hammer's no-spawn removal feels appropriately powerful. Do not add charge regeneration or tool score bonuses without evidence.

## 6. Game modes

| Mode | Current rule | Balance / replayability note |
|---|---|---|
| Classic | No explicit time or move limit; ends when no legal move or recovery action remains | Main open-ended score-chasing mode |
| Timed | 120-second wall-clock limit | Rewards fast decisions; background time continues to count down, while pause stops the timer |
| Steps | 30 successful movement steps | Rewards planning efficiency; no-op inputs do not consume a step |
| Daily | Fixed 4×4 board and date-derived deterministic seed | Same date reproduces the same initial board, task selection and RNG sequence |

The same core merge scoring and starting tool charges are used across modes. The different constraints make raw score comparisons across modes inappropriate.

### Daily mode semantics

The daily seed is generated from the browser's local calendar date in YYYYMMDD form. The seed initializes the RNG used for the board, task selection and subsequent tile generation. Restarting Daily on the same date reproduces the same seeded sequence, provided the same actions are taken.

Daily currently permits restarting and replaying the same date's challenge. It is not a one-attempt challenge, and the source does not maintain a per-date completion lock or a daily leaderboard record.

**Recommendation:** preserve repeatability for this casual offline product. Label it as a repeatable daily seed/challenge. If a competitive daily event is ever desired, define attempt rules and date-keyed records as a separate product decision rather than silently changing current behavior.

## 7. Task system

A round randomly selects one or two tasks from a three-task pool:

1. Reach a 64, 128 or 256 tile within 8, 10 or 12 successful moves; reward 180, 220 or 260 points.
2. Achieve 2, 3 or 4 qualifying double-merge turns; reward 200, 240 or 280 points. A qualifying turn is a single move that performs at least two merges; progress increments once for that turn.
3. Reach a score threshold of 900, 1200 or 1600; reward 150, 200 or 250 points.

Task rewards are added directly to the round score. The score-threshold task is evaluated against the score at that point in the move pipeline; its own reward does not recursively trigger another task evaluation.

**Finding:** the task system adds short-term goals without changing the underlying merge rules. The double-merge task's current UI wording may be read as counting individual double merges, while its implementation counts turns containing two or more merges. Future copy should make this distinction explicit.

**Recommendation:** keep the current randomized 1–2 task count and reward bands. In future UI copy, use wording such as “Make 3 moves with 2+ merges” to describe the actual progress unit.

## 8. Achievements and long-term progression

The current local achievement set covers:
- Completing the first round.
- Reaching 512, 1024 and 2048 tiles.
- Reaching a three-move merge streak.
- Completing 50 lifetime merges.
- Finishing a Daily round.

Recent history retains up to 20 rounds, while the UI shows the latest 8. Lifetime best score, best tile, best combo, total merges, average score, total moves and completed rounds are aggregated locally.

**Finding:** progression currently emphasizes milestones and cumulative activity rather than a long linear unlock tree. This is appropriate for a lightweight offline puzzle game. The existing achievements are finite and may eventually be exhausted, but adding a large progression economy now would add complexity without demonstrated demand.

**Recommendation:** retain the seven achievements. Consider optional future personal challenges or rotating goals only after the base game has been manually playtested.

## 9. Score comparability and record presentation

The local progression model stores a single overall best score and aggregates total score across all completed rounds. Individual history entries preserve mode and board size, but the current best-score statistic is not segmented by mode or size.

This creates a presentation ambiguity: a 6×6 Classic score, a 4×4 Daily score, a 120-second Timed score and a 30-step Steps score can all contribute to the same overall best-score field despite materially different constraints.

**Recommendation (future enhancement, not implemented in Phase 62):**
- Keep the existing overall best score and legacy key for compatibility.
- Add separate personal bests by mode and board size when record UI is next extended.
- Display the mode and size beside any record so the comparison context is explicit.
- Do not retroactively rewrite existing stored records.

## 10. Test and research plan

Before changing balance values, gather evidence using a fixed test matrix:
- Board sizes: 4×4, 5×5, 6×6.
- Modes: Classic, Timed, Steps; Daily as a fixed 4×4 seeded case.
- Record: score, highest tile, moves, merges, maximum combo, tool uses, task completion and round duration.
- Compare distributions, not only top scores: median, upper quartile, completion rate and game duration.
- Test both tool-conservative and tool-heavy play.
- For Daily, compare identical seeds and identical action sequences to verify deterministic reproducibility.

Any automated simulation must use a documented policy/agent and fixed seeds. Results from a simple random-move agent must not be presented as human difficulty or optimal-play evidence.

## 11. Phase 62 conclusion and decisions

| Area | Decision |
|---|---|
| Five themes | Keep cosmetic/gameplay-neutral |
| Board sizes | Keep 4×4, 5×5, 6×6; document difficulty differences |
| Combo | Keep +0.2 per merge-producing move, cap ×2.5 |
| Hammer | Keep 2 charges; no score/spawn/step cost |
| Freeze | Keep 2 charges and 3 successful-move duration |
| Classic / Timed / Steps | Keep current rules |
| Daily | Keep repeatable local-date seed, fixed 4×4 |
| Tasks | Keep current pool/reward bands; clarify double-merge wording |
| Achievements | Keep current seven |
| Records | Preserve global best; plan mode/size-specific records as a future enhancement |

**No gameplay runtime code changed in Phase 62.** This is a source-grounded balance and replayability research record, not a claim of completed human playtesting, win-rate measurement or browser/device acceptance.

## 12. Verification boundaries

- Findings are based on source inspection and existing deterministic Node.js regression tests.
- No Monte Carlo gameplay simulation or human playtest was run in this phase.
- No real-browser gameplay, cross-device, screen-reader or physical-device test is claimed.
- No backend or legacy leaderboard compatibility file was changed.
- PR #1 remains draft and unmerged; production root remains unchanged.
