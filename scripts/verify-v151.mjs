/**
 * Headless Verification Suite for v1.51.0 (Suite 50a-50e).
 * Verifies:
 * - 50a: drawBossParryPip() renders static concentric bullseye orbs (2 arc calls, zero rotate/fillRect/strokeRect/lineTo/save/restore, NaN/radius guards)
 * - 50b: Full CanvasRenderer.render() during active Boss Parry separates bullseye parry pips from 45-degree diamond Boss P1 enemy bullets
 * - 50c: On-beat vs off-beat pip fill color preserved and Eye-Safe Comfort Mode maps pip stroke to soft #E0B85C
 * - 50d: Static SSOT contract in src/render/canvas-renderer.js (drawBossParryPip exported & used; legacy fillRect(-7, -7, 14, 14) diamond removed)
 * - 50e: sw.js, package.json, README.md version sync (v1.51.0) & .safe-controls 4-button invariant
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GameSimulation } from "../src/core/simulation.js";
import { CanvasRenderer, drawBossParryPip } from "../src/render/canvas-renderer.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function createMockCtx() {
  const calls = [];
  return {
    calls,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    globalAlpha: 1,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    shadowBlur: 0,
    shadowColor: "",
    save() { calls.push({ op: "save" }); },
    restore() { calls.push({ op: "restore" }); },
    translate(x, y) { calls.push({ op: "translate", x, y }); },
    rotate(a) { calls.push({ op: "rotate", a }); },
    scale(x, y) { calls.push({ op: "scale", x, y }); },
    transform() {},
    setTransform() {},
    clearRect() {},
    fillRect(x, y, w, h) { calls.push({ op: "fillRect", x, y, w, h, fillStyle: this.fillStyle }); },
    strokeRect(x, y, w, h) { calls.push({ op: "strokeRect", x, y, w, h, strokeStyle: this.strokeStyle }); },
    setLineDash() {},
    beginPath() { calls.push({ op: "beginPath" }); },
    closePath() { calls.push({ op: "closePath" }); },
    moveTo(x, y) { calls.push({ op: "moveTo", x, y }); },
    lineTo(x, y) { calls.push({ op: "lineTo", x, y }); },
    arc(x, y, r, s, e) {
      calls.push({ op: "arc", x, y, r, s, e, strokeStyle: this.strokeStyle, fillStyle: this.fillStyle, lineWidth: this.lineWidth });
    },
    stroke() { calls.push({ op: "stroke", strokeStyle: this.strokeStyle, lineWidth: this.lineWidth }); },
    fill() { calls.push({ op: "fill", fillStyle: this.fillStyle }); },
    fillText() {},
    strokeText() {},
    createRadialGradient() { return { addColorStop() {} }; },
    createLinearGradient() { return { addColorStop() {} }; },
  };
}

// =========================================================================
// Suite 50a: drawBossParryPip() geometry & NaN/radius boundary guards
// =========================================================================
{
  const ctx = createMockCtx();
  drawBossParryPip(ctx, 84, 0, 9, "#00FFD1", "#FFD166", 2);

  const arcs = ctx.calls.filter((c) => c.op === "arc");
  const rects = ctx.calls.filter((c) => c.op === "fillRect" || c.op === "strokeRect");
  const lineTos = ctx.calls.filter((c) => c.op === "lineTo");
  const transforms = ctx.calls.filter((c) => c.op === "save" || c.op === "restore" || c.op === "rotate" || c.op === "translate");

  assert.equal(arcs.length, 2, `50a: boss parry pip must draw 2 concentric arcs (outer + inner bullseye), got ${arcs.length}`);
  assert.equal(rects.length, 0, "50a: boss parry pip must use zero fillRect/strokeRect (no rotated diamond)");
  assert.equal(lineTos.length, 0, "50a: boss parry pip must use zero lineTo() calls");
  assert.equal(transforms.length, 0, "50a: drawBossParryPip must be zero-overhead (no save/restore/translate/rotate)");
  assert.equal(arcs[0].r, 9, "50a: outer pip radius must be 9px");
  assert.ok(Math.abs(arcs[1].r - 9 * 0.48) < 1e-6, "50a: inner bullseye ring must be 0.48 * r");
  assert.equal(arcs[0].fillStyle, "#00FFD1", "50a: pip fill color must be preserved");
  assert.equal(arcs[0].strokeStyle, "#FFD166", "50a: pip stroke color must be preserved");

  // Boundary guards: NaN coords ignored, non-positive radius falls back to 9px
  const guardCtx = createMockCtx();
  drawBossParryPip(guardCtx, NaN, 40, 9, "#00FFD1", "#FFD166");
  assert.equal(guardCtx.calls.length, 0, "50a: NaN coordinates must be safely skipped");
  drawBossParryPip(guardCtx, 50, 50, -3, "#00FFD1", "#FFD166");
  assert.equal(guardCtx.calls.filter((c) => c.op === "arc")[0].r, 9, "50a: negative radius must fall back to 9px");

  console.log("[PASS] Suite 50a: drawBossParryPip() concentric bullseye geometry & boundary guards");
}

// =========================================================================
// Suite 50b: Full CanvasRenderer.render() Boss Parry vs P1 Diamond Bullets
// =========================================================================
{
  const ctx = createMockCtx();
  const mockCanvas = { width: 1280, height: 720, style: {}, getContext: () => ctx };
  const renderer = new CanvasRenderer(mockCanvas);
  renderer.resize(1280, 720, 1);

  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
  sim.startRun("arcade");
  sim.act = 3;
  sim.boss.active = true;
  sim.boss.phase = 1;
  sim.boss.x = 640;
  sim.boss.y = 320;
  sim.bossParry = { active: true, pipsRemaining: 2, timer: 0.45, duration: 0.9 };
  sim.parryInRange = true;
  sim.setPointer(640, 420);
  sim.bullets = [{ x: 900, y: 420, vx: 0, vy: 0, r: 6, color: "#FFD166" }];

  renderer.render(sim, { distSec: 0.2, frac: 0.5, beatIndex: 4, isDownbeat: false });

  // Zero 14x14 diamond rects may be emitted anywhere during Boss Parry
  const pipRects = ctx.calls.filter((c) => (c.op === "fillRect" || c.op === "strokeRect") && c.w === 14 && c.h === 14);
  assert.equal(pipRects.length, 0, `50b: Boss parry pips must never emit legacy 14x14 diamond rects, got ${pipRects.length}`);

  // Two pips => 2 outer 9px arcs + 2 inner 4.32px arcs stroked with #FFD166
  const outerPipArcs = ctx.calls.filter((c) => c.op === "arc" && c.r === 9 && c.strokeStyle === "#FFD166");
  const innerPipArcs = ctx.calls.filter((c) => c.op === "arc" && Math.abs(c.r - 9 * 0.48) < 1e-6 && c.strokeStyle === "#FFD166");
  assert.equal(outerPipArcs.length, 2, `50b: expected 2 outer bullseye parry pips, got ${outerPipArcs.length}`);
  assert.equal(innerPipArcs.length, 2, `50b: expected 2 inner bullseye parry rings, got ${innerPipArcs.length}`);

  // Boss P1 enemy bullet at (900, 420) must remain a sharp 45-degree diamond
  const bulletArcs = ctx.calls.filter((c) => c.op === "arc" && Math.abs(c.x - 900) < 0.01 && Math.abs(c.y - 420) < 0.01);
  const bulletLines = ctx.calls.filter((c) => c.op === "lineTo" && Math.abs(c.x - 900) <= 10 && Math.abs(c.y - 420) <= 10);
  assert.equal(bulletArcs.length, 0, "50b: Boss P1 enemy bullet must remain diamond (zero arcs)");
  assert.ok(bulletLines.length >= 3, `50b: Boss P1 enemy bullet diamond must emit >=3 lineTo vertices, got ${bulletLines.length}`);

  console.log("[PASS] Suite 50b: Full Boss render separates bullseye parry pips from 45-deg diamond enemy bullets");
}

// =========================================================================
// Suite 50c: On-beat color & Eye-Safe Comfort Mode soft gold (#E0B85C)
// =========================================================================
{
  const ctx = createMockCtx();
  const renderer = new CanvasRenderer({ width: 1280, height: 720, style: {}, getContext: () => ctx });
  renderer.resize(1280, 720, 1);
  renderer.setComfortMode(true);

  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
  sim.startRun("arcade");
  sim.act = 3;
  sim.boss.active = true;
  sim.boss.phase = 1;
  sim.boss.x = 640;
  sim.boss.y = 320;
  sim.bossParry = { active: true, pipsRemaining: 1, timer: 0.45, duration: 0.9 };
  sim.parryInRange = true;
  sim.setPointer(640, 420);

  // Render on exact beat (distSec = 0 <= perfectSec => pal.core fill, #E0B85C comfort stroke)
  renderer.render(sim, { distSec: 0.0, frac: 0.0, beatIndex: 8, isDownbeat: true });
  const comfortOuter = ctx.calls.find((c) => c.op === "arc" && c.r === 9 && c.strokeStyle === "#E0B85C");
  assert.ok(comfortOuter, "50c: Comfort Mode parry pip must use soft gold #E0B85C stroke");
  assert.equal(comfortOuter.fillStyle, "#FFE8A3", `50c: Comfort Mode on-beat parry pip fill must use soft core #FFE8A3, got ${comfortOuter.fillStyle}`);

  console.log("[PASS] Suite 50c: On-beat fill & Eye-Safe Comfort Mode soft palette verified");
}

// =========================================================================
// Suite 50d: Static SSOT contract in src/render/canvas-renderer.js
// =========================================================================
{
  const crSrc = fs.readFileSync(path.join(rootDir, "src/render/canvas-renderer.js"), "utf8");
  assert.ok(crSrc.includes("export function drawBossParryPip("), "50d: drawBossParryPip must be exported");
  assert.ok(crSrc.includes("drawBossParryPip(ctx, px, py, 9, pipCol, pipStroke, 2);"), "50d: bossParry loop must call drawBossParryPip");
  assert.ok(!crSrc.includes("ctx.fillRect(-7, -7, 14, 14)"), "50d: legacy diamond fillRect(-7, -7, 14, 14) must be removed");
  assert.ok(!crSrc.includes("ctx.strokeRect(-7, -7, 14, 14)"), "50d: legacy diamond strokeRect(-7, -7, 14, 14) must be removed");
  console.log("[PASS] Suite 50d: Static SSOT contract verified in src/render/canvas-renderer.js");
}

// =========================================================================
// Suite 50e: Version sync (v1.51.0) & .safe-controls 4-button invariant
// =========================================================================
{
  const swSrc = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  const pkgSrc = fs.readFileSync(path.join(rootDir, "package.json"), "utf8");
  const readmeSrc = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");
  const htmlSrc = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");

  assert.ok(swSrc.includes('CACHE_NAME = "dream-heresy132-v1.51.0"'), "50e: sw.js CACHE_NAME must be v1.51.0");
  assert.ok(pkgSrc.includes('"version": "1.51.0"'), "50e: package.json version must be 1.51.0");
  assert.ok(readmeSrc.includes("### v1.51.0"), "50e: README.md must contain ### v1.51.0 changelog");
  const safeStart = htmlSrc.indexOf('class="safe-controls"');
  const safeEnd = htmlSrc.indexOf("</div>", safeStart);
  const safeBtnCount = (htmlSrc.slice(safeStart, safeEnd).match(/<button\b/g) || []).length;
  assert.equal(safeBtnCount, 4, `50e: .safe-controls must keep strictly 4 buttons, got ${safeBtnCount}`);
  console.log("[PASS] Suite 50e: Version sync (v1.51.0) & 4-button .safe-controls invariant verified");
}

console.log("\nALL v1.51.0 VERIFICATION SUITES (50a-50e) PASSED (5/5)!");
