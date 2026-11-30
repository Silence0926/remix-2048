# Phase 51 — Persistence Fault Injection & Recovery Consistency Audit

**Branch:** `redesign/visual-foundation`  
**Scope:** canonical progression commit, pending-completion journal, active-save cleanup and repeated recovery.

## Persistence protocol reviewed

The terminal-round recovery sequence is:

1. Write the immutable pending-completion journal.
2. Commit progression to the canonical single-key version-2 envelope. If a previous verified primary exists, preserve and verify its exact bytes in the backup slot before replacing primary.
3. Clear and verify both active-round save slots.
4. Remove the pending journal and verify that it is absent.

The journal is retained until the progression commit and active-save cleanup have succeeded. The canonical envelope's `completedRoundIds` makes replay idempotent: a retry that finds the completion ID already committed does not increment statistics or add another history row.

## Fault-injection findings

### Verified safe behavior

- **Backup succeeds, canonical primary write fails:** the previous primary remains intact, its verified copy remains in backup, and the pending journal plus active-round slots remain available. Recovery blocks rather than restoring a potentially stale board.
- **Progression commits, active-save cleanup fails:** the completion ID prevents double counting on retry. The pending journal remains until both active saves are verified absent.
- **Progression commits and active saves clear, journal removal fails:** recovery remains blocked while the journal remains. A subsequent retry recognizes the committed completion ID and retries cleanup without committing the round again.
- **Storage removal reports success but leaves bytes behind:** the read-back verification detects the remaining journal and blocks recovery.
- **Repeated restart-equivalent recovery:** three consecutive recovery attempts with a transient journal-removal failure produce exactly one completed-game increment and one completion ID.

### Known bounded limitation

If the browser refuses to write the pending journal at the instant a round ends, there is no durable completion record to replay. The implementation does not commit progression without the journal. It still attempts to clear the active-round saves so that the completed board cannot be replayed as an unfinished round. In that combined failure, the round's local progression may not be recorded. This is an unavoidable durability boundary when all relevant browser storage writes are denied; the UI reports that the result could not be committed.

The version-2 progression envelope is committed by one synchronous `localStorage.setItem`. The browser API either completes the call or throws for normal quota/security failures. Compatibility mirror writes are intentionally best-effort and are not authoritative after the canonical commit succeeds.

## Phase 51 tests added

1. Successful backup preservation followed by failed canonical primary write; verify old primary, backup, journal and both active saves remain.
2. A journal removal that reports success but leaves the journal bytes; verify read-back detects it and recovery stays blocked.
3. Three repeated recovery attempts with a transient journal-removal failure; verify one statistics increment and one completion ID.

Existing regression coverage also exercises corrupt-primary/valid-backup fallback, canonical read denial, backup write denial, active-save removal failures, journal cleanup retry, invalid journals, duplicate completion IDs, legacy migration and observer/recovery-blocked write protection.

## Manual browser acceptance still required

- Force-close or terminate the browser process at each boundary: journal write, progression commit, primary active-save removal, backup active-save removal and journal removal.
- Repeat on Chrome, Edge, Firefox and Safari with normal, private and storage-restricted profiles.
- Exercise actual quota exhaustion and site-data eviction; confirm which records remain after relaunch.
- Confirm visible result messaging and recovery UX with a real browser; deterministic storage doubles cannot validate browser process durability or physical storage behavior.

**Status:** deterministic fault-injection coverage expanded. No real-browser crash, quota-exhaustion or physical-device acceptance is claimed. No application runtime code changed in Phase 51; the Service Worker cache namespace remains `remix2048-web-v30`. PR #1 remains draft and unmerged. Production remains untouched.
