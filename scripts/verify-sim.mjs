/**
 * Headless Node.js ESM verification for GameSimulation and all 3 Pluggable Rule Modules:
 * 1. Arcade Mode (無練街機)
 * 2. Rhythm Master Mode (音遊大師 — zero relics, strict ±38ms window, accuracy telemetry)
 * 3. Endless Roguelite Mode (輪迴肉鴿 — boundary rewrites, drawbacks, multiplicative synergies, Endless Loop)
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
  console.log("[verify-sim] 1/3 ARCADE PASS");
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
  console.log("[verify-sim] 2/3 RHYTHM MASTER PASS");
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
  console.log("[verify-sim] 3/3 ENDLESS ROGUELITE PASS");
}

console.log("[verify-sim] ALL 3 PLUGGABLE RULE MODULES VERIFIED HEADLESSLY!");
