/**
 * Dream 2.0 v2.59.0 — Dual-Track Verification:
 *   Track 1: PRISM REVERSI (34th Playable Cartridge, 6×6 Portrait Othello, Test 59)
 *   Track 2: Full-Hall 34-Cartridge AudioEngine & FeelKit Real API Signature Guard
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  WORLD_W,
  WORLD_H,
  SAFE_TOP,
  GRID_SIZE,
  CELL_COUNT,
  CELL_PX,
  BOARD_Y,
  PLAYER,
  AI,
  STATE_PLAYING,
  STATE_GAME_OVER,
  DIFF_RELAXED,
  DIFF_STANDARD,
  DIFF_CHALLENGE,
  EVT_PLAYER_MOVE,
  EVT_AI_MOVE,
  PrismReversiEngine,
} from "../src/games/prism-reversi/engine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const AGE_RE = /(小朋友|兒童|銀髮|長輩|老人|青年組|年輕人|小孩|孩童|幼童|高齡|樂齡)/;

console.log("[verify-v259] Running Dual-Track Verification (PRISM REVERSI + 34-Cartridge Core API Guard)...");

// === TRACK 1: PRISM REVERSI (34th Playable Cartridge) ===
assert.equal(WORLD_W, 360);
assert.equal(WORLD_H, 640);
assert.equal(GRID_SIZE, 6);
assert.equal(CELL_COUNT, 36);
assert.ok(CELL_PX >= 44, `CELL_PX (${CELL_PX}) must meet WCAG 2.2 AAA >= 44px`);
assert.ok(BOARD_Y >= SAFE_TOP, `BOARD_Y (${BOARD_Y}) must be >= SAFE_TOP (${SAFE_TOP})`);

// 1. Initial 6×6 state & 4 legal opening moves
{
  const eng = new PrismReversiEngine(0, DIFF_STANDARD);
  assert.equal(eng.playerCount, 2);
  assert.equal(eng.aiCount, 2);
  assert.equal(eng.turn, PLAYER);
  let legalCount = 0;
  for (let i = 0; i < CELL_COUNT; i++) {
    if (eng.legalFlips[i] > 0) legalCount++;
  }
  assert.equal(legalCount, 4, "Standard Reversi opening must have exactly 4 legal moves");
}

// 2. Player move flips opponent disc, switches to AI, and AI executes valid counter-move
{
  const eng = new PrismReversiEngine(0, DIFF_STANDARD);
  eng.setSeed(20261230);
  // (1, 2) = idx 8 flips (2, 2)
  assert.equal(eng.playAt(1 * GRID_SIZE + 2), true);
  assert.equal(eng.playerCount, 4);
  assert.equal(eng.aiCount, 1);
  assert.equal(eng.turn, AI);

  // Advance past AI thinking delay
  for (let f = 0; f < 30; f++) eng.step(1 / 60);
  assert.equal(eng.turn, PLAYER);
  assert.ok(eng.aiCount >= 2, "AI must place a disc and flip at least 1 player disc");

  const count = eng.consumeEvents();
  let sawPlayer = false;
  let sawAi = false;
  for (let i = 0; i < count; i++) {
    if (eng.eventTypes[i] === EVT_PLAYER_MOVE) sawPlayer = true;
    if (eng.eventTypes[i] === EVT_AI_MOVE) sawAi = true;
  }
  assert.ok(sawPlayer && sawAi, "Both player and AI move events must be emitted");
}

// 3. Full simulated 6×6 match plays to clean STATE_GAME_OVER across all 3 AI difficulties
for (const diff of [DIFF_RELAXED, DIFF_STANDARD, DIFF_CHALLENGE]) {
  const eng = new PrismReversiEngine(0, diff);
  eng.setSeed(1000 + diff * 77);
  let guard = 0;
  while (eng.state === STATE_PLAYING && guard < 120) {
    guard++;
    if (eng.turn === PLAYER) {
      let chosen = -1;
      for (let i = 0; i < CELL_COUNT; i++) {
        if (eng.legalFlips[i] > 0) {
          chosen = i;
          break;
        }
      }
      assert.ok(chosen >= 0, "Player turn must have at least 1 legal move");
      assert.equal(eng.playAt(chosen), true);
    } else {
      assert.equal(eng.executeAiTurn(), true);
    }
  }
  assert.equal(eng.state, STATE_GAME_OVER, `Match at diff=${diff} must reach STATE_GAME_OVER cleanly`);
  assert.ok(eng.playerCount + eng.aiCount <= CELL_COUNT);
}

// 4. Test 59 zero-pressure compliance & zero age stereotypes on prism-reversi
const revEngineSrc = fs.readFileSync(path.join(ROOT, "src/games/prism-reversi/engine.js"), "utf8");
const revIndexSrc = fs.readFileSync(path.join(ROOT, "src/games/prism-reversi/index.js"), "utf8");
assert.ok(!revIndexSrc.includes('addEventListener("visibilitychange"'), "Test 59 zero-pressure game must NOT mount visibilitychange pause");
assert.ok(!revIndexSrc.includes('addEventListener("blur"'), "Test 59 zero-pressure game must NOT mount window blur pause");
assert.ok(revIndexSrc.includes('data-ui-control="1"'));
assert.ok(revIndexSrc.includes(".blur()"));
assert.ok(revIndexSrc.includes("cancelAnimationFrame"));
assert.ok(!AGE_RE.test(revEngineSrc), "prism-reversi engine.js must contain zero age stereotypes");
assert.ok(!AGE_RE.test(revIndexSrc), "prism-reversi index.js must contain zero age stereotypes");

// === TRACK 2: FULL-HALL 34-CARTRIDGE AUDIO & FEELKIT REAL API SIGNATURE GUARD ===
const audioSrc = fs.readFileSync(path.join(ROOT, "src/core/audio-engine.js"), "utf8");
const feelSrc = fs.readFileSync(path.join(ROOT, "src/core/feel-kit.js"), "utf8");
const realAudioMethods = new Set([...audioSrc.matchAll(/^\s{2}([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/gm)].map((m) => m[1]));
const realFeelMethods = new Set([...feelSrc.matchAll(/^\s{2}([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/gm)].map((m) => m[1]));

const gamesDir = path.join(ROOT, "src/games");
const cartridgeDirs = fs
  .readdirSync(gamesDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

assert.equal(cartridgeDirs.length, 34, `Expected 34 cartridge directories, found ${cartridgeDirs.length}`);

const apiErrors = [];
for (const cid of cartridgeDirs) {
  const idxPath = path.join(gamesDir, cid, "index.js");
  if (!fs.existsSync(idxPath)) continue;
  const src = fs.readFileSync(idxPath, "utf8");
  for (const m of src.matchAll(/\baudio\??\.([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/g)) {
    if (!realAudioMethods.has(m[1])) {
      apiErrors.push(`${cid}: unknown audio.${m[1]}()`);
    }
  }
  for (const m of src.matchAll(/\bfeel\??\.([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/g)) {
    if (!realFeelMethods.has(m[1])) {
      apiErrors.push(`${cid}: unknown feel.${m[1]}()`);
    }
  }
}
assert.equal(
  apiErrors.length,
  0,
  `Full-hall Core API Signature Guard failed:\n  - ${apiErrors.join("\n  - ")}`
);

// 5. Version, registry & sw.js sync
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const swSrc = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
const regSrc = fs.readFileSync(path.join(ROOT, "src/games/registry.js"), "utf8");
assert.equal(pkg.version, "2.59.0");
assert.ok(swSrc.includes('const CACHE_NAME = "dream-arcade-v2.59.0";'));
assert.ok(swSrc.includes("./src/games/prism-reversi/engine.js"));
assert.ok(swSrc.includes("./src/games/prism-reversi/index.js"));
assert.ok(regSrc.includes('id: "prism-reversi"'));

console.log("[verify-v259] ALL CHECKS PASSED (PRISM REVERSI + 34-Cartridge Core API Guard 0 errors).");
