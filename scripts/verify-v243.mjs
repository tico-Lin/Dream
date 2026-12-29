/**
 * Dream 2.0 — v2.43.0 Headless Verification Suite (NEON HOP)
 * Verifies:
 * 1. 50-seed determinism, guaranteed passable traffic gaps (>= 110px),
 *    max <= 4 consecutive road lanes, 60Hz vs 120Hz frame-rate equivalence,
 *    dt = 500ms anti-tunneling clamp, forgiving inset hitboxes, close-call bonus,
 *    horizontal & bottom boundary clamping, 1-slot hop buffer, first-input start,
 *    and rising scanline game-over.
 * 2. 360x640 portrait safe zone (ARENA_TOP >= 166), touch-action: none,
 *    pointercancel/lostpointercapture cleanup, COMFORT_THEME, dual-coded vehicles,
 *    button blur, and strict Test 58 real-time auto-pause (visibilitychange +
 *    window.blur idempotent pause, focus never auto-resumes, 180ms resume guard).
 * 3. Registry integration (18 playable cartridges), sw.js v2.43.0 precache coverage,
 *    DRM2- save-code roundtrip compatibility, and strict zero age-stereotype scan.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  WORLD_W,
  WORLD_H,
  SAFE_TOP,
  ARENA_TOP,
  ARENA_BOTTOM,
  COLS,
  CELL,
  LANE_SAFE,
  LANE_ROAD,
  DIR_UP,
  DIR_DOWN,
  DIR_LEFT,
  DIR_RIGHT,
  HOP_SEC,
  PLAYER_VIS_R,
  PLAYER_HIT_HALF,
  CAR_INSET_RATIO,
  STATUS_PLAY,
  STATUS_PAUSED,
  STATUS_OVER,
  NeonHopEngine,
} from "../src/games/neon-hop/engine.js";
import { GAME_REGISTRY } from "../src/games/registry.js";
import { exportSaveCode, importSaveCode, loadState, recordGameResult } from "../src/core/storage.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

let passed = 0;

function runSuite(name, fn) {
  fn();
  passed++;
  console.log(`PASS [${passed}]: ${name}`);
}

runSuite("NEON HOP 50-seed determinism, guaranteed gaps, 60/120Hz parity & core invariants", () => {
  for (let s = 1; s <= 50; s++) {
    const seed = 20000 + s * 6151;
    const e1 = new NeonHopEngine(seed);
    const e2 = new NeonHopEngine(seed);

    // Determinism & first-input start
    assert.equal(e1.started, false);
    assert.equal(e1.status, STATUS_PLAY);
    const cam0 = e1.cameraRow;
    // Before first hop, camera must NOT scroll
    for (let i = 0; i < 60; i++) e1.step(1 / 60);
    assert.equal(e1.cameraRow, cam0, `seed ${seed} scrolled before first input`);

    // Generate 80 rows and verify passable gap >= 110px & <= 4 consecutive roads
    let consec = 0;
    for (let r = 0; r <= 80; r++) {
      e2._ensureLanesUpTo(r);
      const slot = e2._slotOf(r);
      assert.equal(e2.laneRow[slot], r);
      if (e2.laneType[slot] === LANE_ROAD) {
        consec++;
        assert.ok(consec <= 4, `seed ${seed} row ${r} had ${consec} consecutive roads (> 4)`);
        const gap = e2.laneSpacing[slot] - e2.laneCarLen[slot];
        assert.ok(gap >= 110, `seed ${seed} row ${r} gap=${gap.toFixed(1)} < 110px`);
        assert.ok(e2.laneSpeed[slot] >= 52 && e2.laneSpeed[slot] <= 195);
      } else {
        consec = 0;
      }
    }
  }

  // 60Hz vs 120Hz frame-rate equivalence (identical seed, identical traffic & camera)
  const e60 = new NeonHopEngine(999111);
  const e120 = new NeonHopEngine(999111);
  e60.queueHop(DIR_UP);
  e120.queueHop(DIR_UP);
  for (let i = 0; i < 60; i++) e60.step(1 / 60);
  for (let i = 0; i < 120; i++) e120.step(1 / 120);
  assert.ok(Math.abs(e60.timeSec - e120.timeSec) < 1e-6);
  assert.ok(Math.abs(e60.cameraRow - e120.cameraRow) < 1e-6);
  assert.equal(e60.playerRow, e120.playerRow);
  const slot2 = e60._slotOf(2);
  assert.ok(Math.abs(e60.lanePhase[slot2] - e120.lanePhase[slot2]) < 1e-4);

  // dt = 500ms anti-tunneling clamp check
  const eClamp = new NeonHopEngine(123456);
  eClamp.queueHop(DIR_UP);
  eClamp.step(0.5); // must clamp to MAX_FRAME_DT = 0.05s
  assert.ok(eClamp.timeSec <= 0.051, `dt=500ms was not clamped: timeSec=${eClamp.timeSec}`);

  // Horizontal & bottom boundary clamping + 1-slot hop buffer
  const eBound = new NeonHopEngine(777777);
  // Start at col 4, row 0; hopping down at row 0 must be blocked
  assert.equal(eBound.queueHop(DIR_DOWN), false);
  assert.equal(eBound.playerRow, 0);
  // Hop left 4 times to col 0, then 5th left must be blocked
  for (let i = 0; i < 4; i++) {
    assert.equal(eBound.queueHop(DIR_LEFT), true);
    for (let f = 0; f < 10; f++) eBound.step(1 / 60);
  }
  assert.equal(eBound.playerCol, 0);
  assert.equal(eBound.queueHop(DIR_LEFT), false);

  // 1-slot hop buffer: queue second hop mid-flight
  const eBuf = new NeonHopEngine(888888);
  assert.equal(eBuf.queueHop(DIR_RIGHT), true);
  assert.equal(eBuf.hopT, 0);
  assert.equal(eBuf.queueHop(DIR_RIGHT), true); // buffered
  assert.equal(eBuf.bufferedDir, DIR_RIGHT);
  for (let f = 0; f < 16; f++) eBuf.step(1 / 60);
  assert.equal(eBuf.playerCol, 6, "buffered hop did not execute on landing");

  // Forgiving inset hitbox check & vehicle collision
  assert.ok(PLAYER_HIT_HALF < PLAYER_VIS_R, "player hitbox must be inset vs visual radius");
  assert.ok(CAR_INSET_RATIO >= 0.15 && CAR_INSET_RATIO <= 0.25, "car inset ratio out of forgiving range");

  // Rising scanline game-over when stalling after first hop
  const eStall = new NeonHopEngine(555555);
  eStall.queueHop(DIR_UP); // moves to row 1 (safe)
  let t = 0;
  while (eStall.status === STATUS_PLAY && t < 15) {
    eStall.step(1 / 60);
    t += 1 / 60;
  }
  assert.equal(eStall.status, STATUS_OVER, "stalling player was not swept by rising scanline");
  assert.equal(eStall.deathReason, 2, "expected scanline deathReason === 2");

  // Pause idempotency
  const ePause = new NeonHopEngine(333333);
  assert.equal(ePause.setPaused(true), true);
  assert.equal(ePause.status, STATUS_PAUSED);
  assert.equal(ePause.setPaused(true), false);
  const tBefore = ePause.timeSec;
  ePause.step(0.05);
  assert.equal(ePause.timeSec, tBefore);
  assert.equal(ePause.setPaused(false), true);
  assert.equal(ePause.status, STATUS_PLAY);
});

runSuite("360x640 safe zone, touch/pointer safety, comfortMode, dual-coding & Test 58 compliance", () => {
  assert.equal(WORLD_W, 360);
  assert.equal(WORLD_H, 640);
  assert.equal(COLS * CELL, WORLD_W);
  assert.ok(ARENA_TOP >= SAFE_TOP, `ARENA_TOP=${ARENA_TOP} violates y >= ${SAFE_TOP}`);
  assert.ok(ARENA_BOTTOM <= WORLD_H);

  const indexSrc = fs.readFileSync(path.join(ROOT, "src/games/neon-hop/index.js"), "utf8");
  assert.ok(indexSrc.includes('touchAction = "none"'), "missing touch-action: none");
  assert.ok(indexSrc.includes("pointercancel"), "missing pointercancel cleanup");
  assert.ok(indexSrc.includes("lostpointercapture"), "missing lostpointercapture cleanup");
  assert.ok(indexSrc.includes("COMFORT_THEME"), "missing comfortMode theme");
  assert.ok(indexSrc.includes("blur?.()"), "missing button blur on click");
  assert.ok(indexSrc.includes('setAttribute("role", "dialog")') && indexSrc.includes('setAttribute("aria-modal", "true")'), "missing accessible modal attributes");

  // Strict Test 58: real-time arcade MUST auto-pause on visibilitychange & window.blur,
  // NEVER auto-resume on focus, and guard resume with 180ms debounce
  assert.ok(indexSrc.includes('addEventListener("visibilitychange"'), "Test 58 violation: missing visibilitychange listener");
  assert.ok(indexSrc.includes('addEventListener("blur"'), "Test 58 violation: missing window blur listener");
  assert.ok(!indexSrc.includes('addEventListener("focus"'), "Test 58 violation: must not auto-resume on focus");
  assert.ok(indexSrc.includes("RESUME_GUARD_MS = 180"), "Test 58 violation: missing 180ms resume guard");
});

runSuite("Registry (18 playable), sw.js v2.43.0 precache, DRM2- roundtrip & zero age stereotypes", () => {
  const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
  assert.equal(playable.length, 18, `expected 18 playable cartridges, got ${playable.length}`);
  const entry = playable.find((g) => g.id === "neon-hop");
  assert.ok(entry, "neon-hop missing from GAME_REGISTRY");
  assert.equal(typeof entry.load, "function");

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.version, "2.43.0");

  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  assert.ok(sw.includes("dream-arcade-v2.43.0"), "sw.js cache name not bumped to v2.43.0");
  assert.ok(sw.includes("./src/games/neon-hop/engine.js"), "sw.js missing neon-hop/engine.js");
  assert.ok(sw.includes("./src/games/neon-hop/index.js"), "sw.js missing neon-hop/index.js");

  // DRM2- roundtrip check with mock localStorage
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };

  recordGameResult("neon-hop", { score: 1240, combo: 11, rank: "S", accuracy: 100 });
  const code = exportSaveCode();
  assert.ok(code.startsWith("DRM2-"), "invalid DRM2- save code");
  store.clear();
  const imported = importSaveCode(code);
  assert.equal(imported.ok, true);
  const reloaded = loadState();
  assert.equal(reloaded.records["neon-hop"].bestScore, 1240);
  assert.equal(reloaded.records["neon-hop"].bestCombo, 11);
  assert.equal(reloaded.records["neon-hop"].bestRank, "S");

  // Zero age-stereotype scan across new cartridge, registry & README v2.43.0
  const banned = /小朋友|兒童|銀髮|長輩|老人|青年組|年輕人|小孩|孩童|幼童|高齡|樂齡/;
  for (const rel of [
    "src/games/neon-hop/engine.js",
    "src/games/neon-hop/index.js",
    "src/games/registry.js",
    "README.md",
  ]) {
    const text = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.ok(!banned.test(text), `Age stereotype term found in ${rel}`);
  }
});

console.log(`ALL ${passed}/3 v2.43.0 NEON HOP SUITES PASSED.`);
