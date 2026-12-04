const CACHE_PREFIX = "remix2048-web-";
const CACHE_NAME = `${CACHE_PREFIX}v46`;
const ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./config.js",
  "./manifest.webmanifest",
  "./icons/icon-192.svg",
  "./icons/icon-512.svg"
];

function isAppAssetRequest(request) {
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return false;
  return ASSETS.some((asset) =>
    new URL(asset, self.registration.scope).pathname === url.pathname
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(ASSETS);
    } catch (error) {
      // A failed precache must not leave a partial cache under the new version.
      // Preserve the previous worker's cache; cleanup of this candidate is best-effort.
      try {
        await caches.delete(CACHE_NAME);
      } catch {
        // The original install error remains authoritative.
      }
      throw error;
    }
    await self.skipWaiting();
  })());
});

function parseCacheVersion(cacheName) {
  if (!cacheName.startsWith(CACHE_PREFIX)) return null;
  const match = /^v(\\d+)$/.exec(cacheName.slice(CACHE_PREFIX.length));
  if (!match) return null;
  const version = Number(match[1]);
  return Number.isSafeInteger(version) ? version : null;
}

async function cleanupOldCaches() {
  let keys;
  try {
    keys = await caches.keys();
  } catch {
    // Cache cleanup is best-effort. A storage failure must not block the new
    // worker from activating and serving the current app shell.
    return;
  }

  const currentVersion = parseCacheVersion(CACHE_NAME);
  if (currentVersion === null) {
    // Unknown cache naming schemes are preserved rather than guessed at.
    return;
  }

  const previousVersion = keys
    .filter((key) => key.startsWith(CACHE_PREFIX))
    .map(parseCacheVersion)
    .filter((version) => version !== null && version < currentVersion)
    .reduce((highest, version) => Math.max(highest, version), -1);

  const retainedNames = new Set([CACHE_NAME]);
  if (previousVersion >= 0) {
    retainedNames.add(`${CACHE_PREFIX}v${previousVersion}`);
  }

  await Promise.all(
    keys
      .filter((key) =>
        key.startsWith(CACHE_PREFIX) &&
        parseCacheVersion(key) !== null &&
        !retainedNames.has(key)
      )
      .map(async (key) => {
        try {
          await caches.delete(key);
        } catch {
          // Keep an undeletable stale cache; it is safer than failing activation.
        }
      })
  );
}

self.addEventListener("activate", (event) => {
  event.waitUntil(Promise.all([
    cleanupOldCaches(),
    self.clients.claim()
  ]));
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const isNavigation = event.request.mode === "navigate";
  if (!isNavigation && !isAppAssetRequest(event.request)) return;

  event.respondWith((async () => {
    // Cache Storage is an optimization, never a prerequisite for online gameplay.
    // Restricted/private contexts and quota failures must fall through to network.
    let cache = null;
    try {
      cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(event.request);
      if (cached) return cached;
    } catch {
      cache = null;
    }

    try {
      const response = await fetch(event.request);
      if (response && (response.ok || response.type === "opaque")) {
        try {
          if (!cache) cache = await caches.open(CACHE_NAME);
          event.waitUntil(cache.put(event.request, response.clone()).catch(() => {}));
        } catch {
          // Cache writes are best-effort; return the successful network response.
        }
      }
      return response;
    } catch {
      if (isNavigation) {
        try {
          if (!cache) cache = await caches.open(CACHE_NAME);
          const fallback = await cache.match("./index.html");
          if (fallback) return fallback;
        } catch {
          // Without readable Cache Storage there is no offline shell fallback.
        }
      }
      return new Response("Offline: this resource is not available in the app cache.", {
        status: 503,
        statusText: "Service Unavailable",
        headers: { "Content-Type": "text/plain; charset=utf-8" }
      });
    }
  })());
});
