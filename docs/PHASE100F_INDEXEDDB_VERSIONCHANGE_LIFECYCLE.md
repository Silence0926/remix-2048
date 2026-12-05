# Phase 100F — IndexedDB Version-Change Lifecycle Design

**Status:** Isolated implementation candidate with browser regression coverage. No production storage cutover, schema upgrade, or user-data mutation.
**Parent:** Phase 100D compatibility requirements and Phase 100E VersionError classification.
**Branch:** `phase100f/indexeddb-versionchange-lifecycle`
**Baseline:** `9a5446000992841fae1f97173b3f96db53fa43ca`

## 1. Objective

Make an already-open IndexedDB connection respond safely and observably when another client requests a schema-version change. Phase 100E distinguishes an old client opening a database that is already newer (`VersionError`). This phase addresses the complementary live-connection case: an existing client receives `IDBDatabase.versionchange` because another tab or application instance is attempting an upgrade.

The current prototype closes the connection but reports the generic `unavailable` state. That loses the reason for closure and gives callers no explicit lifecycle event to stop work, explain the condition, or request a controlled reload.

## 2. Audited current behavior

In `web/progress-storage.js`:

- `db.onversionchange` closes the database connection.
- The in-memory `db` reference is cleared.
- The service state is set to `unavailable`.
- There is no dedicated version-change event for subscribers.
- Later operations fail through the generic `STORAGE_CLOSED` path because no connection remains.

The service already has an `onStateChange` callback and a separate `subscribe()` mechanism for data-change notifications. These channels must remain semantically distinct.

## 3. Proposed lifecycle contract

### 3.1 State

Add a distinct terminal connection state for the current connection instance:

```text
ready -> versionchange -> closed
```

The state must not imply that the database itself is corrupt or unavailable. It means this connection was deliberately closed to permit a schema upgrade.

The service must not automatically reopen using the old requested schema version. A later explicit `open()` may still fail with `STORAGE_VERSION_MISMATCH` if the database has since been upgraded.

### 3.2 Event

Emit one connection lifecycle event through the existing state callback and/or a dedicated lifecycle callback:

```js
{
  type: "versionchange",
  oldVersion: event.oldVersion,
  newVersion: event.newVersion,
  databaseName,
  action: "connection-closed"
}
```

Requirements:

- Preserve `oldVersion` and `newVersion` exactly as supplied by the browser; `newVersion` may be `null` when the database is being deleted.
- Notify at most once for a given connection.
- Close the connection promptly.
- Clear the service's live connection reference.
- Do not broadcast user data or infer that the upgrade succeeded.
- Keep data-change subscribers separate from connection lifecycle notifications.

### 3.3 Operation behavior after version change

Once the connection is closed due to version change:

- No read or write operation may proceed on the stale connection.
- Reject subsequent operations with a stable typed error such as `STORAGE_VERSION_CHANGED`, rather than the misleading `STORAGE_CLOSED`.
- Do not delete the database, downgrade it, or create a replacement.
- The application layer should stop progress mutations and offer a controlled reload/update path.
- Existing LocalStorage v2/v3 production data remains untouched.

### 3.4 Idempotence and races

The handler must be safe if:

- `versionchange` arrives while a read or write transaction is in flight;
- the caller invokes `close()` at nearly the same time;
- multiple lifecycle notifications are observed;
- a blocked upgrade later succeeds after this connection closes;
- the database is deleted (browser event `newVersion === null`).

The connection-close transition must be idempotent. No callback should be allowed to throw into the browser event handler or prevent the connection from closing.

## 4. Acceptance test matrix

| Scenario | Expected result |
|---|---|
| Open v1, second client requests v2 | First client receives one version-change event and closes its connection |
| Event contains old/new versions | Exact browser-provided values are exposed |
| New version is null | Event is classified as database deletion request; connection still closes |
| Operation attempted after version change | Typed `STORAGE_VERSION_CHANGED`; no request is issued |
| Explicit close races with versionchange | No uncaught exception; connection closes once |
| Versionchange during an active transaction | Transaction outcome is reported honestly; no false commit is emitted |
| New client upgrade remains blocked by another tab | Old connection closure allows upgrade to proceed; blocked handling remains authoritative |
| Old client reopens after successful upgrade | `STORAGE_VERSION_MISMATCH`; no database deletion or data reset |
| Lifecycle callback throws | Connection still closes and internal state remains consistent |
| BroadcastChannel unavailable | Version-change handling still works; no dependency on cross-tab messaging |

## 5. Non-goals

This phase does not:

- change the database name or requested schema version;
- add a migration registry or perform schema migrations;
- connect IndexedDB to `web/app.js`;
- change production LocalStorage v2/v3 behavior;
- implement a user-facing reload dialog;
- delete or rewrite any stored records;
- change Service Worker cache retention or rollback policy;
- authorize merge, deployment, or release.

## 6. Implementation candidate

Implemented on the follow-up branch:

- Added an optional `onLifecycleEvent` callback, separate from data-change subscriptions.
- On native `versionchange`, the service detaches and closes the live connection, transitions to `versionchange`, and emits the browser-provided old/new versions plus database identity.
- Operations attempted while in the `versionchange` state reject with `STORAGE_VERSION_CHANGED`.
- Exceptions thrown by the lifecycle consumer are contained and cannot prevent connection closure.
- Added browser tests for a real v1→v2 upgrade, event payload, stale-operation rejection, and callback failure isolation.

The implementation does not automatically reopen the database, migrate records, or change the requested database version. The implementation candidate's three required GitHub Actions workflows passed on commit `17d01b625a817bf4d3277554bd3c1bfc366caa6e`: Web Game Logic Tests (run `47462691805`), Browser Acceptance Tests (run `47462691740`), and Cross-browser Compatibility (run `47462691738`). This is automated CI evidence, not real-device acceptance.

## 7. Exit criteria

The design may proceed to implementation only when:

1. Lifecycle state and error semantics are stable and documented.
2. The version-change event is distinct from data-change subscription events.
3. Race behavior is covered by deterministic browser tests.
4. A stale connection cannot silently continue reads or writes.
5. The old-client/new-database path still fails closed through Phase 100E's `STORAGE_VERSION_MISMATCH`.
6. The existing LocalStorage production path remains unchanged.
7. All relevant Web logic, browser acceptance, and Chromium/Firefox/WebKit compatibility workflows pass.

## 8. Safety decision

Phase 100F is a lifecycle-safety increment only. It does not authorize production adoption of IndexedDB. LocalStorage v2/v3 remains the production save source until a separately reviewed migration, rollback, and acceptance plan is implemented and explicitly approved.
