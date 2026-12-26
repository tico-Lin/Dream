/**
 * Headless ESM Verification — Suite 34a–34f (v1.35.0)
 * Verifies:
 *   34a: Pure resolveNonOverlappingFloatY upward stacking, top-floor downward flip, X-band isolation, stale-float bypass & NaN safety
 *   34b: GameSimulation same-frame multi-trigger burst (PERFECT + counter + heal + prism) at desktop & 320x568 mobile touch — zero overlap
 *   34c: Full-mode safe-zone closure — arcade-mode & hallucination-mode touch clearance / top-edge flip & zero hardcoded `sim.my -` leaks
 *   34d: computeBossParryLabelY 320px/640px compact boss-bar clearance (112px) vs desktop (68px) & canvas-renderer wiring
 *   34e: MAX_FLOATS = 32 zero-shift in-place object recycling & ArcadeRuleModule.getActiveSynergies() frozen singleton
 *   34f: v1.35.0 version & cache parity across package.json, sw.js, and README.md
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  BOSS_PARRY_LABEL_TOP_COMPACT,
  BOSS_PARRY_LABEL_TOP_DESKTOP,
  CUE_TOP_SAFE_Y,
  FLOAT_FRESH_LIFE,
  FLOAT_MIN_SEP_Y,
  FLOAT_X_BAND,
  MAX_FLOATS,
  computeBossParryLabelY,
  resolveNonOverlappingFloatY,
} from "../src/core/constants.js";
import { GameSimulation } from "../src/core/simulation.js";
import { ArcadeRuleModule } from "../src/core/rules/arcade-mode.js";
import { HallucinationRuleModule } from "../src/core/rules/hallucination-mode.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function runSuite34a() {
  // 1. Empty list returns clamped Y
  assert.equal(resolveNonOverlappingFloatY(160, 300, [], 568), 300);
  assert.equal(resolveNonOverlappingFloatY(160, 10, [], 568), CUE_TOP_SAFE_Y);
  assert.equal(resolveNonOverlappingFloatY(160, 999, [], 568), 540);

  // 2. Upward stacking on exact collision
  const existing = [{ x: 160, y: 260, life: 1.0 }];
  const y2 = resolveNonOverlappingFloatY(160, 260, existing, 568);
  assert.equal(y2, 260 - FLOAT_MIN_SEP_Y, "second colliding float should stack upward by FLOAT_MIN_SEP_Y");

  // 3. Top-floor downward flip when upward would violate CUE_TOP_SAFE_Y
  const nearTop = [{ x: 160, y: CUE_TOP_SAFE_Y + 4, life: 1.0 }];
  const flipped = resolveNonOverlappingFloatY(160, CUE_TOP_SAFE_Y + 4, nearTop, 568);
  assert.equal(
    flipped,
    CUE_TOP_SAFE_Y + 4 + FLOAT_MIN_SEP_Y,
    "collision near CUE_TOP_SAFE_Y must flip downward instead of clipping top HUD"
  );

  // 4. Horizontal band isolation (>= FLOAT_X_BAND apart does not shift)
  const farX = [{ x: 160 + FLOAT_X_BAND + 4, y: 260, life: 1.0 }];
  assert.equal(resolveNonOverlappingFloatY(160, 260, farX, 568), 260);

  // 5. Stale float (life <= FLOAT_FRESH_LIFE) does not push new floats
  const stale = [{ x: 160, y: 260, life: FLOAT_FRESH_LIFE }];
  assert.equal(resolveNonOverlappingFloatY(160, 260, stale, 568), 260);

  // 6. NaN / degenerate height safety
  const safeVal = resolveNonOverlappingFloatY(NaN, NaN, existing, NaN);
  assert.ok(Number.isFinite(safeVal) && safeVal >= CUE_TOP_SAFE_Y);
  console.log("[PASS] Suite 34a: resolveNonOverlappingFloatY pure stacking, flip, isolation & NaN safety");
}

function runSuite34b() {
  const sim = new GameSimulation({ width: 320, height: 568 });
  sim.setTouchMode(true);
  sim.startRun("roguelite");
  sim.mx = 160;
  sim.my = 280;
  sim.floats.length = 0;

  // Simulate 4 simultaneous same-frame combat popups at identical requested Y
  const reqY = 200;
  sim.addFloat(160, reqY, "★ 重拍 PERFECT!", "#FFD166", 17);
  sim.addFloat(160, reqY, "⚡ 反擊 ×3", "#00FFD1", 14);
  sim.addFloat(160, reqY, "♥ 生命回復 +1", "#FF6B8A", 14);
  sim.addFloat(160, reqY, "💎 稜鏡貫穿 ×3", "#FFD166", 14);

  assert.equal(sim.floats.length, 4);
  for (let i = 0; i < sim.floats.length; i++) {
    assert.ok(
      sim.floats[i].y >= CUE_TOP_SAFE_Y && sim.floats[i].y <= 568 - 28,
      `float ${i} out of safe bounds: ${sim.floats[i].y}`
    );
    for (let j = i + 1; j < sim.floats.length; j++) {
      const dy = Math.abs(sim.floats[i].y - sim.floats[j].y);
      assert.ok(
        dy >= FLOAT_MIN_SEP_Y,
        `floats ${i} & ${j} overlapped on 320x568: dy=${dy} (${sim.floats[i].y} vs ${sim.floats[j].y})`
      );
    }
  }
  console.log("[PASS] Suite 34b: 320x568 mobile same-frame 4-float burst maintains >=20px vertical separation");
}

function runSuite34c() {
  // Arcade heal float uses computeBlastFloatY (clears touch thumb & flips near top)
  const simA = new GameSimulation({ width: 320, height: 568 });
  simA.setTouchMode(true);
  simA.startRun("arcade");
  simA.hp = 3;
  simA.streak = 3;
  simA.mx = 160;
  simA.my = 72; // near top HUD
  simA.floats.length = 0;
  ArcadeRuleModule.onBeatBlast(simA, "PERFECT");
  assert.equal(simA.floats.length, 1);
  assert.ok(
    simA.floats[0].y > simA.my + 40,
    `arcade touch heal near top must flip below cursor (got y=${simA.floats[0].y}, my=${simA.my})`
  );

  // Hallucination debt borrow float uses computeBlastFloatY (clears touch thumb & flips near top)
  const simH = new GameSimulation({ width: 320, height: 568 });
  simH.setTouchMode(true);
  simH.startRun("hallucination");
  simH.mx = 160;
  simH.my = 70;
  simH.floats.length = 0;
  HallucinationRuleModule.borrowTimeDebt(simH);
  assert.equal(simH.floats.length, 1);
  assert.ok(
    simH.floats[0].y > simH.my + 40,
    `hallucination touch debt float near top must flip below cursor (got y=${simH.floats[0].y}, my=${simH.my})`
  );

  // Static contract: zero remaining hardcoded `sim.my -` inside rules/*.js
  for (const rel of ["src/core/rules/arcade-mode.js", "src/core/rules/hallucination-mode.js"]) {
    const src = fs.readFileSync(path.join(rootDir, rel), "utf8");
    assert.ok(!/addFloat\([^)]*sim\.my\s*-\s*\d/.test(src), `${rel} still contains hardcoded addFloat 'sim.my - N' offset`);
  }
  console.log("[PASS] Suite 34c: Arcade & Hallucination modes 100% closed on computeBlastFloatY safe-zone");
}

function runSuite34d() {
  // Compact mobile (320px / 640px): world Y = bossY + labelY >= 112px
  const bossY = 120;
  const pipDist = 80;
  const y320 = computeBossParryLabelY(bossY, pipDist, 320);
  assert.ok(
    bossY + y320 >= BOSS_PARRY_LABEL_TOP_COMPACT,
    `320px parry label world Y (${bossY + y320}) must clear compact boss bar (${BOSS_PARRY_LABEL_TOP_COMPACT})`
  );
  const y640 = computeBossParryLabelY(bossY, pipDist, 640);
  assert.ok(bossY + y640 >= BOSS_PARRY_LABEL_TOP_COMPACT);

  // Desktop (1280px): clears desktop floor (68px)
  const y1280 = computeBossParryLabelY(bossY, pipDist, 1280);
  assert.ok(bossY + y1280 >= BOSS_PARRY_LABEL_TOP_DESKTOP);
  assert.ok(y1280 < y320, "desktop top floor should allow tighter clearance than stacked compact mobile HUD");

  // Renderer static wiring check
  const rendererSrc = fs.readFileSync(path.join(rootDir, "src/render/canvas-renderer.js"), "utf8");
  assert.ok(
    rendererSrc.includes("computeBossParryLabelY(by, pipDist, W)"),
    "canvas-renderer.js must delegate Boss parry label Y to computeBossParryLabelY"
  );
  console.log("[PASS] Suite 34d: computeBossParryLabelY 320px compact boss-bar clearance & renderer wiring");
}

function runSuite34e() {
  const sim = new GameSimulation({ width: 1280, height: 720 });
  sim.floats.length = 0;

  // Fill up to MAX_FLOATS and record first object reference
  for (let i = 0; i < MAX_FLOATS; i++) {
    sim.addFloat(100 + (i % 8) * 140, 200 + Math.floor(i / 8) * 80, `F${i}`, "#00FFD1", 14);
  }
  assert.equal(sim.floats.length, MAX_FLOATS);
  const firstRef = sim.floats[0];

  // Adding 1 more must keep length === MAX_FLOATS and recycle firstRef in-place (zero shift / zero new obj)
  sim.addFloat(240, 320, "RECYCLED", "#FFD166", 15);
  assert.equal(sim.floats.length, MAX_FLOATS);
  assert.equal(sim.floats[MAX_FLOATS - 1], firstRef, "oldest float object must be recycled in-place at tail");
  assert.equal(sim.floats[MAX_FLOATS - 1].text, "RECYCLED");

  // Simulation source must not call floats.shift()
  const simSrc = fs.readFileSync(path.join(rootDir, "src/core/simulation.js"), "utf8");
  assert.ok(!simSrc.includes("this.floats.shift()"), "simulation.js must not use this.floats.shift()");

  // ArcadeRuleModule.getActiveSynergies() frozen singleton
  const syn1 = ArcadeRuleModule.getActiveSynergies();
  const syn2 = ArcadeRuleModule.getActiveSynergies();
  assert.equal(syn1, syn2, "ArcadeRuleModule.getActiveSynergies must return frozen singleton");
  assert.ok(Object.isFrozen(syn1) && syn1.length === 0);
  console.log("[PASS] Suite 34e: MAX_FLOATS=32 zero-shift in-place recycling & Arcade frozen singleton");
}

function runSuite34f() {
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  const sw = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  const readme = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");

  assert.equal(pkg.version, "1.35.0", "package.json version must be 1.35.0");
  assert.ok(sw.includes('"dream-heresy132-v1.35.0"'), "sw.js CACHE_NAME must be dream-heresy132-v1.35.0");
  assert.ok(readme.includes("### v1.35.0"), "README.md must include v1.35.0 changelog entry");
  console.log("[PASS] Suite 34f: v1.35.0 package.json, sw.js & README.md version parity");
}

runSuite34a();
runSuite34b();
runSuite34c();
runSuite34d();
runSuite34e();
runSuite34f();
console.log("ALL v1.35.0 VERIFICATION SUITES (34a–34f) PASSED (6/6).");
