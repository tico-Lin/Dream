/**
 * HERESY-132 v1.59.0 Headless Verification (Suites 58a–58e)
 * Verifies zero-GC pre-vent snapshot propagation (this._blastCtx) into all rule modules' onBeatBlast():
 * - 58a: Rhythm mode high-R PERFECT note hit pays exact noteBonus * preVentMult (no -60% post-vent loss)
 * - 58b: Roguelite treasure_surge downbeat bonus pays 120 * preVentMult & tesla_arc deals 85 * (1 + preVentR * 0.6) while keeping -0.08 drawback
 * - 58c: Hallucination mode time-debt payoff burst uses preVentR (no -64% post-vent evaporation)
 * - 58d: Zero-GC _blastCtx reuse, 3-arg backward-compat fallback, static SSOT across all 3 rule modules & 4-button .safe-controls
 * - 58e: Release version sync (package.json 1.59.0, sw.js dream-heresy132-v1.59.0, README.md ### v1.59.0)
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GameSimulation } from "../src/core/simulation.js";
import { N } from "../src/core/constants.js";
import { RhythmRuleModule } from "../src/core/rules/rhythm-mode.js";
import { RogueliteRuleModule } from "../src/core/rules/roguelite-mode.js";
import { HallucinationRuleModule } from "../src/core/rules/hallucination-mode.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function setExactR(sim, targetR) {
  for (let i = 0; i < N; i++) sim.pth[i] = 0;
  sim._updateOrderParam();
  sim.scatterPhase(targetR, true);
}

function moveParticlesAway(sim) {
  for (let i = 0; i < N; i++) {
    sim.px[i] = 10;
    sim.py[i] = 10;
  }
}

// Suite 58a: Rhythm mode high-R PERFECT note hit pays noteBonus * preVentMult
{
  const sim = new GameSimulation({ width: 800, height: 600, modeId: "rhythm" });
  sim.startRun("rhythm");
  sim.mx = 400;
  sim.my = 300;
  sim.score = 0;
  sim.blastCd = 0;
  moveParticlesAway(sim);
  sim.rhythmNotes = [{ x: 400, y: 300, timeLeft: 0.0, kind: "accent", noteIdx: 0 }];
  setExactR(sim, 0.85);
  const preR = sim.R;
  const preMult = sim.getMultiplier();
  assert.ok(preR >= 0.83 && preMult >= 2.4, `58a: high preR (${preR}) and preMult (${preMult})`);

  const grade = sim.triggerBeatBlast({ distSec: 0, isDownbeat: false, signedSec: 0 });
  assert.equal(grade, "PERFECT");
  assert.ok(sim.getMultiplier() < preMult, "58a: post-vent multiplier dropped below preVentMult");
  const expectedNoteScore = 120 * 1.35 * preMult;
  assert.ok(
    Math.abs(sim.score - expectedNoteScore) < 1e-6,
    `58a: rhythm accent note score (${sim.score}) must equal preVentMult payout (${expectedNoteScore})`
  );
  console.log("[PASS] Suite 58a: Rhythm mode PERFECT note hit uses preVentMult");
}

// Suite 58b: Roguelite treasure_surge & tesla_arc use preVentMult / preVentR while keeping -0.08 vent drawback
{
  // Part 1: treasure_surge downbeat PERFECT
  const simSurge = new GameSimulation({ width: 800, height: 600, modeId: "roguelite" });
  simSurge.startRun("roguelite");
  simSurge.mx = 400;
  simSurge.my = 300;
  simSurge.score = 0;
  simSurge.blastCd = 0;
  simSurge.roomMutator = { id: "treasure_surge", name: "黃金餘燼", desc: "test" };
  moveParticlesAway(simSurge);
  setExactR(simSurge, 0.85);
  const preMultSurge = simSurge.getMultiplier();
  assert.ok(preMultSurge >= 2.4, `58b-1: preMult >= 2.4 (got ${preMultSurge})`);

  simSurge.triggerBeatBlast({ distSec: 0, isDownbeat: true, signedSec: 0 });
  const expectedSurgeScore = 120 * preMultSurge;
  assert.ok(
    Math.abs(simSurge.score - expectedSurgeScore) < 1e-6,
    `58b-1: treasure_surge score (${simSurge.score}) must equal 120 * preVentMult (${expectedSurgeScore})`
  );

  // Part 2: tesla_arc damage uses preVentR and still applies -0.08 vent drawback
  const simTesla = new GameSimulation({ width: 800, height: 600, modeId: "roguelite" });
  simTesla.startRun("roguelite");
  simTesla.enterBoss();
  simTesla.roomMutator = null;
  simTesla.relics = [{ id: "tesla_arc", tag: "⚡電弧鏈" }];
  simTesla.boss.hp = 5000;
  simTesla.boss.maxHp = 5000;
  simTesla.boss.phase = 1;
  simTesla.boss.ringCount = 0;
  // Place cursor outside direct Boss hit radius (radius 195 + 68 = 263) so only tesla_arc hits Boss
  simTesla.mx = simTesla.boss.x - 320;
  simTesla.my = simTesla.boss.y;
  simTesla.score = 0;
  simTesla.blastCd = 0;
  moveParticlesAway(simTesla);
  setExactR(simTesla, 0.85);
  const preRTesla = simTesla.R;
  const expectedPostBaseVentR = preRTesla * (1 - 2 * 0.32);

  simTesla.triggerBeatBlast({ distSec: 0, isDownbeat: false, signedSec: 0 });
  const actualTeslaDmg = 5000 - simTesla.boss.hp;
  const expectedTeslaDmg = 85 * (1 + preRTesla * 0.6);
  assert.ok(
    Math.abs(actualTeslaDmg - expectedTeslaDmg) < 1e-3,
    `58b-2: tesla_arc damage (${actualTeslaDmg.toFixed(3)}) must equal 85*(1+preVentR*0.6) (${expectedTeslaDmg.toFixed(3)})`
  );
  // Confirm -0.08 drawback still reduced R below base 64% vent
  assert.ok(
    simTesla.R < expectedPostBaseVentR - 0.04,
    `58b-2: tesla_arc drawback must still vent R further (post R=${simTesla.R.toFixed(3)} vs baseVent=${expectedPostBaseVentR.toFixed(3)})`
  );
  console.log("[PASS] Suite 58b: Roguelite treasure_surge & tesla_arc use preVentMult/preVentR & preserve drawback");
}

// Suite 58c: Hallucination mode time-debt payoff burst uses preVentR
{
  const sim = new GameSimulation({ width: 800, height: 600, modeId: "hallucination" });
  sim.startRun("hallucination");
  sim.enterBoss();
  sim.boss.hp = 5000;
  sim.boss.maxHp = 5000;
  sim.boss.phase = 1;
  sim.boss.ringCount = 0;
  sim.mx = sim.boss.x - 320; // outside direct boss hit radius
  sim.my = sim.boss.y;
  sim.score = 0;
  sim.blastCd = 0;
  moveParticlesAway(sim);
  sim.hallucination.debtBeats = 2;
  sim.hallucination.debtMult = 3.0;
  sim.hallucination.jitter = 0.1; // steady hand pays 2 beats -> triggers payoff burst
  setExactR(sim, 0.85);
  const preR = sim.R;
  const expectedBurst = Math.round(3.0 * Math.max(0.3, preR) * 420);

  sim.triggerBeatBlast({ distSec: 0, isDownbeat: false, signedSec: 0 });
  const bossDmg = 5000 - sim.boss.hp;
  assert.equal(bossDmg, expectedBurst, `58c: debt payoff Boss damage (${bossDmg}) must equal preVentR burst (${expectedBurst})`);
  const payoffFloat = sim.floats.find((f) => f.text.includes("欠條清償核爆"));
  assert.ok(payoffFloat && payoffFloat.text.includes(`+${expectedBurst}`), "58c: payoff float must show preVentR burst");
  console.log("[PASS] Suite 58c: Hallucination time-debt payoff burst uses preVentR");
}

// Suite 58d: Zero-GC _blastCtx reuse, 3-arg fallback, static SSOT & 4-button .safe-controls
{
  const sim = new GameSimulation({ width: 800, height: 600, modeId: "arcade" });
  const ctxRef = sim._blastCtx;
  assert.ok(ctxRef && typeof ctxRef === "object", "58d: _blastCtx must be pre-allocated");
  sim.startRun("arcade");
  sim.blastCd = 0;
  sim.triggerBeatBlast({ distSec: 0, isDownbeat: false, signedSec: 0 });
  sim.blastCd = 0;
  sim.triggerBeatBlast({ distSec: 0.1, isDownbeat: false, signedSec: 0.1 });
  assert.equal(sim._blastCtx, ctxRef, "58d: _blastCtx must be reused in-place with zero GC");

  // Backward-compat 3-arg direct call without blastCtx must not throw
  const simR = new GameSimulation({ width: 800, height: 600, modeId: "rhythm" });
  simR.startRun("rhythm");
  RhythmRuleModule.onBeatBlast(simR, "PERFECT", { distSec: 0, signedSec: 0 });
  const simG = new GameSimulation({ width: 800, height: 600, modeId: "roguelite" });
  simG.startRun("roguelite");
  RogueliteRuleModule.onBeatBlast(simG, "PERFECT", { distSec: 0, isDownbeat: false });
  const simH = new GameSimulation({ width: 800, height: 600, modeId: "hallucination" });
  simH.startRun("hallucination");
  HallucinationRuleModule.onBeatBlast(simH, "PERFECT");

  // Static SSOT across all 3 rule modules
  for (const rel of [
    "src/core/rules/rhythm-mode.js",
    "src/core/rules/roguelite-mode.js",
    "src/core/rules/hallucination-mode.js",
  ]) {
    const src = fs.readFileSync(path.join(rootDir, rel), "utf8");
    const idx = src.indexOf("onBeatBlast(");
    assert.ok(idx > 0, `58d: onBeatBlast located in ${rel}`);
    const slice = src.slice(idx, idx + 1800);
    assert.ok(slice.includes("blastCtx"), `58d: ${rel} onBeatBlast must accept blastCtx`);
  }

  const html = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");
  const safeMatch = html.match(/<div class="safe-controls"[\s\S]*?<\/div>/);
  assert.ok(safeMatch, "58d: .safe-controls must exist");
  const btnCount = (safeMatch[0].match(/<button\b/g) || []).length;
  assert.equal(btnCount, 4, `58d: .safe-controls must stay strictly 4 buttons (got ${btnCount})`);
  console.log("[PASS] Suite 58d: zero-GC _blastCtx, 3-arg fallback, static SSOT & 4-button .safe-controls");
}

// Suite 58e: Release version sync
{
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  const sw = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  const readme = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");
  assert.equal(pkg.version, "1.59.0", "58e: package.json version must be 1.59.0");
  assert.ok(sw.includes('"dream-heresy132-v1.59.0"'), "58e: sw.js CACHE_NAME must be dream-heresy132-v1.59.0");
  assert.ok(readme.includes("### v1.59.0"), "58e: README.md must include ### v1.59.0 changelog");
  console.log("[PASS] Suite 58e: release version sync (package.json, sw.js, README.md)");
}

console.log("\nALL v1.59.0 VERIFICATION SUITES (58a–58e) PASSED!");
