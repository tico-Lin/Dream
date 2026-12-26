/**
 * Dream (HERESY-132) v1.44.0 Headless Verification (Suite 43a-43e).
 * Verifies unified applySafeResumeBridge(), Roguelite full-pool (12/12) single honest banner
 * + 2-beat safe resume bridge, Rhythm zero-interruption preservation, and mobile touch
 * pointer reset on modal-less full-pool transitions.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BEAT_S, FIXED_DT } from "../src/core/constants.js";
import { GameSimulation } from "../src/core/simulation.js";
import { InputController } from "../src/platform/input.js";

function createHarness(modeId = "roguelite") {
  const events = [];
  const sim = new GameSimulation({
    width: 1280,
    height: 720,
    modeId,
    onEvent(evt) {
      events.push(evt);
    },
  });
  sim.startRun(modeId);
  events.length = 0;
  return { sim, events };
}

// =========================================================================
// Suite 43a: applySafeResumeBridge() SSOT & setPaused(false) integration
// =========================================================================
{
  const { sim, events } = createHarness("arcade");
  sim.setPointer(500, 320);
  sim.tetherDown = true;
  sim.blastCd = 0.22;
  sim.handSpeed = 880;
  sim.invuln = 0;
  sim.prevMx = 100;
  sim.prevMy = 100;

  sim.applySafeResumeBridge(NaN); // NaN fallback must safely default to 1.2s
  assert.ok(Math.abs(sim.resumeCountdown - BEAT_S * 2) < 1e-6, "applySafeResumeBridge must set 2-beat countdown");
  assert.ok(sim.invuln >= 1.2, "applySafeResumeBridge must enforce >=1.2s invuln on invalid arg");
  assert.equal(sim.tetherDown, false, "applySafeResumeBridge must release tetherDown");
  assert.equal(sim.blastCd, 0, "applySafeResumeBridge must clear blastCd");
  assert.equal(sim.handSpeed, 0, "applySafeResumeBridge must clear handSpeed");
  assert.equal(sim.prevMx, sim.mx, "applySafeResumeBridge must sync prevMx");
  assert.equal(sim.prevMy, sim.my, "applySafeResumeBridge must sync prevMy");
  assert.equal(
    events.filter((e) => e.type === "safe_resume_bridge").length,
    1,
    "applySafeResumeBridge must emit safe_resume_bridge event",
  );

  // Preserve longer existing invuln & verify setPaused(false) delegates cleanly
  sim.invuln = 2.4;
  sim.setPaused(true);
  sim.handSpeed = 640;
  sim.blastCd = 0.15;
  events.length = 0;
  sim.setPaused(false);
  assert.ok(Math.abs(sim.resumeCountdown - BEAT_S * 2) < 1e-6, "setPaused(false) must start 2-beat countdown");
  assert.equal(sim.invuln, 2.4, "applySafeResumeBridge must preserve longer existing invuln");
  assert.equal(sim.handSpeed, 0, "setPaused(false) must zero residual handSpeed");
  assert.equal(sim.blastCd, 0, "setPaused(false) must zero residual blastCd");
  assert.equal(
    events.some((e) => e.type === "safe_resume_bridge"),
    true,
    "setPaused(false) must emit safe_resume_bridge",
  );
  console.log("[PASS] Suite 43a: applySafeResumeBridge() SSOT & setPaused(false) hygiene");
}

// =========================================================================
// Suite 43b: Full-pool (12/12) openRelicDraft("ACT2" & "BOSS") + Rhythm guard
// =========================================================================
{
  const { sim, events } = createHarness("roguelite");
  const fullPool = sim.rules.getRelicPool(sim).slice();
  assert.equal(fullPool.length, 12, "Roguelite pool must contain 12 relics");
  sim.relics = fullPool;

  for (const nextState of ["ACT2", "BOSS"]) {
    events.length = 0;
    sim.tetherDown = true;
    sim.blastCd = 0.2;
    sim.handSpeed = 950;
    sim.invuln = 0;
    sim.setPointer(640, 360);
    sim.prevMx = 120;
    sim.prevMy = 120;

    sim.openRelicDraft(nextState);
    assert.equal(sim.state, nextState, `Full-pool openRelicDraft(${nextState}) must enter ${nextState}`);
    assert.equal(sim._pendingNextState, null, `Full-pool openRelicDraft(${nextState}) must clear _pendingNextState`);
    assert.equal(
      events.some((e) => e.type === "relic_draft"),
      false,
      `Full-pool openRelicDraft(${nextState}) must not emit empty relic_draft`,
    );
    assert.ok(
      Math.abs(sim.resumeCountdown - BEAT_S * 2) < 1e-6,
      `Full-pool openRelicDraft(${nextState}) must start 2-beat safe resume countdown`,
    );
    assert.ok(sim.invuln >= 1.2, `Full-pool openRelicDraft(${nextState}) must grant >=1.2s invuln`);
    assert.equal(sim.tetherDown, false, `Full-pool openRelicDraft(${nextState}) must clear tetherDown`);
    assert.equal(sim.blastCd, 0, `Full-pool openRelicDraft(${nextState}) must clear blastCd`);
    assert.equal(sim.handSpeed, 0, `Full-pool openRelicDraft(${nextState}) must clear handSpeed`);
    assert.equal(sim.prevMx, sim.mx, `Full-pool openRelicDraft(${nextState}) must sync prevMx`);
    assert.equal(sim.prevMy, sim.my, `Full-pool openRelicDraft(${nextState}) must sync prevMy`);
    assert.equal(
      events.some((e) => e.type === "safe_resume_bridge"),
      true,
      `Full-pool openRelicDraft(${nextState}) must emit safe_resume_bridge`,
    );
  }

  // Regression guard: Rhythm (!allowsRelics) must NEVER get countdown interruption
  const { sim: simRhy } = createHarness("rhythm");
  simRhy.openRelicDraft("ACT2");
  assert.equal(simRhy.state, "ACT2");
  assert.equal(simRhy.resumeCountdown, 0, "Rhythm direct transition must keep resumeCountdown === 0");
  console.log("[PASS] Suite 43b: Full-pool openRelicDraft safe bridge & Rhythm zero-interruption guard");
}

// =========================================================================
// Suite 43c: Roguelite full-pool (12/12) onBossDefeated single honest banner + safe bridge
// =========================================================================
{
  const { sim, events } = createHarness("roguelite");
  sim.relics = sim.rules.getRelicPool(sim).slice();
  sim.enterBoss();
  sim.tetherDown = true;
  sim.invuln = 0;
  sim.boss.devourPending = true;
  sim.boss.devourTelegraphTimer = 0.4;
  sim.bossParry.active = true;
  sim.bossParry.timer = 0.5;
  sim.bossParry.pipsRemaining = 2;
  sim.uiShards.push({ x: 200, y: 200, vx: 0, vy: 0, r: 16 });
  sim.bullets.push({ x: 300, y: 300, vx: 10, vy: 10, r: 6, color: "#FF6B6B" });
  events.length = 0;

  sim.damageBoss(sim.boss.hp + 100);

  assert.equal(sim.loopCount, 2, "Full-pool boss defeat must increment loopCount");
  assert.equal(sim.state, "ACT2", "Full-pool boss defeat must advance directly to ACT2");
  assert.ok(Math.abs(sim.resumeCountdown - BEAT_S * 2) < 1e-6, "Full-pool boss defeat must activate 2-beat countdown");
  assert.ok(sim.invuln >= 1.2, "Full-pool boss defeat must grant >=1.2s invuln");
  assert.equal(sim.tetherDown, false, "Full-pool boss defeat must clear tetherDown");
  assert.equal(sim.boss.devourPending, false, "Boss devourPending must be cleared");
  assert.equal(sim.boss.devourTelegraphTimer, 0, "Boss devourTelegraphTimer must be cleared");
  assert.equal(sim.bossParry.active, false, "Boss parry must be cleared");
  assert.equal(sim.uiShards.length, 0, "UI shards must be cleared");
  assert.equal(sim.bullets.length, 0, "Bullets must be cleared");

  const banners = events.filter((e) => e.type === "banner");
  assert.equal(banners.length, 1, "Full-pool boss defeat must emit exactly 1 banner (zero 0ms overwrite)");
  const combined = `${banners[0].tag} ${banners[0].quote}`;
  assert.equal(combined.includes("選一個新能力"), false, "Full-pool banner must NOT show false relic-pick copy");
  assert.equal(combined.includes("滿池共鳴"), true, "Full-pool banner must announce full-pool resonance");
  assert.equal(combined.includes("12"), true, "Full-pool banner must reflect all 12 relics collected");
  assert.equal(sim._pendingFullPoolLoop, null, "_pendingFullPoolLoop must be consumed cleanly");
  console.log("[PASS] Suite 43c: Full-pool onBossDefeated single honest banner & state hygiene");
}

// =========================================================================
// Suite 43d: 2-beat safe countdown blocks blasts & enemy spawns, completes cleanly
// =========================================================================
{
  const { sim } = createHarness("roguelite");
  sim.relics = sim.rules.getRelicPool(sim).slice();
  sim.enterBoss();
  sim.damageBoss(sim.boss.hp + 100);

  assert.equal(
    sim.triggerBeatBlast({ distSec: 0, signedSec: 0 }),
    null,
    "Blasts must be blocked during 2-beat safe resume countdown",
  );
  sim.onBeatTick(4);
  assert.equal(sim.bullets.length, 0, "Enemy bullets must not spawn during 2-beat safe resume countdown");

  const frames = Math.ceil((BEAT_S * 2) / FIXED_DT) + 1;
  for (let i = 0; i < frames; i++) sim.step(FIXED_DT);
  assert.equal(sim.resumeCountdown, 0, "2-beat countdown must finish cleanly");
  assert.ok(sim.invuln >= 1.1, "Post-countdown invuln buffer must remain active (>=1.1s)");
  console.log("[PASS] Suite 43d: 2-beat safe countdown blast/spawn immunity & clean completion");
}

// =========================================================================
// Suite 43e: main.js safe_resume_bridge wiring & mobile touch pointer-up blast prevention
// =========================================================================
{
  const mainSrc = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.ok(
    /case\s+"safe_resume_bridge"\s*:\s*input\?\.resetPointerState\(\);/m.test(mainSrc),
    "src/main.js must reset pointer state on safe_resume_bridge",
  );

  // Headless InputController simulation: finger held during full-pool transition -> lift must NOT blast
  const listeners = new Map();
  const mockCanvas = {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
    setPointerCapture() {},
    releasePointerCapture() {},
  };
  const origWin = globalThis.window;
  globalThis.window = {
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
  };
  try {
    let blastCount = 0;
    const ctrl = new InputController({
      canvas: mockCanvas,
      onMove() {},
      onTether() {},
      onBlast() {
        blastCount++;
      },
      onTogglePause() {},
      onEscape() {},
      onPointerMode() {},
      onTimeDebt() {},
    });

    listeners.get("pointerdown")({
      isPrimary: true,
      button: 0,
      pointerId: 7,
      pointerType: "touch",
      clientX: 400,
      clientY: 300,
      target: mockCanvas,
      preventDefault() {},
    });
    assert.equal(ctrl.primaryHeld, true, "Touch pointerdown must set primaryHeld");
    assert.equal(ctrl.activePointerId, 7, "Touch pointerdown must track activePointerId");

    // Full-pool safe_resume_bridge triggers resetPointerState()
    ctrl.resetPointerState();
    assert.equal(ctrl.primaryHeld, false, "resetPointerState must clear primaryHeld");
    assert.equal(ctrl.activePointerId, null, "resetPointerState must clear activePointerId");

    // Subsequent finger lift must NOT fire an unintended blast
    listeners.get("pointerup")({
      pointerId: 7,
      pointerType: "touch",
      clientX: 400,
      clientY: 300,
    });
    assert.equal(blastCount, 0, "Pointerup after safe_resume_bridge reset must NOT trigger accidental blast");
  } finally {
    globalThis.window = origWin;
  }
  console.log("[PASS] Suite 43e: main.js safe_resume_bridge wiring & mobile touch anti-misfire");
}

console.log("\n=== ALL v1.44.0 VERIFICATION SUITES (43a-43e) PASSED ===");
