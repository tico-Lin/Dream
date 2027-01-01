const CACHE_NAME = "dream-arcade-v2.111.0";

/**
 * Core Shell & Hub precache only (11 entries).
 * Individual cartridges under ./src/games/<id>/ are cached on demand at runtime
 * via Network-First with offline fallback, avoiding 96-file install avalanche failures.
 */
const PRECACHE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./styles/hub.css",
  "./assets/icon.svg",
  "./src/hub/app.js",
  "./src/core/audio-engine.js",
  "./src/core/feel-kit.js",
  "./src/core/input-router.js",
  "./src/core/storage.js",
  "./src/games/registry.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

const NETWORK_FIRST_RE = /\.(?:html|js|css)$/i;

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const isCodeOrDoc =
    request.mode === "navigate" ||
    url.pathname.endsWith("/") ||
    NETWORK_FIRST_RE.test(url.pathname);

  if (isCodeOrDoc) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === "basic") {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === "basic") {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
