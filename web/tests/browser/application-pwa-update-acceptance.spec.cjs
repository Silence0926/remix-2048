"use strict";

const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { test, expect } = require("@playwright/test");

const WEB_ROOT = path.resolve(process.cwd(), "web");
const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml"
};

function createApplicationUpdateServer() {
  let workerVersion = 45;
  let failAppShellAsset = false;
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
    } catch {
      response.writeHead(400).end("Bad request");
      return;
    }

    if (pathname === "/service-worker.js") {
      const workerPath = path.join(WEB_ROOT, "service-worker.js");
      let source = fs.readFileSync(workerPath, "utf8");
      source = source.replace(
        /const CACHE_NAME = \`\$\{CACHE_PREFIX\}v\d+\`;/,
        "const CACHE_NAME = CACHE_PREFIX + 'v" + workerVersion + "';"
      );
      source += "\nself.addEventListener('message', event => { if (event.data === 'PHASE76_GET_CACHE_NAME' && event.ports[0]) event.ports[0].postMessage(CACHE_NAME); });\n";
      response.writeHead(200, {
        "Content-Type": CONTENT_TYPES[".js"],
        "Cache-Control": "no-store, no-cache, must-revalidate"
      });
      response.end(source);
      return;
    }

    if (failAppShellAsset && pathname === "/app.js") {
      response.writeHead(503, { "Cache-Control": "no-store" }).end("Simulated app-shell precache failure");
      return;
    }

    const filePath = path.resolve(WEB_ROOT, "." + pathname);
    if (filePath !== WEB_ROOT && !filePath.startsWith(WEB_ROOT + path.sep)) {
      response.writeHead(403).end("Forbidden");
      return;
    }
    fs.readFile(filePath, (error, data) => {
      if (error) {
        response.writeHead(error.code === "ENOENT" ? 404 : 500).end("Not found");
        return;
      }
      response.writeHead(200, {
        "Content-Type": CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream",
        "Cache-Control": "no-cache"
      });
      response.end(data);
    });
  });

  return {
    server,
    setWorkerVersion(version) { workerVersion = version; },
    setFailAppShellAsset(value) { failAppShellAsset = value; }
  };
}

test("the actual game reloads after a real v45-to-v46 worker update and restores the active round", async ({ browser }) => {
  const fixture = createApplicationUpdateServer();
  await new Promise(resolve => fixture.server.listen(0, "127.0.0.1", resolve));
  const address = fixture.server.address();
  const origin = "http://127.0.0.1:" + address.port;
  const context = await browser.newContext();

  try {
    const page = await context.newPage();
    await page.goto(origin + "/");
    await expect(page.locator("#pauseBtn")).toBeEnabled();

    const controlled = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error("Initial Service Worker claim timed out")), 5000);
          navigator.serviceWorker.addEventListener("controllerchange", () => {
            clearTimeout(timeout);
            resolve();
          }, { once: true });
        });
      }
      return {
        controlled: Boolean(navigator.serviceWorker.controller),
        script: registration.active && new URL(registration.active.scriptURL).pathname
      };
    });
    expect(controlled.controlled).toBeTruthy();
    expect(controlled.script).toBe("/service-worker.js");

    for (const direction of ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]) {
      await page.keyboard.press(direction);
      if (await page.locator("#steps").evaluate(node => Number(node.textContent) > 0)) break;
    }
    await expect(page.locator("#steps")).toHaveText("1");
    const before = await page.locator("#board .cell").evaluateAll(cells => cells.map(cell => cell.textContent));

    const beforeStorage = await page.evaluate(() => ({
      active: JSON.parse(localStorage.getItem("remix2048_active_session_v1")),
      progress: localStorage.getItem("remix2048_progress_v2")
    }));
    expect(beforeStorage.active).not.toBeNull();

    fixture.setWorkerVersion(46);
    const navigation = page.waitForNavigation({ waitUntil: "domcontentloaded" });
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) throw new Error("Application Service Worker registration missing");
      await registration.update();
    });
    await navigation;

    await expect(page.locator("#toast")).toContainText("Your previous round has been restored.");
    await expect(page.locator("#steps")).toHaveText("1");
    await expect(page.locator("#pauseBtn")).toHaveText("Resume");
    const after = await page.locator("#board .cell").evaluateAll(cells => cells.map(cell => cell.textContent));
    expect(after).toEqual(before);

    const afterStorage = await page.evaluate(() => ({
      active: JSON.parse(localStorage.getItem("remix2048_active_session_v1")),
      progress: localStorage.getItem("remix2048_progress_v2")
    }));
    expect(afterStorage.active.state.stepsTaken).toBe(beforeStorage.active.state.stepsTaken);
    expect(afterStorage.progress).toBe(beforeStorage.progress);

    await expect.poll(async () => {
      const names = await page.evaluate(() => caches.keys());
      return names.includes("remix2048-web-v46") && !names.includes("remix2048-web-v45");
    }).toBe(true);
  } finally {
    await context.close();
    await new Promise(resolve => fixture.server.close(resolve));
  }
});


test("a failed application update keeps v45 active and retries cleanly when the app shell recovers", async ({ browser }) => {
  const fixture = createApplicationUpdateServer();
  await new Promise(resolve => fixture.server.listen(0, "127.0.0.1", resolve));
  const address = fixture.server.address();
  const origin = "http://127.0.0.1:" + address.port;
  const context = await browser.newContext();

  try {
    const page = await context.newPage();
    await page.goto(origin + "/");
    await expect(page.locator("#pauseBtn")).toBeEnabled();

    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise(resolve => navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }));
      }
    });

    for (const direction of ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]) {
      await page.keyboard.press(direction);
      if (await page.locator("#steps").evaluate(node => Number(node.textContent) > 0)) break;
    }
    await expect(page.locator("#steps")).toHaveText("1");
    const boardBefore = await page.locator("#board .cell").evaluateAll(cells => cells.map(cell => cell.textContent));

    fixture.setWorkerVersion(46);
    fixture.setFailAppShellAsset(true);

    const failedInstall = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) throw new Error("Application Service Worker registration missing");
      const installingState = new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("Failed update did not reach a terminal worker state")), 5000);
        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          if (!worker) return;
          const finish = () => {
            if (worker.state === "redundant") {
              clearTimeout(timeout);
              resolve(worker.state);
            }
          };
          worker.addEventListener("statechange", finish);
          finish();
        }, { once: true });
      });
      await registration.update();
      return await installingState;
    });
    expect(failedInstall).toBe("redundant");

    const afterFailure = await page.evaluate(async () => ({
      controller: Boolean(navigator.serviceWorker.controller),
      activeState: (await navigator.serviceWorker.getRegistration()).active.state,
      cacheNames: await caches.keys()
    }));
    expect(afterFailure.controller).toBeTruthy();
    expect(afterFailure.activeState).toBe("activated");
    expect(afterFailure.cacheNames).toContain("remix2048-web-v45");
    expect(afterFailure.cacheNames).not.toContain("remix2048-web-v46");
    await expect(page.locator("#steps")).toHaveText("1");
    const boardAfterFailure = await page.locator("#board .cell").evaluateAll(cells => cells.map(cell => cell.textContent));
    expect(boardAfterFailure).toEqual(boardBefore);

    fixture.setFailAppShellAsset(false);
    const navigation = page.waitForNavigation({ waitUntil: "domcontentloaded" });
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      await registration.update();
    });
    await navigation;

    await expect(page.locator("#toast")).toContainText("Your previous round has been restored.");
    await expect(page.locator("#steps")).toHaveText("1");
    const boardAfterRecovery = await page.locator("#board .cell").evaluateAll(cells => cells.map(cell => cell.textContent));
    expect(boardAfterRecovery).toEqual(boardBefore);
    await expect.poll(async () => {
      const names = await page.evaluate(() => caches.keys());
      return names.includes("remix2048-web-v46") && !names.includes("remix2048-web-v45");
    }).toBe(true);
  } finally {
    await context.close();
    await new Promise(resolve => fixture.server.close(resolve));
  }
});


test("an offline update check keeps v45 playable and a later online retry upgrades the recovered round", async ({ browser }) => {
  const fixture = createApplicationUpdateServer();
  await new Promise(resolve => fixture.server.listen(0, "127.0.0.1", resolve));
  const address = fixture.server.address();
  const origin = "http://127.0.0.1:" + address.port;
  const context = await browser.newContext();

  try {
    const page = await context.newPage();
    await page.goto(origin + "/");
    await expect(page.locator("#pauseBtn")).toBeEnabled();
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise(resolve => navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }));
      }
    });

    for (const direction of ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]) {
      await page.keyboard.press(direction);
      if (await page.locator("#steps").evaluate(node => Number(node.textContent) > 0)) break;
    }
    await expect(page.locator("#steps")).toHaveText("1");
    const boardBefore = await page.locator("#board .cell").evaluateAll(cells => cells.map(cell => cell.textContent));
    const savedSessionBeforeOffline = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("remix2048_active_session_v1"))
    );

    // Observe a reload from before the offline transition: an update job that
    // was already in flight may complete and trigger controllerchange at any point.
    const updateNavigation = page.waitForEvent("framenavigated", {
      predicate: frame => frame === page.mainFrame(),
      timeout: 15000
    }).catch(() => null);

    // Go offline before changing the served script so Chromium's automatic
    // update check cannot race ahead of the explicit offline scenario.
    await context.setOffline(true);
    fixture.setWorkerVersion(46);
    const offlineUpdateCheck = await page.evaluate(async () => {
      try {
        await (await navigator.serviceWorker.getRegistration()).update();
        return "resolved";
      } catch (error) {
        return error.name;
      }
    });
    // Chromium may resolve update() even when no replacement worker can be fetched.
    // The authoritative check is whether the active worker/controller actually changed.
    expect(typeof offlineUpdateCheck).toBe("string");

    const oldWorkerStillActive = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      const controller = navigator.serviceWorker.controller;
      const controllerCacheName = await new Promise((resolve, reject) => {
        if (!controller) return reject(new Error("No active Service Worker controller"));
        const channel = new MessageChannel();
        const timeout = setTimeout(() => reject(new Error("Active worker version query timed out")), 3000);
        channel.port1.onmessage = event => {
          clearTimeout(timeout);
          resolve(event.data);
        };
        controller.postMessage("PHASE76_GET_CACHE_NAME", [channel.port2]);
      });
      return {
        active: registration.active.state,
        controller: Boolean(controller),
        controllerCacheName,
        activeSession: JSON.parse(localStorage.getItem("remix2048_active_session_v1")),
        caches: await caches.keys()
      };
    });
    expect(oldWorkerStillActive.active).toBe("activated");
    expect(oldWorkerStillActive.controller).toBeTruthy();
    expect(oldWorkerStillActive.controllerCacheName).toBe("remix2048-web-v45");
    expect(oldWorkerStillActive.caches).toContain("remix2048-web-v45");
    expect(oldWorkerStillActive.activeSession.state.stepsTaken).toBe(savedSessionBeforeOffline.state.stepsTaken);
    expect(oldWorkerStillActive.activeSession.state.grid).toEqual(savedSessionBeforeOffline.state.grid);

    // Offline app-shell reload is covered separately by the Phase 74 acceptance test.
    // Do not issue a competing manual reload while an update-triggered navigation may be pending.
    await context.setOffline(false);
    await page.evaluate(async () => {
      await (await navigator.serviceWorker.getRegistration()).update();
    }).catch(() => null); // The page may already be navigating after an automatic update.
    await updateNavigation;

    await expect(page.locator("#toast")).toContainText("Your previous round has been restored.");
    await expect(page.locator("#steps")).toHaveText("1");
    const onlineBoard = await page.locator("#board .cell").evaluateAll(cells => cells.map(cell => cell.textContent));
    expect(onlineBoard).toEqual(boardBefore);
    await expect.poll(async () => {
      const names = await page.evaluate(() => caches.keys());
      return names.includes("remix2048-web-v46") && !names.includes("remix2048-web-v45");
    }).toBe(true);
  } finally {
    await context.setOffline(false);
    await context.close();
    await new Promise(resolve => fixture.server.close(resolve));
  }
});


test("the actual game preserves one writable owner when two tabs update to v46 simultaneously", async ({ browser }) => {
  const fixture = createApplicationUpdateServer();
  await new Promise(resolve => fixture.server.listen(0, "127.0.0.1", resolve));
  const address = fixture.server.address();
  const origin = "http://127.0.0.1:" + address.port;
  const context = await browser.newContext();

  try {
    const owner = await context.newPage();
    await owner.goto(origin + "/");
    await expect(owner.locator("#pauseBtn")).toBeEnabled();
    await owner.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise(resolve => navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }));
      }
    });

    const observer = await context.newPage();
    await observer.goto(origin + "/");
    await expect(observer.locator(".session-ownership-notice")).toContainText("another tab controls this game. This tab is read-only.");
    await expect(observer.locator("#pauseBtn")).toBeDisabled();

    for (const direction of ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]) {
      await owner.keyboard.press(direction);
      if (await owner.locator("#steps").evaluate(node => Number(node.textContent) > 0)) break;
    }
    await expect(owner.locator("#steps")).toHaveText("1");
    await expect(observer.locator("#steps")).toHaveText("1");
    const boardBefore = await owner.locator("#board .cell").evaluateAll(cells => cells.map(cell => cell.textContent));

    fixture.setWorkerVersion(46);
    const ownerNavigation = owner.waitForNavigation({ waitUntil: "domcontentloaded" });
    const observerNavigation = observer.waitForNavigation({ waitUntil: "domcontentloaded" });
    await Promise.all([
      owner.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update()).catch(() => null),
      observer.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update()).catch(() => null)
    ]);
    await Promise.all([ownerNavigation, observerNavigation]);

    await expect.poll(async () => {
      const ownerEnabled = await owner.locator("#pauseBtn").isEnabled();
      const observerEnabled = await observer.locator("#pauseBtn").isEnabled();
      return Number(ownerEnabled) + Number(observerEnabled);
    }).toBe(1);

    const ownerSteps = await owner.locator("#steps").textContent();
    const observerSteps = await observer.locator("#steps").textContent();
    expect(ownerSteps).toBe("1");
    expect(observerSteps).toBe("1");
    const ownerBoard = await owner.locator("#board .cell").evaluateAll(cells => cells.map(cell => cell.textContent));
    const observerBoard = await observer.locator("#board .cell").evaluateAll(cells => cells.map(cell => cell.textContent));
    expect(ownerBoard).toEqual(boardBefore);
    expect(observerBoard).toEqual(boardBefore);

    const controllerVersions = await Promise.all([owner, observer].map(page => page.evaluate(() =>
      new Promise((resolve, reject) => {
        const controller = navigator.serviceWorker.controller;
        if (!controller) return reject(new Error("Updated tab has no Service Worker controller"));
        const channel = new MessageChannel();
        const timeout = setTimeout(() => reject(new Error("Updated worker version query timed out")), 3000);
        channel.port1.onmessage = event => {
          clearTimeout(timeout);
          resolve(event.data);
        };
        controller.postMessage("PHASE76_GET_CACHE_NAME", [channel.port2]);
      })
    )));
    expect(controllerVersions).toEqual(["remix2048-web-v46", "remix2048-web-v46"]);
  } finally {
    await context.close();
    await new Promise(resolve => fixture.server.close(resolve));
  }
});


test("a browser storage quota failure preserves the last verified round and recovers when writes resume", async ({ browser }) => {
  const fixture = createApplicationUpdateServer();
  await new Promise(resolve => fixture.server.listen(0, "127.0.0.1", resolve));
  const address = fixture.server.address();
  const origin = "http://127.0.0.1:" + address.port;
  const context = await browser.newContext();

  await context.addInitScript(() => {
    const nativeSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (this === window.localStorage &&
          key === "remix2048_active_session_backup_v1" &&
          sessionStorage.getItem("__phase78_simulate_quota") === "true") {
        throw new DOMException("Simulated storage quota exceeded", "QuotaExceededError");
      }
      return nativeSetItem.call(this, key, value);
    };
  });

  try {
    const page = await context.newPage();
    await page.goto(origin + "/");
    await expect(page.locator("#pauseBtn")).toBeEnabled();
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise(resolve => navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }));
      }
    });

    for (const direction of ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]) {
      await page.keyboard.press(direction);
      if (await page.locator("#steps").evaluate(node => Number(node.textContent) > 0)) break;
    }
    await expect(page.locator("#steps")).toHaveText("1");
    const verifiedBoard = await page.locator("#board .cell").evaluateAll(cells => cells.map(cell => cell.textContent));
    const verifiedSession = await page.evaluate(() => localStorage.getItem("remix2048_active_session_v1"));
    expect(verifiedSession).toBeTruthy();
    // Let the first move's visual lock finish before attempting the quota-failing move.
    await page.waitForTimeout(300);

    await page.evaluate(() => sessionStorage.setItem("__phase78_simulate_quota", "true"));
    for (const direction of ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"]) {
      await page.keyboard.press(direction);
      if (await page.locator("#steps").evaluate(node => Number(node.textContent) > 1)) break;
    }
    await expect(page.locator("#steps")).toHaveText("2");
    await expect(page.locator("#toast")).toContainText("previous save could not be backed up");
    const preservedSession = await page.evaluate(() => localStorage.getItem("remix2048_active_session_v1"));
    expect(preservedSession).toBe(verifiedSession);

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("#toast")).toContainText("Your previous round has been restored.");
    await expect(page.locator("#steps")).toHaveText("1");
    const restoredBoard = await page.locator("#board .cell").evaluateAll(cells => cells.map(cell => cell.textContent));
    expect(restoredBoard).toEqual(verifiedBoard);
    await expect(page.locator("#pauseBtn")).toHaveText("Resume");

    await page.evaluate(() => sessionStorage.removeItem("__phase78_simulate_quota"));
    await page.locator("#pauseBtn").click();
    await expect(page.locator("#pauseBtn")).toHaveText("Pause");
    for (const direction of ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"]) {
      await page.keyboard.press(direction);
      if (await page.locator("#steps").evaluate(node => Number(node.textContent) > 1)) break;
    }
    await expect(page.locator("#steps")).toHaveText("2");
    const recoveredSession = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("remix2048_active_session_v1"))
    );
    expect(recoveredSession.state.stepsTaken).toBe(2);
  } finally {
    await context.close();
    await new Promise(resolve => fixture.server.close(resolve));
  }
});


test("storage protection is requested only after an explicit click and reports a browser grant", async ({ browser }) => {
  const fixture = createApplicationUpdateServer();
  await new Promise(resolve => fixture.server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + fixture.server.address().port;
  const context = await browser.newContext();
  await context.addInitScript(() => {
    window.__storagePersisted = false;
    window.__storagePersistCalls = 0;
    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: {
        persisted: async () => window.__storagePersisted,
        persist: async () => {
          window.__storagePersistCalls += 1;
          window.__storagePersisted = true;
          return true;
        },
        estimate: async () => ({ usage: 1024 * 1024, quota: 10 * 1024 * 1024 })
      }
    });
  });

  try {
    const page = await context.newPage();
    await page.goto(origin + "/");
    const panel = page.locator(".storage-protection");
    await panel.locator("summary").click();
    await expect(page.locator("#storageProtectStatus")).toContainText("Best-effort storage");
    await expect(page.locator("#storageEstimateStatus")).toContainText("1.0 MB / 10.0 MB");
    expect(await page.evaluate(() => window.__storagePersistCalls)).toBe(0);

    await page.locator("#storageProtectBtn").click();
    await expect(page.locator("#storageProtectStatus")).toContainText("Storage protection granted by your browser");
    await expect(page.locator("#storageProtectBtn")).toBeDisabled();
    expect(await page.evaluate(() => window.__storagePersistCalls)).toBe(1);
  } finally {
    await context.close();
    await new Promise(resolve => fixture.server.close(resolve));
  }
});

test("storage protection denial is reported without changing or disabling local gameplay", async ({ browser }) => {
  const fixture = createApplicationUpdateServer();
  await new Promise(resolve => fixture.server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + fixture.server.address().port;
  const context = await browser.newContext();
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: {
        persisted: async () => false,
        persist: async () => false,
        estimate: async () => ({ usage: 512, quota: 4096 })
      }
    });
  });

  try {
    const page = await context.newPage();
    await page.goto(origin + "/");
    await page.locator(".storage-protection summary").click();
    await page.locator("#storageProtectBtn").click();
    await expect(page.locator("#storageProtectStatus")).toContainText("Protection was not granted");
    await expect(page.locator("#storageProtectBtn")).toBeEnabled();
    await expect(page.locator("#pauseBtn")).toBeEnabled();
  } finally {
    await context.close();
    await new Promise(resolve => fixture.server.close(resolve));
  }
});

test("storage protection API failures and missing capabilities degrade gracefully", async ({ browser }) => {
  const fixture = createApplicationUpdateServer();
  await new Promise(resolve => fixture.server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + fixture.server.address().port;
  const context = await browser.newContext();
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: {
        persisted: async () => { throw new TypeError("Storage status unavailable"); },
        persist: async () => { throw new TypeError("Storage request unavailable"); }
      }
    });
  });

  try {
    const page = await context.newPage();
    await page.goto(origin + "/");
    await page.locator(".storage-protection summary").click();
    await expect(page.locator("#storageProtectBtn")).toBeEnabled();
    await page.locator("#storageProtectBtn").click();
    await expect(page.locator("#storageProtectStatus")).toContainText("could not complete the storage protection request");
    await expect(page.locator("#pauseBtn")).toBeEnabled();
  } finally {
    await context.close();
    await new Promise(resolve => fixture.server.close(resolve));
  }
});


test("missing StorageManager support is disclosed without blocking the game", async ({ browser }) => {
  const fixture = createApplicationUpdateServer();
  await new Promise(resolve => fixture.server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + fixture.server.address().port;
  const context = await browser.newContext();
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "storage", { configurable: true, value: undefined });
  });

  try {
    const page = await context.newPage();
    await page.goto(origin + "/");
    await page.locator(".storage-protection summary").click();
    await expect(page.locator("#storageProtectStatus")).toContainText("does not expose storage persistence controls");
    await expect(page.locator("#storageProtectBtn")).toBeDisabled();
    await expect(page.locator("#pauseBtn")).toBeEnabled();
  } finally {
    await context.close();
    await new Promise(resolve => fixture.server.close(resolve));
  }
});


test("a cleared local origin save starts a clean round without claiming recovery", async ({ browser }) => {
  const fixture = createApplicationUpdateServer();
  await new Promise(resolve => fixture.server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + fixture.server.address().port;
  const context = await browser.newContext();
  await context.addInitScript(() => {
    // Clear after pagehide has saved the outgoing document, but before the
    // application initializes in the next document.
    if (sessionStorage.getItem("__simulate_cleared_origin_save") === "1") {
      localStorage.clear();
      sessionStorage.removeItem("__simulate_cleared_origin_save");
    }
  });

  try {
    const page = await context.newPage();
    await page.goto(origin + "/");
    await expect(page.locator("#pauseBtn")).toBeEnabled();
    for (const direction of ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]) {
      await page.keyboard.press(direction);
      if (await page.locator("#steps").evaluate(node => Number(node.textContent) > 0)) break;
    }
    await expect(page.locator("#steps")).toHaveText("1");
    await expect.poll(() => page.evaluate(() =>
      Boolean(localStorage.getItem("remix2048_active_session_v1"))
    )).toBe(true);

    // Clear on the next document before app scripts initialize. Clearing
    // before reload would let the current page's pagehide handler save again.
    await page.evaluate(() => {
      sessionStorage.setItem("__simulate_cleared_origin_save", "1");
    });
    await page.reload({ waitUntil: "domcontentloaded" });

    await expect(page.locator("#steps")).toHaveText("0");
    await expect(page.locator("#pauseBtn")).toBeEnabled();
    await expect(page.locator("#toast")).not.toContainText("restored");
    const newSession = await page.evaluate(() => {
      const raw = localStorage.getItem("remix2048_active_session_v1");
      return raw ? JSON.parse(raw) : null;
    });
    expect(newSession).not.toBeNull();
    expect(newSession.state.stepsTaken).toBe(0);
  } finally {
    await context.close();
    await new Promise(resolve => fixture.server.close(resolve));
  }
});


test("a portable save backup exports the active round and can restore it after confirmation", async ({ browser }) => {
  const fixture = createApplicationUpdateServer();
  await new Promise(resolve => fixture.server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + fixture.server.address().port;
  const context = await browser.newContext({ acceptDownloads: true });

  try {
    const page = await context.newPage();
    await page.goto(origin + "/");
    await expect(page.locator("#pauseBtn")).toBeEnabled();
    for (const direction of ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]) {
      await page.keyboard.press(direction);
      if (await page.locator("#steps").evaluate(node => Number(node.textContent) > 0)) break;
    }
    await expect(page.locator("#steps")).toHaveText("1");
    await expect(page.locator("#board .tile-spawn, #board .tile-merge, #board .tile-pop")).toHaveCount(0);

    await page.locator(".storage-protection summary").click();
    const downloadPromise = page.waitForEvent("download");
    await page.locator("#saveExportBtn").click();
    const download = await downloadPromise;
    const backupText = fs.readFileSync(await download.path(), "utf8");
    const backup = JSON.parse(backupText);
    expect(backup.format).toBe("remix2048-save-backup");
    expect(backup.schemaVersion).toBe(1);
    expect(backup.activeSession.state.stepsTaken).toBe(1);
    expect(backup.progression.data.stats).toBeTruthy();

    for (const direction of ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]) {
      await page.keyboard.press(direction);
      if (await page.locator("#steps").evaluate(node => Number(node.textContent) > 1)) break;
    }
    await expect(page.locator("#steps")).toHaveText("2");
    page.once("dialog", dialog => dialog.accept());
    const navigation = page.waitForNavigation({ waitUntil: "domcontentloaded" });
    await page.locator("#saveImportInput").setInputFiles({
      name: "portable-save.json",
      mimeType: "application/json",
      buffer: Buffer.from(backupText)
    });
    await navigation;
    await expect(page.locator("#steps")).toHaveText("1");
    await expect(page.locator("#pauseBtn")).toHaveText("Resume");
    await expect(page.locator("#toast")).toContainText("previous round has been restored");
  } finally {
    await context.close();
    await new Promise(resolve => fixture.server.close(resolve));
  }
});

test("a corrupt portable backup is rejected without replacing the current round", async ({ browser }) => {
  const fixture = createApplicationUpdateServer();
  await new Promise(resolve => fixture.server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + fixture.server.address().port;
  const context = await browser.newContext();

  try {
    const page = await context.newPage();
    await page.goto(origin + "/");
    await expect(page.locator("#pauseBtn")).toBeEnabled();
    for (const direction of ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]) {
      await page.keyboard.press(direction);
      if (await page.locator("#steps").evaluate(node => Number(node.textContent) > 0)) break;
    }
    await expect(page.locator("#steps")).toHaveText("1");
    const before = await page.evaluate(() => ({
      active: localStorage.getItem("remix2048_active_session_v1"),
      progress: localStorage.getItem("remix2048_progress_v2")
    }));
    await page.locator(".storage-protection summary").click();
    const corrupt = JSON.stringify({
      format: "remix2048-save-backup",
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      activeSession: null,
      progression: {},
      checksum: "00000000"
    });
    await page.locator("#saveImportInput").setInputFiles({
      name: "corrupt-save.json",
      mimeType: "application/json",
      buffer: Buffer.from(corrupt)
    });
    await expect(page.locator("#saveImportStatus")).toContainText("invalid, corrupted");
    await expect(page.locator("#steps")).toHaveText("1");
    const after = await page.evaluate(() => ({
      active: localStorage.getItem("remix2048_active_session_v1"),
      progress: localStorage.getItem("remix2048_progress_v2")
    }));
    expect(after).toEqual(before);
  } finally {
    await context.close();
    await new Promise(resolve => fixture.server.close(resolve));
  }
});


test("an oversized portable backup is rejected before parsing and leaves saves untouched", async ({ browser }) => {
  const fixture = createApplicationUpdateServer();
  await new Promise(resolve => fixture.server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + fixture.server.address().port;
  const context = await browser.newContext();

  try {
    const page = await context.newPage();
    await page.goto(origin + "/");
    await expect(page.locator("#pauseBtn")).toBeEnabled();
    await page.locator(".storage-protection summary").click();
    const before = await page.evaluate(() => ({
      active: localStorage.getItem("remix2048_active_session_v1"),
      activeBackup: localStorage.getItem("remix2048_active_session_backup_v1"),
      progress: localStorage.getItem("remix2048_progress_v2"),
      progressBackup: localStorage.getItem("remix2048_progress_v2_backup")
    }));

    await page.locator("#saveImportInput").setInputFiles({
      name: "oversized-save.json",
      mimeType: "application/json",
      buffer: Buffer.alloc(2 * 1024 * 1024 + 1, 0x20)
    });
    await expect(page.locator("#saveImportStatus")).toContainText("larger than the 2 MB safety limit");
    await expect(page.locator("#saveImportInput")).toHaveValue("");
    const after = await page.evaluate(() => ({
      active: localStorage.getItem("remix2048_active_session_v1"),
      activeBackup: localStorage.getItem("remix2048_active_session_backup_v1"),
      progress: localStorage.getItem("remix2048_progress_v2"),
      progressBackup: localStorage.getItem("remix2048_progress_v2_backup")
    }));
    expect(after).toEqual(before);
  } finally {
    await context.close();
    await new Promise(resolve => fixture.server.close(resolve));
  }
});
