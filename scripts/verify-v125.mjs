/**
 * Standalone headless Node.js ESM verification for Dream v1.25.0:
 * Suite 24 — All-Ages Modal Focus Trap, Background Isolation & Input Safety Guard.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { getModalFocusTarget, HudController } from "../src/platform/hud.js";
import { InputController } from "../src/platform/input.js";

// 24a. Pure helper getModalFocusTarget() forward/reverse wrapping & edge cases
const fA = { id: "a" };
const fB = { id: "b" };
const fC = { id: "c" };
assert.equal(getModalFocusTarget([], fA, false), null, "Empty focusables returns null");
assert.equal(getModalFocusTarget([fA, fB, fC], null, false), fA, "Unknown activeElement wraps to first on Tab");
assert.equal(getModalFocusTarget([fA, fB, fC], fC, false), fA, "Last element wraps to first on Tab");
assert.equal(getModalFocusTarget([fA, fB, fC], fA, false), fB, "Middle step moves forward on Tab");
assert.equal(getModalFocusTarget([fA, fB, fC], fA, true), fC, "First element wraps to last on Shift+Tab");
assert.equal(getModalFocusTarget([fA, fB, fC], fC, true), fB, "Reverse step moves backward on Shift+Tab");

// 24b. Mock DOM HudController: Tab/Shift+Tab trap, background aria-hidden/inert, _focusStack hygiene & #calibPulse synthetic click
const prevDoc25 = globalThis.document;
const prevWin25 = globalThis.window;
const docListeners = new Map();
const makeNode25 = (id = "") => {
  const classes = new Set();
  const attrs = new Map();
  const ev = new Map();
  const children = [];
  const node = {
    id,
    style: { setProperty() {} },
    dataset: {},
    textContent: "",
    innerHTML: "",
    value: "0",
    hidden: false,
    inert: false,
    focusCalls: 0,
    children,
    classList: {
      add(c) { classes.add(c); },
      remove(c) { classes.delete(c); },
      contains(c) { return classes.has(c); },
      toggle(c, force) {
        if (force === undefined) {
          if (classes.has(c)) { classes.delete(c); return false; }
          classes.add(c); return true;
        }
        if (force) classes.add(c); else classes.delete(c);
        return Boolean(force);
      },
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k) ?? null; },
    removeAttribute(k) { attrs.delete(k); },
    addEventListener(type, fn) {
      if (!ev.has(type)) ev.set(type, []);
      ev.get(type).push(fn);
    },
    dispatch(type, payload = {}) {
      for (const fn of ev.get(type) || []) fn(payload);
    },
    appendChild(ch) { children.push(ch); return ch; },
    querySelectorAll(sel) {
      if (sel.includes("button")) return node._focusables || [];
      return children;
    },
    querySelector() { return children[0] || null; },
    getBoundingClientRect() { return { bottom: 48, height: 24 }; },
    focus() {
      node.focusCalls++;
      mockDoc25.activeElement = node;
    },
  };
  return node;
};

const elMap = new Map();
const getEl = (id) => {
  if (!elMap.has(id)) elMap.set(id, makeNode25(id));
  return elMap.get(id);
};
const hudTopEl = makeNode25("hudTop");
const pauseResumeBtn = getEl("pauseResumeBtn");
const pauseComfortBtn = getEl("pauseComfortBtn");
const pauseRestartBtn = getEl("pauseRestartBtn");
const pauseTitleBtn = getEl("pauseTitleBtn");
const pauseModalEl = getEl("pauseModal");
pauseModalEl._focusables = [pauseResumeBtn, pauseComfortBtn, pauseRestartBtn, pauseTitleBtn];

const staleTrigger = makeNode25("staleTrigger");
const mockDoc25 = {
  title: "",
  activeElement: staleTrigger,
  body: makeNode25("body"),
  documentElement: makeNode25("html"),
  getElementById: (id) => getEl(id),
  querySelector: (sel) => (sel === ".hud-top" ? hudTopEl : null),
  createElement: () => makeNode25("dyn"),
  addEventListener(type, fn) {
    if (!docListeners.has(type)) docListeners.set(type, []);
    docListeners.get(type).push(fn);
  },
  removeEventListener(type, fn) {
    const list = docListeners.get(type) || [];
    const idx = list.indexOf(fn);
    if (idx >= 0) list.splice(idx, 1);
  },
};

let calibTapCount = 0;
try {
  globalThis.document = mockDoc25;
  globalThis.window = { addEventListener() {}, removeEventListener() {} };

  const hud25 = new HudController({
    initialModeId: "arcade",
    onStart() {},
    onToggleMute: () => false,
    onCalibrationTap: () => { calibTapCount++; return 12; },
    onSetAvOffset: (v) => v,
  });

  mockDoc25.activeElement = staleTrigger;
  hud25.setPauseOpen(true);
  assert.equal(getEl("game").getAttribute("aria-hidden"), "true", "Canvas must be aria-hidden when modal opens");
  assert.equal(getEl("game").inert, true, "Canvas must be inert when modal opens");
  assert.equal(hudTopEl.getAttribute("aria-hidden"), "true", "Top HUD must be aria-hidden when modal opens");
  assert.equal(mockDoc25.activeElement, pauseResumeBtn, "Pause modal must focus resume button");

  mockDoc25.activeElement = pauseTitleBtn;
  let tabPrev = false;
  for (const fn of docListeners.get("keydown") || []) {
    fn({ key: "Tab", code: "Tab", shiftKey: false, preventDefault() { tabPrev = true; } });
  }
  assert.equal(tabPrev, true, "Tab inside modal must preventDefault()");
  assert.equal(mockDoc25.activeElement, pauseResumeBtn, "Tab at end of pause modal must wrap to first button");

  let shiftTabPrev = false;
  for (const fn of docListeners.get("keydown") || []) {
    fn({ key: "Tab", code: "Tab", shiftKey: true, preventDefault() { shiftTabPrev = true; } });
  }
  assert.equal(shiftTabPrev, true, "Shift+Tab inside modal must preventDefault()");
  assert.equal(mockDoc25.activeElement, pauseTitleBtn, "Shift+Tab at start of pause modal must wrap to last button");

  getEl("creditsBox").classList.add("open");
  getEl("creditsBtn").setAttribute("aria-expanded", "true");
  hud25.onRunStarted("arcade");
  assert.equal(hud25._focusStack.length, 0, "onRunStarted must clear _focusStack");
  assert.equal(staleTrigger.focusCalls, 0, "onRunStarted must not refocus stale pre-pause trigger");
  assert.equal(getEl("game").getAttribute("aria-hidden"), null, "Canvas aria-hidden must clear when modal closes");
  assert.equal(getEl("game").inert, false, "Canvas inert must clear when modal closes");
  assert.equal(getEl("creditsBox").classList.contains("open"), false, "onRunStarted must collapse creditsBox");
  assert.equal(getEl("creditsBtn").getAttribute("aria-expanded"), "false", "onRunStarted must reset creditsBtn aria-expanded");

  hud25.setCalibrationOpen(true);
  getEl("calibPulse").dispatch("click", { detail: 0 });
  assert.equal(calibTapCount, 1, "Synthetic assistive click (detail === 0) on #calibPulse must trigger calibration tap");
  getEl("calibPulse").dispatch("click", { detail: 1 });
  assert.equal(calibTapCount, 1, "Mouse click (detail === 1) on #calibPulse must not double-trigger after pointerdown");
  hud25.setCalibrationOpen(false);
} finally {
  globalThis.document = prevDoc25;
  globalThis.window = prevWin25;
}

// 24c. InputController: pointerup while modal open clears hold without moving/blasting; Ctrl+P/Cmd+P/Alt+Space bypassed
const prevWinInput = globalThis.window;
const winEv25 = new Map();
globalThis.window = {
  addEventListener(type, fn) { winEv25.set(type, fn); },
  removeEventListener(type) { winEv25.delete(type); },
};
let moved25 = 0;
let blasts25 = 0;
let tethers25 = [];
let pauses25 = 0;
let modalOpen25 = false;
const mockCanvas25 = {
  getBoundingClientRect: () => ({ left: 0, top: 0 }),
  setPointerCapture() {},
  addEventListener() {},
  removeEventListener() {},
};
try {
  const ic25 = new InputController({
    canvas: mockCanvas25,
    onMove: () => { moved25++; },
    onTether: (d) => { tethers25.push(d); },
    onBlast: () => { blasts25++; },
    onTogglePause: () => { pauses25++; },
    isModalOpen: () => modalOpen25,
  });
  winEv25.get("pointerdown")({ pointerType: "touch", button: 0, pointerId: 9, clientX: 100, clientY: 100, target: mockCanvas25 });
  assert.equal(ic25.primaryHeld, true);
  const movesBefore = moved25;
  modalOpen25 = true;
  winEv25.get("pointerup")({ pointerType: "touch", button: 0, pointerId: 9, clientX: 300, clientY: 300 });
  assert.equal(ic25.primaryHeld, false, "pointerup while modal open must clear primaryHeld");
  assert.equal(ic25.activePointerId, null, "pointerup while modal open must clear activePointerId");
  assert.equal(moved25, movesBefore, "pointerup while modal open must not dispatch cursor move");
  assert.equal(blasts25, 0, "pointerup while modal open must not trigger blast");
  assert.equal(tethers25[tethers25.length - 1], false, "pointerup while modal open must release tether");

  modalOpen25 = false;
  let prevented = false;
  winEv25.get("keydown")({ code: "KeyP", ctrlKey: true, metaKey: false, altKey: false, repeat: false, preventDefault() { prevented = true; } });
  winEv25.get("keydown")({ code: "KeyP", ctrlKey: false, metaKey: true, altKey: false, repeat: false, preventDefault() { prevented = true; } });
  winEv25.get("keydown")({ code: "Space", ctrlKey: false, metaKey: false, altKey: true, repeat: false, preventDefault() { prevented = true; } });
  assert.equal(pauses25, 0, "Ctrl+P / Cmd+P must not toggle pause");
  assert.equal(blasts25, 0, "Alt+Space must not trigger blast");
  assert.equal(prevented, false, "System modifier shortcuts must not call preventDefault()");
  ic25.detach();
} finally {
  globalThis.window = prevWinInput;
}

// 24d. Version sync contract for sw.js & package.json
const sw25 = fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8");
const pkg25 = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
assert.ok(sw25.includes('"dream-heresy132-v1.25.0"'), "sw.js cache version must be v1.25.0");
assert.equal(pkg25.version, "1.25.0", "package.json version must be 1.25.0");

console.log("[verify-v125] 24/24 v1.25 ALL-AGES MODAL FOCUS TRAP, ISOLATION & INPUT GUARD PASS");
