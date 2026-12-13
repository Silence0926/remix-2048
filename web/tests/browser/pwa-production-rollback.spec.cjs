"use strict";

const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { test, expect } = require("@playwright/test");

const WEB_ROOT = path.resolve(__dirname, "../..");
const PRODUCTION_WORKER = fs.readFileSync(path.join(WEB_ROOT, "service-worker.js"), "utf8");

function createProductionWorkerFixture() {
  let cacheVersion = "v46";
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    if (url.pathname === "/phase100b-worker-fixture.html") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      response.end("<!doctype html><html><head><meta charset='utf-8'><title>Production worker rollback fixture</title></head><body><main>worker rollback fixture</main></body></html>");
      return;
    }
    if (url.pathname === "/service-worker.js") {
      const source = PRODUCTION_WORKER.replace(
        'const CACHE_NAME = `${CACHE_PREFIX}v46`;',
        `const CACHE_NAME = \`\${CACHE_PREFIX}${cacheVersion}\`;`
      );
      response.writeHead(200, {
        "Content-Type": "application/javascript; charset=utf-8",
        "Cache-Control": "no-store"
      });
      response.end(source);
      return;
    }

    const relative = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname.slice(1));
    const filename = path.resolve(WEB_ROOT, relative);
    if (!filename.startsWith(WEB_ROOT + path.sep) && filename !== path.join(WEB_ROOT, "index.html")) {
      response.writeHead(403);
      response.end("forbidden");
      return;
    }
    fs.readFile(filename, (error, bytes) => {
      if (error) {
        response.writeHead(404);
        response.end("not found");
        return;
      }
      const extension = path.extname(filename);
      const contentType = extension === ".html" ? "text/html; charset=utf-8"
        : extension === ".js" ? "application/javascript; charset=utf-8"
        : extension === ".css" ? "text/css; charset=utf-8"
        : extension === ".webmanifest" ? "application/manifest+json"
        : extension === ".svg" ? "image/svg+xml"
        : "application/octet-stream";
      response.writeHead(200, { "Content-Type": contentType });
      response.end(bytes);
    });
  });

  return {
    server,
    setCacheVersion(version) { cacheVersion = version; }
  };
}

async function readCacheNames(page) {
  return page.evaluate(() => caches.keys());
}

async function seedPrototypeIndexedDb(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open("remix2048-player-data-prototype", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("records");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("records", "readwrite");
      tx.objectStore("records").put({
        revision: 17,
        stats: { games: 6, bestScore: 4096 }
      }, "progress");
      tx.objectStore("records").put({
        algorithm: "SHA-256",
        canonicalization: "remix2048-stable-json-v1",
        digest: "a".repeat(64)
      }, "progressIntegrity");
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }));
}

async function readOriginStorage(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open("remix2048-player-data-prototype");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("records", "readonly");
      const progressRequest = tx.objectStore("records").get("progress");
      const digestRequest = tx.objectStore("records").get("progressIntegrity");
      let progress, integrity;
      progressRequest.onsuccess = () => { progress = progressRequest.result; };
      digestRequest.onsuccess = () => { integrity = digestRequest.result; };
      tx.oncomplete = () => {
        db.close();
        resolve({
          localMarker: localStorage.getItem("phase100b_rollback_marker"),
          legacyProgress: localStorage.getItem("remix2048_progress_v2"),
          progress,
          integrity
        });
      };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }));
}

test("the production Service Worker can be rolled back without deleting LocalStorage or IndexedDB data", async ({ browser }) => {
  const fixture = createProductionWorkerFixture();
  await new Promise(resolve => fixture.server.listen(0, "127.0.0.1", resolve));
  const address = fixture.server.address();
  const origin = "http://127.0.0.1:" + address.port;
  const context = await browser.newContext();

  try {
    const page = await context.newPage();
    // Keep this harness page independent of app.js so controller changes do not
    // trigger the production app's optional reload behavior during the test.
    await page.goto(origin + "/phase100b-worker-fixture.html");
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.register("/service-worker.js", {
        scope: "/",
        updateViaCache: "none"
      });
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise(resolve => navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }));
      }
      window.phase100bProductionRegistration = registration;
    });
    await expect.poll(async () => (await readCacheNames(page)).includes("remix2048-web-v46")).toBe(true);

    await page.evaluate(() => {
      localStorage.setItem("phase100b_rollback_marker", "local-save-survives");
      localStorage.setItem("remix2048_progress_v2", JSON.stringify({
        version: 2,
        data: { stats: { games: 6, bestScore: 4096 } }
      }));
    });
    await seedPrototypeIndexedDb(page);

    fixture.setCacheVersion("v47");
    await page.waitForTimeout(1200);
    await page.evaluate(() => window.phase100bProductionRegistration.update());
    await expect.poll(async () => {
      const names = await readCacheNames(page);
      return names.includes("remix2048-web-v47") && names.includes("remix2048-web-v46");
    }, { timeout: 15000 }).toBe(true);

    const afterUpgrade = await readOriginStorage(page);
    expect(afterUpgrade.localMarker).toBe("local-save-survives");
    expect(afterUpgrade.progress.revision).toBe(17);
    expect(afterUpgrade.progress.stats.bestScore).toBe(4096);
    expect(afterUpgrade.integrity.algorithm).toBe("SHA-256");

    fixture.setCacheVersion("v46");
    await page.waitForTimeout(1200);
    await page.evaluate(() => window.phase100bProductionRegistration.update());
    await expect.poll(async () => {
      const names = await readCacheNames(page);
      return names.includes("remix2048-web-v46") && !names.includes("remix2048-web-v47");
    }, { timeout: 15000 }).toBe(true);

    const afterRollback = await readOriginStorage(page);
    expect(afterRollback.localMarker).toBe("local-save-survives");
    expect(afterRollback.legacyProgress).toContain('"bestScore":4096');
    expect(afterRollback.progress.revision).toBe(17);
    expect(afterRollback.progress.stats.games).toBe(6);
    expect(afterRollback.integrity.canonicalization).toBe("remix2048-stable-json-v1");

    // A later release retains only its immediate predecessor, bounding cache growth.
    fixture.setCacheVersion("v47");
    await page.waitForTimeout(1200);
    await page.evaluate(() => window.phase100bProductionRegistration.update());
    await expect.poll(async () => (await readCacheNames(page)).includes("remix2048-web-v47")).toBe(true);

    fixture.setCacheVersion("v48");
    await page.waitForTimeout(1200);
    await page.evaluate(() => window.phase100bProductionRegistration.update());
    await expect.poll(async () => {
      const names = await readCacheNames(page);
      return names.includes("remix2048-web-v48") &&
        names.includes("remix2048-web-v47") &&
        !names.includes("remix2048-web-v46");
    }, { timeout: 15000 }).toBe(true);
  } finally {
    await context.close();
    await new Promise(resolve => fixture.server.close(resolve));
  }
});


test("the current application continues to read LocalStorage when a newer prototype IndexedDB record exists", async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: "block" });
  const page = await context.newPage();
  try {
    await page.route("**/app.js", async route => {
      const response = await route.fetch();
      const source = await response.text();
      const usesIndexedDB = /indexedDB/i.test(source);
      const exposed = source.replace(
        "new Remix2048Web();",
        "window.__phase100LiveGame = new Remix2048Web(); window.__phase100AppSourceUsesIndexedDB = " + String(usesIndexedDB) + ";"
      );
      await route.fulfill({ response, body: exposed });
    });
    await page.goto("/");
    await page.waitForFunction(() => Boolean(window.__phase100LiveGame));

    const result = await page.evaluate(async () => {
      const game = window.__phase100LiveGame;
      const payload = game.buildLegacyProgressPayload();
      payload.stats.games = 7;
      payload.stats.bestScore = 777;
      payload.stats.totalScore = 1777;
      const envelope = {
        version: 3,
        revision: 9,
        checksum: game.checksumProgressPayload(payload),
        data: payload
      };
      const serialized = JSON.stringify(envelope);
      localStorage.setItem(game.getLocalProgressKey(), serialized);
      localStorage.setItem(game.getLocalProgressBackupKey(), serialized);

      await new Promise((resolve, reject) => {
        const request = indexedDB.open("remix2048-player-data-prototype", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("records");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction("records", "readwrite");
          tx.objectStore("records").put({ revision: 99, stats: { games: 999, bestScore: 999999 } }, "progress");
          tx.objectStore("records").put({
            algorithm: "SHA-256",
            digest: "b".repeat(64),
            canonicalization: "remix2048-stable-json-v1"
          }, "progressIntegrity");
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onerror = () => { db.close(); reject(tx.error); };
        };
      });
      return { localStorageEnvelope: serialized };
    });

    await page.reload();
    await page.waitForFunction(() => Boolean(window.__phase100LiveGame));
    const afterReload = await page.evaluate(async () => {
      const game = window.__phase100LiveGame;
      const selected = game.readUnifiedProgressEnvelope();
      const progress = game.readUnifiedProgress();
      const indexedDb = await new Promise((resolve, reject) => {
        const request = indexedDB.open("remix2048-player-data-prototype");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction("records", "readonly");
          const read = tx.objectStore("records").get("progress");
          read.onsuccess = () => resolve(read.result);
          tx.onerror = () => { db.close(); reject(tx.error); };
          tx.oncomplete = () => db.close();
        };
      });
      return {
        source: selected.source,
        revision: selected.envelope && selected.envelope.revision,
        games: progress && progress.stats.games,
        bestScore: progress && progress.stats.bestScore,
        indexedDbRevision: indexedDb.revision,
        indexedDbGames: indexedDb.stats.games,
        localStorageEnvelope: localStorage.getItem(game.getLocalProgressKey()),
        appSourceUsesIndexedDB: window.__phase100AppSourceUsesIndexedDB
      };
    });

    expect(afterReload.source).toBe("primary");
    expect(afterReload.revision).toBe(9);
    expect(afterReload.games).toBe(7);
    expect(afterReload.bestScore).toBe(777);
    expect(afterReload.indexedDbRevision).toBe(99);
    expect(afterReload.indexedDbGames).toBe(999);
    expect(afterReload.localStorageEnvelope).toBe(result.localStorageEnvelope);
    expect(afterReload.appSourceUsesIndexedDB).toBe(false);
  } finally {
    await context.close();
  }
});
