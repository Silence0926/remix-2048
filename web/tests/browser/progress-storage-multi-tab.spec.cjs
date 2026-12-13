"use strict";

const { test, expect } = require("@playwright/test");

test("two old storage clients both close before a third context completes an IndexedDB upgrade", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });

  const result = await page.evaluate(async () => {
    const api = window.Remix2048ProgressStorage;
    const databaseName = "phase100i-two-old-clients-" + crypto.randomUUID();
    const eventsA = [];
    const eventsB = [];
    const oldClientA = api.createProgressStorage({
      databaseName,
      validateOwner: () => true,
      onLifecycleEvent: event => eventsA.push(event)
    });
    const oldClientB = api.createProgressStorage({
      databaseName,
      validateOwner: () => true,
      onLifecycleEvent: event => eventsB.push(event)
    });

    await oldClientA.open();
    await oldClientB.open();

    let blockedCount = 0;
    let resolveBlocked;
    const blockedObserved = new Promise(resolve => { resolveBlocked = resolve; });
    const originalClose = IDBDatabase.prototype.close;
    let closeCount = 0;
    let releaseSecondConnection;
    IDBDatabase.prototype.close = function (...args) {
      if (this.name === databaseName) {
        closeCount += 1;
        if (closeCount === 2) {
          releaseSecondConnection = () => originalClose.apply(this, args);
          return;
        }
      }
      return originalClose.apply(this, args);
    };

    let upgrade;
    try {
      upgrade = new Promise((resolve, reject) => {
        let request;
        try { request = indexedDB.open(databaseName, 2); }
        catch (error) { reject(error); return; }
        request.onblocked = () => {
          blockedCount += 1;
          resolveBlocked();
        };
        request.onupgradeneeded = () => {
          const database = request.result;
          if (!database.objectStoreNames.contains("phase100iMarker")) {
            database.createObjectStore("phase100iMarker");
          }
        };
        request.onerror = () => reject(request.error || new Error("Upgrade request failed."));
        request.onsuccess = () => resolve(request.result);
      });

      await Promise.race([
        blockedObserved,
        new Promise((_, reject) => setTimeout(() => reject(new Error("Upgrade did not enter blocked state.")), 3000))
      ]);
      const bothOldClientsNotified = eventsA.length === 1 && eventsB.length === 1;
      if (!bothOldClientsNotified) throw new Error("Both old clients did not receive versionchange before blocked.");
      if (typeof releaseSecondConnection !== "function") throw new Error("Second old connection was not held for blocked-state verification.");
      releaseSecondConnection();
      releaseSecondConnection = null;
    } finally {
      if (typeof releaseSecondConnection === "function") {
        releaseSecondConnection();
        releaseSecondConnection = null;
      }
      IDBDatabase.prototype.close = originalClose;
    }

    const upgradedDatabase = await upgrade;
    const upgradedVersion = upgradedDatabase.version;
    const markerExists = upgradedDatabase.objectStoreNames.contains("phase100iMarker");
    upgradedDatabase.close();

    let staleReadA;
    let staleReadB;
    try { await oldClientA.readProgress(); }
    catch (error) { staleReadA = error.code; }
    try { await oldClientB.readProgress(); }
    catch (error) { staleReadB = error.code; }

    const output = {
      blockedCount,
      upgradedVersion,
      markerExists,
      statusA: oldClientA.getStatus(),
      statusB: oldClientB.getStatus(),
      eventsA,
      eventsB,
      staleReadA,
      staleReadB
    };
    oldClientA.close();
    oldClientB.close();
    return output;
  });

  expect(result.blockedCount).toBeGreaterThanOrEqual(1);
  expect(result.upgradedVersion).toBe(2);
  expect(result.markerExists).toBe(true);
  expect(result.statusA).toBe("versionchange");
  expect(result.statusB).toBe("versionchange");
  expect(result.eventsA).toHaveLength(1);
  expect(result.eventsB).toHaveLength(1);
  for (const event of [result.eventsA[0], result.eventsB[0]]) {
    expect(event).toMatchObject({
      type: "versionchange",
      oldVersion: 1,
      newVersion: 2,
      action: "connection-closed"
    });
  }
  expect(result.staleReadA).toBe("STORAGE_VERSION_CHANGED");
  expect(result.staleReadB).toBe("STORAGE_VERSION_CHANGED");
});
