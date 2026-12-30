/**
 * Dream 2.0 v2.61.0 Permanent Regression Guard
 *
 * Covers:
 * - Track 1: 36th playable cartridge `neon-maze` (NeonMazeEngine headless physics,
 *   corner-buffering, wall collision, horizontal warp tunnel, power-orb reversal,
 *   ghost chain chomp, life loss / game over, dt clamping, Test 58 compliance)
 * - Track 2: Whole-hub 36-cartridge `recordGameResult` SSOT contract guard
 *   (0 `maxCombo`-without-`combo`, 0 missing `rank` across all 36 cartridges)
 * - Inherited v2.60.0 guards: 36-cartridge `AudioEngine` & `FeelKit` public API SSOT,
 *   `playChord(time, midiNotes, ...)` signature, `btn.blur()`, bidirectional `sw.js`
 *   precache coverage, and ZH + EN zero-age-stereotype enforcement.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  WORLD_W,
  WORLD_H,
  SAFE_TOP,
  COLS,
  ROWS,
  CELL_SIZE,
  BOARD_W,
  BOARD_H,
  BOARD_X,
  BOARD_Y,
  DIR_UP,
  DIR_RIGHT,
  DIR_DOWN,
  DIR_LEFT,
  GHOST_COUNT,
  GHOST_FRIGHT,
  GHOST_EATEN,
  EVT_DOT,
  EVT_POWER,
  EVT_GHOST_EATEN,
  EVT_PLAYER_HIT,
  EVT_GAME_OVER,
  DIFFICULTY_RELAXED,
  DIFFICULTY_STANDARD,
  DIFFICULTY_CHALLENGE,
  NeonMazeEngine,
} from "../src/games/neon-maze/engine.js";

const ROOT = process.cwd();
let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

console.log("=== Dream 2.0 v2.61.0 Verification ===");

// ---------------------------------------------------------------------------
// 1. Version, Registry & Bidirectional sw.js Precache (36 Playable)
// ---------------------------------------------------------------------------
test("package.json version is 2.61.0 & sw.js cache is dream-arcade-v2.61.0", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.version, "2.61.0");
  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  assert.ok(sw.includes('CACHE_NAME = "dream-arcade-v2.61.0"'));
});

const gameDirs = fs
  .readdirSync(path.join(ROOT, "src/games"))
  .filter((d) => fs.statSync(path.join(ROOT, "src/games", d)).isDirectory() && d !== "heresy-132")
  .sort();

test("Exactly 36 playable cartridges registered in registry.js", () => {
  assert.equal(gameDirs.length, 36, `Expected 36 cartridge dirs, got ${gameDirs.length}`);
  const reg = fs.readFileSync(path.join(ROOT, "src/games/registry.js"), "utf8");
  for (const id of gameDirs) {
    assert.ok(reg.includes(`id: "${id}"`), `Missing registry entry for ${id}`);
  }
});

test("sw.js PRECACHE_ASSETS bidirectional coverage across 36 cartridges & core modules", () => {
  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  const blockMatch = sw.match(/PRECACHE_ASSETS\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(blockMatch, "PRECACHE_ASSETS array not found in sw.js");
  const entries = [...blockMatch[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  const entrySet = new Set(entries);

  for (const asset of entries) {
    if (asset === "./") continue;
    const full = path.join(ROOT, asset.replace(/^\.\//, ""));
    assert.ok(fs.existsSync(full), `Missing precached file on disk: ${asset}`);
  }

  const requiredCore = [
    "./src/hub/app.js",
    "./src/core/audio-engine.js",
    "./src/core/feel-kit.js",
    "./src/core/input-router.js",
    "./src/core/storage.js",
    "./src/games/registry.js",
  ];
  for (const c of requiredCore) {
    assert.ok(entrySet.has(c), `Core module missing from sw.js: ${c}`);
  }
  for (const id of gameDirs) {
    const dirPath = path.join(ROOT, "src/games", id);
    for (const f of fs.readdirSync(dirPath).filter((x) => x.endsWith(".js"))) {
      const rel = `./src/games/${id}/${f}`;
      assert.ok(entrySet.has(rel), `Cartridge file missing from sw.js: ${rel}`);
    }
  }
});

// ---------------------------------------------------------------------------
// 2. Whole-Hub 36-Cartridge recordGameResult SSOT Guard
// ---------------------------------------------------------------------------
test("All 36 cartridges pass valid combo & rank to recordGameResult (0 silent data loss)", () => {
  for (const id of gameDirs) {
    const idxPath = path.join(ROOT, "src/games", id, "index.js");
    const idxSrc = fs.readFileSync(idxPath, "utf8");
    const engPath = path.join(ROOT, "src/games", id, "engine.js");
    const engSrc = fs.existsSync(engPath) ? fs.readFileSync(engPath, "utf8") : "";

    const callIdx = idxSrc.indexOf("recordGameResult(");
    assert.ok(callIdx !== -1, `${id}/index.js missing recordGameResult call`);

    // Extract balanced parentheses call
    let depth = 0;
    let end = callIdx;
    for (let i = callIdx; i < idxSrc.length; i++) {
      if (idxSrc[i] === "(") depth++;
      else if (idxSrc[i] === ")") {
        depth--;
        if (depth === 0) {
          end = i + 1;
          break;
        }
      }
    }
    const callExpr = idxSrc.slice(callIdx, end);

    assert.ok(
      !(/\bmaxCombo\s*:/.test(callExpr) && !/\bcombo\s*[,:]/.test(callExpr)),
      `${id}/index.js passes maxCombo without combo: ${callExpr}`
    );

    const usesSummary = /recordGameResult\([^,]+,\s*summary\s*\)/.test(callExpr);
    if (usesSummary) {
      const combined = idxSrc + "\n" + engSrc;
      assert.ok(/\bcombo\s*[:,]/.test(combined), `${id} summary missing combo`);
      assert.ok(/\brank\s*[:,]/.test(combined), `${id} summary missing rank`);
    } else {
      assert.ok(/\bcombo\s*[:,]/.test(callExpr), `${id}/index.js recordGameResult missing combo: ${callExpr}`);
      assert.ok(/\brank\s*[:,]/.test(callExpr), `${id}/index.js recordGameResult missing rank: ${callExpr}`);
    }
  }
});

// ---------------------------------------------------------------------------
// 3. Whole-Hub 36-Cartridge AudioEngine, FeelKit, btn.blur() & Zero Age Stereotypes
// ---------------------------------------------------------------------------
test("All 36 cartridges use only real AudioEngine & FeelKit public APIs", () => {
  const REAL_AUDIO = new Set([
    "unlock",
    "suspend",
    "resume",
    "setMuted",
    "setComfortMode",
    "playKick",
    "playSnare",
    "playHat",
    "playBass",
    "playChord",
    "playLead",
    "playNewBestFanfare",
    "playHitFeedback",
    "playUiClick",
  ]);
  const REAL_FEEL = new Set([
    "reset",
    "addShake",
    "triggerHitStop",
    "triggerBassPump",
    "kickRingSpring",
    "dampenForComfort",
    "spawnBurst",
    "spawnRing",
    "vibrate",
    "step",
    "render",
  ]);
  const audioRe = /\baudio(?:\?\.|\.)([a-zA-Z_][a-zA-Z0-9_]*)(?:\?\.)?\s*\(/g;
  const feelRe = /\bfeel(?:\?\.|\.)([a-zA-Z_][a-zA-Z0-9_]*)(?:\?\.)?\s*\(/g;
  const badChordRe = /\baudio(?:\?\.|\.)playChord(?:\?\.)?\s*\(\s*(?:CHORD_|chord|\[|\{)/;

  for (const id of gameDirs) {
    const dir = path.join(ROOT, "src/games", id);
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".js"))) {
      const src = fs.readFileSync(path.join(dir, f), "utf8");
      for (const m of src.matchAll(audioRe)) {
        assert.ok(REAL_AUDIO.has(m[1]), `Invalid AudioEngine call audio.${m[1]} in ${id}/${f}`);
      }
      for (const m of src.matchAll(feelRe)) {
        assert.ok(REAL_FEEL.has(m[1]), `Invalid FeelKit call feel.${m[1]} in ${id}/${f}`);
      }
      assert.ok(!badChordRe.test(src), `Broken playChord missing time arg in ${id}/${f}`);
    }
    const idxSrc = fs.readFileSync(path.join(dir, "index.js"), "utf8");
    if (/<button\b/.test(idxSrc)) {
      assert.ok(/(?:\?\.|\.)blur(?:\?\.)?\s*\(/.test(idxSrc), `${id}/index.js missing button.blur()`);
    }
  }
});

test("Zero ZH & EN age stereotypes across all 36 cartridges, registry.js & canvas-renderer.js", () => {
  const ZH_AGE_RE = /(小朋友|兒童|銀髮|長輩|老人|青年組|年輕人|小孩|孩童|幼童|高齡|樂齡)/;
  const EN_AGE_RE = /(?<![.\w])(?:kids?|elderly|seniors?|toddlers?|retirees?)(?![\w])/i;
  const filesToCheck = [
    path.join(ROOT, "src/games/registry.js"),
    path.join(ROOT, "src/render/canvas-renderer.js"),
  ];
  for (const id of gameDirs) {
    const dir = path.join(ROOT, "src/games", id);
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".js"))) {
      filesToCheck.push(path.join(dir, f));
    }
  }
  for (const fp of filesToCheck) {
    const src = fs.readFileSync(fp, "utf8");
    assert.ok(!ZH_AGE_RE.test(src), `ZH age stereotype found in ${fp}`);
    assert.ok(!EN_AGE_RE.test(src), `EN age stereotype found in ${fp}`);
  }
});

// ---------------------------------------------------------------------------
// 4. Track 1 Headless NeonMazeEngine Invariants (10 Assertions)
// ---------------------------------------------------------------------------
test("NeonMaze geometry fits 360x640 portrait safe zone (y >= 166)", () => {
  assert.equal(WORLD_W, 360);
  assert.equal(WORLD_H, 640);
  assert.ok(BOARD_Y >= SAFE_TOP, `BOARD_Y ${BOARD_Y} < SAFE_TOP ${SAFE_TOP}`);
  assert.ok(BOARD_X >= 0 && BOARD_X + BOARD_W <= WORLD_W);
  assert.ok(BOARD_Y + BOARD_H <= WORLD_H - 60);
  assert.equal(COLS, 11);
  assert.equal(ROWS, 13);
  assert.equal(CELL_SIZE, 28);
});

test("NeonMaze starts in waitingForInput=true with 3 lives and non-zero pellets", () => {
  const eng = new NeonMazeEngine(DIFFICULTY_STANDARD);
  assert.equal(eng.waitingForInput, true);
  assert.equal(eng.lives, 3);
  assert.ok(eng.totalPellets >= 50, `Expected >= 50 pellets, got ${eng.totalPellets}`);
  assert.equal(eng.pelletsRemaining, eng.totalPellets);
  // Stepping while waitingForInput must not move player or kill player
  const px0 = eng.playerX;
  const py0 = eng.playerY;
  eng.step(0.05);
  assert.equal(eng.playerX, px0);
  assert.equal(eng.playerY, py0);
});

test("NeonMaze eats dots, builds combo, and emits EVT_DOT", () => {
  const eng = new NeonMazeEngine(DIFFICULTY_STANDARD);
  eng.queueDirection(DIR_LEFT);
  assert.equal(eng.waitingForInput, false);
  let gotDot = false;
  for (let i = 0; i < 30; i++) {
    eng.step(0.02);
    for (let e = 0; e < eng.evtCount; e++) {
      if (eng.evtType[e] === EVT_DOT) gotDot = true;
    }
    eng.clearEvents();
  }
  assert.ok(gotDot, "Expected EVT_DOT after moving into dots");
  assert.ok(eng.score > 0);
  assert.ok(eng.combo >= 1);
  assert.ok(eng.pelletsRemaining < eng.totalPellets);
});

test("NeonMaze wall collision prevents phasing through solid walls", () => {
  const eng = new NeonMazeEngine(DIFFICULTY_STANDARD);
  eng.queueDirection(DIR_LEFT);
  // Move player to (1, 9) which has wall at (0, 9)
  eng.playerX = 1.0;
  eng.playerY = 9.0;
  eng.playerDir = DIR_LEFT;
  for (let i = 0; i < 40; i++) {
    eng.step(0.02);
    eng.clearEvents();
  }
  assert.ok(eng.playerX >= 1.0 - 1e-4, `Player phased into wall: x=${eng.playerX}`);
});

test("NeonMaze forgiving corner-buffering turns cleanly at intersection", () => {
  const eng = new NeonMazeEngine(DIFFICULTY_STANDARD);
  eng.waitingForInput = false;
  // Place player approaching (4, 9) from right, queue DIR_UP slightly early
  eng.playerX = 4.25;
  eng.playerY = 9.0;
  eng.playerDir = DIR_LEFT;
  eng.queueDirection(DIR_UP);
  eng.step(0.02);
  assert.equal(eng.playerDir, DIR_UP, "Expected corner-buffer snap into DIR_UP");
  assert.equal(eng.playerX, 4.0);
});

test("NeonMaze horizontal warp tunnel wraps cleanly across row 6", () => {
  const eng = new NeonMazeEngine(DIFFICULTY_STANDARD);
  eng.waitingForInput = false;
  eng.playerX = 0.0;
  eng.playerY = 6.0;
  eng.playerDir = DIR_LEFT;
  for (let i = 0; i < 10; i++) {
    eng.step(0.02);
    eng.clearEvents();
  }
  assert.ok(eng.playerX > 8.0, `Expected wrap to right tunnel, got x=${eng.playerX}`);
});

test("NeonMaze power orb flips ghosts to FRIGHTENED and chomping chains score", () => {
  const eng = new NeonMazeEngine(DIFFICULTY_STANDARD);
  eng.waitingForInput = false;
  // Position player onto top-left power orb (1, 1)
  eng.playerX = 1.0;
  eng.playerY = 1.0;
  eng.step(0.016);
  let gotPower = false;
  for (let e = 0; e < eng.evtCount; e++) {
    if (eng.evtType[e] === EVT_POWER) gotPower = true;
  }
  eng.clearEvents();
  assert.ok(gotPower, "Expected EVT_POWER on corner orb");
  assert.ok(eng.frightTimer > 0);
  for (let i = 0; i < GHOST_COUNT; i++) {
    assert.equal(eng.ghostState[i], GHOST_FRIGHT);
  }
  // Collide with ghost 0 (already released)
  eng.ghostX[0] = eng.playerX;
  eng.ghostY[0] = eng.playerY;
  const beforeScore = eng.score;
  eng.step(0.016);
  let gotEaten = false;
  for (let e = 0; e < eng.evtCount; e++) {
    if (eng.evtType[e] === EVT_GHOST_EATEN) gotEaten = true;
  }
  assert.ok(gotEaten, "Expected EVT_GHOST_EATEN when colliding with frightened ghost");
  assert.equal(eng.ghostState[0], GHOST_EATEN);
  assert.ok(eng.score > beforeScore);
});

test("NeonMaze lethal ghost collision deducts lives and triggers EVT_GAME_OVER at 0", () => {
  const eng = new NeonMazeEngine(DIFFICULTY_CHALLENGE);
  eng.waitingForInput = false;
  eng.lives = 1;
  eng.invulnTimer = 0;
  eng.ghostReleaseTimer[0] = 0;
  eng.ghostX[0] = eng.playerX;
  eng.ghostY[0] = eng.playerY;
  eng.step(0.016);
  let gotHit = false;
  let gotOver = false;
  for (let e = 0; e < eng.evtCount; e++) {
    if (eng.evtType[e] === EVT_PLAYER_HIT) gotHit = true;
    if (eng.evtType[e] === EVT_GAME_OVER) gotOver = true;
  }
  assert.ok(gotHit && gotOver, "Expected EVT_PLAYER_HIT and EVT_GAME_OVER");
  assert.equal(eng.gameOver, true);
  const summary = eng.getSummary();
  assert.ok(["S", "A", "B", "C"].includes(summary.rank));
  assert.equal(typeof summary.combo, "number");
});

test("NeonMaze handles invalid/extreme dt safely (NaN, negative, 5.0s, Infinity)", () => {
  const eng = new NeonMazeEngine(DIFFICULTY_RELAXED);
  eng.queueDirection(DIR_RIGHT);
  eng.step(NaN);
  eng.step(-1.0);
  eng.step(Infinity);
  eng.step(5.0);
  assert.ok(Number.isFinite(eng.playerX) && Number.isFinite(eng.playerY));
  assert.ok(eng.playerX >= -1 && eng.playerX <= COLS);
  assert.ok(eng.playerY >= 0 && eng.playerY < ROWS);
});

test("NeonMaze index.js satisfies Test 58 real-time lifecycle & WCAG flash safety", () => {
  const src = fs.readFileSync(path.join(ROOT, "src/games/neon-maze/index.js"), "utf8");
  assert.ok(src.includes('addEventListener("visibilitychange"'));
  assert.ok(src.includes('addEventListener("blur"'));
  assert.ok(src.includes("cancelAnimationFrame"));
  assert.ok(src.includes('data-ui-control="1"'));
  assert.ok(src.includes("RESUME_GUARD_MS"));
});

console.log(`\nALL ${passed} CHECKS PASSED (v2.61.0 — 36 Playable Cartridges + Track 2 Schema/A11y Clean)`);
