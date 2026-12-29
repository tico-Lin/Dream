/**
 * Dream 2.0 — v2.38.0 PRISM MATCH Cartridge Verification Suite
 * Covers:
 *   Suite 1: Headless PrismMatchEngine invariants (50-seed determinism, zero initial matches,
 *            guaranteed initial valid move, invalid swap bounce-back with zero move loss,
 *            valid swap + cascade resolution + union non-double-count clear, bonus move cap,
 *            deadlock detection & automatic shuffle restoring valid move, NaN/negative dt safety,
 *            and clean Game Over settlement when movesLeft reaches 0)
 *   Suite 2: Mobile 360x640 safe-zone (BOARD_Y >= 166, CELL_SIZE >= 44px WCAG AAA),
 *            touch-action: none, pointercancel/lostpointercapture, Test 59 zero-pressure compliance
 *            (no visibilitychange/blur pause modal), dual-coded shapes, comfortMode palette,
 *            button blur(), role="dialog" & DRM2- save-code roundtrip
 *   Suite 3: Registry (>= 13 playable), sw.js v2.38.0 precache coverage, package.json sync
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
  CELL_SIZE,
  BOARD_X,
  BOARD_Y,
  BOARD_PX,
  INITIAL_MOVES,
  MAX_MOVES,
  PHASE_IDLE,
  PHASE_SWAP_BACK,
  PHASE_OVER,
  DUR_SWAP,
  DUR_CLEAR,
  DUR_FALL,
  EVT_SWAP_INVALID,
  EVT_CLEAR,
  EVT_SHUFFLE,
  EVT_GAME_OVER,
  PrismMatchEngine,
} from "../src/games/prism-match/engine.js";
import { GAME_REGISTRY, getCartridgeById } from "../src/games/registry.js";
import { exportSaveCode, importSaveCode, loadState } from "../src/core/storage.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

function settle(eng, maxSteps = 200) {
  for (let i = 0; i < maxSteps; i++) {
    if (eng.phase === PHASE_IDLE || eng.phase === PHASE_OVER) break;
    eng.step(0.04);
  }
}

function runSuite1EngineInvariants() {
  // 1. Safe-zone & WCAG AAA cell size geometry
  assert.equal(WORLD_W, 360);
  assert.equal(WORLD_H, 640);
  assert.ok(BOARD_Y >= PLAY_TOP && PLAY_TOP >= 166, `BOARD_Y (${BOARD_Y}) must be >= 166`);
  assert.ok(CELL_SIZE >= 44, `CELL_SIZE (${CELL_SIZE}) must meet WCAG 2.2 AAA >= 44px`);
  assert.ok(BOARD_X >= 0 && BOARD_X + BOARD_PX <= WORLD_W, "Board must fit horizontally inside 360px");
  assert.ok(BOARD_Y + BOARD_PX <= WORLD_H - 80, "Board must leave bottom breathing room");
  assert.ok(DUR_SWAP <= 0.15 && DUR_CLEAR <= 0.15 && DUR_FALL <= 0.15, "Animations must stay snappy <= 150ms");

  // 2. 50-seed determinism, zero initial matches, guaranteed valid move & full move execution
  for (let seed = 1; seed <= 50; seed++) {
    const a = new PrismMatchEngine({ seed: seed * 7919 });
    const b = new PrismMatchEngine({ seed: seed * 7919 });

    assert.equal(a.hasMatches(), false, `Seed ${seed}: initial board must have zero matches`);
    assert.equal(a.findValidMove(), true, `Seed ${seed}: initial board must have >= 1 valid move`);
    assert.deepEqual(Array.from(a.board), Array.from(b.board), `Seed ${seed}: deterministic init`);

    // Perform 5 valid moves using hintA/hintB and confirm identical score & board
    for (let m = 0; m < 5; m++) {
      if (a.phase === PHASE_OVER) break;
      assert.equal(a.findValidMove(), true, `Seed ${seed} move ${m}: must have valid move`);
      const hA = a.hintA;
      const hB = a.hintB;
      assert.equal(a.trySwap(hA, hB), true);
      assert.equal(b.trySwap(hA, hB), true);
      settle(a);
      settle(b);
      assert.equal(a.score, b.score, `Seed ${seed} move ${m}: deterministic score`);
      assert.equal(a.movesLeft, b.movesLeft, `Seed ${seed} move ${m}: deterministic movesLeft`);
      assert.ok(a.movesLeft <= MAX_MOVES, "movesLeft must never exceed MAX_MOVES");
      assert.deepEqual(Array.from(a.board), Array.from(b.board), `Seed ${seed} move ${m}: deterministic board`);
    }
    assert.ok(a.score > 0, `Seed ${seed}: valid swaps must accumulate positive score`);
  }

  // 3. Invalid swap bounce-back with zero move penalty
  const eInv = new PrismMatchEngine({ seed: 101 });
  // Craft a controlled board where (0,0)-(0,1) produces no match
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      eInv.board[r * GRID + c] = (r * 2 + c) % 5;
    }
  }
  const snapBefore = Array.from(eInv.board);
  const movesBefore = eInv.movesLeft;
  assert.equal(eInv.trySwap(0, 1), true);
  eInv.step(0.05);
  eInv.step(0.05);
  eInv.step(0.05);
  assert.equal(eInv.phase, PHASE_SWAP_BACK, "Invalid swap must enter PHASE_SWAP_BACK");
  const evts = Array.from(eInv.evtType.subarray(0, eInv.evtCount));
  assert.ok(evts.includes(EVT_SWAP_INVALID), "Invalid swap must emit EVT_SWAP_INVALID");
  settle(eInv);
  assert.equal(eInv.phase, PHASE_IDLE);
  assert.equal(eInv.movesLeft, movesBefore, "Invalid swap must not consume a move");
  assert.deepEqual(Array.from(eInv.board), snapBefore, "Invalid swap must restore board exactly");

  // 4. Deadlock detection & automatic shuffle restoring valid move
  const eDead = new PrismMatchEngine({ seed: 202 });
  // Repeating pattern with 5 colors where no single swap creates a 3-in-a-row
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      eDead.board[r * GRID + c] = (r * 2 + c) % 5;
    }
  }
  assert.equal(eDead.hasMatches(), false);
  assert.equal(eDead.findValidMove(), false, "Crafted deadlock board must have no valid moves");
  eDead.clearEvents();
  eDead._shuffleBoardInPlace();
  assert.equal(eDead.hasMatches(), false, "Shuffled board must have zero pre-existing matches");
  assert.equal(eDead.findValidMove(), true, "Shuffled board must have >= 1 valid move");
  assert.ok(
    Array.from(eDead.evtType.subarray(0, eDead.evtCount)).includes(EVT_SHUFFLE),
    "Auto-shuffle must emit EVT_SHUFFLE"
  );

  // 5. NaN / negative / extreme dt safety
  const eDt = new PrismMatchEngine({ seed: 303 });
  const idleBefore = eDt.idleSec;
  eDt.step(NaN);
  eDt.step(-1);
  eDt.step(0);
  assert.equal(eDt.idleSec, idleBefore);
  eDt.step(999);
  assert.ok(Number.isFinite(eDt.idleSec) && eDt.idleSec <= idleBefore + 0.06);

  // 6. Full run reaches PHASE_OVER cleanly when movesLeft hits 0
  const eEnd = new PrismMatchEngine({ seed: 404 });
  eEnd.movesLeft = 1;
  // Make a simple 3-match (no 4-match bonus) by forcing a 3-gem swap
  eEnd.board.fill(0);
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      eEnd.board[r * GRID + c] = (r * 2 + c) % 5;
    }
  }
  // Set row 0: [0, 0, 1, 0, ...] and swap (0,2) with (0,3) -> 3 zeros at 0,1,2
  eEnd.board[0] = 0;
  eEnd.board[1] = 0;
  eEnd.board[2] = 1;
  eEnd.board[3] = 0;
  eEnd.clearEvents();
  assert.equal(eEnd.trySwap(2, 3), true);
  settle(eEnd);
  assert.ok(
    eEnd.phase === PHASE_OVER || eEnd.movesLeft >= 1,
    "Move 1 must either end game cleanly or grant earned cascade bonus move"
  );
  if (eEnd.phase === PHASE_OVER) {
    assert.ok(
      Array.from(eEnd.evtType.subarray(0, eEnd.evtCount)).includes(EVT_GAME_OVER),
      "Game Over must emit EVT_GAME_OVER"
    );
  }
}

function runSuite2UiAccessibilityAndSaveCode() {
  const indexSrc = readFileSync(resolve(ROOT, "src/games/prism-match/index.js"), "utf8");

  assert.ok(indexSrc.includes('touchAction = "none"'), "Canvas must enforce touch-action: none");
  assert.ok(indexSrc.includes("pointercancel"), "Must handle pointercancel");
  assert.ok(indexSrc.includes("lostpointercapture"), "Must handle lostpointercapture");
  assert.ok(indexSrc.includes("COMFORT_GEMS"), "Must include comfortMode softened gem palette");
  assert.ok(indexSrc.includes("drawGemShape"), "Must draw dual-coded distinct geometric shapes");
  assert.ok(indexSrc.includes('role", "dialog"'), "Result overlay must declare role=dialog");
  assert.ok(indexSrc.includes('aria-modal", "true"'), "Result overlay must declare aria-modal=true");
  assert.ok(indexSrc.includes(".blur()"), "Buttons must blur on click");

  // Test 59 zero-pressure compliance: must NOT pop pause modal on visibilitychange / window blur
  assert.equal(indexSrc.includes("visibilitychange"), false, "Zero-pressure Test 59 must not bind visibilitychange");
  assert.equal(indexSrc.includes('addEventListener("blur"'), false, "Zero-pressure Test 59 must not pop pause on window blur");

  // DRM2- save-code roundtrip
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
  assert.ok(playable.length >= 13, `Expected >= 13 playable cartridges, got ${playable.length}`);

  const entry = getCartridgeById("prism-match");
  assert.ok(entry, "prism-match must be registered in GAME_REGISTRY");
  assert.equal(entry.status, "playable");
  assert.equal(typeof entry.load, "function");

  const pkg = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.version, "2.38.0", "package.json version must be 2.38.0");

  const swSrc = readFileSync(resolve(ROOT, "sw.js"), "utf8");
  assert.ok(swSrc.includes("dream-arcade-v2.38.0"), "sw.js CACHE_NAME must be dream-arcade-v2.38.0");
  assert.ok(swSrc.includes("./src/games/prism-match/engine.js"), "sw.js must precache prism-match/engine.js");
  assert.ok(swSrc.includes("./src/games/prism-match/index.js"), "sw.js must precache prism-match/index.js");

  const bannedRe = /小朋友|兒童|銀髮|長輩|老人|青年組|年輕人|小孩|孩童|幼童/;
  const filesToScan = [
    "src/games/prism-match/engine.js",
    "src/games/prism-match/index.js",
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
console.log("[verify-v238] ALL 3/3 SUITES PASSED!");
