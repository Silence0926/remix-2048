# Phase 100J — Blocked Upgrade With One Remaining Old Client

**Status:** Browser acceptance implementation candidate added; all three required CI workflows passed  
**Parent:** Phase 100I two-old-client upgrade coordination  
**Scope:** Isolated IndexedDB prototype; no production storage integration

## 1. Objective

Validate the intermediate multi-tab race where an IndexedDB upgrade notifies two old clients, one connection closes promptly, and the other remains open. The upgrade must remain blocked until the remaining connection is actually closed.

Phase 100I verifies that two old adapters independently process `versionchange` and that the upgrade completes after both release their connections. Phase 100J makes the intermediate blocked interval explicit: one close is allowed to complete, while the second is deliberately deferred by test instrumentation.

## 2. Test behavior

The browser acceptance test in `web/tests/browser/progress-storage-blocked-upgrade.spec.cjs`:

1. Creates a unique disposable version 1 database and opens two independent storage adapters.
2. Temporarily wraps `IDBDatabase.prototype.close` for that database only.
3. Allows the first old connection's native `close()` call to complete normally.
4. Defers the second old connection's native `close()` call.
5. Requests a version 2 upgrade from a third connection and observes the native `blocked` event.
6. Verifies both adapters received one `versionchange` event, and that the upgrade has not succeeded while the second connection remains held.
7. Releases the deferred native close and verifies the upgrade succeeds.
8. Restores the native method and closes test-owned adapter handles in `finally`.

The test wrapper is instrumentation only. It does not change production adapter code or bypass the browser's upgrade protocol.

## 3. Acceptance criteria

| Concern | Required evidence |
|---|---|
| Two old clients | Both independent adapters are open against the same version 1 database |
| First close | The first adapter's native connection close completes without deferral |
| Remaining old connection | The second close call is held and the upgrade remains pending |
| Native blocked state | Upgrade request emits `blocked` while the second connection remains open |
| Lifecycle notifications | Each adapter receives exactly one `versionchange` event |
| Release behavior | Upgrade succeeds after the held native close is released |
| Schema result | Database version is 2 and the test marker store exists |
| Cleanup | Native `close` is restored even when the test throws |

## 4. Safety boundaries

- Unique disposable IndexedDB database only.
- No production database or LocalStorage v2/v3 key is accessed.
- No production migration, schema cutover, data reset, automatic reopen, or deployment.
- No production runtime changes in this phase.
- Do not interpret Service Worker cache retention as database rollback.

## 5. Validation requirements

All three required workflows must pass:

- Web Game Logic Tests
- Browser Acceptance Tests
- Cross-browser Compatibility (Chromium, Firefox, and WebKit)

Automated CI is limited to the configured browser environments. Physical-device and prolonged-session testing remain separate release gates.

## 6. Validation evidence

All three required workflows passed on implementation commit `43a8bb58dc2e315900c8e1c04405f64d1cbd3c9e`:

- Web Game Logic Tests — run `47470958249`
- Browser Acceptance Tests — run `47470958188`
- Cross-browser Compatibility — run `47470958216` (Chromium, Firefox, and WebKit)

The result verifies the deterministic test fixture in the configured CI browser environments. It does not establish physical-device behavior, actual browser-managed storage eviction, or production migration readiness.

## 7. Next boundary

After this race passes, evaluate multiple simultaneous upgrade requests and explicit blocked-timeout policy as separate increments. Do not combine timeout policy with schema migration or production storage cutover.
