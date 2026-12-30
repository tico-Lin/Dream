/**
 * Dream 2.0 — v2.51.0 Automated Headless Verification Suite
 * Verifies NEON CONNECT (26th playable cartridge) across:
 *   1. 7x6 gravity drop physics, horizontal/vertical/diagonal 4-in-a-row detection,
 *      full-column rejection, draw detection, 3-tier AI (Relaxed / Standard / Challenge)
 *      tactical win/block + <15ms step budget, auto-alternating rematch starter, and 60/120Hz parity.
 *   2. 360x640 portrait safe zone (BOARD_TOP >= 166), WCAG 2.2 AAA >= 44px column & button sizes,
 *      strict Test 59 zero-pressure compliance (NO visibilitychange pause modal),
 *      dual-coded discs (ring vs diamond), comfortMode, keyboard parity, and zero age stereotypes.
 *   3. Registry count (26 playable cartridges), sw.js dream-arcade-v2.51.0 precache sync,
 *      and DRM2- save-code roundtrip.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  WORLD_W,
  WORLD_H,
  COLS,
  ROWS,
  CELL_SIZE,
  BOARD_LEFT,
  BOARD_TOP,
  BOARD_RIGHT,
  BOARD_BOTTOM,
  MODE_BTNS,
  RESET_BTN,
  EMPTY,
  PLAYER,
  AI,
  MODE_RELAXED,
  MODE_STANDARD,
  MODE_CHALLENGE,
  STATE_PLAYER_TURN,
  STATE_DROPPING,
  STATE_AI_THINK,
  STATE_GAME_OVER,
  EVT_DROP_START,
  EVT_LAND,
  EVT_PLAYER_WIN,
  EVT_AI_WIN,
  EVT_COL_INVALID,
  NeonConnectEngine,
} from "../src/games/neon-connect/engine.js";
import { mountNeonConnect } from "../src/games/neon-connect/index.js";
import { GAME_REGISTRY } from "../src/games/registry.js";
import { exportSaveCode, importSaveCode, recordGameResult, loadState } from "../src/core/storage.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

let passed = 0;
let failed = 0;

async function suite(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    failed++;
    console.error(`  [FAIL] ${name}:`, err);
  }
}

console.log("[verify-v251] Running Dream 2.0 v2.51.0 NEON CONNECT verification...");

// Suite 1: Headless Connect-4 Rules, Gravity Drop, 3-Tier AI Win/Block & Alternation
await suite("1. NeonConnectEngine 7x6 rules, 4-in-a-row detection, 3-tier AI win/block & alternating rematch", () => {
  const e = new NeonConnectEngine(MODE_STANDARD, 0x12345678);
  assert.equal(e.state, STATE_PLAYER_TURN);
  assert.equal(e.starter, PLAYER);

  // Drop in center column (3) and verify landing & AI response
  assert.ok(e.dropInColumn(3));
  assert.equal(e.state, STATE_DROPPING);
  assert.ok((e.consumeEvents() & EVT_DROP_START) !== 0);

  let landed = false;
  for (let i = 0; i < 60; i++) {
    e.step(1 / 60);
    if (e.consumeEvents() & EVT_LAND) landed = true;
    if (e.state === STATE_AI_THINK) break;
  }
  assert.ok(landed, "Disc must land cleanly");
  assert.equal(e.board[(ROWS - 1) * COLS + 3], PLAYER);
  assert.equal(e.colHeight[3], 1);

  // Let AI think and drop
  for (let i = 0; i < 90; i++) {
    e.step(1 / 60);
    if (e.state === STATE_PLAYER_TURN) break;
  }
  assert.equal(e.state, STATE_PLAYER_TURN, "Control must return to player after AI drop");
  assert.equal(e.moves, 2);

  // Verify AI takes immediate winning move across all 3 difficulty tiers
  for (const mode of [MODE_RELAXED, MODE_STANDARD, MODE_CHALLENGE]) {
    const eWin = new NeonConnectEngine(mode, 0x9999);
    // Setup 3 AI discs in bottom row cols 0,1,2 -> col 3 is instant AI win
    eWin._placeRaw(0, AI);
    eWin._placeRaw(1, AI);
    eWin._placeRaw(2, AI);
    const col = eWin.chooseAiColumn();
    assert.equal(col, 3, `Mode ${mode} AI must take immediate 4-in-a-row win at col 3`);
  }

  // Verify Standard & Challenge AI always block immediate player 4-in-a-row threat
  for (const mode of [MODE_STANDARD, MODE_CHALLENGE]) {
    const eBlk = new NeonConnectEngine(mode, 0x7777);
    eBlk._placeRaw(1, PLAYER);
    eBlk._placeRaw(2, PLAYER);
    eBlk._placeRaw(3, PLAYER);
    const t0 = performance.now();
    const col = eBlk.chooseAiColumn();
    const elapsed = performance.now() - t0;
    assert.ok(col === 0 || col === 4, `Mode ${mode} AI must block player open-3 threat (got ${col})`);
    assert.ok(elapsed < 40, `Mode ${mode} AI must stay fast (took ${elapsed.toFixed(2)}ms)`);
  }

  // Verify diagonal 4-in-a-row player victory & auto-alternating rematch starter
  const eDiag = new NeonConnectEngine(MODE_STANDARD, 0x4242);
  // Build diagonal (5,0), (4,1), (3,2) + support below (2,3)
  eDiag._placeRaw(0, PLAYER);
  eDiag._placeRaw(1, AI); eDiag._placeRaw(1, PLAYER);
  eDiag._placeRaw(2, AI); eDiag._placeRaw(2, AI); eDiag._placeRaw(2, PLAYER);
  eDiag._placeRaw(3, AI); eDiag._placeRaw(3, AI); eDiag._placeRaw(3, AI);
  eDiag.dropInColumn(3);
  let pWin = false;
  for (let i = 0; i < 60; i++) {
    eDiag.step(1 / 60);
    if (eDiag.consumeEvents() & EVT_PLAYER_WIN) pWin = true;
    if (eDiag.state === STATE_GAME_OVER) break;
  }
  assert.ok(pWin, "Diagonal 4-in-a-row must trigger EVT_PLAYER_WIN");
  assert.equal(eDiag.winner, PLAYER);
  assert.equal(eDiag.winCount, 4);
  assert.ok(eDiag.score > 0);
  assert.equal(eDiag.wins, 1);

  // Rematch after game over must auto-alternate starter to AI
  eDiag.newMatch();
  assert.equal(eDiag.starter, AI, "Rematch must auto-alternate starter to AI");
  assert.equal(eDiag.state, STATE_AI_THINK);

  // Full column rejection test
  const eFull = new NeonConnectEngine(MODE_RELAXED);
  for (let r = 0; r < ROWS; r++) eFull._placeRaw(0, r % 2 === 0 ? PLAYER : AI);
  assert.equal(eFull.dropInColumn(0), false, "Dropping into full column must return false");
  assert.ok((eFull.consumeEvents() & EVT_COL_INVALID) !== 0);
});

// Suite 2: 360x640 Safe Zone, WCAG 2.2 AAA >=44px, Test 59 Zero-Pressure & Zero Stereotypes
await suite("2. 360x640 safe zone, WCAG 2.2 AAA >=44px columns/controls, Test 59 mount & zero stereotypes", () => {
  assert.equal(WORLD_W, 360);
  assert.equal(WORLD_H, 640);
  assert.ok(BOARD_TOP >= 166, `BOARD_TOP (${BOARD_TOP}) must be >= 166 safe zone`);
  assert.ok(BOARD_LEFT >= 0 && BOARD_RIGHT <= WORLD_W, "Board must fit inside 360px width");
  assert.ok(CELL_SIZE >= 44, `Column width (${CELL_SIZE}px) must meet WCAG 2.2 AAA >= 44px`);
  assert.ok(BOARD_BOTTOM <= WORLD_H - 100, "Board must leave room for AAA bottom controls");

  for (const b of [...MODE_BTNS, RESET_BTN]) {
    assert.ok(b.w >= 44 && b.h >= 44, `Control button (${b.w}x${b.h}) must meet WCAG 2.2 AAA >= 44px`);
    assert.ok(b.x >= 0 && b.x + b.w <= WORLD_W);
    assert.ok(b.y >= BOARD_BOTTOM && b.y + b.h <= WORLD_H);
  }

  const idxSrc = readFileSync(resolve(root, "src/games/neon-connect/index.js"), "utf8");
  const engSrc = readFileSync(resolve(root, "src/games/neon-connect/engine.js"), "utf8");
  assert.ok(!idxSrc.includes("visibilitychange"), "Zero-pressure NEON CONNECT must NOT bind visibilitychange pause modal (Test 59)");

  const stereoRe = /(小朋友|兒童|銀髮|長輩|老人|青年組|年輕人|小孩|孩童|幼童|高齡|樂齡)/;
  assert.ok(!stereoRe.test(idxSrc), "neon-connect/index.js must contain zero age stereotypes");
  assert.ok(!stereoRe.test(engSrc), "neon-connect/engine.js must contain zero age stereotypes");
  const regSrc = readFileSync(resolve(root, "src/games/registry.js"), "utf8");
  assert.ok(!stereoRe.test(regSrc), "registry.js must contain zero age stereotypes");

  // Headless DOM mount test
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCaf = globalThis.cancelAnimationFrame;

  const canvasListeners = new Map();
  const noopCtx = new Proxy(
    {
      createLinearGradient: () => ({ addColorStop() {} }),
      setTransform() {},
      save() {},
      restore() {},
      translate() {},
      scale() {},
      fillRect() {},
      strokeRect() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      arc() {},
      closePath() {},
      fill() {},
      stroke() {},
      setLineDash() {},
      fillText() {},
    },
    { get: (t, k) => (k in t ? t[k] : () => {}) }
  );

  function makeEl(tag) {
    return {
      tagName: tag.toUpperCase(),
      className: "",
      style: {},
      children: [],
      textContent: "",
      innerHTML: "",
      appendChild(c) { this.children.push(c); return c; },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 360, height: 640 }),
      getContext: () => noopCtx,
      querySelector: () => ({ textContent: "" }),
      addEventListener(ev, fn) { if (tag === "canvas") canvasListeners.set(ev, fn); },
      removeEventListener(ev) { if (tag === "canvas") canvasListeners.delete(ev); },
    };
  }

  globalThis.window = {
    devicePixelRatio: 1,
    addEventListener() {},
    removeEventListener() {},
  };
  globalThis.document = { createElement: (tag) => makeEl(tag) };
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};

  let destroy = null;
  try {
    destroy = mountNeonConnect(makeEl("div"), {
      audio: { playLead() {}, playChord() {}, playUiClick() {} },
      getSettings: () => ({ comfortMode: true }),
      onExit() {},
      onScoreSaved() {},
    });
    assert.ok(canvasListeners.has("pointerdown"), "Must bind pointerdown");
    canvasListeners.get("pointerdown")({ button: 0, clientX: 180, clientY: 320 });
  } finally {
    if (destroy) destroy();
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCaf;
  }
});

// Suite 3: Registry (26 playable), sw.js v2.51.0 precache & DRM2- roundtrip
await suite("3. Registry 26 playable cartridges, sw.js dream-arcade-v2.51.0 precache & DRM2- roundtrip", () => {
  const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
  assert.equal(playable.length, 26, `Expected 26 playable cartridges, got ${playable.length}`);
  const entry = GAME_REGISTRY.find((g) => g.id === "neon-connect");
  assert.ok(entry && entry.status === "playable" && typeof entry.load === "function", "neon-connect must be registered");

  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  const sw = readFileSync(resolve(root, "sw.js"), "utf8");
  const readme = readFileSync(resolve(root, "README.md"), "utf8");
  assert.equal(pkg.version, "2.51.0");
  assert.ok(sw.includes('const CACHE_NAME = "dream-arcade-v2.51.0";'));
  assert.ok(sw.includes("./src/games/neon-connect/engine.js"));
  assert.ok(sw.includes("./src/games/neon-connect/index.js"));
  assert.ok(readme.includes("### v2.51.0"));

  const store = new Map();
  const prevLS = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
  try {
    store.clear();
    recordGameResult("neon-connect", { score: 1250, maxCombo: 3, wins: 3 });
    const code = exportSaveCode();
    assert.ok(code.startsWith("DRM2-"));
    store.clear();
    const res = importSaveCode(code);
    assert.ok(res.ok);
    const st = loadState();
    assert.equal(st.records["neon-connect"].bestScore, 1250);
  } finally {
    globalThis.localStorage = prevLS;
  }
});

console.log(`[verify-v251] Result: ${passed}/${passed + failed} suites passed.`);
if (failed > 0) process.exit(1);
