"use strict";

const { test, expect } = require("@playwright/test");

async function openPrototype(page) {
  await page.goto("/");
  await page.addScriptTag({ url: "/indexeddb-store.js" });
  return page.evaluate(async () => {
    const api = window.Remix2048IndexedDB;
    const db = await api.openDatabase({ name: "remix2048-phase99-test-" + crypto.randomUUID() });
    const result = { name: db.name, version: db.version };
    db.close();
    return result;
  });
}

test("IndexedDB prototype opens an isolated versioned database", async ({ page }) => {
  const result = await openPrototype(page);
  expect(result.version).toBe(1);
  expect(result.name).toContain("remix2048-phase99-test-");
});

test("round completion atomically updates progress and removes session and journal", async ({ page }) => {
  await openPrototype(page);
  const outcome = await page.evaluate(async () => {
    const api = window.Remix2048IndexedDB;
    const name = "remix2048-phase99-completion";
    const db = await api.openDatabase({ name });
    const seed = db.transaction(api.STORE_NAME, "readwrite");
    const store = seed.objectStore(api.STORE_NAME);
    store.put({ gamesPlayed: 3, bestScore: 120 }, "progress");
    store.put({ completionId: "round-42" }, "pendingCompletion");
    store.put({ board: [[2, 2], [0, 0]] }, "activeSession");
    await new Promise((resolve, reject) => { seed.oncomplete = resolve; seed.onabort = () => reject(seed.error); });
    const committed = await api.finalizeCompletion(db, "round-42", { gamesPlayed: 4, bestScore: 256 });
    const records = await api.readAllRecords(db);
    const duplicate = await api.finalizeCompletion(db, "round-42", { gamesPlayed: 5, bestScore: 512 });
    db.close();
    return { committed, duplicate, records };
  });
  expect(outcome.committed.status).toBe("committed");
  expect(outcome.duplicate.status).toBe("already-completed");
  expect(outcome.records.progress.gamesPlayed).toBe(4);
  expect(outcome.records.progress.lastCompletionId).toBe("round-42");
  expect(outcome.records.progressBackup.gamesPlayed).toBe(3);
  expect(outcome.records.pendingCompletion).toBeUndefined();
  expect(outcome.records.activeSession).toBeUndefined();
});

test("backup replacement is atomic when a structured-clone write fails", async ({ page }) => {
  await openPrototype(page);
  const outcome = await page.evaluate(async () => {
    const api = window.Remix2048IndexedDB;
    const name = "remix2048-phase99-abort";
    const db = await api.openDatabase({ name });
    const seed = db.transaction(api.STORE_NAME, "readwrite");
    seed.objectStore(api.STORE_NAME).put({ revision: 1, score: 10 }, "progress");
    await new Promise((resolve, reject) => { seed.oncomplete = resolve; seed.onabort = () => reject(seed.error); });

    let failed = false;
    try {
      await api.replaceSaveState(db, {
        progress: { revision: 2, score: 99 },
        activeSession: { invalidFunction: () => "not cloneable" }
      });
    } catch {
      failed = true;
    }
    const records = await api.readAllRecords(db);
    db.close();
    return { failed, records };
  });
  expect(outcome.failed).toBe(true);
  expect(outcome.records.progress).toEqual({ revision: 1, score: 10 });
  expect(outcome.records.progressBackup).toBeUndefined();
});

test("legacy migration is additive, idempotent and refuses to overwrite an existing database", async ({ page }) => {
  await openPrototype(page);
  const outcome = await page.evaluate(async () => {
    const api = window.Remix2048IndexedDB;
    const name = "remix2048-phase99-migration";
    const db = await api.openDatabase({ name });
    const source = {
      progress: { revision: 7, gamesPlayed: 11 },
      activeSession: { board: [[2, 0], [0, 0]] }
    };
    const first = await api.migrateValidatedSnapshot(db, source, "legacy-sha256-example");
    const second = await api.migrateValidatedSnapshot(db, source, "legacy-sha256-example");
    const records = await api.readAllRecords(db);
    let refused = false;
    try {
      await api.migrateValidatedSnapshot(db, {
        progress: { revision: 8, gamesPlayed: 99 }
      }, "different-source");
    } catch {
      refused = true;
    }
    const after = await api.readAllRecords(db);
    db.close();
    return { first, second, records, refused, after };
  });
  expect(outcome.first.status).toBe("migrated");
  expect(outcome.second.status).toBe("already-migrated");
  expect(outcome.records.progress.gamesPlayed).toBe(11);
  expect(outcome.records.activeSession).toBeTruthy();
  expect(outcome.records.migrationMetadata.sourceDigest).toBe("legacy-sha256-example");
  expect(outcome.refused).toBe(false);
  expect(outcome.after.progress.gamesPlayed).toBe(11);
});

test("prototype reports unavailable IndexedDB rather than silently falling back", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/indexeddb-store.js" });
  const message = await page.evaluate(async () => {
    try {
      await window.Remix2048IndexedDB.openDatabase({ indexedDB: null });
      return null;
    } catch (error) {
      return error.message;
    }
  });
  expect(message).toBe("IndexedDB is unavailable in this environment.");
});


test("blocked schema upgrade resumes after the older connection closes", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/indexeddb-store.js" });
  const outcome = await page.evaluate(async () => {
    const api = window.Remix2048IndexedDB;
    const name = "remix2048-phase100-blocked-upgrade-" + crypto.randomUUID();
    const older = await new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(api.STORE_NAME);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    let markBlocked;
    const blocked = new Promise(resolve => { markBlocked = resolve; });
    const upgrade = api.openDatabase({ name, version: 2, onBlocked: markBlocked });
    await blocked;
    older.close();
    const upgraded = await upgrade;
    const result = { version: upgraded.version, stores: Array.from(upgraded.objectStoreNames) };
    upgraded.close();
    return result;
  });
  expect(outcome.version).toBe(2);
  expect(outcome.stores).toContain("records");
});

test("committed records survive database connection close and page reload", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/indexeddb-store.js" });
  const name = "remix2048-phase100-reopen-" + await page.evaluate(() => crypto.randomUUID());
  await page.evaluate(async name => {
    const api = window.Remix2048IndexedDB;
    const db = await api.openDatabase({ name });
    const tx = db.transaction(api.STORE_NAME, "readwrite");
    tx.objectStore(api.STORE_NAME).put({ gamesPlayed: 23, bestScore: 4096 }, "progress");
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
    db.close();
  }, name);
  await page.reload();
  await page.addScriptTag({ url: "/indexeddb-store.js" });
  const saved = await page.evaluate(async name => {
    const api = window.Remix2048IndexedDB;
    const db = await api.openDatabase({ name });
    const progress = await api.readRecord(db, "progress");
    db.close();
    return progress;
  }, name);
  expect(saved).toEqual({ gamesPlayed: 23, bestScore: 4096 });
});

test("concurrent tabs serialize active-session checkpoints without losing a write", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/indexeddb-store.js" });
  const second = await page.context().newPage();
  await second.goto("/");
  await second.addScriptTag({ url: "/indexeddb-store.js" });
  const name = "remix2048-phase100-concurrent-" + await page.evaluate(() => crypto.randomUUID());
  const outcomes = await Promise.all([
    page.evaluate(async name => {
      const api = window.Remix2048IndexedDB;
      const db = await api.openDatabase({ name });
      const result = await api.writeActiveSession(db, { tab: "A", sequence: 1 });
      db.close();
      return result;
    }, name),
    second.evaluate(async name => {
      const api = window.Remix2048IndexedDB;
      const db = await api.openDatabase({ name });
      const result = await api.writeActiveSession(db, { tab: "B", sequence: 1 });
      db.close();
      return result;
    }, name)
  ]);
  const records = await page.evaluate(async name => {
    const api = window.Remix2048IndexedDB;
    const db = await api.openDatabase({ name });
    const result = await api.readAllRecords(db);
    db.close();
    return result;
  }, name);
  await second.close();
  expect(outcomes).toHaveLength(2);
  expect(records.activeSession.tab).toMatch(/^(A|B)$/);
  expect(records.activeSessionBackup.tab).toMatch(/^(A|B)$/);
  expect(records.activeSession.tab).not.toBe(records.activeSessionBackup.tab);
});

test("deleted prototype database can be recreated as a clean empty database", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/indexeddb-store.js" });
  const result = await page.evaluate(async () => {
    const api = window.Remix2048IndexedDB;
    const name = "remix2048-phase100-delete-" + crypto.randomUUID();
    const db = await api.openDatabase({ name });
    const tx = db.transaction(api.STORE_NAME, "readwrite");
    tx.objectStore(api.STORE_NAME).put({ gamesPlayed: 9 }, "progress");
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
    db.close();
    await new Promise((resolve, reject) => {
      const request = indexedDB.deleteDatabase(name);
      request.onsuccess = resolve;
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("Database deletion unexpectedly blocked."));
    });
    const recreated = await api.openDatabase({ name });
    const records = await api.readAllRecords(recreated);
    recreated.close();
    return records;
  });
  expect(result).toEqual({});
});


test("quota-style IndexedDB write failure is propagated without reporting a commit", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/indexeddb-store.js" });
  const outcome = await page.evaluate(async () => {
    const api = window.Remix2048IndexedDB;
    const quotaError = new DOMException("Injected storage quota exhaustion", "QuotaExceededError");
    let request;
    const tx = {
      error: null,
      objectStore() {
        return {
          get() {
            request = {};
            return request;
          },
          put() {
            throw quotaError;
          }
        };
      },
      abort() {
        this.error = this.__prototypeError || quotaError;
        if (typeof this.onabort === "function") this.onabort();
      }
    };
    const fakeDb = { transaction() { return tx; } };
    const pending = api.writeActiveSession(fakeDb, { board: [[2, 0], [0, 0]] });
    queueMicrotask(() => {
      request.result = { board: [[0, 0], [0, 0]] };
      request.onsuccess();
    });
    try {
      await pending;
      return { committed: true, errorName: null };
    } catch (error) {
      return { committed: false, errorName: error.name, message: error.message };
    }
  });
  expect(outcome.committed).toBe(false);
  expect(outcome.errorName).toBe("QuotaExceededError");
});
