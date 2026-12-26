/**
 * Suite 31 (v1.32.0) — Boss P3 Devour Telegraph State Machine & Anchor/Shard SSOT:
 *  31a: computeDevourAnchorCoords() zero-GC pre-allocated reuse, SHARD_TOP_SAFE_Y=64, 320px/NaN clamping
 *  31b: Boss P3 0.5s devour telegraph keeps boss.vulnerable=false, zero premature banner, 0.45x armor intact
 *  31c: Full P3 lifecycle — 4 shards spawn -> 3/4 broken stays armored -> 4/4 broken triggers vulnerable=true once
 *  31d: Mock Canvas2D devour beam moveTo() anchors match spawned uiShards 1:1 on desktop (1280x720) & 320px phone
 *  31e: v1.32.0 PWA cache / package.json / README.md version sync
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  FIXED_DT,
  SHARD_MARGIN_X,
  SHARD_TOP_SAFE_Y,
  SHARD_BOTTOM_SAFE_Y,
  computeDevourAnchorCoords,
} from "../src/core/constants.js";
import { GameSimulation } from "../src/core/simulation.js";
import { CanvasRenderer } from "../src/render/canvas-renderer.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

// =========================================================================
// 31a. computeDevourAnchorCoords() Zero-GC Reuse & Boundary Clamping
// =========================================================================
{
  const buf = [
    { x: 0, y: 0 },
    { x: 0, y: 0 },
    { x: 0, y: 0 },
    { x: 0, y: 0 },
  ];
  const out = computeDevourAnchorCoords(1280, 720, buf);
  assert.equal(out, buf, "Must mutate and return pre-allocated array (zero GC)");
  assert.equal(out[0].y, SHARD_TOP_SAFE_Y, "Top-left anchor must align with SHARD_TOP_SAFE_Y (64)");
  assert.equal(out[2].y, SHARD_TOP_SAFE_Y, "Top-right anchor must align with SHARD_TOP_SAFE_Y (64)");
  assert.equal(out[1].y, 74);
  assert.equal(out[3].y, 720 - 44);

  // 320px narrow phone & NaN inputs stay strictly within safe shard bounds
  const narrow = computeDevourAnchorCoords(320, 568, buf);
  for (let i = 0; i < 4; i++) {
    assert.ok(
      narrow[i].x >= SHARD_MARGIN_X && narrow[i].x <= 320 - SHARD_MARGIN_X,
      `Narrow anchor[${i}].x (${narrow[i].x}) must be clamped to [54, 266]`
    );
    assert.ok(
      narrow[i].y >= SHARD_TOP_SAFE_Y && narrow[i].y <= 568 - SHARD_BOTTOM_SAFE_Y,
      `Narrow anchor[${i}].y (${narrow[i].y}) must be clamped to [64, 544]`
    );
  }
  const nanOut = computeDevourAnchorCoords(NaN, NaN, buf);
  for (let i = 0; i < 4; i++) {
    assert.ok(Number.isFinite(nanOut[i].x) && Number.isFinite(nanOut[i].y), "NaN viewport must produce finite anchors");
  }

  console.log("[verify-v132] 31a DEVOUR ANCHOR SSOT & ZERO-GC CLAMPING PASS");
}

// =========================================================================
// 31b. Boss P3 0.5s Devour Telegraph Does NOT Prematurely Trigger Vulnerable
// =========================================================================
{
  const banners = [];
  const sim = new GameSimulation({
    width: 1280,
    height: 720,
    modeId: "arcade",
    onEvent(evt) {
      if (evt.type === "banner") banners.push(evt.tag);
    },
  });
  sim.startRun("arcade");
  sim.enterBoss();
  sim.boss.phase = 2;
  sim.boss.hp = sim.boss.maxHp * 0.31;
  sim.boss.shield = 0;
  banners.length = 0;

  // Cross 30% threshold -> enters P3 devourPending telegraph (0.5s)
  sim.damageBoss(sim.boss.maxHp * 0.02);
  assert.equal(sim.boss.phase, 3);
  assert.equal(sim.boss.devourPending, true);
  assert.equal(sim.boss.vulnerable, false);
  assert.equal(sim.uiShards.length, 0);

  // Step 29 frames (~0.483s < 0.5s): must stay armored with zero premature vulnerable banner
  for (let f = 0; f < 29; f++) {
    sim.step(FIXED_DT);
  }
  assert.equal(sim.boss.devourPending, true, "Still in 0.5s devour telegraph at frame 29");
  assert.equal(sim.boss.vulnerable, false, "Must NOT set boss.vulnerable=true during devourPending");
  assert.equal(
    banners.filter((t) => t.includes("護盾全破")).length,
    0,
    "Must NOT emit premature vulnerable banner during devourPending"
  );

  // Step 2 more frames to finish telegraph -> 4 shards spawn, STILL not vulnerable!
  sim.step(FIXED_DT);
  sim.step(FIXED_DT);
  assert.equal(sim.boss.devourPending, false, "Devour telegraph completed");
  assert.equal(sim.uiShards.length, 4, "4 UI shards spawned");
  assert.equal(sim.boss.vulnerable, false, "Boss stays armored while 4 shards are alive");
  assert.ok(banners.some((t) => t.includes("介面碎裂")), "Phase 3 shard banner emitted");
  assert.equal(
    banners.filter((t) => t.includes("護盾全破")).length,
    0,
    "No vulnerable banner while shards remain alive"
  );

  console.log("[verify-v132] 31b BOSS P3 TELEGRAPH NO PREMATURE VULNERABLE PASS");
}

// =========================================================================
// 31c. Full P3 Lifecycle: Vulnerable Flips ONLY After All 4 Shards Break
// =========================================================================
{
  const banners = [];
  const sim = new GameSimulation({
    width: 1280,
    height: 720,
    modeId: "arcade",
    onEvent(evt) {
      if (evt.type === "banner") banners.push(evt.tag);
    },
  });
  sim.startRun("arcade");
  sim.enterBoss();
  sim.triggerBossPhase3Devour();
  for (let f = 0; f < 36; f++) sim.step(FIXED_DT);
  assert.equal(sim.uiShards.length, 4);
  assert.equal(sim.boss.vulnerable, false);

  // Break 3 of 4 shards -> still NOT vulnerable
  sim.uiShards[0].alive = false;
  sim.uiShards[1].alive = false;
  sim.uiShards[2].alive = false;
  sim.step(FIXED_DT);
  assert.equal(sim.boss.vulnerable, false, "Boss stays armored with 1 shard alive");

  // Break the 4th shard -> flips to vulnerable=true and emits banner exactly once
  sim.uiShards[3].alive = false;
  sim.step(FIXED_DT);
  assert.equal(sim.boss.vulnerable, true, "Boss becomes vulnerable after all 4 shards break");
  assert.equal(
    banners.filter((t) => t.includes("護盾全破")).length,
    1,
    "Vulnerable banner emitted exactly once"
  );
  sim.step(FIXED_DT);
  assert.equal(
    banners.filter((t) => t.includes("護盾全破")).length,
    1,
    "Vulnerable banner must not re-emit on subsequent frames"
  );

  console.log("[verify-v132] 31c FULL P3 SHARD-BREAK VULNERABLE LIFECYCLE PASS");
}

// =========================================================================
// 31d. Mock Canvas2D: Devour Telegraph Beams Match Spawned uiShards 1:1
// =========================================================================
{
  function makeMockCtx() {
    const moveTos = [];
    const ctx = {
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      lineCap: "butt",
      font: "",
      textAlign: "left",
      textBaseline: "alphabetic",
      globalAlpha: 1,
      save() {},
      restore() {},
      setTransform() {},
      translate() {},
      rotate() {},
      scale() {},
      transform() {},
      beginPath() {},
      closePath() {},
      moveTo(x, y) {
        moveTos.push({ x, y });
      },
      lineTo() {},
      arc() {},
      rect() {},
      fillRect() {},
      strokeRect() {},
      fill() {},
      stroke() {},
      fillText() {},
      setLineDash() {},
      createRadialGradient() {
        return { addColorStop() {} };
      },
    };
    return { ctx, moveTos };
  }

  for (const [w, h] of [
    [1280, 720],
    [320, 568],
  ]) {
    const { ctx, moveTos } = makeMockCtx();
    const mockCanvas = { width: w, height: h, style: {}, getContext: () => ctx };
    const renderer = new CanvasRenderer(mockCanvas);
    renderer.resize(w, h, 1);

    const sim = new GameSimulation({ width: w, height: h, modeId: "arcade" });
    sim.startRun("arcade");
    sim.enterBoss();
    sim.triggerBossPhase3Devour();

    // Render during devourPending telegraph
    renderer.render(sim, { frac: 0.25, distSec: 0.1, isDownbeat: false }, false);
    const expectedAnchors = renderer._devourAnchors.map((a) => ({ x: a.x, y: a.y }));

    // Complete telegraph and compare spawned uiShards with beam origins
    sim._completeBossPhase3Devour();
    assert.equal(sim.uiShards.length, 4);
    for (let i = 0; i < 4; i++) {
      assert.ok(
        moveTos.some((pt) => Math.abs(pt.x - expectedAnchors[i].x) < 1e-6 && Math.abs(pt.y - expectedAnchors[i].y) < 1e-6),
        `Beam ${i} moveTo must originate from anchor (${expectedAnchors[i].x}, ${expectedAnchors[i].y}) on ${w}x${h}`
      );
      assert.equal(expectedAnchors[i].y, sim.uiShards[i].y, `Anchor[${i}].y must equal uiShard[${i}].y on ${w}x${h}`);
      assert.equal(expectedAnchors[i].x, sim.uiShards[i].x, `Anchor[${i}].x must equal uiShard[${i}].x on ${w}x${h}`);
    }
  }

  console.log("[verify-v132] 31d MOCK CANVAS2D TELEGRAPH BEAMS & SHARDS 1:1 SSOT PASS");
}

// =========================================================================
// 31e. Version & PWA Cache Sync (v1.32.0)
// =========================================================================
{
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  const sw = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  const readme = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");

  assert.equal(pkg.version, "1.32.0", "package.json version must be 1.32.0");
  assert.ok(sw.includes('"dream-heresy132-v1.32.0"'), "sw.js CACHE_NAME must be dream-heresy132-v1.32.0");
  assert.ok(readme.includes("### v1.32.0"), "README.md must document v1.32.0");

  console.log("[verify-v132] 31e VERSION & PWA CACHE SYNC PASS");
}

console.log("[verify-v132] ALL 5/5 v1.32.0 BOSS P3 TELEGRAPH & SSOT CHECKS PASSED!");
