/**
 * Headless Verification Suite for v1.48.0 (Suite 47a-47e).
 * Verifies:
 * - 47a: Real-combat blast inside dense particle cloud has 0.0000 next-frame R teleport gap & zero RNG jitter (4 grades x 30 trials)
 * - 47b: 16.67ms next-frame persistence across all 4 modes — Safety Vent inside dense cloud never bounces back into overSyncWarning
 * - 47c: Spatial outward velocity impulse & hit-count scoring remain 100% intact
 * - 47d: Static SSOT contract in src/core/simulation.js (no residual random phase scramble in spatial loop)
 * - 47e: sw.js, package.json, and README.md version sync (v1.48.0)
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { N, FIXED_DT } from "../src/core/constants.js";
import { GameSimulation } from "../src/core/simulation.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function makeDenseCloudSim(mode = "arcade", startR = 0.88) {
  const sim = new GameSimulation({ width: 1280, height: 720, modeId: mode });
  sim.startRun(mode);
  sim.setPointer(640, 360);
  sim.blastCd = 0;
  sim.hitstop = 0;
  // Cluster all 132 particles tightly inside the blast radius around (mx, my)
  // so every particle satisfies d < radius (145..240px) in real combat.
  for (let i = 0; i < N; i++) {
    const angle = (i / N) * Math.PI * 2;
    const dist = 12 + (i % 6) * 14; // 12..82px
    sim.px[i] = sim.mx + Math.cos(angle) * dist;
    sim.py[i] = sim.my + Math.sin(angle) * dist;
    sim.pvx[i] = 0;
    sim.pvy[i] = 0;
    sim.pth[i] = 0.35;
  }
  sim._updateOrderParam();
  sim.scatterPhase(startR, true);
  return sim;
}

// =========================================================================
// Suite 47a: Real-combat blast inside dense particle cloud has ZERO 16.67ms
// R teleport discrepancy and ZERO Math.random() phase jitter across 30 trials
// =========================================================================
{
  const scenarios = [
    { name: "PERFECT", beatPhase: { distSec: 0.01, signedSec: 0.01 }, overSync: false, expectedVent: 0.32 },
    { name: "GOOD", beatPhase: { distSec: 0.08, signedSec: 0.08 }, overSync: false, expectedVent: 0.16 },
    { name: "SAFETY_VENT", beatPhase: { distSec: 0.2, signedSec: 0.2 }, overSync: true, expectedVent: 0.20 },
    { name: "OFF_BEAT", beatPhase: { distSec: 0.2, signedSec: 0.2 }, overSync: false, expectedVent: 0.08 },
  ];

  for (const sc of scenarios) {
    const postRs = [];
    for (let t = 0; t < 30; t++) {
      const sim = makeDenseCloudSim("arcade", sc.overSync ? 0.96 : 0.88);
      if (sc.overSync) {
        sim.overSyncWarning = true;
      }
      const preR = sim.R;
      const expectedTargetR = Math.max(0, preR * (1 - 2 * sc.expectedVent));
      sim.triggerBeatBlast(sc.beatPhase);
      assert.equal(sim.lastVentAmount, sc.expectedVent, `47a [${sc.name}]: unexpected lastVentAmount`);
      const rImmediate = sim.R;
      // Simulate what next step()'s _updateOrderParam() computes from pth[]
      sim._updateOrderParam();
      const rAfterRecompute = sim.R;

      const frameGap = Math.abs(rImmediate - rAfterRecompute);
      assert.ok(
        frameGap < 1e-12,
        `47a [${sc.name}] trial ${t}: R teleported on recompute (${rImmediate} -> ${rAfterRecompute}, gap=${frameGap})`
      );
      assert.ok(
        Math.abs(rAfterRecompute - expectedTargetR) <= 2 / N + 1e-4,
        `47a [${sc.name}] trial ${t}: recomputed R=${rAfterRecompute} deviated from targetR=${expectedTargetR}`
      );
      postRs.push(rAfterRecompute);
    }
    const spread = Math.max(...postRs) - Math.min(...postRs);
    assert.ok(
      spread < 1e-12,
      `47a [${sc.name}]: 30 trials inside dense particle cloud had non-deterministic spread=${spread}`
    );
  }
  console.log("[PASS] Suite 47a: Dense-cloud beat blast has 0.0000 recompute gap & zero RNG jitter (4 grades x 30 trials)");
}

// =========================================================================
// Suite 47b: Multi-frame persistence across all 4 modes — Safety Vent inside
// dense cloud never teleports R back up into overSyncWarning on next step()
// =========================================================================
{
  const modes = ["arcade", "rhythm", "roguelite", "hallucination"];
  for (const mode of modes) {
    const sim = makeDenseCloudSim(mode, 0.96);
    if (mode === "roguelite") {
      sim.relics.push({ id: "glass_sync", tag: "glass_sync", desc: "" });
    }
    sim.invuln = 2.0;
    sim.overSyncWarning = true;
    const preR = sim.R;
    sim.triggerBeatBlast({ distSec: 0.2, signedSec: 0.2 }); // OFF_BEAT during overSyncWarning => SAFETY_VENT (0.20)
    const rAfterBlast = sim.R;
    assert.ok(rAfterBlast < preR - 0.30, `47b [${mode}]: expected substantial safety vent drop (${preR} -> ${rAfterBlast})`);

    // Advance 1 fixed physics frame (16.67ms)
    sim.step(FIXED_DT);
    const rNextFrame = sim.R;
    const jump = Math.abs(rNextFrame - rAfterBlast);
    assert.ok(
      jump < 0.06,
      `47b [${mode}]: R jumped abnormally on next frame after dense-cloud blast (${rAfterBlast} -> ${rNextFrame}, jump=${jump})`
    );
    assert.equal(
      sim.overSyncWarning,
      false,
      `47b [${mode}]: overSyncWarning re-triggered on next frame after emergency safety vent (R=${rNextFrame})`
    );
  }
  console.log("[PASS] Suite 47b: 16.67ms next-frame persistence across all 4 modes — zero overload bounce-back");
}

// =========================================================================
// Suite 47c: Spatial physics impulse and hit scoring remain 100% intact
// =========================================================================
{
  const sim = makeDenseCloudSim("arcade", 0.85);
  const scoreBefore = sim.score;
  sim.triggerBeatBlast({ distSec: 0.01, signedSec: 0.01 }); // PERFECT
  let pushedCount = 0;
  let totalSpeed = 0;
  for (let i = 0; i < N; i++) {
    const spd = Math.hypot(sim.pvx[i], sim.pvy[i]);
    if (spd > 50) pushedCount++;
    totalSpeed += spd;
  }
  assert.equal(pushedCount, N, `47c: expected all ${N} clustered particles pushed outward, got ${pushedCount}`);
  assert.ok(totalSpeed / N > 250, `47c: expected strong mean outward impulse > 250, got ${(totalSpeed / N).toFixed(1)}`);
  assert.ok(sim.score > scoreBefore + 100, `47c: expected hitCount score increment (${scoreBefore} -> ${sim.score})`);
  console.log("[PASS] Suite 47c: Spatial velocity impulse & hit-count scoring fully intact");
}

// =========================================================================
// Suite 47d: Static SSOT contract in src/core/simulation.js
// =========================================================================
{
  const simSrc = fs.readFileSync(path.join(rootDir, "src/core/simulation.js"), "utf8");
  assert.ok(
    !simSrc.includes("this.pth[i] += Math.PI * (0.4 + Math.random() * 0.6)"),
    "47d: residual random phase scramble line must be removed from triggerBeatBlast()"
  );
  assert.ok(
    simSrc.includes("this.scatterPhase(targetR, true)"),
    "47d: scatterPhase(targetR, true) must remain the sole beat-blast phase-vent SSOT"
  );
  console.log("[PASS] Suite 47d: Static SSOT contract verified in src/core/simulation.js");
}

// =========================================================================
// Suite 47e: Version sync across sw.js, package.json, README.md
// =========================================================================
{
  const swSrc = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  const pkgSrc = fs.readFileSync(path.join(rootDir, "package.json"), "utf8");
  const readmeSrc = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");

  assert.ok(swSrc.includes('CACHE_NAME = "dream-heresy132-v1.48.0"'), "47e: sw.js CACHE_NAME must be v1.48.0");
  assert.ok(pkgSrc.includes('"version": "1.48.0"'), "47e: package.json version must be 1.48.0");
  assert.ok(readmeSrc.includes("### v1.48.0"), "47e: README.md must contain ### v1.48.0 changelog");
  console.log("[PASS] Suite 47e: Version sync verified (v1.48.0)");
}

console.log("\nALL v1.48.0 VERIFICATION SUITES (47a-47e) PASSED (5/5)!");
