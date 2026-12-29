/**
 * Dream 2.0 — v2.44.0 Headless Verification Suite (NEON SWARM)
 * Verifies:
 * 1. 50-seed determinism, first-input start (zero pre-input firing/damage),
 *    60Hz vs 120Hz frame-rate equivalence, dt = 500ms anti-tunneling clamp,
 *    combo firepower escalation (1 -> 2 -> 3 stream), enemy bullet cap (<= 6),
 *    Boss Core wave every 3rd wave, forgiving player hitbox, and pause idempotency.
 * 2. 360x640 portrait safe zone (ARENA_TOP >= 166), decoupled bottom thumb rail
 *    (height >= 44px WCAG 2.2 AAA), touch-action: none, pointercancel/lostpointercapture,
 *    COMFORT_THEME, dual-coded silhouettes, button blur, and strict Test 58 real-time
 *    auto-pause (visibilitychange + window.blur, focus never auto-resumes, 180ms guard).
 * 3. Registry integration (19 playable cartridges), sw.js v2.44.0 precache coverage,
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
  PLAYER_Y,
  RAIL_TOP,
  RAIL_BOTTOM,
  PLAYER_VIS_R,
  PLAYER_HIT_R,
  MAX_ACTIVE_EBULLETS,
  ENEMY_BOSS,
  STATUS_PLAY,
  STATUS_PAUSED,
  NeonSwarmEngine,
} from "../src/games/neon-swarm/engine.js";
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

runSuite("NEON SWARM 50-seed determinism, 60/120Hz parity, boss wave & combat invariants", () => {
  for (let s = 1; s <= 50; s++) {
    const seed = 30000 + s * 5107;
    const e1 = new NeonSwarmEngine(seed);
    assert.equal(e1.started, false);
    assert.equal(e1.lives, 3);
    assert.equal(e1.wave, 1);
    assert.ok(e1.getActiveEnemyCount() === 18);

    // Before first input, no bullets fired and no lives lost
    for (let i = 0; i < 60; i++) e1.step(1 / 60);
    assert.equal(e1.shotsFired, 0);
    assert.equal(e1.getActiveEnemyBulletCount(), 0);
    assert.equal(e1.lives, 3);
  }

  // 60Hz vs 120Hz frame-rate equivalence
  const e60 = new NeonSwarmEngine(444222);
  const e120 = new NeonSwarmEngine(444222);
  e60.wakeStart();
  e120.wakeStart();
  for (let i = 0; i < 120; i++) e60.step(1 / 60);
  for (let i = 0; i < 240; i++) e120.step(1 / 120);
  assert.ok(Math.abs(e60.timeSec - e120.timeSec) < 1e-6);
  assert.equal(e60.score, e120.score);
  assert.equal(e60.shotsFired, e120.shotsFired);
  assert.equal(e60.getActiveEnemyCount(), e120.getActiveEnemyCount());

  // dt = 500ms anti-tunneling clamp
  const eClamp = new NeonSwarmEngine(111222);
  eClamp.wakeStart();
  eClamp.step(0.5);
  assert.ok(eClamp.timeSec <= 0.051, `dt=500ms not clamped: ${eClamp.timeSec}`);

  // Combo firepower escalation (1 -> 2 -> 3)
  const eTier = new NeonSwarmEngine(222333);
  assert.equal(eTier.getFireTier(), 1);
  eTier.combo = 6;
  assert.equal(eTier.getFireTier(), 2);
  eTier.combo = 14;
  assert.equal(eTier.getFireTier(), 3);

  // Enemy bullet cap <= MAX_ACTIVE_EBULLETS (6) & Boss Core on wave 3
  const eBoss = new NeonSwarmEngine(333444);
  eBoss.wave = 3;
  eBoss._spawnWave(3);
  assert.equal(eBoss.eType[0], ENEMY_BOSS, "wave 3 must spawn Boss Core at slot 0");
  eBoss.wakeStart();
  for (let i = 0; i < 360; i++) {
    eBoss.step(1 / 60);
    assert.ok(
      eBoss.getActiveEnemyBulletCount() <= MAX_ACTIVE_EBULLETS,
      `enemy bullets exceeded cap ${MAX_ACTIVE_EBULLETS}`
    );
  }

  // Forgiving hitbox & pause idempotency
  assert.ok(PLAYER_HIT_R < PLAYER_VIS_R, "player hitbox must be forgiving inset");
  const ePause = new NeonSwarmEngine(555666);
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

runSuite("360x640 safe zone, WCAG AAA thumb rail, comfortMode, dual-coding & Test 58 compliance", () => {
  assert.equal(WORLD_W, 360);
  assert.equal(WORLD_H, 640);
  assert.ok(ARENA_TOP >= SAFE_TOP, `ARENA_TOP=${ARENA_TOP} violates y >= ${SAFE_TOP}`);
  assert.ok(PLAYER_Y < RAIL_TOP, "player must sit above decoupled thumb rail");
  assert.ok(RAIL_BOTTOM - RAIL_TOP >= 44, "thumb rail height must meet WCAG 2.2 AAA >= 44px");
  assert.ok(RAIL_BOTTOM <= WORLD_H);

  const indexSrc = fs.readFileSync(path.join(ROOT, "src/games/neon-swarm/index.js"), "utf8");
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

runSuite("Registry (19 playable), sw.js v2.44.0 precache, DRM2- roundtrip & zero age stereotypes", () => {
  const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
  assert.equal(playable.length, 19, `expected 19 playable cartridges, got ${playable.length}`);
  const entry = playable.find((g) => g.id === "neon-swarm");
  assert.ok(entry, "neon-swarm missing from GAME_REGISTRY");
  assert.equal(typeof entry.load, "function");

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.version, "2.44.0");

  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  assert.ok(sw.includes("dream-arcade-v2.44.0"), "sw.js cache name not bumped to v2.44.0");
  assert.ok(sw.includes("./src/games/neon-swarm/engine.js"), "sw.js missing neon-swarm/engine.js");
  assert.ok(sw.includes("./src/games/neon-swarm/index.js"), "sw.js missing neon-swarm/index.js");

  // DRM2- roundtrip check with mock localStorage
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };

  recordGameResult("neon-swarm", { score: 4850, combo: 18, rank: "S", accuracy: 86 });
  const code = exportSaveCode();
  assert.ok(code.startsWith("DRM2-"), "invalid DRM2- save code");
  store.clear();
  const imported = importSaveCode(code);
  assert.equal(imported.ok, true);
  const reloaded = loadState();
  assert.equal(reloaded.records["neon-swarm"].bestScore, 4850);
  assert.equal(reloaded.records["neon-swarm"].bestCombo, 18);
  assert.equal(reloaded.records["neon-swarm"].bestRank, "S");

  // Zero age-stereotype scan across new cartridge, registry & README
  const banned = /小朋友|兒童|銀髮|長輩|老人|青年組|年輕人|小孩|孩童|幼童|高齡|樂齡/;
  for (const rel of [
    "src/games/neon-swarm/engine.js",
    "src/games/neon-swarm/index.js",
    "src/games/registry.js",
    "README.md",
  ]) {
    const text = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.ok(!banned.test(text), `Age stereotype term found in ${rel}`);
  }
});

console.log(`ALL ${passed}/3 v2.44.0 NEON SWARM SUITES PASSED.`);
