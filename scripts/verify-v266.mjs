/**
 * Dream 2.0 v2.66.0 — Focused Automated Verification Suite
 * Validates Cartridge #41 (PRISM SUDOKU), 41 playable + 1 legacy registry,
 * sw.js bidirectional precache, 100% unique-solution puzzle generation across 3 modes,
 * conflict detection, unit-clear & stage-clear scoring, Test 59 turn-based compliance,
 * dual-coded accessibility, comfortMode, and zero age stereotypes.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { GAME_REGISTRY } from "../src/games/registry.js";
import {
  WORLD_W,
  WORLD_H,
  SAFE_TOP_Y,
  EVT_PLACE,
  EVT_CONFLICT,
  EVT_UNIT_CLEAR,
  EVT_STAGE_CLEAR,
  EVT_UNDO,
  SUDOKU_MODES,
  countSolutions,
  PrismSudokuEngine,
} from "../src/games/prism-sudoku/engine.js";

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

console.log("[verify-v266] Running Dream 2.0 v2.66.0 verification suite...");

// 1. Version, registry count (41 playable + 1 legacy) & sw.js bidirectional precache
test("1. package.json, sw.js, and registry.js align at v2.66.0 (41 playable + 1 legacy)", () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  assert.equal(pkg.version, "2.66.0");

  const sw = fs.readFileSync("sw.js", "utf8");
  assert.ok(sw.includes('const CACHE_NAME = "dream-arcade-v2.66.0";'));

  const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
  const legacy = GAME_REGISTRY.filter((g) => g.status === "legacy");
  assert.equal(playable.length, 41, `Expected 41 playable cartridges, got ${playable.length}`);
  assert.equal(legacy.length, 1, `Expected 1 legacy cartridge, got ${legacy.length}`);
  assert.ok(playable.some((g) => g.id === "prism-sudoku"));

  for (const g of playable) {
    const dir = path.join("src/games", g.id);
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith(".js")) continue;
      const rel = `./src/games/${g.id}/${file}`;
      assert.ok(sw.includes(`"${rel}"`), `Missing precache entry in sw.js: ${rel}`);
    }
  }
});

// 2. Deterministic 100% unique-solution generation across 30 stages (10 per mode)
test("2. PrismSudokuEngine generates 100% unique-solution boards across relaxed/standard/challenge", () => {
  assert.equal(WORLD_W, 360);
  assert.equal(WORLD_H, 640);
  assert.ok(SAFE_TOP_Y >= 166);

  for (const modeId of Object.keys(SUDOKU_MODES)) {
    const cfg = SUDOKU_MODES[modeId];
    const eng = new PrismSudokuEngine(modeId, 26601);
    for (let stage = 1; stage <= 10; stage++) {
      eng.loadStage(stage);
      assert.equal(eng.size, cfg.size);
      assert.equal(eng.isSolved(), false, `Stage ${stage} in ${modeId} started already solved`);
      assert.ok(eng.getEmptyCount() >= 4, `Stage ${stage} in ${modeId} too few empty cells`);
      const solCount = countSolutions(eng.board, eng.size, eng.boxR, eng.boxC, 2);
      assert.equal(solCount, 1, `Stage ${stage} in ${modeId} does not have a unique solution (${solCount})`);
    }
  }
});

// 3. Conflict detection, undo round-trip, unit clear & full stage clear scoring
test("3. PrismSudokuEngine conflict detection, undo round-trip, unit-clear & stage-clear scoring", () => {
  const eng = new PrismSudokuEngine("relaxed", 26601);
  const total = eng.size * eng.size;

  // Find an empty cell and inject a deliberate row conflict
  let emptyIdx = -1;
  for (let i = 0; i < total; i++) {
    if (eng.board[i] === 0) {
      emptyIdx = i;
      break;
    }
  }
  assert.ok(emptyIdx >= 0);
  const row = (emptyIdx / eng.size) | 0;
  let existingDigit = 0;
  for (let c = 0; c < eng.size; c++) {
    const v = eng.board[row * eng.size + c];
    if (v > 0) {
      existingDigit = v;
      break;
    }
  }
  if (existingDigit > 0) {
    eng.selectCell(emptyIdx);
    eng.consumeEvents();
    assert.equal(eng.inputDigit(existingDigit), true);
    assert.equal(eng.conflict[emptyIdx], 1);
    const n1 = eng.consumeEvents();
    assert.ok(Array.from(eng.evtType.slice(0, n1)).includes(EVT_CONFLICT));

    // Undo restores clean state
    assert.equal(eng.undo(), true);
    assert.equal(eng.board[emptyIdx], 0);
    assert.equal(eng.conflict[emptyIdx], 0);
    const n2 = eng.consumeEvents();
    assert.ok(Array.from(eng.evtType.slice(0, n2)).includes(EVT_UNDO));
  }

  // Solve entire board using eng.solution and verify EVT_PLACE, EVT_UNIT_CLEAR, EVT_STAGE_CLEAR
  const seen = new Set();
  for (let i = 0; i < total; i++) {
    if (eng.board[i] === 0) {
      eng.selectCell(i);
      assert.equal(eng.inputDigit(eng.solution[i]), true);
      const n = eng.consumeEvents();
      for (let e = 0; e < n; e++) seen.add(eng.evtType[e]);
    }
  }
  assert.equal(eng.isSolved(), true);
  assert.equal(eng.state, "stage_clear");
  assert.ok(seen.has(EVT_PLACE));
  assert.ok(seen.has(EVT_UNIT_CLEAR));
  assert.ok(seen.has(EVT_STAGE_CLEAR));
  assert.ok(eng.score >= SUDOKU_MODES.relaxed.baseScore);
});

// 4. Whole-hub static regression scan (zero feel.hitStop, A11y, Test 59 turn-based, zero stereotypes)
test("4. Whole-hub static scan: zero feel.hitStop bugs, A11y dual-coding, Test 59, zero stereotypes", () => {
  const gamesDir = "src/games";
  for (const dir of fs.readdirSync(gamesDir)) {
    const full = path.join(gamesDir, dir);
    if (!fs.statSync(full).isDirectory()) continue;
    for (const f of fs.readdirSync(full)) {
      if (!f.endsWith(".js")) continue;
      const p = path.join(full, f);
      const src = fs.readFileSync(p, "utf8");
      assert.ok(!/\bfeel\.hitStop\b/.test(src), `Invalid feel.hitStop property in ${p}`);
    }
  }

  const ui = fs.readFileSync("src/games/prism-sudoku/index.js", "utf8");
  assert.ok(ui.includes("setLineDash"), "prism-sudoku must render dashed conflict border dual-coding");
  assert.ok(ui.includes("comfortMode"), "prism-sudoku must support comfortMode");
  assert.ok(ui.includes("min-height:44px"), "prism-sudoku controls must meet WCAG 44px target size");
  assert.ok(ui.includes("min-height:48px"), "prism-sudoku keypad must meet WCAG 48px target size");
  assert.ok(!ui.includes("visibilitychange"), "prism-sudoku is turn-based (Test 59: zero auto-pause modal)");
  assert.ok(ui.includes("destroy()"), "prism-sudoku must return { destroy() }");

  const banned = /小朋友|兒童|銀髮族|銀髮|長輩|老年人|青年組|年輕人|toddlers?|kids?|seniors?|elderly/i;
  for (const p of [
    "src/games/prism-sudoku/engine.js",
    "src/games/prism-sudoku/index.js",
    "src/games/registry.js",
  ]) {
    const content = fs.readFileSync(p, "utf8");
    const match = content.match(banned);
    assert.equal(match, null, `Age-stereotype wording "${match?.[0]}" found in ${p}`);
  }
});

console.log(`[verify-v266] Passed: ${passed}, Failed: ${failed}`);
if (failed > 0) process.exit(1);
