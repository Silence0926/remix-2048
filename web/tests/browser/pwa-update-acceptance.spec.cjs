"use strict";

const http = require("node:http");
const { test, expect } = require("@playwright/test");

function createPwaFixtureServer() {
  let version = 1;
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    if (url.pathname === "/phase76/") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      response.end("<!doctype html><html><head><meta charset='utf-8'><title>Phase 76 PWA fixture</title></head><body><main id='status'>starting</main><script>(async () => { const registration = await navigator.serviceWorker.getRegistration('./') || await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }); await navigator.serviceWorker.ready; if (!navigator.serviceWorker.controller) await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true })); window.phase76Registration = registration; document.querySelector('#status').textContent = 'controlled'; })();</script></body></html>");
      return;
    }
    if (url.pathname === "/phase76/sw.js") {
      const worker = "const VERSION = " + version + ";\n" +
        "const PREFIX = 'phase76-update-fixture-';\n" +
        "const CACHE = PREFIX + 'v' + VERSION;\n" +
        "self.addEventListener('install', event => { event.waitUntil((async () => { const cache = await caches.open(CACHE); await cache.put(new URL('version.txt', self.registration.scope), new Response(String(VERSION))); await self.skipWaiting(); })()); });\n" +
        "self.addEventListener('activate', event => { event.waitUntil((async () => { const keys = await caches.keys(); await Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key))); await self.clients.claim(); })()); });\n" +
        "self.addEventListener('message', event => { if (event.data === 'VERSION') event.ports[0].postMessage(VERSION); });\n";
      response.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "no-store" });
      response.end(worker);
      return;
    }
    response.writeHead(404);
    response.end("not found");
  });
  return { server, setVersion(nextVersion) { version = nextVersion; } };
}

async function controlledWorkerVersion(page) {
  return page.evaluate(() => new Promise(resolve => {
    const controller = navigator.serviceWorker.controller;
    if (!controller) return resolve(null);
    const channel = new MessageChannel();
    const finish = (version) => {
      clearTimeout(timeout);
      channel.port1.close();
      channel.port2.close();
      resolve(version);
    };
    const timeout = setTimeout(() => finish(null), 1000);
    channel.port1.onmessage = event => finish(event.data);
    try {
      controller.postMessage("VERSION", [channel.port2]);
    } catch {
      finish(null);
    }
  }));
}

test("a real browser-managed Service Worker update takes over two tabs and preserves origin storage", async ({ browser }) => {
  const fixture = createPwaFixtureServer();
  await new Promise(resolve => fixture.server.listen(0, "127.0.0.1", resolve));
  const address = fixture.server.address();
  const origin = "http://127.0.0.1:" + address.port;
  const context = await browser.newContext();

  try {
    const firstTab = await context.newPage();
    await firstTab.goto(origin + "/phase76/");
    await expect(firstTab.locator("#status")).toHaveText("controlled");
    await expect.poll(() => controlledWorkerVersion(firstTab)).toBe(1);

    await firstTab.evaluate(() => {
      localStorage.setItem("remix2048_active_session_v1", JSON.stringify({
        modeName: "Classic",
        state: { board: [[2, 0, 0, 0], [0, 4, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], steps: 7 }
      }));
      localStorage.setItem("remix2048_progress_v2", JSON.stringify({
        data: { stats: { games: 3, totalScore: 1280 }, history: [{ mode: "Classic" }] }
      }));
    });

    const secondTab = await context.newPage();
    await secondTab.goto(origin + "/phase76/");
    await expect(secondTab.locator("#status")).toHaveText("controlled");
    await expect.poll(() => controlledWorkerVersion(secondTab)).toBe(1);

    fixture.setVersion(2);
    // Observe the browser-managed update lifecycle explicitly. update() only
    // starts/checks an update; it is not itself a guarantee that the new worker
    // has installed, activated, or taken control of existing clients.
    await firstTab.evaluate(async () => {
      const registration = window.phase76Registration;
      const installingWorker = new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("Timed out waiting for Service Worker updatefound")), 10000);
        const onUpdateFound = () => {
          clearTimeout(timeout);
          const worker = registration.installing;
          if (!worker) {
            reject(new Error("updatefound fired without an installing worker"));
            return;
          }
          resolve(worker);
        };
        registration.addEventListener("updatefound", onUpdateFound, { once: true });
      });

      await registration.update();
      const worker = await installingWorker;
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("New Service Worker did not activate within 10 seconds")), 10000);
        const onStateChange = () => {
          if (worker.state === "activated") {
            clearTimeout(timeout);
            resolve();
          } else if (worker.state === "redundant") {
            clearTimeout(timeout);
            reject(new Error("New Service Worker became redundant before activation"));
          }
        };
        worker.addEventListener("statechange", onStateChange);
        onStateChange();
      });
    });

    // Activation with clients.claim() must take over both already-open tabs.
    // Polling the controller is intentionally separate from waiting for the
    // registration's active worker: it verifies the actual client takeover.
    await expect.poll(() => controlledWorkerVersion(firstTab), { timeout: 15000 }).toBe(2);
    await expect.poll(() => controlledWorkerVersion(secondTab), { timeout: 15000 }).toBe(2);

    const preserved = await firstTab.evaluate(() => ({
      active: JSON.parse(localStorage.getItem("remix2048_active_session_v1")),
      progress: JSON.parse(localStorage.getItem("remix2048_progress_v2"))
    }));
    expect(preserved.active.state.steps).toBe(7);
    expect(preserved.active.state.board[0][0]).toBe(2);
    expect(preserved.progress.data.stats.games).toBe(3);
    expect(preserved.progress.data.history).toHaveLength(1);

    await expect.poll(async () => {
      const names = await firstTab.evaluate(() => caches.keys());
      return names.includes("phase76-update-fixture-v2") && !names.includes("phase76-update-fixture-v1");
    }).toBe(true);

    const secondTabStorage = await secondTab.evaluate(() => ({
      active: JSON.parse(localStorage.getItem("remix2048_active_session_v1")),
      progress: JSON.parse(localStorage.getItem("remix2048_progress_v2"))
    }));
    expect(secondTabStorage.active.state.steps).toBe(7);
    expect(secondTabStorage.progress.data.stats.totalScore).toBe(1280);
  } finally {
    await context.close();
    await new Promise(resolve => fixture.server.close(resolve));
  }
});
