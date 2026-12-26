import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { N } from "../src/core/constants.js";
import { GameSimulation } from "../src/core/simulation.js";
import { RogueliteRuleModule, ROGUELITE_RELICS } from "../src/core/rules/roguelite-mode.js";
import { HallucinationRuleModule } from "../src/core/rules/hallucination-mode.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function recomputeR(pth) {
  let sc = 0;
  let ss = 0;
  for (let i = 0; i < N; i++) {
    sc += Math.cos(pth[i]);
    ss += Math.sin(pth[i]);
  }
  return Math.hypot(sc, ss) / N;
}

function assertAllPhasesValid(pth, label) {
  const TAU = Math.PI * 2;
  for (let i = 0; i < N; i++) {
    assert.ok(
      Number.isFinite(pth[i]) && pth[i] >= 0 && pth[i] < TAU,
      `${label}: pth[${i}]=${pth[i]} must be finite in [0, 2π)`
    );
  }
}

function setCoherentPhases(sim, spreadRad = 0.25, center = 1.1) {
  const TAU = Math.PI * 2;
  for (let i = 0; i < N; i++) {
    const offset = ((i / N) - 0.5) * 2 * spreadRad;
    sim.pth[i] = (((center + offset) % TAU) + TAU) % TAU;
  }
  sim._updateOrderParam();
}

// =========================================================================
// Suite 41a: scatterPhase() multi-frame persistence, monotonicity & anti-aliasing
// =========================================================================
{
  const sim = new GameSimulation({ modeId: "arcade" });
  sim.startRun();
  setCoherentPhases(sim, 0.2, 1.2);
  const r0 = sim.R;
  assert.ok(r0 > 0.95, `Expected high initial R > 0.95, got ${r0}`);

  const r1 = sim.scatterPhase(0.55, true);
  assert.ok(r1 <= r0 && Math.abs(r1 - 0.55) <= 2 / N + 1e-6, `Expected r1 near 0.55, got ${r1}`);
  assert.ok(Math.abs(r1 - recomputeR(sim.pth)) < 1e-9, "sim.R must match recomputed pth");
  assertAllPhasesValid(sim.pth, "Suite 41a after first scatter");

  const r2 = sim.scatterPhase(0.30, true);
  assert.ok(r2 < r1 && Math.abs(r2 - 0.30) <= 2 / N + 1e-6, `Same-frame second scatter must monotonically reach ~0.30, got ${r2}`);
  assertAllPhasesValid(sim.pth, "Suite 41a after same-frame second scatter");

  for (let f = 0; f < 5; f++) sim.step(1 / 60);
  assert.ok(sim.R < r0 - 0.45, `R must persist low after 5 frames (no 16ms snapback), got ${sim.R}`);
  console.log("PASS 41a: scatterPhase multi-frame persistence, monotonicity & same-frame anti-aliasing");
}

// =========================================================================
// Suite 41b: Roguelite tesla_arc genuine phase venting & overSyncWarning sync
// =========================================================================
{
  const sim = new GameSimulation({ modeId: "roguelite" });
  sim.startRun();
  const teslaRelic = ROGUELITE_RELICS.find((r) => r.id === "tesla_arc");
  sim.relics.push(teslaRelic);
  sim.overSyncWarning = true;
  sim._wasOverSyncWarning = true;

  setCoherentPhases(sim, 0.7, 0.8);
  sim.scatterPhase(0.92, true);
  assert.equal(sim.overSyncWarning, true, "Should start in overSyncWarning at R≈0.92");
  const rBefore = sim.R;

  RogueliteRuleModule.onBeatBlast(sim, "PERFECT", { isDownbeat: false });
  const rAfter = sim.R;
  assert.ok(rAfter < rBefore - 0.05, `tesla_arc must genuinely drop R by ~0.08, got ${rBefore} -> ${rAfter}`);
  assert.ok(Math.abs(rAfter - recomputeR(sim.pth)) < 1e-9, "tesla_arc sim.R must match pth");
  assert.equal(sim.overSyncWarning, false, "overSyncWarning must clear on the same frame");
  assert.equal(sim._wasOverSyncWarning, false, "_wasOverSyncWarning must sync on the same frame");

  for (let f = 0; f < 5; f++) sim.step(1 / 60);
  assert.ok(sim.R < rBefore - 0.03, `tesla_arc venting must persist across frames, got ${sim.R}`);
  assertAllPhasesValid(sim.pth, "Suite 41b after tesla_arc");
  console.log("PASS 41b: Roguelite tesla_arc genuine Kuramoto venting & same-frame overSyncWarning sync");
}

// =========================================================================
// Suite 41c: Hallucination polygraph FAIL genuine R reset & Dead Parry safe-cap boost
// =========================================================================
{
  const sim = new GameSimulation({ modeId: "hallucination" });
  sim.startRun();
  sim.invuln = 0;

  setCoherentPhases(sim, 0.2, 2.0);
  sim.scatterPhase(0.88, true);
  sim.hallucination.polygraphActive = true;
  sim.hallucination.polygraphCmd = "ZERO";
  sim.hallucination.polygraphTotalFrames = 60;
  sim.hallucination.polygraphPassFrames = 0;
  HallucinationRuleModule._resolvePolygraph(sim);
  assert.ok(sim.R <= 0.18, `Polygraph FAIL must drop R near 0.15, got ${sim.R}`);
  assert.ok(Math.abs(sim.R - recomputeR(sim.pth)) < 1e-9, "Polygraph FAIL sim.R must match pth");
  for (let f = 0; f < 4; f++) sim.step(1 / 60);
  assert.ok(sim.R < 0.30, `Polygraph FAIL R reset must persist after 4 frames, got ${sim.R}`);

  setCoherentPhases(sim, 0.2, 1.0);
  sim.scatterPhase(0.40, true);
  const rMid = sim.R;
  sim.hallucination.deadParry = true;
  const parried = HallucinationRuleModule.onBulletHit(sim, { x: sim.mx, y: sim.my });
  assert.equal(parried, true, "Dead Parry must return true");
  const rBoosted = sim.R;
  assert.ok(rBoosted > rMid + 0.03, `Dead Parry must genuinely raise R, got ${rMid} -> ${rBoosted}`);
  assert.ok(Math.abs(rBoosted - recomputeR(sim.pth)) < 1e-9, "Dead Parry sim.R must match pth");
  for (let f = 0; f < 4; f++) sim.step(1 / 60);
  assert.ok(sim.R > rMid + 0.01, `Dead Parry R gain must persist after 4 frames, got ${sim.R}`);

  setCoherentPhases(sim, 0.2, 0.5);
  sim.scatterPhase(0.90, true);
  sim.invuln = 0;
  const hpBefore = sim.hp;
  const thresh = sim.getPhysicsParams().overSyncThreshold;
  for (let hit = 0; hit < 6; hit++) {
    HallucinationRuleModule.onBulletHit(sim, { x: sim.mx, y: sim.my });
    assert.ok(
      sim.R <= thresh - 0.04 + 2 / N + 1e-6,
      `Consecutive Dead Parry #${hit + 1} must stay safely below overSyncThreshold (${thresh}), got R=${sim.R}`
    );
  }
  sim.step(1 / 60);
  assert.equal(sim.hp, hpBefore, "Consecutive Dead Parries must never cause self-overload damage");
  assertAllPhasesValid(sim.pth, "Suite 41c after consecutive dead parries");
  console.log("PASS 41c: Hallucination polygraph FAIL reset & Dead Parry safe-cap boost (zero self-overload)");
}

// =========================================================================
// Suite 41d: Ultra-low R (< 1e-3) anchor stability & rising-edge overSyncWarn SFX intact
// =========================================================================
{
  const soundEvents = [];
  const sim = new GameSimulation({
    modeId: "arcade",
    onEvent: (e) => {
      if (e.type === "sound") soundEvents.push(e.name);
    },
  });
  sim.startRun();

  for (let i = 0; i < N; i++) {
    sim.pth[i] = (i / N) * Math.PI * 2;
  }
  sim._updateOrderParam();
  assert.ok(sim.R < 1e-3, `Expected uniform phase R < 1e-3, got ${sim.R}`);

  const rAligned = sim.alignPhase(0.25, 0.95, true);
  assert.ok(Number.isFinite(rAligned) && rAligned > 0.15, `Expected clean rise from R≈0, got ${rAligned}`);
  assertAllPhasesValid(sim.pth, "Suite 41d after ultra-low R align");

  sim.overSyncWarning = false;
  sim._wasOverSyncWarning = false;
  setCoherentPhases(sim, 0.12, 0.4);
  sim.invuln = 2.0;
  soundEvents.length = 0;
  sim.step(1 / 60);
  assert.ok(soundEvents.includes("overSyncWarn"), "step() must preserve overSyncWarn rising-edge SFX");
  console.log("PASS 41d: Ultra-low R anchor stability & step() rising-edge overSyncWarn SFX preserved");
}

// =========================================================================
// Suite 41e: NaN / Infinity / negative / out-of-range defensive guards
// =========================================================================
{
  const sim = new GameSimulation({ modeId: "arcade" });
  sim.startRun();
  setCoherentPhases(sim, 0.3, 1.5);
  sim.pth[0] = NaN;
  sim.pth[1] = Infinity;
  sim.pth[2] = -5.4;

  for (const bad of [NaN, Infinity, -Infinity, -0.5, 0, 1.5, undefined]) {
    const rS = sim.scatterPhase(bad, true);
    assert.ok(Number.isFinite(rS) && rS >= 0 && rS <= 1.000001, `scatterPhase(${bad}) produced invalid R=${rS}`);
    assert.ok(Number.isFinite(sim.psi), `scatterPhase(${bad}) produced invalid psi=${sim.psi}`);
    assertAllPhasesValid(sim.pth, `scatterPhase(${bad})`);

    const rA = sim.alignPhase(bad, bad, true);
    assert.ok(Number.isFinite(rA) && rA >= 0 && rA <= 1.000001, `alignPhase(${bad}) produced invalid R=${rA}`);
    assert.ok(Number.isFinite(sim.psi), `alignPhase(${bad}) produced invalid psi=${sim.psi}`);
    assertAllPhasesValid(sim.pth, `alignPhase(${bad})`);
  }
  console.log("PASS 41e: NaN / Infinity / negative / corrupted-phase defensive guards");
}

// =========================================================================
// Suite 41f: Static v1.42.0 cache, version, README & 4-button .safe-controls contract
// =========================================================================
{
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  assert.equal(pkg.version, "1.42.0", "package.json version must be 1.42.0");

  const sw = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  assert.ok(sw.includes('"dream-heresy132-v1.42.0"'), "sw.js cache must be bumped to v1.42.0");

  const readme = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");
  assert.ok(readme.includes("### v1.42.0"), "README.md must include ### v1.42.0 changelog");

  const html = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");
  const safeControlsMatch = html.match(/<div class="safe-controls">([\s\S]*?)<\/div>/);
  assert.ok(safeControlsMatch, "index.html must contain .safe-controls");
  const btnCount = (safeControlsMatch[1].match(/<button\b/g) || []).length;
  assert.equal(btnCount, 4, `.safe-controls must remain strictly 4 buttons, got ${btnCount}`);
  console.log("PASS 41f: Static v1.42.0 version, SW cache, README & 4-button .safe-controls contract");
}

console.log("\nALL 6 v1.42.0 SUITES (41a-41f) PASSED!");
