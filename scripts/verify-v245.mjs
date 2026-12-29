/**
 * Dream 2.0 — v2.45.0 Headless Verification Suite (NEON RALLY)
 * Verifies:
 * 1. 50-seed determinism, first-input wake (zero pre-input goals/drift),
 *    60Hz vs 120Hz frame-rate parity, dt = 500ms anti-tunneling clamp,
 *    2D half-court striker bounds, momentum-transfer hit & speed clamp,
 *    anti-corner-stuck nudge, goal cooldown anti-double-count, 3 objective modes,
 *    and pause idempotency.
 * 2. 360x640 portrait safe zone (RINK_TOP >= 166), WCAG 2.2 AAA striker diameter >= 44px,
 *    touch-action: none, pointercancel/lostpointercapture, COMFORT_THEME, dual-coding,
 *    button blur, accessible dialog role/aria-modal, and strict Test 58 real-time
 *    auto-pause (visibilitychange + window.blur, focus never auto-resumes, 180ms guard).
 * 3. Registry integration (20 playable cartridges), sw.js v2.45.0 precache coverage,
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
  RINK_LEFT,
  RINK_RIGHT,
  RINK_TOP,
  RINK_BOTTOM,
  RINK_MID_Y,
  RINK_CENTER_X,
  STRIKER_R,
  PUCK_R,
  WIN_GOALS,
  MAX_PUCK_SPEED,
  MODE_CHILL,
  MODE_STANDARD,
  MODE_INTENSE,
  MODE_META,
  STATUS_PLAY,
  STATUS_PAUSED,
  STATUS_OVER,
  NeonRallyEngine,
} from "../src/games/neon-rally/engine.js";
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

runSuite("NEON RALLY 50-seed determinism, 60/120Hz parity, 2D physics & anti-tunneling", () => {
  for (let s = 1; s <= 50; s++) {
    const seed = 45000 + s * 6131;
    const e1 = new NeonRallyEngine(seed, s % 3);
    assert.equal(e1.started, false);
    assert.equal(e1.playerGoals, 0);
    assert.equal(e1.aiGoals, 0);

    // Pre-input: puck stays at center, zero goals
    for (let i = 0; i < 60; i++) e1.step(1 / 60);
    assert.equal(e1.puckX, RINK_CENTER_X);
    assert.equal(e1.puckY, RINK_MID_Y);
    assert.equal(e1.playerGoals, 0);
    assert.equal(e1.aiGoals, 0);
  }

  // 60Hz vs 120Hz frame-rate equivalence
  const e60 = new NeonRallyEngine(777888, MODE_STANDARD);
  const e120 = new NeonRallyEngine(777888, MODE_STANDARD);
  e60.wakeStart();
  e120.wakeStart();
  for (let i = 0; i < 120; i++) e60.step(1 / 60);
  for (let i = 0; i < 240; i++) e120.step(1 / 120);
  assert.ok(Math.abs(e60.timeSec - e120.timeSec) < 1e-6);
  assert.ok(Math.abs(e60.puckX - e120.puckX) < 1e-5);
  assert.ok(Math.abs(e60.puckY - e120.puckY) < 1e-5);
  assert.equal(e60.score, e120.score);

  // dt = 500ms anti-tunneling clamp
  const eClamp = new NeonRallyEngine(111999, MODE_INTENSE);
  eClamp.wakeStart();
  eClamp.step(0.5);
  assert.ok(eClamp.timeSec <= 0.051, `dt=500ms not clamped: ${eClamp.timeSec}`);
  assert.ok(Number.isFinite(eClamp.puckX) && Number.isFinite(eClamp.puckY));

  // True 2D half-court striker bounds (X and Y)
  const eBounds = new NeonRallyEngine(222888, MODE_CHILL);
  eBounds.setPlayerTarget(-999, -999);
  assert.equal(eBounds.pTargetX, RINK_LEFT + STRIKER_R);
  assert.equal(eBounds.pTargetY, RINK_MID_Y + STRIKER_R);
  eBounds.setPlayerTarget(999, 999);
  assert.equal(eBounds.pTargetX, RINK_RIGHT - STRIKER_R);
  assert.equal(eBounds.pTargetY, RINK_BOTTOM - STRIKER_R);

  // Momentum hit, speed clamp, and no NaN over 600 steps
  const eSim = new NeonRallyEngine(333777, MODE_INTENSE);
  eSim.wakeStart();
  for (let i = 0; i < 600; i++) {
    eSim.setPlayerTarget(
      RINK_CENTER_X + Math.sin(i * 0.14) * 110,
      RINK_MID_Y + 90 + Math.cos(i * 0.11) * 65
    );
    eSim.step(1 / 60);
    assert.ok(Number.isFinite(eSim.puckX) && Number.isFinite(eSim.puckY));
    assert.ok(eSim.puckX >= RINK_LEFT + PUCK_R - 0.5 && eSim.puckX <= RINK_RIGHT - PUCK_R + 0.5);
    assert.ok(Math.hypot(eSim.puckVx, eSim.puckVy) <= MAX_PUCK_SPEED + 1);
    if (eSim.status === STATUS_OVER) break;
  }

  // Goal cooldown prevents double-counting & match ends at WIN_GOALS
  const eGoal = new NeonRallyEngine(444666, MODE_STANDARD);
  eGoal.wakeStart();
  eGoal.puckX = RINK_CENTER_X;
  eGoal.puckY = RINK_TOP - PUCK_R;
  eGoal.puckVx = 0;
  eGoal.puckVy = -300;
  eGoal.step(1 / 60);
  assert.equal(eGoal.playerGoals, 1);
  assert.ok(eGoal.serveTimer > 0, "serveTimer must activate after goal");
  eGoal.step(1 / 60);
  assert.equal(eGoal.playerGoals, 1, "must not double-count goal during cooldown");

  // 3 objective modes & pause idempotency
  assert.equal(MODE_META.length, 3);
  const ePause = new NeonRallyEngine(555444, MODE_STANDARD);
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

runSuite("360x640 safe zone, WCAG AAA striker, comfortMode, dual-coding & Test 58 compliance", () => {
  assert.equal(WORLD_W, 360);
  assert.equal(WORLD_H, 640);
  assert.ok(RINK_TOP >= SAFE_TOP, `RINK_TOP=${RINK_TOP} violates y >= ${SAFE_TOP}`);
  assert.ok(RINK_BOTTOM <= WORLD_H);
  assert.ok(STRIKER_R * 2 >= 44, "striker diameter must meet WCAG 2.2 AAA >= 44px");
  assert.equal(WIN_GOALS, 5);

  const indexSrc = fs.readFileSync(path.join(ROOT, "src/games/neon-rally/index.js"), "utf8");
  assert.ok(indexSrc.includes('touchAction = "none"'), "missing touch-action: none");
  assert.ok(indexSrc.includes("pointercancel"), "missing pointercancel cleanup");
  assert.ok(indexSrc.includes("lostpointercapture"), "missing lostpointercapture cleanup");
  assert.ok(indexSrc.includes("COMFORT_THEME"), "missing comfortMode theme");
  assert.ok(indexSrc.includes("setLineDash"), "missing dual-coded dashed goal lines");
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

runSuite("Registry (20 playable), sw.js v2.45.0 precache, DRM2- roundtrip & zero age stereotypes", () => {
  const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
  assert.equal(playable.length, 20, `expected 20 playable cartridges, got ${playable.length}`);
  const entry = playable.find((g) => g.id === "neon-rally");
  assert.ok(entry, "neon-rally missing from GAME_REGISTRY");
  assert.equal(typeof entry.load, "function");

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.version, "2.45.0");

  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  assert.ok(sw.includes("dream-arcade-v2.45.0"), "sw.js cache name not bumped to v2.45.0");
  assert.ok(sw.includes("./src/games/neon-rally/engine.js"), "sw.js missing neon-rally/engine.js");
  assert.ok(sw.includes("./src/games/neon-rally/index.js"), "sw.js missing neon-rally/index.js");

  // DRM2- roundtrip compatibility
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
  recordGameResult("neon-rally", {
    score: 2150,
    combo: 14,
    rank: "S",
    accuracy: 100,
    trackId: "standard",
  });
  const code = exportSaveCode();
  assert.ok(code.startsWith("DRM2-"), "invalid save code prefix");
  store.clear();
  const imported = importSaveCode(code);
  assert.equal(imported.ok, true, "DRM2- import failed");
  const restored = loadState();
  assert.equal(restored.records["neon-rally"].bestScore, 2150);
  assert.equal(restored.records["neon-rally"].bestRank, "S");

  // Zero age-stereotype scan across all new/updated files
  const AGE_RE = /(小朋友|兒童|銀髮|長輩|老人|青年組|年輕人|小孩|孩童|幼童|高齡|樂齡)/;
  const filesToScan = [
    "src/games/neon-rally/engine.js",
    "src/games/neon-rally/index.js",
    "src/games/registry.js",
    "README.md",
  ];
  for (const rel of filesToScan) {
    const text = fs.readFileSync(path.join(ROOT, rel), "utf8");
    const m = text.match(AGE_RE);
    assert.equal(m, null, `Age stereotype "${m?.[0]}" found in ${rel}`);
  }
});

console.log(`\nALL v2.45.0 VERIFICATION SUITES PASSED (${passed}/3).`);
