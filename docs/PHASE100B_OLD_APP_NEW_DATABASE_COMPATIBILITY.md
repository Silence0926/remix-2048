# Phase 100B — Old-App / New-Database Compatibility Design

**Status:** Design gate only. No production cutover or cache-policy change is authorized.

## 1. Current facts established by source audit

- The current application reads and writes its canonical progression through LocalStorage v2/v3 envelopes.
- `web/app.js` contains no IndexedDB access and does not reference the isolated `Remix2048ProgressStorage` service.
- The isolated prototype database name is `remix2048-player-data-prototype`; its presence does not currently change the production application's selected save backend.
- The production Service Worker currently uses cache `remix2048-web-v46`, calls `skipWaiting()`, claims clients, and removes every older cache with the `remix2048-web-` prefix during activation.
- The production app registers `bindServiceWorkerRefresh()`. The first controller change is ignored as initial installation; a later controller change reloads the page so the client adopts the replacement app shell.
- A new browser acceptance test uses the actual production worker source and confirms LocalStorage and prototype IndexedDB records survive v46 → v47 → v46 worker activation. The test does not prove old app code can interpret a future IndexedDB schema.

## 2. The rollback problem

If a future app makes IndexedDB authoritative and writes only there, then a rollback to the current app is unsafe:

1. The older app does not open IndexedDB.
2. It continues reading LocalStorage v2/v3.
3. If LocalStorage was left stale, the older app can display old progress and write new LocalStorage progress over it.
4. When the newer app returns, IndexedDB and LocalStorage may contain divergent histories.
5. A Service Worker cache rollback does not roll back IndexedDB schema or reconcile save data.

Therefore, **keeping an older app-shell cache is not sufficient**. The data protocol must remain compatible across the entire rollback window.

## 3. Compatibility strategies

### Strategy A — Keep LocalStorage authoritative during the compatibility window

- New app may stage and verify IndexedDB copies.
- It continues committing canonical progress to LocalStorage using the existing v2/v3 envelope.
- IndexedDB remains a verified mirror, not the authoritative source.
- If the user opens an older app version, it reads the same canonical LocalStorage record and can continue operating.
- When the newer app returns, it compares the LocalStorage revision and exact payload against the IndexedDB copy, then reconciles the mirror.

Advantages: the existing app remains compatible; no cross-version data loss is introduced by a backend switch.

Risks: dual-store consistency must be explicit. LocalStorage and IndexedDB cannot commit atomically. A failed second write must be represented as a recoverable divergence, not a success.

### Strategy B — Dual-write with revision/fingerprint reconciliation

- The new app commits the same logical progress update to both stores.
- Each copy carries a monotonic revision, writer format/version, and a deterministic payload fingerprint.
- A write is not reported as fully synchronized until both stores are read back and verified.
- If one store commits and the other fails, the next bootstrap enters a reconciliation state and compares exact snapshots; it must not blindly choose the highest revision if the content differs.
- An older app may write only LocalStorage. The next new-app bootstrap detects that LocalStorage changed, validates its FNV envelope, and stages a new IndexedDB revision before gameplay is enabled.

Advantages: preserves an older-app fallback during a planned rollback period.

Risks: two-store partial commits, same-revision divergence, and cross-tab races require extensive testing. The IndexedDB digest alone cannot decide which source is semantically newer.

### Strategy C — IndexedDB-only cutover

- New app writes only IndexedDB.
- LocalStorage is retained read-only as a rollback snapshot.
- Older app versions must be prevented from starting gameplay once the IndexedDB authority marker exists.

This strategy is not safe with the current old app: it has no authority-marker check and does not read IndexedDB. It cannot be made safe merely by adding a marker that older code ignores.

## 4. Recommended staged sequence

1. **Compatibility release:** ship an app version that understands the storage-authority marker and can detect an unsupported future format before enabling gameplay. Do not migrate or change the authoritative backend in this release.
2. **Verified mirror:** add IndexedDB mirror writes while LocalStorage remains authoritative. Keep the original LocalStorage v2/v3 envelope and its exact FNV-1a verifier.
3. **Rollback acceptance:** test old app → new app → old app → new app with edits made in both versions, including two tabs, interrupted writes, browser restarts, and offline transitions.
4. **Cutover candidate:** only after the rollback matrix passes, make IndexedDB authoritative behind an explicit, versioned migration gate. Preserve LocalStorage as a recovery snapshot throughout the announced rollback period.
5. **Retirement:** remove LocalStorage writes and old app-shell caches only in a later release after the rollback window expires and export/restore has been verified.

The precise dual-write ordering and conflict policy remain an implementation decision. Do not begin the cutover candidate until those semantics are specified and tested.

## 5. Required conflict model

For each store, preserve:
- storage format and schema version;
- progress revision;
- last completion ID;
- canonical payload fingerprint;
- writer application version;
- last successful verification outcome.

On bootstrap:

| Condition | Required behavior |
|---|---|
| Same revision, same fingerprint | Treat copies as equivalent |
| Higher revision, valid domain data and matching digest | Candidate for reconciliation, subject to writer/version policy |
| Same revision, different fingerprint | Explicit conflict; block automatic overwrite |
| LocalStorage newer, valid FNV envelope | Revalidate and stage into IndexedDB before gameplay |
| IndexedDB newer, valid SHA-256 descriptor and domain payload | Restore/mirror to LocalStorage only under an approved compatibility policy |
| Either store unreadable or both copies invalid | Fail closed; preserve raw records and offer export/recovery |
| Completion journal pending | Recover the journal before enabling gameplay |

A revision number alone is not proof that two payloads are equivalent or that the higher revision should win.

## 6. Service Worker policy

- Retaining the previous app-shell cache helps with network-independent rollback, but it does not provide database compatibility.
- The current worker deletes old caches on activation. The v46 → v47 → v46 acceptance test confirms that rollback can repopulate the old cache while online, but the previous cache is not available for offline rollback.
- A future retention policy must define the exact cache window and cleanup trigger. Do not change production cache behavior until a separate acceptance test and release review are complete.
- The current app reloads on replacement-worker controller changes after its initial claim. Test this behavior with the actual production worker in both online and offline cases before cutover.

## 7. Mandatory exit criteria

- [ ] A versioned storage-authority marker and minimum-compatible-app policy are specified.
- [ ] Old app/new app round-trip tests cover real edits in both versions.
- [ ] Same-revision divergence and interrupted dual-write recovery are tested.
- [ ] Completion journal and active-session recovery work across app versions.
- [ ] Two-tab ownership and browser restart cases pass.
- [ ] Service Worker update and rollback tests include active gameplay and offline transitions.
- [ ] LocalStorage export/restore is proven before any legacy cleanup.
- [ ] Actual browser quota exhaustion is tested.
- [ ] Production integration remains behind a separate explicit approval gate.

## 8. Explicit non-goals

This document does not change `web/app.js`, the production Service Worker, the current LocalStorage authority, IndexedDB production usage, or any deployed save. It records the compatibility constraints that must be solved before those changes are proposed.
