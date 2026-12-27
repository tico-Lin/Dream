/**
 * HERESY-132 v1.58.0 Headless Verification (Suites 57a–57e)
 * Verifies R-as-Ammo Pre-Vent SSOT Snapshot in GameSimulation.triggerBeatBlast():
 * - 57a: Boss Dual-Pip Parry monotonicity — at identical high R, PERFECT parry damage & score >= GOOD (never inverted)
 * - 57b: Honest multiplier payout — float text `×preVentMult` matches actual ACT1 target, counter-barrage & particle score payout
 * - 57c: Boss direct hit damage scales strictly with preVentR (higher R + PERFECT never penalized by 64% venting)
 * - 57d: Static SSOT contract in src/core/simulation.js (zero post-scatterPhase reads of this.getMultiplier() / this.R for damage/score) & 4-button .safe-controls
 * - 57e: Release version sync (package.json 1.58.0, sw.js dream-heresy132-v1.58.0, README.md ### v1.58.0)
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GameSimulation } from "../src/core/simulation.js";
import { N } from "../src/core/constants.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function setExactR(sim, targetR) {
  // Align all oscillators then scatter deterministically to targetR
  for (let i = 0; i < N; i++) sim.pth[i] = 0;
  sim._updateOrderParam();
  sim.scatterPhase(targetR, true);
}

function makeBossParrySim(targetR) {
  const sim = new GameSimulation("arcade");
  sim.resize(800, 600);
  sim.startRun();
  sim.enterBoss();
  sim.boss.hp = 5000;
  sim.boss.maxHp = 5000;
  sim.boss.phase = 1;
  sim.boss.ringCount = 0; // isolate parry + direct hit without ring bonus variance
  sim.bossParry.active = true;
  sim.bossParry.pipsRemaining = 1;
  sim.bossParry.timer = 0.9;
  sim.aiWarnTimer = 0.9;
  sim.aiWarnType = "pull";
  sim.mx = sim.boss.x;
  sim.my = sim.boss.y;
  sim.score = 0;
  sim.blastCd = 0;
  // Move all particles far away so particle hitCount === 0
  for (let i = 0; i < N; i++) {
    sim.px[i] = 10;
    sim.py[i] = 10;
  }
  setExactR(sim, targetR);
  return sim;
}

// Suite 57a: Boss Dual-Pip Parry monotonicity (PERFECT >= GOOD at high R)
{
  const simPerf = makeBossParrySim(0.8);
  const simGood = makeBossParrySim(0.8);
  const preR = simPerf.R;
  const preMult = simPerf.getMultiplier();
  assert.ok(preR >= 0.78, `57a: preR should be high (got ${preR})`);
  assert.ok(preMult >= 2.4, `57a: preMult should be >= 2.4 (got ${preMult})`);

  const gPerf = simPerf.triggerBeatBlast({ distSec: 0.0, isDownbeat: false, signedSec: 0 });
  const gGood = simGood.triggerBeatBlast({ distSec: 0.1, isDownbeat: false, signedSec: 0.1 });
  assert.equal(gPerf, "PERFECT", "57a: distSec=0 -> PERFECT");
  assert.equal(gGood, "GOOD", "57a: distSec=0.1 -> GOOD");

  // Confirm venting actually occurred (R dropped more on PERFECT than GOOD)
  assert.ok(simPerf.R < simGood.R, "57a: PERFECT still vents more R than GOOD");

  // Extract parry damage from float text
  const perfFloat = simPerf.floats.find((f) => f.text.includes("雙拍彈反成功"));
  const goodFloat = simGood.floats.find((f) => f.text.includes("雙拍彈反成功"));
  assert.ok(perfFloat && goodFloat, "57a: both runs must emit parry success float");
  const expectedParryDmg = Math.round(280 * (1 + preR));
  const perfParryDmg = Number(perfFloat.text.match(/-(\d+)/)?.[1]);
  const goodParryDmg = Number(goodFloat.text.match(/-(\d+)/)?.[1]);

  assert.equal(perfParryDmg, expectedParryDmg, `57a: PERFECT parryDmg must equal pre-vent ${expectedParryDmg} (got ${perfParryDmg})`);
  assert.equal(goodParryDmg, expectedParryDmg, `57a: GOOD parryDmg must equal pre-vent ${expectedParryDmg} (got ${goodParryDmg})`);
  assert.ok(perfParryDmg >= goodParryDmg, "57a: PERFECT parry damage must NEVER be lower than GOOD");
  assert.ok(simPerf.score >= simGood.score, `57a: PERFECT score (${simPerf.score}) must be >= GOOD score (${simGood.score})`);
  assert.ok(simPerf.boss.hp < simGood.boss.hp, "57a: PERFECT total Boss damage must exceed GOOD");
  console.log("[PASS] Suite 57a: Boss Dual-Pip Parry monotonicity & pre-vent damage parity");
}

// Suite 57b: Honest multiplier payout (float text matches ACT1 target & counter-barrage score)
{
  const sim = new GameSimulation("arcade");
  sim.resize(800, 600);
  sim.startRun();
  sim.mx = 400;
  sim.my = 300;
  sim.score = 0;
  sim.blastCd = 0;
  for (let i = 0; i < N; i++) {
    sim.px[i] = 10;
    sim.py[i] = 10;
  }
  sim.act1Targets = [{ x: 400, y: 300, r: 22 }];
  sim.bullets = [{ x: 400, y: 300, vx: 0, vy: 0, r: 6, color: "#FFD166" }];
  setExactR(sim, 0.8);
  const preMult = sim.getMultiplier();
  assert.ok(preMult >= 2.4, `57b: preMult >= 2.4 (got ${preMult})`);

  const grade = sim.triggerBeatBlast({ distSec: 0, isDownbeat: false, signedSec: 0 });
  assert.equal(grade, "PERFECT");
  const perfFloat = sim.floats.find((f) => f.text.includes("PERFECT!"));
  assert.ok(perfFloat && perfFloat.text.includes(`×${preMult.toFixed(1)}`), "57b: float text must show preVentMult");

  // Expected score: 0 particles + 1 counter bullet (18 * preMult) + 1 ACT1 target (80 * preMult) = 98 * preMult
  const expectedScore = (18 + 80) * preMult;
  assert.ok(
    Math.abs(sim.score - expectedScore) < 1e-6,
    `57b: actual score (${sim.score}) must match honest preVentMult payout (${expectedScore})`
  );
  // Post-vent multiplier dropped, proving old bug would have underpaid
  assert.ok(sim.getMultiplier() < preMult, "57b: post-vent multiplier dropped below preVentMult");
  console.log("[PASS] Suite 57b: Honest preVentMult score payout matches float text");
}

// Suite 57c: Boss direct hit damage scales strictly with preVentR
{
  const simLow = makeBossParrySim(0.35);
  const simHigh = makeBossParrySim(0.8);
  simLow.bossParry.active = false;
  simHigh.bossParry.active = false;
  const lowPreR = simLow.R;
  const highPreR = simHigh.R;
  const hpBefore = 5000;

  simLow.triggerBeatBlast({ distSec: 0, isDownbeat: false, signedSec: 0 });
  simHigh.triggerBeatBlast({ distSec: 0, isDownbeat: false, signedSec: 0 });

  const dmgLow = hpBefore - simLow.boss.hp;
  const dmgHigh = hpBefore - simHigh.boss.hp;
  const expectedPowerHigh = 2.5 * (0.7 + highPreR * 1.35);
  const expectedDmgHigh = 48 * expectedPowerHigh * (1 + highPreR * 0.8);

  assert.ok(dmgHigh > dmgLow * 1.8, `57c: high-R direct hit (${dmgHigh.toFixed(1)}) must massively beat low-R (${dmgLow.toFixed(1)})`);
  assert.ok(
    Math.abs(dmgHigh - expectedDmgHigh) < 1e-3,
    `57c: high-R direct hit (${dmgHigh.toFixed(3)}) must equal exact preVentR formula (${expectedDmgHigh.toFixed(3)})`
  );
  assert.ok(lowPreR < highPreR, "57c: sanity check lowPreR < highPreR");
  console.log("[PASS] Suite 57c: Boss direct hit damage scales strictly with preVentR");
}

// Suite 57d: Static SSOT contract in src/core/simulation.js & 4-button .safe-controls
{
  const simSrc = fs.readFileSync(path.join(rootDir, "src/core/simulation.js"), "utf8");
  const startIdx = simSrc.indexOf("triggerBeatBlast(beatPhase)");
  const endIdx = simSrc.indexOf("damageBoss(amount)", startIdx);
  assert.ok(startIdx > 0 && endIdx > startIdx, "57d: triggerBeatBlast bounds located");
  const body = simSrc.slice(startIdx, endIdx);

  assert.ok(body.includes("const preVentMult = this.getMultiplier();"), "57d: preVentMult snapshot must exist");
  const scatterIdx = body.indexOf("this.scatterPhase(targetR, true)");
  assert.ok(scatterIdx > 0, "57d: scatterPhase call located");
  const postVent = body.slice(scatterIdx);
  assert.ok(!postVent.includes("this.getMultiplier()"), "57d: zero post-vent this.getMultiplier() calls allowed in triggerBeatBlast");
  assert.ok(!postVent.includes("1 + this.R"), "57d: zero post-vent (1 + this.R) damage formulas allowed in triggerBeatBlast");

  const html = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");
  const safeMatch = html.match(/<div class="safe-controls"[\s\S]*?<\/div>/);
  assert.ok(safeMatch, "57d: .safe-controls container must exist");
  const btnCount = (safeMatch[0].match(/<button\b/g) || []).length;
  assert.equal(btnCount, 4, `57d: .safe-controls must remain strictly 4 buttons (got ${btnCount})`);
  console.log("[PASS] Suite 57d: triggerBeatBlast preVentR/preVentMult SSOT & 4-button .safe-controls invariant");
}

// Suite 57e: Release version sync
{
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  const sw = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  const readme = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");
  assert.equal(pkg.version, "1.58.0", "57e: package.json version must be 1.58.0");
  assert.ok(sw.includes('"dream-heresy132-v1.58.0"'), "57e: sw.js CACHE_NAME must be dream-heresy132-v1.58.0");
  assert.ok(readme.includes("### v1.58.0"), "57e: README.md must include ### v1.58.0 changelog");
  console.log("[PASS] Suite 57e: release version sync (package.json, sw.js, README.md)");
}

console.log("\nALL v1.58.0 VERIFICATION SUITES (57a–57e) PASSED!");
