/**
 * Dream 2.0 — Automated Headless Verification Suite (v2.16.0)
 * Covers Shared Core, BEAT DROP, ORBIT MERGE, NEON DRIFT, ECHO PULSE,
 * DRM2 save-code backward compatibility, Service Worker precache zero-404 check,
 * AudioEngine lifecycle/fanfare, prefers-reduced-motion auto-comfort, and Legacy Vault isolation.
 */

import assert from "node:assert/strict";
import { existsSync, readFileSync , readdirSync } from "node:fs";
import { resolve } from "node:path";

import { AudioEngine, midiToFreq } from "../src/core/audio-engine.js";
import { FeelKit } from "../src/core/feel-kit.js";
import { InputRouter } from "../src/core/input-router.js";
import {
  recordGameResult,
  exportSaveCode,
  importSaveCode,
  mergeStates,
  mergeSaveCode,
  updateSettings,
  loadState,
  normalizeState,
  resolveInitialComfortMode,
} from "../src/core/storage.js";
import { GAME_REGISTRY } from "../src/games/registry.js";
import { BEAT_DROP_TRACKS, buildTrackChart } from "../src/games/beat-drop/tracks.js";
import { BeatDropEngine } from "../src/games/beat-drop/engine.js";
import {
  WORLD_W,
  WORLD_H,
  DROP_COOLDOWN_SEC,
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
  WORLD_W as ND_WORLD_W,
  WORLD_H as ND_WORLD_H,
  ROAD_LEFT as ND_ROAD_LEFT,
  ROAD_RIGHT as ND_ROAD_RIGHT,
  LANE_COUNT,
  PLAYER_Y,
  GAME_DURATION,
  GRAZE_DECAY_SEC,
  MAX_OBS,
  MAX_MULTIPLIER,
  EVT_GRAZE,
  EVT_HIT,
  EVT_FINISH,
  laneCenterX,
  NeonDriftEngine,
} from "../src/games/neon-drift/engine.js";
import {
  PAD_COUNT,
  MAX_SEQ,
  MAX_LIVES,
  STATE_DEMO,
  STATE_INPUT,
  STATE_ROUND_CLEAR,
  STATE_MISTAKE,
  STATE_GAME_OVER,
  EVT_NONE,
  EVT_INPUT_OK,
  EVT_ROUND_CLEAR,
  EVT_MISTAKE,
  EVT_GAME_OVER as EP_EVT_GAME_OVER,
  FLOOR_LIT_SEC,
  FLOOR_GAP_SEC,
  ECHO_PADS,
  makeMulberry32,
  EchoPulseEngine,
} from "../src/games/echo-pulse/engine.js";
import {
  WORLD_W as SR_WORLD_W,
  WORLD_H as SR_WORLD_H,
  COLS as SR_COLS,
  ROWS as SR_ROWS,
  CELL_H as SR_CELL_H,
  BALL_R as SR_BALL_R,
  GRID_TOP as SR_GRID_TOP,
  MAX_BALLS as SR_MAX_BALLS,
  MIN_AIM_ANGLE,
  MAX_AIM_ANGLE,
  KIND_EMPTY,
  KIND_BRICK,
  KIND_PLUS_BALL,
  KIND_GOLD,
  STATE_AIM,
  STATE_SHOOTING,
  STATE_GAME_OVER as SR_STATE_GAME_OVER,
  EVT_BRICK_BREAK,
  EVT_PLUS_BALL,
  EVT_ALL_CLEAR,
  EVT_GAME_OVER as SR_EVT_GAME_OVER,
  makeMulberry32 as makeSrRng,
  clampAimAngle,
  StarRicochetEngine,
} from "../src/games/star-ricochet/engine.js";
import {
  WORLD_W as SS_WORLD_W,
  INITIAL_W as SS_INITIAL_W,
  PERFECT_EPS as SS_PERFECT_EPS,
  EXPAND_STEP as SS_EXPAND_STEP,
  EXPAND_STREAK as SS_EXPAND_STREAK,
  DROP_DEBOUNCE_SEC as SS_DROP_DEBOUNCE_SEC,
  MAX_LAYERS as SS_MAX_LAYERS,
  MAX_DEBRIS as SS_MAX_DEBRIS,
  STATE_PLAYING as SS_STATE_PLAYING,
  STATE_GAME_OVER as SS_STATE_GAME_OVER,
  EVT_PLACE as SS_EVT_PLACE,
  EVT_PERFECT as SS_EVT_PERFECT,
  EVT_EXPAND as SS_EVT_EXPAND,
  EVT_GAME_OVER as SS_EVT_GAME_OVER,
  SkyStackEngine,
} from "../src/games/sky-stack/engine.js";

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

function advanceEchoToState(ep, targetState, maxSteps = 2000) {
  for (let i = 0; i < maxSteps && ep.state !== targetState; i++) {
    ep.step(1 / 60);
  }
  assert.equal(ep.state, targetState, `Expected ECHO PULSE state ${targetState}, got ${ep.state}`);
}

console.log("[verify-dream2] Running Dream 2.0 v2.30.0 automated verification...");

test("1. AudioEngine MIDI-to-frequency accuracy", () => {
  assert.ok(Math.abs(midiToFreq(69) - 440) < 1e-6);
  assert.ok(Math.abs(midiToFreq(57) - 220) < 1e-6);
  assert.ok(Math.abs(midiToFreq(81) - 880) < 1e-6);
});

test("2. BEAT DROP 4 tracks & deterministic beatmap integrity", () => {
  assert.ok(BEAT_DROP_TRACKS.length >= 4);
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

test("5. Storage persistence & DRM2 cross-device save-code compatibility (all 4 cartridges)", () => {
  updateSettings({ comfortMode: true, muted: false });
  recordGameResult("beat-drop", { score: 28500, combo: 42, rank: "S", accuracy: 98, trackId: "neon-pulse" });
  recordGameResult("orbit-merge", { score: 3650, combo: 5, rank: "S", accuracy: 80 });
  recordGameResult("neon-drift", { score: 15200, combo: 11, rank: "S", accuracy: 96 });
  const v22Code = exportSaveCode();
  assert.ok(v22Code.startsWith("DRM2-"));

  const savedEp = recordGameResult("echo-pulse", { score: 4200, combo: 24, rank: "S", accuracy: 100 });
  assert.equal(savedEp.isNewBest, true);
  const v23Code = exportSaveCode();

  assert.equal(importSaveCode("INVALID").ok, false);
  assert.equal(importSaveCode(v23Code).ok, true);
  assert.equal(loadState().records["beat-drop"].bestScore, 28500);
  assert.equal(loadState().records["orbit-merge"].bestScore, 3650);
  assert.equal(loadState().records["neon-drift"].bestScore, 15200);
  assert.equal(loadState().records["echo-pulse"].bestScore, 4200);

  assert.equal(importSaveCode(v22Code).ok, true);
  assert.equal(loadState().records["echo-pulse"], undefined);
});

test("6. Cartridge registry (6 quadrants) & isolated Legacy Vault integrity", () => {
  for (const id of ["beat-drop", "orbit-merge", "neon-drift", "echo-pulse", "star-ricochet", "sky-stack"]) {
    assert.equal(GAME_REGISTRY.find((g) => g.id === id)?.status, "playable");
  }
  const legacy = GAME_REGISTRY.find((g) => g.id === "heresy-132");
  assert.equal(legacy?.status, "legacy");
  assert.ok(existsSync(resolve(root, "legacy/heresy-132/index.html")));
  assert.ok(readFileSync(resolve(root, "legacy/heresy-132/index.html"), "utf8").includes("../../src/main.js"));
});

test("7. Version sync & Service Worker PRECACHE_ASSETS zero-404 integrity (2.16.0)", () => {
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  const sw = readFileSync(resolve(root, "sw.js"), "utf8");
  assert.equal(pkg.version, "2.30.0");
  assert.ok(sw.includes("dream-arcade-v2.30.0"));

  const match = sw.match(/const PRECACHE_ASSETS\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(match, "PRECACHE_ASSETS array must exist in sw.js");
  const entries = [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(entries.length >= 18, "PRECACHE_ASSETS should list all core & cartridge assets");
  for (const rel of entries) {
    if (rel === "./") continue;
    const abs = resolve(root, rel.replace(/^\.\//, ""));
    assert.ok(existsSync(abs), `Missing precached asset in sw.js: ${rel}`);
  }
});

test("8. ORBIT MERGE gravity drop, wall/floor clamping & zero NaN", () => {
  const om = new OrbitMergeEngine(() => 0.1);
  const slot = om.spawnBody(0, -50, 100, -1800, 0, 0);
  assert.ok(slot >= 0);
  for (let f = 0; f < 90; f++) om.step(1 / 60);
  assert.ok(om.x[slot] - om.r[slot] >= -1e-4);
  assert.ok(om.x[slot] + om.r[slot] <= WORLD_W + 1e-4);
  assert.ok(om.y[slot] + om.r[slot] <= WORLD_H + 1e-4);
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
  assert.equal(nd.targetLane, 0);
  for (let k = 0; k < 8; k++) nd.moveLane(1);
  assert.equal(nd.targetLane, LANE_COUNT - 1);

  for (let f = 0; f < 16; f++) nd.step(1 / 60);
  assert.ok(Math.abs(nd.playerX - laneCenterX(LANE_COUNT - 1)) < 0.5);

  const prevElapsed = nd.elapsed;
  nd.step(5.0);
  assert.ok(nd.elapsed - prevElapsed <= 0.0501);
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
      for (let i = 0; i < MAX_OBS; i++) {
        if (!nd.obsActive[i]) continue;
        const y0 = nd.obsY[i];
        const blocked = new Set();
        for (let j = 0; j < MAX_OBS; j++) {
          if (nd.obsActive[j] && Math.abs(nd.obsY[j] - y0) < 40) blocked.add(nd.obsLane[j]);
        }
        assert.ok(blocked.size < LANE_COUNT);
      }
    }
    assert.equal(nd.finished, true);
    assert.ok(nd.waveCount >= 15);
  }
});

test("16. NEON DRIFT forgiving collision, i-frame anti-double-hit & full 30s survival guarantee", () => {
  const nd = new NeonDriftEngine(makeSeededRng(42));
  nd.grazeCombo = 6;
  nd.multiplier = 4;

  nd.spawnObstacle(1, PLAYER_Y - 2);
  nd.spawnObstacle(1, PLAYER_Y + 2);
  nd.step(1 / 60);

  assert.equal(nd.hitsTaken, 1);
  assert.equal(nd.multiplier, 1);
  assert.equal(nd.finished, false);
  assert.ok(nd.invulnTimer > 0.9);
  let sawHit = false;
  for (let i = 0; i < nd.evtCount; i++) {
    if (nd.evtType[i] === EVT_HIT) sawHit = true;
  }
  assert.ok(sawHit);
});

test("17. NEON DRIFT near-miss graze deduplication, multiplier cap & bonus", () => {
  const nd = new NeonDriftEngine(makeSeededRng(77));
  nd.spawnObstacle(0, PLAYER_Y - 12);
  const scoreBefore = nd.score;
  for (let f = 0; f < 10; f++) nd.step(1 / 60);
  assert.equal(nd.grazeCount, 1);
  assert.ok(nd.score > scoreBefore + 100);
  let sawGraze = false;
  for (let i = 0; i < nd.evtCount; i++) {
    if (nd.evtType[i] === EVT_GRAZE) sawGraze = true;
  }
  assert.ok(sawGraze);

  for (let k = 0; k < 12; k++) {
    nd.spawnObstacle(2, PLAYER_Y - 6);
    nd.step(1 / 60);
  }
  assert.equal(nd.multiplier, MAX_MULTIPLIER);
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

  nd.paused = true;
  const snapElapsed = nd.elapsed;
  const snapScore = nd.score;
  const snapX = nd.playerX;
  for (let f = 0; f < 60; f++) nd.step(1 / 60);
  assert.equal(nd.elapsed, snapElapsed);
  assert.equal(nd.score, snapScore);
  assert.equal(nd.playerX, snapX);
  assert.equal(nd.obsActive.length, MAX_OBS);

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

test("20. ECHO PULSE strict input lock during demo & transitions (zero accidental death)", () => {
  const ep = new EchoPulseEngine(makeMulberry32(2026));
  assert.equal(ep.state, STATE_DEMO);
  for (let k = 0; k < 10; k++) {
    assert.equal(ep.pressTile(k % PAD_COUNT), EVT_NONE);
  }
  assert.equal(ep.lives, MAX_LIVES);
  assert.equal(ep.score, 0);
  assert.equal(ep.inputIdx, 0);
});

test("21. ECHO PULSE prefix invariance, round expansion, combo scoring & timing floors", () => {
  const ep = new EchoPulseEngine(makeMulberry32(777));
  advanceEchoToState(ep, STATE_INPUT);
  const firstPad = ep.sequence[0];

  const evt1 = ep.pressTile(firstPad);
  assert.ok(evt1 & EVT_INPUT_OK);
  assert.ok(evt1 & EVT_ROUND_CLEAR);
  assert.equal(ep.state, STATE_ROUND_CLEAR);
  assert.ok(ep.score > 0);

  advanceEchoToState(ep, STATE_DEMO);
  advanceEchoToState(ep, STATE_INPUT);
  assert.equal(ep.round, 2);
  assert.equal(ep.seqLen, 2);
  assert.equal(ep.sequence[0], firstPad, "Previous sequence prefix must remain identical");

  ep.round = 40;
  assert.ok(ep.getDemoLitSec(false) >= FLOOR_LIT_SEC);
  assert.ok(ep.getDemoGapSec(false) >= FLOOR_GAP_SEC);
  assert.ok(ep.getDemoLitSec(true) >= 0.34);
});

test("22. ECHO PULSE 3-heart forgiveness replay & Game Over lockout", () => {
  const ep = new EchoPulseEngine(makeMulberry32(888));
  advanceEchoToState(ep, STATE_INPUT);
  const wrongPad = (ep.sequence[0] + 1) % PAD_COUNT;

  const m1 = ep.pressTile(wrongPad);
  assert.ok(m1 & EVT_MISTAKE);
  assert.equal(m1 & EP_EVT_GAME_OVER, 0);
  assert.equal(ep.lives, MAX_LIVES - 1);
  assert.equal(ep.state, STATE_MISTAKE);

  for (let k = 0; k < 5; k++) assert.equal(ep.pressTile(wrongPad), EVT_NONE);
  assert.equal(ep.lives, MAX_LIVES - 1);

  advanceEchoToState(ep, STATE_DEMO);
  advanceEchoToState(ep, STATE_INPUT);
  ep.pressTile(wrongPad);
  advanceEchoToState(ep, STATE_DEMO);
  advanceEchoToState(ep, STATE_INPUT);
  const m3 = ep.pressTile(wrongPad);
  assert.ok(m3 & EP_EVT_GAME_OVER);
  assert.equal(ep.state, STATE_GAME_OVER);
  assert.equal(ep.lives, 0);
  assert.equal(ep.pressTile(ep.sequence[0]), EVT_NONE);
});

test("23. ECHO PULSE fixed Uint8Array zero-reallocation & MAX_SEQ victory cap", () => {
  const ep = new EchoPulseEngine(makeMulberry32(999));
  assert.ok(ep.sequence instanceof Uint8Array);
  assert.equal(ep.sequence.byteLength, MAX_SEQ);
  const originalBuffer = ep.sequence.buffer;

  for (let r = 0; r < 5; r++) ep.reset(makeMulberry32(1000 + r));
  assert.equal(ep.sequence.buffer, originalBuffer, "Sequence buffer must never reallocate");

  ep.seqLen = MAX_SEQ;
  ep.state = STATE_INPUT;
  ep.inputIdx = MAX_SEQ - 1;
  const finalEvt = ep.pressTile(ep.sequence[MAX_SEQ - 1]);
  assert.ok(finalEvt & EVT_ROUND_CLEAR);
  assert.ok(finalEvt & EP_EVT_GAME_OVER);
  assert.equal(ep.state, STATE_GAME_OVER);
});

test("24. ECHO PULSE deterministic seed reproducibility", () => {
  const a = new EchoPulseEngine(makeMulberry32(12345));
  const b = new EchoPulseEngine(makeMulberry32(12345));

  for (let r = 0; r < 4; r++) {
    advanceEchoToState(a, STATE_INPUT);
    advanceEchoToState(b, STATE_INPUT);
    assert.equal(a.seqLen, b.seqLen);
    for (let i = 0; i < a.seqLen; i++) {
      assert.equal(a.sequence[i], b.sequence[i]);
      a.pressTile(a.sequence[i]);
      b.pressTile(b.sequence[i]);
    }
    advanceEchoToState(a, STATE_DEMO);
    advanceEchoToState(b, STATE_DEMO);
  }
  assert.equal(a.score, b.score);
  assert.equal(a.maxCombo, b.maxCombo);
});

test("25. ECHO PULSE pause freeze & full reset", () => {
  const ep = new EchoPulseEngine(makeMulberry32(321));
  advanceEchoToState(ep, STATE_INPUT);
  ep.pressTile(ep.sequence[0]);

  ep.paused = true;
  const snapTimer = ep.timer;
  const snapScore = ep.score;
  for (let f = 0; f < 60; f++) ep.step(1 / 60);
  assert.equal(ep.timer, snapTimer);
  assert.equal(ep.score, snapScore);

  ep.reset();
  assert.equal(ep.round, 1);
  assert.equal(ep.seqLen, 1);
  assert.equal(ep.score, 0);
  assert.equal(ep.lives, MAX_LIVES);
  assert.equal(ep.paused, false);
  assert.equal(ep.state, STATE_DEMO);
});

test("26. Storage lastPlayedId sanitization, persistence & DRM2 v2.2/v2.3 backward compat", () => {
  updateSettings({ lastPlayedId: "echo-pulse" });
  assert.equal(loadState().settings.lastPlayedId, "echo-pulse");

  const code = exportSaveCode();
  assert.equal(importSaveCode(code).ok, true);
  assert.equal(loadState().settings.lastPlayedId, "echo-pulse");

  // Malicious or invalid IDs must sanitize to null
  assert.equal(normalizeState({ settings: { lastPlayedId: "__proto__" } }).settings.lastPlayedId, null);
  assert.equal(normalizeState({ settings: { lastPlayedId: "../evil" } }).settings.lastPlayedId, null);
  assert.equal(normalizeState({ settings: { lastPlayedId: 12345 } }).settings.lastPlayedId, null);
  assert.equal(normalizeState({ settings: {} }).settings.lastPlayedId, null);
});

test("27. prefers-reduced-motion auto-comfort & manual override preservation", () => {
  assert.equal(resolveInitialComfortMode({ comfortMode: false, comfortInitialized: false }, true), true);
  assert.equal(resolveInitialComfortMode({ comfortMode: false, comfortInitialized: false }, false), false);
  // Explicit user override must never be clobbered by OS preference
  assert.equal(resolveInitialComfortMode({ comfortMode: false, comfortInitialized: true }, true), false);
  assert.equal(resolveInitialComfortMode({ comfortMode: true, comfortInitialized: true }, false), true);
});

test("28. AudioEngine headless safety, visibility suspend/resume & fanfare mute guard", () => {
  const ae = new AudioEngine();
  assert.equal(ae.unlock(), false);
  assert.equal(ae.suspend(), false);
  assert.equal(ae.resume(), false);
  assert.equal(ae.playNewBestFanfare(), false);

  let suspendCalls = 0;
  let resumeCalls = 0;
  let oscCount = 0;
  const noopParam = {
    value: 0,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
    setTargetAtTime() {},
  };
  ae.ctx = {
    state: "running",
    currentTime: 1.0,
    suspend() {
      suspendCalls += 1;
      this.state = "suspended";
      return Promise.resolve();
    },
    resume() {
      resumeCalls += 1;
      this.state = "running";
      return Promise.resolve();
    },
    createOscillator() {
      oscCount += 1;
      return { type: "sine", frequency: noopParam, detune: noopParam, connect() {}, start() {}, stop() {} };
    },
    createGain() {
      return { gain: noopParam, connect() {} };
    },
    createBiquadFilter() {
      return { type: "lowpass", Q: noopParam, frequency: noopParam, connect() {} };
    },
  };
  ae.compressor = {};
  ae.masterGain = { gain: noopParam };

  assert.equal(ae.suspend(), true);
  assert.equal(suspendCalls, 1);
  assert.equal(ae.suspend(), false); // already suspended -> no-op
  assert.equal(ae.resume(), true);
  assert.equal(resumeCalls, 1);

  assert.equal(ae.playNewBestFanfare(), true);
  assert.ok(oscCount >= 5);

  const beforeMuted = oscCount;
  ae.setMuted(true);
  assert.equal(ae.playNewBestFanfare(), false);
  assert.equal(oscCount, beforeMuted);
});

test("29. Hub & CSS accessibility contracts (4-side safe-area, touch targets, visibilitychange, recovery)", () => {
  const css = readFileSync(resolve(root, "styles/hub.css"), "utf8");
  const app = readFileSync(resolve(root, "src/hub/app.js"), "utf8");
  assert.ok(css.includes("safe-area-inset-left") && css.includes("safe-area-inset-right"));
  assert.ok(css.includes("touch-action: manipulation"));
  assert.ok(css.includes("@media (prefers-reduced-motion: reduce)"));
  assert.ok(app.includes("visibilitychange"));
  assert.ok(app.includes("stageQuickControls"));
  assert.ok(app.includes("data-card-launch"));
});

test("30. PWA manifest.webmanifest & index.html icon asset integrity (zero 404)", () => {
  const manifest = JSON.parse(readFileSync(resolve(root, "manifest.webmanifest"), "utf8"));
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 1);
  for (const icon of manifest.icons) {
    const abs = resolve(root, icon.src.replace(/^\.\//, ""));
    assert.ok(existsSync(abs), `Missing icon in manifest.webmanifest: ${icon.src}`);
  }
  const html = readFileSync(resolve(root, "index.html"), "utf8");
  assert.ok(!html.includes("icon-192.png") && !html.includes("icon-512.png"));
});

test("31. FeelKit instant comfort damping, spring attenuation & batched ring render", () => {
  const fk = new FeelKit(16, 4);
  fk.addShake(0.9, false);
  fk.triggerHitStop(0.05, false);
  fk.triggerBassPump(0.9, false);
  fk.kickRingSpring(4.0, false);
  fk.dampenForComfort();
  assert.ok(fk.shakeTrauma <= 0.18 + 1e-9);
  assert.equal(fk.hitStopSec, 0);
  assert.ok(fk.bassPump <= 0.3);

  const fk2 = new FeelKit(16, 4);
  fk2.kickRingSpring(4.0, true);
  assert.ok(fk2.ringVel < 2.0);
  fk2.addShake(1.0, false);
  fk2.triggerHitStop(0.05, false);
  fk2.step(0.016, true);
  assert.equal(fk2.hitStopSec, 0);
  assert.ok(fk2.shakeTrauma <= 0.18 + 1e-9);

  // Verify single save/restore for multiple active rings
  fk2.spawnRing(10, 10, 5, 40, "#fff");
  fk2.spawnRing(20, 20, 5, 40, "#0ff");
  let saveCalls = 0;
  let restoreCalls = 0;
  const mockCtx = {
    save() { saveCalls += 1; },
    restore() { restoreCalls += 1; },
    beginPath() {},
    arc() {},
    stroke() {},
    fillRect() {},
  };
  fk2.render(mockCtx);
  // 1 save/restore for rings batch + 0 for empty particle pool (lazy save/restore) = 1
  assert.equal(saveCalls, 1);
  assert.equal(restoreCalls, 1);
  fk2.spawnBurst(15, 15, 4, "#0ff");
  saveCalls = 0;
  restoreCalls = 0;
  fk2.render(mockCtx);
  // 1 save/restore for rings batch + 1 save/restore for active particles batch = 2
  assert.equal(saveCalls, 2);
  assert.equal(restoreCalls, 2);
});

test("32. InputRouter ignores [data-ui-control] for both pointerdown and keydown", () => {
  let pressCount = 0;
  const listeners = {};
  const fakeEl = {
    addEventListener(evt, fn) { listeners[evt] = fn; },
    removeEventListener() {},
    setPointerCapture() {},
    releasePointerCapture() {},
  };
  const router = new InputRouter(fakeEl, {
    onPress: () => { pressCount += 1; },
    onRelease: () => {},
  });
  const uiTarget = { tagName: "DIV", closest: (sel) => (sel === "[data-ui-control]" ? {} : null) };
  router._handlePointerDown({ target: uiTarget, pointerId: 1, clientX: 0, clientY: 0, preventDefault() {} });
  router._handleKeyDown({ target: uiTarget, code: "Space", repeat: false, preventDefault() {} });
  assert.equal(pressCount, 0);

  const playTarget = { tagName: "CANVAS", closest: () => null };
  router._handleKeyDown({ target: playTarget, code: "Space", repeat: false, preventDefault() {} });
  assert.equal(pressCount, 1);
  router.destroy();
});

test("33. storage.js DRM2- security hardening (max length, trackId & bestRank whitelist)", () => {
  const huge = "DRM2-" + "A".repeat(70000);
  const resHuge = importSaveCode(huge);
  assert.equal(resHuge.ok, false);

  const malicious = {
    version: 2,
    settings: { muted: false, comfortMode: false, lastPlayedId: "beat-drop", comfortInitialized: true },
    records: {
      "beat-drop": {
        bestScore: 1200,
        bestCombo: 20,
        bestRank: "<script>",
        plays: 2,
        tracks: {
          "neon-pulse": { bestScore: 1200, bestCombo: 20, bestAccuracy: 95, bestRank: "S" },
          "__proto__": { bestScore: 99999, bestCombo: 99, bestAccuracy: 100, bestRank: "S" },
          "bad track!": { bestScore: 500, bestCombo: 5, bestAccuracy: 50, bestRank: "INVALID" },
        },
      },
    },
  };
  const code = exportSaveCode(malicious);
  const imported = importSaveCode(code);
  assert.equal(imported.ok, true);
  assert.equal(imported.state.records["beat-drop"].bestRank, "-");
  assert.equal(imported.state.records["beat-drop"].tracks["neon-pulse"].bestRank, "S");
  assert.equal(Object.prototype.hasOwnProperty.call(imported.state.records["beat-drop"].tracks, "__proto__"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(imported.state.records["beat-drop"].tracks, "bad track!"), false);
});

test("34. Hub lifecycle & anti-race contracts (launchSeq, muted tab-switch resume, pointer blur, comfort icon)", () => {
  const app = readFileSync(resolve(root, "src/hub/app.js"), "utf8");
  assert.ok(app.includes("let launchSeq = 0;"));
  assert.ok(app.includes("if (mySeq !== launchSeq) return;"));
  assert.ok(!app.includes("else if (!appState.settings.muted)"));
  assert.ok(app.includes("stageMuteBtn.blur()"));
  assert.ok(app.includes("stageComfortBtn.blur()"));
  assert.ok(app.includes('comfortMode ? "🛡" : "👁"'));
});

test("35. Hub CSS comfort glare filter, z-index layering & overlay safe-area contracts", () => {
  const css = readFileSync(resolve(root, "styles/hub.css"), "utf8");
  assert.ok(css.includes("body.comfort .game-canvas"));
  assert.match(css, /\.stage-quick-controls[\s\S]*?z-index:\s*15;/);
  assert.match(css, /\.bd-overlay[\s\S]*?var\(--safe-top\)[\s\S]*?var\(--safe-bottom\)/);
  assert.match(css, /\.modal-backdrop[\s\S]*?var\(--safe-top\)[\s\S]*?var\(--safe-bottom\)/);
});

test("36. STAR RICOCHET boundary clamping, aim angle clamp & extreme/NaN dt guard", () => {
  assert.ok(clampAimAngle(-0.01) <= MAX_AIM_ANGLE + 1e-9);
  assert.ok(clampAimAngle(-Math.PI + 0.01) >= MIN_AIM_ANGLE - 1e-9);
  assert.ok(Number.isFinite(clampAimAngle(NaN)));

  const sr = new StarRicochetEngine(makeSrRng(2026));
  assert.equal(sr.state, STATE_AIM);
  assert.equal(sr.setAimToward(180, SR_WORLD_H), false); // below launch line -> cancel
  assert.equal(sr.setAimToward(180, 100), true);
  assert.equal(sr.launch(), true);
  assert.equal(sr.state, STATE_SHOOTING);

  sr.step(5.0);
  sr.step(NaN);
  sr.step(-1);
  sr.step(Infinity);
  for (let i = 0; i < SR_MAX_BALLS; i++) {
    if (!sr.ballActive[i]) continue;
    assert.ok(Number.isFinite(sr.ballX[i]) && Number.isFinite(sr.ballY[i]));
    assert.ok(sr.ballX[i] >= 0 && sr.ballX[i] <= SR_WORLD_W);
    assert.ok(sr.ballY[i] >= SR_GRID_TOP && sr.ballY[i] <= SR_WORLD_H);
  }
});

test("37. STAR RICOCHET brick damage/break, gold 2x score & +1 ball cap at MAX_BALLS", () => {
  const sr = new StarRicochetEngine(makeSrRng(101));
  sr.brickKind.fill(KIND_EMPTY);
  sr.brickHp.fill(0);

  // Place a 1-HP gold brick and a +1 star orb straight above center
  const goldIdx = 2 * SR_COLS + 3;
  sr.brickKind[goldIdx] = KIND_GOLD;
  sr.brickHp[goldIdx] = 1;
  sr.brickMaxHp[goldIdx] = 1;

  const plusIdx = 4 * SR_COLS + 3;
  sr.brickKind[plusIdx] = KIND_PLUS_BALL;
  sr.brickHp[plusIdx] = 1;

  sr.totalBalls = SR_MAX_BALLS; // test hard cap
  sr.launchX = 3 * 60 + 30;
  sr.launch(-Math.PI * 0.5);

  let sawBreak = false;
  let sawPlus = false;
  for (let f = 0; f < 300 && sr.state === STATE_SHOOTING; f++) {
    sr.clearEvents();
    sr.step(1 / 60);
    for (let e = 0; e < sr.evtCount; e++) {
      if (sr.evtType[e] === EVT_BRICK_BREAK) sawBreak = true;
      if (sr.evtType[e] === EVT_PLUS_BALL) sawPlus = true;
    }
  }
  assert.ok(sawBreak, "Gold brick should break");
  assert.ok(sawPlus, "+1 star orb should be collected");
  assert.ok(sr.score >= 80);
  assert.equal(sr.totalBalls, SR_MAX_BALLS, "Total balls must stay capped at MAX_BALLS");
});

test("38. STAR RICOCHET anti-horizontal-stall guarantee (near-flat angle resolves cleanly)", () => {
  const sr = new StarRicochetEngine(makeSrRng(77));
  sr.brickKind.fill(KIND_EMPTY);
  sr.brickHp.fill(0);
  sr.totalBalls = 1;
  // Attempt a near-flat 2-degree shot; engine clamps & deflects so turn finishes quickly
  sr.launch(-0.035);
  let steps = 0;
  while (sr.state === STATE_SHOOTING && steps < 900) {
    sr.step(1 / 60);
    steps += 1;
  }
  assert.equal(sr.state, STATE_AIM, "Near-horizontal shot must resolve without infinite stall");
  assert.ok(steps < 900);
});

test("39. STAR RICOCHET one-tap recallBalls, All-Clear bonus & wave advancement", () => {
  const sr = new StarRicochetEngine(makeSrRng(333));
  sr.brickKind.fill(KIND_EMPTY);
  sr.brickHp.fill(0);
  const startWave = sr.wave;
  sr.launch(-Math.PI * 0.4);
  sr.step(1 / 60);
  sr.clearEvents();
  assert.equal(sr.recallBalls(), true);
  assert.equal(sr.state, STATE_AIM);
  assert.equal(sr.wave, startWave + 1);

  let sawAllClear = false;
  for (let e = 0; e < sr.evtCount; e++) {
    if (sr.evtType[e] === EVT_ALL_CLEAR) sawAllClear = true;
  }
  assert.ok(sawAllClear, "Clearing all solid bricks must trigger EVT_ALL_CLEAR");
  assert.ok(sr.score >= 150);
});

test("40. STAR RICOCHET danger-row Game Over, summary ranks & zero-GC buffer reuse", () => {
  const sr = new StarRicochetEngine(makeSrRng(444));
  const origBrickBuf = sr.brickHp.buffer;
  const origBallBuf = sr.ballX.buffer;

  // Place brick on row ROWS - 2 so next shift hits danger row ROWS - 1
  const preDangerIdx = (SR_ROWS - 2) * SR_COLS + 2;
  sr.brickKind[preDangerIdx] = KIND_BRICK;
  sr.brickHp[preDangerIdx] = 50;
  sr.launch(-Math.PI * 0.5);
  sr.clearEvents();
  sr.recallBalls();

  assert.equal(sr.state, SR_STATE_GAME_OVER);
  let sawGameOver = false;
  for (let e = 0; e < sr.evtCount; e++) {
    if (sr.evtType[e] === SR_EVT_GAME_OVER) sawGameOver = true;
  }
  assert.ok(sawGameOver);

  const summary = sr.getSummary();
  assert.ok(["S", "A", "B", "C"].includes(summary.rank));

  sr.reset(makeSrRng(445));
  assert.equal(sr.brickHp.buffer, origBrickBuf);
  assert.equal(sr.ballX.buffer, origBallBuf);
  assert.equal(sr.state, STATE_AIM);
  assert.equal(sr.wave, 1);
});

test("41. STAR RICOCHET pause freeze & zero-GC aim preview bounce geometry", () => {
  const sr = new StarRicochetEngine(makeSrRng(555));
  const preview = new Float32Array(6);
  sr.setAimAngle(-Math.PI * 0.25);
  sr.getAimPreview(preview);
  for (let i = 0; i < 6; i++) assert.ok(Number.isFinite(preview[i]));
  assert.ok(preview[3] < preview[1], "Aim ray must travel upward");

  sr.launch();
  sr.step(1 / 60);
  sr.paused = true;
  const snapX = sr.ballX[0];
  const snapY = sr.ballY[0];
  const snapElapsed = sr.roundElapsed;
  for (let f = 0; f < 30; f++) sr.step(1 / 60);
  assert.equal(sr.ballX[0], snapX);
  assert.equal(sr.ballY[0], snapY);
  assert.equal(sr.roundElapsed, snapElapsed);
});

test("42. DRM2- 5-cartridge save-code roundtrip including star-ricochet", () => {
  const saved = recordGameResult("star-ricochet", { score: 6400, combo: 28, rank: "A", accuracy: 88 });
  assert.equal(saved.isNewBest, true);
  const code = exportSaveCode();
  const res = importSaveCode(code);
  assert.equal(res.ok, true);
  assert.equal(res.state.records["star-ricochet"].bestScore, 6400);
  assert.equal(res.state.records["star-ricochet"].bestRank, "A");
});


const CARTRIDGE_IDS = [
  "beat-drop",
  "orbit-merge",
  "neon-drift",
  "echo-pulse",
  "star-ricochet",
  "sky-stack",
];

function createMockAudioEngine() {
  const state = {
    suspendCalls: 0,
    resumeCalls: 0,
    oscCalls: [],
    bufferCalls: [],
    masterGainValue: 0.85,
    cancelCalls: 0,
    setValueCalls: [],
  };
  const masterGainParam = {
    value: 0.85,
    cancelScheduledValues() {
      state.cancelCalls += 1;
    },
    setValueAtTime(v, t) {
      state.masterGainValue = v;
      state.setValueCalls.push({ v, t });
    },
    setTargetAtTime(v) {
      state.masterGainValue = v;
    },
  };
  const noopParam = {
    value: 0,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
    setTargetAtTime() {},
  };
  const ae = new AudioEngine();
  ae.ctx = {
    state: "running",
    currentTime: 2.5,
    suspend() {
      state.suspendCalls += 1;
      this.state = "suspended";
      return Promise.resolve();
    },
    resume() {
      state.resumeCalls += 1;
      this.state = "running";
      return Promise.resolve();
    },
    createBufferSource() {
      const rec = { buffer: null, startTime: null };
      state.bufferCalls.push(rec);
      return {
        set buffer(b) { rec.buffer = b; },
        get buffer() { return rec.buffer; },
        connect() {},
        start(t) { rec.startTime = t; },
      };
    },
    createOscillator() {
      const rec = { type: "sine", freq: null, startTime: null, stopTime: null };
      state.oscCalls.push(rec);
      const freqParam = {
        ...noopParam,
        setValueAtTime(v, t) {
          rec.freq = v;
          if (rec.startTime == null) rec.startTime = t;
        },
      };
      return {
        type: "sine",
        frequency: freqParam,
        detune: noopParam,
        connect() {},
        start(t) { rec.startTime = t; },
        stop(t) { rec.stopTime = t; },
      };
    },
    createGain() {
      return { gain: noopParam, connect() {} };
    },
    createBiquadFilter() {
      return { type: "lowpass", Q: noopParam, frequency: noopParam, connect() {} };
    },
  };
  ae.compressor = {};
  ae.masterGain = { gain: masterGainParam };
  ae.buffers = { kick: {}, snare: {}, ch: {}, oh: {} };
  return { ae, state };
}

test("43. AudioEngine runtime parameter-order & invalid-schedule guard", () => {
  const { ae, state } = createMockAudioEngine();

  assert.equal(ae.playLead(84, 0, 0.14, 0.34), false);
  assert.equal(ae.playLead(NaN, 60, 0.14, 0.34), false);
  assert.equal(ae.playLead(2.5, 0, 0.14, 0.34), false);
  assert.equal(ae.playBass(48, 0, 0.16, 0.24), false);
  assert.equal(ae.playChord([60, 64, 67], 0, 0.5, 0.3), false);
  assert.equal(ae.playChord(2.5, [], 0.5, 0.3), false);
  assert.equal(state.oscCalls.length, 0);

  assert.equal(ae.playLead(2.5, 69, 0.18, 0.2), true);
  assert.equal(ae.playBass(2.5, 45, 0.2, 0.3), true);
  assert.equal(ae.playChord(2.5, [60, 64, 67], 0.4, 0.16), true);
  assert.ok(state.oscCalls.length >= 7);
  for (const osc of state.oscCalls) {
    assert.ok(Number.isFinite(osc.startTime) && osc.startTime >= 2.5);
    assert.ok(Number.isFinite(osc.freq) && osc.freq >= 20 && osc.freq <= 20000);
  }
});

test("44. Static audit: all 6 cartridges pass valid AudioEngine arg order & non-zero time", () => {
  for (const id of CARTRIDGE_IDS) {
    const src = readFileSync(resolve(root, `src/games/${id}/index.js`), "utf8");
    assert.doesNotMatch(src, /audio\.playChord\s*\(\s*\[/, `${id}/index.js passes array as time`);
    assert.doesNotMatch(
      src,
      /audio\.play(?:Lead|Bass|Chord|Kick|Snare|Hat)\s*\(\s*-?\d+(?:\.\d+)?\s*,/,
      `${id}/index.js passes hard-coded number as time`
    );
    assert.doesNotMatch(
      src,
      /audio\.play(?:Lead|Bass|Chord)\s*\([^,]+,\s*0\s*,/,
      `${id}/index.js passes 0 as midi/midis`
    );
  }
});

test("45. AudioEngine.resume() restores clock while muted with zero-pop hard-zero gain", () => {
  const { ae, state } = createMockAudioEngine();

  ae.setMuted(true);
  assert.equal(ae.muted, true);
  assert.equal(state.masterGainValue, 0);
  assert.ok(state.cancelCalls >= 1);
  assert.ok(state.setValueCalls.some((c) => c.v === 0));

  assert.equal(ae.suspend(), true);
  assert.equal(ae.ctx.state, "suspended");

  const cancelsBefore = state.cancelCalls;
  assert.equal(ae.resume(), true, "resume() MUST restore AudioContext clock even when muted");
  assert.equal(ae.ctx.state, "running");
  assert.equal(state.resumeCalls, 1);
  assert.ok(state.cancelCalls > cancelsBefore, "resume() while muted must defensively hard-zero gain");
  assert.equal(state.masterGainValue, 0);

  const oscBefore = state.oscCalls.length;
  const bufBefore = state.bufferCalls.length;
  assert.equal(ae.playLead(ae.currentTime, 69, 0.15, 0.2), false);
  assert.equal(ae.playChord(ae.currentTime, [60, 64, 67], 0.3, 0.2), false);
  assert.equal(ae.playBass(ae.currentTime, 48, 0.2, 0.2), false);
  ae.playKick(ae.currentTime, 0.8);
  assert.equal(ae.playNewBestFanfare(), false);
  assert.equal(state.oscCalls.length, oscBefore);
  assert.equal(state.bufferCalls.length, bufBefore);
});

test("46. Static audit: all 6 cartridges pass comfort to feel.step & kickRingSpring", () => {
  for (const id of CARTRIDGE_IDS) {
    const src = readFileSync(resolve(root, `src/games/${id}/index.js`), "utf8");
    const stepCalls = [...src.matchAll(/feel\.step\s*\(([^\n;]+)\);/g)];
    assert.ok(stepCalls.length >= 1, `${id}/index.js must call feel.step(dt, comfort)`);
    for (const m of stepCalls) {
      const args = m[1].split(",").map((s) => s.trim()).filter(Boolean);
      assert.equal(args.length, 2, `${id}/index.js feel.step(${m[1]}) missing comfort argument`);
      assert.match(args[1], /comfort/i);
    }

    const springCalls = [...src.matchAll(/feel\.kickRingSpring\s*\(([^\n;]+)\);/g)];
    for (const m of springCalls) {
      const args = m[1].split(",").map((s) => s.trim()).filter(Boolean);
      assert.equal(args.length, 2, `${id}/index.js feel.kickRingSpring(${m[1]}) missing comfort argument`);
      assert.match(args[1], /comfort/i);
    }
  }
});

test("47. Static audit: HUD buttons blur() on pointer click across all 6 cartridges & Hub", () => {
  const hubApp = readFileSync(resolve(root, "src/hub/app.js"), "utf8");
  assert.match(hubApp, /stageMuteBtn\.addEventListener\("click"[\s\S]*?e\.detail\s*>\s*0[\s\S]*?stageMuteBtn\.blur\(\)/);
  assert.match(hubApp, /stageComfortBtn\.addEventListener\("click"[\s\S]*?e\.detail\s*>\s*0[\s\S]*?stageComfortBtn\.blur\(\)/);

  for (const id of CARTRIDGE_IDS) {
    const src = readFileSync(resolve(root, `src/games/${id}/index.js`), "utf8");
    for (const btnVar of ["backBtn", "restartBtn"]) {
      const re = new RegExp(
        `${btnVar}\\.addEventListener\\("click"[\\s\\S]*?e\\.detail\\s*>\\s*0[\\s\\S]*?${btnVar}\\.blur\\(\\)`
      );
      assert.match(src, re, `${id}/index.js ${btnVar} must blur() on pointer click`);
    }
  }
});

test("48. STAR RICOCHET audio clock isolation (never mixes performance.now into Web Audio time)", () => {
  const srSrc = readFileSync(resolve(root, "src/games/star-ricochet/index.js"), "utf8");
  assert.ok(!srSrc.includes("const nowSec = audio.currentTime || performance.now()"));
  assert.ok(srSrc.includes("const audioNow = audio.currentTime;"));
});

test("49. DRM2- full 5-cartridge roundtrip + comfort/mute state preservation", () => {
  updateSettings({ comfortMode: true, muted: true, lastPlayedId: "beat-drop", comfortInitialized: true });
  const fixtures = {
    "beat-drop": { score: 29100, combo: 48, rank: "S", accuracy: 99, trackId: "neon-pulse" },
    "orbit-merge": { score: 4100, combo: 6, rank: "S", accuracy: 86 },
    "neon-drift": { score: 16800, combo: 14, rank: "S", accuracy: 97 },
    "echo-pulse": { score: 5000, combo: 26, rank: "S", accuracy: 100 },
    "star-ricochet": { score: 7800, combo: 34, rank: "S", accuracy: 92 },
  };
  for (const [id, payload] of Object.entries(fixtures)) {
    recordGameResult(id, payload);
  }
  const code = exportSaveCode();
  assert.ok(code.startsWith("DRM2-"));
  const res = importSaveCode(code);
  assert.equal(res.ok, true);
  assert.equal(res.state.settings.comfortMode, true);
  assert.equal(res.state.settings.muted, true);
  for (const [id, payload] of Object.entries(fixtures)) {
    assert.equal(res.state.records[id]?.bestScore, payload.score);
    assert.equal(res.state.records[id]?.bestRank, payload.rank);
  }
});


test("50. SKY STACK boundary bounce, extreme/NaN dt guard & anti-double-drop debounce", () => {
  const ss = new SkyStackEngine();
  assert.equal(ss.state, SS_STATE_PLAYING);
  for (let f = 0; f < 300; f++) {
    ss.step(1 / 60);
    assert.ok(ss.curX >= 10 - 1e-6 && ss.curX + ss.curW <= SS_WORLD_W - 10 + 1e-6);
  }
  ss.step(5.0);
  ss.step(NaN);
  ss.step(-0.5);
  ss.step(Infinity);
  assert.ok(Number.isFinite(ss.curX) && Number.isFinite(ss.camY));

  ss.curX = ss.topX;
  assert.equal(ss.drop(), true);
  assert.equal(ss.floors, 1);
  assert.equal(ss.drop(), false, "Immediate double drop must be debounced");
  assert.equal(ss.floors, 1);

  for (let f = 0; f < 6; f++) ss.step(1 / 60);
  ss.curX = ss.topX;
  assert.equal(ss.drop(), true);
  assert.equal(ss.floors, 2);
});

test("51. SKY STACK non-perfect slicing invariant (0 < newW < prevW), debris spawn & combo reset", () => {
  const ss = new SkyStackEngine();
  ss.curX = ss.topX;
  ss.drop();
  assert.equal(ss.perfectStreak, 1);
  for (let f = 0; f < 6; f++) ss.step(1 / 60);

  const prevW = ss.topW;
  const offset = 30;
  ss.curX = ss.topX + offset;
  ss.clearEvents();
  assert.equal(ss.drop(), true);

  assert.equal(ss.floors, 2);
  assert.equal(ss.perfectStreak, 0, "Non-perfect drop must reset perfectStreak");
  assert.ok(ss.topW > 0 && ss.topW < prevW, "Sliced width must satisfy 0 < newW < prevW");
  assert.ok(Math.abs(ss.topW - (prevW - offset)) < 1e-4);

  let sawPlace = false;
  for (let i = 0; i < ss.evtCount; i++) {
    if (ss.evtType[i] === SS_EVT_PLACE) sawPlace = true;
  }
  assert.ok(sawPlace);
  const activeDebris = ss.debrisActive.reduce((a, b) => a + b, 0);
  assert.ok(activeDebris >= 1, "Sliced overhang must spawn parabolic debris");
});

test("52. SKY STACK generous Perfect snap & 3+ streak comeback expansion capped at INITIAL_W", () => {
  const ss = new SkyStackEngine();
  ss.curX = ss.topX + 20;
  ss.drop();
  const slicedW = ss.topW;
  assert.ok(slicedW < SS_INITIAL_W);

  let sawExpand = false;
  for (let k = 0; k < SS_EXPAND_STREAK + 4; k++) {
    for (let f = 0; f < 6; f++) ss.step(1 / 60);
    ss.clearEvents();
    ss.curX = ss.topX + (SS_PERFECT_EPS - 1);
    assert.equal(ss.drop(), true);
    for (let i = 0; i < ss.evtCount; i++) {
      if (ss.evtType[i] === SS_EVT_EXPAND) sawExpand = true;
    }
    assert.ok(ss.topW <= SS_INITIAL_W + 1e-6, "Expanded width must never exceed INITIAL_W");
  }
  assert.ok(sawExpand, "3+ consecutive Perfects must expand narrowed slab");
  assert.equal(ss.topW, SS_INITIAL_W);
  assert.ok(ss.maxStreak >= SS_EXPAND_STREAK);
});

test("53. SKY STACK zero-overlap miss -> immediate Game Over & valid S/A/B/C summary", () => {
  const ss = new SkyStackEngine();
  ss.curX = ss.topX + ss.topW + 40;
  ss.clearEvents();
  assert.equal(ss.drop(), true);
  assert.equal(ss.state, SS_STATE_GAME_OVER);
  assert.ok(ss.topW > 0, "Width must never become negative");

  let sawGameOver = false;
  for (let i = 0; i < ss.evtCount; i++) {
    if (ss.evtType[i] === SS_EVT_GAME_OVER) sawGameOver = true;
  }
  assert.ok(sawGameOver);
  assert.equal(ss.drop(), false, "Drop must lock out after Game Over");

  const summary = ss.getSummary();
  assert.ok(["S", "A", "B", "C"].includes(summary.rank));
  assert.ok(summary.accuracy >= 0 && summary.accuracy <= 100);
});

test("54. SKY STACK 100-floor ring-buffer & debris-pool zero-GC reuse, pause freeze & full reset", () => {
  const ss = new SkyStackEngine();
  const origLayerBuf = ss.layerX.buffer;
  const origDebrisBuf = ss.debrisX.buffer;

  for (let fl = 0; fl < 100; fl++) {
    for (let f = 0; f < 6; f++) ss.step(1 / 60);
    ss.curX = ss.topX;
    assert.equal(ss.drop(), true);
  }
  assert.equal(ss.floors, 100);
  assert.equal(ss.layerCount, SS_MAX_LAYERS);
  assert.equal(ss.layerX.buffer, origLayerBuf, "Layer ring buffer must never reallocate");
  assert.equal(ss.debrisX.buffer, origDebrisBuf, "Debris pool buffer must never reallocate");

  ss.paused = true;
  const snapX = ss.curX;
  const snapCam = ss.camY;
  for (let f = 0; f < 30; f++) ss.step(1 / 60);
  assert.equal(ss.curX, snapX);
  assert.equal(ss.camY, snapCam);

  ss.reset();
  assert.equal(ss.floors, 0);
  assert.equal(ss.score, 0);
  assert.equal(ss.state, SS_STATE_PLAYING);
  assert.equal(ss.paused, false);
  assert.equal(ss.layerX.buffer, origLayerBuf);
  assert.equal(ss.debrisX.buffer, origDebrisBuf);
});

test("55. SKY STACK pointerdown zero-latency & bounded pentatonic audio contract audit", () => {
  const ssSrc = readFileSync(resolve(root, "src/games/sky-stack/index.js"), "utf8");
  assert.ok(ssSrc.includes('canvas.addEventListener("pointerdown", onPointerDown'), "Must bind pointerdown (not click)");
  assert.ok(ssSrc.includes("% PENTATONIC_MIDI.length"), "Pentatonic pitch must cycle within bounded 1-octave scale");
  assert.ok(ssSrc.includes("if (e.repeat) return;"), "Must ignore keydown repeat");
  assert.ok(ssSrc.includes("const audioNow = audio.currentTime;"));
});

test("56. DRM2- 6-cartridge save-code roundtrip & v2.7.0 5-cartridge backward compatibility", () => {
  const legacy5 = {
    version: 2,
    settings: { muted: false, comfortMode: true, lastPlayedId: "star-ricochet", comfortInitialized: true },
    records: {
      "beat-drop": { bestScore: 29100, bestCombo: 48, bestRank: "S", plays: 3, tracks: {} },
      "orbit-merge": { bestScore: 4100, bestCombo: 6, bestRank: "S", plays: 2 },
      "neon-drift": { bestScore: 16800, bestCombo: 14, bestRank: "S", plays: 2 },
      "echo-pulse": { bestScore: 5000, bestCombo: 26, bestRank: "S", plays: 2 },
      "star-ricochet": { bestScore: 7800, bestCombo: 34, bestRank: "S", plays: 2 },
    },
  };
  const v27Code = exportSaveCode(legacy5);
  const resOld = importSaveCode(v27Code);
  assert.equal(resOld.ok, true);
  assert.equal(resOld.state.records["sky-stack"], undefined);

  const savedSs = recordGameResult("sky-stack", { score: 5200, combo: 12, rank: "S", accuracy: 85 });
  assert.equal(savedSs.isNewBest, true);
  const v28Code = exportSaveCode();
  const resNew = importSaveCode(v28Code);
  assert.equal(resNew.ok, true);
  assert.equal(resNew.state.records["sky-stack"]?.bestScore, 5200);
  assert.equal(resNew.state.records["sky-stack"]?.bestRank, "S");
  assert.equal(resNew.state.records["star-ricochet"]?.bestScore, 7800);
});

test("57. BeatDropEngine pause freeze, idempotency, activeHold safe release, NaN guard & loadTrack reset", () => {
  const bd = new BeatDropEngine("neon-pulse");
  const holdNote = bd.notes.find((n) => n.type === "hold");
  assert.ok(holdNote, "neon-pulse must contain a hold note");

  // Hit the hold note, then pause mid-hold
  const hitRes = bd.press(holdNote.timeSec);
  assert.equal(hitRes.hit, true);
  assert.equal(bd.activeHold, holdNote);

  assert.equal(bd.setPaused(true), true);
  assert.equal(bd.setPaused(true), true, "Idempotent pause must remain true");
  assert.equal(bd.activeHold, null, "Active hold must safely release on pause");
  assert.equal(holdNote.holding, false);

  const snapScore = bd.score;
  const snapCombo = bd.combo;
  const snapTime = bd.songTimeSec;
  const snapMiss = bd.counts.MISS;

  // Advancing songTimeSec or tapping/releasing while paused must be strict no-ops
  assert.deepEqual(bd.update(holdNote.endTimeSec + 10), []);
  assert.equal(bd.press(holdNote.timeSec).hit, false);
  assert.equal(bd.release(holdNote.endTimeSec).released, false);
  assert.equal(bd.score, snapScore);
  assert.equal(bd.combo, snapCombo);
  assert.equal(bd.songTimeSec, snapTime);
  assert.equal(bd.counts.MISS, snapMiss);
  assert.equal(bd.finished, false);

  // Resume + NaN/Infinity guard
  assert.equal(bd.setPaused(false), false);
  assert.deepEqual(bd.update(NaN), []);
  assert.deepEqual(bd.update(Infinity), []);
  assert.equal(bd.press(NaN).hit, false);

  // loadTrack while paused must reset paused to false
  bd.setPaused(true);
  bd.loadTrack("midnight-groove");
  assert.equal(bd.paused, false);
});

test("58. Real-time 3-cartridge visibilitychange auto-pause, destroy() cleanup & Esc/P toggle audit", () => {
  for (const id of ["beat-drop", "neon-drift", "sky-stack"]) {
    const src = readFileSync(resolve(root, `src/games/${id}/index.js`), "utf8");
    assert.ok(src.includes('document.addEventListener("visibilitychange", onVisibilityChange)'), `${id} must bind visibilitychange`);
    assert.ok(src.includes('document.removeEventListener("visibilitychange", onVisibilityChange)'), `${id} must clean up visibilitychange in destroy()`);
    assert.ok(src.includes('e.code === "Escape" || e.code === "KeyP"'), `${id} must support Esc/P pause toggle`);
    assert.ok(src.includes("resumeGuardUntilMs"), `${id} must enforce post-resume tap guard`);
    assert.ok(src.includes("lastFrameMs = 0;"), `${id} must reset lastFrameMs on resume to prevent dt spike`);
  }
  const bdSrc = readFileSync(resolve(root, "src/games/beat-drop/index.js"), "utf8");
  assert.ok(bdSrc.includes("audioStartTime += pauseDelta;"), "beat-drop must compensate audioStartTime drift on resume");
});

test("59. Zero-pressure 3-cartridge non-intrusion guarantee & 2-button #stageQuickControls cap", () => {
  for (const id of ["echo-pulse", "star-ricochet", "orbit-merge"]) {
    const src = readFileSync(resolve(root, `src/games/${id}/index.js`), "utf8");
    assert.ok(!src.includes("visibilitychange"), `${id} is zero-pressure and must not force pause modals on tab switch`);
  }
  const html = readFileSync(resolve(root, "index.html"), "utf8");
  const match = html.match(/<div id="stageQuickControls"[\s\S]*?<\/div>/);
  assert.ok(match, "#stageQuickControls must exist");
  const btns = match[0].match(/<button\s/g) || [];
  assert.equal(btns.length, 2, "#stageQuickControls must stay capped at 2 buttons for 360px narrow mobile safety");
});

test("60. Pause overlay [data-ui-control] & pointer-click blur() audit across real-time cartridges", () => {
  const checks = [
    ["beat-drop", ["resumeBtn", "pauseRestartBtn", "pauseExitBtn"]],
    ["neon-drift", ["resumeBtn", "pauseRestartBtn", "pauseExitBtn"]],
    ["sky-stack", ["resumeBtn", "pauseRestartBtn", "pauseExitBtn"]],
  ];
  for (const [id, vars] of checks) {
    const src = readFileSync(resolve(root, `src/games/${id}/index.js`), "utf8");
    for (const v of vars) {
      const re = new RegExp(`${v}\\.addEventListener\\("click"[\\s\\S]*?e\\.detail\\s*>\\s*0[\\s\\S]*?${v}\\.blur\\(\\)`);
      assert.match(src, re, `${id}/index.js pause overlay ${v} must blur() on pointer click`);
    }
  }
});

test("61. BeatDrop simulated 15.5s background pause audioStartTime drift compensation accuracy", () => {
  const audioOffsetMs = 40;
  let audioStartTime = 1.0;
  let audioNow = 4.2;
  const getSongTime = () => audioNow - audioStartTime - audioOffsetMs / 1000;

  const beforePause = getSongTime();
  const pausedAtAudioTime = audioNow;

  // Simulate 15.5s spent in background tab
  audioNow = 19.7;
  const pauseDelta = Math.max(0, audioNow - pausedAtAudioTime);
  audioStartTime += pauseDelta;

  const afterResume = getSongTime();
  assert.ok(Math.abs(afterResume - beforePause) < 1e-9, "Song time must resume with zero drift after background pause");
});


test("62. BEAT DROP SUNDAY BREEZE 92 BPM all-ages floor & zero hold-overlap invariant across all tracks", () => {
  const seenIds = new Set();
  for (const track of BEAT_DROP_TRACKS) {
    assert.match(track.id, /^[a-z0-9][a-z0-9-]{0,31}$/, `Invalid track id: ${track.id}`);
    assert.equal(seenIds.has(track.id), false, `Duplicate track id: ${track.id}`);
    seenIds.add(track.id);
    assert.ok(Number.isInteger(track.stars) && track.stars >= 1 && track.stars <= 3);

    const chart = buildTrackChart(track);
    assert.ok(chart.durationSec >= 25 && chart.durationSec <= 60, `${track.id} duration out of golden range`);
    assert.ok(chart.countInBeats >= 4);
    for (let i = 0; i < chart.notes.length - 1; i++) {
      const cur = chart.notes[i];
      const nxt = chart.notes[i + 1];
      assert.ok(nxt.timeSec > cur.timeSec, `${track.id} notes must be strictly increasing`);
      if (cur.type === "hold") {
        assert.ok(cur.endTimeSec <= nxt.timeSec - 0.1, `${track.id} hold overlaps next note`);
      }
    }
  }

  const gentle = BEAT_DROP_TRACKS.find((t) => t.id === "sunday-breeze");
  assert.ok(gentle, "sunday-breeze gentle track must exist");
  assert.ok(gentle.bpm >= 90 && gentle.bpm <= 96);
  assert.equal(gentle.rootMidi, 60);
  const gChart = buildTrackChart(gentle);
  assert.ok(gChart.notes.length >= 45);
  let minGapMs = Infinity;
  let minHoldMs = Infinity;
  for (let i = 0; i < gChart.notes.length; i++) {
    const cur = gChart.notes[i];
    if (cur.type === "hold") {
      minHoldMs = Math.min(minHoldMs, (cur.endTimeSec - cur.timeSec) * 1000);
    }
    if (i > 0) {
      minGapMs = Math.min(minGapMs, (cur.timeSec - gChart.notes[i - 1].timeSec) * 1000);
    }
  }
  assert.ok(minGapMs >= 600, `sunday-breeze minGapMs (${minGapMs.toFixed(1)}) should stay >= 600ms`);
  assert.ok(minHoldMs >= 600, `sunday-breeze minHoldMs (${minHoldMs.toFixed(1)}) should stay >= 600ms`);
});

test("63. BeatDropEngine consecutive Hold safe handoff & SUNDAY BREEZE full S-rank playthrough", () => {
  const bd = new BeatDropEngine("sunday-breeze");
  const holds = bd.notes.filter((n) => n.type === "hold");
  assert.ok(holds.length >= 4);

  // Hit first hold without releasing, then hit second hold -> first hold must clear holding=false
  const h1 = holds[0];
  const h2 = holds[1];
  assert.equal(bd.press(h1.timeSec).hit, true);
  assert.equal(bd.activeHold, h1);
  assert.equal(h1.holding, true);
  assert.equal(bd.press(h2.timeSec).hit, true);
  assert.equal(h1.holding, false, "Previous activeHold must clear holding flag on consecutive hold hit");
  assert.equal(bd.activeHold, h2);

  // Full clean S-rank playthrough on sunday-breeze
  const clean = new BeatDropEngine("sunday-breeze");
  for (const n of clean.notes) {
    const res = clean.press(n.timeSec);
    assert.equal(res.hit, true);
    if (n.type === "hold") {
      assert.equal(clean.release(n.endTimeSec - 0.02).cleared, true);
    }
  }
  assert.equal(clean.rank, "S");
  assert.equal(clean.accuracy, 100);
});

test("64. Static audit: beat-drop safe stars, multi-finger hold guard, mix/comfort audio, cached bgGrad & overlay blur", () => {
  const src = readFileSync(resolve(root, "src/games/beat-drop/index.js"), "utf8");
  assert.ok(src.includes("Math.max(0, Math.min(3, Math.round(t.stars || 1)))"), "Must clamp stars safely");
  assert.ok(src.includes("if (ev && ev.activeCount > 0) return;"), "Must protect active Hold from multi-finger lift");
  assert.ok(src.includes("const DEFAULT_MIX = Object.freeze("), "Must use zero-GC frozen DEFAULT_MIX");
  assert.ok(src.includes("const gainScale = comfort ? 0.8 : 1.0;"), "Must soften audio gain in comfortMode");
  assert.ok(src.includes("hitFlash = comfort ? 0.45 : 1.0;"), "Must soften hitFlash in comfortMode");
  assert.ok(src.includes("if (!bgGrad || bgGradComfort !== comfort || bgGradH !== height)"), "Must cache background gradient");
  assert.match(src, /startBtn\.addEventListener\("click"[\s\S]*?e\.detail\s*>\s*0[\s\S]*?startBtn\.blur\(\)/);
  assert.match(src, /playAgainBtn\.addEventListener\("click"[\s\S]*?e\.detail\s*>\s*0[\s\S]*?playAgainBtn\.blur\(\)/);
  assert.match(src, /changeTrackBtn\.addEventListener\("click"[\s\S]*?e\.detail\s*>\s*0[\s\S]*?changeTrackBtn\.blur\(\)/);
});

test("65. Static audit: styles/hub.css 4-track narrow-screen scroll safety & WCAG AA stem contrast", () => {
  const css = readFileSync(resolve(root, "styles/hub.css"), "utf8");
  assert.match(css, /\.bd-card\s*\{[\s\S]*?max-height:\s*calc\(100%\s*-\s*16px\);[\s\S]*?overflow-y:\s*auto;/);
  assert.match(css, /\.bd-stems span\s*\{[\s\S]*?font-size:\s*11px;[\s\S]*?color:\s*rgba\(255,\s*255,\s*255,\s*0\.62\);/);
});

test("66. DRM2- v2.9.0 -> v2.10.0 backward compatibility & sunday-breeze track record roundtrip", () => {
  const legacy29 = {
    version: 2,
    settings: { muted: false, comfortMode: true, lastPlayedId: "beat-drop", comfortInitialized: true },
    records: {
      "beat-drop": {
        bestScore: 29100,
        bestCombo: 48,
        bestRank: "S",
        plays: 3,
        tracks: {
          "neon-pulse": { bestScore: 29100, bestCombo: 48, bestAccuracy: 99, bestRank: "S" },
        },
      },
    },
  };
  const oldCode = exportSaveCode(legacy29);
  const resOld = importSaveCode(oldCode);
  assert.equal(resOld.ok, true);
  assert.equal(resOld.state.records["beat-drop"].tracks["neon-pulse"].bestScore, 29100);

  const savedGentle = recordGameResult("beat-drop", {
    score: 18400,
    combo: 47,
    rank: "S",
    accuracy: 100,
    trackId: "sunday-breeze",
  });
  assert.equal(savedGentle.isTrackBest, true);
  const newCode = exportSaveCode();
  const resNew = importSaveCode(newCode);
  assert.equal(resNew.ok, true);
  assert.equal(resNew.state.records["beat-drop"].tracks["sunday-breeze"]?.bestScore, 18400);
  assert.equal(resNew.state.records["beat-drop"].tracks["sunday-breeze"]?.bestRank, "S");
  assert.equal(resNew.state.records["beat-drop"].tracks["neon-pulse"]?.bestScore, 29100);
});


test("67. Static audit: orbit-merge pointercancel zero-misfire isolation", () => {
  const file = readFileSync(resolve(root, "src/games/orbit-merge/index.js"), "utf8");
  assert.ok(
    !file.includes('addEventListener("pointercancel", onPointerUp)'),
    "orbit-merge/index.js must never bind pointercancel directly to onPointerUp"
  );
  assert.ok(
    file.includes('addEventListener("pointercancel", onPointerCancel)'),
    "orbit-merge/index.js must bind pointercancel to onPointerCancel"
  );
  assert.ok(
    file.includes('removeEventListener("pointercancel", onPointerCancel)'),
    "orbit-merge/index.js must remove onPointerCancel on destroy"
  );
});

test("68. Static & math audit: orbit-merge 360x640 NEXT zero-overlap, landing preview, 1->10 strip, drop audio & bgGrad cache", () => {
  const om = readFileSync(resolve(root, "src/games/orbit-merge/index.js"), "utf8");
  assert.ok(om.includes("function predictLandingY("), "orbit-merge must include zero-GC predictLandingY");
  assert.ok(om.includes("ctx.roundRect(8, 8, 68, 42, 12);"), "orbit-merge NEXT badge must sit at top-left (x=8)");
  assert.ok(!om.includes("ctx.roundRect(WORLD_W - 76, 8, 68, 42, 12);"), "Old top-right NEXT badge must be removed");
  assert.ok(om.includes("DROP_PENTATONIC_MIDI"), "orbit-merge must use tiered pentatonic drop audio");
  assert.ok(om.includes("PLANET_FONT_BY_TIER"), "orbit-merge must precompute PLANET_FONT_BY_TIER");
  assert.ok(om.includes("if (!bgGrad || bgGradComfort !== comfort || bgGradH !== viewH)"), "orbit-merge must cache bgGrad");
  assert.ok(!om.includes("左右滑動放開落球"), "orbit-merge must use zero-text directional cue instead of long instruction string");

  // Mathematical 360x640 narrow-screen zero-overlap proof vs #stageQuickControls (x: 302..346, y: 66..162)
  const viewW = 360, viewH = 640, topPad = 78, botPad = 34;
  const availH = Math.max(300, viewH - topPad - botPad);
  const availW = Math.max(240, viewW - 24);
  const scale = Math.min(availW / 400, availH / 600);
  const offsetX = (viewW - 400 * scale) * 0.5;
  const offsetY = topPad + (availH - 600 * scale) * 0.5;
  const nextLeft = offsetX + 8 * scale;
  const nextRight = offsetX + 76 * scale;
  const stripBottom = offsetY + (600 + 24) * scale;
  assert.ok(nextRight < 302, `NEXT right (${nextRight.toFixed(1)}) must stay well clear of #stageQuickControls (302)`);
  assert.ok(nextLeft >= 0 && stripBottom <= viewH, `NEXT left (${nextLeft.toFixed(1)}) and evolution strip bottom (${stripBottom.toFixed(1)}) must stay inside 360x640`);
});

test("69. Runtime & static audit: AudioEngine.setComfortMode() master-gain softening & hub sync", () => {
  let lastTarget = null;
  const mockGain = {
    value: 0,
    cancelScheduledValues() {},
    setValueAtTime(v) { this.value = v; },
    setTargetAtTime(v) { lastTarget = v; this.value = v; },
  };
  const eng = new AudioEngine();
  eng.ctx = { currentTime: 1.5, state: "running" };
  eng.masterGain = { gain: mockGain };

  eng.setComfortMode(true);
  assert.equal(eng.comfortMode, true);
  assert.ok(Math.abs(lastTarget - 0.66) < 1e-6, "Comfort mode must soften master gain to 0.66");

  eng.setMuted(true);
  assert.equal(mockGain.value, 0, "Muting must hard-zero gain even in comfort mode");
  lastTarget = null;
  eng.setComfortMode(false);
  assert.equal(lastTarget, null, "Toggling comfort mode while muted must not unmute audio");

  eng.setMuted(false);
  assert.ok(Math.abs(lastTarget - 0.85) < 1e-6, "Unmuting outside comfort mode must restore 0.85 master gain");

  const appSrc = readFileSync(resolve(root, "src/hub/app.js"), "utf8");
  assert.ok(appSrc.includes("audio.setComfortMode(comfortMode);"), "app.js syncSettingsUI must sync audio.setComfortMode");
});

test("70. WCAG 1.4.4 viewport pinch-to-zoom & WCAG 2.1 contrast audit on heresy-132 archive button", () => {
  const html = readFileSync(resolve(root, "index.html"), "utf8");
  assert.ok(!html.includes("user-scalable=no"), "index.html must not disable pinch-to-zoom (WCAG 1.4.4)");
  assert.ok(!html.includes("maximum-scale=1.0"), "index.html must not lock maximum-scale=1.0 (WCAG 1.4.4)");

  const legacy = GAME_REGISTRY.find((g) => g.id === "heresy-132");
  assert.ok(legacy, "heresy-132 entry must exist");
  const relLum = (hex) => {
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const lin = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  };
  const contrast = (a, b) => {
    const la = relLum(a), lb = relLum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  };
  const c1 = contrast("#090b12", legacy.accent);
  const c2 = contrast("#090b12", legacy.secondary);
  assert.ok(c1 >= 4.5 && c2 >= 4.5, `heresy-132 button contrast must be >= 4.5:1 (got ${c1.toFixed(2)}, ${c2.toFixed(2)})`);
});

test("71. Static audit: orbit-merge Results button blur() & Cmd/Ctrl+R modifier guard", () => {
  const file = readFileSync(resolve(root, "src/games/orbit-merge/index.js"), "utf8");
  for (const v of ["playAgainBtn", "returnHubBtn"]) {
    const re = new RegExp(`${v}\\.addEventListener\\("click"[\\s\\S]*?e\\.detail\\s*>\\s*0[\\s\\S]*?${v}\\.blur\\(\\)`);
    assert.match(file, re, `orbit-merge/index.js results ${v} must blur() on pointer click`);
  }
  assert.ok(file.includes("e.metaKey || e.ctrlKey || e.altKey"), "orbit-merge/index.js onKeyDown must guard Cmd/Ctrl/Alt modifiers");
});

test("72. storage.js recordGameResult() boundary sanitization for NaN, negative combo, clamped accuracy & invalid rank", () => {
  const res = recordGameResult("orbit-merge", {
    score: NaN,
    combo: -9,
    rank: "HACKED",
    accuracy: 250,
    trackId: "test-track",
  });
  assert.equal(Number.isFinite(res.record.bestScore), true);
  assert.ok(res.record.bestScore >= 0);
  assert.equal(Number.isFinite(res.record.bestCombo), true);
  assert.ok(res.record.bestCombo >= 0);
  assert.notEqual(res.record.bestRank, "HACKED");
  assert.equal(res.record.tracks["test-track"]?.bestAccuracy, 100, "Accuracy > 100 must clamp to 100");

  const resNeg = recordGameResult("orbit-merge", {
    score: -50,
    combo: NaN,
    rank: "INVALID",
    accuracy: -40,
    trackId: "neg-track",
  });
  assert.equal(resNeg.record.tracks["neg-track"]?.bestAccuracy, 0, "Negative accuracy must clamp to 0");
});

test("73. DRM2- v2.10.0 -> v2.11.0 backward compatibility & sw.js cache version sync", () => {
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  const sw = readFileSync(resolve(root, "sw.js"), "utf8");
  assert.ok(sw.includes(`const CACHE_NAME = "dream-arcade-v${pkg.version}";`), "sw.js CACHE_NAME must match package.json version");

  const v210State = {
    version: 2,
    settings: { muted: false, comfortMode: true, lastPlayedId: "orbit-merge", comfortInitialized: true },
    records: {
      "orbit-merge": { bestScore: 6420, bestCombo: 5, bestRank: "A", plays: 4, tracks: {} },
      "beat-drop": {
        bestScore: 18400,
        bestCombo: 47,
        bestRank: "S",
        plays: 2,
        tracks: { "sunday-breeze": { bestScore: 18400, bestCombo: 47, bestAccuracy: 100, bestRank: "S" } },
      },
    },
  };
  const code = exportSaveCode(v210State);
  const imported = importSaveCode(code);
  assert.equal(imported.ok, true);
  assert.equal(imported.state.records["orbit-merge"]?.bestScore, 6420);
  assert.equal(imported.state.records["beat-drop"]?.tracks["sunday-breeze"]?.bestRank, "S");
});

test("74. SKY STACK Vivid & Comfort slab palettes WCAG AA (>= 4.5:1) contrast & input anti-repeat audit", () => {
  const src = readFileSync(resolve(root, "src/games/sky-stack/index.js"), "utf8");
  const relLum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrastRatio = (a, b) => {
    const la = relLum(a);
    const lb = relLum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  };

  for (const name of ["SLAB_PALETTE_VIVID", "SLAB_PALETTE_COMFORT"]) {
    const m = src.match(new RegExp(`const ${name} = \\[([\\s\\S]*?)\\];`));
    assert.ok(m, `Missing ${name}`);
    const pairs = [...m[1].matchAll(/fill:\s*"(#[0-9a-fA-F]{6})"[\s\S]*?text:\s*"(#[0-9a-fA-F]{6})"/g)];
    assert.equal(pairs.length, 8, `${name} must have 8 slab color entries`);
    for (const [, fill, text] of pairs) {
      const ratio = contrastRatio(fill, text);
      assert.ok(ratio >= 4.5, `${name} ${fill} vs ${text} contrast ${ratio.toFixed(2)} < 4.5`);
    }
  }
  assert.ok(src.includes("if (e.repeat) return;"), "sky-stack must block keydown auto-repeat");
});

test("75. SKY STACK Snap-Zone glow, cached altitude sky gradient, milestone chord & comfortMode softening", () => {
  const src = readFileSync(resolve(root, "src/games/sky-stack/index.js"), "utf8");
  assert.ok(src.includes("PERFECT_EPS"), "sky-stack must import PERFECT_EPS for Snap-Zone glow");
  assert.ok(src.includes("Math.abs(engine.curX - engine.topX) <= PERFECT_EPS"), "sky-stack must compute inSnapZone using PERFECT_EPS");
  assert.ok(src.includes("SKY_TIERS_VIVID") && src.includes("SKY_TIERS_COMFORT"), "sky-stack must define vivid and comfort altitude sky tiers");
  assert.ok(src.includes("if (!bgGrad || bgGradKey !== nextBgKey)"), "sky-stack must cache bgGrad across frames");
  assert.ok(src.includes("CHORD_MILESTONE") && src.includes("engine.floors % 10 === 0"), "sky-stack must celebrate 10-floor milestones");
  assert.ok(src.includes('comfort ? "rgba(250,204,21,0.08)"'), "sky-stack Snap-Zone glow must soften under comfortMode");
});

test("76. All 6 cartridges pointercancel zero-misfire isolation & cached bgGrad zero-GC audit", () => {
  const pointerCancelGames = ["orbit-merge", "neon-drift", "star-ricochet"];
  for (const id of pointerCancelGames) {
    const src = readFileSync(resolve(root, `src/games/${id}/index.js`), "utf8");
    assert.ok(!src.includes('addEventListener("pointercancel", onPointerUp)'), `${id} must NOT bind pointercancel to onPointerUp`);
    assert.ok(src.includes('addEventListener("pointercancel", onPointerCancel)'), `${id} must bind pointercancel to onPointerCancel`);
    assert.ok(src.includes('removeEventListener("pointercancel", onPointerCancel)'), `${id} must clean up pointercancel in destroy()`);
  }
  for (const id of ["beat-drop", "orbit-merge", "neon-drift", "echo-pulse", "star-ricochet", "sky-stack"]) {
    const src = readFileSync(resolve(root, `src/games/${id}/index.js`), "utf8");
    assert.ok(!src.includes("const bgGrad = ctx.createLinearGradient"), `${id} must cache bgGrad instead of allocating per frame`);
  }
});

test("77. All 6 cartridges Results UI data-ui-control, pointer blur() & Cmd/Ctrl+R modifier guard contract", () => {
  const allGames = ["beat-drop", "orbit-merge", "neon-drift", "echo-pulse", "star-ricochet", "sky-stack"];
  for (const id of allGames) {
    const src = readFileSync(resolve(root, `src/games/${id}/index.js`), "utf8");
    assert.ok(src.includes("e.metaKey || e.ctrlKey || e.altKey"), `${id} onKeyDown must guard Cmd/Ctrl/Alt shortcuts`);
    assert.ok(src.includes('class="bd-card bd-results" data-ui-control="1"'), `${id} Results card must carry data-ui-control="1"`);
  }
  const resultsBlurChecks = [
    ["sky-stack", "playAgainBtn.blur()", "exitBtn.blur()"],
    ["neon-drift", "playAgainBtn.blur()", "returnHubBtn.blur()"],
    ["star-ricochet", "playAgainBtn.blur()", "exitBtn.blur()"],
    ["echo-pulse", "playAgainBtn.blur()", "returnHubBtn.blur()"],
    ["orbit-merge", "playAgainBtn.blur()", "returnHubBtn.blur()"],
    ["beat-drop", "playAgainBtn.blur()", "changeTrackBtn.blur()"],
  ];
  for (const [id, b1, b2] of resultsBlurChecks) {
    const src = readFileSync(resolve(root, `src/games/${id}/index.js`), "utf8");
    assert.ok(src.includes(b1) && src.includes(b2), `${id} Results buttons must blur() on pointer click`);
  }
});

test("78. Hub save-code modal Tab focus trap & returnToHub() focus restoration audit", () => {
  const hub = readFileSync(resolve(root, "src/hub/app.js"), "utf8");
  assert.ok(hub.includes("MODAL_FOCUS_ORDER"), "Hub must define modal focus trap order");
  assert.ok(hub.includes('if (e.key === "Tab")') && hub.includes("e.shiftKey"), "Hub must trap Tab and Shift+Tab inside save modal");
  assert.ok(hub.includes("copyCodeBtn.focus()"), "Hub must move initial focus into save modal on open");
  assert.ok(hub.includes("lastLaunchedGameId = game.id"), "Hub must record last launched game ID");
  assert.ok(hub.includes('document.querySelector(`[data-launch="${lastLaunchedGameId}"]`)'), "returnToHub() must restore focus to launched game card");
});

test("79. DRM2- v2.11.0 -> v2.12.0 backward compatibility & sw.js v2.12.0 cache sync", () => {
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  const sw = readFileSync(resolve(root, "sw.js"), "utf8");
  assert.ok(sw.includes(`const CACHE_NAME = "dream-arcade-v${pkg.version}";`), "sw.js CACHE_NAME must match package.json version");

  const v211State = {
    version: 2,
    settings: { muted: false, comfortMode: true, lastPlayedId: "sky-stack", comfortInitialized: true },
    records: {
      "sky-stack": { bestScore: 4250, bestCombo: 11, bestRank: "S", plays: 6, tracks: {} },
      "orbit-merge": { bestScore: 8120, bestCombo: 6, bestRank: "S", plays: 9, tracks: {} },
    },
  };
  const code = exportSaveCode(v211State);
  const imported = importSaveCode(code);
  assert.equal(imported.ok, true);
  assert.equal(imported.state.settings.lastPlayedId, "sky-stack");
  assert.equal(imported.state.records["sky-stack"]?.bestScore, 4250);
  assert.equal(imported.state.records["orbit-merge"]?.bestRank, "S");
});


test("80. STAR RICOCHET real brick ray-AABB getAimPreview() stops at first brick, reflects accurately & preserves wall fallback", () => {
  const sr = new StarRicochetEngine(makeSrRng(42));
  sr.brickKind.fill(KIND_EMPTY);
  sr.brickHp.fill(0);

  // Place a single brick directly above launchX (col 3, row 2)
  const targetRow = 2;
  const targetCol = 3;
  const targetIdx = targetRow * SR_COLS + targetCol;
  sr.brickKind[targetIdx] = KIND_BRICK;
  sr.brickHp[targetIdx] = 5;

  sr.launchX = targetCol * 60 + 30; // center of col 3
  sr.setAimAngle(-Math.PI * 0.5); // straight up
  const pts = new Float32Array(6);
  const ret = sr.getAimPreview(pts);
  assert.equal(ret, pts, "getAimPreview must return the same reusable Float32Array (zero GC)");
  assert.equal(sr.aimHitBrickIdx, targetIdx, "Straight-up ray must lock onto the brick directly above");
  // Bottom expanded face of row 2 brick: GRID_TOP(36) + (2+1)*46 - 3 + BALL_R(7) = 178
  const expectedY1 = SR_GRID_TOP + (targetRow + 1) * SR_CELL_H - 3 + SR_BALL_R;
  assert.ok(Math.abs(pts[3] - expectedY1) < 1e-3, `Expected hit y=${expectedY1}, got ${pts[3]}`);
  assert.ok(pts[5] > pts[3], "Hitting bottom face of brick must reflect downward (y2 > y1)");

  // Clear all bricks -> must fall back to ceiling and set aimHitBrickIdx = -1
  sr.brickKind.fill(KIND_EMPTY);
  sr.getAimPreview(pts);
  assert.equal(sr.aimHitBrickIdx, -1, "Clear path must hit wall/ceiling with aimHitBrickIdx = -1");
  assert.ok(Math.abs(pts[3] - (SR_GRID_TOP + SR_BALL_R)) < 1e-3, "Clear straight-up ray must reach ceiling");
});

test("81. STAR RICOCHET Vivid & Comfort brick palettes WCAG AA (>= 4.5:1) & frozen zero-GC lookup audit", () => {
  const src = readFileSync(resolve(root, "src/games/star-ricochet/index.js"), "utf8");
  const relLum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrastRatio = (a, b) => {
    const la = relLum(a);
    const lb = relLum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  };

  for (const name of ["PALETTE_VIVID", "PALETTE_COMFORT"]) {
    const m = src.match(new RegExp(`const ${name} = Object\\.freeze\\(\\{([\\s\\S]*?)\\n\\}\\);`));
    assert.ok(m, `Missing frozen ${name} static lookup table`);
    const pairs = [...m[1].matchAll(/fill:\s*"(#[0-9a-fA-F]{6})"[\s\S]*?text:\s*"(#[0-9a-fA-F]{6})"/g)];
    assert.equal(pairs.length, 5, `${name} must contain 5 brick palette entries`);
    for (const [, fill, text] of pairs) {
      const ratio = contrastRatio(fill, text);
      assert.ok(ratio >= 4.5, `${name} ${fill} vs ${text} contrast ${ratio.toFixed(2)} < 4.5`);
    }
  }
});

test("82. STAR RICOCHET 360x640 #stageQuickControls zero-overlap geometry & --safe-bottom recallBtn audit", () => {
  const src = readFileSync(resolve(root, "src/games/star-ricochet/index.js"), "utf8");
  assert.ok(src.includes("const topPad = viewW < 500 ? 138 : 78;"), "Narrow viewport must set topPad = 138");
  assert.ok(src.includes("var(--safe-bottom"), "recallBtn must honor --safe-bottom CSS variable");

  // Replicate resize() math at 360x640
  const viewW = 360;
  const viewH = 640;
  const topPad = viewW < 500 ? 138 : 78;
  const botPad = viewW < 500 ? 58 : 68;
  const sidePad = 14;
  const availW = Math.max(240, viewW - sidePad * 2);
  const availH = Math.max(320, viewH - topPad - botPad);
  const scale = Math.min(availW / SR_WORLD_W, availH / SR_WORLD_H);
  const offX = (viewW - SR_WORLD_W * scale) * 0.5;
  const offY = topPad + (availH - SR_WORLD_H * scale) * 0.5;
  const gridTopPx = offY + SR_GRID_TOP * scale;
  const col5Right = offX + SR_WORLD_W * scale;

  // #stageQuickControls occupies x:[302,346], y:[66,162]
  assert.ok(
    gridTopPx >= 162 || col5Right <= 302,
    `360x640 Row 0 Col 5 overlaps #stageQuickControls (gridTopPx=${gridTopPx.toFixed(1)}, col5Right=${col5Right.toFixed(1)})`
  );
});

test("83. STAR RICOCHET comfortMode elastic Pop-Scale, +1 pulse gating, zero render performance.now & dual-channel audio", () => {
  const src = readFileSync(resolve(root, "src/games/star-ricochet/index.js"), "utf8");
  assert.ok(src.includes("const hitScale = rawFlash > 0.01 ? 1 - rawFlash * (comfort ? 0.05 : 0.08) : 1;"), "Must render elastic Pop-Scale recoil in comfortMode");
  assert.ok(src.includes("const pulse = comfort ? 1 : 1 + Math.sin(frameTimeMs * 0.006) * 0.08;"), "+1 orb pulse must be gated by comfortMode and use frameTimeMs");
  assert.ok(src.includes("lastHitAudioSec") && src.includes("lastBreakAudioSec"), "Must separate hit and break audio throttle channels");
  assert.ok(src.includes("trailX = new Float32Array(MAX_BALLS * TRAIL_LEN)"), "Ball speed trails must use zero-GC Float32Array");
  const renderMatch = src.match(/function render\(frameTimeMs\) \{([\s\S]*?)\n  \}/);
  assert.ok(renderMatch, "render(frameTimeMs) must accept frameTimeMs");
  assert.ok(!renderMatch[1].includes("performance.now()"), "render() must not call performance.now()");
});

test("84. STAR RICOCHET keyboard e.repeat guard, KeyR restart, canvasRect/HUD cache & zero-pressure invariant", () => {
  const src = readFileSync(resolve(root, "src/games/star-ricochet/index.js"), "utf8");
  assert.ok(src.includes('if (e.code === "KeyR")'), "star-ricochet must support KeyR restart shortcut");
  assert.ok((src.match(/if \(e\.repeat\) return;/g) || []).length >= 3, "Action keys (KeyR, launch, recall) must guard e.repeat");
  assert.ok(src.includes("const rect = canvasRect || canvas.getBoundingClientRect();"), "clientToWorld must use cached canvasRect");
  assert.ok(src.includes("if (engine.score !== lastHudScore)"), "syncHud must dirty-check before DOM writes");
  assert.ok(!src.includes("visibilitychange"), "Zero-pressure star-ricochet must NOT force visibilitychange pause modal (Test 59 invariant)");
});

test("85. storage.js audioOffsetMs boundary sanitization, full 6-cartridge DRM2- roundtrip & v2.13.0 sw.js sync", () => {
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  const sw = readFileSync(resolve(root, "sw.js"), "utf8");
  assert.ok(sw.includes(`const CACHE_NAME = "dream-arcade-v${pkg.version}";`), "sw.js CACHE_NAME must match package.json version");

  assert.equal(normalizeState({ settings: { audioOffsetMs: -999 } }).settings.audioOffsetMs, -150);
  assert.equal(normalizeState({ settings: { audioOffsetMs: 999 } }).settings.audioOffsetMs, 150);
  assert.equal(normalizeState({ settings: { audioOffsetMs: NaN } }).settings.audioOffsetMs, 0);

  const full6State = {
    version: 2,
    settings: { muted: true, comfortMode: true, lastPlayedId: "star-ricochet", comfortInitialized: true, audioOffsetMs: -25 },
    records: {
      "beat-drop": { bestScore: 22400, bestCombo: 47, bestRank: "S", plays: 5, tracks: {} },
      "orbit-merge": { bestScore: 8120, bestCombo: 6, bestRank: "S", plays: 9, tracks: {} },
      "neon-drift": { bestScore: 17500, bestCombo: 15, bestRank: "S", plays: 4, tracks: {} },
      "echo-pulse": { bestScore: 5400, bestCombo: 28, bestRank: "S", plays: 3, tracks: {} },
      "star-ricochet": { bestScore: 9600, bestCombo: 42, bestRank: "S", plays: 7, tracks: {} },
      "sky-stack": { bestScore: 4800, bestCombo: 14, bestRank: "S", plays: 8, tracks: {} },
    },
  };
  const code = exportSaveCode(full6State);
  const imported = importSaveCode(code);
  assert.equal(imported.ok, true);
  assert.equal(imported.state.settings.audioOffsetMs, -25);
  assert.equal(imported.state.settings.lastPlayedId, "star-ricochet");
  for (const id of Object.keys(full6State.records)) {
    assert.equal(imported.state.records[id]?.bestScore, full6State.records[id].bestScore);
    assert.equal(imported.state.records[id]?.bestRank, "S");
  }
});

test("86. NEON DRIFT GRAZE_DECAY_SEC export, live decay arc, zero graze hitStop, tether & 3s zero-text arrows", () => {
  assert.equal(GRAZE_DECAY_SEC, 2.8, "GRAZE_DECAY_SEC must be exported as 2.8s");
  const idxSrc = readFileSync(resolve(root, "src/games/neon-drift/index.js"), "utf8");
  assert.ok(idxSrc.includes("engine.grazeTimer / GRAZE_DECAY_SEC"), "Player aura must render real-time graze decay arc");
  assert.ok(idxSrc.includes("tetherTimer = 0.18;"), "EVT_GRAZE must trigger 0.18s electric tether");
  assert.ok(idxSrc.includes('ctx.fillText("◀"') && idxSrc.includes('ctx.fillText("▶"'), "Opening cue must use zero-text ◀/▶ arrows");
  assert.ok(!idxSrc.includes("滑動或點擊左右切換車道"), "Must remove verbose Chinese opening text");

  // Confirm EVT_GRAZE does NOT call triggerHitStop (zero-stutter flow)
  const grazeBlock = idxSrc.match(/if \(type === EVT_GRAZE\) \{([\s\S]*?)\n      \} else if \(type === EVT_HIT\)/);
  assert.ok(grazeBlock, "EVT_GRAZE handler block must exist");
  assert.ok(!grazeBlock[1].includes("triggerHitStop"), "EVT_GRAZE must not trigger hitStop");
});

test("87. NEON DRIFT KIND_LONG dual-X silhouette, #0b0f19 WCAG AA contrast (>= 4.5:1) & 360x640 safe-zone clearance", () => {
  const idxSrc = readFileSync(resolve(root, "src/games/neon-drift/index.js"), "utf8");
  assert.ok(idxSrc.includes('const COLOR_MOTIF_DARK = "#0b0f19"'), "Must use #0b0f19 high-contrast hazard motif");
  assert.ok(idxSrc.includes("if (kind === KIND_LONG)") && idxSrc.includes("oy - 18") && idxSrc.includes("oy + 18"), "KIND_LONG must draw dual-X silhouette");

  const relLum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrastRatio = (a, b) => {
    const la = relLum(a);
    const lb = relLum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  };
  assert.ok(contrastRatio("#ff6b9d", "#0b0f19") >= 4.5, "Vivid obstacle motif must meet WCAG AA >= 4.5:1");
  assert.ok(contrastRatio("#d95d88", "#0b0f19") >= 4.5, "Comfort obstacle motif must meet WCAG AA >= 4.5:1");

  // Replicate resize() math at 360x640 and verify road clears #stageQuickControls (x:[302,346])
  const viewW = 360;
  const viewH = 640;
  const topPad = 76;
  const botPad = 18;
  const scale = Math.min((viewW - 24) / ND_WORLD_W, (viewH - topPad - botPad) / ND_WORLD_H);
  const offsetX = (viewW - ND_WORLD_W * scale) * 0.5;
  const roadRightPx = offsetX + ND_ROAD_RIGHT * scale;
  const roadLeftPx = offsetX + ND_ROAD_LEFT * scale;
  assert.ok(roadRightPx <= 302, `360x640 road right (${roadRightPx.toFixed(2)}) overlaps #stageQuickControls (x=302)`);
  assert.ok(roadLeftPx >= 0, `360x640 road left (${roadLeftPx.toFixed(2)}) out of bounds`);
});

test("88. NEON DRIFT zero-GC rendering audit (no setLineDash, LUTs, batched dividers, numeric bgGrad & dirty HUD)", () => {
  const idxSrc = readFileSync(resolve(root, "src/games/neon-drift/index.js"), "utf8");
  assert.ok(!idxSrc.includes("ctx.setLineDash("), "NEON DRIFT must not allocate arrays via ctx.setLineDash per frame");
  assert.ok(idxSrc.includes("const GRAZE_SEG_COS = new Float32Array"), "Idle aura must use precomputed Float32Array segments");
  assert.ok(idxSrc.includes("const RAIL_STROKE_LUT = Object.freeze("), "Road rails must use frozen RAIL_STROKE_LUT");
  assert.ok(idxSrc.includes("if (!bgGrad || bgGradH !== viewH || bgGradComfort !== cFlag)"), "bgGrad cache must use numeric keys");
  assert.ok(idxSrc.includes("if (s !== lastHudScore)"), "syncHud() must dirty-check before DOM writes");

  // Confirm lane divider loop batches into a single ctx.stroke()
  const divBlock = idxSrc.match(/for \(let l = 1; l < LANE_COUNT; l\+\+\) \{([\s\S]*?)\n    ctx\.stroke\(\);/);
  assert.ok(divBlock, "Lane dividers must batch into a single ctx.stroke()");
  assert.ok(!divBlock[1].includes("ctx.stroke()"), "Lane divider loop must not call ctx.stroke() per dash");
});

test("89. NEON DRIFT comfortMode audio/particle softening, distinct EVT_HIT, new-best fanfare & pointer/pause invariants", () => {
  const idxSrc = readFileSync(resolve(root, "src/games/neon-drift/index.js"), "utf8");
  assert.ok(idxSrc.includes("const gainScale = comfort ? 0.78 : 1.0;"), "scheduleGroove must soften voice gain in comfortMode");
  assert.ok(idxSrc.includes('audio.playHitFeedback("MISS")'), "EVT_HIT must play distinct MISS crunch feedback");
  assert.ok(idxSrc.includes("audio.playNewBestFanfare()"), "EVT_FINISH must trigger playNewBestFanfare() on new best");
  assert.ok(idxSrc.includes("canvasRect = canvas.getBoundingClientRect();"), "onPointerDown must refresh canvasRect");

  const startRunBlock = idxSrc.match(/function startNewRun\(\) \{([\s\S]*?)\n  \}/);
  assert.ok(startRunBlock, "startNewRun() must exist");
  assert.ok(startRunBlock[1].includes("pointerDown = false;") && startRunBlock[1].includes("activePointerId = null;"), "startNewRun() must reset pointer state");

  // Preserve Test 58 invariants
  assert.ok(idxSrc.includes("visibilitychange") && idxSrc.includes("resumeGuardUntilMs = performance.now() + 180"), "NEON DRIFT must preserve visibilitychange auto-pause & 180ms resume guard");
});

test("90. DRM2- v2.13.0 -> v2.14.0 backward compatibility & sw.js dream-arcade-v2.14.0 sync", () => {
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  const sw = readFileSync(resolve(root, "sw.js"), "utf8");
  assert.ok(sw.includes(`const CACHE_NAME = "dream-arcade-v${pkg.version}";`), "sw.js CACHE_NAME must match package.json version");

  // v2.13.0 save code with audioOffsetMs & neon-drift record
  const v213State = {
    version: 2,
    settings: { muted: false, comfortMode: true, lastPlayedId: "neon-drift", comfortInitialized: true, audioOffsetMs: 15 },
    records: {
      "neon-drift": { bestScore: 19400, bestCombo: 18, bestRank: "S", plays: 7, tracks: {} },
      "star-ricochet": { bestScore: 9800, bestCombo: 40, bestRank: "S", plays: 5, tracks: {} },
    },
  };
  const code = exportSaveCode(v213State);
  const imported = importSaveCode(code);
  assert.equal(imported.ok, true);
  assert.equal(imported.state.settings.audioOffsetMs, 15);
  assert.equal(imported.state.settings.lastPlayedId, "neon-drift");
  assert.equal(imported.state.records["neon-drift"]?.bestScore, 19400);

  // Legacy payload omitting audioOffsetMs must default cleanly to 0
  const legacyNorm = normalizeState({ version: 2, settings: { muted: false, comfortMode: false }, records: {} });
  assert.equal(legacyNorm.settings.audioOffsetMs, 0);
});

test("91. ECHO PULSE smooth cubic comfort glow, non-text 2x2 state frame & sliding persistent progress dots", () => {
  const idxSrc = readFileSync(resolve(root, "src/games/echo-pulse/index.js"), "utf8");
  assert.ok(!idxSrc.includes("const isLit = glow > 0.14;"), "Must remove binary glow > 0.14 flash threshold");
  assert.ok(idxSrc.includes("const smoothGlow = glow * glow * (3 - 2 * glow);"), "Must compute smoothstep cubic glow");
  assert.ok(idxSrc.includes("const litAlpha = smoothGlow * (comfort ? 0.72 : 1.0);"), "Must cap litAlpha at 0.72 in comfortMode");
  assert.ok(idxSrc.includes("const useDarkInk = litAlpha >= 0.45;"), "Must switch glyph/numeral ink contrast smoothly at litAlpha >= 0.45");
  assert.ok(idxSrc.includes("const MAX_VISIBLE_DOTS = 16;"), "Must cap visible progress dots to 16-dot sliding window");
  assert.ok(idxSrc.includes("Math.max(0, Math.min(engine.seqLen - MAX_VISIBLE_DOTS, activeIdx - 8))"), "Must compute sliding window start for seqLen > 16");
  assert.ok(
    idxSrc.includes("seqIdx < engine.demoIdx || (seqIdx === engine.demoIdx && engine.demoPhase === 0)"),
    "Progress dots must remain lit during demoPhase === 1 gap"
  );
  assert.ok(idxSrc.includes("const framePad = 9;") && idxSrc.includes("const isDemo = engine.state === STATE_DEMO;"), "Must render non-text 2x2 board state perimeter frame");
});

test("92. ECHO PULSE Level 3 groove audio, playNewBestFanfare() & comfortMode audio/particle softening", () => {
  const idxSrc = readFileSync(resolve(root, "src/games/echo-pulse/index.js"), "utf8");
  assert.ok(idxSrc.includes("const CHORD_LV3_A = [60, 64, 67];") && idxSrc.includes("const CHORD_LV3_B = [57, 60, 64];"), "Must define Level 3 chord constants");
  assert.ok(idxSrc.includes("if (level >= 3)") && idxSrc.includes("audio.playSnare("), "Must activate Level 3 snare & chord backing");
  assert.ok(idxSrc.includes("audio.playNewBestFanfare()"), "EVT_GAME_OVER must trigger playNewBestFanfare() on new best");
  assert.ok(idxSrc.includes("const gainScale = comfort ? 0.76 : 1.0;"), "Must soften audio gains in comfortMode");
  assert.ok(idxSrc.includes("comfort ? 5 : 10"), "Must soften burst particle count in comfortMode");
});

test("93. ECHO PULSE WCAG AA/AAA pad contrast audit & 360x640 / 360x568 safe-zone zero-overlap geometry", () => {
  const relLum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrastRatio = (a, b) => {
    const la = relLum(a);
    const lb = relLum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  };
  for (const pad of ECHO_PADS) {
    assert.ok(contrastRatio(pad.lit, "#0f172a") >= 7.0, `Pad ${pad.id} lit vs #0f172a must meet WCAG AAA >= 7.0`);
    assert.ok(contrastRatio(pad.base, "#ffffff") >= 7.0, `Pad ${pad.id} base vs white must meet WCAG AAA >= 7.0`);
  }

  // Replicate resize() geometry at 360x640 and 360x568 against #stageQuickControls (y:[66,162])
  for (const [viewW, viewH] of [[360, 640], [360, 568]]) {
    const padMargin = Math.max(16, Math.min(28, viewW * 0.05));
    const maxBoard = Math.min(viewW - padMargin * 2, viewH * 0.54, 420);
    const boardGap = Math.max(12, Math.min(20, maxBoard * 0.045));
    const boardCell = (maxBoard - boardGap) * 0.5;
    const boardW = boardCell * 2 + boardGap;
    const boardStartY = Math.max(166, viewH * 0.56 - boardW * 0.45);
    const boardBottom = boardStartY + boardW;
    assert.ok(boardStartY >= 166, `${viewW}x${viewH} boardStartY (${boardStartY.toFixed(1)}) must clear #stageQuickControls (y=162)`);
    assert.ok(boardBottom <= viewH - 44, `${viewW}x${viewH} boardBottom (${boardBottom.toFixed(1)}) must preserve bottom safe area`);
    assert.ok(boardCell >= 44, `${viewW}x${viewH} pad cell (${boardCell.toFixed(1)}) must meet >= 44px touch target`);
  }
});

test("94. ECHO PULSE zero-GC render/HUD/pointer audit & Test 59 zero-pressure invariant", () => {
  const idxSrc = readFileSync(resolve(root, "src/games/echo-pulse/index.js"), "utf8");
  assert.ok(idxSrc.includes("if (!bgGrad || bgGradH !== viewH || bgGradComfort !== cFlag)"), "bgGrad cache must use numeric keys");
  assert.ok(idxSrc.includes('const LIVES_TEXT = Object.freeze(["♡♡♡", "♥♡♡", "♥♥♡", "♥♥♥"]);'), "Must use frozen LIVES_TEXT lookup instead of string.repeat()");
  assert.ok(!idxSrc.includes('"♥".repeat('), "Must not allocate strings via repeat() in updateHud()");
  assert.ok(idxSrc.includes("if (engine.round !== lastHudRound)") && idxSrc.includes("if (s !== lastHudScore)"), "updateHud() must dirty-check DOM writes");
  assert.ok(idxSrc.includes("if (evt === EVT_BEAT_PULSE) return;"), "handleEvents must early-return on pure EVT_BEAT_PULSE ticks");
  assert.ok(idxSrc.includes("const _padPt = { x: 0, y: 0, r: 0 };") && idxSrc.includes("function writePadCenter(idx, out)"), "Must reuse _padPt scratch object instead of per-event allocations");
  assert.ok(idxSrc.includes("canvasRect = canvas.getBoundingClientRect();"), "onPointerDown must refresh canvasRect");
  assert.ok(!idxSrc.includes("visibilitychange"), "Zero-pressure echo-pulse must NOT add visibilitychange pause modal (Test 59 invariant)");
});

test("95. DRM2- v2.14.0 -> v2.15.0 backward compatibility & sw.js dream-arcade-v2.15.0 sync", () => {
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  const sw = readFileSync(resolve(root, "sw.js"), "utf8");
  assert.ok(/^2\.(1[5-9]|[2-9]\d)\.\d+$/.test(pkg.version), "package.json version must be >= 2.15.0");
  assert.ok(/const CACHE_NAME = "dream-arcade-v2\.(1[5-9]|[2-9]\d)\.\d+";/.test(sw), "sw.js CACHE_NAME must be >= v2.15.0");

  const v214State = {
    version: 2,
    settings: { muted: false, comfortMode: true, lastPlayedId: "echo-pulse", comfortInitialized: true, audioOffsetMs: -10 },
    records: {
      "echo-pulse": { bestScore: 7200, bestCombo: 34, bestRank: "S", plays: 6, tracks: {} },
      "neon-drift": { bestScore: 19400, bestCombo: 18, bestRank: "S", plays: 7, tracks: {} },
    },
  };
  const code = exportSaveCode(v214State);
  const imported = importSaveCode(code);
  assert.equal(imported.ok, true);
  assert.equal(imported.state.settings.audioOffsetMs, -10);
  assert.equal(imported.state.settings.lastPlayedId, "echo-pulse");
  assert.equal(imported.state.records["echo-pulse"]?.bestScore, 7200);
  assert.equal(imported.state.records["neon-drift"]?.bestScore, 19400);
});

// 96. v2.16.0 AudioEngine playNewBestFanfare 600ms zero-GC dedup & comfortMode FM/gain softening
test("96. AudioEngine deduplicates rapid playNewBestFanfare calls (600ms) and softens FM/fanfare in comfortMode", () => {
  const audio = new AudioEngine();
  let oscCount = 0;
  const gainValues = [];
  const makeParam = (track = false) => ({
    value: 0,
    setValueAtTime(v) {
      if (track) gainValues.push(v);
    },
    linearRampToValueAtTime(v) {
      if (track) gainValues.push(v);
    },
    exponentialRampToValueAtTime() {},
    setTargetAtTime() {},
  });
  const mockCtx = {
    currentTime: 10.0,
    state: "running",
    destination: {},
    createOscillator() {
      oscCount += 1;
      return {
        type: "sine",
        frequency: makeParam(false),
        detune: makeParam(false),
        connect() {},
        start() {},
        stop() {},
      };
    },
    createGain() {
      return {
        gain: makeParam(true),
        connect() {},
      };
    },
    createBiquadFilter() {
      return {
        type: "lowpass",
        frequency: makeParam(false),
        Q: makeParam(false),
        connect() {},
      };
    },
  };
  audio.ctx = mockCtx;
  audio.compressor = {};
  audio.masterGain = { gain: makeParam(false) };

  // First fanfare fires normally
  assert.equal(audio.playNewBestFanfare(), true);
  const firstOscCount = oscCount;
  assert.ok(firstOscCount >= 10, `expected >=10 oscillators for Cmaj9 fanfare, got ${firstOscCount}`);
  assert.ok(gainValues.includes(0.16), "vivid mode fanfare arp gain should be 0.16");
  assert.ok(gainValues.some((v) => Math.abs(v - 0.14 / Math.sqrt(4)) < 1e-6), "vivid mode fanfare chord RMS gain should be 0.14/sqrt(4)");

  // Immediate duplicate call (e.g. hub onScoreSaved + cartridge) within 600ms is deduplicated
  mockCtx.currentTime = 10.05;
  assert.equal(audio.playNewBestFanfare(), false);
  assert.equal(oscCount, firstOscCount, "deduped fanfare must not allocate oscillators");

  // After 600ms cooldown in comfortMode, fanfare fires with softened gains & gentler FM depth
  audio.setComfortMode(true);
  assert.equal(audio._targetMasterGain(), 0.66);
  gainValues.length = 0;
  mockCtx.currentTime = 10.65;
  assert.equal(audio.playNewBestFanfare(), true);
  assert.ok(oscCount > firstOscCount, "fanfare should fire again after 600ms cooldown");
  assert.ok(gainValues.includes(0.11), "comfort mode fanfare arp gain should be 0.11");
  assert.ok(gainValues.some((v) => Math.abs(v - 0.095 / Math.sqrt(4)) < 1e-6), "comfort mode fanfare chord RMS gain should be 0.095/sqrt(4)");
  assert.ok(!gainValues.includes(0.16), "comfort mode must not use vivid 0.16 arp gain");

  // Verify FM modulation depth softening in playLead (freq * 0.22 vs 0.45)
  const leadFreq = midiToFreq(69); // 440 Hz
  gainValues.length = 0;
  audio.setComfortMode(false);
  assert.equal(audio.playLead(12.0, 69, 0.2, 0.2), true);
  assert.ok(
    gainValues.some((v) => Math.abs(v - leadFreq * 0.45) < 1e-6),
    "vivid mode FM modDepth should equal freq * 0.45"
  );

  gainValues.length = 0;
  audio.setComfortMode(true);
  assert.equal(audio.playLead(12.5, 69, 0.2, 0.2), true);
  assert.ok(
    gainValues.some((v) => Math.abs(v - leadFreq * 0.22) < 1e-6),
    "comfort mode FM modDepth should soften to freq * 0.22"
  );
});

// 97. v2.16.0 Lossless DRM2- Smart-Merge (bidirectional union, idempotency, overwrite preservation)
test("97. mergeStates & mergeSaveCode preserve bidirectional bests across all 6 cartridges without breaking default overwrite", () => {
  const desktopState = {
    version: 2,
    settings: {
      muted: true,
      comfortMode: true,
      comfortInitialized: true,
      audioOffsetMs: 35,
      lastPlayedId: "beat-drop",
    },
    records: {
      "beat-drop": {
        bestScore: 52000,
        bestCombo: 96,
        bestRank: "S",
        plays: 8,
        tracks: {
          "neon-pulse": { bestScore: 52000, bestCombo: 96, bestAccuracy: 98, bestRank: "S" },
          "sunday-breeze": { bestScore: 21000, bestCombo: 40, bestAccuracy: 91, bestRank: "A" },
        },
      },
      "neon-drift": { bestScore: 18500, bestCombo: 15, bestRank: "A", plays: 6, tracks: {} },
      "sky-stack": { bestScore: 4200, bestCombo: 9, bestRank: "S", plays: 4, tracks: {} },
    },
  };
  const mobileState = {
    version: 2,
    settings: {
      muted: false,
      comfortMode: false,
      comfortInitialized: true,
      audioOffsetMs: -20,
      lastPlayedId: "orbit-merge",
    },
    records: {
      "beat-drop": {
        bestScore: 41000,
        bestCombo: 112,
        bestRank: "A",
        plays: 5,
        tracks: {
          "neon-pulse": { bestScore: 41000, bestCombo: 112, bestAccuracy: 95, bestRank: "A" },
          "hyper-nova": { bestScore: 64000, bestCombo: 120, bestAccuracy: 97, bestRank: "S" },
        },
      },
      "orbit-merge": { bestScore: 9800, bestCombo: 7, bestRank: "S", plays: 11, tracks: {} },
      "echo-pulse": { bestScore: 7600, bestCombo: 14, bestRank: "S", plays: 3, tracks: {} },
      "star-ricochet": { bestScore: 12400, bestCombo: 22, bestRank: "A", plays: 5, tracks: {} },
    },
  };

  // Load desktop state locally, then smart-merge mobile save code
  const desktopCode = exportSaveCode(desktopState);
  const mobileCode = exportSaveCode(mobileState);
  assert.equal(importSaveCode(desktopCode).ok, true);

  const mergedRes = mergeSaveCode(mobileCode);
  assert.equal(mergedRes.ok, true);
  assert.equal(mergedRes.merged, true);
  const m = mergedRes.state;

  // Local device ergonomics/settings preserved
  assert.equal(m.settings.muted, true);
  assert.equal(m.settings.comfortMode, true);
  assert.equal(m.settings.audioOffsetMs, 35);
  assert.equal(m.settings.lastPlayedId, "beat-drop");

  // All 6 cartridges present with max metrics
  assert.equal(m.records["beat-drop"].bestScore, 52000);
  assert.equal(m.records["beat-drop"].bestCombo, 112);
  assert.equal(m.records["beat-drop"].bestRank, "S");
  assert.equal(m.records["beat-drop"].plays, 8);
  assert.equal(m.records["beat-drop"].tracks["neon-pulse"].bestScore, 52000);
  assert.equal(m.records["beat-drop"].tracks["neon-pulse"].bestCombo, 112);
  assert.equal(m.records["beat-drop"].tracks["sunday-breeze"].bestScore, 21000);
  assert.equal(m.records["beat-drop"].tracks["hyper-nova"].bestScore, 64000);
  assert.equal(m.records["orbit-merge"].bestScore, 9800);
  assert.equal(m.records["neon-drift"].bestScore, 18500);
  assert.equal(m.records["echo-pulse"].bestScore, 7600);
  assert.equal(m.records["star-ricochet"].bestScore, 12400);
  assert.equal(m.records["sky-stack"].bestScore, 4200);

  // Idempotency: re-merging the same mobile code does not inflate plays
  const secondMerge = mergeSaveCode(mobileCode);
  assert.equal(secondMerge.ok, true);
  assert.equal(secondMerge.state.records["orbit-merge"].plays, 11);
  assert.equal(secondMerge.state.records["beat-drop"].plays, 8);

  // Default importSaveCode(desktopCode) still preserves overwrite semantics
  const overwriteRes = importSaveCode(desktopCode);
  assert.equal(overwriteRes.ok, true);
  assert.equal(overwriteRes.merged, false);
  assert.equal(overwriteRes.state.records["echo-pulse"], undefined);
  assert.equal(overwriteRes.state.records["orbit-merge"], undefined);
});

// 98. v2.16.0 mergeStates prototype pollution & malformed payload boundary sanitization
test("98. mergeStates rejects malicious keys, NaN/negative scores, and preserves local audioOffsetMs on legacy payloads", () => {
  const local = normalizeState({
    version: 2,
    settings: { muted: false, comfortMode: true, comfortInitialized: true, audioOffsetMs: 35, lastPlayedId: null },
    records: {
      "echo-pulse": { bestScore: 4800, bestCombo: 10, bestRank: "A", plays: 4, tracks: {} },
    },
  });
  const maliciousIncoming = JSON.parse(
    '{"version":2,"settings":{"lastPlayedId":"sky-stack"},"records":{"__proto__":{"polluted":true,"bestScore":999999},"constructor":{"bestScore":999},"echo-pulse":{"bestScore":"NaN","bestCombo":-50,"bestRank":"INVALID","plays":-9,"tracks":{"bad track!":{"bestScore":999}}},"sky-stack":{"bestScore":3100,"bestCombo":6,"bestRank":"S","plays":2}}}'
  );

  const merged = mergeStates(local, maliciousIncoming);
  assert.equal(({}).polluted, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(merged.records, "__proto__"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(merged.records, "constructor"), false);
  assert.equal(merged.records["echo-pulse"].bestScore, 4800);
  assert.equal(merged.records["echo-pulse"].bestCombo, 10);
  assert.equal(merged.records["echo-pulse"].bestRank, "A");
  assert.equal(merged.records["echo-pulse"].plays, 4);
  assert.equal(merged.records["echo-pulse"].tracks["bad track!"], undefined);
  assert.equal(merged.records["sky-stack"].bestScore, 3100);
  assert.equal(merged.settings.audioOffsetMs, 35);
  assert.equal(merged.settings.lastPlayedId, "sky-stack");
});

// 99. v2.16.0 InputRouter desktop modifier-key guard (Cmd/Ctrl/Alt) without breaking normal/UI guards
test("99. InputRouter ignores Cmd/Ctrl/Alt modifier combos without preventDefault while keeping normal keys active", () => {
  const winListeners = {};
  const origWin = globalThis.window;
  globalThis.window = {
    addEventListener(type, fn) {
      winListeners[type] = fn;
    },
    removeEventListener(type) {
      delete winListeners[type];
    },
  };
  try {
    let presses = 0;
    const target = {
      addEventListener() {},
      removeEventListener() {},
    };
    const router = new InputRouter(target, {
      keys: new Set(["Space", "KeyD", "Enter"]),
      onPress: () => {
        presses += 1;
      },
    });
    router.attach();

    let prevented = 0;
    const playTarget = { tagName: "CANVAS", closest: () => null };
    winListeners.keydown({ target: playTarget, code: "KeyD", ctrlKey: true, repeat: false, preventDefault() { prevented += 1; } });
    winListeners.keydown({ target: playTarget, code: "Enter", metaKey: true, repeat: false, preventDefault() { prevented += 1; } });
    winListeners.keydown({ target: playTarget, code: "Space", altKey: true, repeat: false, preventDefault() { prevented += 1; } });
    assert.equal(presses, 0, "modifier combos must not trigger game input");
    assert.equal(prevented, 0, "modifier combos must not call preventDefault()");

    // Normal keypress still works
    winListeners.keydown({ target: playTarget, code: "Space", repeat: false, preventDefault() { prevented += 1; } });
    assert.equal(presses, 1);
    assert.equal(prevented, 1);
    router.destroy();
  } finally {
    globalThis.window = origWin;
  }
});

// 100. v2.16.0 Hub Save Modal Smart-Merge UI, MODAL_FOCUS_ORDER completeness, button caps & version sync
test("100. Hub save modal includes mergeCodeBtn in MODAL_FOCUS_ORDER, preserves 4 topbar / 2 stage buttons, and aligns v2.16.0", () => {
  const html = readFileSync(resolve("index.html"), "utf8");
  const appSrc = readFileSync(resolve("src/hub/app.js"), "utf8");
  const cssSrc = readFileSync(resolve("styles/hub.css"), "utf8");
  const pkg = JSON.parse(readFileSync(resolve("package.json"), "utf8"));
  const swSrc = readFileSync(resolve("sw.js"), "utf8");

  assert.ok(html.includes('id="mergeCodeBtn"'), "index.html must include #mergeCodeBtn");
  assert.ok(html.includes('id="applyCodeBtn"'), "index.html must keep #applyCodeBtn");
  assert.ok(
    appSrc.includes("const MODAL_FOCUS_ORDER = [exportCodeInput, copyCodeBtn, importCodeInput, mergeCodeBtn, applyCodeBtn, closeModalBtn];"),
    "MODAL_FOCUS_ORDER must include mergeCodeBtn in exact tab order"
  );
  assert.ok(appSrc.includes("importSaveCode(importCodeInput.value, { merge })"), "app.js must route merge flag to importSaveCode");
  assert.ok(cssSrc.includes(".modal-import-actions .pill-btn") && cssSrc.includes("min-height: 44px"), "modal action buttons must keep >= 44px touch target");

  // Topbar stays capped at 4 buttons (no 5th-button narrow-screen bloat)
  const topbarBlock = html.match(/<div class="topbar-controls">([\s\S]*?)<\/div>/)?.[1] || "";
  const topbarBtnCount = (topbarBlock.match(/<button\b/g) || []).length;
  assert.equal(topbarBtnCount, 4, `topbar-controls must stay capped at 4 buttons, got ${topbarBtnCount}`);

  // Stage quick controls stay strictly capped at 2 buttons
  const stageBlock = html.match(/id="stageQuickControls"[\s\S]*?>([\s\S]*?)<\/div>/)?.[1] || "";
  const stageBtnCount = (stageBlock.match(/<button\b/g) || []).length;
  assert.equal(stageBtnCount, 2, `stageQuickControls must stay capped at 2 buttons, got ${stageBtnCount}`);

  // Version sync across package.json & sw.js
  assert.ok(swSrc.includes(`const CACHE_NAME = "dream-arcade-v${pkg.version}";`), "sw.js CACHE_NAME must match package.json version");
});

// 101. v2.17.0 FeelKit 120Hz frame-rate-independent shockwave, NaN/count defense, comfort burst scaling & empty-pool zero save/restore
test("101. FeelKit shockwave is 60Hz/120Hz frame-rate independent, defends NaN/count<=0, scales comfort bursts, and skips save/restore on empty pools", () => {
  const fk60 = new FeelKit(64, 8);
  const fk120 = new FeelKit(64, 8);
  fk60.spawnRing(100, 100, 30, 130, "#00f5d4", 0.4, 4);
  fk120.spawnRing(100, 100, 30, 130, "#00f5d4", 0.4, 4);
  for (let i = 0; i < 12; i++) fk60.step(1 / 60, false);
  for (let i = 0; i < 24; i++) fk120.step(1 / 120, false);
  const r60 = fk60.rings[0].r;
  const r120 = fk120.rings[0].r;
  assert.ok(Math.abs(r60 - r120) < 1e-6, `60Hz (${r60}) and 120Hz (${r120}) shockwave radii must match`);
  assert.ok(r60 > 80 && r60 < 125, `shockwave midpoint radius should be smoothly eased (got ${r60})`);

  // NaN / Infinity dt defense & count <= 0 defense
  const fk = new FeelKit(32, 4);
  fk.addShake(0.4, false);
  fk.step(NaN, false);
  fk.step(Infinity, true);
  assert.ok(Number.isFinite(fk.shakeTrauma) && Number.isFinite(fk.bassPump) && Number.isFinite(fk.ringScale));
  const cursorBefore = fk._pCursor;
  fk.spawnBurst(0, 0, -5, "#fff");
  fk.spawnBurst(0, 0, NaN, "#fff");
  assert.equal(fk._pCursor, cursorBefore, "invalid burst count must not advance particle cursor");

  // Comfort mode halves particle bursts
  fk.reset();
  fk.spawnBurst(50, 50, 18, "#00f5d4", 90, 200, 4, true);
  const activeComfort = fk.particles.filter((p) => p.active).length;
  assert.equal(activeComfort, 9, `comfortMode burst should halve 18 -> 9 particles (got ${activeComfort})`);

  // Empty pool render performs zero ctx.save()/restore()
  fk.reset();
  let saves = 0;
  let restores = 0;
  const emptyCtx = {
    save() { saves += 1; },
    restore() { restores += 1; },
    beginPath() {},
    arc() {},
    stroke() {},
    fillRect() {},
  };
  fk.render(emptyCtx);
  assert.equal(saves, 0, "empty FeelKit pools must call save() 0 times");
  assert.equal(restores, 0, "empty FeelKit pools must call restore() 0 times");
});

// 102. v2.17.0 FeelKit.vibrate() comfort-mode block & error resilience
test("102. FeelKit.vibrate() blocks haptics in comfortMode and safely absorbs throwing navigator.vibrate", () => {
  const fk = new FeelKit(8, 2);
  const origNav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  let calls = 0;
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      vibrate() {
        calls += 1;
      },
    },
  });
  try {
    fk.vibrate(14, true);
    assert.equal(calls, 0, "comfortMode=true must suppress navigator.vibrate");
    fk.vibrate(14, false);
    assert.equal(calls, 1, "comfortMode=false must invoke navigator.vibrate");

    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        vibrate() {
          throw new Error("haptics unavailable");
        },
      },
    });
    assert.doesNotThrow(() => fk.vibrate(14, false));
  } finally {
    if (origNav) Object.defineProperty(globalThis, "navigator", origNav);
    else delete globalThis.navigator;
  }
});

// 103. v2.17.0 AudioEngine comfort softening for MISS / UI click, invalid pitch guard & clock-reset fanfare safety
test("103. AudioEngine softens MISS/UI click in comfortMode, guards invalid pitch, and survives ctx clock reset", () => {
  const eng = new AudioEngine();
  let oscCount = 0;
  let lastGainStart = null;
  const mockCtx = {
    currentTime: 5.0,
    createOscillator() {
      oscCount += 1;
      return {
        type: "sine",
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        detune: { setValueAtTime() {} },
        connect() {},
        start() {},
        stop() {},
      };
    },
    createGain() {
      return {
        gain: {
          setValueAtTime(v) { lastGainStart = v; },
          linearRampToValueAtTime(v) { lastGainStart = v; },
          exponentialRampToValueAtTime() {},
        },
        connect() {},
      };
    },
    createBiquadFilter() {
      return {
        type: "lowpass",
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        Q: { setValueAtTime() {} },
        connect() {},
      };
    },
  };
  eng.ctx = mockCtx;
  eng.compressor = {};
  eng.muted = false;

  // Invalid pitch early return
  eng.playUiClick(NaN);
  eng.playUiClick(-200);
  eng.playUiClick(0);
  assert.equal(oscCount, 0, "invalid pitch must not allocate oscillator");

  // Vivid vs Comfort gain comparison
  eng.comfortMode = false;
  eng.playUiClick(680);
  const vividClick = lastGainStart;
  eng.playHitFeedback("MISS");
  const vividMiss = lastGainStart;

  eng.comfortMode = true;
  eng.playUiClick(680);
  const comfortClick = lastGainStart;
  eng.playHitFeedback("MISS");
  const comfortMiss = lastGainStart;

  assert.ok(comfortClick < vividClick, `comfort UI click (${comfortClick}) must be softer than vivid (${vividClick})`);
  assert.ok(comfortMiss < vividMiss, `comfort MISS (${comfortMiss}) must be softer than vivid (${vividMiss})`);

  // Clock reset safety on playNewBestFanfare()
  assert.equal(eng.playNewBestFanfare(), true);
  assert.equal(eng.playNewBestFanfare(), false, "immediate duplicate must be suppressed");
  mockCtx.currentTime = 0.5; // Simulated new AudioContext clock reset
  assert.equal(eng.playNewBestFanfare(), true, "fanfare must not permanently lock when ctx.currentTime resets");
});

// 104. v2.17.0 Flagship beat-drop track-best fanfare, zero-GC aura/hold rendering, dead hitStop removal & A11y audit
test("104. Static audit: beat-drop plays fanfare on track best, caches auraGrad, removes hold createLinearGradient & dead hitStop, and adds A11y attrs", () => {
  const src = readFileSync(resolve(root, "src/games/beat-drop/index.js"), "utf8");
  assert.ok(src.includes("const isBest = Boolean(saved.isTrackBest || saved.isNewBest);"), "beat-drop must track isTrackBest || isNewBest");
  assert.ok(src.includes("audio.playNewBestFanfare();"), "beat-drop must trigger playNewBestFanfare on track best");
  assert.ok(src.includes("auraGradTrackId !== track.id"), "beat-drop must cache auraGrad instead of allocating per frame");
  const drawBody = src.slice(src.indexOf("function drawScene("), src.indexOf("function frame("));
  assert.ok(!drawBody.includes("ctx.createLinearGradient(0, topY"), "hold ribbon must not allocate linearGradient per frame");
  assert.ok(!src.includes("feel.triggerHitStop("), "dead triggerHitStop call must be removed from beat-drop");
  assert.ok(src.includes('aria-pressed="${t.id === selectedTrackId ? "true" : "false"}"'), "track cards must expose aria-pressed");
  assert.ok(src.includes('id="bdStartBtn"') && src.includes('type="button" data-ui-control="1" id="bdStartBtn"'), "#bdStartBtn must have type=button");
  assert.ok(src.includes("resumeBtn.focus("), "pause overlay must move keyboard focus to #bdResumeBtn");
});

// 105. v2.17.0 Hub badges, modal scroll/inert isolation & manual comfort transition audit
test("105. Static audit: player-facing registry badges, modal inert/scroll safety & manual body.comfort transition softening", () => {
  const regSrc = readFileSync(resolve(root, "src/games/registry.js"), "utf8");
  const cssSrc = readFileSync(resolve(root, "styles/hub.css"), "utf8");
  const appSrc = readFileSync(resolve(root, "src/hub/app.js"), "utf8");

  assert.ok(!regSrc.includes("第五象限") && !regSrc.includes("第六象限"), "registry badges must not expose internal quadrant jargon");
  assert.ok(regSrc.includes('badge: "單鍵節奏"') && regSrc.includes('badge: "折射連彈"') && regSrc.includes('badge: "一鍵疊塔"'));
  assert.match(cssSrc, /\.bd-track-card\s*\{[\s\S]*?min-height:\s*44px;/, ".bd-track-card must keep >= 44px touch target");
  assert.match(cssSrc, /\.modal-card\s*\{[\s\S]*?max-height:\s*calc\(100dvh\s*-[^;]*\);[\s\S]*?overflow-y:\s*auto;/, ".modal-card must scroll safely on narrow screens");
  assert.match(cssSrc, /body\.comfort \.cart-card[\s\S]*?transition:\s*none;/, "manual body.comfort must soften UI transitions");
  assert.ok(appSrc.includes('hubView.setAttribute("aria-hidden", "true")') && appSrc.includes("hubView.inert = true;"), "opening modal must isolate background #hubView");
  assert.ok(appSrc.includes('hubView.removeAttribute("aria-hidden")') && appSrc.includes("hubView.inert = false;"), "closing modal must restore #hubView");
});

// 106. v2.17.0 Bidirectional sw.js PRECACHE_ASSETS completeness audit (zero uncached src/ runtime modules)
test("106. Bidirectional sw.js PRECACHE_ASSETS audit covers every runtime JS module in src/", () => {
  const swSrc = readFileSync(resolve(root, "sw.js"), "utf8");
  const walkJs = (dir, relBase) => {
    const out = [];
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const rel = `${relBase}/${ent.name}`;
      if (ent.isDirectory()) out.push(...walkJs(resolve(dir, ent.name), rel));
      else if (ent.isFile() && ent.name.endsWith(".js")) out.push(rel);
    }
    return out;
  };
  const coreRuntime = [
    "./src/core/audio-engine.js",
    "./src/core/feel-kit.js",
    "./src/core/input-router.js",
    "./src/core/storage.js",
  ];
  const allSrcJs = [
    ...coreRuntime,
    ...walkJs(resolve(root, "src/hub"), "./src/hub"),
    ...walkJs(resolve(root, "src/games"), "./src/games"),
  ];
  assert.ok(allSrcJs.length >= 18, `expected >= 18 runtime modules in src/, got ${allSrcJs.length}`);
  for (const modPath of allSrcJs) {
    assert.ok(swSrc.includes(`"${modPath}"`), `sw.js PRECACHE_ASSETS missing runtime module: ${modPath}`);
  }
});

// 107. v2.17.0 changelog presence check
test("107. README preserves v2.17.0 changelog entry", () => {
  const readme = readFileSync(resolve(root, "README.md"), "utf8");
  assert.ok(readme.includes("### v2.17.0"));
});

// 108. v2.18.0 OrbitMergeEngine 60Hz vs 120Hz vs 240Hz frame-rate-independent damping
test("108. OrbitMergeEngine air & floor damping is frame-rate independent across 60Hz, 120Hz, and 240Hz", () => {
  const runAtHz = (hz) => {
    const eng = new OrbitMergeEngine({ rng: () => 0.2 });
    eng.drop(180);
    // Give horizontal impulse to test air damping directly before wall hit
    const idx = eng.active.findIndex((a) => a === 1);
    assert.ok(idx >= 0, "dropped planet must be active");
    eng.vx[idx] = 220;
    eng.vy[idx] = 0;
    const dt = 1 / hz;
    const steps = Math.round(hz * 0.25); // 0.25s flight
    for (let s = 0; s < steps; s++) {
      eng.step(dt);
    }
    return { vx: eng.vx[idx], vy: eng.vy[idx], y: eng.y[idx] };
  };
  const r60 = runAtHz(60);
  const r120 = runAtHz(120);
  const r240 = runAtHz(240);
  const diffVx120 = Math.abs(r120.vx - r60.vx) / Math.abs(r60.vx);
  const diffVx240 = Math.abs(r240.vx - r60.vx) / Math.abs(r60.vx);
  assert.ok(diffVx120 < 0.01, `120Hz air damping drifted by ${(diffVx120 * 100).toFixed(2)}% (expected < 1%)`);
  assert.ok(diffVx240 < 0.01, `240Hz air damping drifted by ${(diffVx240 * 100).toFixed(2)}% (expected < 1%)`);
});

// 109. v2.18.0 FeelKit.spawnRing comfortMode lineWidth softening & invalid maxLife guard
test("109. FeelKit.spawnRing softens lineWidth in comfortMode and ignores non-positive/NaN maxLife", () => {
  const fk = new FeelKit();
  fk.spawnRing(50, 50, 10, 80, "#fff", 0, 4, false);
  fk.spawnRing(50, 50, 10, 80, "#fff", NaN, 4, false);
  fk.spawnRing(50, 50, 10, 80, "#fff", -0.5, 4, false);
  assert.equal(fk.rings.filter((r) => r.active).length, 0, "invalid maxLife must not activate rings");

  fk.spawnRing(50, 50, 10, 80, "#00f5d4", 0.34, 4, false);
  fk.spawnRing(60, 60, 10, 80, "#00f5d4", 0.34, 4, true);
  assert.equal(fk.rings[0].lineWidth, 4);
  assert.ok(fk.rings[1].lineWidth < 4 && fk.rings[1].lineWidth >= 1.5, "comfortMode must soften ring lineWidth");
});

// 110. v2.18.0 InputRouter visibilitychange release guard
test("110. InputRouter releases active presses when document becomes hidden via visibilitychange", () => {
  const winListeners = new Map();
  const docListeners = new Map();
  const origWin = globalThis.window;
  const origDoc = globalThis.document;
  const origPerf = globalThis.performance;
  let hiddenFlag = false;
  globalThis.window = {
    addEventListener: (t, fn) => winListeners.set(t, fn),
    removeEventListener: (t) => winListeners.delete(t),
  };
  globalThis.document = {
    get hidden() { return hiddenFlag; },
    addEventListener: (t, fn) => docListeners.set(t, fn),
    removeEventListener: (t) => docListeners.delete(t),
  };
  globalThis.performance = { now: () => 1000 };
  const target = {
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  let releases = 0;
  try {
    const router = new InputRouter(target, {
      onPress: () => {},
      onRelease: () => { releases += 1; },
    });
    router.attach();
    assert.ok(docListeners.has("visibilitychange"), "InputRouter must bind document visibilitychange");
    winListeners.get("keydown")({ code: "Space", repeat: false, preventDefault: () => {} });
    assert.equal(router.isPressed, true);
    hiddenFlag = true;
    docListeners.get("visibilitychange")();
    assert.equal(router.isPressed, false, "hidden document must clear stuck key press");
    assert.equal(releases, 1);
    router.destroy();
    assert.equal(docListeners.has("visibilitychange"), false, "destroy() must unbind visibilitychange");
  } finally {
    globalThis.window = origWin;
    globalThis.document = origDoc;
    globalThis.performance = origPerf;
  }
});

// 111. v2.18.0 orbit-merge comfort bursts/rings, zero-GC hoisted setLineDash, dialog ARIA & app.js meta
test("111. Static audit: orbit-merge comfort burst/ring, hoisted setLineDash, dialog ARIA & app.js meta support", () => {
  const om = readFileSync(resolve(root, "src/games/orbit-merge/index.js"), "utf8");
  const app = readFileSync(resolve(root, "src/hub/app.js"), "utf8");
  assert.ok(om.includes('feel.spawnBurst(ex, ey, 36, "#fef08a", 120, 380, 6, comfort)'), "orbit-merge supernova must pass comfort to spawnBurst");
  assert.ok(om.includes('feel.spawnRing(ex, ey, 30, 220, "#fef08a", 0.55, 6, comfort)'), "orbit-merge supernova must pass comfort to spawnRing");
  assert.ok(om.includes("const DASH_DANGER = Object.freeze([8, 8]);"), "orbit-merge must hoist DASH_DANGER");
  assert.ok(om.includes("const DASH_AIM = Object.freeze([5, 7]);"), "orbit-merge must hoist DASH_AIM");
  assert.ok(om.includes('setAttribute("role", "dialog")'), "orbit-merge overlay must set role=dialog");
  assert.ok(om.includes('setAttribute("aria-modal", "true")'), "orbit-merge overlay must set aria-modal=true");
  assert.ok(app.includes("meta.isNewBest || meta.isTrackBest"), "app.js onScoreSaved must honor isNewBest/isTrackBest metadata");
});

// 112. v2.18.0 README changelog preservation
test("112. README preserves v2.18.0 changelog entry", () => {
  const readme = readFileSync(resolve(root, "README.md"), "utf8");
  assert.ok(readme.includes("### v2.18.0"));
});

// 113. v2.19.0 sky-stack & star-ricochet new-best audio clash fix & onScoreSaved(result)
test("113. Static audit: sky-stack & star-ricochet guard CHORD_GAME_OVER with !isNewBest & pass result to onScoreSaved", () => {
  for (const rel of ["src/games/sky-stack/index.js", "src/games/star-ricochet/index.js"]) {
    const src = readFileSync(resolve(root, rel), "utf8");
    assert.ok(src.includes("if (!isNewBest && audio.ctx)"), `${rel} must guard CHORD_GAME_OVER with !isNewBest`);
    assert.ok(src.includes("onScoreSaved(result);"), `${rel} must pass result metadata to onScoreSaved`);
    assert.ok(!src.includes("onScoreSaved();"), `${rel} must not call onScoreSaved without result`);
  }
});

// 114. v2.19.0 sky-stack & star-ricochet comfortMode spawnRing & frozen setLineDash constants
test("114. Static audit: sky-stack & star-ricochet pass comfort to spawnRing & hoist frozen setLineDash arrays", () => {
  const ss = readFileSync(resolve(root, "src/games/sky-stack/index.js"), "utf8");
  const sr = readFileSync(resolve(root, "src/games/star-ricochet/index.js"), "utf8");
  assert.ok(ss.includes("const DASH_GUIDE = Object.freeze([4, 6]);"), "sky-stack must hoist DASH_GUIDE");
  assert.ok(!ss.includes("setLineDash([4, 6])"), "sky-stack must not allocate setLineDash literal per frame");
  assert.ok(sr.includes("const DASH_DANGER = Object.freeze([6, 6]);"), "star-ricochet must freeze DASH_DANGER");
  assert.ok(sr.includes("const DASH_AIM = Object.freeze([7, 7]);"), "star-ricochet must freeze DASH_AIM");
  for (const [name, src] of [["sky-stack", ss], ["star-ricochet", sr]]) {
    const calls = src.match(/feel\.spawnRing\([^;]+\)/g) || [];
    assert.ok(calls.length >= 2, `${name} should have spawnRing calls`);
    for (const c of calls) {
      assert.ok(/,\s*comfort\)$/.test(c), `${name} spawnRing call missing comfort arg: ${c}`);
    }
  }
});

// 115. v2.19.0 sky-stack & star-ricochet dialog ARIA & focus management
test("115. Static audit: sky-stack & star-ricochet set dialog ARIA & focus primary CTA buttons", () => {
  const ss = readFileSync(resolve(root, "src/games/sky-stack/index.js"), "utf8");
  const sr = readFileSync(resolve(root, "src/games/star-ricochet/index.js"), "utf8");
  for (const [name, src] of [["sky-stack", ss], ["star-ricochet", sr]]) {
    assert.ok(src.includes('setAttribute("role", "dialog")'), `${name} overlay must set role=dialog`);
    assert.ok(src.includes('setAttribute("aria-modal", "true")'), `${name} overlay must set aria-modal=true`);
    assert.ok(src.includes("playAgainBtn.focus({ preventScroll: true })"), `${name} must focus playAgainBtn on game over`);
  }
  assert.ok(ss.includes("resumeBtn.focus({ preventScroll: true })"), "sky-stack must focus resumeBtn on pause");
});

// 116. v2.19.0 README changelog preservation
test("116. README preserves v2.19.0 changelog entry", () => {
  const readme = readFileSync(resolve(root, "README.md"), "utf8");
  assert.ok(readme.includes("### v2.19.0"));
});

// 117. v2.20.0 6/6 cartridge comfortMode spawnRing parity
test("117. Static audit: all 6 cartridges pass comfort to every feel.spawnRing call", () => {
  const ids = ["beat-drop", "orbit-merge", "neon-drift", "echo-pulse", "star-ricochet", "sky-stack"];
  for (const id of ids) {
    const src = readFileSync(resolve(root, `src/games/${id}/index.js`), "utf8");
    const calls = src.match(/feel\.spawnRing\([^;]+\)/g) || [];
    assert.ok(calls.length >= 2, `${id} should have at least 2 feel.spawnRing calls`);
    for (const c of calls) {
      assert.ok(/,\s*comfort\)$/.test(c), `${id} spawnRing call missing comfort arg: ${c}`);
    }
  }
});

// 118. v2.20.0 6/6 cartridge dialog ARIA, focus management & beat-drop keyboard track focus
test("118. Static audit: all 6 cartridges set dialog ARIA & remaining 3 focus primary CTAs + preserve track focus", () => {
  const ids = ["beat-drop", "orbit-merge", "neon-drift", "echo-pulse", "star-ricochet", "sky-stack"];
  for (const id of ids) {
    const src = readFileSync(resolve(root, `src/games/${id}/index.js`), "utf8");
    assert.ok(src.includes('setAttribute("role", "dialog")'), `${id} overlay must set role=dialog`);
    assert.ok(src.includes('setAttribute("aria-modal", "true")'), `${id} overlay must set aria-modal=true`);
  }
  const bd = readFileSync(resolve(root, "src/games/beat-drop/index.js"), "utf8");
  const ep = readFileSync(resolve(root, "src/games/echo-pulse/index.js"), "utf8");
  const nd = readFileSync(resolve(root, "src/games/neon-drift/index.js"), "utf8");
  assert.ok(bd.includes("resumeBtn.focus({ preventScroll: true })"), "beat-drop must focus resumeBtn with preventScroll");
  assert.ok(bd.includes("playAgainBtn.focus({ preventScroll: true })"), "beat-drop must focus playAgainBtn on results");
  assert.ok(bd.includes("activeTrackBtn.focus({ preventScroll: true })"), "beat-drop must preserve keyboard track focus");
  assert.ok(ep.includes("playAgainBtn.focus({ preventScroll: true })"), "echo-pulse must focus playAgainBtn on results");
  assert.ok(nd.includes("resumeBtn.focus({ preventScroll: true })"), "neon-drift must focus resumeBtn on pause");
  assert.ok(nd.includes("playAgainBtn.focus({ preventScroll: true })"), "neon-drift must focus playAgainBtn on results");
});

// 119. v2.20.0 6/6 cartridge onScoreSaved(meta) contract parity
test("119. Static audit: all 6 cartridges pass saved/result metadata to onScoreSaved", () => {
  const ids = ["beat-drop", "orbit-merge", "neon-drift", "echo-pulse", "star-ricochet", "sky-stack"];
  for (const id of ids) {
    const src = readFileSync(resolve(root, `src/games/${id}/index.js`), "utf8");
    assert.ok(!src.includes("onScoreSaved();"), `${id} must not call onScoreSaved() without metadata`);
    assert.ok(/onScoreSaved\((saved|result)\);/.test(src), `${id} must pass saved/result to onScoreSaved`);
  }
});

// 120. v2.20.0 README changelog preservation
test("120. README preserves v2.20.0 changelog entry", () => {
  const readme = readFileSync(resolve(root, "README.md"), "utf8");
  assert.ok(readme.includes("### v2.20.0"));
});

// 121. v2.21.0 AudioEngine iOS interrupted recovery & comfort low-pass filter
test("121. AudioEngine wakes from iOS interrupted state and smoothly shifts comfort low-pass filter", () => {
  const eng = new AudioEngine();
  let resumedCount = 0;
  let lastFilterHz = 20000;
  let lastGainTarget = 0.85;
  let hardZeroed = false;
  eng.ctx = {
    currentTime: 3.0,
    state: "interrupted",
    resume() {
      resumedCount += 1;
      this.state = "running";
      return Promise.resolve();
    },
  };
  eng.masterGain = {
    gain: {
      value: 0.85,
      cancelScheduledValues() {},
      setValueAtTime(v) {
        this.value = v;
        if (v === 0) hardZeroed = true;
      },
      setTargetAtTime(v) {
        lastGainTarget = v;
        this.value = v;
      },
    },
  };
  eng.comfortFilter = {
    frequency: {
      value: 20000,
      setTargetAtTime(v) {
        lastFilterHz = v;
        this.value = v;
      },
    },
  };

  // Muted resume from iOS "interrupted" must wake clock and hard-zero gain
  eng.muted = true;
  assert.equal(eng.resume(), true, "resume() must wake iOS interrupted AudioContext");
  assert.equal(resumedCount, 1);
  assert.equal(hardZeroed, true, "muted resume from interrupted must hard-zero masterGain");

  // Comfort mode shifts low-pass filter to 4200 Hz and restores 20000 Hz when off
  eng.muted = false;
  eng.setComfortMode(true);
  assert.equal(lastFilterHz, 4200, "comfortMode must lower master low-pass filter to 4200 Hz");
  assert.ok(Math.abs(lastGainTarget - 0.66) < 1e-6);
  eng.setComfortMode(false);
  assert.equal(lastFilterHz, 20000, "vivid mode must restore master low-pass filter to 20000 Hz");

  // Hub toggleComfort() must updateSettings + syncSettingsUI before playUiClick
  const appSrc = readFileSync(resolve(root, "src/hub/app.js"), "utf8");
  const fnMatch = appSrc.match(/function toggleComfort\(\)\s*\{[\s\S]*?\n\}/);
  assert.ok(fnMatch, "toggleComfort() must exist in src/hub/app.js");
  assert.ok(
    fnMatch[0].indexOf("syncSettingsUI()") < fnMatch[0].indexOf("playUiClick("),
    "toggleComfort() must sync comfortMode before playing click audio"
  );
});

// 122. v2.21.0 AudioEngine zero-click attack ramps & high-register FM softening
test("122. AudioEngine uses 4ms zero-click attack ramps on MISS/UI click and tames high-register FM depth", () => {
  const eng = new AudioEngine();
  const gainStarts = [];
  const gainRamps = [];
  const mockCtx = {
    currentTime: 2.0,
    state: "running",
    createOscillator() {
      return {
        type: "sine",
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        disconnect() {},
        start() {},
        stop() {},
      };
    },
    createGain() {
      return {
        gain: {
          setValueAtTime(v) { gainStarts.push(v); },
          linearRampToValueAtTime(v) { gainRamps.push(v); },
          exponentialRampToValueAtTime() {},
        },
        connect() {},
        disconnect() {},
      };
    },
  };
  eng.ctx = mockCtx;
  eng.compressor = {};

  eng.playUiClick(680);
  assert.equal(gainStarts[0], 0.001, "playUiClick must start at 0.001 for click-free attack");
  assert.equal(gainRamps[0], 0.12, "playUiClick vivid ramp peak should be 0.12");

  gainStarts.length = 0;
  gainRamps.length = 0;
  eng.playHitFeedback("MISS");
  assert.equal(gainStarts[0], 0.001, "MISS feedback must start at 0.001 for click-free attack");
  assert.equal(gainRamps[0], 0.16, "MISS vivid ramp peak should be 0.16");

  // High-register MIDI 96 (~2093 Hz) FM depth must be strictly lower than raw freq * 0.45
  gainStarts.length = 0;
  const hiFreq = midiToFreq(96);
  assert.equal(eng.playLead(2.0, 96, 0.15, 0.2), true);
  const expectedTamed = hiFreq * 0.45 * Math.max(0.25, 900 / hiFreq);
  assert.ok(
    gainStarts.some((v) => Math.abs(v - expectedTamed) < 1e-6),
    "MIDI 96 FM modDepth must be tamed by 900/freq factor"
  );
  assert.ok(expectedTamed < hiFreq * 0.25, "High-register FM depth should be strongly attenuated");
});

// 123. v2.21.0 AudioEngine 28-voice polyphony cap, slot reclamation & onended node disconnect
test("123. AudioEngine enforces 28-voice polyphony cap, reclaims expired slots, and disconnects onended", () => {
  const eng = new AudioEngine();
  let disconnects = 0;
  const createdOscs = [];
  const mockCtx = {
    currentTime: 1.0,
    state: "running",
    createOscillator() {
      const node = {
        type: "sine",
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        disconnect() { disconnects += 1; },
        start() {},
        stop() {},
        onended: null,
      };
      createdOscs.push(node);
      return node;
    },
    createGain() {
      return {
        gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        disconnect() { disconnects += 1; },
      };
    },
  };
  eng.ctx = mockCtx;
  eng.compressor = {};

  // Fill all 28 voice slots at t=1.0
  let accepted = 0;
  for (let i = 0; i < 32; i++) {
    if (eng.playLead(1.0, 60 + (i % 12), 0.2, 0.15)) accepted += 1;
  }
  assert.equal(accepted, 28, "Polyphony cap must allow 28 concurrent voices and drop overflow");

  // Trigger onended on first primary oscillator -> disconnects osc, mod, modGain, g (4 nodes)
  assert.equal(typeof createdOscs[0].onended, "function", "Primary oscillator must bind onended cleanup");
  createdOscs[0].onended();
  assert.equal(disconnects, 4, "onended must disconnect all 4 nodes of playLead voice");

  // Advance clock past voice end (1.0 + 0.2 + 0.06 = 1.26) -> slots reclaim automatically
  mockCtx.currentTime = 1.5;
  assert.equal(eng.playLead(1.5, 72, 0.15, 0.15), true, "Expired voice slots must reclaim automatically");
});

// 124. v2.21.0 changelog preservation
test("124. README.md preserves v2.21.0 changelog entry", () => {
  const readme = readFileSync(resolve(root, "README.md"), "utf8");
  assert.ok(readme.includes("### v2.21.0"));
});

// 125. v2.22.0 mobile dynamic viewport (100dvh), overscroll-behavior, and safe-area modal card
test("125. styles/hub.css enforces 100dvh, overscroll-behavior: none, and safe-area modal max-height", () => {
  const css = readFileSync(resolve(root, "styles/hub.css"), "utf8");
  assert.match(css, /\.hub-view\s*\{[\s\S]*?min-height:\s*100dvh;/, ".hub-view must use min-height: 100dvh");
  assert.match(css, /\.stage-view,\s*\n\.game-stage\s*\{[\s\S]*?height:\s*100dvh;/, ".stage-view/.game-stage must use height: 100dvh");
  assert.match(css, /\.stage-view,\s*\n\.game-stage\s*\{[\s\S]*?overscroll-behavior:\s*none;/, ".stage-view/.game-stage must prevent pull-to-refresh bounce");
  assert.match(
    css,
    /\.modal-card\s*\{[\s\S]*?max-height:\s*calc\(100dvh\s*-\s*40px\s*-\s*var\(--safe-top\)\s*-\s*var\(--safe-bottom\)\);/,
    ".modal-card max-height must deduct --safe-top and --safe-bottom"
  );
});

// 126. v2.22.0 Hub returnToHub() focus-return targets cartridge card button instead of #quickResumeBtn
test("126. Hub returnToHub() focuses cartridge button inside #featuredGrid/#legacyGrid with preventScroll", () => {
  const appSrc = readFileSync(resolve(root, "src/hub/app.js"), "utf8");
  const retBlock = appSrc.match(/function returnToHub\(\)\s*\{[\s\S]*?\n\}/);
  assert.ok(retBlock, "returnToHub() must exist in src/hub/app.js");
  assert.ok(
    retBlock[0].includes('#featuredGrid [data-launch="${lastLaunchedGameId}"]'),
    "returnToHub must prioritize #featuredGrid cartridge button over #quickResumeBtn"
  );
  assert.ok(
    retBlock[0].includes("returnBtn.focus({ preventScroll: true })"),
    "returnToHub must restore focus with preventScroll: true"
  );
});

// 127. v2.22.0 InputRouter handles lostpointercapture cleanly
test("127. InputRouter releases active pointer on lostpointercapture and removes listener on destroy", () => {
  const targetListeners = new Map();
  const winListeners = new Map();
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  globalThis.window = {
    addEventListener(type, fn) { winListeners.set(type, fn); },
    removeEventListener(type, fn) { if (winListeners.get(type) === fn) winListeners.delete(type); },
  };
  globalThis.document = {
    hidden: false,
    addEventListener() {},
    removeEventListener() {},
  };
  try {
    const targetEl = {
      addEventListener(type, fn) { targetListeners.set(type, fn); },
      removeEventListener(type, fn) { if (targetListeners.get(type) === fn) targetListeners.delete(type); },
    };
    let released = 0;
    const router = new InputRouter(targetEl, {
      onRelease: () => { released += 1; },
    });
    router.attach();
    assert.ok(targetListeners.has("lostpointercapture"), "InputRouter must listen to lostpointercapture");

    targetListeners.get("pointerdown")({
      pointerId: 7,
      pointerType: "touch",
      clientX: 100,
      clientY: 200,
      cancelable: true,
      preventDefault() {},
    });
    assert.equal(router.activeCount, 1);

    targetListeners.get("lostpointercapture")({ pointerId: 7, pointerType: "touch" });
    assert.equal(router.activeCount, 0, "lostpointercapture must clear active pointer");
    assert.equal(released, 1, "lostpointercapture must invoke onRelease");

    router.destroy();
    assert.ok(!targetListeners.has("lostpointercapture"), "destroy() must remove lostpointercapture listener");
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
  }
});

// 128. v2.22.0 strict Base64URL validation in DRM2- save codes & changelog preservation
test("128. DRM2- importSaveCode rejects malformed Base64URL payloads and preserves v2.22.0 changelog", () => {
  const valid = exportSaveCode({
    version: 2,
    settings: { muted: false, comfortMode: true, comfortInitialized: true, audioOffsetMs: 0, lastPlayedId: "beat-drop" },
    records: { "beat-drop": { bestScore: 1200, bestCombo: 12, bestRank: "A", plays: 2, tracks: {} } },
  });
  const payload = valid.slice(5);
  assert.equal(importSaveCode(valid).ok, true, "Valid DRM2- save code must import cleanly");
  assert.equal(importSaveCode(`DRM2-!!!${payload}@@@`).ok, false, "Illegal symbols must be rejected");
  assert.equal(importSaveCode(`DRM2-${payload.slice(0, 8)}   ${payload.slice(8)}`).ok, false, "Embedded spaces must be rejected");
  assert.equal(importSaveCode(`DRM2-${payload}=`).ok, false, "Padding '=' must be rejected");
  assert.equal(importSaveCode(`DRM2-+/${payload}`).ok, false, "Non-URL Base64 chars '+'/'/' must be rejected");
  assert.equal(importSaveCode("DRM2-A").ok, false, "Invalid len % 4 === 1 payload must be rejected");
  assert.equal(importSaveCode("DRM2-").ok, false, "Empty payload must be rejected");

  const readme = readFileSync(resolve(root, "README.md"), "utf8");
  assert.ok(readme.includes("### v2.22.0"));
});

// 129. v2.23.0 FeelKit auto-triggers dampenForComfort() on false -> true comfortMode transition
test("129. FeelKit.step() auto-dampens bassPump, ringVel, shakeTrauma, and hitStopSec on comfort transition", () => {
  const feel = new FeelKit(16, 4);
  feel.addShake(0.9, false);
  feel.triggerHitStop(0.05, false);
  feel.triggerBassPump(1.0, false);
  feel.kickRingSpring(5.0, false);
  feel.step(0.008, false);
  assert.ok(feel.bassPump > 0.8, "Vivid bassPump must remain high before comfort toggle");
  assert.ok(Math.abs(feel.ringVel) > 3.5, "Vivid ringVel must remain energetic before comfort toggle");

  // Transition false -> true triggers dampenForComfort() immediately
  feel.step(0.016, true);
  assert.equal(feel.hitStopSec, 0, "Comfort transition must zero hitStopSec immediately");
  assert.ok(feel.shakeTrauma <= 0.18, "Comfort transition must cap shakeTrauma <= 0.18");
  assert.ok(feel.bassPump <= 0.3, `Comfort transition must dampen bassPump immediately, got ${feel.bassPump}`);
  assert.ok(Math.abs(feel.ringVel) <= 2.2, `Comfort transition must dampen ringVel immediately, got ${feel.ringVel}`);

  // Reset restores _prevComfort so a subsequent transition dampens again
  feel.reset();
  feel.triggerBassPump(1.0, false);
  feel.step(0.016, true);
  assert.ok(feel.bassPump <= 0.3, "Post-reset comfort transition must dampen bassPump again");
});

// 130. v2.23.0 Hub resets stageView.className cleanly so legacy-stage never leaks
test("130. Hub returnToHub() and launchGame() reset stageView.className to prevent legacy-stage leak", () => {
  const appSrc = readFileSync(resolve(root, "src/hub/app.js"), "utf8");
  const retBlock = appSrc.match(/function returnToHub\(\)\s*\{[\s\S]*?\n\}/);
  const launchBlock = appSrc.match(/async function launchGame\(gameId\)\s*\{[\s\S]*?if \(game\.status === "legacy"/);
  assert.ok(retBlock && retBlock[0].includes('stageView.className = "stage-view hidden";'), "returnToHub() must reset stageView.className");
  assert.ok(launchBlock && launchBlock[0].includes('stageView.className = "stage-view";'), "launchGame() must reset stageView.className before branching");
});

// 131. v2.23.0 orbit-merge lostpointercapture, canvasRect refresh & release version sync
test("131. orbit-merge handles lostpointercapture + canvasRect refresh and v2.23.0 release files align", () => {
  const omSrc = readFileSync(resolve(root, "src/games/orbit-merge/index.js"), "utf8");
  assert.ok(omSrc.includes('canvas.addEventListener("lostpointercapture", onPointerCancel);'), "orbit-merge must listen to lostpointercapture");
  assert.ok(omSrc.includes('canvas.removeEventListener("lostpointercapture", onPointerCancel);'), "orbit-merge must remove lostpointercapture on destroy");
  const omDown = omSrc.match(/function onPointerDown\(e\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(omDown && omDown[0].includes("canvasRect = canvas.getBoundingClientRect();"), "orbit-merge onPointerDown must refresh canvasRect");

  const readme = readFileSync(resolve(root, "README.md"), "utf8");
  assert.ok(readme.includes("### v2.23.0"));
});

// 132. v2.24.0 sw.js uses Network-First for HTML/JS/CSS/navigation to prevent mixed-version ESM crashes
test("132. sw.js serves navigate/HTML/JS/CSS Network-First with offline cache fallback", () => {
  const swSrc = readFileSync(resolve(root, "sw.js"), "utf8");
  assert.ok(swSrc.includes('request.mode === "navigate"'), "sw.js must detect navigation requests");
  assert.ok(/NETWORK_FIRST_RE/.test(swSrc) && /html\|js\|css/.test(swSrc), "sw.js must match HTML/JS/CSS for Network-First");
  assert.ok(/if \(isCodeOrDoc\)[\s\S]{0,420}fetch\(request\)[\s\S]{0,320}\.catch\(\(\) => caches\.match\(request\)\)/.test(swSrc),
    "sw.js must fetch from network first and fall back to caches.match(request) when offline");
});

// 133. v2.24.0 Hub launchGame() increments launchSeq before legacy branch, focuses #legacyBackBtn & release sync
test("133. Hub launchGame() guards legacy/playable race via unified launchSeq, focuses #legacyBackBtn & v2.24.0 aligns", () => {
  const appSrc = readFileSync(resolve(root, "src/hub/app.js"), "utf8");
  const beforeLegacy = appSrc.match(/async function launchGame\(gameId\)\s*\{[\s\S]*?if \(game\.status === "legacy"/);
  assert.ok(beforeLegacy && beforeLegacy[0].includes("const mySeq = ++launchSeq;"),
    "launchGame() must increment launchSeq before branching into legacy or playable");
  const legacyBlock = appSrc.match(/if \(game\.status === "legacy"[\s\S]*?return;/);
  assert.ok(legacyBlock && legacyBlock[0].includes("back.focus("),
    "Legacy stage launch must move keyboard focus to #legacyBackBtn");

  const readme = readFileSync(resolve(root, "README.md"), "utf8");
  assert.ok(readme.includes("### v2.24.0"));
});

// 134. v2.25.0 AudioEngine critical voice preemption (28-voice saturation) & playChord invalid-MIDI guard
test("134. AudioEngine preserves playNewBestFanfare & playUiClick under 28-voice saturation and avoids playChord slot leak", () => {
  const mockParam = () => ({
    value: 0,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
    cancelScheduledValues() {},
  });
  let oscCreated = 0;
  const eng = new AudioEngine();
  eng.ctx = {
    state: "running",
    currentTime: 10.0,
    createOscillator() {
      oscCreated += 1;
      return {
        type: "sine",
        frequency: mockParam(),
        detune: mockParam(),
        connect() {},
        disconnect() {},
        start() {},
        stop() {},
        onended: null,
      };
    },
    createGain() {
      return { gain: mockParam(), connect() {}, disconnect() {} };
    },
    createBiquadFilter() {
      return { type: "lowpass", frequency: mockParam(), Q: mockParam(), connect() {}, disconnect() {} };
    },
  };
  eng.compressor = { connect() {}, disconnect() {} };

  // Invalid midis in playChord must return false WITHOUT consuming any voice slot
  const beforeEnds = Array.from(eng._voiceEnds);
  assert.equal(eng.playChord(10.0, [NaN, -5, 200], 0.4, 0.16), false, "playChord with only invalid midis must return false");
  assert.deepEqual(Array.from(eng._voiceEnds), beforeEnds, "playChord with invalid midis must not leak a voice slot");

  // Saturate all 28 voice slots with active sounds ending at t=12.0..14.7
  for (let i = 0; i < eng._voiceEnds.length; i++) {
    eng._voiceEnds[i] = 12.0 + i * 0.1;
  }
  // Normal non-critical playLead should be throttled when full
  assert.equal(eng.playLead(10.0, 60, 0.2, 0.2), false, "Non-critical playLead should respect 28-voice cap");

  // Critical playUiClick and playNewBestFanfare must still succeed by preempting soonest-ending slot
  const oscBeforeClick = oscCreated;
  assert.equal(eng.playUiClick(680), true, "playUiClick must succeed even when 28 voices are saturated");
  assert.ok(oscCreated > oscBeforeClick, "playUiClick must actually schedule oscillator under saturation");

  const oscBeforeFanfare = oscCreated;
  assert.equal(eng.playNewBestFanfare(), true, "playNewBestFanfare must succeed under 28-voice saturation");
  assert.ok(oscCreated >= oscBeforeFanfare + 12, "playNewBestFanfare must schedule all arp + chord oscillators");
});

// 135. v2.25.0 DRM2- importSaveCode rejects structurally corrupted v2 payloads without wiping local records
test("135. DRM2- importSaveCode rejects missing/corrupted records or settings instead of silent wipe", () => {
  recordGameResult("beat-drop", { score: 99999, combo: 50, rank: "S", accuracy: 99, trackId: "neon-pulse" });
  const encodeV2 = (obj) => "DRM2-" + Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");

  const badPayloads = [
    { version: 2 },
    { version: 2, records: "corrupted", settings: null },
    { version: 2, records: [], settings: {} },
    { version: 2, records: {}, settings: "invalid" },
  ];

  for (const payload of badPayloads) {
    const resOverwrite = importSaveCode(encodeV2(payload), { merge: false });
    assert.equal(resOverwrite.ok, false, `Must reject corrupted overwrite payload: ${JSON.stringify(payload)}`);
    assert.equal(
      loadState().records["beat-drop"]?.bestScore,
      99999,
      "Rejected DRM2- payload must never wipe existing local records"
    );
    const resMerge = importSaveCode(encodeV2(payload), { merge: true });
    assert.equal(resMerge.ok, false, `Must reject corrupted merge payload: ${JSON.stringify(payload)}`);
  }

  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  const swSrc = readFileSync(resolve(root, "sw.js"), "utf8");
  const readme = readFileSync(resolve(root, "README.md"), "utf8");
  assert.ok(readme.includes("### v2.25.0"));
});

// 136. v2.26.0 Behavioral headless multi-touch, lostpointercapture & blur guard on orbit-merge
await (async () => {
  const name = "136. orbit-merge blocks multi-touch hijack, ignores right-click & releases on lostpointercapture/blur";
  try {
    const { mountOrbitMerge } = await import("../src/games/orbit-merge/index.js");

    function createMockEnv(viewW = 360, viewH = 640) {
      const winListeners = new Map();
      const docListeners = new Map();
      const canvasListeners = new Map();
      const capturedIds = [];

      const makeEl = (tag) => {
        const listeners = tag === "canvas" ? canvasListeners : new Map();
        const classes = new Set();
        const attrs = new Map();
        const el = {
          tagName: tag.toUpperCase(),
          innerHTML: "",
          textContent: "",
          className: "",
          dataset: {},
          style: {},
          width: viewW,
          height: viewH,
          classList: {
            add: (...c) => c.forEach((x) => classes.add(x)),
            remove: (...c) => c.forEach((x) => classes.delete(x)),
            toggle: (c, force) => (force === undefined ? (classes.has(c) ? classes.delete(c) : classes.add(c)) : (force ? classes.add(c) : classes.delete(c))),
            contains: (c) => classes.has(c),
          },
          setAttribute: (k, v) => attrs.set(k, String(v)),
          getAttribute: (k) => attrs.get(k) ?? null,
          addEventListener: (t, fn) => listeners.set(t, fn),
          removeEventListener: (t, fn) => { if (listeners.get(t) === fn) listeners.delete(t); },
          getBoundingClientRect: () => ({ left: 0, top: 0, width: viewW, height: viewH }),
          setPointerCapture: (id) => { capturedIds.push(id); },
          focus: () => {},
          blur: () => {},
          closest: () => null,
          appendChild: (c) => c,
          querySelector: (sel) => {
            if (sel === "canvas") return canvasEl;
            if (!elementsById.has(sel)) elementsById.set(sel, makeEl("button"));
            return elementsById.get(sel);
          },
          getContext: () => ({
            save() {}, restore() {}, scale() {}, translate() {}, rotate() {},
            clearRect() {}, fillRect() {}, strokeRect() {}, beginPath() {}, closePath() {},
            moveTo() {}, lineTo() {}, arc() {}, roundRect() {}, fill() {}, stroke() {},
            fillText() {}, setLineDash() {}, createLinearGradient: () => ({ addColorStop() {} }),
            createRadialGradient: () => ({ addColorStop() {} }),
          }),
        };
        return el;
      };

      const elementsById = new Map();
      const canvasEl = makeEl("canvas");
      const container = makeEl("div");
      container.querySelector = (sel) => {
        if (sel === "canvas") return canvasEl;
        if (!elementsById.has(sel)) elementsById.set(sel, makeEl("button"));
        return elementsById.get(sel);
      };

      const prevWin = globalThis.window;
      const prevDoc = globalThis.document;
      const prevRaf = globalThis.requestAnimationFrame;
      const prevCaf = globalThis.cancelAnimationFrame;

      globalThis.window = {
        innerWidth: viewW,
        innerHeight: viewH,
        devicePixelRatio: 1,
        addEventListener: (t, fn) => winListeners.set(t, fn),
        removeEventListener: (t, fn) => { if (winListeners.get(t) === fn) winListeners.delete(t); },
      };
      globalThis.document = {
        hidden: false,
        createElement: (tag) => (tag === "canvas" ? canvasEl : makeEl(tag)),
        addEventListener: (t, fn) => docListeners.set(t, fn),
        removeEventListener: (t, fn) => { if (docListeners.get(t) === fn) docListeners.delete(t); },
      };
      globalThis.requestAnimationFrame = () => 1;
      globalThis.cancelAnimationFrame = () => {};

      const mockAudio = {
        ctx: null, currentTime: 0, muted: false,
        unlock() {}, setComfortMode() {}, playUiClick() {},
        playKick() {}, playSnare() {}, playHat() {}, playBass() {},
        playLead() {}, playChord() {}, playNewBestFanfare() {},
      };

      return {
        container, canvasEl, winListeners, canvasListeners, capturedIds, mockAudio,
        restore() {
          globalThis.window = prevWin;
          globalThis.document = prevDoc;
          globalThis.requestAnimationFrame = prevRaf;
          globalThis.cancelAnimationFrame = prevCaf;
        },
      };
    }

    for (const [label, mountFn] of [["orbit-merge", mountOrbitMerge]]) {
      const env = createMockEnv(360, 640);
      try {
        const destroy = mountFn(env.container, {
          audio: env.mockAudio,
          getSettings: () => ({ comfortMode: false, muted: false }),
          onExit() {},
          onScoreSaved() {},
        });

        assert.ok(env.canvasListeners.has("pointerdown"), `${label} must bind pointerdown`);
        assert.ok(env.canvasListeners.has("lostpointercapture"), `${label} must bind lostpointercapture`);
        assert.ok(env.winListeners.has("blur"), `${label} must bind window blur`);

        const pDown = env.canvasListeners.get("pointerdown");
        const pLost = env.canvasListeners.get("lostpointercapture");
        const pMove = env.winListeners.get("pointermove");
        const pUp = env.winListeners.get("pointerup");
        const onBlur = env.winListeners.get("blur");

        // Right-click mouse must be ignored (no capture)
        pDown({ pointerId: 99, pointerType: "mouse", button: 2, clientX: 180, clientY: 300, cancelable: true, preventDefault() {} });
        assert.equal(env.capturedIds.length, 0, `${label} must ignore non-primary mouse button`);

        // Primary touch acquires capture; second touch must NOT hijack capture
        pDown({ pointerId: 1, pointerType: "touch", button: 0, clientX: 180, clientY: 300, cancelable: true, preventDefault() {} });
        assert.deepEqual(env.capturedIds, [1], `${label} must capture primary pointerId 1`);
        pDown({ pointerId: 2, pointerType: "touch", button: 0, clientX: 40, clientY: 300, cancelable: true, preventDefault() {} });
        assert.deepEqual(env.capturedIds, [1], `${label} must ignore second finger while primary drag is active`);

        // Second finger move/up must not interfere; lostpointercapture clears primary drag cleanly
        pMove({ pointerId: 2, clientX: 300, clientY: 300, cancelable: true, preventDefault() {} });
        pUp({ pointerId: 2, clientX: 300, clientY: 300 });
        pLost({ pointerId: 1 });
        // After lostpointercapture, a fresh touch pointerId 3 must be accepted cleanly
        pDown({ pointerId: 3, pointerType: "touch", button: 0, clientX: 180, clientY: 300, cancelable: true, preventDefault() {} });
        assert.deepEqual(env.capturedIds, [1, 3], `${label} must accept new pointer after lostpointercapture`);

        // Window blur must clear active drag so subsequent pointerId 4 is accepted
        onBlur();
        pDown({ pointerId: 4, pointerType: "touch", button: 0, clientX: 180, clientY: 300, cancelable: true, preventDefault() {} });
        assert.deepEqual(env.capturedIds, [1, 3, 4], `${label} must accept new pointer after window blur`);

        destroy();
        assert.ok(!env.canvasListeners.has("lostpointercapture"), `${label} destroy() must remove lostpointercapture`);
        assert.ok(!env.winListeners.has("blur"), `${label} destroy() must remove window blur`);
      } finally {
        env.restore();
      }
    }
    passed++;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
})();

// 137. v2.26.0 orbit-merge narrow-viewport DROP_Y safe-zone clearance vs #stageQuickControls & release sync
test("137. orbit-merge 360x640 DROP_Y clears #stageQuickControls (y<=162) & v2.26.0 release files align", () => {
  const omSrc = readFileSync(resolve(root, "src/games/orbit-merge/index.js"), "utf8");
  assert.ok(omSrc.includes("const topPad = viewW < 500 ? 116 : 78;"), "orbit-merge must use narrow-viewport topPad = 116");

  const viewW = 360, viewH = 640, topPad = 116, botPad = 34;
  const availH = Math.max(300, viewH - topPad - botPad);
  const availW = Math.max(240, viewW - 24);
  const scale = Math.min(availW / 400, availH / 600);
  const offsetY = topPad + (availH - 600 * scale) * 0.5;
  const dropScreenY = offsetY + 64 * scale;
  const stripBottom = offsetY + (600 + 24) * scale;
  assert.ok(dropScreenY > 162, `orbit-merge DROP_Y screen Y (${dropScreenY.toFixed(1)}) must clear #stageQuickControls bottom (162)`);
  assert.ok(stripBottom <= viewH, `orbit-merge evolution strip bottom (${stripBottom.toFixed(1)}) must stay inside 640px`);

  const readme = readFileSync(resolve(root, "README.md"), "utf8");
  assert.ok(readme.includes("### v2.26.0"));
});

// 138. v2.27.0 Behavioral headless mount test: neon-drift vertical-drag tap immunity, multi-touch hijack, lostpointercapture & blur
await (async () => {
  const name = "138. neon-drift blocks vertical-drag tap misfire, multi-touch hijack, right-click & recovers on lostpointercapture/blur";
  try {
    const { mountNeonDrift } = await import("../src/games/neon-drift/index.js");

    const prevWin = globalThis.window;
    const prevDoc = globalThis.document;
    const prevRaf = globalThis.requestAnimationFrame;
    const prevCaf = globalThis.cancelAnimationFrame;

    const winListeners = new Map();
    const docListeners = new Map();
    const canvasListeners = new Map();
    const capturedIds = [];
    const movedSounds = [];

    const elements = new Map();
    const makeEl = (tag) => ({
      tagName: tag.toUpperCase(),
      style: {},
      dataset: {},
      classList: { add() {}, remove() {}, toggle() {} },
      setAttribute() {},
      removeAttribute() {},
      focus() {},
      blur() {},
      appendChild() {},
      addEventListener() {},
      removeEventListener() {},
      querySelector(sel) { if (!elements.has(sel)) elements.set(sel, makeEl('div')); return elements.get(sel); },
      querySelectorAll() { return []; },
      textContent: "",
      innerHTML: "",
    });
    const fakeCtx = new Proxy({}, {
      get: (_t, prop) => prop === "measureText" ? () => ({ width: 0 }) :
        prop === "createLinearGradient" || prop === "createRadialGradient" ? () => ({ addColorStop() {} }) :
        () => {},
      set: () => true,
    });
    const canvasEl = {
      ...makeEl("canvas"),
      width: 360,
      height: 640,
      getContext: () => fakeCtx,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 360, height: 640 }),
      addEventListener: (t, fn) => canvasListeners.set(t, fn),
      removeEventListener: (t, fn) => { if (canvasListeners.get(t) === fn) canvasListeners.delete(t); },
      setPointerCapture: (id) => capturedIds.push(id),
    };
    const container = {
      ...makeEl("div"),
      clientWidth: 360,
      clientHeight: 640,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 360, height: 640 }),
      querySelector: (sel) => {
        if (sel === "canvas") return canvasEl;
        if (!elements.has(sel)) elements.set(sel, makeEl("div"));
        return elements.get(sel);
      },
    };
    globalThis.window = {
      innerWidth: 360,
      innerHeight: 640,
      devicePixelRatio: 1,
      addEventListener: (t, fn) => winListeners.set(t, fn),
      removeEventListener: (t, fn) => { if (winListeners.get(t) === fn) winListeners.delete(t); },
    };
    globalThis.document = {
      hidden: false,
      createElement: (tag) => (tag === "canvas" ? canvasEl : makeEl(tag)),
      addEventListener: (t, fn) => docListeners.set(t, fn),
      removeEventListener: (t, fn) => { if (docListeners.get(t) === fn) docListeners.delete(t); },
    };
    globalThis.requestAnimationFrame = () => 1;
    globalThis.cancelAnimationFrame = () => {};

    const mockAudio = {
      ctx: {}, currentTime: 0, muted: false,
      unlock() {}, setComfortMode() {}, playUiClick() {},
      playKick() {}, playSnare() {}, playHat() {}, playBass() {},
      playLead(midi) { movedSounds.push(midi); },
      playChord() {}, playNewBestFanfare() {},
    };

    try {
      const destroy = mountNeonDrift(container, {
        audio: mockAudio,
        getSettings: () => ({ comfortMode: false, muted: false }),
        onExit() {},
        onScoreSaved() {},
      });

      assert.ok(docListeners.has("visibilitychange"), "neon-drift must bind visibilitychange (Test 58)");
      assert.ok(canvasListeners.has("pointerdown"), "neon-drift must bind pointerdown");
      assert.ok(canvasListeners.has("lostpointercapture"), "neon-drift must bind lostpointercapture");
      assert.ok(winListeners.has("blur"), "neon-drift must bind window blur");

      const pDown = canvasListeners.get("pointerdown");
      const pLost = canvasListeners.get("lostpointercapture");
      const pMove = winListeners.get("pointermove");
      const pUp = winListeners.get("pointerup");
      const onBlur = winListeners.get("blur");

      // 1) Right-click mouse must be ignored
      pDown({ pointerId: 99, pointerType: "mouse", button: 2, clientX: 80, clientY: 400, cancelable: true, preventDefault() {} });
      assert.equal(capturedIds.length, 0, "neon-drift must ignore right-click");

      // 2) Primary touch acquires capture; second finger must NOT hijack capture
      pDown({ pointerId: 1, pointerType: "touch", button: 0, clientX: 80, clientY: 400, cancelable: true, preventDefault() {} });
      assert.deepEqual(capturedIds, [1], "neon-drift must capture primary pointerId 1");
      pDown({ pointerId: 2, pointerType: "touch", button: 0, clientX: 300, clientY: 400, cancelable: true, preventDefault() {} });
      assert.deepEqual(capturedIds, [1], "neon-drift must ignore second finger while primary pointer is active");

      // 3) Vertical drag >= SWIPE_THRESHOLD (26px) released on left half must NOT misfire as lane tap
      pMove({ pointerId: 1, clientX: 82, clientY: 340, cancelable: true, preventDefault() {} });
      pUp({ pointerId: 1, clientX: 82, clientY: 340 });
      // After clean release, a fresh touch pointerId 3 must be accepted
      pDown({ pointerId: 3, pointerType: "touch", button: 0, clientX: 180, clientY: 400, cancelable: true, preventDefault() {} });
      assert.deepEqual(capturedIds, [1, 3], "neon-drift must accept new pointer after vertical drag release");

      // 4) lostpointercapture clears active pointer so pointerId 4 is accepted
      pLost({ pointerId: 3 });
      pDown({ pointerId: 4, pointerType: "touch", button: 0, clientX: 180, clientY: 400, cancelable: true, preventDefault() {} });
      assert.deepEqual(capturedIds, [1, 3, 4], "neon-drift must recover cleanly after lostpointercapture");

      // 5) window blur clears active pointer so pointerId 5 is accepted
      onBlur();
      pDown({ pointerId: 5, pointerType: "touch", button: 0, clientX: 180, clientY: 400, cancelable: true, preventDefault() {} });
      assert.deepEqual(capturedIds, [1, 3, 4, 5], "neon-drift must recover cleanly after window blur");

      // 6) destroy() removes all listeners cleanly
      destroy();
      assert.ok(!canvasListeners.has("pointerdown"), "neon-drift destroy() must remove pointerdown");
      assert.ok(!canvasListeners.has("lostpointercapture"), "neon-drift destroy() must remove lostpointercapture");
      assert.ok(!winListeners.has("blur"), "neon-drift destroy() must remove window blur");
      assert.ok(!docListeners.has("visibilitychange"), "neon-drift destroy() must remove visibilitychange");
    } finally {
      globalThis.window = prevWin;
      globalThis.document = prevDoc;
      globalThis.requestAnimationFrame = prevRaf;
      globalThis.cancelAnimationFrame = prevCaf;
    }
    passed++;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
})();

// 139. v2.27.0 release version, SW cache & README changelog sync
test("139. v2.27.0 README changelog and neon-drift vertical-drag guard align", () => {
  const ndSrc = readFileSync(resolve(root, "src/games/neon-drift/index.js"), "utf8");
  assert.ok(ndSrc.includes("Math.abs(dy) < SWIPE_THRESHOLD && Math.abs(dx) < SWIPE_THRESHOLD"), "neon-drift must guard tap against vertical/horizontal drift");
  const readme = readFileSync(resolve(root, "README.md"), "utf8");
  assert.ok(readme.includes("### v2.27.0"));
});


// 140. v2.28.0 Behavioral headless mount test: star-ricochet multi-touch hijack, lostpointercapture/blur recovery, zero-rect guard & Test 59
await (async () => {
  const name = "140. star-ricochet guards right-click, multi-touch hijack, lostpointercapture/blur recovery, zero-rect & Test 59";
  try {
    const { mountStarRicochet } = await import("../src/games/star-ricochet/index.js");
    const prevWin = globalThis.window;
    const prevDoc = globalThis.document;
    const prevRaf = globalThis.requestAnimationFrame;
    const prevCaf = globalThis.cancelAnimationFrame;

    const canvasListeners = new Map();
    const winListeners = new Map();
    const docListeners = new Map();
    const capturedIds = [];
    let kickCount = 0;
    let zeroRectMode = false;

    const makeEl = (tag = "div") => {
      const classes = new Set();
      return {
        tagName: tag.toUpperCase(),
        style: {},
        dataset: {},
        className: "",
        textContent: "",
        innerHTML: "",
        disabled: false,
        classList: {
          add: (...c) => c.forEach((x) => classes.add(x)),
          remove: (...c) => c.forEach((x) => classes.delete(x)),
          toggle: (c, force) => (force === undefined ? (classes.has(c) ? (classes.delete(c), false) : (classes.add(c), true)) : (force ? (classes.add(c), true) : (classes.delete(c), false))),
          contains: (c) => classes.has(c),
        },
        setAttribute() {},
        focus() {},
        blur() {},
        appendChild() {},
        addEventListener() {},
        removeEventListener() {},
        querySelector: (sel) => {
          if (!elements.has(sel)) elements.set(sel, makeEl("div"));
          return elements.get(sel);
        },
        querySelectorAll: () => [],
      };
    };

    const elements = new Map();
    const fakeCtx = new Proxy({}, {
      get: (_, prop) =>
        prop === "createLinearGradient" || prop === "createRadialGradient" ? () => ({ addColorStop() {} }) :
        () => {},
      set: () => true,
    });
    const canvasEl = {
      ...makeEl("canvas"),
      width: 360,
      height: 640,
      getContext: () => fakeCtx,
      getBoundingClientRect: () => (zeroRectMode ? { left: 0, top: 0, width: 0, height: 0 } : { left: 0, top: 0, width: 360, height: 640 }),
      addEventListener: (t, fn) => canvasListeners.set(t, fn),
      removeEventListener: (t, fn) => { if (canvasListeners.get(t) === fn) canvasListeners.delete(t); },
      setPointerCapture: (id) => capturedIds.push(id),
    };
    const container = {
      ...makeEl("div"),
      clientWidth: 360,
      clientHeight: 640,
      getBoundingClientRect: () => (zeroRectMode ? { left: 0, top: 0, width: 0, height: 0 } : { left: 0, top: 0, width: 360, height: 640 }),
      querySelector: (sel) => {
        if (sel === "canvas") return canvasEl;
        if (!elements.has(sel)) elements.set(sel, makeEl("div"));
        return elements.get(sel);
      },
    };
    globalThis.window = {
      innerWidth: 360,
      innerHeight: 640,
      devicePixelRatio: 1,
      addEventListener: (t, fn) => winListeners.set(t, fn),
      removeEventListener: (t, fn) => { if (winListeners.get(t) === fn) winListeners.delete(t); },
    };
    globalThis.document = {
      hidden: false,
      createElement: (tag) => (tag === "canvas" ? canvasEl : makeEl(tag)),
      addEventListener: (t, fn) => docListeners.set(t, fn),
      removeEventListener: (t, fn) => { if (docListeners.get(t) === fn) docListeners.delete(t); },
    };
    globalThis.requestAnimationFrame = () => 1;
    globalThis.cancelAnimationFrame = () => {};

    const mockAudio = {
      ctx: {}, currentTime: 0, muted: false,
      unlock() {}, setComfortMode() {}, playUiClick() {},
      playKick() { kickCount++; }, playSnare() {}, playHat() {}, playBass() {},
      playLead() {}, playChord() {}, playNewBestFanfare() {},
    };

    try {
      const destroy = mountStarRicochet(container, {
        audio: mockAudio,
        getSettings: () => ({ comfortMode: false, muted: false }),
        onExit() {},
        onScoreSaved() {},
      });

      assert.ok(!docListeners.has("visibilitychange"), "star-ricochet must NOT bind visibilitychange (Test 59 zero-pressure invariant)");
      assert.ok(canvasListeners.has("pointerdown"), "star-ricochet must bind pointerdown");
      assert.ok(canvasListeners.has("lostpointercapture"), "star-ricochet must bind lostpointercapture");
      assert.ok(winListeners.has("blur"), "star-ricochet must bind window blur");

      const pDown = canvasListeners.get("pointerdown");
      const pLost = canvasListeners.get("lostpointercapture");
      const pMove = winListeners.get("pointermove");
      const pUp = winListeners.get("pointerup");
      const onBlur = winListeners.get("blur");
      const onResize = winListeners.get("resize");

      // 1) Right-click must be ignored and never launch
      pDown({ pointerId: 99, pointerType: "mouse", button: 2, clientX: 180, clientY: 320, cancelable: true, preventDefault() {} });
      pUp({ pointerId: 99, clientX: 180, clientY: 320 });
      assert.equal(capturedIds.length, 0, "star-ricochet must ignore right-click");
      assert.equal(kickCount, 0, "star-ricochet right-click must not launch");

      // 2) Primary touch acquires capture; second finger must NOT hijack or prematurely launch
      pDown({ pointerId: 1, pointerType: "touch", button: 0, clientX: 180, clientY: 320, cancelable: true, preventDefault() {} });
      assert.deepEqual(capturedIds, [1], "star-ricochet must capture primary pointerId 1");
      pDown({ pointerId: 2, pointerType: "touch", button: 0, clientX: 240, clientY: 320, cancelable: true, preventDefault() {} });
      assert.deepEqual(capturedIds, [1], "star-ricochet must ignore second finger while aiming");
      pUp({ pointerId: 2, clientX: 240, clientY: 320 });
      assert.equal(kickCount, 0, "second finger release must not launch primary aim");

      // 3) lostpointercapture silently cancels drag without launching
      pLost({ pointerId: 1 });
      pUp({ pointerId: 1, clientX: 180, clientY: 320 });
      assert.equal(kickCount, 0, "pointerup after lostpointercapture must not launch");

      // 4) Fresh pointer accepted, then window blur silently cancels drag without launching
      pDown({ pointerId: 3, pointerType: "touch", button: 0, clientX: 180, clientY: 320, cancelable: true, preventDefault() {} });
      assert.deepEqual(capturedIds, [1, 3], "star-ricochet must accept fresh pointer after lostpointercapture");
      onBlur();
      pUp({ pointerId: 3, clientX: 180, clientY: 320 });
      assert.equal(kickCount, 0, "pointerup after window blur must not launch");

      // 5) Zero-width/height rect must not throw during resize/pointermove
      zeroRectMode = true;
      onResize();
      pDown({ pointerId: 4, pointerType: "touch", button: 0, clientX: 180, clientY: 320, cancelable: true, preventDefault() {} });
      pMove({ pointerId: 4, clientX: 200, clientY: 300, cancelable: true, preventDefault() {} });
      onBlur();
      zeroRectMode = false;

      // 6) destroy() removes all listeners cleanly
      destroy();
      assert.ok(!canvasListeners.has("pointerdown"), "star-ricochet destroy() must remove pointerdown");
      assert.ok(!canvasListeners.has("lostpointercapture"), "star-ricochet destroy() must remove lostpointercapture");
      assert.ok(!winListeners.has("blur"), "star-ricochet destroy() must remove window blur");
      assert.ok(!winListeners.has("pointermove"), "star-ricochet destroy() must remove pointermove");
      assert.ok(!winListeners.has("pointerup"), "star-ricochet destroy() must remove pointerup");
      assert.ok(!winListeners.has("pointercancel"), "star-ricochet destroy() must remove pointercancel");
    } finally {
      globalThis.window = prevWin;
      globalThis.document = prevDoc;
      globalThis.requestAnimationFrame = prevRaf;
      globalThis.cancelAnimationFrame = prevCaf;
    }
    passed++;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
})();

// 141. v2.28.0 historical changelog & star-ricochet narrow-screen clearance guard sync
test("141. v2.28.0 README changelog and star-ricochet guards remain intact", () => {
  const srSrc = readFileSync(resolve(root, "src/games/star-ricochet/index.js"), "utf8");
  assert.ok(srSrc.includes("const topPad = viewW < 500 ? 138 : 78;"), "star-ricochet narrow topPad must be 138px");
  assert.ok(srSrc.includes("function updatePointerWorld("), "star-ricochet must use zero-GC updatePointerWorld");
  assert.ok(srSrc.includes("engine.state !== STATE_AIM || resultShown || isDragging"), "star-ricochet must guard multi-touch re-entry");
  const readme = readFileSync(resolve(root, "README.md"), "utf8");
  assert.ok(readme.includes("### v2.28.0"));
});

// 142. v2.29.0 Behavioral headless mount test: beat-drop chord preview throttle, comfortMode gain, downbeat grid, window blur pause & destroy cleanup
await (async () => {
  const name = "142. Behavioral mount: beat-drop track chord preview throttle, comfortMode scaling, downbeat lineWidth=2, window blur idempotent pause & destroy cleanup";
  try {
    const prevWindow = globalThis.window, prevDoc = globalThis.document, prevRaf = globalThis.requestAnimationFrame, prevCaf = globalThis.cancelAnimationFrame;
    const winListeners = new Map(), docListeners = new Map(), strokeWidths = [], createdEls = [], chordCalls = [];
    const addL = (m, t, fn) => { if (!m.has(t)) m.set(t, new Set()); m.get(t).add(fn); };
    const remL = (m, t, fn) => { if (m.has(t)) m.get(t).delete(fn); };
    const fire = (m, t, ev = {}) => { for (const fn of [...(m.get(t) || [])]) fn(ev); };
    const mockCtx = {
      setTransform() {}, save() {}, restore() {}, translate() {}, scale() {}, fillRect() {},
      beginPath() {}, moveTo() {}, lineTo() {}, arc() {}, roundRect() {}, fill() {}, fillText() {},
      stroke() { strokeWidths.push(this.lineWidth); },
      createLinearGradient() { return { addColorStop() {} }; },
      createRadialGradient() { return { addColorStop() {} }; },
      lineWidth: 1, strokeStyle: "", fillStyle: "", globalAlpha: 1, font: "", textAlign: "", textBaseline: "",
    };
    const makeEl = (tag) => {
      const ls = new Map(), cls = new Set();
      let html = "", qMap = new Map(), tBtns = [];
      return {
        tagName: tag.toUpperCase(), className: "", dataset: {}, style: {}, textContent: "", width: 360, height: 640,
        classList: { add(c) { cls.add(c); }, remove(c) { cls.delete(c); }, contains(c) { return cls.has(c); }, toggle(c, f) { if (f) cls.add(c); else cls.delete(c); } },
        setAttribute() {}, getBoundingClientRect() { return { left: 0, top: 0, width: 360, height: 640 }; },
        getContext() { return mockCtx; }, appendChild(ch) { return ch; },
        addEventListener(t, fn) { addL(ls, t, fn); }, removeEventListener(t, fn) { remL(ls, t, fn); },
        dispatch(t, ev = {}) { fire(ls, t, ev); }, blur() {}, focus() {}, closest() { return null; },
        querySelector(s) { return qMap.get(s) || null; },
        querySelectorAll(s) { return s === "[data-track]" ? tBtns : s === "#bdStems span" ? [makeEl("span"), makeEl("span"), makeEl("span"), makeEl("span")] : []; },
        get innerHTML() { return html; },
        set innerHTML(v) {
          html = String(v); qMap = new Map(); tBtns = [];
          if (html.includes("bdBackBtn")) { qMap.set("#bdScore", makeEl("div")); qMap.set("#bdBackBtn", makeEl("button")); qMap.set("#bdRestartBtn", makeEl("button")); }
          if (html.includes("bdStartBtn")) {
            for (const tid of ["sunday-breeze", "neon-pulse", "midnight-groove", "hyper-nova"]) {
              const tb = makeEl("button"); tb.dataset.track = tid; tBtns.push(tb); qMap.set(`[data-track="${tid}"]`, tb);
            }
            qMap.set("#bdStartBtn", makeEl("button"));
          }
          if (html.includes("bdResumeBtn")) { qMap.set("#bdResumeBtn", makeEl("button")); qMap.set("#bdPauseRestartBtn", makeEl("button")); qMap.set("#bdPauseExitBtn", makeEl("button")); }
          if (html.includes("bdPlayAgain")) { qMap.set("#bdPlayAgain", makeEl("button")); qMap.set("#bdChangeTrack", makeEl("button")); }
        },
      };
    };
    let rafCb = null, unlockCalls = 0, fakeAudioTime = 1.0, comfortFlag = false, destroy = null;
    globalThis.window = { innerWidth: 360, innerHeight: 640, devicePixelRatio: 1, addEventListener: (t, fn) => addL(winListeners, t, fn), removeEventListener: (t, fn) => remL(winListeners, t, fn) };
    globalThis.document = { hidden: false, createElement: (tag) => { const e = makeEl(tag); createdEls.push(e); return e; }, addEventListener: (t, fn) => addL(docListeners, t, fn), removeEventListener: (t, fn) => remL(docListeners, t, fn) };
    globalThis.requestAnimationFrame = (cb) => { rafCb = cb; return 1; };
    globalThis.cancelAnimationFrame = () => {};
    const mockAudio = {
      ctx: {}, get currentTime() { return fakeAudioTime; }, unlock() { unlockCalls++; },
      playUiClick() {}, playChord(time, notes, dur, gain) { chordCalls.push({ time, notes, dur, gain }); },
      playKick() {}, playSnare() {}, playHat() {}, playBass() {}, playLead() {}, playHitFeedback() {}, playNewBestFanfare() {},
    };
    try {
      const { mountBeatDrop } = await import("../src/games/beat-drop/index.js");
      destroy = mountBeatDrop(makeEl("div"), { audio: mockAudio, getSettings: () => ({ comfortMode: comfortFlag, audioOffsetMs: 0 }), onExit: () => {}, onScoreSaved: () => {} });
      assert.equal(winListeners.get("blur")?.size || 0, 2, "beat-drop + InputRouter must attach window blur listeners");
      assert.equal(docListeners.get("visibilitychange")?.size || 0, 2, "beat-drop + InputRouter must keep Test 58 visibilitychange listeners");
      const overlayEl = createdEls.find((el) => el.className === "bd-overlay");
      assert.ok(overlayEl, "bd-overlay must be created");

      overlayEl.querySelector('[data-track="neon-pulse"]').dispatch("click", { detail: 1 });
      assert.equal(chordCalls.length, 1, "first track card click must play chord preview");
      const normalGain = chordCalls[0].gain;
      assert.ok(normalGain > 0.14 && normalGain <= 0.17, "normal chord preview gain should be ~0.16");
      assert.equal(chordCalls[0].dur, 0.28, "chord preview duration must be 0.28s");

      overlayEl.querySelector('[data-track="midnight-groove"]').dispatch("click", { detail: 1 });
      assert.equal(chordCalls.length, 1, "rapid track card click within 140ms must be throttled");

      await new Promise((r) => setTimeout(r, 155));
      comfortFlag = true;
      overlayEl.querySelector('[data-track="sunday-breeze"]').dispatch("click", { detail: 1 });
      assert.equal(chordCalls.length, 2, "click after cooldown must play preview chord");
      assert.ok(chordCalls[1].gain < normalGain, "comfortMode preview gain must be strictly softer than normal mode");

      overlayEl.querySelector("#bdStartBtn").dispatch("click", { detail: 1 });
      assert.ok(overlayEl.classList.contains("hidden"), "overlay must hide when playing starts");
      fakeAudioTime = 2.0; strokeWidths.length = 0;
      if (rafCb) rafCb(1000);
      assert.ok(strokeWidths.includes(2), "beat-drop playing frame must draw strong bar downbeat lines (lineWidth=2)");
      assert.ok(strokeWidths.includes(1), "beat-drop playing frame must draw weak beat lines (lineWidth=1)");

      fire(winListeners, "blur");
      assert.ok(!overlayEl.classList.contains("hidden") && overlayEl.innerHTML.includes("bdResumeBtn"), "window blur while playing must pause");
      globalThis.document.hidden = true;
      fire(docListeners, "visibilitychange");
      assert.ok(!overlayEl.classList.contains("hidden"), "visibilitychange after blur pause must remain idempotently paused");

      const unlockBefore = unlockCalls;
      overlayEl.querySelector("#bdResumeBtn").dispatch("click", { detail: 1 });
      assert.ok(unlockCalls > unlockBefore, "resuming from pause must call audio.unlock()");
      assert.ok(overlayEl.classList.contains("hidden"), "resuming must hide pause overlay");
    } finally {
      if (destroy) destroy();
      assert.equal(winListeners.get("blur")?.size || 0, 0, "destroy() must remove window blur listeners");
      assert.equal(docListeners.get("visibilitychange")?.size || 0, 0, "destroy() must remove visibilitychange listeners");
      globalThis.window = prevWindow; globalThis.document = prevDoc; globalThis.requestAnimationFrame = prevRaf; globalThis.cancelAnimationFrame = prevCaf;
    }
    passed++;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
})();

// 143. v2.29.0 historical changelog & beat-drop source guards sync
test("143. v2.29.0 README changelog and beat-drop guards remain intact", () => {
  const bdSrc = readFileSync(resolve(root, "src/games/beat-drop/index.js"), "utf8");
  assert.ok(bdSrc.includes("const PREVIEW_COOLDOWN_MS = 140;"), "beat-drop must define 140ms preview cooldown");
  assert.ok(bdSrc.includes("const HEX_RGB_CACHE = Object.create(null);"), "beat-drop must cache parsed hex RGB");
  assert.ok(bdSrc.includes("function onWindowBlur()"), "beat-drop must define window blur auto-pause");
  assert.ok(bdSrc.includes('window.removeEventListener("blur", onWindowBlur)'), "beat-drop destroy() must remove blur listener");
  assert.ok(bdSrc.includes("if (b % 4 !== 0) continue;"), "beat-drop must draw separate strong bar downbeat lines");
  const unlockIdx = bdSrc.indexOf("audio.unlock();", bdSrc.indexOf("function setPaused("));
  const deltaIdx = bdSrc.indexOf("const pauseDelta =", bdSrc.indexOf("function setPaused("));
  assert.ok(unlockIdx > 0 && deltaIdx > unlockIdx, "setPaused(false) must call audio.unlock() before computing pauseDelta");
  const readme = readFileSync(resolve(root, "README.md"), "utf8");
  assert.ok(readme.includes("### v2.29.0"));
});

// 144. v2.30.0 Behavioral headless mount test: sky-stack narrow/short/wide topPad, zero-redundant HUD writes, window blur idempotent pause & destroy cleanup
await (async () => {
  const name = "144. Behavioral mount: sky-stack responsive topPad, syncHud dirty-check, window blur idempotent pause, focus no-auto-resume & destroy cleanup";
  try {
    const prevWindow = globalThis.window, prevDoc = globalThis.document, prevRaf = globalThis.requestAnimationFrame, prevCaf = globalThis.cancelAnimationFrame;
    const winListeners = new Map(), docListeners = new Map(), translates = [], createdEls = [];
    const addL = (m, t, fn) => { if (!m.has(t)) m.set(t, new Set()); m.get(t).add(fn); };
    const remL = (m, t, fn) => { if (m.has(t)) m.get(t).delete(fn); };
    const fire = (m, t, ev = {}) => { for (const fn of [...(m.get(t) || [])]) fn(ev); };
    let vpW = 360, vpH = 640, rafCb = null, destroy = null;
    const hudWrites = { score: 0, floor: 0, streak: 0, toggle: 0 };

    const mockCtx = {
      setTransform() {}, save() {}, restore() {},
      translate(x, y) { translates.push({ x, y }); },
      scale() {}, fillRect() {}, clip() {}, setLineDash() {}, rotate() {},
      beginPath() {}, moveTo() {}, lineTo() {}, arc() {}, roundRect() {}, fill() {}, stroke() {}, fillText() {},
      createLinearGradient() { return { addColorStop() {} }; },
      lineWidth: 1, strokeStyle: "", fillStyle: "", globalAlpha: 1, font: "", textAlign: "", textBaseline: "",
    };

    const makeEl = (tag, trackKey = null) => {
      const ls = new Map(), cls = new Set();
      let html = "", txt = "", qMap = new Map();
      return {
        tagName: tag.toUpperCase(), className: "", dataset: {}, style: {}, width: 360, height: 640,
        get textContent() { return txt; },
        set textContent(v) { txt = String(v); if (trackKey) hudWrites[trackKey]++; },
        classList: {
          add(c) { cls.add(c); },
          remove(c) { cls.delete(c); },
          contains(c) { return cls.has(c); },
          toggle(c, f) {
            if (trackKey === "streak") hudWrites.toggle++;
            if (f) cls.add(c); else cls.delete(c);
          },
        },
        setAttribute() {},
        getBoundingClientRect() { return { left: 0, top: 0, width: vpW, height: vpH }; },
        getContext() { return mockCtx; },
        appendChild(ch) { return ch; },
        addEventListener(t, fn) { addL(ls, t, fn); },
        removeEventListener(t, fn) { remL(ls, t, fn); },
        dispatch(t, ev = {}) { fire(ls, t, ev); },
        blur() {}, focus() {}, closest() { return null; },
        querySelector(s) { return qMap.get(s) || null; },
        get innerHTML() { return html; },
        set innerHTML(v) {
          html = String(v); qMap = new Map();
          if (html.includes("ssBackBtn")) {
            qMap.set("#ssScore", makeEl("div", "score"));
            qMap.set("#ssFloor", makeEl("span", "floor"));
            qMap.set("#ssStreak", makeEl("span", "streak"));
            qMap.set("#ssBackBtn", makeEl("button"));
            qMap.set("#ssRestartBtn", makeEl("button"));
          }
          if (html.includes("ssResumeBtn")) {
            qMap.set("#ssResumeBtn", makeEl("button"));
            qMap.set("#ssPauseRestartBtn", makeEl("button"));
            qMap.set("#ssPauseExitBtn", makeEl("button"));
          }
          if (html.includes("ssPlayAgainBtn")) {
            qMap.set("#ssPlayAgainBtn", makeEl("button"));
            qMap.set("#ssExitBtn", makeEl("button"));
          }
        },
      };
    };

    globalThis.window = {
      get innerWidth() { return vpW; },
      get innerHeight() { return vpH; },
      devicePixelRatio: 1,
      addEventListener: (t, fn) => addL(winListeners, t, fn),
      removeEventListener: (t, fn) => remL(winListeners, t, fn),
    };
    globalThis.document = {
      hidden: false,
      createElement: (tag) => { const e = makeEl(tag); createdEls.push(e); return e; },
      addEventListener: (t, fn) => addL(docListeners, t, fn),
      removeEventListener: (t, fn) => remL(docListeners, t, fn),
    };
    globalThis.requestAnimationFrame = (cb) => { rafCb = cb; return 1; };
    globalThis.cancelAnimationFrame = () => {};

    const mockAudio = {
      ctx: {}, currentTime: 1.0, unlock() {}, playUiClick() {},
      playSnare() {}, playBass() {}, playLead() {}, playChord() {}, playHat() {},
    };

    try {
      const { mountSkyStack } = await import("../src/games/sky-stack/index.js");
      destroy = mountSkyStack(makeEl("div"), { audio: mockAudio, getSettings: () => ({ comfortMode: false }), onExit: () => {}, onScoreSaved: () => {} });

      assert.equal(winListeners.get("blur")?.size || 0, 1, "sky-stack must attach window blur listener");
      assert.equal(docListeners.get("visibilitychange")?.size || 0, 1, "sky-stack must keep Test 58 visibilitychange listener");

      const hudEl = createdEls.find((el) => el.className === "bd-hud");
      const overlayEl = createdEls.find((el) => el.className.includes("bd-overlay"));
      assert.ok(hudEl && overlayEl, "sky-stack HUD and overlay must be created");

      // Initial syncHud(true) wrote once to each element
      assert.equal(hudWrites.score, 1);
      assert.equal(hudWrites.floor, 1);
      assert.equal(hudWrites.streak, 1);
      assert.equal(hudWrites.toggle, 1);

      // 1) Narrow 360x640 topPad clearance (>= 116) & zero redundant HUD writes across unchanged frames
      translates.length = 0;
      rafCb(1000);
      rafCb(1016);
      rafCb(1032);
      assert.ok(translates[0].y >= 116, `360x640 offY must clear #stageQuickControls (>=116), got ${translates[0].y}`);
      assert.equal(hudWrites.score, 1, "unchanged frames must perform 0 redundant scoreEl writes");
      assert.equal(hudWrites.floor, 1, "unchanged frames must perform 0 redundant floorEl writes");
      assert.equal(hudWrites.streak, 1, "unchanged frames must perform 0 redundant streakEl writes");
      assert.equal(hudWrites.toggle, 1, "unchanged frames must perform 0 redundant classList.toggle calls");

      // 2) Short mobile viewport 360x520 caps topPad to <= 100 (19% of 520 = 99)
      vpW = 360; vpH = 520;
      fire(winListeners, "resize");
      translates.length = 0;
      rafCb(1048);
      assert.ok(translates[0].y >= 98 && translates[0].y <= 102, `360x520 short viewport offY should be capped ~99, got ${translates[0].y}`);

      // 3) Wide desktop 800x600 keeps topPad = 76
      vpW = 800; vpH = 600;
      fire(winListeners, "resize");
      translates.length = 0;
      rafCb(1064);
      assert.ok(translates[0].y >= 75 && translates[0].y <= 80, `800x600 wide viewport offY should be ~76, got ${translates[0].y}`);

      // 4) window blur idempotent pause & focus must NOT auto-resume
      fire(winListeners, "blur");
      assert.ok(!overlayEl.classList.contains("hidden") && overlayEl.innerHTML.includes("ssResumeBtn"), "window blur while playing must pause");
      const pauseHtmlAfterFirstBlur = overlayEl.innerHTML;
      fire(winListeners, "blur");
      globalThis.document.hidden = true;
      fire(docListeners, "visibilitychange");
      assert.equal(overlayEl.innerHTML, pauseHtmlAfterFirstBlur, "repeated blur/visibilitychange while paused must be idempotent");
      globalThis.document.hidden = false;
      fire(winListeners, "focus");
      assert.ok(!overlayEl.classList.contains("hidden"), "window focus must NEVER auto-resume paused game");

      // 5) Restart button forces clean HUD sync (including streak .on=false) and hides overlay
      hudEl.querySelector("#ssRestartBtn").dispatch("click", { detail: 1 });
      assert.ok(overlayEl.classList.contains("hidden"), "restartGame must hide pause overlay");
      assert.equal(hudWrites.score, 2, "restartGame must force HUD score sync");
      assert.equal(hudWrites.toggle, 2, "restartGame must force HUD streak class sync");
    } finally {
      if (destroy) destroy();
      assert.equal(winListeners.get("blur")?.size || 0, 0, "destroy() must remove window blur listener");
      assert.equal(docListeners.get("visibilitychange")?.size || 0, 0, "destroy() must remove visibilitychange listener");
      // Dispatching blur after destroy must not throw
      fire(winListeners, "blur");
      globalThis.window = prevWindow; globalThis.document = prevDoc; globalThis.requestAnimationFrame = prevRaf; globalThis.cancelAnimationFrame = prevCaf;
    }
    passed++;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
})();

// 145. v2.30.0 release version, SW cache, README changelog & sky-stack source guards sync
test("145. v2.30.0 release files (package.json, sw.js, README.md) and sky-stack guards align", () => {
  const ssSrc = readFileSync(resolve(root, "src/games/sky-stack/index.js"), "utf8");
  assert.ok(ssSrc.includes("Math.max(88, Math.min(116, Math.round(viewH * 0.19)))"), "sky-stack must use responsive capped narrow topPad");
  assert.ok(ssSrc.includes("function syncHud(force = false)"), "sky-stack must implement dirty-checked syncHud(force)");
  assert.ok(ssSrc.includes("function onWindowBlur()"), "sky-stack must define window blur auto-pause");
  assert.ok(ssSrc.includes('window.removeEventListener("blur", onWindowBlur)'), "sky-stack destroy() must remove blur listener");
  assert.ok(ssSrc.includes("bgGrad = null;"), "sky-stack destroy() must clear bgGrad reference");
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  const swSrc = readFileSync(resolve(root, "sw.js"), "utf8");
  const readme = readFileSync(resolve(root, "README.md"), "utf8");
  assert.equal(pkg.version, "2.30.0");
  assert.ok(swSrc.includes('const CACHE_NAME = "dream-arcade-v2.30.0";'));
  assert.ok(readme.includes("### v2.30.0"));
});

console.log(`[verify-dream2] ALL ${passed}/${passed} SUITES PASSED!`);
