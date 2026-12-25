/**
 * Headless Node.js ESM verification for src/core/simulation.js.
 * Proves that physics, Kuramoto synchronization, combat, and Boss phase transitions
 * run cleanly with ZERO DOM, Canvas, or WebAudio dependencies.
 */

import assert from "node:assert/strict";
import { FIXED_DT, N } from "../src/core/constants.js";
import { GameSimulation } from "../src/core/simulation.js";

const events = [];
const sim = new GameSimulation({
  width: 1280,
  height: 720,
  onEvent(evt) {
    events.push(evt);
  },
});

assert.equal(sim.state, "TITLE");
assert.equal(sim.px.length, N);

// 1. Start run & simulate 120 frames (2 seconds at 60Hz)
sim.startRun();
assert.equal(sim.state, "ACT1");
sim.setPointer(640, 360);
sim.setTether(true);

for (let frame = 0; frame < 120; frame++) {
  if (frame % 27 === 0) sim.onBeatTick(Math.floor(frame / 27));
  sim.step(FIXED_DT);
}
assert.ok(sim.R >= 0 && sim.R <= 1.0001, `Kuramoto R out of range: ${sim.R}`);
assert.ok(Number.isFinite(sim.px[0]) && Number.isFinite(sim.py[0]), "Particle coords must stay finite");

// 2. Trigger a Perfect anti-beat blast
const grade = sim.triggerBeatBlast({ distSec: 0.01 });
assert.equal(grade, "PERFECT");
assert.equal(sim.perfects, 1);
assert.equal(sim.streak, 1);

// 3. Verify Boss Phase 1 -> 2 -> 3 (HUD Devour) -> Execution -> Win
sim.enterBoss();
assert.equal(sim.state, "BOSS");
assert.equal(sim.boss.phase, 1);

sim.damageBoss(1700); // drops below 65%
assert.equal(sim.boss.phase, 2);

sim.damageBoss(1600); // drops below 30%
assert.equal(sim.boss.phase, 3);
assert.equal(sim.uiShards.length, 4);
assert.ok(events.some((e) => e.type === "devour_ui" && e.devoured === true));

sim.damageBoss(2000); // lethal -> EXEC
assert.equal(sim.state, "EXEC");
for (let frame = 0; frame < 170; frame++) sim.step(FIXED_DT);
assert.equal(sim.state, "WIN");
assert.ok(events.some((e) => e.type === "game_over" && e.won === true));

console.log(
  `[verify-sim] PASS — 132 Kuramoto particles, Perfect blast, Boss P1->P2->P3->EXEC->WIN verified headlessly (${events.length} domain events emitted).`
);
