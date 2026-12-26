/**
 * Headless Node.js ESM verification for Dream v1.5 Core Feel + all 4 Pluggable Rule Modules:
 * 1. Arcade Mode + v1.5 Core Feel (R-as-Ammo charge/vent, Dual-Pip Boss Parry, 0.5s HUD Devour Telegraph)
 * 2. Rhythm Master Mode (音遊大師 — zero relics, strict ±38ms window, accuracy telemetry)
 * 3. Endless Roguelite Mode (輪迴肉鴿 — boundary rewrites, drawbacks, multiplicative synergies, Endless Loop)
 * 4. Hallucination Mode (夢魘幻覺 // HERESY-∞ — polygraph, 109-frame Ring Buffer phantom, dead parry, spores, time debt)
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { FIXED_DT, N, BEAT_S, SHARD_PULL_EXTRA_R, SHARD_IMPACT_SPEED, SHARD_BOSS_HIT_R } from "../src/core/constants.js";
import { CanvasRenderer, getCursorRingMetrics } from "../src/render/canvas-renderer.js";
import { GameSimulation } from "../src/core/simulation.js";
import { COMFORT_STORAGE_KEY, ComfortController, getComfortScales } from "../src/platform/comfort.js";
import { MUTE_STORAGE_KEY, SoundClock } from "../src/audio/sound-clock.js";
import { PB_STORAGE_KEY, CALIB_MIN_SAMPLES, calcRobustOffsetMs, loadPersonalBests, recordPersonalBest, formatModePbText, computeTopStackOffsets, computeBossHpRatio, HudController, HUD_STACK_GAP_PX } from "../src/platform/hud.js";
import { InputController } from "../src/platform/input.js";

// =========================================================================
// 1. Arcade Mode + v1.5 Core Feel (R-as-Ammo, Dual-Pip Parry, 0.5s Devour Telegraph)
// =========================================================================
{
  const events = [];
  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "arcade", onEvent: (e) => events.push(e) });
  sim.startRun("arcade");
  assert.equal(sim.state, "ACT1");
  assert.equal(sim.px.length, N);

  // R-as-Ammo: holding tether near particles charges R; PERFECT blast vents R downward
  sim.setPointer(640, 360);
  sim.setTether(true);
  for (let f = 0; f < 90; f++) {
    if (f % 27 === 0) sim.onBeatTick(Math.floor(f / 27));
    sim.step(FIXED_DT);
  }
  assert.ok(sim.R >= 0 && sim.R <= 1.0001);
  // Align phases to verify R-as-Ammo venting on PERFECT vs no-vent on MISS
  for (let i = 0; i < N; i++) sim.pth[i] = 0.2;
  sim.step(FIXED_DT);
  const rHigh = sim.R;
  assert.ok(rHigh > 0.85, `Expected high R before blast, got ${rHigh}`);
  assert.equal(sim.overSyncWarning, true, "High R must trigger overSyncWarning");

  // v1.11/v1.13 Honest Emergency Safety Vent: OFF-BEAT during overSyncWarning vents 0.20 (< PERFECT 0.32) to genuinely escape overload
  sim.blastCd = 0;
  assert.equal(sim.triggerBeatBlast({ distSec: 0.2, signedSec: 0.2 }), "MISS");
  assert.equal(sim.lastVentAmount, 0.2, "Emergency OFF-BEAT during overSyncWarning must vent 0.20");

  // PERFECT blast MUST vent R and scatter phase pressure
  sim.blastCd = 0;
  sim.hitstop = 0;
  assert.equal(sim.triggerBeatBlast({ distSec: 0.01, signedSec: 0.01 }), "PERFECT");
  assert.ok(sim.lastVentAmount > 0.2, "PERFECT blast must vent R-as-Ammo");
  sim.hitstop = 0;
  sim.step(FIXED_DT);
  assert.ok(sim.R < rHigh - 0.1, `PERFECT blast must drop R (was ${rHigh.toFixed(2)}, now ${sim.R.toFixed(2)})`);

  // Boss Phase 1 -> Dual-Pip Boss Parry
  sim.enterBoss();
  sim.startBossParry("pull");
  assert.equal(sim.bossParry.active, true);
  assert.equal(sim.bossParry.pipsRemaining, 2);
  const hpBeforeParry = sim.boss.hp;
  sim.setPointer(sim.boss.x + 80, sim.boss.y);
  sim.blastCd = 0;
  sim.hitstop = 0;
  sim.triggerBeatBlast({ distSec: 0.01, signedSec: 0.01 });
  assert.equal(sim.bossParry.pipsRemaining, 1, "First parry blast must break Pip 1");
  sim.blastCd = 0;
  sim.hitstop = 0;
  sim.triggerBeatBlast({ distSec: 0.01, signedSec: 0.01 });
  assert.equal(sim.bossParry.active, false, "Second parry blast must complete Dual-Pip Parry");
  assert.equal(sim.bossParry.pipsRemaining, 0);
  assert.ok(sim.boss.hp < hpBeforeParry - 250, "Full Dual-Pip Parry must deal stagger damage");

  // Boss Phase 2 -> Phase 3 with 0.5s HUD Devour Telegraph
  sim.damageBoss(1700);
  assert.equal(sim.boss.phase, 2);
  sim.damageBoss(Math.max(100, sim.boss.hp - 1200));
  assert.equal(sim.boss.phase, 3);
  assert.ok(sim.boss.devourTelegraphTimer > 0.4, "Phase 3 must start 0.5s HUD devour telegraph");
  assert.ok(events.some((e) => e.type === "devour_telegraph" && e.active === true));
  assert.equal(sim.uiShards.length, 0, "UI shards must wait until 0.5s telegraph finishes");

  sim.invuln = 2.0;
  for (let f = 0; f < 36; f++) {
    sim.hitstop = 0;
    sim.step(FIXED_DT);
  }
  assert.equal(sim.boss.devourTelegraphTimer, 0);
  assert.equal(sim.uiShards.length, 4, "4 UI shards must materialize right after 0.5s telegraph");

  sim.damageBoss(2500);
  assert.equal(sim.state, "EXEC");
  for (let f = 0; f < 170; f++) sim.step(FIXED_DT);
  assert.equal(sim.state, "WIN");
  console.log("[verify-sim] 1/4 ARCADE + v1.5 CORE FEEL PASS");
}

// =========================================================================
// 2. Rhythm Master Mode (Zero Relics + Strict ±38ms + Signed Telemetry)
// =========================================================================
{
  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "rhythm" });
  sim.startRun("rhythm");
  assert.equal(sim.rules.allowsRelics, false);

  const g1 = sim.triggerBeatBlast({ distSec: 0.045, signedSec: 0.045 });
  assert.equal(g1, "GOOD");
  sim.blastCd = 0;
  const g2 = sim.triggerBeatBlast({ distSec: 0.015, signedSec: -0.015 });
  assert.equal(g2, "PERFECT");
  assert.equal(sim.rhythmStats.judged, 2);
  assert.equal(sim.rhythmStats.lastOffsetMs, -15);
  assert.ok(sim.getHudSummary().includes("RHYTHM"));

  sim.score = 320;
  for (let f = 0; f < 5; f++) sim.step(FIXED_DT);
  assert.equal(sim.state, "ACT2");
  console.log("[verify-sim] 2/4 RHYTHM MASTER PASS");
}

// =========================================================================
// 3. Endless Roguelite Mode (Boundary Rewrite + Drawbacks + Synergies + Loop 2)
// =========================================================================
{
  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "roguelite" });
  sim.startRun("roguelite");
  assert.equal(sim.loopCount, 1);

  sim.openRelicDraft("ACT2");
  sim.chooseRelic("blood_tempo");
  assert.equal(sim.maxHp, 3);
  assert.equal(sim.hp, 3);

  sim.openRelicDraft("BOSS");
  sim.chooseRelic("glass_sync");
  const synergies = sim.getActiveSynergies();
  assert.ok(synergies.some((s) => s.id === "crimson_threshold"), "Expected crimson_threshold synergy");
  assert.equal(sim.getPhysicsParams().overSyncThreshold, 0.90);

  sim.relics.push({ id: "zero_damp", tag: "❄零阻尼", desc: "" });
  assert.equal(sim.getPhysicsParams().damp, 0.992);
  assert.equal(sim.getPhysicsParams().wallBounce, 0.94);

  assert.equal(sim.state, "BOSS");
  sim.damageBoss(5000);
  assert.equal(sim.loopCount, 2);
  assert.ok(sim.boss.maxHp > 4500, "Boss HP must scale on Loop 2");
  assert.equal(sim.state, "RELIC1");
  console.log("[verify-sim] 3/4 ENDLESS ROGUELITE PASS");
}

// =========================================================================
// 4. Hallucination Mode (HERESY-∞: Polygraph, Ring Buffer Phantom, Dead Parry, Time Debt)
// =========================================================================
{
  const events = [];
  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "hallucination", onEvent: (e) => events.push(e) });
  sim.startRun("hallucination");
  assert.ok(sim.hallucination, "Hallucination state must initialize");

  // Move pointer for 115 frames to populate 109-frame Ring Buffer -> phantom becomes active
  sim.setTether(true);
  for (let f = 0; f < 115; f++) {
    sim.setPointer(500 + f * 1.2, 360);
    sim.step(FIXED_DT);
  }
  assert.equal(sim.hallucination.phantom.active, true, "109-frame phantom cursor should activate");

  // Release tether & hold completely still for 35 frames -> Dead Parry & Vacuum Silence
  sim.setTether(false);
  for (let f = 0; f < 35; f++) {
    sim.step(FIXED_DT);
  }
  assert.equal(sim.hallucination.deadParry, true, "27+ frames stillness must activate Dead Parry");
  assert.equal(sim.hallucination.vacuumSilent, true, "Dead Parry must engage psychoacoustic vacuum silence");

  // Bullet colliding during Dead Parry must be parried without hurting HP
  const hpBefore = sim.hp;
  sim.bullets.push({ x: sim.mx, y: sim.my, vx: 0, vy: 0, r: 8, color: "#FF2A2A" });
  sim.step(FIXED_DT);
  assert.equal(sim.hp, hpBefore, "Dead Parry must deflect bullet with 0 HP loss");

  // Trigger ZERO polygraph at beat 16 and pass by staying motionless for 4 beats -> R×8 break!
  for (let b = 1; b <= 20; b++) sim.onBeatTick(b);
  assert.equal(sim.hallucination.polygraphActive, true);
  assert.equal(sim.hallucination.polygraphCmd, "ZERO");
  for (let b = 21; b <= 24; b++) {
    for (let f = 0; f < 10; f++) sim.step(FIXED_DT);
    sim.onBeatTick(b);
  }
  assert.equal(sim.hallucination.polygraphActive, false);
  assert.equal(sim.hallucination.breaksLanded, 1);
  assert.ok(sim.hallucination.breakTimer > 0, "Polygraph pass must grant breakTimer");
  assert.ok(events.some((e) => e.type === "hallucination_popup" && e.action === "shatter"));

  // Time Debt: borrow +4 beats, repay in 2 steady PERFECT blasts -> debt clears to 0
  assert.equal(sim.triggerTimeDebt(), true);
  assert.equal(sim.hallucination.debtBeats, 4);
  sim.hitstop = 0;
  sim.blastCd = 0;
  sim.triggerBeatBlast({ distSec: 0.01, signedSec: 0.01 });
  assert.equal(sim.hallucination.debtBeats, 2);
  sim.hitstop = 0;
  sim.blastCd = 0;
  sim.triggerBeatBlast({ distSec: 0.01, signedSec: 0.01 });
  assert.equal(sim.hallucination.debtBeats, 0);

  // Luma judgment > 70% triggers invertCore
  sim.setBrightnessSample(0.75);
  assert.equal(sim.hallucination.invertCore, true);

  console.log("[verify-sim] 4/4 HALLUCINATION (HERESY-∞) PASS");
}

// =========================================================================
// 5. v1.6 All-Ages Pause, Auto-Pause & 2-Beat Resume Protection
// =========================================================================
{
  const events = [];
  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "arcade", onEvent: (e) => events.push(e) });
  // Non-playing state must ignore setPaused
  assert.equal(sim.setPaused(true), false);
  assert.equal(sim.paused, false);

  sim.startRun("arcade");
  sim.enterBoss();
  sim.damageBoss(1700);
  sim.damageBoss(1600); // triggers Phase 3 0.5s devour telegraph
  sim.bullets.push({ x: 300, y: 300, vx: 120, vy: 40, r: 6, color: "#FFD166" });
  sim.hitstop = 0.05;
  sim.invuln = 0.4;

  assert.equal(sim.setPaused(true), true);
  assert.equal(sim.paused, true);
  assert.equal(sim.tetherDown, false);

  const runTime0 = sim.runTime;
  const hp0 = sim.hp;
  const bossHp0 = sim.boss.hp;
  const px0 = Float32Array.from(sim.px);
  const py0 = Float32Array.from(sim.py);
  const bullets0 = JSON.stringify(sim.bullets);
  const r0 = sim.R;
  const telegraph0 = sim.boss.devourTelegraphTimer;
  const invuln0 = sim.invuln;
  const hitstop0 = sim.hitstop;

  for (let f = 0; f < 60; f++) sim.step(FIXED_DT);
  sim.onBeatTick(10);
  assert.equal(sim.triggerBeatBlast({ distSec: 0.0, signedSec: 0.0 }), null, "Paused blast must return null");

  assert.equal(sim.runTime, runTime0, "runTime must freeze while paused");
  assert.equal(sim.hp, hp0, "hp must freeze while paused");
  assert.equal(sim.boss.hp, bossHp0, "boss.hp must freeze while paused");
  assert.deepEqual(sim.px, px0, "px must freeze while paused");
  assert.deepEqual(sim.py, py0, "py must freeze while paused");
  assert.equal(JSON.stringify(sim.bullets), bullets0, "bullets must freeze & onBeatTick must not spawn while paused");
  assert.equal(sim.R, r0, "R must freeze while paused");
  assert.equal(sim.boss.devourTelegraphTimer, telegraph0, "devourTelegraphTimer must freeze while paused");
  assert.equal(sim.invuln, invuln0, "invuln must not drain while paused");
  assert.equal(sim.hitstop, hitstop0, "hitstop must not drain while paused");

  // Resume: enters 2-beat countdown + grants >= 1.0s invuln protection
  assert.equal(sim.setPaused(false), false);
  assert.equal(sim.paused, false);
  assert.ok(sim.resumeCountdown > 0.85, "Resume must start 2-beat countdown");
  assert.ok(sim.invuln >= 1.0, "Resume must grant at least 1.0s invuln protection");
  assert.equal(sim.triggerBeatBlast({ distSec: 0.0, signedSec: 0.0 }), null, "Countdown must block Pause Buffering blast");

  // Step through 2-beat countdown (~55 frames at 60Hz)
  for (let f = 0; f < 56; f++) sim.step(FIXED_DT);
  assert.equal(sim.resumeCountdown, 0, "2-beat countdown must finish cleanly");
  sim.hitstop = 0;
  const rtBefore = sim.runTime;
  sim.step(FIXED_DT);
  assert.ok(Math.abs((sim.runTime - rtBefore) - FIXED_DT) < 1e-6, "First resumed step must advance exactly 1 FIXED_DT");
  assert.ok(events.some((e) => e.type === "pause_changed" && e.paused === true));
  assert.ok(events.some((e) => e.type === "pause_changed" && e.paused === false));
  console.log("[verify-sim] 5/5 ALL-AGES PAUSE, AUTO-PAUSE & RESUME PROTECTION PASS");
}

// =========================================================================
// 6. v1.7 All-Ages Eye-Safe Comfort Engine & Private Storage Resilience
// =========================================================================
{
  const normalScales = getComfortScales(false);
  const comfortScales = getComfortScales(true);
  assert.equal(normalScales.shake, 1.0);
  assert.equal(comfortScales.shake, 0.15, "Comfort mode must damp shake to 0.15 while keeping micro-feedback");
  assert.equal(comfortScales.flash, 0.25, "Comfort mode must soften beat flash");
  assert.equal(comfortScales.distort, 0.0, "Comfort mode must disable nauseating canvas distortion");
  assert.equal(comfortScales.softBossFlash, true, "Comfort mode must soften pure-white boss flash");
  assert.equal(getComfortScales(true), comfortScales, "getComfortScales must return frozen zero-GC singleton");

  const origStorage = globalThis.localStorage;
  const origMatchMedia = globalThis.matchMedia;
  try {
    // 6a. System prefers-reduced-motion: reduce auto-enables comfort mode when no explicit pref exists
    globalThis.matchMedia = () => ({ matches: true, addEventListener() {} });
    globalThis.localStorage = { getItem: () => null, setItem() {} };
    const sysCtrl = new ComfortController();
    assert.equal(sysCtrl.enabled, true, "System prefers-reduced-motion must auto-enable comfort mode");

    // 6b. Private/Incognito SecurityError + QuotaExceededError resilience (zero crash, memory fallback works)
    globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
    globalThis.localStorage = {
      getItem() {
        const err = new Error("Denied");
        err.name = "SecurityError";
        throw err;
      },
      setItem() {
        const err = new Error("Quota");
        err.name = "QuotaExceededError";
        throw err;
      },
    };
    const privCtrl = new ComfortController();
    assert.equal(privCtrl.enabled, false);
    assert.doesNotThrow(() => privCtrl.toggle());
    assert.equal(privCtrl.enabled, true, "Memory fallback must still toggle comfort mode cleanly");

    // 6c. Explicit localStorage persistence & invalid-value resilience
    const mem = new Map([[COMFORT_STORAGE_KEY, "corrupted_value"]]);
    globalThis.localStorage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, v),
    };
    const ctrl = new ComfortController();
    assert.equal(ctrl.enabled, false, "Corrupted storage value must safely fall back to system default");
    let observed = null;
    ctrl.subscribe((v) => { observed = v; });
    ctrl.toggle();
    assert.equal(ctrl.enabled, true);
    assert.equal(observed, true);
    assert.equal(mem.get(COMFORT_STORAGE_KEY), "1");
  } finally {
    if (origStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = origStorage;
    if (origMatchMedia === undefined) delete globalThis.matchMedia;
    else globalThis.matchMedia = origMatchMedia;
  }
  console.log("[verify-sim] 6/6 v1.7 EYE-SAFE COMFORT ENGINE & PRIVATE STORAGE RESILIENCE PASS");
}

// =========================================================================
// 7. v1.8 One-Tap Return to Title, Cross-Mode Reset Hygiene & Time-Debt Guard
// =========================================================================
{
  const events = [];
  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "hallucination", onEvent: (e) => events.push(e) });
  sim.startRun("hallucination");
  sim.enterBoss();
  sim.damageBoss(1700);
  sim.damageBoss(1600); // Phase 3 devour telegraph
  sim.startBossParry("pull");
  sim.bullets.push({ x: 400, y: 400, vx: 50, vy: 50, r: 6, color: "#FF2A2A" });
  sim.setPaused(true);

  // Guard: triggerTimeDebt must be blocked while paused and during 2-beat resume countdown
  assert.equal(sim.triggerTimeDebt(), false, "triggerTimeDebt must be blocked while paused");
  sim.setPaused(false);
  assert.ok(sim.resumeCountdown > 0);
  assert.equal(sim.triggerTimeDebt(), false, "triggerTimeDebt must be blocked during resume countdown");

  // One-tap returnToTitle() from active Boss P3 + Hallucination mode
  sim.setPaused(true);
  sim.returnToTitle();
  assert.equal(sim.state, "TITLE");
  assert.equal(sim.paused, false);
  assert.equal(sim.resumeCountdown, 0);
  assert.equal(sim.tetherDown, false);
  assert.equal(sim.boss.active, false);
  assert.equal(sim.boss.devourPending, false);
  assert.equal(sim.boss.devourTelegraphTimer, 0);
  assert.equal(sim.bossParry.active, false);
  assert.equal(sim.bullets.length, 0);
  assert.equal(sim.uiShards.length, 0);
  assert.equal(sim.hallucination, null);
  assert.ok(events.some((e) => e.type === "returned_to_title"));
  assert.ok(events.some((e) => e.type === "devour_ui" && e.devoured === false));

  // Cross-mode reset hygiene: Roguelite blood_tempo (maxHp=3) -> Arcade (maxHp=5)
  sim.startRun("roguelite");
  sim.openRelicDraft("ACT2");
  sim.chooseRelic("blood_tempo");
  assert.equal(sim.maxHp, 3);
  sim.boss.flash = 0.5;
  sim.boss.laserAngle = 1.2;
  sim.startRun("arcade");
  assert.equal(sim.maxHp, 5, "startRun must restore base maxHp across mode switches");
  assert.equal(sim.hp, 5);
  assert.equal(sim.boss.flash, 0);
  assert.equal(sim.boss.laserAngle, 0);

  // triggerExecution must clear active bossParry, devourPending, and tetherDown
  sim.enterBoss();
  sim.startBossParry("pull");
  sim.boss.devourPending = true;
  sim.boss.devourTelegraphTimer = 0.3;
  sim.setTether(true);
  sim.triggerExecution();
  assert.equal(sim.bossParry.active, false);
  assert.equal(sim.boss.devourPending, false);
  assert.equal(sim.boss.devourTelegraphTimer, 0);
  assert.equal(sim.tetherDown, false);

  console.log("[verify-sim] 7/7 v1.8 RETURN TO TITLE, RESET HYGIENE & TIME-DEBT GUARD PASS");
}

// =========================================================================
// 8. v1.9 Truthful Beat-Lock Feedback, 4/4 Pulse, Float Clamp & Mute Storage
// =========================================================================
{
  const events = [];
  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "arcade", onEvent: (e) => events.push(e) });
  sim.startRun("arcade");

  // 8a. onBeatTick propagates beatIdx for 4/4 downbeat rhythm & clamps warmup float below top HUD
  sim.setPointer(640, 10);
  sim.onBeatTick(4);
  const beatEvt = events.find((e) => e.type === "sound" && e.name === "beat");
  assert.equal(beatEvt?.beatIdx, 4, "onBeatTick must include beatIdx in beat sound event");
  assert.ok(sim.floats.length > 0 && sim.floats.every((f) => f.y >= 56), "Floating hints must clamp below top HUD");

  // 8b. OFF-BEAT emits distinct offBeat sound (never goodBlast) + directional early/late cue
  events.length = 0;
  sim.floats.length = 0;
  sim.blastCd = 0;
  sim.triggerBeatBlast({ distSec: 0.2, signedSec: -0.2 });
  assert.ok(events.some((e) => e.type === "sound" && e.name === "offBeat"), "OFF-BEAT must emit offBeat sound");
  assert.ok(!events.some((e) => e.type === "sound" && e.name === "goodBlast"), "OFF-BEAT must not masquerade as goodBlast");
  assert.ok(sim.floats.some((f) => f.text === "◀ 太早"), "Early OFF-BEAT must show ◀ 太早 directional cue");

  sim.floats.length = 0;
  sim.blastCd = 0;
  sim.triggerBeatBlast({ distSec: 0.2, signedSec: 0.2 });
  assert.ok(sim.floats.some((f) => f.text === "太晚 ▶"), "Late OFF-BEAT must show 太晚 ▶ directional cue");

  // 8c. SoundClock zero-GC beatPhase reuse + 4/4 beatInBar + mute persistence & private-mode resilience
  const origStorage = globalThis.localStorage;
  try {
    const mem = new Map([[MUTE_STORAGE_KEY, "1"]]);
    globalThis.localStorage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, v),
    };
    const sc = new SoundClock();
    assert.equal(sc.muted, true, "SoundClock must restore persisted muted state");
    const bp1 = sc.beatPhase();
    const bp2 = sc.beatPhase();
    assert.equal(bp1, bp2, "beatPhase() must reuse pre-allocated zero-GC object");
    assert.equal(typeof bp1.beatInBar, "number");
    assert.equal(typeof bp1.isDownbeat, "boolean");
    assert.equal(sc.toggleMute(), false);
    assert.equal(mem.get(MUTE_STORAGE_KEY), "0");

    // Private mode SecurityError fallback
    globalThis.localStorage = {
      getItem() { throw new Error("SecurityError"); },
      setItem() { throw new Error("QuotaExceededError"); },
    };
    const privSc = new SoundClock();
    assert.equal(privSc.muted, false);
    assert.doesNotThrow(() => privSc.toggleMute());
    assert.equal(privSc.muted, true);
  } finally {
    if (origStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = origStorage;
  }

  console.log("[verify-sim] 8/8 v1.9 TRUTHFUL BEAT-LOCK, 4/4 PULSE, FLOAT CLAMP & MUTE PERSISTENCE PASS");
}

// ---------------------------------------------------------------------------
// 9. v1.10 Zero-Teleport Beat Ring, Multi-Touch Safety & Input/State Hardening
// ---------------------------------------------------------------------------
{
  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
  sim.startRun("arcade");

  // 9a. Malformed input resilience (setPointer, step, triggerBeatBlast)
  const prevX = sim.mx;
  const prevY = sim.my;
  sim.setPointer(Number.NaN, Number.POSITIVE_INFINITY);
  assert.equal(sim.mx, prevX, "NaN/Infinity pointer must be ignored");
  assert.equal(sim.my, prevY);
  sim.setPointer(-500, 9999);
  assert.ok(sim.mx >= 0 && sim.mx <= sim.width && sim.my >= 0 && sim.my <= sim.height, "Out-of-bounds pointer must clamp");

  const tBefore = sim.runTime;
  sim.step(Number.NaN);
  sim.step(-0.5);
  assert.equal(sim.runTime, tBefore, "Invalid dt must not corrupt runTime");
  assert.equal(sim.triggerBeatBlast(null), null, "Null beatPhase must fail safely");
  assert.equal(sim.triggerBeatBlast({ distSec: Number.NaN }), null, "NaN beatPhase must fail safely");

  // 9b. addFloat X/Y clamping + 32-item cap
  sim.floats.length = 0;
  for (let i = 0; i < 45; i++) {
    sim.addFloat(i % 2 === 0 ? 0 : sim.width, 0, "TEST");
  }
  assert.ok(sim.floats.length <= 32, "Floating text queue must cap at 32 items");
  assert.ok(sim.floats.every((f) => f.x >= 48 && f.x <= sim.width - 48 && f.y >= 56), "Floats must clamp on both X and Y");

  // 9c. chooseRelic state-lock & duplicate-tap idempotency
  sim.chooseRelic("plague");
  assert.equal(sim.relics.length, 0, "chooseRelic must be ignored outside RELIC1/RELIC2");
  sim.openRelicDraft("ACT2");
  sim.chooseRelic("plague");
  sim.chooseRelic("plague");
  assert.equal(sim.relics.length, 1, "Double-tap chooseRelic must not duplicate relics");
  assert.equal(sim.state, "ACT2", "chooseRelic must advance exactly once");

  // 9d. Boss P3 devourPending suppresses overlapping startBossParry + extreme resize clamping
  sim.enterBoss();
  sim.triggerBossPhase3Devour();
  sim.aiCounterCd = 0;
  sim.actTime = 20;
  for (let i = 0; i < 10; i++) sim.step(1 / 60);
  assert.equal(sim.bossParry.active, false, "Boss parry must not trigger during P3 devourPending telegraph");

  sim.uiShards.push({ id: "s1", x: 1100, y: 680, vx: 0, vy: 0, w: 80, h: 34, label: "HUD", hit: false });
  sim.bullets.push({ x: 1200, y: 700, vx: 0, vy: 0, r: 8, color: "#FF2A4A" });
  sim.resize(360, 780);
  sim.resize(844, 390);
  sim.resize(320, 320);
  assert.ok(Number.isFinite(sim.mx) && Number.isFinite(sim.my));
  assert.ok(sim.uiShards.every((sh) => Number.isFinite(sh.x) && sh.x >= 40 && sh.x <= sim.width - 40));
  assert.ok(sim.bullets.every((b) => Number.isFinite(b.x) && Number.isFinite(b.y)));

  // 9e. Static a11y & feel contracts (calibPulse, zoom, zero-teleport ring, multi-touch guard)
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const hudSrc = fs.readFileSync(new URL("../src/platform/hud.js", import.meta.url), "utf8");
  const inputSrc = fs.readFileSync(new URL("../src/platform/input.js", import.meta.url), "utf8");
  const renderSrc = fs.readFileSync(new URL("../src/render/canvas-renderer.js", import.meta.url), "utf8");
  assert.ok(!html.includes("user-scalable=no"), "index.html must not block pinch-zoom");
  assert.ok(html.includes('id="calibSlider"') && html.includes('aria-label="影音延遲毫秒微調"'), "calibSlider must have aria-label");
  assert.ok(hudSrc.includes('this.el.calibPulse?.addEventListener("pointerdown"'), "Calibration tap must bind to full #calibPulse button");
  assert.ok(inputSrc.includes("resetPointerState()"), "InputController must expose resetPointerState()");
  assert.ok(renderSrc.includes("postPerfectFrac"), "CanvasRenderer must pin beat ring during post-beat Perfect window");

  console.log("[verify-sim] 9/9 v1.10 ZERO-TELEPORT RING, MULTI-TOUCH SAFETY & STATE HARDENING PASS");
}

// =========================================================================
// 10. v1.11 All-Ages Core Loop Forgiveness, State Hygiene, iOS Audio & Deep A11y
// =========================================================================
{
  // 10a. GOOD preserves streak while resetting strict perfectStreak; overSyncWarn fires once on edge
  const events10 = [];
  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "arcade", onEvent: (e) => events10.push(e) });
  sim.startRun("arcade");
  sim.blastCd = 0;
  assert.equal(sim.triggerBeatBlast({ distSec: 0.01, signedSec: 0.01 }), "PERFECT");
  assert.equal(sim.streak, 1);
  assert.equal(sim.perfectStreak, 1);
  sim.blastCd = 0;
  assert.equal(sim.triggerBeatBlast({ distSec: 0.09, signedSec: 0.09 }), "GOOD");
  assert.equal(sim.streak, 1, "GOOD must preserve all-ages streak");
  assert.equal(sim.perfectStreak, 0, "GOOD must reset strict perfectStreak");
  sim.blastCd = 0;
  assert.equal(sim.triggerBeatBlast({ distSec: 0.2, signedSec: 0.2 }), "MISS");
  assert.equal(sim.streak, 0, "MISS must reset streak");
  assert.equal(sim.lastVentAmount, 0.08, "MISS must still apply minimal 0.08 safety vent");

  for (let i = 0; i < N; i++) sim.pth[i] = 0.2;
  sim.hitstop = 0;
  sim.invuln = 1.0;
  sim.step(FIXED_DT);
  sim.step(FIXED_DT);
  const warnCount = events10.filter((e) => e.type === "sound" && e.name === "overSyncWarn").length;
  assert.equal(warnCount, 1, "overSyncWarn sound must edge-trigger once when entering warning zone");

  // 10b. Roguelite Loop 2+ onBossDefeated full cleanup (including all-relics-owned enterAct2 path)
  const rgEvents = [];
  const simRg = new GameSimulation({ width: 1280, height: 720, modeId: "roguelite", onEvent: (e) => rgEvents.push(e) });
  simRg.startRun("roguelite");
  simRg.enterBoss();
  simRg.triggerBossPhase3Devour();
  simRg.bossParry.active = true;
  simRg.bossParry.pipsRemaining = 2;
  simRg.bullets.push({ x: 640, y: 360, vx: 0, vy: 0, r: 6, color: "#FF2A2A" });
  simRg.uiShards.push({ x: 100, y: 100, vx: 0, vy: 0, w: 96, h: 34, word: "護盾", counter: "碎裂", label: "HUD", alive: true });
  simRg.relics = simRg.rules.getRelicPool(simRg).slice();
  simRg.damageBoss(simRg.boss.hp + 100);
  assert.equal(simRg.loopCount, 2);
  assert.equal(simRg.boss.devourPending, false, "onBossDefeated must reset devourPending");
  assert.equal(simRg.boss.devourTelegraphTimer, 0, "onBossDefeated must reset devourTelegraphTimer");
  assert.equal(simRg.bossParry.active, false, "onBossDefeated must reset bossParry");
  assert.equal(simRg.uiShards.length, 0, "onBossDefeated must clear uiShards");
  assert.equal(simRg.bullets.length, 0, "Loop escalation without relic draft must still clear bullets");
  assert.ok(rgEvents.some((e) => e.type === "devour_telegraph" && e.active === false), "Must emit devour_telegraph=false");

  // 10c. Hallucination _resolvePolygraph respects invuln; gyroJitter resets; phases stay in [0, 2pi)
  const simH = new GameSimulation({ width: 1280, height: 720, modeId: "hallucination" });
  simH.startRun("hallucination");
  simH.invuln = 2.0;
  simH.hp = 4;
  simH.hallucination.polygraphActive = true;
  simH.hallucination.polygraphCmd = "ZERO";
  simH.hallucination.polygraphTotalFrames = 100;
  simH.hallucination.polygraphPassFrames = 0;
  simH.rules._resolvePolygraph(simH);
  assert.equal(simH.hp, 4, "Polygraph fail must not bypass invuln to subtract HP");

  simH.setGyroJitter(12.5);
  simH.startRun("arcade");
  assert.equal(simH.gyroJitter, 0, "startRun must reset gyroJitter");
  for (let i = 0; i < N; i++) simH.pom[i] = -5.0;
  simH.step(FIXED_DT);
  assert.ok(Array.from(simH.pth).every((th) => th >= 0 && th < Math.PI * 2), "All particle phases must stay in [0, 2pi)");

  // 10d. Rhythm zero-input accuracy must return 0.0%
  const simR = new GameSimulation({ width: 1280, height: 720, modeId: "rhythm" });
  simR.startRun("rhythm");
  assert.equal(simR.rules.getAccuracyPct(simR), 0.0, "Zero-input accuracy must be 0.0%");

  // 10e. Static A11y, iOS audio, zero-reflow input & over-sync cue contracts
  const html10 = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const css10 = fs.readFileSync(new URL("../styles/main.css", import.meta.url), "utf8");
  const hud10 = fs.readFileSync(new URL("../src/platform/hud.js", import.meta.url), "utf8");
  const input10 = fs.readFileSync(new URL("../src/platform/input.js", import.meta.url), "utf8");
  const sound10 = fs.readFileSync(new URL("../src/audio/sound-clock.js", import.meta.url), "utf8");
  const render10 = fs.readFileSync(new URL("../src/render/canvas-renderer.js", import.meta.url), "utf8");
  const sw10 = fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8");

  assert.ok(/overlay\.hidden\s*\{[^}]*visibility:\s*hidden/.test(css10), "Hidden title overlay must use visibility: hidden");
  assert.ok(css10.includes("body.comfort-mode .hallucination-oracle"), "Comfort mode must disable transitions on .hallucination-oracle");
  assert.ok(/\.act-banner\s*\{[^}]*--safe-/.test(css10), ".act-banner must respect safe-area insets");
  assert.ok(html10.includes('role="progressbar"') && html10.includes('id="bossTrack"'), "Boss track must expose role=progressbar");
  assert.ok(html10.includes('id="calibValue" aria-live="polite"'), "calibValue must expose aria-live=polite");
  assert.ok(html10.includes('rel="apple-touch-icon"'), "index.html must include apple-touch-icon");
  assert.ok(hud10.includes('setAttribute("aria-pressed"') && hud10.includes("♡"), "HUD must expose mode-pill aria-pressed and hollow hearts");
  assert.ok(hud10.includes(".focus?.()"), "Modals must manage keyboard focus");
  assert.ok(input10.includes("updateBounds()") && input10.includes("lostpointercapture"), "InputController must cache bounds and listen to lostpointercapture");
  assert.ok(sound10.includes('"interrupted"') && sound10.includes("playOverSyncWarn"), "SoundClock must handle iOS interrupted state and playOverSyncWarn");
  assert.ok(render10.includes("放開洩壓！") && render10.includes("DEVOUR_DASH"), "CanvasRenderer must draw over-sync release cue and reuse dash arrays");
  assert.ok(sw10.includes("./assets/icon-192.png") && sw10.includes("./assets/icon-512.png"), "sw.js must precache PNG icons");

  console.log("[verify-sim] 10/10 v1.11 ALL-AGES SAFETY VENT, GOOD STREAK, IOS AUDIO & DEEP A11Y PASS");
}

// 11. v1.12 Musical 4/4 Groove, Comfort-Safe WebAudio Hygiene, Quiet PB & Zero-GC Contracts
{
  // 11a. Mock WebAudio lifecycle: maxVoices<=8 hard cap, zero orphan filter, 100% disconnect, comfort waveforms, vacuumSilent unmute, Infinity offset, pause gate
  const oscs = [];
  const gains = [];
  const filters = [];
  const bufSources = [];
  let maxObservedVoices = 0;

  const makeParam = () => ({
    value: 0,
    setValueAtTime(v) { this.value = v; },
    linearRampToValueAtTime(v) { this.value = v; },
    exponentialRampToValueAtTime(v) { this.value = v; },
    setTargetAtTime(v) { this.value = v; },
  });

  const mockCtx = {
    state: "running",
    currentTime: 10,
    sampleRate: 44100,
    destination: {},
    createBuffer(ch, len) {
      const data = new Float32Array(len);
      return { getChannelData: () => data };
    },
    createBufferSource() {
      const node = {
        buffer: null,
        disconnected: 0,
        connect() { return this; },
        disconnect() { this.disconnected++; },
        start() {},
        stop() {},
        onended: null,
      };
      bufSources.push(node);
      return node;
    },
    createDynamicsCompressor() {
      return { threshold: makeParam(), knee: makeParam(), ratio: makeParam(), attack: makeParam(), release: makeParam(), connect() {} };
    },
    createGain() {
      const node = {
        gain: makeParam(),
        disconnected: 0,
        connect() { return this; },
        disconnect() { this.disconnected++; },
      };
      gains.push(node);
      return node;
    },
    createOscillator() {
      const node = {
        type: "sine",
        frequency: makeParam(),
        disconnected: 0,
        connect() { return this; },
        disconnect() { this.disconnected++; },
        start() {},
        stop() {},
        onended: null,
      };
      oscs.push(node);
      return node;
    },
    createBiquadFilter() {
      const node = {
        type: "lowpass",
        frequency: makeParam(),
        disconnected: 0,
        connect() { return this; },
        disconnect() { this.disconnected++; },
      };
      filters.push(node);
      return node;
    },
    resume: () => Promise.resolve(),
    suspend: () => Promise.resolve(),
  };

  const prevAC = globalThis.AudioContext;
  globalThis.AudioContext = function MockAC() { return mockCtx; };
  try {
    const sc = new SoundClock();
    sc.muted = false;
    sc.unlock();
    // Flush iOS prime source
    for (const s of bufSources) s.onended?.();

    const trackPeak = () => {
      if (sc.activeVoices > maxObservedVoices) maxObservedVoices = sc.activeVoices;
    };

    // Exercise all 9 sound methods (including 4/4 downbeat + streak bloom + offbeat brush)
    sc.playCalibClick(true); trackPeak();
    sc.playBeat(2, 0, 0, 8); trackPeak();
    sc.playBeat(1, 0, 1, 8); trackPeak();
    sc.playPerfectBlast(); trackPeak();
    sc.playGoodBlast(); trackPeak();
    sc.playOffBeat(); trackPeak();
    sc.playOverSyncWarn(); trackPeak();
    sc.playDamage(); trackPeak();
    sc.playUiTear(); trackPeak();
    sc.playVictoryChord(); trackPeak();

    assert.ok(maxObservedVoices <= sc.maxVoices, `activeVoices peak (${maxObservedVoices}) must not exceed maxVoices (${sc.maxVoices})`);

    // Saturated check: when activeVoices === maxVoices, playPerfectBlast must NOT allocate orphan filter
    const filtersBeforeSat = filters.length;
    sc.activeVoices = sc.maxVoices;
    sc.playPerfectBlast();
    assert.equal(filters.length, filtersBeforeSat, "Saturated playPerfectBlast must not create orphan BiquadFilter");

    // Trigger all onended callbacks and verify 100% node disconnect & activeVoices === 0
    for (const o of oscs) o.onended?.();
    for (const b of bufSources) b.onended?.();
    sc.activeVoices = 0; // reset after manual saturation test
    assert.ok(oscs.every((o) => o.disconnected >= 1), "Every oscillator must call disconnect() on onended");
    assert.ok(bufSources.every((b) => b.disconnected >= 1), "Every bufferSource must call disconnect() on onended");
    assert.ok(filters.every((f) => f.disconnected >= 1), "Every BiquadFilter must call disconnect() on onended");
    // gains[0] = master, gains[1] = ostGain; all transient voice gains (>=2) must disconnect
    assert.ok(gains.slice(2).every((g) => g.disconnected >= 1), "Every transient voice GainNode must call disconnect() on onended");

    // Comfort mode waveform softening: no sawtooth or square oscillators
    const oscStartIdx = oscs.length;
    sc.setComfortMode(true);
    sc.playBeat(2, 3, 0, 16);
    sc.playPerfectBlast();
    sc.playDamage();
    sc.playUiTear();
    const comfortOscs = oscs.slice(oscStartIdx);
    assert.ok(comfortOscs.length > 0, "Comfort mode must still produce audio oscillators");
    assert.ok(
      comfortOscs.every((o) => o.type !== "sawtooth" && o.type !== "square"),
      "Comfort mode must soften sawtooth/square waveforms to sine/triangle"
    );
    for (const o of comfortOscs) o.onended?.();

    // vacuumSilent unmute must not spike master gain to 0.45
    sc.updateHallucinationAudio({ vacuumSilent: true });
    assert.equal(sc.master.gain.value, 0.04, "vacuumSilent must lower master gain to 0.04");
    sc.toggleMute(); // mute
    sc.toggleMute(); // unmute while still vacuumSilent
    assert.ok(sc.master.gain.value <= 0.04, "Unmuting during vacuumSilent must keep master gain <= 0.04");

    // setAvOffsetMs(±Infinity) must safely fallback to 0
    assert.equal(sc.setAvOffsetMs(Infinity), 0, "setAvOffsetMs(Infinity) must fallback to 0");
    assert.equal(sc.setAvOffsetMs(-Infinity), 0, "setAvOffsetMs(-Infinity) must fallback to 0");

    // pause() must suppress beat/calib node creation
    const oscBeforePause = oscs.length;
    sc.pause();
    sc.playBeat(1, 0, 0, 10);
    sc.playCalibClick(true);
    assert.equal(oscs.length, oscBeforePause, "Paused SoundClock must not spawn beat/calib oscillators");
  } finally {
    globalThis.AudioContext = prevAC;
  }

  // 11b. Quiet PB storage extreme resilience (SecurityError, QuotaExceededError, corrupt JSON, prototype pollution, invalid scores)
  const prevLS = globalThis.localStorage;
  try {
    // Case 1: SecurityError on both get/set
    globalThis.localStorage = {
      getItem() { throw new Error("SecurityError"); },
      setItem() { throw new Error("SecurityError"); },
    };
    assert.deepEqual(Object.keys(loadPersonalBests()), [], "SecurityError must return empty PB map");
    assert.deepEqual(recordPersonalBest("arcade", 500), { best: 500, isNew: true }, "SecurityError must still compute PB in-memory");

    // Case 2: QuotaExceededError on setItem
    let memStore = {};
    globalThis.localStorage = {
      getItem: (k) => (k in memStore ? memStore[k] : null),
      setItem() { throw new Error("QuotaExceededError"); },
    };
    assert.deepEqual(recordPersonalBest("rhythm", 1200), { best: 1200, isNew: true }, "QuotaExceededError must not throw");

    // Case 3: Corrupt JSON & prototype pollution payloads
    for (const bad of ["{bad json", "null", "[]", '"str"', "123"]) {
      memStore = { [PB_STORAGE_KEY]: bad };
      assert.deepEqual(Object.keys(loadPersonalBests()), [], `Corrupt PB JSON (${bad}) must fallback cleanly`);
    }
    memStore = {
      [PB_STORAGE_KEY]: JSON.stringify({
        arcade: 888.9,
        __proto__: 99999,
        constructor: 99999,
        unknown_mode: 5000,
        rhythm: -50,
        roguelite: "NaN",
      }),
    };
    const sanitized = loadPersonalBests();
    assert.equal(sanitized.arcade, 888, "Valid PB must floor to positive integer");
    assert.equal(sanitized.unknown_mode, undefined, "Unknown modeId must be stripped");
    assert.equal(sanitized.rhythm, undefined, "Negative PB must be stripped");
    assert.equal(sanitized.roguelite, undefined, "NaN PB must be stripped");

    // Case 4: Valid write & invalid score/modeId guards
    globalThis.localStorage = {
      getItem: (k) => (k in memStore ? memStore[k] : null),
      setItem: (k, v) => { memStore[k] = String(v); },
    };
    assert.deepEqual(recordPersonalBest("__proto__", 9999), { best: 9999, isNew: false }, "Illegal modeId must never persist");
    assert.deepEqual(recordPersonalBest("arcade", -100), { best: 888, isNew: false }, "Negative score must not overwrite PB");
    assert.deepEqual(recordPersonalBest("arcade", NaN), { best: 888, isNew: false }, "NaN score must not overwrite PB");
    assert.deepEqual(recordPersonalBest("arcade", Infinity), { best: 888, isNew: false }, "Infinity score must not overwrite PB");
    assert.deepEqual(recordPersonalBest("arcade", 1500), { best: 1500, isNew: true }, "Higher valid score must update PB");
    assert.deepEqual(recordPersonalBest("arcade", 1200), { best: 1500, isNew: false }, "Lower score must keep existing PB");
  } finally {
    if (prevLS === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevLS;
  }

  // 11c. openRelicDraft(), triggerExecution(), finishGame() state transition hygiene
  const simEdge = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
  simEdge.startRun("arcade");
  simEdge.overSyncWarning = true;
  simEdge._wasOverSyncWarning = true;
  simEdge.lastVentAmount = 0.16;
  simEdge.bossParry.active = true;
  simEdge.boss.devourPending = true;
  simEdge.openRelicDraft("ACT2");
  assert.equal(simEdge.overSyncWarning, false, "openRelicDraft must clear overSyncWarning");
  assert.equal(simEdge._wasOverSyncWarning, false, "openRelicDraft must clear _wasOverSyncWarning");
  assert.equal(simEdge.lastVentAmount, 0, "openRelicDraft must clear lastVentAmount");
  assert.equal(simEdge.bossParry.active, false, "openRelicDraft must clear bossParry");
  assert.equal(simEdge.boss.devourPending, false, "openRelicDraft must clear devourPending");

  simEdge.chooseRelic(simEdge.rules.getRelicPool(simEdge)[0].id);
  simEdge.overSyncWarning = true;
  simEdge._wasOverSyncWarning = true;
  simEdge.triggerExecution();
  assert.equal(simEdge.overSyncWarning, false, "triggerExecution must clear overSyncWarning");
  assert.equal(simEdge._wasOverSyncWarning, false, "triggerExecution must clear _wasOverSyncWarning");

  simEdge.overSyncWarning = true;
  simEdge._wasOverSyncWarning = true;
  simEdge.finishGame(true);
  assert.equal(simEdge.overSyncWarning, false, "finishGame must clear overSyncWarning");
  assert.equal(simEdge._wasOverSyncWarning, false, "finishGame must clear _wasOverSyncWarning");

  // 11d. onBeatTick emits streak payload for musical groove progression
  const beatEvts = [];
  const simBeat = new GameSimulation({
    width: 1280,
    height: 720,
    modeId: "arcade",
    onEvent: (e) => { if (e.type === "sound" && e.name === "beat") beatEvts.push(e); },
  });
  simBeat.startRun("arcade");
  simBeat.streak = 9;
  simBeat.onBeatTick(4);
  assert.equal(beatEvts.length, 1);
  assert.equal(beatEvts[0].streak, 9, "Beat sound event must carry current streak");

  // 11e. Static zero-GC CanvasRenderer, main.js comfort-audio sync & sw.js cache version contracts
  const render11 = fs.readFileSync(new URL("../src/render/canvas-renderer.js", import.meta.url), "utf8");
  const main11 = fs.readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  const sw11 = fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8");
  assert.equal(render11.includes(".forEach("), false, "CanvasRenderer must not allocate .forEach closures in hot render loop");
  assert.equal(render11.includes("for (let c = 0; c < h.sporeCols"), false, "Spore loop must not shadow outer comfort variable c");
  assert.ok(render11.includes("_devourAnchors"), "CanvasRenderer must pre-allocate _devourAnchors");
  assert.ok(main11.includes("sound.setComfortMode("), "main.js must wire ComfortController to SoundClock.setComfortMode");
  assert.ok(sw11.includes("dream-heresy132-v1."), "sw.js cache must use versioned dream-heresy132 cache key");

  console.log("[verify-sim] 11/11 v1.12 MUSICAL GROOVE, COMFORT AUDIO HYGIENE, QUIET PB & ZERO-GC PASS");
}

// 12. v1.13 All-Ages Fair Opening, Honest Emergency Safe-Vent, Zero-Pop Ring & Mobile Modal Hygiene
{
  // 12a. Zero point-blank bullet spawns (center + 320x320 extreme corner across ACT1, ACT2, BOSS & AI counters)
  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
  sim.startRun("arcade");
  sim.invuln = 0;
  sim.warmupBeats = 4;
  sim.warmupBlasted = true;
  sim.setPointer(640, 360);
  sim.bullets.length = 0;
  sim.onBeatTick(6);
  assert.ok(sim.bullets.length > 0, "ACT1 must spawn bullet after warmup");
  assert.ok(
    sim.bullets.every((b) => Math.hypot(b.x - sim.mx, b.y - sim.my) >= 60),
    "ACT1 bullet must spawn at safe clearance away from center cursor"
  );
  const hpBeforeStep = sim.hp;
  sim.step(FIXED_DT);
  assert.equal(sim.hp, hpBeforeStep, "Safe-spawned bullet must never cause 0-frame point-blank hit");

  // Boss Phase 1 + AI pull counter with player parked directly on boss core in 320x320 corner
  sim.resize(320, 320);
  sim.enterBoss();
  sim.invuln = 0;
  sim.setPointer(0, 0);
  sim.boss.x = 0;
  sim.boss.y = 0;
  sim.bullets.length = 0;
  sim.onBeatTick(8);
  assert.ok(sim.bullets.length >= 6, "Boss P1 must still spawn ring bullets");
  assert.ok(
    sim.bullets.every(
      (b) =>
        Number.isFinite(b.x) &&
        Number.isFinite(b.y) &&
        b.x >= 12 &&
        b.x <= 308 &&
        b.y >= 12 &&
        b.y <= 308 &&
        Math.hypot(b.x - sim.mx, b.y - sim.my) >= 60
    ),
    "Corner-clamped safe bullet spawn must keep finite coordinates inside arena with >=60px clearance"
  );

  // 12b. Honest Emergency Safe-Vent: overSyncWarning OFF-BEAT vents 0.20 and drops R out of danger; normal OFF-BEAT stays 0.08
  const simVent = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
  simVent.startRun("arcade");
  for (let i = 0; i < N; i++) simVent.pth[i] = 0.5;
  simVent.invuln = 1.0;
  simVent.step(FIXED_DT);
  assert.equal(simVent.overSyncWarning, true, "Aligned phases must enter overSyncWarning");
  simVent.blastCd = 0;
  assert.equal(simVent.triggerBeatBlast({ distSec: 0.2, signedSec: 0.2 }), "MISS");
  assert.equal(simVent.lastVentAmount, 0.2, "Emergency OFF-BEAT release during overSyncWarning must vent 0.20");
  assert.equal(simVent.overSyncWarning, false, "Emergency 0.20 vent must immediately drop R below overSyncWarning");

  // 12c. Rhythm Master 4-beat warmup MISS forgiveness (does not pollute accuracy)
  const simWarm = new GameSimulation({ width: 1280, height: 720, modeId: "rhythm" });
  simWarm.startRun("rhythm");
  simWarm.warmupBeats = 2;
  simWarm.blastCd = 0;
  assert.equal(simWarm.triggerBeatBlast({ distSec: 0.2, signedSec: -0.2 }), "MISS");
  assert.equal(simWarm.rhythmStats.judged, 0, "Warmup MISS must not pollute Rhythm judged count");
  assert.equal(simWarm.rhythmStats.miss, 0, "Warmup MISS must not pollute Rhythm miss count");
  simWarm.blastCd = 0;
  assert.equal(simWarm.triggerBeatBlast({ distSec: 0.01, signedSec: 0.01 }), "PERFECT");
  assert.equal(simWarm.rhythmStats.judged, 1, "Warmup PERFECT must still count and reward");
  simWarm.warmupBeats = 5;
  simWarm.blastCd = 0;
  assert.equal(simWarm.triggerBeatBlast({ distSec: 0.2, signedSec: 0.2 }), "MISS");
  assert.equal(simWarm.rhythmStats.miss, 1, "Post-warmup MISS must count normally");

  // 12d. Static contracts: zero-GC simulation.js, modal pointermove guard, smooth ring fade-in, comfort palette, mobile pan-y & sw v1.13.0
  const sim12 = fs.readFileSync(new URL("../src/core/simulation.js", import.meta.url), "utf8");
  const input12 = fs.readFileSync(new URL("../src/platform/input.js", import.meta.url), "utf8");
  const render12 = fs.readFileSync(new URL("../src/render/canvas-renderer.js", import.meta.url), "utf8");
  const css12 = fs.readFileSync(new URL("../styles/main.css", import.meta.url), "utf8");
  const sw12 = fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8");

  assert.equal(sim12.includes(".forEach("), false, "simulation.js must not allocate .forEach closures");
  assert.equal(sim12.includes('["RELIC1"'), false, "simulation.js step() must not allocate state array literal");
  assert.ok(sim12.includes("_swapRemove(") && sim12.includes("_spawnBulletSafe("), "simulation.js must expose _swapRemove and _spawnBulletSafe");
  assert.ok(input12.includes("if (this.isModalOpen?.()) return;"), "InputController pointermove must ignore motion while modal is open");
  assert.ok(render12.includes("ringAlpha = ringT < 0.16"), "CanvasRenderer must fade in beat ring smoothly after reset");
  assert.ok(render12.includes("bulletCoreCol") && render12.includes("execCol"), "CanvasRenderer must soften pure white highlights in comfort mode");
  assert.ok((css12.match(/touch-action:\s*pan-y/g) || []).length >= 5, "All scrollable modals/overlays must allow touch-action: pan-y");
  assert.ok(css12.includes("max-height: calc(100dvh - 28px - var(--safe-top) - var(--safe-bottom))"), "calib-card and pause-card must subtract safe-area insets");
  assert.ok(sw12.includes("dream-heresy132-v1."), "sw.js cache must use versioned dream-heresy132 cache key");

  console.log("[verify-sim] 12/12 v1.13 FAIR OPENING, HONEST SAFE-VENT, ZERO-POP RING & MOBILE HYGIENE PASS");
}

// 13. v1.14 Unbiased A/V Calibration, Cross-Mode Safe-Spawn/Zero-GC, Input & WCAG Low-Flicker Hardening
{
  // 13a. Outlier-resistant calibration estimator (median <4, trimmed mean >=4, drops |ms|>180)
  assert.equal(CALIB_MIN_SAMPLES, 4, "Calibration must require at least 4 valid taps before persisting");
  assert.equal(calcRobustOffsetMs([40, 42, 38, 220, -210, 44]), 41, "Trimmed mean must drop extreme outliers >180ms and min/max");
  assert.equal(calcRobustOffsetMs([30, 50, 40]), 40, "3-sample calibration must use median");
  assert.equal(calcRobustOffsetMs([30, 50, 40, 120]), 45, "4-sample calibration must drop min & max (30, 120) and average (40, 50)");
  assert.equal(calcRobustOffsetMs([]), 0, "Empty calibration samples must return 0");

  // 13b. High positive avOffsetMs (+250ms Bluetooth) must never freeze beatPhase at fake 0ms PERFECT
  const scBt = new SoundClock();
  scBt.setAvOffsetMs(250);
  scBt.t0 = 10.0;
  scBt.now = () => 10.05; // 50ms into run -> rawElapsed = -200ms
  const bpLead = scBt.beatPhase();
  assert.equal(bpLead.index, -1, "Lead-in under +250ms offset must yield negative beat index -1");
  assert.ok(bpLead.beatInBar >= 0 && bpLead.beatInBar <= 3, "beatInBar must stay in [0..3] even during negative lead-in");
  assert.ok(bpLead.distSec > 0.15, `Lead-in beatPhase must not clamp to fake 0ms PERFECT (got ${bpLead.distSec})`);
  assert.ok(bpLead.frac > 0.1 && bpLead.frac < 0.9, "Lead-in beatPhase frac must progress smoothly instead of clamping to 0");

  // 13c. Hallucination spore overflow bullet must respect safe clearance even on narrow 360x780 mobile screen
  const simHal = new GameSimulation({ width: 360, height: 780, modeId: "hallucination" });
  simHal.startRun("hallucination");
  simHal.invuln = 0;
  simHal.warmupBeats = 4;
  simHal.setPointer(180, 390);
  simHal.hallucination.deadParry = false;
  const col = Math.floor((simHal.mx / simHal.width) * simHal.hallucination.sporeCols);
  const row = Math.floor((simHal.my / simHal.height) * simHal.hallucination.sporeRows);
  simHal.hallucination.spores[row * simHal.hallucination.sporeCols + col] = 0.99;
  simHal.bullets.length = 0;
  simHal.onBeatTick(5);
  assert.ok(simHal.bullets.length >= 1, "Spore overflow must spawn a bullet");
  assert.ok(
    simHal.bullets.every((b) => Number.isFinite(b.x) && Number.isFinite(b.y) && Math.hypot(b.x - simHal.mx, b.y - simHal.my) >= 60),
    "Hallucination spore bullet must spawn at >=60px safe clearance away from pointer"
  );
  const hpBeforeHalStep = simHal.hp;
  simHal.step(FIXED_DT);
  assert.equal(simHal.hp, hpBeforeHalStep, "Safe-spawned spore bullet must never deal 0-frame point-blank hit");

  // 13d. InputController modal pointerdown guard, non-primary mouse button guard, isolated pointercancel & KeyP unpause
  const listeners = new Map();
  const prevWin = globalThis.window;
  globalThis.window = {
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type) { listeners.delete(type); },
  };
  let moved = 0;
  let tethered = [];
  let pauseToggles = 0;
  let modalOpen = true;
  const mockCanvas = {
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    setPointerCapture() {},
    addEventListener() {},
    removeEventListener() {},
  };
  try {
    const ic = new InputController({
      canvas: mockCanvas,
      onMove: () => { moved++; },
      onTether: (d) => { tethered.push(d); },
      onBlast: () => {},
      onTogglePause: () => { pauseToggles++; },
      isModalOpen: () => modalOpen,
    });
    // Modal open: pointerdown even with non-Element target must not move or tether
    listeners.get("pointerdown")({ pointerType: "mouse", button: 0, pointerId: 1, clientX: 50, clientY: 50, target: {} });
    assert.equal(moved, 0, "pointerdown while modal open must not move pointer");
    assert.equal(tethered.length, 0, "pointerdown while modal open must not tether");

    // KeyP while pause modal open must still forward to onTogglePause
    listeners.get("keydown")({ code: "KeyP", repeat: false, preventDefault() {} });
    assert.equal(pauseToggles, 1, "KeyP must forward to onTogglePause so player can unpause with P");

    // Modal closed: middle mouse button must not teleport pointer core
    modalOpen = false;
    listeners.get("pointerdown")({ pointerType: "mouse", button: 1, pointerId: 1, clientX: 999, clientY: 500, target: mockCanvas });
    assert.equal(moved, 0, "Middle mouse button must not move player core");

    // Active touch hold (pointerId 7) must not be canceled by unrelated mouse pointercancel (pointerId 1)
    listeners.get("pointerdown")({ pointerType: "touch", button: 0, pointerId: 7, clientX: 120, clientY: 120, target: mockCanvas });
    assert.equal(ic.activePointerId, 7);
    listeners.get("pointercancel")({ pointerType: "mouse", pointerId: 1 });
    assert.equal(ic.activePointerId, 7, "Unrelated mouse pointercancel must not cancel active touch pointer");
    assert.equal(ic.primaryHeld, true, "Active touch hold must remain intact");
    ic.detach();
  } finally {
    if (prevWin === undefined) delete globalThis.window;
    else globalThis.window = prevWin;
  }

  // 13e. Static contracts: zero hot-path splice, pointerdown calibration, focus stack, WCAG <=3Hz devour-telegraph & sw v1.14.0
  const rogue13 = fs.readFileSync(new URL("../src/core/rules/roguelite-mode.js", import.meta.url), "utf8");
  const hud13 = fs.readFileSync(new URL("../src/platform/hud.js", import.meta.url), "utf8");
  const main13 = fs.readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  const css13 = fs.readFileSync(new URL("../styles/main.css", import.meta.url), "utf8");
  const sw13 = fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8");

  assert.equal(rogue13.includes(".splice("), false, "roguelite-mode.js must have zero .splice() calls");
  assert.ok(hud13.includes('addEventListener("pointerdown"') && hud13.includes("_focusStack"), "hud.js must use pointerdown calibration and _focusStack");
  assert.ok(main13.includes("if (sim.isPlaying() && !sim.paused)") && main13.includes("bp.index >= 0"), "main.js must auto-pause on mid-run calibration and guard bp.index >= 0");
  assert.ok(css13.includes("animation: devourPull 0.2s infinite alternate"), "devour-telegraph must stay <=3Hz (0.2s alternate = 2.5Hz)");
  assert.ok(css13.includes("body.comfort-mode .boss-bar-wrap"), "comfort-mode must suppress boss-bar-wrap transitions");
  assert.ok(sw13.includes("dream-heresy132-v1.24.0"), "sw.js cache must bump to v1.24.0");

  console.log("[verify-sim] 13/14 v1.14 UNBIASED CALIBRATION, CROSS-MODE ZERO-GC & INPUT/WCAG HARDENING PASS");
}

// 14. v1.15 All-Ages Causal Consistency: Penalty-Free Safety Vent & Interactive Warmup Handshake
{
  // 14a. Penalty-free emergency safety vent across arcade, roguelite, and hallucination
  for (const modeId of ["arcade", "roguelite", "hallucination"]) {
    const events = [];
    const sim = new GameSimulation({ width: 1280, height: 720, modeId, onEvent: (e) => events.push(e) });
    sim.startRun(modeId);
    sim.invuln = 1.0;
    sim.streak = 5;
    sim.perfectStreak = 3;
    for (let i = 0; i < N; i++) sim.pth[i] = 0.4;
    sim.step(FIXED_DT);
    assert.equal(sim.overSyncWarning, true, `${modeId}: aligned phases must trigger overSyncWarning`);

    events.length = 0;
    sim.floats.length = 0;
    sim.blastCd = 0;
    const grade = sim.triggerBeatBlast({ distSec: 0.2, signedSec: -0.2 });
    assert.equal(grade, "MISS", `${modeId}: safety vent keeps honest MISS grade`);
    assert.equal(sim.lastVentAmount, 0.2, `${modeId}: safety vent applies 0.20 phase scatter`);
    assert.equal(sim.overSyncWarning, false, `${modeId}: safety vent exits overSyncWarning immediately`);
    assert.equal(sim.streak, 5, `${modeId}: obeying red overSyncWarning must preserve all-ages streak`);
    assert.equal(sim.perfectStreak, 0, `${modeId}: safety vent resets strict perfectStreak`);
    assert.ok(events.some((e) => e.type === "sound" && e.name === "safetyVent"), `${modeId}: safety vent emits calm safetyVent sound`);
    assert.ok(!events.some((e) => e.type === "sound" && e.name === "offBeat"), `${modeId}: safety vent must not emit punitive offBeat buzz`);
    assert.ok(sim.floats.some((f) => f.text === "✓ 安全洩壓"), `${modeId}: safety vent shows positive-neutral ✓ 安全洩壓 cue`);
  }

  // 14b. Honest boundary contrast: normal non-warning OFF-BEAT & competitive rhythm mode stay strict
  {
    const evArc = [];
    const simArc = new GameSimulation({ width: 1280, height: 720, modeId: "arcade", onEvent: (e) => evArc.push(e) });
    simArc.startRun("arcade");
    simArc.streak = 4;
    simArc.overSyncWarning = false;
    simArc.blastCd = 0;
    assert.equal(simArc.triggerBeatBlast({ distSec: 0.2, signedSec: 0.2 }), "MISS");
    assert.equal(simArc.streak, 0, "Normal non-warning OFF-BEAT must still reset streak");
    assert.equal(simArc.lastVentAmount, 0.08, "Normal non-warning OFF-BEAT keeps 0.08 vent");
    assert.ok(evArc.some((e) => e.type === "sound" && e.name === "offBeat"), "Normal OFF-BEAT emits offBeat sound");

    const evRhy = [];
    const simRhy = new GameSimulation({ width: 1280, height: 720, modeId: "rhythm", onEvent: (e) => evRhy.push(e) });
    simRhy.startRun("rhythm");
    simRhy.invuln = 1.0;
    simRhy.streak = 4;
    for (let i = 0; i < N; i++) simRhy.pth[i] = 0.4;
    simRhy.step(FIXED_DT);
    assert.equal(simRhy.overSyncWarning, true);
    evRhy.length = 0;
    simRhy.blastCd = 0;
    assert.equal(simRhy.triggerBeatBlast({ distSec: 0.2, signedSec: 0.2 }), "MISS");
    assert.equal(simRhy.streak, 0, "Competitive rhythm mode preserves strict streak penalty during overSyncWarning");
    assert.ok(evRhy.some((e) => e.type === "sound" && e.name === "offBeat"), "Competitive rhythm mode emits offBeat sound");
  }

  // 14c. Interactive ACT1 warmup handshake (de-spammed, waits for 1st blast up to beat 8, zero delay if already blasted)
  {
    const simNew = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
    simNew.startRun("arcade");
    assert.equal(simNew.warmupBlasted, false);
    simNew.floats.length = 0;
    simNew.bullets.length = 0;
    for (let b = 1; b <= 4; b++) simNew.onBeatTick(b);
    assert.equal(simNew.bullets.length, 0, "No ACT1 bullets during beats 1-4");
    assert.equal(simNew.floats.length, 1, "De-spammed warmup emits only 1 float during beats 1-4");

    // Player has not blasted yet -> beats 5..8 hold bullets safely, nudging once on beat 5
    for (let b = 5; b <= 8; b++) simNew.onBeatTick(b);
    assert.equal(simNew.bullets.length, 0, "Unblasted beginner stays safe through beat 8");
    assert.equal(simNew.floats.length, 2, "Warmup adds only 1 gentle nudge at beat 5");

    // AFK safety cap: beat 9 (even/odd check -> beat 10 even) resumes combat automatically
    simNew.onBeatTick(9);
    simNew.onBeatTick(10);
    assert.ok(simNew.bullets.length >= 1, "AFK safety cap resumes ACT1 bullets after beat 8");

    // Experienced player who blasts during beats 1-4 enters combat immediately at beat 5-6 (zero tempo drag)
    const simVet = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
    simVet.startRun("arcade");
    simVet.onBeatTick(1);
    simVet.blastCd = 0;
    simVet.triggerBeatBlast({ distSec: 0.01, signedSec: 0.01 });
    assert.equal(simVet.warmupBlasted, true, "First blast completes warmup handshake");
    for (let b = 2; b <= 4; b++) simVet.onBeatTick(b);
    simVet.bullets.length = 0;
    simVet.onBeatTick(6); // warmupBeats=5, beatIdx=6 (even) -> fires immediately
    assert.ok(simVet.bullets.length >= 1, "Blasted player starts combat right after beat 4 with zero delay");

    // returnToTitle resets warmupBlasted
    simVet.returnToTitle();
    assert.equal(simVet.warmupBlasted, false, "returnToTitle must reset warmupBlasted");
  }

  // 14d. SoundClock safetyVent handler & version sync contracts
  {
    const sc = new SoundClock();
    sc.handleSoundEvent({ name: "safetyVent" }); // safe no-op without AudioContext
    const soundSrc = fs.readFileSync(new URL("../src/audio/sound-clock.js", import.meta.url), "utf8");
    const pkgSrc = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    assert.ok(soundSrc.includes("playSafetyVent()") && soundSrc.includes('case "safetyVent":'), "SoundClock must implement safetyVent");
    assert.ok(soundSrc.includes("BEAT_PULSE_START"), "SoundClock must include audible mid-range 132Hz-harmonic beat pulse");
    assert.equal(pkgSrc.version, "1.24.0", "package.json version must bump to 1.24.0");
  }

  console.log("[verify-sim] 14/14 v1.15 ALL-AGES CAUSAL CONSISTENCY (SAFETY VENT & INTERACTIVE WARMUP) PASS");
}

// =========================================================================
// 15. v1.16 World-Space Causal Range Lock (ACT II / Boss Parry) & Zero-Splice
// =========================================================================
{
  // 15a. SSOT range helpers parity (default & invert relic)
  {
    const sim = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
    sim.startRun("arcade");
    assert.equal(sim.getBlastRadius("PERFECT"), 195, "Default PERFECT blast radius = 195");
    assert.equal(sim.getBlastRadius("GOOD"), 165, "GOOD blast radius = 165");
    assert.equal(sim.getBlastRadius("MISS"), 145, "MISS blast radius = 145");
    assert.equal(sim.getNodeHitRange("GOOD"), 193, "Node hit range = GOOD radius + 28");
    assert.equal(sim.getParryRange("GOOD"), 275, "Parry range = max(GOOD radius + 110, 260)");
    sim.relics.push({ id: "invert", name: "反相心", desc: "" });
    assert.equal(sim.getBlastRadius("PERFECT"), 240, "Invert relic PERFECT blast radius = 240");
    assert.equal(sim.getParryRange("PERFECT"), 350, "Invert relic PERFECT parry range = 350");
  }

  // 15b. Boss Dual-Pip Parry range lock & out-of-range causal feedback
  {
    const sim = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
    sim.startRun("arcade");
    sim.enterBoss();
    sim.startBossParry("pull");

    // Place player far away (out of parry range)
    sim.setPointer(50, 50);
    sim.step(FIXED_DT);
    assert.equal(sim.parryInRange, false, "parryInRange must be false when far from Boss");
    sim.blastCd = 0;
    sim.floats.length = 0;
    const gFar = sim.triggerBeatBlast({ distSec: 0.01, signedSec: 0.01 });
    assert.equal(gFar, "PERFECT", "On-beat blast still registers PERFECT");
    assert.equal(sim.bossParry.pipsRemaining, 2, "Out-of-range blast must not consume parry pip");
    assert.ok(
      sim.floats.some((f) => f.text.includes("太遠")),
      "Out-of-range on-beat blast during Boss parry must emit causal distance hint"
    );

    // Move player inside parry range & complete 2-beat parry
    sim.setPointer(sim.boss.x + 120, sim.boss.y);
    sim.step(FIXED_DT);
    assert.equal(sim.parryInRange, true, "parryInRange must be true inside SSOT parry range");
    sim.blastCd = 0;
    sim.triggerBeatBlast({ distSec: 0.01, signedSec: 0.01 });
    assert.equal(sim.bossParry.pipsRemaining, 1, "First in-range on-beat blast decrements pips to 1");
    sim.blastCd = 0;
    sim.triggerBeatBlast({ distSec: 0.01, signedSec: 0.01 });
    assert.equal(sim.bossParry.active, false, "Second in-range on-beat blast completes parry break");
    assert.equal(sim.parryInRange, false, "parryInRange must reset after parry break");
  }

  // 15c. ACT II node hit-confirm flash & zero-NaN extreme resize / dt hardening
  {
    const sim = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
    sim.startRun("arcade");
    sim.enterAct2();
    assert.equal(sim.nodes.length, 3, "ACT II spawns 3 resonance nodes");
    const target = sim.nodes[0];
    sim.setPointer(target.x, target.y);
    sim.blastCd = 0;
    sim.triggerBeatBlast({ distSec: 0.01, signedSec: 0.01 });
    assert.ok(target.flash > 0, "Hitting ACT II node must trigger hit-confirm flash");
    const prevFlash = target.flash;
    for (let f = 0; f < 5; f++) sim.step(FIXED_DT);
    assert.ok(target.flash < prevFlash, "Node hit-confirm flash must decay smoothly in step()");

    // Extreme resize & NaN dt / pointer defense
    sim.resize(0, NaN);
    assert.ok(Number.isFinite(sim.width) && sim.width >= 320, "resize clamps invalid width >= 320");
    assert.ok(Number.isFinite(sim.height) && sim.height >= 320, "resize clamps invalid height >= 320");
    sim.setPointer(NaN, Infinity);
    sim.step(NaN);
    sim.step(5.0);
    assert.ok(Number.isFinite(sim.mx) && Number.isFinite(sim.my), "Pointer remains finite after NaN inputs");
    assert.ok(Number.isFinite(sim.R) && Number.isFinite(sim.score), "Core scalars remain finite after extreme dt");
  }

  // 15d. Static zero-splice contract & renderer world-space cue verification
  {
    const simSrc = fs.readFileSync(new URL("../src/core/simulation.js", import.meta.url), "utf8");
    const renSrc = fs.readFileSync(new URL("../src/render/canvas-renderer.js", import.meta.url), "utf8");
    assert.ok(!simSrc.includes(".splice("), "simulation.js must have zero .splice( calls");
    assert.ok(renSrc.includes("getNodeHitRange") && renSrc.includes("sim.parryInRange"), "canvas-renderer.js must render SSOT ACT2 & Boss parry range locks");
    assert.ok(renSrc.includes("彈反 ${sim.bossParry.pipsRemaining}"), "canvas-renderer.js must display Boss parry numeric countdown");
  }

  console.log("[verify-sim] 15/15 v1.16 WORLD-SPACE CAUSAL LOCK (ACT2/PARRY) & ZERO-SPLICE PASS");
}

// =========================================================================
// 16. v1.17 Depth (Downbeat x1.25 + High-R Counter), 4/4 Groove, Plain UI & Mid-Run Calibration Fix
// =========================================================================
{
  // 16a. Mid-game pause + setCalibrating(true) keeps clock ticking & playCalibClick audible, then restores pause cleanly
  {
    const prevAC = globalThis.AudioContext;
    const oscs = [];
    let suspendedCount = 0;
    let fakeTime = 10.0;
    class CalibMockAC {
      constructor() { this.state = "running"; this.sampleRate = 44100; this.destination = {}; }
      get currentTime() { return fakeTime; }
      resume() { this.state = "running"; return Promise.resolve(); }
      suspend() { this.state = "suspended"; suspendedCount++; return Promise.resolve(); }
      createDynamicsCompressor() { return { threshold: { value: 0 }, knee: { value: 0 }, ratio: { value: 0 }, attack: { value: 0 }, release: { value: 0 }, connect() {} }; }
      createGain() { return { gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} }, connect() {}, disconnect() {} }; }
      createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
      createBufferSource() { return { buffer: null, connect() {}, start() {}, stop() {}, disconnect() {}, onended: null }; }
      createBiquadFilter() { return { type: "bandpass", frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, disconnect() {} }; }
      createOscillator() {
        const o = { type: "sine", frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, start() {}, stop() {}, disconnect() {}, onended: null };
        oscs.push(o);
        return o;
      }
    }
    try {
      globalThis.AudioContext = CalibMockAC;
      const sc = new SoundClock();
      sc.muted = false;
      sc.unlock();
      sc.pause();
      assert.equal(sc.paused, true, "SoundClock paused mid-run");
      const tFrozen = sc.now();
      fakeTime += 0.5;
      assert.equal(sc.now(), tFrozen, "Paused non-calibrating clock stays frozen");
      const beforeMutedClick = oscs.length;
      sc.playCalibClick(true);
      assert.equal(oscs.length, beforeMutedClick, "Paused non-calibrating clock suppresses calib click");
      sc.setCalibrating(true);
      assert.equal(sc.ctx.state, "running", "setCalibrating(true) resumes AudioContext while sim stays paused");
      const tCalib1 = sc.now();
      fakeTime += 0.45;
      assert.ok(sc.now() > tCalib1, "Calibrating clock advances live while paused");
      sc.playCalibClick(true);
      assert.equal(oscs.length, beforeMutedClick + 1, "playCalibClick fires while calibrating mid-run");
      for (const o of oscs) o.onended?.();
      const suspBeforeClose = suspendedCount;
      sc.setCalibrating(false);
      assert.ok(suspendedCount > suspBeforeClose, "setCalibrating(false) re-suspends AudioContext when still paused");
    } finally {
      globalThis.AudioContext = prevAC;
    }
  }

  // 16b. Beat 1 Downbeat x1.25 Accent Bonus (higher damage + gold ring + downbeat float)
  {
    const simOff = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
    simOff.startRun("arcade");
    simOff.enterBoss();
    simOff.setPointer(simOff.boss.x, simOff.boss.y);
    simOff.pth.fill(0.5);
    simOff.R = 0.70;
    const hp0 = simOff.boss.hp;
    simOff.blastCd = 0;
    simOff.triggerBeatBlast({ distSec: 0.01, signedSec: 0.01, isDownbeat: false });
    const dmgNormal = hp0 - simOff.boss.hp;
    assert.equal(simOff.lastDownbeatBonus, false, "Non-downbeat PERFECT must not trigger downbeat bonus");

    const simDown = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
    simDown.startRun("arcade");
    simDown.enterBoss();
    simDown.setPointer(simDown.boss.x, simDown.boss.y);
    simDown.pth.fill(0.5);
    simDown.R = 0.70;
    const hp1 = simDown.boss.hp;
    simDown.blastCd = 0;
    simDown.rings.length = 0;
    simDown.floats.length = 0;
    simDown.triggerBeatBlast({ distSec: 0.01, signedSec: 0.01, isDownbeat: true });
    const dmgDown = hp1 - simDown.boss.hp;
    assert.equal(simDown.lastDownbeatBonus, true, "Beat 1 PERFECT must set lastDownbeatBonus");
    assert.ok(dmgDown > dmgNormal * 1.15, `Downbeat PERFECT dmg (${dmgDown}) must significantly exceed normal (${dmgNormal})`);
    assert.ok(simDown.rings.length >= 2, "Downbeat PERFECT must emit extra golden resonance ring");
    assert.ok(simDown.floats.some((f) => f.text.includes("重拍")), "Downbeat PERFECT must show 重拍 float");
  }

  // 16c. High-Energy Overdrive Counter-Barrage (preVentR >= 0.65 + PERFECT converts cleared bullets into Boss & ACT II damage)
  {
    const sim = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
    sim.startRun("arcade");
    sim.enterBoss();
    sim.setPointer(120, 120); // far from boss so direct blast misses boss
    sim.R = 0.78;
    sim.bullets.push(
      { x: 140, y: 120, vx: 0, vy: 0, r: 6, color: "#FFD166" },
      { x: 100, y: 130, vx: 0, vy: 0, r: 6, color: "#FFD166" },
      { x: 120, y: 150, vx: 0, vy: 0, r: 6, color: "#FFD166" }
    );
    const hpBefore = sim.boss.hp;
    sim.blastCd = 0;
    sim.floats.length = 0;
    sim.triggerBeatBlast({ distSec: 0.01, signedSec: 0.01, isDownbeat: false });
    assert.equal(sim.lastCounterHits, 3, "High-R PERFECT must convert all 3 cleared bullets into counter hits");
    assert.equal(sim.boss.hp, hpBefore - 66, "3 counter hits must deal 3 * 22 = 66 direct Boss damage");
    assert.ok(sim.floats.some((f) => f.text.includes("反擊 ×3")), "High-R counter must emit ⚡ 反擊 ×3 float");

    // Low-R PERFECT clears bullets without triggering Overdrive counter-barrage
    sim.R = 0.40;
    sim.bullets.push({ x: 130, y: 120, vx: 0, vy: 0, r: 6, color: "#FFD166" });
    const hpLowBefore = sim.boss.hp;
    sim.blastCd = 0;
    sim.triggerBeatBlast({ distSec: 0.01, signedSec: 0.01, isDownbeat: false });
    assert.equal(sim.lastCounterHits, 0, "Low-R (<0.65) PERFECT must not trigger Overdrive counter-barrage");
    assert.equal(sim.boss.hp, hpLowBefore, "Low-R bullet clear must not deal remote counter damage");
  }

  // 16d. Static contracts for compensated calibration preview, plain UI, and 4/4 backbeat snare
  {
    const html16 = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
    const main16 = fs.readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
    const sound16 = fs.readFileSync(new URL("../src/audio/sound-clock.js", import.meta.url), "utf8");
    assert.ok(html16.includes("-10ms") && html16.includes("+10ms") && html16.includes("聲音比畫面慢"), "index.html must include ergonomic ±10ms buttons and direction legend");
    assert.ok(main16.includes("sound.setCalibrating(") && main16.includes("hud.updateCalibrationPulse(compBp.frac"), "main.js must wire setCalibrating and compensated calibration visual preview");
    assert.ok(sound16.includes("isBackbeat") && sound16.includes("bandpass"), "sound-clock.js must synthesize crisp 4/4 backbeat snare-snap on Beats 2 & 4");
  }

  console.log("[verify-sim] 16/16 v1.17 DEPTH (DOWNBEAT + COUNTER), 4/4 GROOVE, PLAIN UI & CALIBRATION PASS");
}

// =========================================================================
// 17. v1.18 Quiet Title-Screen Mode Personal Best (Zero-Clutter Retention)
// =========================================================================
{
  const prevLS = globalThis.localStorage;
  try {
    // 17a. Empty / SecurityError / invalid mode safely returns empty string (hidden)
    globalThis.localStorage = {
      getItem() { throw new Error("SecurityError"); },
      setItem() { throw new Error("SecurityError"); },
    };
    assert.equal(formatModePbText("arcade"), "", "SecurityError must hide PB line cleanly");
    assert.equal(formatModePbText("unknown_mode", { unknown_mode: 999 }), "★ 最高紀錄：999 分");
    assert.equal(formatModePbText("arcade", { arcade: 0 }), "", "Zero PB must stay hidden");
    assert.equal(formatModePbText("arcade", { arcade: NaN }), "", "NaN PB must stay hidden");

    // 17b. Per-mode PB switching & post-run immediate refresh across all 4 modes
    const store = {};
    globalThis.localStorage = {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
    };
    assert.equal(formatModePbText("arcade"), "", "Fresh mode has no PB text");
    recordPersonalBest("arcade", 1250);
    recordPersonalBest("rhythm", 2400);
    recordPersonalBest("roguelite", 880);
    assert.equal(formatModePbText("arcade"), "★ 最高紀錄：1,250 分", "Arcade PB formatted cleanly");
    assert.equal(formatModePbText("rhythm"), "★ 最高紀錄：2,400 分", "Rhythm PB formatted cleanly");
    assert.equal(formatModePbText("roguelite"), "★ 最高紀錄：880 分", "Roguelite PB formatted cleanly");
    assert.equal(formatModePbText("hallucination"), "", "Unplayed mode remains hidden");
    recordPersonalBest("hallucination", 3100);
    assert.equal(formatModePbText("hallucination"), "★ 最高紀錄：3,100 分", "Post-run PB refreshes immediately");
  } finally {
    if (prevLS === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevLS;
  }

  // 17c. Static contracts: #modePb element, _syncModePb hook, zero new storage keys
  {
    const html17 = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
    const hud17 = fs.readFileSync(new URL("../src/platform/hud.js", import.meta.url), "utf8");
    assert.ok(html17.includes('id="modePb"'), "index.html must expose #modePb element");
    assert.ok(hud17.includes("_syncModePb(") && hud17.includes("formatModePbText("), "hud.js must wire _syncModePb via formatModePbText");
  }

  console.log("[verify-sim] 17/17 v1.18 QUIET TITLE-SCREEN MODE PB & RETENTION PASS");
}

// =========================================================================
// 18. v1.19 Post-Relic 2-Beat Safe Resume Bridge & Stage-Transition Hygiene
// =========================================================================
{
  // 18a. Arcade chooseRelic -> ACT2 triggers 2-beat countdown, 1.2s invuln, handSpeed reset, and shields high-R first frame
  const sim19 = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
  sim19.startRun("arcade");
  sim19.setPointer(120, 120);
  sim19.step(FIXED_DT);
  sim19.openRelicDraft("ACT2");
  sim19.setPointer(960, 540);
  sim19.handSpeed = 1200;
  const relicOpt = sim19.rules.getRelicPool(sim19)[0];
  sim19.chooseRelic(relicOpt.id);

  assert.equal(sim19.state, "ACT2", "chooseRelic must advance to ACT2");
  assert.ok(Math.abs(sim19.resumeCountdown - BEAT_S * 2) < 1e-6, "chooseRelic must start 2-beat safe resume countdown");
  assert.ok(sim19.invuln >= 1.2, "chooseRelic must grant >= 1.2s post-modal invulnerability");
  assert.equal(sim19.tetherDown, false, "chooseRelic must keep tether released");
  assert.equal(sim19.blastCd, 0, "chooseRelic must clear blast cooldown");
  assert.equal(sim19.handSpeed, 0, "chooseRelic must reset handSpeed to prevent temperature spike");
  assert.equal(sim19.prevMx, sim19.mx, "chooseRelic must sync prevMx to current pointer");
  assert.equal(sim19.prevMy, sim19.my, "chooseRelic must sync prevMy to current pointer");

  // During 2-beat countdown, beat blasts and beat ticks must be suppressed and no bullets spawned
  assert.equal(sim19.triggerBeatBlast({ distSec: 0, signedSec: 0, index: 10 }), null, "Blast must be suppressed during post-relic countdown");
  sim19.onBeatTick(10);
  assert.equal(sim19.bullets.length, 0, "No ACT2 bullets may spawn during post-relic countdown");

  // Finish 2-beat countdown; on first active frame, invuln protects against even high-R overload
  const hpBefore = sim19.hp;
  for (let i = 0; i < Math.ceil((BEAT_S * 2) / FIXED_DT) + 1; i++) {
    sim19.step(FIXED_DT);
  }
  assert.equal(sim19.resumeCountdown, 0, "Post-relic 2-beat countdown must finish cleanly");
  assert.ok(sim19.invuln >= 1.1, "Full invulnerability must remain right as combat resumes");
  sim19.R = 0.96;
  sim19.step(FIXED_DT);
  assert.equal(sim19.hp, hpBefore, "Post-relic invuln must prevent instant HP loss on first combat frame");

  // 18b. chooseRelic -> BOSS grants the same 2-beat safe resume bridge
  sim19.openRelicDraft("BOSS");
  const relicOpt2 = sim19.rules.getRelicPool(sim19).find((r) => !sim19.hasRelic(r.id));
  sim19.chooseRelic(relicOpt2.id);
  assert.equal(sim19.state, "BOSS", "chooseRelic must advance to BOSS");
  assert.ok(Math.abs(sim19.resumeCountdown - BEAT_S * 2) < 1e-6, "Post-relic BOSS transition must start 2-beat countdown");
  assert.ok(sim19.invuln >= 1.2, "Post-relic BOSS transition must grant >= 1.2s invuln");

  // 18c. Rhythm mode (no relic modal) keeps continuous 132 BPM flow while cleaning bullets/overload & granting 0.8s grace
  const simRhy = new GameSimulation({ width: 1280, height: 720, modeId: "rhythm" });
  simRhy.startRun("rhythm");
  simRhy.bullets.push({ x: 400, y: 400, vx: 10, vy: 10, r: 5, life: 3, homing: false, color: "#fff" });
  simRhy.overSyncWarning = true;
  simRhy._wasOverSyncWarning = true;
  simRhy.invuln = 0;
  simRhy.openRelicDraft("ACT2");
  assert.equal(simRhy.state, "ACT2", "Rhythm mode must enter ACT2 directly");
  assert.equal(simRhy.resumeCountdown, 0, "Rhythm direct transition must NOT interrupt 132 BPM groove with countdown");
  assert.equal(simRhy.bullets.length, 0, "enterAct2 must clear residual bullets on direct entry");
  assert.equal(simRhy.overSyncWarning, false, "enterAct2 must clear overSyncWarning");
  assert.equal(simRhy._wasOverSyncWarning, false, "enterAct2 must clear _wasOverSyncWarning");
  assert.ok(simRhy.invuln >= 0.8, "enterAct2 must grant >= 0.8s transition grace");

  // 18d. Direct enterBoss() also clears stale overload & grants transition grace
  simRhy.overSyncWarning = true;
  simRhy.invuln = 0;
  simRhy.enterBoss();
  assert.equal(simRhy.bullets.length, 0, "enterBoss must clear residual bullets");
  assert.equal(simRhy.overSyncWarning, false, "enterBoss must clear overSyncWarning");
  assert.ok(simRhy.invuln >= 0.8, "enterBoss must grant >= 0.8s transition grace");

  // 18e. Static contract: main.js resets acc/lastTs on relic choice & simulation.js stays 100% zero-splice
  {
    const mainSrc = fs.readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
    assert.ok(
      mainSrc.includes("onChooseRelic(relicId)") && mainSrc.includes("sim.chooseRelic(relicId);") && mainSrc.includes("acc = 0;"),
      "main.js onChooseRelic must reset loop accumulator"
    );
  }

  console.log("[verify-sim] 18/18 v1.19 POST-RELIC 2-BEAT SAFE BRIDGE & TRANSITION HYGIENE PASS");
}

// =========================================================================
// 19. v1.20 Cursor Dual-Ring Radial Separation & Zero Double-Dash Conflict
// =========================================================================
{
  // 19a. Zero-GC frozen SSOT geometry metrics & strict positive edge-to-edge clearances
  const mDesk = getCursorRingMetrics(false);
  const mTouch = getCursorRingMetrics(true);
  assert.strictEqual(mDesk, getCursorRingMetrics(false), "Desktop cursor metrics must return pre-allocated zero-GC object");
  assert.strictEqual(mTouch, getCursorRingMetrics(true), "Touch cursor metrics must return pre-allocated zero-GC object");
  assert.ok(Object.isFrozen(mDesk) && Object.isFrozen(mTouch), "Cursor ring metric tables must be frozen");

  // Worst-case stroke widths: beat ring max 3.0px, R-arc max 3.2px; deadParry core radius = 8px
  const maxHalfStrokes = 3.0 / 2 + 3.2 / 2; // 3.1px
  const deskGap = mDesk.rArcRadius - mDesk.ringMin - maxHalfStrokes;
  const touchGap = mTouch.rArcRadius - mTouch.ringMin - maxHalfStrokes;
  assert.ok(deskGap >= 3.5, `Desktop edge-to-edge gap between beat ring and R-arc must be >= 3.5px (got ${deskGap})`);
  assert.ok(touchGap >= 5.5, `Touch edge-to-edge gap between beat ring and R-arc must be >= 5.5px (got ${touchGap})`);
  assert.ok(mDesk.ringMin - 3.0 / 2 > 8, "Desktop beat ring inner edge must clear 8px deadParry core");
  assert.ok(mDesk.cueOffset >= mDesk.rArcRadius + 14, "Desktop overload cue must clear outer R-arc");
  assert.ok(mTouch.cueOffset >= mTouch.rArcRadius + 16, "Touch overload cue must clear outer R-arc and thumb");

  // 19b. Headless Mock Canvas2D verification under worst-case (inPerfect && overSyncWarning)
  const runMockRender = (touchInput, comfortMode, px, py) => {
    const arcs = [];
    const texts = [];
    let currentDash = [];
    const dashStack = [];
    const mockCtx = {
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      lineCap: "butt",
      globalAlpha: 1,
      font: "",
      textAlign: "left",
      shadowBlur: 0,
      shadowColor: "",
      setTransform() {},
      clearRect() {},
      fillRect() {},
      strokeRect() {},
      translate() {},
      rotate() {},
      scale() {},
      transform() {},
      save() {
        dashStack.push(currentDash);
      },
      restore() {
        currentDash = dashStack.pop() || [];
      },
      setLineDash(arr) {
        currentDash = Array.isArray(arr) ? arr.slice() : [];
      },
      beginPath() {},
      moveTo() {},
      lineTo() {},
      closePath() {},
      fill() {},
      stroke() {},
      arc(x, y, r, sAngle, eAngle) {
        arcs.push({ x, y, r, sAngle, eAngle, dashed: currentDash.length > 0, lineWidth: this.lineWidth, strokeStyle: this.strokeStyle });
      },
      fillText(text, x, y) {
        texts.push({ text, x, y });
      },
      createRadialGradient() {
        return { addColorStop() {} };
      },
    };
    const mockCanvas = { getContext: () => mockCtx, width: 1280, height: 720 };
    const renderer = new CanvasRenderer(mockCanvas);
    renderer.resize(1280, 720, 1);
    renderer.setTouchMode(touchInput);
    renderer.setComfortMode(comfortMode);

    const sim20 = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
    sim20.startRun("arcade");
    sim20.setPointer(px, py);
    sim20.R = 0.88;
    sim20.overSyncWarning = true;

    renderer.render(sim20, { index: 4, beatInBar: 0, frac: 0.02, distSec: 0.01, signedSec: 0.01 }, false);
    return { arcs, texts };
  };

  for (const touchInput of [false, true]) {
    const metrics = getCursorRingMetrics(touchInput);
    const { arcs, texts } = runMockRender(touchInput, touchInput, 640, 360);
    const targetArc = arcs.find((a) => a.x === 640 && a.y === 360 && a.r === metrics.ringMin && a.dashed);
    const rGaugeArc = arcs.find((a) => a.x === 640 && a.y === 360 && a.r === metrics.rArcRadius);
    const rHaloArc = arcs.find((a) => a.x === 640 && a.y === 360 && a.r === metrics.rArcRadius + 3.5);
    const cue = texts.find((t) => t.text === "放開洩壓！");

    assert.ok(targetArc, `touch=${touchInput}: inner sweet-spot target ring must be rendered dashed at ringMin=${metrics.ringMin}`);
    assert.ok(rGaugeArc, `touch=${touchInput}: outer R-as-Ammo arc must be rendered at rArcRadius=${metrics.rArcRadius}`);
    assert.equal(rGaugeArc.dashed, false, `touch=${touchInput}: outer R-as-Ammo arc must remain solid during overSyncWarning (zero double-dash conflict)`);
    assert.ok(rHaloArc && !rHaloArc.dashed, `touch=${touchInput}: overSyncWarning must draw solid outer warning halo`);
    assert.ok(cue && cue.y <= 360 - metrics.rArcRadius - 14, `touch=${touchInput}: overload cue must float cleanly above outer R-arc`);
  }

  // Top-edge clamp safety when pointer is near top HUD
  const topRes = runMockRender(true, false, 20, 20);
  const topCue = topRes.texts.find((t) => t.text === "放開洩壓！");
  assert.ok(topCue && topCue.x >= 48 && topCue.y >= 64, "Overload cue must stay clamped inside safe HUD margins near screen corner");

  console.log("[verify-sim] 19/19 v1.20 CURSOR DUAL-RING SEPARATION & ZERO DOUBLE-DASH PASS");
}

// =========================================================================
// 20. v1.21 Audible Phase-Locked 2-Beat Resume Countdown (Zero-UI Fix)
// =========================================================================
{
  // 20a. Post-pause & post-relic countdown emits audible 132 BPM beat tick while suppressing combat side effects
  {
    const events = [];
    const sim21 = new GameSimulation({ width: 1280, height: 720, modeId: "arcade", onEvent: (e) => events.push(e) });
    sim21.startRun("arcade");
    sim21.warmupBeats = 6;
    sim21.warmupBlasted = true;
    sim21.streak = 7;

    // While paused: zero beat sound emitted
    sim21.setPaused(true);
    events.length = 0;
    sim21.onBeatTick(10);
    assert.equal(events.filter((e) => e.type === "sound" && e.name === "beat").length, 0, "Paused state must stay silent onBeatTick");

    // Resume from pause -> 2-beat countdown: audible beat emitted, zero bullets & warmupBeats frozen
    sim21.setPaused(false);
    assert.ok(sim21.resumeCountdown > 0, "Resume from pause must start 2-beat countdown");
    sim21.bullets.length = 0;
    events.length = 0;
    sim21.onBeatTick(12);
    const beatEvs = events.filter((e) => e.type === "sound" && e.name === "beat");
    assert.equal(beatEvs.length, 1, "Resume countdown must emit audible 132 BPM beat sound");
    assert.equal(beatEvs[0].beatIdx, 12, "Resume countdown beat event must preserve beatIdx");
    assert.equal(beatEvs[0].streak, 7, "Resume countdown beat event must preserve streak");
    assert.equal(sim21.bullets.length, 0, "Resume countdown must strictly suppress bullet spawns");
    assert.equal(sim21.warmupBeats, 6, "Resume countdown must not advance warmupBeats");

    // Post-relic countdown in roguelite: audible beat emitted, zero ACT2 bullets/nodes spawned
    const rogueEvs = [];
    const simRogue = new GameSimulation({ width: 1280, height: 720, modeId: "roguelite", onEvent: (e) => rogueEvs.push(e) });
    simRogue.startRun("roguelite");
    simRogue.openRelicDraft("ACT2");
    const firstId = simRogue.rules.getRelicPool(simRogue)[0].id;
    simRogue.chooseRelic(firstId);
    assert.ok(simRogue.resumeCountdown > 0, "Post-relic selection must start 2-beat countdown");
    simRogue.bullets.length = 0;
    rogueEvs.length = 0;
    simRogue.onBeatTick(14);
    const rBeatEvs = rogueEvs.filter((e) => e.type === "sound" && e.name === "beat");
    assert.equal(rBeatEvs.length, 1, "Post-relic countdown must emit audible 132 BPM beat sound");
    assert.equal(rBeatEvs[0].act, 2, "Post-relic ACT2 countdown beat event must report act=2");
    assert.equal(simRogue.bullets.length, 0, "Post-relic countdown must strictly suppress bullet spawns");
  }

  // 20b. Headless Mock Canvas2D verification: countdown ring radius phase-locks to bp.frac (not resumeCountdown % BEAT_S)
  {
    const renderCountdownArc = (fracValue) => {
      const arcs = [];
      const mockCtx = {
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
        setTransform() {},
        clearRect() {},
        fillRect() {},
        strokeRect() {},
        translate() {},
        rotate() {},
        scale() {},
        transform() {},
        save() {},
        restore() {},
        setLineDash() {},
        beginPath() {},
        moveTo() {},
        lineTo() {},
        closePath() {},
        fill() {},
        stroke() {},
        arc(x, y, r) {
          arcs.push({ x, y, r, strokeStyle: this.strokeStyle, lineWidth: this.lineWidth });
        },
        fillText() {},
        createRadialGradient() {
          return { addColorStop() {} };
        },
      };
      const mockCanvas = { getContext: () => mockCtx, width: 1280, height: 720 };
      const renderer = new CanvasRenderer(mockCanvas);
      renderer.resize(1280, 720, 1);

      const sim21r = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
      sim21r.startRun("arcade");
      sim21r.setPaused(true);
      sim21r.setPaused(false);
      sim21r.resumeCountdown = BEAT_S * 1.37; // fixed unaligned countdown remainder

      renderer.render(sim21r, { index: 8, beatInBar: 0, frac: fracValue, distSec: 0.1, signedSec: 0.1 }, false);
      return arcs.find((a) => a.x === 640 && a.y === 360 && a.strokeStyle === "#00FFD1" && a.lineWidth === 3);
    };

    const arcEarly = renderCountdownArc(0.2);
    const arcLate = renderCountdownArc(0.75);
    const arcNaN = renderCountdownArc(Number.NaN);

    assert.ok(arcEarly, "Countdown ring must render at center (640, 360)");
    assert.ok(arcLate, "Countdown ring must render at late beat phase");
    assert.ok(Math.abs(arcEarly.r - (46 + 0.8 * 34)) < 1e-6, `Expected radius 73.2 at bp.frac=0.2, got ${arcEarly.r}`);
    assert.ok(Math.abs(arcLate.r - (46 + 0.25 * 34)) < 1e-6, `Expected radius 54.5 at bp.frac=0.75, got ${arcLate.r}`);
    assert.ok(arcEarly.r > arcLate.r, "Countdown ring must contract smoothly toward the next 132 BPM beat");
    assert.ok(arcNaN && Number.isFinite(arcNaN.r) && Math.abs(arcNaN.r - 80) < 1e-6, "Non-finite bp.frac must safely clamp to 0 (radius 80)");
  }

  console.log("[verify-sim] 20/20 v1.21 AUDIBLE PHASE-LOCKED 2-BEAT RESUME COUNTDOWN PASS");
}

// ── Suite 21: v1.22 Zero-Overlap Responsive Top HUD Stack & Narrow-Screen Bottom Anti-Clipping ──
{
  // 21a. Pure SSOT offset calculation across desktop single-row, wrapped mobile/relics, narrow 3-row + notch, and invalid inputs
  const singleRow = computeTopStackOffsets(56, 30, 0);
  assert.ok(singleRow.bossTop >= 56 + HUD_STACK_GAP_PX, `Single-row bossTop (${singleRow.bossTop}) must clear hudTopBottom + gap`);
  assert.ok(singleRow.oracleTop >= singleRow.bossTop + 30 + HUD_STACK_GAP_PX, `Single-row oracleTop (${singleRow.oracleTop}) must clear boss bar + gap`);

  const wrappedTwoRow = computeTopStackOffsets(112, 32, 0);
  assert.equal(wrappedTwoRow.bossTop, 120, "Wrapped 2-row HUD (112px) must push boss bar down to 120px");
  assert.equal(wrappedTwoRow.oracleTop, 160, "Oracle must stack cleanly below wrapped boss bar (160px)");

  const narrowNotch = computeTopStackOffsets(146, 36, 44);
  assert.ok(narrowNotch.bossTop >= 146 + HUD_STACK_GAP_PX, "3-row narrow HUD + notch must keep >=8px gap above boss bar");
  assert.ok(narrowNotch.oracleTop >= narrowNotch.bossTop + 36 + HUD_STACK_GAP_PX, "Oracle must keep >=8px gap below tall boss bar");

  const nanFallback = computeTopStackOffsets(Number.NaN, Number.POSITIVE_INFINITY, -10);
  assert.ok(Number.isFinite(nanFallback.bossTop) && nanFallback.bossTop >= 64, "Non-finite hudTopBottom must fall back cleanly to >=64px");
  assert.ok(Number.isFinite(nanFallback.oracleTop) && nanFallback.oracleTop >= nanFallback.bossTop + 40, "Non-finite bossBarHeight must keep >=40px oracle spacing");

  // 21b. Static CSS & HUD hot-path contracts
  const cssSrc = fs.readFileSync(new URL("../styles/main.css", import.meta.url), "utf8");
  const hudSrc = fs.readFileSync(new URL("../src/platform/hud.js", import.meta.url), "utf8");
  const swSrc = fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8");

  assert.ok(cssSrc.includes("--boss-bar-top:"), "main.css must define --boss-bar-top SSOT variable");
  assert.ok(cssSrc.includes("--oracle-top:"), "main.css must define --oracle-top SSOT variable");
  assert.ok(/\.boss-bar-wrap\s*\{[\s\S]*?top:\s*var\(--boss-bar-top\)/.test(cssSrc), ".boss-bar-wrap must consume var(--boss-bar-top)");
  assert.ok(/\.hallucination-oracle\s*\{[\s\S]*?top:\s*var\(--oracle-top\)/.test(cssSrc), ".hallucination-oracle must consume var(--oracle-top)");
  assert.ok(!cssSrc.includes("top: calc(60px + var(--safe-top))"), "Hardcoded 60px boss-bar collision offset must be removed");
  assert.ok(!cssSrc.includes("top: calc(96px + var(--safe-top))"), "Hardcoded 96px oracle collision offset must be removed");
  assert.ok(/#stageLabel,\s*#streakLabel\s*\{[^}]*flex-shrink:\s*0/.test(cssSrc), "#stageLabel and #streakLabel must be protected with flex-shrink: 0");
  assert.ok(/\.hud-bottom \.desktop-only,\s*\.hud-bottom \.touch-only\s*\{[^}]*min-width:\s*0/.test(cssSrc), "Middle HUD hints must have min-width: 0 for flex ellipsis");
  assert.ok(/@media \(max-width: 640px\)[\s\S]*?\.safe-controls\s*\{[^}]*flex-wrap:\s*wrap/.test(cssSrc), "Narrow-screen .safe-controls must allow flex-wrap");
  assert.ok(/@media \(max-width: 640px\)[\s\S]*?\.safe-btn\s*\{[^}]*min-height:\s*44px[^}]*min-width:\s*44px/.test(cssSrc), "Narrow-screen buttons must preserve 44x44px WCAG touch targets");
  assert.ok(/@media \(max-width: 420px\)[\s\S]*?\.hud-bottom \.touch-only\s*\{[^}]*display:\s*none/.test(cssSrc), "<=420px phones must hide verbose touch hint to protect #streakLabel");

  // Ensure syncTopStackOffsets is NEVER invoked inside 60Hz updateLiveScore()
  const liveScoreMatch = hudSrc.match(/updateLiveScore\(sim\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(liveScoreMatch && !liveScoreMatch[0].includes("syncTopStackOffsets"), "syncTopStackOffsets must never run inside 60Hz updateLiveScore()");
  assert.ok(swSrc.includes("dream-heresy132-v1.24.0"), "sw.js cache version must match v1.24.0");

  console.log("[verify-sim] 21/21 v1.22 ZERO-OVERLAP TOP HUD STACK & NARROW-SCREEN ANTI-CLIP PASS");
}

// ── Suite 22: v1.23 Coalesced HUD Dirty Flush, Incremental Zero-FSL Diff & scaleX Boss Bar ──
{
  // 22a. Pure computeBossHpRatio() boundary & non-finite safety
  assert.equal(computeBossHpRatio(2250, 4500), 0.5);
  assert.equal(computeBossHpRatio(0, 4500), 0);
  assert.equal(computeBossHpRatio(-120, 4500), 0);
  assert.equal(computeBossHpRatio(9999, 4500), 1);
  assert.equal(computeBossHpRatio(Number.NaN, 4500), 0);
  assert.equal(computeBossHpRatio(1000, 0), 0);
  assert.equal(computeBossHpRatio(1000, Number.POSITIVE_INFINITY), 0);

  // 22b. Headless Mock DOM: 30 rapid Boss hits must cause ZERO extra heart/relic rebuilds and ZERO FSL (getBoundingClientRect)
  const prevDoc = globalThis.document;
  try {
    let rectReads = 0;
    let heartRebuilds = 0;
    let relicWrites = 0;
    const makeEl = (id = "") => {
      const classes = new Set();
      let inner = "";
      const el = {
        id,
        style: {},
        textContent: "",
        children: [],
        attrs: {},
        dataset: {},
        classList: {
          add(c) { classes.add(c); },
          remove(c) { classes.delete(c); },
          toggle(c, f) { if (f === undefined) { if (classes.has(c)) classes.delete(c); else classes.add(c); } else if (f) classes.add(c); else classes.delete(c); return classes.has(c); },
          contains(c) { return classes.has(c); },
        },
        addEventListener() {},
        setAttribute(k, v) { this.attrs[k] = String(v); },
        appendChild(child) { this.children.push(child); },
        querySelector() { return null; },
        querySelectorAll() { return []; },
        getBoundingClientRect() { rectReads++; return { bottom: 56, height: 30 }; },
        get innerHTML() { return inner; },
        set innerHTML(v) {
          inner = String(v);
          if (id === "heartsWrap" && inner === "") {
            heartRebuilds++;
            this.children.length = 0;
          }
          if (id === "hudRelics") relicWrites++;
        },
      };
      return el;
    };
    const byId = new Map();
    const hudTopEl = makeEl("hudTop");
    const docRoot = { style: { setProperty() {} } };
    globalThis.document = {
      documentElement: docRoot,
      body: makeEl("body"),
      activeElement: null,
      title: "",
      getElementById(id) {
        if (!byId.has(id)) byId.set(id, makeEl(id));
        return byId.get(id);
      },
      querySelector(sel) {
        return sel === ".hud-top" ? hudTopEl : null;
      },
      createElement(tag) {
        return makeEl(tag);
      },
    };

    const hud23 = new HudController({ initialModeId: "arcade" });
    const sim23 = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
    sim23.startRun("arcade");
    sim23.enterBoss();

    // First full render on Boss entry
    hud23.renderFull(sim23);
    const rectsAfterEntry = rectReads;
    const heartsAfterEntry = heartRebuilds;
    const relicsAfterEntry = relicWrites;
    assert.equal(heartsAfterEntry, 1, "Initial renderFull must build hearts once");

    // 30 rapid Boss HP hits (same player HP, same relics)
    for (let i = 1; i <= 30; i++) {
      sim23.boss.hp = Math.max(100, sim23.boss.hp - 50);
      hud23.renderFull(sim23);
    }
    assert.equal(heartRebuilds, heartsAfterEntry, "30 Boss HP updates must NOT rebuild heartsWrap DOM");
    assert.equal(relicWrites, relicsAfterEntry, "30 Boss HP updates must NOT rewrite hudRelics innerHTML");
    assert.equal(rectReads, rectsAfterEntry, "30 Boss HP updates must trigger ZERO getBoundingClientRect() FSL calls");

    const bossFillEl = byId.get("bossFill");
    assert.ok(String(bossFillEl.style.transform || "").startsWith("scaleX("), "Boss HP bar must animate via compositor-only scaleX()");
    assert.equal(bossFillEl.style.width, undefined, "Boss HP bar must not mutate layout-triggering style.width");

    // Player loses 1 HP (same maxHp): updates existing heart spans in-place with ZERO DOM rebuilds & ZERO FSL
    sim23.hp = sim23.maxHp - 1;
    hud23.renderFull(sim23);
    assert.equal(heartRebuilds, heartsAfterEntry, "Same-maxHp damage must update heart spans in-place without rebuilding DOM");
    assert.equal(rectReads, rectsAfterEntry, "In-place heart update must not trigger getBoundingClientRect() FSL");

    // Adding a relic structurally changes top HUD -> triggers exactly 1 hudRelics write & 1 stack sync
    sim23.relics.push({ id: "twin", tag: "◎寬容環", desc: "" });
    hud23.renderFull(sim23);
    assert.equal(relicWrites, relicsAfterEntry + 1, "Adding a relic must update hudRelics once");
    assert.ok(rectReads > rectsAfterEntry, "Structural relic change must re-sync top HUD stack offsets");
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }

  // 22c. Static contracts for rAF coalescing in main.js, GPU scaleX in main.css & v1.23.0 version sync
  const main23 = fs.readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  const css23 = fs.readFileSync(new URL("../styles/main.css", import.meta.url), "utf8");
  assert.ok(/case "hud_dirty":\s*hudDirty\s*=\s*true;/.test(main23), "main.js must coalesce hud_dirty into a per-frame boolean flag");
  assert.ok(/if\s*\(hudDirty\)\s*\{\s*hudDirty\s*=\s*false;\s*hud\?\.renderFull\(sim\);/.test(main23), "main.js must flush hudDirty at most once per rAF");
  assert.ok(/\.boss-fill\s*\{[\s\S]*?transform-origin:\s*left center;[\s\S]*?transition:\s*transform 0\.08s linear;/.test(css23), ".boss-fill must use GPU transform: scaleX()");

  console.log("[verify-sim] 22/22 v1.23 COALESCED HUD DIRTY FLUSH, ZERO-FSL DIFF & SCALEX BOSS BAR PASS");
}

// ── Suite 23: v1.24 Boss P3 Shard Pull Range SSOT Alignment & Armed-Speed Feedback ──
{
  // 23a. SSOT getShardPullRange() across default & twin relic
  const sim24 = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
  sim24.startRun("arcade");
  assert.equal(sim24.getShardPullRange(), 140 + SHARD_PULL_EXTRA_R, "Default shard pull range must be 140 + 75 = 215");
  sim24.relics.push({ id: "twin", tag: "◎寬容環", desc: "" });
  assert.equal(sim24.getShardPullRange(), 185 + SHARD_PULL_EXTRA_R, "Twin relic shard pull range must be 185 + 75 = 260");

  // 23b. Physics + CanvasRenderer SSOT alignment in the old 225..240 & 240..260 mismatch zones
  const renderP3Shard = (simInst, comfortMode = false) => {
    const dashedLines = [];
    const strokes = [];
    let currentDash = [];
    const dashStack = [];
    const mockCtx = {
      fillStyle: "", strokeStyle: "", lineWidth: 1, lineCap: "butt", globalAlpha: 1,
      font: "", textAlign: "left", textBaseline: "alphabetic", shadowBlur: 0, shadowColor: "",
      setTransform() {}, clearRect() {}, fillRect() {}, strokeRect() {},
      translate() {}, rotate() {}, scale() {}, transform() {},
      save() { dashStack.push(currentDash); },
      restore() { currentDash = dashStack.pop() || []; },
      setLineDash(arr) { currentDash = Array.isArray(arr) ? arr.slice() : []; },
      beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, rect() {}, roundRect() {},
      arc() {}, fillText() {},
      stroke() {
        if (currentDash.length > 0) dashedLines.push({ strokeStyle: this.strokeStyle, lineWidth: this.lineWidth });
        strokes.push({ strokeStyle: this.strokeStyle, fillStyle: this.fillStyle, lineWidth: this.lineWidth, dashed: currentDash.length > 0 });
      },
      createRadialGradient() { return { addColorStop() {} }; },
    };
    const mockCanvas = { getContext: () => mockCtx, width: 1280, height: 720 };
    const renderer = new CanvasRenderer(mockCanvas);
    renderer.resize(1280, 720, 1);
    renderer.setComfortMode(comfortMode);
    renderer.render(simInst, { index: 4, beatInBar: 0, frac: 0.5, distSec: 0.2, signedSec: 0.2 }, false);
    return { dashedLines, strokes };
  };

  // Case 1: Default haloR=150 (pullRange=225), shard at d=232px -> neither physics nor tether line activates
  const simDef = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
  simDef.startRun("arcade");
  simDef.enterBoss();
  simDef.boss.phase = 3;
  simDef.setPointer(400, 360);
  simDef.setTether(true);
  simDef.uiShards = [{ x: 632, y: 360, vx: 0, vy: 0, w: 92, h: 34, word: "護盾", counter: "護盾碎裂", label: "HUD", alive: true }];
  const resOut = renderP3Shard(simDef, false);
  assert.equal(
    resOut.dashedLines.some((l) => l.strokeStyle.includes("255, 232, 163") || l.strokeStyle.includes("255, 209, 102")),
    false,
    "Default shard at 232px (>215px SSOT) must NOT draw a lying tether line"
  );
  simDef.step(FIXED_DT);
  assert.equal(simDef.uiShards[0].vx, 0, "Default shard at 232px (>215px SSOT) must not be pulled by physics");

  // Case 2: Twin relic haloR=185 (pullRange=260), shard at d=250px -> BOTH physics AND tether line activate
  simDef.relics.push({ id: "twin", tag: "◎寬容環", desc: "" });
  simDef.uiShards[0].x = 650;
  simDef.uiShards[0].vx = 0;
  simDef.uiShards[0].vy = 0;
  const resIn = renderP3Shard(simDef, false);
  assert.equal(
    resIn.dashedLines.some((l) => l.strokeStyle.includes("255, 232, 163") || l.strokeStyle.includes("255, 209, 102")),
    true,
    "Twin-relic shard at 250px (<260px SSOT) MUST draw tether line"
  );
  simDef.step(FIXED_DT);
  assert.ok(Math.hypot(simDef.uiShards[0].vx, simDef.uiShards[0].vy) > 10, "Twin-relic shard at 250px (<260px SSOT) must be pulled by physics");

  // 23c. Armed-speed visual feedback (s > SHARD_IMPACT_SPEED) & Boss impact damage
  simDef.uiShards[0].vx = 40;
  simDef.uiShards[0].vy = 0;
  const resSlow = renderP3Shard(simDef, false);
  assert.ok(
    resSlow.strokes.some((st) => !st.dashed && st.lineWidth === 2 && st.fillStyle === "rgba(38, 6, 8, 0.92)"),
    "Unarmed slow shard must render standard 2px border"
  );
  simDef.uiShards[0].vx = SHARD_IMPACT_SPEED + 60;
  simDef.uiShards[0].vy = 0;
  const resFast = renderP3Shard(simDef, false);
  assert.ok(
    resFast.strokes.some((st) => !st.dashed && st.lineWidth > 2.5 && st.strokeStyle === "#FFD166"),
    "Armed high-speed shard (>190 px/s) must highlight with thicker gold border"
  );
  // Boss impact at armed speed within SHARD_BOSS_HIT_R deals >= 340 damage
  simDef.uiShards[0].x = simDef.boss.x + SHARD_BOSS_HIT_R - 10;
  simDef.uiShards[0].y = simDef.boss.y;
  const bossHpBefore = simDef.boss.hp;
  simDef.step(FIXED_DT);
  assert.equal(simDef.uiShards[0].alive, false, "Armed shard colliding within SHARD_BOSS_HIT_R must shatter");
  assert.ok(simDef.boss.hp <= bossHpBefore - 340, "Armed shard impact must deal >= 340 Boss damage");

  // 23d. Static contract: zero hardcoded d < 240 in canvas-renderer.js, SSOT getShardPullRange wired in both modules
  const sim24Src = fs.readFileSync(new URL("../src/core/simulation.js", import.meta.url), "utf8");
  const ren24Src = fs.readFileSync(new URL("../src/render/canvas-renderer.js", import.meta.url), "utf8");
  assert.equal(ren24Src.includes("if (d < 240)"), false, "canvas-renderer.js must not hardcode d < 240");
  assert.ok(sim24Src.includes("getShardPullRange()") && ren24Src.includes("getShardPullRange"), "Both simulation and renderer must share getShardPullRange()");

  console.log("[verify-sim] 23/23 v1.24 BOSS P3 SHARD PULL SSOT & ARMED-SPEED FEEDBACK PASS");
}

console.log("[verify-sim] ALL 4 RULE MODULES + v1.5–v1.24 FULL SUITE VERIFIED HEADLESSLY!");
