/**
 * Dream 2.0 — Automated Headless Verification Suite (v2.2.0)
 * Covers Shared Core, BEAT DROP, ORBIT MERGE, NEON DRIFT (lane clamp, solvable waves,
 * dual hitbox, near-miss dedupe, 30s finish, zero-growth pool), DRM2 save-code
 * backward compatibility, Legacy Vault isolation, and version sync.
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
import {
  LANE_COUNT,
  PLAYER_Y,
  GAME_DURATION,
  MAX_OBS,
  MAX_MULTIPLIER,
  EVT_GRAZE,
  EVT_HIT,
  EVT_FINISH,
  laneCenterX,
  NeonDriftEngine,
} from "../src/games/neon-drift/engine.js";

const root = resolve(process.cwd());
let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

function makeSeededRng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

console.log("[verify-dream2] Running Dream 2.0 v2.2.0 automated verification...");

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

test("5. Storage persistence & DRM2 cross-device save-code compatibility (all 3 cartridges)", () => {
  updateSettings({ comfortMode: true, muted: false });
  recordGameResult("beat-drop", {
    score: 28500,
    combo: 42,
    rank: "S",
    accuracy: 98,
    trackId: "neon-pulse",
  });
  recordGameResult("orbit-merge", {
    score: 3650,
    combo: 5,
    rank: "S",
    accuracy: 80,
  });
  const v21Code = exportSaveCode();
  assert.ok(v21Code.startsWith("DRM2-"));

  // Record neon-drift and verify roundtrip preserves all 3 games
  const savedNd = recordGameResult("neon-drift", {
    score: 15200,
    combo: 11,
    rank: "S",
    accuracy: 96,
  });
  assert.equal(savedNd.isNewBest, true);
  const v22Code = exportSaveCode();

  assert.equal(importSaveCode("INVALID").ok, false);
  assert.equal(importSaveCode(v22Code).ok, true);
  assert.equal(loadState().records["beat-drop"].bestScore, 28500);
  assert.equal(loadState().records["orbit-merge"].bestScore, 3650);
  assert.equal(loadState().records["neon-drift"].bestScore, 15200);

  // Backward compatibility: importing v2.1 code without neon-drift must not throw
  assert.equal(importSaveCode(v21Code).ok, true);
  assert.equal(loadState().records["neon-drift"], undefined);
});

test("6. Cartridge registry & isolated Legacy Vault integrity", () => {
  const beatDrop = GAME_REGISTRY.find((g) => g.id === "beat-drop");
  const orbitMerge = GAME_REGISTRY.find((g) => g.id === "orbit-merge");
  const neonDrift = GAME_REGISTRY.find((g) => g.id === "neon-drift");
  const legacy = GAME_REGISTRY.find((g) => g.id === "heresy-132");
  assert.equal(beatDrop?.status, "playable");
  assert.equal(orbitMerge?.status, "playable");
  assert.equal(neonDrift?.status, "playable");
  assert.equal(legacy?.status, "legacy");
  assert.ok(existsSync(resolve(root, "legacy/heresy-132/index.html")));
  assert.ok(readFileSync(resolve(root, "legacy/heresy-132/index.html"), "utf8").includes("../../src/main.js"));
});

test("7. Version sync across package.json and sw.js (2.2.0)", () => {
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  const sw = readFileSync(resolve(root, "sw.js"), "utf8");
  assert.equal(pkg.version, "2.2.0");
  assert.ok(sw.includes("dream-arcade-v2.2.0"), "sw.js cache version must match 2.2.0");
  assert.ok(sw.includes("./src/games/neon-drift/engine.js"), "sw.js must precache neon-drift engine");
  assert.ok(sw.includes("./src/games/neon-drift/index.js"), "sw.js must precache neon-drift index");
});

test("8. ORBIT MERGE gravity drop, wall/floor clamping & zero NaN", () => {
  const om = new OrbitMergeEngine(() => 0.1);
  const slot = om.spawnBody(0, -50, 100, -1800, 0, 0);
  assert.ok(slot >= 0);
  for (let f = 0; f < 90; f++) om.step(1 / 60);
  assert.ok(om.x[slot] - om.r[slot] >= -1e-4);
  assert.ok(om.x[slot] + om.r[slot] <= WORLD_W + 1e-4);
  assert.ok(om.y[slot] + om.r[slot] <= WORLD_H + 1e-4);
  assert.ok(Number.isFinite(om.x[slot]) && Number.isFinite(om.y[slot]));
  om.step(0.5);
  assert.ok(Number.isFinite(om.x[slot]) && Number.isFinite(om.y[slot]));
});

test("9. ORBIT MERGE same-tier merge, triple-merge lock & distinct-tier non-merge", () => {
  const om = new OrbitMergeEngine(() => 0.2);
  om.spawnBody(0, 200, 500, 0, 0, 1);
  om.spawnBody(0, 220, 500, 0, 0, 1);
  om.step(1 / 60);
  assert.equal(om.bodyCount, 1);
  assert.ok(om.score >= PLANETS[1].score);
  assert.ok(om.evtCount >= 1 && om.evtType[0] === EVT_MERGE);

  const om3 = new OrbitMergeEngine(() => 0.2);
  om3.spawnBody(1, 200, 500, 0, 0, 1);
  om3.spawnBody(1, 220, 500, 0, 0, 1);
  om3.spawnBody(1, 240, 500, 0, 0, 1);
  om3.step(1 / 60);
  assert.equal(om3.bodyCount, 2);

  const omDiff = new OrbitMergeEngine(() => 0.2);
  omDiff.spawnBody(0, 200, 500, 0, 0, 1);
  omDiff.spawnBody(1, 220, 500, 0, 0, 1);
  omDiff.step(1 / 60);
  assert.equal(omDiff.bodyCount, 2);
  assert.equal(omDiff.score, 0);
});

test("10. ORBIT MERGE chain combo & pentatonic MIDI escalation", () => {
  const om = new OrbitMergeEngine(() => 0.2);
  om.spawnBody(0, 200, 560, 0, 0, 1);
  om.spawnBody(0, 218, 560, 0, 0, 1);
  om.spawnBody(1, 245, 560, -40, 0, 1);
  for (let f = 0; f < 10; f++) om.step(1 / 60);
  assert.equal(om.bodyCount, 1);
  assert.ok(om.maxCombo >= 2);
  assert.ok(getMergeMidi(2, 3) > getMergeMidi(1, 1));
});

test("11. ORBIT MERGE max-tier supernova protection (no out-of-bounds crash)", () => {
  const om = new OrbitMergeEngine(() => 0.2);
  om.spawnBody(MAX_TIER, 160, 500, 0, 0, 1);
  om.spawnBody(MAX_TIER, 260, 500, 0, 0, 1);
  om.step(1 / 60);
  assert.equal(om.bodyCount, 0);
  assert.ok(om.score >= 2500);
  let sawSupernova = false;
  for (let i = 0; i < om.evtCount; i++) {
    if (om.evtType[i] === EVT_SUPERNOVA) sawSupernova = true;
  }
  assert.ok(sawSupernova);
});

test("12. ORBIT MERGE danger-line grace timer (no false death on fresh drop)", () => {
  const om = new OrbitMergeEngine(() => 0.2);
  om.drop(200);
  for (let f = 0; f < 15; f++) om.step(1 / 60);
  assert.equal(om.gameOver, false);

  const omOver = new OrbitMergeEngine(() => 0.2);
  let curY = WORLD_H;
  for (const tier of [8, 7, 6, 5, 4]) {
    const r = PLANETS[tier].r;
    curY -= r;
    omOver.spawnBody(tier, 200, curY, 0, 0, 1);
    curY -= r;
  }
  for (let f = 0; f < 60; f++) omOver.step(1 / 60);
  assert.equal(omOver.gameOver, false);
  assert.ok(omOver.dangerTimer > 0.5);

  for (let f = 0; f < 140; f++) omOver.step(1 / 60);
  assert.equal(omOver.gameOver, true);
  let sawGameOver = false;
  for (let i = 0; i < omOver.evtCount; i++) {
    if (omOver.evtType[i] === EVT_GAME_OVER) sawGameOver = true;
  }
  assert.ok(sawGameOver);
  assert.equal(omOver.drop(200), -1);
});

test("13. ORBIT MERGE drop cooldown anti-spam & fixed pool size", () => {
  const om = new OrbitMergeEngine(() => 0.2);
  assert.ok(om.drop(200) >= 0);
  for (let k = 0; k < 6; k++) assert.equal(om.drop(200), -1);
  assert.equal(om.bodyCount, 1);

  const frames = Math.ceil((DROP_COOLDOWN_SEC + 0.05) * 60);
  for (let f = 0; f < frames; f++) om.step(1 / 60);
  assert.ok(om.drop(200) >= 0);
  assert.equal(om.active.length, MAX_BODIES);
});

test("14. NEON DRIFT lane clamp, smooth damp convergence & huge/NaN dt guard", () => {
  const nd = new NeonDriftEngine(makeSeededRng(101));
  for (let k = 0; k < 8; k++) nd.moveLane(-1);
  assert.equal(nd.targetLane, 0, "Left lane clamp must stop at 0");
  for (let k = 0; k < 8; k++) nd.moveLane(1);
  assert.equal(nd.targetLane, LANE_COUNT - 1, "Right lane clamp must stop at LANE_COUNT - 1");

  // Smooth damp must converge within 0.25s (15 frames)
  for (let f = 0; f < 16; f++) nd.step(1 / 60);
  assert.ok(Math.abs(nd.playerX - laneCenterX(LANE_COUNT - 1)) < 0.5);

  // Oversized & invalid dt must be clamped without teleport or NaN
  const prevElapsed = nd.elapsed;
  nd.step(5.0);
  assert.ok(nd.elapsed - prevElapsed <= 0.0501, "Huge dt must clamp to MAX_STEP_DT");
  nd.step(NaN);
  nd.step(-0.5);
  nd.step(Infinity);
  assert.ok(Number.isFinite(nd.playerX) && Number.isFinite(nd.score) && Number.isFinite(nd.timeLeft));
});

test("15. NEON DRIFT guaranteed solvable safe-lane invariant across 10 full 30s seeds", () => {
  for (let seed = 1; seed <= 10; seed++) {
    const nd = new NeonDriftEngine(makeSeededRng(seed * 997));
    for (let f = 0; f < 1850 && !nd.finished; f++) {
      nd.step(1 / 60);
      // Verify no wave ever blocks all LANE_COUNT lanes at the same Y band
      for (let i = 0; i < MAX_OBS; i++) {
        if (!nd.obsActive[i]) continue;
        const y0 = nd.obsY[i];
        const blocked = new Set();
        for (let j = 0; j < MAX_OBS; j++) {
          if (nd.obsActive[j] && Math.abs(nd.obsY[j] - y0) < 40) {
            blocked.add(nd.obsLane[j]);
          }
        }
        assert.ok(blocked.size < LANE_COUNT, `Seed ${seed} blocked all lanes!`);
      }
    }
    assert.equal(nd.finished, true);
    assert.ok(nd.waveCount >= 15, "Must spawn regular waves across 30s");
  }
});

test("16. NEON DRIFT forgiving collision, i-frame anti-double-hit & full 30s survival guarantee", () => {
  const nd = new NeonDriftEngine(makeSeededRng(42));
  nd.grazeCombo = 6;
  nd.multiplier = 4;

  // Spawn two overlapping obstacles directly on player lane 1
  nd.spawnObstacle(1, PLAYER_Y - 2);
  nd.spawnObstacle(1, PLAYER_Y + 2);
  nd.step(1 / 60);

  assert.equal(nd.hitsTaken, 1, "i-frame must prevent double hit in same frame");
  assert.equal(nd.multiplier, 1, "Hit must reset graze multiplier to x1");
  assert.equal(nd.finished, false, "Hit must NEVER kick player out before 30s");
  assert.ok(nd.invulnTimer > 0.9, "Must grant invulnerability window");
  let sawHit = false;
  for (let i = 0; i < nd.evtCount; i++) {
    if (nd.evtType[i] === EVT_HIT) sawHit = true;
  }
  assert.ok(sawHit);
});

test("17. NEON DRIFT near-miss graze deduplication, multiplier cap & bonus", () => {
  const nd = new NeonDriftEngine(makeSeededRng(77));
  // Place single obstacle on adjacent lane 0 passing PLAYER_Y
  nd.spawnObstacle(0, PLAYER_Y - 12);
  const scoreBefore = nd.score;
  for (let f = 0; f < 10; f++) nd.step(1 / 60);
  assert.equal(nd.grazeCount, 1, "Single adjacent obstacle must count graze exactly once");
  assert.ok(nd.score > scoreBefore + 100, "Graze must award bonus points");
  let sawGraze = false;
  for (let i = 0; i < nd.evtCount; i++) {
    if (nd.evtType[i] === EVT_GRAZE) sawGraze = true;
  }
  assert.ok(sawGraze);

  // Chain 12 grazes -> multiplier must cap strictly at MAX_MULTIPLIER (8)
  for (let k = 0; k < 12; k++) {
    nd.spawnObstacle(2, PLAYER_Y - 6);
    nd.step(1 / 60);
  }
  assert.equal(nd.multiplier, MAX_MULTIPLIER);
  assert.ok(nd.maxMultiplier <= MAX_MULTIPLIER);
});

test("18. NEON DRIFT 30s finish settlement & S/A/B/C rank boundaries", () => {
  const nd = new NeonDriftEngine(makeSeededRng(123));
  let sawFinish = false;
  for (let f = 0; f < 1900 && !nd.finished; f++) {
    nd.clearEvents();
    nd.setLane(nd.lastSafeLane);
    nd.step(1 / 60);
    for (let i = 0; i < nd.evtCount; i++) {
      if (nd.evtType[i] === EVT_FINISH) sawFinish = true;
    }
  }
  assert.equal(nd.finished, true);
  assert.equal(nd.timeLeft, 0);
  assert.ok(sawFinish);

  const summary = nd.getSummary();
  assert.ok(["S", "A", "B", "C"].includes(summary.rank));
  assert.ok(summary.accuracy >= 0 && summary.accuracy <= 100);
});

test("19. NEON DRIFT fixed-pool zero growth, pause freeze & full reset", () => {
  const nd = new NeonDriftEngine(makeSeededRng(555));
  for (let f = 0; f < 300; f++) nd.step(1 / 60);

  // Pause must freeze all simulation state bit-for-bit
  nd.paused = true;
  const snapElapsed = nd.elapsed;
  const snapScore = nd.score;
  const snapX = nd.playerX;
  for (let f = 0; f < 60; f++) nd.step(1 / 60);
  assert.equal(nd.elapsed, snapElapsed);
  assert.equal(nd.score, snapScore);
  assert.equal(nd.playerX, snapX);

  // Fixed pool capacity must never grow
  assert.equal(nd.obsActive.length, MAX_OBS);

  // Reset must restore every field cleanly
  nd.reset();
  assert.equal(nd.elapsed, 0);
  assert.equal(nd.timeLeft, GAME_DURATION);
  assert.equal(nd.score, 0);
  assert.equal(nd.multiplier, 1);
  assert.equal(nd.hitsTaken, 0);
  assert.equal(nd.paused, false);
  assert.equal(nd.finished, false);
  assert.equal(nd.obsActive.reduce((a, b) => a + b, 0), 0);
});

console.log(`[verify-dream2] ALL ${passed}/${passed} SUITES PASSED!`);
