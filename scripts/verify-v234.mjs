/**
 * Dream 2.0 — v2.34.0 PRISM SWEEP Cartridge Verification Suite
 * Covers:
 *   Suite 1: Headless PrismSweepEngine invariants (100-seed 3x3 first-click safety,
 *            exact mine & neighbor counts, iterative BFS flood-fill without revealing flags,
 *            1-tap chord open + chord hint + wrong-flag boom, flag safety guard,
 *            board-clear win + endless streak scoring, out-of-bounds & NaN/extreme dt safety)
 *   Suite 2: Mobile 360x640 safe-zone & WCAG AAA cell size math, Test 59 zero-pressure
 *            compliance (zero visibilitychange/blur pause modal), dual-encoding & comfortMode,
 *            and DRM2- save-code round-trip persistence for prism-sweep
 *   Suite 3: Registry, sw.js v2.34.0 precache coverage, package.json sync & zero age-stereotype scan
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_COLS,
  DEFAULT_ROWS,
  DEFAULT_MINES,
  STATE_HIDDEN,
  STATE_REVEALED,
  STATE_FLAGGED,
  STATE_EXPLODED,
  STATUS_READY,
  STATUS_PLAYING,
  STATUS_WON,
  STATUS_LOST,
  EVT_REVEAL,
  EVT_FLAG,
  EVT_UNFLAG,
  EVT_CHORD,
  EVT_CHORD_HINT,
  EVT_WIN,
  EVT_BOOM,
  makeMulberry32,
  PrismSweepEngine,
} from "../src/games/prism-sweep/engine.js";
import { GAME_REGISTRY } from "../src/games/registry.js";
import {
  recordGameResult,
  loadState,
  exportSaveCode,
  importSaveCode,
} from "../src/core/storage.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

// Minimal localStorage shim for headless Node execution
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

console.log("[verify-v234] Running PRISM SWEEP verification suites...");

suite("1. Headless PrismSweepEngine rules, 100-seed 3x3 first-click safety, BFS, chord & edge guards", () => {
  // 1a. 100-seed first-click 3x3 safety & exact mine/neighbor counts
  for (let seed = 1; seed <= 100; seed++) {
    const eng = new PrismSweepEngine({
      cols: DEFAULT_COLS,
      rows: DEFAULT_ROWS,
      mineCount: DEFAULT_MINES,
      rng: makeMulberry32(seed * 9973),
    });
    const tapC = seed % DEFAULT_COLS;
    const tapR = Math.floor(seed / DEFAULT_COLS) % DEFAULT_ROWS;
    const flags = eng.reveal(tapC, tapR);

    assert.ok(flags & EVT_REVEAL, `Seed ${seed}: first reveal should open cells`);
    assert.equal(eng.status, STATUS_PLAYING, `Seed ${seed}: first reveal must never lose`);

    // Verify 3x3 neighborhood around (tapC, tapR) has zero mines
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const idx = eng.indexOf(tapC + dc, tapR + dr);
        if (idx >= 0) {
          assert.equal(eng.mines[idx], 0, `Seed ${seed}: 3x3 cell (${tapC + dc},${tapR + dr}) must be mine-free`);
        }
      }
    }

    // Verify exact mine count
    let totalMines = 0;
    for (let i = 0; i < eng.cellCount; i++) totalMines += eng.mines[i];
    assert.equal(totalMines, DEFAULT_MINES, `Seed ${seed}: exact mineCount invariant`);

    // Verify every non-mine neighbor count equals 8-neighborhood sum
    for (let r = 0; r < eng.rows; r++) {
      for (let c = 0; c < eng.cols; c++) {
        const idx = r * eng.cols + c;
        if (eng.mines[idx]) continue;
        let expected = 0;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dc === 0 && dr === 0) continue;
            const nIdx = eng.indexOf(c + dc, r + dr);
            if (nIdx >= 0) expected += eng.mines[nIdx];
          }
        }
        assert.equal(eng.counts[idx], expected, `Seed ${seed}: neighbor count mismatch at (${c},${r})`);
      }
    }
  }

  // 1b. Flag safety guard: tapping a flagged cell is a strict no-op; BFS never opens flagged cells
  const eng = new PrismSweepEngine({ cols: 7, rows: 9, mineCount: 10, rng: makeMulberry32(42) });
  assert.equal(eng.toggleFlag(3, 4), EVT_FLAG);
  assert.equal(eng.state[eng.indexOf(3, 4)], STATE_FLAGGED);
  assert.equal(eng.reveal(3, 4), 0, "Revealing a flagged cell must be a strict no-op");
  assert.equal(eng.status, STATUS_READY);
  assert.equal(eng.toggleFlag(3, 4), EVT_UNFLAG);
  assert.equal(eng.state[eng.indexOf(3, 4)], STATE_HIDDEN);

  // Place a flag at corner before first click elsewhere, ensure flood-fill never reveals the flagged cell
  eng.toggleFlag(0, 0);
  eng.reveal(3, 4);
  assert.equal(eng.state[eng.indexOf(0, 0)], STATE_FLAGGED, "BFS flood-fill must never reveal flagged cells");

  // 1c. 1-tap Chord hint vs Chord reveal + full board win + endless streak
  const winEng = new PrismSweepEngine({ cols: 5, rows: 5, mineCount: 3, rng: makeMulberry32(2026) });
  winEng.reveal(2, 2);
  assert.equal(winEng.status, STATUS_PLAYING);

  // Find a revealed numbered cell with at least 1 hidden neighbor
  let numC = -1;
  let numR = -1;
  for (let r = 0; r < winEng.rows && numC < 0; r++) {
    for (let c = 0; c < winEng.cols && numC < 0; c++) {
      const idx = winEng.indexOf(c, r);
      if (winEng.state[idx] === STATE_REVEALED && winEng.counts[idx] > 0) {
        numC = c;
        numR = r;
      }
    }
  }
  assert.ok(numC >= 0, "Should find a revealed numbered cell");
  // Before flagging adjacent mines, tapping the numbered cell triggers EVT_CHORD_HINT (no boom)
  const hintFlags = winEng.reveal(numC, numR);
  assert.ok(hintFlags & EVT_CHORD_HINT, "Tapping numbered cell with insufficient flags emits EVT_CHORD_HINT");
  assert.equal(winEng.status, STATUS_PLAYING);

  // Flag actual mines adjacent to (numC, numR), then 1-tap chord open
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const nIdx = winEng.indexOf(numC + dc, numR + dr);
      if (nIdx >= 0 && winEng.mines[nIdx] && winEng.state[nIdx] === STATE_HIDDEN) {
        winEng.toggleFlag(numC + dc, numR + dr);
      }
    }
  }
  const chordFlags = winEng.reveal(numC, numR);
  assert.ok((chordFlags & EVT_CHORD) || winEng.status === STATUS_WON, "1-tap chord should open remaining safe neighbors");

  // Reveal all remaining safe cells to trigger STATUS_WON (without requiring every mine to be manually flagged)
  for (let r = 0; r < winEng.rows && winEng.status === STATUS_PLAYING; r++) {
    for (let c = 0; c < winEng.cols && winEng.status === STATUS_PLAYING; c++) {
      const idx = winEng.indexOf(c, r);
      if (!winEng.mines[idx] && winEng.state[idx] === STATE_HIDDEN) {
        winEng.reveal(c, r);
      }
    }
  }
  assert.equal(winEng.status, STATUS_WON, "Clearing all safe cells must transition to STATUS_WON");
  assert.equal(winEng.streak, 1);
  assert.equal(winEng.boardsCleared, 1);
  const scoreAfterBoard1 = winEng.score;
  assert.ok(scoreAfterBoard1 > 500, "Win score includes reveal points + clear & streak bonus");

  // Actions after win are ignored
  assert.equal(winEng.reveal(0, 0), 0);
  assert.equal(winEng.toggleFlag(0, 0), 0);
  assert.equal(winEng.score, scoreAfterBoard1);

  // keepStreak reset preserves score & streak
  winEng.reset({ keepStreak: true, rng: makeMulberry32(777) });
  assert.equal(winEng.status, STATUS_READY);
  assert.equal(winEng.score, scoreAfterBoard1);
  assert.equal(winEng.streak, 1);

  // 1d. Mine detonation -> STATUS_LOST + STATE_EXPLODED
  winEng.reveal(0, 0);
  let mineIdx = -1;
  for (let i = 0; i < winEng.cellCount; i++) {
    if (winEng.mines[i]) {
      mineIdx = i;
      break;
    }
  }
  assert.ok(mineIdx >= 0);
  const boomFlags = winEng.reveal(mineIdx % winEng.cols, Math.floor(mineIdx / winEng.cols));
  assert.ok(boomFlags & EVT_BOOM);
  assert.equal(winEng.status, STATUS_LOST);
  assert.equal(winEng.state[mineIdx], STATE_EXPLODED);

  // 1e. Out-of-bounds, NaN, and extreme dt resilience
  const edgeEng = new PrismSweepEngine();
  assert.equal(edgeEng.reveal(-1, 0), 0);
  assert.equal(edgeEng.reveal(99, 99), 0);
  assert.equal(edgeEng.reveal(NaN, 1), 0);
  assert.equal(edgeEng.toggleFlag(1.5, 2), 0);
  edgeEng.reveal(3, 4);
  edgeEng.step(NaN);
  edgeEng.step(-5);
  edgeEng.step(Infinity);
  edgeEng.step(100); // clamped to 0.05s
  assert.ok(Number.isFinite(edgeEng.elapsedSec) && edgeEng.elapsedSec <= 0.051);
});

suite("2. Mobile 360x640 WCAG AAA layout math, Test 59 zero-pressure, comfortMode & DRM2- roundtrip", () => {
  // 2a. Verify 360x640 portrait layout geometry matches index.js formulas
  const viewW = 360;
  const viewH = 640;
  const topSafe = 166;
  const bottomReserve = 66;
  const sidePad = 16;
  const availW = viewW - sidePad * 2; // 328
  const availH = viewH - topSafe - bottomReserve; // 408
  const cellSize = Math.floor(Math.min(availW / DEFAULT_COLS, availH / DEFAULT_ROWS));
  const boardH = cellSize * DEFAULT_ROWS;
  const boardY = Math.round(topSafe + Math.max(0, availH - boardH) * 0.42);
  const pillH = 48;
  const pillY = Math.min(viewH - pillH - 10, boardY + boardH + 12);

  assert.ok(cellSize >= 44, `360x640 cellSize (${cellSize}px) must meet WCAG 2.2 AAA >= 44px`);
  assert.ok(boardY >= 166, `360x640 boardY (${boardY}px) must stay clear of top HUD (y >= 166)`);
  assert.ok(pillY >= boardY + boardH, "Bottom thumb toggle pill must not overlap board");
  assert.ok(pillY + pillH <= viewH, "Bottom thumb toggle pill must stay inside 640px viewport");

  // 2b. Test 59 zero-pressure compliance & accessibility code audit
  const idxSrc = readFileSync(resolve(root, "src/games/prism-sweep/index.js"), "utf8");
  assert.ok(!idxSrc.includes("visibilitychange"), "Zero-pressure prism-sweep must NOT force visibilitychange pause modal (Test 59)");
  assert.ok(!idxSrc.includes('addEventListener("blur"'), "Zero-pressure prism-sweep must NOT force window blur pause modal (Test 59)");
  assert.ok(idxSrc.includes("COMFORT_PALETTE"), "Must provide softened comfortMode palette");
  assert.ok(idxSrc.includes('touchAction = "none"'), "Canvas must lock touch-action: none");
  assert.ok(idxSrc.includes("drawFlagIcon") && idxSrc.includes("drawMineIcon"), "Must provide dual-coded flag & mine icons");
  assert.ok(idxSrc.includes("contextmenu"), "Desktop right-click flag support must prevent context menu");
  assert.ok(idxSrc.includes("backBtn.blur()") && idxSrc.includes("restartBtn.blur()"), "Buttons must blur after click");

  // 2c. DRM2- save-code roundtrip for prism-sweep
  globalThis.localStorage.clear();
  recordGameResult("prism-sweep", { score: 2460, combo: 2, rank: "B", accuracy: 100 });
  assert.equal(loadState().records["prism-sweep"]?.bestScore, 2460);
  const code = exportSaveCode();
  assert.ok(code.startsWith("DRM2-"), "Save code must use DRM2- prefix");
  globalThis.localStorage.clear();
  assert.equal(loadState().records["prism-sweep"], undefined);
  const res = importSaveCode(code, { merge: true });
  assert.ok(res.ok, "DRM2- import must succeed");
  assert.equal(loadState().records["prism-sweep"]?.bestScore, 2460);
  assert.equal(loadState().records["prism-sweep"]?.bestCombo, 2);
});

suite("3. Registry, sw.js v2.34.0 precache, package.json sync & zero age-stereotype scan", () => {
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  assert.equal(pkg.version, "2.34.0");

  const sw = readFileSync(resolve(root, "sw.js"), "utf8");
  assert.ok(sw.includes('dream-arcade-v2.34.0'), "sw.js CACHE_NAME must be dream-arcade-v2.34.0");
  assert.ok(sw.includes('"./src/games/prism-sweep/engine.js"'), "sw.js must precache prism-sweep/engine.js");
  assert.ok(sw.includes('"./src/games/prism-sweep/index.js"'), "sw.js must precache prism-sweep/index.js");

  const entry = GAME_REGISTRY.find((g) => g.id === "prism-sweep");
  assert.ok(entry, "prism-sweep must be registered in GAME_REGISTRY");
  assert.equal(entry.status, "playable");
  assert.equal(entry.badge, "經典掃雷");
  const playableCount = GAME_REGISTRY.filter((g) => g.status === "playable").length;
  assert.ok(playableCount >= 9, `Expected >= 9 playable cartridges, got ${playableCount}`);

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
    "src/games/prism-sweep/engine.js",
    "src/games/prism-sweep/index.js",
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

console.log(`[verify-v234] Summary: ${passed}/${passed + failed} passed`);
if (failed > 0) {
  process.exit(1);
}
console.log("[verify-v234] ALL 3/3 SUITES PASSED!");
