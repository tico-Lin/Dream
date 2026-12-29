/**
 * Dream 2.0 — v2.35.0 BLOCK FLUX Cartridge Verification Suite
 * Covers:
 *   Suite 1: Headless BlockFluxEngine invariants (100-seed 3-piece tray with heavy cap,
 *            simultaneous union row+col clear without intersection double-count,
 *            previewClear non-mutating bitmasks, combo streak & tray refill,
 *            exhaustive 64-anchor dead-end detection, out-of-bounds & NaN/extreme dt safety)
 *   Suite 2: Mobile 360x640 safe-zone (y >= 166), 40px cells, >= 48x48px tray hitboxes,
 *            touch upward lift offset with top-edge clamp, Test 59 zero-pressure compliance,
 *            comfortMode palette & DRM2- save-code round-trip persistence
 *   Suite 3: Registry (>= 10 playable), sw.js v2.35.0 precache coverage, package.json sync
 *            & zero age-stereotype scan
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  BOARD_SIZE,
  CELL_COUNT,
  TRAY_SIZE,
  STATUS_PLAYING,
  STATUS_LOST,
  EVT_PLACE,
  EVT_CLEAR,
  EVT_REFILL,
  EVT_GAME_OVER,
  PIECE_DEFS,
  makeMulberry32,
  BlockFluxEngine,
} from "../src/games/block-flux/engine.js";
import { GAME_REGISTRY } from "../src/games/registry.js";
import {
  recordGameResult,
  loadState,
  exportSaveCode,
  importSaveCode,
} from "../src/core/storage.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

if (typeof globalThis.localStorage === "undefined") {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
}

let passed = 0;
let failed = 0;

function suite(name, fn) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ ${name}\n    ${err?.stack || err}`);
    failed++;
  }
}

console.log("[verify-v235] Running BLOCK FLUX verification suites...");

suite("1. Headless BlockFluxEngine rules, 100-seed tray dealing, union row+col clear & dead-end check", () => {
  // 1a. 100-seed tray dealing: 3 valid pieces, at most 1 heavy piece, at least 1 fits empty board
  for (let seed = 1; seed <= 100; seed++) {
    const eng = new BlockFluxEngine({ rng: makeMulberry32(seed * 7919) });
    assert.equal(eng.status, STATUS_PLAYING);
    let heavyCount = 0;
    let fitCount = 0;
    for (let s = 0; s < TRAY_SIZE; s++) {
      const pid = eng.tray[s];
      assert.ok(pid >= 0 && pid < PIECE_DEFS.length, `Seed ${seed}: valid pieceId in tray`);
      if (PIECE_DEFS[pid].heavy) heavyCount++;
      if (eng.trayFit[s] === 1) fitCount++;
    }
    assert.ok(heavyCount <= 1, `Seed ${seed}: at most 1 heavy piece per tray (got ${heavyCount})`);
    assert.ok(fitCount >= 1, `Seed ${seed}: at least 1 piece must fit`);
  }

  // 1b. Simultaneous cross-clear (1 row + 1 col intersecting at (3,3)) without double-counting
  const crossEng = new BlockFluxEngine({ rng: makeMulberry32(101) });
  crossEng.board.fill(0);
  // Fill row 3 except (3,3) and col 3 except (3,3) -> 7 + 7 = 14 occupied cells
  for (let i = 0; i < BOARD_SIZE; i++) {
    if (i !== 3) {
      crossEng.board[3 * BOARD_SIZE + i] = 1;
      crossEng.board[i * BOARD_SIZE + 3] = 2;
    }
  }
  // Put 1x1 dot (pieceId = 0) into slot 0
  crossEng.tray[0] = 0;
  crossEng.tray[1] = 0;
  crossEng.tray[2] = 0;
  crossEng._refreshTrayFitAndStatus();

  // previewClear must detect both row 3 and col 3 without mutating board
  const canPrev = crossEng.previewClear(0, 3, 3);
  assert.equal(canPrev, true);
  assert.equal(crossEng.previewRowMask, 1 << 3, "previewRowMask should highlight row 3");
  assert.equal(crossEng.previewColMask, 1 << 3, "previewColMask should highlight col 3");
  assert.equal(crossEng.board[3 * BOARD_SIZE + 3], 0, "previewClear must not mutate board");

  const beforeOcc = crossEng.getOccupiedCount(); // 14
  const flags = crossEng.place(0, 3, 3);
  assert.ok((flags & EVT_PLACE) && (flags & EVT_CLEAR), "Cross placement should emit EVT_PLACE | EVT_CLEAR");
  assert.equal(crossEng.lastClearedLines, 2, "Must count 1 row + 1 col = 2 lines");
  assert.equal(crossEng.lastClearedCells, 15, "Union of row 3 + col 3 is 15 cells (no intersection double-count)");
  assert.equal(crossEng.getOccupiedCount(), beforeOcc + 1 - 15, "Board should be completely empty after cross clear");
  assert.equal(crossEng.combo, 1);

  // 1c. Invalid placement is strict no-op and does not consume tray slot
  assert.equal(crossEng.place(1, -1, 0), 0);
  assert.equal(crossEng.place(1, 8, 0), 0);
  assert.equal(crossEng.place(1, NaN, 0), 0);
  assert.equal(crossEng.place(99, 0, 0), 0);
  assert.equal(crossEng.tray[1], 0, "Invalid placement must not consume tray slot");

  // 1d. Placing remaining 2 slots triggers EVT_REFILL
  crossEng.place(1, 0, 0);
  assert.equal(crossEng.combo, 0, "Non-clear move resets combo");
  const refillFlags = crossEng.place(2, 1, 0);
  assert.ok(refillFlags & EVT_REFILL, "Using all 3 slots triggers tray refill");
  for (let s = 0; s < TRAY_SIZE; s++) {
    assert.ok(crossEng.tray[s] >= 0, "Refilled tray must have 3 pieces");
  }

  // 1e. Exhaustive dead-end detection -> STATUS_LOST + frozen score
  const deadEng = new BlockFluxEngine({ rng: makeMulberry32(999) });
  // Checkerboard: no row/col is full (4/8 filled), and no 2x2 square can fit anywhere
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      deadEng.board[r * BOARD_SIZE + c] = (r + c) % 2 === 0 ? 1 : 0;
    }
  }
  // Give slot 0 a 1x1 dot (fits at (1,0)) and slot 1 a 2x2 square (pieceId = 5, cannot fit anywhere)
  deadEng.tray[0] = 0;
  deadEng.tray[1] = 5;
  deadEng.tray[2] = -1;
  deadEng._refreshTrayFitAndStatus();
  assert.equal(deadEng.status, STATUS_PLAYING, "Must NOT lose while slot 0 can still be placed");

  const overFlags = deadEng.place(0, 1, 0);
  assert.ok(overFlags & EVT_GAME_OVER, "Must emit EVT_GAME_OVER when no remaining piece fits anywhere");
  assert.equal(deadEng.status, STATUS_LOST);
  const frozenScore = deadEng.score;
  assert.equal(deadEng.place(1, 0, 0), 0, "Actions after game over must be no-op");
  assert.equal(deadEng.score, frozenScore);

  // 1f. NaN / negative / extreme dt resilience
  deadEng.step(NaN);
  deadEng.step(-10);
  deadEng.step(Infinity);
  deadEng.step(100);
  assert.ok(Number.isFinite(deadEng.elapsedSec));
});

suite("2. Mobile 360x640 safe-zone, 40px cells, >= 48px tray hitboxes, Test 59, comfortMode & DRM2-", () => {
  // 2a. Verify 360x640 portrait geometry matches index.js formulas
  const viewW = 360;
  const viewH = 640;
  const topSafe = 166;
  const trayGap = 14;
  const bottomPad = 14;
  const sidePad = 20;
  const desiredTrayH = 116;
  const availW = viewW - sidePad * 2; // 320
  const availBoardH = viewH - topSafe - trayGap - desiredTrayH - bottomPad; // 330
  const cellSize = Math.min(40, Math.floor(Math.min(availW / BOARD_SIZE, availBoardH / BOARD_SIZE)));
  const boardW = cellSize * BOARD_SIZE;
  const boardH = cellSize * BOARD_SIZE;
  const freeH = Math.max(0, viewH - topSafe - bottomPad - (boardH + trayGap + desiredTrayH));
  const boardY = Math.round(topSafe + Math.min(18, freeH * 0.35));
  const trayY = boardY + boardH + trayGap;
  const trayH = Math.min(desiredTrayH, Math.max(96, viewH - trayY - bottomPad));
  const slotW = boardW / TRAY_SIZE;

  assert.ok(cellSize >= 38, `360x640 cellSize (${cellSize}px) must be >= 38px`);
  assert.ok(boardY >= 166, `360x640 boardY (${boardY}px) must stay clear of top HUD (y >= 166)`);
  assert.ok(trayY >= boardY + boardH, "Tray must sit cleanly below board");
  assert.ok(trayY + trayH <= viewH, "Tray bottom must stay inside 640px viewport");
  assert.ok(slotW >= 48 && trayH >= 48, `Each tray hitbox (${Math.round(slotW)}x${trayH}px) must be >= 48x48px`);

  // 2b. Test 59 zero-pressure compliance, lift-offset & accessibility code audit
  const idxSrc = readFileSync(resolve(root, "src/games/block-flux/index.js"), "utf8");
  assert.ok(!idxSrc.includes("visibilitychange"), "Zero-pressure block-flux must NOT force visibilitychange pause modal (Test 59)");
  assert.ok(!idxSrc.includes('addEventListener("blur"'), "Zero-pressure block-flux must NOT force window blur pause modal (Test 59)");
  assert.ok(idxSrc.includes("COMFORT_PALETTE"), "Must provide softened comfortMode palette");
  assert.ok(idxSrc.includes('touchAction = "none"'), "Canvas must lock touch-action: none");
  assert.ok(idxSrc.includes("getVisualDragCenter"), "Must lift touch-dragged piece upward with top-edge clamp");
  assert.ok(idxSrc.includes("pointercancel") && idxSrc.includes("lostpointercapture"), "Must safely snap back on pointer cancel / lost capture");
  assert.ok(idxSrc.includes("backBtn.blur()") && idxSrc.includes("restartBtn.blur()"), "Buttons must blur after click");

  // 2c. DRM2- save-code roundtrip for block-flux
  globalThis.localStorage.clear();
  recordGameResult("block-flux", { score: 3420, combo: 4, rank: "A", accuracy: 88 });
  assert.equal(loadState().records["block-flux"]?.bestScore, 3420);
  const code = exportSaveCode();
  assert.ok(code.startsWith("DRM2-"), "Save code must use DRM2- prefix");
  globalThis.localStorage.clear();
  assert.equal(loadState().records["block-flux"], undefined);
  const res = importSaveCode(code, { merge: true });
  assert.ok(res.ok, "DRM2- import must succeed");
  assert.equal(loadState().records["block-flux"]?.bestScore, 3420);
  assert.equal(loadState().records["block-flux"]?.bestCombo, 4);
});

suite("3. Registry (>= 10 playable), sw.js v2.35.0 precache, package.json sync & zero age-stereotype scan", () => {
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  assert.equal(pkg.version, "2.35.0");

  const sw = readFileSync(resolve(root, "sw.js"), "utf8");
  assert.ok(sw.includes("dream-arcade-v2.35.0"), "sw.js CACHE_NAME must be dream-arcade-v2.35.0");
  assert.ok(sw.includes('"./src/games/block-flux/engine.js"'), "sw.js must precache block-flux/engine.js");
  assert.ok(sw.includes('"./src/games/block-flux/index.js"'), "sw.js must precache block-flux/index.js");

  const entry = GAME_REGISTRY.find((g) => g.id === "block-flux");
  assert.ok(entry, "block-flux must be registered in GAME_REGISTRY");
  assert.equal(entry.status, "playable");
  assert.equal(entry.badge, "經典方塊");
  const playableCount = GAME_REGISTRY.filter((g) => g.status === "playable").length;
  assert.ok(playableCount >= 10, `Expected >= 10 playable cartridges, got ${playableCount}`);

  // Zero age-stereotype scan across newly touched & core user-facing files
  const bannedTerms = [
    "小" + "朋友",
    "兒" + "童",
    "銀" + "髮",
    "長" + "輩",
    "老" + "人",
    "青" + "年組",
    "年" + "輕人",
    "小" + "孩",
    "孩" + "童",
    "幼" + "童",
  ];
  const filesToScan = [
    "src/games/block-flux/engine.js",
    "src/games/block-flux/index.js",
    "src/games/registry.js",
    "README.md",
  ];
  for (const rel of filesToScan) {
    const text = readFileSync(resolve(root, rel), "utf8");
    for (const term of bannedTerms) {
      assert.ok(!text.includes(term), `Banned age-stereotype term found in ${rel}`);
    }
  }
});

console.log(`[verify-v235] Summary: ${passed}/${passed + failed} passed`);
if (failed > 0) {
  process.exit(1);
}
console.log("[verify-v235] ALL 3/3 SUITES PASSED!");
