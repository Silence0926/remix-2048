# Phase 92 — Canonical Save Recovery Boundary Audit

## Scope

This phase audits the current canonical progression read/write paths, legacy compatibility behavior, initial backup seeding, and interactions with save import/export and round-completion recovery. It is an audit record, not a claim that every identified edge case has already been fixed.

## Verified behavior

### Canonical copy selection

The current reader loads both canonical slots and validates each envelope's schema, payload, and checksum.

- If both copies are valid, the higher revision wins; ties prefer Primary.
- If Primary is invalid or absent and Backup is valid, Backup is selected.
- If Backup is invalid or absent and Primary is valid, Primary is selected.
- If either storage read fails, the reader returns an `unavailable` state rather than treating the read as an empty slot.

### Legacy compatibility precedence

When a valid canonical envelope exists, the game reads canonical progression as authoritative. Legacy statistics/history/achievement keys are compatibility mirrors and are not merged into or allowed to replace valid canonical progress. The legacy best-score key is separately read during completion so a higher historical best score is preserved.

The lazy migration path remains intentional: legacy-only profiles are read without eager rewriting; the first successful completed-round commit migrates their data into a v3 canonical envelope.

### First canonical backup seeding

Phase 91 established best-effort seeding of the initial Backup after the first Primary commit. A successful Primary remains the commit point even if Backup seeding or its read-back fails. Later commits preserve the verified prior canonical envelope before replacing Primary.

### Import/export boundaries

Portable export already fails closed when canonical slots exist but neither parses as a valid envelope. Import validates the incoming package and local slots before mutation, increments the local revision, verifies writes, and attempts rollback on failure. Rollback remains best-effort rather than transactional.

## Finding: corrupt canonical copies can be confused with a legacy-only profile

The runtime reader currently returns `null` both when no canonical keys exist and when canonical keys exist but neither copy validates. Some consumers interpret `null` as permission to read legacy mirrors.

This creates a recovery ambiguity:

1. A profile has canonical Primary/Backup data.
2. Both canonical copies later become invalid (for example, corruption or partial external modification).
3. Legacy mirrors may be stale because they are best-effort compatibility copies.
4. Progress-reading or round-completion paths can fall back to those mirrors, and a subsequent commit may treat the profile as a first canonical migration.

The export path already distinguishes this case and refuses to create an incomplete backup, but the gameplay read/commit paths do not consistently enforce the same boundary.

## Phase 92 implementation update

The runtime reader now returns explicit `empty` and `invalid` states in addition to the existing valid-source and unavailable states.

- `empty` is returned only when both canonical keys are genuinely absent.
- `invalid` is returned when at least one canonical key exists but neither copy validates.
- Normal progression commits refuse both `invalid` and `unavailable` states.
- Pending round-completion recovery refuses `invalid` and retains its journal rather than migrating stale legacy mirrors.
- Legacy progress remains readable as degraded salvage through existing read paths, but it is not used for automatic migration when canonical copies are damaged.
- Explicit user-confirmed portable backup import remains a manual recovery path and may replace damaged local canonical copies after package validation.

Regression coverage now distinguishes empty and damaged stores, confirms legacy salvage remains readable, blocks a pending completion over two corrupt copies, and verifies first-run migration remains supported. Initial backup seed read-back mismatch and read failure are also covered: the valid Primary commit remains authoritative and is not rolled back.

## Audit coverage status

The runtime now distinguishes all required canonical-storage states:

- `empty`: both canonical slots are genuinely absent; legacy migration is allowed.
- `primary` / `backup`: a valid canonical envelope was selected.
- `invalid`: one or more canonical slots contain data, but no valid canonical envelope exists; legacy data is exposed only as degraded salvage/read-only information and is never automatically migrated or committed.
- `unavailable`: a canonical storage read failed; mutation and fallback are blocked.

This preserves the salvage value of legacy mirrors while preventing them from silently replacing damaged canonical data. Damaged canonical bytes remain untouched unless the user explicitly imports a validated backup.

Regression coverage on the Phase 92 branch verifies:

1. Valid canonical data remains authoritative over stale or higher-looking legacy mirrors for statistics, history, and achievements. The explicit legacy best-score compatibility rule remains separately covered by Phase 67 tests.
2. Valid Backup recovery when Primary is corrupt, and valid Primary selection when Backup is corrupt.
3. Explicit portable import over two invalid canonical copies replaces both with the same validated envelope.
4. A legacy migration → portable import → normal completion sequence advances revisions 1 → 2 → 3 and preserves the previous verified revision in Backup.
5. The browser recovery notice identifies degraded legacy data as read-only and points to the portable import controls.
6. The real browser file-input flow rejects an invalid backup payload and leaves both damaged canonical slots unchanged.

The automated CI results for the latest tested code commit are recorded below. The browser-level flow now covers both invalid-backup rejection and successful import of a valid backup generated by the application's own export control, followed by reload and persistence verification.



### Verification results — 2026-12-02

The recovery-state UI implementation and tests were verified on commit `c85fa3cd6ce5c54b8fa197532d5de984a0fcfc40`:

- Web game logic regression workflow: **267 passed, 0 failed**.
- Chromium browser acceptance workflow: **34 passed**.
- Cross-browser smoke workflow: **Chromium passed, Firefox passed, WebKit passed**.
- All steps in the three workflows completed successfully, including report uploads.
- These results establish automated regression and smoke-test coverage. They do not claim manual testing on physical devices or a full production deployment.


### Backup-state presentation correction

The verified Backup selection now receives its own `progress-save-notice-backup` visual state rather than inheriting the default Primary/verified style. The displayed text already identified the backup copy; the class correction makes the visual state consistent with that semantic distinction. A dedicated unit regression test verifies the backup class and message.

### Progress UI recovery-state disclosure

The Progress & keepsakes panel now presents the persistence state alongside the values it displays:

- A validated Primary envelope is labelled as a verified local save.
- A validated Backup envelope is labelled as a verified recovery copy.
- A legacy-only profile is identified as awaiting its first successful canonical migration.
- If canonical copies are invalid, any legacy values shown are explicitly labelled as recovery references that may be incomplete or stale; the notice states that they are read-only and directs the player to import a validated backup.
- If storage reads are unavailable, the interface states that progress cannot be verified or updated.

The notice is rendered from the canonical envelope selection result, not inferred from the displayed statistics. This prevents a non-zero legacy salvage value from being mistaken for a verified canonical save. Regression tests cover damaged-save salvage, unavailable storage, empty first-run profiles, and legacy-only migration state.

## Safety constraints

- Do not delete or rewrite invalid canonical copies automatically; they may be useful for manual diagnosis or future recovery.
- Do not merge legacy mirrors into damaged canonical state automatically.
- Preserve valid Primary/Backup selection, revision monotonicity, v2 compatibility, completion-journal idempotency, and portable import/export behavior.
- No backend, leaderboard, account, or cloud-sync changes.
- No production merge or deployment. PR #1 remains draft pending user approval.

## Validation status

- Phase 91: Node.js 258/258 passed; Chromium Acceptance passed; Chromium, Firefox, and WebKit compatibility jobs all passed.
- Phase 92 baseline runtime/test commit: Node.js 261/261 passed; Chromium Acceptance passed; Chromium, Firefox, and WebKit compatibility jobs all passed.
- Follow-up tests cover canonical precedence, explicit import over damaged copies, revision continuity, and UI disclosure of damaged-save salvage / unavailable storage / legacy-only migration. The subsequent backup-state styling fix is covered by a dedicated regression test. On commit `89159ade6e67aef51019dc2597f3b22b2a533f3c`, Node.js passed **268/268**, Chromium Acceptance passed **34/34**, and Chromium + WebKit compatibility smoke tests passed. Firefox's job remains in dependency installation and its smoke test has not started; no Firefox result is claimed for this commit. The preceding commit `c85fa3cd6ce5c54b8fa197532d5de984a0fcfc40` had all three browser smoke jobs pass.

### Latest verification — 2026-12-02 (commit e615e5e1745f39d11b9638cd595d0dc6eec781a4)

The latest Phase 92 runtime, UI, and browser-test changes were verified by the following GitHub Actions runs:

- Web Game Logic Tests (run [46861339820](https://github.com/Silence0926/remix-2048/actions/runs/46861339820)): **268 passed, 0 failed**.
- Chromium Browser Acceptance (run [46861339914](https://github.com/Silence0926/remix-2048/actions/runs/46861339914)): **35 passed, 0 failed**.
- Cross-browser compatibility (run [46861339751](https://github.com/Silence0926/remix-2048/actions/runs/46861339751)): **Chromium passed, Firefox passed, WebKit passed**.

The new browser acceptance case seeds malformed Primary and Backup canonical slots alongside legacy mirrors, reloads the application, and verifies that the recovery notice is visible, labels legacy data read-only, points to the Local save protection import area, keeps the portable JSON import input available, and leaves both malformed canonical slots unchanged. Legacy statistics remain displayable as salvage references; they are not silently promoted into canonical progress.

The PWA update acceptance test now initiates one origin-wide Service Worker update check and continues to verify that both controlled tabs receive the updated worker. This removes redundant concurrent update checks while retaining the two-tab coverage.

These results are automated CI evidence for the exact commit above. They do not constitute physical-device testing, manual accessibility review, or production deployment.

### Follow-up recovery UI rejection verification — 2026-12-02 (commit 750a21f86ad6748b397c580a897ff130c673b3e3)

A further browser-level negative test was added after the previous verification. In the damaged-canonical-save scenario, it submits a syntactically valid JSON file with an invalid backup payload through the actual file input and verifies that:

- The UI reports that the file is invalid, corrupted, or unsupported.
- Both damaged canonical save slots remain byte-for-byte unchanged after rejection.

CI for this exact commit completed successfully:

- Web Game Logic Tests (run [46864481517](https://github.com/Silence0926/remix-2048/actions/runs/46864481517)): **268 passed, 0 failed**.
- Chromium Browser Acceptance (run [46864481566](https://github.com/Silence0926/remix-2048/actions/runs/46864481566)): **35 passed, 0 failed**.
- Cross-browser Compatibility (run [46864481545](https://github.com/Silence0926/remix-2048/actions/runs/46864481545)): **Chromium, Firefox, and WebKit all passed**.

The browser acceptance suite now exercises both recovery affordance visibility and rejection of an invalid backup through the real file-input event path. It does not claim a full manual end-to-end recovery with a user-generated valid backup on physical devices.


### Valid portable backup recovery — browser end-to-end verification (2026-12-02)

A full valid-backup recovery scenario was added to `web/tests/browser/gameplay-acceptance.spec.cjs` and verified on commit `d1f2f15e6f902ef64ef56c73aa71fceac817f17a`.

The browser test performs the following sequence:

1. Seeds legacy progress data and opens the Local save protection controls.
2. Uses the application's own export button to create a valid portable backup file.
3. Replaces both canonical Primary and Backup slots with malformed data and reloads the app.
4. Imports the previously exported file through the actual browser file-input control and accepts the confirmation dialog.
5. Verifies that the recovery notice returns to the verified-local-save state, the restored statistics and history match the exported profile, and Primary and Backup contain the same validated envelope.
6. Reloads again and verifies that the canonical save remains valid and the restored data persists.

CI for the exact commit `d1f2f15e6f902ef64ef56c73aa71fceac817f17a` completed successfully:

- Web Game Logic Tests (run [46869224372](https://github.com/Silence0926/remix-2048/actions/runs/46869224372)): **268 passed, 0 failed**.
- Chromium Browser Acceptance (run [46869224388](https://github.com/Silence0926/remix-2048/actions/runs/46869224388)): **35 passed, 0 failed**. The new valid portable backup recovery scenario passed.
- Cross-browser Compatibility (run [46869224241](https://github.com/Silence0926/remix-2048/actions/runs/46869224241)): **Chromium, Firefox, and WebKit all passed**.

This closes the previously documented gap between unit-level valid-import coverage and browser-level recovery coverage. The test uses Playwright browser automation in CI; it does not claim physical-device testing or manual accessibility review.

### Phase 92 audit conclusion

The critical recovery-state distinctions, read-only salvage behavior, invalid-import rejection, and successful valid-backup restoration are now covered by automated regression and browser acceptance tests. The test suite verifies persistence across reload after recovery. The audit remains limited to local browser storage behavior and does not imply cloud backup, cross-device synchronization, or transactional guarantees beyond the documented best-effort rollback behavior.

No production merge or deployment was performed. PR #1 remains open and draft pending explicit user approval.


### Fail-closed portable export — browser verification (2026-12-02)

A browser acceptance test was added on commit `a28cef6d6c61b7e95bace185f1cfcc53979a9d7d` to cover the export side of the damaged-canonical boundary. With both canonical progress slots malformed and legacy mirrors present, the test clicks the actual Export backup control and verifies that:

- The UI reports that existing personal progress copies are invalid and export was stopped.
- Neither damaged canonical slot is changed.
- No incomplete backup is treated as a successful export.

The initial browser workflow attempt encountered an unrelated intermittent timeout in the pre-existing two-tab Service Worker update test. The failed job was rerun; the rerun completed successfully with all 37 browser acceptance tests passing, including both new Phase 92 browser scenarios. This is recorded as a transient CI flake, not as a product-code failure.

Verification for commit `a28cef6d6c61b7e95bace185f1cfcc53979a9d7d`:

- Web Game Logic Tests (run [46875970601](https://github.com/Silence0926/remix-2048/actions/runs/46875970601)): **268 passed, 0 failed**.
- Chromium Browser Acceptance (run [46875970492](https://github.com/Silence0926/remix-2048/actions/runs/46875970492), successful rerun attempt 2): **37 passed, 0 failed**.
- Cross-browser Compatibility (run [46875970501](https://github.com/Silence0926/remix-2048/actions/runs/46875970501)): **Chromium, Firefox, and WebKit all passed**.

The browser acceptance coverage now verifies valid backup export/import and recovery, rejection of invalid imports, fail-closed export when canonical progress is damaged, preservation of damaged bytes, and persistence after reload. CI browser automation does not replace physical-device, private-browsing, or real storage-eviction testing.


## Phase 93 — Import transaction rollback verification (2026-12-02)

### Runtime hardening

Commit `c973252e9f64278a4b1dcf969006630011b2f958` hardens the failure path in `importSaveBackup()`.

Previously, a rollback was considered successful when each `setItem()` or `removeItem()` call returned without throwing. That did not prove that the prior bytes had actually been restored. The rollback path now:

1. Attempts restoration of all four canonical slots (active-session primary/backup and progression primary/backup), even if one restoration fails.
2. Checks each storage operation's return value.
3. Reads each slot back after restoration.
4. Compares the actual value, including `null`, with the exact pre-import value.
5. Reports a verified rollback separately from an incomplete rollback. The incomplete state explicitly warns that some local save data may be incomplete and directs the user to restore a validated backup.

### Regression coverage

The unit suite now distinguishes:
- A canonical read-back mismatch during import followed by a fully verified rollback.
- A persistent rollback write failure that leaves one prior slot unrestored and must be reported as incomplete.

Two browser acceptance tests exercise the actual import file-input and confirmation flow with injected Storage API faults:

- **One-shot import write failure:** the import is rejected, all four prior canonical slots are restored byte-for-byte, and the UI reports that restoration succeeded.
- **Persistent rollback failure:** an import write fails, a subsequent rollback write also fails, and the UI explicitly reports that the previous saves could not be fully restored. The test confirms that the affected active-session slot remains changed while the other rollback slots are restored.

The browser fixture intentionally includes a non-empty active session so that the rollback test exercises restoration of a real prior session value rather than assuming that the active-session slots are empty.

### CI verification — exact head `50370e6f4175af21aa6227b12de8e1135cd3f046`

- Web Game Logic Tests (run [46878127229](https://github.com/Silence0926/remix-2048/actions/runs/46878127229)): **268 passed, 0 failed**.
- Chromium Browser Acceptance (run [46878127120](https://github.com/Silence0926/remix-2048/actions/runs/46878127120)): **39 passed, 0 failed**. Both rollback browser scenarios passed.
- Cross-browser Compatibility (run [46878127108](https://github.com/Silence0926/remix-2048/actions/runs/46878127108)): **Chromium, Firefox, and WebKit all passed**.

The browser tests inject deterministic Storage API failures in Playwright. They validate application behavior when storage operations throw or return mismatched values; they do not simulate physical disk failure, browser-process termination, OS power loss, quota exhaustion on every browser engine, or storage eviction.

### Phase 93 status

The import transaction now has verified success, verified rollback, and explicitly reported incomplete rollback paths. This closes the current planned browser-coverage gap for the import rollback flow. Further work should focus on broader storage fault injection (read failures during rollback, quota exhaustion, and reload/restart behavior) before treating local persistence as fully fault tolerant.

No production merge or deployment was performed. PR #1 remains open, draft, and unmerged pending explicit user approval.


### Additional Phase 93 browser coverage — 2026-12-02

#### Quota exhaustion

A Chromium browser acceptance test now injects a real `DOMException` with name `QuotaExceededError` during portable import. The test verifies that the import fails closed, all four prior canonical slots are restored byte-for-byte, and the UI reports a verified restoration rather than success for the import.

#### Cross-tab import ownership

The application already uses the Web Locks API to establish a single active-game owner and BroadcastChannel for observer previews. Existing browser coverage verifies the second tab is read-only, receives live previews, and can acquire ownership after the owner closes.

New browser coverage additionally verifies that a read-only observer cannot import a portable backup over the owner's data. It opens a second tab, confirms it is an observer, accepts the import confirmation in that tab, attempts import through the actual file input, and verifies the import is refused and all four canonical storage values in the owner tab remain unchanged.

The first test attempt exposed a test-harness confirmation-dialog issue: the browser dismissed the confirmation rather than accepting it, so the expected ownership error was not reached. The test now overrides `window.confirm` in the observer tab deterministically; the corrected test passed. This was a test-harness correction, not an application runtime change.

#### Latest CI — exact head `eadc75aaa3466deefe8c1481c35f395701462b5f`

- Web Game Logic Tests (run [46883382095](https://github.com/Silence0926/remix-2048/actions/runs/46883382095)): **268 passed, 0 failed**.
- Chromium Browser Acceptance (run [46883382079](https://github.com/Silence0926/remix-2048/actions/runs/46883382079)): **42 passed, 0 failed**. The quota-exhaustion and read-only-observer import tests both passed.
- Cross-browser Compatibility (run [46883382081](https://github.com/Silence0926/remix-2048/actions/runs/46883382081)): Chromium smoke test passed; Firefox and WebKit were still installing browser/system dependencies at the time of this documentation update. Final compatibility status remains pending.

The new observer test verifies that an import initiated by a read-only tab is refused and does not mutate the owner tab's canonical saves. It does not yet simulate two independent writers racing in the same event loop, simultaneous commits across separate browser processes, or a browser that does not implement Web Locks. Those remain separate concurrency/fallback test targets.

No production merge or deployment was performed. PR #1 remains open, draft, and unmerged pending explicit user approval.


### Storage-unavailable browser verification — 2026-12-03

A new Chromium acceptance test injects a `SecurityError` when the canonical progress primary key is read. It verifies:

1. The Progress & keepsakes panel displays the explicit `Storage unavailable` notice.
2. A portable backup import attempted while canonical storage cannot be read is rejected with `Current saves could not be read safely. Nothing was imported.`
3. All four canonical save slots remain byte-for-byte unchanged across the attempted import. The comparison baseline is captured after reload/startup autosave has completed, so ordinary active-session timestamp refresh is not misclassified as import mutation.

The first attempt at this test compared active-session slots from before reload. The app legitimately refreshed their save timestamps during startup, so the test failed at the final equality assertion even though the import was blocked. The fixture was corrected to capture its baseline after reload and before import. The corrected test passed. No application runtime change was needed for this test-harness correction.

#### Latest CI — exact head `c5e73f907ab2e519c415a3dd64d72b6ce78a4d4f`

- Web Game Logic Tests (run [47063218877](https://github.com/Silence0926/remix-2048/actions/runs/47063218877)): **268 passed, 0 failed**.
- Chromium Browser Acceptance (run [47063218575](https://github.com/Silence0926/remix-2048/actions/runs/47063218575)): **43 passed, 0 failed**. This includes quota exhaustion, read-only observer import rejection, and canonical storage-unavailable import rejection.
- Cross-browser Compatibility (run [47063218776](https://github.com/Silence0926/remix-2048/actions/runs/47063218776)): **Chromium, Firefox, and WebKit all passed**.

The previous cross-browser run on head `44bd50630cd918e87a7edcd7a127a6f05c4ecf41` also passed all three engines. The 2026-12-03 run confirms compatibility again on the latest test head.

The storage-unavailable test simulates a denied Storage API read for a canonical progress key. It does not represent every browser privacy mode, real site-data eviction, device storage corruption, or operating-system-level storage failure.

#### Current recovery test boundary

Current automated coverage includes canonical data read failure during progress display and import preflight, import write failure, quota exhaustion, rollback write/read verification failures, stale legacy mirrors, damaged canonical copies, and read-only cross-tab import refusal.

Remaining targets:
- Quota exhaustion during a normal round-completion progression commit, including pending-journal retention and successful recovery on a later reload.
- Simultaneous independent writer races and stale revision conflict handling across tabs.
- Browser-managed storage eviction / cleared site data behavior, documented as best-effort because actual eviction is browser-controlled and not deterministically reproducible in CI.

No production merge or deployment was performed. PR #1 remains open, draft, and unmerged pending explicit user approval.


### Normal round-completion quota recovery — 2026-12-03

A new Chromium browser acceptance test injects a one-time `QuotaExceededError` specifically when the app attempts to commit the canonical progress envelope after a completed round. The test exercises the normal completion journal path rather than portable backup import:

1. Seed a valid pending round-completion journal.
2. Simulate quota exhaustion on the first canonical progress commit.
3. Verify the app blocks restoration of the finished board and retains the pending journal; no partial progression commit is accepted.
4. Reload after the one-shot fault has been consumed.
5. Verify the pending round is recovered, committed exactly once, and its journal is removed.
6. Reload again and verify the game count/history remain unchanged, proving idempotent recovery.

The first run failed only because the test expected an outdated notice string. The actual UI wording was inspected in the CI log and the assertion was corrected to match the app's current recovery message. No runtime code change was needed. A separate PWA Service Worker two-tab update test also showed its known intermittent version-message timeout in that failed run; the final rerun passed without a flaky result.

#### Latest CI — exact head `7e5e7710e5bc7103a93cca455c386384193407b5`

- Web Game Logic Tests (run [47064005310](https://github.com/Silence0926/remix-2048/actions/runs/47064005310)): **268 passed, 0 failed**.
- Chromium Browser Acceptance (run [47064005290](https://github.com/Silence0926/remix-2048/actions/runs/47064005290)): **44 passed, 0 failed**. This includes canonical storage-unavailable import protection and normal round-completion quota recovery.
- Cross-browser Compatibility (run [47064005418](https://github.com/Silence0926/remix-2048/actions/runs/47064005418)): **Chromium, Firefox, and WebKit all passed**.

The normal completion test covers a deterministic one-shot quota exception on the canonical progress write followed by a successful reload recovery. It does not emulate a browser process crash during the exact storage commit instruction, physical disk failure, or every vendor's internal quota-management implementation.

#### Recovery coverage status

The local persistence test suite now covers:
- Verified canonical primary/backup selection and protection against stale legacy mirror migration.
- Invalid and unavailable canonical storage states.
- Portable export/import fail-closed behavior.
- Import transaction write failures, quota exhaustion, rollback write failures, rollback read failures, and exact rollback verification.
- Read-only observer-tab import rejection.
- Normal round-completion quota failure, pending-journal retention, subsequent recovery, and exactly-once behavior across repeated reloads.

Remaining high-value targets are independent-writer race/conflict behavior across tabs and browser-managed storage eviction / site-data clearing. Actual browser eviction remains only partially reproducible in deterministic CI and must be documented as a platform limitation.

No production merge or deployment was performed. PR #1 remains open, draft, and unmerged pending explicit user approval.


### Multi-tab ownership stress verification — 2026-12-03

A real Chromium browser acceptance test now opens four same-origin tabs concurrently after releasing the previous owner. It verifies that exactly one tab acquires the exclusive Web Lock and the other three remain read-only observers.

The test then:
- Confirms all observer tabs have disabled gameplay controls and a read-only ownership notice.
- Sends keyboard movement and restart actions to all observer tabs.
- Verifies those observer actions do not alter the active owner's session slots or move count.
- Resumes the restored owner round when necessary, performs one valid move, and confirms the three observers receive the owner's live preview.

The first test attempts failed at the final move assertion because a restored round is intentionally paused after an owner tab closes. Bringing the owner page to the foreground alone did not resume gameplay. The test now explicitly resumes the restored round before issuing keyboard input. This was a test setup correction; no application runtime change was needed. The corrected four-tab test passed.

#### Latest CI — exact head `f08b7a67107adaf359f8b727db9cf4f00be8a846`

- Web Game Logic Tests (run [47065086897](https://github.com/Silence0926/remix-2048/actions/runs/47065086897)): **268 passed, 0 failed**.
- Chromium Browser Acceptance (run [47065086908](https://github.com/Silence0926/remix-2048/actions/runs/47065086908)): **45 passed, 0 failed**. The four-tab ownership stress test passed.
- Cross-browser Compatibility (run [47065086919](https://github.com/Silence0926/remix-2048/actions/runs/47065086919)): **Chromium, Firefox, and WebKit all passed**.

This verifies single-owner behavior across four same-origin browser tabs in the tested Chromium environment. It does not constitute a multi-process stress test across separate browser profiles, devices, or browsers whose Web Locks implementation is unavailable. The app deliberately fails closed when Web Locks are unsupported rather than allowing competing writable game tabs.

#### Updated remaining work

The next useful persistence checks are browser site-data clearing / storage eviction behavior and explicit recovery after a full browser restart with pending completion data. Multi-tab ownership is covered by both unit-level contention tests and this four-tab browser test; deeper cross-profile distributed concurrency is outside the current local-first design.

No production merge or deployment was performed. PR #1 remains open, draft, and unmerged pending explicit user approval.


### Cleared site-data startup behavior — 2026-12-03

A Chromium browser acceptance test now seeds a completed round, verifies that canonical progress was committed, clears origin `localStorage`, and reloads the application. It verifies that:

- The game shell starts normally with a fresh playable board.
- Progress counters return to zero.
- The progress-save notice remains hidden for a genuinely empty profile.
- No old canonical progress envelope, backup envelope, or pending completion journal is recreated from stale compatibility data.
- A new active-session save is created for the fresh round.

This is a deterministic approximation of site-data loss using `localStorage.clear()`. It is not a real browser-managed quota eviction or a full “clear browsing data” operation: it does not clear Service Worker registrations, Cache Storage, cookies, IndexedDB, or browser profile files. Actual eviction policies are browser-controlled and cannot be reliably forced in CI.

#### Latest CI — exact head `a715b0ced015957e8e20eaca0265cbba1f584790`

- Web Game Logic Tests (run [47065522373](https://github.com/Silence0926/remix-2048/actions/runs/47065522373)): **268 passed, 0 failed**.
- Chromium Browser Acceptance (run [47065522450](https://github.com/Silence0926/remix-2048/actions/runs/47065522450)): **45 passed, 0 failed**, with **1 flaky retry** in the existing real Service Worker two-tab update test. The flaky attempt timed out waiting for a Service Worker version message; Playwright's retry passed. The new cleared-site-data test passed.
- Cross-browser Compatibility (run [47065522273](https://github.com/Silence0926/remix-2048/actions/runs/47065522273)): **Chromium, Firefox, and WebKit all passed**.

#### Remaining persistence limits

Current deterministic tests cover storage API read/write failures, quota exhaustion during import and normal completion, rollback verification, pending-journal exactly-once recovery, invalid/unavailable canonical slots, read-only multi-tab behavior, four-tab ownership contention, and localStorage-cleared startup.

Still not fully reproducible in CI:
- Real browser-managed storage eviction under pressure.
- A full browser-process termination at arbitrary points inside a storage commit.
- OS-level power loss or physical disk corruption.
- Cross-device persistence; this product remains local-first and has no cloud sync requirement in the current scope.

No production merge or deployment was performed. PR #1 remains open, draft, and unmerged pending explicit user approval.


### New-tab recovery after owner-tab closure — 2026-12-03

The normal round-completion quota test was strengthened beyond a same-tab reload. After a simulated `QuotaExceededError` prevents the canonical progression commit, the test verifies the pending completion journal remains intact, closes the blocked owner tab, and opens a new tab in the same browser context.

The new tab acquires the exclusive Web Lock, discovers the retained journal, commits the round, clears the journal, and reports successful recovery. A further reload confirms the game count and history remain at exactly one completion. This verifies recovery is not dependent on the original tab's JavaScript heap or lifecycle.

### PWA Service Worker update test stabilization — 2026-12-03

The browser-managed two-tab Service Worker update test had intermittent timeouts when a version-message request received no response from the current controller. The test helper previously rejected on a single timeout, which could fail the whole Playwright assertion before the next controller/message attempt.

The helper now returns a non-matching `null` result for a transient message timeout, and the initial version checks also use bounded `expect.poll` retries. This keeps the test strict about the expected version while allowing the controller transition to settle. On the latest browser acceptance run, the Service Worker two-tab update test passed without a flaky retry.

#### Latest CI — exact head `f260cc38fc28956861909217017981e7346c697f`

- Web Game Logic Tests (run [47066242130](https://github.com/Silence0926/remix-2048/actions/runs/47066242130)): **268 passed, 0 failed**.
- Chromium Browser Acceptance (run [47066242203](https://github.com/Silence0926/remix-2048/actions/runs/47066242203)): **46 passed, 0 failed**. Includes cleared-site-data startup, four-tab exclusive ownership, new-tab recovery after quota failure, and the stabilized Service Worker update test.
- Cross-browser Compatibility (run [47066242197](https://github.com/Silence0926/remix-2048/actions/runs/47066242197)): pending at the time of this update. The immediately preceding application/test head `f08b7a67107adaf359f8b727db9cf4f00be8a846` had Chromium, Firefox, and WebKit compatibility all pass (run [47065086919](https://github.com/Silence0926/remix-2048/actions/runs/47065086919)). The current change is limited to the PWA test helper and browser test fixture; final cross-browser confirmation will be recorded after the new run completes.

No production merge or deployment was performed. PR #1 remains open, draft, and unmerged pending explicit user approval.


### Final CI confirmation for Phase 93 continuation — 2026-12-03

The follow-up cross-browser workflow has now completed on the documentation head `f1d53d1a8a8e6fcb6b90e1c4177825df8b44138f`:

- Web Game Logic Tests (run [47066808378](https://github.com/Silence0926/remix-2048/actions/runs/47066808378)): **268 passed, 0 failed**.
- Chromium Browser Acceptance (run [47066808432](https://github.com/Silence0926/remix-2048/actions/runs/47066808432)): **46 passed, 0 failed**. The new-tab pending-journal recovery test passed, and the Service Worker update test passed without a flaky retry.
- Cross-browser Compatibility (run [47066808345](https://github.com/Silence0926/remix-2048/actions/runs/47066808345)): **Chromium, Firefox, and WebKit all passed**.

This supersedes the pending cross-browser status recorded for head `f260cc38fc28956861909217017981e7346c697f`. The latest test head is green across all three workflows.

PR #1 remains open and draft. No merge, production deployment, or release has been performed.


### Documentation-head CI rerun — final confirmation — 2026-12-03

After the audit document update, all workflows were rerun on the current branch head `1ed50c2f6531811c999986965d09441fbeca5c18`. All three completed successfully:

- Web Game Logic Tests (run [47067339722](https://github.com/Silence0926/remix-2048/actions/runs/47067339722)): **268 passed, 0 failed**.
- Chromium Browser Acceptance (run [47067340162](https://github.com/Silence0926/remix-2048/actions/runs/47067340162)): **46 passed, 0 failed**, with no flaky retry.
- Cross-browser Compatibility (run [47067339753](https://github.com/Silence0926/remix-2048/actions/runs/47067339753)): **Chromium, Firefox, and WebKit all passed**.

The current PR head is green across game logic, browser acceptance, and cross-browser compatibility. PR #1 remains open and draft; production merge and deployment are still withheld pending explicit user approval.
