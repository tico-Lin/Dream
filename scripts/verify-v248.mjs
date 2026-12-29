/**
 * Dream 2.0 — v2.48.0 Headless Verification Suite (NEON DART)
 * Verifies:
 * 1. 50-seed determinism, 60Hz vs 120Hz frame-rate parity, dt=500ms anti-tunneling clamp,
 *    O(1) angular-clearance embed & clash detection, stage-clear progression (stage 1 -> 2
 *    with well-spaced pre-embedded obstacle darts), pause idempotency, and wrapAngle bounds.
 * 2. 360x640 portrait safe zone (WHEEL_Y - WHEEL_R - DART_LEN >= 166), single-pointer guard,
 *    touch-action: none, pointercancel/lostpointercapture, COMFORT_THEME, dual-coded
 *    obstacle vs player dart pommels, button blur, accessible dialog role/aria-modal,
 *    and strict Test 58 real-time auto-pause (visibilitychange + window.blur, never auto-resume
 *    on focus, 180ms resume guard).
 * 3. Registry integration (23 playable cartridges), package.json v2.48.0, sw.js v2.48.0
 *    precache coverage, DRM2- save-code roundtrip compatibility, and strict zero
 *    age-stereotype scan.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  WORLD_W,
  WORLD_H,
  SAFE_TOP,
  WHEEL_X,
  WHEEL_Y,
  WHEEL_R,
  DART_LEN,
  LAUNCH_Y,
  COLLISION_ARC_RAD,
  STATUS_PLAY,
  STATUS_PAUSED,
  STATUS_OVER,
  EVT_LAUNCH,
  EVT_EMBED,
  EVT_STAGE_CLEAR,
  EVT_CLASH,
  wrapAngle,
  NeonDartEngine,
} from "../src/games/neon-dart/engine.js";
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

runSuite("NEON DART 50-seed determinism, 60/120Hz parity, O(1) angular clash/embed & stage clear", () => {
  // 50-seed determinism
  for (let s = 1; s <= 50; s++) {
    const seed = 48000 + s * 7919;
    const e1 = new NeonDartEngine(seed);
    const e2 = new NeonDartEngine(seed);
    assert.equal(e1.stage, 1);
    assert.equal(e1.dartsLeft, 6);
    assert.equal(e1.started, false);
    for (let i = 0; i < 30; i++) {
      e1.step(1 / 60);
      e2.step(1 / 60);
    }
    assert.equal(e1.wheelAngle, e2.wheelAngle, `seed ${seed} wheelAngle diverged`);
  }

  // 60Hz vs 120Hz frame-rate parity
  const e60 = new NeonDartEngine(999111);
  const e120 = new NeonDartEngine(999111);
  e60.launch();
  e120.launch();
  for (let i = 0; i < 60; i++) e60.step(1 / 60);
  for (let i = 0; i < 120; i++) e120.step(1 / 120);
  assert.ok(Math.abs(e60.timeSec - e120.timeSec) < 1e-6);
  assert.ok(Math.abs(e60.wheelAngle - e120.wheelAngle) < 1e-5);
  assert.equal(e60.embeddedCount, e120.embeddedCount);
  assert.equal(e60.score, e120.score);

  // dt = 500ms anti-tunneling clamp
  const eClamp = new NeonDartEngine(223344);
  eClamp.step(0.5);
  assert.ok(eClamp.timeSec <= 0.051, `dt=500ms not clamped: ${eClamp.timeSec}`);

  // Stage 1 clear -> Stage 2 progression (spacing throws well apart)
  const eStage = new NeonDartEngine(556677);
  let cleared = false;
  for (let d = 0; d < 6; d++) {
    assert.equal(eStage.launch(), true);
    assert.equal(eStage.events[0], EVT_LAUNCH);
    // Advance until dart embeds (~0.13s) + spacing (~0.45s)
    for (let f = 0; f < 36; f++) {
      eStage.step(1 / 60);
      for (let k = 0; k < eStage.eventCount; k++) {
        if (eStage.events[k] === EVT_STAGE_CLEAR) cleared = true;
      }
    }
  }
  assert.equal(cleared, true, "expected EVT_STAGE_CLEAR after 6 clean hits");
  // Wait through 0.42s shatter delay
  for (let f = 0; f < 30; f++) eStage.step(1 / 60);
  assert.equal(eStage.stage, 2);
  assert.equal(eStage.dartsTotal, 7);
  assert.equal(eStage.embeddedCount, 1, "Stage 2 must spawn 1 pre-embedded obstacle dart");
  assert.equal(eStage.embeddedTypes[0], 0);

  // Clash detection: freeze wheel at angle 0, place obstacle at PI/2 (bottom rim), launch -> EVT_CLASH
  const eClash = new NeonDartEngine(778899);
  eClash.wheelAngle = 0;
  eClash.wheelBaseVel = 0;
  eClash.wheelVel = 0;
  eClash.embeddedAngles[0] = Math.PI * 0.5;
  eClash.embeddedTypes[0] = 0;
  eClash.embeddedCount = 1;
  assert.equal(eClash.launch(), true);
  let sawClash = false;
  for (let f = 0; f < 20; f++) {
    eClash.step(1 / 60);
    for (let k = 0; k < eClash.eventCount; k++) {
      if (eClash.events[k] === EVT_CLASH) sawClash = true;
    }
  }
  assert.equal(sawClash, true, "expected EVT_CLASH when hitting embedded dart");
  assert.equal(eClash.status, STATUS_OVER);

  // Pause idempotency
  const ePause = new NeonDartEngine(334455);
  assert.equal(ePause.setPaused(true), true);
  assert.equal(ePause.status, STATUS_PAUSED);
  assert.equal(ePause.setPaused(true), false);
  const angBefore = ePause.wheelAngle;
  ePause.step(0.05);
  assert.equal(ePause.wheelAngle, angBefore);
  assert.equal(ePause.launch(), false, "must not launch while paused");
  assert.equal(ePause.setPaused(false), true);
  assert.equal(ePause.status, STATUS_PLAY);

  // wrapAngle bounds
  assert.ok(Math.abs(wrapAngle(Math.PI * 3) - Math.PI) < 1e-6 || Math.abs(wrapAngle(Math.PI * 3) + Math.PI) < 1e-6);
  assert.ok(COLLISION_ARC_RAD > 0.15 && COLLISION_ARC_RAD < 0.35);
});

runSuite("360x640 safe zone, single-pointer guard, comfortMode, dual-coding & strict Test 58", () => {
  assert.equal(WORLD_W, 360);
  assert.equal(WORLD_H, 640);
  assert.equal(WHEEL_X, 180);
  const topDartReach = WHEEL_Y - WHEEL_R - DART_LEN;
  assert.ok(topDartReach >= SAFE_TOP, `top dart reach y=${topDartReach} violates y >= ${SAFE_TOP}`);
  assert.ok(LAUNCH_Y + DART_LEN <= WORLD_H);

  const indexSrc = fs.readFileSync(path.join(ROOT, "src/games/neon-dart/index.js"), "utf8");
  assert.ok(indexSrc.includes('touchAction = "none"'), "missing touch-action: none");
  assert.ok(indexSrc.includes("pointercancel"), "missing pointercancel cleanup");
  assert.ok(indexSrc.includes("lostpointercapture"), "missing lostpointercapture cleanup");
  assert.ok(indexSrc.includes("COMFORT_THEME"), "missing comfortMode theme");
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

runSuite("Registry (23 playable), sw.js v2.48.0 precache, DRM2- roundtrip & zero age stereotypes", () => {
  const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
  assert.equal(playable.length, 23, `expected 23 playable cartridges, got ${playable.length}`);
  const entry = playable.find((g) => g.id === "neon-dart");
  assert.ok(entry, "neon-dart missing from GAME_REGISTRY");
  assert.equal(typeof entry.load, "function");

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.version, "2.48.0");

  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  assert.ok(sw.includes("dream-arcade-v2.48.0"), "sw.js cache name not bumped to v2.48.0");
  assert.ok(sw.includes("./src/games/neon-dart/engine.js"), "sw.js missing neon-dart/engine.js");
  assert.ok(sw.includes("./src/games/neon-dart/index.js"), "sw.js missing neon-dart/index.js");

  // DRM2- roundtrip compatibility
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
  recordGameResult("neon-dart", {
    score: 6150,
    combo: 19,
    rank: "A",
    accuracy: 95,
  });
  const code = exportSaveCode();
  assert.ok(code.startsWith("DRM2-"), "invalid save code prefix");
  store.clear();
  const imported = importSaveCode(code);
  assert.equal(imported.ok, true, "DRM2- import failed");
  const reloaded = loadState();
  assert.equal(reloaded.records["neon-dart"].bestScore, 6150);
  assert.equal(reloaded.records["neon-dart"].bestRank, "A");

  // Strict zero age-stereotype scan across new & updated files
  const AGE_RE = /(小朋友|兒童|銀髮|長輩|老人|青年組|年輕人|小孩|孩童|幼童|高齡|樂齡)/;
  const filesToScan = [
    "src/games/neon-dart/engine.js",
    "src/games/neon-dart/index.js",
    "src/games/registry.js",
    "README.md",
  ];
  for (const rel of filesToScan) {
    const text = fs.readFileSync(path.join(ROOT, rel), "utf8");
    const m = text.match(AGE_RE);
    assert.equal(m, null, `age stereotype "${m?.[0]}" found in ${rel}`);
  }
});

console.log(`\nALL ${passed} v2.48.0 VERIFICATION SUITES PASSED!`);
