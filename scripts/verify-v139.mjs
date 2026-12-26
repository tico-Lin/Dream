/**
 * Headless Verification Suite for v1.39.0 (Suites 38a–38f):
 * All-Ages Enemy Bullet Shape + High-Contrast Outline Double-Encoding & Complete Comfort Palette Coverage.
 * Zero external dependencies — pure Node.js ESM.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GameSimulation } from "../src/core/simulation.js";
import {
  CanvasRenderer,
  BULLET_DIAMOND_SCALE,
  BULLET_CORE_RATIO,
  BULLET_OUTLINE_COLOR,
  BULLET_OUTLINE_WIDTH,
  drawEnemyBullet,
} from "../src/render/canvas-renderer.js";
import { resolveComfortColor, COMFORT_PALETTES } from "../src/platform/comfort.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function createMockCtx() {
  const ops = [];
  const state = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineJoin: "miter",
    lineCap: "butt",
    globalAlpha: 1,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    shadowBlur: 0,
    shadowColor: "",
  };
  const ctx = {
    ops,
    get fillStyle() { return state.fillStyle; },
    set fillStyle(v) { state.fillStyle = v; },
    get strokeStyle() { return state.strokeStyle; },
    set strokeStyle(v) { state.strokeStyle = v; },
    get lineWidth() { return state.lineWidth; },
    set lineWidth(v) { state.lineWidth = v; },
    get lineJoin() { return state.lineJoin; },
    set lineJoin(v) { state.lineJoin = v; },
    get lineCap() { return state.lineCap; },
    set lineCap(v) { state.lineCap = v; },
    get globalAlpha() { return state.globalAlpha; },
    set globalAlpha(v) { state.globalAlpha = v; },
    get font() { return state.font; },
    set font(v) { state.font = v; },
    get textAlign() { return state.textAlign; },
    set textAlign(v) { state.textAlign = v; },
    get textBaseline() { return state.textBaseline; },
    set textBaseline(v) { state.textBaseline = v; },
    get shadowBlur() { return state.shadowBlur; },
    set shadowBlur(v) { state.shadowBlur = v; },
    get shadowColor() { return state.shadowColor; },
    set shadowColor(v) { state.shadowColor = v; },
    save() { ops.push({ op: "save" }); },
    restore() { ops.push({ op: "restore" }); },
    translate(x, y) { ops.push({ op: "translate", x, y }); },
    rotate(a) { ops.push({ op: "rotate", a }); },
    scale(x, y) { ops.push({ op: "scale", x, y }); },
    setTransform() {},
    clearRect() {},
    fillRect(x, y, w, h) { ops.push({ op: "fillRect", x, y, w, h, fillStyle: state.fillStyle }); },
    strokeRect() {},
    beginPath() { ops.push({ op: "beginPath" }); },
    closePath() { ops.push({ op: "closePath" }); },
    moveTo(x, y) { ops.push({ op: "moveTo", x, y }); },
    lineTo(x, y) { ops.push({ op: "lineTo", x, y }); },
    arc(x, y, r, s, e) { ops.push({ op: "arc", x, y, r, s, e, fillStyle: state.fillStyle }); },
    rect(x, y, w, h) { ops.push({ op: "rect", x, y, w, h }); },
    roundRect(x, y, w, h, r) { ops.push({ op: "roundRect", x, y, w, h, r }); },
    fill() { ops.push({ op: "fill", fillStyle: state.fillStyle }); },
    stroke() { ops.push({ op: "stroke", strokeStyle: state.strokeStyle, lineWidth: state.lineWidth, lineJoin: state.lineJoin }); },
    setLineDash() {},
    fillText() {},
    strokeText() {},
    measureText() { return { width: 40 }; },
    createRadialGradient() { return { addColorStop() {} }; },
    createLinearGradient() { return { addColorStop() {} }; },
  };
  return ctx;
}

// =========================================================================
// Suite 38a: Pure drawEnemyBullet geometry, equal-area diamond & edge guards
// =========================================================================
{
  assert.equal(BULLET_DIAMOND_SCALE, 1.25, "Equal-area diamond scale must be 1.25");
  assert.equal(BULLET_CORE_RATIO, 0.44, "Inner core diamond ratio must be 0.44");
  assert.equal(BULLET_OUTLINE_COLOR, "rgba(8, 8, 12, 0.92)");
  assert.equal(BULLET_OUTLINE_WIDTH, 1.75);

  const ctx = createMockCtx();
  ctx.strokeStyle = BULLET_OUTLINE_COLOR;
  ctx.lineWidth = BULLET_OUTLINE_WIDTH;
  ctx.lineJoin = "miter";

  drawEnemyBullet(ctx, 100, 200, 8, "#FF2A2A", "#FFFFFF");

  const d = 8 * BULLET_DIAMOND_SCALE; // 10
  const cd = d * BULLET_CORE_RATIO;   // 4.4

  assert.equal(ctx.ops.filter((o) => o.op === "arc").length, 0, "Enemy bullet must never draw circles");
  assert.equal(ctx.ops.filter((o) => o.op === "save" || o.op === "restore").length, 0, "Zero save/restore churn");
  assert.equal(ctx.ops.filter((o) => o.op === "closePath").length, 2, "Outer + inner diamond closed paths");

  const moves = ctx.ops.filter((o) => o.op === "moveTo");
  const lines = ctx.ops.filter((o) => o.op === "lineTo");
  assert.equal(moves.length, 2);
  assert.equal(lines.length, 6);

  // Outer diamond vertices: top, right, bottom, left
  assert.deepEqual({ x: moves[0].x, y: moves[0].y }, { x: 100, y: 200 - d });
  assert.deepEqual({ x: lines[0].x, y: lines[0].y }, { x: 100 + d, y: 200 });
  assert.deepEqual({ x: lines[1].x, y: lines[1].y }, { x: 100, y: 200 + d });
  assert.deepEqual({ x: lines[2].x, y: lines[2].y }, { x: 100 - d, y: 200 });

  // Inner core diamond vertices
  assert.deepEqual({ x: moves[1].x, y: moves[1].y }, { x: 100, y: 200 - cd });
  assert.deepEqual({ x: lines[3].x, y: lines[3].y }, { x: 100 + cd, y: 200 });

  const fills = ctx.ops.filter((o) => o.op === "fill");
  const strokes = ctx.ops.filter((o) => o.op === "stroke");
  assert.equal(fills.length, 2);
  assert.equal(fills[0].fillStyle, "#FF2A2A");
  assert.equal(fills[1].fillStyle, "#FFFFFF");
  assert.equal(strokes.length, 1);
  assert.equal(strokes[0].strokeStyle, BULLET_OUTLINE_COLOR);
  assert.equal(strokes[0].lineWidth, BULLET_OUTLINE_WIDTH);
  assert.equal(strokes[0].lineJoin, "miter");

  // Invalid / NaN / zero radius guards must safely no-op
  const badCtx = createMockCtx();
  drawEnemyBullet(badCtx, 100, 100, 0, "#FF2A2A", "#FFFFFF");
  drawEnemyBullet(badCtx, 100, 100, -5, "#FF2A2A", "#FFFFFF");
  drawEnemyBullet(badCtx, 100, 100, NaN, "#FF2A2A", "#FFFFFF");
  drawEnemyBullet(badCtx, NaN, 100, 6, "#FF2A2A", "#FFFFFF");
  drawEnemyBullet(badCtx, 100, Infinity, 6, "#FF2A2A", "#FFFFFF");
  assert.equal(badCtx.ops.length, 0, "Invalid bullet coordinates/radii must no-op safely");
  console.log("  [PASS] Suite 38a: drawEnemyBullet diamond geometry, dark outline & NaN guards");
}

// =========================================================================
// Suite 38b: CanvasRenderer.render() end-to-end double-encoding (Normal + Comfort)
// =========================================================================
{
  const mockCanvas = {
    width: 800,
    height: 600,
    getContext() { return createMockCtx(); },
  };
  const renderer = new CanvasRenderer(mockCanvas);
  renderer.width = 800;
  renderer.height = 600;

  const sim = new GameSimulation();
  sim.resize(800, 600);
  sim.startRun("arcade");
  sim.bullets.push(
    { x: 250, y: 260, vx: 0, vy: 0, r: 6, color: "#FFB703" },
    { x: 520, y: 310, vx: 0, vy: 0, r: 7, color: "#FF3B6B" }
  );

  // Normal mode render
  renderer.ctx = createMockCtx();
  renderer.setComfortMode(false);
  renderer.render(sim, { frac: 0, beatIndex: 0, barBeat: 0 }, false);
  const normalDiamondStrokes = renderer.ctx.ops.filter(
    (o) => o.op === "stroke" && o.strokeStyle === BULLET_OUTLINE_COLOR && o.lineWidth === BULLET_OUTLINE_WIDTH
  );
  assert.equal(normalDiamondStrokes.length, 2, "Both bullets must receive dark outline stroke in Normal Mode");
  const normalFillAmber = renderer.ctx.ops.filter((o) => o.op === "fill" && o.fillStyle === "#FFB703");
  const normalFillPink = renderer.ctx.ops.filter((o) => o.op === "fill" && o.fillStyle === "#FF3B6B");
  assert.ok(normalFillAmber.length >= 1, "Normal mode preserves #FFB703 bullet fill");
  assert.ok(normalFillPink.length >= 1, "Normal mode preserves #FF3B6B bullet fill");

  // Comfort mode render
  renderer.ctx = createMockCtx();
  renderer.setComfortMode(true);
  renderer.render(sim, { frac: 0, beatIndex: 0, barBeat: 0 }, false);
  const comfortDiamondStrokes = renderer.ctx.ops.filter(
    (o) => o.op === "stroke" && o.strokeStyle === BULLET_OUTLINE_COLOR && o.lineWidth === BULLET_OUTLINE_WIDTH
  );
  assert.equal(comfortDiamondStrokes.length, 2, "Both bullets must retain dark outline stroke in Comfort Mode");
  const comfortRawGlare = renderer.ctx.ops.filter(
    (o) => o.op === "fill" && (o.fillStyle === "#FFB703" || o.fillStyle === "#FF3B6B")
  );
  assert.equal(comfortRawGlare.length, 0, "Comfort mode must remap #FFB703 and #FF3B6B bullets");
  const comfortWarmAmber = renderer.ctx.ops.filter((o) => o.op === "fill" && o.fillStyle === "#E0B85C");
  const comfortWarmDanger = renderer.ctx.ops.filter((o) => o.op === "fill" && o.fillStyle === COMFORT_PALETTES.comfort.danger);
  assert.ok(comfortWarmAmber.length >= 1, "Comfort mode renders #FFB703 bullet as #E0B85C");
  assert.ok(comfortWarmDanger.length >= 1, "Comfort mode renders #FF3B6B bullet as soft coral danger");
  console.log("  [PASS] Suite 38b: CanvasRenderer.render() end-to-end diamond + comfort encoding");
}

// =========================================================================
// Suite 38c: resolveComfortColor complete enemy-bullet palette coverage
// =========================================================================
{
  const bulletPalette = ["#FF2A2A", "#FF2A4A", "#FF3B3B", "#FF3B6B", "#FF6B6B", "#FFB703", "#FFD166", "#00FFD1", "#4ECDC4"];
  for (const col of bulletPalette) {
    assert.equal(resolveComfortColor(col, false), col, `Normal mode passthrough for ${col}`);
  }
  assert.equal(resolveComfortColor("#FF3B6B", true), COMFORT_PALETTES.comfort.danger);
  assert.equal(resolveComfortColor("#FF6B6B", true), COMFORT_PALETTES.comfort.danger);
  assert.equal(resolveComfortColor("#FFB703", true), "#E0B85C");
  assert.equal(resolveComfortColor("#FFD166", true), "#E0B85C");
  assert.equal(resolveComfortColor("#00FFD1", true), COMFORT_PALETTES.comfort.cyan);
  console.log("  [PASS] Suite 38c: resolveComfortColor 100% enemy-bullet palette coverage");
}

// =========================================================================
// Suite 38d: 4-mode headless simulation bullet spawn compatibility
// =========================================================================
{
  for (const mode of ["arcade", "rhythm", "roguelite", "hallucination"]) {
    const sim = new GameSimulation();
    sim.resize(390, 844); // Mobile portrait
    sim.startRun(mode);
    for (let i = 0; i < 12; i++) {
      sim.onBeatTick(i, i % 4 === 0);
      sim.step(1 / 60);
    }
    for (const b of sim.bullets) {
      assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y) && b.r > 0, `${mode} bullet finite geometry`);
      const resolved = resolveComfortColor(b.color, true);
      assert.ok(typeof resolved === "string" && resolved.length > 0, `${mode} bullet comfort color valid`);
    }
  }
  console.log("  [PASS] Suite 38d: 4-mode headless bullet spawn & comfort compatibility");
}

// =========================================================================
// Suite 38e: Zero-GC hot-loop audit on canvas-renderer.js bullet section
// =========================================================================
{
  const rendererSrc = fs.readFileSync(path.join(rootDir, "src/render/canvas-renderer.js"), "utf8");
  const fnStart = rendererSrc.indexOf("export function drawEnemyBullet");
  const fnEnd = rendererSrc.indexOf("}", rendererSrc.indexOf("ctx.fill();", rendererSrc.indexOf("ctx.stroke();", fnStart))) + 1;
  const fnBody = rendererSrc.slice(fnStart, fnEnd);
  assert.ok(!fnBody.includes("save(") && !fnBody.includes("restore("), "drawEnemyBullet must not save/restore");
  assert.ok(!fnBody.includes("new ") && !fnBody.includes("["), "drawEnemyBullet must be zero-allocation");
  assert.ok(!fnBody.includes(".arc("), "drawEnemyBullet must not draw circles");
  console.log("  [PASS] Suite 38e: Zero-GC hot-loop audit passed");
}

// =========================================================================
// Suite 38f: Static v1.39.0 version, PWA cache, 4-button .safe-controls & README
// =========================================================================
{
  const swSrc = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  const htmlSrc = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");
  const readmeSrc = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");

  assert.ok(swSrc.includes('dream-heresy132-v1.39.0'), "sw.js cache must be v1.39.0");
  assert.equal(pkg.version, "1.39.0", "package.json version must be 1.39.0");
  assert.ok(readmeSrc.includes("### v1.39.0"), "README.md must include v1.39.0 changelog");

  const safeMatch = htmlSrc.match(/<div class="safe-controls">([\s\S]*?)<\/div>/);
  assert.ok(safeMatch, ".safe-controls container must exist");
  const btnCount = (safeMatch[1].match(/<button\b/g) || []).length;
  assert.equal(btnCount, 4, ".safe-controls must remain strictly 4 buttons");
  console.log("  [PASS] Suite 38f: Static v1.39.0 version, PWA cache & 4-button contract");
}

console.log("\nALL v1.39.0 VERIFICATION SUITES PASSED (6/6)!");
