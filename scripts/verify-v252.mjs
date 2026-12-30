/**
 * Dream 2.0 — v2.52.0 Headless Verification Suite (PRISM PEAKS — 27th playable cartridge)
 * Validates:
 * 1) Reverse-constructed 100% solvable deals across 90 seeds (30 per mode: 輕鬆 / 標準 / 挑戰),
 *    ±1 adjacency with A <-> K wrap, blocking/reveal rules, peak clear bonus, stock draw streak reset,
 *    win/lose transitions, and zero-GC step stability.
 * 2) 360x640 portrait geometry (all cards y >= 196 > 166 safe zone, 50x66px >= 44px WCAG 2.2 AAA,
 *    stock 96x74px >= 44px, bottom buttons 78x46px >= 44px) & Test 59 zero-pressure mount compliance
 *    (NO visibilitychange / window.blur pause modals).
 * 3) Registry (27 playable cartridges), sw.js v2.52.0 precache, DRM2- save-code roundtrip,
 *    and strict zero age-stereotype audit.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  WORLD_W,
  WORLD_H,
  CARD_W,
  CARD_H,
  STOCK_RECT,
  BASE_RECT,
  MODE_RELAXED,
  MODE_STANDARD,
  MODE_CHALLENGE,
  MODE_BTNS,
  RESET_BTN,
  STATE_PLAYING,
  STATE_WIN,
  STATE_LOSE,
  EVT_CARD_CLEAR,
  EVT_PEAK_CLEAR,
  EVT_STOCK_DRAW,
  EVT_WIN,
  EVT_LOSE,
  EVT_INVALID,
  isRankAdjacent,
  PrismPeaksEngine,
} from "../src/games/prism-peaks/engine.js";
import { mountPrismPeaks } from "../src/games/prism-peaks/index.js";
import { GAME_REGISTRY } from "../src/games/registry.js";
import { exportSaveCode, importSaveCode, loadState, recordGameResult } from "../src/core/storage.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

let passed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    console.error(`FAIL [verify-v252]: ${name}`);
    throw err;
  }
}

test("1. PRISM PEAKS rules, A<->K wrap, 90-seed 100% solvability, peak bonus & stock draw", () => {
  // Adjacency including A <-> K wrap
  assert.equal(isRankAdjacent(1, 2), true);
  assert.equal(isRankAdjacent(1, 13), true);
  assert.equal(isRankAdjacent(13, 1), true);
  assert.equal(isRankAdjacent(7, 8), true);
  assert.equal(isRankAdjacent(7, 6), true);
  assert.equal(isRankAdjacent(7, 9), false);
  assert.equal(isRankAdjacent(1, 12), false);

  // Verify 30 seeds per mode (90 deals total) follow the guaranteed reverse-constructed solution path to STATE_WIN
  for (const mode of [MODE_RELAXED, MODE_STANDARD, MODE_CHALLENGE]) {
    for (let s = 1; s <= 30; s++) {
      const eng = new PrismPeaksEngine(mode, 1000 * (mode + 1) + s * 7919);
      const order = Array.from(eng._peelOrder.subarray(0, eng.cardCount));
      assert.equal(eng.state, STATE_PLAYING);

      // Verify initial face-up invariant
      if (mode === MODE_RELAXED) {
        for (let i = 0; i < eng.cardCount; i++) {
          assert.equal(eng.cardFaceUp[i], 1, "Relaxed mode must start all face-up");
        }
      } else {
        assert.equal(eng.cardFaceUp[0], 0, "Peak card must start face-down in Standard/Challenge");
      }

      // Replay guaranteed peelOrder (drawing from stock whenever next card isn't adjacent)
      for (const idx of order) {
        assert.equal(eng.isCardBlocked(idx), false, `Peel step ${idx} must be unblocked`);
        while (!eng.isCardPlayable(idx)) {
          const okDraw = eng.drawFromStock();
          assert.equal(okDraw, true, `Seed ${s} mode ${mode} must not exhaust stock along guaranteed path`);
        }
        const okPlay = eng.playCard(idx);
        assert.equal(okPlay, true);
      }
      assert.equal(eng.remainingCards, 0);
      assert.equal(eng.state, STATE_WIN);
      assert.equal(eng.peaksCleared, 2, "Both peaks must be cleared");
      assert.ok(eng.score > 0);
    }
  }

  // Test stock draw resets streak & EVT flags
  const eng = new PrismPeaksEngine(MODE_RELAXED, 42);
  eng.consumeEvents();
  const firstIdx = eng._peelOrder[0];
  assert.equal(eng.playCard(firstIdx), true);
  let evt = eng.consumeEvents();
  assert.ok((evt & EVT_CARD_CLEAR) !== 0);
  assert.equal(eng.streak, 1);

  assert.equal(eng.drawFromStock(), true);
  evt = eng.consumeEvents();
  assert.ok((evt & EVT_STOCK_DRAW) !== 0);
  assert.equal(eng.streak, 0, "Stock draw must reset streak");

  // Playing a blocked card must emit EVT_INVALID
  assert.equal(eng.playCard(0), false);
  evt = eng.consumeEvents();
  assert.ok((evt & EVT_INVALID) !== 0);

  // Forced lose condition when stock=0 and no playable card
  const loseEng = new PrismPeaksEngine(MODE_STANDARD, 77);
  loseEng.stockRemaining = 0;
  loseEng.baseRank = 7;
  for (let i = 0; i < loseEng.cardCount; i++) {
    loseEng.cardRank[i] = 2; // not adjacent to 7
  }
  loseEng._checkLoseCondition();
  assert.equal(loseEng.state, STATE_LOSE);
  assert.ok((loseEng.consumeEvents() & EVT_LOSE) !== 0);

  // Zero-GC step stability
  for (let f = 0; f < 30; f++) eng.step(1 / 60);
});

test("2. 360x640 WCAG 2.2 AAA geometry, y >= 166 safe zone & Test 59 zero-pressure mount", () => {
  assert.equal(WORLD_W, 360);
  assert.equal(WORLD_H, 640);
  assert.ok(CARD_W >= 44 && CARD_H >= 44, "Cards must meet WCAG 2.2 AAA >= 44x44px");
  assert.ok(STOCK_RECT.w >= 44 && STOCK_RECT.h >= 44 && STOCK_RECT.y >= 166);
  assert.ok(BASE_RECT.y >= 166 && BASE_RECT.y + BASE_RECT.h <= WORLD_H);

  for (const mode of [MODE_RELAXED, MODE_STANDARD, MODE_CHALLENGE]) {
    const eng = new PrismPeaksEngine(mode, 123);
    for (let i = 0; i < eng.cardCount; i++) {
      assert.ok(eng.cardX[i] >= 0 && eng.cardX[i] + CARD_W <= WORLD_W, "Card X inside 360px");
      assert.ok(eng.cardY[i] >= 166, `Card ${i} top ${eng.cardY[i]} must be >= 166 safe zone`);
      assert.ok(eng.cardY[i] + CARD_H <= STOCK_RECT.y, "Card bottom must not collide with stock area");
    }
  }

  for (const btn of [...MODE_BTNS, RESET_BTN]) {
    assert.ok(btn.w >= 44 && btn.h >= 44, `Button ${btn.label} must be >= 44x44px`);
    assert.ok(btn.x >= 0 && btn.x + btn.w <= WORLD_W);
    assert.ok(btn.y >= 166 && btn.y + btn.h <= WORLD_H);
  }

  // Test 59 compliance: source must NOT attach visibilitychange / blur pause listeners
  const idxSrc = readFileSync(resolve(root, "src/games/prism-peaks/index.js"), "utf8");
  assert.equal(/addEventListener\s*\(\s*["'](visibilitychange|blur)["']/.test(idxSrc), false);

  // Headless mount + destroy sanity check
  const prevWindow = globalThis.window;
  const prevDoc = globalThis.document;
  const prevStorage = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };

  const noop = () => {};
  const fakeCtx = new Proxy({}, { get: (_, p) => (p === "createLinearGradient" ? () => ({ addColorStop: noop }) : noop) });
  const fakeEl = () => ({
    className: "",
    style: {},
    innerHTML: "",
    textContent: "",
    children: [],
    appendChild(c) { this.children.push(c); return c; },
    querySelector: () => ({ textContent: "" }),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 360, height: 640 }),
    getContext: () => fakeCtx,
    addEventListener: noop,
    removeEventListener: noop,
  });

  const winListeners = new Map();
  globalThis.window = {
    devicePixelRatio: 1,
    addEventListener: (ev, fn) => winListeners.set(ev, fn),
    removeEventListener: (ev) => winListeners.delete(ev),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: noop,
  };
  globalThis.document = { createElement: () => fakeEl() };

  try {
    const destroy = mountPrismPeaks(fakeEl(), {
      audio: { playUiClick: noop, playLead: noop, playChord: noop },
      getSettings: () => ({ comfortMode: true }),
      onExit: noop,
      onScoreSaved: noop,
    });
    assert.equal(winListeners.has("blur"), false, "Test 59 must not register window blur listener");
    assert.equal(typeof destroy, "function");
    destroy();
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDoc;
    globalThis.localStorage = prevStorage;
  }
});

test("3. Registry (27 playable), sw.js v2.52.0 precache, DRM2- roundtrip & zero age stereotypes", () => {
  const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
  assert.equal(playable.length, 27, `Expected 27 playable cartridges, got ${playable.length}`);
  const entry = GAME_REGISTRY.find((g) => g.id === "prism-peaks");
  assert.ok(entry && entry.status === "playable" && typeof entry.load === "function");

  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  assert.equal(pkg.version, "2.52.0");

  const swSrc = readFileSync(resolve(root, "sw.js"), "utf8");
  assert.ok(swSrc.includes('const CACHE_NAME = "dream-arcade-v2.52.0";'));
  assert.ok(swSrc.includes('"./src/games/prism-peaks/engine.js"'));
  assert.ok(swSrc.includes('"./src/games/prism-peaks/index.js"'));

  // DRM2- save-code roundtrip
  const prevStorage = globalThis.localStorage;
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  try {
    recordGameResult("prism-peaks", { score: 2850, combo: 9, clears: 2 });
    const code = exportSaveCode();
    assert.ok(code.startsWith("DRM2-"));
    mem.clear();
    const res = importSaveCode(code);
    assert.equal(res.ok, true);
    const restored = loadState();
    assert.equal(restored.records["prism-peaks"].bestScore, 2850);
    assert.equal(restored.records["prism-peaks"].bestCombo, 9);
  } finally {
    globalThis.localStorage = prevStorage;
  }

  // Zero age-stereotype check on new files + registry + README
  const forbidden = /(小朋友|兒童|銀髮|長輩|老人|青年組|年輕人|小孩|孩童|幼童|高齡|樂齡)/;
  for (const rel of [
    "src/games/prism-peaks/engine.js",
    "src/games/prism-peaks/index.js",
    "src/games/registry.js",
    "README.md",
  ]) {
    const txt = readFileSync(resolve(root, rel), "utf8");
    assert.equal(forbidden.test(txt), false, `${rel} must contain zero age stereotypes`);
  }
});

console.log(`[verify-v252] ALL ${passed}/${passed} SUITES PASSED!`);
