/**
 * Dream 2.0 v2.64.0 — Focused Automated Verification Suite
 * Validates Cartridge #39 (PRISM SORT), neon-maze feel.hitStopSec P1 fix,
 * sw.js bidirectional precache, whole-hub static regression guards, and zero age stereotypes.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { GAME_REGISTRY } from "../src/games/registry.js";
import {
  WORLD_W,
  WORLD_H,
  SAFE_TOP_Y,
  TUBE_CAP,
  EVT_SELECT,
  EVT_POUR,
  EVT_INVALID,
  EVT_TUBE_COMPLETE,
  EVT_STAGE_CLEAR,
  EVT_UNDO,
  SORT_MODES,
  PrismSortEngine,
} from "../src/games/prism-sort/engine.js";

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

console.log("[verify-v264] Running Dream 2.0 v2.64.0 verification suite...");

// 1. Version, registry count (39 playable + 1 legacy) & sw.js bidirectional precache
test("1. package.json, sw.js, and registry.js align at v2.64.0 (39 playable + 1 legacy)", () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  assert.equal(pkg.version, "2.64.0");

  const sw = fs.readFileSync("sw.js", "utf8");
  assert.ok(sw.includes('const CACHE_NAME = "dream-arcade-v2.64.0";'));

  const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
  const legacy = GAME_REGISTRY.filter((g) => g.status === "legacy");
  assert.equal(playable.length, 39, `Expected 39 playable cartridges, got ${playable.length}`);
  assert.equal(legacy.length, 1, `Expected 1 legacy cartridge, got ${legacy.length}`);
  assert.ok(playable.some((g) => g.id === "prism-sort"));

  for (const g of playable) {
    const dir = path.join("src/games", g.id);
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith(".js")) continue;
      const rel = `./src/games/${g.id}/${file}`;
      assert.ok(sw.includes(`"${rel}"`), `Missing precache entry in sw.js: ${rel}`);
    }
  }
});

// 2. PrismSortEngine color conservation, 2 empty buffers & non-trivial initial boards across all 3 modes
test("2. PrismSortEngine color conservation & 2-empty-buffer invariant across relaxed/standard/challenge", () => {
  assert.equal(WORLD_W, 360);
  assert.equal(WORLD_H, 640);
  assert.ok(SAFE_TOP_Y >= 166);

  for (const modeId of Object.keys(SORT_MODES)) {
    const cfg = SORT_MODES[modeId];
    for (let stage = 1; stage <= 15; stage++) {
      const eng = new PrismSortEngine(modeId, 4242);
      eng.loadStage(stage);
      assert.equal(eng.tubeCount, cfg.tubes);
      assert.equal(eng.isSolved(), false, `Stage ${stage} in ${modeId} started already solved`);

      // Verify exact color count: 4 orbs of every color 1..cfg.colors, 2 empty buffer tubes
      const counts = new Uint8Array(cfg.colors + 1);
      let emptyTubes = 0;
      for (let t = 0; t < eng.tubeCount; t++) {
        const h = eng.heights[t];
        if (h === 0) emptyTubes += 1;
        for (let s = 0; s < h; s++) {
          const c = eng.getOrb(t, s);
          assert.ok(c >= 1 && c <= cfg.colors, `Invalid orb color ${c}`);
          counts[c] += 1;
        }
      }
      assert.equal(emptyTubes, 2, "Must have 2 empty buffer tubes");
      for (let c = 1; c <= cfg.colors; c++) {
        assert.equal(counts[c], TUBE_CAP, `Color ${c} count mismatch in ${modeId}`);
      }
    }
  }
});

// 3. PrismSortEngine pour, undo round-trip, tube seal & stage clear
test("3. PrismSortEngine pour, undo round-trip, tube seal (+50) & stage clear scoring", () => {
  const eng = new PrismSortEngine("relaxed", 999);
  const topColor = eng.getTopOrb(0);
  const initialH0 = eng.heights[0];
  const emptyIdx = 4; // first empty buffer tube in relaxed (6 tubes)

  // Tap select + pour to empty tube
  assert.equal(eng.tapTube(0), true);
  assert.equal(eng.selectedTube, 0);
  assert.equal(eng.tapTube(emptyIdx), true);
  assert.equal(eng.heights[0], initialH0 - 1);
  assert.equal(eng.heights[emptyIdx], 1);
  assert.equal(eng.getTopOrb(emptyIdx), topColor);
  assert.equal(eng.moves, 1);

  // Undo restores exact prior state
  assert.equal(eng.undo(), true);
  assert.equal(eng.heights[0], initialH0);
  assert.equal(eng.heights[emptyIdx], 0);
  assert.equal(eng.getTopOrb(0), topColor);

  // Construct 1-move-away-from-clear board to verify EVT_TUBE_COMPLETE + EVT_STAGE_CLEAR
  eng.tubes.fill(0);
  eng.heights.fill(0);
  eng.sealed.fill(0);
  // Tubes 0, 1, 2 already full & uniform; Tube 3 has 3x color 4; Tube 4 has 1x color 4
  for (let t = 0; t < 3; t++) {
    for (let s = 0; s < 4; s++) eng.tubes[t * 4 + s] = t + 1;
    eng.heights[t] = 4;
    eng.sealed[t] = 1;
  }
  eng.tubes[3 * 4 + 0] = 4;
  eng.tubes[3 * 4 + 1] = 4;
  eng.tubes[3 * 4 + 2] = 4;
  eng.heights[3] = 3;
  eng.tubes[4 * 4 + 0] = 4;
  eng.heights[4] = 1;
  eng.consumeEvents();

  assert.equal(eng.pour(4, 3), true);
  assert.equal(eng.isSolved(), true);
  assert.equal(eng.state, "stage_clear");
  assert.ok(eng.score >= SORT_MODES.relaxed.baseScore + 50);

  const nEvts = eng.consumeEvents();
  const types = Array.from(eng.evtType.slice(0, nEvts));
  assert.ok(types.includes(EVT_POUR));
  assert.ok(types.includes(EVT_TUBE_COMPLETE));
  assert.ok(types.includes(EVT_STAGE_CLEAR));
});

// 4. Whole-hub static regression scan (neon-maze feel.hitStopSec, A11y, zero age stereotypes)
test("4. Whole-hub static scan: zero feel.hitStop bugs, A11y dual-coding, zero age stereotypes", () => {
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

  const sortUi = fs.readFileSync("src/games/prism-sort/index.js", "utf8");
  assert.ok(sortUi.includes("drawOrbGlyph"), "prism-sort must render dual-coded geometric glyphs");
  assert.ok(sortUi.includes("comfortMode"), "prism-sort must support comfortMode");
  assert.ok(sortUi.includes("min-height:44px"), "prism-sort controls must meet WCAG 44px target size");
  assert.ok(sortUi.includes("destroy()"), "prism-sort must return { destroy() }");

  const banned = /小朋友|兒童|銀髮族|銀髮|長輩|老年人|青年組|年輕人|toddlers?|kids?|seniors?|elderly/i;
  for (const p of [
    "src/games/prism-sort/engine.js",
    "src/games/prism-sort/index.js",
    "src/games/registry.js",
  ]) {
    const content = fs.readFileSync(p, "utf8");
    const match = content.match(banned);
    assert.equal(match, null, `Age-stereotype wording "${match?.[0]}" found in ${p}`);
  }
});

console.log(`[verify-v264] Passed: ${passed}, Failed: ${failed}`);
if (failed > 0) process.exit(1);
