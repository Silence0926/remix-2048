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
    const first = await service.prepareCompletion({ completionId: "round-A", expectedRevision: 0, score: 100 }, owner);
    const retry = await service.prepareCompletion({ score: 100, expectedRevision: 0, completionId: "round-A" }, owner);
    let sameIdConflict;
    try { await service.prepareCompletion({ completionId: "round-A", expectedRevision: 0, score: 101 }, owner); }
    catch (error) { sameIdConflict = error.code; }
    let conflict;
    try { await service.prepareCompletion({ completionId: "round-B", expectedRevision: 0, score: 200 }, owner); }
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
    const completion = { completionId: "round-4", expectedRevision: 3, progress: { gamesPlayed: 4, bestScore: 400 } };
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
        tx.objectStore("records").put({ completionId: "other-round", expectedRevision: 8, progress: { gamesPlayed: 8 } }, "pendingCompletion");
        tx.oncomplete = () => { db.close(); resolve(true); };
        tx.onabort = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
    let result;
    try { await service.finalizeCompletion({ completionId: "requested-round", expectedRevision: 8, progress: { gamesPlayed: 9 } }, owner); }
    catch (error) { result = error.code; }
    let payloadResult;
    try { await service.finalizeCompletion({ completionId: "other-round", expectedRevision: 8, progress: { gamesPlayed: 9 } }, owner); }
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
    const snapshot = {
      progress: { gamesPlayed: 12 },
      activeSession: null,
      activeSessionBackup: null,
      pendingCompletion: null
    };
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
  expect(result.records.progress.revision).toBe(1);
  expect(result.records.migrationMetadata.sourceFingerprint).toBe("sha256:source-A");
  expect(result.records.activeSession).toBeUndefined();
  expect(result.records.activeSessionBackup).toBeUndefined();
  expect(result.records.pendingCompletion).toBeUndefined();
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
    const accessor = { completionId: "accessor", expectedRevision: 0 };
    Object.defineProperty(accessor, "score", { enumerable: true, get() { return 1; } });
    const hiddenProperty = { completionId: "hidden", expectedRevision: 0 };
    Object.defineProperty(hiddenProperty, "score", { enumerable: false, value: 1 });
    const customArray = [1];
    customArray.extra = 2;
    const symbolArray = [1];
    symbolArray[Symbol("extra")] = 2;
    const accessorArray = [];
    Object.defineProperty(accessorArray, "0", { enumerable: true, configurable: true, get() { return 1; } });
    accessorArray.length = 1;
    const invalidPayloads = [
      { completionId: "bigint", expectedRevision: 0, score: 1n },
      { completionId: "date", expectedRevision: 0, timestamp: new Date() },
      { completionId: "undefined", expectedRevision: 0, nested: { score: undefined } },
      { completionId: "nan", expectedRevision: 0, score: Number.NaN },
      { completionId: "infinity", expectedRevision: 0, score: Number.POSITIVE_INFINITY },
      { completionId: "cyclic", expectedRevision: 0, data: cyclic },
      accessor,
      hiddenProperty,
      { completionId: "custom-array", expectedRevision: 0, values: customArray },
      { completionId: "symbol-array", expectedRevision: 0, values: symbolArray },
      { completionId: "accessor-array", expectedRevision: 0, values: accessorArray }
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
        expectedRevision: 0,
        progress: { gamesPlayed: 1, metadata: new Map() }
      }, owner);
    } catch (error) { finalizeCode = error.code; }
    const inspection = await service.inspect();
    service.close();
    return { prepareCodes, finalizeCode, journal: inspection.records.pendingCompletion };
  });
  expect(result.prepareCodes).toHaveLength(11);
  expect(result.prepareCodes.every(code => code === "STORAGE_INVALID_DATA")).toBe(true);
  expect(result.finalizeCode).toBe("STORAGE_INVALID_DATA");
  expect(result.journal).toBeUndefined();
});

test("checkpoint sequence ordering is enforced across independent tab services", async ({ context }) => {
  const databaseName = "phase100b-cross-tab-sequence-" + crypto.randomUUID();
  const firstTab = await context.newPage();
  const secondTab = await context.newPage();
  for (const page of [firstTab, secondTab]) {
    await page.goto("/");
    await page.addScriptTag({ url: "/progress-storage.js" });
  }
  const first = await firstTab.evaluate(async databaseName => {
    const owner = { ownerId: "shared-owner", sessionEpoch: "shared-epoch" };
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName, validateOwner: token => token.ownerId === owner.ownerId && token.sessionEpoch === owner.sessionEpoch
    });
    await service.open();
    const result = await service.checkpointActiveSession({ score: 10 }, owner, 1);
    window.phase100bService = service;
    return result;
  }, databaseName);
  const second = await secondTab.evaluate(async databaseName => {
    const owner = { ownerId: "shared-owner", sessionEpoch: "shared-epoch" };
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName, validateOwner: token => token.ownerId === owner.ownerId && token.sessionEpoch === owner.sessionEpoch
    });
    await service.open();
    const result = await service.checkpointActiveSession({ score: 20 }, owner, 2);
    window.phase100bService = service;
    return result;
  }, databaseName);
  const third = await firstTab.evaluate(async () => {
    const owner = { ownerId: "shared-owner", sessionEpoch: "shared-epoch" };
    return window.phase100bService.checkpointActiveSession({ score: 30 }, owner, 3);
  });
  const stale = await secondTab.evaluate(async databaseName => {
    window.phase100bService.close();
    const owner = { ownerId: "shared-owner", sessionEpoch: "shared-epoch" };
    window.phase100bService = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName, validateOwner: token => token.ownerId === owner.ownerId && token.sessionEpoch === owner.sessionEpoch
    });
    await window.phase100bService.open();
    try {
      await window.phase100bService.checkpointActiveSession({ score: 15 }, owner, 2);
      return null;
    } catch (error) { return error.code; }
  }, databaseName);
  const records = await firstTab.evaluate(async () => {
    const result = await window.phase100bService.inspect();
    window.phase100bService.close();
    return result.records;
  });
  await secondTab.evaluate(() => window.phase100bService.close());
  await firstTab.close();
  await secondTab.close();
  expect(first.sequence).toBe(1);
  expect(second.sequence).toBe(2);
  expect(third.sequence).toBe(3);
  expect(stale).toBe("STORAGE_STALE_CHECKPOINT");
  expect(records.activeSession.sequence).toBe(3);
  expect(records.activeSession.snapshot.score).toBe(30);
});

test("a replacement session epoch supersedes the previous tab owner", async ({ context }) => {
  const databaseName = "phase100b-epoch-replacement-" + crypto.randomUUID();
  const oldOwnerTab = await context.newPage();
  const newOwnerTab = await context.newPage();
  for (const page of [oldOwnerTab, newOwnerTab]) {
    await page.goto("/");
    await page.addScriptTag({ url: "/progress-storage.js" });
  }
  await oldOwnerTab.evaluate(databaseName => {
    window.phase100bCurrentEpoch = "epoch-A";
    window.phase100bService = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName,
      validateOwner: token => token.ownerId === "owner-A" && token.sessionEpoch === window.phase100bCurrentEpoch
    });
  }, databaseName);
  await oldOwnerTab.evaluate(() => window.phase100bService.open());
  const oldWrite = await oldOwnerTab.evaluate(async () => window.phase100bService.checkpointActiveSession(
    { score: 50 }, { ownerId: "owner-A", sessionEpoch: "epoch-A" }, 5
  ));
  await newOwnerTab.evaluate(databaseName => {
    window.phase100bService = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName,
      validateOwner: token => token.ownerId === "owner-B" && token.sessionEpoch === "epoch-B"
    });
  }, databaseName);
  await newOwnerTab.evaluate(() => window.phase100bService.open());
  const newWrite = await newOwnerTab.evaluate(async () => window.phase100bService.checkpointActiveSession(
    { score: 60 }, { ownerId: "owner-B", sessionEpoch: "epoch-B" }, 1
  ));
  await oldOwnerTab.evaluate(() => { window.phase100bCurrentEpoch = "epoch-B"; });
  const revokedCode = await oldOwnerTab.evaluate(async () => {
    try {
      await window.phase100bService.checkpointActiveSession(
        { score: 999 }, { ownerId: "owner-A", sessionEpoch: "epoch-A" }, 6
      );
      return null;
    } catch (error) { return error.code; }
  });
  const records = await newOwnerTab.evaluate(async () => {
    const result = await window.phase100bService.inspect();
    window.phase100bService.close();
    return result.records;
  });
  await oldOwnerTab.evaluate(() => window.phase100bService.close());
  await oldOwnerTab.close();
  await newOwnerTab.close();
  expect(oldWrite.sequence).toBe(5);
  expect(newWrite.sequence).toBe(1);
  expect(revokedCode).toBe("STORAGE_NOT_OWNER");
  expect(records.activeSession.sessionEpoch).toBe("epoch-B");
  expect(records.activeSession.sequence).toBe(1);
  expect(records.activeSession.snapshot.score).toBe(60);
  expect(records.activeSessionBackup.sessionEpoch).toBe("epoch-A");
});

test("inspection never labels unvalidated stored objects as valid", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const name = "phase100b-integrity-classification-" + crypto.randomUUID();
    const seed = await new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => request.result.createObjectStore("records");
      request.onsuccess = () => {
        const db = request.result, tx = db.transaction("records", "readwrite");
        tx.objectStore("records").put({ arbitrary: "object" }, "progress");
        tx.oncomplete = () => { db.close(); resolve(true); };
        tx.onabort = () => reject(tx.error);
      };
      request.onerror = () => reject(request.error);
    });
    const unverified = window.Remix2048ProgressStorage.createProgressStorage({ databaseName: name });
    await unverified.open();
    const unverifiedState = await unverified.inspect();
    unverified.close();
    const invalid = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: name, validateRecords: () => false
    });
    await invalid.open();
    const invalidState = await invalid.inspect();
    invalid.close();
    const valid = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: name, validateRecords: records => records.progress.arbitrary === "object"
    });
    await valid.open();
    const validState = await valid.inspect();
    valid.close();
    return { seed: Boolean(seed), unverifiedState, invalidState, validState };
  });
  expect(result.seed).toBe(true);
  expect(result.unverifiedState.status).toBe("unverified");
  expect(result.unverifiedState.integrity).toBe("unverified");
  expect(result.invalidState.status).toBe("invalid");
  expect(result.validState.status).toBe("valid");
});

test("readRecoveryState exposes canonical record presence without claiming unverified integrity", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const name = "phase100b-recovery-state-" + crypto.randomUUID();
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: name, validateOwner: () => true
    });
    await service.open();
    await service.checkpointActiveSession(
      { board: [[2]], score: 2 },
      { ownerId: "owner", sessionEpoch: "epoch" },
      1
    );
    const state = await service.readRecoveryState();
    service.close();
    return state;
  });
  expect(result.status).toBe("unverified");
  expect(result.integrity).toBe("unverified");
  expect(result.presence.activeSession).toBe(true);
  expect(result.presence.activeSessionBackup).toBe(false);
  expect(result.presence.progress).toBe(false);
  expect(result.records.activeSession.snapshot.score).toBe(2);
});

test("subscriptions receive committed changes and stop after unsubscribe", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: "phase100b-subscribe-" + crypto.randomUUID(),
      validateOwner: () => true
    });
    await service.open();
    const events = [];
    const unsubscribe = service.subscribe(event => events.push(event));
    await service.checkpointActiveSession(
      { score: 1 },
      { ownerId: "owner", sessionEpoch: "epoch" },
      1
    );
    const countAfterCommit = events.length;
    unsubscribe();
    await service.checkpointActiveSession(
      { score: 2 },
      { ownerId: "owner", sessionEpoch: "epoch" },
      2
    );
    const result = { countAfterCommit, finalCount: events.length, firstEvent: events[0] };
    service.close();
    return result;
  });
  expect(result.countAfterCommit).toBe(1);
  expect(result.finalCount).toBe(1);
  expect(result.firstEvent.type).toBe("committed");
  expect(result.firstEvent.operation).toBe("checkpointActiveSession");
  expect(result.firstEvent.result.sequence).toBe(1);
});

test("a failed checkpoint releases its sequence reservation for an idempotent retry", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    let validations = 0;
    let allowAfterRevocation = false;
    const owner = { ownerId: "owner", sessionEpoch: "retry-epoch" };
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: "phase100b-checkpoint-retry-" + crypto.randomUUID(),
      validateOwner: () => {
        validations += 1;
        return validations !== 3 || allowAfterRevocation;
      }
    });
    await service.open();
    let firstCode;
    try {
      await service.checkpointActiveSession({ score: 12 }, owner, 1);
    } catch (error) { firstCode = error.code; }
    allowAfterRevocation = true;
    let retry;
    let retryCode;
    try { retry = await service.checkpointActiveSession({ score: 12 }, owner, 1); }
    catch (error) { retryCode = error.code; }
    const inspection = await service.inspect();
    service.close();
    return { firstCode, retry, retryCode, active: inspection.records.activeSession };
  });
  expect(result.firstCode).toBe("STORAGE_NOT_OWNER");
  expect(result.retryCode).toBeUndefined();
  expect(result.retry.status).toBe("committed");
  expect(result.retry.sequence).toBe(1);
  expect(result.active.sequence).toBe(1);
  expect(result.active.snapshot.score).toBe(12);
});

test("completion refuses a stale expected progress revision", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const name = "phase100b-completion-revision-" + crypto.randomUUID();
    const owner = { ownerId: "owner", sessionEpoch: "epoch" };
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: name,
      validateOwner: () => true
    });
    await service.open();
    const completion = {
      completionId: "stale-revision",
      expectedRevision: 4,
      progress: { gamesPlayed: 5 }
    };
    await service.prepareCompletion(completion, owner);
    await new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onsuccess = () => {
        const db = request.result, tx = db.transaction("records", "readwrite");
        tx.objectStore("records").put({ revision: 5, gamesPlayed: 4 }, "progress");
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => reject(tx.error);
      };
      request.onerror = () => reject(request.error);
    });
    let code;
    try { await service.finalizeCompletion(completion, owner); }
    catch (error) { code = error.code; }
    const inspection = await service.inspect();
    service.close();
    return { code, progress: inspection.records.progress, journal: inspection.records.pendingCompletion };
  });
  expect(result.code).toBe("STORAGE_CONFLICT");
  expect(result.progress).toEqual({ revision: 5, gamesPlayed: 4 });
  expect(result.journal.completionId).toBe("stale-revision");
});

test("save replacement requires an exact previously-read snapshot and increments revision atomically", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-integrity.js" });
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const owner = { ownerId: "owner", sessionEpoch: "import-epoch" };
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: "phase100b-import-precondition-" + crypto.randomUUID(),
      validateOwner: () => true,
      validateRecords: records => records && records.progress ? true : false
    });
    await service.open();
    const before = await service.readRecoveryState();
    const imported = await service.replaceSaveState({
      progress: { gamesPlayed: 12, bestScore: 1200 },
      activeSession: { snapshot: { score: 1200 }, sequence: 2, sessionEpoch: "import-epoch" }
    }, owner, before.records);
    let staleCode;
    try {
      await service.replaceSaveState({ progress: { gamesPlayed: 99, bestScore: 9900 } }, owner, before.records);
    } catch (error) { staleCode = error.code; }
    const after = await service.readRecoveryState();
    const verified = await service.readVerifiedProgress();
    service.close();
    return { imported, staleCode, after, verified };
  });
  expect(result.imported.status).toBe("committed");
  expect(result.imported.revision).toBe(1);
  expect(result.staleCode).toBe("STORAGE_CONFLICT");
  expect(result.after.records.progress.revision).toBe(1);
  expect(result.after.records.progress.gamesPlayed).toBe(12);
  expect(result.after.records.activeSession.snapshot.score).toBe(1200);
  expect(result.verified.status).toBe("found");
  expect(result.verified.integrity).toBe("verified");
});

test("save replacement refuses while a completion journal is pending", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const code = await page.evaluate(async () => {
    const name = "phase100b-import-pending-journal-" + crypto.randomUUID();
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: name,
      validateOwner: () => true
    });
    await service.open();
    await service.prepareCompletion({
      completionId: "pending-round",
      expectedRevision: 0,
      progress: { gamesPlayed: 1 }
    }, { ownerId: "owner", sessionEpoch: "epoch" });
    const current = await service.readRecoveryState();
    let result;
    try {
      await service.replaceSaveState({ progress: { gamesPlayed: 100 } }, {
        ownerId: "owner", sessionEpoch: "epoch"
      }, current.records);
    } catch (error) { result = error.code; }
    service.close();
    return result;
  });
  expect(code).toBe("STORAGE_CONFLICT");
});

test("completion payload equality preserves own __proto__ data keys safely", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const owner = { ownerId: "owner", sessionEpoch: "epoch" };
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: "phase100b-proto-key-" + crypto.randomUUID(),
      validateOwner: () => true
    });
    await service.open();
    const first = JSON.parse('{"completionId":"proto-key","expectedRevision":0,"payload":{"__proto__":{"polluted":true}}}');
    const reordered = JSON.parse('{"payload":{"__proto__":{"polluted":true}},"expectedRevision":0,"completionId":"proto-key"}');
    const prepared = await service.prepareCompletion(first, owner);
    const retry = await service.prepareCompletion(reordered, owner);
    const inspection = await service.inspect();
    service.close();
    return {
      prepared,
      retry,
      payloadOwnKey: Object.prototype.hasOwnProperty.call(inspection.records.pendingCompletion.payload, "__proto__"),
      globalPrototypePolluted: Object.prototype.polluted === true
    };
  });
  expect(result.prepared.status).toBe("prepared");
  expect(result.retry.status).toBe("already-prepared");
  expect(result.payloadOwnKey).toBe(true);
  expect(result.globalPrototypePolluted).toBe(false);
});

test("malformed stored progress revisions are reported invalid and block completion", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const name = "phase100b-invalid-progress-revision-" + crypto.randomUUID();
    const owner = { ownerId: "owner", sessionEpoch: "epoch" };
    const completion = {
      completionId: "cannot-finalize",
      expectedRevision: 0,
      progress: { gamesPlayed: 1 }
    };
    await new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => request.result.createObjectStore("records");
      request.onsuccess = () => {
        const db = request.result, tx = db.transaction("records", "readwrite");
        tx.objectStore("records").put(null, "progress");
        tx.objectStore("records").put(completion, "pendingCompletion");
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => reject(tx.error);
      };
      request.onerror = () => reject(request.error);
    });
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: name,
      validateOwner: () => true
    });
    await service.open();
    const read = await service.readProgress();
    let finalizeCode;
    try { await service.finalizeCompletion(completion, owner); }
    catch (error) { finalizeCode = error.code; }
    const inspection = await service.inspect();
    service.close();
    return { read, finalizeCode, progress: inspection.records.progress, journal: inspection.records.pendingCompletion };
  });
  expect(result.read.status).toBe("invalid");
  expect(result.finalizeCode).toBe("STORAGE_INVALID_DATA");
  expect(result.progress).toBeNull();
  expect(result.journal.completionId).toBe("cannot-finalize");
});

test("recovery validator can distinguish a valid backup-only recoverable state", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const name = "phase100b-recoverable-verdict-" + crypto.randomUUID();
    await new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => request.result.createObjectStore("records");
      request.onsuccess = () => {
        const db = request.result, tx = db.transaction("records", "readwrite");
        tx.objectStore("records").put({ revision: 4, gamesPlayed: 10 }, "progressBackup");
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => reject(tx.error);
      };
      request.onerror = () => reject(request.error);
    });
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: name,
      validateRecords: records => records.progress === undefined && records.progressBackup
        ? { status: "recoverable", reason: "valid-backup-only" }
        : { status: "invalid", reason: "no-valid-canonical-copy" }
    });
    await service.open();
    const state = await service.readRecoveryState();
    service.close();
    return state;
  });
  expect(result.status).toBe("recoverable");
  expect(result.integrity).toBe("recoverable");
  expect(result.validation.reason).toBe("valid-backup-only");
  expect(result.presence.progress).toBe(false);
  expect(result.presence.progressBackup).toBe(true);
});

test("BroadcastChannel notifies other storage instances only after commit and as an invalidation hint", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const name = "phase100b-cross-tab-invalidation-" + crypto.randomUUID();
    const owner = { ownerId: "owner", sessionEpoch: "epoch" };
    const first = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: name,
      validateOwner: () => true
    });
    const second = window.Remix2048ProgressStorage.createProgressStorage({ databaseName: name });
    await Promise.all([first.open(), second.open()]);
    let resolveRemote;
    let rejectRemote;
    const remotePromise = new Promise((resolve, reject) => {
      resolveRemote = resolve;
      rejectRemote = reject;
    });
    const timeout = setTimeout(() => rejectRemote(new Error("Cross-tab invalidation was not delivered.")), 2000);
    const unsubscribe = second.subscribe(event => {
      if (event.type === "remote-commit") resolveRemote(event);
    });
    await first.checkpointActiveSession({ score: 42 }, owner, 1);
    const remote = await remotePromise;
    clearTimeout(timeout);
    const state = await second.readRecoveryState();
    unsubscribe();
    first.close();
    second.close();
    return {
      remote,
      state: state.status,
      score: state.records.activeSession.snapshot.score,
      includesSnapshotInMessage: Boolean(remote && Object.prototype.hasOwnProperty.call(remote, "snapshot"))
    };
  });
  expect(result.remote.operation).toBe("checkpointActiveSession");
  expect(result.remote.requiresRefresh).toBe(true);
  expect(result.remote.databaseName).toContain("phase100b-cross-tab-invalidation-");
  expect(result.state).toBe("unverified");
  expect(result.score).toBe(42);
  expect(result.includesSnapshotInMessage).toBe(false);
});

test("storage service remains functional when BroadcastChannel is unavailable", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: "phase100b-no-broadcast-channel-" + crypto.randomUUID(),
      BroadcastChannel: null,
      validateOwner: () => true
    });
    await service.open();
    let count = 0;
    service.subscribe(() => { count += 1; });
    await service.checkpointActiveSession({ score: 7 }, {
      ownerId: "owner", sessionEpoch: "epoch"
    }, 1);
    service.close();
    return count;
  });
  expect(result).toBe(1);
});

test("domain record validator distinguishes unverified, recoverable, valid and invalid states", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-record-validator.js" });
  const result = await page.evaluate(() => {
    const factory = window.Remix2048ProgressRecordValidator.createProgressRecordValidator;
    const unverified = factory()({ progress: { revision: 1 } });
    const validate = factory({
      validateProgressPayload: payload => payload.valid === true && Array.isArray(payload.completedRoundIds),
      validatePendingCompletion: round => round && round.valid === true,
      validateActiveSession: snapshot => snapshot && snapshot.valid === true
    });
    const backupOnly = validate({
      progressBackup: { revision: 2, valid: true, completedRoundIds: [] }
    });
    const primaryAndOlderBackup = validate({
      progress: { revision: 3, valid: true, completedRoundIds: [] },
      progressBackup: { revision: 2, valid: true, completedRoundIds: [] }
    });
    const equalRevisionDivergence = validate({
      progress: { revision: 3, valid: true, marker: "primary", completedRoundIds: [] },
      progressBackup: { revision: 3, valid: true, marker: "backup", completedRoundIds: [] }
    });
    return { unverified, backupOnly, primaryAndOlderBackup, equalRevisionDivergence };
  });
  expect(result.unverified.status).toBe("unverified");
  expect(result.backupOnly.status).toBe("recoverable");
  expect(result.backupOnly.source).toBe("progressBackup");
  expect(result.primaryAndOlderBackup.status).toBe("valid");
  expect(result.equalRevisionDivergence.status).toBe("invalid");
});

test("domain record validator treats pending completion as recoverable and recognizes completed cleanup", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-record-validator.js" });
  const result = await page.evaluate(() => {
    const validate = window.Remix2048ProgressRecordValidator.createProgressRecordValidator({
      validateProgressPayload: payload => payload.valid === true && Array.isArray(payload.completedRoundIds),
      validatePendingCompletion: round => round && round.valid === true,
      validateActiveSession: snapshot => snapshot && snapshot.valid === true
    });
    const journal = {
      completionId: "round-7",
      expectedRevision: 4,
      round: { id: "round-7", valid: true },
      progress: { valid: true, completedRoundIds: ["round-7"] }
    };
    const pending = validate({
      progress: { revision: 4, valid: true, completedRoundIds: [] },
      pendingCompletion: journal
    });
    const completed = validate({
      progress: { revision: 5, lastCompletionId: "round-7", valid: true, completedRoundIds: ["round-7"] },
      pendingCompletion: journal
    });
    return { pending, completed };
  });
  expect(result.pending.status).toBe("recoverable");
  expect(result.pending.reason).toBe("finalization-required");
  expect(result.completed.status).toBe("recoverable");
  expect(result.completed.reason).toBe("cleanup-required");
});

test("domain record validator selects valid active-session backup and rejects two invalid copies", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-record-validator.js" });
  const result = await page.evaluate(() => {
    const validate = window.Remix2048ProgressRecordValidator.createProgressRecordValidator({
      validateProgressPayload: payload => payload.valid === true && Array.isArray(payload.completedRoundIds),
      validatePendingCompletion: round => round && round.valid === true,
      validateActiveSession: snapshot => snapshot && snapshot.valid === true
    });
    const base = {
      sequence: 2,
      sessionEpoch: "epoch",
      ownerId: "owner",
      committedAt: "2026-12-03T00:00:00.000Z"
    };
    const fallback = validate({
      activeSession: { ...base, snapshot: { valid: false } },
      activeSessionBackup: { ...base, sequence: 1, snapshot: { valid: true } }
    });
    const invalid = validate({
      activeSession: { ...base, snapshot: { valid: false } },
      activeSessionBackup: { ...base, sequence: 1, snapshot: { valid: false } }
    });
    return { fallback, invalid };
  });
  expect(result.fallback.status).toBe("recoverable");
  expect(result.fallback.source).toBe("activeSessionBackup");
  expect(result.invalid.status).toBe("invalid");
});

test("domain record validator rejects migration metadata without a valid progress target", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-record-validator.js" });
  const result = await page.evaluate(() => {
    const validate = window.Remix2048ProgressRecordValidator.createProgressRecordValidator({
      validateProgressPayload: payload => payload.valid === true && Array.isArray(payload.completedRoundIds),
      validatePendingCompletion: round => round && round.valid === true,
      validateActiveSession: snapshot => snapshot && snapshot.valid === true
    });
    return validate({
      migrationMetadata: {
        version: 1,
        sourceFingerprint: "sha256:source",
        migratedAt: "2026-12-03T00:00:00.000Z"
      }
    });
  });
  expect(result.status).toBe("invalid");
  expect(result.reason).toBe("invalid-migration-metadata");
});

test("application validator bridge binds the three real Remix2048Web validator methods", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-record-validator.js" });
  const result = await page.evaluate(() => {
    const game = {
      marker: "game-instance",
      validateProgressPayload(payload, version) {
        return this.marker === "game-instance" && payload.valid === true &&
          Array.isArray(payload.completedRoundIds) && [2, 3].includes(version);
      },
      validatePendingCompletion(round) {
        return this.marker === "game-instance" && round.valid === true &&
          typeof round.id === "string" && round.id.length > 0;
      },
      validateActiveSession(snapshot) {
        return this.marker === "game-instance" && snapshot.valid === true;
      }
    };
    const validate = window.Remix2048ProgressRecordValidator.createApplicationProgressValidator(game);
    const valid = validate({
      progress: { revision: 4, valid: true, completedRoundIds: [] },
      activeSession: {
        sequence: 1,
        sessionEpoch: "epoch-1",
        ownerId: "owner-1",
        committedAt: "2026-12-04T00:00:00.000Z",
        snapshot: { valid: true }
      }
    });
    const invalid = validate({
      progress: { revision: 4, valid: false, completedRoundIds: [] }
    });
    let missingMethodRejected = false;
    try {
      window.Remix2048ProgressRecordValidator.createApplicationProgressValidator({
        validateProgressPayload() {},
        validatePendingCompletion() {}
      });
    } catch (error) {
      missingMethodRejected = /validateActiveSession/.test(error.message);
    }
    return { valid, invalid, missingMethodRejected };
  });
  expect(result.valid.status).toBe("valid");
  expect(result.invalid.status).toBe("invalid");
  expect(result.missingMethodRejected).toBe(true);
});


test("already-applied completion cleanup atomically clears the journal and active-session copies without rewriting progress", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const id = "legacy-round-already-applied";
    const owner = { ownerId: "adapter-owner", sessionEpoch: "adapter-epoch" };
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: "phase100b-already-applied-" + crypto.randomUUID(),
      validateOwner: token => token.ownerId === owner.ownerId && token.sessionEpoch === owner.sessionEpoch
    });
    await service.open();
    const progress = {
      stats: { games: 5, totalMoves: 60, bestScore: 200, bestTile: 128, totalScore: 500, bestCombo: 4, totalMerges: 10 },
      history: [], achievements: [], completedRoundIds: ["older-id", id],
      records: { byModeSize: {}, dailyByDate: [] }
    };
    await service.replaceSaveState({ progress }, owner, {});
    const before = (await service.inspect()).records.progress;
    const round = {
      id, at: "2026-12-04T08:00:00.000Z", score: 100, mode: "Classic", size: 4,
      moves: 10, highestTile: 64, bestCombo: 2, merges: 4, tasksCompleted: 0
    };
    const journal = { completionId: id, expectedRevision: before.revision, progress, round };
    await service.prepareCompletion(journal, owner);
    const cleaned = await service.acknowledgeAlreadyAppliedCompletion(id, owner);
    const after = await service.inspect();
    const again = await service.acknowledgeAlreadyAppliedCompletion(id, owner);
    service.close();
    return { before, cleaned, records: after.records, again };
  });
  expect(result.cleaned.status).toBe("cleaned");
  expect(result.cleaned.progress.revision).toBe(result.before.revision);
  expect(result.records.progress).toEqual(result.before);
  expect(result.records.pendingCompletion).toBeUndefined();
  expect(result.records.activeSession).toBeUndefined();
  expect(result.records.activeSessionBackup).toBeUndefined();
  expect(result.again.status).toBe("already-clean");
});

test("already-applied cleanup refuses a mismatched journal ID and preserves all records", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const owner = { ownerId: "adapter-owner", sessionEpoch: "adapter-epoch" };
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: "phase100b-already-applied-conflict-" + crypto.randomUUID(),
      validateOwner: token => token.ownerId === owner.ownerId && token.sessionEpoch === owner.sessionEpoch
    });
    await service.open();
    const progress = {
      stats: { games: 1, totalMoves: 1, bestScore: 2, bestTile: 2, totalScore: 2, bestCombo: 0, totalMerges: 0 },
      history: [], achievements: [], completedRoundIds: ["round-a"],
      records: { byModeSize: {}, dailyByDate: [] }
    };
    await service.replaceSaveState({ progress }, owner, {});
    const round = {
      id: "round-a", at: "2026-12-04T08:00:00.000Z", score: 2, mode: "Classic", size: 4,
      moves: 1, highestTile: 2, bestCombo: 0, merges: 0, tasksCompleted: 0
    };
    await service.prepareCompletion({ completionId: "round-a", expectedRevision: 1, progress, round }, owner);
    let code;
    try { await service.acknowledgeAlreadyAppliedCompletion("round-b", owner); }
    catch (error) { code = error.code; }
    const records = (await service.inspect()).records;
    service.close();
    return { code, records };
  });
  expect(result.code).toBe("STORAGE_CONFLICT");
  expect(result.records.pendingCompletion.completionId).toBe("round-a");
  expect(result.records.progress.completedRoundIds).toContain("round-a");
});


test("already-applied cleanup refuses to delete an active session when its journal is absent", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const owner = { ownerId: "adapter-owner", sessionEpoch: "adapter-epoch" };
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: "phase100b-orphan-active-" + crypto.randomUUID(),
      validateOwner: token => token.ownerId === owner.ownerId && token.sessionEpoch === owner.sessionEpoch
    });
    await service.open();
    const progress = {
      stats: { games: 1, totalMoves: 1, bestScore: 2, bestTile: 2, totalScore: 2, bestCombo: 0, totalMerges: 0 },
      history: [], achievements: [], completedRoundIds: ["round-a"],
      records: { byModeSize: {}, dailyByDate: [] }
    };
    await service.replaceSaveState({ progress }, owner, {});
    await service.checkpointActiveSession({ score: 99 }, owner, 1);
    let code;
    try { await service.acknowledgeAlreadyAppliedCompletion("round-a", owner); }
    catch (error) { code = error.code; }
    const records = (await service.inspect()).records;
    service.close();
    return { code, active: records.activeSession, progress: records.progress };
  });
  expect(result.code).toBe("STORAGE_CONFLICT");
  expect(result.active.snapshot.score).toBe(99);
  expect(result.progress.completedRoundIds).toContain("round-a");
});


test("application validator bridge binds a live Remix2048Web instance", async ({ page }) => {
  await page.route("**/app.js", async route => {
    const response = await route.fetch();
    const source = (await response.text()).replace(
      "new Remix2048Web();",
      "window.__phase100LiveGame = new Remix2048Web();"
    );
    await route.fulfill({ response, body: source });
  });
  await page.goto("/");
  await page.waitForFunction(() => Boolean(window.__phase100LiveGame));
  await page.addScriptTag({ url: "/progress-record-validator.js" });
  const result = await page.evaluate(() => {
    const game = window.__phase100LiveGame;
    const validateRecords = window.Remix2048ProgressRecordValidator.createApplicationProgressValidator(game);
    const payload = {
      stats: { games: 1, totalMoves: 10, bestScore: 100, bestTile: 64, totalScore: 100, bestCombo: 2, totalMerges: 4 },
      history: [], achievements: [], completedRoundIds: ["live-round"],
      records: game.createEmptyPersonalRecords()
    };
    const progress = { ...payload, revision: 3 };
    const valid = validateRecords({ progress });
    const pending = {
      completionId: "live-round",
      expectedRevision: 3,
      progress: payload,
      round: {
        id: "live-round", at: "2026-12-04T08:00:00.000Z", score: 100, mode: "Classic", size: 4,
        moves: 10, highestTile: 64, bestCombo: 2, merges: 4, tasksCompleted: 0
      }
    };
    const recoverable = validateRecords({ progress, pendingCompletion: pending });
    const invalidSession = validateRecords({
      progress,
      activeSession: {
        sequence: 1, sessionEpoch: "epoch", ownerId: "owner",
        committedAt: "2026-12-04T08:00:00.000Z", snapshot: {}
      }
    });
    return {
      valid: valid.status,
      recoverable: recoverable.status,
      recoveryReason: recoverable.reason,
      invalidSession: invalidSession.status,
      invalidSessionReason: invalidSession.reason
    };
  });
  expect(result.valid).toBe("valid");
  expect(result.recoverable).toBe("recoverable");
  expect(result.recoveryReason).toBe("cleanup-required");
  expect(result.invalidSession).toBe("invalid");
  expect(result.invalidSessionReason).toBe("invalid-session-snapshot");
});


test("migration refuses a non-empty target database without overwriting orphan records", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const owner = { ownerId: "migration-owner", sessionEpoch: "migration-epoch" };
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName: "phase100b-migration-nonempty-" + crypto.randomUUID(),
      validateOwner: () => true,
      validateMigrationLease: lease => lease && lease.validatedSource === true
    });
    await service.open();
    await service.checkpointActiveSession({ score: 88 }, owner, 1);
    let code;
    try {
      await service.migrateValidatedSnapshot(
        { progress: { gamesPlayed: 5 } },
        "sha256:source",
        { validatedSource: true }
      );
    } catch (error) { code = error.code; }
    const inspection = await service.inspect();
    service.close();
    return { code, active: inspection.records.activeSession, progress: inspection.records.progress };
  });
  expect(result.code).toBe("STORAGE_MIGRATION_REFUSED");
  expect(result.active.snapshot.score).toBe(88);
  expect(result.progress).toBeUndefined();
});


test("versioned SHA-256 progress integrity is stable across object key order", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-integrity.js" });
  const result = await page.evaluate(async () => {
    const api = window.Remix2048ProgressIntegrity;
    const first = {
      revision: 7,
      lastCompletionId: "round-7",
      stats: { games: 2, bestScore: 128, totalMoves: 40 }
    };
    const reordered = {
      stats: { totalMoves: 40, bestScore: 128, games: 2 },
      lastCompletionId: "round-7",
      revision: 7
    };
    const integrity = await api.createProgressIntegrity(first);
    const reorderedIntegrity = await api.createProgressIntegrity(reordered);
    const valid = await api.verifyProgressIntegrity(first, integrity);
    const tampered = await api.verifyProgressIntegrity({
      ...first,
      stats: { ...first.stats, bestScore: 256 }
    }, integrity);
    const revisionTampered = await api.verifyProgressIntegrity({ ...first, revision: 8 }, integrity);
    return { integrity, reorderedIntegrity, valid, tampered, revisionTampered };
  });
  expect(result.integrity.algorithm).toBe("SHA-256");
  expect(result.integrity.canonicalization).toBe("remix2048-stable-json-v1");
  expect(result.integrity.digest).toMatch(/^[a-f0-9]{64}$/);
  expect(result.reorderedIntegrity.digest).toBe(result.integrity.digest);
  expect(result.valid).toBe(true);
  expect(result.tampered).toBe(false);
  expect(result.revisionTampered).toBe(false);
});

test("versioned SHA-256 integrity rejects unknown formats and non-JSON progress data", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-integrity.js" });
  const result = await page.evaluate(async () => {
    const api = window.Remix2048ProgressIntegrity;
    const record = { revision: 1, stats: { games: 1 } };
    const valid = await api.createProgressIntegrity(record);
    const wrongAlgorithm = await api.verifyProgressIntegrity(record, { ...valid, algorithm: "FNV-1A" });
    const wrongCanonicalization = await api.verifyProgressIntegrity(record, {
      ...valid, canonicalization: "unknown-v9"
    });
    const extraDescriptor = await api.verifyProgressIntegrity(record, {
      ...valid, legacyChecksum: "abcd"
    });
    const hiddenRecord = { revision: 1 };
    Object.defineProperty(hiddenRecord, "hidden", { value: "not-hashed", enumerable: false });
    let hiddenPropertyCode;
    try { api.stableStringify(hiddenRecord); }
    catch (error) { hiddenPropertyCode = error.code; }
    const codes = [];
    const invalidValues = [
      { value: undefined },
      { value: Number.NaN },
      { value: new Date() }
    ];
    const cyclic = {};
    cyclic.self = cyclic;
    invalidValues.push(cyclic);
    for (const value of invalidValues) {
      try { api.stableStringify(value); codes.push(null); }
      catch (error) { codes.push(error.code); }
    }
    let unavailableCode;
    try {
      await api.createProgressIntegrity(record, { crypto: {}, TextEncoder });
    } catch (error) { unavailableCode = error.code; }
    return { wrongAlgorithm, wrongCanonicalization, extraDescriptor, hiddenPropertyCode, codes, unavailableCode };
  });
  expect(result.wrongAlgorithm).toBe(false);
  expect(result.wrongCanonicalization).toBe(false);
  expect(result.extraDescriptor).toBe(false);
  expect(result.hiddenPropertyCode).toBe("PROGRESS_INTEGRITY_INVALID_DATA");
  expect(result.codes).toEqual([
    "PROGRESS_INTEGRITY_INVALID_DATA",
    "PROGRESS_INTEGRITY_INVALID_DATA",
    "PROGRESS_INTEGRITY_INVALID_DATA",
    "PROGRESS_INTEGRITY_INVALID_DATA"
  ]);
  expect(result.unavailableCode).toBe("PROGRESS_INTEGRITY_UNAVAILABLE");
});


test("SHA-256 progress integrity is committed with migration and completion, then recovers a tampered primary", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-integrity.js" });
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const owner = { ownerId: "integrity-owner", sessionEpoch: "integrity-epoch" };
    const fingerprint = "integrity-migration-source";
    const lease = { token: "integrity-lease" };
    const databaseName = "phase100b-integrity-flow-" + crypto.randomUUID();
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName,
      validateOwner: token => token.ownerId === owner.ownerId && token.sessionEpoch === owner.sessionEpoch,
      validateMigrationLease: (candidate, source) => candidate.token === lease.token && source === fingerprint,
      validateRecords: records => records && records.progress ? true : false
    });
    const completion = {
      completionId: "integrity-round-1",
      expectedRevision: 0,
      progress: { stats: { games: 1, bestScore: 256 }, completedRoundIds: ["integrity-round-1"] }
    };
    try {
      await service.open();
      const migration = await service.migrateValidatedSnapshot({ progress: { stats: { games: 0 }, completedRoundIds: [], revision: 0 },
        pendingCompletion: completion }, fingerprint, lease);
      const staged = await service.readVerifiedProgress();
      const finalized = await service.finalizeCompletion(completion, owner);
      const retried = await service.finalizeCompletion(completion, owner);
      const verified = await service.readVerifiedProgress();
      const raw = await new Promise((resolve, reject) => {
        const request = indexedDB.open(databaseName);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction("records", "readwrite");
          tx.objectStore("records").put({ ...verified.progress, stats: { games: 99, bestScore: 999 } }, "progress");
          tx.oncomplete = () => { db.close(); resolve(true); };
          tx.onerror = () => { db.close(); reject(tx.error); };
        };
      });
      const recovered = await service.readVerifiedProgress();
      const inspect = await service.inspectVerified();
      return {
        migration: migration.status,
        stagedIntegrity: staged.integrity,
        finalized: finalized.status,
        retry: retried.status,
        verifiedIntegrity: verified.integrity,
        revision: verified.revision,
        primaryDescriptor: Boolean((await service.inspect()).records.progressIntegrity),
        backupDescriptor: Boolean((await service.inspect()).records.progressBackupIntegrity),
        rawTamperApplied: raw,
        recovery: recovered.status,
        recoverySource: recovered.source,
        recoveredGames: recovered.progress && recovered.progress.stats.games,
        inspectPrimaryIntegrity: inspect.progressIntegrity.status,
        inspectBackupIntegrity: inspect.backupIntegrity.status
      };
    } finally { service.close(); }
  });
  expect(result.migration).toBe("migrated");
  expect(result.stagedIntegrity).toBe("verified");
  expect(result.finalized).toBe("committed");
  expect(result.retry).toBe("already-completed");
  expect(result.verifiedIntegrity).toBe("verified");
  expect(result.revision).toBe(1);
  expect(result.primaryDescriptor).toBe(true);
  expect(result.backupDescriptor).toBe(true);
  expect(result.rawTamperApplied).toBe(true);
  expect(result.recovery).toBe("recoverable");
  expect(result.recoverySource).toBe("progressBackup");
  expect(result.recoveredGames).toBe(0);
  expect(result.inspectPrimaryIntegrity).toBe("mismatch");
  expect(result.inspectBackupIntegrity).toBe("verified");
});


test("completion refuses a same-revision legacy write that races asynchronous digest preparation", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-integrity.js" });
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const realIntegrity = window.Remix2048ProgressIntegrity;
    const owner = { ownerId: "digest-race-owner", sessionEpoch: "digest-race-epoch" };
    const databaseName = "phase100b-integrity-race-" + crypto.randomUUID();
    const initial = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName, validateOwner: () => true,
      validateRecords: records => records && records.progress ? true : false
    });
    await initial.open();
    await initial.replaceSaveState({ progress: { stats: { games: 1 } } }, owner, {});
    const completion = {
      completionId: "digest-race-round", expectedRevision: 1,
      progress: { stats: { games: 2 }, completedRoundIds: ["digest-race-round"] }
    };
    await initial.prepareCompletion(completion, owner);

    let startDigest;
    const digestStarted = new Promise(resolve => { startDigest = resolve; });
    let releaseDigest;
    const digestGate = new Promise(resolve => { releaseDigest = resolve; });
    const gatedIntegrity = {
      createProgressIntegrity: async record => {
        startDigest();
        await digestGate;
        return realIntegrity.createProgressIntegrity(record);
      },
      verifyProgressIntegrity: realIntegrity.verifyProgressIntegrity
    };
    const writer = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName, validateOwner: () => true,
      validateRecords: records => records && records.progress ? true : false,
      progressIntegrity: gatedIntegrity
    });
    await writer.open();
    const finalizing = writer.finalizeCompletion(completion, owner);
    await digestStarted;

    await new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("records", "readwrite");
        const store = tx.objectStore("records");
        const read = store.get("progress");
        read.onsuccess = () => store.put({ ...read.result, stats: { games: 7 } }, "progress");
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      };
    });
    releaseDigest();
    let conflictCode;
    try { await finalizing; } catch (error) { conflictCode = error.code; }
    const records = (await writer.inspect()).records;
    writer.close();
    initial.close();
    return { conflictCode, revision: records.progress.revision, games: records.progress.stats.games,
      journalRetained: records.pendingCompletion.completionId };
  });
  expect(result.conflictCode).toBe("STORAGE_CONFLICT");
  expect(result.revision).toBe(1);
  expect(result.games).toBe(7);
  expect(result.journalRetained).toBe("digest-race-round");
});

test("a lower requested database version reports a typed version mismatch without deleting data", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    let deleteCalls = 0;
    const nativeError = new DOMException("The requested version is lower than the existing database version.", "VersionError");
    const fakeIndexedDB = {
      open() {
        const request = {};
        queueMicrotask(() => {
          request.error = nativeError;
          if (request.onerror) request.onerror();
        });
        return request;
      },
      deleteDatabase() {
        deleteCalls += 1;
        throw new Error("The incompatible client must never delete the database.");
      }
    };
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      indexedDB: fakeIndexedDB,
      databaseName: "phase100e-version-mismatch"
    });
    let error;
    try { await service.open(); }
    catch (caught) {
      error = {
        code: caught.code,
        operation: caught.operation,
        causeName: caught.cause && caught.cause.name
      };
    }
    return { error, deleteCalls, state: service.getStatus() };
  });
  expect(result.error.code).toBe("STORAGE_VERSION_MISMATCH");
  expect(result.error.operation).toBe("open");
  expect(result.error.causeName).toBe("VersionError");
  expect(result.deleteCalls).toBe(0);
  expect(result.state).toBe("failed");
});


test("versionchange closes the live connection and exposes a distinct lifecycle event", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const databaseName = "phase100f-versionchange-" + crypto.randomUUID();
    const events = [];
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName,
      onLifecycleEvent(event) { events.push(event); }
    });
    await service.open();

    const upgraded = await new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName, 2);
      request.onupgradeneeded = () => {};
      request.onsuccess = () => resolve({ version: request.result.version, db: request.result });
      request.onerror = () => reject(request.error);
    });

    let operationCode;
    try { await service.readProgress(); }
    catch (error) { operationCode = error.code; }
    const status = service.getStatus();
    upgraded.db.close();
    service.close();
    return { events, status, operationCode, upgradedVersion: upgraded.version };
  });

  expect(result.upgradedVersion).toBe(2);
  expect(result.status).toBe("versionchange");
  expect(result.operationCode).toBe("STORAGE_VERSION_CHANGED");
  expect(result.events).toHaveLength(1);
  expect(result.events[0]).toMatchObject({
    type: "versionchange",
    oldVersion: 1,
    newVersion: 2,
    databaseName: expect.any(String),
    action: "connection-closed"
  });
});

test("versionchange lifecycle callback failure cannot prevent connection closure", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const databaseName = "phase100f-callback-error-" + crypto.randomUUID();
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName,
      onLifecycleEvent() { throw new Error("consumer callback failure"); }
    });
    await service.open();
    const upgraded = await new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName, 2);
      request.onupgradeneeded = () => {};
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const status = service.getStatus();
    upgraded.close();
    service.close();
    return status;
  });
  expect(result).toBe("versionchange");
});


test("database deletion emits versionchange with a null newVersion and closes the connection", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const databaseName = "phase100g-delete-" + crypto.randomUUID();
    const events = [];
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName,
      onLifecycleEvent(event) { events.push(event); }
    });
    await service.open();

    const deletion = await new Promise((resolve, reject) => {
      const request = indexedDB.deleteDatabase(databaseName);
      request.onsuccess = () => resolve("deleted");
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("Database deletion remained blocked."));
    });

    let operationCode;
    try { await service.readProgress(); }
    catch (error) { operationCode = error.code; }
    const status = service.getStatus();
    service.close();
    return { deletion, events, operationCode, status };
  });

  expect(result.deletion).toBe("deleted");
  expect(result.status).toBe("versionchange");
  expect(result.operationCode).toBe("STORAGE_VERSION_CHANGED");
  expect(result.events).toHaveLength(1);
  expect(result.events[0]).toMatchObject({
    type: "versionchange",
    oldVersion: 1,
    newVersion: null,
    action: "connection-closed"
  });
});

test("explicit close racing with database deletion remains closed and emits no stale lifecycle event", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const databaseName = "phase100g-close-race-" + crypto.randomUUID();
    const events = [];
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName,
      onLifecycleEvent(event) { events.push(event); }
    });
    await service.open();
    service.close();

    const deletion = await new Promise((resolve, reject) => {
      const request = indexedDB.deleteDatabase(databaseName);
      request.onsuccess = () => resolve("deleted");
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("Closed connection unexpectedly blocked deletion."));
    });
    return { deletion, events, status: service.getStatus() };
  });

  expect(result.deletion).toBe("deleted");
  expect(result.events).toHaveLength(0);
  expect(result.status).toBe("closed");
});

test("versionchange handling remains functional when BroadcastChannel is unavailable", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const databaseName = "phase100g-no-broadcast-" + crypto.randomUUID();
    const events = [];
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName,
      BroadcastChannel: null,
      onLifecycleEvent(event) { events.push(event); }
    });
    await service.open();

    const upgraded = await new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName, 2);
      request.onupgradeneeded = () => {};
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const status = service.getStatus();
    upgraded.close();
    service.close();
    return { events, status };
  });

  expect(result.status).toBe("versionchange");
  expect(result.events).toHaveLength(1);
  expect(result.events[0].newVersion).toBe(2);
});


test("an in-flight write transaction completes before a requested schema upgrade proceeds", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });
  const result = await page.evaluate(async () => {
    const databaseName = "phase100h-inflight-" + crypto.randomUUID();
    const owner = { ownerId: "phase100h-owner", sessionEpoch: "phase100h-epoch" };
    const lifecycleEvents = [];
    const service = window.Remix2048ProgressStorage.createProgressStorage({
      databaseName,
      validateOwner: token => token.ownerId === owner.ownerId && token.sessionEpoch === owner.sessionEpoch,
      onLifecycleEvent(event) { lifecycleEvents.push(event); }
    });
    await service.open();

    const originalTransaction = IDBDatabase.prototype.transaction;
    let resolveTransactionStarted;
    const transactionStarted = new Promise(resolve => { resolveTransactionStarted = resolve; });
    let observed = false;
    IDBDatabase.prototype.transaction = function (...args) {
      const transaction = Reflect.apply(originalTransaction, this, args);
      if (!observed && this.name === databaseName && args[1] === "readwrite") {
        observed = true;
        resolveTransactionStarted();
      }
      return transaction;
    };

    let checkpoint;
    try {
      checkpoint = service.checkpointActiveSession({
        score: 2048,
        payload: "x".repeat(512 * 1024)
      }, owner, 1);
      await transactionStarted;
    } finally {
      IDBDatabase.prototype.transaction = originalTransaction;
    }

    const upgrade = await new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName, 2);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains("upgradeMarker")) {
          request.result.createObjectStore("upgradeMarker");
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => {};
    });
    const checkpointResult = await checkpoint;
    const statusAfterUpgrade = service.getStatus();
    let staleReadCode;
    try { await service.readProgress(); }
    catch (error) { staleReadCode = error.code; }

    const stored = await new Promise((resolve, reject) => {
      const transaction = upgrade.transaction("records", "readonly");
      const request = transaction.objectStore("records").get("activeSession");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const version = upgrade.version;
    upgrade.close();
    service.close();

    return {
      checkpointResult,
      statusAfterUpgrade,
      staleReadCode,
      storedScore: stored && stored.snapshot && stored.snapshot.score,
      storedSequence: stored && stored.sequence,
      version,
      lifecycleEvents
    };
  });

  expect(result.checkpointResult).toMatchObject({ status: "committed", sequence: 1 });
  expect(result.version).toBe(2);
  expect(result.statusAfterUpgrade).toBe("versionchange");
  expect(result.staleReadCode).toBe("STORAGE_VERSION_CHANGED");
  expect(result.storedScore).toBe(2048);
  expect(result.storedSequence).toBe(1);
  expect(result.lifecycleEvents).toHaveLength(1);
  expect(result.lifecycleEvents[0]).toMatchObject({
    type: "versionchange",
    oldVersion: 1,
    newVersion: 2,
    action: "connection-closed"
  });
});
