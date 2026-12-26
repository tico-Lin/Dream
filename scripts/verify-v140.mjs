/**
 * Headless Verification Suite for v1.40.0 (Suites 39a–39f):
 * Boss P3 Shard-Kill P0 Crash Guard, damageBoss NaN/Negative Soft-Lock Guard,
 * Post-Parry-Kill Ghost Ring Guard, and Touch-Safe hurtPlayer() Float Placement.
 * Zero external dependencies — pure Node.js ESM.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GameSimulation } from "../src/core/simulation.js";
import { SHARD_IMPACT_SPEED, CUE_TOP_SAFE_Y } from "../src/core/constants.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

// =========================================================================
// Suite 39a: Boss P3 shard-kill P0 crash guard (Arcade & Roguelite)
// =========================================================================
{
  for (const mode of ["arcade", "roguelite"]) {
    const banners = [];
    const sim = new GameSimulation({ onEvent: (e) => { if (e.type === "banner") banners.push(e); } });
    sim.resize(800, 600);
    sim.startRun(mode);
    sim.enterBoss();
    sim.boss.phase = 3;
    sim.boss.devourPending = false;
    sim.boss.vulnerable = false;
    sim.boss.hp = 100; // First shard impact (340 dmg) kills Boss immediately
    sim.uiShards = [
      { x: sim.boss.x, y: sim.boss.y, vx: SHARD_IMPACT_SPEED + 120, vy: 0, w: 96, h: 34, alive: true, word: "分數", label: "SCORE", counter: "破分" },
      { x: 180, y: 180, vx: 0, vy: 0, w: 96, h: 34, alive: true, word: "生命", label: "LIFE", counter: "破命" },
      { x: 620, y: 180, vx: 0, vy: 0, w: 96, h: 34, alive: true, word: "連拍", label: "STREAK", counter: "破連" },
      { x: 620, y: 420, vx: 0, vy: 0, w: 96, h: 34, alive: true, word: "節奏", label: "BPM", counter: "破拍" },
    ];

    banners.length = 0;

    assert.doesNotThrow(() => sim.step(1 / 60), `${mode} Boss P3 shard-kill must never throw TypeError`);
    assert.ok(
      !banners.some((b) => b.tag && b.tag.includes("護盾全破")),
      `${mode} must not emit ghost vulnerability banner after Boss is already dead`
    );
    if (mode === "arcade") {
      assert.equal(sim.state, "EXEC", "Arcade Boss shard-kill transitions cleanly to EXEC");
      assert.equal(sim.uiShards.length, 0, "Arcade EXEC clears uiShards cleanly");
    }
  }
  console.log("  [PASS] Suite 39a: Boss P3 shard-kill P0 crash & ghost banner guard (Arcade + Roguelite)");
}

// =========================================================================
// Suite 39b: Boss P3 final-shard break activates 2x vulnerability on exact same frame
// =========================================================================
{
  const banners = [];
  const sim = new GameSimulation({ onEvent: (e) => { if (e.type === "banner") banners.push(e); } });
  sim.resize(800, 600);
  sim.startRun("arcade");
  sim.enterBoss();
  sim.boss.phase = 3;
  sim.boss.devourPending = false;
  sim.boss.vulnerable = false;
  sim.boss.hp = 2000; // Survives impact
  sim.uiShards = [
    { x: sim.boss.x, y: sim.boss.y, vx: SHARD_IMPACT_SPEED + 120, vy: 0, w: 96, h: 34, alive: true, word: "分數", label: "SCORE", counter: "破分" },
  ];

  banners.length = 0;

  sim.step(1 / 60);
  assert.equal(sim.boss.vulnerable, true, "Final shard impact unlocks 2x vulnerability immediately");
  assert.ok(banners.some((b) => b.tag === "護盾全破 · 2× 傷害"), "Emits shield-break banner when Boss survives");
  console.log("  [PASS] Suite 39b: Final shard break unlocks 2x vulnerability on exact same frame");
}

// =========================================================================
// Suite 39c: damageBoss() NaN / Infinity / zero / negative soft-lock guard
// =========================================================================
{
  const sim = new GameSimulation();
  sim.resize(800, 600);
  sim.startRun("arcade");
  sim.enterBoss();
  const hp0 = sim.boss.hp;
  const score0 = sim.score;

  for (const bad of [NaN, Infinity, -Infinity, 0, -100, undefined, null]) {
    sim.damageBoss(bad);
  }
  assert.equal(sim.boss.hp, hp0, "Invalid damage amounts must not mutate boss.hp");
  assert.equal(sim.score, score0, "Invalid damage amounts must not mutate score");
  assert.ok(Number.isFinite(sim.boss.hp) && Number.isFinite(sim.score));
  assert.equal(sim.boss.active, true);
  console.log("  [PASS] Suite 39c: damageBoss() NaN / Infinity / negative soft-lock guard");
}

// =========================================================================
// Suite 39d: Double-pip Boss Parry kill never triggers ghost ring-break float
// =========================================================================
{
  const sim = new GameSimulation();
  sim.resize(800, 600);
  sim.startRun("arcade");
  sim.enterBoss();
  sim.boss.phase = 1;
  sim.boss.ringCount = 3;
  sim.boss.hp = 50; // Parry (280+ dmg) kills Boss
  sim.mx = sim.boss.x + 20;
  sim.my = sim.boss.y;
  sim.bossParry = { active: true, pipsRemaining: 1, timer: 0.4, duration: 0.9 };
  sim.floats.length = 0;

  sim.triggerBeatBlast({ distSec: 0.01, signedSec: 0, beatInBar: 1 });
  assert.equal(sim.boss.active, false, "Parry kills Boss cleanly");
  assert.equal(sim.boss.ringCount, 3, "Dead Boss must not decrement ringCount");
  assert.ok(
    !sim.floats.some((f) => f.text === "外環擊破！"),
    "Dead Boss must not emit ghost ring-break float"
  );
  console.log("  [PASS] Suite 39d: Double-pip parry kill emits zero ghost ring-break floats");
}

// =========================================================================
// Suite 39e: hurtPlayer() touch-safe float placement & top-edge auto-flip
// =========================================================================
{
  const sim = new GameSimulation();
  sim.resize(390, 844);
  sim.startRun("arcade");
  sim.setTouchMode(true);
  sim.invuln = 0;
  sim.mx = 195;
  sim.my = 400;
  sim.floats.length = 0;

  sim.hurtPlayer("被彈幕擊中！");
  const dmgFloat = sim.floats.find((f) => f.text === "被彈幕擊中！");
  assert.ok(dmgFloat, "Damage float must be emitted");
  assert.ok(
    Math.abs(dmgFloat.y - sim.my) >= 56,
    `Touch hurtPlayer float must clear thumb/ring (>=56px), got ${Math.abs(dmgFloat.y - sim.my)}`
  );

  // Near top edge: must auto-flip below cursor instead of clamping onto cursor/HUD
  sim.invuln = 0;
  sim.my = 80;
  sim.floats.length = 0;
  sim.hurtPlayer("能量過載！");
  const topFloat = sim.floats.find((f) => f.text === "能量過載！");
  assert.ok(topFloat, "Top-edge damage float must be emitted");
  assert.ok(topFloat.y > sim.my && topFloat.y >= CUE_TOP_SAFE_Y, "Near-top touch hurtPlayer float must flip below cursor");
  console.log("  [PASS] Suite 39e: hurtPlayer() touch-safe thumb clearance & top-edge auto-flip");
}

// =========================================================================
// Suite 39f: Static v1.40.0 version, PWA cache, 4-button .safe-controls & README
// =========================================================================
{
  const swSrc = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  const htmlSrc = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");
  const readmeSrc = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");

  assert.ok(swSrc.includes("dream-heresy132-v1.40.0"), "sw.js cache must be v1.40.0");
  assert.equal(pkg.version, "1.40.0", "package.json version must be 1.40.0");
  assert.ok(readmeSrc.includes("### v1.40.0"), "README.md must include v1.40.0 changelog");

  const safeMatch = htmlSrc.match(/<div class="safe-controls">([\s\S]*?)<\/div>/);
  assert.ok(safeMatch, ".safe-controls container must exist");
  const btnCount = (safeMatch[1].match(/<button\b/g) || []).length;
  assert.equal(btnCount, 4, ".safe-controls must remain strictly 4 buttons");
  console.log("  [PASS] Suite 39f: Static v1.40.0 version, PWA cache & 4-button contract");
}

console.log("\nALL v1.40.0 VERIFICATION SUITES PASSED (6/6)!");
