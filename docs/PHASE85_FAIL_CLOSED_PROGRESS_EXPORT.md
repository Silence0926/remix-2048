# Phase 85 — Fail-Closed Export When Canonical Progress Is Damaged

**Status:** Runtime fix and Node.js regression test implemented; browser workflows running  
**Branch:** `redesign/visual-foundation`  
**Runtime commit:** `41c4f4609cb592f6f5202bf0ecc0d0fb9763f0a3`  
**Test commit:** `6fa5a8242768a96a240cab13fb5766db5a1daca4`

## Finding

The portable-save exporter first reads the unified progress primary and backup envelopes. If neither envelope parsed and validated, it previously fell back to the legacy progress keys (or an empty default payload). This conflated two materially different states:

- a first-run or legacy-only profile, where no canonical envelope exists; and
- an existing canonical profile whose primary and backup copies are present but both invalid.

In the second case, an export could silently omit the damaged canonical data and produce a valid-looking but incomplete backup. Export must fail closed instead.

## Runtime change

In `createSaveBackupPayload()`, when no valid unified envelope is selected, the exporter now reads both canonical progress slots and checks read success. If either slot contains data but no valid envelope was selected, export stops with an explicit error:

`Existing personal progress copies are invalid. Export was stopped to avoid creating an incomplete backup.`

Legacy-only export remains available when both canonical slots are genuinely absent. The fix does not modify import behavior, storage schema, progression revision, active-round saves, cloud services, leaderboard, or production deployment.

## Regression test

Added:

`save backup export refuses to hide damaged canonical progress behind an empty legacy fallback`

The test seeds invalid primary and backup canonical values, verifies export throws the fail-closed error, and verifies both stored values remain unchanged.

## CI evidence

- Node.js regression workflow: **passed** — [run 46842702260](https://github.com/Silence0926/remix-2048/actions/runs/46842702260)
- Chromium browser acceptance: [run 46842702331](https://github.com/Silence0926/remix-2048/actions/runs/46842702331) — pending at documentation time
- Cross-browser compatibility: [run 46842702348](https://github.com/Silence0926/remix-2048/actions/runs/46842702348) — pending at documentation time; Chromium job passed, Firefox and WebKit were installing dependencies

Update CI status after the workflows complete. Do not describe pending jobs as passed.

## Limitations

- The regression test covers invalid canonical JSON values in both slots. It does not simulate every possible corruption pattern, browser quota failure, physical device failure, or process termination.
- The legacy-only export path remains separately covered by existing backup export and legacy migration behavior; this phase adds no new legacy schema.
- The checksum remains an accidental-corruption detector, not a cryptographic authenticity mechanism.
- PR #1 remains draft and unmerged. Production is unchanged.
