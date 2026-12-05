"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const workerPath = path.join(__dirname, "..", "service-worker.js");
const workerSource = fs.readFileSync(workerPath, "utf8");

function createWorkerHarness(options = {}) {
  const handlers = new Map();
  const cacheNames = options.cacheNames || ["remix2048-web-v25", "remix2048-web-v26", "remix2048-web-v27", "remix2048-web-v28", "remix2048-web-v29", "remix2048-web-v30", "remix2048-web-v31", "remix2048-web-v32", "remix2048-web-v33", "remix2048-web-v34", "remix2048-web-v35", "remix2048-web-v36", "remix2048-web-v37", "remix2048-web-v38", "remix2048-web-v39", "remix2048-web-v40", "remix2048-web-v41", "remix2048-web-v42", "remix2048-web-v43", "remix2048-web-v44", "remix2048-web-v45", "unrelated-cache"];
  const cacheValues = new Map();
  const calls = { opened: [], deleted: [], added: [], claimed: 0, skipped: 0, puts: [] };
  const cache = {
    async addAll(assets) { if (options.addAllError) throw options.addAllError; calls.added.push(Array.from(assets)); },
    async match(request) {
      const key = typeof request === "string" ? request : request.url;
      return cacheValues.get(key) || null;
    },
    async put(request, response) {
      const key = typeof request === "string" ? request : request.url;
      cacheValues.set(key, response);
      calls.puts.push(key);
    }
  };
  const caches = {
    async open(name) { calls.opened.push(name); if (options.openError) throw options.openError; return cache; },
    async keys() { if (options.keysError) throw options.keysError; return cacheNames.slice(); },
    async delete(name) { calls.deleted.push(name); if (options.deleteError) throw options.deleteError; return true; }
  };
  const self = {
    location: { origin: "https://game.example" },
    registration: { scope: options.scope || "https://game.example/remix-2048/" },
    clients: { async claim() { calls.claimed += 1; } },
    async skipWaiting() { calls.skipped += 1; },
    addEventListener(type, handler) { handlers.set(type, handler); }
  };
  const context = {
    self, caches, URL, Promise, Response,
    fetch: options.fetch || (async () => new Response("network", { status: 200 }))
  };
  vm.runInNewContext(workerSource, context, { filename: "service-worker.js" });
  return {
    handlers, calls, cacheValues, cache,
    async dispatch(type, event) {
      const handler = handlers.get(type);
      assert.equal(typeof handler, "function", type + " listener is registered");
      handler(event);
      if (event.waiting) await Promise.all(event.waiting);
      if (event.response) return event.response;
      return undefined;
    }
  };
}

test("Service Worker install precaches the declared app shell and requests activation", async () => {
  const harness = createWorkerHarness();
  const waiting = [];
  await harness.dispatch("install", { waitUntil(promise) { waiting.push(promise); } });
  await Promise.all(waiting);
  assert.equal(harness.calls.opened[0], "remix2048-web-v46");
  assert.deepEqual(harness.calls.added[0], [
    "./", "./index.html", "./styles.css", "./app.js", "./config.js",
    "./manifest.webmanifest", "./icons/icon-192.svg", "./icons/icon-512.svg"
  ]);
  assert.equal(harness.calls.skipped, 1);
});

test("Service Worker keeps the previous cache intact until the new worker activates", async () => {
  const harness = createWorkerHarness({
    cacheNames: ["remix2048-web-v42", "remix2048-web-v43", "unrelated-cache"]
  });
  const installWaits = [];
  await harness.dispatch("install", { waitUntil(promise) { installWaits.push(promise); } });
  await Promise.all(installWaits);

  assert.deepEqual(harness.calls.deleted, [], "install must not delete the active worker's cache");
  assert.ok(harness.calls.opened.includes("remix2048-web-v46"));

  const activateWaits = [];
  await harness.dispatch("activate", { waitUntil(promise) { activateWaits.push(promise); } });
  await Promise.all(activateWaits);
  assert.deepEqual(harness.calls.deleted, ["remix2048-web-v42"], "the highest lower generation v43 must be retained");
});

test("a failed app-shell precache rejects installation and leaves old caches untouched", async () => {
  const harness = createWorkerHarness({
    cacheNames: ["remix2048-web-v42", "unrelated-cache"],
    addAllError: new Error("precache failed")
  });
  const waits = [];
  await harness.dispatch("install", { waitUntil(promise) { waits.push(promise); } });
  await assert.rejects(Promise.all(waits), /precache failed/);
  assert.deepEqual(harness.calls.deleted, ["remix2048-web-v46"], "failed install removes only its incomplete candidate cache");
  assert.equal(harness.calls.claimed, 0, "a failed install must never reach activation/client claim");
});

test("failed precache cleanup is best-effort and preserves the original install error", async () => {
  const harness = createWorkerHarness({
    cacheNames: ["remix2048-web-v43", "unrelated-cache"],
    addAllError: new Error("precache failed"),
    deleteError: new Error("candidate cache deletion blocked")
  });
  const waits = [];
  await harness.dispatch("install", { waitUntil(promise) { waits.push(promise); } });
  await assert.rejects(Promise.all(waits), /precache failed/);
  assert.deepEqual(harness.calls.deleted, ["remix2048-web-v46"]);
  assert.equal(harness.calls.claimed, 0);
});

test("Service Worker activation removes only stale caches in its own namespace", async () => {
  const harness = createWorkerHarness();
  const waiting = [];
  await harness.dispatch("activate", { waitUntil(promise) { waiting.push(promise); } });
  await Promise.all(waiting);
  assert.deepEqual(harness.calls.deleted, ["remix2048-web-v25", "remix2048-web-v26", "remix2048-web-v27", "remix2048-web-v28", "remix2048-web-v29", "remix2048-web-v30", "remix2048-web-v31", "remix2048-web-v32", "remix2048-web-v33", "remix2048-web-v34", "remix2048-web-v35", "remix2048-web-v36", "remix2048-web-v37", "remix2048-web-v38", "remix2048-web-v39", "remix2048-web-v40", "remix2048-web-v41", "remix2048-web-v42", "remix2048-web-v43", "remix2048-web-v44"]);
  assert.equal(harness.calls.claimed, 1);
});

test("stale-cache deletion failures do not block Service Worker activation", async () => {
  const harness = createWorkerHarness({
    cacheNames: ["remix2048-web-v42", "remix2048-web-v43", "unrelated-cache"],
    deleteError: new Error("cache deletion blocked")
  });
  const waits = [];
  await harness.dispatch("activate", { waitUntil(promise) { waits.push(promise); } });
  await Promise.all(waits);
  assert.deepEqual(harness.calls.deleted, ["remix2048-web-v42"], "failed deletion of a stale generation must be tolerated");
  assert.equal(harness.calls.claimed, 1, "the new worker must still claim clients");
});

test("Cache Storage key enumeration failure does not block Service Worker activation", async () => {
  const harness = createWorkerHarness({ keysError: new Error("cache listing blocked") });
  const waits = [];
  await harness.dispatch("activate", { waitUntil(promise) { waits.push(promise); } });
  await Promise.all(waits);
  assert.deepEqual(harness.calls.deleted, []);
  assert.equal(harness.calls.claimed, 1);
});

test("Service Worker bypasses non-GET, API and cross-origin requests", async () => {
  const harness = createWorkerHarness();
  for (const request of [
    { method: "POST", mode: "cors", url: "https://game.example/remix-2048/app.js" },
    { method: "GET", mode: "cors", url: "https://game.example/api/scores" },
    { method: "GET", mode: "cors", url: "https://cdn.example/app.js" }
  ]) {
    let responded = false;
    await harness.dispatch("fetch", {
      request,
      respondWith() { responded = true; },
      waitUntil() {}
    });
    assert.equal(responded, false, request.url + " must bypass the app cache");
  }
});

test("Service Worker serves cached app assets and falls back to the app shell for offline navigation", async () => {
  const harness = createWorkerHarness({
    fetch: async () => { throw new Error("offline"); }
  });
  const cachedAsset = new Response("cached stylesheet", { status: 200 });
  harness.cacheValues.set("https://game.example/remix-2048/styles.css", cachedAsset);
  let assetResponse;
  await harness.dispatch("fetch", {
    request: { method: "GET", mode: "cors", url: "https://game.example/remix-2048/styles.css" },
    respondWith(promise) { assetResponse = promise; },
    waitUntil() {}
  });
  assert.equal(await (await assetResponse).text(), "cached stylesheet");

  harness.cacheValues.set("./index.html", new Response("offline shell", { status: 200 }));
  let navigationResponse;
  await harness.dispatch("fetch", {
    request: { method: "GET", mode: "navigate", url: "https://game.example/remix-2048/deep-link" },
    respondWith(promise) { navigationResponse = promise; },
    waitUntil() {}
  });
  assert.equal(await (await navigationResponse).text(), "offline shell");
});

test("Service Worker treats the runtime configuration as a cached app-shell asset", async () => {
  const harness = createWorkerHarness({
    fetch: async () => { throw new Error("offline"); }
  });
  const configUrl = "https://game.example/remix-2048/config.js";
  harness.cacheValues.set(configUrl, new Response('window.REMIX2048_API_BASE = "";', { status: 200 }));
  let responsePromise;
  await harness.dispatch("fetch", {
    request: { method: "GET", mode: "cors", url: configUrl },
    respondWith(promise) { responsePromise = promise; },
    waitUntil() {}
  });
  assert.equal(await (await responsePromise).text(), 'window.REMIX2048_API_BASE = "";');
});

test("Service Worker returns an explicit 503 for uncached offline assets", async () => {
  const harness = createWorkerHarness({
    fetch: async () => { throw new Error("offline"); }
  });
  let responsePromise;
  await harness.dispatch("fetch", {
    request: { method: "GET", mode: "cors", url: "https://game.example/remix-2048/styles.css" },
    respondWith(promise) { responsePromise = promise; },
    waitUntil() {}
  });
  const response = await responsePromise;
  assert.equal(response.status, 503);
  assert.match(await response.text(), /not available in the app cache/);
});


test("Service Worker matches cache-busted app assets by scoped pathname", async () => {
  let requestedUrl = "";
  const harness = createWorkerHarness({
    fetch: async (request) => {
      requestedUrl = request.url;
      return new Response("network asset", { status: 200 });
    }
  });
  let responsePromise;
  await harness.dispatch("fetch", {
    request: {
      method: "GET",
      mode: "cors",
      url: "https://game.example/remix-2048/app.js?cache-bust=31"
    },
    respondWith(promise) { responsePromise = promise; },
    waitUntil() {}
  });
  assert.ok(responsePromise, "a versioned app asset URL should be intercepted");
  const response = await responsePromise;
  assert.equal(requestedUrl, "https://game.example/remix-2048/app.js?cache-bust=31");
  assert.equal(await response.text(), "network asset");
});

test("Service Worker scope isolation keeps preview assets separate from production scope", async () => {
  const harness = createWorkerHarness({
    scope: "https://game.example/remix-2048/preview/",
    fetch: async () => { throw new Error("offline"); }
  });
  const previewAsset = "https://game.example/remix-2048/preview/app.js";
  harness.cacheValues.set(previewAsset, new Response("preview app", { status: 200 }));
  let previewResponse;
  await harness.dispatch("fetch", {
    request: { method: "GET", mode: "cors", url: previewAsset },
    respondWith(promise) { previewResponse = promise; },
    waitUntil() {}
  });
  assert.ok(previewResponse, "preview-scoped assets should be intercepted");
  assert.equal(await (await previewResponse).text(), "preview app");

  let productionAssetIntercepted = false;
  await harness.dispatch("fetch", {
    request: {
      method: "GET",
      mode: "cors",
      url: "https://game.example/remix-2048/app.js"
    },
    respondWith() { productionAssetIntercepted = true; },
    waitUntil() {}
  });
  assert.equal(productionAssetIntercepted, false, "preview worker must not claim production-root assets");
});

test("Service Worker does not intercept same-origin files outside its app-shell allowlist", async () => {
  const harness = createWorkerHarness();
  let intercepted = false;
  await harness.dispatch("fetch", {
    request: {
      method: "GET",
      mode: "cors",
      url: "https://game.example/remix-2048/user-uploaded-data.json"
    },
    respondWith() { intercepted = true; },
    waitUntil() {}
  });
  assert.equal(intercepted, false);
});


test("Service Worker falls back to the network when Cache Storage cannot be opened", async () => {
  let fetched = 0;
  const harness = createWorkerHarness({
    openError: new Error("Cache Storage blocked"),
    fetch: async () => {
      fetched += 1;
      return new Response("online game asset", { status: 200 });
    }
  });
  let responsePromise;
  await harness.dispatch("fetch", {
    request: {
      method: "GET",
      mode: "cors",
      url: "https://game.example/remix-2048/app.js"
    },
    respondWith(promise) { responsePromise = promise; },
    waitUntil() {}
  });
  const response = await responsePromise;
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "online game asset");
  assert.equal(fetched, 1);
});

test("Service Worker returns an explicit offline response when both Cache Storage and network fail", async () => {
  const harness = createWorkerHarness({
    openError: new Error("Cache Storage blocked"),
    fetch: async () => { throw new Error("network offline"); }
  });
  let responsePromise;
  await harness.dispatch("fetch", {
    request: {
      method: "GET",
      mode: "cors",
      url: "https://game.example/remix-2048/app.js"
    },
    respondWith(promise) { responsePromise = promise; },
    waitUntil() {}
  });
  const response = await responsePromise;
  assert.equal(response.status, 503);
  assert.match(await response.text(), /not available in the app cache/);
});

test("Service Worker still serves the network response when Cache Storage writes fail", async () => {
  const harness = createWorkerHarness({
    fetch: async () => new Response("network despite cache write failure", { status: 200 })
  });
  harness.cache.put = async () => { throw new Error("quota exceeded"); };
  let responsePromise;
  await harness.dispatch("fetch", {
    request: {
      method: "GET",
      mode: "cors",
      url: "https://game.example/remix-2048/app.js"
    },
    respondWith(promise) { responsePromise = promise; },
    waitUntil(promise) { promise.catch(() => {}); }
  });
  const response = await responsePromise;
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "network despite cache write failure");
});
