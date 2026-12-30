/**
 * Dream 2.0 v2.58.0 — Dedicated Headless Verification for NEON SLICE (33rd Playable Cartridge)
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  WORLD_W,
  WORLD_H,
  SAFE_TOP,
  PLAY_TOP,
  STATE_PLAYING,
  STATE_PAUSED,
  STATE_GAME_OVER,
  DIFF_RELAXED,
  DIFF_STANDARD,
  DIFF_CHALLENGE,
  KIND_ORB,
  KIND_MINE,
  EVT_SLICE,
  EVT_COMBO,
  EVT_MINE_HIT,
  EVT_MISS,
  EVT_GAME_OVER,
  distPointToSegmentSq,
  NeonSliceEngine,
} from "../src/games/neon-slice/engine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const AGE_RE = /(小朋友|兒童|銀髮|長輩|老人|青年組|年輕人|小孩|孩童|幼童|高齡|樂齡)/;

console.log("[verify-v258] Verifying NEON SLICE (v2.58.0, 33rd playable cartridge)...");

// 1. Safe-zone geometry & continuous segment distance checks
assert.equal(WORLD_W, 360);
assert.equal(WORLD_H, 640);
assert.ok(PLAY_TOP >= SAFE_TOP, `PLAY_TOP (${PLAY_TOP}) must be >= SAFE_TOP (${SAFE_TOP})`);
assert.equal(distPointToSegmentSq(180, 300, 100, 300, 260, 300), 0);
assert.equal(distPointToSegmentSq(180, 310, 100, 300, 260, 300), 100);

// 2. Calibrated parabolic arcs stay strictly below SAFE_TOP = 166 across 120 simulated spawns
{
  const eng = new NeonSliceEngine(0, DIFF_STANDARD);
  eng.setSeed(20261230);
  for (let i = 0; i < 60; i++) {
    eng.reset(DIFF_STANDARD);
    const idx = eng.spawnOrb(KIND_ORB);
    assert.ok(idx >= 0);
    let minY = 9999;
    for (let f = 0; f < 180; f++) {
      eng.step(1 / 60);
      if (eng.orbActive[idx] && eng.orbY[idx] < minY) {
        minY = eng.orbY[idx];
      }
    }
    assert.ok(minY >= PLAY_TOP, `Orb apex minY=${minY} violated PLAY_TOP=${PLAY_TOP}`);
  }
}

// 3. Zero-tunneling fast swipe slices 3 orbs in one sweep -> triggers 3x COMBO bonus & Hitstop
{
  const eng = new NeonSliceEngine(0, DIFF_STANDARD);
  eng.orbActive.fill(0);
  eng.spawnTimer = 99;
  eng.spawnOrb(KIND_ORB, { x: 100, y: 320, vx: 0, vy: 0 });
  eng.spawnOrb(KIND_ORB, { x: 180, y: 320, vx: 0, vy: 0 });
  eng.spawnOrb(KIND_ORB, { x: 260, y: 320, vx: 0, vy: 0 });

  const sliced = eng.sliceSegment(40, 320, 320, 320);
  assert.equal(sliced, 3, "Single high-speed horizontal sweep must slice all 3 aligned orbs");
  assert.equal(eng.slicedTotal, 3);
  assert.equal(eng.bestCombo, 3);

  // Advance past combo window (145ms) so combo bonus flushes
  let maxHitstop = 0;
  for (let f = 0; f < 12; f++) {
    eng.step(1 / 60);
    if (eng.hitstop > maxHitstop) maxHitstop = eng.hitstop;
  }
  const count = eng.consumeEvents();
  let sawSlice = 0;
  let sawCombo = false;
  for (let i = 0; i < count; i++) {
    if (eng.eventTypes[i] === EVT_SLICE) sawSlice++;
    if (eng.eventTypes[i] === EVT_COMBO) sawCombo = true;
  }
  assert.equal(sawSlice, 3);
  assert.ok(sawCombo, "3-orb sweep must emit EVT_COMBO");
  assert.equal(eng.score, 6, "3 base points + 3 combo bonus = 6");
  assert.ok(maxHitstop > 0, "Combo must trigger tactile Hitstop");
}

// 4. Mine hit deducts life; Challenge mode (1 life) ends immediately on mine slice
{
  const eng = new NeonSliceEngine(0, DIFF_CHALLENGE);
  assert.equal(eng.lives, 1);
  eng.orbActive.fill(0);
  eng.spawnTimer = 99;
  eng.spawnOrb(KIND_MINE, { x: 180, y: 340, vx: 0, vy: 0 });
  eng.sliceSegment(120, 340, 240, 340);

  assert.equal(eng.lives, 0);
  assert.equal(eng.state, STATE_GAME_OVER);
  const count = eng.consumeEvents();
  let sawMine = false;
  let sawOver = false;
  for (let i = 0; i < count; i++) {
    if (eng.eventTypes[i] === EVT_MINE_HIT) sawMine = true;
    if (eng.eventTypes[i] === EVT_GAME_OVER) sawOver = true;
  }
  assert.ok(sawMine && sawOver, "Mine hit at 1 life must emit EVT_MINE_HIT and EVT_GAME_OVER");
}

// 5. Missed orb falling off-bottom deducts 1 life; mines falling off-bottom do NOT penalize
{
  const eng = new NeonSliceEngine(0, DIFF_STANDARD);
  eng.orbActive.fill(0);
  eng.spawnTimer = 99;
  eng.spawnOrb(KIND_MINE, { x: 140, y: 560, vx: 0, vy: 200 });
  for (let f = 0; f < 60; f++) eng.step(1 / 60);
  assert.equal(eng.lives, 3, "Un-sliced mine dropping off-bottom must not cost a life");

  eng.spawnOrb(KIND_ORB, { x: 200, y: 560, vx: 0, vy: 200 });
  for (let f = 0; f < 60; f++) eng.step(1 / 60);
  assert.equal(eng.lives, 2, "Missed orb dropping off-bottom must deduct 1 life");
  const count = eng.consumeEvents();
  let sawMiss = false;
  for (let i = 0; i < count; i++) {
    if (eng.eventTypes[i] === EVT_MISS) sawMiss = true;
  }
  assert.ok(sawMiss, "Missed orb must emit EVT_MISS");
}

// 6. Relaxed mode guarantees 5 lives and zero mines across 20 waves
{
  const eng = new NeonSliceEngine(0, DIFF_RELAXED);
  eng.setSeed(991122);
  assert.equal(eng.lives, 5);
  for (let w = 0; w < 20; w++) {
    eng._spawnWave();
    for (let i = 0; i < eng.orbActive.length; i++) {
      if (eng.orbActive[i]) {
        assert.equal(eng.orbKind[i], KIND_ORB, "Relaxed mode must never spawn hazard mines");
      }
    }
    eng.orbActive.fill(0);
  }
}

// 7. Pause & resume state transitions
{
  const eng = new NeonSliceEngine(0, DIFF_STANDARD);
  assert.equal(eng.pause(), true);
  assert.equal(eng.state, STATE_PAUSED);
  assert.equal(eng.pause(), false); // idempotent
  assert.equal(eng.resume(), true);
  assert.equal(eng.state, STATE_PLAYING);
}

// 8. Static source checks: Test 58 compliance, zero age stereotypes, registry & sw.js sync
const engineSrc = fs.readFileSync(path.join(ROOT, "src/games/neon-slice/engine.js"), "utf8");
const indexSrc = fs.readFileSync(path.join(ROOT, "src/games/neon-slice/index.js"), "utf8");
const registrySrc = fs.readFileSync(path.join(ROOT, "src/games/registry.js"), "utf8");
const swSrc = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

assert.equal(pkg.version, "2.58.0");
assert.ok(swSrc.includes('const CACHE_NAME = "dream-arcade-v2.58.0";'));
assert.ok(swSrc.includes("./src/games/neon-slice/engine.js"));
assert.ok(swSrc.includes("./src/games/neon-slice/index.js"));
assert.ok(registrySrc.includes('id: "neon-slice"'));
assert.ok(indexSrc.includes("visibilitychange"));
assert.ok(indexSrc.includes("window.addEventListener(\"blur\""));
assert.ok(indexSrc.includes("RESUME_GUARD_MS = 180"));
assert.ok(indexSrc.includes("cancelAnimationFrame"));
assert.ok(indexSrc.includes('data-ui-control="1"'));
assert.ok(!AGE_RE.test(engineSrc), "engine.js must contain zero age stereotypes");
assert.ok(!AGE_RE.test(indexSrc), "index.js must contain zero age stereotypes");

console.log("[verify-v258] ALL CHECKS PASSED (NEON SLICE v2.58.0 ready).");
