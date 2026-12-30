/**
 * Dream 2.0 v2.65.0 — Focused Automated Verification Suite
 * Validates Cartridge #40 Milestone (NEON BASTION), 40 playable + 1 legacy registry,
 * sw.js bidirectional precache, chain detonation physics, Test 58 pause safety,
 * dual-coded accessibility, comfortMode, and zero age stereotypes.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { GAME_REGISTRY } from "../src/games/registry.js";
import {
  WORLD_W,
  WORLD_H,
  SAFE_TOP_Y,
  AIM_MIN_Y,
  AIM_MAX_Y,
  DOME_Y,
  KIND_NORMAL,
  KIND_SPLITTER,
  EVT_LAUNCH,
  EVT_BLAST,
  EVT_INTERCEPT,
  EVT_CHAIN,
  EVT_DOME_HIT,
  EVT_WAVE_CLEAR,
  EVT_GAME_OVER,
  BASTION_MODES,
  NeonBastionEngine,
} from "../src/games/neon-bastion/engine.js";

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

console.log("[verify-v265] Running Dream 2.0 v2.65.0 verification suite...");

// 1. Version, registry count (40 playable + 1 legacy) & sw.js bidirectional precache
test("1. package.json, sw.js, and registry.js align at v2.65.0 (40 playable + 1 legacy)", () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  assert.equal(pkg.version, "2.65.0");

  const sw = fs.readFileSync("sw.js", "utf8");
  assert.ok(sw.includes('const CACHE_NAME = "dream-arcade-v2.65.0";'));

  const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
  const legacy = GAME_REGISTRY.filter((g) => g.status === "legacy");
  assert.equal(playable.length, 40, `Expected 40 playable cartridges, got ${playable.length}`);
  assert.equal(legacy.length, 1, `Expected 1 legacy cartridge, got ${legacy.length}`);
  assert.ok(playable.some((g) => g.id === "neon-bastion"));

  for (const g of playable) {
    const dir = path.join("src/games", g.id);
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith(".js")) continue;
      const rel = `./src/games/${g.id}/${file}`;
      assert.ok(sw.includes(`"${rel}"`), `Missing precache entry in sw.js: ${rel}`);
    }
  }
});

// 2. NeonBastionEngine safe geometry, 3 difficulty tiers, launch & chain detonation
test("2. NeonBastionEngine 3 modes, sky clamping, chain detonation & scoring", () => {
  assert.equal(WORLD_W, 360);
  assert.equal(WORLD_H, 640);
  assert.ok(SAFE_TOP_Y >= 166);
  assert.ok(AIM_MIN_Y >= SAFE_TOP_Y);
  assert.ok(AIM_MAX_Y < DOME_Y);

  for (const modeId of Object.keys(BASTION_MODES)) {
    const eng = new NeonBastionEngine(modeId, 26501);
    assert.equal(eng.getAliveDomeCount(), BASTION_MODES[modeId].domes);
    assert.equal(eng.energy, BASTION_MODES[modeId].energyMax);
  }

  // Deterministic chain detonation test
  const eng = new NeonBastionEngine("standard", 26501);
  eng.start();
  eng.waveRemainingToSpawn = 0; // isolate controlled enemies

  // Place 2 enemies in a chain line: enemy 0 at (216, 320), enemy 1 at (258, 320)
  eng.enemyActive[0] = 1;
  eng.enemyKind[0] = KIND_NORMAL;
  eng.enemyStartX[0] = 216;
  eng.enemyStartY[0] = 166;
  eng.enemyX[0] = 216;
  eng.enemyY[0] = 320;
  eng.enemyVx[0] = 0;
  eng.enemyVy[0] = 10;

  eng.enemyActive[1] = 1;
  eng.enemyKind[1] = KIND_NORMAL;
  eng.enemyStartX[1] = 258;
  eng.enemyStartY[1] = 166;
  eng.enemyX[1] = 258;
  eng.enemyY[1] = 320;
  eng.enemyVx[1] = 0;
  eng.enemyVy[1] = 10;

  assert.equal(eng.fireAt(180, 320), true);
  assert.equal(eng.shotsFired, 1);

  const seenEvents = new Set();
  for (let i = 0; i < 60; i++) {
    eng.step(0.025);
    const n = eng.consumeEvents();
    for (let e = 0; e < n; e++) seenEvents.add(eng.evtType[e]);
  }

  assert.ok(seenEvents.has(EVT_LAUNCH), "Should emit EVT_LAUNCH");
  assert.ok(seenEvents.has(EVT_BLAST), "Should emit EVT_BLAST");
  assert.ok(seenEvents.has(EVT_INTERCEPT), "Should emit EVT_INTERCEPT");
  assert.ok(seenEvents.has(EVT_CHAIN), "Secondary enemy should trigger EVT_CHAIN");
  assert.ok(seenEvents.has(EVT_WAVE_CLEAR), "Clearing wave should emit EVT_WAVE_CLEAR");
  assert.equal(eng.intercepts, 2);
  assert.ok(eng.maxChain >= 2);
  assert.ok(eng.score > 100);
});

// 3. MIRV splitter, pause/resume idempotency, dome destruction & gameover
test("3. NeonBastionEngine MIRV split, Test 58 pause/resume, dome impact & gameover", () => {
  const eng = new NeonBastionEngine("challenge", 26502); // 3 domes
  eng.start();
  assert.equal(eng.pause(), true);
  assert.equal(eng.pause(), false); // idempotent
  assert.equal(eng.resume(), true);

  // Test MIRV splitter at y=294
  eng.waveRemainingToSpawn = 0;
  eng.enemyActive[0] = 1;
  eng.enemyKind[0] = KIND_SPLITTER;
  eng.enemySplitDone[0] = 0;
  eng.enemyX[0] = 180;
  eng.enemyY[0] = 294;
  eng.enemyVx[0] = 0;
  eng.enemyVy[0] = 60;
  eng.step(0.04);
  assert.equal(eng.enemySplitDone[0], 1);
  assert.equal(eng.getActiveEnemyCount(), 2, "Splitter should spawn second warhead");

  // Clear enemies and drop 3 enemies directly onto the 3 domes to trigger gameover
  eng.enemyActive.fill(0);
  for (let d = 0; d < eng.domeCount; d++) {
    eng.enemyActive[d] = 1;
    eng.enemyKind[d] = KIND_NORMAL;
    eng.enemyX[d] = eng.domeX[d];
    eng.enemyY[d] = DOME_Y - 1;
    eng.enemyVx[d] = 0;
    eng.enemyVy[d] = 120;
  }
  eng.consumeEvents();
  eng.step(0.05);
  const n = eng.consumeEvents();
  const types = Array.from(eng.evtType.slice(0, n));
  assert.ok(types.includes(EVT_DOME_HIT));
  assert.ok(types.includes(EVT_GAME_OVER));
  assert.equal(eng.state, "gameover");
  assert.equal(eng.getAliveDomeCount(), 0);
});

// 4. Whole-hub static regression scan (zero feel.hitStop, A11y dual-coding, Test 58 pause, zero stereotypes)
test("4. Whole-hub static scan: zero feel.hitStop bugs, A11y dual-coding, Test 58 pause, zero stereotypes", () => {
  const gamesDir = "src/games";
  for (const dir of fs.readdirSync(gamesDir)) {
    const full = path.join(gamesDir, dir);
    if (!fs.statSync(full).isDirectory()) continue;
    for (const f of fs.readdirSync(full)) {
      if (!f.endsWith(".js")) continue;
      const p = path.join(full, f);
      const src = fs.readFileSync(p, "utf8");
      assert.ok(!/\bfeel\.hitStop\b/.test(src), `Invalid feel.hitStop property in ${p}`);
    }
  }

  const ui = fs.readFileSync("src/games/neon-bastion/index.js", "utf8");
  assert.ok(ui.includes("drawWarhead"), "neon-bastion must render dual-coded geometric warheads");
  assert.ok(ui.includes("setLineDash"), "neon-bastion must render dashed enemy warning trails");
  assert.ok(ui.includes("comfortMode"), "neon-bastion must support comfortMode");
  assert.ok(ui.includes("min-height:44px"), "neon-bastion controls must meet WCAG 44px target size");
  assert.ok(ui.includes("visibilitychange"), "neon-bastion must implement Test 58 visibilitychange pause");
  assert.ok(ui.includes("resumeGraceUntil"), "neon-bastion must guard resume tap with 180ms grace");
  assert.ok(ui.includes("destroy()"), "neon-bastion must return { destroy() }");

  const banned = /小朋友|兒童|銀髮族|銀髮|長輩|老年人|青年組|年輕人|toddlers?|kids?|seniors?|elderly/i;
  for (const p of [
    "src/games/neon-bastion/engine.js",
    "src/games/neon-bastion/index.js",
    "src/games/registry.js",
  ]) {
    const content = fs.readFileSync(p, "utf8");
    const match = content.match(banned);
    assert.equal(match, null, `Age-stereotype wording "${match?.[0]}" found in ${p}`);
  }
});

console.log(`[verify-v265] Passed: ${passed}, Failed: ${failed}`);
if (failed > 0) process.exit(1);
