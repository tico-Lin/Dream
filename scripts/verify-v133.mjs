/**
 * Suite 32 (v1.33.0) — Gameplay & Stage Depth Upgrade Verification:
 *  32a: Rhythm Master Beatmap Notes (spawn, approach circle, pentatonic note hit, missed-note MISS)
 *  32b: Roguelite 12 Relics, 6 Synergies, 5 Room Mutators, Tesla Arcs, Orbital Mines & Chrono Dilation
 *  32c: ACT1 Energy Target Orbs (spawn, shatter 3/3 -> stage clear) & ACT2 dual-pattern / half-HP orbit reversal
 *  32d: Mock Canvas2D renders rhythmNotes, act1Targets, orbitalMines, teslaArcs with Comfort Mode globalAlpha reset
 *  32e: v1.33.0 PWA cache / package.json / README.md version sync
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { FIXED_DT, BEAT_S } from "../src/core/constants.js";
import { GameSimulation } from "../src/core/simulation.js";
import {
  ROGUELITE_RELICS,
  ROGUELITE_SYNERGIES,
  ROGUELITE_MUTATORS,
} from "../src/core/rules/roguelite-mode.js";
import { CanvasRenderer } from "../src/render/canvas-renderer.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

// =========================================================================
// 32a. Rhythm Master Beatmap Notes — Spawn, Hit + Pentatonic Sound, Miss Cutoff
// =========================================================================
{
  const soundEvents = [];
  const sim = new GameSimulation({
    width: 1280,
    height: 720,
    modeId: "rhythm",
    onEvent(evt) {
      if (evt.type === "sound") soundEvents.push(evt);
    },
  });
  sim.startRun("rhythm");
  // Complete warmup (4 beats + 1 blast)
  sim.warmupBeats = 5;
  sim.warmupBlasted = true;

  // Beat 0 (downbeat) spawns an accent note
  sim.onBeatTick(8);
  assert.equal(sim.rhythmNotes.length, 1, "Rhythm ACT1 downbeat must spawn a beatmap note");
  const note = sim.rhythmNotes[0];
  assert.equal(note.kind, "accent", "Downbeat note must be accent kind");
  assert.ok(note.x >= 72 && note.x <= 1208 && note.y >= 92 && note.y <= 664, "Note inside safe zone");

  // Advance until note is right on beat (timeLeft ~ 0), move cursor to note & PERFECT blast
  note.timeLeft = 0.01;
  sim.setPointer(note.x, note.y);
  sim.blastCd = 0;
  const grade = sim.triggerBeatBlast({ distSec: 0.01, signedSec: 0.005, isDownbeat: true });
  assert.equal(grade, "PERFECT");
  assert.equal(sim.rhythmNotes.length, 0, "Hit note must be removed");
  assert.equal(sim.rhythmStats.notesHit, 1, "notesHit must increment");
  assert.ok(
    soundEvents.some((e) => e.name === "rhythmNote" && e.accent === true),
    "Hitting accent note must emit rhythmNote pentatonic sound event"
  );

  // Spawn another note and let it expire -> counts as real MISS and breaks streak
  sim.onBeatTick(10);
  assert.equal(sim.rhythmNotes.length, 1);
  sim.hitstop = 0;
  sim.rhythmNotes[0].timeLeft = -0.2;
  const prevMiss = sim.rhythmStats.miss;
  sim.step(FIXED_DT);
  assert.equal(sim.rhythmNotes.length, 0, "Expired note removed");
  assert.equal(sim.rhythmStats.miss, prevMiss, "Expired note tracks notesMissed without double-penalizing tap miss");
  assert.equal(sim.rhythmStats.notesMissed, 1, "Expired note increments notesMissed");
  assert.equal(sim.streak, 0, "Missed note resets streak");

  console.log("[verify-v133] 32a RHYTHM BEATMAP NOTES, PENTATONIC AUDIO & MISS PASS");
}

// =========================================================================
// 32b. Roguelite 12 Relics, 6 Synergies, 5 Mutators & Build Mechanics
// =========================================================================
{
  assert.equal(ROGUELITE_RELICS.length, 12, "Roguelite must have 12 build-defining relics");
  assert.equal(ROGUELITE_SYNERGIES.length, 6, "Roguelite must have 6 synergies");
  assert.equal(ROGUELITE_MUTATORS.length, 5, "Roguelite must have 5 room mutators");

  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "roguelite" });
  sim.startRun("roguelite");
  assert.ok(sim.roomMutator && sim.roomMutator.id, "startRun must roll a Room Mutator");

  // Test Chrono Dilation slow-mo + Vortex Singularity expanded halo
  const baseSpeed = sim.getPhysicsParams().bulletSpeedScale;
  sim.relics.push(ROGUELITE_RELICS.find((r) => r.id === "chrono_dilation"));
  sim.relics.push(ROGUELITE_RELICS.find((r) => r.id === "vortex_singularity"));
  sim.R = 0.75;
  const params = sim.getPhysicsParams();
  assert.ok(params.bulletTimeScale < 0.7, "chrono_dilation at R>=0.65 must slow live bulletTimeScale to 0.62x");
  assert.ok(params.haloRadius >= 205, "vortex_singularity must expand haloRadius to >=205px");
  assert.ok(
    sim.getActiveSynergies().some((s) => s.id === "event_horizon"),
    "vortex_singularity + chrono_dilation must unlock event_horizon synergy"
  );

  // Test Tesla Arc + Orbital Mines in Boss fight
  sim.enterBoss();
  sim.relics.push(ROGUELITE_RELICS.find((r) => r.id === "tesla_arc"));
  sim.relics.push(ROGUELITE_RELICS.find((r) => r.id === "orbital_mines"));
  sim.warmupBeats = 6;
  sim.warmupBlasted = true;
  sim.onBeatTick(8);
  assert.equal(sim.orbitalMines.length, 1, "orbital_mines must deploy a mine on downbeat");

  const hpBefore = sim.boss.hp;
  sim.blastCd = 0;
  sim.triggerBeatBlast({ distSec: 0.01, signedSec: 0, isDownbeat: true });
  assert.ok(sim.boss.hp < hpBefore, "tesla_arc PERFECT must damage boss");
  assert.ok(sim.teslaArcs.length >= 1, "tesla_arc must create a visual lightning arc");

  console.log("[verify-v133] 32b ROGUELITE 12 RELICS, 6 SYNERGIES & 5 MUTATORS PASS");
}

// =========================================================================
// 32c. ACT1 Target Orbs (3/3 Clear) & ACT2 Dual-Pattern / Orbit Reversal
// =========================================================================
{
  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
  sim.startRun("arcade");
  sim.warmupBeats = 6;
  sim.warmupBlasted = true;

  sim.onBeatTick(8);
  assert.equal(sim.act1Targets.length, 1, "ACT1 downbeat must spawn an energy target orb");
  const tgt = sim.act1Targets[0];
  sim.setPointer(tgt.x, tgt.y);
  sim.blastCd = 0;
  sim.triggerBeatBlast({ distSec: 0.01, signedSec: 0, isDownbeat: false });
  assert.equal(sim.act1Targets.length, 0, "Blasting near ACT1 target shatters it");
  assert.equal(sim.act1TargetsBroken, 1, "act1TargetsBroken incremented");

  // Shattering 3 targets completes ACT1 -> RELIC1
  sim.hitstop = 0;
  sim.act1TargetsBroken = 3;
  sim.step(FIXED_DT);
  assert.equal(sim.state, "RELIC1", "Breaking 3 ACT1 targets advances to RELIC1");

  // ACT2 half-HP node reverses orbit direction
  sim.enterAct2();
  assert.equal(sim.nodes.length, 3);
  const nd = sim.nodes[0];
  const a0 = nd.angle;
  nd.hp = nd.maxHp * 0.4;
  sim.step(FIXED_DT);
  assert.ok(nd.angle < a0, "ACT2 node below 50% HP must reverse orbit direction");

  // ACT2 beatIdx % 4 === 2 fires 4-way cross burst
  sim.bullets.length = 0;
  sim.onBeatTick(6);
  assert.equal(sim.bullets.length, 4, "ACT2 beat 6 must fire 4-way cross burst");

  console.log("[verify-v133] 32c ACT1 TARGET ORBS & ACT2 DUAL-PATTERN REVERSAL PASS");
}

// =========================================================================
// 32d. Mock Canvas2D Render Check (Comfort Mode + Zero Unreset Alpha)
// =========================================================================
{
  const ctx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    globalAlpha: 1,
    save() {},
    restore() {},
    setTransform() {},
    translate() {},
    rotate() {},
    scale() {},
    transform() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    rect() {},
    fillRect() {},
    strokeRect() {},
    fill() {},
    stroke() {},
    fillText() {},
    setLineDash() {},
    createRadialGradient() {
      return { addColorStop() {} };
    },
  };
  const renderer = new CanvasRenderer({ width: 1280, height: 720, style: {}, getContext: () => ctx });
  renderer.setComfortMode(true);
  renderer.resize(1280, 720, 1);

  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "rhythm" });
  sim.startRun("rhythm");
  sim.rhythmNotes.push(
    { x: 400, y: 300, leadTime: BEAT_S * 2, timeLeft: BEAT_S, kind: "accent", seq: 1, noteIdx: 0 },
    { x: 700, y: 320, leadTime: BEAT_S * 2, timeLeft: BEAT_S * 1.5, kind: "tap", seq: 2, noteIdx: 1 }
  );
  sim.act1Targets.push({ x: 500, y: 400, r: 22, pulse: 0 });
  sim.orbitalMines.push({ x: 600, y: 420, r: 22, blastR: 120, life: 2 });
  sim.teslaArcs.push({ x1: 300, y1: 300, x2: 640, y2: 360, color: "#9BF6FF", life: 0.2 });

  renderer.render(sim, { frac: 0.2, distSec: 0.05, isDownbeat: true }, false);
  assert.equal(ctx.globalAlpha, 1, "Renderer must leave globalAlpha reset to 1");

  console.log("[verify-v133] 32d MOCK CANVAS2D COMFORT RENDER PASS");
}

// =========================================================================
// 32e. Version & PWA Cache Sync (v1.33.0)
// =========================================================================
{
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  const sw = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  const readme = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");

  assert.equal(pkg.version, "1.33.0", "package.json version must be 1.33.0");
  assert.ok(sw.includes('"dream-heresy132-v1.33.0"'), "sw.js CACHE_NAME must be dream-heresy132-v1.33.0");
  assert.ok(readme.includes("### v1.33.0"), "README.md must document v1.33.0");

  console.log("[verify-v133] 32e VERSION & PWA CACHE SYNC PASS");
}


// =========================================================================
// 32f. Comfort Palette, Zero-Jitter Tesla Arcs, 320px Safe Zone & NaN Guard
// =========================================================================
{
  const sim = new GameSimulation({ width: 320, height: 568, modeId: "roguelite" });
  sim.startRun("roguelite");
  sim.warmupBeats = 6;
  sim.warmupBlasted = true;
  sim.setPointer(5, 10);
  sim.relics.push(ROGUELITE_RELICS.find((r) => r.id === "orbital_mines"));
  sim.onBeatTick(8);
  assert.equal(sim.orbitalMines.length, 1, "Mine should spawn on downbeat");
  assert.ok(
    sim.orbitalMines[0].x >= 36 && sim.orbitalMines[0].y >= 64,
    `Mine must clamp to 320px safe area, got (${sim.orbitalMines[0].x}, ${sim.orbitalMines[0].y})`
  );

  sim.teslaArcs.push({ x1: 300, y1: 300, x2: 1000, y2: 600, color: "#9BF6FF", life: 0.25 });
  sim.resize(320, 568);
  assert.ok(
    sim.teslaArcs[0].x2 <= 320 && sim.teslaArcs[0].y2 <= 568,
    "resize() must scale & clamp teslaArcs within viewport"
  );

  sim.rhythmNotes.push({ x: 160, y: 200, leadTime: 0, timeLeft: NaN, kind: "accent", seq: 1, noteIdx: 0 });
  sim.orbitalMines.push({ x: 120, y: 240, r: -99, blastR: 120, life: 1 });
  sim.teslaArcs.push({ x1: 40, y1: 80, x2: 200, y2: 180, color: "#9BF6FF", life: NaN });

  const linePoints = [];
  const usedColors = new Set();
  const mockCtx = {
    _ss: "",
    _fs: "",
    _ga: 1,
    lineWidth: 1,
    lineCap: "butt",
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    save() {},
    restore() {},
    setTransform() {},
    translate() {},
    rotate() {},
    scale() {},
    transform() {},
    beginPath() {},
    closePath() {},
    stroke() {},
    fill() {},
    rect() {},
    fillRect() {},
    strokeRect() {},
    fillText() {},
    setLineDash() {},
    moveTo(x, y) {
      assert.ok(Number.isFinite(x) && Number.isFinite(y), "moveTo must be finite");
    },
    lineTo(x, y) {
      assert.ok(Number.isFinite(x) && Number.isFinite(y), "lineTo must be finite");
      linePoints.push(`${x.toFixed(2)},${y.toFixed(2)}`);
    },
    arc(x, y, r) {
      assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(r) && r >= 0, `arc invalid: (${x},${y},${r})`);
    },
    createRadialGradient() {
      return { addColorStop() {} };
    },
    set strokeStyle(v) {
      usedColors.add(v);
      this._ss = v;
    },
    get strokeStyle() {
      return this._ss;
    },
    set fillStyle(v) {
      usedColors.add(v);
      this._fs = v;
    },
    get fillStyle() {
      return this._fs;
    },
    set globalAlpha(v) {
      assert.ok(Number.isFinite(v), `globalAlpha must be finite, got ${v}`);
      this._ga = v;
    },
    get globalAlpha() {
      return this._ga;
    },
  };
  const renderer = new CanvasRenderer({ width: 320, height: 568, style: {}, getContext: () => mockCtx });
  renderer.setComfortMode(true);
  renderer.resize(320, 568, 1);
  renderer.render(sim, { frac: 0.5, distSec: 0.05, isDownbeat: false }, false);
  const pass1 = linePoints.join("|");
  linePoints.length = 0;
  renderer.render(sim, { frac: 0.5, distSec: 0.05, isDownbeat: false }, false);
  const pass2 = linePoints.join("|");
  assert.equal(pass1, pass2, "Comfort Mode must have zero per-frame random jitter on teslaArcs");
  assert.ok(!usedColors.has("#9BF6FF"), "Comfort Mode must remap #9BF6FF");
  assert.ok(!usedColors.has("#FFD166"), "Comfort Mode must remap #FFD166");

  console.log("[verify-v133] 32f COMFORT PALETTE, ZERO-JITTER ARCS, 320PX & NAN GUARD PASS");
}

// =========================================================================
// 32g. Chrono Dilation Live Slowdown & Orbital Mine Boss-Kill Crash Safety
// =========================================================================
{
  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "roguelite" });
  sim.startRun("roguelite");
  sim.warmupBeats = 6;
  sim.warmupBlasted = true;
  sim.enterBoss();
  sim.relics.push(ROGUELITE_RELICS.find((r) => r.id === "chrono_dilation"));
  sim.pth.fill(0);
  sim.R = 0.8;
  sim.bullets.push({ x: 400, y: 300, vx: 100, vy: 0, r: 7, color: "#FF3B3B" });
  sim.step(0.1);
  const dx = sim.bullets[0].x - 400;
  assert.ok(dx > 5.5 && dx < 7.0, `chrono_dilation should slow live bullet (~6.2px), got ${dx.toFixed(2)}`);

  sim.relics.push(ROGUELITE_RELICS.find((r) => r.id === "orbital_mines"));
  sim.orbitalMines.push(
    { x: sim.boss.x, y: sim.boss.y, r: 22, blastR: 120, life: 2 },
    { x: sim.boss.x + 10, y: sim.boss.y, r: 22, blastR: 120, life: 2 }
  );
  sim.boss.hp = 10;
  sim.step(FIXED_DT);
  assert.notEqual(sim.state, "BOSS", "Orbital mine Boss kill must transition cleanly without loop crash");

  console.log("[verify-v133] 32g CHRONO LIVE SLOWDOWN & MINE BOSS-KILL SAFETY PASS");
}

// =========================================================================
// 32h. SoundClock playRhythmNote Comfort Waveform & Voice Cleanup
// =========================================================================
{
  let disconnects = 0;
  const createdOscs = [];
  const fakeCtx = {
    currentTime: 0,
    state: "running",
    destination: {},
    createOscillator() {
      const node = {
        type: "sine",
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        start() {},
        stop() {},
        disconnect() {
          disconnects++;
        },
        onended: null,
      };
      createdOscs.push(node);
      return node;
    },
    createGain() {
      return {
        gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} },
        connect() {},
        disconnect() {
          disconnects++;
        },
      };
    },
  };
  const { SoundClock } = await import("../src/audio/sound-clock.js");
  const sc = new SoundClock();
  sc.ctx = fakeCtx;
  sc.limiter = fakeCtx.createGain();
  sc.ready = true;
  sc.muted = false;
  sc.setComfortMode(true);
  sc.playRhythmNote(3, true);
  assert.equal(createdOscs.length, 1, "playRhythmNote should create 1 oscillator");
  assert.equal(createdOscs[0].type, "sine", `Comfort playRhythmNote must use sine, got ${createdOscs[0].type}`);
  createdOscs[0].onended();
  assert.ok(sc.activeVoices === 0 && disconnects > 0, "playRhythmNote must release voice and disconnect cleanly");

  console.log("[verify-v133] 32h SOUNDCLOCK RHYTHM NOTE COMFORT & CLEANUP PASS");
}

console.log("[verify-v133] ALL 8/8 v1.33.0 GAMEPLAY & STAGE DEPTH CHECKS PASSED!");
