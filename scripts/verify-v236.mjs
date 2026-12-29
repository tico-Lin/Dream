/**
 * Dream 2.0 — v2.36.0 PULSE CATCH Cartridge Verification Suite
 * Covers:
 *   Suite 1: Headless PulseCatchEngine invariants (50-seed simulations, reachability fairness,
 *            single-scoring per item, PERFECT center core bonus, hazard & miss life deduction,
 *            gold-miss zero penalty, 60Hz vs 120Hz equivalence, NaN/negative/extreme dt safety)
 *   Suite 2: Mobile 360x640 safe-zone (PLAY_TOP >= 166), decoupled bottom thumb rail,
 *            Test 58 real-time visibilitychange + window blur idempotent pause & 180ms resume guard,
 *            comfortMode palette, button blur(), role="dialog" & DRM2- save-code roundtrip
 *   Suite 3: Registry (>= 11 playable), sw.js v2.36.0 precache coverage, package.json sync
 *            & zero age-stereotype scan
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  WORLD_W,
  WORLD_H,
  PLAY_TOP,
  CATCHER_Y,
  MAX_ITEMS,
  MAX_LIVES,
  STATUS_READY,
  STATUS_PLAYING,
  STATUS_PAUSED,
  STATUS_OVER,
  KIND_STAR,
  KIND_GOLD,
  KIND_HAZARD,
  EVT_CATCH,
  EVT_PERFECT,
  EVT_GOLD,
  EVT_HAZARD,
  EVT_MISS,
  EVT_GAME_OVER,
  makeMulberry32,
  PulseCatchEngine,
} from "../src/games/pulse-catch/engine.js";
import { GAME_REGISTRY } from "../src/games/registry.js";
import {
  recordGameResult,
  loadState,
  exportSaveCode,
  importSaveCode,
} from "../src/core/storage.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

if (typeof globalThis.localStorage === "undefined") {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
}

let passed = 0;
let failed = 0;

function suite(name, fn) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ ${name}\n    ${err?.stack || err}`);
    failed++;
  }
}

console.log("[verify-v236] Running PULSE CATCH verification suites...");

suite("1. Headless PulseCatchEngine 50-seed invariants, 60/120Hz equivalence & boundary safety", () => {
  // 1a. 50 fixed-seed simulations verify finite numbers, valid bounds & clean reset
  for (let seed = 1; seed <= 50; seed++) {
    const eng = new PulseCatchEngine({ rng: makeMulberry32(seed * 6151) });
    assert.equal(eng.status, STATUS_READY);
    eng.start();
    assert.equal(eng.status, STATUS_PLAYING);

    for (let f = 0; f < 240; f++) {
      // Steer toward lowest active star/gold
      let bestY = -1;
      let targetX = eng.catcherX;
      for (let i = 0; i < MAX_ITEMS; i++) {
        if (eng.itemActive[i] && eng.itemKind[i] !== KIND_HAZARD && eng.itemY[i] > bestY) {
          bestY = eng.itemY[i];
          targetX = eng.itemX[i];
        }
      }
      eng.setCatcherX(targetX);
      eng.step(1 / 60);
      assert.ok(Number.isFinite(eng.score) && eng.score >= 0);
      assert.ok(eng.lives >= 0 && eng.lives <= MAX_LIVES);
      assert.ok(eng.maxCombo >= eng.combo);
      for (let i = 0; i < MAX_ITEMS; i++) {
        if (eng.itemActive[i]) {
          assert.ok(eng.itemX[i] > 0 && eng.itemX[i] < WORLD_W, "Item X must stay inside world bounds");
          assert.ok(eng.itemY[i] >= PLAY_TOP, "Item Y must stay below PLAY_TOP (166)");
        }
      }
      if (eng.status === STATUS_OVER) break;
    }
  }

  // 1b. Exact center PERFECT catch & single-scoring guarantee
  const eng = new PulseCatchEngine({ rng: makeMulberry32(42) });
  eng.reset({ startPlaying: true });
  eng.catcherX = 180;
  eng.itemActive[0] = 1;
  eng.itemKind[0] = KIND_STAR;
  eng.itemX[0] = 180;
  eng.itemY[0] = CATCHER_Y - 12;
  eng.itemVy[0] = 200;
  eng.itemR[0] = 13;

  const f1 = eng.step(1 / 60);
  assert.ok((f1 & EVT_CATCH) && (f1 & EVT_PERFECT), "Center star catch must emit EVT_CATCH | EVT_PERFECT");
  assert.equal(eng.itemActive[0], 0, "Caught item must immediately deactivate (single-scoring)");
  assert.equal(eng.score, 150, "100 * 1x * 1.5 PERFECT = 150");
  assert.equal(eng.combo, 1);

  // 1c. Gold star catch (+300 * 1.5 = 450) & gold miss zero heart penalty
  eng.itemActive[1] = 1;
  eng.itemKind[1] = KIND_GOLD;
  eng.itemX[1] = 180;
  eng.itemY[1] = CATCHER_Y - 12;
  eng.itemVy[1] = 200;
  eng.itemR[1] = 15;
  const fGold = eng.step(1 / 60);
  assert.ok((fGold & EVT_GOLD) && (fGold & EVT_PERFECT));
  assert.equal(eng.score, 150 + 450);

  // Missing a gold star must NOT deduct lives
  const livesBeforeGoldMiss = eng.lives;
  eng.itemActive[2] = 1;
  eng.itemKind[2] = KIND_GOLD;
  eng.itemX[2] = 30;
  eng.itemY[2] = CATCHER_Y + 46;
  eng.itemVy[2] = 200;
  eng.itemR[2] = 15;
  eng.step(1 / 60);
  assert.equal(eng.lives, livesBeforeGoldMiss, "Missing bonus gold star must not deduct a heart");

  // 1d. Hazard collision deducts 1 heart, resets combo, and 3rd damage triggers STATUS_OVER
  eng.itemActive[3] = 1;
  eng.itemKind[3] = KIND_HAZARD;
  eng.itemX[3] = 180;
  eng.itemY[3] = CATCHER_Y - 10;
  eng.itemVy[3] = 200;
  eng.itemR[3] = 14;
  const fHaz = eng.step(1 / 60);
  assert.ok(fHaz & EVT_HAZARD, "Hazard hit must emit EVT_HAZARD");
  assert.equal(eng.lives, MAX_LIVES - 1);
  assert.equal(eng.combo, 0);

  // Force 2 star misses -> STATUS_OVER + frozen score
  eng.invulnSec = 0;
  eng.itemActive[4] = 1;
  eng.itemKind[4] = KIND_STAR;
  eng.itemX[4] = 30;
  eng.itemY[4] = CATCHER_Y + 48;
  eng.itemVy[4] = 200;
  eng.itemR[4] = 13;
  assert.ok(eng.step(1 / 60) & EVT_MISS);
  assert.equal(eng.lives, 1);

  eng.itemActive[5] = 1;
  eng.itemKind[5] = KIND_STAR;
  eng.itemX[5] = 30;
  eng.itemY[5] = CATCHER_Y + 48;
  eng.itemVy[5] = 200;
  eng.itemR[5] = 13;
  const fOver = eng.step(1 / 60);
  assert.ok(fOver & EVT_GAME_OVER, "Last heart loss must emit EVT_GAME_OVER");
  assert.equal(eng.status, STATUS_OVER);
  const frozenScore = eng.score;
  eng.step(0.05);
  assert.equal(eng.score, frozenScore, "Score must remain frozen after game over");

  // 1e. 60Hz vs 120Hz fixed-step equivalence
  const eng60 = new PulseCatchEngine({ rng: makeMulberry32(777) });
  const eng120 = new PulseCatchEngine({ rng: makeMulberry32(777) });
  eng60.reset({ startPlaying: true });
  eng120.reset({ startPlaying: true });
  for (let i = 0; i < 60; i++) eng60.step(1 / 60);
  for (let i = 0; i < 120; i++) eng120.step(1 / 120);
  assert.equal(eng60.score, eng120.score, "60Hz and 120Hz must yield identical score");
  assert.equal(eng60.lives, eng120.lives, "60Hz and 120Hz must yield identical lives");
  assert.ok(Math.abs(eng60.elapsedSec - eng120.elapsedSec) < 1e-6, "60Hz and 120Hz elapsedSec must match");

  // 1f. Idempotent pause & NaN/negative/extreme dt safety
  assert.equal(eng60.setPaused(true), true);
  assert.equal(eng60.setPaused(true), false, "Second pause must be idempotent no-op");
  assert.equal(eng60.status, STATUS_PAUSED);
  const pausedElapsed = eng60.elapsedSec;
  eng60.step(0.05);
  assert.equal(eng60.elapsedSec, pausedElapsed, "Paused engine must not advance time");
  assert.equal(eng60.setPaused(false), true);
  eng60.step(NaN);
  eng60.step(-5);
  eng60.step(Infinity);
  eng60.step(999);
  assert.ok(Number.isFinite(eng60.elapsedSec));
});

suite("2. Mobile 360x640 safe-zone, decoupled thumb rail, Test 58 auto-pause, comfortMode & DRM2-", () => {
  assert.ok(PLAY_TOP >= 166, `PLAY_TOP (${PLAY_TOP}) must be >= 166`);
  assert.ok(CATCHER_Y < 560 && WORLD_H - CATCHER_Y >= 100, "Floating catcher must leave decoupled bottom thumb rail");

  const idxSrc = readFileSync(resolve(root, "src/games/pulse-catch/index.js"), "utf8");
  // Test 58 real-time auto-pause contract
  assert.ok(idxSrc.includes('document.addEventListener("visibilitychange", onVisibilityChange)'), "Must bind visibilitychange (Test 58)");
  assert.ok(idxSrc.includes('document.removeEventListener("visibilitychange", onVisibilityChange)'), "Must unbind visibilitychange in destroy()");
  assert.ok(idxSrc.includes('window.addEventListener("blur", onWindowBlur)'), "Must bind window blur (Test 58)");
  assert.ok(idxSrc.includes('window.removeEventListener("blur", onWindowBlur)'), "Must unbind window blur in destroy()");
  assert.ok(idxSrc.includes("resumeGuardUntilMs = performance.now() + 180"), "Must guard resume with 180ms anti-accidental input window");
  assert.ok(!idxSrc.includes('addEventListener("focus"'), "Must NEVER auto-resume on window focus");

  // Touch, pointer cancel, multi-touch hijack & a11y contracts
  assert.ok(idxSrc.includes('touchAction = "none"'), "Canvas must set touch-action: none");
  assert.ok(idxSrc.includes("pointercancel") && idxSrc.includes("lostpointercapture"), "Must recover cleanly on pointercancel/lostpointercapture");
  assert.ok(idxSrc.includes("COMFORT_PALETTE"), "Must provide comfortMode palette");
  assert.ok(idxSrc.includes('role", "dialog"') && idxSrc.includes('aria-modal", "true"'), "Overlays must have dialog a11y roles");
  assert.ok(idxSrc.includes("backBtn.blur()") && idxSrc.includes("restartBtn.blur()") && idxSrc.includes("resumeBtn.blur()"), "Buttons must blur on click");

  // DRM2- roundtrip for pulse-catch
  globalThis.localStorage.clear();
  recordGameResult("pulse-catch", { score: 8450, combo: 22, rank: "A", accuracy: 94 });
  assert.equal(loadState().records["pulse-catch"]?.bestScore, 8450);
  const code = exportSaveCode();
  assert.ok(code.startsWith("DRM2-"));
  globalThis.localStorage.clear();
  const res = importSaveCode(code, { merge: true });
  assert.ok(res.ok, "DRM2- import must succeed");
  assert.equal(loadState().records["pulse-catch"]?.bestScore, 8450);
  assert.equal(loadState().records["pulse-catch"]?.bestCombo, 22);
});

suite("3. Registry (>= 11 playable), sw.js v2.36.0 precache, package.json sync & zero age-stereotype scan", () => {
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  assert.equal(pkg.version, "2.36.0");

  const sw = readFileSync(resolve(root, "sw.js"), "utf8");
  assert.ok(sw.includes("dream-arcade-v2.36.0"), "sw.js CACHE_NAME must be dream-arcade-v2.36.0");
  assert.ok(sw.includes('"./src/games/pulse-catch/engine.js"'), "sw.js must precache pulse-catch/engine.js");
  assert.ok(sw.includes('"./src/games/pulse-catch/index.js"'), "sw.js must precache pulse-catch/index.js");

  const entry = GAME_REGISTRY.find((g) => g.id === "pulse-catch");
  assert.ok(entry, "pulse-catch must be registered in GAME_REGISTRY");
  assert.equal(entry.status, "playable");
  assert.equal(entry.badge, "星雨接接");
  const playableCount = GAME_REGISTRY.filter((g) => g.status === "playable").length;
  assert.ok(playableCount >= 11, `Expected >= 11 playable cartridges, got ${playableCount}`);

  const bannedTerms = [
    "小" + "朋友",
    "兒" + "童",
    "銀" + "髮",
    "長" + "輩",
    "老" + "人",
    "青" + "年組",
    "年" + "輕人",
    "小" + "孩",
    "孩" + "童",
    "幼" + "童",
  ];
  const filesToScan = [
    "src/games/pulse-catch/engine.js",
    "src/games/pulse-catch/index.js",
    "src/games/registry.js",
    "README.md",
  ];
  for (const rel of filesToScan) {
    const text = readFileSync(resolve(root, rel), "utf8");
    for (const term of bannedTerms) {
      assert.ok(!text.includes(term), `Banned age-stereotype term found in ${rel}`);
    }
  }
});

console.log(`[verify-v236] Summary: ${passed}/${passed + failed} passed`);
if (failed > 0) {
  process.exit(1);
}
console.log("[verify-v236] ALL 3/3 SUITES PASSED!");
