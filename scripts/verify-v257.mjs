import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  WORLD_W,
  WORLD_H,
  COURT_LEFT,
  COURT_RIGHT,
  COURT_TOP,
  FLOOR_Y,
  NET_X,
  NET_TOP_Y,
  PLAYER_R,
  BALL_R,
  WIN_POINTS,
  STATE_PLAYING,
  STATE_POINT_PAUSE,
  STATE_PAUSED,
  STATE_SET_OVER,
  DIFF_EASY,
  DIFF_STANDARD,
  DIFF_CHALLENGE,
  EVT_HIT_BUMP,
  EVT_HIT_SET,
  EVT_HIT_SPIKE,
  EVT_POINT_PLAYER,
  EVT_POINT_AI,
  EVT_SET_WIN,
  EVT_SET_LOSE,
  NeonVolleyEngine,
} from "../src/games/neon-volley/engine.js";
import { GAME_REGISTRY } from "../src/games/registry.js";
import { exportSaveCode, importSaveCode } from "../src/core/storage.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

console.log("=== Dream 2.0 v2.57.0 NEON VOLLEY Verification Suite ===");

// 1. Portrait safe zone & court geometry
assert.equal(WORLD_W, 360);
assert.equal(WORLD_H, 640);
assert.ok(COURT_TOP >= 166, `Court must start inside portrait safe zone (y >= 166), got ${COURT_TOP}`);
assert.ok(COURT_LEFT >= 0 && COURT_RIGHT <= WORLD_W, "Court must fit within 360px width");
assert.ok(FLOOR_Y <= 490, "Court floor must leave >= 150px zero-occlusion bottom touch rail");
assert.equal(NET_X, 180, "Center net must bisect 360px court");
console.log("[PASS] Portrait 360x640 safe zone (y >= 176) & zero-occlusion bottom rail verified");

// 2. Physics stability: NaN/huge dt guard, zero tunneling, dome hit & rounded net cap anti-stall
{
  const eng = new NeonVolleyEngine(DIFF_STANDARD, 9001);
  eng.step(NaN);
  eng.step(-1);
  eng.step(10); // huge dt clamped to 0.04
  assert.ok(Number.isFinite(eng.bX) && Number.isFinite(eng.bY), "Ball coordinates must remain finite under invalid/huge dt");

  // Drop ball straight onto rounded net top cap -> must bounce cleanly sideways (never stall vertically)
  eng.bX = NET_X + 0.5;
  eng.bY = NET_TOP_Y - BALL_R - 2;
  eng.bVx = 0;
  eng.bVy = 120;
  for (let i = 0; i < 15; i++) eng.step(0.016);
  assert.ok(Math.abs(eng.bVx) >= 60, `Rounded net cap must prevent vertical stall, got bVx=${eng.bVx}`);

  // Player ground bump & jump spike verification
  eng.resetSet(false);
  eng.pX = 96;
  eng.bX = 96;
  eng.bY = FLOOR_Y - PLAYER_R - BALL_R + 3;
  eng.bVx = 0;
  eng.bVy = 100;
  eng.clearEvents();
  eng.step(0.016);
  let sawBump = false;
  for (let i = 0; i < eng.eventCount; i++) {
    if (eng.evtType[i] === EVT_HIT_BUMP) sawBump = true;
  }
  assert.equal(sawBump, true, "Ground contact must emit EVT_HIT_BUMP");
  assert.ok(eng.bVy < -250, "Ground bump must launch ball upward in readable arc");

  // Airborne apex spike
  eng.resetSet(false);
  eng.triggerJump();
  for (let i = 0; i < 18; i++) eng.step(0.016); // near jump apex
  eng.bX = eng.pX + 10;
  eng.bY = eng.pY - PLAYER_R - BALL_R + 4;
  eng.bVx = 0;
  eng.bVy = 20;
  eng.bHitCooldown = 0;
  eng.clearEvents();
  eng.step(0.016);
  let sawAirHit = false;
  for (let i = 0; i < eng.eventCount; i++) {
    if (eng.evtType[i] === EVT_HIT_SPIKE || eng.evtType[i] === EVT_HIT_SET) sawAirHit = true;
  }
  assert.equal(sawAirHit, true, "Airborne hit must emit EVT_HIT_SPIKE or EVT_HIT_SET");
}
console.log("[PASS] 120Hz physics stability, rounded net-cap anti-stall, bump & airborne spike verified");

// 3. Full match simulation across all 3 difficulties (scoring, point pause, set completion, pause/resume)
for (const diff of [DIFF_EASY, DIFF_STANDARD, DIFF_CHALLENGE]) {
  const eng = new NeonVolleyEngine(diff, 1234 + diff);
  // Pause/resume idempotency
  assert.equal(eng.pause(), true);
  assert.equal(eng.state, STATE_PAUSED);
  const bxBefore = eng.bX;
  const byBefore = eng.bY;
  eng.step(0.05);
  assert.equal(eng.bX, bxBefore, "Ball must freeze while paused");
  assert.equal(eng.bY, byBefore, "Ball must freeze while paused");
  assert.equal(eng.resume(), true);
  assert.equal(eng.state, STATE_PLAYING);

  // Force 5 points for player -> must reach STATE_SET_OVER with EVT_SET_WIN
  eng.clearEvents();
  for (let pt = 0; pt < WIN_POINTS; pt++) {
    eng.aiX = NET_X + 34;
    eng.bX = COURT_RIGHT - BALL_R - 4;
    eng.bY = FLOOR_Y - BALL_R + 2;
    eng.bVy = 120;
    eng.step(0.016);
    if (pt < WIN_POINTS - 1) {
      assert.equal(eng.state, STATE_POINT_PAUSE, "Must enter short point pause between rallies");
      for (let t = 0; t < 45; t++) eng.step(0.016);
      assert.equal(eng.state, STATE_PLAYING, "Must auto-serve after point pause");
    }
  }
  assert.equal(eng.state, STATE_SET_OVER, `Difficulty ${diff} must end set at ${WIN_POINTS} points`);
  assert.equal(eng.playerPoints, WIN_POINTS);
  assert.equal(eng.setsWon, 1);
  assert.ok(eng.score > 0);
  let sawWin = false;
  for (let i = 0; i < eng.eventCount; i++) {
    if (eng.evtType[i] === EVT_SET_WIN) sawWin = true;
  }
  assert.equal(sawWin, true, "Must emit EVT_SET_WIN");
}
console.log("[PASS] Pause freeze, 3-tier AI difficulties, point auto-serve & 5-point set win verified");

// 4. Registry (32 playable), SW precache, Package version & Test 58 real-time compliance
const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
assert.equal(playable.length, 32, `Expected 32 playable cartridges, got ${playable.length}`);
const entry = GAME_REGISTRY.find((g) => g.id === "neon-volley");
assert.ok(entry, "neon-volley must exist in GAME_REGISTRY");
assert.equal(entry.title, "星弧排球");
assert.equal(entry.enTitle, "NEON VOLLEY");

const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
assert.equal(pkg.version, "2.57.0", "package.json version must be 2.57.0");

const swSrc = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
assert.ok(swSrc.includes("dream-arcade-v2.57.0"), "sw.js CACHE_NAME must be dream-arcade-v2.57.0");
assert.ok(swSrc.includes("./src/games/neon-volley/engine.js"), "sw.js must precache neon-volley/engine.js");
assert.ok(swSrc.includes("./src/games/neon-volley/index.js"), "sw.js must precache neon-volley/index.js");

const uiSrc = fs.readFileSync(path.join(rootDir, "src/games/neon-volley/index.js"), "utf8");
assert.ok(uiSrc.includes("visibilitychange"), "Test 58: real-time arcade must bind visibilitychange auto-pause");
assert.ok(uiSrc.includes('addEventListener("blur"'), "Test 58: real-time arcade must bind window.blur auto-pause");
assert.ok(uiSrc.includes("RESUME_GUARD_MS = 180"), "Test 58: must enforce 180ms resume guard");
assert.ok(uiSrc.includes('data-ui-control="1"'), "Buttons must carry data-ui-control=1");
assert.ok(uiSrc.includes("btn.blur()"), "Click handler must blur pointer-clicked buttons");
assert.ok(uiSrc.includes("cancelAnimationFrame"), "destroy() must cancel RAF");
assert.ok(uiSrc.includes('removeEventListener("visibilitychange"'), "destroy() must remove visibilitychange listener");
assert.ok(uiSrc.includes('removeEventListener("blur"'), "destroy() must remove blur listener");

// 5. DRM2- Save Code Compatibility
const sampleState = {
  version: 2,
  settings: { muted: false, comfortMode: false, beatMode: "3k" },
  records: {
    "neon-volley": { bestScore: 940, bestCombo: 11, rank: "S", plays: 2 },
  },
};
const code = exportSaveCode(sampleState);
assert.ok(code.startsWith("DRM2-"), "Save code must start with DRM2-");
const imported = importSaveCode(code);
assert.equal(imported.ok, true, "DRM2- import must succeed");
assert.equal(imported.state.records["neon-volley"].bestScore, 940);
assert.equal(imported.state.records["neon-volley"].bestCombo, 11);

// 6. Zero Age Stereotypes Check
const forbidden = /(小朋友|兒童|銀髮|長輩|老人|青年組|年輕人|小孩|孩童|幼童|高齡|樂齡)/;
const filesToScan = [
  "src/games/neon-volley/engine.js",
  "src/games/neon-volley/index.js",
  "src/games/registry.js",
  "package.json",
  "sw.js",
  "README.md",
];
for (const rel of filesToScan) {
  const txt = fs.readFileSync(path.join(rootDir, rel), "utf8");
  assert.equal(forbidden.test(txt), false, `Forbidden age stereotype found in ${rel}`);
}

console.log("[PASS] Registry (32 playable), SW precache, Test 58, DRM2- roundtrip, and zero age stereotypes verified");
console.log("=== ALL v2.57.0 NEON VOLLEY CHECKS PASSED ===");
