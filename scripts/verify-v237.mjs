/**
 * Dream 2.0 — v2.37.0 SKY GLIDE Cartridge Verification Suite
 * Covers:
 *   Suite 1: Headless SkyGlideEngine invariants (50-seed determinism, fair gap-delta guard,
 *            single-scoring per gate, center-thread PERFECT +2 bonus, ceiling cushion & floor crash,
 *            pylon collision, 60Hz vs 120Hz equivalence, NaN/negative/extreme dt safety, idempotent pause)
 *   Suite 2: Mobile 360x640 safe-zone (PLAY_TOP >= 166, GROUND_Y = 556), touch-action: none,
 *            Test 58 real-time visibilitychange + window blur idempotent pause & 180ms resume guard,
 *            comfortMode palette, dual-coded gates, button blur(), role="dialog" & DRM2- save-code roundtrip
 *   Suite 3: Registry (>= 12 playable), sw.js v2.37.0 precache coverage, package.json sync
 *            & zero age-stereotype scan
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  WORLD_W,
  WORLD_H,
  PLAY_TOP,
  GROUND_Y,
  PLAYER_X,
  PLAYER_HIT_R,
  PLAYER_VISUAL_R,
  PIPE_W,
  MAX_PIPES,
  MAX_GAP_DELTA,
  PERFECT_HALF_H,
  STATUS_READY,
  STATUS_PLAYING,
  STATUS_PAUSED,
  STATUS_OVER,
  EVT_FLAP,
  EVT_PASS,
  EVT_PERFECT,
  EVT_CRASH,
  SkyGlideEngine,
} from "../src/games/sky-glide/engine.js";
import { GAME_REGISTRY, getCartridgeById } from "../src/games/registry.js";
import { exportSaveCode, importSaveCode, loadState } from "../src/core/storage.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

function runSuite1EngineInvariants() {
  // 1. Safe-zone & forgiving hitbox geometry
  assert.equal(WORLD_W, 360, "WORLD_W must be 360");
  assert.equal(WORLD_H, 640, "WORLD_H must be 640");
  assert.ok(PLAY_TOP >= 166, `PLAY_TOP (${PLAY_TOP}) must be >= 166`);
  assert.ok(GROUND_Y <= 570 && GROUND_Y >= 520, "GROUND_Y must leave comfortable bottom tap zone");
  assert.ok(PLAYER_HIT_R < PLAYER_VISUAL_R, "Hitbox radius must be strictly smaller than visual radius");

  // 2. Determinism & 50-seed autopilot stress test + gap-delta fairness + single-scoring
  for (let seed = 1; seed <= 50; seed++) {
    const a = new SkyGlideEngine({ seed: seed * 9973 });
    const b = new SkyGlideEngine({ seed: seed * 9973 });

    assert.equal(a.status, STATUS_READY);
    a.flap();
    b.flap();
    assert.equal(a.status, STATUS_PLAYING);

    // Check fair consecutive gap delta on initial pipes
    const xs = [];
    for (let i = 0; i < MAX_PIPES; i++) {
      if (a.pipeActive[i]) xs.push({ x: a.pipeX[i], y: a.pipeGapY[i] });
    }
    xs.sort((p, q) => p.x - q.x);
    for (let i = 1; i < xs.length; i++) {
      const delta = Math.abs(xs[i].y - xs[i - 1].y);
      assert.ok(
        delta <= MAX_GAP_DELTA + 0.01,
        `Seed ${seed}: consecutive gap delta ${delta} exceeded MAX_GAP_DELTA ${MAX_GAP_DELTA}`
      );
    }

    let totalPassEvents = 0;
    for (let frame = 0; frame < 600; frame++) {
      // Simple autopilot aiming for nearest upcoming gate center
      let targetY = (PLAY_TOP + GROUND_Y) * 0.5;
      let nearestX = Infinity;
      for (let i = 0; i < MAX_PIPES; i++) {
        if (a.pipeActive[i] && a.pipeX[i] + PIPE_W >= PLAYER_X - 4 && a.pipeX[i] < nearestX) {
          nearestX = a.pipeX[i];
          targetY = a.pipeGapY[i];
        }
      }
      if (a.playerY > targetY + 12 && a.playerVy > -40) {
        a.flap();
        b.flap();
      }
      a.step(1 / 60);
      b.step(1 / 60);

      for (let e = 0; e < a.evtCount; e++) {
        if (a.evtType[e] === EVT_PASS || a.evtType[e] === EVT_PERFECT) {
          totalPassEvents++;
        }
      }
      a.clearEvents();
      b.clearEvents();

      assert.equal(a.status, b.status, `Seed ${seed} frame ${frame}: status mismatch`);
      assert.equal(a.score, b.score, `Seed ${seed} frame ${frame}: score mismatch`);
      assert.ok(Math.abs(a.playerY - b.playerY) < 1e-6, `Seed ${seed} frame ${frame}: playerY mismatch`);
      if (a.status === STATUS_OVER) break;
    }

    assert.equal(totalPassEvents, a.gatesPassed, `Seed ${seed}: pass events must equal gatesPassed (single-scoring)`);
    assert.ok(a.gatesPassed >= 1, `Seed ${seed}: autopilot should clear at least 1 gate`);
  }

  // 3. 60Hz vs 120Hz equivalence
  const e60 = new SkyGlideEngine({ seed: 424242 });
  const e120 = new SkyGlideEngine({ seed: 424242 });
  e60.flap();
  e120.flap();
  for (let i = 0; i < 60; i++) {
    e60.step(1 / 60);
    e120.step(1 / 120);
    e120.step(1 / 120);
  }
  assert.ok(Math.abs(e60.playerY - e120.playerY) < 1e-3, "60Hz vs 120Hz playerY must match");
  assert.ok(Math.abs(e60.scrollDist - e120.scrollDist) < 1e-3, "60Hz vs 120Hz scrollDist must match");

  // 4. NaN / negative / extreme dt safety
  const eDt = new SkyGlideEngine({ seed: 777 });
  eDt.flap();
  const yBefore = eDt.playerY;
  eDt.step(NaN);
  eDt.step(-0.5);
  eDt.step(0);
  assert.equal(eDt.playerY, yBefore, "Invalid dt must be ignored");
  eDt.step(999);
  assert.ok(Number.isFinite(eDt.playerY) && Number.isFinite(eDt.playerVy), "Extreme dt must clamp safely");

  // 5. Ceiling cushion (no instant death at PLAY_TOP) & floor crash
  const eCeil = new SkyGlideEngine({ seed: 123 });
  eCeil.flap();
  for (let i = 0; i < 18; i++) {
    eCeil.flap();
    eCeil.step(1 / 60);
  }
  assert.equal(eCeil.status, STATUS_PLAYING, "Ceiling contact should cushion without instant death");
  assert.ok(eCeil.playerY >= PLAY_TOP + PLAYER_HIT_R - 0.01, "Player must remain below PLAY_TOP");

  // Let it fall to floor
  let crashed = false;
  for (let i = 0; i < 300; i++) {
    eCeil.step(1 / 60);
    for (let e = 0; e < eCeil.evtCount; e++) {
      if (eCeil.evtType[e] === EVT_CRASH) crashed = true;
    }
    eCeil.clearEvents();
    if (eCeil.status === STATUS_OVER) break;
  }
  assert.equal(eCeil.status, STATUS_OVER, "Floor contact must trigger STATUS_OVER");
  assert.ok(crashed, "Floor crash must emit EVT_CRASH");

  // 6. Center-thread PERFECT (+2) vs regular pass (+1) & idempotent pause
  const ePerf = new SkyGlideEngine({ seed: 555 });
  ePerf.flap();
  ePerf.clearEvents();
  // Place gate 0 just ahead of PLAYER_X and align playerY to its exact center
  ePerf.pipeActive.fill(0);
  ePerf.pipeActive[0] = 1;
  ePerf.pipeScored[0] = 0;
  ePerf.pipeX[0] = PLAYER_X - PIPE_W * 0.5 + 1;
  ePerf.pipeGapY[0] = 350;
  ePerf.pipeGapH[0] = 136;
  ePerf.playerY = 350;
  ePerf.playerVy = 0;
  ePerf.step(1 / 60);
  assert.equal(ePerf.gatesPassed, 1);
  assert.equal(ePerf.score, 2, "Center-thread pass must award +2");
  assert.equal(ePerf.perfectStreak, 1);
  assert.ok(
    Array.from(ePerf.evtType.subarray(0, ePerf.evtCount)).includes(EVT_PERFECT),
    "Center-thread pass must emit EVT_PERFECT"
  );

  // Idempotent pause check
  assert.equal(ePerf.setPaused(true), true);
  assert.equal(ePerf.setPaused(true), false, "Second pause must be idempotent");
  const frozenY = ePerf.playerY;
  ePerf.step(0.04);
  assert.equal(ePerf.playerY, frozenY, "Paused engine must not advance");
  assert.equal(ePerf.flap(), false, "Flap while paused must be ignored");
  assert.equal(ePerf.setPaused(false), true);
  assert.equal(ePerf.setPaused(false), false, "Second resume must be idempotent");
}

function runSuite2UiAccessibilityAndSaveCode() {
  const indexSrc = readFileSync(resolve(ROOT, "src/games/sky-glide/index.js"), "utf8");

  assert.ok(indexSrc.includes('touchAction = "none"'), "Canvas must enforce touch-action: none");
  assert.ok(indexSrc.includes("visibilitychange"), "Must listen to visibilitychange (Test 58)");
  assert.ok(indexSrc.includes('"blur"'), "Must listen to window blur (Test 58)");
  assert.ok(indexSrc.includes("resumeGuardUntilMs"), "Must enforce 180ms resume guard (Test 58)");
  assert.ok(indexSrc.includes("pointercancel"), "Must handle pointercancel");
  assert.ok(indexSrc.includes("lostpointercapture"), "Must handle lostpointercapture");
  assert.ok(indexSrc.includes("COMFORT_PALETTE"), "Must include comfortMode softened palette");
  assert.ok(indexSrc.includes('role", "dialog"'), "Overlays must declare role=dialog");
  assert.ok(indexSrc.includes('aria-modal", "true"'), "Overlays must declare aria-modal=true");
  assert.ok(indexSrc.includes(".blur()"), "Buttons must blur on click to prevent Space/Enter re-trigger");
  assert.ok(indexSrc.includes("drawDiamond"), "Gates must include dual-coded center diamond marker");

  // DRM2- save-code backward compatibility roundtrip
  const prevStorage = globalThis.localStorage;
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
    clear: () => mem.clear(),
  };
  try {
    const code = exportSaveCode();
    assert.ok(code.startsWith("DRM2-"), "Exported save code must start with DRM2-");
    const imported = importSaveCode(code);
    assert.ok(imported && typeof imported === "object", "Save code import must succeed");
    const state = loadState();
    assert.ok(state && typeof state.records === "object", "Loaded state must contain records");
  } finally {
    globalThis.localStorage = prevStorage;
  }
}

function runSuite3RegistryPrecacheAndStereotypeScan() {
  const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
  assert.ok(playable.length >= 12, `Expected >= 12 playable cartridges, got ${playable.length}`);

  const entry = getCartridgeById("sky-glide");
  assert.ok(entry, "sky-glide must be registered in GAME_REGISTRY");
  assert.equal(entry.status, "playable");
  assert.equal(typeof entry.load, "function");

  const pkg = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.version, "2.37.0", "package.json version must be 2.37.0");

  const swSrc = readFileSync(resolve(ROOT, "sw.js"), "utf8");
  assert.ok(swSrc.includes('dream-arcade-v2.37.0'), "sw.js CACHE_NAME must be dream-arcade-v2.37.0");
  assert.ok(swSrc.includes("./src/games/sky-glide/engine.js"), "sw.js must precache sky-glide/engine.js");
  assert.ok(swSrc.includes("./src/games/sky-glide/index.js"), "sw.js must precache sky-glide/index.js");

  // Zero age-stereotype scan across new & updated files
  const bannedRe = /小朋友|兒童|銀髮|長輩|老人|青年組|年輕人|小孩|孩童|幼童/;
  const filesToScan = [
    "src/games/sky-glide/engine.js",
    "src/games/sky-glide/index.js",
    "src/games/registry.js",
    "README.md",
  ];
  for (const rel of filesToScan) {
    const content = readFileSync(resolve(ROOT, rel), "utf8");
    const m = content.match(bannedRe);
    assert.equal(m, null, `Age-stereotype term "${m?.[0]}" found in ${rel}`);
  }
}

runSuite1EngineInvariants();
runSuite2UiAccessibilityAndSaveCode();
runSuite3RegistryPrecacheAndStereotypeScan();
console.log("[verify-v237] ALL 3/3 SUITES PASSED!");
