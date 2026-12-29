/**
 * Dream 2.0 — v2.47.0 Headless Verification Suite (PRISM LINK)
 * Verifies:
 * 1. 50-seed determinism, guaranteed initial solvable pair, 0/1/2-turn BFS pathing
 *    including 8x8 outer perimeter ring, blocked-path rejection (> 2 turns),
 *    same-tile deselect, mismatch seamless selection switch, injected deadlock
 *    auto-reshuffle guarantee, wave-clear progression (wave 1 -> 2), and hint pair validity.
 * 2. 360x640 portrait safe zone (BOARD_TOP >= 166), WCAG 2.2 AAA (>= 44px tiles & buttons),
 *    touch-action: none, pointercancel/lostpointercapture, COMFORT_THEME, 9 dual-coded
 *    geometric glyphs, button blur, and strict Test 59 zero-pressure turn-based compliance
 *    (NO visibilitychange or window.blur pause modal listeners).
 * 3. Registry integration (22 playable cartridges), package.json v2.47.0, sw.js v2.47.0
 *    precache coverage, DRM2- save-code roundtrip compatibility, and strict zero
 *    age-stereotype scan.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  WORLD_W,
  WORLD_H,
  SAFE_TOP,
  GRID_N,
  PLAY_N,
  CELL_SIZE,
  BOARD_LEFT,
  BOARD_TOP,
  HINT_BTN,
  SHUFFLE_BTN,
  MAX_TYPES,
  STATUS_PLAY,
  EVT_SELECT,
  EVT_DESELECT,
  EVT_MATCH,
  EVT_MISMATCH,
  EVT_AUTO_SHUFFLE,
  EVT_MANUAL_SHUFFLE,
  EVT_WAVE_CLEAR,
  EVT_HINT,
  PrismLinkEngine,
} from "../src/games/prism-link/engine.js";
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

runSuite("PRISM LINK 50-seed determinism, <=2-turn outer-ring BFS, deadlock auto-reshuffle & wave clear", () => {
  // 50-seed determinism + guaranteed initial solvable pair
  for (let s = 1; s <= 50; s++) {
    const seed = 47000 + s * 7919;
    const e1 = new PrismLinkEngine(seed);
    const e2 = new PrismLinkEngine(seed);
    assert.equal(e1.status, STATUS_PLAY);
    assert.equal(e1.wave, 1);
    assert.equal(e1.remaining, PLAY_N * PLAY_N);
    assert.deepEqual(Array.from(e1.board), Array.from(e2.board), `seed ${seed} not deterministic`);
    assert.equal(e1.findAnyPair(), true, `seed ${seed} initial board has no solvable pair`);
    assert.equal(e1.findPath(e1.hintA, e1.hintB, true), true);
    assert.ok(e1.lastTurns <= 2 && e1.pathLen >= 2 && e1.pathLen <= 4);
  }

  // Controlled BFS tests: 0-turn, 1-turn, 2-turn outer perimeter ring, and >2-turn rejection
  const eBfs = new PrismLinkEngine(101);
  eBfs.board.fill(0);

  // 0-turn adjacent
  eBfs.board[eBfs.posAt(2, 2)] = 1;
  eBfs.board[eBfs.posAt(3, 2)] = 1;
  assert.equal(eBfs.findPath(eBfs.posAt(2, 2), eBfs.posAt(3, 2), true), true);
  assert.equal(eBfs.lastTurns, 0);
  assert.equal(eBfs.pathLen, 2);

  // 1-turn L-path
  eBfs.board.fill(0);
  eBfs.board[eBfs.posAt(2, 2)] = 2;
  eBfs.board[eBfs.posAt(4, 4)] = 2;
  assert.equal(eBfs.findPath(eBfs.posAt(2, 2), eBfs.posAt(4, 4), true), true);
  assert.equal(eBfs.lastTurns, 1);
  assert.equal(eBfs.pathLen, 3);

  // 2-turn outer perimeter ring: (1,1) and (6,1) blocked between them -> routes via y=0 outer channel
  eBfs.board.fill(0);
  eBfs.board[eBfs.posAt(1, 1)] = 3;
  eBfs.board[eBfs.posAt(6, 1)] = 3;
  for (let x = 2; x <= 5; x++) eBfs.board[eBfs.posAt(x, 1)] = 4;
  for (let x = 1; x <= 6; x++) eBfs.board[eBfs.posAt(x, 2)] = 4;
  assert.equal(eBfs.findPath(eBfs.posAt(1, 1), eBfs.posAt(6, 1), true), true);
  assert.equal(eBfs.lastTurns, 2);
  assert.equal(eBfs.pathLen, 4);
  let usedOuter = false;
  for (let i = 0; i < eBfs.pathLen; i++) {
    if (eBfs.pathY[i] === 0) usedOuter = true;
  }
  assert.equal(usedOuter, true, "expected outer ring y=0 traversal");

  // Blocked >2-turn rejection: tile completely walled in on all 4 sides
  eBfs.board.fill(0);
  eBfs.board[eBfs.posAt(3, 3)] = 5;
  eBfs.board[eBfs.posAt(5, 5)] = 5;
  eBfs.board[eBfs.posAt(2, 3)] = 6;
  eBfs.board[eBfs.posAt(4, 3)] = 6;
  eBfs.board[eBfs.posAt(3, 2)] = 6;
  eBfs.board[eBfs.posAt(3, 4)] = 6;
  assert.equal(eBfs.findPath(eBfs.posAt(3, 3), eBfs.posAt(5, 5), false), false);

  // Same-tile deselect & mismatch seamless selection switch
  const eSel = new PrismLinkEngine(202);
  eSel.board.fill(0);
  eSel.remaining = 4;
  eSel.board[eSel.posAt(1, 1)] = 1;
  eSel.board[eSel.posAt(2, 1)] = 2;
  eSel.board[eSel.posAt(3, 1)] = 1;
  eSel.board[eSel.posAt(4, 1)] = 2;

  eSel.selectTile(1, 1);
  assert.equal(eSel.events[0], EVT_SELECT);
  assert.equal(eSel.selectedPos, eSel.posAt(1, 1));

  eSel.selectTile(1, 1);
  assert.equal(eSel.events[0], EVT_DESELECT);
  assert.equal(eSel.selectedPos, -1);

  eSel.selectTile(1, 1);
  eSel.selectTile(2, 1); // mismatch -> seamless switch to (2,1)
  assert.equal(eSel.events[0], EVT_MISMATCH);
  assert.equal(eSel.selectedPos, eSel.posAt(2, 1));

  // Injected deadlock auto-reshuffle guarantee
  const eDead = new PrismLinkEngine(303);
  eDead.board.fill(0);
  const deadPattern = [
    [1, 2, 3, 4],
    [5, 6, 7, 8],
    [4, 3, 2, 1],
    [8, 7, 6, 5],
  ];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      eDead.board[eDead.posAt(c + 2, r + 2)] = deadPattern[r][c];
    }
  }
  assert.equal(eDead.findAnyPair(), false, "test fixture must be a true deadlock");
  eDead.board[eDead.posAt(1, 1)] = 9;
  eDead.board[eDead.posAt(1, 2)] = 9;
  eDead.remaining = 18;
  eDead.selectTile(1, 1);
  eDead.selectTile(1, 2);
  let sawMatch = false;
  let sawAutoShuffle = false;
  for (let i = 0; i < eDead.eventCount; i++) {
    if (eDead.events[i] === EVT_MATCH) sawMatch = true;
    if (eDead.events[i] === EVT_AUTO_SHUFFLE) sawAutoShuffle = true;
  }
  assert.equal(sawMatch, true, "expected match event");
  assert.equal(sawAutoShuffle, true, "expected automatic reshuffle on deadlock");
  assert.equal(eDead.findAnyPair(), true, "board must be solvable after auto-reshuffle");

  // Full wave-clear progression (wave 1 -> wave 2) using engine's own hint pairs
  const eWave = new PrismLinkEngine(404);
  let safety = 0;
  let sawWaveClear = false;
  while (eWave.wave === 1 && safety < 40) {
    assert.equal(eWave.requestHint(), true);
    assert.equal(eWave.events[0], EVT_HINT);
    const ax = eWave.hintA & 7;
    const ay = eWave.hintA >> 3;
    const bx = eWave.hintB & 7;
    const by = eWave.hintB >> 3;
    eWave.selectTile(ax, ay);
    eWave.selectTile(bx, by);
    for (let i = 0; i < eWave.eventCount; i++) {
      if (eWave.events[i] === EVT_WAVE_CLEAR) sawWaveClear = true;
    }
    safety++;
  }
  assert.equal(sawWaveClear, true, "expected EVT_WAVE_CLEAR after clearing 18 pairs");
  assert.equal(eWave.wave, 2);
  assert.equal(eWave.remaining, PLAY_N * PLAY_N);
  assert.ok(eWave.score > 1000);

  // Manual shuffle works and keeps board solvable
  assert.equal(eWave.requestManualShuffle(), true);
  assert.equal(eWave.events[0], EVT_MANUAL_SHUFFLE);
  assert.equal(eWave.findAnyPair(), true);
});

runSuite("360x640 safe zone, WCAG AAA touch targets, comfortMode, dual-coding & strict Test 59", () => {
  assert.equal(WORLD_W, 360);
  assert.equal(WORLD_H, 640);
  assert.equal(GRID_N, 8);
  assert.equal(PLAY_N, 6);
  assert.equal(MAX_TYPES, 9);
  assert.ok(BOARD_TOP >= SAFE_TOP, `BOARD_TOP=${BOARD_TOP} violates y >= ${SAFE_TOP}`);
  assert.ok(BOARD_LEFT >= 20 && BOARD_LEFT + PLAY_N * CELL_SIZE <= WORLD_W - 20);
  assert.ok(CELL_SIZE >= 44, `CELL_SIZE=${CELL_SIZE} violates WCAG 2.2 AAA >= 44px`);
  assert.ok(HINT_BTN.h >= 44 && SHUFFLE_BTN.h >= 44, "action buttons must be >= 44px tall");
  assert.ok(HINT_BTN.y + HINT_BTN.h <= WORLD_H && SHUFFLE_BTN.y + SHUFFLE_BTN.h <= WORLD_H);

  const indexSrc = fs.readFileSync(path.join(ROOT, "src/games/prism-link/index.js"), "utf8");
  assert.ok(indexSrc.includes('touchAction = "none"'), "missing touch-action: none");
  assert.ok(indexSrc.includes("pointercancel"), "missing pointercancel cleanup");
  assert.ok(indexSrc.includes("lostpointercapture"), "missing lostpointercapture cleanup");
  assert.ok(indexSrc.includes("COMFORT_THEME"), "missing comfortMode theme");
  assert.ok(indexSrc.includes("blur?.()"), "missing button blur on click");

  // 9 dual-coded geometric glyphs (kind === 1..8 + 9)
  assert.ok(indexSrc.includes("function drawGlyph("), "missing drawGlyph renderer");
  for (let k = 1; k <= 8; k++) {
    assert.ok(indexSrc.includes(`kind === ${k}`), `missing geometric glyph renderer for type ${k}`);
  }

  // Strict Test 59: zero-pressure turn-based puzzle MUST NOT register visibilitychange or window.blur pause modals
  assert.ok(!indexSrc.includes('addEventListener("visibilitychange"'), "Test 59 violation: turn-based game must not auto-pause on visibilitychange");
  assert.ok(!indexSrc.includes('window.addEventListener("blur"'), "Test 59 violation: turn-based game must not auto-pause on window.blur");
});

runSuite("Registry (22 playable), sw.js v2.47.0 precache, DRM2- roundtrip & zero age stereotypes", () => {
  const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
  assert.equal(playable.length, 22, `expected 22 playable cartridges, got ${playable.length}`);
  const entry = playable.find((g) => g.id === "prism-link");
  assert.ok(entry, "prism-link missing from GAME_REGISTRY");
  assert.equal(typeof entry.load, "function");

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.version, "2.47.0");

  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  assert.ok(sw.includes("dream-arcade-v2.47.0"), "sw.js cache name not bumped to v2.47.0");
  assert.ok(sw.includes("./src/games/prism-link/engine.js"), "sw.js missing prism-link/engine.js");
  assert.ok(sw.includes("./src/games/prism-link/index.js"), "sw.js missing prism-link/index.js");

  // DRM2- roundtrip compatibility
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
  recordGameResult("prism-link", {
    score: 5420,
    combo: 12,
    rank: "A",
    accuracy: 92,
  });
  const code = exportSaveCode();
  assert.ok(code.startsWith("DRM2-"), "invalid save code prefix");
  store.clear();
  const imported = importSaveCode(code);
  assert.equal(imported.ok, true, "DRM2- import failed");
  const reloaded = loadState();
  assert.equal(reloaded.records["prism-link"].bestScore, 5420);
  assert.equal(reloaded.records["prism-link"].bestRank, "A");

  // Strict zero age-stereotype scan across new & updated files
  const AGE_RE = /(小朋友|兒童|銀髮|長輩|老人|青年組|年輕人|小孩|孩童|幼童|高齡|樂齡)/;
  const filesToScan = [
    "src/games/prism-link/engine.js",
    "src/games/prism-link/index.js",
    "src/games/registry.js",
    "README.md",
  ];
  for (const rel of filesToScan) {
    const text = fs.readFileSync(path.join(ROOT, rel), "utf8");
    const m = text.match(AGE_RE);
    assert.equal(m, null, `age stereotype "${m?.[0]}" found in ${rel}`);
  }
});

console.log(`\nALL ${passed} v2.47.0 VERIFICATION SUITES PASSED!`);
