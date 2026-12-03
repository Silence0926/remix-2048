"use strict";

const { test, expect } = require("@playwright/test");

test("service owns its connection and distinguishes an empty database", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const api = window.Remix2048ProgressStorage;
    const dbName = "phase100b-empty-check-" + crypto.randomUUID();
    const service = api.createProgressStorage({ databaseName: dbName, validateOwner: () => true });
    await service.open();
    const inspection = await service.inspect();
    const progress = await service.readProgress();
    service.close();
    return { inspection, progress, status: service.getStatus() };
  });
  expect(result.inspection.status).toBe("empty");
  expect(result.progress.status).toBe("empty");
  expect(result.status).toBe("closed");
});

test("mutations reject callers without a validated owner token", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: "phase100b-owner-" + crypto.randomUUID(),
      validateOwner: () => false
    });
    await service.open();
    let code;
    try {
      await service.checkpointActiveSession({ board: [[2]] }, { ownerId: "observer", sessionEpoch: "epoch" }, 1);
    } catch (error) { code = error.code; }
    service.close();
    return code;
  });
  expect(result).toBe("STORAGE_NOT_OWNER");
});

test("checkpoint sequences are monotonic and stale snapshots cannot replace newer ones", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const name = "phase100b-sequence-" + crypto.randomUUID();
    const owner = { ownerId: "owner", sessionEpoch: "epoch-1" };
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: name,
      validateOwner: token => token.ownerId === owner.ownerId && token.sessionEpoch === owner.sessionEpoch
    });
    await service.open();
    const first = await service.checkpointActiveSession({ score: 10 }, owner, 1);
    const second = await service.checkpointActiveSession({ score: 20 }, owner, 2);
    let staleCode;
    try { await service.checkpointActiveSession({ score: 5 }, owner, 1); }
    catch (error) { staleCode = error.code; }
    const dbRecords = await service.inspect();
    service.close();
    return { first, second, staleCode, active: dbRecords.records.activeSession, backup: dbRecords.records.activeSessionBackup };
  });
  expect(result.first.sequence).toBe(1);
  expect(result.second.sequence).toBe(2);
  expect(result.staleCode).toBe("STORAGE_STALE_CHECKPOINT");
  expect(result.active.snapshot.score).toBe(20);
  expect(result.active.sequence).toBe(2);
  expect(result.backup.snapshot.score).toBe(10);
});

test("owner revocation during a checkpoint transaction aborts without writing", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const name = "phase100b-owner-revoke-" + crypto.randomUUID();
    const owner = { ownerId: "owner", sessionEpoch: "epoch" };
    let validations = 0;
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: name,
      validateOwner: () => ++validations < 3
    });
    await service.open();
    let code;
    try { await service.checkpointActiveSession({ score: 999 }, owner, 1); }
    catch (error) { code = error.code; }
    const inspection = await service.inspect();
    service.close();
    return { code, active: inspection.records.activeSession };
  });
  expect(result.code).toBe("STORAGE_NOT_OWNER");
  expect(result.active).toBeUndefined();
});

test("Web Locks ownership prevents a second tab from writing the same game session", async ({ context }) => {
  const lockName = "phase100b-owner-lock-" + Date.now();
  const databaseName = "phase100b-two-tab-" + Date.now();
  const owner = { ownerId: "tab-A", sessionEpoch: "epoch-A" };
  const ownerPage = await context.newPage();
  const observerPage = await context.newPage();

  await ownerPage.goto("/");
  await ownerPage.addScriptTag({ url: "/progress-storage.js" });
  await ownerPage.evaluate(({ lockName }) => {
    window.phase100bLockAcquired = false;
    window.phase100bReleaseLock = null;
    window.phase100bLockReady = new Promise(resolve => {
      window.phase100bResolveLockReady = resolve;
    });
    window.phase100bLockHold = new Promise(resolve => {
      window.phase100bReleaseLock = resolve;
    });
    navigator.locks.request(lockName, { mode: "exclusive" }, async lock => {
      window.phase100bLockAcquired = Boolean(lock);
      window.phase100bResolveLockReady();
      await window.phase100bLockHold;
    });
  }, { lockName });
  await ownerPage.evaluate(() => window.phase100bLockReady);

  await observerPage.goto("/");
  await observerPage.addScriptTag({ url: "/progress-storage.js" });
  const observerResult = await observerPage.evaluate(async ({ lockName, databaseName }) => {
    let ownsLock = false;
    await navigator.locks.request(lockName, { mode: "exclusive", ifAvailable: true }, async lock => {
      ownsLock = Boolean(lock);
    });
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName,
      validateOwner: () => ownsLock
    });
    await service.open();
    let code;
    try {
      await service.checkpointActiveSession(
        { score: 1 },
        { ownerId: "tab-B", sessionEpoch: "epoch-B" },
        1
      );
    } catch (error) { code = error.code; }
    const inspection = await service.inspect();
    service.close();
    return { ownsLock, code, active: inspection.records.activeSession };
  }, { lockName, databaseName });

  const ownerResult = await ownerPage.evaluate(async ({ databaseName, owner }) => {
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName,
      validateOwner: token => window.phase100bLockAcquired &&
        token.ownerId === owner.ownerId &&
        token.sessionEpoch === owner.sessionEpoch
    });
    await service.open();
    const result = await service.checkpointActiveSession({ score: 42 }, owner, 1);
    service.close();
    return result;
  }, { databaseName, owner });

  await ownerPage.evaluate(() => window.phase100bReleaseLock());
  await ownerPage.close();
  await observerPage.close();

  expect(observerResult.ownsLock).toBe(false);
  expect(observerResult.code).toBe("STORAGE_NOT_OWNER");
  expect(observerResult.active).toBeUndefined();
  expect(ownerResult.status).toBe("committed");
  expect(ownerResult.sequence).toBe(1);
});

test("structured-clone failure aborts a checkpoint and leaves no partial record", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const name = "phase100b-clone-failure-" + crypto.randomUUID();
    const owner = { ownerId: "owner", sessionEpoch: "epoch" };
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: name,
      validateOwner: () => true
    });
    await service.open();
    let code;
    try { await service.checkpointActiveSession({ invalid: () => "not cloneable" }, owner, 1); }
    catch (error) { code = error.code; }
    const inspection = await service.inspect();
    service.close();
    return { code, active: inspection.records.activeSession, backup: inspection.records.activeSessionBackup };
  });
  expect(result.code).toBe("STORAGE_WRITE_FAILED");
  expect(result.active).toBeUndefined();
  expect(result.backup).toBeUndefined();
});

test("simulated quota errors retain the typed quota failure and abort the transaction", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const name = "phase100b-quota-" + Date.now();
    const owner = { ownerId: "owner", sessionEpoch: "epoch" };
    const originalPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (key === "activeSession") throw new DOMException("Injected quota failure", "QuotaExceededError");
      return originalPut.call(this, value, key);
    };
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: name,
      validateOwner: () => true
    });
    let code;
    try {
      await service.open();
      try { await service.checkpointActiveSession({ score: 7 }, owner, 1); }
      catch (error) { code = error.code; }
    } finally {
      IDBObjectStore.prototype.put = originalPut;
    }
    const inspection = await service.inspect();
    service.close();
    return { code, active: inspection.records.activeSession };
  });
  expect(result.code).toBe("STORAGE_QUOTA_EXCEEDED");
  expect(result.active).toBeUndefined();
});

test("blocked database open times out and closes a connection that opens late", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    let connectionClosed = false;
    const request = {};
    const fakeDatabase = {
      version: 1,
      objectStoreNames: { contains: () => true },
      close() { connectionClosed = true; }
    };
    const fakeIndexedDB = {
      open() {
        queueMicrotask(() => request.onblocked && request.onblocked());
        setTimeout(() => {
          request.result = fakeDatabase;
          if (request.onsuccess) request.onsuccess();
        }, 25);
        return request;
      }
    };
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      indexedDB: fakeIndexedDB,
      databaseName: "phase100b-blocked",
      blockedTimeoutMs: 5
    });
    let code;
    try { await service.open(); }
    catch (error) { code = error.code; }
    await new Promise(resolve => setTimeout(resolve, 40));
    return { code, connectionClosed, status: service.getStatus() };
  });
  expect(result.code).toBe("STORAGE_BLOCKED");
  expect(result.connectionClosed).toBe(true);
  expect(result.status).toBe("blocked");
});

test("completion journal is durably prepared before finalization and conflicting journals are refused", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const owner = { ownerId: "owner", sessionEpoch: "epoch" };
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: "phase100b-prepare-" + crypto.randomUUID(),
      validateOwner: token => token.ownerId === owner.ownerId && token.sessionEpoch === owner.sessionEpoch
    });
    await service.open();
    const first = await service.prepareCompletion({ completionId: "round-A", score: 100 }, owner);
    const retry = await service.prepareCompletion({ score: 100, completionId: "round-A" }, owner);
    let sameIdConflict;
    try { await service.prepareCompletion({ completionId: "round-A", score: 101 }, owner); }
    catch (error) { sameIdConflict = error.code; }
    let conflict;
    try { await service.prepareCompletion({ completionId: "round-B", score: 200 }, owner); }
    catch (error) { conflict = error.code; }
    const inspection = await service.inspect();
    service.close();
    return { first, retry, sameIdConflict, conflict, journal: inspection.records.pendingCompletion };
  });
  expect(result.first.status).toBe("prepared");
  expect(result.retry.status).toBe("already-prepared");
  expect(result.sameIdConflict).toBe("STORAGE_CONFLICT");
  expect(result.conflict).toBe("STORAGE_CONFLICT");
  expect(result.journal.completionId).toBe("round-A");
});

test("completion commits progress and clears the journal atomically and idempotently", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const name = "phase100b-completion-" + crypto.randomUUID();
    const owner = { ownerId: "owner", sessionEpoch: "epoch" };
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: name,
      validateOwner: token => token.ownerId === owner.ownerId && token.sessionEpoch === owner.sessionEpoch
    });
    await service.open();
    const completion = { completionId: "round-4", progress: { gamesPlayed: 4, bestScore: 400 } };
    const seed = await new Promise((resolve, reject) => {
      const req = indexedDB.open(name, 1);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction("records", "readwrite");
        const store = tx.objectStore("records");
        store.put({ revision: 3, gamesPlayed: 3 }, "progress");
        store.put(completion, "pendingCompletion");
        store.put({ snapshot: { score: 400 }, sequence: 4, sessionEpoch: "epoch" }, "activeSession");
        tx.oncomplete = () => { db.close(); resolve(true); };
        tx.onabort = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
    const first = await service.finalizeCompletion(completion, owner);
    const second = await service.finalizeCompletion(completion, owner);
    const inspection = await service.inspect();
    service.close();
    return { seed, first, second, records: inspection.records };
  });
  expect(result.seed).toBe(true);
  expect(result.first.status).toBe("committed");
  expect(result.second.status).toBe("already-completed");
  expect(result.records.progress.revision).toBe(4);
  expect(result.records.progress.lastCompletionId).toBe("round-4");
  expect(result.records.progressBackup.gamesPlayed).toBe(3);
  expect(result.records.pendingCompletion).toBeUndefined();
  expect(result.records.activeSession).toBeUndefined();
});

test("completion refuses a mismatched journal without changing progression", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const code = await page.evaluate(async () => {
    const name = "phase100b-journal-" + crypto.randomUUID();
    const owner = { ownerId: "owner", sessionEpoch: "epoch" };
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: name,
      validateOwner: () => true
    });
    await service.open();
    await new Promise((resolve, reject) => {
      const req = indexedDB.open(name, 1);
      req.onsuccess = () => {
        const db = req.result, tx = db.transaction("records", "readwrite");
        tx.objectStore("records").put({ revision: 8 }, "progress");
        tx.objectStore("records").put({ completionId: "other-round", progress: { gamesPlayed: 8 } }, "pendingCompletion");
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
    let result;
    try { await service.finalizeCompletion({ completionId: "requested-round", progress: { gamesPlayed: 9 } }, owner); }
    catch (error) { result = error.code; }
    let payloadResult;
    try { await service.finalizeCompletion({ completionId: "other-round", progress: { gamesPlayed: 9 } }, owner); }
    catch (error) { payloadResult = error.code; }
    const records = await service.inspect();
    service.close();
    return { result, payloadResult, progress: records.records.progress };
  });
  expect(code.result).toBe("STORAGE_CONFLICT");
  expect(code.payloadResult).toBe("STORAGE_CONFLICT");
  expect(code.progress).toEqual({ revision: 8 });
});

test("migration is idempotent only for the exact same source fingerprint", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: "phase100b-migration-" + crypto.randomUUID(),
      validateOwner: () => true,
      validateMigrationLease: (token, fingerprint) => token.validatedSource === true && fingerprint.startsWith("sha256:")
    });
    await service.open();
    const snapshot = { progress: { gamesPlayed: 12 } };
    const lease = { validatedSource: true };
    const first = await service.migrateValidatedSnapshot(snapshot, "sha256:source-A", lease);
    const retry = await service.migrateValidatedSnapshot(snapshot, "sha256:source-A", lease);
    let changedCode;
    try { await service.migrateValidatedSnapshot(snapshot, "sha256:source-B", lease); }
    catch (error) { changedCode = error.code; }
    const inspection = await service.inspect();
    service.close();
    return { first, retry, changedCode, records: inspection.records };
  });
  expect(result.first.status).toBe("migrated");
  expect(result.retry.status).toBe("already-migrated");
  expect(result.changedCode).toBe("STORAGE_MIGRATION_REFUSED");
  expect(result.records.progress.gamesPlayed).toBe(12);
  expect(result.records.migrationMetadata.sourceFingerprint).toBe("sha256:source-A");
});

test("service refuses operations after close", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: "phase100b-close-" + crypto.randomUUID(),
      validateOwner: () => true
    });
    await service.open();
    service.close();
    try { await service.inspect(); }
    catch (error) { return error.code; }
    return null;
  });
  expect(result).toBe("STORAGE_CLOSED");
});

test("completion journal rejects non-JSON, cyclic, and accessor payloads before writing", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const owner = { ownerId: "owner", sessionEpoch: "epoch" };
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: "phase100b-completion-validation-" + crypto.randomUUID(),
      validateOwner: () => true
    });
    await service.open();
    const cyclic = { score: 1 };
    cyclic.self = cyclic;
    const accessor = { completionId: "accessor" };
    Object.defineProperty(accessor, "score", { enumerable: true, get() { return 1; } });
    const invalidPayloads = [
      { completionId: "bigint", score: 1n },
      { completionId: "date", timestamp: new Date() },
      { completionId: "undefined", nested: { score: undefined } },
      { completionId: "nan", score: Number.NaN },
      { completionId: "infinity", score: Number.POSITIVE_INFINITY },
      { completionId: "cyclic", data: cyclic },
      accessor
    ];
    const prepareCodes = [];
    for (const payload of invalidPayloads) {
      try { await service.prepareCompletion(payload, owner); }
      catch (error) { prepareCodes.push(error.code); }
    }
    let finalizeCode;
    try {
      await service.finalizeCompletion({
        completionId: "invalid-finalize",
        progress: { gamesPlayed: 1, metadata: new Map() }
      }, owner);
    } catch (error) { finalizeCode = error.code; }
    const inspection = await service.inspect();
    service.close();
    return { prepareCodes, finalizeCode, journal: inspection.records.pendingCompletion };
  });
  expect(result.prepareCodes).toHaveLength(7);
  expect(result.prepareCodes.every(code => code === "STORAGE_INVALID_DATA")).toBe(true);
  expect(result.finalizeCode).toBe("STORAGE_INVALID_DATA");
  expect(result.journal).toBeUndefined();
});
