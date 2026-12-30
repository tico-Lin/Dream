import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { GAME_REGISTRY, getCartridgeById } from "../src/games/registry.js";
import {
  exportSaveCode,
  importSaveCode,
  recordGameResult,
  loadState,
} from "../src/core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  OUTER_TOP,
  TABLE_X,
  TABLE_Y,
  TABLE_W,
  TABLE_H,
  BALL_R,
  MAX_BALLS,
  CUE_INDEX,
  POCKETS,
  EVT_POCKET,
  EVT_SCRATCH,
  EVT_STAGE_CLEAR,
  EVT_GAME_OVER,
  NeonBilliardsEngine,
} from "../src/games/neon-billiards/engine.js";

// Minimal localStorage shim for headless storage round-trip
if (typeof globalThis.localStorage === "undefined") {
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
    clear: () => mem.clear(),
  };
}

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

console.log("=== Dream 2.0 v2.62.0 Automated Verification ===");

// 1. Registry & Version Sync
check("1. Registry has 37 playable cartridges + 1 legacy, including neon-billiards", () => {
  const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
  const legacy = GAME_REGISTRY.filter((g) => g.status === "legacy");
  assert.equal(playable.length, 37, `Expected 37 playable cartridges, got ${playable.length}`);
  assert.equal(legacy.length, 1, `Expected 1 legacy cartridge, got ${legacy.length}`);
  const bil = getCartridgeById("neon-billiards");
  assert.ok(bil && bil.status === "playable" && typeof bil.load === "function");
});

check("2. package.json & sw.js synced to v2.62.0 with bidirectional PRECACHE_ASSETS", () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  assert.equal(pkg.version, "2.62.0");

  const sw = fs.readFileSync("sw.js", "utf8");
  assert.ok(sw.includes('const CACHE_NAME = "dream-arcade-v2.62.0";'), "sw.js CACHE_NAME mismatch");
  assert.ok(sw.includes("./src/games/neon-billiards/engine.js"));
  assert.ok(sw.includes("./src/games/neon-billiards/index.js"));

  // Every playable cartridge's JS files must exist in sw.js PRECACHE_ASSETS
  const playableIds = GAME_REGISTRY.filter((g) => g.status === "playable").map((g) => g.id);
  for (const id of playableIds) {
    const dir = path.join("src/games", id);
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".js"))) {
      const rel = `./src/games/${id}/${f}`;
      assert.ok(sw.includes(`"${rel}"`), `sw.js missing precache entry ${rel}`);
    }
  }
});

// 2. Track 2 Whole-Hub P0 Runtime & SSOT Guards
check("3. Zero broken ../../core/* imports across all 37 cartridges (including neon-maze)", () => {
  const coreExports = {};
  for (const f of fs.readdirSync("src/core").filter((x) => x.endsWith(".js"))) {
    const txt = fs.readFileSync(path.join("src/core", f), "utf8");
    const names = new Set();
    for (const m of txt.matchAll(/export\s+(?:async\s+)?(?:function|class|const|let|var)\s+(\w+)/g)) names.add(m[1]);
    for (const m of txt.matchAll(/export\s*\{([^}]+)\}/g)) {
      for (const part of m[1].split(",")) {
        const cleaned = part.trim().split(/\s+as\s+/).pop().trim();
        if (cleaned) names.add(cleaned);
      }
    }
    coreExports[f] = names;
  }

  for (const dir of fs.readdirSync("src/games")) {
    const p = path.join("src/games", dir);
    if (!fs.statSync(p).isDirectory()) continue;
    for (const f of fs.readdirSync(p).filter((x) => x.endsWith(".js"))) {
      const fp = path.join(p, f);
      const txt = fs.readFileSync(fp, "utf8");
      for (const m of txt.matchAll(/import\s*\{([^}]+)\}\s*from\s*["']\.\.\/\.\.\/core\/([^"']+)["']/g)) {
        const mod = m[2];
        const allowed = coreExports[mod] || new Set();
        for (const sym of m[1].split(",").map((s) => s.trim().split(/\s+as\s+/)[0].trim()).filter(Boolean)) {
          assert.ok(allowed.has(sym), `${fp} imports missing symbol ${sym} from core/${mod}`);
        }
      }
    }
  }
});

check("4. All 37 cartridges use 2-arg mount(container, { ... }) signature", () => {
  const playableIds = GAME_REGISTRY.filter((g) => g.status === "playable").map((g) => g.id);
  for (const id of playableIds) {
    const txt = fs.readFileSync(path.join("src/games", id, "index.js"), "utf8");
    const m = txt.match(/export\s+function\s+mount\w+\s*\(([^)]+)\)/);
    assert.ok(m, `${id}/index.js missing export function mount*`);
    assert.ok(
      m[1].trim().startsWith("container,"),
      `${id}/index.js mount signature must start with (container, {...}), got (${m[1]})`
    );
  }
});

check("5. Zero onScoreSaved string-first / no-arg calls & zero recordGameResult .bestScore/.records misreads", () => {
  const playableIds = GAME_REGISTRY.filter((g) => g.status === "playable").map((g) => g.id);
  for (const id of playableIds) {
    const fp = path.join("src/games", id, "index.js");
    const txt = fs.readFileSync(fp, "utf8");
    assert.ok(!/onScoreSaved\??\.\s*\(\s*["']|onScoreSaved\s*\(\s*["']/.test(txt), `${fp} still passes string to onScoreSaved`);
    assert.ok(!/onScoreSaved\??\.\s*\(\s*\)|onScoreSaved\s*\(\s*\)/.test(txt), `${fp} still calls onScoreSaved() with no args`);
    assert.ok(
      !/recordGameResult[\s\S]{0,400}\b(?:res|saved|result)\??\.bestScore\b/.test(txt),
      `${fp} still reads .bestScore directly on recordGameResult return`
    );
    assert.ok(
      !/recordGameResult[\s\S]{0,400}\b(?:res|saved|result)\??\.records\b/.test(txt),
      `${fp} still reads .records directly on recordGameResult return`
    );
  }
});

check("6. src/hub/app.js teardownActiveGame + scoped grid binding + resilient onScoreSaved", () => {
  const appSrc = fs.readFileSync("src/hub/app.js", "utf8");
  assert.ok(appSrc.includes("function teardownActiveGame()"), "app.js missing teardownActiveGame");
  assert.ok(appSrc.includes('typeof handle.destroy === "function"'), "app.js must handle { destroy() } object returns");
  assert.ok(appSrc.includes("[featuredGrid, legacyGrid].forEach"), "app.js must scope [data-launch] binding away from #quickResumeBtn");
  assert.ok(appSrc.includes('typeof firstArg === "string"'), "app.js onScoreSaved must guard string-first fallback");
});

check("7. Strict zero age-stereotype scan (ZH & EN) across new/edited files", () => {
  const banned = [
    /小朋友|兒童|銀髮族|長輩|青年組|年輕人|老人家|小孩|幼童|樂齡/,
    /\b(?:for\s+kids|for\s+children|for\s+seniors|for\s+elderly|kid-friendly|senior-friendly|young\s+players|older\s+adults)\b/i,
  ];
  const targets = [
    "src/games/neon-billiards/engine.js",
    "src/games/neon-billiards/index.js",
    "src/games/registry.js",
    "src/hub/app.js",
    "README.md",
  ];
  for (const fp of targets) {
    const txt = fs.readFileSync(fp, "utf8");
    for (const rx of banned) {
      const m = txt.match(rx);
      assert.equal(m, null, `Age stereotype "${m?.[0]}" found in ${fp}`);
    }
  }
});

// 3. Track 1 Headless Engine Invariants (NeonBilliardsEngine)
check("8. Portrait 360x640 safe-zone geometry & 6-pocket bounds", () => {
  assert.equal(WORLD_W, 360);
  assert.equal(WORLD_H, 640);
  assert.ok(OUTER_TOP >= 166, `Outer rail top ${OUTER_TOP} must clear 166px safe zone`);
  assert.equal(POCKETS.length, 6);
  assert.ok(TABLE_X > 0 && TABLE_X + TABLE_W < WORLD_W);
  assert.ok(TABLE_Y > 166 && TABLE_Y + TABLE_H < WORLD_H);
});

check("9. Stage 1 initializes 3 target balls + cue ball + 6 shots", () => {
  const eng = new NeonBilliardsEngine();
  assert.equal(eng.state, "aim");
  assert.equal(eng.stage, 1);
  assert.equal(eng.shotsLeft, 6);
  assert.equal(eng.ballActive[CUE_INDEX], 1);
  assert.equal(eng.getRemainingTargetCount(), 3);
});

check("10. Straight break transfers momentum cleanly with zero NaN, tunneling, or ball overlap", () => {
  const eng = new NeonBilliardsEngine();
  assert.equal(eng.shoot(0, -1, 1.0), true);
  assert.equal(eng.state, "moving");

  for (let f = 0; f < 360; f++) {
    eng.step(1 / 60);
    for (let i = 0; i < MAX_BALLS; i++) {
      if (!eng.ballActive[i]) continue;
      assert.ok(Number.isFinite(eng.ballX[i]) && Number.isFinite(eng.ballY[i]), "Ball position NaN");
      assert.ok(eng.ballX[i] >= TABLE_X + BALL_R - 0.5 && eng.ballX[i] <= TABLE_X + TABLE_W - BALL_R + 0.5, "Ball tunneled X");
      assert.ok(eng.ballY[i] >= TABLE_Y + BALL_R - 0.5 && eng.ballY[i] <= TABLE_Y + TABLE_H - BALL_R + 0.5, "Ball tunneled Y");
    }
    // Check no severe inter-ball overlap
    for (let i = 0; i < MAX_BALLS; i++) {
      if (!eng.ballActive[i]) continue;
      for (let j = i + 1; j < MAX_BALLS; j++) {
        if (!eng.ballActive[j]) continue;
        const d = Math.hypot(eng.ballX[j] - eng.ballX[i], eng.ballY[j] - eng.ballY[i]);
        assert.ok(d >= BALL_R * 1.9, `Balls ${i},${j} overlapped: dist=${d}`);
      }
    }
    if (eng.state !== "moving") break;
  }
  assert.notEqual(eng.state, "moving", "Balls must come to a crisp stop within 6s");
});

check("11. Ghost-ball aim preview detects target ball cut direction and wall reflection", () => {
  const eng = new NeonBilliardsEngine();
  const hitPreview = eng.computeAimPreview(0, -1);
  assert.equal(hitPreview.valid, true);
  assert.ok(hitPreview.hitBallIndex >= 1, "Straight up aim should hit apex ball");
  assert.ok(hitPreview.targetDirY < -0.9, "Target cut direction should point upward");

  const wallPreview = eng.computeAimPreview(1, 0);
  assert.equal(wallPreview.valid, true);
  assert.equal(wallPreview.hitBallIndex, -1);
  assert.ok(wallPreview.reflectDirX < -0.9, "Right wall reflection should bounce left");
});

check("12. Pocket scoring, multi-pot +1 shot bonus, and Stage 1 -> Stage 2 progression", () => {
  const eng = new NeonBilliardsEngine();
  // Place all 3 targets near top-left pocket and shoot directly into them
  const pk = POCKETS[0];
  eng.ballX[1] = pk.x + 12; eng.ballY[1] = pk.y + 12;
  eng.ballX[2] = pk.x + 4;  eng.ballY[2] = pk.y + 4;
  eng.ballX[3] = pk.x + 2;  eng.ballY[3] = pk.y + 2;
  eng.ballX[CUE_INDEX] = pk.x + 60; eng.ballY[CUE_INDEX] = pk.y + 60;

  eng.shoot(-1, -1, 0.55);
  let sawPocket = false;
  let sawClear = false;
  for (let f = 0; f < 300; f++) {
    eng.step(1 / 60);
    const n = eng.consumeEvents();
    for (let k = 0; k < n; k++) {
      if (eng.evtType[k] === EVT_POCKET) sawPocket = true;
      if (eng.evtType[k] === EVT_STAGE_CLEAR) sawClear = true;
    }
    if (eng.state === "aim") break;
  }
  assert.equal(sawPocket, true, "Should emit EVT_POCKET");
  assert.equal(sawClear, true, "Clearing all targets should emit EVT_STAGE_CLEAR");
  assert.equal(eng.stage, 2, "Should advance to Stage 2");
  assert.equal(eng.getRemainingTargetCount(), 4, "Stage 2 has 4 target balls");
  assert.ok(eng.score >= 500, `Expected clear score >= 500, got ${eng.score}`);
});

check("13. Cue scratch auto-respawns cue ball, resets combo, and deducts 1 extra shot", () => {
  const eng = new NeonBilliardsEngine();
  eng.combo = 3;
  const startShots = eng.shotsLeft; // 6
  // Aim cue straight into bottom-left pocket
  const pk = POCKETS[4];
  eng.ballX[CUE_INDEX] = pk.x + 28;
  eng.ballY[CUE_INDEX] = pk.y - 28;
  eng.shoot(-1, 1, 0.6);

  let sawScratch = false;
  for (let f = 0; f < 240; f++) {
    eng.step(1 / 60);
    const n = eng.consumeEvents();
    for (let k = 0; k < n; k++) {
      if (eng.evtType[k] === EVT_SCRATCH) sawScratch = true;
    }
    if (eng.state !== "moving") break;
  }
  assert.equal(sawScratch, true, "Should emit EVT_SCRATCH");
  assert.equal(eng.combo, 0, "Scratch must reset combo");
  assert.equal(eng.shotsLeft, startShots - 2, "Scratch consumes shot + 1 penalty shot");
  assert.equal(eng.ballActive[CUE_INDEX], 1, "Cue ball must auto-respawn");
});

check("14. Game Over triggers when shotsLeft hits 0 with remaining targets & DRM2 save round-trip", () => {
  const eng = new NeonBilliardsEngine();
  eng.shotsLeft = 1;
  eng.score = 1350;
  // Gentle horizontal tap away from pockets & targets
  eng.shoot(1, 0, 0.1);
  let sawOver = false;
  for (let f = 0; f < 240; f++) {
    eng.step(1 / 60);
    const n = eng.consumeEvents();
    for (let k = 0; k < n; k++) {
      if (eng.evtType[k] === EVT_GAME_OVER) sawOver = true;
    }
    if (eng.state === "gameover") break;
  }
  assert.equal(sawOver, true);
  assert.equal(eng.state, "gameover");

  // DRM2 save-code round-trip
  globalThis.localStorage.clear();
  const saved = recordGameResult("neon-billiards", {
    score: eng.score,
    combo: 3,
    rank: eng.getRank(),
    accuracy: 75,
  });
  assert.equal(saved.isNewBest, true);
  assert.equal(saved.record.bestScore, 1350);
  const code = exportSaveCode();
  assert.ok(code.startsWith("DRM2-"));
  globalThis.localStorage.clear();
  const imported = importSaveCode(code);
  assert.equal(imported.ok, true);
  assert.equal(imported.state.records["neon-billiards"].bestScore, 1350);
  assert.equal(loadState().records["neon-billiards"].bestScore, 1350);
});

console.log(`\nALL ${passed} v2.62.0 CHECKS PASSED!`);
