# Phase 100B — Asynchronous Progress Integrity Integration Design

**Status:** Partially implemented in the isolated storage service. The production app remains disconnected; cutover is not authorized.

## 1. Objective

Integrate the versioned `remix2048-stable-json-v1` SHA-256 descriptor into IndexedDB without:
- changing the legacy LocalStorage FNV-1a algorithm;
- awaiting Web Crypto while an IndexedDB transaction is open;
- accepting a stale digest after a write by an older application version;
- losing a known-good backup when the primary record fails validation;
- allowing a stale writer to overwrite a newer progress revision.

## 2. Integrity scope and record shape

The digest input is the complete normalized progress record, including `revision` and optional `lastCompletionId`, but excluding the integrity descriptor itself.

The stored record should remain separable into:
- `progress`: domain payload plus revision and completion identity;
- `integrity`: algorithm, canonicalization ID, and SHA-256 digest.

The progress and integrity descriptor must be committed atomically. The progress backup and its descriptor must also be committed atomically.

Pending completion journals should receive their own digest in a later sub-step; they continue to require domain validation even when their digest is valid.

## 3. Write protocol — prepare outside, commit inside

1. Read the current verified progress and revision.
2. Apply the domain operation in memory to construct the exact next progress record.
3. Calculate the SHA-256 descriptor before opening the IndexedDB readwrite transaction.
4. Open one readwrite transaction.
5. Re-check owner token/session epoch and compare the current revision with the expected revision.
6. If the revision differs, abort with a conflict. The caller must re-read, recompute the candidate record, and calculate a new digest.
7. If the revision matches, write the previous progress plus its existing descriptor to the backup pair, then write the next progress plus its new descriptor.
8. Resolve only after the transaction's `complete` event.

The transaction must never await `crypto.subtle.digest`. The digest is bound to the exact revision and payload that the transaction will write.

## 4. Read and recovery protocol

1. Read primary progress, primary integrity, backup progress, and backup integrity.
2. Verify each digest asynchronously outside any IndexedDB transaction.
3. Run the existing application domain validator on each digest-valid candidate.
4. Select the newest valid candidate using the current recovery precedence.
5. If primary digest or domain validation fails but backup passes both, recover from backup and report that recovery occurred.
6. If both existing copies fail, return an explicit invalid/corrupt state. Never silently initialize an empty profile over existing invalid records.
7. If a digest descriptor is missing on a record written by a version that requires it, treat the record as unverified/legacy according to an explicit compatibility policy. Do not assume it is valid.
8. If an older application version changes progress but leaves an old digest descriptor behind, the new app must detect the mismatch and use the verified backup/recovery path.

The existing synchronous `classifyRecords` helper must be replaced or supplemented by an asynchronous integrity-aware classifier. The public read/inspect API must not return `valid` before digest verification completes.

## 5. Completion finalization

The completion adapter already returns the post-round `completion.progress` and its `expectedRevision`.

Before the finalization transaction:
- derive the exact next record, including `lastCompletionId` and `revision = expectedRevision + 1`;
- calculate the digest for that exact record.

Inside the transaction:
- validate the owner;
- validate the pending journal identity and payload;
- compare the current revision to `expectedRevision`;
- write current progress + descriptor to backup;
- write next progress + descriptor;
- clear pending completion and active-session primary/backup records;
- resolve only after transaction completion.

A retry after a successful commit but before caller acknowledgement must be idempotent through `lastCompletionId` and the completion ID set. A stale digest must never be reused for a different revision.

## 6. Migration finalization

For a staged legacy migration:
1. Verify the source LocalStorage envelope using the exact legacy FNV-1a algorithm.
2. Build `baseProgress` with the validated source revision.
3. Calculate the IndexedDB SHA-256 descriptor for that base record.
4. Prepare the post-round completion journal and its own integrity descriptor if/when journal hashing is introduced.
5. In one migration transaction, verify the migration lease and empty target, then write base progress + descriptor, optional validated session records, pending completion, and migration metadata.
6. After migration commits, use the regular completion finalization protocol to calculate and write the post-round record + descriptor.
7. Keep all LocalStorage source keys unchanged during the rollback window.

The migration and completion transactions must never store the post-round payload as the base record before finalization.

## 7. Backward compatibility and schema policy

- Keep legacy FNV verification for LocalStorage v2/v3 envelopes.
- Do not silently treat old IndexedDB records with no descriptor as SHA-256 verified.
- Use additive schema evolution; no destructive store deletion or data rewrite during activation.
- Preserve backup pairs and migration metadata through the rollback window.
- Old app versions may ignore the new integrity metadata, but a subsequent new app must detect stale descriptors and recover safely.
- If this compatibility cannot be proven, block the cutover rather than weakening verification.

## 8. Required tests

- Digest creation and verification for progress with revision and completion identity.
- Primary valid / backup valid; primary digest invalid / backup valid; both invalid.
- Primary valid digest but invalid domain payload; backup recovery.
- Missing descriptor on a legacy record; unknown algorithm and canonicalization ID.
- Older app write leaves stale descriptor; new app detects mismatch.
- Concurrent write changes revision after digest preparation; transaction aborts and caller recomputes.
- Completion finalization writes matching digest and increments revision exactly once.
- Retry after commit-before-ack does not increment a second time.
- Migration writes base digest and journal atomically; completion finalization writes post-round digest.
- No Web Crypto await occurs inside an IndexedDB transaction.
- All storage-engine tests pass in Chromium, Firefox, and WebKit.

## 9. Explicit non-goals

This design does not claim that a digest prevents malicious same-origin script execution, protects secrets, encrypts data, or authenticates a user. It is a versioned corruption-detection layer. Authentication, confidentiality, and hostile-origin threat models require separate controls.


## 10. Implementation checkpoint — isolated service

The isolated service now exposes two asynchronous read paths when the SHA-256 module is supplied (or loaded as `Remix2048ProgressIntegrity`):

- `inspectVerified()` — reads the record set, verifies primary and backup progress descriptors outside IndexedDB transactions, and reports the integrity status and selected recovery source.
- `readVerifiedProgress()` — returns a domain-validated, digest-verified progress record; distinguishes verified, legacy-unverified, recoverable, invalid, and unverified outcomes. A missing descriptor is never labelled SHA-256 verified.

The service now calculates digests before opening write transactions and commits descriptors atomically with progress for:

- validated legacy migration;
- round completion finalization, including the previous progress backup;
- portable save replacement, including the previous progress backup.

Completion retries remain idempotent: an already-applied completion skips digest preparation for a second revision and returns the existing completion result. The readwrite transaction checks both the expected revision and the exact source-progress snapshot before writing the precomputed digest. This also rejects an older writer that changes payload bytes without advancing the revision. No Web Crypto promise is awaited while an IndexedDB transaction is active.

### Compatibility and remaining gates

- Existing synchronous `inspect()` and `readProgress()` remain for compatibility and do not claim SHA-256 verification. New callers must use the asynchronous verified methods when the integrity policy is enabled.
- Records without a descriptor are surfaced as `legacy-unverified`, not silently upgraded to verified. The production app must explicitly choose and test its legacy-read/cutover policy.
- The digest module must be loaded and injected in the preview/integration harness. It has not been added to the production page's script chain, and `web/app.js` is unchanged.
- Active-session snapshots and pending completion journals still rely on their existing domain validators; this checkpoint hashes progress records only.
- Cross-browser CI must pass on the final branch head before this implementation checkpoint is accepted. Physical-device testing and real browser quota exhaustion remain separate gates.
