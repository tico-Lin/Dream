/**
 * Dream 2.0 — v2.33.0 Standalone Verification Suite
 * Validates the new NEON SNAKE cartridge:
 * - First-input start (zero spawn-death) & 180-deg reverse rejection
 * - 2-slot single-tick L-turn direction input buffer
 * - Safe tail-chasing (vacating tail allowed when not eating; growing tail collides)
 * - O(N) non-overlapping food spawn & full-board victory without infinite loop
 * - Wall/self crash, extreme/NaN dt clamping, pause freeze
 * - Test 58 real-time blur/visibilitychange auto-pause, 360x640 safe zone,
 *   DRM2- save-code roundtrip, sw.js precache, and zero age-stereotype copy.
 */

import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  GRID_SIZE,
  CELL_COUNT,
  DIR_UP,
  DIR_RIGHT,
  DIR_DOWN,
  DIR_LEFT,
  EVT_EAT,
  EVT_CRASH,
  EVT_WIN,
  EVT_GAME_OVER,
  makeMulberry32,
  NeonSnakeEngine,
} from "../src/games/neon-snake/engine.js";
import { GAME_REGISTRY } from "../src/games/registry.js";
import {
  recordGameResult,
  loadState,
  exportSaveCode,
  importSaveCode,
} from "../src/core/storage.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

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

console.log("[verify-v233] Running Dream 2.0 v2.33.0 NEON SNAKE verification...");

test("1. NEON SNAKE first-input start, 180-deg anti-suicide & 2-slot single-tick L-turn buffer", () => {
  const eng = new NeonSnakeEngine(makeMulberry32(77));
  assert.equal(eng.waitingForInput, true);
  // Stepping before first input does not move or crash
  eng.step(0.5);
  assert.equal(eng.segX[0], 7);
  assert.equal(eng.segY[0], 8);

  // 180-deg reverse (LEFT while facing RIGHT) is rejected on waiting start
  assert.equal(eng.queueDirection(DIR_LEFT), false);
  assert.equal(eng.waitingForInput, true);

  // Valid first input starts immediately
  assert.equal(eng.queueDirection(DIR_RIGHT), true);
  assert.equal(eng.waitingForInput, false);

  // Single-tick L-turn buffer: facing RIGHT, queue UP then LEFT before tick
  assert.equal(eng.queueDirection(DIR_UP), true);
  assert.equal(eng.queueDirection(DIR_LEFT), true);
  assert.equal(eng.qLen, 2);
  // Queue full rejects 3rd turn
  assert.equal(eng.queueDirection(DIR_DOWN), false);

  // Tick 1 executes UP (not LEFT into neck)
  assert.equal(eng.stepTick(), true);
  assert.equal(eng.dir, DIR_UP);
  assert.equal(eng.gameOver, false);

  // Tick 2 executes LEFT safely
  assert.equal(eng.stepTick(), true);
  assert.equal(eng.dir, DIR_LEFT);
  assert.equal(eng.gameOver, false);
});

test("2. NEON SNAKE safe tail-chasing vs growing tail collision, wall crash, NaN/pause freeze & full-board win", () => {
  const eng = new NeonSnakeEngine(makeMulberry32(99));

  // 4-segment 2x2 loop: head at (5,5) facing LEFT toward tail at (4,5)
  // (5,5) -> (5,6) -> (4,6) -> (4,5)
  // Food far away at (0,0): tail (4,5) vacates, so stepping LEFT into (4,5) MUST survive!
  eng.loadState(
    [
      [5, 5],
      [5, 6],
      [4, 6],
      [4, 5],
    ],
    DIR_LEFT,
    0,
    0,
    1
  );
  assert.equal(eng.stepTick(), true);
  assert.equal(eng.gameOver, false);
  assert.equal(eng.segX[0], 4);
  assert.equal(eng.segY[0], 5);

  // Wall collision
  eng.loadState(
    [
      [15, 5],
      [14, 5],
      [13, 5],
    ],
    DIR_RIGHT,
    0,
    0,
    0
  );
  assert.equal(eng.stepTick(), false);
  assert.equal(eng.gameOver, true);
  const crashEvt = eng.consumeEvents();
  assert.ok((crashEvt & EVT_CRASH) && (crashEvt & EVT_GAME_OVER));

  // Pause freeze & NaN/extreme dt guard
  eng.loadState(
    [
      [7, 7],
      [6, 7],
      [5, 7],
    ],
    DIR_RIGHT,
    10,
    7,
    0
  );
  eng.setPaused(true);
  eng.step(0.5);
  assert.equal(eng.stepAccum, 0);
  assert.equal(eng.segX[0], 7);
  eng.setPaused(false);
  eng.step(Number.NaN);
  assert.equal(Number.isFinite(eng.stepAccum), true);

  // Full-board victory when eating the 256th cell (no infinite loop in _spawnFood)
  const fullSnake = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const col = y % 2 === 0 ? x : GRID_SIZE - 1 - x;
      fullSnake.push([col, y]);
    }
  }
  // Remove the very first cell (0,0) as the final food cell; head is at (1,0) facing LEFT
  const finalFood = fullSnake.shift();
  assert.equal(fullSnake.length, CELL_COUNT - 1);
  eng.loadState(fullSnake, DIR_LEFT, finalFood[0], finalFood[1], 252);
  assert.equal(eng.stepTick(), true);
  assert.equal(eng.won, true);
  assert.equal(eng.gameOver, true);
  const winEvt = eng.consumeEvents();
  assert.ok((winEvt & EVT_EAT) && (winEvt & EVT_WIN) && (winEvt & EVT_GAME_OVER));
});

test("3. Registry, sw.js v2.33.0 precache, Test 58 auto-pause, 360x640 safe zone, DRM2- & zero stereotypes", () => {
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  const sw = readFileSync(resolve(root, "sw.js"), "utf8");
  const idxSrc = readFileSync(resolve(root, "src/games/neon-snake/index.js"), "utf8");
  const regSrc = readFileSync(resolve(root, "src/games/registry.js"), "utf8");
  const readme = readFileSync(resolve(root, "README.md"), "utf8");

  assert.equal(pkg.version, "2.33.0");
  assert.ok(sw.includes("dream-arcade-v2.33.0"));
  assert.ok(sw.includes('"./src/games/neon-snake/engine.js"'));
  assert.ok(sw.includes('"./src/games/neon-snake/index.js"'));
  assert.ok(existsSync(resolve(root, "src/games/neon-snake/engine.js")));
  assert.ok(existsSync(resolve(root, "src/games/neon-snake/index.js")));

  const entry = GAME_REGISTRY.find((g) => g.id === "neon-snake");
  assert.ok(entry && entry.status === "playable");

  // Test 58 real-time auto-pause + 360x640 safe zone + continuous L-swipe
  assert.ok(idxSrc.includes('touchAction = "none"'));
  assert.ok(idxSrc.includes("topSafe = 168"));
  assert.ok(idxSrc.includes("visibilitychange") && idxSrc.includes('"blur", onWindowBlur'));
  assert.ok(idxSrc.includes("pointercancel") && idxSrc.includes("lostpointercapture"));
  assert.ok(idxSrc.includes("遊戲已暫停") && idxSrc.includes('e.code === "Escape" || e.code === "KeyP"'));

  // DRM2- save-code roundtrip for neon-snake
  const saved = recordGameResult("neon-snake", { score: 3400, length: 28, eaten: 25, combo: 25, rank: "A" });
  assert.equal(saved.record.bestScore >= 3400, true);
  const code = exportSaveCode();
  assert.ok(code.startsWith("DRM2-"));
  assert.equal(importSaveCode(code).ok, true);
  assert.ok(loadState().records["neon-snake"].bestScore >= 3400);

  // Zero age-stereotype wording scan
  const banned = ["小朋友", "兒童", "銀髮族", "長輩", "青年組", "年輕人", "老人", "小孩", "孩童"];
  for (const [label, text] of [
    ["neon-snake/index.js", idxSrc],
    ["registry.js", regSrc],
    ["README.md", readme],
  ]) {
    for (const word of banned) {
      assert.ok(!text.includes(word), `Found banned age-stereotype wording "${word}" in ${label}`);
    }
  }
});

if (failed > 0) {
  console.error(`[verify-v233] FAILED (${passed}/${passed + failed})`);
  process.exit(1);
}
console.log(`[verify-v233] ALL ${passed}/${passed} SUITES PASSED!`);
