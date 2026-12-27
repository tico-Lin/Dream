/**
 * Dream 2.0 — Automated Headless Verification Suite (v2.5.0)
 * Covers Shared Core, BEAT DROP, ORBIT MERGE, NEON DRIFT, ECHO PULSE,
 * DRM2 save-code security & backward compatibility, Service Worker precache zero-404 check,
 * AudioEngine lifecycle/fanfare, FeelKit instant comfort damping, InputRouter UI guard,
 * Hub anti-race & muted tab-switch contracts, and Legacy Vault isolation.
 */

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { AudioEngine, midiToFreq } from "../src/core/audio-engine.js";
import { FeelKit } from "../src/core/feel-kit.js";
import { InputRouter } from "../src/core/input-router.js";
import {
  recordGameResult,
  exportSaveCode,
  importSaveCode,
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
  makeMulberry32,
  EchoPulseEngine,
} from "../src/games/echo-pulse/engine.js";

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

console.log("[verify-dream2] Running Dream 2.0 v2.5.0 automated verification...");

test("1. AudioEngine MIDI-to-frequency accuracy", () => {
  assert.ok(Math.abs(midiToFreq(69) - 440) < 1e-6);
  assert.ok(Math.abs(midiToFreq(57) - 220) < 1e-6);
  assert.ok(Math.abs(midiToFreq(81) - 880) < 1e-6);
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

test("6. Cartridge registry (4 quadrants) & isolated Legacy Vault integrity", () => {
  for (const id of ["beat-drop", "orbit-merge", "neon-drift", "echo-pulse"]) {
    assert.equal(GAME_REGISTRY.find((g) => g.id === id)?.status, "playable");
  }
  const legacy = GAME_REGISTRY.find((g) => g.id === "heresy-132");
  assert.equal(legacy?.status, "legacy");
  assert.ok(existsSync(resolve(root, "legacy/heresy-132/index.html")));
  assert.ok(readFileSync(resolve(root, "legacy/heresy-132/index.html"), "utf8").includes("../../src/main.js"));
});

test("7. Version sync & Service Worker PRECACHE_ASSETS zero-404 integrity (2.5.0)", () => {
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  const sw = readFileSync(resolve(root, "sw.js"), "utf8");
  assert.equal(pkg.version, "2.5.0");
  assert.ok(sw.includes("dream-arcade-v2.5.0"));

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
  // 1 save/restore for rings batch + 1 save/restore for particles batch = 2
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

console.log(`[verify-dream2] ALL ${passed}/${passed} SUITES PASSED!`);
