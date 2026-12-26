/**
 * Standalone headless Node.js ESM verification for Dream v1.26.0:
 * Suite 25 — SoundClock Exception-Safe Voice Rollback, Closed Rebuild & statechange / Drift Re-Anchor.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { SoundClock, CLOCK_REANCHOR_DRIFT_SEC } from "../src/audio/sound-clock.js";

const prevAC = globalThis.AudioContext;
const prevWebkitAC = globalThis.webkitAudioContext;

function makeMockAudioContext({ throwOnStart = false, throwOnSecondOscStart = false } = {}) {
  const listeners = new Map();
  const createdOscs = [];
  const createdFilters = [];
  let resumeCalls = 0;
  let startCount = 0;

  const ctx = {
    state: "running",
    currentTime: 10.0,
    sampleRate: 44100,
    destination: { kind: "dest" },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type) || [];
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    },
    emit(type) {
      for (const fn of listeners.get(type) || []) fn();
      if (type === "statechange" && typeof ctx.onstatechange === "function") ctx.onstatechange();
    },
    resume() {
      resumeCalls++;
      return Promise.resolve();
    },
    suspend() {
      ctx.state = "suspended";
      return Promise.resolve();
    },
    createDynamicsCompressor() {
      return {
        threshold: { value: 0 },
        knee: { value: 0 },
        ratio: { value: 1 },
        attack: { value: 0 },
        release: { value: 0 },
        connect() {},
        disconnect() {},
      };
    },
    createGain() {
      return {
        gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} },
        disconnected: 0,
        connect() {},
        disconnect() { this.disconnected++; },
      };
    },
    createBiquadFilter() {
      const f = {
        type: "lowpass",
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        disconnected: 0,
        connect() {},
        disconnect() { this.disconnected++; },
      };
      createdFilters.push(f);
      return f;
    },
    createBuffer(ch, len) {
      const data = new Float32Array(len);
      return { getChannelData: () => data };
    },
    createBufferSource() {
      return {
        buffer: null,
        loop: false,
        onended: null,
        stopped: 0,
        disconnected: 0,
        connect() {},
        start() {
          if (throwOnStart) throw new Error("InvalidStateError");
        },
        stop() { this.stopped++; },
        disconnect() { this.disconnected++; },
      };
    },
    createOscillator() {
      const osc = {
        type: "sine",
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        onended: null,
        stopped: 0,
        disconnected: 0,
        connect() {},
        start() {
          startCount++;
          if (throwOnStart) throw new Error("InvalidStateError");
          if (throwOnSecondOscStart && startCount === 2) throw new Error("InvalidStateError");
        },
        stop() { this.stopped++; },
        disconnect() { this.disconnected++; },
      };
      createdOscs.push(osc);
      return osc;
    },
    getResumeCalls: () => resumeCalls,
    createdOscs,
    createdFilters,
  };
  return ctx;
}

try {
  // 25a. Exception-safe unlock() when AudioContext constructor throws (restricted WebView / quota)
  globalThis.AudioContext = function ThrowingAC() {
    throw new Error("AudioContext limit reached");
  };
  globalThis.webkitAudioContext = undefined;
  const scFail = new SoundClock();
  assert.doesNotThrow(() => scFail.unlock(), "unlock() must swallow AudioContext constructor errors");
  assert.equal(scFail.ctx, null, "Failed unlock() must leave ctx as null");
  assert.ok(Number.isFinite(scFail.now()), "now() must cleanly fall back to performance.now()");

  // 25b. Exception-safe voice rollback when osc.start() throws 20+ times across all 10 play methods
  let mockThrowCtx = makeMockAudioContext({ throwOnStart: true });
  globalThis.AudioContext = function MockThrowAC() { return mockThrowCtx; };
  const scErr = new SoundClock();
  scErr.muted = false;
  scErr.unlock();
  for (let i = 0; i < 4; i++) {
    assert.doesNotThrow(() => scErr.playCalibClick(true));
    assert.doesNotThrow(() => scErr.playBeat(1, 0, i, 8));
    assert.doesNotThrow(() => scErr.playPerfectBlast());
    assert.doesNotThrow(() => scErr.playGoodBlast());
    assert.doesNotThrow(() => scErr.playOffBeat());
    assert.doesNotThrow(() => scErr.playSafetyVent());
    assert.doesNotThrow(() => scErr.playOverSyncWarn());
    assert.doesNotThrow(() => scErr.playDamage());
    assert.doesNotThrow(() => scErr.playUiTear());
    assert.doesNotThrow(() => scErr.playVictoryChord());
  }
  assert.equal(scErr.activeVoices, 0, "Failed osc.start() must roll back activeVoices to 0 (never lock at maxVoices=8)");
  assert.ok(
    mockThrowCtx.createdFilters.length > 0 && mockThrowCtx.createdFilters.every((f) => f.disconnected >= 1),
    "Failed playPerfectBlast() must disconnect allocated BiquadFilter"
  );

  // 25c. playUiTear() partial failure: if car.start() throws after mod.start(), mod must be stopped & disconnected
  const mockPartialCtx = makeMockAudioContext({ throwOnSecondOscStart: true });
  globalThis.AudioContext = function MockPartialAC() { return mockPartialCtx; };
  const scTear = new SoundClock();
  scTear.muted = false;
  scTear.unlock();
  assert.doesNotThrow(() => scTear.playUiTear());
  assert.equal(scTear.activeVoices, 0, "Partial playUiTear() failure must roll back activeVoices to 0");
  assert.equal(mockPartialCtx.createdOscs.length, 2, "playUiTear creates mod and car oscillators");
  assert.ok(mockPartialCtx.createdOscs[0].stopped >= 1 && mockPartialCtx.createdOscs[0].disconnected >= 1, "Orphan mod oscillator must be stopped and disconnected");

  // 25d. NaN currentTime guard: must not schedule nodes or leak activeVoices
  const mockGoodCtx = makeMockAudioContext();
  globalThis.AudioContext = function MockGoodAC() { return mockGoodCtx; };
  const sc = new SoundClock();
  sc.muted = false;
  sc.unlock();
  mockGoodCtx.currentTime = Number.NaN;
  const oscCountBeforeNaN = mockGoodCtx.createdOscs.length;
  assert.doesNotThrow(() => sc.playBeat(1, 0, 0, 8));
  assert.doesNotThrow(() => sc.playPerfectBlast());
  assert.equal(sc.activeVoices, 0, "NaN currentTime must not leak activeVoices");
  assert.equal(mockGoodCtx.createdOscs.length, oscCountBeforeNaN, "NaN currentTime must skip oscillator creation");
  assert.ok(Number.isFinite(sc.now()), "now() must fall back to performance.now() when currentTime is NaN");

  // 25e. statechange (running -> interrupted -> running) flushes orphaned voices, clears clockOff & recovers audio
  mockGoodCtx.currentTime = 12.0;
  sc.now();
  assert.notEqual(sc.clockOff, null, "now() must anchor clockOff while running");
  sc.activeVoices = 8; // Simulate stuck voices whose onended was dropped by OS interrupt
  mockGoodCtx.state = "interrupted";
  mockGoodCtx.emit("statechange");
  assert.equal(sc.activeVoices, 0, "Interrupted statechange must flush orphaned activeVoices");
  assert.equal(sc.clockOff, null, "Interrupted statechange must invalidate stale clockOff");
  assert.equal(sc._iosPrimed, false, "Interrupted statechange must reset _iosPrimed for re-priming");

  // Unmuting during interrupted state should attempt resume() without throwing
  sc.muted = true;
  assert.doesNotThrow(() => sc.toggleMute());
  assert.ok(mockGoodCtx.getResumeCalls() >= 1, "Unmuting while interrupted must attempt ctx.resume()");

  // Recover to running -> beat audio works immediately
  mockGoodCtx.state = "running";
  mockGoodCtx.emit("statechange");
  const oscsBeforeRecover = mockGoodCtx.createdOscs.length;
  sc.playBeat(1, 0, 0, 4);
  assert.ok(mockGoodCtx.createdOscs.length > oscsBeforeRecover, "SoundClock must produce beat audio immediately after recovery");

  // 25f. Drift / stall re-anchor in now() when audio clock jumps > CLOCK_REANCHOR_DRIFT_SEC
  sc.now();
  const offBeforeJump = sc.clockOff;
  mockGoodCtx.currentTime += 2.0; // Simulate Bluetooth route jump (> 0.25s)
  const reanchoredNow = sc.now();
  assert.ok(Math.abs(reanchoredNow - performance.now() / 1000) < CLOCK_REANCHOR_DRIFT_SEC, "now() must re-anchor when drift exceeds threshold");
  assert.notEqual(sc.clockOff, offBeforeJump, "clockOff must update after large audio clock jump");

  // 25g. Closed AudioContext rebuild on unlock()
  const mockRebuiltCtx = makeMockAudioContext();
  mockGoodCtx.state = "closed";
  mockGoodCtx.emit("statechange");
  globalThis.AudioContext = function MockRebuiltAC() { return mockRebuiltCtx; };
  sc.unlock();
  assert.equal(sc.ctx, mockRebuiltCtx, "unlock() must cleanly rebuild a closed AudioContext");
  assert.equal(sc.activeVoices, 0, "Rebuilt AudioContext must start with activeVoices === 0");
} finally {
  globalThis.AudioContext = prevAC;
  globalThis.webkitAudioContext = prevWebkitAC;
}

// 25h. Version sync contract for sw.js & package.json
const sw26 = fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8");
const pkg26 = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
assert.ok(sw26.includes('"dream-heresy132-v1.26.0"'), "sw.js cache version must be v1.26.0");
assert.equal(pkg26.version, "1.26.0", "package.json version must be 1.26.0");

console.log("[verify-v126] 25/25 v1.26 SOUNDCLOCK EXCEPTION SAFETY, VOICE ROLLBACK & CLOCK RE-ANCHOR PASS");
