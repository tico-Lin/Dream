/**
 * Dream 2.0 — Automated Headless Verification Suite (v2.1.0)
 * Covers Shared Core, BEAT DROP, ORBIT MERGE physics/merge/danger/cooldown,
 * DRM2 save-code backward compatibility, Legacy Vault isolation, and version sync.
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
import {
  WORLD_W,
  WORLD_H,
  DANGER_Y,
  DROP_COOLDOWN_SEC,
  DANGER_LIMIT_SEC,
  PLANETS,
  MAX_TIER,
  getMergeMidi,
} from "../src/games/orbit-merge/planets.js";
import {
  OrbitMergeEngine,
  MAX_BODIES,
  EVT_MERGE,
  EVT_SUPERNOVA,
  EVT_GAME_OVER,
} from "../src/games/orbit-merge/engine.js";

const root = resolve(process.cwd());
let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

console.log("[verify-dream2] Running Dream 2.0 v2.1.0 automated verification...");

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
    assert.ok(chart.notes.length >= 45);
    let hasHold = false;
    for (let i = 1; i < chart.notes.length; i++) {
      assert.ok(chart.notes[i].timeSec > chart.notes[i - 1].timeSec);
      if (chart.notes[i].type === "hold") hasHold = true;
    }
    assert.ok(hasHold);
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
  assert.ok(holdCleared);
  assert.equal(engine.stemLevel, 4);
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
  assert.ok(kit.shakeTrauma <= 0.2);
  kit.triggerHitStop(0.03, true);
  assert.equal(kit.hitStopSec, 0);

  kit.spawnBurst(100, 200, 40, "#00f5d4");
  assert.equal(kit.particles.length, 32);
  kit.step(0.016);
});

test("5. Storage persistence & DRM2 cross-device save-code compatibility (beat-drop + orbit-merge)", () => {
  updateSettings({ comfortMode: true, muted: false });
  const savedBd = recordGameResult("beat-drop", {
    score: 28500,
    combo: 42,
    rank: "S",
    accuracy: 98,
    trackId: "neon-pulse",
  });
  assert.equal(savedBd.isNewBest, true);
  const oldPhase1Code = exportSaveCode();
  assert.ok(oldPhase1Code.startsWith("DRM2-"));

  // Record orbit-merge and verify roundtrip preserves both games
  const savedOm = recordGameResult("orbit-merge", {
    score: 3650,
    combo: 5,
    rank: "S",
    accuracy: 80,
  });
  assert.equal(savedOm.isNewBest, true);
  const v21Code = exportSaveCode();

  assert.equal(importSaveCode("INVALID").ok, false);
  const reimported = importSaveCode(v21Code);
  assert.equal(reimported.ok, true);
  assert.equal(loadState().records["beat-drop"].bestScore, 28500);
  assert.equal(loadState().records["orbit-merge"].bestScore, 3650);

  // Backward compatibility: importing Phase 1 code without orbit-merge must not throw
  assert.equal(importSaveCode(oldPhase1Code).ok, true);
  assert.equal(loadState().records["orbit-merge"], undefined);
});

test("6. Cartridge registry & isolated Legacy Vault integrity", () => {
  const beatDrop = GAME_REGISTRY.find((g) => g.id === "beat-drop");
  const orbitMerge = GAME_REGISTRY.find((g) => g.id === "orbit-merge");
  const legacy = GAME_REGISTRY.find((g) => g.id === "heresy-132");
  assert.equal(beatDrop?.status, "playable");
  assert.equal(orbitMerge?.status, "playable");
  assert.equal(legacy?.status, "legacy");
  assert.ok(existsSync(resolve(root, "legacy/heresy-132/index.html")));
  assert.ok(readFileSync(resolve(root, "legacy/heresy-132/index.html"), "utf8").includes("../../src/main.js"));
});

test("7. Version sync across package.json and sw.js (2.1.0)", () => {
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  const sw = readFileSync(resolve(root, "sw.js"), "utf8");
  assert.equal(pkg.version, "2.1.0");
  assert.ok(sw.includes("dream-arcade-v2.1.0"), "sw.js cache version must match 2.1.0");
  assert.ok(sw.includes("./src/games/orbit-merge/index.js"), "sw.js must precache orbit-merge");
});

test("8. ORBIT MERGE gravity drop, wall/floor clamping & zero NaN", () => {
  const om = new OrbitMergeEngine(() => 0.1);
  // Drop near extreme left wall with huge sideways velocity check
  const slot = om.spawnBody(0, -50, 100, -1800, 0, 0);
  assert.ok(slot >= 0);
  for (let f = 0; f < 90; f++) {
    om.step(1 / 60);
  }
  assert.ok(om.x[slot] - om.r[slot] >= -1e-4, "Left wall clamp");
  assert.ok(om.x[slot] + om.r[slot] <= WORLD_W + 1e-4, "Right wall clamp");
  assert.ok(om.y[slot] + om.r[slot] <= WORLD_H + 1e-4, "Floor clamp");
  assert.ok(Number.isFinite(om.x[slot]) && Number.isFinite(om.y[slot]));

  // Oversized dt clamp stability (background tab resume)
  om.step(0.5);
  assert.ok(Number.isFinite(om.x[slot]) && Number.isFinite(om.y[slot]));
  assert.ok(om.y[slot] + om.r[slot] <= WORLD_H + 1e-4);
});

test("9. ORBIT MERGE same-tier merge, triple-merge lock & distinct-tier non-merge", () => {
  const om = new OrbitMergeEngine(() => 0.2);
  // Two Tier 0 touching -> 1 Tier 1
  om.spawnBody(0, 200, 500, 0, 0, 1);
  om.spawnBody(0, 220, 500, 0, 0, 1);
  om.step(1 / 60);
  assert.equal(om.bodyCount, 1, "Two Tier 0 should merge into one Tier 1");
  assert.ok(om.score >= PLANETS[1].score);
  assert.ok(om.evtCount >= 1 && om.evtType[0] === EVT_MERGE);

  // Triple simultaneous overlap must only merge 1 pair (3 -> 2, not ghost duplicate)
  const om3 = new OrbitMergeEngine(() => 0.2);
  om3.spawnBody(1, 200, 500, 0, 0, 1);
  om3.spawnBody(1, 220, 500, 0, 0, 1);
  om3.spawnBody(1, 240, 500, 0, 0, 1);
  om3.step(1 / 60);
  assert.equal(om3.bodyCount, 2, "3 touching same-tier balls must leave 2 (1 merged + 1 untouched)");

  // Different tiers must never merge
  const omDiff = new OrbitMergeEngine(() => 0.2);
  omDiff.spawnBody(0, 200, 500, 0, 0, 1);
  omDiff.spawnBody(1, 220, 500, 0, 0, 1);
  omDiff.step(1 / 60);
  assert.equal(omDiff.bodyCount, 2, "Different tiers must not merge");
  assert.equal(omDiff.score, 0);
});

test("10. ORBIT MERGE chain combo & pentatonic MIDI escalation", () => {
  const om = new OrbitMergeEngine(() => 0.2);
  // Two Tier 0 next to an existing Tier 1 -> Tier 0+0 -> Tier 1 -> merges with Tier 1 -> Tier 2!
  om.spawnBody(0, 200, 560, 0, 0, 1);
  om.spawnBody(0, 218, 560, 0, 0, 1);
  om.spawnBody(1, 245, 560, -40, 0, 1);
  for (let f = 0; f < 10; f++) om.step(1 / 60);
  assert.equal(om.bodyCount, 1, "Chain merge should resolve to single Tier 2");
  assert.ok(om.maxCombo >= 2, "Chain merge must record combo >= 2");
  assert.ok(getMergeMidi(2, 3) > getMergeMidi(1, 1), "Pentatonic pitch must ascend with combo/tier");
});

test("11. ORBIT MERGE max-tier supernova protection (no out-of-bounds crash)", () => {
  const om = new OrbitMergeEngine(() => 0.2);
  om.spawnBody(MAX_TIER, 160, 500, 0, 0, 1);
  om.spawnBody(MAX_TIER, 260, 500, 0, 0, 1);
  om.step(1 / 60);
  assert.equal(om.bodyCount, 0, "Two MAX_TIER stars annihilate cleanly into supernova");
  assert.ok(om.score >= 2500, "Supernova must award bonus score");
  let sawSupernova = false;
  for (let i = 0; i < om.evtCount; i++) {
    if (om.evtType[i] === EVT_SUPERNOVA) sawSupernova = true;
  }
  assert.ok(sawSupernova, "Must emit EVT_SUPERNOVA event");
});

test("12. ORBIT MERGE danger-line grace timer (no false death on fresh drop)", () => {
  const om = new OrbitMergeEngine(() => 0.2);
  // Fresh drop crosses DANGER_Y -> must NOT immediately game over
  om.drop(200);
  for (let f = 0; f < 15; f++) om.step(1 / 60);
  assert.equal(om.gameOver, false, "Fresh drop crossing danger line must not cause instant game over");

  // Settled planet held above DANGER_Y must trigger game over only after DANGER_LIMIT_SEC
  const omOver = new OrbitMergeEngine(() => 0.2);
  // Build a tall non-merging stable column (alternating tiers) reaching above DANGER_Y
  let curY = WORLD_H;
  const stackTiers = [8, 7, 6, 5, 4];
  for (const tier of stackTiers) {
    const r = PLANETS[tier].r;
    curY -= r;
    omOver.spawnBody(tier, 200, curY, 0, 0, 1);
    curY -= r;
  }
  // Step half the grace duration -> still playing, dangerTimer > 0
  for (let f = 0; f < 60; f++) omOver.step(1 / 60);
  assert.equal(omOver.gameOver, false, "Must remain playing during grace period");
  assert.ok(omOver.dangerTimer > 0.5, "Danger timer must accumulate");

  // Step past DANGER_LIMIT_SEC -> gameOver triggers
  for (let f = 0; f < 140; f++) omOver.step(1 / 60);
  assert.equal(omOver.gameOver, true, "Sustained overflow past grace timer must end game");
  let sawGameOver = false;
  for (let i = 0; i < omOver.evtCount; i++) {
    if (omOver.evtType[i] === EVT_GAME_OVER) sawGameOver = true;
  }
  assert.ok(sawGameOver);
  assert.equal(omOver.drop(200), -1, "Drops must be blocked after gameOver");
});

test("13. ORBIT MERGE drop cooldown anti-spam & fixed pool size", () => {
  const om = new OrbitMergeEngine(() => 0.2);
  const first = om.drop(200);
  assert.ok(first >= 0);
  // Rapid spam during cooldown must all be rejected
  for (let k = 0; k < 6; k++) {
    assert.equal(om.drop(200), -1);
  }
  assert.equal(om.bodyCount, 1);

  // Advance past DROP_COOLDOWN_SEC -> second drop succeeds
  const frames = Math.ceil((DROP_COOLDOWN_SEC + 0.05) * 60);
  for (let f = 0; f < frames; f++) om.step(1 / 60);
  const second = om.drop(200);
  assert.ok(second >= 0);
  assert.equal(om.active.length, MAX_BODIES);
});

console.log(`[verify-dream2] ALL ${passed}/${passed} SUITES PASSED!`);
