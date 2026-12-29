/**
 * Dream 2.0 — v2.31.0 Standalone Verification Suite
 * Verifies BEAT DROP 1K/3K/5K multi-lane charts, simultaneous chords, independent dual-lane holds,
 * 360x640 5K lane width >= 60px, multi-finger pointerId isolation, DRM2- multi-lane roundtrip,
 * zero age-stereotype wording scan, and v2.31.0 release sync.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { BEAT_DROP_TRACKS, buildTrackChart } from "../src/games/beat-drop/tracks.js";
import { BeatDropEngine } from "../src/games/beat-drop/engine.js";
import { recordGameResult, exportSaveCode, importSaveCode } from "../src/core/storage.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

let passed = 0;

// 1. BeatDrop 1K/3K/5K multi-lane chart invariants, chords, independent dual-lane holds & DRM2- roundtrip
(() => {
  for (const track of BEAT_DROP_TRACKS) {
    for (const lanes of [1, 3, 5]) {
      const chart = buildTrackChart(track, lanes);
      assert.equal(chart.laneCount, lanes);
      assert.ok(chart.notes.length > 0, `${track.id} ${lanes}K must generate notes`);
      const usedLanes = new Set();
      const lastEndByLane = new Array(lanes).fill(-10);
      for (const n of chart.notes) {
        assert.ok(n.lane >= 0 && n.lane < lanes, `lane ${n.lane} out of range for ${lanes}K`);
        usedLanes.add(n.lane);
        assert.ok(
          n.timeSec >= lastEndByLane[n.lane] - 1e-6,
          `Overlap detected on ${track.id} ${lanes}K lane ${n.lane}`
        );
        lastEndByLane[n.lane] = n.endTimeSec;
      }
      if (lanes > 1) {
        assert.equal(usedLanes.size, lanes, `${track.id} ${lanes}K must utilize all ${lanes} lanes`);
      }
    }
  }

  const e5 = new BeatDropEngine("hyper-nova", 5);
  assert.equal(e5.laneCount, 5);
  let chordPair = null;
  for (let i = 1; i < e5.notes.length; i++) {
    if (Math.abs(e5.notes[i].timeSec - e5.notes[i - 1].timeSec) < 1e-6 && e5.notes[i].lane !== e5.notes[i - 1].lane) {
      chordPair = [e5.notes[i - 1], e5.notes[i]];
      break;
    }
  }
  assert.ok(chordPair, "hyper-nova 5K must contain simultaneous chord notes");
  const wrongLane = [0, 1, 2, 3, 4].find((l) => l !== chordPair[0].lane && l !== chordPair[1].lane);
  assert.equal(e5.press(chordPair[0].timeSec, wrongLane).hit, false);
  assert.equal(e5.press(chordPair[0].timeSec, chordPair[0].lane).grade, "PERFECT");
  assert.equal(e5.press(chordPair[1].timeSec, chordPair[1].lane).grade, "PERFECT");

  const eHold = new BeatDropEngine("neon-pulse", 3);
  eHold.notes = [
    { id: 1, lane: 0, type: "hold", beat: 4, timeSec: 2.0, holdBeats: 2, endBeat: 6, endTimeSec: 3.0, judged: false, result: null, holding: false, holdFinished: false, nextTickBeat: 4.5 },
    { id: 2, lane: 2, type: "hold", beat: 4, timeSec: 2.0, holdBeats: 2, endBeat: 6, endTimeSec: 3.0, judged: false, result: null, holding: false, holdFinished: false, nextTickBeat: 4.5 },
  ];
  assert.equal(eHold.press(2.0, 0).hit, true);
  assert.equal(eHold.press(2.0, 2).hit, true);
  assert.ok(eHold.activeHolds[0] && eHold.activeHolds[2]);
  assert.equal(eHold.release(2.95, 0).cleared, true);
  assert.equal(eHold.activeHolds[0], null);
  assert.ok(eHold.activeHolds[2] && eHold.activeHolds[2].holding);
  eHold.setPaused(true);
  assert.equal(eHold.activeHolds[2], null);
  assert.equal(eHold.activeHold, null);

  assert.equal(e5.getSummary().trackId, "hyper-nova-5k");
  assert.equal(new BeatDropEngine("neon-pulse", 1).getSummary().trackId, "neon-pulse");
  recordGameResult("beat-drop", { score: 31200, combo: 55, rank: "S", accuracy: 97, trackId: "neon-pulse-3k" });
  recordGameResult("beat-drop", { score: 42800, combo: 72, rank: "S", accuracy: 96, trackId: "hyper-nova-5k" });
  const res = importSaveCode(exportSaveCode());
  assert.equal(res.ok, true);
  assert.equal(res.state.records["beat-drop"].tracks["neon-pulse-3k"]?.bestScore, 31200);
  assert.equal(res.state.records["beat-drop"].tracks["hyper-nova-5k"]?.bestScore, 42800);
  passed++;
})();

// 2. Behavioral mount: beat-drop 1K/3K/5K switcher, 360x640 5K lane width >= 60px, multi-finger isolation & zero-stereotype scan
await (async () => {
  const prevWindow = globalThis.window, prevDoc = globalThis.document, prevRaf = globalThis.requestAnimationFrame, prevCaf = globalThis.cancelAnimationFrame;
  const winListeners = new Map(), docListeners = new Map(), createdEls = [], fillRects = [];
  const addL = (m, t, fn) => { if (!m.has(t)) m.set(t, new Set()); m.get(t).add(fn); };
  const remL = (m, t, fn) => { if (m.has(t)) m.get(t).delete(fn); };
  const fire = (m, t, ev = {}) => { for (const fn of [...(m.get(t) || [])]) fn(ev); };
  let vpW = 360, vpH = 640, rafCb = null, destroy = null;

  const mockCtx = {
    setTransform() {}, save() {}, restore() {}, translate() {}, scale() {},
    fillRect(x, y, w, h) { fillRects.push({ x, y, w, h }); },
    beginPath() {}, moveTo() {}, lineTo() {}, arc() {}, roundRect() {}, fill() {}, stroke() {}, fillText() {},
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    lineWidth: 1, strokeStyle: "", fillStyle: "", globalAlpha: 1, font: "", textAlign: "", textBaseline: "",
  };

  const makeEl = (tag) => {
    const ls = new Map(), cls = new Set();
    let html = "", txt = "", qMap = new Map(), qAllMap = new Map();
    return {
      tagName: tag.toUpperCase(), className: "", dataset: {}, style: {}, width: 360, height: 640,
      get textContent() { return txt; }, set textContent(v) { txt = String(v); },
      classList: {
        add(c) { cls.add(c); }, remove(c) { cls.delete(c); }, contains(c) { return cls.has(c); },
        toggle(c, f) { if (f) cls.add(c); else cls.delete(c); },
      },
      setAttribute() {}, getBoundingClientRect() { return { left: 0, top: 0, width: vpW, height: vpH }; },
      getContext() { return mockCtx; }, appendChild(ch) { return ch; },
      addEventListener(t, fn) { addL(ls, t, fn); }, removeEventListener(t, fn) { remL(ls, t, fn); },
      dispatch(t, ev = {}) { fire(ls, t, ev); }, blur() {}, focus() {}, closest() { return null; },
      querySelector(s) { return qMap.get(s) || null; }, querySelectorAll(s) { return qAllMap.get(s) || []; },
      get innerHTML() { return html; },
      set innerHTML(v) {
        html = String(v); qMap = new Map(); qAllMap = new Map();
        if (html.includes("bdBackBtn")) {
          qMap.set("#bdScore", makeEl("div"));
          qMap.set("#bdBackBtn", makeEl("button"));
          qMap.set("#bdRestartBtn", makeEl("button"));
          qAllMap.set("#bdStems span", [makeEl("span"), makeEl("span"), makeEl("span"), makeEl("span")]);
        }
        if (html.includes("bdStartBtn")) {
          qMap.set("#bdStartBtn", makeEl("button"));
          const laneBtns = [1, 3, 5].map((n) => {
            const b = makeEl("button"); b.dataset.lanes = String(n); qMap.set(`[data-lanes="${n}"]`, b); return b;
          });
          qAllMap.set("[data-lanes]", laneBtns);
          const trackBtns = BEAT_DROP_TRACKS.map((t) => {
            const b = makeEl("button"); b.dataset.track = t.id; qMap.set(`[data-track="${t.id}"]`, b); return b;
          });
          qAllMap.set("[data-track]", trackBtns);
        }
        if (html.includes("bdResumeBtn")) {
          qMap.set("#bdResumeBtn", makeEl("button"));
          qMap.set("#bdPauseRestartBtn", makeEl("button"));
          qMap.set("#bdPauseExitBtn", makeEl("button"));
        }
      },
    };
  };

  globalThis.window = {
    get innerWidth() { return vpW; }, get innerHeight() { return vpH; }, devicePixelRatio: 1,
    addEventListener: (t, fn) => addL(winListeners, t, fn), removeEventListener: (t, fn) => remL(winListeners, t, fn),
  };
  globalThis.document = {
    hidden: false, createElement: (tag) => { const e = makeEl(tag); createdEls.push(e); return e; },
    addEventListener: (t, fn) => addL(docListeners, t, fn), removeEventListener: (t, fn) => remL(docListeners, t, fn),
  };
  globalThis.requestAnimationFrame = (cb) => { rafCb = cb; return 1; };
  globalThis.cancelAnimationFrame = () => {};

  const mockAudio = {
    ctx: {}, currentTime: 1.0, unlock() {}, playUiClick() {}, playChord() {},
    playKick() {}, playSnare() {}, playHat() {}, playBass() {}, playLead() {}, playHitFeedback() {}, playNewBestFanfare() {},
  };

  try {
    const { mountBeatDrop } = await import("../src/games/beat-drop/index.js");
    const stageEl = makeEl("div");
    destroy = mountBeatDrop(stageEl, { audio: mockAudio, getSettings: () => ({ comfortMode: false, audioOffsetMs: 0 }), onExit: () => {}, onScoreSaved: () => {} });
    const overlayEl = createdEls.find((el) => el.className === "bd-overlay");
    assert.ok(overlayEl.innerHTML.includes("bd-lane-switch"));
    overlayEl.querySelector('[data-lanes="5"]').dispatch("click", { detail: 1 });
    assert.ok(overlayEl.innerHTML.includes("5 軌街機節奏"));
    overlayEl.querySelector("#bdStartBtn").dispatch("click", { detail: 1 });
    assert.ok(overlayEl.classList.contains("hidden"));

    fillRects.length = 0;
    rafCb(1000);
    const runwayRect = fillRects.find((r) => r.y === 0 && r.h === 640 && r.w >= 300 && r.w < 360);
    assert.ok(runwayRect && runwayRect.w / 5 >= 60);

    stageEl.dispatch("pointerdown", { pointerId: 10, pointerType: "touch", clientX: 25, cancelable: true, preventDefault() {} });
    stageEl.dispatch("pointerdown", { pointerId: 11, pointerType: "touch", clientX: 335, cancelable: true, preventDefault() {} });
    fire(winListeners, "pointerup", { pointerId: 10, pointerType: "touch" });
    fire(winListeners, "pointercancel", { pointerId: 11, pointerType: "touch" });
    fire(winListeners, "blur");
    assert.ok(!overlayEl.classList.contains("hidden") && overlayEl.innerHTML.includes("bdResumeBtn"));
  } finally {
    if (destroy) destroy();
    globalThis.window = prevWindow; globalThis.document = prevDoc; globalThis.requestAnimationFrame = prevRaf; globalThis.cancelAnimationFrame = prevCaf;
  }

  const forbiddenRe = /小朋友|銀髮|長輩|青年|老人|小孩|孩童|年輕人|兒童/;
  for (const rel of ["README.md", "index.html", "src/games/registry.js", "src/games/beat-drop/tracks.js", "src/games/beat-drop/index.js"]) {
    assert.equal(forbiddenRe.test(readFileSync(resolve(root, rel), "utf8")), false, `${rel} must not contain age-stereotyped wording`);
  }
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  const swSrc = readFileSync(resolve(root, "sw.js"), "utf8");
  const readme = readFileSync(resolve(root, "README.md"), "utf8");
  assert.equal(pkg.version, "2.31.0");
  assert.ok(swSrc.includes('const CACHE_NAME = "dream-arcade-v2.31.0";'));
  assert.ok(readme.includes("### v2.31.0"));
  passed++;
})();

console.log(`[verify-v231] ALL ${passed}/${passed} SUITES PASSED!`);
