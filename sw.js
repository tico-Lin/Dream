const CACHE_NAME = "dream-arcade-v2.67.0";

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
  "./src/games/beat-drop/tracks.js",
  "./src/games/beat-drop/engine.js",
  "./src/games/beat-drop/index.js",
  "./src/games/orbit-merge/planets.js",
  "./src/games/orbit-merge/engine.js",
  "./src/games/orbit-merge/index.js",
  "./src/games/neon-drift/engine.js",
  "./src/games/neon-drift/index.js",
  "./src/games/echo-pulse/engine.js",
  "./src/games/echo-pulse/index.js",
  "./src/games/star-ricochet/engine.js",
  "./src/games/star-ricochet/index.js",
  "./src/games/sky-stack/engine.js",
  "./src/games/sky-stack/index.js",
  "./src/games/grid-2048/engine.js",
  "./src/games/grid-2048/index.js",
  "./src/games/neon-snake/engine.js",
  "./src/games/neon-snake/index.js",
  "./src/games/prism-sweep/engine.js",
  "./src/games/prism-sweep/index.js",
  "./src/games/block-flux/engine.js",
  "./src/games/block-flux/index.js",
  "./src/games/pulse-catch/engine.js",
  "./src/games/pulse-catch/index.js",
  "./src/games/sky-glide/engine.js",
  "./src/games/sky-glide/index.js",
  "./src/games/prism-match/engine.js",
  "./src/games/prism-match/index.js",
  "./src/games/neon-tris/engine.js",
  "./src/games/neon-tris/index.js",
  "./src/games/chroma-flood/engine.js",
  "./src/games/chroma-flood/index.js",
  "./src/games/prism-breaker/engine.js",
  "./src/games/prism-breaker/index.js",
  "./src/games/lumen-pipe/engine.js",
  "./src/games/lumen-pipe/index.js",
  "./src/games/neon-hop/engine.js",
  "./src/games/neon-hop/index.js",
  "./src/games/neon-swarm/engine.js",
  "./src/games/neon-swarm/index.js",
  "./src/games/neon-rally/engine.js",
  "./src/games/neon-rally/index.js",
  "./src/games/neon-pinball/engine.js",
  "./src/games/neon-pinball/index.js",
  "./src/games/prism-link/engine.js",
  "./src/games/prism-link/index.js",
  "./src/games/neon-dart/engine.js",
  "./src/games/neon-dart/index.js",
  "./src/games/prism-bubble/engine.js",
  "./src/games/prism-bubble/index.js",
  "./src/games/prism-putt/engine.js",
  "./src/games/prism-putt/index.js",
  "./src/games/neon-connect/engine.js",
  "./src/games/neon-connect/index.js",
  "./src/games/prism-peaks/engine.js",
  "./src/games/prism-peaks/index.js",
  "./src/games/neon-climb/engine.js",
  "./src/games/neon-climb/index.js",
  "./src/games/neon-orbit/engine.js",
  "./src/games/neon-orbit/index.js",
  "./src/games/prism-slide/engine.js",
  "./src/games/prism-slide/index.js",
  "./src/games/prism-flow/engine.js",
  "./src/games/prism-flow/index.js",
  "./src/games/neon-volley/engine.js",
  "./src/games/neon-volley/index.js",
  "./src/games/neon-slice/engine.js",
  "./src/games/neon-slice/index.js",
  "./src/games/prism-reversi/engine.js",
  "./src/games/prism-reversi/index.js",
  "./src/games/prism-lights/engine.js",
  "./src/games/prism-lights/index.js",
  "./src/games/neon-maze/engine.js",
  "./src/games/neon-maze/index.js",
  "./src/games/neon-billiards/engine.js",
  "./src/games/neon-billiards/index.js",
  "./src/games/neon-chop/engine.js",
  "./src/games/neon-chop/index.js",
  "./src/games/prism-sort/engine.js",
  "./src/games/prism-sort/index.js",
  "./src/games/neon-bastion/engine.js",
  "./src/games/neon-bastion/index.js",
  "./src/games/prism-sudoku/engine.js",
  "./src/games/prism-sudoku/index.js",
  "./src/games/neon-whack/engine.js",
  "./src/games/neon-whack/index.js",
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
