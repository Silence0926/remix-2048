# Phase 97 — Persistence Boundary and Data Durability Audit

**Status:** Audited and documented  
**Branch:** `redesign/visual-foundation`  
**Audited application baseline:** `12e553747fa0f53e374068cfe284cc828787d028`

## 1. Purpose

Define precisely what Remix 2048 persists, where it is persisted, what recovery mechanisms exist, and which forms of browser or device data loss remain outside the application's control.

The goal is to avoid describing browser-managed storage as permanent storage and to distinguish a recoverable application interruption from loss of the browser profile itself.

## 2. Persistence inventory

| Data class | Current location | Purpose | Recovery characteristics |
|---|---|---|---|
| Active round primary | `localStorage: remix2048_active_session_v1` | Latest unfinished board and mode state | Restored after reload/restart if valid |
| Active round backup | `localStorage: remix2048_active_session_backup_v1` | Previous verified active-round snapshot | Used when primary is invalid or unavailable |
| Progress primary | `localStorage: remix2048_progress_v2` | Canonical personal statistics, history, achievements, completion IDs and records | Validated by schema/checksum/revision |
| Progress backup | `localStorage: remix2048_progress_v2_backup` | Last-known-good progression envelope | Used when primary is damaged or older |
| Pending completion journal | `localStorage: remix2048_pending_completion_v1` | Completion intent that must survive interrupted finalization | Replayed idempotently on next owner startup |
| Legacy compatibility mirrors | `localStorage: remix2048_stats_v1`, `remix2048_history_v1`, `remix2048_achievements_v1`, `remix2048_best` | Backward compatibility with older versions | Degraded salvage only when canonical copies are unavailable/invalid; never silently promoted over damaged canonical data |
| Preferences / client settings | `localStorage` keys such as theme, mute, player name, client ID and optional API base | UI and optional service compatibility | Best-effort; not part of canonical progression transaction |
| Offline application shell | Service Worker Cache Storage, cache namespace `remix2048-web-` | Cached HTML, CSS, JS, config, manifest and icons | Supports offline app-shell loading; does not contain player progress |
| Portable backup | User-downloaded JSON file | Independent copy of active round and personal progression | Independent only after the user stores it outside the browser profile/device |

The canonical progress envelope carries a schema version, monotonic revision, checksum and data payload. Active-round snapshots carry a checksum and are validated before restoration.

## 3. Lifecycle persistence

The application attempts to preserve the active round at normal gameplay boundaries and during browser lifecycle transitions:

- Game mutations save the active-round snapshot.
- Timed mode reconciles its absolute deadline when visibility changes and when the document resumes.
- `visibilitychange`, `resume`, `pagehide` and `freeze` handlers attempt to persist the active round and stop timer polling as appropriate.
- `pagehide` releases the active Web Lock so another tab can later request ownership.
- A pending completion journal remains authoritative until progression is committed, both active-round copies are cleared and the journal removal is verified.

These handlers are best-effort lifecycle hooks. They improve ordinary tab suspension and browser shutdown behavior but cannot guarantee execution during process termination, OS crash, power loss, or forced task killing.

## 4. Browser storage protection

The Local save protection panel uses the browser's Storage Manager APIs when available:

- `navigator.storage.persisted()` checks whether the browser currently reports persistent storage for the origin.
- `navigator.storage.persist()` requests persistent storage.
- `navigator.storage.estimate()` provides approximate usage and quota figures.

A granted persistent-storage request reduces the risk of automatic eviction under browser storage pressure. It does not make data immutable and does not prevent the user from clearing site data, deleting the browser profile, uninstalling the browser, or losing the device.

Usage/quota estimates are approximate and browser-dependent. They are not a guarantee that the next write will succeed.

## 5. Service Worker and Cache Storage boundary

The Service Worker caches only the application shell and static assets:

- root/navigation response;
- `index.html`;
- `styles.css`;
- `app.js`;
- `config.js`;
- web manifest;
- application icons.

The worker treats Cache Storage as an optimization. Cache failures fall back to network where possible; an offline navigation falls back to the cached app shell if available. If neither network nor cached shell is available, the request returns an offline error response.

**Cache Storage is not a save backup.** Deleting or evicting the application cache may remove offline capability without necessarily deleting localStorage progression. Conversely, retaining the application cache does not restore lost localStorage progress.

## 6. Recovery and loss matrix

| Event | Expected behavior | Recovery boundary |
|---|---|---|
| Normal reload | Restore a valid active round and canonical progress | Supported and browser-tested |
| Tab close / new tab | Web Lock releases; next owner can recover pending completion | Supported and browser-tested |
| Full browser process close/relaunch with same profile | Pending journal recovers once; old completed board is not reopened | Supported by persistent-profile Chromium test |
| Storage quota exhaustion during completion | Keep pending journal; block unsafe continuation; retry recovery when writes work | Supported and browser-tested |
| Canonical primary corruption | Select verified backup if valid | Supported and unit/browser-tested |
| Both canonical copies invalid | Fail closed; legacy data is degraded recovery reference only | Supported and browser-tested |
| External same-origin canonical mutation | Owner receives storage event and blocks further mutation | Supported and browser-tested for clear/remove/overwrite |
| User clears site data | Fresh profile; do not resurrect stale legacy values | Expected behavior tested with localStorage clear |
| Automatic browser eviction | May lose localStorage and/or Cache Storage according to browser policy | Not preventable with certainty; persistent storage request only reduces risk |
| Browser profile deletion / disk loss / device loss | Local browser data may be unrecoverable | Requires a portable backup stored elsewhere |
| OS crash / power loss during write | Last durable browser state is browser/platform-dependent | Not guaranteed by this application |
| Arbitrary non-cooperating concurrent writer | Revision/snapshot checks narrow races, but localStorage has no atomic compare-and-swap | Not database-grade serializability |

## 7. Actual guarantees

The application can make these bounded claims:

1. **Verified local save** means the application could read and validate a canonical save at the time of inspection. It does not mean the browser has permanently flushed it to physical media.
2. **Recovery copy active** means a validated backup envelope was selected because the primary was unavailable or invalid.
3. **Persistent storage granted** means the browser reported a persistent-storage grant for this origin. It reduces automatic eviction risk; it is not protection against user deletion or device loss.
4. **Portable backup exported** means a JSON file was generated. It becomes an independent recovery copy only if the user keeps it outside the same browser profile and preferably outside the same device.
5. **Offline available** means the Service Worker can serve its cached app shell. It says nothing about whether personal progress remains intact.

## 8. Architecture assessment

The current design is reasonable for a lightweight offline puzzle game:

- localStorage is simple, synchronous and broadly available;
- canonical envelopes, checksums, backup slots and a pending journal provide application-level recovery;
- Web Locks serialize cooperating tabs;
- Cache Storage supports offline shell delivery;
- portable JSON export provides an independent user-controlled recovery path.

However, localStorage does not provide multi-key transactions or atomic compare-and-swap. Phase 95 added expected-revision and raw-snapshot checks, but a non-cooperating writer can still race in the small interval between the final check and the following write.

### Future option: IndexedDB transaction boundary

If stronger write atomicity becomes a product requirement, evaluate moving canonical progression, active-session snapshots and the completion journal into IndexedDB. IndexedDB is built into supported browsers and offers transactional read/write scopes. A migration must preserve the current localStorage data, checksums, revision history, portable backup compatibility, offline operation and rollback path. Do not delete or stop reading legacy localStorage keys until migration and recovery tests prove safe.

No storage-engine migration is performed in this phase.

## 9. Repository / release state

- This phase is an audit and documentation record; no runtime code was changed.
- Changes are on `redesign/visual-foundation`.
- PR #1 remains open and draft.
- No merge was performed.
- No production deployment was performed.
