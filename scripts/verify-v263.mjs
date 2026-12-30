/**
 * Dream 2.0 v2.63.0 — Focused Automated Verification Suite
 * Validates Cartridge #38 (NEON CHOP), Track 2 AudioEngine/FeelKit P0/P1 repairs,
 * whole-hub static regression guards, sw.js bidirectional precache, DRM2 save round-trip,
 * and zero age-stereotype policy.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { GAME_REGISTRY } from "../src/games/registry.js";
import { AudioEngine } from "../src/core/audio-engine.js";
import { FeelKit } from "../src/core/feel-kit.js";
import {
  WORLD_W,
  WORLD_H,
  SAFE_TOP_Y,
  SIDE_NONE,
  SIDE_LEFT,
  SIDE_RIGHT,
  EVT_CHOP,
  EVT_FEVER,
  EVT_CRASH,
  EVT_TIMEOUT,
  PACE_MODES,
  NeonChopEngine,
} from "../src/games/neon-chop/engine.js";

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

console.log("[verify-v263] Running Dream 2.0 v2.63.0 verification suite...");

// 1. Version, registry count & sw.js bidirectional precache parity
test("1. package.json, sw.js, and registry.js align at v2.63.0 (38 playable + 1 legacy)", () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  assert.equal(pkg.version, "2.63.0");

  const sw = fs.readFileSync("sw.js", "utf8");
  assert.ok(sw.includes('const CACHE_NAME = "dream-arcade-v2.63.0";'));

  const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
  const legacy = GAME_REGISTRY.filter((g) => g.status === "legacy");
  assert.equal(playable.length, 38, `Expected 38 playable cartridges, got ${playable.length}`);
  assert.equal(legacy.length, 1, `Expected 1 legacy cartridge, got ${legacy.length}`);
  assert.ok(playable.some((g) => g.id === "neon-chop"));

  // Bidirectional sw.js precache check for all src/games/<id>/*.js
  for (const g of playable) {
    const dir = path.join("src/games", g.id);
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith(".js")) continue;
      const rel = `./src/games/${g.id}/${file}`;
      assert.ok(sw.includes(`"${rel}"`), `Missing precache entry in sw.js: ${rel}`);
    }
  }
});

// 2. NeonChopEngine 5,000-chop solvability stress test across all 3 pace modes
test("2. NeonChopEngine 5,000-chop solvability & zero-NaN stress test (relaxed/standard/challenge)", () => {
  assert.equal(WORLD_W, 360);
  assert.equal(WORLD_H, 640);
  assert.ok(SAFE_TOP_Y >= 166);

  for (const modeId of Object.keys(PACE_MODES)) {
    const eng = new NeonChopEngine(modeId);
    assert.equal(eng.state, "ready");
    assert.equal(eng.getSegment(0), SIDE_NONE);
    assert.equal(eng.getSegment(1), SIDE_NONE);
    assert.equal(eng.getSegment(2), SIDE_NONE);

    for (let i = 0; i < 5000; i++) {
      const s0 = eng.getSegment(0);
      const s1 = eng.getSegment(1);
      // Solvability invariant: never opposite branches on adjacent segments
      assert.ok(
        !(s0 === SIDE_LEFT && s1 === SIDE_RIGHT) && !(s0 === SIDE_RIGHT && s1 === SIDE_LEFT),
        `Unsolvable opposite branches at chop ${i} in ${modeId}`
      );
      // Pick guaranteed safe side (avoid both current s0 and incoming s1)
      let safeSide = SIDE_LEFT;
      if (s0 === SIDE_LEFT || s1 === SIDE_LEFT) safeSide = SIDE_RIGHT;
      const ok = eng.chop(safeSide);
      assert.equal(ok, true, `Oracle bot died unexpectedly at chop ${i} in ${modeId}`);
      eng.step(0.016);
      eng.consumeEvents();
    }
    assert.equal(eng.chops, 5000);
    assert.ok(Number.isFinite(eng.score) && eng.score > 50000);
    assert.equal(eng.state, "playing");
  }
});

// 3. NeonChopEngine branch collision, timeout, Fever, and Test 58 real-time auto-pause
test("3. NeonChopEngine branch crash, timeout, Fever x1.5, and Test 58 auto-pause", () => {
  // Fever trigger at 20 rapid chops
  const eng = new NeonChopEngine("standard");
  let sawFever = false;
  let sawChop = false;
  for (let i = 0; i < 25; i++) {
    const s0 = eng.getSegment(0);
    const s1 = eng.getSegment(1);
    const safeSide = s0 === SIDE_LEFT || s1 === SIDE_LEFT ? SIDE_RIGHT : SIDE_LEFT;
    eng.chop(safeSide);
    const c = eng.consumeEvents();
    for (let k = 0; k < c; k++) {
      if (eng.evtType[k] === EVT_CHOP) sawChop = true;
      if (eng.evtType[k] === EVT_FEVER) sawFever = true;
    }
    eng.step(0.05);
  }
  assert.ok(sawChop && sawFever && eng.fever, "Expected EVT_CHOP and EVT_FEVER after 20+ rapid chops");

  // Test 58: pause freezes energy drain
  eng.pause();
  assert.equal(eng.paused, true);
  const energyBefore = eng.energy;
  for (let i = 0; i < 200; i++) eng.step(0.05);
  assert.equal(eng.energy, energyBefore, "Energy must not drain while paused");
  assert.equal(eng.state, "playing");

  // Resume drains energy to timeout
  eng.resume();
  let sawTimeout = false;
  for (let i = 0; i < 400 && eng.state === "playing"; i++) {
    eng.step(0.05);
    const c = eng.consumeEvents();
    for (let k = 0; k < c; k++) {
      if (eng.evtType[k] === EVT_TIMEOUT) sawTimeout = true;
    }
  }
  assert.equal(eng.state, "gameover");
  assert.equal(eng.deathReason, "timeout");
  assert.ok(sawTimeout);

  // Branch collision check
  const eng2 = new NeonChopEngine("challenge");
  eng2.ring[eng2.head] = SIDE_RIGHT;
  const survived = eng2.chop(SIDE_RIGHT);
  assert.equal(survived, false);
  assert.equal(eng2.state, "gameover");
  assert.equal(eng2.deathReason, "branch");
  const c2 = eng2.consumeEvents();
  assert.equal(eng2.evtType[c2 - 1], EVT_CRASH);
});

// 4. Track 2 Core Repairs: AudioEngine.playUiClick Hz normalization & FeelKit defensive arg guard
test("4. AudioEngine.playUiClick normalizes ratio pitches to audible Hz & FeelKit guards legacy arg order", () => {
  const audio = new AudioEngine();
  const recordedFreqs = [];
  audio.ctx = {
    state: "running",
    currentTime: 1.0,
    createOscillator() {
      return {
        type: "",
        frequency: {
          setValueAtTime(f) { recordedFreqs.push(f); },
          exponentialRampToValueAtTime() {},
        },
        connect() {},
        start() {},
        stop() {},
        disconnect() {},
      };
    },
    createGain() {
      return {
        gain: {
          setValueAtTime() {},
          linearRampToValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {},
        disconnect() {},
      };
    },
  };
  audio.compressor = {};

  audio.playUiClick(0.9);
  audio.playUiClick(0.75);
  audio.playUiClick(680);
  assert.ok(recordedFreqs[0] >= 500 && recordedFreqs[0] <= 700, `Expected normalized ~612 Hz, got ${recordedFreqs[0]}`);
  assert.ok(recordedFreqs[1] >= 450 && recordedFreqs[1] <= 600, `Expected normalized ~510 Hz, got ${recordedFreqs[1]}`);
  assert.equal(recordedFreqs[2], 680);

  // FeelKit defensive guard
  const feel = new FeelKit();
  feel.spawnBurst(100, 100, "#00f5d4", 6, false);
  const activeParticles = feel.particles.filter((p) => p.active).length;
  assert.equal(activeParticles, 6, "Defensive FeelKit.spawnBurst should activate 6 particles");

  feel.spawnRing(100, 100, "#fbbf24", 48);
  const activeRings = feel.rings.filter((r) => r.active).length;
  assert.equal(activeRings, 1, "Defensive FeelKit.spawnRing should activate 1 ring");
});

// 5. Whole-Hub Static Regression Scan (FeelKit arg order, playUiClick < 50Hz, A11y, zero age stereotypes)
test("5. Whole-hub static scan: zero reversed FeelKit args, zero sub-50Hz playUiClick, zero age stereotypes", () => {
  const gamesDir = "src/games";
  for (const dir of fs.readdirSync(gamesDir)) {
    const full = path.join(gamesDir, dir);
    if (!fs.statSync(full).isDirectory()) continue;
    for (const f of fs.readdirSync(full)) {
      if (!f.endsWith(".js")) continue;
      const p = path.join(full, f);
      const src = fs.readFileSync(p, "utf8");
      const lines = src.split("\n");
      lines.forEach((line, idx) => {
        assert.ok(
          !/spawnBurst\s*\([^,)]*,\s*[^,)]*,\s*['"`#]/.test(line),
          `Reversed spawnBurst in ${p}:${idx + 1}: ${line.trim()}`
        );
        assert.ok(
          !/spawnRing\s*\([^,)]*,\s*[^,)]*,\s*['"`#]/.test(line),
          `Reversed spawnRing in ${p}:${idx + 1}: ${line.trim()}`
        );
        const m = line.match(/playUiClick\s*(?:\?\.)?\(\s*([0-9]+(?:\.[0-9]+)?)\s*\)/);
        if (m) {
          assert.ok(Number(m[1]) >= 50, `Sub-audible playUiClick(${m[1]}) in ${p}:${idx + 1}`);
        }
      });
    }
  }

  // Cartridge #38 neon-chop UI/A11y contract check
  const chopUi = fs.readFileSync("src/games/neon-chop/index.js", "utf8");
  assert.ok(chopUi.includes("visibilitychange"), "neon-chop must auto-pause on visibilitychange");
  assert.ok(chopUi.includes("blur"), "neon-chop must auto-pause on window blur");
  assert.ok(chopUi.includes("comfortMode"), "neon-chop must support comfortMode");
  assert.ok(chopUi.includes("min-height:44px"), "neon-chop controls must meet WCAG 44px target size");
  assert.ok(chopUi.includes("destroy()"), "neon-chop must return { destroy() }");

  // Zero age-stereotype check on new files + registry
  const banned = /小朋友|兒童|銀髮族|銀髮|長輩|老年人|青年組|年輕人|toddlers?|kids?|seniors?|elderly/i;
  for (const p of [
    "src/games/neon-chop/engine.js",
    "src/games/neon-chop/index.js",
    "src/games/registry.js",
  ]) {
    const content = fs.readFileSync(p, "utf8");
    const match = content.match(banned);
    assert.equal(match, null, `Age-stereotype wording "${match?.[0]}" found in ${p}`);
  }
});

console.log(`[verify-v263] Passed: ${passed}, Failed: ${failed}`);
if (failed > 0) process.exit(1);
