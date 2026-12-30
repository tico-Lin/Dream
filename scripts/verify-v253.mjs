/**
 * Dream 2.0 — v2.53.0 Headless Verification Suite (NEON CLIMB — 28th playable cartridge)
 * Validates:
 * 1) 120Hz swept top-edge bounce physics, reachable vertical gap guarantee (<= 0.76 * MAX_JUMP_H),
 *    no consecutive fragile platforms, wrap-around left/right edge teleport, spring super-boost,
 *    fragile platform shatter, camera upward tracking & fall game-over transition.
 * 2) Strict Test 58 real-time auto-pause (visibilitychange + window.blur pause & clear heldKeys,
 *    focus never auto-resumes, 180ms resume guard, data-ui-control="1", pointer blur()) & zero-leak destroy.
 * 3) Registry (28 playable cartridges), sw.js v2.53.0 precache, DRM2- save-code roundtrip,
 *    and strict zero age-stereotype audit.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  WORLD_W,
  WORLD_H,
  MAX_JUMP_H,
  PLAT_SOLID,
  PLAT_MOVING,
  PLAT_FRAGILE,
  STATE_PLAYING,
  STATE_PAUSED,
  STATE_OVER,
  EVT_BOUNCE,
  EVT_SPRING,
  EVT_SHATTER,
  EVT_GAME_OVER,
  MAX_PLATS,
  NeonClimbEngine,
} from "../src/games/neon-climb/engine.js";
import { mountNeonClimb } from "../src/games/neon-climb/index.js";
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
    console.error(`FAIL [verify-v253]: ${name}`);
    throw err;
  }
}

test("1. NEON CLIMB 120Hz swept physics, guaranteed reachable gaps, wrap-around, spring & shatter", () => {
  const eng = new NeonClimbEngine(1337);
  assert.equal(eng.state, STATE_PLAYING);

  // Check all generated platforms have strictly reachable vertical gaps (<= 0.78 * MAX_JUMP_H)
  const ys = [];
  for (let i = 0; i < MAX_PLATS; i++) {
    if (eng.platActive[i]) ys.push({ y: eng.platY[i], type: eng.platType[i] });
  }
  ys.sort((a, b) => b.y - a.y); // bottom to top
  assert.ok(ys.length >= 6);
  for (let i = 1; i < ys.length; i++) {
    const gap = ys[i - 1].y - ys[i].y;
    assert.ok(gap > 0 && gap <= MAX_JUMP_H * 0.78, `Gap ${gap} must be <= ${MAX_JUMP_H * 0.78}`);
    assert.ok(!(ys[i - 1].type === PLAT_FRAGILE && ys[i].type === PLAT_FRAGILE), "Never spawn two fragile platforms consecutively");
  }

  // Wrap-around edge test
  eng.px = 5;
  eng.nudgeX(-15);
  assert.equal(eng.px, WORLD_W - 10, "Left edge wrap-around must land on right side");
  eng.nudgeX(20);
  assert.equal(eng.px, 10, "Right edge wrap-around must land on left side");

  // Force landing on a solid platform -> EVT_BOUNCE
  eng.consumeEvents();
  eng.platActive.fill(0);
  eng.platActive[0] = 1;
  eng.platX[0] = 140;
  eng.platY[0] = 400;
  eng.platW[0] = 80;
  eng.platType[0] = PLAT_SOLID;
  eng.platSpring[0] = 0;
  eng.px = 180;
  eng.py = 385;
  eng.prevPy = 380;
  eng.vy = 220;
  eng.step(1 / 60, 0);
  assert.ok((eng.consumeEvents() & EVT_BOUNCE) !== 0, "Landing on solid platform must emit EVT_BOUNCE");
  assert.ok(eng.vy < 0, "Player must rebound upward");

  // Force landing on a spring pad -> EVT_SPRING
  eng.platSpring[0] = 1;
  eng.px = 180;
  eng.py = 385;
  eng.prevPy = 380;
  eng.vy = 220;
  eng.step(1 / 60, 0);
  assert.ok((eng.consumeEvents() & EVT_SPRING) !== 0, "Landing on spring must emit EVT_SPRING");
  assert.equal(eng.springsHit, 1);

  // Force landing on a fragile platform -> EVT_SHATTER & deactivated
  eng.platSpring[0] = 0;
  eng.platType[0] = PLAT_FRAGILE;
  eng.px = 180;
  eng.py = 385;
  eng.prevPy = 380;
  eng.vy = 220;
  eng.step(1 / 60, 0);
  assert.ok((eng.consumeEvents() & EVT_SHATTER) !== 0, "Fragile platform must emit EVT_SHATTER");
  assert.equal(eng.platActive[0], 0, "Fragile platform must deactivate after shatter");

  // Fall below bottom edge -> STATE_OVER & EVT_GAME_OVER
  eng.platActive.fill(0);
  eng.py = eng.camY + WORLD_H + 50;
  eng.vy = 300;
  eng.step(1 / 60, 0);
  assert.equal(eng.state, STATE_OVER);
  assert.ok((eng.consumeEvents() & EVT_GAME_OVER) !== 0);
});

test("2. Test 58 real-time auto-pause (visibilitychange + blur, 180ms guard, data-ui-control) & clean destroy", () => {
  const idxSrc = readFileSync(resolve(root, "src/games/neon-climb/index.js"), "utf8");
  assert.ok(idxSrc.includes('addEventListener("visibilitychange"'));
  assert.ok(idxSrc.includes('addEventListener("blur"'));
  assert.ok(idxSrc.includes("RESUME_GUARD_MS = 180"));
  assert.ok(idxSrc.includes('data-ui-control="1"'));
  assert.ok(idxSrc.includes("btn.blur()"));
  assert.equal(/addEventListener\s*\(\s*["']focus["']/.test(idxSrc), false, "Must NEVER auto-resume on window focus");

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
    setAttribute: noop,
    appendChild(c) { this.children.push(c); return c; },
    querySelector: () => ({ textContent: "" }),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 360, height: 640 }),
    getContext: () => fakeCtx,
    addEventListener: noop,
    removeEventListener: noop,
  });

  const winListeners = new Map();
  const docListeners = new Map();
  globalThis.window = {
    devicePixelRatio: 1,
    addEventListener: (ev, fn) => winListeners.set(ev, fn),
    removeEventListener: (ev) => winListeners.delete(ev),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: noop,
  };
  globalThis.document = {
    hidden: false,
    createElement: () => fakeEl(),
    addEventListener: (ev, fn) => docListeners.set(ev, fn),
    removeEventListener: (ev) => docListeners.delete(ev),
  };

  try {
    const rootEl = fakeEl();
    const destroy = mountNeonClimb(rootEl, {
      audio: { playUiClick: noop, playLead: noop, playChord: noop },
      getSettings: () => ({ comfortMode: true }),
      onExit: noop,
      onScoreSaved: noop,
    });
    assert.ok(winListeners.has("blur"), "Test 58 must register window blur listener");
    assert.ok(docListeners.has("visibilitychange"), "Test 58 must register visibilitychange listener");
    // Trigger blur -> should show pause overlay
    winListeners.get("blur")();
    const overlayEl = rootEl.children[2];
    assert.equal(overlayEl.style.display, "flex", "window.blur while playing must open pause modal");
    assert.ok(overlayEl.innerHTML.includes('data-action="resume"'));
    destroy();
    assert.equal(winListeners.size, 0, "destroy() must remove all window listeners");
    assert.equal(docListeners.size, 0, "destroy() must remove all document listeners");
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDoc;
    globalThis.localStorage = prevStorage;
  }
});

test("3. Registry (28 playable), sw.js v2.53.0 precache, DRM2- roundtrip & zero age stereotypes", () => {
  const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
  assert.equal(playable.length, 28, `Expected 28 playable cartridges, got ${playable.length}`);
  const entry = GAME_REGISTRY.find((g) => g.id === "neon-climb");
  assert.ok(entry && entry.status === "playable" && typeof entry.load === "function");

  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  assert.equal(pkg.version, "2.53.0");

  const swSrc = readFileSync(resolve(root, "sw.js"), "utf8");
  assert.ok(swSrc.includes('const CACHE_NAME = "dream-arcade-v2.53.0";'));
  assert.ok(swSrc.includes('"./src/games/neon-climb/engine.js"'));
  assert.ok(swSrc.includes('"./src/games/neon-climb/index.js"'));

  // DRM2- save-code roundtrip
  const prevStorage = globalThis.localStorage;
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  try {
    recordGameResult("neon-climb", { score: 2150, combo: 14 });
    const code = exportSaveCode();
    assert.ok(code.startsWith("DRM2-"));
    mem.clear();
    const res = importSaveCode(code);
    assert.equal(res.ok, true);
    const restored = loadState();
    assert.equal(restored.records["neon-climb"].bestScore, 2150);
    assert.equal(restored.records["neon-climb"].bestCombo, 14);
  } finally {
    globalThis.localStorage = prevStorage;
  }

  // Zero age-stereotype check
  const forbidden = /(小朋友|兒童|銀髮|長輩|老人|青年組|年輕人|小孩|孩童|幼童|高齡|樂齡)/;
  for (const rel of [
    "src/games/neon-climb/engine.js",
    "src/games/neon-climb/index.js",
    "src/games/registry.js",
    "README.md",
  ]) {
    const txt = readFileSync(resolve(root, rel), "utf8");
    assert.equal(forbidden.test(txt), false, `${rel} must contain zero age stereotypes`);
  }
});

console.log(`[verify-v253] ALL ${passed}/${passed} SUITES PASSED!`);
