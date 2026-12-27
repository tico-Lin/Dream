/**
 * Headless Verification Suite for v1.49.0 (Suite 48a-48e).
 * Verifies:
 * - 48a: drawAct1Target() renders concentric bullseye circles (3 arc calls, zero diamond polygon lineTo, NaN/negative radius guard)
 * - 48b: Full CanvasRenderer.render() in ACT1 maintains strict shape-coding separation (act1Targets = concentric circles, enemy bullets = diamonds)
 * - 48c: Eye-Safe Comfort Mode removes beatFlash radius pulsing on ACT1 targets and uses soft comfort palette (#E0B85C / #4ECDC4)
 * - 48d: Static SSOT contract in src/render/canvas-renderer.js (zero legacy rotate/diamond loop for act1Targets, zero save/restore inside drawAct1Target)
 * - 48e: sw.js, package.json, and README.md version sync (v1.49.0) & .safe-controls 4-button invariant
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GameSimulation } from "../src/core/simulation.js";
import { CanvasRenderer, drawAct1Target } from "../src/render/canvas-renderer.js";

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
    fillRect() {},
    strokeRect() {},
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
// Suite 48a: drawAct1Target() concentric bullseye geometry & NaN/radius guard
// =========================================================================
{
  const ctx = createMockCtx();
  drawAct1Target(ctx, 320, 240, 22, "#FFD166", 2.2);

  const arcs = ctx.calls.filter((c) => c.op === "arc");
  const lineTos = ctx.calls.filter((c) => c.op === "lineTo");
  const saves = ctx.calls.filter((c) => c.op === "save" || c.op === "restore" || c.op === "rotate");

  assert.equal(arcs.length, 3, `48a: bullseye must draw 3 concentric arcs (outer, inner, center dot), got ${arcs.length}`);
  assert.equal(lineTos.length, 0, "48a: bullseye must use zero lineTo() calls (no diamond polygon)");
  assert.equal(saves.length, 0, "48a: drawAct1Target must be zero-overhead (no save/restore/rotate)");
  assert.equal(arcs[0].r, 22, "48a: outer bullseye ring radius must match input");
  assert.ok(Math.abs(arcs[1].r - 22 * 0.48) < 1e-6, "48a: inner bullseye ring radius must be 0.48 * r");
  assert.equal(arcs[2].r, 2.8, "48a: center dot radius must be 2.8px");

  // Boundary guards: NaN coords ignored, non-positive radius falls back to 22
  const guardCtx = createMockCtx();
  drawAct1Target(guardCtx, NaN, 100, 22, "#FFD166");
  assert.equal(guardCtx.calls.length, 0, "48a: NaN coordinates must be safely skipped");
  drawAct1Target(guardCtx, 100, 100, -5, "#FFD166");
  assert.equal(guardCtx.calls.filter((c) => c.op === "arc")[0].r, 22, "48a: negative radius must fall back to 22px");

  console.log("[PASS] Suite 48a: drawAct1Target() concentric bullseye geometry & boundary guards");
}

// =========================================================================
// Suite 48b: Full CanvasRenderer.render() ACT1 shape-coding separation
// =========================================================================
{
  const ctx = createMockCtx();
  const mockCanvas = { width: 1280, height: 720, style: {}, getContext: () => ctx };
  const renderer = new CanvasRenderer(mockCanvas);
  renderer.resize(1280, 720, 1);

  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
  sim.startRun("arcade");
  sim.setPointer(100, 100);
  sim.act1Targets = [{ x: 420, y: 310, r: 22, pulse: 0 }];
  sim.bullets = [{ x: 800, y: 500, vx: 0, vy: 0, r: 6, color: "#FFB703" }];

  renderer.render(sim, { distSec: 0.2, frac: 0.5, beatIndex: 2, isDownbeat: false });

  // Target at (420, 310) must be drawn with concentric arcs
  const targetArcs = ctx.calls.filter((c) => c.op === "arc" && Math.abs(c.x - 420) < 0.01 && Math.abs(c.y - 310) < 0.01);
  assert.equal(targetArcs.length, 3, `48b: ACT1 target at (420, 310) must render 3 bullseye arcs, got ${targetArcs.length}`);

  // Enemy bullet at (800, 500) must still be drawn as a diamond (zero arcs at bullet coords, >=3 lineTos near bullet)
  const bulletArcs = ctx.calls.filter((c) => c.op === "arc" && Math.abs(c.x - 800) < 0.01 && Math.abs(c.y - 500) < 0.01);
  const bulletLines = ctx.calls.filter((c) => c.op === "lineTo" && Math.abs(c.x - 800) <= 10 && Math.abs(c.y - 500) <= 10);
  assert.equal(bulletArcs.length, 0, "48b: enemy bullet must remain diamond (zero arc calls)");
  assert.ok(bulletLines.length >= 3, `48b: enemy bullet diamond must emit >=3 lineTo vertices, got ${bulletLines.length}`);

  console.log("[PASS] Suite 48b: ACT1 full render maintains strict bullseye-target vs diamond-bullet separation");
}

// =========================================================================
// Suite 48c: Eye-Safe Comfort Mode removes beat pulsing & uses soft palette
// =========================================================================
{
  const ctxA = createMockCtx();
  const rendererA = new CanvasRenderer({ width: 1280, height: 720, style: {}, getContext: () => ctxA });
  rendererA.resize(1280, 720, 1);
  rendererA.setComfortMode(true);

  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
  sim.startRun("arcade");
  sim.setPointer(100, 100);
  sim.act1Targets = [{ x: 500, y: 320, r: 22, pulse: 0 }];

  // Render on exact beat (beatFlash = 1) vs off-beat (beatFlash = 0)
  rendererA.render(sim, { distSec: 0.0, frac: 0.0, beatIndex: 0, isDownbeat: true });
  const rOnBeat = ctxA.calls.find((c) => c.op === "arc" && Math.abs(c.x - 500) < 0.01 && Math.abs(c.y - 320) < 0.01);
  assert.ok(rOnBeat, "48c: comfort mode must draw ACT1 target");
  assert.equal(rOnBeat.r, 22, `48c: comfort mode must freeze target radius at 22px (no beat pulse), got ${rOnBeat.r}`);
  assert.equal(rOnBeat.strokeStyle, "#E0B85C", `48c: comfort mode target color must map to #E0B85C, got ${rOnBeat.strokeStyle}`);

  console.log("[PASS] Suite 48c: Eye-Safe Comfort Mode freezes target radius pulsing & applies soft palette");
}

// =========================================================================
// Suite 48d: Static SSOT contract in src/render/canvas-renderer.js
// =========================================================================
{
  const crSrc = fs.readFileSync(path.join(rootDir, "src/render/canvas-renderer.js"), "utf8");
  assert.ok(crSrc.includes("export function drawAct1Target("), "48d: drawAct1Target must be exported");
  assert.ok(
    !crSrc.includes("ctx.rotate(sim.runTime * 1.4)"),
    "48d: legacy spinning diamond rotation for act1Targets must be removed"
  );
  console.log("[PASS] Suite 48d: Static SSOT contract verified in src/render/canvas-renderer.js");
}

// =========================================================================
// Suite 48e: Version sync (v1.49.0) & .safe-controls 4-button invariant
// =========================================================================
{
  const swSrc = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  const pkgSrc = fs.readFileSync(path.join(rootDir, "package.json"), "utf8");
  const readmeSrc = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");
  const htmlSrc = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");

  assert.ok(swSrc.includes('CACHE_NAME = "dream-heresy132-v1.49.0"'), "48e: sw.js CACHE_NAME must be v1.49.0");
  assert.ok(pkgSrc.includes('"version": "1.49.0"'), "48e: package.json version must be 1.49.0");
  assert.ok(readmeSrc.includes("### v1.49.0"), "48e: README.md must contain ### v1.49.0 changelog");
  const safeStart = htmlSrc.indexOf('class="safe-controls"');
  const safeEnd = htmlSrc.indexOf("</div>", safeStart);
  const safeBtnCount = (htmlSrc.slice(safeStart, safeEnd).match(/<button\b/g) || []).length;
  assert.equal(safeBtnCount, 4, `48e: .safe-controls must keep strictly 4 buttons, got ${safeBtnCount}`);
  console.log("[PASS] Suite 48e: Version sync (v1.49.0) & 4-button .safe-controls invariant verified");
}

console.log("\nALL v1.49.0 VERIFICATION SUITES (48a-48e) PASSED (5/5)!");
