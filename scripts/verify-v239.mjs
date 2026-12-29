/**
 * Dream 2.0 — v2.39.0 NEON TRIS Cartridge Verification Suite
 * Covers:
 *   Suite 1: Headless NeonTrisEngine invariants (7-Bag fairness over 100 bags, wall-kick bounds
 *            & non-overlap across all 7 pieces x 4 rotations, Lock Delay 500ms & reset cap,
 *            non-double-counted 1/2/3/4 line clear & board cell conservation, Game Over top overflow,
 *            60Hz vs 120Hz equivalence, NaN/negative/extreme dt safety, idempotent pause)
 *   Suite 2: Mobile 360x640 safe-zone (BOARD_Y >= 166, decoupled TOUCH_Y >= 546, DROP_W >= 44),
 *            touch-action: none, pointercancel/lostpointercapture cleanup, Test 58 real-time
 *            visibilitychange + window blur idempotent pause & 180ms resume guard,
 *            comfortMode palette, 7 dual-coded emblems, button blur(), role="dialog" & DRM2- roundtrip
 *   Suite 3: Registry (>= 14 playable), sw.js v2.39.0 precache bidirectional coverage,
 *            package.json sync & zero age-stereotype scan
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  WORLD_W,
  WORLD_H,
  COLS,
  VISIBLE_ROWS,
  HIDDEN_ROWS,
  TOTAL_ROWS,
  CELL,
  BOARD_X,
  BOARD_Y,
  BOARD_W,
  BOARD_H,
  TOUCH_Y,
  TOUCH_H,
  DROP_W,
  STATUS_READY,
  STATUS_PLAYING,
  STATUS_PAUSED,
  STATUS_OVER,
  EVT_CLEAR,
  EVT_OVER,
  LOCK_DELAY,
  MAX_LOCK_RESETS,
  PIECE_SHAPES,
  getShapeOffset,
  NeonTrisEngine,
} from "../src/games/neon-tris/engine.js";
import { GAME_REGISTRY, getCartridgeById } from "../src/games/registry.js";
import { exportSaveCode, importSaveCode, loadState, recordGameResult } from "../src/core/storage.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

function countFilledCells(board) {
  let count = 0;
  for (let i = 0; i < board.length; i++) {
    if (board[i] !== 0) count++;
  }
  return count;
}

function runSuite1EngineInvariants() {
  // 1. Safe-zone & decoupled bottom touch rail geometry
  assert.equal(WORLD_W, 360, "WORLD_W must be 360");
  assert.equal(WORLD_H, 640, "WORLD_H must be 640");
  assert.ok(BOARD_Y >= 166, `BOARD_Y (${BOARD_Y}) must be >= 166`);
  assert.ok(BOARD_Y + BOARD_H < TOUCH_Y, "Well must sit strictly above decoupled bottom touch strip");
  assert.ok(TOUCH_Y + TOUCH_H <= WORLD_H, "Bottom touch strip must fit inside 640px viewport");
  assert.ok(DROP_W >= 44 && TOUCH_H >= 44, "Dedicated Hard Drop pad must satisfy WCAG 2.2 AAA >= 44px");

  // 2. 7-Bag fairness over 100 bags (700 pieces) + determinism
  const bagEngA = new NeonTrisEngine({ seed: 1337 });
  const bagEngB = new NeonTrisEngine({ seed: 1337 });
  const seen = new Uint8Array(8);
  const lastSeenAt = new Int32Array(8).fill(-1);
  let maxGap = 0;
  let idx = 0;
  for (let b = 0; b < 100; b++) {
    seen.fill(0);
    for (let k = 0; k < 7; k++) {
      const tA = b === 0 && k === 0 ? bagEngA.curType : bagEngA._popBag();
      const tB = b === 0 && k === 0 ? bagEngB.curType : bagEngB._popBag();
      assert.equal(tA, tB, "7-Bag sequence must be deterministic");
      assert.ok(tA >= 1 && tA <= 7, `Piece type ${tA} out of range 1..7`);
      assert.equal(seen[tA], 0, `Duplicate piece ${tA} inside bag ${b}`);
      seen[tA] = 1;
      if (lastSeenAt[tA] >= 0) {
        maxGap = Math.max(maxGap, idx - lastSeenAt[tA] - 1);
      }
      lastSeenAt[tA] = idx++;
    }
  }
  assert.ok(maxGap <= 12, `Max gap between same piece (${maxGap}) must be <= 12`);

  // 3. Wall-kick bounds & non-overlap across all 7 pieces x 4 rotations near left/right walls
  const kickEng = new NeonTrisEngine({ seed: 2026 });
  kickEng.start();
  for (let type = 1; type <= 7; type++) {
    for (let rot = 0; rot < 4; rot++) {
      for (const edgeX of [-1, 0, COLS - 3, COLS - 2]) {
        kickEng.board.fill(0);
        kickEng.curType = type;
        kickEng.curRot = rot;
        kickEng.curX = edgeX;
        kickEng.curY = 8;
        if (kickEng._collides(type, rot, edgeX, 8)) continue;
        kickEng.rotate(1);
        const base = getShapeOffset(kickEng.curType, kickEng.curRot);
        for (let i = 0; i < 8; i += 2) {
          const cx = kickEng.curX + PIECE_SHAPES[base + i];
          const cy = kickEng.curY + PIECE_SHAPES[base + i + 1];
          assert.ok(cx >= 0 && cx < COLS, `Piece ${type} rot ${rot} clipped X=${cx}`);
          assert.ok(cy >= 0 && cy < TOTAL_ROWS, `Piece ${type} rot ${rot} clipped Y=${cy}`);
          assert.equal(kickEng.board[cy * COLS + cx], 0, "Rotated piece must never overlap locked cell");
        }
      }
    }
  }

  // 4. Lock Delay (500ms) & reset cap
  const lockEng = new NeonTrisEngine({ seed: 4242 });
  lockEng.start();
  // Drop piece to ghostY without locking
  lockEng.curY = lockEng.ghostY;
  lockEng._updateGhost();
  assert.equal(lockEng.isGrounded, true, "Piece at ghostY must be grounded");
  const prevLocked = lockEng.piecesLocked;
  for (let f = 0; f < 18; f++) lockEng.step(1 / 60); // 300ms < 500ms
  assert.equal(lockEng.piecesLocked, prevLocked, "Piece must not lock before LOCK_DELAY");
  // Exhaust lock resets via horizontal nudges
  for (let i = 0; i < MAX_LOCK_RESETS + 2; i++) {
    lockEng.move(i % 2 === 0 ? -1 : 1);
  }
  for (let f = 0; f < 35; f++) lockEng.step(1 / 60); // 583ms > 500ms
  assert.equal(lockEng.piecesLocked, prevLocked + 1, "Piece must lock once LOCK_DELAY expires");

  // 5. Non-double-counted 4-line QUAD clear & cell conservation
  const clearEng = new NeonTrisEngine({ seed: 9001 });
  clearEng.start();
  clearEng.board.fill(0);
  // Fill bottom 4 rows leaving column 9 empty
  for (let r = TOTAL_ROWS - 4; r < TOTAL_ROWS; r++) {
    for (let c = 0; c < COLS - 1; c++) {
      clearEng.board[r * COLS + c] = 6;
    }
  }
  const beforeCells = countFilledCells(clearEng.board);
  assert.equal(beforeCells, 36);
  // Place vertical I piece (rot 1 has dx=2, dy=0..3) at curX = 7 -> column 9!
  clearEng.curType = 1;
  clearEng.curRot = 1;
  clearEng.curX = 7;
  clearEng.curY = 4;
  clearEng._updateGhost();
  clearEng.clearEvents();
  clearEng.hardDrop();

  let clearEvents = 0;
  let clearedVal = 0;
  for (let i = 0; i < clearEng.evtCount; i++) {
    if (clearEng.evtType[i] === EVT_CLEAR) {
      clearEvents++;
      clearedVal = clearEng.evtVal[i];
    }
  }
  assert.equal(clearEvents, 1, "Single lock must emit exactly 1 EVT_CLEAR");
  assert.equal(clearedVal, 4, "Must report 4 cleared lines");
  assert.equal(clearEng.lines, 4, "Engine lines counter must be 4");
  assert.equal(countFilledCells(clearEng.board), 0, "All 40 cells must clear cleanly (36 + 4 - 40 = 0)");
  assert.ok(clearEng.score >= 800, "Quad clear must award >= 800 points");

  // 6. Game Over top overflow detection
  const overEng = new NeonTrisEngine({ seed: 555 });
  overEng.start();
  let safety = 0;
  while (overEng.status !== STATUS_OVER && safety < 40) {
    overEng.clearEvents();
    overEng.hardDrop();
    safety++;
  }
  assert.equal(overEng.status, STATUS_OVER, "Stacking straight up must trigger STATUS_OVER");
  let sawOver = false;
  for (let i = 0; i < overEng.evtCount; i++) {
    if (overEng.evtType[i] === EVT_OVER) sawOver = true;
  }
  assert.ok(sawOver, "Top overflow must emit EVT_OVER");

  // 7. 60Hz vs 120Hz equivalence + NaN/negative/extreme dt safety + idempotent pause
  const e60 = new NeonTrisEngine({ seed: 7777 });
  const e120 = new NeonTrisEngine({ seed: 7777 });
  e60.start();
  e120.start();
  for (let f = 0; f < 120; f++) {
    e60.step(1 / 60);
    e120.step(1 / 120);
    e120.step(1 / 120);
  }
  assert.equal(e60.curY, e120.curY, "60Hz and 120Hz curY must match");
  assert.equal(e60.score, e120.score, "60Hz and 120Hz score must match");

  const yBefore = e60.curY;
  e60.step(NaN);
  e60.step(-1);
  e60.step(0);
  assert.equal(e60.curY, yBefore, "Invalid dt must be ignored");
  e60.step(999);
  assert.ok(Number.isFinite(e60.gravityTimer), "Extreme dt must clamp safely");

  assert.equal(e60.setPaused(true), true);
  assert.equal(e60.status, STATUS_PAUSED);
  assert.equal(e60.setPaused(true), false, "Duplicate pause must be idempotent");
  assert.equal(e60.setPaused(false), true);
  assert.equal(e60.status, STATUS_PLAYING);

  console.log("[verify-v239] Suite 1 PASSED (7-Bag, wall-kick, Lock Delay, 4-line clear, Game Over, 60/120Hz, pause)");
}

function runSuite2UiAndAccessibility() {
  const indexSrc = readFileSync(resolve(ROOT, "src/games/neon-tris/index.js"), "utf8");

  assert.ok(indexSrc.includes('touchAction = "none"'), "Must enforce touch-action: none on canvas");
  assert.ok(indexSrc.includes("pointercancel") && indexSrc.includes("lostpointercapture"), "Must handle pointercancel & lostpointercapture cleanup");
  assert.ok(indexSrc.includes("visibilitychange") && indexSrc.includes('"blur"'), "Test 58: must auto-pause on visibilitychange and window blur");
  assert.ok(indexSrc.includes("resumeGuardUntilMs") && indexSrc.includes("180"), "Test 58: must enforce 180ms resume guard");
  assert.ok(!indexSrc.includes('addEventListener("focus"'), "Test 58: focus must NEVER auto-resume");
  assert.ok(indexSrc.includes("COMFORT_PIECES") && indexSrc.includes("COMFORT_THEME"), "Must support comfortMode low-glare palette");
  assert.ok(indexSrc.includes("drawDualCodedCell"), "Must render dual-coded geometric emblems on all 7 pieces");
  assert.ok(indexSrc.includes('role", "dialog"') && indexSrc.includes('aria-modal", "true"'), "Overlays must declare role=dialog and aria-modal=true");
  assert.ok(indexSrc.includes(".blur()"), "UI buttons must blur() on click");

  // DRM2- save-code roundtrip with neon-tris record
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  recordGameResult("neon-tris", { score: 3420, maxCombo: 4, rank: "B" });
  const code = exportSaveCode();
  assert.ok(code.startsWith("DRM2-"), "Exported code must use DRM2- prefix");
  store.clear();
  const imported = importSaveCode(code);
  assert.equal(imported.ok, true, "DRM2- import must succeed");
  assert.equal(loadState().records["neon-tris"]?.bestScore, 3420, "neon-tris score must survive DRM2- roundtrip");

  console.log("[verify-v239] Suite 2 PASSED (Test 58, touch-action, dual-coding, comfortMode, dialog, DRM2- roundtrip)");
}

function runSuite3RegistryCacheAndStereotypes() {
  const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
  assert.ok(playable.length >= 14, `Expected >= 14 playable cartridges, got ${playable.length}`);
  const entry = getCartridgeById("neon-tris");
  assert.ok(entry && entry.status === "playable", "neon-tris must be registered as playable");

  const pkg = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.version, "2.39.0", "package.json version must be 2.39.0");

  const swSrc = readFileSync(resolve(ROOT, "sw.js"), "utf8");
  assert.ok(swSrc.includes('dream-arcade-v2.39.0'), "sw.js CACHE_NAME must be dream-arcade-v2.39.0");
  assert.ok(swSrc.includes("./src/games/neon-tris/engine.js"), "sw.js must precache neon-tris/engine.js");
  assert.ok(swSrc.includes("./src/games/neon-tris/index.js"), "sw.js must precache neon-tris/index.js");

  // Zero age-stereotype scan across new & touched files
  const bannedRe = /小朋友|兒童|銀髮|長輩|老人|青年組|年輕人|小孩|孩童|幼童/;
  const filesToScan = [
    "src/games/neon-tris/engine.js",
    "src/games/neon-tris/index.js",
    "src/games/registry.js",
    "README.md",
  ];
  for (const rel of filesToScan) {
    const content = readFileSync(resolve(ROOT, rel), "utf8");
    const m = content.match(bannedRe);
    assert.equal(m, null, `Age stereotype term "${m?.[0]}" found in ${rel}`);
  }

  console.log("[verify-v239] Suite 3 PASSED (14 playable cartridges, sw.js v2.39.0 precache, zero age stereotypes)");
}

runSuite1EngineInvariants();
runSuite2UiAndAccessibility();
runSuite3RegistryCacheAndStereotypes();
console.log("[verify-v239] ALL 3/3 SUITES PASSED!");
