# Phase 100B — IndexedDB Progress Integrity v1

**Status:** Standalone integrity primitive and browser contract tests implemented. It is not yet written into IndexedDB records or used by the production application.

## Purpose and threat model

The existing LocalStorage progress envelope uses the application's legacy 32-bit FNV-1a checksum over `JSON.stringify(payload)`. That exact algorithm and serialization behavior remain the compatibility verifier for reading v2/v3 LocalStorage data. Do not replace or reinterpret it during migration.

New IndexedDB records need a versioned integrity representation that is independent of legacy property insertion order. The new primitive uses Web Crypto SHA-256 over a canonical JSON representation.

This digest is for accidental corruption and inconsistent-record detection. It is **not** authentication, encryption, or protection against malicious same-origin JavaScript or a compromised browser profile.

## Current module

- Source: `web/progress-integrity.js`
- Browser API: `window.Remix2048ProgressIntegrity`
- `stableStringify(record)`
- `createProgressIntegrity(record)`
- `verifyProgressIntegrity(record, integrity)`

The caller passes the complete progress record to be protected, including its revision and optional `lastCompletionId`, but excluding the `integrity` descriptor itself. This prevents self-referential hashing.

## Version 1 representation

```json
{
  "algorithm": "SHA-256",
  "canonicalization": "remix2048-stable-json-v1",
  "digest": "<64 lowercase hexadecimal characters>"
}
```

### Canonicalization

- Object keys are sorted lexicographically at every nesting level.
- Array order is preserved.
- Strings are encoded as UTF-8.
- Finite JSON numbers, booleans, and null are supported.
- Undefined, functions, symbols, BigInt, non-finite numbers, cyclic structures, sparse arrays, array accessors, object accessors, and non-plain object instances are rejected.
- Dates and other class instances must be converted to explicit JSON data by the domain layer before hashing.
- Unicode strings are hashed exactly as supplied; no Unicode normalization is applied.

The canonicalization identifier is part of the descriptor. Any future change to these rules requires a new identifier and compatibility handling.

## Failure behavior

- Missing Web Crypto SHA-256 or TextEncoder support rejects with `PROGRESS_INTEGRITY_UNAVAILABLE`.
- Unsupported data rejects with `PROGRESS_INTEGRITY_INVALID_DATA`.
- Digest computation errors reject with `PROGRESS_INTEGRITY_FAILED`.
- Unknown algorithm/canonicalization identifiers or a digest mismatch return `false` from verification.

There is no silent fallback to FNV or another weaker digest.

## Integration requirements before use

The current record validator and storage classification API are synchronous. Web Crypto digest verification is asynchronous. Therefore, the integrity primitive must **not** be attached to records until the service has an explicit asynchronous prepare/verify path.

Required follow-up design:
1. Calculate the digest before opening the IndexedDB readwrite transaction.
2. Store the descriptor alongside the progress record in the same transaction as the record write.
3. Verify the digest asynchronously before treating a stored record as valid or recoverable.
4. Keep domain validation separate; a valid digest does not prove the progress payload is semantically valid.
5. Keep legacy FNV verification for LocalStorage v2/v3 envelopes until the user-approved migration/rollback window ends.
6. Define how older app versions behave when they encounter a record with the new descriptor; do not make an old app treat unknown integrity metadata as valid.
7. Use additive schema evolution and preserve the LocalStorage source during the rollback window.

## Test coverage

The browser contract tests verify:
- stable digest output despite object key insertion order;
- digest sensitivity to payload and revision changes;
- rejection of unknown algorithm and canonicalization identifiers;
- rejection of unsupported/non-JSON data;
- explicit failure when Web Crypto is unavailable.

The tests run in Chromium, Firefox, and WebKit through the existing storage-contract workflow. The module remains isolated and is not wired into production storage.

The implementation also rejects non-enumerable own object properties and requires the integrity descriptor to contain exactly the three declared enumerable data fields. This prevents hidden properties or extension fields from being silently omitted from the canonical digest contract.
