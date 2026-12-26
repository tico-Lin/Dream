/**
 * Suite 30 (v1.31.0) — Touch-Safe Judgment Float Placement & Top-Edge Auto-Flip:
 *  30a: computeBlastFloatY() desktop vs touch clearance beyond 33px touch R-arc
 *  30b: Top-edge auto-flip below cursor (CUE_TOP_SAFE_Y = 64) + 320px/NaN safety
 *  30c: GameSimulation touch judgment floats (PERFECT / GOOD / Safety Vent / Early-Late) clear thumb
 *  30d: Primary PERFECT + secondary Counter float (extraOffset=22) maintain zero vertical overlap
 *  30e: main.js sim.setTouchMode wiring & v1.31.0 PWA cache/package/README sync
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  BLAST_FLOAT_OFFSET_DESKTOP,
  BLAST_FLOAT_OFFSET_TOUCH,
  CUE_TOP_SAFE_Y,
  computeBlastFloatY,
} from "../src/core/constants.js";
import { GameSimulation } from "../src/core/simulation.js";
import { getCursorRingMetrics } from "../src/render/canvas-renderer.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

// =========================================================================
// 30a. computeBlastFloatY() Desktop vs Touch Clearance Beyond Touch R-Arc
// =========================================================================
{
  const touchMetrics = getCursorRingMetrics(true);
  assert.ok(
    BLAST_FLOAT_OFFSET_TOUCH > touchMetrics.rArcRadius + 16,
    `Touch float offset (${BLAST_FLOAT_OFFSET_TOUCH}) must clear 33px R-arc + margin`
  );
  assert.equal(computeBlastFloatY(360, 720, false, 0), 360 - BLAST_FLOAT_OFFSET_DESKTOP);
  assert.equal(computeBlastFloatY(360, 720, true, 0), 360 - BLAST_FLOAT_OFFSET_TOUCH);
  assert.equal(computeBlastFloatY(360, 720, true, 22), 360 - (BLAST_FLOAT_OFFSET_TOUCH + 22));

  console.log("[verify-v131] 30a DESKTOP VS TOUCH FLOAT CLEARANCE PASS");
}

// =========================================================================
// 30b. Top-Edge Auto-Flip Below Cursor & 320px / NaN Resilience
// =========================================================================
{
  // Touch near top edge (my = 80): above = 24 < 64 -> flips below to 80 + 56 = 136
  const flippedTouch = computeBlastFloatY(80, 667, true, 0);
  assert.equal(flippedTouch, 80 + BLAST_FLOAT_OFFSET_TOUCH, "Touch near top edge flips cleanly below cursor");
  assert.ok(flippedTouch >= CUE_TOP_SAFE_Y && flippedTouch <= 667 - 28);

  // Desktop near top edge (my = 70): above = 44 < 64 -> flips below to 70 + 26 = 96
  const flippedDesk = computeBlastFloatY(70, 720, false, 0);
  assert.equal(flippedDesk, 70 + BLAST_FLOAT_OFFSET_DESKTOP, "Desktop near top edge flips cleanly below cursor");

  // 320px tiny viewport & NaN inputs stay finite and within safe bounds
  const tinyY = computeBlastFloatY(72, 320, true, 0);
  assert.ok(Number.isFinite(tinyY) && tinyY >= CUE_TOP_SAFE_Y && tinyY <= 320 - 28);
  const nanY = computeBlastFloatY(NaN, NaN, true, NaN);
  assert.ok(Number.isFinite(nanY) && nanY >= CUE_TOP_SAFE_Y);

  console.log("[verify-v131] 30b TOP-EDGE AUTO-FLIP & NARROW/NAN SAFETY PASS");
}

// =========================================================================
// 30c. GameSimulation Touch Mode Judgment & Warmup Floats Clear Thumb
// =========================================================================
{
  const sim = new GameSimulation({ width: 390, height: 844, modeId: "arcade" });
  sim.startRun("arcade");
  sim.setTouchMode(true);
  assert.equal(sim.touchInput, true);

  // Mid-screen touch PERFECT clears 33px R-arc by >= 56px
  sim.setPointer(195, 420);
  sim.floats.length = 0;
  sim.blastCd = 0;
  assert.equal(sim.triggerBeatBlast({ distSec: 0.01, signedSec: 0.01 }), "PERFECT");
  const perfFloat = sim.floats.find((f) => f.text.includes("PERFECT"));
  assert.ok(perfFloat, "PERFECT float emitted");
  assert.equal(perfFloat.y, 420 - BLAST_FLOAT_OFFSET_TOUCH, "Touch PERFECT clears finger & R-arc");

  // Top-edge touch early OFF-BEAT flips below cursor instead of clamping onto finger
  sim.warmupBeats = 10;
  sim.warmupBlasted = true;
  sim.overSyncWarning = false;
  sim.setPointer(195, 76);
  sim.floats.length = 0;
  sim.blastCd = 0;
  sim.hitstop = 0;
  assert.equal(sim.triggerBeatBlast({ distSec: 0.2, signedSec: -0.2 }), "MISS");
  const earlyFloat = sim.floats.find((f) => f.text === "◀ 太早");
  assert.ok(earlyFloat, "Early OFF-BEAT float emitted");
  assert.equal(earlyFloat.y, 76 + BLAST_FLOAT_OFFSET_TOUCH, "Top-edge touch early hint flips below finger");

  // Touch Safety Vent clears finger
  sim.overSyncWarning = true;
  sim.setPointer(195, 400);
  sim.floats.length = 0;
  sim.blastCd = 0;
  sim.hitstop = 0;
  sim.triggerBeatBlast({ distSec: 0.22, signedSec: 0.22 });
  const ventFloat = sim.floats.find((f) => f.text === "✓ 安全洩壓");
  assert.ok(ventFloat && ventFloat.y === 400 - BLAST_FLOAT_OFFSET_TOUCH, "Touch safety vent float clears finger");

  console.log("[verify-v131] 30c SIMULATION TOUCH JUDGMENT FLOAT CLEARANCE PASS");
}

// =========================================================================
// 30d. Primary PERFECT + Secondary Counter Float Zero Vertical Overlap
// =========================================================================
{
  const sim = new GameSimulation({ width: 390, height: 844, modeId: "arcade" });
  sim.startRun("arcade");
  sim.setTouchMode(true);
  sim.setPointer(195, 420);
  sim.R = 0.72;
  sim.bullets = [
    { x: 210, y: 420, vx: 0, vy: 0, r: 6, color: "#FFB703" },
    { x: 180, y: 420, vx: 0, vy: 0, r: 6, color: "#FFB703" },
  ];
  sim.floats.length = 0;
  sim.blastCd = 0;
  sim.triggerBeatBlast({ distSec: 0.01, signedSec: 0.01 });

  const perfFloat = sim.floats.find((f) => f.text.includes("PERFECT"));
  const counterFloat = sim.floats.find((f) => f.text.includes("反擊 ×2"));
  assert.ok(perfFloat && counterFloat, "Both PERFECT and Counter floats emitted");
  assert.ok(
    Math.abs(perfFloat.y - counterFloat.y) >= 20,
    `Primary (${perfFloat.y}) and secondary (${counterFloat.y}) floats must not collide`
  );

  console.log("[verify-v131] 30d PRIMARY & SECONDARY FLOAT ZERO OVERLAP PASS");
}

// =========================================================================
// 30e. main.js Touch Wiring & v1.31.0 Version / PWA Cache Sync
// =========================================================================
{
  const mainSrc = fs.readFileSync(path.join(rootDir, "src/main.js"), "utf8");
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  const sw = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  const readme = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");

  assert.ok(mainSrc.includes("sim.setTouchMode(isTouch)"), "main.js must forward onPointerMode to sim.setTouchMode");
  assert.equal(pkg.version, "1.31.0", "package.json version must be 1.31.0");
  assert.ok(sw.includes('"dream-heresy132-v1.31.0"'), "sw.js CACHE_NAME must be dream-heresy132-v1.31.0");
  assert.ok(readme.includes("### v1.31.0"), "README.md must document v1.31.0");

  console.log("[verify-v131] 30e MAIN WIRING & VERSION SYNC PASS");
}

console.log("[verify-v131] ALL 5/5 v1.31.0 TOUCH-SAFE JUDGMENT FLOAT CHECKS PASSED!");
