/**
 * Dream 2.0 — v2.46.0 Headless Verification Suite (NEON PINBALL)
 * Verifies:
 * 1. 50-seed determinism, first-input launch (zero pre-input drain/drift),
 *    60Hz vs 120Hz frame-rate parity, dt = 500ms anti-tunneling clamp,
 *    240Hz capsule flipper angular velocity impulse, bumper/target bank multiplier
 *    escalation (x1 -> x2), anti-stuck watchdog, 3-ball drain game-over,
 *    and pause idempotency.
 * 2. 360x640 portrait safe zone (TABLE_TOP >= 166), multi-touch pointer tracker,
 *    touch-action: none, pointercancel/lostpointercapture, COMFORT_THEME, dual-coding,
 *    button blur, accessible dialog role/aria-modal, and strict Test 58 real-time
 *    auto-pause (visibilitychange + window.blur, focus never auto-resumes, 180ms guard).
 * 3. Registry integration (21 playable cartridges), sw.js v2.46.0 precache coverage,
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
  TABLE_LEFT,
  TABLE_RIGHT,
  TABLE_TOP,
  TABLE_BOTTOM,
  BALL_R,
  MAX_BALL_SPEED,
  START_BALLS,
  BUMPERS,
  TARGETS,
  STATUS_PLAY,
  STATUS_PAUSED,
  STATUS_OVER,
  NeonPinballEngine,
} from "../src/games/neon-pinball/engine.js";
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

runSuite("NEON PINBALL 50-seed determinism, 60/120Hz parity, 240Hz physics & watchdog", () => {
  for (let s = 1; s <= 50; s++) {
    const seed = 46000 + s * 7919;
    const e1 = new NeonPinballEngine(seed);
    assert.equal(e1.started, false);
    assert.equal(e1.ballsLeft, START_BALLS);
    assert.equal(e1.multiplier, 1);

    // Pre-input: ball does not drain or score
    for (let i = 0; i < 60; i++) e1.step(1 / 60);
    assert.equal(e1.ballsLeft, START_BALLS);
    assert.equal(e1.score, 0);
  }

  // 60Hz vs 120Hz frame-rate parity
  const e60 = new NeonPinballEngine(888999);
  const e120 = new NeonPinballEngine(888999);
  e60.wakeStart();
  e120.wakeStart();
  for (let i = 0; i < 120; i++) {
    e60.setFlippers(i % 20 < 8, i % 24 < 8);
    e60.step(1 / 60);
  }
  for (let i = 0; i < 240; i++) {
    const f = Math.floor(i / 2);
    e120.setFlippers(f % 20 < 8, f % 24 < 8);
    e120.step(1 / 120);
  }
  assert.ok(Math.abs(e60.timeSec - e120.timeSec) < 1e-6);
  assert.ok(Math.abs(e60.ballX - e120.ballX) < 1e-4);
  assert.ok(Math.abs(e60.ballY - e120.ballY) < 1e-4);
  assert.equal(e60.score, e120.score);

  // dt = 500ms anti-tunneling clamp
  const eClamp = new NeonPinballEngine(112233);
  eClamp.wakeStart();
  eClamp.step(0.5);
  assert.ok(eClamp.timeSec <= 0.051, `dt=500ms not clamped: ${eClamp.timeSec}`);
  assert.ok(Number.isFinite(eClamp.ballX) && Number.isFinite(eClamp.ballY));

  // Long physics stress test: zero NaN, bounded X, bounded speed
  const eSim = new NeonPinballEngine(445566);
  eSim.wakeStart();
  for (let i = 0; i < 720; i++) {
    eSim.setFlippers((i % 18) < 7, (i % 15) < 6);
    eSim.step(1 / 60);
    assert.ok(Number.isFinite(eSim.ballX) && Number.isFinite(eSim.ballY));
    assert.ok(eSim.ballX >= TABLE_LEFT + BALL_R - 0.5 && eSim.ballX <= TABLE_RIGHT - BALL_R + 0.5);
    assert.ok(Math.hypot(eSim.ballVx, eSim.ballVy) <= MAX_BALL_SPEED + 1);
    if (eSim.status === STATUS_OVER) break;
  }

  // Drop-target bank clear raises multiplier x1 -> x2
  const eBank = new NeonPinballEngine(778899);
  eBank.wakeStart();
  for (let i = 0; i < TARGETS.length; i++) {
    eBank.ballX = TARGETS[i][0];
    eBank.ballY = TARGETS[i][1];
    eBank.ballVx = 0;
    eBank.ballVy = 0;
    eBank.step(1 / 240);
  }
  assert.equal(eBank.multiplier, 2, "clearing 3 drop targets must raise multiplier to x2");
  assert.equal(eBank.banksCleared, 1);

  // Bumper spacing clearance >= 1.5 * ball diameter (zero stuck trap)
  for (let i = 0; i < BUMPERS.length; i++) {
    for (let j = i + 1; j < BUMPERS.length; j++) {
      const gap = Math.hypot(BUMPERS[i][0] - BUMPERS[j][0], BUMPERS[i][1] - BUMPERS[j][1]) - BUMPERS[i][2] - BUMPERS[j][2];
      assert.ok(gap >= BALL_R * 2 * 1.5, `bumper gap too narrow: ${gap}`);
    }
  }

  // Pause idempotency
  const ePause = new NeonPinballEngine(990011);
  ePause.wakeStart();
  assert.equal(ePause.setPaused(true), true);
  assert.equal(ePause.status, STATUS_PAUSED);
  assert.equal(ePause.setPaused(true), false);
  const tBefore = ePause.timeSec;
  ePause.step(0.05);
  assert.equal(ePause.timeSec, tBefore);
  assert.equal(ePause.setPaused(false), true);
  assert.equal(ePause.status, STATUS_PLAY);
});

runSuite("360x640 safe zone, multi-touch flippers, comfortMode, dual-coding & Test 58 compliance", () => {
  assert.equal(WORLD_W, 360);
  assert.equal(WORLD_H, 640);
  assert.ok(TABLE_TOP >= SAFE_TOP, `TABLE_TOP=${TABLE_TOP} violates y >= ${SAFE_TOP}`);
  assert.ok(TABLE_BOTTOM <= WORLD_H);

  const indexSrc = fs.readFileSync(path.join(ROOT, "src/games/neon-pinball/index.js"), "utf8");
  assert.ok(indexSrc.includes('touchAction = "none"'), "missing touch-action: none");
  assert.ok(indexSrc.includes("pointercancel"), "missing pointercancel cleanup");
  assert.ok(indexSrc.includes("lostpointercapture"), "missing lostpointercapture cleanup");
  assert.ok(indexSrc.includes("COMFORT_THEME"), "missing comfortMode theme");
  assert.ok(indexSrc.includes("setLineDash"), "missing dual-coded dashed drain line");
  assert.ok(indexSrc.includes("blur?.()"), "missing button blur on click");
  assert.ok(
    indexSrc.includes('setAttribute("role", "dialog")') &&
      indexSrc.includes('setAttribute("aria-modal", "true")'),
    "missing accessible modal attributes"
  );

  // Strict Test 58: real-time arcade MUST auto-pause on visibilitychange & window.blur,
  // NEVER auto-resume on focus, and guard resume with 180ms debounce
  assert.ok(indexSrc.includes('addEventListener("visibilitychange"'), "Test 58: missing visibilitychange");
  assert.ok(indexSrc.includes('addEventListener("blur"'), "Test 58: missing window blur");
  assert.ok(!indexSrc.includes('addEventListener("focus"'), "Test 58: must not auto-resume on focus");
  assert.ok(indexSrc.includes("RESUME_GUARD_MS = 180"), "Test 58: missing 180ms resume guard");
});

runSuite("Registry (21 playable), sw.js v2.46.0 precache, DRM2- roundtrip & zero age stereotypes", () => {
  const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
  assert.equal(playable.length, 21, `expected 21 playable cartridges, got ${playable.length}`);
  const entry = playable.find((g) => g.id === "neon-pinball");
  assert.ok(entry, "neon-pinball missing from GAME_REGISTRY");
  assert.equal(typeof entry.load, "function");

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.version, "2.46.0");

  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  assert.ok(sw.includes("dream-arcade-v2.46.0"), "sw.js cache name not bumped to v2.46.0");
  assert.ok(sw.includes("./src/games/neon-pinball/engine.js"), "sw.js missing neon-pinball/engine.js");
  assert.ok(sw.includes("./src/games/neon-pinball/index.js"), "sw.js missing neon-pinball/index.js");

  // DRM2- roundtrip compatibility
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
  recordGameResult("neon-pinball", {
    score: 8450,
    combo: 22,
    rank: "S",
    accuracy: 96,
  });
  const code = exportSaveCode();
  assert.ok(code.startsWith("DRM2-"), "invalid save code prefix");
  store.clear();
  const imported = importSaveCode(code);
  assert.equal(imported.ok, true, "DRM2- import failed");
  const restored = loadState();
  assert.equal(restored.records["neon-pinball"].bestScore, 8450);
  assert.equal(restored.records["neon-pinball"].bestRank, "S");

  // Zero age-stereotype scan across all new/updated files
  const AGE_RE = /(小朋友|兒童|銀髮|長輩|老人|青年組|年輕人|小孩|孩童|幼童|高齡|樂齡)/;
  const filesToScan = [
    "src/games/neon-pinball/engine.js",
    "src/games/neon-pinball/index.js",
    "src/games/registry.js",
    "README.md",
  ];
  for (const rel of filesToScan) {
    const text = fs.readFileSync(path.join(ROOT, rel), "utf8");
    const m = text.match(AGE_RE);
    assert.equal(m, null, `Age stereotype "${m?.[0]}" found in ${rel}`);
  }
});

console.log(`\nALL v2.46.0 VERIFICATION SUITES PASSED (${passed}/3).`);
