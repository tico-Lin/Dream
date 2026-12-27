/**
 * Headless Verification Suite for v1.45.0:
 * - Suite 44a: HudController.setCalibrationOpen() strict idempotency (zero spurious onCalibrationToggle)
 * - Suite 44b: End-to-end Run-Start Beat 0 preservation across avOffsetMs = 0, +120, and -80
 * - Suite 44c: Calibration-open restart & title-return boundary (sound.calibrating reset + lastBeatIndex === -1)
 * - Suite 44d: #pauseRestartBtn pointer-click focus release prevents Spacebar hijacking
 * - Suite 44e: main.js KeyT modifier-key guard, onCalibrationToggle guard, 4-button contract & v1.45.0 version sync
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GameSimulation } from "../src/core/simulation.js";
import { SoundClock } from "../src/audio/sound-clock.js";
import { HudController } from "../src/platform/hud.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function createMockElement(id = "", tagName = "DIV") {
  const classes = new Set();
  const attrs = new Map();
  const listeners = new Map();
  const children = [];
  const el = {
    id,
    tagName,
    hidden: false,
    inert: false,
    disabled: false,
    textContent: "",
    innerHTML: "",
    value: "0",
    dataset: {},
    style: { setProperty() {} },
    children,
    classList: {
      add(...cs) { cs.forEach((c) => classes.add(c)); },
      remove(...cs) { cs.forEach((c) => classes.delete(c)); },
      toggle(c, force) {
        if (force === undefined) {
          if (classes.has(c)) { classes.delete(c); return false; }
          classes.add(c); return true;
        }
        if (force) classes.add(c); else classes.delete(c);
        return Boolean(force);
      },
      contains(c) { return classes.has(c); },
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    removeAttribute(k) { attrs.delete(k); },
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
    dispatchClick(detail = 1) {
      const arr = listeners.get("click") || [];
      for (const fn of arr) {
        fn({ detail, currentTarget: el, target: el, preventDefault() {} });
      }
    },
    appendChild(child) { children.push(child); return child; },
    querySelectorAll() { return []; },
    querySelector() { return null; },
    getBoundingClientRect() { return { left: 0, top: 0, right: 320, bottom: 52, width: 320, height: 52 }; },
    focus() { globalThis.document.activeElement = el; },
    blur() { if (globalThis.document.activeElement === el) globalThis.document.activeElement = globalThis.document.body; },
  };
  return el;
}

function installMockDom() {
  const ids = [
    "game", "heartsWrap", "scoreVal", "multVal", "hudRelics", "bossBarWrap",
    "bossName", "bossHpText", "bossTrack", "bossFill", "hudBottom", "stageLabel",
    "streakLabel", "titleOverlay", "modePills", "modeDesc", "modePb", "actBanner",
    "bannerTag", "bannerQuote", "relicModal", "relicKicker", "relicTitle", "relicGrid",
    "endModal", "endCard", "endTitle", "endQuote", "stScore", "stPerf", "stTime",
    "endSeed", "muteBtn", "debtBtn", "pauseBtn", "pauseModal", "titleComfortBtn",
    "pauseComfortBtn", "calibBtn", "calibModal", "calibSlider", "calibValue",
    "calibPulse", "calibTapStatus", "calibUnmuteBtn", "creditsBox",
    "hallucinationOracle", "fakePopupLayer", "startBtn", "playAgainBtn",
    "pauseRestartBtn", "pauseResumeBtn", "pauseTitleBtn", "endTitleBtn",
    "creditsBtn", "titleCalibBtn", "calibCloseBtn", "calibMinusBtn",
    "calibPlusBtn", "calibResetBtn",
  ];
  const byId = new Map();
  for (const id of ids) byId.set(id, createMockElement(id));
  const hudTop = createMockElement("hudTop", "HEADER");
  const body = createMockElement("body", "BODY");
  const docEl = createMockElement("html", "HTML");

  const doc = {
    title: "Dream // HERESY-132",
    body,
    documentElement: docEl,
    activeElement: body,
    getElementById(id) { return byId.get(id) || null; },
    querySelector(sel) { return sel === ".hud-top" ? hudTop : null; },
    createElement(tag) { return createMockElement("", tag.toUpperCase()); },
    addEventListener() {},
    removeEventListener() {},
  };

  globalThis.document = doc;
  globalThis.window = {
    addEventListener() {},
    removeEventListener() {},
  };
  return { byId, doc, body };
}

// =========================================================================
// Suite 44a: HudController.setCalibrationOpen() strict idempotency
// =========================================================================
{
  installMockDom();
  const toggleCalls = [];
  const hud = new HudController({
    onSelectMode() {},
    onStart() {},
    onToggleMute() { return false; },
    onChooseRelic() {},
    onSetAvOffset(ms) { return ms; },
    onCalibrationToggle(open) { toggleCalls.push(open); },
    onCalibrationTap() { return 0; },
    onTriggerTimeDebt() {},
    onTogglePause() {},
    onResume() {},
    onToggleComfort() { return false; },
    onReturnToTitle() {},
  });

  // Already closed: repeated false calls must be strict no-ops
  hud.setCalibrationOpen(false);
  hud.setCalibrationOpen(false);
  assert.equal(toggleCalls.length, 0, "setCalibrationOpen(false) while closed must fire 0 toggle callbacks");

  // Open once, repeated true call is no-op
  hud.setCalibrationOpen(true);
  hud.setCalibrationOpen(true);
  assert.deepEqual(toggleCalls, [true], "setCalibrationOpen(true) must fire exactly once on transition");

  // Close once, repeated false call is no-op
  hud.setCalibrationOpen(false);
  hud.setCalibrationOpen(false);
  assert.deepEqual(toggleCalls, [true, false], "setCalibrationOpen(false) must fire exactly once on transition");
  console.log("[PASS] Suite 44a: HudController.setCalibrationOpen() strict idempotency verified");
}

// =========================================================================
// Suite 44b: End-to-end Run-Start Beat 0 preservation across avOffsetMs = 0 / +120 / -80
// =========================================================================
{
  for (const offsetMs of [0, 120, -80]) {
    installMockDom();
    const sound = new SoundClock();
    sound.setAvOffsetMs(offsetMs);

    // Deterministic virtual clock
    let fakeNowSec = 100.0;
    sound.now = () => fakeNowSec;

    const beatEvents = [];
    let hud = null;
    const sim = new GameSimulation({
      width: 1280,
      height: 720,
      modeId: "arcade",
      onEvent(evt) {
        if (evt.type === "run_started") {
          hud?.onRunStarted(evt.mode?.id);
        } else if (evt.type === "sound" && evt.name === "beat") {
          beatEvents.push(evt.beatIdx);
        }
      },
    });

    hud = new HudController({
      initialModeId: "arcade",
      initialOffsetMs: offsetMs,
      onSelectMode() {},
      onStart(modeId) {
        sound.resetOrigin();
        sim.startRun(modeId, 0);
      },
      onToggleMute() { return false; },
      onChooseRelic() {},
      onSetAvOffset(ms) { return sound.setAvOffsetMs(ms); },
      onCalibrationToggle(open) {
        if (open) {
          sound.setCalibrating(true);
        } else {
          sound.setCalibrating(false);
          if (sim.paused) {
            sound.pause();
          } else if (sound.lastBeatIndex >= 0) {
            sound.lastBeatIndex = sound.beatPhase().index;
          }
        }
      },
      onCalibrationTap() { return 0; },
      onTriggerTimeDebt() {},
      onTogglePause() {},
      onResume() {},
      onToggleComfort() { return false; },
      onReturnToTitle() {},
    });

    // Simulate clicking Start
    hud.onStart("arcade");
    assert.equal(sound.lastBeatIndex, -1, `avOffsetMs=${offsetMs}: lastBeatIndex must remain -1 right after startRun`);

    // Advance virtual time in 10ms increments across first 250ms and mirror main.js loop check
    for (let step = 0; step <= 25; step++) {
      fakeNowSec = 100.0 + step * 0.01;
      const bp = sound.beatPhase();
      if (!hud.isCalibrating && bp.index >= 0 && bp.index !== sound.lastBeatIndex && sim.isPlaying()) {
        sound.lastBeatIndex = bp.index;
        sim.onBeatTick(bp.index);
      }
    }

    assert.equal(beatEvents[0], 0, `avOffsetMs=${offsetMs}: Beat 0 (first downbeat) must fire without being silently dropped`);
    assert.equal(beatEvents.filter((b) => b === 0).length, 1, `avOffsetMs=${offsetMs}: Beat 0 must fire exactly once`);
    assert.equal(sim.warmupBeats, 1, `avOffsetMs=${offsetMs}: ACT1 warmupBeats must advance to 1 on Beat 0`);
    assert.ok(
      sim.floats.some((f) => f.text.includes("按住吸能量")),
      `avOffsetMs=${offsetMs}: Beat 0 warmup tutorial float must appear immediately`
    );
  }
  console.log("[PASS] Suite 44b: Run-Start Beat 0 preservation verified across avOffsetMs = 0 / +120 / -80");
}

// =========================================================================
// Suite 44c: Calibration-open restart & title-return boundary
// =========================================================================
{
  installMockDom();
  const sound = new SoundClock();
  let fakeNowSec = 50.0;
  sound.now = () => fakeNowSec;

  let hud = null;
  const sim = new GameSimulation({
    width: 1280,
    height: 720,
    modeId: "arcade",
    onEvent(evt) {
      if (evt.type === "run_started") hud?.onRunStarted(evt.mode?.id);
      if (evt.type === "returned_to_title") hud?.showTitleOverlay();
    },
  });

  hud = new HudController({
    initialModeId: "arcade",
    onSelectMode() {},
    onStart(modeId) {
      sound.resetOrigin();
      sim.startRun(modeId, 0);
    },
    onToggleMute() { return false; },
    onChooseRelic() {},
    onSetAvOffset(ms) { return ms; },
    onCalibrationToggle(open) {
      if (open) {
        sound.setCalibrating(true);
      } else {
        sound.setCalibrating(false);
        if (sim.paused) {
          sound.pause();
        } else if (sound.lastBeatIndex >= 0) {
          sound.lastBeatIndex = sound.beatPhase().index;
        }
      }
    },
    onCalibrationTap() { return 0; },
    onTriggerTimeDebt() {},
    onTogglePause() {},
    onResume() {},
    onToggleComfort() { return false; },
    onReturnToTitle() { sim.returnToTitle(); },
  });

  // Open calibration, then restart directly
  hud.setCalibrationOpen(true);
  assert.equal(hud.isCalibrating, true);
  assert.equal(sound.calibrating, true);

  hud.onStart("arcade");
  assert.equal(hud.isCalibrating, false, "Restart while calibrating must close calibration modal");
  assert.equal(sound.calibrating, false, "Restart while calibrating must clear sound.calibrating");
  assert.equal(sound.lastBeatIndex, -1, "Restart while calibrating must keep lastBeatIndex === -1 for Beat 0");

  // Open calibration again, then return to title
  hud.setCalibrationOpen(true);
  sim.returnToTitle();
  assert.equal(hud.isCalibrating, false, "returnToTitle while calibrating must close calibration modal");
  assert.equal(sound.calibrating, false, "returnToTitle while calibrating must clear sound.calibrating");
  console.log("[PASS] Suite 44c: Calibration-open restart & title-return boundary verified");
}

// =========================================================================
// Suite 44d: #pauseRestartBtn pointer-click focus release prevents Spacebar hijacking
// =========================================================================
{
  const { byId, doc, body } = installMockDom();
  let startCount = 0;
  const hud = new HudController({
    initialModeId: "arcade",
    onSelectMode() {},
    onStart() { startCount++; },
    onToggleMute() { return false; },
    onChooseRelic() {},
    onSetAvOffset(ms) { return ms; },
    onCalibrationToggle() {},
    onCalibrationTap() { return 0; },
    onTriggerTimeDebt() {},
    onTogglePause() {},
    onResume() {},
    onToggleComfort() { return false; },
    onReturnToTitle() {},
  });

  const pauseBtn = byId.get("pauseBtn");
  const restartBtn = byId.get("pauseRestartBtn");
  pauseBtn.focus();
  hud.setPauseOpen(true);
  assert.ok(hud._focusStack.includes(pauseBtn), "Pause modal records previously focused pauseBtn");

  // Pointer click (detail = 1) on #pauseRestartBtn must clear _focusStack & blur before setPauseOpen(false)
  restartBtn.focus();
  restartBtn.dispatchClick(1);
  assert.equal(startCount, 1, "Restart button must trigger onStart");
  assert.equal(doc.activeElement, body, "Pointer-clicked #pauseRestartBtn must release focus back to body, never #pauseBtn");
  console.log("[PASS] Suite 44d: #pauseRestartBtn pointer-click focus release verified");
}

// =========================================================================
// Suite 44e: Static guards (KeyT modifier guard, onCalibrationToggle guard, 4-btn contract, v1.45.0)
// =========================================================================
{
  const mainSrc = fs.readFileSync(path.join(rootDir, "src/main.js"), "utf8");
  const indexHtml = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");
  const swSrc = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));

  assert.ok(mainSrc.includes("else if (sound.lastBeatIndex >= 0)"), "main.js must guard onCalibrationToggle against overwriting -1 origin sentinel");
  assert.ok(
    mainSrc.includes("!e.ctrlKey") && mainSrc.includes("!e.metaKey") && mainSrc.includes("!e.altKey"),
    "main.js KeyT listener must ignore Ctrl/Meta/Alt shortcuts"
  );

  const safeMatch = indexHtml.match(/<div class="safe-controls">([\s\S]*?)<\/div>/);
  assert.ok(safeMatch, "index.html must contain .safe-controls");
  const btnCount = (safeMatch[1].match(/<button\b/g) || []).length;
  assert.equal(btnCount, 4, ".safe-controls must strictly remain 4 buttons");

  assert.ok(swSrc.includes('"dream-heresy132-v1.45.0"'), "sw.js cache version must be v1.45.0");
  assert.equal(pkg.version, "1.45.0", "package.json version must be 1.45.0");
  console.log("[PASS] Suite 44e: main.js guards, 4-button contract & v1.45.0 sync verified");
}

console.log("\nALL v1.45.0 VERIFICATION SUITES (44a-44e) PASSED!");
