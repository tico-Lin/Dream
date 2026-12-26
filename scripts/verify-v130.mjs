/**
 * Suite 29 (v1.30.0) — All-Ages Personal Best Live Feedback, Max Streak & Mode End-Screen Growth Telemetry:
 *  29a: maxStreak tracking across streak gain, miss reset, startRun & returnToTitle reset
 *  29b: In-run PB break 1-time warm-gold float ("★ 突破個人紀錄！") & gentle safetyVent chime
 *  29c: finishGame() emits maxStreak, rhythmRank, avgAbsMs, breaksLanded & prevBest
 *  29d: formatEndScreenGrowth() pure unit tests across all 4 modes (new PB delta, <=15% near-miss, defaults)
 *  29e: Version & PWA cache sync (v1.30.0)
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { FIXED_DT } from "../src/core/constants.js";
import { GameSimulation } from "../src/core/simulation.js";
import { formatEndScreenGrowth } from "../src/platform/hud.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

// =========================================================================
// 29a. maxStreak Tracking & Clean Lifecycle Reset
// =========================================================================
{
  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "arcade" });
  sim.startRun("arcade");
  assert.equal(sim.maxStreak, 0, "maxStreak starts at 0");

  for (let k = 0; k < 4; k++) {
    sim.blastCd = 0;
    sim.hitstop = 0;
    const res = sim.triggerBeatBlast({ distSec: 0.01, signedSec: 0.01 });
    assert.equal(res, "PERFECT");
  }
  assert.equal(sim.streak, 4);
  assert.equal(sim.maxStreak, 4, "maxStreak tracks peak streak");

  // Force MISS outside warmup
  sim.warmupBeats = 10;
  sim.warmupBlasted = true;
  sim.overSyncWarning = false;
  sim.blastCd = 0;
  sim.hitstop = 0;
  assert.equal(sim.triggerBeatBlast({ distSec: 0.22, signedSec: 0.22 }), "MISS");
  assert.equal(sim.streak, 0, "MISS resets current streak");
  assert.equal(sim.maxStreak, 4, "MISS must preserve maxStreak");

  // Clean reset on returnToTitle & startRun
  sim.returnToTitle();
  assert.equal(sim.maxStreak, 0, "returnToTitle resets maxStreak");
  sim.startRun("arcade", 500);
  assert.equal(sim.maxStreak, 0, "startRun resets maxStreak");
  assert.equal(sim.prevBestScore, 500, "startRun stores prevBestScore");

  console.log("[verify-v130] 29a MAX STREAK TRACKING & RESET PASS");
}

// =========================================================================
// 29b. In-Run PB Break 1-Time Warm-Gold Float & Gentle Chime
// =========================================================================
{
  // When prevBest === 0 (first-ever run), must NOT fire mid-run PB break toast
  const events0 = [];
  const sim0 = new GameSimulation({ width: 1280, height: 720, modeId: "arcade", onEvent: (e) => events0.push(e) });
  sim0.startRun("arcade", 0);
  sim0.score = 150;
  sim0.step(FIXED_DT);
  assert.equal(sim0._pbBroken, false, "First-ever run (prevBest=0) must not trigger mid-run PB toast");
  assert.ok(!sim0.floats.some((f) => f.text.includes("突破個人紀錄")), "No PB toast when prevBest=0");

  // When prevBest > 0 and score surpasses prevBest -> fires strictly ONCE with #FFD166 & safetyVent
  const events1 = [];
  const sim1 = new GameSimulation({ width: 1280, height: 720, modeId: "arcade", onEvent: (e) => events1.push(e) });
  sim1.startRun("arcade", 100);
  sim1.score = 100;
  sim1.step(FIXED_DT);
  assert.equal(sim1._pbBroken, false, "Exact tie (score === prevBest) does not trigger PB break yet");

  sim1.score = 105;
  sim1.step(FIXED_DT);
  assert.equal(sim1._pbBroken, true, "Surpassing prevBest sets _pbBroken");
  const pbFloats = sim1.floats.filter((f) => f.text === "★ 突破個人紀錄！");
  assert.equal(pbFloats.length, 1, "Exactly 1 PB break float must appear");
  assert.equal(pbFloats[0].color, "#FFD166", "PB break float must use comfort-safe warm gold #FFD166");
  assert.ok(pbFloats[0].y >= 84, "PB break float stays safely below top HUD");
  assert.equal(
    events1.filter((e) => e.type === "sound" && e.name === "safetyVent").length,
    1,
    "PB break plays gentle 1-voice safetyVent chime"
  );

  // Subsequent frames must NOT re-trigger
  sim1.score = 250;
  sim1.step(FIXED_DT);
  sim1.step(FIXED_DT);
  assert.equal(
    sim1.floats.filter((f) => f.text === "★ 突破個人紀錄！").length,
    1,
    "PB break toast must fire strictly once per run"
  );

  console.log("[verify-v130] 29b IN-RUN PB BREAK 1-TIME FEEDBACK PASS");
}

// =========================================================================
// 29c. finishGame() Emits Mode-Specific Growth Telemetry
// =========================================================================
{
  // Rhythm mode emits rhythmRank, avgAbsMs, maxStreak, prevBest
  const rEvents = [];
  const rSim = new GameSimulation({ width: 1280, height: 720, modeId: "rhythm", onEvent: (e) => rEvents.push(e) });
  rSim.startRun("rhythm", 200);
  rSim.blastCd = 0;
  rSim.triggerBeatBlast({ distSec: 0.015, signedSec: 0.015 });
  rSim.blastCd = 0;
  rSim.triggerBeatBlast({ distSec: 0.025, signedSec: -0.025 });
  rSim.finishGame(true);
  const rOver = rEvents.find((e) => e.type === "game_over");
  assert.ok(rOver, "Rhythm game_over event emitted");
  assert.equal(rOver.maxStreak, 2);
  assert.equal(rOver.rhythmRank, "S+");
  assert.equal(rOver.avgAbsMs, 20, "avgAbsMs should be rounded mean of 15ms and 25ms = 20ms");
  assert.equal(rOver.prevBest, 200);

  // Hallucination mode emits breaksLanded
  const hEvents = [];
  const hSim = new GameSimulation({ width: 1280, height: 720, modeId: "hallucination", onEvent: (e) => hEvents.push(e) });
  hSim.startRun("hallucination", 300);
  hSim.hallucination.breaksLanded = 3;
  hSim.maxStreak = 7;
  hSim.finishGame(false);
  const hOver = hEvents.find((e) => e.type === "game_over");
  assert.ok(hOver, "Hallucination game_over event emitted");
  assert.equal(hOver.breaksLanded, 3);
  assert.equal(hOver.maxStreak, 7);
  assert.equal(hOver.prevBest, 300);

  console.log("[verify-v130] 29c GAME_OVER GROWTH TELEMETRY PASS");
}

// =========================================================================
// 29d. formatEndScreenGrowth() Pure Formatting Across All 4 Modes
// =========================================================================
{
  // New PB with positive delta
  const g1 = formatEndScreenGrowth({
    won: true,
    modeId: "arcade",
    score: 1250,
    best: 1250,
    isNew: true,
    prevBest: 1000,
    maxStreak: 18,
  });
  assert.equal(g1.quote, "★ 突破個人紀錄！比上次多 +250 分！");
  assert.equal(g1.metricTag, "最高連拍 18");

  // Near-miss within 15% of PB encourages replay
  const g2 = formatEndScreenGrowth({
    won: false,
    modeId: "roguelite",
    score: 900,
    best: 1000,
    isNew: false,
    prevBest: 1000,
    maxStreak: 11,
  });
  assert.equal(g2.quote, "只差 100 分就破紀錄，再挑戰一次！");
  assert.equal(g2.metricTag, "最高連拍 11");

  // Far from PB (>15%) falls back to gentle default quote
  const g3 = formatEndScreenGrowth({
    won: false,
    modeId: "arcade",
    score: 500,
    best: 1000,
    isNew: false,
    prevBest: 1000,
    maxStreak: 0,
  });
  assert.equal(g3.quote, "差一點就抓到節拍了，再試一次吧！");
  assert.equal(g3.metricTag, "");

  // Rhythm mode displays rank, ±ms, and maxStreak
  const g4 = formatEndScreenGrowth({
    won: true,
    modeId: "rhythm",
    score: 800,
    best: 800,
    isNew: true,
    prevBest: 0,
    maxStreak: 24,
    rhythmRank: "S",
    avgAbsMs: 19,
  });
  assert.equal(g4.quote, "節奏完全掌握在你手裡！");
  assert.equal(g4.metricTag, "[S] ±19ms · 最高連拍 24");

  // Hallucination mode displays breaksLanded and maxStreak
  const g5 = formatEndScreenGrowth({
    won: false,
    modeId: "hallucination",
    score: 420,
    best: 420,
    isNew: true,
    prevBest: 0,
    maxStreak: 9,
    breaksLanded: 4,
  });
  assert.equal(g5.quote, "已寫下首筆個人紀錄，再挑戰更高分吧！");
  assert.equal(g5.metricTag, "破防 4 次 · 最高連拍 9");

  console.log("[verify-v130] 29d FORMAT END-SCREEN GROWTH PURE UNIT PASS");
}

// =========================================================================
// 29e. Version & PWA Cache Sync (v1.30.0)
// =========================================================================
{
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  const sw = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  const readme = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");
  assert.equal(pkg.version, "1.30.0", "package.json version must be 1.30.0");
  assert.ok(sw.includes('"dream-heresy132-v1.30.0"'), "sw.js CACHE_NAME must be dream-heresy132-v1.30.0");
  assert.ok(readme.includes("### v1.30.0"), "README.md must document v1.30.0");

  console.log("[verify-v130] 29e VERSION & PWA CACHE SYNC PASS");
}

console.log("[verify-v130] ALL 5/5 v1.30.0 ALL-AGES PB FEEDBACK & GROWTH TELEMETRY CHECKS PASSED!");
