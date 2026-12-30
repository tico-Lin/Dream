/**
 * Dream 2.0 v2.67.0 — Focused Automated Verification Suite
 * Validates Cartridge #42 (NEON WHACK), 42 playable + 1 legacy registry,
 * sw.js bidirectional precache, 3x3 state machine, Fever x2 combo, hazard penalty,
 * 45s countdown finish, Test 58 pause safety, dual-coded glyphs, comfortMode, and zero age stereotypes.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { GAME_REGISTRY } from "../src/games/registry.js";
import {
  WORLD_W,
  WORLD_H,
  SAFE_TOP_Y,
  CELL_COUNT,
  FEVER_COMBO,
  CELL_EMPTY,
  CELL_CORE,
  CELL_GOLD,
  CELL_HAZARD,
  EVT_HIT_CORE,
  EVT_HIT_GOLD,
  EVT_HIT_HAZARD,
  EVT_FEVER_ON,
  EVT_FINISH,
  WHACK_MODES,
  NeonWhackEngine,
} from "../src/games/neon-whack/engine.js";

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  ✗ ${name}\n    ${err.stack || err.message}`);
  }
}

console.log("[verify-v267] Running Dream 2.0 v2.67.0 verification suite...");

// 1. Version, registry count (42 playable + 1 legacy) & sw.js bidirectional precache
test("1. package.json, sw.js, and registry.js align at v2.67.0 (42 playable + 1 legacy)", () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  assert.equal(pkg.version, "2.67.0");

  const sw = fs.readFileSync("sw.js", "utf8");
  assert.ok(sw.includes('const CACHE_NAME = "dream-arcade-v2.67.0";'));

  const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
  const legacy = GAME_REGISTRY.filter((g) => g.status === "legacy");
  assert.equal(playable.length, 42, `Expected 42 playable cartridges, got ${playable.length}`);
  assert.equal(legacy.length, 1, `Expected 1 legacy cartridge, got ${legacy.length}`);
  assert.ok(playable.some((g) => g.id === "neon-whack"));

  for (const g of playable) {
    const dir = path.join("src/games", g.id);
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith(".js")) continue;
      const rel = `./src/games/${g.id}/${file}`;
      assert.ok(sw.includes(`"${rel}"`), `Missing precache entry in sw.js: ${rel}`);
    }
  }
});

// 2. NeonWhackEngine 3 modes, core/gold hits, Fever x2 activation & hazard penalty
test("2. NeonWhackEngine 3 modes, Fever x2 combo climb, gold star bonus & hazard penalty", () => {
  assert.equal(WORLD_W, 360);
  assert.equal(WORLD_H, 640);
  assert.ok(SAFE_TOP_Y >= 166);
  assert.equal(CELL_COUNT, 9);

  for (const modeId of Object.keys(WHACK_MODES)) {
    const eng = new NeonWhackEngine(modeId, 26701);
    assert.equal(eng.timeLeft, WHACK_MODES[modeId].duration);
  }

  const eng = new NeonWhackEngine("standard", 26701);
  eng.start();
  eng.cellKind.fill(CELL_EMPTY);
  eng.consumeEvents();

  const seen = new Set();
  // Trigger FEVER_COMBO consecutive hits (7 cores + 1 gold)
  for (let k = 0; k < FEVER_COMBO; k++) {
    const cell = k % CELL_COUNT;
    const kind = k === FEVER_COMBO - 1 ? CELL_GOLD : CELL_CORE;
    eng.cellKind[cell] = kind;
    eng.cellLife[cell] = 1.0;
    eng.cellMaxLife[cell] = 1.0;
    assert.equal(eng.hit(cell), true);
    const n = eng.consumeEvents();
    for (let e = 0; e < n; e++) seen.add(eng.evtType[e]);
  }
  assert.equal(eng.fever, true, "Should enter Fever x2 at FEVER_COMBO");
  assert.equal(eng.combo, FEVER_COMBO);
  assert.ok(seen.has(EVT_HIT_CORE));
  assert.ok(seen.has(EVT_HIT_GOLD));
  assert.ok(seen.has(EVT_FEVER_ON));
  const scoreBeforeHazard = eng.score;

  // Hit hazard resets combo & fever and subtracts 15
  eng.cellKind[4] = CELL_HAZARD;
  eng.cellLife[4] = 1.0;
  eng.hit(4);
  const nH = eng.consumeEvents();
  assert.ok(Array.from(eng.evtType.slice(0, nH)).includes(EVT_HIT_HAZARD));
  assert.equal(eng.combo, 0);
  assert.equal(eng.fever, false);
  assert.equal(eng.score, Math.max(0, scoreBeforeHazard - 15));
});

// 3. Test 58 pause/resume idempotency & 45s countdown finish
test("3. NeonWhackEngine Test 58 pause/resume idempotency & 45s round finish", () => {
  const eng = new NeonWhackEngine("challenge", 26702);
  eng.start();
  assert.equal(eng.pause(), true);
  assert.equal(eng.pause(), false);
  const frozenTime = eng.timeLeft;
  eng.step(0.05);
  assert.equal(eng.timeLeft, frozenTime, "Timer must freeze while paused");
  assert.equal(eng.resume(), true);

  eng.timeLeft = 0.04;
  eng.consumeEvents();
  eng.step(0.05);
  assert.equal(eng.state, "gameover");
  const n = eng.consumeEvents();
  assert.ok(Array.from(eng.evtType.slice(0, n)).includes(EVT_FINISH));
});

// 4. Whole-hub static regression scan (zero feel.hitStop, A11y dual-coding, Test 58, zero stereotypes)
test("4. Whole-hub static scan: zero feel.hitStop bugs, A11y dual-coding, Test 58, zero stereotypes", () => {
  const gamesDir = "src/games";
  for (const dir of fs.readdirSync(gamesDir)) {
    const full = path.join(gamesDir, dir);
    if (!fs.statSync(full).isDirectory()) continue;
    for (const f of fs.readdirSync(full)) {
      if (!f.endsWith(".js")) continue;
      const p = path.join(full, f);
      const src = fs.readFileSync(p, "utf8");
      assert.ok(!/\bfeel\.hitStop\b/.test(src), `Invalid feel.hitStop property in ${p}`);
    }
  }

  const ui = fs.readFileSync("src/games/neon-whack/index.js", "utf8");
  assert.ok(ui.includes("drawTargetGlyph"), "neon-whack must render dual-coded 3-state target glyphs");
  assert.ok(ui.includes("comfortMode"), "neon-whack must support comfortMode");
  assert.ok(ui.includes("min-height:44px"), "neon-whack controls must meet WCAG 44px target size");
  assert.ok(ui.includes("visibilitychange"), "neon-whack must implement Test 58 visibilitychange pause");
  assert.ok(ui.includes("resumeGraceUntil"), "neon-whack must guard resume tap with 180ms grace");
  assert.ok(ui.includes("destroy()"), "neon-whack must return { destroy() }");

  const banned = /小朋友|兒童|銀髮族|銀髮|長輩|老年人|青年組|年輕人|toddlers?|kids?|seniors?|elderly/i;
  for (const p of [
    "src/games/neon-whack/engine.js",
    "src/games/neon-whack/index.js",
    "src/games/registry.js",
  ]) {
    const content = fs.readFileSync(p, "utf8");
    const match = content.match(banned);
    assert.equal(match, null, `Age-stereotype wording "${match?.[0]}" found in ${p}`);
  }
});

console.log(`[verify-v267] Passed: ${passed}, Failed: ${failed}`);
if (failed > 0) process.exit(1);
