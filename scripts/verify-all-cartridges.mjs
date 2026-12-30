/**
 * Dream 2.0 — Unified Whole-Hub 42-Cartridge Contract Verifier (v2.70.0 / Phase A Complete)
 * Single-source-of-truth static contract guardrail dynamically driven by GAME_REGISTRY.
 * Zero external dependencies, pure ESM.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { GAME_REGISTRY } from "../src/games/registry.js";

const BANNED_AGE_RE =
  /小朋友|兒童|銀髮族|銀髮|長輩|老年人|青年組|年輕人|\b(?:toddlers?|kids?|seniors?|elderly)\b/i;
const EXTERNAL_URL_RE =
  /(?:src|href)\s*=\s*["']https?:\/\/|import\s+[^;]*["']https?:\/\//i;
const MAX_README_BYTES = 16 * 1024;

let passed = 0;
let failed = 0;
const warnings = [];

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

    assert.ok(/\bdestroy\b|return\s*(?:function\b|\(\)\s*=>)/.test(ui) && ui.includes("cancelAnimationFrame"), `${uiPath} missing teardown return or cancelAnimationFrame cleanup`);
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

if (warnings.length > 0) {
  console.log(`[verify-all-cartridges] Phase A.2 uncached-gradient warnings (${warnings.length}): ${warnings.join(", ")}`);
}
console.log(`[verify-all-cartridges] ${playable.length}/${playable.length} cartridges audited — Passed: ${passed}, Failed: ${failed}`);
if (failed > 0) process.exit(1);
