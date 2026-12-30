import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  WORLD_W,
  WORLD_H,
  BOARD_X,
  BOARD_Y,
  BOARD_SIZE,
  STATE_PLAYING,
  STATE_CLEARED,
  EVT_STEP,
  EVT_BACKTRACK,
  EVT_CUT,
  EVT_CONNECT,
  EVT_CLEAR,
  LEVELS_5X5,
  LEVELS_6X6,
  getCellMetrics,
  validateLevel,
  PrismFlowEngine,
} from "../src/games/prism-flow/engine.js";
import { GAME_REGISTRY } from "../src/games/registry.js";
import { exportSaveCode, importSaveCode } from "../src/core/storage.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

console.log("=== Dream 2.0 v2.56.0 PRISM FLOW Verification Suite ===");

// 1. Validate all curated 5x5 and 6x6 levels (100% full-grid Hamiltonian partitions)
assert.equal(LEVELS_5X5.length, 12, "Must have 12 curated 5x5 levels");
assert.equal(LEVELS_6X6.length, 12, "Must have 12 curated 6x6 levels");
for (let i = 0; i < LEVELS_5X5.length; i++) {
  assert.equal(validateLevel(LEVELS_5X5[i], 5), true, `5x5 level ${i} must be valid full-grid partition`);
}
for (let i = 0; i < LEVELS_6X6.length; i++) {
  assert.equal(validateLevel(LEVELS_6X6[i], 6), true, `6x6 level ${i} must be valid full-grid partition`);
}
console.log("[PASS] All 24 curated 5x5 & 6x6 levels verified as 100% full-grid disjoint orthogonal partitions");

// 2. Portrait safe zone & WCAG 2.2 AAA touch targets (>= 44px)
assert.equal(WORLD_W, 360);
assert.equal(WORLD_H, 640);
assert.ok(BOARD_Y >= 166, `Board must start inside portrait safe zone (y >= 166), got ${BOARD_Y}`);
assert.ok(BOARD_X >= 0 && BOARD_X + BOARD_SIZE <= WORLD_W, "Board must fit horizontally inside 360px");
const m5 = getCellMetrics(5);
const m6 = getCellMetrics(6);
assert.ok(m5.cellSize >= 60, `5x5 cell size must be >= 60px, got ${m5.cellSize}`);
assert.ok(m6.cellSize >= 52, `6x6 cell size must be >= 52px (WCAG AAA >= 44px), got ${m6.cellSize}`);
console.log(`[PASS] Portrait safe zone & WCAG AAA touch targets verified (5x5=${m5.cellSize.toFixed(1)}px, 6x6=${m6.cellSize.toFixed(1)}px)`);

// 3. Full headless gameplay: drag connect, backtrack, cross-path cut, tap-clear, and full-board clear
for (const size of [5, 6]) {
  const eng = new PrismFlowEngine(size, 4242);
  assert.equal(eng.gridSize, size);
  assert.equal(eng.state, STATE_PLAYING);

  // Test backtrack & tap-clear on pair 0
  const sol0 = eng.solutionPaths[0];
  assert.equal(eng.beginDrag(sol0[0]), true, "Begin drag on endpoint 0");
  assert.equal(eng.moveDrag(sol0[1]), true, "Step to cell 1");
  assert.equal(eng.moveDrag(sol0[2]), true, "Step to cell 2");
  assert.equal(eng.pairLens[0], 3);
  assert.equal(eng.moveDrag(sol0[1]), true, "Backtrack to cell 1");
  assert.equal(eng.pairLens[0], 2);
  let sawBacktrack = false;
  for (let i = 0; i < eng.eventCount; i++) {
    if (eng.evtType[i] === EVT_BACKTRACK) sawBacktrack = true;
  }
  assert.equal(sawBacktrack, true, "Must emit EVT_BACKTRACK");
  eng.endDrag();
  assert.equal(eng.pairLens[0], 2);

  // Tap endpoint again without moving -> clears path cleanly
  assert.equal(eng.beginDrag(sol0[0]), true);
  eng.endDrag();
  assert.equal(eng.pairLens[0], 0, "Tap on filled endpoint must clear path");

  // Solve entire board via solutionPaths
  eng.clearEvents();
  for (let p = 0; p < eng.pairCount; p++) {
    const seg = eng.solutionPaths[p];
    assert.equal(eng.beginDrag(seg[0]), true, `Start pair ${p}`);
    for (let k = 1; k < seg.length; k++) {
      assert.equal(eng.moveDrag(seg[k]), true, `Step pair ${p} -> ${k}`);
    }
    eng.endDrag();
  }
  assert.equal(eng.state, STATE_CLEARED, `${size}x${size} board must clear when all pairs fill grid`);
  assert.equal(eng.boardsCleared, 1);
  assert.equal(eng.streak, 1);
  assert.ok(eng.score > 0, "Score must increase on board clear");

  let sawConnect = false;
  let sawClear = false;
  for (let i = 0; i < eng.eventCount; i++) {
    if (eng.evtType[i] === EVT_CONNECT) sawConnect = true;
    if (eng.evtType[i] === EVT_CLEAR) sawClear = true;
  }
  assert.equal(sawConnect, true, "Must emit EVT_CONNECT");
  assert.equal(sawClear, true, "Must emit EVT_CLEAR");

  // Next board + D4 transform validity
  eng.nextBoard();
  assert.equal(eng.state, STATE_PLAYING);
  assert.equal(eng.levelIndex, 1);
}
console.log("[PASS] 5x5 & 6x6 drag-connect, backtrack, tap-clear, and full-grid completion verified");

// 4. Cross-path cutting test
{
  const eng = new PrismFlowEngine(5, 777);
  const sol0 = eng.solutionPaths[0];
  const sol1 = eng.solutionPaths[1];
  // Draw pair 0 partway
  eng.beginDrag(sol0[0]);
  eng.moveDrag(sol0[1]);
  eng.moveDrag(sol0[2]);
  eng.endDrag();

  // Find a cell in sol0 (non-endpoint, e.g. sol0[1]) and check if any neighbor is reachable by another pair,
  // or directly build a path from pair 1 to cut sol0[1] if adjacent.
  // Guaranteed synthetic cut check via BFS from epA[1] to sol0[1] avoiding endpoints:
  const target = sol0[1];
  const n = 5;
  let cutRoute = null;
  let cutterPair = -1;
  for (let p = 1; p < eng.pairCount && !cutRoute; p++) {
    for (const start of [eng.epA[p], eng.epB[p]]) {
      const q = [[start]];
      const vis = new Set([start]);
      while (q.length && !cutRoute) {
        const curPath = q.shift();
        const u = curPath[curPath.length - 1];
        if (u === target) { cutRoute = curPath; cutterPair = p; break; }
        const r = (u / n) | 0, c = u % n;
        for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
          const nr = r + dr, nc = c + dc;
          if (nr < 0 || nr >= n || nc < 0 || nc >= n) continue;
          const v = nr * n + nc;
          if (vis.has(v)) continue;
          if (v !== target && eng.endpointAt[v] !== -1) continue;
          vis.add(v);
          q.push([...curPath, v]);
        }
      }
      if (cutRoute) break;
    }
  }
  assert.ok(cutRoute && cutRoute.length >= 2, "Must find valid route to cut pair 0");
  eng.clearEvents();
  eng.beginDrag(cutRoute[0]);
  for (let i = 1; i < cutRoute.length; i++) {
    assert.equal(eng.moveDrag(cutRoute[i]), true);
  }
  eng.endDrag();
  assert.equal(eng.ownerAt[target], cutterPair, "Cutting pair must take ownership of crossed cell");
  assert.equal(eng.pairLens[0], 1, "Cut pair must be trimmed cleanly before cut cell");
  let sawCut = false;
  for (let i = 0; i < eng.eventCount; i++) {
    if (eng.evtType[i] === EVT_CUT) sawCut = true;
  }
  assert.equal(sawCut, true, "Must emit EVT_CUT");
}
console.log("[PASS] Cross-path cutting & clean trimming verified");

// 5. Registry, Service Worker, Package Version & Test 59 Compliance
const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
assert.equal(playable.length, 31, `Expected 31 playable cartridges, got ${playable.length}`);
const entry = GAME_REGISTRY.find((g) => g.id === "prism-flow");
assert.ok(entry, "prism-flow must exist in GAME_REGISTRY");
assert.equal(entry.title, "星流連線");
assert.equal(entry.enTitle, "PRISM FLOW");

const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
assert.equal(pkg.version, "2.56.0", "package.json version must be 2.56.0");

const swSrc = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
assert.ok(swSrc.includes('dream-arcade-v2.56.0'), "sw.js CACHE_NAME must be dream-arcade-v2.56.0");
assert.ok(swSrc.includes("./src/games/prism-flow/engine.js"), "sw.js must precache prism-flow/engine.js");
assert.ok(swSrc.includes("./src/games/prism-flow/index.js"), "sw.js must precache prism-flow/index.js");

const uiSrc = fs.readFileSync(path.join(rootDir, "src/games/prism-flow/index.js"), "utf8");
assert.ok(!uiSrc.includes("visibilitychange"), "Test 59: zero-pressure puzzle must NOT bind visibilitychange pause modal");
assert.ok(!uiSrc.includes('addEventListener("blur"'), "Test 59: zero-pressure puzzle must NOT bind window.blur pause modal");
assert.ok(uiSrc.includes('data-ui-control="1"'), "Buttons must carry data-ui-control=1");
assert.ok(uiSrc.includes("btn.blur()"), "Click handler must blur pointer-clicked buttons");
assert.ok(uiSrc.includes("cancelAnimationFrame"), "destroy() must cancel RAF");

// 6. DRM2- Save Code Compatibility
const sampleState = {
  version: 2,
  settings: { muted: false, comfortMode: false, beatMode: "3k" },
  records: {
    "prism-flow": { bestScore: 685, bestCombo: 4, rank: "A", plays: 3 },
  },
};
const code = exportSaveCode(sampleState);
assert.ok(code.startsWith("DRM2-"), "Save code must start with DRM2-");
const imported = importSaveCode(code);
assert.equal(imported.ok, true, "DRM2- import must succeed");
assert.equal(imported.state.records["prism-flow"].bestScore, 685);
assert.equal(imported.state.records["prism-flow"].bestCombo, 4);

// 7. Zero Age Stereotypes Check
const forbidden = /(小朋友|兒童|銀髮|長輩|老人|青年組|年輕人|小孩|孩童|幼童|高齡|樂齡)/;
const filesToScan = [
  "src/games/prism-flow/engine.js",
  "src/games/prism-flow/index.js",
  "src/games/registry.js",
  "package.json",
  "sw.js",
  "README.md",
];
for (const rel of filesToScan) {
  const txt = fs.readFileSync(path.join(rootDir, rel), "utf8");
  assert.equal(forbidden.test(txt), false, `Forbidden age stereotype found in ${rel}`);
}

console.log("[PASS] Registry (31 playable), SW precache, Test 59, DRM2- roundtrip, and zero age stereotypes verified");
console.log("=== ALL v2.56.0 PRISM FLOW CHECKS PASSED ===");
