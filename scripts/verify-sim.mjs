/**
 * Headless Node.js ESM verification for GameSimulation and all 4 Pluggable Rule Modules:
 * 1. Arcade Mode (無練街機)
 * 2. Rhythm Master Mode (音遊大師 — zero relics, strict ±38ms window, accuracy telemetry)
 * 3. Endless Roguelite Mode (輪迴肉鴿 — boundary rewrites, drawbacks, multiplicative synergies, Endless Loop)
 * 4. Hallucination Mode (夢魘幻覺 // HERESY-∞ — polygraph, 109-frame Ring Buffer phantom, dead parry, spores, time debt)
 */

import assert from "node:assert/strict";
import { FIXED_DT, N } from "../src/core/constants.js";
import { GameSimulation } from "../src/core/simulation.js";

// =========================================================================
// 1. Default Arcade Mode
// =========================================================================
{
  const events = [];
  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "arcade", onEvent: (e) => events.push(e) });
  sim.startRun("arcade");
  assert.equal(sim.state, "ACT1");
  assert.equal(sim.px.length, N);

  sim.setPointer(640, 360);
  sim.setTether(true);
  for (let f = 0; f < 120; f++) {
    if (f % 27 === 0) sim.onBeatTick(Math.floor(f / 27));
    sim.step(FIXED_DT);
  }
  assert.ok(sim.R >= 0 && sim.R <= 1.0001);
  assert.equal(sim.triggerBeatBlast({ distSec: 0.01, signedSec: 0.01 }), "PERFECT");

  sim.enterBoss();
  sim.damageBoss(1700);
  assert.equal(sim.boss.phase, 2);
  sim.damageBoss(1600);
  assert.equal(sim.boss.phase, 3);
  assert.equal(sim.uiShards.length, 4);
  sim.damageBoss(2000);
  assert.equal(sim.state, "EXEC");
  for (let f = 0; f < 170; f++) sim.step(FIXED_DT);
  assert.equal(sim.state, "WIN");
  console.log("[verify-sim] 1/4 ARCADE PASS");
}

// =========================================================================
// 2. Rhythm Master Mode (Zero Relics + Strict ±38ms + Signed Telemetry)
// =========================================================================
{
  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "rhythm" });
  sim.startRun("rhythm");
  assert.equal(sim.rules.allowsRelics, false);

  const g1 = sim.triggerBeatBlast({ distSec: 0.045, signedSec: 0.045 });
  assert.equal(g1, "GOOD");
  sim.blastCd = 0;
  const g2 = sim.triggerBeatBlast({ distSec: 0.015, signedSec: -0.015 });
  assert.equal(g2, "PERFECT");
  assert.equal(sim.rhythmStats.judged, 2);
  assert.equal(sim.rhythmStats.lastOffsetMs, -15);
  assert.ok(sim.getHudSummary().includes("RHYTHM"));

  sim.score = 320;
  for (let f = 0; f < 5; f++) sim.step(FIXED_DT);
  assert.equal(sim.state, "ACT2");
  console.log("[verify-sim] 2/4 RHYTHM MASTER PASS");
}

// =========================================================================
// 3. Endless Roguelite Mode (Boundary Rewrite + Drawbacks + Synergies + Loop 2)
// =========================================================================
{
  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "roguelite" });
  sim.startRun("roguelite");
  assert.equal(sim.loopCount, 1);

  sim.openRelicDraft("ACT2");
  sim.chooseRelic("blood_tempo");
  assert.equal(sim.maxHp, 3);
  assert.equal(sim.hp, 3);

  sim.openRelicDraft("BOSS");
  sim.chooseRelic("glass_sync");
  const synergies = sim.getActiveSynergies();
  assert.ok(synergies.some((s) => s.id === "crimson_threshold"), "Expected crimson_threshold synergy");
  assert.equal(sim.getPhysicsParams().overSyncThreshold, 0.90);

  sim.relics.push({ id: "zero_damp", tag: "❄零阻尼", desc: "" });
  assert.equal(sim.getPhysicsParams().damp, 0.992);
  assert.equal(sim.getPhysicsParams().wallBounce, 0.94);

  assert.equal(sim.state, "BOSS");
  sim.damageBoss(5000);
  assert.equal(sim.loopCount, 2);
  assert.ok(sim.boss.maxHp > 4500, "Boss HP must scale on Loop 2");
  assert.equal(sim.state, "RELIC1");
  console.log("[verify-sim] 3/4 ENDLESS ROGUELITE PASS");
}

// =========================================================================
// 4. Hallucination Mode (HERESY-∞: Polygraph, Ring Buffer Phantom, Dead Parry, Time Debt)
// =========================================================================
{
  const events = [];
  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "hallucination", onEvent: (e) => events.push(e) });
  sim.startRun("hallucination");
  assert.ok(sim.hallucination, "Hallucination state must initialize");

  // Move pointer for 115 frames to populate 109-frame Ring Buffer -> phantom becomes active
  sim.setTether(true);
  for (let f = 0; f < 115; f++) {
    sim.setPointer(500 + f * 1.2, 360);
    sim.step(FIXED_DT);
  }
  assert.equal(sim.hallucination.phantom.active, true, "109-frame phantom cursor should activate");

  // Release tether & hold completely still for 30 frames -> Dead Parry & Vacuum Silence
  sim.setTether(false);
  for (let f = 0; f < 35; f++) {
    sim.step(FIXED_DT);
  }
  assert.equal(sim.hallucination.deadParry, true, "27+ frames stillness must activate Dead Parry");
  assert.equal(sim.hallucination.vacuumSilent, true, "Dead Parry must engage psychoacoustic vacuum silence");

  // Bullet colliding during Dead Parry must be parried without hurting HP
  const hpBefore = sim.hp;
  sim.bullets.push({ x: sim.mx, y: sim.my, vx: 0, vy: 0, r: 8, color: "#FF2A2A" });
  sim.step(FIXED_DT);
  assert.equal(sim.hp, hpBefore, "Dead Parry must deflect bullet with 0 HP loss");

  // Trigger ZERO polygraph at beat 16 and pass by staying motionless for 4 beats -> R×8 break!
  for (let b = 1; b <= 20; b++) sim.onBeatTick(b);
  assert.equal(sim.hallucination.polygraphActive, true);
  assert.equal(sim.hallucination.polygraphCmd, "ZERO");
  for (let b = 21; b <= 24; b++) {
    for (let f = 0; f < 10; f++) sim.step(FIXED_DT);
    sim.onBeatTick(b);
  }
  assert.equal(sim.hallucination.polygraphActive, false);
  assert.equal(sim.hallucination.breaksLanded, 1);
  assert.ok(sim.hallucination.breakTimer > 0, "Polygraph pass must grant breakTimer");
  assert.ok(events.some((e) => e.type === "hallucination_popup" && e.action === "shatter"));

  // Time Debt: borrow +4 beats, repay in 2 steady PERFECT blasts -> debt clears to 0
  assert.equal(sim.triggerTimeDebt(), true);
  assert.equal(sim.hallucination.debtBeats, 4);
  sim.hitstop = 0;
  sim.blastCd = 0;
  sim.triggerBeatBlast({ distSec: 0.01, signedSec: 0.01 });
  assert.equal(sim.hallucination.debtBeats, 2);
  sim.hitstop = 0;
  sim.blastCd = 0;
  sim.triggerBeatBlast({ distSec: 0.01, signedSec: 0.01 });
  assert.equal(sim.hallucination.debtBeats, 0);

  // Luma judgment > 70% triggers invertCore
  sim.setBrightnessSample(0.75);
  assert.equal(sim.hallucination.invertCore, true);

  console.log("[verify-sim] 4/4 HALLUCINATION (HERESY-∞) PASS");
}

console.log("[verify-sim] ALL 4 PLUGGABLE RULE MODULES VERIFIED HEADLESSLY!");
