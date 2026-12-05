# Phase 100I — Multi-Tab IndexedDB Upgrade Coordination

**Status:** Browser acceptance implementation candidate added; all three required CI workflows passed  
**Parent:** Phase 100H in-flight transaction lifecycle validation  
**Branch:** `phase100i/multi-tab-upgrade-coordination`  
**Scope:** Isolated IndexedDB prototype; no production storage integration

## 1. Objective

Specify and then validate the behavior of two already-open legacy clients when a third context requests an IndexedDB schema upgrade.

Phases 100F–100H establish the single-connection lifecycle contract, edge cases, and an in-flight transaction case. This increment addresses the multi-connection coordination boundary: an upgrade must not complete while either old connection remains open, and each old adapter must independently close and enter its terminal `versionchange` state after receiving the browser event.

## 2. Browser fixture and implementation candidate

Use one uniquely named disposable database per test:

1. Create schema version 1 with the expected `records` object store.
2. Open two independent storage adapters, representing two old application tabs.
3. Verify both adapters report `open`.
4. From a third IndexedDB connection, request version 2 and add a test-only marker object store.
5. Observe the upgrade request's `blocked` event while the old connections remain open.
6. Verify both adapters receive exactly one `versionchange` lifecycle event and close their own connections.
7. Await the upgrade request's success and verify the database is version 2 with the marker store.
8. Verify both old adapters remain in `versionchange` and reject subsequent reads with `STORAGE_VERSION_CHANGED`.

The test must not manually close either adapter to make the upgrade pass; the browser event handler under test must release both connections.

## 3. Acceptance criteria

| Concern | Required evidence |
|---|---|
| Two independent old clients | Two separately created adapters are open against the same version 1 database |
| Upgrade coordination | The upgrade request is observed as blocked while old connections are live |
| Per-client lifecycle | Both adapters independently receive one event with `oldVersion: 1`, `newVersion: 2`, and `action: "connection-closed"` |
| Connection release | Upgrade succeeds only after both old connections have processed the lifecycle event and closed |
| New schema | Upgraded database reports version 2 and contains the marker store |
| Stale-client safety | Both old adapters reject later operations with `STORAGE_VERSION_CHANGED` |
| No duplicate notifications | Each adapter emits exactly one lifecycle event |

## 4. Failure and race cases to keep separate

The initial implementation test should remain deterministic and focused on two live connections. Do not conflate it with these separate cases:

- One old client explicitly closes before the upgrade request begins.
- One client closes while the upgrade request is already blocked.
- One client's lifecycle callback throws.
- A blocked timeout expires while another old client remains open.
- Two independent upgrade requests compete for schema versions.
- A client attempts to reopen after the upgrade.

Each case requires its own acceptance criteria and must not be simulated by deleting or resetting production data.

## 5. Safety boundaries

- Use a unique disposable database name and test-owned records only.
- No production database name or LocalStorage v2/v3 key may be accessed.
- No production migration, schema cutover, automatic reopen, or retry.
- No database deletion/reset by application code.
- Do not weaken or bypass the browser's native `blocked` / `versionchange` coordination.
- Do not treat Service Worker cache rollback as database schema rollback.

## 6. Validation requirements

The implementation candidate must pass all three required workflows:

- Web Game Logic Tests
- Browser Acceptance Tests
- Cross-browser Compatibility (Chromium, Firefox, and WebKit)

A passing automated matrix is limited to the tested browser environments. Real-device behavior, prolonged sessions, and production migration remain separate gates.

## 7. Validation evidence

All three required workflows passed on commit `01455a5cdad9e306b10343d12e748247c59feea0`:

- Web Game Logic Tests — run `47468964779`
- Browser Acceptance Tests — run `47468964798`
- Cross-browser Compatibility — run `47468964783`

The compatibility workflow covers the configured Chromium, Firefox, and WebKit jobs. This evidence applies to the automated test fixture only; it does not establish physical-device behavior, prolonged real-world use, or production migration readiness.

## 8. Next boundary

The next increment should test a blocked upgrade where one old connection closes promptly and another remains open, and verify the upgrade cannot complete until the remaining connection closes. Production LocalStorage-to-IndexedDB migration must remain a separately designed and explicitly approved project. Production LocalStorage-to-IndexedDB migration must remain a separately designed and explicitly approved project.
