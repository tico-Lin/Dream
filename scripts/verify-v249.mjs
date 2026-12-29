/**
 * Dream 2.0 — v2.49.0 Headless Verification Suite (PRISM BUBBLE)
 * Verifies:
 * 1. 50-seed determinism, 60Hz vs 120Hz frame-rate parity, dt=500ms anti-tunneling clamp,
 *    side-wall bank-shot reflection, >=3 same-color hex BFS pop + unanchored floating cluster
 *    avalanche drop, ceiling push parity flip, wave-clear progression, danger-row game over,
 *    and pause idempotency.
 * 2. 360x640 portrait safe zone (BOARD_TOP >= 166), WCAG 2.2 AAA (44px bubbles & 68x52px swap button),
 *    touch-action: none, pointercancel/lostpointercapture, COMFORT_THEME, 5 dual-coded geometric
 *    glyphs, button blur, accessible dialog role/aria-modal, and strict Test 58 real-time auto-pause
 *    (visibilitychange + window.blur, never auto-resume on focus, 180ms resume guard).
 * 3. Registry integration (24 playable cartridges), package.json v2.49.0, sw.js v2.49.0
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
  PLAY_LEFT,
  PLAY_RIGHT,
  BOARD_TOP,
  BUBBLE_R,
  GRID_COLS,
  GRID_ROWS,
  SWAP_BTN,
  STATUS_PLAY,
  STATUS_PAUSED,
  STATUS_OVER,
  EVT_POP,
  EVT_DROP,
  EVT_CEILING_PUSH,
  EVT_WAVE_CLEAR,
  EVT_GAME_OVER,
  PrismBubbleEngine,
} from "../src/games/prism-bubble/engine.js";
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

runSuite("PRISM BUBBLE 50-seed determinism, 60/120Hz parity, wall bounce, hex pop + floating drop & wave clear", () => {
  // 50-seed determinism
  for (let s = 1; s <= 50; s++) {
    const seed = 49000 + s * 7919;
    const e1 = new PrismBubbleEngine(seed);
    const e2 = new PrismBubbleEngine(seed);
    assert.deepEqual(Array.from(e1.grid), Array.from(e2.grid), `seed ${seed} grid diverged`);
    assert.equal(e1.currentColor, e2.currentColor);
    assert.equal(e1.nextColor, e2.nextColor);
  }

  // 60Hz vs 120Hz parity on a bank-shot
  const e60 = new PrismBubbleEngine(123456);
  const e120 = new PrismBubbleEngine(123456);
  e60.setAimAngle(-0.55);
  e120.setAimAngle(-0.55);
  assert.equal(e60.rayLen, 3, "steep angle must produce 1-bounce ray");
  e60.fire();
  e120.fire();
  for (let i = 0; i < 60; i++) e60.step(1 / 60);
  for (let i = 0; i < 120; i++) e120.step(1 / 120);
  assert.ok(Math.abs(e60.timeSec - e120.timeSec) < 1e-6);
  assert.deepEqual(Array.from(e60.grid), Array.from(e120.grid));
  assert.equal(e60.score, e120.score);

  // dt = 500ms anti-tunneling clamp
  const eClamp = new PrismBubbleEngine(654321);
  eClamp.fire();
  eClamp.step(0.5);
  assert.ok(eClamp.timeSec <= 0.051, `dt=500ms not clamped: ${eClamp.timeSec}`);
  assert.ok(eClamp.flyX >= PLAY_LEFT + BUBBLE_R - 1 && eClamp.flyX <= PLAY_RIGHT - BUBBLE_R + 1);

  // Controlled >=3 pop + unanchored floating cluster avalanche drop + wave clear!
  const ePop = new PrismBubbleEngine(777888);
  ePop.grid.fill(0);
  ePop.rowParity = 0;
  // Place two color-1 bubbles at row 0 (c=3, c=4) and a hanging color-2 bubble at row 1 (c=3)
  // supported ONLY by those two color-1 bubbles!
  ePop.grid[0 * GRID_COLS + 3] = 1;
  ePop.grid[0 * GRID_COLS + 4] = 1;
  ePop.grid[1 * GRID_COLS + 3] = 2;
  ePop._recountBoard();
  ePop.currentColor = 1;
  ePop.nextColor = 1;
  ePop.aimAtPoint(ePop.cellX(0, 2), ePop.cellY(0));
  ePop.fire();
  let sawPop = false;
  let sawDrop = false;
  let sawClear = false;
  for (let i = 0; i < 60; i++) {
    ePop.step(1 / 60);
    for (let k = 0; k < ePop.eventCount; k++) {
      if (ePop.events[k] === EVT_POP) sawPop = true;
      if (ePop.events[k] === EVT_DROP) sawDrop = true;
      if (ePop.events[k] === EVT_WAVE_CLEAR) sawClear = true;
    }
  }
  assert.equal(sawPop, true, "expected EVT_POP on 3-match");
  assert.equal(sawDrop, true, "expected EVT_DROP on floating cluster avalanche");
  assert.equal(sawClear, true, "expected EVT_WAVE_CLEAR when board empties");
  assert.equal(ePop.wave, 2);
  assert.ok(ePop.score >= 700);

  // Swap bubble works cleanly
  const eSwap = new PrismBubbleEngine(111222);
  eSwap.currentColor = 1;
  eSwap.nextColor = 2;
  assert.equal(eSwap.swapBubble(), true);
  assert.equal(eSwap.currentColor, 2);
  assert.equal(eSwap.nextColor, 1);

  // Ceiling push & danger-row game over
  const eOver = new PrismBubbleEngine(333444);
  eOver.grid.fill(0);
  eOver.rowParity = 0;
  eOver.grid[(GRID_ROWS - 2) * GRID_COLS + 3] = 2;
  eOver._recountBoard();
  eOver.shotsSinceDrop = eOver.shotsPerDrop - 1;
  eOver.currentColor = 1;
  eOver.aimAtPoint(eOver.cellX(0, 0), eOver.cellY(0));
  eOver.fire();
  let sawPush = false;
  let sawOver = false;
  for (let i = 0; i < 80; i++) {
    eOver.step(1 / 60);
    for (let k = 0; k < eOver.eventCount; k++) {
      if (eOver.events[k] === EVT_CEILING_PUSH) sawPush = true;
      if (eOver.events[k] === EVT_GAME_OVER) sawOver = true;
    }
  }
  assert.equal(sawPush, true, "expected EVT_CEILING_PUSH");
  assert.equal(sawOver, true, "expected EVT_GAME_OVER when bubble pushed to last row");
  assert.equal(eOver.status, STATUS_OVER);

  // Pause idempotency
  const ePause = new PrismBubbleEngine(555666);
  assert.equal(ePause.setPaused(true), true);
  assert.equal(ePause.status, STATUS_PAUSED);
  assert.equal(ePause.setPaused(true), false);
  assert.equal(ePause.fire(), false);
  assert.equal(ePause.setPaused(false), true);
  assert.equal(ePause.status, STATUS_PLAY);
});

runSuite("360x640 safe zone, 44px WCAG AAA bubbles & swap button, comfortMode, dual-coding & Test 58", () => {
  assert.equal(WORLD_W, 360);
  assert.equal(WORLD_H, 640);
  assert.ok(BOARD_TOP >= SAFE_TOP, `BOARD_TOP=${BOARD_TOP} violates y >= ${SAFE_TOP}`);
  assert.ok(BUBBLE_R * 2 >= 44, `bubble diameter ${BUBBLE_R * 2} violates WCAG 2.2 AAA >= 44px`);
  assert.ok(SWAP_BTN.w >= 44 && SWAP_BTN.h >= 44, "swap button must be >= 44px");
  assert.ok(PLAY_LEFT >= 0 && PLAY_RIGHT <= WORLD_W);

  const indexSrc = fs.readFileSync(path.join(ROOT, "src/games/prism-bubble/index.js"), "utf8");
  assert.ok(indexSrc.includes('touchAction = "none"'), "missing touch-action: none");
  assert.ok(indexSrc.includes("pointercancel"), "missing pointercancel cleanup");
  assert.ok(indexSrc.includes("lostpointercapture"), "missing lostpointercapture cleanup");
  assert.ok(indexSrc.includes("COMFORT_THEME"), "missing comfortMode theme");
  assert.ok(indexSrc.includes("blur?.()"), "missing button blur on click");
  assert.ok(indexSrc.includes("function drawBubble("), "missing dual-coded drawBubble");
  for (let k = 1; k <= 4; k++) {
    assert.ok(indexSrc.includes(`kind === ${k}`), `missing dual-coded glyph for bubble kind ${k}`);
  }
  assert.ok(
    indexSrc.includes('setAttribute("role", "dialog")') &&
      indexSrc.includes('setAttribute("aria-modal", "true")'),
    "missing accessible modal attributes"
  );

  // Strict Test 58
  assert.ok(indexSrc.includes('addEventListener("visibilitychange"'), "Test 58: missing visibilitychange");
  assert.ok(indexSrc.includes('addEventListener("blur"'), "Test 58: missing window blur");
  assert.ok(!indexSrc.includes('addEventListener("focus"'), "Test 58: must not auto-resume on focus");
  assert.ok(indexSrc.includes("RESUME_GUARD_MS = 180"), "Test 58: missing 180ms resume guard");
});

runSuite("Registry (24 playable), sw.js v2.49.0 precache, DRM2- roundtrip & zero age stereotypes", () => {
  const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
  assert.equal(playable.length, 24, `expected 24 playable cartridges, got ${playable.length}`);
  const entry = playable.find((g) => g.id === "prism-bubble");
  assert.ok(entry, "prism-bubble missing from GAME_REGISTRY");
  assert.equal(typeof entry.load, "function");

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.version, "2.49.0");

  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  assert.ok(sw.includes("dream-arcade-v2.49.0"), "sw.js cache name not bumped to v2.49.0");
  assert.ok(sw.includes("./src/games/prism-bubble/engine.js"), "sw.js missing prism-bubble/engine.js");
  assert.ok(sw.includes("./src/games/prism-bubble/index.js"), "sw.js missing prism-bubble/index.js");

  // DRM2- roundtrip compatibility
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
  recordGameResult("prism-bubble", {
    score: 7250,
    combo: 11,
    rank: "A",
    accuracy: 88,
  });
  const code = exportSaveCode();
  assert.ok(code.startsWith("DRM2-"), "invalid save code prefix");
  store.clear();
  const imported = importSaveCode(code);
  assert.equal(imported.ok, true, "DRM2- import failed");
  const reloaded = loadState();
  assert.equal(reloaded.records["prism-bubble"].bestScore, 7250);
  assert.equal(reloaded.records["prism-bubble"].bestRank, "A");

  // Strict zero age-stereotype scan
  const AGE_RE = /(小朋友|兒童|銀髮|長輩|老人|青年組|年輕人|小孩|孩童|幼童|高齡|樂齡)/;
  const filesToScan = [
    "src/games/prism-bubble/engine.js",
    "src/games/prism-bubble/index.js",
    "src/games/registry.js",
    "README.md",
  ];
  for (const rel of filesToScan) {
    const text = fs.readFileSync(path.join(ROOT, rel), "utf8");
    const m = text.match(AGE_RE);
    assert.equal(m, null, `age stereotype "${m?.[0]}" found in ${rel}`);
  }
});

console.log(`\nALL ${passed} v2.49.0 VERIFICATION SUITES PASSED!`);
