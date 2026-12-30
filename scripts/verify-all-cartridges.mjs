/**
 * Dream 2.0 — Unified Whole-Hub 42-Cartridge Contract Verifier (v2.71.0 / Phase B Complete)
 * Single-source-of-truth static & runtime contract guardrail dynamically driven by GAME_REGISTRY.
 * Zero external dependencies, pure ESM.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { CATEGORY_QUADRANTS, GAME_REGISTRY } from "../src/games/registry.js";
import {
  exportSaveCode,
  importSaveCode,
  mergeStates,
  sanitizeFavorites,
  saveState,
  toggleFavorite,
} from "../src/core/storage.js";

const BANNED_AGE_RE =
  /小朋友|兒童|銀髮族|銀髮|長輩|老年人|青年組|年輕人|\b(?:toddlers?|kids?|seniors?|elderly)\b/i;
const EXTERNAL_URL_RE =
  /(?:src|href)\s*=\s*["']https?:\/\/|import\s+[^;]*["']https?:\/\//i;
const MAX_README_BYTES = 16 * 1024;

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  ✗ ${name}\n    ${err.stack || err.message}`);
  }
}

function walkFiles(dir, exts = [".js"]) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkFiles(full, exts));
    else if (exts.some((e) => ent.name.endsWith(e))) out.push(full);
  }
  return out;
}

console.log("[verify-all-cartridges] Running Dream 2.0 whole-hub contract audit...");

const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
const legacy = GAME_REGISTRY.filter((g) => g.status === "legacy");

// 1. Registry SSOT, unique IDs, case-sensitive disk existence & zero orphan dirs
test("1. Registry SSOT, unique IDs, required metadata & zero orphan cartridge directories", () => {
  assert.ok(playable.length >= 42, `Expected >= 42 playable cartridges, got ${playable.length}`);
  assert.equal(legacy.length, 1, `Expected 1 legacy cartridge, got ${legacy.length}`);

  const ids = new Set();
  const diskDirs = new Set(
    fs
      .readdirSync("src/games", { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
  );

  for (const g of playable) {
    assert.ok(!ids.has(g.id), `Duplicate cartridge id: ${g.id}`);
    ids.add(g.id);
    for (const field of ["title", "enTitle", "category", "tagline", "icon", "badge"]) {
      assert.ok(
        typeof g[field] === "string" && g[field].trim().length > 0,
        `Missing metadata "${field}" on ${g.id}`
      );
    }
    assert.equal(typeof g.load, "function", `Cartridge ${g.id} must expose async load()`);
    assert.ok(diskDirs.has(g.id), `Cartridge directory missing (case-sensitive): src/games/${g.id}`);

    const files = new Set(fs.readdirSync(path.join("src/games", g.id)));
    assert.ok(files.has("index.js"), `Missing src/games/${g.id}/index.js`);
    assert.ok(files.has("engine.js"), `Missing src/games/${g.id}/engine.js`);
  }

  for (const dirName of diskDirs) {
    assert.ok(ids.has(dirName), `Orphan unregistered cartridge directory: src/games/${dirName}`);
  }
});

// 2. All playable cartridges enforce destroy(), comfortMode, storage isolation & zero feel.hitStop bug
test("2. All playable cartridges uphold destroy(), comfortMode, storage isolation & zero feel.hitStop", () => {
  for (const g of playable) {
    const dir = path.join("src/games", g.id);
    const uiPath = path.join(dir, "index.js");
    const ui = fs.readFileSync(uiPath, "utf8");

    assert.ok(
      /\bdestroy\b|return\s*(?:function\b|\(\)\s*=>)/.test(ui) && ui.includes("cancelAnimationFrame"),
      `${uiPath} missing teardown return or cancelAnimationFrame cleanup`
    );
    assert.ok(ui.includes("comfortMode"), `${uiPath} missing comfortMode support`);
    assert.ok(!/\blocalStorage\b/.test(ui), `${uiPath} must use src/core/storage.js instead of raw localStorage`);

    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith(".js")) continue;
      const p = path.join(dir, f);
      const src = fs.readFileSync(p, "utf8");
      assert.ok(!/\bfeel\.hitStop\b/.test(src), `Invalid feel.hitStop property in ${p} (use feel.hitStopSec)`);
    }
  }
});

// 3. Zero external runtime dependencies & zero age stereotypes across src/, styles/, index.html & README.md
test("3. Zero external dependencies & zero age stereotypes across entire codebase", () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  assert.equal(Object.keys(pkg.dependencies ?? {}).length, 0, "package.json must have zero runtime dependencies");

  const codeFiles = [
    ...walkFiles("src", [".js"]),
    ...walkFiles("styles", [".css"]),
    "index.html",
  ];
  for (const file of codeFiles) {
    const txt = fs.readFileSync(file, "utf8");
    assert.ok(!EXTERNAL_URL_RE.test(txt), `External CDN/URL dependency detected in ${file}`);
  }

  const textFiles = [
    "README.md",
    "index.html",
    "src/games/registry.js",
    ...walkFiles("src/games", [".js"]),
    ...walkFiles("src/hub", [".js"]),
  ];
  for (const file of textFiles) {
    const txt = fs.readFileSync(file, "utf8");
    const hit = txt.match(BANNED_AGE_RE);
    assert.equal(hit, null, `Age-stereotype wording "${hit?.[0]}" found in ${file}`);
  }
});

// 4. Version sync, slim sw.js core-only precache (11 entries) & README size guardrail (<= 16 KB)
test("4. Version sync, slim sw.js (11 core entries) & README.md size guardrail (<= 16 KB)", () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  const sw = fs.readFileSync("sw.js", "utf8");
  assert.ok(
    sw.includes(`const CACHE_NAME = "dream-arcade-v${pkg.version}";`),
    `sw.js CACHE_NAME must match package.json v${pkg.version}`
  );

  const match = sw.match(/const PRECACHE_ASSETS\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(match, "sw.js must define PRECACHE_ASSETS");
  const entries = [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.equal(entries.length, 11, `Expected 11 core precache entries in sw.js, got ${entries.length}`);
  for (const rel of entries) {
    if (rel === "./") continue;
    assert.ok(fs.existsSync(rel.replace(/^\.\//, "")), `Missing precached core file: ${rel}`);
  }

  const readmeBytes = fs.statSync("README.md").size;
  assert.ok(
    readmeBytes <= MAX_README_BYTES,
    `README.md (${(readmeBytes / 1024).toFixed(1)} KB) exceeds ${MAX_README_BYTES / 1024} KB slim guardrail`
  );
  const readme = fs.readFileSync("README.md", "utf8");
  assert.ok(readme.includes(`v${pkg.version}`), `README.md should reference current version v${pkg.version}`);
});

// 5. Hard assertion: zero uncached createLinearGradient inside render()/draw() across all 42 cartridges
test("5. Zero uncached createLinearGradient in render()/draw() across all 42 cartridges", () => {
  const uncached = [];
  for (const g of playable) {
    const p = path.join("src/games", g.id, "index.js");
    const lines = fs.readFileSync(p, "utf8").split("\n");
    const renderStart = lines.findIndex((l) => /function\s+(render|draw)\s*\(/.test(l));
    if (renderStart === -1) continue;
    for (let i = renderStart; i < Math.min(lines.length, renderStart + 120); i++) {
      if (lines[i].includes("createLinearGradient")) {
        const ctx5 = lines.slice(Math.max(0, i - 4), i + 4).join(" ");
        if (!/bgGrad|cachedBgGrad|gradCache|cachedGrad/.test(ctx5)) {
          uncached.push(`${g.id}/index.js:${i + 1}`);
          break;
        }
      }
    }
  }
  assert.deepEqual(
    uncached,
    [],
    `Uncached per-frame createLinearGradient detected: ${uncached.join(", ")}`
  );
});

// 6. Phase B: 5-quadrant category convergence, favorites DRM2- compatibility & lobby toolbar contract
test("6. Phase B: 5-quadrant convergence, favorites DRM2- safety & compact lobby toolbar contract", () => {
  assert.deepEqual(
    [...CATEGORY_QUADRANTS],
    ["節奏音樂", "街機反應", "邏輯益智", "物理彈射", "策略對弈"],
    "CATEGORY_QUADRANTS must match the 5 official quadrants"
  );
  const allowed = new Set(CATEGORY_QUADRANTS);
  const counts = new Map(CATEGORY_QUADRANTS.map((q) => [q, 0]));
  for (const g of playable) {
    assert.ok(allowed.has(g.category), `Cartridge ${g.id} has non-quadrant category "${g.category}"`);
    counts.set(g.category, counts.get(g.category) + 1);
  }
  for (const [q, n] of counts.entries()) {
    assert.ok(n >= 1, `Quadrant "${q}" must contain at least 1 playable cartridge`);
  }

  // Favorites sanitization, cap, toggle, legacy DRM2- backward compatibility & union merge
  const dirty = [
    "beat-drop",
    "beat-drop",
    "__proto__",
    "constructor",
    "INVALID_ID",
    "neon-whack",
    ...Array.from({ length: 60 }, (_, i) => `game-${i}`),
  ];
  const cleaned = sanitizeFavorites(dirty);
  assert.equal(cleaned.length, 48, "sanitizeFavorites must cap at 48 entries");
  assert.equal(cleaned[0], "beat-drop");
  assert.equal(cleaned[1], "neon-whack");
  assert.ok(!cleaned.includes("__proto__") && !cleaned.includes("INVALID_ID"));

  saveState({ version: 2, settings: {}, records: {}, favorites: [] });
  const added = toggleFavorite("beat-drop");
  assert.equal(added.isFavorite, true);
  assert.deepEqual(added.state.favorites, ["beat-drop"]);
  const removed = toggleFavorite("beat-drop");
  assert.equal(removed.isFavorite, false);
  assert.deepEqual(removed.state.favorites, []);

  // Legacy DRM2- save code without favorites field must import cleanly with favorites: []
  const legacyPayload = Buffer.from(
    JSON.stringify({ version: 2, settings: { muted: true }, records: {} }),
    "utf8"
  )
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const imp = importSaveCode("DRM2-" + legacyPayload);
  assert.equal(imp.ok, true, "Legacy DRM2- without favorites must import cleanly");
  assert.deepEqual(imp.state.favorites, []);

  // Union merge preserves favorites across devices
  const merged = mergeStates(
    { version: 2, settings: {}, favorites: ["beat-drop", "neon-whack"], records: {} },
    { version: 2, settings: {}, favorites: ["neon-whack", "prism-sudoku"], records: {} }
  );
  assert.deepEqual(merged.favorites, ["beat-drop", "neon-whack", "prism-sudoku"]);
  const roundtrip = importSaveCode(exportSaveCode(merged));
  assert.equal(roundtrip.ok, true);
  assert.deepEqual(roundtrip.state.favorites, ["beat-drop", "neon-whack", "prism-sudoku"]);

  // Lobby DOM & A11y guardrails (preserves 4 topbar buttons)
  const html = fs.readFileSync("index.html", "utf8");
  const appSrc = fs.readFileSync("src/hub/app.js", "utf8");
  assert.ok(html.includes('id="hubSearchInput"'), "index.html missing #hubSearchInput");
  assert.ok(html.includes('id="hubFilterBar"'), "index.html missing #hubFilterBar");
  assert.ok(html.includes('id="randomPlayBtn"'), "index.html missing #randomPlayBtn");
  const topbarBlock = html.match(/<div class="topbar-controls">([\s\S]*?)<\/div>/)?.[1] || "";
  assert.equal((topbarBlock.match(/<button\b/g) || []).length, 4, "topbar-controls must stay at 4 buttons");
  assert.ok(appSrc.includes("e.stopPropagation()"), "Favorite button click must call e.stopPropagation()");
});

console.log(`[verify-all-cartridges] ${playable.length}/${playable.length} cartridges audited — Passed: ${passed}, Failed: ${failed}`);
if (failed > 0) process.exit(1);
