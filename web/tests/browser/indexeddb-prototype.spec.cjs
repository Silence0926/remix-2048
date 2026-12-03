"use strict";

const { test, expect, chromium } = require("@playwright/test");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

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
        this.error = quotaError;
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


test("IndexedDB records survive a full Chromium process close and relaunch with the same profile", async ({}, testInfo) => {
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "remix2048-idb-restart-"));
  const databaseName = "remix2048-phase99-process-restart-" + crypto.randomUUID();
  const baseURL = testInfo.project.use.baseURL;
  let context;

  try {
    context = await chromium.launchPersistentContext(userDataDir, { headless: true });
    const firstPage = await context.newPage();
    await firstPage.goto(baseURL);
    await firstPage.addScriptTag({ url: "/indexeddb-store.js" });
    const seeded = await firstPage.evaluate(async name => {
      const api = window.Remix2048IndexedDB;
      const db = await api.openDatabase({ name });
      const tx = db.transaction(api.STORE_NAME, "readwrite");
      const store = tx.objectStore(api.STORE_NAME);
      store.put({ revision: 17, gamesPlayed: 42, bestScore: 8192 }, "progress");
      store.put({ revision: 16, gamesPlayed: 41, bestScore: 4096 }, "progressBackup");
      store.put({ roundId: "restart-round-7", board: [[2, 4], [8, 0]] }, "activeSession");
      store.put({ id: "restart-round-7", score: 8192 }, "pendingCompletion");
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return true;
    }, databaseName);
    expect(seeded).toBe(true);

    // Closing a persistent context shuts down the dedicated Chromium process.
    await context.close();
    context = undefined;

    // Relaunch Chromium against the exact same on-disk browser profile.
    context = await chromium.launchPersistentContext(userDataDir, { headless: true });
    const secondPage = await context.newPage();
    await secondPage.goto(baseURL);
    await secondPage.addScriptTag({ url: "/indexeddb-store.js" });
    const records = await secondPage.evaluate(async name => {
      const api = window.Remix2048IndexedDB;
      const db = await api.openDatabase({ name });
      const saved = await api.readAllRecords(db);
      db.close();
      return saved;
    }, databaseName);

    expect(records.progress).toEqual({ revision: 17, gamesPlayed: 42, bestScore: 8192 });
    expect(records.progressBackup).toEqual({ revision: 16, gamesPlayed: 41, bestScore: 4096 });
    expect(records.activeSession).toEqual({ roundId: "restart-round-7", board: [[2, 4], [8, 0]] });
    expect(records.pendingCompletion).toEqual({ id: "restart-round-7", score: 8192 });
  } finally {
    if (context) await context.close();
    await fs.rm(userDataDir, { recursive: true, force: true });
  }
});


test("Chromium-enforced origin quota rejects an oversized IndexedDB write atomically", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/indexeddb-store.js" });
  const client = await page.context().newCDPSession(page);
  const origin = new URL(page.url()).origin;
  const name = "remix2048-phase99-browser-quota-" + await page.evaluate(() => crypto.randomUUID());

  try {
    await page.evaluate(async name => {
      const api = window.Remix2048IndexedDB;
      const db = await api.openDatabase({ name });
      const tx = db.transaction(api.STORE_NAME, "readwrite");
      tx.objectStore(api.STORE_NAME).put({ marker: "before-quota" }, "activeSession");
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
      db.close();
    }, name);

    await client.send("Storage.overrideQuotaForOrigin", { origin, quotaSize: 1024 });
    const quota = await client.send("Storage.getUsageAndQuota", { origin });
    expect(quota.overrideActive).toBe(true);
    expect(quota.quota).toBe(1024);

    const failure = await page.evaluate(async name => {
      const api = window.Remix2048IndexedDB;
      const db = await api.openDatabase({ name });
      let errorName = null;
      try {
        const payload = new Uint8Array(2 * 1024 * 1024);
        // Avoid highly compressible repeated bytes; IndexedDB backends may compress stored values.
        for (let offset = 0; offset < payload.length; offset += 65536) {
          crypto.getRandomValues(payload.subarray(offset, Math.min(offset + 65536, payload.length)));
        }
        await api.writeActiveSession(db, {
          marker: "oversized",
          payload
        });
      } catch (error) {
        errorName = error.name;
      }
      db.close();
      return errorName;
    }, name);

    expect(failure).toBe("QuotaExceededError");
  } finally {
    await client.send("Storage.overrideQuotaForOrigin", { origin }).catch(() => {});
    await client.detach();
  }

  const records = await page.evaluate(async name => {
    const api = window.Remix2048IndexedDB;
    const db = await api.openDatabase({ name });
    const saved = await api.readAllRecords(db);
    db.close();
    return saved;
  }, name);
  expect(records.activeSession).toEqual({ marker: "before-quota" });
  expect(records.activeSessionBackup).toBeUndefined();
});
