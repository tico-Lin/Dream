#!/usr/bin/env node
/**
 * Dream 2.0 v2.60.0 Dual-Track Verification Suite
 * - Track 1: 35th playable cartridge `prism-lights` headless GF(2) engine + Test 59 compliance
 * - Track 2: Whole-hub 35-cartridge AudioEngine & FeelKit public API SSOT guard (including optional-call `?.(`),
 *            playChord signature guard, 35-cartridge btn.blur() hygiene, bidirectional sw.js precache,
 *            and 35-cartridge zero age-stereotype scan.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  WORLD_W,
  WORLD_H,
  SAFE_TOP,
  GRID_SIZE,
  TILE_COUNT,
  CELL_SIZE,
  BOARD_SPAN,
  BOARD_X,
  BOARD_Y,
  QUIET_PATTERNS,
  STATUS_PLAYING,
  STATUS_CLEARED,
  applySolutionMask,
  computeOptimalSolution,
  PrismLightsEngine,
} from "../src/games/prism-lights/engine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

// 1. Track 1: prism-lights geometry & WCAG 2.2 AAA invariants
assert.equal(WORLD_W, 360, "WORLD_W must be 360");
assert.equal(WORLD_H, 640, "WORLD_H must be 640");
assert.ok(BOARD_Y >= SAFE_TOP, `BOARD_Y (${BOARD_Y}) must be >= SAFE_TOP (${SAFE_TOP})`);
assert.ok(CELL_SIZE >= 44, `CELL_SIZE (${CELL_SIZE}) must meet WCAG 2.2 AAA >= 44px`);
assert.ok(BOARD_X >= 0 && BOARD_X + BOARD_SPAN <= WORLD_W, "Board must fit horizontally");
assert.ok(BOARD_Y + BOARD_SPAN <= WORLD_H - 80, "Board must leave bottom room");

// 2. GF(2) nullspace verification: all 4 quiet patterns map to 0
assert.equal(QUIET_PATTERNS.length, 4, "5x5 Lights Out has 4 quiet patterns (nullspace dim=2)");
for (const q of QUIET_PATTERNS) {
  assert.equal(applySolutionMask(q), 0, `Quiet pattern 0x${q.toString(16)} must produce empty board`);
}

// 3. Deterministic onboarding Level 1 & Level 2 + 25-level solvability stress test
const engA = new PrismLightsEngine({ seed: 0x12345678 });
const engB = new PrismLightsEngine({ seed: 0x12345678 });
assert.equal(engA.level, 1);
assert.equal(engA.par, 1, "Level 1 must be 1-click center cross onboarding");
assert.equal(engA.board, engB.board, "Fixed seed must produce deterministic board");

assert.equal(engA.toggle(12), true, "Clicking center tile 12 must succeed");
assert.equal(engA.board, 0, "Level 1 center click must clear entire board");
assert.equal(engA.status, STATUS_CLEARED);
assert.equal(engA.parStreak, 1);
assert.ok(engA.score >= 200, "Level 1 PAR clear must award score");

// Advance through Levels 2..25 and solve each in exact PAR moves using optimalMask
for (let lv = 2; lv <= 25; lv++) {
  engA.advanceLevel();
  assert.equal(engA.level, lv);
  assert.equal(engA.status, STATUS_PLAYING);
  assert.notEqual(engA.board, 0, `Level ${lv} must start with non-empty board`);
  assert.ok(engA.par >= 2, `Level ${lv} PAR (${engA.par}) must be >= 2`);

  const opt = computeOptimalSolution(engA.optimalMask);
  assert.equal(opt.par, engA.par, `Level ${lv} PAR must already be GF(2)-optimal`);

  let clicked = 0;
  for (let i = 0; i < TILE_COUNT; i++) {
    if ((engA.optimalMask >>> i) & 1) {
      engA.toggle(i);
      clicked++;
    }
  }
  assert.equal(clicked, engA.par, `Level ${lv} must solve in exact PAR moves`);
  assert.equal(engA.board, 0, `Level ${lv} board must be 0 after applying optimalMask`);
  assert.equal(engA.status, STATUS_CLEARED, `Level ${lv} must transition to STATUS_CLEARED`);
}

// HitTest check
const centerPt = engA.getTileCenter(12);
assert.equal(engA.hitTest(centerPt.x, centerPt.y), 12, "hitTest on tile 12 center must return 12");
assert.equal(engA.hitTest(0, 0), -1, "hitTest outside board must return -1");

// 4. Test 59 zero-pressure & lifecycle check on prism-lights/index.js
const plIndex = fs.readFileSync(path.join(ROOT, "src/games/prism-lights/index.js"), "utf8");
assert.ok(!plIndex.includes('addEventListener("visibilitychange"'), "prism-lights must not pause on visibilitychange (Test 59)");
assert.ok(!plIndex.includes('addEventListener("blur"'), "prism-lights must not pause on window blur (Test 59)");
assert.ok(plIndex.includes('data-ui-control="1"'), "prism-lights HUD buttons must carry data-ui-control=1");
assert.ok(plIndex.includes(".blur()"), "prism-lights buttons must blur on click");
assert.ok(plIndex.includes("cancelAnimationFrame"), "prism-lights unmount must cancelAnimationFrame");

// 5. Version, Registry & Bidirectional SW precache check
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
assert.equal(pkg.version, "2.60.0", "package.json version must be 2.60.0");

const swSrc = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
assert.ok(swSrc.includes('const CACHE_NAME = "dream-arcade-v2.60.0"'), "sw.js CACHE_NAME must be dream-arcade-v2.60.0");

const precacheBlock = swSrc.match(/const PRECACHE_ASSETS = \[([\s\S]*?)\];/);
assert.ok(precacheBlock, "sw.js must define PRECACHE_ASSETS");
const precacheEntries = [...precacheBlock[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const precacheSet = new Set(precacheEntries);

// Reverse check: every precache asset exists on disk
for (const rel of precacheEntries) {
  if (rel === "./") continue;
  const full = path.join(ROOT, rel.replace(/^\.\//, ""));
  assert.ok(fs.existsSync(full), `sw.js PRECACHE_ASSETS entry missing on disk: ${rel}`);
}

const gamesDir = path.join(ROOT, "src/games");
const cartridgeDirs = fs
  .readdirSync(gamesDir)
  .filter((d) => fs.statSync(path.join(gamesDir, d)).isDirectory() && d !== "heresy-132")
  .sort();
assert.equal(cartridgeDirs.length, 35, `Expected 35 playable cartridge dirs, found ${cartridgeDirs.length}`);

// Forward check: every runtime JS file in src/games/<35>, src/core, src/hub is precached
for (const rel of [
  "./src/hub/app.js",
  "./src/core/audio-engine.js",
  "./src/core/feel-kit.js",
  "./src/core/input-router.js",
  "./src/core/storage.js",
  "./src/games/registry.js",
]) {
  assert.ok(precacheSet.has(rel), `Missing from sw.js PRECACHE_ASSETS: ${rel}`);
}
for (const cid of cartridgeDirs) {
  for (const fn of fs.readdirSync(path.join(gamesDir, cid)).filter((f) => f.endsWith(".js"))) {
    const rel = `./src/games/${cid}/${fn}`;
    assert.ok(precacheSet.has(rel), `Missing from sw.js PRECACHE_ASSETS: ${rel}`);
  }
}

const regSrc = fs.readFileSync(path.join(ROOT, "src/games/registry.js"), "utf8");
for (const cid of cartridgeDirs) {
  assert.ok(regSrc.includes(`id: "${cid}"`), `registry.js missing cartridge: ${cid}`);
}

// 6. Track 2 Permanent Whole-Hub 35-Cartridge Public API SSOT Guard
const REAL_AUDIO_PUBLIC = new Set([
  "unlock",
  "suspend",
  "resume",
  "setMuted",
  "setComfortMode",
  "playKick",
  "playSnare",
  "playHat",
  "playBass",
  "playChord",
  "playLead",
  "playNewBestFanfare",
  "playHitFeedback",
  "playUiClick",
]);

const REAL_FEEL_PUBLIC = new Set([
  "reset",
  "addShake",
  "triggerHitStop",
  "triggerBassPump",
  "kickRingSpring",
  "dampenForComfort",
  "spawnBurst",
  "spawnRing",
  "vibrate",
  "step",
  "render",
]);

const AUDIO_CALL_RE = /\baudio(?:\?\.|\.)([a-zA-Z_][a-zA-Z0-9_]*)(?:\?\.)?\s*\(/g;
const FEEL_CALL_RE = /\bfeel(?:\?\.|\.)([a-zA-Z_][a-zA-Z0-9_]*)(?:\?\.)?\s*\(/g;
const BAD_AUDIO_SIGS = [
  { name: "playChord with midiToFreq", re: /\baudio(?:\?\.|\.)playChord(?:\?\.)?\s*\([^)]*midiToFreq/ },
  { name: "playChord with options object as 2nd arg", re: /\baudio(?:\?\.|\.)playChord(?:\?\.)?\s*\(\s*[^,)]+,\s*\{/ },
  { name: "playChord missing time arg (array/CHORD as 1st arg)", re: /\baudio(?:\?\.|\.)playChord(?:\?\.)?\s*\(\s*(?:CHORD_|chord\b|\[)/ },
  { name: "playLead/playBass with options object", re: /\baudio(?:\?\.|\.)(?:playLead|playBass)(?:\?\.)?\s*\(\s*\{/ },
  { name: "banned legacy playTone/playNote", re: /\b(?:playTone|playNote)\b/ },
];

const AGE_RE = /(小朋友|兒童|銀髮|長輩|老人|青年組|年輕人|小孩|孩童|幼童|高齡|樂齡)/;

const violations = [];
for (const cid of cartridgeDirs) {
  const cDir = path.join(gamesDir, cid);
  const jsFiles = fs.readdirSync(cDir).filter((f) => f.endsWith(".js"));
  for (const fn of jsFiles) {
    const src = fs.readFileSync(path.join(cDir, fn), "utf8");
    const tag = `${cid}/${fn}`;

    for (const m of src.matchAll(AUDIO_CALL_RE)) {
      if (!REAL_AUDIO_PUBLIC.has(m[1])) {
        violations.push(`${tag}: unknown audio.${m[1]}()`);
      }
    }
    for (const m of src.matchAll(FEEL_CALL_RE)) {
      if (!REAL_FEEL_PUBLIC.has(m[1])) {
        violations.push(`${tag}: unknown feel.${m[1]}()`);
      }
    }
    for (const rule of BAD_AUDIO_SIGS) {
      if (rule.re.test(src)) {
        violations.push(`${tag}: ${rule.name}`);
      }
    }
    if (AGE_RE.test(src)) {
      violations.push(`${tag}: age-stereotype wording matched`);
    }
    if (fn === "index.js" && /<button\b/.test(src)) {
      if (!/(?:\?\.|\.)blur(?:\?\.)?\s*\(/.test(src)) {
        violations.push(`${tag}: <button> present without .blur() focus guard`);
      }
    }
  }
}

assert.ok(!AGE_RE.test(regSrc), "registry.js must contain zero age stereotypes");
assert.equal(
  violations.length,
  0,
  `v2.60.0 Whole-Hub 35-Cartridge Guard failed (${violations.length}):\n  - ${violations.join("\n  - ")}`
);

console.log(
  `[verify-v260] ALL CHECKS PASSED — 35 playable cartridges (incl. prism-lights), 0 AudioEngine/FeelKit API errors, 0 playChord signature errors, 35/35 btn.blur() clean, bidirectional sw.js precache synced, 0 age stereotypes.`
);
