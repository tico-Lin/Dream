/**
 * Headless Verification Suite for v1.53.0 (Suite 52a-52e).
 * Verifies:
 * - 52a: shouldBlockSecondaryPointer() pure SSOT truth table (null, matching, foreign, 0 pointerId)
 * - 52b: End-to-end InputController hybrid touch+mouse lock — stray mouse pointermove/pointerdown
 *        while touch is held never teleports core or shrinks touch ring (onPointerMode)
 * - 52c: Desktop right-click power-user shortcut preserved (both same-pointerId mouse hold and
 *        foreign-pointerId right-click blast without teleporting held core or flipping touch mode)
 * - 52d: Guard-before-mode ordering — modal open, UI target, and middle/side mouse clicks never
 *        flip onPointerMode or move core
 * - 52e: Static SSOT contract, sw.js / package.json / README.md v1.53.0 sync & 4-button .safe-controls
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { InputController, shouldBlockSecondaryPointer } from "../src/platform/input.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function createMockInputEnv({ modalOpen = false } = {}) {
  const listeners = new Map();
  const canvasListeners = new Map();
  let isModal = modalOpen;
  const moves = [];
  const tethers = [];
  const pointerModes = [];
  let blasts = 0;

  const mockWin = {
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type) { listeners.delete(type); },
  };
  const mockCanvas = {
    getBoundingClientRect: () => ({ left: 10, top: 20 }),
    setPointerCapture() {},
    addEventListener(type, fn) { canvasListeners.set(type, fn); },
    removeEventListener(type) { canvasListeners.delete(type); },
  };

  return {
    mockWin,
    mockCanvas,
    listeners,
    moves,
    tethers,
    pointerModes,
    getBlasts: () => blasts,
    setModalOpen: (v) => { isModal = v; },
    createController() {
      return new InputController({
        canvas: mockCanvas,
        onMove: (x, y) => moves.push({ x, y }),
        onTether: (down) => tethers.push(down),
        onBlast: () => { blasts++; },
        onTogglePause: () => {},
        onEscape: () => {},
        onPointerMode: (isTouch) => pointerModes.push(isTouch),
        isModalOpen: () => isModal,
      });
    },
  };
}

// =========================================================================
// Suite 52a: shouldBlockSecondaryPointer() pure SSOT truth table
// =========================================================================
{
  assert.equal(shouldBlockSecondaryPointer(null, 1), false, "52a: null activePointerId must not block");
  assert.equal(shouldBlockSecondaryPointer(null, 0), false, "52a: null activePointerId with pointerId 0 must not block");
  assert.equal(shouldBlockSecondaryPointer(7, 7), false, "52a: matching pointerId must not block");
  assert.equal(shouldBlockSecondaryPointer(0, 0), false, "52a: matching pointerId 0 must not block");
  assert.equal(shouldBlockSecondaryPointer(7, 1), true, "52a: foreign mouse pointerId 1 while touch 7 held must block");
  assert.equal(shouldBlockSecondaryPointer(0, 1), true, "52a: activePointerId 0 must block foreign pointerId 1");
  assert.equal(shouldBlockSecondaryPointer(1, 0), true, "52a: activePointerId 1 must block foreign pointerId 0");
  console.log("[PASS] Suite 52a: shouldBlockSecondaryPointer() pure SSOT truth table");
}

// =========================================================================
// Suite 52b: Hybrid touch+mouse pointer lock (no core teleport, no ring shrink)
// =========================================================================
{
  const prevWin = globalThis.window;
  const env = createMockInputEnv();
  globalThis.window = env.mockWin;
  try {
    const ic = env.createController();
    const down = env.listeners.get("pointerdown");
    const move = env.listeners.get("pointermove");
    const up = env.listeners.get("pointerup");

    // 1. Touch holds at (210, 320) -> canvas (200, 300)
    down({ pointerType: "touch", pointerId: 7, button: 0, clientX: 210, clientY: 320, target: env.mockCanvas });
    assert.equal(ic.activePointerId, 7, "52b: touch pointerId 7 must lock");
    assert.equal(ic.primaryHeld, true, "52b: primaryHeld must be true");
    assert.equal(env.pointerModes.length, 1, "52b: onPointerMode called once on touch down");
    assert.equal(env.pointerModes[0], true, "52b: touch mode enabled");
    assert.equal(env.moves.length, 1, "52b: initial touch move recorded");

    // 2. Stray mouse pointermove (e.g., palm on trackpad / compat event) while touch held
    move({ pointerType: "mouse", pointerId: 1, clientX: 900, clientY: 50 });
    assert.equal(env.moves.length, 1, "52b: stray mouse pointermove must NOT teleport held touch core");
    assert.equal(env.pointerModes.length, 1, "52b: stray mouse pointermove must NOT shrink touch ring");

    // 3. Stray mouse left pointerdown while touch held
    down({ pointerType: "mouse", pointerId: 1, button: 0, clientX: 880, clientY: 60, target: env.mockCanvas });
    assert.equal(env.moves.length, 1, "52b: stray mouse left pointerdown must NOT teleport core");
    assert.equal(env.pointerModes.length, 1, "52b: stray mouse left pointerdown must NOT flip touch mode");
    assert.equal(ic.activePointerId, 7, "52b: activePointerId must stay locked on touch 7");

    // 4. Primary touch moves and releases normally -> triggers blast
    move({ pointerType: "touch", pointerId: 7, clientX: 250, clientY: 340 });
    assert.equal(env.moves.length, 2, "52b: primary touch move must pass");
    up({ pointerType: "touch", pointerId: 7, button: 0, clientX: 250, clientY: 340 });
    assert.equal(ic.activePointerId, null, "52b: pointerId unlocked after touch release");
    assert.equal(env.getBlasts(), 1, "52b: primary touch release must fire 1 blast");

    // 5. After release, normal mouse hover resumes cleanly
    move({ pointerType: "mouse", pointerId: 1, clientX: 400, clientY: 200 });
    assert.equal(env.moves.length, 4, "52b: mouse hover works after touch release");
    assert.equal(env.pointerModes[env.pointerModes.length - 1], false, "52b: mouse mode restored after release");

    ic.detach();
    console.log("[PASS] Suite 52b: Hybrid touch+mouse pointer lock blocks core teleport & ring shrink");
  } finally {
    globalThis.window = prevWin;
  }
}

// =========================================================================
// Suite 52c: Desktop right-click shortcut preserved (same & foreign pointerId)
// =========================================================================
{
  const prevWin = globalThis.window;
  const env = createMockInputEnv();
  globalThis.window = env.mockWin;
  try {
    const ic = env.createController();
    const down = env.listeners.get("pointerdown");

    // Case 1: Desktop mouse left-hold (pointerId 1) + right-click blast (same pointerId 1)
    down({ pointerType: "mouse", pointerId: 1, button: 0, clientX: 300, clientY: 300, target: env.mockCanvas });
    down({ pointerType: "mouse", pointerId: 1, button: 2, clientX: 305, clientY: 305, target: env.mockCanvas });
    assert.equal(env.getBlasts(), 1, "52c: desktop right-click while holding mouse left must fire blast");
    assert.equal(ic.primaryHeld, true, "52c: desktop right-click must not break left-hold tether");

    // Case 2: Foreign mouse right-click while touch (pointerId 9) is held -> fires blast without teleport/mode flip
    ic.resetPointerState();
    env.moves.length = 0;
    env.pointerModes.length = 0;
    down({ pointerType: "touch", pointerId: 9, button: 0, clientX: 200, clientY: 200, target: env.mockCanvas });
    down({ pointerType: "mouse", pointerId: 1, button: 2, clientX: 950, clientY: 40, target: env.mockCanvas });
    assert.equal(env.getBlasts(), 2, "52c: foreign right-click still fires blast shortcut");
    assert.equal(env.moves.length, 1, "52c: foreign right-click must NOT teleport held touch core");
    assert.deepEqual(env.pointerModes, [true], "52c: foreign right-click must NOT flip touch mode");

    ic.detach();
    console.log("[PASS] Suite 52c: Desktop right-click shortcut preserved without core teleport");
  } finally {
    globalThis.window = prevWin;
  }
}

// =========================================================================
// Suite 52d: Guard-before-mode ordering (modal / UI target / middle button)
// =========================================================================
{
  const prevWin = globalThis.window;
  const env = createMockInputEnv({ modalOpen: true });
  globalThis.window = env.mockWin;
  try {
    const ic = env.createController();
    const down = env.listeners.get("pointerdown");

    // Modal open -> must NOT flip pointerMode or move
    down({ pointerType: "touch", pointerId: 5, button: 0, clientX: 100, clientY: 100, target: env.mockCanvas });
    assert.equal(env.pointerModes.length, 0, "52d: modal open must block onPointerMode");
    assert.equal(env.moves.length, 0, "52d: modal open must block onMove");

    // Modal closed, UI button target -> must NOT flip pointerMode or move
    env.setModalOpen(false);
    const uiBtnTarget = { closest: (sel) => (sel.includes("button") ? {} : null) };
    down({ pointerType: "touch", pointerId: 6, button: 0, clientX: 50, clientY: 20, target: uiBtnTarget });
    assert.equal(env.pointerModes.length, 0, "52d: UI button tap must not flip onPointerMode");
    assert.equal(env.moves.length, 0, "52d: UI button tap must not move core");

    // Middle mouse button (button 1) & side button (button 3) -> must NOT flip pointerMode or move
    down({ pointerType: "mouse", pointerId: 1, button: 1, clientX: 400, clientY: 400, target: env.mockCanvas });
    down({ pointerType: "mouse", pointerId: 1, button: 3, clientX: 420, clientY: 420, target: env.mockCanvas });
    assert.equal(env.pointerModes.length, 0, "52d: middle/side mouse click must not flip onPointerMode");
    assert.equal(env.moves.length, 0, "52d: middle/side mouse click must not move core");

    ic.detach();
    console.log("[PASS] Suite 52d: Guard-before-mode ordering verified for modal, UI & auxiliary mouse buttons");
  } finally {
    globalThis.window = prevWin;
  }
}

// =========================================================================
// Suite 52e: Static SSOT contract, v1.53.0 version sync & 4-button invariant
// =========================================================================
{
  const inputSrc = fs.readFileSync(path.join(rootDir, "src/platform/input.js"), "utf8");
  const swSrc = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  const pkgSrc = fs.readFileSync(path.join(rootDir, "package.json"), "utf8");
  const readmeSrc = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");
  const htmlSrc = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");

  assert.ok(inputSrc.includes("export function shouldBlockSecondaryPointer("), "52e: shouldBlockSecondaryPointer must be exported");
  assert.ok(!inputSrc.includes('e.pointerType !== "mouse" && this.activePointerId !== null'), "52e: legacy mouse-exempt secondary check must be removed");
  assert.ok(swSrc.includes('CACHE_NAME = "dream-heresy132-v1.53.0"'), "52e: sw.js CACHE_NAME must be v1.53.0");
  assert.ok(pkgSrc.includes('"version": "1.53.0"'), "52e: package.json version must be 1.53.0");
  assert.ok(readmeSrc.includes("### v1.53.0"), "52e: README.md must contain ### v1.53.0 changelog");
  const safeStart = htmlSrc.indexOf('class="safe-controls"');
  const safeEnd = htmlSrc.indexOf("</div>", safeStart);
  const safeBtnCount = (htmlSrc.slice(safeStart, safeEnd).match(/<button\b/g) || []).length;
  assert.equal(safeBtnCount, 4, `52e: .safe-controls must keep strictly 4 buttons, got ${safeBtnCount}`);
  console.log("[PASS] Suite 52e: Static SSOT contract, v1.53.0 version sync & 4-button .safe-controls verified");
}

console.log("\nALL v1.53.0 VERIFICATION SUITES (52a-52e) PASSED (5/5)!");
