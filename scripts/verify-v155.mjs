/**
 * Headless Node.js ESM verification for Dream v1.55.0:
 * Zero-Race Mid-Game A/V Calibration AudioContext Sequencing (Suite 54a–54e).
 * Ensures opening calibration during active gameplay never fires back-to-back
 * AudioContext.suspend() -> resume() promises on iOS Safari / WebKit / Android WebView.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { SoundClock } from "../src/audio/sound-clock.js";

function createMockAudioSoundClock() {
  const ops = [];
  let audioTime = 10.0;
  let state = "running";

  const mockCtx = {
    get state() {
      return state;
    },
    get currentTime() {
      return audioTime;
    },
    sampleRate: 44100,
    destination: {},
    addEventListener: () => {},
    createGain: () => ({
      gain: { value: 1, setValueAtTime: () => {}, linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
      connect: () => {},
      disconnect: () => {},
    }),
    createDynamicsCompressor: () => ({
      threshold: { value: -6 },
      knee: { value: 4 },
      ratio: { value: 20 },
      attack: { value: 0.002 },
      release: { value: 0.08 },
      connect: () => {},
      disconnect: () => {},
    }),
    createBuffer: () => ({ getChannelData: () => new Float32Array(1) }),
    createBufferSource: () => ({
      buffer: null,
      connect: () => {},
      disconnect: () => {},
      start: () => {},
      stop: () => {},
    }),
    suspend: () => {
      ops.push("suspend");
      state = "suspended";
      return Promise.resolve();
    },
    resume: () => {
      ops.push("resume");
      state = "running";
      return Promise.resolve();
    },
  };

  const sound = new SoundClock();
  sound.ctx = mockCtx;
  sound._iosWarmedUp = true;
  sound.muted = false;
  sound.resetOrigin();

  return {
    sound,
    ops,
    getState: () => state,
    advanceAudio: (sec) => {
      audioTime += sec;
    },
  };
}

// =========================================================================
// 54a. Mid-game open calibration: setCalibrating(true) before pause()
//      must fire ZERO suspend() calls and keep AudioContext running
// =========================================================================
{
  const { sound, ops, getState, advanceAudio } = createMockAudioSoundClock();
  const prevNow = sound.now();

  // Mirrors fixed src/main.js onCalibrationToggle(true) order:
  sound.setCalibrating(true);
  sound.pause();

  assert.equal(ops.filter((op) => op === "suspend").length, 0, "Opening calibration mid-game must NOT call ctx.suspend()");
  assert.equal(getState(), "running", "AudioContext must remain running while calibrating");
  assert.equal(sound.calibrating, true);
  assert.equal(sound.paused, true);
  assert.ok(sound._pausedAt !== null && Number.isFinite(sound._pausedAt), "_pausedAt must still anchor cleanly");

  // Calibration metronome clock must keep advancing live while paused
  advanceAudio(0.4545);
  const liveNow = sound.now();
  assert.ok(liveNow >= prevNow, "sound.now() must remain live while calibrating");
}

// =========================================================================
// 54b. Closing calibration while paused suspends ONCE cleanly,
//      and resuming game resumes ONCE cleanly with zero drift
// =========================================================================
{
  const { sound, ops, getState } = createMockAudioSoundClock();
  sound.setCalibrating(true);
  sound.pause();
  const frozenAnchor = sound._pausedAt;

  // Mirrors src/main.js onCalibrationToggle(false) while still paused:
  sound.setCalibrating(false);
  sound.pause(); // idempotent no-op

  assert.equal(ops.filter((op) => op === "suspend").length, 1, "Closing calibration into pause must suspend exactly once");
  assert.equal(getState(), "suspended", "AudioContext must suspend cleanly once calibration closes into pause");
  assert.equal(sound.now(), frozenAnchor, "Paused sound.now() must stay anchored to _pausedAt");

  // Resuming gameplay from pause:
  sound.resume();
  assert.equal(ops.filter((op) => op === "resume").length, 1, "Resuming gameplay must call ctx.resume() once");
  assert.equal(getState(), "running");
  assert.equal(sound.paused, false);
  assert.equal(sound._pausedAt, null);
}

// =========================================================================
// 54c. Already-paused -> open calibration -> close calibration round-trip
// =========================================================================
{
  const { sound, ops, getState } = createMockAudioSoundClock();
  sound.pause();
  assert.equal(ops.filter((op) => op === "suspend").length, 1);
  assert.equal(getState(), "suspended");

  // Open calibration while already paused: unlocks/resumes once
  sound.setCalibrating(true);
  assert.equal(ops.filter((op) => op === "resume").length, 1);
  assert.equal(getState(), "running");

  // Close calibration back to pause: suspends once more cleanly
  sound.setCalibrating(false);
  assert.equal(ops.filter((op) => op === "suspend").length, 2);
  assert.equal(getState(), "suspended");
}

// =========================================================================
// 54d. Title-screen calibration (not playing, not paused): zero suspend calls
// =========================================================================
{
  const { sound, ops, getState } = createMockAudioSoundClock();
  sound.setCalibrating(true);
  sound.resetOrigin();
  sound.setCalibrating(false);

  assert.equal(ops.filter((op) => op === "suspend").length, 0, "Title-screen calibration must never suspend AudioContext");
  assert.equal(getState(), "running");
}

// =========================================================================
// 54e. Static contract: src/main.js ordering, 4-button .safe-controls, v1.55.0 parity
// =========================================================================
{
  const mainJs = fs.readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const sw = fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8");
  const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const readme = fs.readFileSync(new URL("../README.md", import.meta.url), "utf8");

  const calibMatch = mainJs.match(/onCalibrationToggle\(open\)\s*\{([\s\S]*?)onCalibrationTap\(\)/);
  assert.ok(calibMatch, "onCalibrationToggle block must exist in src/main.js");
  const block = calibMatch[1];
  const idxCalibTrue = block.indexOf("sound.setCalibrating(true)");
  const idxPauseTrue = block.indexOf("sim.setPaused(true)");
  assert.ok(idxCalibTrue >= 0 && idxPauseTrue >= 0, "Both sound.setCalibrating(true) and sim.setPaused(true) must exist");
  assert.ok(
    idxCalibTrue < idxPauseTrue,
    "sound.setCalibrating(true) MUST execute before sim.setPaused(true) to prevent suspend()->resume() race"
  );

  const safeControlsMatch = html.match(/<div class="safe-controls">([\s\S]*?)<\/div>/);
  assert.ok(safeControlsMatch, ".safe-controls block must exist");
  const topBtnCount = (safeControlsMatch[1].match(/<button\b/g) || []).length;
  assert.equal(topBtnCount, 4, ".safe-controls must remain strictly 4 buttons (zero HUD bloat)");

  assert.ok(sw.includes('"dream-heresy132-v1.55.0"'), "sw.js cache version must bump to v1.55.0");
  assert.equal(pkg.version, "1.55.0", "package.json version must bump to 1.55.0");
  assert.ok(readme.includes("### v1.55.0"), "README.md must document v1.55.0");
}

console.log("PASS: v1.55.0 Zero-Race Mid-Game A/V Calibration AudioContext Sequencing (Suite 54a–54e, 5/5)");
