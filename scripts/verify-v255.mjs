#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  WORLD_W,
  WORLD_H,
  BOARD_X,
  BOARD_Y,
  BOARD_SIZE,
  STATE_PLAYING,
  STATE_CLEARED,
  EVT_CLEAR,
  getCellMetrics,
  isSolvable,
  PrismSlideEngine,
} from "../src/games/prism-slide/engine.js";
import { mountPrismSlide } from "../src/games/prism-slide/index.js";
import { GAME_REGISTRY } from "../src/games/registry.js";
import { recordGameResult, exportSaveCode, importSaveCode, loadState } from "../src/core/storage.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

let passed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

// 1. Solvability invariant across 100 seeds (3x3 & 4x4), multi-tile row/column push, tween decay & clear settlement
test("1. PrismSlideEngine 100% solvability (3x3 & 4x4), WCAG AAA cell metrics, multi-tile push & clear", () => {
  // Safe zone y >= 166 & WCAG 2.2 AAA >= 44px tile size
  assert.ok(BOARD_Y >= 166, `Board top must stay in safe zone y >= 166 (got ${BOARD_Y})`);
  assert.ok(BOARD_Y + BOARD_SIZE <= WORLD_H, "Board bottom must stay inside 360x640 viewport");
  assert.ok(BOARD_X >= 0 && BOARD_X + BOARD_SIZE <= WORLD_W, "Board width must fit 360px");
  assert.ok(getCellMetrics(3).cellSize >= 95, `3x3 tile must be >= 95px (got ${getCellMetrics(3).cellSize})`);
  assert.ok(getCellMetrics(4).cellSize >= 70, `4x4 tile must be >= 70px (got ${getCellMetrics(4).cellSize})`);

  const eng = new PrismSlideEngine(3, 1);
  for (let s = 1; s <= 50; s++) {
    eng.reset(3, s * 997);
    assert.equal(isSolvable(eng.board, 3), true, `3x3 seed ${s} must be solvable`);
    assert.equal(eng.isSolved(), false, `3x3 seed ${s} must not start solved`);

    eng.reset(4, s * 1337);
    assert.equal(isSolvable(eng.board, 4), true, `4x4 seed ${s} must be solvable`);
    assert.equal(eng.isSolved(), false, `4x4 seed ${s} must not start solved`);
  }

  // Known unsolvable 3x3 parity check (swap tiles 1 and 2 -> 1 inversion = odd -> unsolvable)
  assert.equal(isSolvable(new Uint8Array([2, 1, 3, 4, 5, 6, 7, 8, 0]), 3), false);
  // Known solvable 4x4 solved state
  assert.equal(
    isSolvable(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 0]), 4),
    true
  );

  // Multi-tile row push test: construct a 1-push-from-solved 4x4 state (empty at col 0, row 3 -> tap col 3, row 3 pushes 3 tiles at once!)
  eng.reset(4, 42);
  eng.board.set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 0, 13, 14, 15]);
  eng.emptyIdx = 12;
  eng.state = STATE_PLAYING;
  eng.moves = 0;

  // Tapping cell 15 (same row as emptyIdx=12) must push 13, 14, 15 left by 1 into solved state!
  assert.equal(eng.tapCell(15), true);
  assert.equal(eng.lastPushCount, 3, "Row tap 3 cells away must push 3 tiles simultaneously");
  assert.equal(eng.state, STATE_CLEARED, "Pushing final row into order must trigger STATE_CLEARED");
  assert.ok(eng.events.slice(0, eng.eventCount).includes(EVT_CLEAR));
  assert.ok(eng.score >= 200, `Expected clear score >= 200, got ${eng.score}`);

  // 90ms tween offsets must smoothly decay to 0
  assert.notEqual(eng.offsetX[12], 0, "Moved tile must initialize non-zero slide offset");
  eng.step(0.05);
  eng.step(0.05);
  assert.equal(eng.offsetX[12], 0, "Slide offset must converge to 0 after >90ms");
});

// 2. Test 59 zero-pressure non-intrusion (NO visibilitychange/blur pause overlay) & zero listener leaks on destroy()
test("2. mountPrismSlide Test 59 zero-pressure invariant, data-ui-control, btn.blur() & zero listener leaks", () => {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCaf = globalThis.cancelAnimationFrame;
  const prevPerf = globalThis.performance;

  const winListeners = new Map();
  const docListeners = new Map();
  const makeTracker = (map) => ({
    addEventListener(type, fn) {
      if (!map.has(type)) map.set(type, new Set());
      map.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      map.get(type)?.delete(fn);
    },
  });

  const makeMockEl = (tag) => {
    const listeners = new Map();
    const el = {
      tagName: tag.toUpperCase(),
      className: "",
      style: {},
      dataset: {},
      textContent: "",
      _innerHTML: "",
      children: [],
      attributes: new Map(),
      blurred: false,
      setAttribute(k, v) {
        this.attributes.set(k, String(v));
      },
      appendChild(child) {
        this.children.push(child);
        return child;
      },
      getBoundingClientRect() {
        return { width: 360, height: 640, left: 0, top: 0 };
      },
      getContext() {
        return {
          createLinearGradient: () => ({ addColorStop() {} }),
          setTransform() {},
          fillRect() {},
          save() {},
          restore() {},
          translate() {},
          scale() {},
          beginPath() {},
          roundRect() {},
          arc() {},
          stroke() {},
          fill() {},
          setLineDash() {},
          fillText() {},
        };
      },
      querySelector(sel) {
        if (sel.includes("moves") || sel.includes("best") || sel.includes("mode")) {
          return { textContent: "" };
        }
        return null;
      },
      blur() {
        this.blurred = true;
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        listeners.get(type)?.delete(fn);
      },
      dispatch(type, evt) {
        for (const fn of listeners.get(type) || []) fn(evt);
      },
    };
    Object.defineProperty(el, "innerHTML", {
      get() {
        return this._innerHTML;
      },
      set(val) {
        this._innerHTML = String(val);
      },
    });
    return el;
  };

  let rafActive = 0;
  globalThis.performance = { now: () => 1000 };
  globalThis.requestAnimationFrame = () => ++rafActive;
  globalThis.cancelAnimationFrame = () => {
    rafActive = 0;
  };
  const winTracker = makeTracker(winListeners);
  const docTracker = makeTracker(docListeners);
  globalThis.window = {
    devicePixelRatio: 1,
    addEventListener: winTracker.addEventListener,
    removeEventListener: winTracker.removeEventListener,
  };
  globalThis.document = {
    hidden: false,
    createElement: (tag) => makeMockEl(tag),
    addEventListener: docTracker.addEventListener,
    removeEventListener: docTracker.removeEventListener,
  };

  const container = makeMockEl("div");
  const audio = { playUiClick() {}, playLead() {}, playChord() {} };
  let destroy = null;
  try {
    destroy = mountPrismSlide(container, {
      audio,
      getSettings: () => ({ comfortMode: false }),
      onExit: () => {},
      onScoreSaved: () => {},
    });

    const hud = container.children[1];
    const overlay = container.children[2];
    assert.ok(hud.innerHTML.includes('data-ui-control="1"'));
    assert.equal(overlay.style.display, "none");

    // Test 59: zero-pressure cartridge MUST NOT attach visibilitychange or window.blur pause listeners
    assert.equal(winListeners.get("blur")?.size || 0, 0, "Test 59 must not register window.blur pause handler");
    assert.equal(docListeners.get("visibilitychange")?.size || 0, 0, "Test 59 must not register visibilitychange pause handler");

    // Pointer click on HUD button must call blur()
    const modeBtn = { dataset: { action: "mode" }, blurred: false, blur() { this.blurred = true; }, closest: () => null };
    modeBtn.closest = () => modeBtn;
    hud.dispatch("click", { target: modeBtn, detail: 1, stopPropagation() {} });
    assert.equal(modeBtn.blurred, true, "Pointer click on HUD button must call btn.blur()");

    // destroy() must leak 0 window/document listeners and cancel RAF
    destroy();
    destroy = null;
    for (const [type, set] of winListeners.entries()) {
      assert.equal(set.size, 0, `window.${type} listener leaked after destroy()`);
    }
    for (const [type, set] of docListeners.entries()) {
      assert.equal(set.size, 0, `document.${type} listener leaked after destroy()`);
    }
    assert.equal(rafActive, 0, "RAF must be cancelled on destroy()");
  } finally {
    if (destroy) destroy();
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCaf;
    globalThis.performance = prevPerf;
  }
});

// 3. Registry 30 playable milestone, sw.js v2.55.0 precache, DRM2- roundtrip & zero age stereotypes
test("3. Registry 30 playable cartridges milestone, sw.js v2.55.0 precache, DRM2- roundtrip & zero age stereotypes", () => {
  const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
  assert.equal(playable.length, 30, `Expected 30 playable cartridges milestone, got ${playable.length}`);
  const entry = playable.find((g) => g.id === "prism-slide");
  assert.ok(entry, "prism-slide must be registered in GAME_REGISTRY");
  assert.equal(entry.title, "光稜滑盤");
  assert.equal(entry.enTitle, "PRISM SLIDE");

  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  assert.equal(pkg.version, "2.55.0");

  const swSrc = readFileSync(resolve(root, "sw.js"), "utf8");
  assert.ok(swSrc.includes('const CACHE_NAME = "dream-arcade-v2.55.0";'));
  assert.ok(swSrc.includes("./src/games/prism-slide/engine.js"));
  assert.ok(swSrc.includes("./src/games/prism-slide/index.js"));

  // DRM2- roundtrip compatibility
  recordGameResult("prism-slide", { score: 2480, combo: 9, rank: "S" });
  const code = exportSaveCode();
  assert.ok(code.startsWith("DRM2-"));
  const imported = importSaveCode(code);
  assert.equal(imported.ok, true);
  assert.equal(loadState().records["prism-slide"].bestScore, 2480);
  assert.equal(loadState().records["prism-slide"].bestCombo, 9);

  // Zero age-stereotype scan
  const forbiddenRe = /小朋友|兒童|銀髮|長輩|老人|青年組|年輕人|小孩|孩童|幼童|高齡|樂齡/;
  for (const rel of [
    "src/games/prism-slide/engine.js",
    "src/games/prism-slide/index.js",
    "src/games/registry.js",
    "README.md",
  ]) {
    const content = readFileSync(resolve(root, rel), "utf8");
    assert.equal(forbiddenRe.test(content), false, `${rel} must not contain age stereotypes`);
  }
});

console.log(`[verify-v255] ALL ${passed}/${passed} SUITES PASSED!`);
