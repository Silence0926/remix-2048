"use strict";

const { test, expect } = require("@playwright/test");

test("blocked upgrade waits for the one old client whose close is delayed", async ({ page }) => {
  await page.goto("/");
  await page.addScriptTag({ url: "/progress-storage.js" });

  const result = await page.evaluate(async () => {
    const api = window.Remix2048ProgressStorage;
    const databaseName = "phase100j-one-client-held-" + crypto.randomUUID();
    const eventsA = [];
    const eventsB = [];
    const clientA = api.createProgressStorage({
      databaseName,
      validateOwner: () => true,
      onLifecycleEvent: event => eventsA.push(event)
    });
    const clientB = api.createProgressStorage({
      databaseName,
      validateOwner: () => true,
      onLifecycleEvent: event => eventsB.push(event)
    });

    await clientA.open();
    await clientB.open();

    const originalClose = IDBDatabase.prototype.close;
    let closeCount = 0;
    let releaseHeldConnection = null;
    let upgradeSucceeded = false;
    let blockedCount = 0;
    let resolveBlocked;
    const blockedObserved = new Promise(resolve => { resolveBlocked = resolve; });
    let upgradePromise;

    IDBDatabase.prototype.close = function (...args) {
      if (this.name === databaseName) {
        closeCount += 1;
        if (closeCount === 2) {
          releaseHeldConnection = () => originalClose.apply(this, args);
          return;
        }
      }
      return originalClose.apply(this, args);
    };

    try {
      upgradePromise = new Promise((resolve, reject) => {
        let request;
        try { request = indexedDB.open(databaseName, 2); }
        catch (error) { reject(error); return; }
        request.onblocked = () => {
          blockedCount += 1;
          resolveBlocked();
        };
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains("phase100jMarker")) {
            request.result.createObjectStore("phase100jMarker");
          }
        };
        request.onerror = () => reject(request.error || new Error("Upgrade request failed."));
        request.onsuccess = () => {
          upgradeSucceeded = true;
          resolve(request.result);
        };
      });

      await Promise.race([
        blockedObserved,
        new Promise((_, reject) => setTimeout(() => reject(new Error("Upgrade did not become blocked.")), 3000))
      ]);

      const bothNotified = eventsA.length === 1 && eventsB.length === 1;
      const firstConnectionCloseCompleted = closeCount >= 2 && typeof releaseHeldConnection === "function";
      await new Promise(resolve => setTimeout(resolve, 50));
      const remainedBlockedUntilSecondClose = !upgradeSucceeded;

      if (typeof releaseHeldConnection !== "function") {
        throw new Error("The second old connection was not held.");
      }
      releaseHeldConnection();
      releaseHeldConnection = null;

      const upgradedDatabase = await upgradePromise;
      const output = {
        blockedCount,
        closeCount,
        bothNotified,
        firstConnectionCloseCompleted,
        remainedBlockedUntilSecondClose,
        upgradeSucceeded,
        upgradedVersion: upgradedDatabase.version,
        markerExists: upgradedDatabase.objectStoreNames.contains("phase100jMarker"),
        statusA: clientA.getStatus(),
        statusB: clientB.getStatus(),
        eventsA,
        eventsB
      };
      upgradedDatabase.close();
      return output;
    } finally {
      if (typeof releaseHeldConnection === "function") {
        releaseHeldConnection();
      }
      IDBDatabase.prototype.close = originalClose;
      clientA.close();
      clientB.close();
    }
  });

  expect(result.blockedCount).toBeGreaterThanOrEqual(1);
  expect(result.closeCount).toBe(2);
  expect(result.bothNotified).toBe(true);
  expect(result.firstConnectionCloseCompleted).toBe(true);
  expect(result.remainedBlockedUntilSecondClose).toBe(true);
  expect(result.upgradeSucceeded).toBe(true);
  expect(result.upgradedVersion).toBe(2);
  expect(result.markerExists).toBe(true);
  expect(result.statusA).toBe("versionchange");
  expect(result.statusB).toBe("versionchange");
  expect(result.eventsA).toHaveLength(1);
  expect(result.eventsB).toHaveLength(1);
});
