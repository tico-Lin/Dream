#!/usr/bin/env node
/**
 * Dream (HERESY-132) — v1.60.0 Headless Verification Suite (Suite 59a–59e)
 * Verifies 60Hz Kuramoto 132-particle same-color draw-call batching (132 -> 1 or 3),
 * moveTo subpath isolation, 256-ember pool fillStyle state deduplication,
 * comfort-mode compatibility, and version/UI contracts.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GameSimulation } from "../src/core/simulation.js";
import { CanvasRenderer, PARTICLE_FACTION_COLORS } from "../src/render/canvas-renderer.js";
import { N, MAX_EMBERS } from "../src/core/constants.js";
import { getComfortScales, resolveComfortColor } from "../src/platform/comfort.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function createMockCanvas() {
  const ops = [];
  let _fillStyle = "";
  let _strokeStyle = "";
  let fillStyleSets = 0;

  const ctx = {
    get fillStyle() {
      return _fillStyle;
    },
    set fillStyle(val) {
      _fillStyle = val;
      fillStyleSets++;
      ops.push({ op: "fillStyle", val });
    },
    get strokeStyle() {
      return _strokeStyle;
    },
    set strokeStyle(val) {
      _strokeStyle = val;
    },
    lineWidth: 1,
    globalAlpha: 1,
    font: "",
    textAlign: "",
    textBaseline: "",
    shadowBlur: 0,
    shadowColor: "",
    setTransform() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    clearRect() {},
    fillRect(x, y, w, h) {
      ops.push({ op: "fillRect", x, y, w, h, fillStyle: _fillStyle });
    },
    strokeRect() {},
    beginPath() {
      ops.push({ op: "beginPath" });
    },
    closePath() {},
    moveTo(x, y) {
      ops.push({ op: "moveTo", x, y });
    },
    lineTo() {},
    arc(x, y, r, s, e) {
      ops.push({ op: "arc", x, y, r, s, e, fillStyle: _fillStyle });
    },
    fill() {
      ops.push({ op: "fill", fillStyle: _fillStyle });
    },
    stroke() {},
    fillText() {},
    strokeText() {},
    setLineDash() {},
    createRadialGradient() {
      return { addColorStop() {} };
    },
    createLinearGradient() {
      return { addColorStop() {} };
    },
    measureText() {
      return { width: 10 };
    },
  };

  const canvas = {
    width: 960,
    height: 600,
    style: {},
    getContext() {
      return ctx;
    },
  };

  return {
    canvas,
    ctx,
    ops,
    getFillStyleSets: () => fillStyleSets,
    reset() {
      ops.length = 0;
      fillStyleSets = 0;
      _fillStyle = "";
    },
  };
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ✔ ${name}`);
}

console.log("=== Dream v1.60.0 Verification Suite (59a–59e) ===");

// Suite 59a: Normal 3-faction state (R <= 0.72) batches 132 particles into <= 3 draw calls
test("59a. Normal 3-faction state batches 132 particles into exactly 3 fills with moveTo subpath isolation", () => {
  const mock = createMockCanvas();
  const renderer = new CanvasRenderer(mock.canvas);
  const sim = new GameSimulation({ width: 960, height: 600, modeId: "arcade" });
  sim.startRun("arcade");
  sim.R = 0.4;
  sim.elife.fill(0);
  sim.act1Targets.length = 0;

  mock.reset();
  renderer.render(sim, 0.25, 0);

  const particleArcs = mock.ops.filter(
    (o) => o.op === "arc" && o.r === 2.5 && PARTICLE_FACTION_COLORS.includes(o.fillStyle)
  );
  assert.equal(particleArcs.length, N, `Expected ${N} particle arcs, got ${particleArcs.length}`);

  const particleFills = mock.ops.filter(
    (o) => o.op === "fill" && PARTICLE_FACTION_COLORS.includes(o.fillStyle)
  );
  assert.equal(particleFills.length, 3, `Expected 3 batched faction fills (not 132), got ${particleFills.length}`);

  // Verify every particle arc is immediately preceded by moveTo(px + r, py)
  for (let i = 0; i < mock.ops.length; i++) {
    const cur = mock.ops[i];
    if (cur.op === "arc" && cur.r === 2.5 && PARTICLE_FACTION_COLORS.includes(cur.fillStyle)) {
      const prev = mock.ops[i - 1];
      assert.equal(prev?.op, "moveTo", "Each batched particle arc must be preceded by moveTo");
      assert.ok(Math.abs(prev.x - (cur.x + cur.r)) < 1e-6, "moveTo.x must equal arc.x + r");
      assert.ok(Math.abs(prev.y - cur.y) < 1e-6, "moveTo.y must equal arc.y");
    }
  }
});

// Suite 59b: High-energy hotGold (R > 0.72) and EXEC states batch 132 particles into 1 draw call
test("59b. hotGold (R > 0.72) and EXEC states batch all 132 particles into 1 draw call with exact radius & color", () => {
  const mock = createMockCanvas();
  const renderer = new CanvasRenderer(mock.canvas);
  const sim = new GameSimulation({ width: 960, height: 600, modeId: "arcade" });
  sim.startRun("arcade");
  sim.elife.fill(0);
  sim.act1Targets.length = 0;

  // hotGold branch
  sim.R = 0.82;
  mock.reset();
  renderer.render(sim, 0.25, 0);
  const hotArcs = mock.ops.filter((o) => o.op === "arc" && o.r === 2.5 && o.fillStyle === "#FFE082");
  const hotFills = mock.ops.filter((o) => o.op === "fill" && o.fillStyle === "#FFE082");
  assert.equal(hotArcs.length, N, `hotGold should draw all ${N} particles`);
  assert.equal(hotFills.length, 1, `hotGold should issue exactly 1 fill(), got ${hotFills.length}`);

  // EXEC branch
  sim.state = "EXEC";
  sim.R = 0.3;
  mock.reset();
  renderer.render(sim, 0.25, 0);
  const execArcs = mock.ops.filter((o) => o.op === "arc" && o.r === 3.2 && o.fillStyle === "#FFFFFF");
  const execFills = mock.ops.filter((o) => o.op === "fill" && o.fillStyle === "#FFFFFF");
  assert.equal(execArcs.length, N, `EXEC should draw all ${N} particles at r=3.2`);
  assert.equal(execFills.length, 1, `EXEC should issue exactly 1 fill(), got ${execFills.length}`);
});

// Suite 59c: 256-Ember pool fillStyle state deduplication (default & comfortMode)
test("59c. 256-ember pool deduplicates consecutive same-color fillStyle assignments in default & comfort modes", () => {
  const mock = createMockCanvas();
  const renderer = new CanvasRenderer(mock.canvas);
  const sim = new GameSimulation({ width: 960, height: 600, modeId: "arcade" });
  sim.startRun("arcade");
  sim.act1Targets.length = 0;
  sim.elife.fill(0);

  // Activate 60 consecutive embers with identical color "#FF2A2A"
  for (let i = 0; i < 60; i++) {
    sim.elife[i] = 0.8;
    sim.ex[i] = 100 + i * 2;
    sim.ey[i] = 200;
    sim.ecol[i] = "#FF2A2A";
  }

  mock.reset();
  renderer.render(sim, 0.25, 0);
  const emberRects = mock.ops.filter((o) => o.op === "fillRect" && o.w === 3 && o.h === 3);
  const emberColorSets = mock.ops.filter((o) => o.op === "fillStyle" && o.val === "#FF2A2A");
  assert.equal(emberRects.length, 60, "All 60 active embers must render");
  assert.equal(emberColorSets.length, 1, `Expected 1 fillStyle set for 60 identical embers, got ${emberColorSets.length}`);

  // Comfort mode: two distinct raw alert colors that map to the same resolved comfort color should also deduplicate
  renderer.setComfortMode(true);
  const mappedA = resolveComfortColor("#FF2A2A", true);
  const mappedB = resolveComfortColor("#FF3366", true);
  for (let i = 0; i < 30; i++) {
    sim.ecol[i] = "#FF2A2A";
    sim.ecol[30 + i] = "#FF3366";
  }
  mock.reset();
  renderer.render(sim, 0.25, 0);
  const comfortEmberRects = mock.ops.filter((o) => o.op === "fillRect" && o.w === 3 && o.h === 3);
  assert.equal(comfortEmberRects.length, 60, "All 60 comfort-mode embers must render");
  assert.equal(comfortEmberRects[0].fillStyle, mappedA, "First batch must use comfort-mapped color");
  assert.equal(comfortEmberRects[30].fillStyle, mappedB, "Second batch must use comfort-mapped color");
  if (mappedA === mappedB) {
    const comfortSets = mock.ops.filter((o) => o.op === "fillStyle" && o.val === mappedA);
    assert.equal(comfortSets.length, 1, "Identical resolved comfort color should deduplicate fillStyle");
  }
});

// Suite 59d: Empty faction bucket guard & standing all-ages contracts
test("59d. Empty faction bucket skips redundant fill(), comfort.shake === 0.15, and .safe-controls has 4 buttons", () => {
  const mock = createMockCanvas();
  const renderer = new CanvasRenderer(mock.canvas);
  const sim = new GameSimulation({ width: 960, height: 600, modeId: "arcade" });
  sim.startRun("arcade");
  sim.R = 0.35;
  sim.elife.fill(0);
  sim.pfac.fill(0); // Only faction 0 present

  mock.reset();
  renderer.render(sim, 0.25, 0);
  const factionFills = mock.ops.filter((o) => o.op === "fill" && PARTICLE_FACTION_COLORS.includes(o.fillStyle));
  assert.equal(factionFills.length, 1, "Empty faction buckets must skip fill() completely");
  assert.equal(factionFills[0].fillStyle, PARTICLE_FACTION_COLORS[0]);

  assert.equal(getComfortScales(true).shake, 0.15, "comfort.shake === 0.15 contract preserved");

  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const safeControlsMatch = html.match(/<div class="safe-controls">([\s\S]*?)<\/div>/);
  assert.ok(safeControlsMatch, ".safe-controls container must exist");
  const buttonMatches = safeControlsMatch[1].match(/<button\b/g) || [];
  assert.equal(buttonMatches.length, 4, `.safe-controls must strictly contain 4 buttons, found ${buttonMatches.length}`);
});

// Suite 59e: Version sync contract across package.json, sw.js, and README.md
test("59e. Version sync contract (package.json, sw.js, README.md all v1.60.0)", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");
  assert.equal(pkg.version, "1.60.0", "package.json version must be 1.60.0");
  assert.ok(sw.includes('dream-heresy132-v1.60.0'), "sw.js CACHE_NAME must be dream-heresy132-v1.60.0");
  assert.ok(readme.includes("### v1.60.0"), "README.md must include ### v1.60.0 changelog entry");
});

console.log(`ALL ${passed} v1.60.0 VERIFICATION SUITES PASSED!`);
