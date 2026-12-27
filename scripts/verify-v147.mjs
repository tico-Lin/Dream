/**
 * Headless Verification Suite for v1.47.0 (Suite 46a-46e).
 * Verifies:
 * - 46a: Deterministic R-as-Ammo venting across all 132 frame offsets (zero frame-parity RNG)
 * - 46b: Strict monotonicity (never increases R) & mean phase (psi) preservation
 * - 46c: All-4-modes emergency Safety Vent guaranteed overSyncWarning exit (including Roguelite glass_sync)
 * - 46d: Static SSOT contract (triggerBeatBlast delegates to scatterPhase; zero legacy modulo scatter loop)
 * - 46e: sw.js, package.json, and README.md version sync (v1.47.0)
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { FIXED_DT, N } from "../src/core/constants.js";
import { GameSimulation } from "../src/core/simulation.js";

function wrapPi(a) {
  let x = (a + Math.PI) % (Math.PI * 2);
  if (x < 0) x += Math.PI * 2;
  return x - Math.PI;
}

// Helper: populate deterministic partially-synchronized phase distribution with target R ~ 0.74
function seedPartialSync(sim, basePsi = 0.7) {
  for (let i = 0; i < N; i++) {
    // Mix of tight aligned cluster (~80%) and opposing tail (~20%) to expose any non-monotonic scatter bug
    const offset = i % 5 === 0 ? Math.PI * 0.85 : ((i % 7) - 3) * 0.12;
    sim.pth[i] = (basePsi + offset + Math.PI * 4) % (Math.PI * 2);
  }
  sim._updateOrderParam();
  sim._syncOverSyncWarning();
}

// =========================================================================
// Suite 46a: Deterministic R-as-Ammo venting across all 132 frame offsets
// =========================================================================
{
  const cases = [
    { name: "PERFECT", vent: 0.32, beatPhase: { distSec: 0.01, signedSec: 0.01 }, warn: false },
    { name: "GOOD", vent: 0.16, beatPhase: { distSec: 0.08, signedSec: 0.08 }, warn: false },
    { name: "SAFETY_VENT", vent: 0.2, beatPhase: { distSec: 0.2, signedSec: 0.2 }, warn: true },
    { name: "OFF_BEAT", vent: 0.08, beatPhase: { distSec: 0.2, signedSec: 0.2 }, warn: false },
  ];

  for (const tc of cases) {
    let minR = Infinity;
    let maxR = -Infinity;
    let maxErr = 0;

    for (let f = 0; f < N; f++) {
      const sim = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
      sim.startRun("arcade");
      // Place cursor far from particles so spatial blast radius doesn't perturb post-vent R check
      sim.setPointer(-5000, -5000);
      seedPartialSync(sim, 0.7);
      const preR = sim.R;
      assert.ok(preR > 0.55 && preR < 0.75, `Expected realistic partial sync R, got ${preR}`);
      sim.overSyncWarning = tc.warn;
      sim.runTime = f / 60;
      sim.blastCd = 0;
      sim.hitstop = 0;

      sim.triggerBeatBlast(tc.beatPhase);
      assert.equal(sim.lastVentAmount, tc.vent, `${tc.name}: lastVentAmount must equal ${tc.vent}`);

      const expectedR = Math.max(0, preR * (1 - 2 * tc.vent));
      const err = Math.abs(sim.R - expectedR);
      if (err > maxErr) maxErr = err;
      if (sim.R < minR) minR = sim.R;
      if (sim.R > maxR) maxR = sim.R;
    }

    const spread = maxR - minR;
    // Theoretical quantization bound of discrete N=132 reflection is <= 2/N (~0.01515)
    assert.ok(
      maxErr <= 2 / N + 1e-4,
      `${tc.name}: maxErr ${maxErr.toFixed(4)} exceeded 2/N (${(2 / N).toFixed(4)})`
    );
    assert.ok(
      spread <= 0.02,
      `${tc.name}: frame-parity spread ${spread.toFixed(4)} must be <= 0.02 (was up to 0.1680)`
    );
  }
  console.log("[PASS] Suite 46a: Deterministic R-as-Ammo venting across 132 frame offsets verified");
}

// =========================================================================
// Suite 46b: Strict monotonicity & mean phase (psi) preservation
// =========================================================================
{
  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
  sim.startRun("arcade");
  sim.setPointer(-5000, -5000);

  for (let trial = 0; trial < 20; trial++) {
    seedPartialSync(sim, 0.3 + trial * 0.25);
    const preR = sim.R;
    const prePsi = sim.psi;
    sim.runTime = trial * 0.13;
    sim.blastCd = 0;
    sim.hitstop = 0;

    sim.triggerBeatBlast({ distSec: 0.01, signedSec: 0.01 });
    assert.ok(sim.R <= preR + 1e-9, `Vent must be strictly monotonic: ${sim.R} > ${preR}`);
    const dPsi = Math.abs(wrapPi(sim.psi - prePsi));
    assert.ok(dPsi < 0.25, `Mean phase psi should stay anchored (delta=${dPsi.toFixed(4)})`);
  }
  console.log("[PASS] Suite 46b: Strict monotonicity and mean-phase (psi) preservation verified");
}

// =========================================================================
// Suite 46c: All-4-modes emergency Safety Vent guaranteed overSyncWarning exit
// =========================================================================
{
  const modes = ["arcade", "rhythm", "roguelite", "hallucination"];
  for (const modeId of modes) {
    const sim = new GameSimulation({ width: 1280, height: 720, modeId });
    sim.startRun(modeId);
    if (modeId === "roguelite") {
      // Test strictest overSyncThreshold (0.82 -> clear threshold 0.72)
      sim.relics.push({ id: "glass_sync", tag: "glass_sync", desc: "" });
    }
    sim.invuln = 2.0;
    for (let i = 0; i < N; i++) sim.pth[i] = 0.4;
    sim.step(FIXED_DT);
    assert.equal(sim.overSyncWarning, true, `${modeId}: aligned phases must trigger overSyncWarning`);

    sim.blastCd = 0;
    sim.triggerBeatBlast({ distSec: 0.2, signedSec: 0.2 });
    assert.equal(sim.lastVentAmount, 0.2, `${modeId}: emergency vent must be 0.20`);
    assert.equal(sim.overSyncWarning, false, `${modeId}: emergency vent must deterministically clear overSyncWarning`);
    assert.ok(
      sim.R < sim.getPhysicsParams().overSyncThreshold - 0.1,
      `${modeId}: post-vent R (${sim.R.toFixed(3)}) must be strictly below clear threshold`
    );
  }
  console.log("[PASS] Suite 46c: All-4-modes emergency Safety Vent overSyncWarning exit verified");
}

// =========================================================================
// Suite 46d: Static SSOT contract (scatterPhase delegation, zero legacy loop)
// =========================================================================
{
  const simSrc = fs.readFileSync(new URL("../src/core/simulation.js", import.meta.url), "utf8");
  assert.ok(
    simSrc.includes("const targetR = Math.max(0, preVentR * (1 - 2 * this.lastVentAmount));"),
    "triggerBeatBlast must compute first-principles targetR"
  );
  assert.ok(
    simSrc.includes("this.scatterPhase(targetR, true);"),
    "triggerBeatBlast must delegate venting to SSOT scatterPhase(targetR, true)"
  );
  assert.ok(
    !simSrc.includes("(i * 7 + Math.floor(this.runTime * 60)) % N"),
    "Legacy frame-modulo scatter loop must be completely removed"
  );
  console.log("[PASS] Suite 46d: Static SSOT scatterPhase contract verified");
}

// =========================================================================
// Suite 46e: Version sync (sw.js, package.json, README.md -> v1.47.0)
// =========================================================================
{
  const sw = fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8");
  const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const readme = fs.readFileSync(new URL("../README.md", import.meta.url), "utf8");

  assert.ok(sw.includes('const CACHE_NAME = "dream-heresy132-v1.47.0";'), "sw.js must bump to v1.47.0");
  assert.equal(pkg.version, "1.47.0", "package.json version must be 1.47.0");
  assert.ok(readme.includes("### v1.47.0"), "README.md must document v1.47.0");
  console.log("[PASS] Suite 46e: v1.47.0 cache, package.json & README.md sync verified");
}

console.log("\nALL v1.47.0 VERIFICATION SUITES (46a-46e) PASSED 100%!");
