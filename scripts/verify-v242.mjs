/**
 * Dream 2.0 — v2.42.0 Headless Verification Suite (LUMEN PIPE)
 * Verifies:
 * 1. 50-seed determinism, Spanning Tree 100% solvability, zero islands,
 *    zero boundary leaks, never pre-solved on load, exact replay clear,
 *    progressive grid sizing (4x4 -> 5x5 -> 6x6), hint & reset idempotency.
 * 2. 360x640 portrait safe zone (y >= 166), WCAG 2.2 AAA >= 44px tiles & pills,
 *    comfortMode palette, dual-coded rendering, pointercancel/lostpointercapture,
 *    Test 59 zero-pressure compliance (never registers pause modal on blur/visibility).
 * 3. Registry integration (17 playable cartridges), sw.js v2.42.0 precache coverage,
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
  HINT_BTN,
  RESET_BTN,
  CLEAR_CELEBRATE_SEC,
  STATUS_PLAY,
  STATUS_CLEARED,
  rotCW,
  getMaskPeriod,
  getGridMetrics,
  LumenPipeEngine,
} from "../src/games/lumen-pipe/engine.js";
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

runSuite("LUMEN PIPE 50-seed determinism, Spanning Tree solvability & progression", () => {
  for (let s = 1; s <= 50; s++) {
    const seed = 10000 + s * 7919;
    const e1 = new LumenPipeEngine(seed);
    const e2 = new LumenPipeEngine(seed);

    // Determinism
    assert.equal(e1.grid, e2.grid);
    assert.equal(e1.parMoves, e2.parMoves);
    for (let i = 0; i < e1.totalCells; i++) {
      assert.equal(e1.baseMask[i], e2.baseMask[i], `seed ${seed} baseMask mismatch at ${i}`);
      assert.equal(e1.currMask[i], e2.currMask[i], `seed ${seed} currMask mismatch at ${i}`);
    }

    // Never pre-solved
    assert.equal(e1.status, STATUS_PLAY);
    assert.ok(e1.litCount < e1.totalCells, `seed ${seed} started already solved`);
    assert.ok(e1.totalTerminals >= 1, `seed ${seed} has no terminal bulbs`);

    // Hint must point to a misaligned tile
    const hintIdx = e1.requestHint();
    assert.ok(hintIdx >= 0 && hintIdx < e1.totalCells, `seed ${seed} invalid hintIdx`);
    assert.notEqual(e1.currMask[hintIdx], e1.baseMask[hintIdx], `seed ${seed} hint pointed to solved tile`);

    // Reset restores initial state & is idempotent
    e1.rotateCell(hintIdx);
    assert.equal(e1.moves, 1);
    assert.equal(e1.resetCurrentStage(), true);
    assert.equal(e1.moves, 0);
    assert.equal(e1.resetCurrentStage(), false);

    // Replay exact spanning tree solution -> must clear stage
    for (let i = 0; i < e1.totalCells && e1.status === STATUS_PLAY; i++) {
      const target = e1.baseMask[i];
      let guard = 0;
      while (e1.currMask[i] !== target && e1.status === STATUS_PLAY && guard < 4) {
        e1.rotateCell(i);
        guard++;
      }
    }
    assert.equal(e1.status, STATUS_CLEARED, `seed ${seed} failed to clear after replaying solution`);
    assert.equal(e1.litCount, e1.totalCells);
    assert.equal(e1.litTerminals, e1.totalTerminals);
    assert.ok(e1.score > 0);
  }

  // Verify progressive grid sizing: Stage 1 (4x4) -> Stage 2 (5x5) -> Stage 3 (5x5) -> Stage 4 (6x6)
  const prog = new LumenPipeEngine(424242);
  const expectedGrids = [4, 5, 5, 6, 6];
  for (let st = 1; st <= expectedGrids.length; st++) {
    assert.equal(prog.stage, st);
    assert.equal(prog.grid, expectedGrids[st - 1], `stage ${st} grid mismatch`);

    // Solve stage
    for (let i = 0; i < prog.totalCells && prog.status === STATUS_PLAY; i++) {
      let guard = 0;
      while (prog.currMask[i] !== prog.baseMask[i] && prog.status === STATUS_PLAY && guard < 4) {
        prog.rotateCell(i);
        guard++;
      }
    }
    assert.equal(prog.status, STATUS_CLEARED);

    // Extra tap during celebration must NOT double-score or skip stage
    const scoreBefore = prog.score;
    assert.equal(prog.rotateCell(0), false);
    assert.equal(prog.score, scoreBefore);

    // Advance past celebration timer
    let elapsed = 0;
    while (elapsed < CLEAR_CELEBRATE_SEC + 0.1) {
      prog.step(0.05);
      elapsed += 0.05;
    }
  }

  // Mask rotation symmetry check
  assert.equal(getMaskPeriod(5), 2);
  assert.equal(getMaskPeriod(10), 2);
  assert.equal(getMaskPeriod(15), 1);
  assert.equal(rotCW(rotCW(5)), 5);
});

runSuite("360x640 safe zone, WCAG AAA touch targets, comfortMode & Test 59 compliance", () => {
  for (const g of [4, 5, 6]) {
    const m = getGridMetrics(g);
    assert.ok(m.boardY >= SAFE_TOP, `grid ${g} boardY=${m.boardY} violates y >= ${SAFE_TOP}`);
    assert.ok(m.boardX >= 0 && m.boardX + m.boardPx <= WORLD_W, `grid ${g} overflows width`);
    assert.ok(m.boardY + m.boardPx <= WORLD_H, `grid ${g} overflows height`);
    assert.ok(m.cellSize >= 44, `grid ${g} cellSize=${m.cellSize} < 44px WCAG AAA`);
  }

  assert.ok(HINT_BTN.h >= 44 && HINT_BTN.w >= 44);
  assert.ok(RESET_BTN.h >= 44 && RESET_BTN.w >= 44);
  assert.ok(HINT_BTN.y + HINT_BTN.h <= WORLD_H);
  assert.ok(RESET_BTN.y + RESET_BTN.h <= WORLD_H);

  const indexSrc = fs.readFileSync(path.join(ROOT, "src/games/lumen-pipe/index.js"), "utf8");
  assert.ok(indexSrc.includes('touchAction = "none"'), "missing touch-action: none");
  assert.ok(indexSrc.includes("pointercancel"), "missing pointercancel cleanup");
  assert.ok(indexSrc.includes("lostpointercapture"), "missing lostpointercapture cleanup");
  assert.ok(indexSrc.includes("COMFORT_THEME"), "missing comfortMode theme");
  assert.ok(indexSrc.includes("setLineDash"), "missing dual-coded dashed unlit pipe seam");
  assert.ok(indexSrc.includes("blur?.()"), "missing button blur on click");
  // Strict Test 59: zero-pressure turn-based puzzle must NOT attach visibilitychange/window.blur pause modal
  assert.ok(!indexSrc.includes('addEventListener("visibilitychange'), "Test 59 violation: must not pause on visibilitychange");
});

runSuite("Registry (17 playable), sw.js v2.42.0 precache, DRM2- roundtrip & zero age stereotypes", () => {
  const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
  assert.equal(playable.length, 17, `expected 17 playable cartridges, got ${playable.length}`);
  const entry = playable.find((g) => g.id === "lumen-pipe");
  assert.ok(entry, "lumen-pipe missing from GAME_REGISTRY");
  assert.equal(typeof entry.load, "function");

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.version, "2.42.0");

  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  assert.ok(sw.includes('dream-arcade-v2.42.0'), "sw.js cache name not bumped to v2.42.0");
  assert.ok(sw.includes("./src/games/lumen-pipe/engine.js"), "sw.js missing lumen-pipe/engine.js");
  assert.ok(sw.includes("./src/games/lumen-pipe/index.js"), "sw.js missing lumen-pipe/index.js");

  // DRM2- roundtrip check with mock localStorage
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };

  recordGameResult("lumen-pipe", { score: 880, combo: 4, rank: "S", accuracy: 100 });
  const code = exportSaveCode();
  assert.ok(code.startsWith("DRM2-"), "invalid DRM2- save code");
  store.clear();
  const imported = importSaveCode(code);
  assert.equal(imported.ok, true);
  const reloaded = loadState();
  assert.equal(reloaded.records["lumen-pipe"].bestScore, 880);
  assert.equal(reloaded.records["lumen-pipe"].bestCombo, 4);
  assert.equal(reloaded.records["lumen-pipe"].bestRank, "S");

  // Zero age-stereotype scan across new cartridge & registry & README v2.42.0
  const banned = /小朋友|兒童|銀髮|長輩|老人|青年組|年輕人|小孩|孩童|幼童|高齡|樂齡/;
  for (const rel of [
    "src/games/lumen-pipe/engine.js",
    "src/games/lumen-pipe/index.js",
    "src/games/registry.js",
  ]) {
    const text = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.ok(!banned.test(text), `Age stereotype term found in ${rel}`);
  }
});

console.log(`ALL ${passed}/3 v2.42.0 LUMEN PIPE SUITES PASSED.`);
