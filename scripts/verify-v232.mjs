/**
 * Dream 2.0 — v2.32.0 Standalone Verification Suite
 * Validates the new GRID 2048 cartridge (deterministic rules, zero-GC slide animation pool,
 * 2048 win + endless continuation, full-board deadlock vs playable detection,
 * DRM2- save-code compatibility, sw.js precache completeness, Test 59 zero-pressure blur
 * boundary, 360x640 safe zone, and zero age-stereotype copy).
 */

import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  CELL_COUNT,
  DIR_UP,
  DIR_RIGHT,
  DIR_DOWN,
  DIR_LEFT,
  EVT_MOVE,
  EVT_MERGE,
  EVT_SPAWN,
  EVT_WIN,
  EVT_GAME_OVER,
  EVT_INVALID,
  SLIDE_SEC,
  makeMulberry32,
  Grid2048Engine,
} from "../src/games/grid-2048/engine.js";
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

console.log("[verify-v232] Running Dream 2.0 v2.32.0 GRID 2048 verification...");

test("1. GRID 2048 strict single-merge rules, invalid move guard, 4-way symmetry & slide pool", () => {
  const eng = new Grid2048Engine(makeMulberry32(101));

  // [2, 2, 4, 0] left -> [4, 4, 0, 0] (+4), NOT [8, 0, 0, 0]
  eng.loadBoard([
    2, 2, 4, 0,
    0, 0, 0, 0,
    0, 0, 0, 0,
    0, 0, 0, 0,
  ]);
  const moved1 = eng.move(DIR_LEFT);
  assert.equal(moved1, true);
  assert.equal(eng.getTileValue(0), 4);
  assert.equal(eng.getTileValue(1), 4);
  assert.equal(eng.score, 4);
  assert.equal(eng.moves, 1);
  assert.ok(eng.slideTimer === SLIDE_SEC && eng.animCount === 3);
  const evt1 = eng.consumeEvents();
  assert.ok((evt1 & EVT_MOVE) && (evt1 & EVT_MERGE) && (evt1 & EVT_SPAWN));

  // [2, 2, 2, 2] left -> [4, 4, 0, 0] (+8)
  eng.loadBoard([
    2, 2, 2, 2,
    0, 0, 0, 0,
    0, 0, 0, 0,
    0, 0, 0, 0,
  ]);
  assert.equal(eng.move(DIR_LEFT), true);
  assert.equal(eng.getTileValue(0), 4);
  assert.equal(eng.getTileValue(1), 4);
  assert.equal(eng.score, 8);
  assert.equal(eng.lastMergeCount, 2);

  // Invalid direction: no spawn, no move increment, board unchanged
  eng.loadBoard([
    2, 4, 0, 0,
    8, 0, 0, 0,
    0, 0, 0, 0,
    0, 0, 0, 0,
  ]);
  const snap = Array.from(eng.grid);
  assert.equal(eng.move(DIR_LEFT), false);
  assert.deepEqual(Array.from(eng.grid), snap);
  assert.equal(eng.moves, 0);
  assert.ok((eng.consumeEvents() & EVT_INVALID) !== 0);

  // 4-way symmetry: UP, RIGHT, DOWN merge checks
  eng.loadBoard([
    0, 0, 0, 8,
    0, 0, 0, 8,
    0, 0, 0, 0,
    0, 0, 0, 0,
  ]);
  assert.equal(eng.move(DIR_UP), true);
  assert.equal(eng.getTileValue(3), 16);
  assert.equal(eng.score, 16);

  eng.loadBoard([
    0, 0, 0, 0,
    0, 0, 0, 0,
    0, 0, 16, 16,
    0, 0, 0, 0,
  ]);
  assert.equal(eng.move(DIR_RIGHT), true);
  assert.equal(eng.getTileValue(11), 32);
  assert.equal(eng.score, 32);

  eng.loadBoard([
    0, 0, 0, 0,
    0, 0, 0, 0,
    32, 0, 0, 0,
    32, 0, 0, 0,
  ]);
  assert.equal(eng.move(DIR_DOWN), true);
  assert.equal(eng.getTileValue(12), 64);
  assert.equal(eng.score, 64);
});

test("2. GRID 2048 win milestone + endless 4096 continuation + full-board deadlock detection", () => {
  const eng = new Grid2048Engine(makeMulberry32(202));

  // Merge 1024 + 1024 -> 2048 triggers EVT_WIN once
  eng.loadBoard([
    1024, 1024, 0, 0,
    0, 0, 0, 0,
    0, 0, 0, 0,
    0, 0, 0, 0,
  ]);
  assert.equal(eng.move(DIR_LEFT), true);
  assert.equal(eng.won, true);
  assert.equal(eng.getMaxTile(), 2048);
  assert.ok((eng.consumeEvents() & EVT_WIN) !== 0);
  // Locked until player chooses continueEndless or finishRun
  assert.equal(eng.move(DIR_RIGHT), false);

  // Continue endless -> can merge 2048 + 2048 -> 4096 without re-triggering EVT_WIN
  assert.equal(eng.continueEndless(), true);
  eng.loadBoard([
    2048, 2048, 0, 0,
    0, 0, 0, 0,
    0, 0, 0, 0,
    0, 0, 0, 0,
  ]);
  eng.won = true;
  eng.continueAfterWin = true;
  assert.equal(eng.move(DIR_LEFT), true);
  assert.equal(eng.getMaxTile(), 4096);
  assert.equal((eng.consumeEvents() & EVT_WIN), 0);

  // Full board WITH adjacent matching tiles -> NOT gameOver
  eng.loadBoard([
    2, 4, 8, 16,
    32, 64, 128, 256,
    512, 1024, 2, 4,
    8, 16, 32, 32,
  ]);
  assert.equal(eng.hasMoves(), true);
  assert.equal(eng.gameOver, false);

  // Deadlocked full board (zero adjacent matches) -> gameOver === true
  eng.loadBoard([
    2, 4, 8, 16,
    16, 8, 4, 2,
    2, 4, 8, 16,
    16, 8, 4, 2,
  ]);
  assert.equal(eng.hasMoves(), false);
  assert.equal(eng.gameOver, true);

  // step() decays timers cleanly without NaN
  eng.step(0.016);
  assert.equal(Number.isFinite(eng.slideTimer), true);
});

test("3. Registry, sw.js v2.32.0 precache, DRM2- roundtrip, Test 59 safe-zone & zero-stereotype audit", () => {
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  const sw = readFileSync(resolve(root, "sw.js"), "utf8");
  const idxSrc = readFileSync(resolve(root, "src/games/grid-2048/index.js"), "utf8");
  const regSrc = readFileSync(resolve(root, "src/games/registry.js"), "utf8");
  const readme = readFileSync(resolve(root, "README.md"), "utf8");

  assert.equal(pkg.version, "2.32.0");
  assert.ok(sw.includes("dream-arcade-v2.32.0"));
  assert.ok(sw.includes('"./src/games/grid-2048/engine.js"'));
  assert.ok(sw.includes('"./src/games/grid-2048/index.js"'));
  assert.ok(existsSync(resolve(root, "src/games/grid-2048/engine.js")));
  assert.ok(existsSync(resolve(root, "src/games/grid-2048/index.js")));

  const entry = GAME_REGISTRY.find((g) => g.id === "grid-2048");
  assert.ok(entry && entry.status === "playable");

  // Test 59 zero-pressure boundary + mobile 360x640 safe zone + swipe guard
  assert.ok(idxSrc.includes('touchAction = "none"'), "canvas must lock touchAction=none");
  assert.ok(idxSrc.includes("SWIPE_THRESHOLD_PX = 24"), "swipe threshold should be 24px");
  assert.ok(idxSrc.includes("topSafe = 168"), "board must clear #stageQuickControls (y<=162)");
  assert.ok(idxSrc.includes("pointercancel") && idxSrc.includes("lostpointercapture"));
  assert.ok(!idxSrc.includes("遊戲已暫停"), "zero-pressure 2048 must not show intrusive real-time pause modal");

  // DRM2- save code compatibility for grid-2048
  const saved = recordGameResult("grid-2048", { score: 4200, maxTile: 512, moves: 180, combo: 4, rank: "A" });
  assert.equal(saved.record.bestScore >= 4200, true);
  const code = exportSaveCode();
  assert.ok(code.startsWith("DRM2-"));
  assert.equal(importSaveCode(code).ok, true);
  assert.ok(loadState().records["grid-2048"].bestScore >= 4200);

  // Zero age-stereotype wording scan across new & updated files
  const banned = ["小朋友", "兒童", "銀髮族", "長輩", "青年組", "年輕人", "老人", "小孩", "孩童"];
  for (const [label, text] of [
    ["grid-2048/index.js", idxSrc],
    ["registry.js", regSrc],
    ["README.md", readme],
  ]) {
    for (const word of banned) {
      assert.ok(!text.includes(word), `Found banned age-stereotype wording "${word}" in ${label}`);
    }
  }
});

if (failed > 0) {
  console.error(`[verify-v232] FAILED (${passed}/${passed + failed})`);
  process.exit(1);
}
console.log(`[verify-v232] ALL ${passed}/${passed} SUITES PASSED!`);
