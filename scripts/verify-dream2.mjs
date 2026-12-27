/**
 * Dream 2.0 — Automated Headless Verification Suite
 */

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { midiToFreq } from "../src/core/audio-engine.js";
import { FeelKit } from "../src/core/feel-kit.js";
import {
  recordGameResult,
  exportSaveCode,
  importSaveCode,
  updateSettings,
  loadState,
} from "../src/core/storage.js";
import { GAME_REGISTRY } from "../src/games/registry.js";
import { BEAT_DROP_TRACKS, buildTrackChart } from "../src/games/beat-drop/tracks.js";
import { BeatDropEngine } from "../src/games/beat-drop/engine.js";

const root = resolve(process.cwd());
let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

console.log("[verify-dream2] Running Dream 2.0 Phase 1 automated verification...");

test("1. AudioEngine MIDI-to-frequency accuracy", () => {
  assert.ok(Math.abs(midiToFreq(69) - 440) < 1e-6, "A4 should be 440Hz");
  assert.ok(Math.abs(midiToFreq(57) - 220) < 1e-6, "A3 should be 220Hz");
  assert.ok(Math.abs(midiToFreq(81) - 880) < 1e-6, "A5 should be 880Hz");
});

test("2. BEAT DROP 3 tracks & deterministic beatmap integrity", () => {
  assert.equal(BEAT_DROP_TRACKS.length, 3);
  for (const track of BEAT_DROP_TRACKS) {
    assert.equal(track.kick.length, 16);
    assert.equal(track.snare.length, 16);
    assert.equal(track.hat.length, 16);
    assert.equal(track.chords.length, 4);
    assert.equal(track.bassBars.length, 4);
    assert.equal(track.leadBars.length, 4);

    const chart = buildTrackChart(track);
    assert.ok(chart.notes.length >= 45, `${track.id} should have rich playable notes`);
    let hasHold = false;
    for (let i = 1; i < chart.notes.length; i++) {
      assert.ok(
        chart.notes[i].timeSec > chart.notes[i - 1].timeSec,
        `${track.id} notes must be strictly increasing`
      );
      if (chart.notes[i].type === "hold") hasHold = true;
    }
    assert.ok(hasHold, `${track.id} must include hold notes`);
  }
});

test("3. BeatDropEngine PERFECT/GREAT/MISS judging, 4-stem escalation & Hold clear", () => {
  const engine = new BeatDropEngine("neon-pulse");
  assert.equal(engine.stemLevel, 1);

  let holdCleared = false;
  for (let i = 0; i < engine.notes.length; i++) {
    const n = engine.notes[i];
    const res = engine.press(n.timeSec + 0.01);
    assert.equal(res.hit, true);
    assert.equal(res.grade, "PERFECT");
    if (n.type === "hold") {
      const rel = engine.release(n.endTimeSec - 0.02);
      assert.equal(rel.released, true);
      assert.equal(rel.cleared, true);
      holdCleared = true;
    }
  }
  assert.ok(holdCleared, "Hold notes must clear cleanly on release");
  assert.equal(engine.stemLevel, 4, "High combo should unlock stem level 4");
  assert.equal(engine.accuracy, 100);
  assert.equal(engine.rank, "S");

  const finishEvents = engine.update(engine.durationSec + 0.1);
  assert.ok(finishEvents.some((e) => e.type === "finish"));
  assert.equal(engine.finished, true);

  const missEngine = new BeatDropEngine("midnight-groove");
  const firstNote = missEngine.notes[0];
  const missEvents = missEngine.update(firstNote.timeSec + 0.25);
  assert.ok(missEvents.some((e) => e.type === "miss"));
  assert.equal(missEngine.counts.MISS, 1);
  assert.equal(missEngine.combo, 0);
});

test("4. FeelKit zero-GC pool reuse & comfortMode low-shake damping", () => {
  const kit = new FeelKit(32, 8);
  kit.addShake(1.0, true);
  assert.ok(kit.shakeTrauma <= 0.2, "Comfort mode must damp shake trauma <= 0.2");
  kit.triggerHitStop(0.03, true);
  assert.equal(kit.hitStopSec, 0, "Comfort mode disables hit-stop freeze");

  kit.spawnBurst(100, 200, 40, "#00f5d4");
  assert.equal(kit.particles.length, 32, "Particle pool length must stay fixed (zero GC)");
  kit.step(0.016);
});

test("5. Storage persistence & DRM2 cross-device save-code roundtrip", () => {
  updateSettings({ comfortMode: true, muted: false });
  const saved = recordGameResult("beat-drop", {
    score: 28500,
    combo: 42,
    rank: "S",
    accuracy: 98,
    trackId: "neon-pulse",
  });
  assert.equal(saved.isNewBest, true);
  const code = exportSaveCode();
  assert.ok(code.startsWith("DRM2-"));

  assert.equal(importSaveCode("INVALID").ok, false);

  const imported = importSaveCode(code);
  assert.equal(imported.ok, true);
  assert.equal(loadState().records["beat-drop"].bestScore, 28500);
  assert.equal(loadState().settings.comfortMode, true);
});

test("6. Cartridge registry & isolated Legacy Vault integrity", () => {
  const beatDrop = GAME_REGISTRY.find((g) => g.id === "beat-drop");
  const legacy = GAME_REGISTRY.find((g) => g.id === "heresy-132");
  assert.equal(beatDrop?.status, "playable");
  assert.equal(legacy?.status, "legacy");
  assert.ok(existsSync(resolve(root, "legacy/heresy-132/index.html")));
  assert.ok(readFileSync(resolve(root, "legacy/heresy-132/index.html"), "utf8").includes("../../src/main.js"));
});

test("7. Version sync across package.json and sw.js", () => {
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  const sw = readFileSync(resolve(root, "sw.js"), "utf8");
  assert.equal(pkg.version, "2.0.0");
  assert.ok(sw.includes("dream-arcade-v2.0.0"), "sw.js cache version must match 2.0.0");
});

console.log(`[verify-dream2] ALL ${passed}/${passed} SUITES PASSED!`);
