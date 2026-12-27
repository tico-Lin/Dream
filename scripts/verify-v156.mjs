/**
 * Headless Node.js ESM verification for Dream v1.56.0:
 * Boss Dual-Pip Parry & Phase 3 Devour Transition SSOT (Suite 55a–55e).
 * Verifies clearBossParry() eliminates ghost counter-barrages during P3 devour
 * telegraph and cleans aiWarnTimer across enterBoss / triggerExecution / finishGame.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { FIXED_DT } from "../src/core/constants.js";
import { GameSimulation } from "../src/core/simulation.js";

function createBossSim(modeId = "arcade") {
  const events = [];
  const sim = new GameSimulation({
    width: 960,
    height: 640,
    modeId,
    onEvent(evt) {
      events.push(evt);
    },
  });
  sim.startRun(modeId);
  sim.enterBoss();
  sim.resumeCountdown = 0;
  sim.invuln = 0;
  return { sim, events };
}

// =========================================================================
// 55a. Boss P3 devour triggered mid-parry (pull & blast) fires ZERO ghost bullets
// =========================================================================
for (const warnType of ["pull", "blast"]) {
  const { sim } = createBossSim("arcade");
  sim.startBossParry(warnType);
  sim.aiWarnTimer = 0.12; // would have expired mid-0.5s devour telegraph
  sim.bossParry.timer = 0.12;
  sim.bullets.push({ x: 100, y: 100, vx: 0, vy: 0, r: 6, col: "#FFD166" });
  const bulletsRefBefore = sim.bullets;

  sim.triggerBossPhase3Devour();

  assert.equal(sim.boss.phase, 3, "Boss must enter phase 3");
  assert.equal(sim.boss.devourPending, true, "Devour telegraph must be pending");
  assert.equal(sim.aiWarnTimer, 0, `${warnType}: aiWarnTimer must be zeroed on P3 devour`);
  assert.equal(sim.aiWarnType, "", `${warnType}: aiWarnType must be cleared on P3 devour`);
  assert.equal(sim.bossParry.active, false);
  assert.equal(sim.bossParry.timer, 0);
  assert.equal(sim.bossParry.pipsRemaining, 0);
  assert.equal(sim.parryInRange, false);
  assert.equal(sim.bullets.length, 0, "Bullets must be cleared");
  assert.strictEqual(sim.bullets, bulletsRefBefore, "triggerBossPhase3Devour must reuse bullets array (zero GC)");

  // Step through the entire 0.5s devour telegraph (29 frames, right before completion)
  for (let f = 0; f < 29; f++) {
    sim.step(FIXED_DT);
    assert.equal(
      sim.bullets.length,
      0,
      `${warnType}: ZERO ghost counter-barrage bullets allowed during P3 devour telegraph (frame ${f})`
    );
  }
}

// =========================================================================
// 55b. Defense-in-depth: even if aiWarnTimer were externally non-zero during
//      devourPending, step() must NOT count it down or fire ghost bullets
// =========================================================================
{
  const { sim } = createBossSim("roguelite");
  sim.triggerBossPhase3Devour();
  sim.aiWarnTimer = 0.05;
  sim.aiWarnType = "pull";

  for (let f = 0; f < 10; f++) {
    sim.step(FIXED_DT);
  }
  assert.equal(sim.bullets.length, 0, "Defense-in-depth guard must block ghost bullets while devourPending is true");
  assert.equal(sim.aiWarnTimer, 0.05, "aiWarnTimer must not tick down while devourPending is true");
}

// =========================================================================
// 55c. enterBoss(), triggerExecution(), and finishGame() all clear aiWarnTimer cleanly
// =========================================================================
{
  const { sim } = createBossSim("rhythm");
  sim.startBossParry("blast");
  sim.enterBoss();
  assert.equal(sim.aiWarnTimer, 0, "enterBoss() must clear stale aiWarnTimer");
  assert.equal(sim.aiWarnType, "", "enterBoss() must clear stale aiWarnType");
  assert.equal(sim.bossParry.active, false);

  sim.startBossParry("pull");
  sim.triggerExecution();
  assert.equal(sim.aiWarnTimer, 0, "triggerExecution() must clear aiWarnTimer");
  assert.equal(sim.aiWarnType, "", "triggerExecution() must clear aiWarnType");
  assert.equal(sim.bossParry.active, false);
  assert.equal(sim.bossParry.timer, 0);

  sim.enterBoss();
  sim.startBossParry("blast");
  sim.finishGame(false);
  assert.equal(sim.aiWarnTimer, 0, "finishGame() must clear aiWarnTimer");
  assert.equal(sim.aiWarnType, "", "finishGame() must clear aiWarnType");
  assert.equal(sim.bossParry.active, false);
  assert.equal(sim.bossParry.timer, 0);
}

// =========================================================================
// 55d. Normal Boss dual-pip parry expiration still fires counter-barrage when NOT devouring
// =========================================================================
{
  const { sim } = createBossSim("arcade");
  sim.startBossParry("pull");
  sim.aiWarnTimer = FIXED_DT * 2;
  sim.bossParry.timer = FIXED_DT * 2;

  sim.step(FIXED_DT);
  sim.step(FIXED_DT);
  sim.step(FIXED_DT);

  assert.equal(sim.bossParry.active, false, "Expired parry must deactivate");
  assert.ok(sim.bullets.length >= 10, `Normal unparried pull warning must still fire 10-bullet ring (got ${sim.bullets.length})`);
}

// =========================================================================
// 55e. Static SSOT contract: clearBossParry(), 4-button .safe-controls, v1.56.0 parity
// =========================================================================
{
  const simJs = fs.readFileSync(new URL("../src/core/simulation.js", import.meta.url), "utf8");
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const sw = fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8");
  const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const readme = fs.readFileSync(new URL("../README.md", import.meta.url), "utf8");

  assert.ok(simJs.includes("clearBossParry()"), "GameSimulation must define clearBossParry()");
  assert.ok(
    simJs.includes("if (!this.boss.devourPending && this.aiWarnTimer > 0)"),
    "step() must guard aiWarnTimer with !this.boss.devourPending"
  );
  assert.ok(
    !simJs.includes("this.bullets = [];\n    this.shake = 10;"),
    "triggerBossPhase3Devour() must use zero-GC this.bullets.length = 0"
  );

  const safeControlsMatch = html.match(/<div class="safe-controls">([\s\S]*?)<\/div>/);
  assert.ok(safeControlsMatch, ".safe-controls block must exist");
  const topBtnCount = (safeControlsMatch[1].match(/<button\b/g) || []).length;
  assert.equal(topBtnCount, 4, ".safe-controls must remain strictly 4 buttons (zero HUD bloat)");

  assert.ok(sw.includes('"dream-heresy132-v1.56.0"'), "sw.js cache version must bump to v1.56.0");
  assert.equal(pkg.version, "1.56.0", "package.json version must bump to 1.56.0");
  assert.ok(readme.includes("### v1.56.0"), "README.md must document v1.56.0");
}

console.log("PASS: v1.56.0 Boss Dual-Pip Parry & Phase 3 Devour Transition SSOT (Suite 55a–55e, 5/5)");
