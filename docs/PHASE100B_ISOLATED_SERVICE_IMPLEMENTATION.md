# Phase 100B — Isolated Progress Storage Service Implementation

**Status:** Latest code-head logic CI, Chromium acceptance, and all 32-test storage contract suites in Chromium, Firefox and WebKit passed  
**Branch:** `phase100/production-storage-integration-design`  
**Runtime integration:** None  
**Production LocalStorage changes:** None  
**Production migration / release:** Not authorized and not performed

## 1. Files added

- `web/progress-storage.js` — dependency-injectable service factory. The service owns its IndexedDB connection and exposes domain operations rather than returning the raw database handle.
- `web/tests/browser/progress-storage.spec.cjs` — Playwright browser contract tests for lifecycle, ownership, checkpoint ordering, completion, journal preparation, and migration fingerprint behavior.

The Phase 99 IndexedDB prototype remains separate and unchanged. The new module uses a distinct database name by default: `remix2048-player-data-prototype`.

## 2. Implemented service surface

- `open()`, `inspect()`, `readProgress()`, `close()`, `getStatus()`
- `checkpointActiveSession(snapshot, owner, sequence)`
- `prepareCompletion(completion including expectedRevision, owner)`
- `finalizeCompletion(completion including expectedRevision, owner)`
- `replaceSaveState(snapshot, owner, exact previously-read record snapshot)`
- `migrateValidatedSnapshot(snapshot, sourceFingerprint, migrationLease)`

The service does not read, write, or delete LocalStorage keys. It is not imported by `web/app.js` and is not registered with the Service Worker.

## 3. Safety properties implemented

1. **Connection ownership:** callers receive service methods, not an `IDBDatabase` handle.
2. **Owner validation:** mutating game operations require an owner token with owner ID and session epoch. An injected synchronous verifier is checked before and inside transaction request callbacks; no asynchronous work is awaited inside a live IndexedDB transaction.
3. **Checkpoint ordering:** each session epoch tracks the highest queued sequence; writes are serialized; the transaction compares the stored sequence before replacing the active snapshot.
4. **Completion journal:** `prepareCompletion` durably writes the journal before finalization. Conflicting journal payloads are rejected. Finalization updates progress, backup, and session/journal cleanup in one readwrite transaction and is idempotent by completion ID.
5. **Import:** replacement requires the exact record snapshot previously read by the caller. The transaction compares that snapshot again, refuses pending completion journals, increments the progress revision, and changes progress plus related canonical records atomically; previous progress is retained as backup. Migration initializes a missing progress revision, and reads/finalization reject malformed persisted revision values.
6. **Migration:** a synchronous injected lease verifier must approve the migration lease. The transaction refuses existing canonical progress. A retry with the same fingerprint is idempotent; a different fingerprint is rejected.
7. **Commit boundary:** public writes resolve only after transaction completion. Transaction aborts retain typed storage errors where the failure was identified by domain validation.
8. **Failure behavior:** unavailable/closed/blocked/invalid/conflicted/not-owner/stale/migration-refused states are represented explicitly rather than silently converted into an empty profile.

## 4. Known limitations — not yet production-ready

- The current service is an isolated prototype, not a production cutover implementation.
- The owner verifier is injected by the caller. Production integration must bind it to the actual Web Locks ownership lifecycle and session generation; a UI-provided boolean is insufficient.
- The migration lease verifier is injected. Production must derive the lease from a completed Phase 92 canonical LocalStorage inspection and validated legacy snapshot; this adapter cannot independently prove those LocalStorage facts.
- The schema and record validation are intentionally narrow. Production must reuse the existing game domain validators and recovery rules.
- Cross-tab notification, BroadcastChannel advisory messages, complete revision preconditions, rollback/downgrade policy, and full Firefox/WebKit execution of the storage contract suite remain outstanding.
- Browser-enforced quota exhaustion has not been demonstrated; the Phase 99 quota limitation still applies. The current quota test injects a simulated quota failure.
- The latest exact-head GitHub Actions runs are recorded below; CI success does not establish local-device or production behavior.

## 5. Verification status

The latest verified code/test head is `22f8e138306a066126d05758ff2adc7be925f5e4`:

- Web Game Logic Tests — run `47110440835`, job `144267474444`: **271 passed, 0 failed**.
- Browser Acceptance Tests — run `47110441015`, job `144267892928`: **93 passed, 0 failed**, with no flaky tests. This includes all **13 Phase 100B storage-service tests** and the existing browser acceptance suite.
- Cross-browser Compatibility — run `47110440972`: Chromium job `144267929063`, Firefox job `144267928532`, and WebKit job `144267929491` all **passed**. Each engine executed the 32-test Phase 100B storage contract file plus one compatibility smoke test (33 total per engine).
- The 26 Phase 100B tests cover service lifecycle, owner validation, monotonic checkpoints, owner revocation, real two-tab Web Locks ownership, structured-clone abort handling, simulated quota-error propagation, blocked-open timeout/late-connection cleanup, durable completion journal preparation, stable completion-payload equality, atomic/idempotent completion, journal mismatch rejection, strict migration fingerprint behavior, malformed completion payload rejection (including hidden array properties, symbol keys, and array accessors), special `__proto__` object-key preservation, malformed persisted progress revision rejection, migration revision normalization, cross-tab checkpoint sequence enforcement, session-epoch replacement/revocation, recovery-state classification, recovery record-presence reporting, post-commit subscription/unsubscription behavior, retrying a failed checkpoint sequence, rejecting stale completion revisions, exact-snapshot import preconditions, refusing import with a pending completion journal, and invalid persisted progress revision handling. All 26 passed in Chromium, Firefox, and WebKit.
- The latest Chromium acceptance job completed with **93 passed, 0 failed**. All 32 Phase 100B storage tests passed.
- Local browser execution outside CI: **not performed**.
- Production integration and deployment: **not performed**.

## 6. Next engineering gates

1. Wire `web/progress-record-validator.js` to the actual bound Phase 92–98 validators in a separately reviewed integration. The reusable factory now validates progress, active-session, pending-completion, and migration record shapes and emits structured `valid`, `recoverable`, or `invalid` verdicts. It returns `unverified` when required domain callbacks are missing. Presence reporting is not itself proof of recoverability.
2. Add complete expected-revision and source-snapshot preconditions to completion and import operations.
3. Wire the implemented BroadcastChannel invalidation hint to UI refresh behavior. Messages contain no save payload and are advisory; each receiving tab must re-read IndexedDB before updating its view.
4. Specify and test rollback/downgrade behavior for older cached app/Service Worker versions.
5. Keep genuine browser quota exhaustion as an explicit unverified item; simulated quota failure is not equivalent.
6. Only after the recovery/revision/compatibility review is stable, prepare a separate integration proposal. Production cutover remains a separate user approval gate.

## Cross-tab invalidation notifications

The service now opens an optional `BroadcastChannel` scoped to the database name. A committed write emits a small invalidation message containing protocol version, database identity, sender identity, and operation name. Other service instances emit a `remote-commit` subscription event with `requiresRefresh: true`.

The message deliberately excludes progress snapshots, completion payloads, owner tokens, and record contents. A receiving tab must reread IndexedDB before acting. BroadcastChannel is advisory only: it does not grant ownership, serialize writes, establish durable state, or replace Web Locks/transaction checks. If the API is unavailable or posting fails, the service remains usable with local subscriptions; callers must refresh on focus/visibility as a fallback.

The added browser tests cover cross-instance delivery after a committed checkpoint and graceful operation with BroadcastChannel disabled. The first test now awaits the event rather than relying on a fixed sleep. These tests are present in the current branch, but their latest browser CI runs were cancelled before job execution; they are **not yet reported as passed**.
