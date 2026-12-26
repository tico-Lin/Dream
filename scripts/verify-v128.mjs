/**
 * Standalone Suite 27 headless verification for v1.28.0:
 * Eye-Safe Comfort Mode Full Canvas & HUD Color Palette SSOT + Zero-GC globalAlpha Rendering.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GameSimulation } from "../src/core/simulation.js";
import { CanvasRenderer } from "../src/render/canvas-renderer.js";
import {
  COMFORT_PALETTES,
  getComfortScales,
  resolveComfortColor,
} from "../src/platform/comfort.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const FORBIDDEN_COMFORT_HEX = new Set([
  "#FF2A2A",
  "#FF2A4A",
  "#FF2A55",
  "#FF3B3B",
  "#F8FFFF",
  "#FFFFFF",
  "#00FFD1",
]);

function makeSpyCanvas() {
  const usedFillStyles = [];
  const usedStrokeStyles = [];
  let currentFill = "";
  let currentStroke = "";
  let currentAlpha = 1;
  const ctx = {
    get fillStyle() {
      return currentFill;
    },
    set fillStyle(v) {
      currentFill = String(v);
    },
    get strokeStyle() {
      return currentStroke;
    },
    set strokeStyle(v) {
      currentStroke = String(v);
    },
    get globalAlpha() {
      return currentAlpha;
    },
    set globalAlpha(v) {
      currentAlpha = v;
    },
    lineWidth: 1,
    lineCap: "butt",
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    save() {},
    restore() {
      currentAlpha = 1;
    },
    setTransform() {},
    translate() {},
    rotate() {},
    scale() {},
    transform() {},
    setLineDash() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    rect() {},
    roundRect() {},
    drawImage() {},
    fillRect() {
      usedFillStyles.push(currentFill);
    },
    fill() {
      usedFillStyles.push(currentFill);
    },
    stroke() {
      usedStrokeStyles.push(currentStroke);
    },
    strokeRect() {
      usedStrokeStyles.push(currentStroke);
    },
    fillText() {
      usedFillStyles.push(currentFill);
    },
  };
  return {
    canvas: {
      width: 1280,
      height: 720,
      getContext: () => ctx,
    },
    ctx,
    usedFillStyles,
    usedStrokeStyles,
  };
}

function buildStressSim(modeId = "hallucination") {
  const sim = new GameSimulation({ width: 1280, height: 720, modeId });
  sim.startRun(modeId, 132);
  sim.state = "BOSS";
  sim.boss.active = true;
  sim.boss.phase = 3;
  sim.boss.x = 640;
  sim.boss.y = 280;
  sim.boss.hp = 400;
  sim.boss.maxHp = 1000;
  sim.boss.flash = 0;
  sim.boss.vulnerable = true;
  sim.boss.devourPending = true;
  sim.boss.devourTelegraphTimer = 0.25;
  sim.aiWarnTimer = 0.5;
  sim.aiWarnType = "pull";
  sim.bossParry = { active: true, pipsRemaining: 2, timer: 0.4, duration: 0.9 };
  sim.parryInRange = true;
  sim.overSyncWarning = true;
  sim.R = 0.92;
  sim.invuln = 0.4;
  sim.resumeCountdown = 0.6;
  sim.mx = 640;
  sim.my = 420;

  if (sim.hallucination) {
    sim.hallucination.spores.fill(0.8);
    sim.hallucination.invertCore = true;
    sim.hallucination.vacuumSilent = true;
    sim.hallucination.phantom.active = true;
    sim.hallucination.phantom.btn = 0;
    sim.hallucination.phantom.x = 580;
    sim.hallucination.phantom.y = 400;
  }

  sim.bullets.push(
    { x: 500, y: 300, vx: 0, vy: 0, r: 8, color: "#FF2A2A" },
    { x: 520, y: 300, vx: 0, vy: 0, r: 8, color: "#FF3B3B" },
    { x: 540, y: 300, vx: 0, vy: 0, r: 8, color: "#FF2A4A" }
  );
  sim.rings.push(
    { x: 600, y: 360, r: 40, maxR: 120, life: 0.8, color: "#00FFD1" },
    { x: 600, y: 360, r: 50, maxR: 120, life: 0.8, color: "#FF2A2A" }
  );
  sim.elife[0] = 0.9;
  sim.ecol[0] = "#FF2A2A";
  sim.ex[0] = 610;
  sim.ey[0] = 350;
  sim.elife[1] = 0.9;
  sim.ecol[1] = "#00FFD1";
  sim.ex[1] = 620;
  sim.ey[1] = 350;
  sim.floats.push(
    { x: 640, y: 300, vy: -20, text: "ALERT", color: "#FF2A2A", size: 16, life: 0.9 },
    { x: 640, y: 320, vy: -20, text: "SYNC", color: "#00FFD1", size: 16, life: 0.9 }
  );
  return sim;
}

// 27a. Frozen COMFORT_PALETTES SSOT & zero-GC resolveComfortColor
console.log("Suite 27a: COMFORT_PALETTES SSOT & resolveComfortColor...");
assert.ok(Object.isFrozen(COMFORT_PALETTES), "COMFORT_PALETTES must be frozen");
assert.ok(Object.isFrozen(COMFORT_PALETTES.normal), "normal palette must be frozen");
assert.ok(Object.isFrozen(COMFORT_PALETTES.comfort), "comfort palette must be frozen");
assert.equal(getComfortScales(false).palette, COMFORT_PALETTES.normal, "normal scale must expose normal palette singleton");
assert.equal(getComfortScales(true).palette, COMFORT_PALETTES.comfort, "comfort scale must expose comfort palette singleton");
assert.equal(resolveComfortColor("#FF2A2A", false), "#FF2A2A", "normal mode must preserve #FF2A2A");
assert.equal(resolveComfortColor("#00FFD1", false), "#00FFD1", "normal mode must preserve #00FFD1");
assert.equal(resolveComfortColor("#FF2A2A", true), "#FF8A65", "comfort mode must remap #FF2A2A to warm coral");
assert.equal(resolveComfortColor("#FF3B3B", true), "#FF8A65", "comfort mode must remap #FF3B3B to warm coral");
assert.equal(resolveComfortColor("#FF2A4A", true), "#FF8A65", "comfort mode must remap #FF2A4A to warm coral");
assert.equal(resolveComfortColor("#00FFD1", true), "#4ECDC4", "comfort mode must remap #00FFD1 to desaturated mint");
assert.equal(resolveComfortColor("#F8FFFF", true), "#FFE8A3", "comfort mode must remap #F8FFFF to warm cream");
assert.equal(resolveComfortColor("#FFD166", true), "#FFD166", "comfort mode must keep warm gold unchanged");

// 27b. Comfort Mode full-canvas render audit: zero high-stimulus glare leak + globalAlpha restored
console.log("Suite 27b: Comfort Mode full-canvas zero glare leak...");
{
  const spy = makeSpyCanvas();
  const renderer = new CanvasRenderer(spy.canvas);
  renderer.setComfortMode(true);
  const sim = buildStressSim("hallucination");
  const bp = { index: 1, beatInBar: 1, frac: 0.02, distSec: 0.01 };

  // Pass 1: bossParry active + invuln > 0
  renderer.render(sim, bp, false);
  assert.equal(spy.ctx.globalAlpha, 1, "globalAlpha must be restored to 1 after render (pass 1)");

  // Pass 2: aiWarnTimer active (no bossParry) + invuln === 0 (invertCore path) + boss.flash > 0
  sim.bossParry.active = false;
  sim.invuln = 0;
  sim.boss.flash = 0.2;
  renderer.render(sim, { index: 2, beatInBar: 2, frac: 0.4, distSec: 0.2 }, false);
  assert.equal(spy.ctx.globalAlpha, 1, "globalAlpha must be restored to 1 after render (pass 2)");

  // Pass 3: default cursorCore (invertCore = false) + ACT2 resonance nodes
  sim.hallucination.invertCore = false;
  sim.state = "ACT2";
  sim.boss.active = false;
  sim.nodes = [{ x: 640, y: 400, hp: 50, maxHp: 100, flash: 0.3 }];
  renderer.render(sim, { index: 3, beatInBar: 3, frac: 0.5, distSec: 0.2 }, false);
  assert.equal(spy.ctx.globalAlpha, 1, "globalAlpha must be restored to 1 after render (pass 3)");

  const allStyles = [...spy.usedFillStyles, ...spy.usedStrokeStyles];
  assert.ok(allStyles.length > 40, "Stress render must record substantial draw calls");

  for (const s of allStyles) {
    const upper = s.toUpperCase();
    assert.equal(
      FORBIDDEN_COMFORT_HEX.has(upper),
      false,
      `Comfort mode leaked high-stimulus hex color: ${s}`
    );
    assert.equal(
      upper.includes("RGBA(255, 42,"),
      false,
      `Comfort mode leaked high-stimulus red rgba color: ${s}`
    );
    assert.equal(
      upper.includes("RGBA(0, 255, 209,"),
      false,
      `Comfort mode leaked neon cyan rgba color: ${s}`
    );
  }
  assert.ok(allStyles.includes("#FF8A65"), "Comfort mode must render warm coral #FF8A65");
  assert.ok(allStyles.includes("#E89B72"), "Comfort mode must render warm amber-coral #E89B72");
  assert.ok(allStyles.includes("#4ECDC4"), "Comfort mode must render eye-safe mint #4ECDC4");
  assert.ok(allStyles.includes("#FFE8A3"), "Comfort mode must render warm cream #FFE8A3");
}

// 27c. Normal Mode regression check: original cyberpunk neon palette preserved
console.log("Suite 27c: Normal Mode neon palette preserved...");
{
  const spy = makeSpyCanvas();
  const renderer = new CanvasRenderer(spy.canvas);
  renderer.setComfortMode(false);
  const sim = buildStressSim("hallucination");
  renderer.render(sim, { index: 1, beatInBar: 1, frac: 0.4, distSec: 0.2 }, false);
  const allStyles = [...spy.usedFillStyles, ...spy.usedStrokeStyles];
  assert.ok(allStyles.includes("#FF2A2A"), "Normal mode must preserve #FF2A2A");
  assert.ok(allStyles.includes("#FF2A4A"), "Normal mode must preserve #FF2A4A");
  assert.ok(allStyles.includes("#00FFD1"), "Normal mode must preserve #00FFD1");
  assert.ok(allStyles.includes("#F8FFFF"), "Normal mode must preserve #F8FFFF");
}

// 27d. Zero-GC static contracts on canvas-renderer.js & hud.js comfort palette wiring
console.log("Suite 27d: Static zero-GC & HUD comfort palette contracts...");
{
  const renderSrc = fs.readFileSync(path.join(rootDir, "src/render/canvas-renderer.js"), "utf8");
  assert.equal(
    renderSrc.includes("rgba(255, 42, 85,"),
    false,
    "Spore grid must not allocate per-cell rgba(255, 42, 85, ...) strings"
  );
  assert.equal(
    renderSrc.includes("rgba(255, 42, 42, ${"),
    false,
    "P3 astrolabe must not allocate per-frame rgba(255, 42, 42, ...) strings"
  );
  assert.equal(
    renderSrc.includes("rgba(255, 42, 74, ${"),
    false,
    "P3 devour beam must not allocate per-frame rgba(255, 42, 74, ...) strings"
  );
  assert.ok(
    renderSrc.includes("resolveComfortColor("),
    "CanvasRenderer must route dynamic entity colors through resolveComfortColor()"
  );

  const hudSrc = fs.readFileSync(path.join(rootDir, "src/platform/hud.js"), "utf8");
  assert.ok(
    hudSrc.includes('from "./comfort.js"'),
    "hud.js must import getComfortScales from comfort.js"
  );
  assert.ok(
    hudSrc.includes("pal.cyan") && hudSrc.includes("pal.dangerWarn"),
    "hud.js must apply comfort palette to calibration pulse and defeat title"
  );
}

// 27e. Version sync check (sw.js & package.json)
console.log("Suite 27e: PWA sw.js & package.json v1.28.0 version sync...");
{
  const swSrc = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  assert.ok(swSrc.includes('CACHE_NAME = "dream-heresy132-v1.28.0"'), "sw.js must bump to v1.28.0");
  assert.equal(pkg.version, "1.28.0", "package.json must bump to 1.28.0");
}

console.log("✅ Suite 27 (v1.28.0 Comfort Mode Palette SSOT & Zero-GC globalAlpha) ALL PASSED!");
