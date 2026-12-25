const CACHE_NAME = "dream-heresy132-v1.20.0";

const PRECACHE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./styles/main.css",
  "./assets/icon.svg",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./src/main.js",
  "./src/core/constants.js",
  "./src/core/simulation.js",
  "./src/core/rules/index.js",
  "./src/core/rules/arcade-mode.js",
  "./src/core/rules/rhythm-mode.js",
  "./src/core/rules/roguelite-mode.js",
  "./src/core/rules/hallucination-mode.js",
  "./src/audio/sound-clock.js",
  "./src/render/canvas-renderer.js",
  "./src/platform/viewport.js",
  "./src/platform/input.js",
  "./src/platform/hud.js",
  "./src/platform/comfort.js",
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

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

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
