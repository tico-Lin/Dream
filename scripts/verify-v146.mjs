/**
 * Headless Verification Suite for v1.46.0 (Suite 45a-45e).
 * Verifies Complete Eye-Safe Comfort Palette SSOT across Boss P3 Canvas & DOM:
 * - 45a: Boss P3 UI armor shard Canvas2D fillStyle uses resolveComfortColor (#FF6B6B -> #FF8A65 in comfortMode)
 * - 45b: index.html has zero hardcoded neon inline colors on #multVal/#debtBtn/#streakLabel & keeps 4-button .safe-controls
 * - 45c: styles/main.css routes all neon hex tokens through :root CSS custom properties (zero raw neon leakage)
 * - 45d: body.comfort-mode CSS variable overrides align 1-to-1 with src/platform/comfort.js SSOT palette + softened glows
 * - 45e: sw.js, package.json, and README.md version sync (v1.46.0)
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GameSimulation } from "../src/core/simulation.js";
import { CanvasRenderer } from "../src/render/canvas-renderer.js";
import { COMFORT_PALETTES, resolveComfortColor } from "../src/platform/comfort.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function createMockCanvas() {
  const fillTexts = [];
  const ctx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    globalAlpha: 1,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    shadowBlur: 0,
    shadowColor: "",
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    setTransform() {},
    setLineDash() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    rect() {},
    roundRect() {},
    fill() {},
    stroke() {},
    fillRect() {},
    strokeRect() {},
    clearRect() {},
    drawImage() {},
    createRadialGradient() {
      return { addColorStop() {} };
    },
    createLinearGradient() {
      return { addColorStop() {} };
    },
    fillText(text, x, y) {
      fillTexts.push({ text: String(text), x, y, fillStyle: this.fillStyle });
    },
  };
  return {
    canvas: {
      width: 1280,
      height: 720,
      getContext() {
        return ctx;
      },
    },
    fillTexts,
  };
}

// =========================================================================
// Suite 45a: Boss P3 UI Armor Shard Canvas2D Comfort Mode Desaturation
// =========================================================================
{
  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
  sim.startRun("arcade");
  sim.state = "BOSS";
  sim.boss.active = true;
  sim.boss.phase = 3;
  sim.boss.devourPending = false;
  sim.uiShards = [
    { x: 420, y: 320, vx: 0, vy: 0, w: 92, h: 42, alive: true, word: "分數", label: "SCORE", counter: "碎數" },
  ];

  const bp = { index: 4, beatInBar: 0, isDownbeat: true, frac: 0.2, distSec: 0.09, signedSec: 0.09 };

  // Normal Mode: shard word remains vivid "#FF6B6B"
  const normalMock = createMockCanvas();
  const rendererNormal = new CanvasRenderer(normalMock.canvas);
  rendererNormal.resize(1280, 720, 1);
  rendererNormal.setComfortMode(false);
  rendererNormal.render(sim, bp, false);
  const normalShardText = normalMock.fillTexts.find((t) => t.text === "【分數】");
  assert.ok(normalShardText, "Normal Mode must render Boss P3 shard word 【分數】");
  assert.equal(normalShardText.fillStyle, "#FF6B6B", "Normal Mode Boss P3 shard word must preserve #FF6B6B");

  // Comfort Mode: shard word MUST remap via resolveComfortColor -> "#FF8A65"
  const comfortMock = createMockCanvas();
  const rendererComfort = new CanvasRenderer(comfortMock.canvas);
  rendererComfort.resize(1280, 720, 1);
  rendererComfort.setComfortMode(true);
  rendererComfort.render(sim, bp, false);
  const comfortShardText = comfortMock.fillTexts.find((t) => t.text === "【分數】");
  assert.ok(comfortShardText, "Comfort Mode must render Boss P3 shard word 【分數】");
  assert.equal(
    comfortShardText.fillStyle,
    resolveComfortColor("#FF6B6B", true),
    "Comfort Mode Boss P3 shard word must use resolveComfortColor('#FF6B6B', true)"
  );
  assert.equal(comfortShardText.fillStyle, COMFORT_PALETTES.comfort.danger, "Comfort Mode Boss P3 shard word must map to #FF8A65");
  assert.notEqual(comfortShardText.fillStyle, "#FF6B6B", "Comfort Mode must never emit raw neon #FF6B6B");

  console.log("[PASS] Suite 45a: Boss P3 UI shard Canvas2D comfort desaturation verified");
}

// =========================================================================
// Suite 45b: index.html Zero Inline Neon Colors & 4-Button .safe-controls
// =========================================================================
{
  const html = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");
  const multTag = html.match(/<span[^>]*id="multVal"[^>]*>/)?.[0] || "";
  const debtTag = html.match(/<button[^>]*id="debtBtn"[^>]*>/)?.[0] || "";
  const streakTag = html.match(/<span[^>]*id="streakLabel"[^>]*>/)?.[0] || "";

  assert.ok(multTag, "#multVal element must exist");
  assert.ok(debtTag, "#debtBtn element must exist");
  assert.ok(streakTag, "#streakLabel element must exist");

  assert.ok(!/#FFD166|#00FFD1|#FF2A4A|#FF2A2A|#FF4D6D/i.test(multTag), "#multVal must not hardcode inline neon colors");
  assert.ok(!/#FFD166|#00FFD1|#FF2A4A|#FF2A2A|#FF4D6D/i.test(debtTag), "#debtBtn must not hardcode inline neon colors");
  assert.ok(/display:\s*none/i.test(debtTag), "#debtBtn must preserve default style='display:none;'");
  assert.ok(!/#FFD166|#00FFD1|#FF2A4A|#FF2A2A|#FF4D6D/i.test(streakTag), "#streakLabel must not hardcode inline neon colors");

  const safeMatch = html.match(/<div class="safe-controls">([\s\S]*?)<\/div>/);
  assert.ok(safeMatch, ".safe-controls container must exist");
  const safeBtns = safeMatch[1].match(/<button\b/g) || [];
  assert.equal(safeBtns.length, 4, ".safe-controls must remain strictly 4 buttons");

  console.log("[PASS] Suite 45b: index.html zero inline neon hexes & 4-button .safe-controls verified");
}

// =========================================================================
// Suite 45c: styles/main.css :root SSOT & Zero Unmapped Neon Hexes
// =========================================================================
{
  const css = fs.readFileSync(path.join(rootDir, "styles/main.css"), "utf8");
  const rootBlock = css.match(/:root\s*\{([\s\S]*?)\}/)?.[1] || "";
  assert.ok(rootBlock.includes("--mint: #00FFD1;"), ":root must define --mint: #00FFD1");
  assert.ok(rootBlock.includes("--amber: #FFD166;"), ":root must define --amber: #FFD166");
  assert.ok(rootBlock.includes("--red: #FF2A2A;"), ":root must define --red: #FF2A2A");
  assert.ok(rootBlock.includes("--danger: #FF2A4A;"), ":root must define --danger: #FF2A4A");
  assert.ok(rootBlock.includes("--heart: #FF4D6D;"), ":root must define --heart: #FF4D6D");
  assert.ok(rootBlock.includes("--danger-cue: #FF8FA3;"), ":root must define --danger-cue: #FF8FA3");

  const afterRoot = css.slice(css.indexOf("}") + 1);
  const rawNeonMatches = afterRoot.match(/#(00FFD1|FFD166|FF2A4A|FF2A2A|FF4D6D|FF8FA3)\b/gi) || [];
  assert.equal(
    rawNeonMatches.length,
    0,
    `styles/main.css must route all neon hexes through CSS variables outside :root (found: ${rawNeonMatches.join(", ")})`
  );

  assert.ok(/#multVal\s*\{[^}]*color:\s*var\(--amber\)/.test(css), "#multVal must use var(--amber)");
  assert.ok(/#debtBtn\s*\{[^}]*border-color:\s*var\(--amber\)[^}]*color:\s*var\(--amber\)/.test(css), "#debtBtn must use var(--amber)");
  assert.ok(/#streakLabel\s*\{[^}]*color:\s*var\(--mint\)/.test(css), "#streakLabel must use var(--mint)");

  console.log("[PASS] Suite 45c: styles/main.css :root SSOT & zero unmapped neon hexes verified");
}

// =========================================================================
// Suite 45d: body.comfort-mode 1-to-1 Alignment with comfort.js SSOT
// =========================================================================
{
  const css = fs.readFileSync(path.join(rootDir, "styles/main.css"), "utf8");
  const comfortBlock = css.match(/body\.comfort-mode\s*\{([\s\S]*?)\}/)?.[1] || "";
  assert.ok(comfortBlock, "body.comfort-mode CSS variable override block must exist");
  assert.ok(
    comfortBlock.includes(`--mint: ${COMFORT_PALETTES.comfort.cyan};`),
    "body.comfort-mode --mint must match COMFORT_PALETTES.comfort.cyan (#4ECDC4)"
  );
  assert.ok(
    comfortBlock.includes(`--amber: ${resolveComfortColor("#FFD166", true)};`),
    "body.comfort-mode --amber must match resolveComfortColor('#FFD166', true) (#E0B85C)"
  );
  assert.ok(
    comfortBlock.includes(`--red: ${COMFORT_PALETTES.comfort.dangerWarn};`),
    "body.comfort-mode --red must match COMFORT_PALETTES.comfort.dangerWarn (#E89B72)"
  );
  assert.ok(
    comfortBlock.includes(`--danger: ${COMFORT_PALETTES.comfort.danger};`),
    "body.comfort-mode --danger must match COMFORT_PALETTES.comfort.danger (#FF8A65)"
  );
  assert.ok(
    comfortBlock.includes(`--heart: ${COMFORT_PALETTES.comfort.dangerWarn};`),
    "body.comfort-mode --heart must match COMFORT_PALETTES.comfort.dangerWarn (#E89B72)"
  );
  assert.ok(
    comfortBlock.includes(`--danger-cue: ${COMFORT_PALETTES.comfort.dangerCue};`),
    "body.comfort-mode --danger-cue must match COMFORT_PALETTES.comfort.dangerCue (#FFE8A3)"
  );

  assert.ok(/body\.comfort-mode\s+\.devour-telegraph\s*\{[^}]*box-shadow:/.test(css), "body.comfort-mode must soften .devour-telegraph glow");
  assert.ok(/body\.comfort-mode\s+\.heart\s*\{[^}]*text-shadow:\s*none/.test(css), "body.comfort-mode must remove harsh .heart neon text-shadow");
  assert.ok(/body\.comfort-mode\s+\.comfort-active\s*\{[^}]*background:/.test(css), "body.comfort-mode must soften .comfort-active background");
  assert.ok(/body\.comfort-mode\s+\.hallucination-oracle\.mode-break\s*\{[^}]*border-color:/.test(css), "body.comfort-mode must soften .hallucination-oracle.mode-break border");
  assert.ok(/body\.comfort-mode\s+\.fake-tremor-pill\s*\{[^}]*border-color:/.test(css), "body.comfort-mode must soften .fake-tremor-pill border");

  console.log("[PASS] Suite 45d: body.comfort-mode 1-to-1 alignment with comfort.js SSOT verified");
}

// =========================================================================
// Suite 45e: Version Sync (sw.js, package.json, README.md)
// =========================================================================
{
  const sw = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  const readme = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");

  assert.ok(sw.includes('const CACHE_NAME = "dream-heresy132-v1.46.0";'), "sw.js must bump to v1.46.0");
  assert.equal(pkg.version, "1.46.0", "package.json version must be 1.46.0");
  assert.ok(readme.includes("### v1.46.0"), "README.md must document v1.46.0");

  console.log("[PASS] Suite 45e: v1.46.0 cache, package.json & README.md sync verified");
}

console.log("\nALL v1.46.0 VERIFICATION SUITES (45a-45e) PASSED 100%!");
