# Phase 50 — Session Lifecycle & Recovery Stress Audit

**Branch:** `redesign/visual-foundation`  
**Scope:** deterministic lifecycle, Web Locks handoff, timed-mode recovery and persistence-boundary audit.

## Findings

### 1. Page lifecycle and lock ownership

- The active tab persists its current round on `pagehide`, announces an owner-release event when BroadcastChannel is available, releases its Web Lock, marks its local ownership as `released`, and increments the initialization generation.
- A BFCache-restored page requests ownership again only when `pageshow.persisted` is true and its prior state is `released`.
- Reacquisition is not guaranteed. If another tab acquired the exclusive Web Lock while this page was in the back/forward cache, this page must remain read-only.
- Ordinary navigation/reload creates a new application instance and follows the normal lock-acquisition and recovery path.

### 2. Timed mode and suspension

- Timed mode uses an absolute `timerDeadline`; interval callbacks are display/update triggers, not the source of elapsed-time truth.
- Visibility, freeze, resume and pagehide hooks reconcile the clock against the deadline and persist the remaining-time snapshot when possible.
- Startup recovery subtracts elapsed wall-clock time since `savedAt`. An expired recovered round is discarded through the verified active-save cleanup path.
- A long system-sleep gap therefore cannot grant extra time, provided the browser's wall clock remains trustworthy.
- System clock changes are a platform limitation: wall-clock deadlines can be affected if the operating system clock is manually moved while a round is active.

### 3. Persistence boundary

- `pagehide` cannot guarantee that a final storage write succeeds. The browser may be closing, storage may be unavailable, or quota/security restrictions may reject the write.
- The implementation still releases the Web Lock during pagehide. Retaining a lock across a page being discarded is not a safe recovery strategy; the browser controls document and lock lifetime.
- Normal gameplay saves synchronously after state-changing operations and maintains a best-effort backup. If the final lifecycle save fails, the last verified snapshot may be older than the final in-memory state.
- This is a bounded last-write-loss risk, not evidence of split-brain ownership. It must remain documented until real-browser crash and storage-failure testing is completed.

## Phase 50 automated coverage added

1. 32 consecutive lock handoff rounds, each with eight simultaneous contenders; exactly one owner is accepted per round.
2. Reacquisition by the same released coordinator after the previous lock request has fully settled.
3. Pagehide releases ownership even if the final persistence attempt reports failure.
4. Timed mode correctly expires after a simulated three-hour system-sleep gap against a 90-second deadline.

These tests use deterministic Web Locks and clock doubles. They do not simulate browser scheduling, actual BFCache eviction, operating-system sleep, browser process termination, or real storage quotas.

## Manual acceptance still required

- Chrome and Edge: close/reopen, reload, back/forward BFCache, rapid two-tab alternation.
- Two or more real tabs: repeatedly open/close and navigate while verifying one writable owner at a time.
- Timed mode: background for short and long periods, freeze/resume, system sleep/wake, and verify the deadline.
- Storage denial/quota during pagehide and during normal gameplay; compare primary and backup snapshots after reload.
- Repeat on Firefox and Safari where Web Locks and lifecycle behavior differ.

**Status:** deterministic stress coverage expanded; no real-browser or physical-device acceptance is claimed. No production files were changed in this audit. No production deployment or PR merge is authorized.
