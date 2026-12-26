/**
 * Headless Node.js ESM verification for Dream v1.37.0:
 * Calibration Modal Muted Deadlock Fix & Stacked-Dialog Focus Guard (Suite 36a–36f).
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import {
  CALIB_DEFAULT_HINT,
  CALIB_MUTED_HINT,
  getCalibrationAudioHint,
  HudController,
} from "../src/platform/hud.js";

function createMockHudEnv({ initialMuted = false, onToggleMute = null, onCalibrationToggle = null } = {}) {
  const elements = new Map();
  const docListeners = new Map();
  let activeElement = null;

  function makeEl(id, tag = "div") {
    const classes = new Set();
    const attrs = new Map();
    const listeners = new Map();
    const el = {
      id,
      tagName: tag.toUpperCase(),
      hidden: false,
      inert: false,
      textContent: "",
      value: "0",
      style: {},
      dataset: {},
      classList: {
        add: (...cls) => cls.forEach((c) => classes.add(c)),
        remove: (...cls) => cls.forEach((c) => classes.delete(c)),
        toggle: (c, force) => {
          const on = force === undefined ? !classes.has(c) : Boolean(force);
          if (on) classes.add(c);
          else classes.delete(c);
          return on;
        },
        contains: (c) => classes.has(c),
      },
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
      removeAttribute: (k) => attrs.delete(k),
      addEventListener: (type, fn) => {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatch: (type, ev = {}) => {
        const list = listeners.get(type) || [];
        for (const fn of list) fn(ev);
      },
      focus: () => {
        activeElement = el;
      },
      appendChild: () => {},
      querySelectorAll: () => [],
      getBoundingClientRect: () => ({ bottom: 56, height: 24 }),
    };
    elements.set(id, el);
    return el;
  }

  const ids = [
    "game", "heartsWrap", "scoreVal", "multVal", "hudRelics", "bossBarWrap",
    "bossName", "bossHpText", "bossTrack", "bossFill", "hudBottom", "stageLabel",
    "streakLabel", "titleOverlay", "modePills", "modeDesc", "modePb", "actBanner",
    "bannerTag", "bannerQuote", "relicModal", "relicKicker", "relicTitle", "relicGrid",
    "endModal", "endCard", "endTitle", "endQuote", "stScore", "stPerf", "stTime",
    "endSeed", "muteBtn", "debtBtn", "pauseBtn", "pauseModal", "titleComfortBtn",
    "pauseComfortBtn", "calibBtn", "calibModal", "calibSlider", "calibValue",
    "calibPulse", "calibTapStatus", "calibUnmuteBtn", "calibResetBtn", "calibCloseBtn",
    "calibMinusBtn", "calibPlusBtn", "titleCalibBtn", "creditsBox", "creditsBtn",
    "hallucinationOracle", "fakePopupLayer", "startBtn", "playAgainBtn",
    "pauseRestartBtn", "pauseResumeBtn", "pauseTitleBtn", "endTitleBtn",
  ];
  for (const id of ids) makeEl(id, id.endsWith("Btn") || id === "calibPulse" ? "button" : "div");
  const hudTop = makeEl("__hudTop", "div");
  elements.get("calibUnmuteBtn").hidden = true;

  // Wire querySelectorAll on calibModal to return its interactive controls in DOM order
  const calibControls = [
    elements.get("calibPulse"),
    elements.get("calibUnmuteBtn"),
    elements.get("calibMinusBtn"),
    elements.get("calibSlider"),
    elements.get("calibPlusBtn"),
    elements.get("calibResetBtn"),
    elements.get("calibCloseBtn"),
  ];
  elements.get("calibModal").querySelectorAll = () => calibControls;

  const bodyClasses = new Set();
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;

  globalThis.document = {
    getElementById: (id) => elements.get(id) || null,
    querySelector: (sel) => (sel === ".hud-top" ? hudTop : null),
    createElement: (tag) => makeEl(`__dyn_${Math.random()}`, tag),
    documentElement: { style: { setProperty: () => {} } },
    body: {
      classList: {
        add: (...c) => c.forEach((x) => bodyClasses.add(x)),
        remove: (...c) => c.forEach((x) => bodyClasses.delete(x)),
        toggle: (c, f) => (f ? bodyClasses.add(c) : bodyClasses.delete(c)),
        contains: (c) => bodyClasses.has(c),
      },
    },
    get activeElement() {
      return activeElement;
    },
    set activeElement(v) {
      activeElement = v;
    },
    addEventListener: (type, fn) => {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    dispatch: (type, ev) => {
      for (const fn of docListeners.get(type) || []) fn(ev);
    },
  };
  globalThis.window = { addEventListener: () => {} };

  let mutedState = Boolean(initialMuted);
  let offsetMs = 0;
  const hud = new HudController({
    initialModeId: "arcade",
    initialMuted: mutedState,
    initialOffsetMs: 0,
    onStart: () => {},
    onToggleMute: () => {
      if (onToggleMute) {
        mutedState = Boolean(onToggleMute(mutedState));
      } else {
        mutedState = !mutedState;
      }
      return mutedState;
    },
    onSetAvOffset: (v) => {
      offsetMs = v;
      return offsetMs;
    },
    onCalibrationToggle: (open) => onCalibrationToggle?.(open, hud),
    onCalibrationTap: () => 0,
  });

  return {
    hud,
    el: (id) => (id === ".hud-top" ? hudTop : elements.get(id)),
    getActive: () => activeElement,
    setActive: (el) => {
      activeElement = el;
    },
    pressTab: (shiftKey = false) => {
      let prevented = false;
      globalThis.document.dispatch("keydown", {
        key: "Tab",
        code: "Tab",
        shiftKey,
        preventDefault: () => {
          prevented = true;
        },
      });
      return prevented;
    },
    cleanup: () => {
      globalThis.document = prevDoc;
      globalThis.window = prevWin;
    },
  };
}

// =========================================================================
// 36a. Pure helper getCalibrationAudioHint() contract
// =========================================================================
{
  const muted = getCalibrationAudioHint(true);
  assert.equal(muted.showUnmute, true, "Muted state must show inline unmute button");
  assert.equal(muted.text, CALIB_MUTED_HINT);
  assert.ok(!muted.text.includes("右上角"), "Hint must not instruct clicking inert top-right button");

  const unmuted = getCalibrationAudioHint(false);
  assert.equal(unmuted.showUnmute, false, "Unmuted state must hide inline unmute button");
  assert.equal(unmuted.text, CALIB_DEFAULT_HINT);

  const customUnmuted = getCalibrationAudioHint(false, "自訂提示");
  assert.equal(customUnmuted.text, "自訂提示");
  assert.equal(customUnmuted.showUnmute, false);

  const customMuted = getCalibrationAudioHint(true, "自訂提示");
  assert.equal(customMuted.text, CALIB_MUTED_HINT);
  assert.equal(customMuted.showUnmute, true);
}

// =========================================================================
// 36b. Muted #calibModal opens with visible #calibUnmuteBtn, focuses it,
//      and clicking it unmutes, hides itself, updates status, and focuses #calibPulse
// =========================================================================
{
  const env = createMockHudEnv({ initialMuted: true });
  try {
    env.setActive(env.el("titleCalibBtn"));
    env.hud.setCalibrationOpen(true);

    assert.equal(env.el(".hud-top").inert, true, ".hud-top must remain inert while calibModal is open");
    assert.equal(env.el("calibUnmuteBtn").hidden, false, "#calibUnmuteBtn must be visible when muted");
    assert.equal(env.el("calibTapStatus").textContent, CALIB_MUTED_HINT);
    assert.equal(env.getActive(), env.el("calibUnmuteBtn"), "Initial focus in muted calibModal should land on #calibUnmuteBtn");

    // Clicking #calibUnmuteBtn unmutes cleanly inside the modal and hands focus to #calibPulse
    env.el("calibUnmuteBtn").dispatch("click");
    assert.equal(env.hud.isMuted, false, "Clicking #calibUnmuteBtn must unmute audio");
    assert.equal(env.el("calibUnmuteBtn").hidden, true, "#calibUnmuteBtn must hide immediately after unmuting");
    assert.equal(env.el("calibTapStatus").textContent, CALIB_DEFAULT_HINT);
    assert.equal(env.el("muteBtn").textContent, "🔊 132 BPM");
    assert.equal(env.el("muteBtn").getAttribute("aria-pressed"), "false");
    assert.equal(env.getActive(), env.el("calibPulse"), "Focus must transfer to #calibPulse immediately after unmuting");

    // Closing returns focus to #titleCalibBtn
    env.hud.setCalibrationOpen(false);
    assert.equal(env.getActive(), env.el("titleCalibBtn"));
    assert.equal(env.el(".hud-top").inert, false);
  } finally {
    env.cleanup();
  }
}

// =========================================================================
// 36c. Unmuted #calibModal keeps #calibUnmuteBtn hidden and Tab focus trap skips it
// =========================================================================
{
  const env = createMockHudEnv({ initialMuted: false });
  try {
    env.setActive(env.el("titleCalibBtn"));
    env.hud.setCalibrationOpen(true);
    assert.equal(env.el("calibUnmuteBtn").hidden, true, "#calibUnmuteBtn must stay hidden when unmuted");
    assert.equal(env.getActive(), env.el("calibPulse"), "Initial focus when unmuted must land on #calibPulse");

    // Tab from #calibPulse must jump directly to #calibMinusBtn, skipping hidden #calibUnmuteBtn
    const prevented = env.pressTab(false);
    assert.equal(prevented, true);
    assert.equal(env.getActive(), env.el("calibMinusBtn"), "Tab focus trap must skip hidden #calibUnmuteBtn");
  } finally {
    env.cleanup();
  }
}

// =========================================================================
// 36d. P0 Stacked-Dialog Focus Guard: In-game open calibration -> auto-pause
//      must NOT hijack focus into inert #pauseModal, and close hands off cleanly
// =========================================================================
{
  const env = createMockHudEnv({
    initialMuted: false,
    onCalibrationToggle: (open, hud) => {
      // Mirrors main.js: opening calibration during gameplay calls sim.setPaused(true) -> hud.setPauseOpen(true)
      if (open) hud.setPauseOpen(true);
    },
  });
  try {
    env.el("titleOverlay").classList.add("hidden");
    env.setActive(env.el("calibBtn"));
    env.hud.setCalibrationOpen(true);

    assert.equal(env.el("pauseModal").classList.contains("open"), true, "Auto-pause must open #pauseModal underneath");
    assert.equal(env.el("pauseModal").inert, true, "#pauseModal behind #calibModal must be inert");
    assert.equal(env.el("pauseModal").getAttribute("aria-hidden"), "true");
    assert.equal(env.getActive(), env.el("calibPulse"), "Auto-pause MUST NOT hijack focus from #calibPulse to inert #pauseResumeBtn");
    assert.equal(env.hud._focusStack.length, 1, "_focusStack must contain only the original #calibBtn trigger");

    // Closing #calibModal reveals #pauseModal and moves focus cleanly to #pauseResumeBtn
    env.hud.setCalibrationOpen(false);
    assert.equal(env.el("pauseModal").inert, false, "#pauseModal must be un-inerted before focusing #pauseResumeBtn");
    assert.equal(env.getActive(), env.el("pauseResumeBtn"), "Closing in-game #calibModal must hand focus to #pauseResumeBtn");

    // Resuming game closes #pauseModal and restores focus back to original #calibBtn
    env.hud.setPauseOpen(false);
    assert.equal(env.el(".hud-top").inert, false);
    assert.equal(env.getActive(), env.el("calibBtn"), "Closing #pauseModal must restore original #calibBtn focus");
    assert.equal(env.hud._focusStack.length, 0, "_focusStack must be completely drained");
  } finally {
    env.cleanup();
  }
}

// =========================================================================
// 36e. Already-paused -> open calibration -> close calibration -> resume pause
//      plus Reset button muted-state preservation
// =========================================================================
{
  const env = createMockHudEnv({ initialMuted: true });
  try {
    env.el("titleOverlay").classList.add("hidden");
    env.setActive(env.el("pauseBtn"));
    env.hud.setPauseOpen(true);
    assert.equal(env.getActive(), env.el("pauseResumeBtn"));

    // Open calibration on top of an already-open pause modal
    env.hud.setCalibrationOpen(true);
    assert.equal(env.getActive(), env.el("calibUnmuteBtn"));
    assert.equal(env.hud._focusStack.length, 2);

    // Clicking Reset while muted must keep muted warning instead of stale unmuted hint
    env.el("calibResetBtn").dispatch("click");
    assert.equal(env.el("calibTapStatus").textContent, CALIB_MUTED_HINT);

    // Closing calibration restores #pauseResumeBtn and drains top stack entry
    env.hud.setCalibrationOpen(false);
    assert.equal(env.getActive(), env.el("pauseResumeBtn"));
    assert.equal(env.hud._focusStack.length, 1);

    // Closing pause restores #pauseBtn and drains stack to 0
    env.hud.setPauseOpen(false);
    assert.equal(env.getActive(), env.el("pauseBtn"));
    assert.equal(env.hud._focusStack.length, 0);
  } finally {
    env.cleanup();
  }
}

// =========================================================================
// 36f. Static parity: v1.37.0 cache/package/README & 4-button .safe-controls guard
// =========================================================================
{
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../styles/main.css", import.meta.url), "utf8");
  const sw = fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8");
  const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const readme = fs.readFileSync(new URL("../README.md", import.meta.url), "utf8");

  assert.ok(html.includes('id="calibUnmuteBtn"'), "index.html must include #calibUnmuteBtn inside #calibModal");
  assert.ok(css.includes(".calib-unmute-btn[hidden]"), "main.css must preserve [hidden] display:none on .calib-unmute-btn");

  const safeControlsMatch = html.match(/<div class="safe-controls">([\s\S]*?)<\/div>/);
  assert.ok(safeControlsMatch, ".safe-controls block must exist");
  const topBtnCount = (safeControlsMatch[1].match(/<button\b/g) || []).length;
  assert.equal(topBtnCount, 4, ".safe-controls must remain strictly 4 buttons (zero HUD bloat)");

  assert.ok(sw.includes('"dream-heresy132-v1.37.0"'), "sw.js cache version must bump to v1.37.0");
  assert.equal(pkg.version, "1.37.0", "package.json version must bump to 1.37.0");
  assert.ok(readme.includes("### v1.37.0"), "README.md must document v1.37.0");
}

console.log("PASS: v1.37.0 Calibration Muted Deadlock Fix & Stacked-Dialog Focus Guard (Suite 36a–36f, 6/6)");
