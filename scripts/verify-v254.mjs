#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  WORLD_W,
  WORLD_H,
  RING_CX,
  RING_CY,
  INNER_R,
  OUTER_R,
  TRACK_INNER,
  TRACK_OUTER,
  STATE_PLAYING,
  STATE_PAUSED,
  STATE_OVER,
  EVT_FLIP,
  EVT_PASS,
  EVT_ORB,
  EVT_GAME_OVER,
  MAX_HAZARDS,
  TWO_PI,
  normAngle,
  angleDiffForward,
  NeonOrbitEngine,
} from "../src/games/neon-orbit/engine.js";
import { mountNeonOrbit } from "../src/games/neon-orbit/index.js";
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

// 1. Headless 120Hz polar physics, track flip, pass scoring, orb pickup, collision & safe-zone geometry
test("1. NeonOrbitEngine 120Hz polar physics, safe zone, flip, scoring, orb pickup & collision", () => {
  // Safe zone y >= 166 check (outer ring top + spike clearance <= 14px)
  assert.ok(RING_CY - OUTER_R - 14 >= 166, `Ring top must stay inside safe zone y >= 166 (got ${RING_CY - OUTER_R - 14})`);
  assert.ok(RING_CY + OUTER_R + 14 <= WORLD_H, "Ring bottom must stay inside 360x640 viewport");
  assert.ok(RING_CX - OUTER_R - 14 >= 0 && RING_CX + OUTER_R + 14 <= WORLD_W, "Ring horizontal bounds must fit 360px");
  assert.ok(OUTER_R - INNER_R >= 36, "Inner/outer track separation must be clearly distinguishable");

  const eng = new NeonOrbitEngine(2026054);
  assert.equal(eng.state, STATE_PLAYING);
  assert.equal(eng.track, TRACK_OUTER);

  // Instant track flip emits EVT_FLIP and toggles track
  assert.equal(eng.flipTrack(), true);
  assert.equal(eng.track, TRACK_INNER);
  assert.ok(eng.events.slice(0, eng.eventCount).includes(EVT_FLIP));

  // Toggle back to outer
  eng.flipTrack();
  assert.equal(eng.track, TRACK_OUTER);

  // Verify no two active hazards occupy overlapping angular windows on opposite tracks (zero double-wall)
  const checkNoDoubleWall = () => {
    for (let i = 0; i < MAX_HAZARDS; i++) {
      if (!eng.hazActive[i]) continue;
      for (let j = i + 1; j < MAX_HAZARDS; j++) {
        if (!eng.hazActive[j]) continue;
        if (eng.hazTrack[i] === eng.hazTrack[j]) continue;
        const d1 = angleDiffForward(eng.hazAngle[i], eng.hazAngle[j]);
        const d2 = angleDiffForward(eng.hazAngle[j], eng.hazAngle[i]);
        const overlap = d1 < eng.hazSpan[i] || d2 < eng.hazSpan[j];
        assert.equal(overlap, false, "Hazards on opposite tracks must never form an impassable double-wall");
      }
    }
  };
  checkNoDoubleWall();

  // Simulate an intelligent player who flips whenever an upcoming hazard is on the same track
  let sawPass = false;
  let sawOrb = false;
  for (let step = 0; step < 1800; step++) {
    // Look ahead ~0.35 rad for any same-track hazard
    for (let i = 0; i < MAX_HAZARDS; i++) {
      if (!eng.hazActive[i] || eng.hazTrack[i] !== eng.track) continue;
      const ahead = angleDiffForward(eng.playerAngle, eng.hazAngle[i]);
      if (ahead > 0.05 && ahead < 0.35) {
        eng.flipTrack();
        break;
      }
    }
    eng.stepFixed(1);
    for (let e = 0; e < eng.eventCount; e++) {
      if (eng.events[e] === EVT_PASS) sawPass = true;
      if (eng.events[e] === EVT_ORB) sawOrb = true;
    }
    if (step % 120 === 0) checkNoDoubleWall();
    assert.equal(eng.state, STATE_PLAYING, `Smart dodger should stay alive at step ${step}`);
  }
  assert.ok(sawPass && eng.score >= 8, `Expected clean passes and score >= 8, got score=${eng.score}`);
  assert.ok(sawOrb && eng.orbs >= 1, `Expected at least 1 bonus orb collected, got orbs=${eng.orbs}`);
  assert.ok(eng.bestCombo >= 8, `Expected combo streak >= 8, got ${eng.bestCombo}`);

  // Deterministic collision test: reset and do NOT dodge -> must hit first outer hazard cleanly
  eng.reset(2026054);
  let crashed = false;
  for (let step = 0; step < 600; step++) {
    eng.stepFixed(1);
    if (eng.state === STATE_OVER) {
      crashed = true;
      assert.ok(eng.events.slice(0, eng.eventCount).includes(EVT_GAME_OVER));
      break;
    }
  }
  assert.equal(crashed, true, "Not dodging same-track hazard must trigger STATE_OVER");

  // Angle normalization sanity
  assert.ok(Math.abs(normAngle(-Math.PI) - Math.PI) < 1e-9);
  assert.ok(normAngle(TWO_PI * 3 + 0.5) < TWO_PI);
});

// 2. Test 58 real-time auto-pause (visibilitychange + window.blur, never auto-resume, 180ms guard, zero listener leaks)
test("2. mountNeonOrbit Test 58 auto-pause, 180ms resume guard, data-ui-control & zero listener leaks", () => {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCaf = globalThis.cancelAnimationFrame;
  const prevPerf = globalThis.performance;

  let nowMs = 1000;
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
      getAttribute(k) {
        return this.attributes.get(k) ?? null;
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
          rotate() {},
          beginPath() {},
          closePath() {},
          arc() {},
          moveTo() {},
          lineTo() {},
          stroke() {},
          fill() {},
          setLineDash() {},
          fillText() {},
        };
      },
      querySelector(sel) {
        if (sel.includes("score") || sel.includes("best")) {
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
  globalThis.performance = { now: () => nowMs };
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
  const audioCalls = [];
  const audio = {
    playUiClick: (p) => audioCalls.push(["click", p]),
    playLead: (...a) => audioCalls.push(["lead", ...a]),
    playChord: (...a) => audioCalls.push(["chord", ...a]),
  };

  let destroy = null;
  try {
    destroy = mountNeonOrbit(container, {
      audio,
      getSettings: () => ({ comfortMode: false }),
      onExit: () => {},
      onScoreSaved: () => {},
    });

    const hud = container.children[1];
    const overlay = container.children[2];
    assert.ok(hud.innerHTML.includes('data-ui-control="1"'), "HUD buttons must have data-ui-control='1'");
    assert.equal(overlay.style.display, "none");

    // 1) window.blur must auto-pause and show pause overlay
    for (const fn of winListeners.get("blur") || []) fn();
    assert.equal(overlay.style.display, "flex", "window.blur must open pause overlay");
    assert.ok(overlay.innerHTML.includes('data-action="resume"') && overlay.innerHTML.includes('data-ui-control="1"'));

    // 2) Returning focus must NEVER auto-resume
    for (const fn of docListeners.get("visibilitychange") || []) fn();
    assert.equal(overlay.style.display, "flex", "visibilitychange visible must never auto-resume");

    // 3) Clicking resume within 180ms guard must be ignored
    const resumeBtn = { dataset: { action: "resume" }, blurred: false, blur() { this.blurred = true; }, closest: () => null };
    resumeBtn.closest = () => resumeBtn;
    nowMs += 80; // Only 80ms elapsed (< 180ms)
    overlay.dispatch("click", { target: resumeBtn, detail: 1, stopPropagation() {} });
    assert.equal(overlay.style.display, "flex", "Resume within 180ms guard must be blocked");
    assert.equal(resumeBtn.blurred, true, "Pointer click on UI button must call btn.blur()");

    // 4) Clicking resume after 180ms guard must resume cleanly
    nowMs += 140; // Total 220ms (> 180ms)
    overlay.dispatch("click", { target: resumeBtn, detail: 1, stopPropagation() {} });
    assert.equal(overlay.style.display, "none", "Resume after 180ms guard must hide pause overlay");

    // 5) document.hidden = true via visibilitychange must auto-pause
    globalThis.document.hidden = true;
    for (const fn of docListeners.get("visibilitychange") || []) fn();
    assert.equal(overlay.style.display, "flex", "visibilitychange hidden must auto-pause");

    // 6) destroy() must leak 0 window/document listeners and cancel RAF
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

// 3. Registry 29 playable cartridges, sw.js v2.54.0 precache, DRM2- roundtrip & zero age stereotypes
test("3. Registry 29 playable cartridges, sw.js v2.54.0 precache, DRM2- roundtrip & zero age stereotypes", () => {
  const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
  assert.equal(playable.length, 29, `Expected 29 playable cartridges, got ${playable.length}`);
  const entry = playable.find((g) => g.id === "neon-orbit");
  assert.ok(entry, "neon-orbit must be registered in GAME_REGISTRY");
  assert.equal(entry.title, "星環躍遷");
  assert.equal(entry.enTitle, "NEON ORBIT");

  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  assert.equal(pkg.version, "2.54.0");

  const swSrc = readFileSync(resolve(root, "sw.js"), "utf8");
  assert.ok(swSrc.includes('const CACHE_NAME = "dream-arcade-v2.54.0";'));
  assert.ok(swSrc.includes("./src/games/neon-orbit/engine.js"));
  assert.ok(swSrc.includes("./src/games/neon-orbit/index.js"));

  // DRM2- roundtrip compatibility
  recordGameResult("neon-orbit", { score: 42, combo: 19, rank: "A" });
  const code = exportSaveCode();
  assert.ok(code.startsWith("DRM2-"));
  const imported = importSaveCode(code);
  assert.equal(imported.ok, true);
  assert.equal(loadState().records["neon-orbit"].bestScore, 42);
  assert.equal(loadState().records["neon-orbit"].bestCombo, 19);

  // Zero age-stereotype scan
  const forbiddenRe = /小朋友|兒童|銀髮|長輩|老人|青年組|年輕人|小孩|孩童|幼童|高齡|樂齡/;
  for (const rel of [
    "src/games/neon-orbit/engine.js",
    "src/games/neon-orbit/index.js",
    "src/games/registry.js",
    "README.md",
  ]) {
    const content = readFileSync(resolve(root, rel), "utf8");
    assert.equal(forbiddenRe.test(content), false, `${rel} must not contain age stereotypes`);
  }
});

console.log(`[verify-v254] ALL ${passed}/${passed} SUITES PASSED!`);
