/**
 * HERESY-132 v1.57.0 Headless Verification (Suites 56a–56e)
 * Verifies All-Ages Ear-Safe Alert Waveform SSOT:
 * - 56a: resolveAlertWaveform() truth table & zero raw "square"/"sawtooth" invariant
 * - 56b: Mock AudioContext runtime test of playDamage() (default & comfortMode, voice rollback & disconnect)
 * - 56c: Mock AudioContext runtime test of playUiTear() (default & comfortMode, carrier waveform, FM depth & disconnect)
 * - 56d: Static SSOT contract in src/audio/sound-clock.js (zero "square" literals, filtered-only "sawtooth") & 4-button .safe-controls
 * - 56e: Release version sync (package.json 1.57.0, sw.js dream-heresy132-v1.57.0, README.md ### v1.57.0)
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SoundClock, resolveAlertWaveform } from "../src/audio/sound-clock.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function createMockAudioContext() {
  const oscs = [];
  const gains = [];

  const makeParam = () => {
    const calls = [];
    return {
      calls,
      setValueAtTime(v, t) {
        calls.push({ op: "setValueAtTime", v, t });
      },
      exponentialRampToValueAtTime(v, t) {
        calls.push({ op: "exponentialRampToValueAtTime", v, t });
      },
      setTargetAtTime(v, t, tc) {
        calls.push({ op: "setTargetAtTime", v, t, tc });
      },
      cancelScheduledValues(t) {
        calls.push({ op: "cancelScheduledValues", t });
      },
    };
  };

  const ctx = {
    state: "running",
    currentTime: 10.0,
    destination: { kind: "destination" },
    oscs,
    gains,
    createOscillator() {
      const osc = {
        type: "sine",
        frequency: makeParam(),
        connected: [],
        disconnected: 0,
        started: false,
        stopped: false,
        onended: null,
        connect(dest) {
          this.connected.push(dest);
        },
        disconnect() {
          this.disconnected++;
        },
        start() {
          this.started = true;
        },
        stop() {
          this.stopped = true;
        },
      };
      oscs.push(osc);
      return osc;
    },
    createGain() {
      const g = {
        gain: makeParam(),
        connected: [],
        disconnected: 0,
        connect(dest) {
          this.connected.push(dest);
        },
        disconnect() {
          this.disconnected++;
        },
      };
      gains.push(g);
      return g;
    },
    createDynamicsCompressor() {
      return {
        threshold: makeParam(),
        knee: makeParam(),
        ratio: makeParam(),
        attack: makeParam(),
        release: makeParam(),
        connect() {},
        disconnect() {},
      };
    },
    resume() {
      return Promise.resolve();
    },
    suspend() {
      return Promise.resolve();
    },
  };
  return ctx;
}

function attachMockSoundClock(comfortMode) {
  const sc = new SoundClock();
  const ctx = createMockAudioContext();
  sc.ctx = ctx;
  sc.limiter = ctx.createDynamicsCompressor();
  sc.master = ctx.createGain();
  sc.muted = false;
  sc.paused = false;
  sc.comfortMode = comfortMode;
  return { sc, ctx };
}

// Suite 56a: resolveAlertWaveform() matrix & ear-safe invariants
{
  assert.equal(resolveAlertWaveform(false), "triangle", "56a: default mode must use warm triangle");
  assert.equal(resolveAlertWaveform(true), "sine", "56a: comfort mode must use pure sine");
  assert.equal(resolveAlertWaveform(), "triangle", "56a: omitted arg defaults to triangle");
  assert.equal(resolveAlertWaveform(0), "triangle", "56a: falsy 0 -> triangle");
  assert.equal(resolveAlertWaveform(1), "sine", "56a: truthy 1 -> sine");
  for (const flag of [false, true, undefined, null, 0, 1]) {
    const wf = resolveAlertWaveform(flag);
    assert.ok(wf !== "square" && wf !== "sawtooth", `56a: forbidden harsh waveform (${wf})`);
  }
  console.log("[PASS] Suite 56a: resolveAlertWaveform() matrix & ear-safe invariants");
}

// Suite 56b: Mock AudioContext runtime test of playDamage()
{
  for (const comfort of [false, true]) {
    const { sc, ctx } = attachMockSoundClock(comfort);
    sc.playDamage();
    assert.equal(ctx.oscs.length, 1, `56b: playDamage(comfort=${comfort}) creates 1 oscillator`);
    assert.equal(sc.activeVoices, 1, `56b: activeVoices incremented to 1 (comfort=${comfort})`);
    const osc = ctx.oscs[0];
    const expectedWf = comfort ? "sine" : "triangle";
    assert.equal(osc.type, expectedWf, `56b: playDamage(comfort=${comfort}) waveform must be ${expectedWf}`);
    assert.ok(osc.type !== "square" && osc.type !== "sawtooth", "56b: playDamage must never emit raw square/sawtooth");
    assert.equal(osc.started, true, "56b: playDamage osc started");
    assert.equal(osc.stopped, true, "56b: playDamage osc stop scheduled");

    // Verify voice rollback & 100% disconnect hygiene
    osc.onended?.();
    assert.equal(sc.activeVoices, 0, `56b: activeVoices rolled back to 0 (comfort=${comfort})`);
    assert.ok(osc.disconnected >= 1, `56b: osc disconnected (comfort=${comfort})`);
    // gains[0] is master, gains[1] is voice gain
    assert.ok(ctx.gains[1].disconnected >= 1, `56b: gain disconnected (comfort=${comfort})`);
  }
  console.log("[PASS] Suite 56b: playDamage() runtime ear-safe waveform, voice rollback & disconnect hygiene");
}

// Suite 56c: Mock AudioContext runtime test of playUiTear()
{
  for (const comfort of [false, true]) {
    const { sc, ctx } = attachMockSoundClock(comfort);
    sc.playUiTear();
    assert.equal(ctx.oscs.length, 2, `56c: playUiTear(comfort=${comfort}) creates mod + car oscillators`);
    assert.equal(sc.activeVoices, 1, `56c: playUiTear activeVoices incremented to 1 (comfort=${comfort})`);
    const [mod, car] = ctx.oscs;
    const expectedWf = comfort ? "sine" : "triangle";
    assert.equal(car.type, expectedWf, `56c: playUiTear(comfort=${comfort}) carrier must be ${expectedWf}`);
    assert.ok(mod.type !== "square" && mod.type !== "sawtooth", "56c: mod osc ear-safe");
    assert.ok(car.type !== "square" && car.type !== "sawtooth", "56c: car osc must never emit raw sawtooth/square");

    // gains[0] is master, gains[1] is modG, gains[2] is voice g
    const modDepthCall = ctx.gains[1].gain.calls.find((c) => c.op === "setValueAtTime");
    assert.ok(modDepthCall, "56c: modG depth scheduled");
    const expectedDepth = comfort ? 140 : 240;
    assert.equal(modDepthCall.v, expectedDepth, `56c: playUiTear(comfort=${comfort}) FM depth must be ${expectedDepth}`);

    car.onended?.();
    assert.equal(sc.activeVoices, 0, `56c: playUiTear activeVoices rolled back to 0 (comfort=${comfort})`);
    assert.ok(mod.disconnected >= 1 && car.disconnected >= 1, "56c: mod & car disconnected");
    assert.ok(ctx.gains[1].disconnected >= 1 && ctx.gains[2].disconnected >= 1, "56c: modG & g disconnected");
  }
  console.log("[PASS] Suite 56c: playUiTear() runtime ear-safe carrier, moderated FM depth & disconnect hygiene");
}

// Suite 56d: Static SSOT contract & .safe-controls 4-button invariant
{
  const scSrc = fs.readFileSync(path.join(rootDir, "src/audio/sound-clock.js"), "utf8");
  assert.ok(scSrc.includes("export function resolveAlertWaveform("), "56d: resolveAlertWaveform must be exported");
  const alertCalls = scSrc.match(/resolveAlertWaveform\(this\.comfortMode\)/g) || [];
  assert.ok(alertCalls.length >= 2, `56d: both playDamage & playUiTear must call resolveAlertWaveform (found ${alertCalls.length})`);
  // Exclude comment lines when checking waveform literals
  const codeOnly = scSrc
    .split("\n")
    .filter((line) => !line.trim().startsWith("*") && !line.trim().startsWith("//"))
    .join("\n");
  assert.ok(!codeOnly.includes('"square"'), '56d: zero "square" waveform literals allowed in sound-clock.js code');
  const sawMatches = codeOnly.match(/"sawtooth"/g) || [];
  assert.equal(sawMatches.length, 1, `56d: only lowpass-filtered playPerfectBlast may reference "sawtooth" (found ${sawMatches.length})`);

  const html = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");
  const safeMatch = html.match(/<div class="safe-controls"[\s\S]*?<\/div>/);
  assert.ok(safeMatch, "56d: .safe-controls container must exist");
  const btnCount = (safeMatch[0].match(/<button\b/g) || []).length;
  assert.equal(btnCount, 4, `56d: .safe-controls must remain strictly 4 buttons (got ${btnCount})`);
  console.log("[PASS] Suite 56d: sound-clock.js SSOT contract & 4-button .safe-controls invariant");
}

// Suite 56e: Release version sync
{
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  const sw = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  const readme = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");
  assert.equal(pkg.version, "1.57.0", "56e: package.json version must be 1.57.0");
  assert.ok(sw.includes('"dream-heresy132-v1.57.0"'), "56e: sw.js CACHE_NAME must be dream-heresy132-v1.57.0");
  assert.ok(readme.includes("### v1.57.0"), "56e: README.md must include ### v1.57.0 changelog");
  console.log("[PASS] Suite 56e: release version sync (package.json, sw.js, README.md)");
}

console.log("\nALL v1.57.0 VERIFICATION SUITES (56a–56e) PASSED!");
