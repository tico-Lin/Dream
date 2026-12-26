/**
 * Headless ESM verification for v1.43.0:
 * Suite 42a: shouldReleaseHudButtonFocus() pure helper boundary checks
 * Suite 42b: Real HudController + InputController pointer-click HUD focus release (Space triggers Beat Blast, never re-triggers mute/debt/pause)
 * Suite 42c: WCAG 2.1 keyboard/SR focus preservation (detail === 0) & calibModal Space isolation
 * Suite 42d: _syncModalIsolation() covers hallucinationOracle & actBanner across all 4 dialogs + nested Pause->Calib, while fakePopupLayer stays permanently aria-hidden="true"
 * Suite 42e: Static v1.43.0 version & .safe-controls 4-button contract verification
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

// Minimal deterministic DOM harness for HudController + InputController
function createMockElement(id = "", tagName = "DIV") {
  const attrs = new Map();
  const classes = new Set();
  const listeners = new Map();
  const el = {
    id,
    tagName: tagName.toUpperCase(),
    style: {},
    hidden: false,
    inert: false,
    disabled: false,
    textContent: "",
    innerHTML: "",
    value: "0",
    dataset: {},
    children: [],
    classList: {
      add(...names) { names.forEach((n) => classes.add(n)); },
      remove(...names) { names.forEach((n) => classes.delete(n)); },
      toggle(name, force) {
        if (force === undefined) {
          if (classes.has(name)) { classes.delete(name); return false; }
          classes.add(name); return true;
        }
        if (force) classes.add(name); else classes.delete(name);
        return Boolean(force);
      },
      contains(name) { return classes.has(name); },
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    removeAttribute(k) { attrs.delete(k); },
    hasAttribute(k) { return attrs.has(k); },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    dispatchEvent(evt) {
      const e = { ...evt, target: el, currentTarget: el, preventDefault() { this.defaultPrevented = true; } };
      const list = listeners.get(evt.type) || [];
      for (const fn of list) fn(e);
      return e;
    },
    focus() {
      globalThis.document.activeElement = el;
    },
    blur() {
      if (globalThis.document.activeElement === el) {
        globalThis.document.activeElement = globalThis.document.body;
      }
    },
    appendChild(child) {
      el.children.push(child);
      return child;
    },
    querySelectorAll() { return []; },
    querySelector() { return null; },
    getBoundingClientRect() { return { left: 0, top: 0, bottom: 48, height: 24, width: 120 }; },
    closest(selector) {
      if (el.tagName === "BUTTON" && selector.includes("button")) return el;
      return null;
    },
  };
  return el;
}

const byId = new Map();
const docListeners = new Map();
const winListeners = new Map();

function makeEl(id, tag = "DIV") {
  const el = createMockElement(id, tag);
  byId.set(id, el);
  return el;
}

const body = createMockElement("body", "BODY");
const docEl = createMockElement("html", "HTML");
docEl.style.setProperty = () => {};

const idsAndTags = [
  ["game", "CANVAS"],
  ["heartsWrap", "DIV"],
  ["scoreVal", "STRONG"],
  ["multVal", "SPAN"],
  ["hudRelics", "DIV"],
  ["bossBarWrap", "DIV"],
  ["bossName", "SPAN"],
  ["bossHpText", "SPAN"],
  ["bossTrack", "DIV"],
  ["bossFill", "DIV"],
  ["hudBottom", "DIV"],
  ["stageLabel", "SPAN"],
  ["streakLabel", "SPAN"],
  ["titleOverlay", "DIV"],
  ["modePills", "DIV"],
  ["modeDesc", "DIV"],
  ["modePb", "DIV"],
  ["actBanner", "DIV"],
  ["bannerTag", "DIV"],
  ["bannerQuote", "DIV"],
  ["relicModal", "DIV"],
  ["relicKicker", "DIV"],
  ["relicTitle", "H2"],
  ["relicGrid", "DIV"],
  ["endModal", "DIV"],
  ["endCard", "DIV"],
  ["endTitle", "DIV"],
  ["endQuote", "DIV"],
  ["stScore", "STRONG"],
  ["stPerf", "STRONG"],
  ["stTime", "STRONG"],
  ["endSeed", "DIV"],
  ["muteBtn", "BUTTON"],
  ["debtBtn", "BUTTON"],
  ["pauseBtn", "BUTTON"],
  ["pauseModal", "DIV"],
  ["pauseResumeBtn", "BUTTON"],
  ["pauseRestartBtn", "BUTTON"],
  ["pauseTitleBtn", "BUTTON"],
  ["endTitleBtn", "BUTTON"],
  ["startBtn", "BUTTON"],
  ["playAgainBtn", "BUTTON"],
  ["titleComfortBtn", "BUTTON"],
  ["pauseComfortBtn", "BUTTON"],
  ["calibBtn", "BUTTON"],
  ["titleCalibBtn", "BUTTON"],
  ["calibCloseBtn", "BUTTON"],
  ["calibMinusBtn", "BUTTON"],
  ["calibPlusBtn", "BUTTON"],
  ["calibResetBtn", "BUTTON"],
  ["calibModal", "DIV"],
  ["calibSlider", "INPUT"],
  ["calibValue", "STRONG"],
  ["calibPulse", "BUTTON"],
  ["calibTapStatus", "DIV"],
  ["calibUnmuteBtn", "BUTTON"],
  ["creditsBtn", "BUTTON"],
  ["creditsBox", "UL"],
  ["hallucinationOracle", "DIV"],
  ["fakePopupLayer", "DIV"],
];
for (const [id, tag] of idsAndTags) makeEl(id, tag);
const hudTop = createMockElement("hudTop", "HEADER");
byId.get("titleOverlay").classList.add("hidden");
byId.get("fakePopupLayer").setAttribute("aria-hidden", "true");

globalThis.document = {
  body,
  documentElement: docEl,
  activeElement: body,
  title: "Dream // HERESY-132",
  getElementById(id) { return byId.get(id) || null; },
  querySelector(sel) { return sel === ".hud-top" ? hudTop : null; },
  createElement(tag) { return createMockElement("", tag); },
  addEventListener(type, fn) {
    if (!docListeners.has(type)) docListeners.set(type, []);
    docListeners.get(type).push(fn);
  },
  removeEventListener() {},
};

globalThis.window = {
  addEventListener(type, fn) {
    if (!winListeners.has(type)) winListeners.set(type, []);
    winListeners.get(type).push(fn);
  },
  removeEventListener(type, fn) {
    const list = winListeners.get(type);
    if (!list) return;
    const idx = list.indexOf(fn);
    if (idx >= 0) list.splice(idx, 1);
  },
};

function dispatchWindowKeydown(code, target = globalThis.document.activeElement, extra = {}) {
  const evt = {
    type: "keydown",
    code,
    key: code === "Space" ? " " : code,
    repeat: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    target,
    preventDefault() { this.defaultPrevented = true; },
    ...extra,
  };
  for (const fn of winListeners.get("keydown") || []) fn(evt);
  return evt;
}

const { HudController, shouldReleaseHudButtonFocus } = await import("../src/platform/hud.js");
const { InputController } = await import("../src/platform/input.js");

// ── Suite 42a: shouldReleaseHudButtonFocus pure helper ──
assert.equal(shouldReleaseHudButtonFocus(1), true, "42a: single mouse/touch click (detail=1) must release focus");
assert.equal(shouldReleaseHudButtonFocus(2), true, "42a: double click (detail=2) must release focus");
assert.equal(shouldReleaseHudButtonFocus(0), false, "42a: keyboard/SR synthetic click (detail=0) must preserve focus");
assert.equal(shouldReleaseHudButtonFocus(-1), false, "42a: negative detail must not release focus");
assert.equal(shouldReleaseHudButtonFocus(undefined), false, "42a: undefined detail must not release focus");
assert.equal(shouldReleaseHudButtonFocus(NaN), false, "42a: NaN detail must not release focus");
assert.equal(shouldReleaseHudButtonFocus(Infinity), false, "42a: Infinity detail must not release focus");
console.log("PASS Suite 42a: shouldReleaseHudButtonFocus() boundary guard");

// ── Suite 42b: Real HudController + InputController pointer-click focus release ──
let muteCount = 0;
let debtCount = 0;
let blastCount = 0;
let pausedState = false;
let hud = null;

hud = new HudController({
  initialModeId: "arcade",
  initialOffsetMs: 0,
  initialComfortMode: false,
  initialMuted: false,
  onSelectMode() {},
  onStart() {},
  onToggleMute() {
    muteCount++;
    return muteCount % 2 === 1;
  },
  onChooseRelic() {},
  onSetAvOffset(ms) { return ms; },
  onCalibrationToggle() {},
  onCalibrationTap() { return 0; },
  onTriggerTimeDebt() { debtCount++; },
  onTogglePause() {
    pausedState = !pausedState;
    hud.setPauseOpen(pausedState);
  },
  onResume() {
    pausedState = false;
    hud.setPauseOpen(false);
  },
  onToggleComfort() { return false; },
  onReturnToTitle() {},
});

const input = new InputController({
  canvas: byId.get("game"),
  onMove() {},
  onTether() {},
  onBlast() { blastCount++; },
  onTogglePause() {
    pausedState = !pausedState;
    hud.setPauseOpen(pausedState);
  },
  onEscape() {},
  onPointerMode() {},
  isModalOpen() { return hud.hasOpenModal(); },
});

// 1) Pointer click #muteBtn -> focus released -> Space triggers Beat Blast (not mute)
const muteBtn = byId.get("muteBtn");
muteBtn.focus();
muteBtn.dispatchEvent({ type: "click", detail: 1 });
assert.equal(muteCount, 1, "42b: mouse click must toggle mute");
assert.equal(document.activeElement, body, "42b: mouse click on #muteBtn must blur back to body");
dispatchWindowKeydown("Space", document.activeElement);
assert.equal(blastCount, 1, "42b: Space after mouse-clicking #muteBtn must fire Beat Blast");
assert.equal(muteCount, 1, "42b: Space must not re-toggle mute");

// 2) Pointer click #debtBtn -> focus released -> Space triggers Beat Blast (not debt)
const debtBtn = byId.get("debtBtn");
debtBtn.focus();
debtBtn.dispatchEvent({ type: "click", detail: 1 });
assert.equal(debtCount, 1, "42b: mouse click must trigger time debt");
assert.equal(document.activeElement, body, "42b: mouse click on #debtBtn must blur back to body");
dispatchWindowKeydown("Space", document.activeElement);
assert.equal(blastCount, 2, "42b: Space after mouse-clicking #debtBtn must fire Beat Blast");
assert.equal(debtCount, 1, "42b: Space must not re-trigger debt");

// 3) Pointer click #pauseBtn -> click #pauseResumeBtn -> focus NOT returned to #pauseBtn -> Space triggers Beat Blast
const pauseBtn = byId.get("pauseBtn");
pauseBtn.focus();
pauseBtn.dispatchEvent({ type: "click", detail: 1 });
assert.equal(pausedState, true, "42b: mouse click on #pauseBtn must open pause modal");
assert.equal(document.activeElement, byId.get("pauseResumeBtn"), "42b: pause modal must focus #pauseResumeBtn");
byId.get("pauseResumeBtn").dispatchEvent({ type: "click", detail: 1 });
assert.equal(pausedState, false, "42b: clicking #pauseResumeBtn must resume game");
assert.notEqual(document.activeElement, pauseBtn, "42b: mouse resume must NEVER return focus to #pauseBtn");
assert.equal(document.activeElement, body, "42b: mouse resume must leave activeElement on body");
dispatchWindowKeydown("Space", document.activeElement);
assert.equal(blastCount, 3, "42b: Space after mouse-resuming must fire Beat Blast");
assert.equal(pausedState, false, "42b: Space after mouse-resuming must NOT re-pause game");
console.log("PASS Suite 42b: Pointer-click HUD buttons & Resume never hijack Spacebar Beat Blast");

// ── Suite 42c: Keyboard / Assistive Tech (detail === 0) preservation & calibModal Space isolation ──
// Keyboard Tab to #calibBtn -> Enter (detail: 0) -> close via keyboard (detail: 0) -> focus restores to #calibBtn
const calibBtn = byId.get("calibBtn");
calibBtn.focus();
calibBtn.dispatchEvent({ type: "click", detail: 0 });
assert.equal(hud.isCalibrating, true, "42c: keyboard click must open calibration modal");
const blastBeforeCalib = blastCount;
dispatchWindowKeydown("Space", byId.get("calibPulse"));
assert.equal(blastCount, blastBeforeCalib, "42c: Space during calibModal must NEVER trigger game Beat Blast");
byId.get("calibCloseBtn").dispatchEvent({ type: "click", detail: 0 });
assert.equal(hud.isCalibrating, false, "42c: keyboard close must close calibration modal");
assert.equal(document.activeElement, calibBtn, "42c: keyboard close must restore focus to #calibBtn (WCAG 2.1)");

// Keyboard Tab to #muteBtn -> Enter (detail: 0) -> focus stays on #muteBtn
muteBtn.focus();
muteBtn.dispatchEvent({ type: "click", detail: 0 });
assert.equal(document.activeElement, muteBtn, "42c: keyboard activation of #muteBtn must preserve focus");
muteBtn.blur();
console.log("PASS Suite 42c: WCAG 2.1 keyboard focus preservation & calibModal Space isolation");

// ── Suite 42d: _syncModalIsolation() covers hallucinationOracle & actBanner + protects fakePopupLayer ──
const oracle = byId.get("hallucinationOracle");
const banner = byId.get("actBanner");
const fakePopup = byId.get("fakePopupLayer");

// 1) Pause modal
hud.setPauseOpen(true);
assert.equal(oracle.getAttribute("aria-hidden"), "true", "42d: pauseModal must hide hallucinationOracle");
assert.equal(oracle.inert, true, "42d: pauseModal must set hallucinationOracle.inert");
assert.equal(banner.getAttribute("aria-hidden"), "true", "42d: pauseModal must hide actBanner");
assert.equal(banner.inert, true, "42d: pauseModal must set actBanner.inert");
assert.equal(fakePopup.getAttribute("aria-hidden"), "true", "42d: fakePopupLayer stays aria-hidden");

// 2) Nested Pause -> Calib -> close Calib (Pause still open!)
hud.setCalibrationOpen(true);
assert.equal(oracle.inert, true, "42d: nested calibModal keeps hallucinationOracle isolated");
hud.setCalibrationOpen(false);
assert.equal(oracle.getAttribute("aria-hidden"), "true", "42d: closing nested calibModal while paused keeps hallucinationOracle hidden");
assert.equal(banner.inert, true, "42d: closing nested calibModal while paused keeps actBanner inert");
hud.setPauseOpen(false);
assert.equal(oracle.getAttribute("aria-hidden"), null, "42d: closing all modals restores hallucinationOracle aria-hidden");
assert.equal(oracle.inert, false, "42d: closing all modals restores hallucinationOracle.inert");
assert.equal(banner.getAttribute("aria-hidden"), null, "42d: closing all modals restores actBanner aria-hidden");
assert.equal(banner.inert, false, "42d: closing all modals restores actBanner.inert");
assert.equal(fakePopup.getAttribute("aria-hidden"), "true", "42d: closing all modals MUST preserve fakePopupLayer aria-hidden=true");
assert.equal(fakePopup.inert, true, "42d: fakePopupLayer stays inert");

// 3) Relic modal & End modal
byId.get("relicModal").classList.add("open");
hud._syncModalIsolation();
assert.equal(oracle.getAttribute("aria-hidden"), "true", "42d: relicModal must hide hallucinationOracle");
assert.equal(banner.inert, true, "42d: relicModal must inert actBanner");
byId.get("relicModal").classList.remove("open");
hud._syncModalIsolation();
assert.equal(fakePopup.getAttribute("aria-hidden"), "true", "42d: relicModal close preserves fakePopupLayer");

byId.get("endModal").classList.add("open");
hud._syncModalIsolation();
assert.equal(oracle.getAttribute("aria-hidden"), "true", "42d: endModal must hide hallucinationOracle");
assert.equal(banner.getAttribute("aria-hidden"), "true", "42d: endModal must hide actBanner");
byId.get("endModal").classList.remove("open");
hud._syncModalIsolation();
assert.equal(oracle.inert, false, "42d: endModal close restores hallucinationOracle");
assert.equal(fakePopup.getAttribute("aria-hidden"), "true", "42d: endModal close preserves fakePopupLayer");

input.detach();
console.log("PASS Suite 42d: _syncModalIsolation() covers hallucinationOracle & actBanner while protecting fakePopupLayer");

// ── Suite 42e: Static v1.43.0 & 4-button .safe-controls contract ──
const swSrc = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
const pkgJson = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
const readmeSrc = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");
const htmlSrc = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");

assert.ok(swSrc.includes("dream-heresy132-v1.43.0"), "42e: sw.js cache name must be v1.43.0");
assert.equal(pkgJson.version, "1.43.0", "42e: package.json version must be 1.43.0");
assert.ok(readmeSrc.includes("### v1.43.0"), "42e: README.md must include v1.43.0 changelog");
const safeControlsMatch = htmlSrc.match(/<div class="safe-controls">([\s\S]*?)<\/div>/);
assert.ok(safeControlsMatch, "42e: index.html must contain .safe-controls");
const safeButtons = safeControlsMatch[1].match(/<button\b/g) || [];
assert.equal(safeButtons.length, 4, "42e: .safe-controls must strictly contain 4 buttons");
assert.ok(
  htmlSrc.includes('id="fakePopupLayer" aria-hidden="true"'),
  '42e: index.html fakePopupLayer must have aria-hidden="true"'
);
console.log("PASS Suite 42e: v1.43.0 static version & .safe-controls 4-button contract verified");

console.log("\nALL v1.43.0 SUITES (42a–42e) PASSED 100%!");
