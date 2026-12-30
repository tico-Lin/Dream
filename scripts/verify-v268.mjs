/**
 * Dream 2.0 v2.68.0 — Phase A.1 Service Worker Core-Only Precache & Runtime Cache Suite
 * Validates:
 *  1. package.json & sw.js align at v2.68.0 with slim 11-entry core PRECACHE_ASSETS (zero cartridge hardcoding, zero 404).
 *  2. Headless vm SW lifecycle: install (11 core entries + skipWaiting), activate (purges old caches + clients.claim),
 *     online fetch dynamically caches /src/games/*.js (only when ok & basic), offline fetch falls back to cached cartridge.
 *  3. Graceful offline uncached-cartridge toast in src/hub/app.js.
 *  4. Zero external dependencies, zero age stereotypes, and 42 playable + 1 legacy registry integrity.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

import { GAME_REGISTRY } from "../src/games/registry.js";

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  ✗ ${name}\n    ${err.stack || err.message}`);
  }
}

console.log("[verify-v268] Running Dream 2.0 v2.68.0 Phase A.1 verification suite...");

await test("1. package.json, sw.js & registry align at v2.68.0 (11 core precache entries, zero cartridge bloat, zero 404)", () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  assert.equal(pkg.version, "2.68.0");
  assert.equal(Object.keys(pkg.dependencies ?? {}).length, 0, "Zero runtime dependencies invariant");

  const sw = fs.readFileSync("sw.js", "utf8");
  assert.ok(sw.includes('const CACHE_NAME = "dream-arcade-v2.68.0";'));

  const match = sw.match(/const PRECACHE_ASSETS\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(match, "PRECACHE_ASSETS array must exist in sw.js");
  const entries = [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.equal(entries.length, 11, `Expected 11 core precache entries, got ${entries.length}`);

  const cartridgeEntries = entries.filter(
    (p) => p.startsWith("./src/games/") && p !== "./src/games/registry.js"
  );
  assert.equal(
    cartridgeEntries.length,
    0,
    `PRECACHE_ASSETS must not hardcode cartridges: ${cartridgeEntries.join(", ")}`
  );

  for (const rel of entries) {
    if (rel === "./") continue;
    assert.ok(fs.existsSync(rel.replace(/^\.\//, "")), `Missing precached core asset: ${rel}`);
  }

  const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
  const legacy = GAME_REGISTRY.filter((g) => g.status === "legacy");
  assert.equal(playable.length, 42);
  assert.equal(legacy.length, 1);
});

await test("2. Headless vm SW lifecycle: install, activate purge, on-demand cartridge cache & offline fallback", async () => {
  const swSrc = fs.readFileSync("sw.js", "utf8");
  const ORIGIN = "https://dream.local";

  function createHarness({ seedCaches = {}, fetchImpl }) {
    const store = new Map(
      Object.entries(seedCaches).map(([k, pairs]) => [k, new Map(pairs)])
    );
    const listeners = new Map();
    let skipWaitingCalled = false;
    let claimed = false;

    const caches = {
      async open(name) {
        if (!store.has(name)) store.set(name, new Map());
        const bucket = store.get(name);
        return {
          async addAll(list) {
            for (const rel of list) {
              const url = new URL(rel, ORIGIN + "/").href;
              const res = await fetchImpl({ url, method: "GET", mode: "same-origin" });
              if (!res.ok) throw new Error(`addAll failed: ${url}`);
              bucket.set(url, res);
            }
          },
          async put(req, res) {
            const key = typeof req === "string" ? req : req.url;
            bucket.set(key, res);
          },
        };
      },
      async keys() {
        return [...store.keys()];
      },
      async delete(name) {
        return store.delete(name);
      },
      async match(req) {
        const key = typeof req === "string" ? req : req.url;
        for (const bucket of store.values()) {
          if (bucket.has(key)) return bucket.get(key);
        }
        return undefined;
      },
    };

    const sandbox = {
      URL,
      caches,
      fetch: fetchImpl,
      self: {
        location: { origin: ORIGIN },
        addEventListener(type, fn) {
          listeners.set(type, fn);
        },
        skipWaiting() {
          skipWaitingCalled = true;
        },
        clients: {
          claim() {
            claimed = true;
          },
        },
      },
    };

    vm.runInNewContext(swSrc, sandbox, { filename: "sw.js" });
    return {
      store,
      listeners,
      get skipWaitingCalled() {
        return skipWaitingCalled;
      },
      get claimed() {
        return claimed;
      },
    };
  }

  const okFetch = async (req) => ({
    ok: true,
    status: 200,
    type: "basic",
    url: req.url,
    clone() {
      return { ...this };
    },
  });

  // Install & Activate
  const h = createHarness({
    seedCaches: { "dream-arcade-v2.67.0": [], "dream-arcade-v2.66.0": [] },
    fetchImpl: okFetch,
  });
  let waitP;
  h.listeners.get("install")({ waitUntil: (p) => (waitP = p) });
  await waitP;
  assert.equal(h.skipWaitingCalled, true);
  assert.equal(h.store.get("dream-arcade-v2.68.0").size, 11);

  h.listeners.get("activate")({ waitUntil: (p) => (waitP = p) });
  await waitP;
  assert.equal(h.claimed, true);
  assert.deepEqual([...h.store.keys()], ["dream-arcade-v2.68.0"]);

  // Online fetch dynamically caches cartridge JS
  const cartUrl = `${ORIGIN}/src/games/neon-whack/index.js`;
  let resP;
  h.listeners.get("fetch")({
    request: { url: cartUrl, method: "GET", mode: "cors" },
    respondWith: (p) => (resP = p),
  });
  const onlineRes = await resP;
  assert.equal(onlineRes.ok, true);
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(h.store.get("dream-arcade-v2.68.0").has(cartUrl), "Cartridge JS must be cached on demand");

  // Non-OK response must NOT pollute cache
  const badUrl = `${ORIGIN}/src/games/missing/index.js`;
  const hBad = createHarness({
    fetchImpl: async (req) => ({
      ok: false,
      status: 404,
      type: "basic",
      url: req.url,
      clone() {
        return { ...this };
      },
    }),
  });
  hBad.listeners.get("fetch")({
    request: { url: badUrl, method: "GET", mode: "cors" },
    respondWith: (p) => (resP = p),
  });
  await resP;
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(hBad.store.get("dream-arcade-v2.68.0")?.has(badUrl) ?? false, false, "404 must not enter cache");

  // Offline fallback serves previously cached cartridge
  const hOff = createHarness({
    seedCaches: {
      "dream-arcade-v2.68.0": [[cartUrl, { ok: true, status: 200, type: "basic", url: cartUrl }]],
    },
    fetchImpl: async () => {
      throw new TypeError("offline");
    },
  });
  hOff.listeners.get("fetch")({
    request: { url: cartUrl, method: "GET", mode: "cors" },
    respondWith: (p) => (resP = p),
  });
  const offRes = await resP;
  assert.equal(offRes?.url, cartUrl, "Offline fetch must fall back to cached cartridge");
});

await test("3. Hub app.js provides graceful offline uncached-cartridge toast & zero stereotypes", () => {
  const app = fs.readFileSync("src/hub/app.js", "utf8");
  assert.ok(app.includes("navigator.onLine === false"), "app.js must distinguish offline uncached cartridge load failure");
  assert.ok(app.includes("尚未離線快取"), "app.js must show clear offline uncached guidance");

  const banned = /小朋友|兒童|銀髮族|銀髮|長輩|老年人|青年組|年輕人|toddlers?|kids?|seniors?|elderly/i;
  for (const p of ["sw.js", "src/hub/app.js", "src/games/registry.js"]) {
    const content = fs.readFileSync(p, "utf8");
    const m = content.match(banned);
    assert.equal(m, null, `Age-stereotype wording "${m?.[0]}" found in ${p}`);
  }
});

console.log(`[verify-v268] Passed: ${passed}, Failed: ${failed}`);
if (failed > 0) process.exit(1);
