/**
 * Suite 28 (v1.29.0) — Top Safe-Zone Geometry Alignment Verification:
 *  28a: Overload cue ("放開洩壓！") top-edge auto-flip & zero cursor-halo overlap (desktop & touch)
 *  28b: Hysteresis deadband anti-flicker stability & zero-GC reusable output object
 *  28c: Boss P3 uiShards 3-site SSOT alignment (spawn / resize / step) on 320px narrow phones
 *  28d: Eye-safe Comfort Mode palette & globalAlpha hygiene during flipped overload cue
 *  28e: Version & PWA cache sync (v1.29.0)
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  FIXED_DT,
  SHARD_W,
  SHARD_H,
  SHARD_MARGIN_X,
  SHARD_TOP_SAFE_Y,
  SHARD_BOTTOM_SAFE_Y,
  CUE_TOP_SAFE_Y,
  CUE_BOTTOM_SAFE_Y,
  CUE_FLIP_HYSTERESIS_PX,
} from "../src/core/constants.js";
import { GameSimulation } from "../src/core/simulation.js";
import {
  CanvasRenderer,
  getCursorRingMetrics,
  computeOverloadCuePlacement,
} from "../src/render/canvas-renderer.js";
import { COMFORT_PALETTES } from "../src/platform/comfort.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function createSpyCanvas(width = 320, height = 568) {
  const texts = [];
  const styles = [];
  const ctx = {
    globalAlpha: 1,
    strokeStyle: "#000000",
    fillStyle: "#000000",
    lineWidth: 1,
    lineCap: "butt",
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    setTransform() {},
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    rect() {},
    roundRect() {},
    clip() {},
    translate() {},
    rotate() {},
    scale() {},
    transform() {},
    setLineDash() {},
    fillRect() {
      styles.push(String(this.fillStyle));
    },
    strokeRect() {
      styles.push(String(this.strokeStyle));
    },
    clearRect() {},
    fill() {
      styles.push(String(this.fillStyle));
    },
    stroke() {
      styles.push(String(this.strokeStyle));
    },
    fillText(text, x, y) {
      texts.push({ text: String(text), x, y, fillStyle: String(this.fillStyle) });
      styles.push(String(this.fillStyle));
    },
    strokeText() {},
    measureText(t) {
      return { width: String(t).length * 10 };
    },
    createRadialGradient() {
      return { addColorStop() {} };
    },
    createLinearGradient() {
      return { addColorStop() {} };
    },
    drawImage() {},
  };
  return {
    canvas: { width, height, getContext: () => ctx },
    ctx,
    texts,
    styles,
  };
}

// =========================================================================
// 28a. Overload Cue Top-Edge Auto-Flip & Zero Cursor-Halo Overlap
// =========================================================================
{
  const sweepY = [0, 20, 40, 64, 80, 96, 100, 114, 120, 360];
  const viewports = [
    { W: 320, H: 568 },
    { W: 1280, H: 720 },
  ];

  for (const { W, H } of viewports) {
    for (const touchInput of [false, true]) {
      const metrics = getCursorRingMetrics(touchInput);
      const outerHaloR = metrics.rArcRadius + 3.5;

      for (const my of sweepY) {
        const { canvas, texts } = createSpyCanvas(W, H);
        const renderer = new CanvasRenderer(canvas);
        renderer.resize(W, H, 1);
        renderer.setTouchMode(touchInput);

        const sim = new GameSimulation({ width: W, height: H, modeId: "arcade" });
        sim.startRun("arcade");
        sim.mx = my === 20 ? 10 : W * 0.5;
        sim.my = my;
        sim.R = 0.85;
        sim.overSyncWarning = true;

        renderer.render(sim, { phase: 0.25, distSec: 0.1, signedSec: 0.1 });
        const cue = texts.find((t) => t.text === "放開洩壓！");
        assert.ok(cue, `W=${W}, touch=${touchInput}, my=${my}: overload cue must render`);
        assert.ok(cue.x >= 48 && cue.x <= W - 48, `Cue X=${cue.x} must stay within [48, ${W - 48}]`);
        assert.ok(
          cue.y >= CUE_TOP_SAFE_Y && cue.y <= H - CUE_BOTTOM_SAFE_Y,
          `Cue Y=${cue.y} must stay within [${CUE_TOP_SAFE_Y}, ${H - CUE_BOTTOM_SAFE_Y}]`
        );

        // Verify zero vertical overlap with outer warning halo [my - outerHaloR, my + outerHaloR]
        // Canvas alphabetic text sits roughly [cue.y - 12, cue.y]
        const textTop = cue.y - 12;
        const textBottom = cue.y;
        const clearsAbove = textBottom <= my - outerHaloR - 8;
        const clearsBelow = textTop >= my + outerHaloR + 8;
        assert.ok(
          clearsAbove || clearsBelow,
          `W=${W}, touch=${touchInput}, my=${my}: cue [${textTop}, ${textBottom}] overlapped halo [${my - outerHaloR}, ${my + outerHaloR}]`
        );

        // Verify expected direction when starting unflipped
        if (my - metrics.cueOffset < CUE_TOP_SAFE_Y) {
          assert.ok(clearsBelow, `touch=${touchInput}, my=${my}: must flip cleanly below cursor`);
        } else {
          assert.ok(clearsAbove, `touch=${touchInput}, my=${my}: must remain cleanly above cursor`);
        }
      }
    }
  }

  // Same my=100 differentiates desktop (above: 100-33=67 >= 64) vs touch (below: 100-51=49 < 64)
  const desk100 = computeOverloadCuePlacement(160, 100, 320, 568, getCursorRingMetrics(false).cueOffset, false);
  const touch100 = computeOverloadCuePlacement(160, 100, 320, 568, getCursorRingMetrics(true).cueOffset, false);
  assert.equal(desk100.flippedBelow, false, "Desktop at my=100 has enough room above");
  assert.equal(touch100.flippedBelow, true, "Touch at my=100 must flip below to avoid top HUD/finger");

  // Short viewport bottom-edge guard (H=320, my=310)
  const shortBottom = computeOverloadCuePlacement(160, 310, 320, 320, getCursorRingMetrics(true).cueOffset, true);
  assert.equal(shortBottom.flippedBelow, false, "Near bottom edge must flip back above");
  assert.ok(shortBottom.y <= 320 - CUE_BOTTOM_SAFE_Y && shortBottom.y >= CUE_TOP_SAFE_Y, "Short viewport bottom guard");

  console.log("[verify-v129] 28a OVERLOAD CUE AUTO-FLIP & ZERO HALO OVERLAP PASS");
}

// =========================================================================
// 28b. Hysteresis Anti-Flicker Deadband & Zero-GC Output Reuse
// =========================================================================
{
  const cueOffset = getCursorRingMetrics(true).cueOffset; // 51
  const out = { x: 0, y: 0, flippedBelow: false };

  // 1. Enter top zone (my=114 -> aboveY=63 < 64) -> flips below
  const r1 = computeOverloadCuePlacement(160, 114, 320, 568, cueOffset, out.flippedBelow, out);
  assert.equal(r1, out, "computeOverloadCuePlacement must reuse caller-provided out object (zero-GC)");
  assert.equal(out.flippedBelow, true, "my=114 triggers flip below");

  // 2. Micro-jitter inside hysteresis deadband (aboveY in [64, 87] => my in [115, 138]) -> MUST NOT flip-flop!
  for (const jitterY of [115, 116, 120, 128, 135, 138, 115, 125]) {
    computeOverloadCuePlacement(160, jitterY, 320, 568, cueOffset, out.flippedBelow, out);
    assert.equal(
      out.flippedBelow,
      true,
      `Hysteresis deadband must keep cue flipped below at my=${jitterY} (aboveY=${jitterY - cueOffset} < ${CUE_TOP_SAFE_Y + CUE_FLIP_HYSTERESIS_PX})`
    );
  }

  // 3. Exit deadband (my=139 -> aboveY=88 >= 64 + 24) -> cleanly returns above
  computeOverloadCuePlacement(160, 139, 320, 568, cueOffset, out.flippedBelow, out);
  assert.equal(out.flippedBelow, false, "Leaving hysteresis deadband at my=139 must return cue above");

  // 4. Renderer resets flippedBelow when overSyncWarning clears
  const { canvas } = createSpyCanvas(320, 568);
  const renderer = new CanvasRenderer(canvas);
  renderer.resize(320, 568, 1);
  renderer.setTouchMode(true);
  const sim = new GameSimulation({ width: 320, height: 568, modeId: "arcade" });
  sim.startRun("arcade");
  sim.mx = 160;
  sim.my = 100;
  sim.R = 0.85;
  sim.overSyncWarning = true;
  renderer.render(sim, { phase: 0.2, distSec: 0.1, signedSec: 0.1 });
  assert.equal(renderer._cuePlacement.flippedBelow, true, "Renderer latches flippedBelow while overSyncWarning active");
  sim.overSyncWarning = false;
  renderer.render(sim, { phase: 0.2, distSec: 0.1, signedSec: 0.1 });
  assert.equal(renderer._cuePlacement.flippedBelow, false, "Renderer resets flippedBelow once overSyncWarning clears");

  console.log("[verify-v129] 28b HYSTERESIS ANTI-FLICKER & ZERO-GC REUSE PASS");
}

// =========================================================================
// 28c. Boss P3 uiShards 3-Site SSOT Alignment (Spawn / Resize / Step)
// =========================================================================
{
  assert.equal(SHARD_W, 96, "SHARD_W SSOT = 96");
  assert.equal(SHARD_H, 34, "SHARD_H SSOT = 34");
  assert.equal(SHARD_MARGIN_X, 54, "SHARD_MARGIN_X SSOT = 54 (half-width 48 + 6px)");
  assert.equal(SHARD_TOP_SAFE_Y, 64, "SHARD_TOP_SAFE_Y SSOT = 64");
  assert.equal(SHARD_BOTTOM_SAFE_Y, 24, "SHARD_BOTTOM_SAFE_Y SSOT = 24");

  for (const { W, H } of [
    { W: 320, H: 568 },
    { W: 375, H: 667 },
    { W: 1280, H: 720 },
  ]) {
    const sim = new GameSimulation({ width: W, height: H, modeId: "arcade" });
    sim.startRun("arcade");
    sim.enterBoss();
    sim._completeBossPhase3Devour();

    assert.equal(sim.uiShards.length, 4, "Boss P3 must spawn 4 uiShards");
    for (const sh of sim.uiShards) {
      assert.equal(sh.w, SHARD_W, "Shard width must use SHARD_W");
      assert.equal(sh.h, SHARD_H, "Shard height must use SHARD_H");
      assert.ok(sh.x >= SHARD_MARGIN_X && sh.x <= W - SHARD_MARGIN_X, `Spawn x=${sh.x} in [${SHARD_MARGIN_X}, ${W - SHARD_MARGIN_X}]`);
      assert.ok(sh.y >= SHARD_TOP_SAFE_Y && sh.y <= H - SHARD_BOTTOM_SAFE_Y, `Spawn y=${sh.y} in [${SHARD_TOP_SAFE_Y}, ${H - SHARD_BOTTOM_SAFE_Y}]`);
      assert.ok(sh.x - sh.w * 0.5 >= 0 && sh.x + sh.w * 0.5 <= W, `Spawn 96px shard must not clip horizontally on W=${W}`);
    }

    // Compare resize() clamp vs step() bounce clamp on all 4 walls
    const sResize = new GameSimulation({ width: W, height: H, modeId: "arcade" });
    sResize.startRun("arcade");
    sResize.enterBoss();
    sResize._completeBossPhase3Devour();
    sResize.uiShards[0].x = -50;
    sResize.uiShards[0].y = -50;
    sResize.uiShards[1].x = W + 50;
    sResize.uiShards[1].y = H + 50;
    sResize.resize(W, H);

    const sStep = new GameSimulation({ width: W, height: H, modeId: "arcade" });
    sStep.startRun("arcade");
    sStep.enterBoss();
    sStep._completeBossPhase3Devour();
    sStep.uiShards[0].x = SHARD_MARGIN_X - 10;
    sStep.uiShards[0].y = SHARD_TOP_SAFE_Y - 10;
    sStep.uiShards[0].vx = -100;
    sStep.uiShards[0].vy = -100;
    sStep.uiShards[1].x = W - SHARD_MARGIN_X + 10;
    sStep.uiShards[1].y = H - SHARD_BOTTOM_SAFE_Y + 10;
    sStep.uiShards[1].vx = 100;
    sStep.uiShards[1].vy = 100;
    sStep.boss.phase = 3;
    sStep.hitstop = 0;
    sStep.step(FIXED_DT);

    assert.equal(sResize.uiShards[0].x, sStep.uiShards[0].x, "Left wall SSOT must match between resize() and step()");
    assert.equal(sResize.uiShards[0].y, sStep.uiShards[0].y, "Top wall SSOT must match between resize() and step()");
    assert.equal(sResize.uiShards[1].x, sStep.uiShards[1].x, "Right wall SSOT must match between resize() and step()");
    assert.equal(sResize.uiShards[1].y, sStep.uiShards[1].y, "Bottom wall SSOT must match between resize() and step()");
  }

  // Extreme narrow viewport guard (no NaN or inverted bounds)
  const tiny = new GameSimulation({ width: 100, height: 80, modeId: "arcade" });
  tiny.startRun("arcade");
  tiny.enterBoss();
  tiny._completeBossPhase3Devour();
  tiny.resize(100, 80);
  tiny.boss.phase = 3;
  tiny.hitstop = 0;
  tiny.step(FIXED_DT);
  for (const sh of tiny.uiShards) {
    assert.ok(Number.isFinite(sh.x) && Number.isFinite(sh.y), "Extreme narrow viewport must remain finite");
  }

  console.log("[verify-v129] 28c BOSS P3 UISHARDS 3-SITE SSOT ALIGNMENT PASS");
}

// =========================================================================
// 28d. Comfort Mode Palette & globalAlpha Hygiene During Flipped Cue
// =========================================================================
{
  const { canvas, ctx, texts, styles } = createSpyCanvas(320, 568);
  const renderer = new CanvasRenderer(canvas);
  renderer.resize(320, 568, 1);
  renderer.setComfortMode(true);
  renderer.setTouchMode(true);

  const sim = new GameSimulation({ width: 320, height: 568, modeId: "arcade" });
  sim.startRun("arcade");
  sim.mx = 160;
  sim.my = 72;
  sim.R = 0.88;
  sim.overSyncWarning = true;

  renderer.render(sim, { phase: 0.25, distSec: 0.1, signedSec: 0.1 });
  const cue = texts.find((t) => t.text === "放開洩壓！");
  assert.ok(cue, "Comfort mode flipped cue must render");
  assert.equal(cue.fillStyle, COMFORT_PALETTES.comfort.dangerCue, "Flipped cue must use comfort dangerCue palette");
  assert.equal(ctx.globalAlpha, 1, "globalAlpha must be restored to 1 after render");
  for (const st of styles) {
    const up = st.toUpperCase();
    assert.ok(!up.includes("#FF2A2A") && !up.includes("#FFFFFF"), `Comfort mode leaked forbidden high-contrast color: ${st}`);
  }

  console.log("[verify-v129] 28d COMFORT MODE FLIPPED CUE HYGIENE PASS");
}

// =========================================================================
// 28e. Version & PWA Cache Sync (v1.29.0)
// =========================================================================
{
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  const sw = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  const readme = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");
  assert.equal(pkg.version, "1.29.0", "package.json version must be 1.29.0");
  assert.ok(sw.includes('"dream-heresy132-v1.29.0"'), "sw.js CACHE_NAME must be dream-heresy132-v1.29.0");
  assert.ok(readme.includes("### v1.29.0"), "README.md must document v1.29.0");

  console.log("[verify-v129] 28e VERSION & PWA CACHE SYNC PASS");
}

console.log("[verify-v129] ALL 5/5 v1.29.0 TOP SAFE-ZONE & SHARD SSOT CHECKS PASSED!");
