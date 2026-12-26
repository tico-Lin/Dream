/**
 * Standalone headless verification for v1.27.0 (Suite 26):
 * Boss P2 Shield Physical/Visual SSOT Alignment & Proportional Remaining Arc.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  BOSS_BODY_HIT_R,
  BOSS_P2_SHIELD_MAX,
  BOSS_SHIELD_R,
  SHARD_BOSS_HIT_R,
} from "../src/core/constants.js";
import { GameSimulation } from "../src/core/simulation.js";
import { CanvasRenderer, computeBossShieldRatio } from "../src/render/canvas-renderer.js";

function makeMockCanvas(width = 1280, height = 720) {
  const arcs = [];
  const ctx = {
    strokeStyle: "",
    fillStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    globalAlpha: 1,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    setTransform() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    transform() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    roundRect() {},
    rect() {},
    fill() {},
    fillText() {},
    setLineDash() {},
    drawImage() {},
    arc(x, y, r, start, end) {
      arcs.push({
        x,
        y,
        r,
        start,
        end,
        strokeStyle: this.strokeStyle,
        fillStyle: this.fillStyle,
        lineWidth: this.lineWidth,
      });
    },
    stroke() {},
  };
  return {
    width,
    height,
    getContext() {
      return ctx;
    },
    arcs,
  };
}

// 26a. SSOT constants & computeBossShieldRatio() boundary safety
assert.equal(BOSS_BODY_HIT_R, 58, "BOSS_BODY_HIT_R must preserve 58px core hitbox");
assert.equal(BOSS_P2_SHIELD_MAX, 260, "BOSS_P2_SHIELD_MAX must be 260");
assert.equal(BOSS_SHIELD_R, 76, "BOSS_SHIELD_R must match 76px shield ring");
assert.equal(BOSS_SHIELD_R, SHARD_BOSS_HIT_R, "BOSS_SHIELD_R should align with SHARD_BOSS_HIT_R");

assert.equal(computeBossShieldRatio(260, 260), 1, "Full shield ratio === 1");
assert.equal(computeBossShieldRatio(130, 260), 0.5, "Half shield ratio === 0.5");
assert.equal(computeBossShieldRatio(520, 260), 1, "Overflow shield clamps to 1");
assert.equal(computeBossShieldRatio(0, 260), 0, "Zero shield === 0");
assert.equal(computeBossShieldRatio(-40, 260), 0, "Negative shield clamps to 0");
assert.equal(computeBossShieldRatio(100, 0), 0, "Zero maxShield guards division by zero");
assert.equal(computeBossShieldRatio(100, -10), 0, "Negative maxShield returns 0");
assert.equal(computeBossShieldRatio(Number.NaN, 260), 0, "NaN shield returns 0");
assert.equal(computeBossShieldRatio(100, Number.NaN), 0, "NaN maxShield returns 0");
assert.equal(computeBossShieldRatio(Number.POSITIVE_INFINITY, 260), 0, "Infinity shield returns 0");

// 26b. getBossHitRadius() state-gated SSOT (76px ONLY when P2 shield > 0, 58px otherwise)
const sim = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
sim.startRun("arcade");
sim.enterBoss();
assert.equal(sim.boss.phase, 1);
assert.equal(sim.boss.shield, 0);
assert.equal(sim.boss.maxShield, 0);
assert.equal(sim.getBossHitRadius(), BOSS_BODY_HIT_R, "P1 must keep 58px body hitbox");

// Trigger P2 transition via damageBoss()
sim.damageBoss(sim.boss.maxHp * 0.4);
assert.equal(sim.boss.phase, 2, "Boss enters P2 at <= 65% HP");
assert.equal(sim.boss.shield, BOSS_P2_SHIELD_MAX, "P2 initializes shield from BOSS_P2_SHIELD_MAX");
assert.equal(sim.boss.maxShield, BOSS_P2_SHIELD_MAX, "P2 initializes maxShield from BOSS_P2_SHIELD_MAX");
assert.equal(sim.getBossHitRadius(), BOSS_SHIELD_R, "P2 shielded must widen particle hitbox to 76px");

// NaN shield guard
sim.boss.shield = Number.NaN;
assert.equal(sim.getBossHitRadius(), BOSS_BODY_HIT_R, "NaN shield falls back to 58px body hitbox");

// Restore P2 shield for physics collision tests
sim.boss.shield = BOSS_P2_SHIELD_MAX;

// 26c. Real 60Hz physics: particle at 68px (old 58..76px blind spot) hits P2 shield, spawns cyan embers, bounces
for (let i = 0; i < 132; i++) {
  sim.px[i] = 20;
  sim.py[i] = 20;
  sim.pvx[i] = 0;
  sim.pvy[i] = 0;
}
sim.elife.fill(0);
// Place particle 0 at 68px right of boss, moving fast enough (> 180 px/s) to strike
sim.px[0] = sim.boss.x + 68;
sim.py[0] = sim.boss.y;
sim.pvx[0] = -600;
sim.pvy[0] = 0;
sim.hitstop = 0;
const shieldBefore = sim.boss.shield;
const hpBefore = sim.boss.hp;
sim.step(1 / 60);
assert.ok(sim.boss.shield < shieldBefore, "Particle at 68px must hit and damage active P2 shield");
assert.equal(sim.boss.hp, hpBefore, "Active P2 shield absorbs particle damage before boss HP");
assert.ok(sim.pvx[0] > 0, "Particle bounces off shield on impact");
let cyanEmbers = 0;
for (let i = 0; i < sim.elife.length; i++) {
  if (sim.elife[i] > 0 && sim.ecol[i] === "#00FFD1") cyanEmbers++;
}
assert.ok(cyanEmbers >= 3, `Shield impact must spawn >=3 cyan embers (got ${cyanEmbers})`);

// 26d. Breaking shield clamps to 0, switches getBossHitRadius() back to 58px, and emits float text
sim.boss.shield = 1;
sim.px[0] = sim.boss.x + 68;
sim.py[0] = sim.boss.y;
sim.pvx[0] = -600;
sim.pvy[0] = 0;
sim.floats.length = 0;
sim.hitstop = 0;
sim.step(1 / 60);
assert.equal(sim.boss.shield, 0, "Broken shield clamps to 0");
assert.equal(sim.getBossHitRadius(), BOSS_BODY_HIT_R, "Unshielded P2 immediately reverts to 58px body hitbox");
assert.ok(
  sim.floats.some((f) => f.text.includes("護盾擊破")),
  "Shield break emits 護盾擊破 floating feedback"
);

// 26e. P2-unshielded particle at 68px does NOT hit 58px body (balance preserved)
for (let i = 0; i < 132; i++) {
  sim.px[i] = 20;
  sim.py[i] = 20;
  sim.pvx[i] = 0;
  sim.pvy[i] = 0;
}
sim.px[0] = sim.boss.x + 68;
sim.py[0] = sim.boss.y;
sim.pvx[0] = 0;
sim.pvy[0] = 600; // tangential at 68px so next step stays outside 58px
sim.hitstop = 0;
const hpUnshieldedBefore = sim.boss.hp;
sim.step(1 / 60);
assert.equal(sim.boss.hp, hpUnshieldedBefore, "Unshielded P2 must NOT widen body hitbox to 76px");

// 26f. Lifecycle resets (P3 devour, startRun, returnToTitle) clear maxShield
sim.boss.shield = 120;
sim.boss.maxShield = 260;
sim.triggerBossPhase3Devour();
assert.equal(sim.boss.shield, 0);
assert.equal(sim.boss.maxShield, 0);
assert.equal(sim.getBossHitRadius(), BOSS_BODY_HIT_R, "P3 preserves 58px body hitbox");

sim.boss.shield = 100;
sim.boss.maxShield = 260;
sim.startRun("arcade");
assert.equal(sim.boss.shield, 0);
assert.equal(sim.boss.maxShield, 0);

// 26g. Mock Canvas2D rendering: 100%, 50%, 200% clamped, 0%, NaN, and comfortMode eye-safe color
const canvas = makeMockCanvas(1280, 720);
const renderer = new CanvasRenderer(canvas);
const bp = { index: 0, beatInBar: 0, frac: 0.25, distSec: 0.1 };

sim.startRun("arcade");
sim.enterBoss();
sim.boss.phase = 2;
sim.boss.maxShield = BOSS_P2_SHIELD_MAX;

// 50% shield -> track (2*PI) + progress arc (PI) at BOSS_SHIELD_R (76)
sim.boss.shield = BOSS_P2_SHIELD_MAX * 0.5;
canvas.arcs.length = 0;
renderer.setComfortMode(false);
renderer.render(sim, bp, false);
const shieldArcs50 = canvas.arcs.filter((a) => a.x === 0 && a.y === 0 && a.r === BOSS_SHIELD_R);
assert.equal(shieldArcs50.length, 2, "50% shield renders 1 background track + 1 progress arc at BOSS_SHIELD_R");
assert.ok(Math.abs((shieldArcs50[0].end - shieldArcs50[0].start) - Math.PI * 2) < 1e-4, "Track is full 2*PI");
assert.ok(Math.abs((shieldArcs50[1].end - shieldArcs50[1].start) - Math.PI) < 1e-4, "50% shield arc spans PI");
assert.equal(shieldArcs50[1].strokeStyle, "#00FFD1");

// Comfort mode eye-safe color (#4ECDC4) & 200% overflow clamped to 2*PI
sim.boss.shield = BOSS_P2_SHIELD_MAX * 2;
canvas.arcs.length = 0;
renderer.setComfortMode(true);
renderer.render(sim, bp, false);
const shieldArcsComfort = canvas.arcs.filter((a) => a.x === 0 && a.y === 0 && a.r === BOSS_SHIELD_R);
assert.equal(shieldArcsComfort.length, 2);
assert.ok(
  Math.abs((shieldArcsComfort[1].end - shieldArcsComfort[1].start) - Math.PI * 2) < 1e-4,
  "Overflow shield arc clamps to 2*PI"
);
assert.equal(shieldArcsComfort[1].strokeStyle, "#4ECDC4", "Comfort mode uses eye-safe #4ECDC4");

// 0% and NaN shield -> zero shield arcs, zero NaN arc arguments
for (const badShield of [0, -10, Number.NaN]) {
  sim.boss.shield = badShield;
  canvas.arcs.length = 0;
  renderer.render(sim, bp, false);
  const shieldArcsBad = canvas.arcs.filter((a) => a.x === 0 && a.y === 0 && a.r === BOSS_SHIELD_R);
  assert.equal(shieldArcsBad.length, 0, `No shield arc rendered for shield=${badShield}`);
  for (const a of canvas.arcs) {
    assert.ok(
      Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.r) &&
      Number.isFinite(a.start) && Number.isFinite(a.end),
      "All rendered arcs must have finite coordinates and angles"
    );
  }
}

// 26h. Static contract checks (SSOT constants, zero hardcoded 58/76 regression, v1.27.0 sync)
const simSrc = readFileSync("src/core/simulation.js", "utf8");
const rendSrc = readFileSync("src/render/canvas-renderer.js", "utf8");
const swSrc = readFileSync("sw.js", "utf8");
const pkg = JSON.parse(readFileSync("package.json", "utf8"));

assert.ok(simSrc.includes("this.getBossHitRadius()"), "simulation.js uses getBossHitRadius() SSOT");
assert.ok(!simSrc.includes("this.boss.y) < 58"), "simulation.js removes hardcoded < 58 boss collision");
assert.ok(rendSrc.includes("computeBossShieldRatio("), "canvas-renderer.js uses computeBossShieldRatio()");
assert.ok(!rendSrc.includes("ctx.arc(0, 0, 76, 0, Math.PI * 2)"), "canvas-renderer.js removes hardcoded 76px full shield ring");
assert.ok(swSrc.includes('CACHE_NAME = "dream-heresy132-v1.27.0"'), "sw.js cache bumped to v1.27.0");
assert.equal(pkg.version, "1.27.0", "package.json version bumped to 1.27.0");

console.log("✅ [PASS] Suite 26 (v1.27.0): Boss P2 shield SSOT hitbox, proportional arc, eye-safe color & edge guards");
