/**
 * Headless Verification Suite for v1.41.0 (Suites 40a–40f):
 * Rhythm Master Hitstop Audio-Visual Zero-Drift, Honest Accuracy Denominator
 * (including notesMissed), Zero-GC Ordered Note Compaction (zero splice()),
 * Pause / ResumeCountdown Freeze, NaN/dt Boundary Guards, and Static Contracts.
 * Zero external dependencies — pure Node.js ESM.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GameSimulation } from "../src/core/simulation.js";
import { BEAT_S } from "../src/core/constants.js";
import { computeRhythmAccuracyPct } from "../src/core/rules/rhythm-mode.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

// =========================================================================
// Suite 40a: Hitstop Audio-Visual Zero-Drift & Single-Tick-Per-Frame Guard
// =========================================================================
{
  const sim = new GameSimulation();
  sim.resize(800, 600);
  sim.startRun("rhythm");
  sim.warmupBeats = 10;
  sim.warmupBlasted = true;

  const startLead = BEAT_S * 2;
  sim.rhythmNotes.push({
    x: 400,
    y: 300,
    leadTime: startLead,
    timeLeft: startLead,
    kind: "accent",
    seq: 1,
    noteIdx: 0,
  });

  // Trigger 5 consecutive PERFECT hitstop windows (55ms each = 275ms) across 30 frames (0.5s total)
  const dt = 1 / 60;
  let totalElapsed = 0;
  for (let f = 0; f < 30; f++) {
    if (f % 6 === 0) sim.hitstop = 0.055; // Inject 55ms hitstop every 6 frames
    sim.step(dt);
    totalElapsed += dt;
  }

  assert.equal(sim.rhythmNotes.length, 1, "Note still active after 0.5s of 0.909s leadTime");
  const expectedTimeLeft = startLead - totalElapsed;
  const driftMs = Math.abs(sim.rhythmNotes[0].timeLeft - expectedTimeLeft) * 1000;
  assert.ok(
    driftMs < 0.01,
    `Hitstop must cause ZERO drift on beatmap approach circle (got ${driftMs.toFixed(4)}ms)`
  );
  assert.ok(
    sim.runTime < totalElapsed - 0.15,
    "Physics runTime must still freeze during hitstop while beatmap clock stays locked to 132 BPM"
  );

  // Also verify non-hitstop frames decrement note.timeLeft strictly ONCE per frame (no double-tick)
  sim.hitstop = 0;
  const beforeNoHitstop = sim.rhythmNotes[0].timeLeft;
  sim.step(dt);
  const deltaSingle = beforeNoHitstop - sim.rhythmNotes[0].timeLeft;
  assert.ok(
    Math.abs(deltaSingle - dt) < 1e-9,
    `Normal frame must decrement note.timeLeft exactly once by dt (got ${deltaSingle}, expected ${dt})`
  );
  console.log("  [PASS] Suite 40a: Hitstop zero-drift (0.00ms) & single-tick-per-frame guard");
}

// =========================================================================
// Suite 40b: Paused & ResumeCountdown 100% Freeze (Zero Phantom Misses)
// =========================================================================
{
  const sim = new GameSimulation();
  sim.resize(800, 600);
  sim.startRun("rhythm");
  sim.warmupBeats = 10;
  sim.warmupBlasted = true;

  sim.rhythmNotes.push({
    x: 400,
    y: 300,
    leadTime: BEAT_S * 2,
    timeLeft: 0.25,
    kind: "tap",
    seq: 1,
    noteIdx: 0,
  });

  // Pause for 120 frames (2 full seconds): note must freeze completely
  sim.setPaused(true);
  for (let i = 0; i < 120; i++) sim.step(1 / 60);
  assert.equal(sim.rhythmNotes.length, 1, "Paused game must not expire notes");
  assert.equal(sim.rhythmNotes[0].timeLeft, 0.25, "Paused note.timeLeft must stay exact");
  assert.equal(sim.rhythmStats.notesMissed, 0, "Paused game must record 0 notesMissed");

  // Unpause triggers 2-beat resumeCountdown (~0.909s): note must stay frozen during countdown
  sim.setPaused(false);
  assert.ok(sim.resumeCountdown > 0.5, "Unpausing starts 2-beat resumeCountdown");
  for (let i = 0; i < 40; i++) sim.step(1 / 60);
  assert.equal(sim.rhythmNotes.length, 1, "Resume countdown must not expire notes");
  assert.equal(sim.rhythmNotes[0].timeLeft, 0.25, "Resume countdown must freeze note.timeLeft");
  console.log("  [PASS] Suite 40b: Paused & resumeCountdown 100% freeze with zero phantom misses");
}

// =========================================================================
// Suite 40c: Honest Rhythm Accuracy Denominator (notesMissed included, no fake S+)
// =========================================================================
{
  assert.equal(computeRhythmAccuracyPct(null), 0.0, "Null stats -> 0.0%");
  assert.equal(computeRhythmAccuracyPct({ judged: 0, notesMissed: 0, perfect: 0, good: 0 }), 0.0, "Zero input -> 0.0%");
  assert.equal(computeRhythmAccuracyPct({ judged: 0, notesMissed: 5, perfect: 0, good: 0 }), 0.0, "All missed -> 0.0%");
  assert.equal(computeRhythmAccuracyPct({ judged: 4, notesMissed: 0, perfect: 4, good: 0 }), 100.0, "All perfect, 0 missed -> 100.0%");
  assert.equal(computeRhythmAccuracyPct({ judged: 1, notesMissed: 3, perfect: 1, good: 0 }), 25.0, "1 PERFECT + 3 missed -> 25.0% (no fake S+)");
  assert.equal(computeRhythmAccuracyPct({ judged: 2, notesMissed: 2, perfect: 1, good: 1 }), 40.0, "1 PERFECT + 1 GOOD + 2 missed -> 40.0%");
  assert.equal(computeRhythmAccuracyPct({ judged: NaN, notesMissed: -3, perfect: Infinity, good: 0 }), 0.0, "NaN/Infinity/negative sanitized safely");

  // End-to-end simulation check: 1 PERFECT blast + 3 expired notes cannot yield S+
  const sim = new GameSimulation();
  sim.resize(800, 600);
  sim.startRun("rhythm");
  sim.warmupBeats = 10;
  sim.warmupBlasted = true;
  sim.triggerBeatBlast({ distSec: 0.005, signedSec: 0.005, isDownbeat: true });
  assert.equal(sim.rules.getAccuracyPct(sim), 100.0, "Before any missed notes, 1 PERFECT is 100%");

  for (let i = 0; i < 3; i++) {
    sim.rhythmNotes.push({ x: 200 + i * 50, y: 200, leadTime: BEAT_S * 2, timeLeft: -0.2, kind: "tap", seq: i + 1, noteIdx: i });
  }
  sim.step(1 / 60);
  assert.equal(sim.rhythmStats.notesMissed, 3, "3 expired notes recorded");
  assert.equal(sim.rhythmStats.miss, 0, "Expired notes do not double-count into tap miss");
  assert.equal(sim.rules.getAccuracyPct(sim), 25.0, "Live accuracy honestly reflects 1 / (1 + 3) = 25.0%");
  assert.equal(sim.rules.getRank(sim.rules.getAccuracyPct(sim)), "C", "Rank honestly drops from S+ to C");
  console.log("  [PASS] Suite 40c: Honest getAccuracyPct() including notesMissed (zero fake S+)");
}

// =========================================================================
// Suite 40d: Zero splice() & Strict FIFO Guide-Line Order Preservation
// =========================================================================
{
  const sim = new GameSimulation();
  sim.resize(800, 600);
  sim.startRun("rhythm");
  sim.warmupBeats = 10;
  sim.warmupBlasted = true;
  sim.mx = 300;
  sim.my = 300;

  // Populate 6 ordered notes [1, 2, 3, 4, 5, 6]
  sim.rhythmNotes = [
    { x: 100, y: 200, leadTime: BEAT_S * 2, timeLeft: 0.60, kind: "tap", seq: 1, noteIdx: 0 },
    { x: 200, y: 200, leadTime: BEAT_S * 2, timeLeft: -0.20, kind: "tap", seq: 2, noteIdx: 1 }, // expires
    { x: 300, y: 300, leadTime: BEAT_S * 2, timeLeft: 0.01, kind: "accent", seq: 3, noteIdx: 2 }, // hit
    { x: 400, y: 200, leadTime: BEAT_S * 2, timeLeft: -0.20, kind: "tap", seq: 4, noteIdx: 3 }, // expires
    { x: 500, y: 200, leadTime: BEAT_S * 2, timeLeft: 0.80, kind: "tap", seq: 5, noteIdx: 4 },
    { x: 600, y: 200, leadTime: BEAT_S * 2, timeLeft: 0.90, kind: "tap", seq: 6, noteIdx: 5 },
  ];

  const origSplice = Array.prototype.splice;
  let spliceCalls = 0;
  Array.prototype.splice = function (...args) {
    spliceCalls++;
    return origSplice.apply(this, args);
  };
  try {
    sim.step(1 / 60); // expires seq 2 & 4 -> remaining [1, 3, 5, 6]
    assert.deepEqual(
      sim.rhythmNotes.map((n) => n.seq),
      [1, 3, 5, 6],
      "In-place compaction must strictly preserve FIFO guide-line order"
    );
    sim.triggerBeatBlast({ distSec: 0.004, signedSec: 0.004, isDownbeat: true }); // hits seq 3 -> remaining [1, 5, 6]
    assert.deepEqual(
      sim.rhythmNotes.map((n) => n.seq),
      [1, 5, 6],
      "Ordered hit removal must strictly preserve FIFO guide-line order"
    );
  } finally {
    Array.prototype.splice = origSplice;
  }
  assert.equal(spliceCalls, 0, "Rhythm hot path must make ZERO Array.prototype.splice calls");

  const rhySrc = fs.readFileSync(path.join(rootDir, "src/core/rules/rhythm-mode.js"), "utf8");
  assert.ok(!rhySrc.includes(".splice("), "rhythm-mode.js must contain zero .splice() calls");
  console.log("  [PASS] Suite 40d: Zero splice() & strict FIFO guide-line order preservation");
}

// =========================================================================
// Suite 40e: NaN / Infinity / Negative dt & NaN timeLeft + Cross-Run Reset
// =========================================================================
{
  const sim = new GameSimulation();
  sim.resize(800, 600);
  sim.startRun("rhythm");
  sim.warmupBeats = 10;
  sim.warmupBlasted = true;
  sim.rhythmNotes.push({ x: 300, y: 300, leadTime: BEAT_S * 2, timeLeft: NaN, kind: "tap", seq: 1, noteIdx: 0 });

  for (const badDt of [NaN, Infinity, -Infinity, -0.05, 0]) {
    assert.doesNotThrow(() => sim.step(badDt));
  }
  sim.step(1 / 60);
  assert.equal(sim.rhythmNotes.length, 0, "Corrupted NaN timeLeft note is safely evicted");
  assert.ok(Number.isFinite(sim.rules.getAccuracyPct(sim)), "Accuracy remains finite");

  // Cross-run reset
  sim.startRun("rhythm");
  assert.equal(sim.rhythmNotes.length, 0);
  assert.equal(sim.rhythmStats.notesMissed, 0);
  assert.equal(sim.rhythmStats.judged, 0);
  assert.equal(sim.rules.getAccuracyPct(sim), 0.0);
  console.log("  [PASS] Suite 40e: NaN/Infinity/negative dt, corrupted note eviction & cross-run reset");
}

// =========================================================================
// Suite 40f: Static v1.41.0 version, PWA cache, 4-button .safe-controls & README
// =========================================================================
{
  const swSrc = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  const htmlSrc = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");
  const readmeSrc = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");

  assert.ok(swSrc.includes("dream-heresy132-v1.41.0"), "sw.js cache must be v1.41.0");
  assert.equal(pkg.version, "1.41.0", "package.json version must be 1.41.0");
  assert.ok(readmeSrc.includes("### v1.41.0"), "README.md must include v1.41.0 changelog");

  const safeMatch = htmlSrc.match(/<div class="safe-controls">([\s\S]*?)<\/div>/);
  assert.ok(safeMatch, ".safe-controls container must exist");
  const btnCount = (safeMatch[1].match(/<button\b/g) || []).length;
  assert.equal(btnCount, 4, ".safe-controls must remain strictly 4 buttons");
  console.log("  [PASS] Suite 40f: Static v1.41.0 version, PWA cache & 4-button contract");
}

console.log("\nALL v1.41.0 VERIFICATION SUITES PASSED (6/6)!");
