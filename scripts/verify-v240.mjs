/**
 * Dream 2.0 — v2.40.0 CHROMA FLOOD Cartridge Verification Suite
 * Covers:
 *   Suite 1: Headless ChromaFloodEngine invariants (50-seed determinism, non-uniform initial board,
 *            greedy-solver solvability guarantee within maxMoves, same-color click zero move loss,
 *            strictly monotonic BFS territory growth, win-on-last-move precedence over loss,
 *            clean STATUS_OVER when movesLeft hits 0 with ownedCount < 100, auto-advance nextBoard,
 *            and NaN/negative/extreme dt safety)
 *   Suite 2: Mobile 360x640 safe-zone (BOARD_Y >= 166, SWATCH_W/H >= 44px WCAG 2.2 AAA),
 *            touch-action: none, pointercancel/lostpointercapture, Test 59 zero-pressure compliance
 *            (no visibilitychange/blur pause modal), dual-coded emblems, comfortMode palette,
 *            button blur(), role="dialog" & DRM2- save-code roundtrip
 *   Suite 3: Registry (>= 15 playable), sw.js v2.40.0 precache coverage, package.json sync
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
  GRID,
  BOARD_LEN,
  NUM_COLORS,
  CELL_SIZE,
  BOARD_PX,
  BOARD_X,
  BOARD_Y,
  SWATCH_X,
  SWATCH_Y,
  SWATCH_W,
  SWATCH_H,
  SWATCH_TOTAL_W,
  STATUS_PLAY,
  STATUS_CLEARED,
  STATUS_OVER,
  EVT_NOOP,
  EVT_CLEAR,
  EVT_OVER,
  ChromaFloodEngine,
} from "../src/games/chroma-flood/engine.js";
import { GAME_REGISTRY, getCartridgeById } from "../src/games/registry.js";
import { exportSaveCode, importSaveCode, loadState, recordGameResult } from "../src/core/storage.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

function runSuite1EngineInvariants() {
  // 1. Safe-zone & WCAG 2.2 AAA swatch geometry
  assert.equal(WORLD_W, 360);
  assert.equal(WORLD_H, 640);
  assert.equal(GRID, 10);
  assert.equal(BOARD_LEN, 100);
  assert.equal(NUM_COLORS, 5);
  assert.ok(BOARD_Y >= PLAY_TOP && PLAY_TOP >= 166, `BOARD_Y (${BOARD_Y}) must be >= 166`);
  assert.ok(BOARD_X >= 0 && BOARD_X + BOARD_PX <= WORLD_W, "Board must fit inside 360px");
  assert.ok(SWATCH_W >= 44 && SWATCH_H >= 44, `Swatches (${SWATCH_W}x${SWATCH_H}) must meet WCAG 2.2 AAA >= 44px`);
  assert.ok(SWATCH_X >= 0 && SWATCH_X + SWATCH_TOTAL_W <= WORLD_W, "Swatches must fit horizontally inside 360px");
  assert.ok(SWATCH_Y + SWATCH_H <= WORLD_H, "Swatches must fit vertically inside 640px");
  assert.ok(CELL_SIZE >= 30, "10x10 cells must stay crisp >= 30px");

  // 2. 50-seed determinism, non-trivial init, greedy solvability & strictly monotonic territory growth
  for (let seed = 1; seed <= 50; seed++) {
    const a = new ChromaFloodEngine({ seed: seed * 7919 });
    const b = new ChromaFloodEngine({ seed: seed * 7919 });

    assert.deepEqual(Array.from(a.board), Array.from(b.board), `Seed ${seed}: deterministic init`);
    assert.ok(a.ownedCount >= 1 && a.ownedCount < BOARD_LEN, `Seed ${seed}: initial board must not be pre-cleared`);
    assert.ok(a.maxMoves >= a.parMoves, `Seed ${seed}: maxMoves must be >= parMoves`);

    // Clicking current color must NOT consume a move or change board
    const cur = a.currentColor;
    const movesBeforeNoop = a.movesLeft;
    a.clearEvents();
    const noop = a.applyColor(cur);
    assert.equal(noop.changed, false, `Seed ${seed}: same-color click must return changed=false`);
    assert.equal(a.movesLeft, movesBeforeNoop, `Seed ${seed}: same-color click must not consume move`);
    assert.ok(Array.from(a.evtType.subarray(0, a.evtCount)).includes(EVT_NOOP));

    // Greedy play must solve EVERY generated board within maxMoves
    let guard = 0;
    while (a.status === STATUS_PLAY && guard < 40) {
      guard += 1;
      const beforeOwned = a.ownedCount;
      const beforeMoves = a.movesLeft;
      const bestColor = a.getBestMoveColor();
      assert.ok(bestColor >= 0 && bestColor < NUM_COLORS && bestColor !== a.currentColor);
      const preview = a.getPreviewCapture(bestColor);
      const resA = a.applyColor(bestColor);
      const resB = b.applyColor(bestColor);
      assert.equal(resA.changed, true);
      assert.equal(resA.captured, preview, `Seed ${seed}: previewCapture must match actual BFS capture`);
      assert.ok(a.ownedCount > beforeOwned, `Seed ${seed}: greedy move must strictly grow territory`);
      assert.equal(a.movesLeft, beforeMoves - 1, `Seed ${seed}: valid move consumes exactly 1 move`);
      assert.equal(a.score, b.score, `Seed ${seed}: deterministic score`);
      assert.deepEqual(Array.from(a.board), Array.from(b.board), `Seed ${seed}: deterministic board`);
    }

    assert.equal(a.status, STATUS_CLEARED, `Seed ${seed}: greedy solver must clear board within maxMoves`);
    assert.equal(a.ownedCount, BOARD_LEN, `Seed ${seed}: cleared board must own 100/100 cells`);
    assert.equal(a.boardsCleared, 1);
    assert.ok(a.score >= 500);
  }

  // 3. Win-on-last-move takes precedence over Game Over
  const eLast = new ChromaFloodEngine({ seed: 777 });
  eLast.board.fill(0);
  eLast.board[BOARD_LEN - 1] = 1;
  eLast._recomputeInitialOwner();
  assert.equal(eLast.ownedCount, 99);
  eLast.maxMoves = 1;
  eLast.movesUsed = 0;
  eLast.movesLeft = 1;
  eLast.status = STATUS_PLAY;
  eLast.clearEvents();
  const winRes = eLast.applyColor(1);
  assert.equal(winRes.changed, true);
  assert.equal(eLast.movesLeft, 0);
  assert.equal(eLast.status, STATUS_CLEARED, "Clearing on the last move must be STATUS_CLEARED, not STATUS_OVER");
  assert.ok(Array.from(eLast.evtType.subarray(0, eLast.evtCount)).includes(EVT_CLEAR));

  // Auto-advance via step() after clear delay
  for (let i = 0; i < 30; i++) eLast.step(0.04);
  assert.equal(eLast.status, STATUS_PLAY, "Cleared board must auto-advance to next playable board");

  // 4. Clean STATUS_OVER when movesLeft hits 0 with ownedCount < 100
  const eOver = new ChromaFloodEngine({ seed: 888 });
  eOver.board.fill(0);
  eOver.board[BOARD_LEN - 2] = 1;
  eOver.board[BOARD_LEN - 1] = 2;
  eOver._recomputeInitialOwner();
  eOver.maxMoves = 1;
  eOver.movesUsed = 0;
  eOver.movesLeft = 1;
  eOver.status = STATUS_PLAY;
  eOver.clearEvents();
  eOver.applyColor(1);
  assert.equal(eOver.movesLeft, 0);
  assert.equal(eOver.ownedCount, 99);
  assert.equal(eOver.status, STATUS_OVER, "0 moves left with <100% coverage must trigger STATUS_OVER");
  assert.ok(Array.from(eOver.evtType.subarray(0, eOver.evtCount)).includes(EVT_OVER));

  // 5. NaN / negative / extreme dt safety
  const eDt = new ChromaFloodEngine({ seed: 999 });
  const t0 = eDt.elapsedSec;
  eDt.step(NaN);
  eDt.step(-5);
  eDt.step(0);
  assert.equal(eDt.elapsedSec, t0);
  eDt.step(999);
  assert.ok(Number.isFinite(eDt.elapsedSec) && eDt.elapsedSec <= t0 + 0.06);
}

function runSuite2UiAccessibilityAndSaveCode() {
  const indexSrc = readFileSync(resolve(ROOT, "src/games/chroma-flood/index.js"), "utf8");

  assert.ok(indexSrc.includes('touchAction = "none"'), "Canvas must enforce touch-action: none");
  assert.ok(indexSrc.includes("pointercancel"), "Must handle pointercancel");
  assert.ok(indexSrc.includes("lostpointercapture"), "Must handle lostpointercapture");
  assert.ok(indexSrc.includes("COMFORT_COLORS"), "Must include comfortMode softened palette");
  assert.ok(indexSrc.includes("drawEmblem"), "Must draw dual-coded geometric emblems");
  assert.ok(indexSrc.includes('role", "dialog"'), "Result overlay must declare role=dialog");
  assert.ok(indexSrc.includes('aria-modal", "true"'), "Result overlay must declare aria-modal=true");
  assert.ok(indexSrc.includes(".blur()"), "Buttons must blur on click");

  // Test 59 zero-pressure compliance: must NOT pop pause modal on visibilitychange / window blur
  assert.equal(indexSrc.includes("visibilitychange"), false, "Zero-pressure Test 59 must not bind visibilitychange");
  assert.equal(indexSrc.includes('addEventListener("blur"'), false, "Zero-pressure Test 59 must not pop pause on window blur");

  // DRM2- save-code roundtrip with chroma-flood record
  const prevStorage = globalThis.localStorage;
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
    clear: () => mem.clear(),
  };
  try {
    recordGameResult("chroma-flood", { score: 2460, maxCombo: 3, extra: { boardsCleared: 3 } });
    const code = exportSaveCode();
    assert.ok(code.startsWith("DRM2-"), "Exported save code must start with DRM2-");
    mem.clear();
    const imported = importSaveCode(code);
    assert.ok(imported && typeof imported === "object", "Save code import must succeed");
    const state = loadState();
    assert.equal(state.records["chroma-flood"]?.bestScore, 2460, "chroma-flood score must survive DRM2- roundtrip");
  } finally {
    globalThis.localStorage = prevStorage;
  }
}

function runSuite3RegistryPrecacheAndStereotypeScan() {
  const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
  assert.ok(playable.length >= 15, `Expected >= 15 playable cartridges, got ${playable.length}`);

  const entry = getCartridgeById("chroma-flood");
  assert.ok(entry, "chroma-flood must be registered in GAME_REGISTRY");
  assert.equal(entry.status, "playable");
  assert.equal(typeof entry.load, "function");

  const pkg = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.version, "2.40.0", "package.json version must be 2.40.0");

  const swSrc = readFileSync(resolve(ROOT, "sw.js"), "utf8");
  assert.ok(swSrc.includes("dream-arcade-v2.40.0"), "sw.js CACHE_NAME must be dream-arcade-v2.40.0");
  assert.ok(swSrc.includes("./src/games/chroma-flood/engine.js"), "sw.js must precache chroma-flood/engine.js");
  assert.ok(swSrc.includes("./src/games/chroma-flood/index.js"), "sw.js must precache chroma-flood/index.js");

  const bannedRe = /小朋友|兒童|銀髮|長輩|老人|青年組|年輕人|小孩|孩童|幼童/;
  const filesToScan = [
    "src/games/chroma-flood/engine.js",
    "src/games/chroma-flood/index.js",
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
console.log("[verify-v240] ALL 3/3 SUITES PASSED!");
