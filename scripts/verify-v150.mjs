/**
 * Headless Verification Suite for v1.50.0 (Suite 49a-49e).
 * Verifies:
 * - 49a: releaseBattleEntryFocus() unit contract (trigger blur, activeElement blur, body/null/headless safety)
 * - 49b: End-to-end HudController + InputController: clicking #startBtn / #playAgainBtn releases focus so Beat 1 Space fires onBlast()
 * - 49c: End-to-end HudController + InputController: clicking .relic-card releases focus so post-relic Space fires onBlast()
 * - 49d: Programmatic onRunStarted() releases residual focus from hidden overlay buttons while preserving keyboard pause focus restoration
 * - 49e: Version sync (v1.50.0) across sw.js, package.json, README.md & .safe-controls 4-button invariant
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { HudController, releaseBattleEntryFocus } from "../src/platform/hud.js";
import { InputController } from "../src/platform/input.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function createMockDom() {
  const byId = new Map();
  const winListeners = new Map();
  const docListeners = new Map();

  const body = {
    tagName: "BODY",
    classList: (() => {
      const set = new Set();
      return {
        add: (...c) => c.forEach((x) => set.add(x)),
        remove: (...c) => c.forEach((x) => set.delete(x)),
        contains: (c) => set.has(c),
        toggle: (c, f) => (f === undefined ? (set.has(c) ? set.delete(c) : set.add(c)) : f ? set.add(c) : set.delete(c)),
      };
    })(),
    closest: () => null,
    blurCount: 0,
    blur() { this.blurCount++; },
  };

  const doc = {
    body,
    documentElement: { style: { setProperty() {} } },
    activeElement: body,
    getElementById(id) {
      if (!byId.has(id)) byId.set(id, makeEl("BUTTON", id));
      return byId.get(id);
    },
    createElement(tag) {
      return makeEl(tag.toUpperCase(), "");
    },
    querySelector(sel) {
      if (!byId.has(sel)) byId.set(sel, makeEl("DIV", sel));
      return byId.get(sel);
    },
    querySelectorAll() {
      return [];
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const arr = docListeners.get(type);
      if (!arr) return;
      const idx = arr.indexOf(fn);
      if (idx >= 0) arr.splice(idx, 1);
    },
  };

  function makeEl(tagName, id) {
    const classes = new Set();
    const listeners = new Map();
    const attrs = new Map();
    const children = [];
    const el = {
      tagName,
      id,
      hidden: false,
      disabled: false,
      inert: false,
      textContent: "",
      innerHTML: "",
      value: "0",
      style: {},
      dataset: {},
      children,
      blurCount: 0,
      focusCount: 0,
      classList: {
        add: (...c) => c.forEach((x) => classes.add(x)),
        remove: (...c) => c.forEach((x) => classes.delete(x)),
        contains: (c) => classes.has(c),
        toggle: (c, f) => (f === undefined ? (classes.has(c) ? classes.delete(c) : classes.add(c)) : f ? classes.add(c) : classes.delete(c)),
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      removeAttribute(k) { attrs.delete(k); },
      appendChild(child) { children.push(child); return child; },
      querySelectorAll(sel) {
        if (sel.includes(".relic-card")) return children.filter((c) => c.className?.includes("relic-card"));
        return children.filter((c) => c.tagName === "BUTTON");
      },
      querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      removeEventListener(type, fn) {
        const arr = listeners.get(type);
        if (!arr) return;
        const idx = arr.indexOf(fn);
        if (idx >= 0) arr.splice(idx, 1);
      },
      click(detail = 1) {
        this.focus();
        const arr = listeners.get("click") || [];
        for (const fn of arr) fn({ detail, currentTarget: el, target: el, preventDefault() {} });
      },
      focus() {
        this.focusCount++;
        doc.activeElement = el;
      },
      blur() {
        this.blurCount++;
        if (doc.activeElement === el) doc.activeElement = body;
      },
      closest(sel) {
        if (tagName === "BUTTON" && sel.includes("button")) return el;
        return null;
      },
      getBoundingClientRect() { return { left: 0, top: 0, right: 1280, bottom: 60, width: 1280, height: 60 }; },
    };
    return el;
  }

  const win = {
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const arr = winListeners.get(type);
      if (!arr) return;
      const idx = arr.indexOf(fn);
      if (idx >= 0) arr.splice(idx, 1);
    },
    dispatchKeydown(code, extra = {}) {
      let prevented = false;
      const ev = {
        code,
        key: code === "Space" ? " " : code,
        repeat: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        target: doc.activeElement,
        preventDefault() { prevented = true; },
        ...extra,
      };
      const arr = winListeners.get("keydown") || [];
      for (const fn of arr) fn(ev);
      return prevented;
    },
  };

  return { doc, win, body, makeEl };
}

// =========================================================================
// Suite 49a: releaseBattleEntryFocus() unit contract & boundary safety
// =========================================================================
{
  // Null/headless safety
  assert.equal(releaseBattleEntryFocus(null, null), false, "49a: null trigger & null doc must safely return false");

  const body = { blurCount: 0, blur() { this.blurCount++; } };
  const btn = { blurCount: 0, blur() { this.blurCount++; } };
  const doc = { body, activeElement: body };
  assert.equal(releaseBattleEntryFocus(null, doc), false, "49a: activeElement === body must NOT be blurred");
  assert.equal(body.blurCount, 0, "49a: body.blur() must never be called");

  doc.activeElement = btn;
  assert.equal(releaseBattleEntryFocus(btn, doc), true, "49a: trigger button must be blurred");
  assert.equal(btn.blurCount, 1, "49a: same trigger & activeElement must blur exactly once (no double blur)");

  const otherBtn = { blurCount: 0, blur() { this.blurCount++; } };
  doc.activeElement = otherBtn;
  assert.equal(releaseBattleEntryFocus(btn, doc), true, "49a: distinct activeElement must also be blurred");
  assert.equal(otherBtn.blurCount, 1, "49a: residual activeElement must be blurred");

  console.log("[PASS] Suite 49a: releaseBattleEntryFocus() unit contract & headless boundary safety");
}

// =========================================================================
// Suite 49b & 49c & 49d: End-to-end HudController + InputController
// =========================================================================
{
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win, body } = createMockDom();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    let blastCount = 0;
    let startCount = 0;
    let chosenRelic = null;

    const hud = new HudController({
      initialModeId: "roguelite",
      onSelectMode: () => {},
      onStart: (modeId) => {
        startCount++;
        hud.onRunStarted(modeId);
      },
      onToggleMute: () => {},
      onChooseRelic: (id) => { chosenRelic = id; },
      onSetAvOffset: () => {},
      onCalibrationToggle: () => {},
      onCalibrationTap: () => 0,
      onTriggerTimeDebt: () => {},
      onTogglePause: () => {},
      onResume: () => {},
      onToggleComfort: () => {},
      onReturnToTitle: () => {},
    });

    const input = new InputController({
      canvas: doc.getElementById("game"),
      onMove: () => {},
      onTether: () => {},
      onBlast: () => { blastCount++; },
      onTogglePause: () => {},
      isModalOpen: () => Boolean(hud._getActiveDialog()),
    });

    // 49b-1: Clicking #startBtn (both mouse detail=1 and keyboard detail=0) releases focus so Beat 1 Space fires onBlast()
    const startBtn = doc.getElementById("startBtn");
    startBtn.click(1);
    assert.equal(startCount, 1, "49b: #startBtn must invoke onStart");
    assert.equal(doc.activeElement, body, "49b: focus must be released off #startBtn to body");
    win.dispatchKeydown("Space");
    assert.equal(blastCount, 1, "49b: Beat 1 Space after #startBtn mouse click must trigger onBlast()");

    // 49b-2: Clicking #playAgainBtn with keyboard (detail=0) also releases focus off hidden #endModal
    const playAgainBtn = doc.getElementById("playAgainBtn");
    playAgainBtn.click(0);
    assert.equal(startCount, 2, "49b: #playAgainBtn must invoke onStart");
    assert.equal(doc.activeElement, body, "49b: focus must be released off #playAgainBtn to body");
    win.dispatchKeydown("Space");
    assert.equal(blastCount, 2, "49b: Beat 1 Space after #playAgainBtn click must trigger onBlast()");

    console.log("[PASS] Suite 49b: #startBtn & #playAgainBtn release focus so Beat 1 Space triggers onBlast()");

    // 49c: Clicking a .relic-card releases focus so post-relic Space triggers onBlast()
    hud.openRelicDraft([
      { id: "wide_halo", tag: "◎寬容環", desc: "擴大牽引範圍" },
      { id: "tesla_arc", tag: "⚡電弧鏈", desc: "連鎖閃電" },
    ], []);
    const firstCard = doc.getElementById("relicGrid").children[0];
    assert.ok(firstCard, "49c: relic card must be created");
    assert.equal(doc.activeElement, firstCard, "49c: opening relic draft must focus first card for WCAG");
    firstCard.click(1);
    assert.equal(chosenRelic, "wide_halo", "49c: clicking relic card must select relic");
    assert.equal(doc.activeElement, body, "49c: clicking relic card must release focus to body");
    win.dispatchKeydown("Space");
    assert.equal(blastCount, 3, "49c: Space immediately after relic choice must trigger onBlast()");

    console.log("[PASS] Suite 49c: .relic-card choice releases focus so post-relic Space triggers onBlast()");

    // 49d: Programmatic onRunStarted() releases residual focus & keyboard pause restoration still works
    const modePill = doc.createElement("button");
    modePill.focus();
    assert.equal(doc.activeElement, modePill);
    hud.onRunStarted("arcade");
    assert.equal(doc.activeElement, body, "49d: programmatic onRunStarted() must release residual overlay button focus");

    const pauseBtn = doc.getElementById("pauseBtn");
    pauseBtn.focus();
    hud.setPauseOpen(true);
    hud.setPauseOpen(false);
    assert.equal(doc.activeElement, pauseBtn, "49d: keyboard pause open/close must still restore focus to #pauseBtn");

    input.detach();
    console.log("[PASS] Suite 49d: Programmatic onRunStarted() cleanup & keyboard pause focus restoration intact");
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
}

// =========================================================================
// Suite 49e: Version sync (v1.50.0) & .safe-controls 4-button invariant
// =========================================================================
{
  const swSrc = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  const pkgSrc = fs.readFileSync(path.join(rootDir, "package.json"), "utf8");
  const readmeSrc = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");
  const htmlSrc = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");
  const hudSrc = fs.readFileSync(path.join(rootDir, "src/platform/hud.js"), "utf8");

  assert.ok(hudSrc.includes("export function releaseBattleEntryFocus("), "49e: releaseBattleEntryFocus must be exported");
  assert.ok(swSrc.includes('CACHE_NAME = "dream-heresy132-v1.50.0"'), "49e: sw.js CACHE_NAME must be v1.50.0");
  assert.ok(pkgSrc.includes('"version": "1.50.0"'), "49e: package.json version must be 1.50.0");
  assert.ok(readmeSrc.includes("### v1.50.0"), "49e: README.md must contain ### v1.50.0 changelog");
  const safeStart = htmlSrc.indexOf('class="safe-controls"');
  const safeEnd = htmlSrc.indexOf("</div>", safeStart);
  const safeBtnCount = (htmlSrc.slice(safeStart, safeEnd).match(/<button\b/g) || []).length;
  assert.equal(safeBtnCount, 4, `49e: .safe-controls must keep strictly 4 buttons, got ${safeBtnCount}`);
  console.log("[PASS] Suite 49e: Version sync (v1.50.0) & 4-button .safe-controls invariant verified");
}

console.log("\nALL v1.50.0 VERIFICATION SUITES (49a-49e) PASSED (5/5)!");
