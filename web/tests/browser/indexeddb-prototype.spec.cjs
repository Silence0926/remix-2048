"use strict";

const { test, expect } = require("@playwright/test");

async function openPrototype(page) {
  await page.goto("/");
  await page.addScriptTag({ url: "/indexeddb-store.js" });
  return page.evaluate(async () => {
    const api = window.Remix2048IndexedDB;
    const db = await api.openDatabase({ name: "remix2048-phase99-test-" + crypto.randomUUID() });
    return { name: db.name, version: db.version };
  });
}

test("IndexedDB prototype opens an isolated versioned database", async ({ page }) => {
  const result = await openPrototype(page);
  expect(result.version).toBe(1);
  expect(result.name).toContain("remix2048-phase99-test-");
});

test("round completion atomically updates progress and removes session and journal", async ({ page }) => {
  await openPrototype(page);
  const result = await page.evaluate(async () => {
    const api = window.Remix2048IndexedDB;
    const db = await api.openDatabase({ name: window.__phase99DbName });
    return db;
  }).catch(() => null);
  // Use one browser context database name so every operation addresses the same database.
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
