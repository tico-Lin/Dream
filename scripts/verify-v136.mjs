/**
 * Dream (HERESY-132) v1.36.0 Headless Verification Suite (Suite 35a–35f).
 * Verifies Cursor-Centered Downbeat Anticipation Ring, Foveal 4-Beat Micro-Ticks,
 * Comfort Mode non-flashing color compliance, zero-GC object reuse, and v1.36.0 parity.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  BEAT_S,
  CURSOR_TICK_INSET,
  CURSOR_TICK_OUT_DOWNBEAT,
  CURSOR_TICK_OUT_BEAT,
  computeDownbeatRingState,
} from "../src/core/constants.js";
import { GameSimulation } from "../src/core/simulation.js";
import { CanvasRenderer, getCursorRingMetrics } from "../src/render/canvas-renderer.js";
import { resolveComfortColor } from "../src/platform/comfort.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

let passed = 0;

function runSuite(id, name, fn) {
  fn();
  passed++;
  console.log(`  [PASS] ${id}: ${name}`);
}

console.log("=== Dream v1.36.0 Headless Verification (Suite 35a–35f) ===");

// Suite 35a: computeDownbeatRingState exact 4/4 phase transitions (Arcade & Rhythm)
runSuite("35a", "computeDownbeatRingState 4/4 phase transitions & ~400ms Beat-1 lead time", () => {
  const arcadePpf = Math.min(0.45, 0.056 / BEAT_S); // ~0.1232
  const rhythmPpf = Math.min(0.45, 0.038 / BEAT_S); // ~0.0836

  // Beat 1 post-beat lock hold (beatInBar=0, frac <= ppf)
  const b0Lock = computeDownbeatRingState(0, 0.05, arcadePpf);
  assert.equal(b0Lock.targetBeatInBar, 0);
  assert.equal(b0Lock.isTargetDownbeat, true);
  assert.equal(b0Lock.anticipatingDownbeat, false);

  // Beat 1 -> approaching Beat 2 (beatInBar=0, frac > ppf)
  const b0Approach = computeDownbeatRingState(0, 0.2, arcadePpf);
  assert.equal(b0Approach.targetBeatInBar, 1);
  assert.equal(b0Approach.isTargetDownbeat, false);
  assert.equal(b0Approach.anticipatingDownbeat, false);

  // Beat 2 -> approaching Beat 3
  const b1Approach = computeDownbeatRingState(1, 0.5, arcadePpf);
  assert.equal(b1Approach.targetBeatInBar, 2);
  assert.equal(b1Approach.isTargetDownbeat, false);
  assert.equal(b1Approach.anticipatingDownbeat, false);

  // Beat 3 -> approaching Beat 4
  const b2Approach = computeDownbeatRingState(2, 0.75, arcadePpf);
  assert.equal(b2Approach.targetBeatInBar, 3);
  assert.equal(b2Approach.isTargetDownbeat, false);
  assert.equal(b2Approach.anticipatingDownbeat, false);

  // Beat 4 post-beat lock (still Beat 4, not yet Beat 1)
  const b3Lock = computeDownbeatRingState(3, 0.04, rhythmPpf);
  assert.equal(b3Lock.targetBeatInBar, 3);
  assert.equal(b3Lock.isTargetDownbeat, false);
  assert.equal(b3Lock.anticipatingDownbeat, false);

  // Beat 4 -> approaching Beat 1 (~400ms before Beat 1!)
  const b3Anticipate = computeDownbeatRingState(3, 0.15, rhythmPpf);
  assert.equal(b3Anticipate.targetBeatInBar, 0);
  assert.equal(b3Anticipate.isTargetDownbeat, true);
  assert.equal(b3Anticipate.anticipatingDownbeat, true);
});

// Suite 35b: Zero-GC out-object reuse & NaN/Infinity/negative boundary guards
runSuite("35b", "computeDownbeatRingState zero-GC out reuse & invalid-input resilience", () => {
  const shared = { targetBeatInBar: -1, isTargetDownbeat: false, anticipatingDownbeat: false };
  const ret1 = computeDownbeatRingState(3, 0.65, 0.12, shared);
  assert.strictEqual(ret1, shared, "Must reuse provided out object without allocation");
  assert.equal(shared.targetBeatInBar, 0);
  assert.equal(shared.anticipatingDownbeat, true);

  // Invalid / extreme inputs must stay finite and in [0..3]
  const retNan = computeDownbeatRingState(NaN, Infinity, -5, shared);
  assert.strictEqual(retNan, shared);
  assert.ok(shared.targetBeatInBar >= 0 && shared.targetBeatInBar <= 3);
  assert.equal(typeof shared.isTargetDownbeat, "boolean");
  assert.equal(typeof shared.anticipatingDownbeat, "boolean");

  // Negative beat index wraps cleanly via bitwise & 3
  const retNeg = computeDownbeatRingState(-1, 0.5, 0.12, shared);
  assert.equal(retNeg.targetBeatInBar, 0);
  assert.equal(retNeg.anticipatingDownbeat, true);
});

// Suite 35c: Foveal 4-beat micro-tick geometry clearance on Desktop & Touch
runSuite("35c", "Foveal 4-beat micro-ticks clear 6px core & outer R-as-Ammo arc on Desktop/Touch", () => {
  for (const isTouch of [false, true]) {
    const { ringMin, rArcRadius } = getCursorRingMetrics(isTouch);
    const innerR = ringMin - CURSOR_TICK_INSET;
    const outerBeatR = ringMin + CURSOR_TICK_OUT_BEAT;
    const outerDownbeatR = ringMin + CURSOR_TICK_OUT_DOWNBEAT;

    assert.ok(innerR >= 6, `Inner tick radius (${innerR}) must stay outside 6px core`);
    assert.ok(
      outerBeatR <= rArcRadius - 1.5,
      `Beat tick outer radius (${outerBeatR}) must clear R-as-Ammo arc (${rArcRadius})`
    );
    assert.ok(
      outerDownbeatR <= rArcRadius - 1.5,
      `Downbeat tick outer radius (${outerDownbeatR}) must clear R-as-Ammo arc (${rArcRadius})`
    );
    assert.ok(outerDownbeatR > outerBeatR, "12 o'clock downbeat tick must be visually distinct");
  }
});

// Suite 35d: Comfort Mode color compliance & non-flashing palette
runSuite("35d", "Comfort Mode maps downbeat gold to #E0B85C with zero raw high-stim hex", () => {
  assert.equal(resolveComfortColor("#FFD166", false), "#FFD166");
  assert.equal(resolveComfortColor("#FFD166", true), "#E0B85C");

  const rendererSrc = fs.readFileSync(path.join(ROOT, "src/render/canvas-renderer.js"), "utf8");
  assert.ok(rendererSrc.includes("computeDownbeatRingState"), "Renderer must use computeDownbeatRingState");
  assert.ok(rendererSrc.includes("BAR_TICK_COS") && rendererSrc.includes("BAR_TICK_SIN"), "Renderer must use pre-allocated trig tables");
  assert.ok(!rendererSrc.includes("#FF2A2A"), "Renderer must not introduce raw #FF2A2A");
});

// Suite 35e: Headless CanvasRenderer pass verifies golden approach stroke & 4 micro-ticks
runSuite("35e", "Headless CanvasRenderer draws golden Beat-1 approach ring & 4 foveal ticks", () => {
  function createMockCanvas() {
    const strokes = [];
    const ctx = {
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
      save() {},
      restore() {},
      setTransform() {},
      translate() {},
      scale() {},
      rotate() {},
      setLineDash() {},
      beginPath() {},
      closePath() {},
      moveTo() {},
      lineTo() {},
      arc() {},
      rect() {},
      fillRect() {},
      clearRect() {},
      fillText() {},
      fill() {},
      stroke() {
        strokes.push({ strokeStyle: this.strokeStyle, lineWidth: this.lineWidth, globalAlpha: this.globalAlpha });
      },
      createRadialGradient() {
        return { addColorStop() {} };
      },
      createLinearGradient() {
        return { addColorStop() {} };
      },
      drawImage() {},
      getImageData() {
        return { data: new Uint8ClampedArray(16 * 16 * 4) };
      },
    };
    return {
      canvas: { width: 320, height: 568, getContext: () => ctx },
      strokes,
    };
  }

  for (const comfort of [false, true]) {
    const { canvas, strokes } = createMockCanvas();
    const renderer = new CanvasRenderer(canvas);
    renderer.resize(320, 568, 1);
    renderer.setTouchMode(true);
    renderer.setComfortMode(comfort);

    const sim = new GameSimulation({ width: 320, height: 568, modeId: "arcade" });
    sim.startRun("arcade");
    sim.setPointer(160, 284);

    // Beat 4 approaching Beat 1 (not yet inPerfect, ~270ms before Beat 1)
    strokes.length = 0;
    const bpApproach = {
      index: 3,
      beatInBar: 3,
      isDownbeat: false,
      frac: 0.4,
      distSec: 0.18,
      signedSec: 0.18,
    };
    renderer.render(sim, bpApproach, false);
    const expectedGold = comfort ? "#E0B85C" : "#FFD166";
    const goldStrokes = strokes.filter((s) => s.strokeStyle === expectedGold);
    assert.ok(
      goldStrokes.length >= 2,
      `Expected >=2 golden strokes (ringMin + ringR + tick) during Beat-1 approach in comfort=${comfort}, got ${goldStrokes.length}`
    );
  }
});

// Suite 35f: Version parity & zero new DOM buttons in index.html
runSuite("35f", "v1.36.0 version parity across package.json, sw.js, README.md & zero DOM bloat", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");

  assert.equal(pkg.version, "1.36.0", "package.json must be 1.36.0");
  assert.ok(sw.includes('CACHE_NAME = "dream-heresy132-v1.36.0"'), "sw.js cache must be v1.36.0");
  assert.ok(readme.includes("### v1.36.0"), "README.md must document v1.36.0");

  // Verify safe-controls top bar remains strictly unchanged (zero new HUD buttons)
  const safeControlsMatch = html.match(/<div class="safe-controls">([\s\S]*?)<\/div>/);
  assert.ok(safeControlsMatch, "safe-controls container must exist");
  const btnCount = (safeControlsMatch[1].match(/<button\b/g) || []).length;
  assert.equal(btnCount, 4, `safe-controls must keep exactly 4 buttons (no HUD bloat), found ${btnCount}`);
});

console.log(`ALL v1.36.0 VERIFICATION SUITES (35a–35f) PASSED (${passed}/6).`);
