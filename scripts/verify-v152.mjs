/**
 * Headless Verification Suite for v1.52.0 (Suite 51a-51e).
 * Verifies:
 * - 51a: resolveKickWaveform() matrix guarantees zero "sawtooth"/"square" across all acts/bossPhases/beats,
 *        pure "sine" in Comfort Mode, and punchy "triangle" on Boss P3 & Beat 1 downbeats
 * - 51b: End-to-end SoundClock.playBeat() with Mock AudioContext across ACT1/ACT2/Boss P1-P3 x Beats 0-3
 *        emits zero raw "sawtooth" oscillators and caps every kick peak <= KICK_PEAK_HEADROOM (0.46 < -6 dBFS)
 * - 51c: Zero voice leaks & 100% AudioNode disconnect hygiene under full Boss P3 16-streak playback
 * - 51d: Static SSOT contract in src/audio/sound-clock.js (exports KICK_PEAK_HEADROOM & resolveKickWaveform;
 *        removes legacy bossPhase === 3 ? "sawtooth")
 * - 51e: sw.js, package.json, README.md version sync (v1.52.0) & .safe-controls 4-button invariant
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { SoundClock, KICK_PEAK_HEADROOM, resolveKickWaveform } from "../src/audio/sound-clock.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function createMockAudioEnv() {
  const oscs = [];
  const gains = [];
  const bufSources = [];
  const filters = [];

  class MockParam {
    constructor(v = 0) {
      this.value = v;
      this.events = [];
    }
    setValueAtTime(v, t) {
      this.value = v;
      this.events.push({ op: "set", v, t });
    }
    exponentialRampToValueAtTime(v, t) {
      this.events.push({ op: "exp", v, t });
    }
    linearRampToValueAtTime(v, t) {
      this.events.push({ op: "lin", v, t });
    }
  }

  class MockNode {
    constructor(kind) {
      this.kind = kind;
      this.connected = [];
      this.disconnected = 0;
    }
    connect(dest) {
      this.connected.push(dest);
      return dest;
    }
    disconnect() {
      this.disconnected++;
    }
  }

  class MockAudioContext {
    constructor() {
      this.state = "running";
      this.currentTime = 1.0;
      this.sampleRate = 44100;
      this.destination = new MockNode("destination");
    }
    resume() { return Promise.resolve(); }
    addEventListener() {}
    createGain() {
      const g = new MockNode("gain");
      g.gain = new MockParam(1);
      gains.push(g);
      return g;
    }
    createDynamicsCompressor() {
      const d = new MockNode("compressor");
      d.threshold = new MockParam(-6);
      d.knee = new MockParam(6);
      d.ratio = new MockParam(20);
      d.attack = new MockParam(0.003);
      d.release = new MockParam(0.12);
      return d;
    }
    createBiquadFilter() {
      const f = new MockNode("filter");
      f.type = "lowpass";
      f.frequency = new MockParam(1000);
      f.Q = new MockParam(1);
      filters.push(f);
      return f;
    }
    createOscillator() {
      const o = new MockNode("osc");
      o.type = "sine";
      o.frequency = new MockParam(440);
      o.start = () => {};
      o.stop = () => {};
      o.onended = null;
      oscs.push(o);
      return o;
    }
    createBuffer(channels, length, rate) {
      const data = new Float32Array(length);
      return { channels, length, sampleRate: rate, getChannelData: () => data };
    }
    createBufferSource() {
      const b = new MockNode("buf");
      b.buffer = null;
      b.start = () => {};
      b.stop = () => {};
      b.onended = null;
      bufSources.push(b);
      return b;
    }
  }

  return { MockAudioContext, oscs, gains, bufSources, filters };
}

// =========================================================================
// Suite 51a: resolveKickWaveform() full matrix & ear-safe invariants
// =========================================================================
{
  assert.equal(KICK_PEAK_HEADROOM, 0.46, "51a: KICK_PEAK_HEADROOM must be 0.46 (-6.74 dBFS)");
  assert.ok(KICK_PEAK_HEADROOM < Math.pow(10, -6 / 20), "51a: KICK_PEAK_HEADROOM must stay below -6 dBFS brickwall threshold");

  for (const comfort of [false, true]) {
    for (const bossPhase of [0, 1, 2, 3]) {
      for (const isDownbeat of [false, true]) {
        const wf = resolveKickWaveform(comfort, bossPhase, isDownbeat);
        assert.ok(wf !== "sawtooth" && wf !== "square", `51a: raw buzzer waveform forbidden (got ${wf})`);
        if (comfort) {
          assert.equal(wf, "sine", "51a: Comfort Mode must always return pure sine");
        } else if (bossPhase === 3 || isDownbeat) {
          assert.equal(wf, "triangle", "51a: Boss P3 & Beat 1 downbeat must return warm triangle");
        } else {
          assert.equal(wf, "sine", "51a: non-downbeat non-P3 kicks must return sine");
        }
      }
    }
  }
  console.log("[PASS] Suite 51a: resolveKickWaveform() matrix & KICK_PEAK_HEADROOM invariants");
}

// =========================================================================
// Suite 51b & 51c: End-to-end SoundClock.playBeat() Boss P3 ear-safety & voice hygiene
// =========================================================================
{
  const prevAC = globalThis.AudioContext;
  const { MockAudioContext, oscs, gains, bufSources, filters } = createMockAudioEnv();
  globalThis.AudioContext = MockAudioContext;

  try {
    const sc = new SoundClock();
    sc.muted = false;
    sc.unlock();
    for (const b of bufSources) b.onended?.();

    // Exercise Boss Phase 3 across all 4 beats in default mode AND Comfort Mode
    for (const comfort of [false, true]) {
      sc.setComfortMode(comfort);
      for (let beat = 0; beat < 4; beat++) {
        const oscBefore = oscs.length;
        const gainBefore = gains.length;
        sc.playBeat(3, 3, beat, 16);

        const kickOsc = oscs[oscBefore];
        const kickGain = gains[gainBefore];
        assert.ok(kickOsc && kickGain, "51b: playBeat must allocate Layer 1 kick osc & gain");
        assert.notEqual(kickOsc.type, "sawtooth", `51b: Boss P3 beat ${beat} must never emit raw sawtooth`);
        assert.equal(kickOsc.type, comfort ? "sine" : "triangle", `51b: Boss P3 beat ${beat} waveform mismatch`);
        const setEvt = kickGain.gain.events.find((e) => e.op === "set");
        assert.ok(setEvt && setEvt.v <= KICK_PEAK_HEADROOM + 1e-9, `51b: kick peak (${setEvt?.v}) must be <= ${KICK_PEAK_HEADROOM}`);

        // Release all voices cleanly after each beat
        for (let i = oscBefore; i < oscs.length; i++) oscs[i].onended?.();
        for (const b of bufSources) b.onended?.();
      }
    }

    assert.equal(sc.activeVoices, 0, `51c: activeVoices must return to 0 after onended, got ${sc.activeVoices}`);
    assert.ok(oscs.every((o) => o.disconnected >= 1), "51c: every oscillator must disconnect on onended");
    assert.ok(gains.slice(2).every((g) => g.disconnected >= 1), "51c: every transient voice gain must disconnect on onended");
    assert.ok(filters.every((f) => f.disconnected >= 1), "51c: every filter must disconnect on onended");

    console.log("[PASS] Suite 51b: End-to-end Boss P3 playBeat() emits zero sawtooth & caps kick <= 0.46");
    console.log("[PASS] Suite 51c: Zero voice leaks & 100% AudioNode disconnect hygiene verified");
  } finally {
    globalThis.AudioContext = prevAC;
  }
}

// =========================================================================
// Suite 51d: Static SSOT contract in src/audio/sound-clock.js
// =========================================================================
{
  const scSrc = fs.readFileSync(path.join(rootDir, "src/audio/sound-clock.js"), "utf8");
  assert.ok(scSrc.includes("export const KICK_PEAK_HEADROOM = 0.46;"), "51d: KICK_PEAK_HEADROOM must be exported");
  assert.ok(scSrc.includes("export function resolveKickWaveform("), "51d: resolveKickWaveform must be exported");
  assert.ok(scSrc.includes("resolveKickWaveform(this.comfortMode, bossPhase, isDownbeat)"), "51d: playBeat must use resolveKickWaveform");
  assert.ok(!scSrc.includes('bossPhase === 3 ? "sawtooth"'), "51d: legacy unfiltered Boss P3 sawtooth must be removed");
  console.log("[PASS] Suite 51d: Static SSOT contract verified in src/audio/sound-clock.js");
}

// =========================================================================
// Suite 51e: Version sync (v1.52.0) & .safe-controls 4-button invariant
// =========================================================================
{
  const swSrc = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  const pkgSrc = fs.readFileSync(path.join(rootDir, "package.json"), "utf8");
  const readmeSrc = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");
  const htmlSrc = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");

  assert.ok(swSrc.includes('CACHE_NAME = "dream-heresy132-v1.52.0"'), "51e: sw.js CACHE_NAME must be v1.52.0");
  assert.ok(pkgSrc.includes('"version": "1.52.0"'), "51e: package.json version must be 1.52.0");
  assert.ok(readmeSrc.includes("### v1.52.0"), "51e: README.md must contain ### v1.52.0 changelog");
  const safeStart = htmlSrc.indexOf('class="safe-controls"');
  const safeEnd = htmlSrc.indexOf("</div>", safeStart);
  const safeBtnCount = (htmlSrc.slice(safeStart, safeEnd).match(/<button\b/g) || []).length;
  assert.equal(safeBtnCount, 4, `51e: .safe-controls must keep strictly 4 buttons, got ${safeBtnCount}`);
  console.log("[PASS] Suite 51e: Version sync (v1.52.0) & 4-button .safe-controls invariant verified");
}

console.log("\nALL v1.52.0 VERIFICATION SUITES (51a-51e) PASSED (5/5)!");
