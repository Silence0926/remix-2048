# Phase 56 — Runtime Lifecycle & Recovery Consistency Audit

## Scope

Review the app's long-running browser lifecycle and update boundaries:
- Timed-mode behavior when a document becomes hidden or visible.
- Timer generation and stale queued interval callbacks.
- freeze, resume, pagehide, and BFCache pageshow ownership transitions.
- Service Worker install, activation, cache versioning, client claiming, and controller-change reload.

## Finding: hidden-tab timer polling

Before this phase, the document visibility handler reconciled Timed mode against its absolute wall-clock deadline and saved the active session, but it did not stop the one-second interval when the tab became hidden. Background throttling does not guarantee that an interval stops; it can continue waking periodically and attempting local persistence.

### Change delivered

Remix2048Web.handleVisibilityChange() now centralizes this transition:

1. Ignore non-Timed, paused, completed, or non-owner sessions.
2. Reconcile remaining time from the existing absolute timerDeadline.
3. Persist the reconciled active-round snapshot.
4. When hidden, stop the polling interval and invalidate any queued callback through the existing timer-generation token.
5. When visible, restart one interval only if no interval is already active.

The wall-clock deadline continues to advance while hidden. Hiding a tab does not pause or refund Timed mode. If the deadline expires in the background, the next visibility reconciliation ends the round.

## Service Worker and cache consistency review

- The app shell uses a versioned cache namespace; this phase advances it to remix2048-web-v33 because app.js changed.
- Install precaches the declared app shell and requests immediate activation in the install lifetime.
- Activation deletes only stale caches sharing the app's remix2048-web- namespace, then claims clients.
- The page attaches its one-shot controllerchange reload handler before calling register().
- Cache Storage open/read/write failures remain best-effort and do not prevent a successful network response.
- Offline navigation can use the cached shell only when Cache Storage remains readable.
- Preview deployment uses its separate preview cache namespace and scope.

No Service Worker algorithm change was required in this phase.

## Session ownership and lifecycle review

- pagehide attempts a final save and releases the Web Lock even if persistence fails; this avoids retaining an exclusive lock after the page is being discarded.
- BFCache restoration only retries ownership when pageshow.persisted is true and the previous state was released.
- Ownership initialization uses a generation token so a late lock acquisition from an obsolete lifecycle attempt is released rather than becoming a second owner.
- BroadcastChannel remains advisory. It cannot promote an observer to owner or replace Web Locks.
- Timed mode uses an absolute deadline, so operating-system sleep and background throttling do not grant extra time when the system clock remains trustworthy.

## Automated verification

Two new app-engine regression tests cover:
- Hidden document: deadline reconciliation, active-session save, and interval shutdown.
- Visible document: deadline reconciliation, active-session save, and exactly one timer restart when no interval exists.

Service Worker lifecycle fixtures now expect v33 and verify cleanup of v25–v32 while preserving unrelated caches.

## Limitations / acceptance still pending

The deterministic Node.js VM suite does not establish:
- Real browser timer throttling or measurable battery impact.
- Browser-specific Service Worker activation and old-page/new-worker timing.
- Actual Cache Storage eviction/quota behavior.
- Real BFCache restoration, abrupt process termination, or multi-tab Web Locks scheduling.
- Chrome, Edge, Firefox, Safari, Android, iOS, or iPadOS interactive acceptance.

No real-browser or physical-device QA is claimed. Backend and legacy leaderboard compatibility files remain untouched. PR #1 remains draft/unmerged; production root remains unchanged.
