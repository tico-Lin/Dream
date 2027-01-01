/**
 * Dream 2.0 — Unified Whole-Hub 44-Cartridge Contract Verifier (v2.96.0 / Phase D — STAR RICOCHET dailySeed, Mid-Volley Aim Guard, Canonical FeelKit & Zero-GC Render)
 * Single-source-of-truth static & runtime contract guardrail dynamically driven by GAME_REGISTRY.
 * Zero external dependencies, pure ESM.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { CATEGORY_QUADRANTS, GAME_REGISTRY } from "../src/games/registry.js";
import { BEAT_DROP_TRACKS, buildTrackChart } from "../src/games/beat-drop/tracks.js";
import { BeatDropEngine, clampAudioOffsetMs, computeTapCalibrationOffsetMs } from "../src/games/beat-drop/engine.js";
import {
  BASE_SPEED as PB_BASE_SPEED,
  INITIAL_LIVES as PB_INITIAL_LIVES,
  MAX_SPEED as PB_MAX_SPEED,
  PADDLE_W as PB_PADDLE_W,
  PRISM_BREAKER_MODES,
  PrismBreakerEngine,
  STATUS_PLAY as PB_STATUS_PLAY,
  normalizeDifficulty as normalizePbDifficulty,
} from "../src/games/prism-breaker/engine.js";
import {
  DEFAULT_COLS as PS_DEFAULT_COLS,
  DEFAULT_MINES as PS_DEFAULT_MINES,
  DEFAULT_ROWS as PS_DEFAULT_ROWS,
  PRISM_SWEEP_MODES,
  PrismSweepEngine,
  STATUS_PLAYING as PS_STATUS_PLAYING,
  STATUS_WON as PS_STATUS_WON,
  makeMulberry32 as makePsRng,
  normalizeDifficulty as normalizePsDifficulty,
} from "../src/games/prism-sweep/engine.js";
import {
  GAP_MIN as SG_GAP_MIN,
  GAP_START as SG_GAP_START,
  PERFECT_HALF_H as SG_PERFECT_HALF_H,
  PLAY_TOP as SG_PLAY_TOP,
  SKY_GLIDE_MODES,
  SKY_GLIDE_MODE_ORDER,
  SPEED_MAX as SG_SPEED_MAX,
  SPEED_START as SG_SPEED_START,
  STATUS_PLAYING as SG_STATUS_PLAYING,
  SkyGlideEngine,
  normalizeSkyGlideMode,
} from "../src/games/sky-glide/engine.js";
import { recordGameResult } from "../src/core/storage.js";
import {
  computeCartridgeStars,
  computeDailyChallenge,
  computeHubStarSummary,
  dayDiffBetweenKeys,
  exportSaveCode,
  importSaveCode,
  mergeStates,
  recordDailyCompletion,
  sanitizeDaily,
  sanitizeDateKey,
  sanitizeFavorites,
  saveState,
  toggleFavorite,
  updateSettings,
} from "../src/core/storage.js";

const BANNED_AGE_RE =
  /小朋友|兒童|銀髮族|銀髮|長輩|老年人|青年組|年輕人|\b(?:toddlers?|kids?|seniors?|elderly)\b/i;
const EXTERNAL_URL_RE =
  /(?:src|href)\s*=\s*["']https?:\/\/|import\s+[^;]*["']https?:\/\//i;
const MAX_README_BYTES = 16 * 1024;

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

function walkFiles(dir, exts = [".js"]) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkFiles(full, exts));
    else if (exts.some((e) => ent.name.endsWith(e))) out.push(full);
  }
  return out;
}

console.log("[verify-all-cartridges] Running Dream 2.0 whole-hub contract audit...");

const playable = GAME_REGISTRY.filter((g) => g.status === "playable");
const legacy = GAME_REGISTRY.filter((g) => g.status === "legacy");

// 1. Registry SSOT, unique IDs, case-sensitive disk existence & zero orphan dirs
test("1. Registry SSOT, unique IDs, required metadata & zero orphan cartridge directories", () => {
  assert.ok(playable.length >= 44, `Expected >= 44 playable cartridges, got ${playable.length}`);
  assert.equal(legacy.length, 1, `Expected 1 legacy cartridge, got ${legacy.length}`);

  const ids = new Set();
  const diskDirs = new Set(
    fs
      .readdirSync("src/games", { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
  );

  for (const g of playable) {
    assert.ok(!ids.has(g.id), `Duplicate cartridge id: ${g.id}`);
    ids.add(g.id);
    for (const field of ["title", "enTitle", "category", "tagline", "icon", "badge"]) {
      assert.ok(
        typeof g[field] === "string" && g[field].trim().length > 0,
        `Missing metadata "${field}" on ${g.id}`
      );
    }
    assert.equal(typeof g.load, "function", `Cartridge ${g.id} must expose async load()`);
    assert.ok(diskDirs.has(g.id), `Cartridge directory missing (case-sensitive): src/games/${g.id}`);

    const files = new Set(fs.readdirSync(path.join("src/games", g.id)));
    assert.ok(files.has("index.js"), `Missing src/games/${g.id}/index.js`);
    assert.ok(files.has("engine.js"), `Missing src/games/${g.id}/engine.js`);
  }

  for (const dirName of diskDirs) {
    assert.ok(ids.has(dirName), `Orphan unregistered cartridge directory: src/games/${dirName}`);
  }
});

// 2. All playable cartridges enforce destroy(), comfortMode, storage isolation & zero feel.hitStop bug
test("2. All playable cartridges uphold destroy(), comfortMode, storage isolation & zero feel.hitStop", () => {
  for (const g of playable) {
    const dir = path.join("src/games", g.id);
    const uiPath = path.join(dir, "index.js");
    const ui = fs.readFileSync(uiPath, "utf8");

    assert.ok(
      /\bdestroy\b|return\s*(?:function\b|\(\)\s*=>)/.test(ui) && ui.includes("cancelAnimationFrame"),
      `${uiPath} missing teardown return or cancelAnimationFrame cleanup`
    );
    assert.ok(ui.includes("comfortMode"), `${uiPath} missing comfortMode support`);
    assert.ok(!/\blocalStorage\b/.test(ui), `${uiPath} must use src/core/storage.js instead of raw localStorage`);

    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith(".js")) continue;
      const p = path.join(dir, f);
      const src = fs.readFileSync(p, "utf8");
      assert.ok(!/\bfeel\.hitStop\b/.test(src), `Invalid feel.hitStop property in ${p} (use feel.hitStopSec)`);
    }
  }
});

// 3. Zero external runtime dependencies & zero age stereotypes across src/, styles/, index.html & README.md
test("3. Zero external dependencies & zero age stereotypes across entire codebase", () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  assert.equal(Object.keys(pkg.dependencies ?? {}).length, 0, "package.json must have zero runtime dependencies");

  const codeFiles = [
    ...walkFiles("src", [".js"]),
    ...walkFiles("styles", [".css"]),
    "index.html",
  ];
  for (const file of codeFiles) {
    const txt = fs.readFileSync(file, "utf8");
    assert.ok(!EXTERNAL_URL_RE.test(txt), `External CDN/URL dependency detected in ${file}`);
  }

  const textFiles = [
    "README.md",
    "index.html",
    "src/games/registry.js",
    ...walkFiles("src/games", [".js"]),
    ...walkFiles("src/hub", [".js"]),
  ];
  for (const file of textFiles) {
    const txt = fs.readFileSync(file, "utf8");
    const hit = txt.match(BANNED_AGE_RE);
    assert.equal(hit, null, `Age-stereotype wording "${hit?.[0]}" found in ${file}`);
  }
});

// 4. Version sync, slim sw.js core-only precache (11 entries) & README size guardrail (<= 16 KB)
test("4. Version sync, slim sw.js (11 core entries) & README.md size guardrail (<= 16 KB)", () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  const sw = fs.readFileSync("sw.js", "utf8");
  assert.ok(
    sw.includes(`const CACHE_NAME = "dream-arcade-v${pkg.version}";`),
    `sw.js CACHE_NAME must match package.json v${pkg.version}`
  );

  const match = sw.match(/const PRECACHE_ASSETS\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(match, "sw.js must define PRECACHE_ASSETS");
  const entries = [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.equal(entries.length, 11, `Expected 11 core precache entries in sw.js, got ${entries.length}`);
  for (const rel of entries) {
    if (rel === "./") continue;
    assert.ok(fs.existsSync(rel.replace(/^\.\//, "")), `Missing precached core file: ${rel}`);
  }

  const readmeBytes = fs.statSync("README.md").size;
  assert.ok(
    readmeBytes <= MAX_README_BYTES,
    `README.md (${(readmeBytes / 1024).toFixed(1)} KB) exceeds ${MAX_README_BYTES / 1024} KB slim guardrail`
  );
  const readme = fs.readFileSync("README.md", "utf8");
  assert.ok(readme.includes(`v${pkg.version}`), `README.md should reference current version v${pkg.version}`);
});

// 5. Hard assertion: zero uncached per-frame create(Linear|Radial|Conic)Gradient across all 42 cartridges
test("5. Zero uncached per-frame create(Linear|Radial|Conic)Gradient across all 44 cartridges", () => {
  function stripComments(src) {
    return src.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (m) => m.replace(/[^\n]/g, " "));
  }

  function extractBalancedIfCondition(textBeforeBrace) {
    const trimmed = textBeforeBrace.trimEnd();
    if (!trimmed.endsWith(")")) return null;
    let depth = 0;
    let openIdx = -1;
    for (let i = trimmed.length - 1; i >= 0; i--) {
      if (trimmed[i] === ")") depth++;
      else if (trimmed[i] === "(") {
        depth--;
        if (depth === 0) {
          openIdx = i;
          break;
        }
      }
    }
    if (openIdx === -1) return null;
    const prefix = trimmed.slice(0, openIdx).trimEnd();
    if (!/\bif$/.test(prefix)) return null;
    return trimmed.slice(openIdx + 1, trimmed.length - 1);
  }

  function getBraceFrames(src, targetIdx) {
    const stack = [];
    for (let i = 0; i < targetIdx; i++) {
      if (src[i] === "{") {
        stack.push(src.slice(Math.max(0, i - 360), i));
      } else if (src[i] === "}") {
        stack.pop();
      }
    }
    return stack;
  }

  const SETUP_FN_RE =
    /function\s+(resize|computeLayout|layout|buildGradients?|initGradients?|rebuildCache|updateLayout)\s*\(/i;
  const CACHE_COND_RE = /!\s*[A-Za-z_$][\w$]*|!==|!=|===\s*null|==\s*null/;
  const GRAD_RE = /\bcreate(?:Linear|Radial|Conic)Gradient\s*\(/g;

  const uncached = [];
  for (const g of playable) {
    const dir = path.join("src/games", g.id);
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith(".js")) continue;
      const p = path.join(dir, file);
      const clean = stripComments(fs.readFileSync(p, "utf8"));
      let m;
      GRAD_RE.lastIndex = 0;
      while ((m = GRAD_RE.exec(clean)) !== null) {
        const frames = getBraceFrames(clean, m.index);
        const inSetupFn = frames.some((hdr) => SETUP_FN_RE.test(hdr));
        const inCacheGuard = frames.some((hdr) => {
          const cond = extractBalancedIfCondition(hdr);
          return cond !== null && CACHE_COND_RE.test(cond);
        });
        if (!inSetupFn && !inCacheGuard) {
          const line = clean.slice(0, m.index).split("\n").length;
          uncached.push(`${g.id}/${file}:${line}`);
        }
      }
    }
  }
  assert.deepEqual(
    uncached,
    [],
    `Uncached per-frame gradient allocation detected: ${uncached.join(", ")}`
  );
});

// 6. Phase B: 5-quadrant category convergence, favorites DRM2- compatibility & lobby toolbar contract
test("6. Phase B: 5-quadrant convergence, favorites DRM2- safety & compact lobby toolbar contract", () => {
  assert.deepEqual(
    [...CATEGORY_QUADRANTS],
    ["節奏音樂", "街機反應", "邏輯益智", "物理彈射", "策略對弈"],
    "CATEGORY_QUADRANTS must match the 5 official quadrants"
  );
  const allowed = new Set(CATEGORY_QUADRANTS);
  const counts = new Map(CATEGORY_QUADRANTS.map((q) => [q, 0]));
  for (const g of playable) {
    assert.ok(allowed.has(g.category), `Cartridge ${g.id} has non-quadrant category "${g.category}"`);
    counts.set(g.category, counts.get(g.category) + 1);
  }
  for (const [q, n] of counts.entries()) {
    assert.ok(n >= 1, `Quadrant "${q}" must contain at least 1 playable cartridge`);
  }

  // Favorites sanitization, cap, toggle, legacy DRM2- backward compatibility & union merge
  const dirty = [
    "beat-drop",
    "beat-drop",
    "__proto__",
    "constructor",
    "INVALID_ID",
    "neon-whack",
    ...Array.from({ length: 60 }, (_, i) => `game-${i}`),
  ];
  const cleaned = sanitizeFavorites(dirty);
  assert.equal(cleaned.length, 48, "sanitizeFavorites must cap at 48 entries");
  assert.equal(cleaned[0], "beat-drop");
  assert.equal(cleaned[1], "neon-whack");
  assert.ok(!cleaned.includes("__proto__") && !cleaned.includes("INVALID_ID"));

  saveState({ version: 2, settings: {}, records: {}, favorites: [] });
  const added = toggleFavorite("beat-drop");
  assert.equal(added.isFavorite, true);
  assert.deepEqual(added.state.favorites, ["beat-drop"]);
  const removed = toggleFavorite("beat-drop");
  assert.equal(removed.isFavorite, false);
  assert.deepEqual(removed.state.favorites, []);

  // Legacy DRM2- save code without favorites field must import cleanly with favorites: []
  const legacyPayload = Buffer.from(
    JSON.stringify({ version: 2, settings: { muted: true }, records: {} }),
    "utf8"
  )
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const imp = importSaveCode("DRM2-" + legacyPayload);
  assert.equal(imp.ok, true, "Legacy DRM2- without favorites must import cleanly");
  assert.deepEqual(imp.state.favorites, []);

  // Union merge preserves favorites across devices
  const merged = mergeStates(
    { version: 2, settings: {}, favorites: ["beat-drop", "neon-whack"], records: {} },
    { version: 2, settings: {}, favorites: ["neon-whack", "prism-sudoku"], records: {} }
  );
  assert.deepEqual(merged.favorites, ["beat-drop", "neon-whack", "prism-sudoku"]);
  const roundtrip = importSaveCode(exportSaveCode(merged));
  assert.equal(roundtrip.ok, true);
  assert.deepEqual(roundtrip.state.favorites, ["beat-drop", "neon-whack", "prism-sudoku"]);

  // Lobby DOM & A11y guardrails (preserves 4 topbar buttons)
  const html = fs.readFileSync("index.html", "utf8");
  const appSrc = fs.readFileSync("src/hub/app.js", "utf8");
  assert.ok(html.includes('id="hubSearchInput"'), "index.html missing #hubSearchInput");
  assert.ok(html.includes('id="hubFilterBar"'), "index.html missing #hubFilterBar");
  assert.ok(html.includes('id="randomPlayBtn"'), "index.html missing #randomPlayBtn");
  const topbarBlock = html.match(/<div class="topbar-controls">([\s\S]*?)<\/div>/)?.[1] || "";
  assert.equal((topbarBlock.match(/<button\b/g) || []).length, 4, "topbar-controls must stay at 4 buttons");
  assert.ok(appSrc.includes("e.stopPropagation()"), "Favorite button click must call e.stopPropagation()");
});

// 7. Phase C: Daily Seed Challenge determinism, DST/leap-year streak safety, 1-3 stars & DRM2- compatibility
test("7. Phase C: Daily Seed Challenge, O(1) DST-safe streak, 1-3 stars & DRM2- compatibility", () => {
  // Date key validation & leap-year / year-boundary integer day diffs
  assert.equal(sanitizeDateKey("2024-02-29"), "2024-02-29");
  assert.equal(sanitizeDateKey("2025-02-29"), null);
  assert.equal(sanitizeDateKey("2026-13-01"), null);
  assert.equal(sanitizeDateKey("not-a-date"), null);
  assert.equal(dayDiffBetweenKeys("2024-02-28", "2024-02-29"), 1);
  assert.equal(dayDiffBetweenKeys("2024-02-29", "2024-03-01"), 1);
  assert.equal(dayDiffBetweenKeys("2026-12-31", "2027-01-01"), 1);
  assert.equal(dayDiffBetweenKeys("2026-12-31", "2026-12-31"), 0);
  assert.equal(dayDiffBetweenKeys("2027-01-01", "2026-12-31"), -1);

  // Deterministic Daily Seed selection
  const pick1 = computeDailyChallenge("2026-12-31", playable);
  const pick2 = computeDailyChallenge("2026-12-31", playable);
  assert.ok(pick1 && pick1.game && pick1.seedCode === "#20261231");
  assert.equal(pick1.game.id, pick2.game.id, "Daily challenge must be deterministic for same date");
  assert.equal(pick1.seed, pick2.seed);

  // O(1) Streak state transitions: first completion, same-day idempotent, consecutive +1, gap reset, clock rollback ignored
  saveState({ version: 2, settings: {}, records: {}, favorites: [] });
  const r1 = recordDailyCompletion("2026-12-30");
  assert.equal(r1.updated, true);
  assert.deepEqual(r1.state.daily, { lastDate: "2026-12-30", streak: 1, bestStreak: 1, totalCompleted: 1 });

  const rSame = recordDailyCompletion("2026-12-30");
  assert.equal(rSame.updated, false);
  assert.deepEqual(rSame.state.daily, { lastDate: "2026-12-30", streak: 1, bestStreak: 1, totalCompleted: 1 });

  const rNext = recordDailyCompletion("2026-12-31");
  assert.equal(rNext.updated, true);
  assert.deepEqual(rNext.state.daily, { lastDate: "2026-12-31", streak: 2, bestStreak: 2, totalCompleted: 2 });

  const rYearBoundary = recordDailyCompletion("2027-01-01");
  assert.equal(rYearBoundary.updated, true);
  assert.deepEqual(rYearBoundary.state.daily, { lastDate: "2027-01-01", streak: 3, bestStreak: 3, totalCompleted: 3 });

  const rRollback = recordDailyCompletion("2026-12-25");
  assert.equal(rRollback.updated, false);
  assert.deepEqual(rRollback.state.daily, { lastDate: "2027-01-01", streak: 3, bestStreak: 3, totalCompleted: 3 });

  const rGap = recordDailyCompletion("2027-01-05");
  assert.equal(rGap.updated, true);
  assert.deepEqual(rGap.state.daily, { lastDate: "2027-01-05", streak: 1, bestStreak: 3, totalCompleted: 4 });

  // Sanitization defends against corrupt daily payloads
  assert.deepEqual(
    sanitizeDaily({ lastDate: "2025-02-29", streak: -5, bestStreak: "NaN", totalCompleted: 999999 }),
    { lastDate: null, streak: 0, bestStreak: 0, totalCompleted: 99999 }
  );

  // Legacy DRM2- save code without daily imports cleanly & mergeStates merges daily safely
  const legacyNoDaily = Buffer.from(
    JSON.stringify({ version: 2, settings: {}, favorites: [], records: {} }),
    "utf8"
  )
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const impLegacy = importSaveCode("DRM2-" + legacyNoDaily);
  assert.equal(impLegacy.ok, true);
  assert.deepEqual(impLegacy.state.daily, { lastDate: null, streak: 0, bestStreak: 0, totalCompleted: 0 });

  const mergedDaily = mergeStates(
    { version: 2, settings: {}, favorites: [], records: {}, daily: { lastDate: "2026-12-30", streak: 2, bestStreak: 5, totalCompleted: 6 } },
    { version: 2, settings: {}, favorites: [], records: {}, daily: { lastDate: "2026-12-31", streak: 3, bestStreak: 4, totalCompleted: 8 } }
  );
  assert.deepEqual(mergedDaily.daily, { lastDate: "2026-12-31", streak: 3, bestStreak: 5, totalCompleted: 8 });
  const dailyRoundtrip = importSaveCode(exportSaveCode(mergedDaily));
  assert.equal(dailyRoundtrip.ok, true);
  assert.deepEqual(dailyRoundtrip.state.daily, mergedDaily.daily);

  // Zero-field derived 1-3 stars across rank-based and play/score-based cartridges
  assert.equal(computeCartridgeStars(null), 0);
  assert.equal(computeCartridgeStars({ plays: 0, bestScore: 0, bestRank: "C" }), 0);
  assert.equal(computeCartridgeStars({ plays: 1, bestScore: 50, bestRank: "C" }), 1);
  assert.equal(computeCartridgeStars({ plays: 1, bestScore: 100, bestRank: "B" }), 2);
  assert.equal(computeCartridgeStars({ plays: 3, bestScore: 120, bestRank: "C" }), 2);
  assert.equal(computeCartridgeStars({ plays: 1, bestScore: 100, bestRank: "A" }), 3);
  assert.equal(computeCartridgeStars({ plays: 1, bestScore: 100, bestRank: "S" }), 3);
  assert.equal(computeCartridgeStars({ plays: 5, bestScore: 500, bestRank: "C" }), 3);

  const starSummary = computeHubStarSummary(
    {
      "beat-drop": { plays: 1, bestScore: 1000, bestRank: "S" },
      "neon-whack": { plays: 3, bestScore: 200, bestRank: "C" },
    },
    playable.map((g) => g.id)
  );
  assert.equal(starSummary.earned, 5);
  assert.equal(starSummary.max, playable.length * 3);

  // Lobby DOM contract for compact Daily Banner & Hub Star bar
  const html = fs.readFileSync("index.html", "utf8");
  assert.ok(html.includes('id="dailyBanner"'), "index.html missing #dailyBanner");
  assert.ok(html.includes('id="dailyPlayBtn"'), "index.html missing #dailyPlayBtn");
  assert.ok(html.includes('id="hubStarBar"'), "index.html missing #hubStarBar");
});


// 8. Phase D: BEAT DROP 6-track expansion (92-148 BPM), 1K/3K/5K charts & zero-timer audio offset calibration
test("8. Phase D: BEAT DROP 6 tracks (92-148 BPM), multi-lane integrity & audio offset calibration", () => {
  assert.ok(BEAT_DROP_TRACKS.length >= 6, `Expected >= 6 BEAT DROP tracks, got ${BEAT_DROP_TRACKS.length}`);
  const ids = BEAT_DROP_TRACKS.map((t) => t.id);
  assert.ok(ids.includes("city-lights"), "Missing new 106 BPM track city-lights");
  assert.ok(ids.includes("cyber-sprint"), "Missing new 148 BPM track cyber-sprint");

  // Ascending BPM progression & full 1K/3K/5K chart validity for every track
  for (let i = 1; i < BEAT_DROP_TRACKS.length; i++) {
    assert.ok(
      BEAT_DROP_TRACKS[i].bpm >= BEAT_DROP_TRACKS[i - 1].bpm,
      `BEAT_DROP_TRACKS must stay ordered by ascending BPM (${BEAT_DROP_TRACKS[i - 1].id} -> ${BEAT_DROP_TRACKS[i].id})`
    );
  }
  for (const track of BEAT_DROP_TRACKS) {
    for (const lanes of [1, 3, 5]) {
      const chart = buildTrackChart(track, lanes);
      assert.ok(chart.durationSec >= 25 && chart.durationSec <= 60, `${track.id} (${lanes}K) duration out of 25-60s range`);
      assert.ok(chart.notes.length >= 40, `${track.id} (${lanes}K) too few notes`);
      const lastEnd = new Array(lanes).fill(-10);
      for (const n of chart.notes) {
        assert.ok(n.lane >= 0 && n.lane < lanes, `${track.id} (${lanes}K) invalid lane ${n.lane}`);
        assert.ok(n.timeSec >= lastEnd[n.lane] + 0.08, `${track.id} (${lanes}K) overlap on lane ${n.lane}`);
        lastEnd[n.lane] = n.endTimeSec;
      }
    }
  }

  // Full S-rank playthrough on both new tracks
  for (const tid of ["city-lights", "cyber-sprint"]) {
    const eng = new BeatDropEngine(tid, 3);
    for (const n of eng.notes) {
      const res = eng.press(n.timeSec, n.lane);
      assert.equal(res.hit, true, `${tid} note ${n.id} must be hittable`);
      if (n.type === "hold") {
        eng.release(n.endTimeSec, n.lane);
      }
    }
    assert.equal(eng.getSummary().rank, "S", `${tid} perfect run must reach S rank`);
  }

  // Calibration algorithm: clamping, NaN defense, outlier rejection & insufficient sample fallback
  assert.equal(clampAudioOffsetMs(NaN), 0);
  assert.equal(clampAudioOffsetMs(Infinity), 0);
  assert.equal(clampAudioOffsetMs(-999), -150);
  assert.equal(clampAudioOffsetMs(999), 150);
  assert.equal(computeTapCalibrationOffsetMs([42, 48, 45, 44], 0), 45);
  assert.equal(computeTapCalibrationOffsetMs([40, 42, 44, 420], 0), 40); // ignores >250ms outlier
  assert.equal(computeTapCalibrationOffsetMs([30, 35], -20), -20); // <3 samples keeps fallback
  assert.equal(computeTapCalibrationOffsetMs([180, 190, 200, 185], 0), 150); // clamped to +150ms

  // Persistence & DRM2- roundtrip for audioOffsetMs
  saveState({ version: 2, settings: {}, records: {}, favorites: [] });
  updateSettings({ audioOffsetMs: 65 });
  const rt = importSaveCode(exportSaveCode());
  assert.equal(rt.ok, true);
  assert.equal(rt.state.settings.audioOffsetMs, 65);

  // Zero-timer & teardown static audit on beat-drop/index.js
  const bdSrc = fs.readFileSync("src/games/beat-drop/index.js", "utf8");
  assert.ok(bdSrc.includes("stopCalibration()"), "beat-drop/index.js must invoke stopCalibration()");
  assert.ok(!/\bsetInterval\s*\(/.test(bdSrc), "beat-drop/index.js must not introduce setInterval leaks");
  assert.ok(bdSrc.includes('id="bdCalibTapBtn"'), "beat-drop/index.js missing #bdCalibTapBtn");
});


// 9. Phase D Wave 2: PRISM BREAKER 3-tier difficulty (輕鬆/標準/挑戰), FeelKit/Audio upgrade & DRM2- compatibility
test("9. Phase D Wave 2: PRISM BREAKER 3-tier difficulty, kinetic feel/audio & DRM2- compatibility", () => {
  assert.deepEqual(Object.keys(PRISM_BREAKER_MODES), ["easy", "standard", "challenge"]);
  assert.equal(PRISM_BREAKER_MODES.easy.label, "輕鬆");
  assert.equal(PRISM_BREAKER_MODES.standard.label, "標準");
  assert.equal(PRISM_BREAKER_MODES.challenge.label, "挑戰");

  // Safe normalization against invalid / prototype-pollution values
  assert.equal(normalizePbDifficulty("easy"), "easy");
  assert.equal(normalizePbDifficulty("challenge"), "challenge");
  assert.equal(normalizePbDifficulty("standard"), "standard");
  assert.equal(normalizePbDifficulty(null), "standard");
  assert.equal(normalizePbDifficulty("__proto__"), "standard");

  // Standard tier strictly preserves baseline constants; easy -> standard -> challenge monotonic
  const { easy, standard, challenge } = PRISM_BREAKER_MODES;
  assert.equal(standard.paddleW, PB_PADDLE_W);
  assert.equal(standard.baseSpeed, PB_BASE_SPEED);
  assert.equal(standard.maxSpeed, PB_MAX_SPEED);
  assert.equal(standard.initialLives, PB_INITIAL_LIVES);
  assert.ok(easy.paddleW > standard.paddleW && standard.paddleW > challenge.paddleW);
  assert.ok(easy.baseSpeed < standard.baseSpeed && standard.baseSpeed < challenge.baseSpeed);
  assert.ok(easy.maxSpeed < standard.maxSpeed && standard.maxSpeed < challenge.maxSpeed);
  assert.ok(easy.initialLives > standard.initialLives && standard.initialLives > challenge.initialLives);
  assert.ok(easy.scoreMult < standard.scoreMult && standard.scoreMult < challenge.scoreMult);

  // Deterministic headless simulation across all 3 difficulty tiers
  for (const mode of ["easy", "standard", "challenge"]) {
    const eng = new PrismBreakerEngine({ seed: 2026, difficulty: mode });
    assert.equal(eng.difficulty, mode);
    assert.equal(eng.paddleW, PRISM_BREAKER_MODES[mode].paddleW);
    assert.equal(eng.lives, PRISM_BREAKER_MODES[mode].initialLives);
    assert.equal(eng.launch(), true);
    assert.equal(eng.status, PB_STATUS_PLAY);
    for (let f = 0; f < 180; f++) {
      eng.step(1 / 120, f % 40 < 20 ? 1 : -1);
    }
    assert.ok(Number.isFinite(eng.ballX) && Number.isFinite(eng.ballY), `${mode} ball position must remain finite`);
    assert.ok(Number.isFinite(eng.paddleX), `${mode} paddle position must remain finite`);
  }

  // Per-tier DRM2- save code roundtrip
  saveState({ version: 2, settings: {}, records: {}, favorites: [] });
  recordGameResult("prism-breaker", { score: 2400, combo: 6, rank: "B", trackId: "easy" });
  recordGameResult("prism-breaker", { score: 6200, combo: 11, rank: "A", trackId: "challenge" });
  const rt = importSaveCode(exportSaveCode());
  assert.equal(rt.ok, true);
  assert.equal(rt.state.records["prism-breaker"].tracks.easy.bestScore, 2400);
  assert.equal(rt.state.records["prism-breaker"].tracks.challenge.bestScore, 6200);
  assert.equal(rt.state.records["prism-breaker"].bestScore, 6200);

  // Static audit on prism-breaker/index.js: A11y, FeelKit shake/vibrate, Audio upgrades & zero GC
  const pbSrc = fs.readFileSync("src/games/prism-breaker/index.js", "utf8");
  assert.ok(pbSrc.includes('aria-pressed="'), "prism-breaker/index.js missing aria-pressed on difficulty buttons");
  assert.ok(pbSrc.includes("feel.addShake("), "prism-breaker/index.js missing feel.addShake");
  assert.ok(pbSrc.includes("feel.shakeX") && pbSrc.includes("feel.shakeY"), "prism-breaker/index.js must apply feel.shakeX/shakeY");
  assert.ok(pbSrc.includes("feel.vibrate("), "prism-breaker/index.js missing feel.vibrate");
  assert.ok(pbSrc.includes("playChord") && pbSrc.includes("playKick"), "prism-breaker/index.js missing playChord/playKick");
  assert.ok(pbSrc.includes("playNewBestFanfare"), "prism-breaker/index.js missing playNewBestFanfare");
  assert.ok(pbSrc.includes("const SERVE_DASH = Object.freeze("), "prism-breaker/index.js must freeze SERVE_DASH");
  assert.ok(!/\bsetInterval\s*\(/.test(pbSrc), "prism-breaker/index.js must not use setInterval");
  for (const m of pbSrc.matchAll(/feel\.addShake\(\s*([0-9.]+)/g)) {
    assert.ok(Number(m[1]) <= 1.0, `prism-breaker/index.js addShake(${m[1]}) exceeds 1.0 trauma bound`);
  }
});

// ─── Test 10: Phase D Wave 3 — 42/42 FeelKit Trauma <= 1.0, Comfort Pass-Through & Zero Step-Freeze ───
test("10. Phase D Wave 3: 44/44 FeelKit addShake <= 1.0, comfortMode pass-through & zero feel.step() freeze", () => {
  function splitTopLevelArgs(raw) {
    const args = [];
    let depth = 0;
    let cur = "";
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      if (ch === "(" || ch === "[" || ch === "{") depth++;
      else if (ch === ")" || ch === "]" || ch === "}") depth--;
      else if (ch === "," && depth === 0) {
        args.push(cur.trim());
        cur = "";
        continue;
      }
      cur += ch;
    }
    if (cur.trim()) args.push(cur.trim());
    return args;
  }

  function scanMethodCalls(src, method) {
    const re = new RegExp(`feel\\.${method}(?:\\?\\.)?\\(`, "g");
    const calls = [];
    let m;
    while ((m = re.exec(src)) !== null) {
      let i = m.index + m[0].length;
      let depth = 1;
      while (i < src.length && depth > 0) {
        if (src[i] === "(") depth++;
        else if (src[i] === ")") depth--;
        i++;
      }
      const rawArgs = src.slice(m.index + m[0].length, i - 1);
      const line = src.slice(0, m.index).split("\n").length;
      const lineText = src.split("\n")[line - 1].trim();
      calls.push({ line, args: splitTopLevelArgs(rawArgs), lineText });
    }
    return calls;
  }

  const violations = [];
  for (const c of playable) {
    const idxPath = path.join("src/games", c.id, "index.js");
    const src = fs.readFileSync(idxPath, "utf8");

    for (const method of ["addShake", "step", "triggerHitStop", "vibrate"]) {
      for (const call of scanMethodCalls(src, method)) {
        if (call.args.length < 2) {
          violations.push(`${c.id}:L${call.line} feel.${method}() missing 2nd comfort arg: ${call.lineText}`);
        }
        if (method === "step" && /=\s*feel\.step\s*\(/.test(call.lineText)) {
          violations.push(`${c.id}:L${call.line} assigns void feel.step() return value (P0 freeze risk): ${call.lineText}`);
        }
        if (method === "addShake") {
          const cleaned = call.args[0]
            .replace(/(?:===|!==|==|!=|>=|<=|>|<)\s*\d+(?:\.\d+)?/g, "")
            .replace(/\/\s*\d+(?:\.\d+)?/g, "");
          const nums = [...cleaned.matchAll(/\b(\d+(?:\.\d+)?)\b/g)].map((x) => Number(x[1]));
          if (nums.some((n) => n > 1.0)) {
            violations.push(`${c.id}:L${call.line} feel.addShake() exceeds 1.0 trauma bound: ${call.lineText}`);
          }
        }
      }
    }
  }

  assert.deepEqual(violations, [], `FeelKit contract violations:\n${violations.join("\n")}`);

  // Verify neon-tris cachedBgGrad fix (no per-frame const bgGrad = ctx.createLinearGradient)
  const trisSrc = fs.readFileSync("src/games/neon-tris/index.js", "utf8");
  assert.ok(!/const\s+bgGrad\s*=\s*ctx\.createLinearGradient/.test(trisSrc), "neon-tris must cache bgGrad across frames");
});

// ─── Test 11: Phase D Wave 4 — PRISM SWEEP 3-Tier Difficulty (輕鬆/標準/挑戰), Zero-GC Switch & DRM2- Compatibility ───
test("11. Phase D Wave 4: PRISM SWEEP 3-tier difficulty, zero-GC switch & DRM2- compatibility", () => {
  assert.deepEqual(Object.keys(PRISM_SWEEP_MODES), ["easy", "standard", "challenge"]);
  assert.equal(PRISM_SWEEP_MODES.easy.label, "輕鬆");
  assert.equal(PRISM_SWEEP_MODES.standard.label, "標準");
  assert.equal(PRISM_SWEEP_MODES.challenge.label, "挑戰");

  // Prototype-pollution & invalid fallback defense
  assert.equal(normalizePsDifficulty("easy"), "easy");
  assert.equal(normalizePsDifficulty("standard"), "standard");
  assert.equal(normalizePsDifficulty("challenge"), "challenge");
  assert.equal(normalizePsDifficulty(null), "standard");
  assert.equal(normalizePsDifficulty("__proto__"), "standard");

  // Standard preserves baseline; monotonic mine density & scoreMult; cols <= 7 for >= 44px WCAG AAA cells on 360x640
  const { easy, standard, challenge } = PRISM_SWEEP_MODES;
  assert.equal(standard.cols, PS_DEFAULT_COLS);
  assert.equal(standard.rows, PS_DEFAULT_ROWS);
  assert.equal(standard.mineCount, PS_DEFAULT_MINES);
  assert.equal(standard.scoreMult, 1.0);
  const easyDensity = easy.mineCount / (easy.cols * easy.rows);
  const stdDensity = standard.mineCount / (standard.cols * standard.rows);
  const chgDensity = challenge.mineCount / (challenge.cols * challenge.rows);
  assert.ok(easyDensity < stdDensity && stdDensity < chgDensity, "Mine density must increase monotonically");
  assert.ok(easy.scoreMult < standard.scoreMult && standard.scoreMult < challenge.scoreMult);
  for (const m of [easy, standard, challenge]) {
    assert.ok(m.cols <= 7 && m.rows <= 9, `${m.id} grid must stay <= 7x9 for >=44px cells on 360x640`);
  }

  // Deterministic 3-tier headless first-click 3x3 safe zone + full board clear + zero-GC buffer reuse
  const reusable = new PrismSweepEngine({ difficulty: "standard", rng: makePsRng(2026) });
  const minesRef = reusable.mines;
  for (const mode of ["easy", "standard", "challenge"]) {
    reusable.reset({ keepStreak: false, difficulty: mode, rng: makePsRng(2026 + mode.length) });
    assert.equal(reusable.mines, minesRef, "Tier switch must reuse preallocated TypedArray (zero GC)");
    assert.equal(reusable.difficulty, mode);
    assert.equal(reusable.cols, PRISM_SWEEP_MODES[mode].cols);
    assert.equal(reusable.rows, PRISM_SWEEP_MODES[mode].rows);
    assert.equal(reusable.mineCount, PRISM_SWEEP_MODES[mode].mineCount);

    const sc = Math.floor(reusable.cols / 2);
    const sr = Math.floor(reusable.rows / 2);
    reusable.reveal(sc, sr);
    assert.ok(
      reusable.status === PS_STATUS_PLAYING || reusable.status === PS_STATUS_WON,
      `${mode} first click must never lose`
    );
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const idx = reusable.indexOf(sc + dc, sr + dr);
        if (idx >= 0) assert.equal(reusable.mines[idx], 0, `${mode} 3x3 first-click safe zone violated`);
      }
    }
    for (let r = 0; r < reusable.rows && reusable.status === PS_STATUS_PLAYING; r++) {
      for (let c = 0; c < reusable.cols && reusable.status === PS_STATUS_PLAYING; c++) {
        const idx = reusable.indexOf(c, r);
        if (!reusable.mines[idx]) reusable.reveal(c, r);
      }
    }
    assert.equal(reusable.status, PS_STATUS_WON, `${mode} board must be cleanly winnable`);
    assert.equal(reusable.boardsCleared, 1);
    assert.ok(reusable.score > 0);
  }

  // Per-tier DRM2- save code roundtrip
  saveState({ version: 2, settings: {}, records: {}, favorites: [] });
  recordGameResult("prism-sweep", { score: 1300, combo: 1, rank: "B", accuracy: 100, trackId: "easy" });
  recordGameResult("prism-sweep", { score: 2600, combo: 2, rank: "B", accuracy: 100, trackId: "challenge" });
  const rt = importSaveCode(exportSaveCode());
  assert.equal(rt.ok, true);
  assert.equal(rt.state.records["prism-sweep"].tracks.easy.bestScore, 1300);
  assert.equal(rt.state.records["prism-sweep"].tracks.challenge.bestScore, 2600);
  assert.equal(rt.state.records["prism-sweep"].bestScore, 2600);

  // Static A11y & desktop safe-top audit on prism-sweep/index.js
  const psSrc = fs.readFileSync("src/games/prism-sweep/index.js", "utf8");
  assert.ok(psSrc.includes("pb-mode-bar"), "prism-sweep/index.js must reuse .pb-mode-bar");
  assert.ok(psSrc.includes('aria-pressed="'), "prism-sweep/index.js missing aria-pressed on difficulty buttons");
  assert.ok(psSrc.includes("trackId: selectedMode"), "prism-sweep/index.js must persist per-tier trackId");
  assert.ok(psSrc.includes("viewW <= 480 ? 166 : 148"), "prism-sweep/index.js must reserve desktop safe-top >= 148px");
  assert.ok(!/\bsetInterval\s*\(/.test(psSrc), "prism-sweep/index.js must not use setInterval");
});

// ─── Test 12: Phase D Wave 6 — SKY GLIDE 3-Tier Objective Difficulty, Zero-GC Switch & DRM2- Compatibility ───
test("12. Phase D Wave 6: SKY GLIDE 3-tier difficulty, zero-GC switch, DRM2- roundtrip & teardown hygiene", () => {
  assert.deepEqual([...SKY_GLIDE_MODE_ORDER], ["easy", "standard", "challenge"]);
  assert.deepEqual(Object.keys(SKY_GLIDE_MODES), ["easy", "standard", "challenge"]);
  assert.equal(SKY_GLIDE_MODES.easy.label, "輕鬆");
  assert.equal(SKY_GLIDE_MODES.standard.label, "標準");
  assert.equal(SKY_GLIDE_MODES.challenge.label, "挑戰");

  // Prototype-pollution & invalid mode fallback defense
  assert.equal(normalizeSkyGlideMode("easy"), "easy");
  assert.equal(normalizeSkyGlideMode("standard"), "standard");
  assert.equal(normalizeSkyGlideMode("challenge"), "challenge");
  assert.equal(normalizeSkyGlideMode(null), "standard");
  assert.equal(normalizeSkyGlideMode("__proto__"), "standard");

  // Standard preserves exact baseline; monotonic difficulty curves & portrait safe-top >= 166
  assert.ok(SG_PLAY_TOP >= 166, "SKY GLIDE PLAY_TOP must remain >= 166");
  const { easy, standard, challenge } = SKY_GLIDE_MODES;
  assert.equal(standard.gapStart, SG_GAP_START);
  assert.equal(standard.gapMin, SG_GAP_MIN);
  assert.equal(standard.speedStart, SG_SPEED_START);
  assert.equal(standard.speedMax, SG_SPEED_MAX);
  assert.equal(standard.perfectHalfH, SG_PERFECT_HALF_H);
  assert.ok(easy.gapStart > standard.gapStart && standard.gapStart > challenge.gapStart);
  assert.ok(easy.gapMin > standard.gapMin && standard.gapMin > challenge.gapMin);
  assert.ok(easy.speedStart < standard.speedStart && standard.speedStart < challenge.speedStart);
  assert.ok(easy.speedMax < standard.speedMax && standard.speedMax < challenge.speedMax);
  assert.ok(easy.spacingStart > standard.spacingStart && standard.spacingStart > challenge.spacingStart);
  assert.ok(easy.perfectHalfH > standard.perfectHalfH && standard.perfectHalfH > challenge.perfectHalfH);

  // Zero-GC TypedArray buffer reuse across mode switches + deterministic simulation
  const eng = new SkyGlideEngine({ seed: 2026078, mode: "standard" });
  const pipeActiveRef = eng.pipeActive;
  const pipeXRef = eng.pipeX;
  const pipeGapYRef = eng.pipeGapY;
  const pipeGapHRef = eng.pipeGapH;
  for (const mode of ["easy", "challenge", "standard"]) {
    eng.setMode(mode, 2026078);
    assert.equal(eng.mode, mode);
    assert.equal(eng.pipeActive, pipeActiveRef, "setMode must reuse pipeActive TypedArray (zero GC)");
    assert.equal(eng.pipeX, pipeXRef, "setMode must reuse pipeX TypedArray (zero GC)");
    assert.equal(eng.pipeGapY, pipeGapYRef, "setMode must reuse pipeGapY TypedArray (zero GC)");
    assert.equal(eng.pipeGapH, pipeGapHRef, "setMode must reuse pipeGapH TypedArray (zero GC)");
    assert.equal(eng.getCurrentSpeed(), SKY_GLIDE_MODES[mode].speedStart);
    assert.equal(eng.getCurrentGapH(), SKY_GLIDE_MODES[mode].gapStart);
    assert.equal(eng.getPerfectHalfH(), SKY_GLIDE_MODES[mode].perfectHalfH);
    assert.equal(eng.flap(), true);
    assert.equal(eng.status, SG_STATUS_PLAYING);
    eng.step(0.016);
    assert.ok(eng.scrollDist > 0);
  }

  // Per-tier DRM2- save code roundtrip
  saveState({ version: 2, settings: {}, records: {}, favorites: [] });
  recordGameResult("sky-glide", { score: 24, combo: 3, rank: "B", trackId: "easy" });
  recordGameResult("sky-glide", { score: 48, combo: 6, rank: "A", trackId: "challenge" });
  const rt = importSaveCode(exportSaveCode());
  assert.equal(rt.ok, true);
  assert.equal(rt.state.records["sky-glide"].tracks.easy.bestScore, 24);
  assert.equal(rt.state.records["sky-glide"].tracks.challenge.bestScore, 48);
  assert.equal(rt.state.records["sky-glide"].bestScore, 48);

  // Static A11y, zero-GC & teardown audit on sky-glide/index.js
  const sgSrc = fs.readFileSync("src/games/sky-glide/index.js", "utf8");
  assert.ok(sgSrc.includes("pb-mode-bar"), "sky-glide/index.js must reuse .pb-mode-bar");
  assert.ok(sgSrc.includes('aria-pressed="'), "sky-glide/index.js missing aria-pressed on difficulty buttons");
  assert.ok(sgSrc.includes("trackId: engine.mode"), "sky-glide/index.js must persist per-tier trackId");
  assert.ok(!/\bconst\s+shake\s*=\s*\{/.test(sgSrc), "sky-glide/index.js must not allocate shake object per frame");
  assert.ok(!/\bsetInterval\s*\(/.test(sgSrc), "sky-glide/index.js must not use setInterval");
  const destroyIdx = sgSrc.indexOf("destroy()");
  assert.ok(destroyIdx > 0, "sky-glide/index.js missing destroy()");
  const destroyBody = sgSrc.slice(destroyIdx);
  assert.ok(destroyBody.includes("persistScore()"), "sky-glide destroy() must persistScore()");
  assert.ok(destroyBody.includes('modeBar.removeEventListener("click", onModeClick)'), "sky-glide destroy() must detach modeBar listener");
});

// ─── Test 13: Phase D Wave 7 — 42/42 Cartridge Button CSS Parity, >=44px Touch Targets, Comfort CSS & Zero Listener Leaks ───
test("13. Phase D Wave 7: 44/44 button CSS coverage, >=44px touch targets, comfortMode CSS & zero global listener leaks", () => {
  const hubCssRaw = fs.readFileSync("styles/hub.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const selectorBlocks = hubCssRaw.replace(/\{[^}]*\}/g, "\n");
  const hubClasses = new Set(
    [...selectorBlocks.matchAll(/\.([a-zA-Z_][a-zA-Z0-9_-]*)/g)].map((m) => m[1])
  );

  // 1) All interactive button selectors in styles/hub.css declaring min-height must meet >= 44px
  for (const m of hubCssRaw.matchAll(/([^{}]+)\{([^{}]+)\}/g)) {
    const sel = m[1].trim().replace(/\s+/g, " ");
    if (!/\.(?:[a-z0-9-]+-)?(?:btn|cta|chip|tap|clear)\b/i.test(sel)) continue;
    for (const h of m[2].matchAll(/\bmin-height\s*:\s*(\d+)px/gi)) {
      assert.ok(
        Number(h[1]) >= 44,
        `styles/hub.css selector "${sel}" has min-height ${h[1]}px (< 44px WCAG touch target)`
      );
    }
  }

  // 2) Core shared cartridge button & layout classes must exist in styles/hub.css
  const REQUIRED_CORE_CLASSES = [
    "primary-btn",
    "ghost-btn",
    "bd-btn-icon",
    "bd-btn-primary",
    "bd-btn-secondary",
    "bd-btn-ghost",
    "bd-btn",
    "bd-hud-left",
    "bd-hud-right",
    "bd-hud-center",
    "bd-result-card",
    "bd-result-actions",
    "bd-result-rank",
    "bd-result-stats",
    "bd-modal",
    "bd-modal-actions",
  ];
  const missingCore = REQUIRED_CORE_CLASSES.filter((c) => !hubClasses.has(c));
  assert.deepEqual(missingCore, [], `styles/hub.css missing required UI classes: ${missingCore.join(", ")}`);

  // 3) body.comfort overrides must cover shared cartridge buttons
  for (const cls of ["primary-btn", "ghost-btn", "bd-btn-icon", "bd-btn-primary", "bd-btn-secondary", "bd-btn-ghost"]) {
    assert.ok(
      hubCssRaw.includes(`body.comfort .${cls}`),
      `styles/hub.css missing body.comfort override for .${cls}`
    );
  }

  // 4) Zero unstyled <button> across all 42 playable cartridges & zero window/document listener leaks
  const buttonViolations = [];
  const winLeakViolations = [];
  for (const g of playable) {
    const src = fs.readFileSync(path.join("src/games", g.id, "index.js"), "utf8");
    for (const bm of src.matchAll(/<button\b([^>]*)>/g)) {
      const cleanAttrs = bm[1].replace(/\$\{[^}]*\}/g, " ");
      const cm = cleanAttrs.match(/\bclass\s*=\s*["'`]([^"'`]+)["'`]/);
      const raw = cm ? cm[1] : "";
      const tokens = raw.split(/\s+/).filter((t) => /^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(t));
      if (!tokens.some((t) => hubClasses.has(t))) {
        buttonViolations.push(`${g.id}: unstyled <button> (${tokens.join(".") || "no-class"})`);
      }
    }

    const wAdd = [...src.matchAll(/\b(window|document)\.addEventListener\(\s*["']([^"']+)["']/g)].map(
      (m) => `${m[1]}.${m[2]}`
    );
    const wRem = [...src.matchAll(/\b(window|document)\.removeEventListener\(\s*["']([^"']+)["']/g)].map(
      (m) => `${m[1]}.${m[2]}`
    );
    for (const ev of wAdd) {
      const idx = wRem.indexOf(ev);
      if (idx >= 0) wRem.splice(idx, 1);
      else winLeakViolations.push(`${g.id}: unremoved ${ev}`);
    }
  }
  assert.deepEqual(buttonViolations, [], `Unstyled browser-default buttons:\n${buttonViolations.join("\n")}`);
  assert.deepEqual(winLeakViolations, [], `Global window/document listener leaks:\n${winLeakViolations.join("\n")}`);
});


// ─── Test 14: Phase E Wave 1 — PRISM REVERSI Local 2P Same-Device Duel, Dialog A11y & DRM2- Isolation ───
const prismReversiMod = await import("../src/games/prism-reversi/engine.js");
test("14. Phase E Wave 1: PRISM REVERSI Local 2P duel, zero AI auto-move, dialog A11y & DRM2- isolation", () => {
  const {
    PrismReversiEngine,
    PLAYER,
    AI,
    BOARD_Y,
    SAFE_TOP,
    CELL_COUNT,
    STATE_PLAYING,
    STATE_GAME_OVER,
    DIFF_STANDARD,
    DIFF_LOCAL_2P,
    DIFF_COUNT,
    EVT_AI_MOVE,
    getDifficultyLabel,
  } = prismReversiMod;

  assert.ok(BOARD_Y >= SAFE_TOP && SAFE_TOP >= 166, "PRISM REVERSI BOARD_Y must respect >=166 safe zone");
  assert.equal(DIFF_LOCAL_2P, 3);
  assert.equal(DIFF_COUNT, 4);
  assert.equal(getDifficultyLabel(DIFF_LOCAL_2P), "雙人");

  // 1) Local 2P mode: P1 plays -> turn becomes AI (-1), step(2.0) must NOT auto-move AI
  const eng = new PrismReversiEngine(4321, DIFF_LOCAL_2P);
  assert.equal(eng.isTwoPlayer, true);
  assert.equal(eng.turn, PLAYER);

  let p1Move = -1;
  for (let i = 0; i < CELL_COUNT; i++) {
    if (eng.legalFlips[i] > 0) {
      p1Move = i;
      break;
    }
  }
  assert.ok(p1Move >= 0, "P1 must have initial legal move");
  assert.equal(eng.playAt(p1Move), true);
  assert.equal(eng.turn, AI, "Turn must pass to P2 (-1) after P1 moves");
  eng.consumeEvents();

  const boardSnap = Int8Array.from(eng.board);
  for (let f = 0; f < 60; f++) eng.step(0.05);
  assert.equal(eng.turn, AI, "AI timer must never auto-move in Local 2P mode");
  assert.deepEqual(Array.from(eng.board), Array.from(boardSnap), "Board must stay unchanged waiting for P2");
  assert.equal(eng.executeAiTurn(), false, "executeAiTurn() must be blocked in Local 2P mode");

  // 2) P2 plays via playAt() -> flips board and emits EVT_AI_MOVE
  let p2Move = -1;
  for (let i = 0; i < CELL_COUNT; i++) {
    if (eng.legalFlips[i] > 0) {
      p2Move = i;
      break;
    }
  }
  assert.ok(p2Move >= 0, "P2 must have legal move");
  assert.equal(eng.playAt(p2Move), true);
  const evN = eng.consumeEvents();
  let sawP2Evt = false;
  for (let i = 0; i < evN; i++) {
    if (eng.eventTypes[i] === EVT_AI_MOVE) sawP2Evt = true;
  }
  assert.equal(sawP2Evt, true, "P2 move must emit EVT_AI_MOVE for distinct audio feedback");

  // 3) Play full Local 2P match to STATE_GAME_OVER -> bestScore must NOT be mutated
  let safety = 0;
  while (eng.state === STATE_PLAYING && safety < 100) {
    safety++;
    let move = -1;
    for (let i = 0; i < CELL_COUNT; i++) {
      if (eng.legalFlips[i] > 0) {
        move = i;
        break;
      }
    }
    assert.ok(move >= 0, "Active side in STATE_PLAYING must have legal move");
    assert.equal(eng.playAt(move), true);
  }
  assert.equal(eng.state, STATE_GAME_OVER, "Full 2P match must reach STATE_GAME_OVER");
  assert.equal(eng.bestScore, 4321, "Local 2P match must never mutate single-player bestScore");

  // 4) Single-player regression check: DIFF_STANDARD still auto-moves AI on step()
  const sp = new PrismReversiEngine(0, DIFF_STANDARD);
  assert.equal(sp.isTwoPlayer, false);
  let spMove = -1;
  for (let i = 0; i < CELL_COUNT; i++) {
    if (sp.legalFlips[i] > 0) {
      spMove = i;
      break;
    }
  }
  assert.equal(sp.playAt(spMove), true);
  assert.equal(sp.turn, AI);
  for (let f = 0; f < 20; f++) sp.step(0.05);
  assert.equal(sp.turn, PLAYER, "Single-player AI must still auto-play after think delay");

  // 5) Static A11y, DRM2- isolation & Test 59 zero-pressure check on prism-reversi/index.js
  const prSrc = fs.readFileSync("src/games/prism-reversi/index.js", "utf8");
  assert.ok(prSrc.includes("if (engine.isTwoPlayer) return;"), "saveFinalScore() must skip recordGameResult in 2P mode");
  assert.ok(prSrc.includes('role="dialog"') && prSrc.includes('aria-modal="true"'), "Game-over modal must expose dialog ARIA");
  assert.ok(!/addEventListener\(\s*["']visibilitychange["']/.test(prSrc), "PRISM REVERSI must keep zero-pressure Test 59 compliance");
});


// ─── Test 15: Phase E Wave 2 — Cartridge #43 PULSE RING Radial-Orbit BPM Rhythm Contract ───
const pulseRingMod = await import("../src/games/pulse-ring/engine.js");
test("15. Phase E Wave 2: Cartridge #43 PULSE RING radial-orbit BPM rhythm, zero-GC, offset & DRM2- contract", () => {
  const {
    PulseRingEngine,
    PULSE_RING_MODES,
    PULSE_RING_MODE_ORDER,
    RING_CY,
    RING_R,
    SAFE_TOP,
    STATUS_READY,
    STATUS_PLAYING,
    STATUS_FINISHED,
    GRADE_PERFECT,
    GRADE_GREAT,
    GRADE_GOOD,
    clampOffsetMs,
    normalizePulseRingMode,
  } = pulseRingMod;

  assert.ok(playable.length >= 44, `Expected >= 44 playable cartridges, got ${playable.length}`);
  const prEntry = playable.find((g) => g.id === "pulse-ring");
  assert.ok(prEntry && prEntry.category === "節奏音樂", "pulse-ring must be registered under 節奏音樂");

  // Safe zone & 3 objective BPM tiers
  assert.ok(RING_CY - RING_R >= SAFE_TOP && SAFE_TOP >= 166, "PULSE RING orbital ring top must stay >= 166px");
  assert.deepEqual([...PULSE_RING_MODE_ORDER], ["easy", "standard", "challenge"]);
  assert.equal(PULSE_RING_MODES.easy.bpm, 96);
  assert.equal(PULSE_RING_MODES.standard.bpm, 120);
  assert.equal(PULSE_RING_MODES.challenge.bpm, 144);
  assert.equal(normalizePulseRingMode("__proto__"), "standard");
  assert.equal(clampOffsetMs(999), 150);
  assert.equal(clampOffsetMs(-999), -150);
  assert.equal(clampOffsetMs(NaN), 0);

  // Zero-GC TypedArray reuse across mode switches
  const eng = new PulseRingEngine({ mode: "standard", seed: 2026081 });
  const timeRef = eng.nodeTime;
  const stateRef = eng.nodeState;
  for (const m of ["easy", "challenge", "standard"]) {
    eng.setMode(m, 2026081);
    assert.equal(eng.nodeTime, timeRef, "setMode must reuse nodeTime TypedArray (zero GC)");
    assert.equal(eng.nodeState, stateRef, "setMode must reuse nodeState TypedArray (zero GC)");
    assert.ok(eng.nodeCount >= 32, `${m} chart must contain >= 32 beat nodes`);
    for (let i = 1; i < eng.nodeCount; i++) {
      assert.ok(eng.nodeTime[i] > eng.nodeTime[i - 1], `${m} chart times must be strictly monotonic`);
    }
  }

  // Symmetric judgment windows + audioOffsetMs compensation + full S-rank playthrough
  eng.setMode("standard", 2026081);
  assert.equal(eng.status, STATUS_READY);
  eng.start();
  assert.equal(eng.status, STATUS_PLAYING);

  const testOffsetMs = 40;
  for (let i = 0; i < eng.nodeCount; i++) {
    eng.elapsedSec = eng.nodeTime[i] + testOffsetMs / 1000;
    const grade = eng.tap(testOffsetMs);
    assert.equal(grade, GRADE_PERFECT, `Exact offset-compensated tap on node ${i} must score PERFECT`);
  }
  assert.equal(eng.perfectCount, eng.nodeCount);
  assert.equal(eng.missCount, 0);
  assert.equal(eng.getAccuracy(), 100);
  assert.equal(eng.getRank(), "S");
  assert.ok(eng.score > 0);

  // Advance to finish
  eng.elapsedSec = eng.durationSec;
  const endFlags = eng.step(0.016, testOffsetMs);
  assert.equal(eng.status, STATUS_FINISHED);
  assert.ok((endFlags & 8) !== 0);

  // Per-tier DRM2- save code roundtrip
  saveState({ version: 2, settings: {}, records: {}, favorites: [] });
  recordGameResult("pulse-ring", { score: 42000, combo: 44, accuracy: 99, rank: "S", trackId: "standard" });
  recordGameResult("pulse-ring", { score: 58000, combo: 60, accuracy: 96, rank: "S", trackId: "challenge" });
  const rt = importSaveCode(exportSaveCode());
  assert.equal(rt.ok, true);
  assert.equal(rt.state.records["pulse-ring"].tracks.standard.bestScore, 42000);
  assert.equal(rt.state.records["pulse-ring"].tracks.challenge.bestScore, 58000);
  assert.equal(rt.state.records["pulse-ring"].bestScore, 58000);

  // Static A11y, zero-timer, AudioEngine real-method & teardown audit on pulse-ring/index.js
  const uiSrc = fs.readFileSync("src/games/pulse-ring/index.js", "utf8");
  assert.ok(uiSrc.includes("pb-mode-bar"), "pulse-ring/index.js must reuse .pb-mode-bar");
  assert.ok(uiSrc.includes('role="dialog"') && uiSrc.includes('aria-modal="true"'), "pulse-ring modals must expose dialog ARIA");
  assert.ok(uiSrc.includes("audioOffsetMs"), "pulse-ring/index.js must honor global audioOffsetMs");
  assert.ok(!/\bsetInterval\s*\(|\bsetTimeout\s*\(/.test(uiSrc), "pulse-ring/index.js must have zero timer leaks");
  assert.ok(!/\bplayTone\b|\bplayNote\b/.test(uiSrc), "pulse-ring/index.js must only call real AudioEngine methods");
});


// ─── Test 16: Whole-Hub 43/43 DOM Modal Dialog A11y, Icon-Button aria-label, DOM Teardown Hygiene & DRM2- Compatibility ───
test("16. Whole-hub 44/44 DOM modal dialog ARIA, icon-button aria-label, DOM teardown hygiene & DRM2- compatibility", () => {
  const modalViolations = [];
  const iconBtnViolations = [];
  const teardownViolations = [];

  const DOM_MODAL_RE = /\b(?:pauseOverlay|clearOverlay)\b|className\s*=\s*["']bd-overlay["']|class=["'][^"']*bd-modal|const\s+overlay\s*=\s*document\.createElement/;

  for (const g of playable) {
    const src = fs.readFileSync(path.join("src/games", g.id, "index.js"), "utf8");

    // 1) Any cartridge rendering a DOM modal/overlay must expose role="dialog" and aria-modal="true"
    if (DOM_MODAL_RE.test(src)) {
      const hasRole = /role\s*=\s*["']dialog["']|setAttribute\(\s*["']role["']\s*,\s*["']dialog["']/.test(src);
      const hasModal = /aria-modal\s*=\s*["']true["']|setAttribute\(\s*["']aria-modal["']\s*,\s*["']true["']/.test(src);
      if (!hasRole || !hasModal) {
        modalViolations.push(`${g.id}: missing ${!hasRole ? 'role="dialog"' : ""} ${!hasModal ? 'aria-modal="true"' : ""}`.trim());
      }
    }

    // 2) Every icon-only <button>...</button> (no CJK/Latin/digit text) must have a non-empty aria-label
    for (const bm of src.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
      const attrs = bm[1];
      const body = bm[2].replace(/<[^>]+>/g, "").replace(/\$\{[^}]*\}/g, "VAR").trim();
      if (!/[A-Za-z0-9\u4e00-\u9fff]/.test(body)) {
        if (!/\baria-label\s*=\s*["'][^"']+["']/.test(attrs)) {
          const line = src.slice(0, bm.index).split("\n").length;
          iconBtnViolations.push(`${g.id}:L${line} icon-only button (${body}) missing aria-label`);
        }
      }
    }

    // 3) Teardown block near end of mount function must clear container DOM
    const tail = src.slice(Math.floor(src.length * 0.7));
    if (!/innerHTML\s*=\s*["']["']|replaceChildren\s*\(\s*\)|\.remove\s*\(\s*\)/.test(tail)) {
      teardownViolations.push(`${g.id}: destroy/unmount missing container DOM cleanup`);
    }
  }

  assert.deepEqual(modalViolations, [], `DOM modal dialog ARIA violations:\n${modalViolations.join("\n")}`);
  assert.deepEqual(iconBtnViolations, [], `Icon-only button aria-label violations:\n${iconBtnViolations.join("\n")}`);
  assert.deepEqual(teardownViolations, [], `Teardown DOM cleanup violations:\n${teardownViolations.join("\n")}`);

  // 4) DRM2- comfortMode roundtrip & legacy minimal save code compatibility
  saveState({ version: 2, settings: { comfortMode: true }, records: {}, favorites: [] });
  recordGameResult("neon-whack", { score: 1800, combo: 9, rank: "A" });
  const rt = importSaveCode(exportSaveCode());
  assert.equal(rt.ok, true);
  assert.equal(rt.state.settings.comfortMode, true);
  assert.equal(rt.state.records["neon-whack"].bestScore, 1800);
});



// ─── Test 17: Phase E Wave 3 — Cartridge #44 PRISM BOXES 4x4 Spatial Territory AI + Local 2P Contract ───
const prismBoxesMod = await import("../src/games/prism-boxes/engine.js");
test("17. Phase E Wave 3: Cartridge #44 PRISM BOXES 4x4 spatial territory, 3-tier AI, Local 2P & DRM2- contract", () => {
  const {
    PrismBoxesEngine,
    PRISM_BOXES_MODES,
    PRISM_BOXES_MODE_ORDER,
    BOARD_Y,
    SAFE_TOP,
    EDGE_COUNT,
    BOX_COUNT,
    P1,
    P2,
    STATUS_PLAYING,
    STATUS_OVER,
    normalizePrismBoxesMode,
  } = prismBoxesMod;

  assert.ok(playable.length >= 44, `Expected >= 44 playable cartridges, got ${playable.length}`);
  const pbEntry = playable.find((g) => g.id === "prism-boxes");
  assert.ok(pbEntry && pbEntry.category === "策略對弈", "prism-boxes must be registered under 策略對弈");
  assert.ok(BOARD_Y >= SAFE_TOP && SAFE_TOP >= 166, "PRISM BOXES BOARD_Y must respect >=166 safe zone");

  // Modes & prototype-pollution defense
  assert.deepEqual([...PRISM_BOXES_MODE_ORDER], ["easy", "standard", "challenge", "local2p"]);
  assert.equal(PRISM_BOXES_MODES.easy.label, "輕鬆");
  assert.equal(PRISM_BOXES_MODES.standard.label, "標準");
  assert.equal(PRISM_BOXES_MODES.challenge.label, "挑戰");
  assert.equal(PRISM_BOXES_MODES.local2p.label, "雙人");
  assert.equal(normalizePrismBoxesMode("__proto__"), "standard");
  assert.equal(normalizePrismBoxesMode(null), "standard");

  // Zero-GC TypedArray buffer reuse across mode switches
  const eng = new PrismBoxesEngine({ mode: "standard", seed: 2026083, bestScore: 3200 });
  const edgesRef = eng.edges;
  const boxesRef = eng.boxes;
  const sidesRef = eng.boxSides;
  for (const m of PRISM_BOXES_MODE_ORDER) {
    eng.setMode(m, 2026083);
    assert.equal(eng.edges, edgesRef, "setMode must reuse edges TypedArray (zero GC)");
    assert.equal(eng.boxes, boxesRef, "setMode must reuse boxes TypedArray (zero GC)");
    assert.equal(eng.boxSides, sidesRef, "setMode must reuse boxSides TypedArray (zero GC)");
  }

  // Local 2P: turn alternation, extra turn on box capture, zero AI auto-move & bestScore immutability
  eng.setMode("local2p", 2026083);
  assert.equal(eng.isTwoPlayer, true);
  assert.equal(eng.turn, P1);
  assert.equal(eng.playEdge(0), true); // box 0 top (P1) -> turn passes to P2
  assert.equal(eng.turn, P2);
  for (let f = 0; f < 40; f++) eng.step(0.05);
  assert.equal(eng.turn, P2, "Local 2P step() must never auto-move AI");
  assert.equal(eng.chooseAiEdge(), -1, "chooseAiEdge() must return -1 in Local 2P mode");
  assert.equal(eng.executeAiTurn(), false, "executeAiTurn() must be blocked in Local 2P mode");

  // Complete box 0 (edges 0, 4, 20, 21) -> P2 closes 4th edge and keeps turn!
  assert.equal(eng.playEdge(4), true); // P2 -> turn P1
  assert.equal(eng.playEdge(20), true); // P1 -> turn P2
  assert.equal(eng.playEdge(21), true); // P2 closes box 0!
  assert.equal(eng.p2Boxes, 1, "Closing 4th edge must claim box 0 for P2");
  assert.equal(eng.turn, P2, "Claiming a box must grant an extra turn");

  // Finish full Local 2P match -> bestScore must remain immutable (3200)
  for (let e = 0; e < EDGE_COUNT && eng.status === STATUS_PLAYING; e++) {
    if (eng.edges[e] === 0) eng.playEdge(e);
  }
  assert.equal(eng.status, STATUS_OVER, "Full Local 2P match must reach STATUS_OVER");
  assert.equal(eng.p1Boxes + eng.p2Boxes, BOX_COUNT, "All 16 boxes must be claimed at game over");
  assert.equal(eng.bestScore, 3200, "Local 2P match must never mutate single-player bestScore");

  // Single-player AI full-match simulation across all 3 tiers (zero hang, finite score)
  for (const tier of ["easy", "standard", "challenge"]) {
    const sp = new PrismBoxesEngine({ mode: tier, seed: 2026083 + tier.length });
    let guard = 0;
    while (sp.status === STATUS_PLAYING && guard < 200) {
      guard++;
      if (sp.turn === P1) {
        let picked = -1;
        for (let e = 0; e < EDGE_COUNT; e++) {
          if (sp.edges[e] === 0) {
            picked = e;
            break;
          }
        }
        assert.ok(picked >= 0 && sp.playEdge(picked), `${tier} P1 must have legal move`);
      } else {
        for (let f = 0; f < 20 && sp.turn === P2 && sp.status === STATUS_PLAYING; f++) {
          sp.step(0.05);
        }
      }
    }
    assert.equal(sp.status, STATUS_OVER, `${tier} 1P AI match must complete cleanly`);
    assert.equal(sp.p1Boxes + sp.p2Boxes, BOX_COUNT);
    assert.ok(Number.isFinite(sp.score) && sp.score >= 0);
  }

  // Generous >= 44px touch hit-test band around edge 0 midpoint
  const hitEng = new PrismBoxesEngine({ mode: "standard", seed: 1 });
  assert.equal(hitEng.hitTestEdge(44 + 34, 216 + 18), 0, "Offset +18px from edge 0 must still hit edge 0");

  // Per-tier DRM2- save code roundtrip
  saveState({ version: 2, settings: {}, records: {}, favorites: [] });
  recordGameResult("prism-boxes", { score: 2600, combo: 4, rank: "A", trackId: "standard" });
  recordGameResult("prism-boxes", { score: 3900, combo: 6, rank: "S", trackId: "challenge" });
  const rt = importSaveCode(exportSaveCode());
  assert.equal(rt.ok, true);
  assert.equal(rt.state.records["prism-boxes"].tracks.standard.bestScore, 2600);
  assert.equal(rt.state.records["prism-boxes"].tracks.challenge.bestScore, 3900);
  assert.equal(rt.state.records["prism-boxes"].bestScore, 3900);

  // Static A11y, DRM2- 2P isolation, zero-timer & AudioEngine real-method audit
  const uiSrc = fs.readFileSync("src/games/prism-boxes/index.js", "utf8");
  assert.ok(uiSrc.includes("pb-mode-bar"), "prism-boxes/index.js must reuse .pb-mode-bar");
  assert.ok(uiSrc.includes("if (engine.isTwoPlayer) return;"), "persistScore() must skip recordGameResult in 2P mode");
  assert.ok(
    /role\s*=\s*["']dialog["']|setAttribute\(\s*["']role["']\s*,\s*["']dialog["']/.test(uiSrc) &&
    /aria-modal\s*=\s*["']true["']|setAttribute\(\s*["']aria-modal["']\s*,\s*["']true["']/.test(uiSrc),
    "Result overlay must expose dialog ARIA"
  );
  assert.ok(!/\bsetInterval\s*\(|\bsetTimeout\s*\(/.test(uiSrc), "prism-boxes/index.js must have zero timer leaks");
  assert.ok(!/\bplayTone\b|\bplayNote\b/.test(uiSrc), "prism-boxes/index.js must only call real AudioEngine methods");
});

// ─── Test 18: Whole-Hub 44/44 comfortMode Canvas Filter, Keydown Focus Guard, Canvas A11y & Lobby Copy Sync ───
test("18. Whole-hub 44/44 comfortMode canvas filter, keydown focus guard, canvas aria-label & lobby copy sync", () => {
  const hubCss = fs.readFileSync("styles/hub.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(
    /body\.comfort\s+canvas\b/.test(hubCss) &&
    /body\.comfort\s+\.bd-canvas\b/.test(hubCss) &&
    /body\.comfort\s+\.game-canvas\b/.test(hubCss),
    "styles/hub.css body.comfort filter must cover .game-canvas, .bd-canvas, and bare <canvas>"
  );

  const keydownGuardViolations = [];
  const canvasAriaViolations = [];
  for (const g of playable) {
    const src = fs.readFileSync(path.join("src/games", g.id, "index.js"), "utf8");
    if (/window\.addEventListener\(\s*["']keydown["']/.test(src) && /\.preventDefault\s*\(/.test(src)) {
      const hasFocusGuard = /\btagName\b|\bINPUT\b|\bTEXTAREA\b|\bBUTTON\b|\bisContentEditable\b|data-ui-control/.test(src);
      if (!hasFocusGuard) {
        keydownGuardViolations.push(`${g.id}: window keydown calls preventDefault() without interactive-target focus guard`);
      }
    }
    if (!/aria-label\s*=|setAttribute\(\s*["']aria-label["']/.test(src)) {
      canvasAriaViolations.push(`${g.id}: missing aria-label on stage/canvas`);
    }
  }
  assert.deepEqual(keydownGuardViolations, [], `Keydown focus-guard gaps:\n${keydownGuardViolations.join("\n")}`);
  assert.deepEqual(canvasAriaViolations, [], `Canvas aria-label gaps:\n${canvasAriaViolations.join("\n")}`);

  // Verify prism-flow clamps dt on background tab resume
  const pfSrc = fs.readFileSync("src/games/prism-flow/index.js", "utf8");
  assert.ok(/Math\.min\(\s*0\.05/.test(pfSrc), "prism-flow/index.js must clamp dt <= 0.05s");

  // Verify index.html lobby counter & search placeholder match playable.length
  const html = fs.readFileSync("index.html", "utf8");
  const expectedStars = playable.length * 3;
  assert.ok(html.includes(`★ 0/${expectedStars}`), `index.html dailyMeta must show ★ 0/${expectedStars}`);
  assert.ok(html.includes(`搜尋 ${playable.length} 款遊戲`), `index.html search placeholder must show 搜尋 ${playable.length} 款遊戲`);
});


// ─── Test 19: Phase D — NEON TRIS 3-Tier Difficulty, dailySeed Determinism, DRM2- Rank/Track Parity & Keydown Guard ───
const neonTrisMod = await import("../src/games/neon-tris/engine.js");
test("19. Phase D: NEON TRIS 3-tier difficulty, dailySeed determinism, zero-GC switch, DRM2- tracks & keydown guard", () => {
  const {
    NeonTrisEngine,
    NEON_TRIS_MODES,
    NEON_TRIS_MODE_ORDER,
    BOARD_Y,
    TOUCH_Y,
    TOUCH_H,
    STATUS_READY,
    LOCK_DELAY,
    normalizeNeonTrisMode,
  } = neonTrisMod;

  assert.ok(BOARD_Y >= 166, "NEON TRIS BOARD_Y must remain >= 166 safe zone");
  assert.ok(TOUCH_Y + TOUCH_H <= 640, "NEON TRIS bottom touch strip must stay inside 360x640");
  assert.deepEqual([...NEON_TRIS_MODE_ORDER], ["easy", "standard", "challenge"]);
  assert.equal(NEON_TRIS_MODES.easy.label, "輕鬆");
  assert.equal(NEON_TRIS_MODES.standard.label, "標準");
  assert.equal(NEON_TRIS_MODES.challenge.label, "挑戰");
  assert.equal(normalizeNeonTrisMode("__proto__"), "standard");
  assert.equal(normalizeNeonTrisMode(null), "standard");

  // Standard preserves baseline; monotonic gravity, lockDelay & scoreMult
  const { easy, standard, challenge } = NEON_TRIS_MODES;
  assert.equal(standard.gravityStart, 0.78);
  assert.equal(standard.gravityMin, 0.1);
  assert.equal(standard.lockDelay, LOCK_DELAY);
  assert.equal(standard.scoreMult, 1.0);
  assert.ok(easy.gravityStart > standard.gravityStart && standard.gravityStart > challenge.gravityStart);
  assert.ok(easy.gravityMin > standard.gravityMin && standard.gravityMin > challenge.gravityMin);
  assert.ok(easy.lockDelay > standard.lockDelay && standard.lockDelay > challenge.lockDelay);
  assert.ok(easy.scoreMult < standard.scoreMult && standard.scoreMult < challenge.scoreMult);

  // Zero-GC TypedArray reuse across mode switches
  const eng = new NeonTrisEngine({ seed: 0x20261231, mode: "standard" });
  const boardRef = eng.board;
  const bagRef = eng.bag;
  const clearRef = eng.clearRows;
  for (const m of ["easy", "challenge", "standard"]) {
    eng.setMode(m, 0x20261231);
    assert.equal(eng.mode, m);
    assert.equal(eng.board, boardRef, "setMode must reuse board TypedArray (zero GC)");
    assert.equal(eng.bag, bagRef, "setMode must reuse bag TypedArray (zero GC)");
    assert.equal(eng.clearRows, clearRef, "setMode must reuse clearRows TypedArray (zero GC)");
    assert.equal(eng.status, STATUS_READY);
    assert.equal(eng.getGravityInterval(), NEON_TRIS_MODES[m].gravityStart);
    assert.equal(eng.getLockDelay(), NEON_TRIS_MODES[m].lockDelay);
    assert.ok(["S", "A", "B", "C"].includes(eng.getRank()), "getRank() must align with storage.js S/A/B/C (no D)");
  }

  // dailySeed determinism: identical 14-piece dual 7-Bag sequence for same seed
  const a = new NeonTrisEngine({ seed: 0x20261231, mode: "standard" });
  const b = new NeonTrisEngine({ seed: 0x20261231, mode: "standard" });
  const seqA = [];
  const seqB = [];
  for (let i = 0; i < 14; i++) {
    seqA.push(a.curType);
    seqB.push(b.curType);
    a.board.fill(0);
    b.board.fill(0);
    a._updateGhost();
    b._updateGhost();
    a.hardDrop();
    b.hardDrop();
  }
  assert.deepEqual(seqA, seqB, "Identical dailySeed must produce identical 14-piece dual 7-Bag sequence");
  assert.deepEqual([...seqA.slice(0, 7)].sort((x, y) => x - y), [1, 2, 3, 4, 5, 6, 7], "First 7-Bag must be a valid permutation of 1..7");
  assert.deepEqual([...seqA.slice(7, 14)].sort((x, y) => x - y), [1, 2, 3, 4, 5, 6, 7], "Second 7-Bag must be a valid permutation of 1..7");

  // Per-tier DRM2- save code roundtrip
  saveState({ version: 2, settings: {}, records: {}, favorites: [] });
  recordGameResult("neon-tris", { score: 2200, combo: 2, rank: "B", trackId: "easy" });
  recordGameResult("neon-tris", { score: 5400, combo: 4, rank: "A", trackId: "challenge" });
  const rt = importSaveCode(exportSaveCode());
  assert.equal(rt.ok, true);
  assert.equal(rt.state.records["neon-tris"].tracks.easy.bestScore, 2200);
  assert.equal(rt.state.records["neon-tris"].tracks.challenge.bestScore, 5400);
  assert.equal(rt.state.records["neon-tris"].bestScore, 5400);

  // Static audit on neon-tris/index.js: dailySeed, .pb-mode-bar, trackId, canvas aria-label, zero-GC & exact onKeyDown focus guard
  const uiSrc = fs.readFileSync("src/games/neon-tris/index.js", "utf8");
  assert.ok(uiSrc.includes("dailySeed"), "neon-tris/index.js must destructure and wire dailySeed");
  assert.ok(uiSrc.includes("pb-mode-bar"), "neon-tris/index.js must reuse .pb-mode-bar");
  assert.ok(uiSrc.includes("trackId: engine.mode"), "neon-tris/index.js must persist per-tier trackId");
  assert.ok(uiSrc.includes('canvas.setAttribute("aria-label"'), "neon-tris/index.js must set canvas aria-label");
  assert.ok(uiSrc.includes("COMFORT_GHOST_DASH"), "neon-tris/index.js must freeze COMFORT_GHOST_DASH (zero GC)");
  assert.ok(!/ctx\.setLineDash\(\s*\[/.test(uiSrc), "neon-tris/index.js must not allocate setLineDash array per frame");
  assert.ok(!/feel\.render\(\s*ctx\s*,/.test(uiSrc), "neon-tris/index.js must call feel.render(ctx) without dead 2nd arg");

  // Precise onKeyDown body inspection (closes Test 18 whole-file false negative)
  const kdStart = uiSrc.indexOf("function onKeyDown(e)");
  const kdEnd = uiSrc.indexOf("function onKeyUp(e)");
  assert.ok(kdStart > 0 && kdEnd > kdStart, "neon-tris/index.js must define onKeyDown(e)");
  const kdBody = uiSrc.slice(kdStart, kdEnd);
  assert.ok(kdBody.includes("e.metaKey || e.ctrlKey || e.altKey"), "neon-tris onKeyDown must ignore modifier shortcuts");
  assert.ok(
    kdBody.includes('el.tagName === "INPUT"') && kdBody.includes('el.tagName === "BUTTON"'),
    "neon-tris onKeyDown must guard interactive target/activeElement before preventDefault()"
  );
  assert.ok(uiSrc.includes("againBtn?.focus?.({ preventScroll: true })"), "neon-tris game-over modal must focus primary button");
  assert.ok(uiSrc.includes("resumeBtn?.focus?.({ preventScroll: true })"), "neon-tris pause modal must focus resume button");
  assert.ok(uiSrc.includes('modeBar.removeEventListener("click", onModeClick)'), "neon-tris unmount must detach modeBar listener");
});


// ─── Test 20: Phase D — NEON SNAKE 3-Tier Difficulty, dailySeed Determinism, Zero-GC Switch, DRM2- Tracks & A11y ───
const neonSnakeMod = await import("../src/games/neon-snake/engine.js");
test("20. Phase D: NEON SNAKE 3-tier difficulty, dailySeed determinism, zero-GC switch, DRM2- tracks, teardown & A11y", () => {
  const {
    NeonSnakeEngine,
    NEON_SNAKE_MODES,
    NEON_SNAKE_MODE_ORDER,
    MAX_STEP_SEC,
    MIN_STEP_SEC,
    DIR_UP,
    DIR_RIGHT,
    DIR_DOWN,
    DIR_LEFT,
    EVT_CRASH,
    EVT_GAME_OVER,
    makeMulberry32,
    normalizeNeonSnakeMode,
  } = neonSnakeMod;

  assert.deepEqual([...NEON_SNAKE_MODE_ORDER], ["easy", "standard", "challenge"]);
  assert.equal(NEON_SNAKE_MODES.easy.label, "輕鬆");
  assert.equal(NEON_SNAKE_MODES.standard.label, "標準");
  assert.equal(NEON_SNAKE_MODES.challenge.label, "挑戰");
  assert.equal(normalizeNeonSnakeMode("__proto__"), "standard");
  assert.equal(normalizeNeonSnakeMode(null), "standard");

  // Standard preserves exact baseline; monotonic speed curves & score multipliers
  const { easy, standard, challenge } = NEON_SNAKE_MODES;
  assert.equal(standard.maxStepSec, MAX_STEP_SEC);
  assert.equal(standard.minStepSec, MIN_STEP_SEC);
  assert.equal(standard.scoreMult, 1.0);
  assert.ok(easy.maxStepSec > standard.maxStepSec && standard.maxStepSec > challenge.maxStepSec);
  assert.ok(easy.minStepSec > standard.minStepSec && standard.minStepSec > challenge.minStepSec);
  assert.ok(easy.scoreMult < standard.scoreMult && standard.scoreMult < challenge.scoreMult);

  // Backward-compatible positional rng constructor + zero-GC TypedArray reuse across mode switches
  const eng = new NeonSnakeEngine(makeMulberry32(0x20261231));
  const refs = [eng.segX, eng.segY, eng.prevX, eng.prevY, eng.occ, eng._freeCells, eng.inputQueue];
  for (const m of ["easy", "challenge", "standard"]) {
    eng.setMode(m, makeMulberry32(0x20261231));
    assert.equal(eng.mode, m);
    assert.equal(eng.segX, refs[0], "setMode must reuse segX TypedArray (zero GC)");
    assert.equal(eng.segY, refs[1], "setMode must reuse segY TypedArray (zero GC)");
    assert.equal(eng.prevX, refs[2], "setMode must reuse prevX TypedArray (zero GC)");
    assert.equal(eng.prevY, refs[3], "setMode must reuse prevY TypedArray (zero GC)");
    assert.equal(eng.occ, refs[4], "setMode must reuse occ TypedArray (zero GC)");
    assert.equal(eng._freeCells, refs[5], "setMode must reuse _freeCells TypedArray (zero GC)");
    assert.equal(eng.inputQueue, refs[6], "setMode must reuse inputQueue TypedArray (zero GC)");
    assert.equal(eng.waitingForInput, true);
    assert.equal(eng.score, 0);
    assert.equal(eng.length, 3);
    assert.ok(["S", "A", "B", "C"].includes(eng.getRank()));
  }

  // dailySeed determinism: identical initial & subsequent 5 food spawns for same seed
  const a = new NeonSnakeEngine(makeMulberry32(0x20261231), { mode: "standard" });
  const b = new NeonSnakeEngine(makeMulberry32(0x20261231), { mode: "standard" });
  const foodsA = [[a.foodX, a.foodY]];
  const foodsB = [[b.foodX, b.foodY]];
  for (let i = 0; i < 5; i++) {
    a._spawnFood();
    b._spawnFood();
    foodsA.push([a.foodX, a.foodY]);
    foodsB.push([b.foodX, b.foodY]);
  }
  assert.deepEqual(foodsA, foodsB, "Identical dailySeed must produce identical food spawn sequence");

  // Core invariants: 180-deg rejection, safe tail-chasing & wall crash
  const inv = new NeonSnakeEngine(makeMulberry32(77));
  assert.equal(inv.queueDirection(DIR_LEFT), false, "Initial 180-deg reverse must be rejected");
  assert.equal(inv.waitingForInput, true);
  inv.loadState([[2, 2], [2, 3], [3, 3], [3, 2]], DIR_RIGHT, 10, 10, 1);
  assert.equal(inv.queueDirection(DIR_UP), true);
  assert.equal(inv.queueDirection(DIR_DOWN), false, "2-slot buffer must reject 180-deg reversal");
  // Safe tail-chasing: head at (2,2) moving right into vacating tail (3,2)
  inv.loadState([[2, 2], [2, 3], [3, 3], [3, 2]], DIR_RIGHT, 10, 10, 1);
  assert.equal(inv.stepTick(), true, "Stepping into vacating tail cell must succeed");
  assert.equal(inv.gameOver, false);
  // Wall crash
  inv.loadState([[15, 0], [14, 0], [13, 0]], DIR_RIGHT, 5, 5, 0);
  assert.equal(inv.stepTick(), false);
  assert.equal(inv.gameOver, true);
  assert.equal((inv.consumeEvents() & (EVT_CRASH | EVT_GAME_OVER)) === (EVT_CRASH | EVT_GAME_OVER), true);

  // Per-tier DRM2- save code roundtrip
  saveState({ version: 2, settings: {}, records: {}, favorites: [] });
  recordGameResult("neon-snake", { score: 1200, combo: 10, rank: "C", trackId: "easy" });
  recordGameResult("neon-snake", { score: 3600, combo: 25, rank: "A", trackId: "challenge" });
  const rt = importSaveCode(exportSaveCode());
  assert.equal(rt.ok, true);
  assert.equal(rt.state.records["neon-snake"].tracks.easy.bestScore, 1200);
  assert.equal(rt.state.records["neon-snake"].tracks.challenge.bestScore, 3600);
  assert.equal(rt.state.records["neon-snake"].bestScore, 3600);

  // Static A11y, teardown & zero-GC audit on neon-snake/index.js
  const uiSrc = fs.readFileSync("src/games/neon-snake/index.js", "utf8");
  assert.ok(uiSrc.includes("dailySeed"), "neon-snake/index.js must destructure and wire dailySeed");
  assert.ok(uiSrc.includes("pb-mode-bar"), "neon-snake/index.js must reuse .pb-mode-bar");
  assert.ok(uiSrc.includes("topSafe = 168"), "neon-snake/index.js must preserve topSafe = 168");
  assert.ok(uiSrc.includes("trackId: engine.mode"), "neon-snake/index.js must persist per-tier trackId");
  assert.ok(uiSrc.includes('canvas.setAttribute("aria-label"'), "neon-snake/index.js must set canvas aria-label");
  assert.ok(uiSrc.includes('overlay.setAttribute("aria-label"'), "neon-snake/index.js must set overlay aria-label");
  assert.ok(!/\bsetInterval\s*\(|\bsetTimeout\s*\(/.test(uiSrc), "neon-snake/index.js must have zero timer leaks");
  assert.ok(!/ctx\.setLineDash\(\s*\[/.test(uiSrc), "neon-snake/index.js must not allocate setLineDash array per frame");

  // Precise onKeyDown body inspection
  const kdStart = uiSrc.indexOf("function onKeyDown(e)");
  const kdEnd = uiSrc.indexOf("function onVisibilityChange()");
  assert.ok(kdStart > 0 && kdEnd > kdStart, "neon-snake/index.js must define onKeyDown(e)");
  const kdBody = uiSrc.slice(kdStart, kdEnd);
  assert.ok(kdBody.includes("e.metaKey || e.ctrlKey || e.altKey"), "neon-snake onKeyDown must ignore modifier shortcuts");
  assert.ok(
    kdBody.includes('el.tagName === "INPUT"') &&
      kdBody.includes('el.tagName === "SELECT"') &&
      kdBody.includes('el.tagName === "BUTTON"') &&
      kdBody.includes("el.isContentEditable"),
    "neon-snake onKeyDown must guard interactive controls before preventDefault()"
  );

  // Modal focus & destroy teardown audit
  assert.ok(uiSrc.includes("resumeBtn.focus({ preventScroll: true })"), "Pause modal must focus resumeBtn");
  assert.ok(uiSrc.includes("playAgainBtn.focus({ preventScroll: true })"), "Result modal must focus playAgainBtn");
  const destroyStart = uiSrc.indexOf("return function destroy()");
  assert.ok(destroyStart > 0, "neon-snake/index.js must return destroy()");
  const destroyBody = uiSrc.slice(destroyStart);
  assert.ok(destroyBody.includes("persistScore()"), "neon-snake destroy() must call persistScore()");
  assert.ok(destroyBody.includes('modeBar.removeEventListener("click", onModeClick)'), "neon-snake destroy() must detach modeBar listener");
});



// ─── Test 21: Phase D — GRID 2048 3-Tier Difficulty, dailySeed Determinism, Zero-GC Switch, Anti-Inflation Rank & A11y ───
const grid2048Mod = await import("../src/games/grid-2048/engine.js");
test("21. Phase D: GRID 2048 3-tier difficulty, dailySeed determinism, zero-GC switch, DRM2- tracks, teardown & A11y", () => {
  const {
    Grid2048Engine,
    GRID_2048_MODES,
    GRID_2048_MODE_ORDER,
    DIR_LEFT,
    DIR_RIGHT,
    DIR_UP,
    DIR_DOWN,
    EVT_WIN,
    EVT_GAME_OVER,
    makeMulberry32,
    normalizeGrid2048Mode,
  } = grid2048Mod;

  assert.deepEqual([...GRID_2048_MODE_ORDER], ["easy", "standard", "challenge"]);
  assert.equal(GRID_2048_MODES.easy.label, "輕鬆");
  assert.equal(GRID_2048_MODES.standard.label, "標準");
  assert.equal(GRID_2048_MODES.challenge.label, "挑戰");
  assert.equal(normalizeGrid2048Mode("__proto__"), "standard");
  assert.equal(normalizeGrid2048Mode(null), "standard");

  // Standard preserves classic baseline; monotonic prob4 & scoreMult
  const { easy, standard, challenge } = GRID_2048_MODES;
  assert.equal(standard.prob4, 0.1);
  assert.equal(standard.targetExp, 11);
  assert.equal(standard.scoreMult, 1.0);
  assert.ok(easy.prob4 < standard.prob4 && standard.prob4 < challenge.prob4);
  assert.ok(easy.scoreMult < standard.scoreMult && standard.scoreMult < challenge.scoreMult);

  // Backward-compatible positional rng constructor + zero-GC TypedArray reuse across mode switches
  const eng = new Grid2048Engine(makeMulberry32(0x20261231));
  const refs = [
    eng.grid,
    eng._nextGrid,
    eng._freeCells,
    eng.animExp,
    eng.cellPopTimer,
    eng.cellSpawnTimer,
  ];
  for (const m of ["easy", "challenge", "standard"]) {
    eng.setMode(m, makeMulberry32(0x20261231));
    assert.equal(eng.mode, m);
    assert.equal(eng.grid, refs[0], "setMode must reuse grid TypedArray (zero GC)");
    assert.equal(eng._nextGrid, refs[1], "setMode must reuse _nextGrid TypedArray (zero GC)");
    assert.equal(eng._freeCells, refs[2], "setMode must reuse _freeCells TypedArray (zero GC)");
    assert.equal(eng.animExp, refs[3], "setMode must reuse animExp TypedArray (zero GC)");
    assert.equal(eng.cellPopTimer, refs[4], "setMode must reuse cellPopTimer TypedArray (zero GC)");
    assert.equal(eng.cellSpawnTimer, refs[5], "setMode must reuse cellSpawnTimer TypedArray (zero GC)");
    assert.equal(eng.score, 0);
    assert.equal(eng.rawScore, 0);
    assert.equal(eng.moves, 0);
    assert.ok(["S", "A", "B", "C"].includes(eng.getRank()));
  }

  // Easy tier spawns 100% 2-tiles (prob4 = 0) & reaches milestone at 1024
  const ez = new Grid2048Engine(makeMulberry32(999), { mode: "easy" });
  for (let i = 0; i < 16; i++) {
    assert.ok(ez.grid[i] === 0 || ez.grid[i] === 1, "easy mode initial tiles must be 2 only");
  }
  ez.loadBoard([512, 512, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 0);
  assert.equal(ez.move(DIR_LEFT), true);
  assert.equal(ez.won, true, "easy mode must reach win milestone at 1024");
  assert.ok((ez.consumeEvents() & EVT_WIN) !== 0);
  assert.equal(ez.move(DIR_RIGHT), false, "moves must pause on milestone until continueEndless()");
  assert.equal(ez.continueEndless(), true);
  ez.finishRun();
  assert.ok((ez.consumeEvents() & EVT_GAME_OVER) !== 0);

  // Anti-inflation getRank(): challenge scoreMult=1.3 must NOT inflate rawScore=1600 to B
  const ch = new Grid2048Engine(makeMulberry32(123), { mode: "challenge" });
  ch.loadBoard([128, 64, 32, 16, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 1600);
  assert.equal(ch.score, Math.round(1600 * 1.3));
  assert.equal(ch.getRank(), "C", "challenge scoreMult must not inflate rank beyond rawScore thresholds");

  // Single-merge rule: [2, 2, 2, 2] -> [4, 4, 0, 0]
  const sm = new Grid2048Engine(makeMulberry32(42));
  sm.loadBoard([2, 2, 2, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 0);
  assert.equal(sm.move(DIR_LEFT), true);
  assert.equal(sm.getTileValue(0), 4);
  assert.equal(sm.getTileValue(1), 4);
  assert.equal(sm.rawScore, 8);

  // dailySeed determinism: identical initial board + 5-move sequence for same seed
  const a = new Grid2048Engine(makeMulberry32(0x20261231), { mode: "standard" });
  const b = new Grid2048Engine(makeMulberry32(0x20261231), { mode: "standard" });
  assert.deepEqual(Array.from(a.grid), Array.from(b.grid), "Identical dailySeed must produce identical opening board");
  const dirs = [DIR_LEFT, DIR_DOWN, DIR_RIGHT, DIR_UP, DIR_LEFT];
  for (const d of dirs) {
    a.move(d);
    b.move(d);
    assert.deepEqual(Array.from(a.grid), Array.from(b.grid), "Identical dailySeed must stay deterministic across moves");
  }

  // Per-tier DRM2- save code roundtrip
  saveState({ version: 2, settings: {}, records: {}, favorites: [] });
  recordGameResult("grid-2048", { score: 3200, maxTile: 512, moves: 90, combo: 3, rank: "A", trackId: "easy" });
  recordGameResult("grid-2048", { score: 9800, maxTile: 1024, moves: 210, combo: 5, rank: "A", trackId: "challenge" });
  const rt = importSaveCode(exportSaveCode());
  assert.equal(rt.ok, true);
  assert.equal(rt.state.records["grid-2048"].tracks.easy.bestScore, 3200);
  assert.equal(rt.state.records["grid-2048"].tracks.challenge.bestScore, 9800);
  assert.equal(rt.state.records["grid-2048"].bestScore, 9800);

  // Static A11y, teardown & zero-GC audit on grid-2048/index.js
  const uiSrc = fs.readFileSync("src/games/grid-2048/index.js", "utf8");
  assert.ok(uiSrc.includes("dailySeed"), "grid-2048/index.js must destructure and wire dailySeed");
  assert.ok(uiSrc.includes("pb-mode-bar"), "grid-2048/index.js must reuse .pb-mode-bar");
  assert.ok(uiSrc.includes("topSafe = 168"), "grid-2048/index.js must preserve topSafe = 168");
  assert.ok(uiSrc.includes("trackId: engine.mode"), "grid-2048/index.js must persist per-tier trackId");
  assert.ok(uiSrc.includes('canvas.setAttribute("aria-label"'), "grid-2048/index.js must set canvas aria-label");
  assert.ok(uiSrc.includes('overlay.setAttribute("aria-label"'), "grid-2048/index.js must set overlay aria-label");
  assert.ok(!/\bsetInterval\s*\(|\bsetTimeout\s*\(/.test(uiSrc), "grid-2048/index.js must have zero timer leaks");

  // Precise onKeyDown body inspection
  const kdStart = uiSrc.indexOf("function onKeyDown(e)");
  const kdEnd = uiSrc.indexOf("function onVisibilityOrBlur()");
  assert.ok(kdStart > 0 && kdEnd > kdStart, "grid-2048/index.js must define onKeyDown(e)");
  const kdBody = uiSrc.slice(kdStart, kdEnd);
  assert.ok(kdBody.includes("e.metaKey || e.ctrlKey || e.altKey"), "grid-2048 onKeyDown must ignore modifier shortcuts");
  assert.ok(
    kdBody.includes('el.tagName === "INPUT"') &&
      kdBody.includes('el.tagName === "SELECT"') &&
      kdBody.includes('el.tagName === "BUTTON"') &&
      kdBody.includes("el.isContentEditable"),
    "grid-2048 onKeyDown must guard interactive controls before preventDefault()"
  );

  // Destroy teardown audit
  const destroyStart = uiSrc.indexOf("return function destroy()");
  assert.ok(destroyStart > 0, "grid-2048/index.js must return destroy()");
  const destroyBody = uiSrc.slice(destroyStart);
  assert.ok(destroyBody.includes("persistScore()"), "grid-2048 destroy() must call persistScore()");
  assert.ok(destroyBody.includes('modeBar.removeEventListener("click", onModeClick)'), "grid-2048 destroy() must detach modeBar listener");
  assert.ok(destroyBody.includes("cachedBgGrad = null"), "grid-2048 destroy() must clear cachedBgGrad");
});


// ─── Test 22: Phase D — NEON SLICE dailySeed Determinism, Zero-GC Switch, Anti-Inflation Rank, DRM2- Tracks & A11y ───
const neonSliceMod = await import("../src/games/neon-slice/engine.js");
test("22. Phase D: NEON SLICE dailySeed determinism, zero-GC switch, anti-inflation rank, DRM2- tracks & A11y", () => {
  const {
    NeonSliceEngine,
    DIFF_RELAXED,
    DIFF_STANDARD,
    DIFF_CHALLENGE,
    NEON_SLICE_MODES,
    NEON_SLICE_MODE_ORDER,
    SAFE_TOP,
    PLAY_TOP,
    KIND_ORB,
    getDifficultyKey,
    normalizeNeonSliceMode,
    computeNeonSliceRank,
  } = neonSliceMod;

  assert.deepEqual([...NEON_SLICE_MODE_ORDER], ["easy", "standard", "challenge"]);
  assert.equal(NEON_SLICE_MODES.easy.label, "輕鬆");
  assert.equal(NEON_SLICE_MODES.standard.label, "標準");
  assert.equal(NEON_SLICE_MODES.challenge.label, "挑戰");
  assert.equal(getDifficultyKey(DIFF_RELAXED), "easy");
  assert.equal(getDifficultyKey(DIFF_STANDARD), "standard");
  assert.equal(getDifficultyKey(DIFF_CHALLENGE), "challenge");
  assert.equal(normalizeNeonSliceMode("__proto__"), "standard");
  assert.equal(normalizeNeonSliceMode(null), "standard");
  assert.ok(PLAY_TOP > SAFE_TOP && SAFE_TOP >= 166, "PLAY_TOP must stay strictly below SAFE_TOP = 166");

  // Zero-GC TypedArray reuse across difficulty switches
  const eng = new NeonSliceEngine(0, DIFF_STANDARD);
  const refs = [
    eng.orbActive,
    eng.orbX,
    eng.orbY,
    eng.halfActive,
    eng.partX,
    eng.bladeX,
    eng.popActive,
    eng.eventTypes,
  ];
  for (const d of [DIFF_RELAXED, DIFF_CHALLENGE, DIFF_STANDARD]) {
    eng.setDifficulty(d, 0x20261231);
    assert.equal(eng.difficulty, d);
    assert.equal(eng.orbActive, refs[0], "setDifficulty must reuse orbActive TypedArray (zero GC)");
    assert.equal(eng.orbX, refs[1], "setDifficulty must reuse orbX TypedArray (zero GC)");
    assert.equal(eng.orbY, refs[2], "setDifficulty must reuse orbY TypedArray (zero GC)");
    assert.equal(eng.halfActive, refs[3], "setDifficulty must reuse halfActive TypedArray (zero GC)");
    assert.equal(eng.partX, refs[4], "setDifficulty must reuse partX TypedArray (zero GC)");
    assert.equal(eng.bladeX, refs[5], "setDifficulty must reuse bladeX TypedArray (zero GC)");
    assert.equal(eng.popActive, refs[6], "setDifficulty must reuse popActive TypedArray (zero GC)");
    assert.equal(eng.eventTypes, refs[7], "setDifficulty must reuse eventTypes TypedArray (zero GC)");
  }

  // dailySeed determinism: identical seed -> identical opening waves & orb trajectories
  const a = new NeonSliceEngine(0, DIFF_STANDARD);
  const b = new NeonSliceEngine(0, DIFF_STANDARD);
  a.reset(DIFF_STANDARD, 0x20261231);
  b.reset(DIFF_STANDARD, 0x20261231);
  for (let i = 0; i < 90; i++) {
    a.step(1 / 60, false);
    b.step(1 / 60, false);
  }
  assert.deepEqual(Array.from(a.orbActive), Array.from(b.orbActive), "Identical dailySeed must spawn identical orb slots");
  assert.deepEqual(Array.from(a.orbX), Array.from(b.orbX), "Identical dailySeed must keep orbX deterministic");
  assert.deepEqual(Array.from(a.orbVy), Array.from(b.orbVy), "Identical dailySeed must keep orbVy deterministic");

  // Pure reset() preserves setSeed() contract; distinct seeds produce distinct trajectories
  const c = new NeonSliceEngine(0, DIFF_STANDARD);
  c.reset(DIFF_STANDARD, 0x13572468);
  for (let i = 0; i < 90; i++) c.step(1 / 60, false);
  const differs =
    Array.from(a.orbX).some((v, i) => v !== c.orbX[i]) ||
    Array.from(a.orbVy).some((v, i) => v !== c.orbVy[i]);
  assert.equal(differs, true, "Distinct seeds must produce distinct opening wave trajectories");

  // Anti-inflation getRank(): challenge scoreMult=2 must NOT inflate rawScore into higher rank
  const ch = new NeonSliceEngine(0, DIFF_CHALLENGE);
  for (let k = 0; k < 10; k++) {
    const idx = ch.spawnOrb(KIND_ORB, { x: 180, y: 360, vx: 0, vy: 0 });
    assert.ok(idx >= 0);
    ch.sliceSegment(100, 360, 260, 360, false);
    ch.step(0.2, false);
  }
  assert.equal(ch.rawScore, 10);
  assert.equal(ch.score, 20, "Challenge score must reflect scoreMult = 2");
  assert.equal(ch.getRank(), "C", "Challenge scoreMult=2 must not inflate rawScore=10 to B");
  assert.equal(computeNeonSliceRank(80), "S");
  assert.equal(computeNeonSliceRank(45), "A");
  assert.equal(computeNeonSliceRank(20), "B");

  // Per-tier DRM2- save code roundtrip
  saveState({ version: 2, settings: {}, records: {}, favorites: [] });
  recordGameResult("neon-slice", { score: 25, combo: 3, rank: "B", trackId: "easy" });
  recordGameResult("neon-slice", { score: 90, combo: 6, rank: "A", trackId: "challenge" });
  const rt = importSaveCode(exportSaveCode());
  assert.equal(rt.ok, true);
  assert.equal(rt.state.records["neon-slice"].tracks.easy.bestScore, 25);
  assert.equal(rt.state.records["neon-slice"].tracks.challenge.bestScore, 90);
  assert.equal(rt.state.records["neon-slice"].bestScore, 90);

  // Static A11y, dailySeed, trackId, Test 58 & teardown audit on neon-slice/index.js
  const uiSrc = fs.readFileSync("src/games/neon-slice/index.js", "utf8");
  assert.ok(uiSrc.includes("dailySeed"), "neon-slice/index.js must destructure and wire dailySeed");
  assert.ok(uiSrc.includes("trackId"), "neon-slice/index.js must persist per-tier trackId");
  assert.ok(uiSrc.includes("resultSaved"), "neon-slice/index.js must guard single-save with resultSaved");
  assert.ok(uiSrc.includes('canvas.setAttribute("aria-label"'), "neon-slice/index.js must set canvas aria-label");
  assert.ok(uiSrc.includes('overlay.setAttribute("aria-label"'), "neon-slice/index.js must set overlay aria-label");
  assert.ok(uiSrc.includes("RESUME_GUARD_MS = 180"), "neon-slice/index.js must preserve 180ms resume guard");
  assert.ok(uiSrc.includes("visibilitychange") && uiSrc.includes('"blur"'), "neon-slice/index.js must keep Test 58 auto-pause");
  assert.ok(!uiSrc.includes("playNewBestFanfare"), "neon-slice/index.js must not duplicate hub playNewBestFanfare");
  assert.ok(!/\bsetInterval\s*\(|\bsetTimeout\s*\(/.test(uiSrc), "neon-slice/index.js must have zero timer leaks");

  // Precise handleKeyDown body inspection
  const kdStart = uiSrc.indexOf("function handleKeyDown(e)");
  const kdEnd = uiSrc.indexOf("function onWindowBlur()");
  assert.ok(kdStart > 0 && kdEnd > kdStart, "neon-slice/index.js must define handleKeyDown(e)");
  const kdBody = uiSrc.slice(kdStart, kdEnd);
  assert.ok(kdBody.includes("e.metaKey || e.ctrlKey || e.altKey"), "handleKeyDown must ignore modifier shortcuts");
  assert.ok(kdBody.includes("isInteractiveControl"), "handleKeyDown must guard interactive controls");
  assert.ok(uiSrc.includes("preventScroll: true"), "Modals must focus primary button with { preventScroll: true }");

  // Save-on-restart, diff-switch & destroy teardown audit
  const restartStart = uiSrc.indexOf("function restartGame()");
  const restartEnd = uiSrc.indexOf("function cycleDifficulty()");
  assert.ok(uiSrc.slice(restartStart, restartEnd).includes("saveFinalScore()"), "restartGame() must persist pending score");
  const diffStart = uiSrc.indexOf("function cycleDifficulty()");
  const diffEnd = uiSrc.indexOf("function flushEvents()");
  assert.ok(uiSrc.slice(diffStart, diffEnd).includes("saveFinalScore()"), "cycleDifficulty() must persist pending score");
  const destroyStart = uiSrc.indexOf("return function destroy()");
  assert.ok(destroyStart > 0, "neon-slice/index.js must return destroy()");
  const destroyBody = uiSrc.slice(destroyStart);
  assert.ok(destroyBody.includes("saveFinalScore()"), "destroy() must persist pending score");
  assert.ok(destroyBody.includes("bgGrad = null"), "destroy() must clear cached bgGrad");
});


// ─── Test 23: Phase D — ORBIT MERGE 3-Tier Difficulty, dailySeed Determinism, Zero-GC Switch, Anti-Inflation Rank, Evolution Strip & A11y ───
const orbitMergeMod = await import("../src/games/orbit-merge/engine.js");
const orbitPlanetsMod = await import("../src/games/orbit-merge/planets.js");
test("23. Phase D: ORBIT MERGE 3-tier difficulty, dailySeed determinism, zero-GC switch, anti-inflation rank & A11y", () => {
  const {
    OrbitMergeEngine,
    ORBIT_MERGE_MODES,
    ORBIT_MERGE_MODE_ORDER,
    normalizeOrbitMergeMode,
    makeMulberry32,
    computeOrbitMergeRank,
    EVT_SUPERNOVA,
    EVT_GAME_OVER,
  } = orbitMergeMod;
  const {
    WORLD_W,
    WORLD_H,
    DROP_Y,
    DANGER_Y,
    DANGER_LIMIT_SEC,
    MAX_DROPPABLE_TIER,
    MAX_TIER,
    PLANETS,
    SUPERNOVA_BONUS,
  } = orbitPlanetsMod;

  assert.equal(WORLD_W, 400);
  assert.equal(WORLD_H, 600);
  assert.ok(DANGER_Y > DROP_Y && MAX_DROPPABLE_TIER < MAX_TIER && PLANETS.length === 10);
  assert.deepEqual([...ORBIT_MERGE_MODE_ORDER], ["easy", "standard", "challenge"]);
  assert.equal(ORBIT_MERGE_MODES.easy.label, "輕鬆");
  assert.equal(ORBIT_MERGE_MODES.standard.label, "標準");
  assert.equal(ORBIT_MERGE_MODES.challenge.label, "挑戰");
  assert.equal(ORBIT_MERGE_MODES.standard.dangerLimitSec, DANGER_LIMIT_SEC);
  assert.equal(normalizeOrbitMergeMode("__proto__"), "standard");
  assert.equal(normalizeOrbitMergeMode(null), "standard");

  // Backward-compatible constructor forms + Zero-GC TypedArray reuse across mode switches
  const engObj = new OrbitMergeEngine({ rng: () => 0.25, mode: "easy" });
  assert.equal(engObj.mode, "easy");
  const eng = new OrbitMergeEngine(makeMulberry32(0x20261231), { mode: "standard" });
  const refs = [eng.active, eng.tier, eng.settled, eng.merging, eng.x, eng.y, eng.vx, eng.vy, eng._pairA, eng.evtType];
  for (const m of ["easy", "challenge", "standard"]) {
    eng.setMode(m, makeMulberry32(0x20261231));
    assert.equal(eng.mode, m);
    assert.equal(eng.active, refs[0], "setMode must reuse active TypedArray (zero GC)");
    assert.equal(eng.tier, refs[1], "setMode must reuse tier TypedArray (zero GC)");
    assert.equal(eng.settled, refs[2], "setMode must reuse settled TypedArray (zero GC)");
    assert.equal(eng.merging, refs[3], "setMode must reuse merging TypedArray (zero GC)");
    assert.equal(eng.x, refs[4], "setMode must reuse x TypedArray (zero GC)");
    assert.equal(eng.y, refs[5], "setMode must reuse y TypedArray (zero GC)");
    assert.equal(eng.vx, refs[6], "setMode must reuse vx TypedArray (zero GC)");
    assert.equal(eng.vy, refs[7], "setMode must reuse vy TypedArray (zero GC)");
    assert.equal(eng._pairA, refs[8], "setMode must reuse _pairA TypedArray (zero GC)");
    assert.equal(eng.evtType, refs[9], "setMode must reuse evtType TypedArray (zero GC)");
  }

  // dailySeed determinism: identical seed -> identical drop sequence & physics state
  const a = new OrbitMergeEngine(makeMulberry32(0x20261231), { mode: "standard" });
  const b = new OrbitMergeEngine(makeMulberry32(0x20261231), { mode: "standard" });
  const seqA = [];
  const seqB = [];
  for (let d = 0; d < 8; d++) {
    a.drop(120 + d * 22);
    b.drop(120 + d * 22);
    seqA.push(a.nextTier);
    seqB.push(b.nextTier);
    for (let s = 0; s < 30; s++) {
      a.step(1 / 60);
      b.step(1 / 60);
    }
  }
  assert.deepEqual(seqA, seqB, "Identical dailySeed must produce identical planet drop queue");
  assert.equal(a.score, b.score, "Identical dailySeed must keep score deterministic");

  const c = new OrbitMergeEngine(makeMulberry32(0x98765432), { mode: "standard" });
  const seqC = [];
  for (let d = 0; d < 8; d++) {
    c.drop(120 + d * 22);
    seqC.push(c.nextTier);
    for (let s = 0; s < 30; s++) c.step(1 / 60);
  }
  assert.ok(seqA.some((v, i) => v !== seqC[i]), "Distinct seeds must produce distinct drop sequences");

  // Anti-inflation rawScore ranking + supernova + pause invariant
  const ch = new OrbitMergeEngine(makeMulberry32(7), { mode: "challenge" });
  ch.spawnBody(MAX_TIER, 200, 400, 0, 0, 1);
  ch.spawnBody(MAX_TIER, 205, 400, 0, 0, 1);
  ch.step(1 / 60);
  assert.equal(ch.rawScore, SUPERNOVA_BONUS);
  assert.equal(ch.score, Math.round(SUPERNOVA_BONUS * ORBIT_MERGE_MODES.challenge.scoreMult));
  assert.equal(ch.bodyCount, 0, "Supernova must annihilate max-tier pair");
  assert.ok(Array.from(ch.evtType.slice(0, ch.evtCount)).includes(EVT_SUPERNOVA));
  assert.equal(computeOrbitMergeRank(480, 3), "C", "Anti-inflation rank must evaluate rawScore");
  assert.equal(computeOrbitMergeRank(500, 3), "B");
  assert.equal(computeOrbitMergeRank(3000, 3), "S");

  // Pause invariant & danger-line game over
  const pEng = new OrbitMergeEngine(makeMulberry32(11), { mode: "challenge" });
  pEng.paused = true;
  pEng.spawnBody(2, 200, DANGER_Y - 10, 0, 0, 1);
  for (let i = 0; i < 120; i++) pEng.step(1 / 60);
  assert.equal(pEng.gameOver, false, "Paused engine must not trigger danger-line gameOver");
  pEng.paused = false;
  for (let i = 0; i < 160; i++) {
    pEng.y[0] = DANGER_Y - 10;
    pEng.vy[0] = 0;
    pEng.step(1 / 60);
  }
  assert.equal(pEng.gameOver, true, "Unpaused danger-line violation must trigger gameOver");
  assert.ok(Array.from(pEng.evtType.slice(0, pEng.evtCount)).includes(EVT_GAME_OVER));
  assert.equal(pEng.getSummary().trackId, "challenge");

  // Per-tier DRM2- save code roundtrip
  saveState({ version: 2, settings: {}, records: {}, favorites: [] });
  recordGameResult("orbit-merge", { score: 1200, combo: 4, rank: "B", accuracy: 60, trackId: "easy" });
  recordGameResult("orbit-merge", { score: 3400, combo: 7, rank: "S", accuracy: 90, trackId: "challenge" });
  const rt = importSaveCode(exportSaveCode());
  assert.equal(rt.ok, true);
  assert.equal(rt.state.records["orbit-merge"].tracks.easy.bestScore, 1200);
  assert.equal(rt.state.records["orbit-merge"].tracks.challenge.bestScore, 3400);
  assert.equal(rt.state.records["orbit-merge"].bestScore, 3400);

  // Static A11y, dailySeed, trackId, evolution strip bugfix, auto-pause & teardown audit
  const uiSrc = fs.readFileSync("src/games/orbit-merge/index.js", "utf8");
  assert.ok(uiSrc.includes("dailySeed"), "orbit-merge/index.js must destructure and wire dailySeed");
  assert.ok(uiSrc.includes("pb-mode-bar"), "orbit-merge/index.js must reuse .pb-mode-bar");
  assert.ok(uiSrc.includes("engine.maxTierReached"), "orbit-merge/index.js must use engine.maxTierReached for evolution strip");
  assert.ok(!uiSrc.includes("engine.maxTier;") && !uiSrc.includes("engine.maxTier "), "orbit-merge/index.js must not reference undefined engine.maxTier");
  assert.ok(uiSrc.includes('canvas.setAttribute("aria-label"'), "orbit-merge/index.js must set canvas aria-label");
  assert.ok(uiSrc.includes('overlay.setAttribute("aria-label"'), "orbit-merge/index.js must set overlay aria-label");
  assert.ok(uiSrc.includes("preventScroll: true"), "orbit-merge/index.js must focus modal primary button with preventScroll");
  assert.ok(uiSrc.includes("visibilitychange") && uiSrc.includes('"blur"'), "orbit-merge/index.js must auto-pause on visibilitychange and blur");
  assert.ok(!uiSrc.includes("playNewBestFanfare"), "orbit-merge/index.js must not duplicate hub playNewBestFanfare");
  assert.ok(!/\bsetInterval\s*\(|\bsetTimeout\s*\(/.test(uiSrc), "orbit-merge/index.js must have zero timer leaks");

  const kdStart = uiSrc.indexOf("function onKeyDown(e)");
  const kdEnd = uiSrc.indexOf('canvas.addEventListener("pointerdown"');
  assert.ok(kdStart > 0 && kdEnd > kdStart);
  const kdBody = uiSrc.slice(kdStart, kdEnd);
  assert.ok(kdBody.includes("e.metaKey || e.ctrlKey || e.altKey"), "orbit-merge onKeyDown must ignore modifier shortcuts");
  assert.ok(kdBody.includes("isInteractiveControl"), "orbit-merge onKeyDown must guard interactive controls");

  const destroyStart = uiSrc.indexOf("return function destroy()");
  assert.ok(destroyStart > 0);
  const destroyBody = uiSrc.slice(destroyStart);
  assert.ok(destroyBody.includes("persistScore("), "orbit-merge destroy() must persist pending score");
  assert.ok(destroyBody.includes('modeBar.removeEventListener("click", onModeClick)'), "orbit-merge destroy() must detach modeBar listener");
  assert.ok(destroyBody.includes('document.removeEventListener("visibilitychange", onVisibilityChange)'), "orbit-merge destroy() must detach visibilitychange");
  assert.ok(destroyBody.includes("bgGrad = null"), "orbit-merge destroy() must clear bgGrad");
});


// 24. NEON BASTION dailySeed determinism, 3-tier zero-GC pools, anti-inflation rawScore, DRM2- trackId & A11y/teardown contract (v2.90.0)
const bastionMod = await import("../src/games/neon-bastion/engine.js");
test("24. NEON BASTION dailySeed, 3-tier zero-GC, anti-inflation rawScore, DRM2- trackId & A11y contract", () => {
  const {
    WORLD_W,
    WORLD_H,
    SAFE_TOP_Y,
    DOME_Y,
    BASTION_MODE_ORDER,
    BASTION_MODES,
    normalizeBastionMode,
    computeBastionRank,
    EVT_GAME_OVER,
    NeonBastionEngine,
  } = bastionMod;

  assert.equal(WORLD_W, 360);
  assert.equal(WORLD_H, 640);
  assert.ok(SAFE_TOP_Y >= 166);
  assert.deepEqual([...BASTION_MODE_ORDER], ["relaxed", "standard", "challenge"]);
  assert.equal(BASTION_MODES.relaxed.domes, 5);
  assert.equal(BASTION_MODES.standard.domes, 4);
  assert.equal(BASTION_MODES.challenge.domes, 3);
  assert.equal(normalizeBastionMode("__proto__"), "standard");
  assert.equal(normalizeBastionMode(null), "standard");

  // Zero-GC TypedArray SoA pool reuse across mode switches
  const eng = new NeonBastionEngine("standard", 0x20261231);
  const refs = [
    eng.enemyActive, eng.enemyKind, eng.enemyX, eng.enemyY,
    eng.intActive, eng.intX, eng.intY,
    eng.blastActive, eng.blastR, eng.domeAlive, eng.evtType,
  ];
  for (const m of ["relaxed", "challenge", "standard"]) {
    eng.reset(m, 0x20261231);
    assert.equal(eng.modeId, m);
    assert.equal(eng.getAliveDomeCount(), BASTION_MODES[m].domes);
    assert.equal(eng.enemyActive, refs[0], "reset must reuse enemyActive TypedArray (zero GC)");
    assert.equal(eng.enemyKind, refs[1], "reset must reuse enemyKind TypedArray (zero GC)");
    assert.equal(eng.enemyX, refs[2], "reset must reuse enemyX TypedArray (zero GC)");
    assert.equal(eng.enemyY, refs[3], "reset must reuse enemyY TypedArray (zero GC)");
    assert.equal(eng.intActive, refs[4], "reset must reuse intActive TypedArray (zero GC)");
    assert.equal(eng.intX, refs[5], "reset must reuse intX TypedArray (zero GC)");
    assert.equal(eng.intY, refs[6], "reset must reuse intY TypedArray (zero GC)");
    assert.equal(eng.blastActive, refs[7], "reset must reuse blastActive TypedArray (zero GC)");
    assert.equal(eng.blastR, refs[8], "reset must reuse blastR TypedArray (zero GC)");
    assert.equal(eng.domeAlive, refs[9], "reset must reuse domeAlive TypedArray (zero GC)");
    assert.equal(eng.evtType, refs[10], "reset must reuse evtType TypedArray (zero GC)");
  }

  // dailySeed determinism: identical seed -> identical enemy spawns & kinematics
  const a = new NeonBastionEngine("standard", 0x20261231);
  const b = new NeonBastionEngine("standard", 0x20261231);
  const c = new NeonBastionEngine("standard", 0x98765432);
  a.start(); b.start(); c.start();
  for (let i = 0; i < 180; i++) {
    a.step(1 / 60);
    b.step(1 / 60);
    c.step(1 / 60);
  }
  assert.deepEqual(Array.from(a.enemyActive), Array.from(b.enemyActive), "Same seed must match enemyActive");
  assert.deepEqual(Array.from(a.enemyX), Array.from(b.enemyX), "Same seed must match enemyX");
  assert.deepEqual(Array.from(a.enemyY), Array.from(b.enemyY), "Same seed must match enemyY");
  assert.deepEqual(Array.from(a.enemyKind), Array.from(b.enemyKind), "Same seed must match enemyKind");
  assert.ok(
    Array.from(a.enemyX).some((v, i) => Math.abs(v - c.enemyX[i]) > 1e-3),
    "Distinct seeds must produce distinct enemy trajectories"
  );

  // Pause invariant & dome-zero gameover
  assert.equal(a.pause(), true);
  assert.equal(a.pause(), false);
  const snapX = Array.from(a.enemyX);
  const snapE = a.energy;
  for (let i = 0; i < 60; i++) a.step(1 / 60);
  assert.deepEqual(Array.from(a.enemyX), snapX, "Paused engine must freeze enemy positions");
  assert.equal(a.energy, snapE, "Paused engine must freeze energy");
  assert.equal(a.resume(), true);

  // Anti-inflation rawScore ranking & gameover event
  const ch = new NeonBastionEngine("challenge", 26502);
  ch.start();
  ch.waveRemainingToSpawn = 0;
  ch.enemyActive.fill(0);
  // Spawn 1 enemy right on blast point to test rawScore vs scoreMult (1.6x)
  ch._spawnEnemy(180, 320, 0);
  ch.enemyVx[0] = 0; ch.enemyVy[0] = 0;
  ch._spawnBlast(180, 320, 0);
  ch.step(1 / 60);
  assert.equal(ch.rawScore, 25);
  assert.equal(ch.score, Math.round(25 * BASTION_MODES.challenge.scoreMult));
  assert.equal(computeBastionRank(799), "C", "Anti-inflation rank must evaluate rawScore");
  assert.equal(computeBastionRank(800), "B");
  assert.equal(computeBastionRank(2000), "A");
  assert.equal(computeBastionRank(4000), "S");
  assert.equal(ch.getSummary().trackId, "challenge");

  // Force all 3 domes hit -> gameover
  ch.blastActive.fill(0);
  ch.enemyActive.fill(0);
  ch.consumeEvents();
  for (let d = 0; d < ch.domeCount; d++) {
    ch.enemyActive[d] = 1;
    ch.enemyX[d] = ch.domeX[d];
    ch.enemyY[d] = DOME_Y - 1;
    ch.enemyVx[d] = 0;
    ch.enemyVy[d] = 120;
  }
  ch.step(1 / 30);
  assert.equal(ch.state, "gameover");
  assert.ok(Array.from(ch.evtType.slice(0, ch.evtCount)).includes(EVT_GAME_OVER));

  // Per-tier DRM2- save code roundtrip
  saveState({ version: 2, settings: {}, records: {}, favorites: [] });
  recordGameResult("neon-bastion", { score: 950, combo: 3, rank: "B", trackId: "relaxed" });
  recordGameResult("neon-bastion", { score: 4800, combo: 6, rank: "S", trackId: "challenge" });
  const rt = importSaveCode(exportSaveCode());
  assert.equal(rt.ok, true);
  assert.equal(rt.state.records["neon-bastion"].tracks.relaxed.bestScore, 950);
  assert.equal(rt.state.records["neon-bastion"].tracks.challenge.bestScore, 4800);
  assert.equal(rt.state.records["neon-bastion"].bestScore, 4800);

  // Static A11y, dailySeed, trackId, zero-GC dash, no duplicate fanfare & teardown audit
  const uiSrc = fs.readFileSync("src/games/neon-bastion/index.js", "utf8");
  assert.ok(uiSrc.includes("dailySeed"), "neon-bastion/index.js must destructure and wire dailySeed");
  assert.ok(uiSrc.includes("trackId: summary.trackId"), "neon-bastion/index.js must persist per-tier trackId");
  assert.ok(uiSrc.includes("const ENEMY_DASH = [5, 4]"), "neon-bastion/index.js must hoist ENEMY_DASH for zero-GC render");
  assert.ok(!uiSrc.includes("setLineDash([5, 4])"), "neon-bastion/index.js must not allocate dash array per frame");
  assert.ok(uiSrc.includes('canvas.setAttribute("aria-label"'), "neon-bastion/index.js must set canvas aria-label");
  assert.ok(uiSrc.includes('overlay.setAttribute("aria-label"'), "neon-bastion/index.js must set overlay aria-label");
  assert.ok(uiSrc.includes('aria-pressed'), "neon-bastion/index.js must maintain aria-pressed on mode buttons");
  assert.ok(uiSrc.includes("preventScroll: true"), "neon-bastion/index.js must focus modal primary button with preventScroll");
  assert.ok(uiSrc.includes("visibilitychange") && uiSrc.includes('"blur"'), "neon-bastion/index.js must auto-pause on visibilitychange and blur");
  assert.ok(!uiSrc.includes("playNewBestFanfare"), "neon-bastion/index.js must not duplicate hub playNewBestFanfare");
  assert.ok(!/\bsetInterval\s*\(|\bsetTimeout\s*\(/.test(uiSrc), "neon-bastion/index.js must have zero timer leaks");

  const kdStart = uiSrc.indexOf("function onKeyDown(e)");
  const kdEnd = uiSrc.indexOf("function onKeyUp(e)");
  assert.ok(kdStart > 0 && kdEnd > kdStart);
  const kdBody = uiSrc.slice(kdStart, kdEnd);
  assert.ok(kdBody.includes("e.metaKey || e.ctrlKey || e.altKey"), "neon-bastion onKeyDown must ignore modifier shortcuts");
  assert.ok(kdBody.includes("isInteractiveControl"), "neon-bastion onKeyDown must guard interactive controls");

  const destroyStart = uiSrc.indexOf("destroy() {");
  assert.ok(destroyStart > 0);
  const destroyBody = uiSrc.slice(destroyStart);
  assert.ok(destroyBody.includes("persistScore("), "neon-bastion destroy() must persist pending score");
  assert.ok(destroyBody.includes("bgGrad = null") && destroyBody.includes("bgGradComfort = null"), "neon-bastion destroy() must clear bgGrad & bgGradComfort");
  assert.ok(destroyBody.includes('backBtn.removeEventListener("click", onBackClick)'), "neon-bastion destroy() must detach backBtn");
  assert.ok(destroyBody.includes('document.removeEventListener("visibilitychange", onVisibilityChange)'), "neon-bastion destroy() must detach visibilitychange");
});



// 25. PULSE RING dailySeed determinism (5/5 quadrant coverage), A11y focus guards, lifecycle & comfortMode contract (v2.91.0)
test("25. PULSE RING dailySeed (5/5 quadrants), A11y focus guards, lifecycle & comfortMode contract", () => {
  const {
    PulseRingEngine,
    STATUS_READY,
    NODE_PENDING,
  } = pulseRingMod;

  // 1) dailySeed determinism: identical seed -> identical chart across all 3 modes
  for (const mode of ["easy", "standard", "challenge"]) {
    const a = new PulseRingEngine({ mode, seed: 0x20270101 });
    const b = new PulseRingEngine({ mode, seed: 0x20270101 });
    assert.equal(a.nodeCount, b.nodeCount, `${mode} same seed must match nodeCount`);
    assert.deepEqual(Array.from(a.nodeBeat.slice(0, a.nodeCount)), Array.from(b.nodeBeat.slice(0, b.nodeCount)));
    assert.deepEqual(Array.from(a.nodeTime.slice(0, a.nodeCount)), Array.from(b.nodeTime.slice(0, b.nodeCount)));
    assert.deepEqual(Array.from(a.nodeAngle.slice(0, a.nodeCount)), Array.from(b.nodeAngle.slice(0, b.nodeCount)));
    assert.deepEqual(Array.from(a.nodeKind.slice(0, a.nodeCount)), Array.from(b.nodeKind.slice(0, b.nodeCount)));
  }

  // 2) Distinct seeds produce distinct syncopation charts on standard & challenge
  for (const mode of ["standard", "challenge"]) {
    const a = new PulseRingEngine({ mode, seed: 0x20270101 });
    const c = new PulseRingEngine({ mode, seed: 0x98765432 });
    const differs =
      a.nodeCount !== c.nodeCount ||
      Array.from(a.nodeTime.slice(0, a.nodeCount)).some((t, i) => Math.abs(t - c.nodeTime[i]) > 1e-4) ||
      Array.from(a.nodeKind.slice(0, a.nodeCount)).some((k, i) => k !== c.nodeKind[i]);
    assert.equal(differs, true, `${mode} distinct seeds must produce distinct syncopation charts`);
  }

  // 3) STATUS_READY non-advancing step invariant & anti-inflation rank
  const readyEng = new PulseRingEngine({ mode: "challenge", seed: 0x20270101 });
  assert.equal(readyEng.status, STATUS_READY);
  for (let i = 0; i < 30; i++) readyEng.step(1 / 60, 0);
  assert.equal(readyEng.elapsedSec, 0, "STATUS_READY step() must not advance elapsedSec");
  assert.equal(readyEng.nodeState[0], NODE_PENDING, "STATUS_READY step() must keep nodes pending");
  assert.ok(["S", "A", "B", "C"].includes(readyEng.getRank()));

  // 4) Static A11y, dailySeed, lifecycle, no duplicate fanfare/lead, comfortMode & teardown audit on pulse-ring/index.js
  const uiSrc = fs.readFileSync("src/games/pulse-ring/index.js", "utf8");
  assert.ok(uiSrc.includes("dailySeed"), "pulse-ring/index.js must destructure and wire dailySeed");
  assert.ok(uiSrc.includes("resolveRunSeed()"), "pulse-ring/index.js must resolve daily/normal run seed");
  assert.ok(uiSrc.includes('canvas.setAttribute("aria-label"'), "pulse-ring/index.js must set canvas aria-label");
  assert.ok(uiSrc.includes('overlay.setAttribute("aria-label"'), "pulse-ring/index.js must set overlay aria-label");
  assert.ok(uiSrc.includes("RESUME_GUARD_MS = 180"), "pulse-ring/index.js must guard resume taps with RESUME_GUARD_MS");
  assert.ok(uiSrc.includes("visibilitychange") && uiSrc.includes('"blur"'), "pulse-ring/index.js must auto-pause on visibilitychange and blur");
  assert.ok(uiSrc.includes("preventScroll: true"), "pulse-ring modals must focus primary button with { preventScroll: true }");
  assert.ok(!uiSrc.includes("playNewBestFanfare"), "pulse-ring/index.js must not duplicate hub playNewBestFanfare");
  assert.ok(!uiSrc.includes("audio?.playLead?.("), "pulse-ring/index.js must not double-fire playLead alongside playHitFeedback");
  assert.ok(!/ctx\.setLineDash\(\s*\[/.test(uiSrc), "pulse-ring/index.js must not allocate setLineDash array per frame");
  assert.ok(!/\bsetInterval\s*\(|\bsetTimeout\s*\(/.test(uiSrc), "pulse-ring/index.js must have zero timer leaks");
  assert.ok(uiSrc.includes("hitFlashAlpha * (comfort ?"), "pulse-ring/index.js must attenuate hit flash in comfortMode");

  const kdStart = uiSrc.indexOf("function onKeyDown(e)");
  const kdEnd = uiSrc.indexOf("function onHudClick(e)");
  assert.ok(kdStart > 0 && kdEnd > kdStart, "pulse-ring/index.js must define onKeyDown(e)");
  const kdBody = uiSrc.slice(kdStart, kdEnd);
  assert.ok(kdBody.includes("e.metaKey || e.ctrlKey || e.altKey"), "pulse-ring onKeyDown must ignore modifier shortcuts");
  assert.ok(kdBody.includes("isInteractiveControl"), "pulse-ring onKeyDown must guard interactive controls");

  const restartStart = uiSrc.indexOf("function restartGame(");
  const restartEnd = uiSrc.indexOf("function resumeGame()");
  assert.ok(restartStart > 0 && restartEnd > restartStart);
  const restartBody = uiSrc.slice(restartStart, restartEnd);
  const pIdx = restartBody.indexOf("persistScore()");
  const rIdx = restartBody.indexOf("scorePersisted = false");
  assert.ok(pIdx >= 0 && rIdx > pIdx, "restartGame() must persistScore() before resetting scorePersisted");

  const destroyStart = uiSrc.indexOf("return function destroy()");
  assert.ok(destroyStart > 0);
  const destroyBody = uiSrc.slice(destroyStart);
  assert.ok(destroyBody.includes("persistScore()"), "pulse-ring destroy() must persist pending score");
  assert.ok(destroyBody.includes("bgGrad = null") && destroyBody.includes("bgGradH = -1") && destroyBody.includes("bgGradComfort = null"), "pulse-ring destroy() must clear gradient cache");
  assert.ok(destroyBody.includes('window.removeEventListener("blur", onWindowBlur)'), "pulse-ring destroy() must detach blur listener");
  assert.ok(destroyBody.includes('document.removeEventListener("visibilitychange", onVisibilityChange)'), "pulse-ring destroy() must detach visibilitychange");
  assert.ok(destroyBody.includes('modeBar.removeEventListener("click", onModeClick)'), "pulse-ring destroy() must detach modeBar listener");
});


// 26. PRISM SUDOKU dailySeed determinism, 100% unique solution, per-tier DRM2- trackId, zero-GC dash, Test 59 zero-pressure & A11y contract (v2.92.0)
const prismSudokuMod = await import("../src/games/prism-sudoku/engine.js");
test("26. PRISM SUDOKU dailySeed, unique solution, per-tier DRM2- trackId, zero-GC dash & A11y contract", () => {
  const {
    WORLD_W,
    WORLD_H,
    SAFE_TOP_Y,
    SUDOKU_MODES,
    countSolutions,
    PrismSudokuEngine,
  } = prismSudokuMod;

  assert.equal(WORLD_W, 360);
  assert.equal(WORLD_H, 640);
  assert.ok(SAFE_TOP_Y >= 166);
  assert.deepEqual(Object.keys(SUDOKU_MODES), ["relaxed", "standard", "challenge"]);

  // 1) dailySeed determinism + 100% unique solution across all 3 modes
  for (const mode of ["relaxed", "standard", "challenge"]) {
    const a = new PrismSudokuEngine(mode, 0x20270101);
    const b = new PrismSudokuEngine(mode, 0x20270101);
    const total = a.size * a.size;
    assert.deepEqual(Array.from(a.board.slice(0, total)), Array.from(b.board.slice(0, total)), `${mode} same seed must produce identical board`);
    assert.deepEqual(Array.from(a.solution.slice(0, total)), Array.from(b.solution.slice(0, total)), `${mode} same seed must produce identical solution`);
    assert.equal(countSolutions(a.board, a.size, a.boxR, a.boxC, 2), 1, `${mode} generated puzzle must have 100% unique solution`);
  }

  // 2) Distinct seeds produce distinct opening boards on standard & challenge
  for (const mode of ["standard", "challenge"]) {
    const a = new PrismSudokuEngine(mode, 0x20270101);
    const c = new PrismSudokuEngine(mode, 0x98765432);
    const total = a.size * a.size;
    const differs = Array.from(a.board.slice(0, total)).some((v, i) => v !== c.board[i]);
    assert.equal(differs, true, `${mode} distinct seeds must produce distinct opening puzzles`);
  }

  // 3) Per-tier DRM2- save code roundtrip
  saveState({ version: 2, settings: {}, records: {}, favorites: [] });
  recordGameResult("prism-sudoku", { score: 480, combo: 2, rank: "B", trackId: "relaxed" });
  recordGameResult("prism-sudoku", { score: 1850, combo: 3, rank: "A", trackId: "challenge" });
  const rt = importSaveCode(exportSaveCode());
  assert.equal(rt.ok, true);
  assert.equal(rt.state.records["prism-sudoku"].tracks.relaxed.bestScore, 480);
  assert.equal(rt.state.records["prism-sudoku"].tracks.challenge.bestScore, 1850);
  assert.equal(rt.state.records["prism-sudoku"].bestScore, 1850);

  // 4) Static A11y, dailySeed, per-tier trackId, zero-GC dash, Test 59 zero-pressure & teardown audit
  const uiSrc = fs.readFileSync("src/games/prism-sudoku/index.js", "utf8");
  assert.ok(uiSrc.includes("dailySeed"), "prism-sudoku/index.js must destructure and wire dailySeed");
  assert.ok(uiSrc.includes("resolveRunSeed()"), "prism-sudoku/index.js must resolve daily/normal run seed");
  assert.ok(uiSrc.includes("trackId: engine.modeId"), "prism-sudoku/index.js must persist per-tier trackId");
  assert.ok(uiSrc.includes("const CONFLICT_DASH = Object.freeze([4, 3])"), "prism-sudoku/index.js must hoist CONFLICT_DASH for zero-GC render");
  assert.ok(!/ctx\.setLineDash\(\s*\[/.test(uiSrc), "prism-sudoku/index.js must not allocate setLineDash array per frame");
  assert.ok(uiSrc.includes('canvas.setAttribute("aria-label"'), "prism-sudoku/index.js must set canvas aria-label");
  assert.ok(uiSrc.includes('role="group" aria-label="難度選擇"'), "prism-sudoku/index.js must expose mode bar group ARIA");
  assert.ok(uiSrc.includes("aria-pressed"), "prism-sudoku/index.js must maintain aria-pressed on mode buttons");
  assert.ok(uiSrc.includes("preventScroll: true"), "prism-sudoku/index.js must focus nextBtn with { preventScroll: true }");
  assert.ok(!uiSrc.includes("playNewBestFanfare"), "prism-sudoku/index.js must not duplicate hub playNewBestFanfare");
  assert.ok(!/addEventListener\(\s*["']visibilitychange["']/.test(uiSrc), "prism-sudoku/index.js must preserve Test 59 zero-pressure turn-based compliance");
  assert.ok(!/\bsetInterval\s*\(|\bsetTimeout\s*\(/.test(uiSrc), "prism-sudoku/index.js must have zero timer leaks");

  const kdStart = uiSrc.indexOf("function onKeyDown(e)");
  const kdEnd = uiSrc.indexOf("function advanceNextStage()");
  assert.ok(kdStart > 0 && kdEnd > kdStart, "prism-sudoku/index.js must define onKeyDown(e)");
  const kdBody = uiSrc.slice(kdStart, kdEnd);
  assert.ok(kdBody.includes("e.metaKey || e.ctrlKey || e.altKey"), "prism-sudoku onKeyDown must ignore modifier shortcuts");
  assert.ok(kdBody.includes("isInteractiveControl"), "prism-sudoku onKeyDown must guard interactive controls");

  const destroyStart = uiSrc.indexOf("destroy() {");
  assert.ok(destroyStart > 0, "prism-sudoku/index.js must define destroy()");
  const destroyBody = uiSrc.slice(destroyStart);
  assert.ok(destroyBody.includes("persistProgress()"), "prism-sudoku destroy() must persist pending score");
  assert.ok(destroyBody.includes("bgGrad = null") && destroyBody.includes("bgGradComfort = null"), "prism-sudoku destroy() must clear bgGrad & bgGradComfort");
  assert.ok(destroyBody.includes('modeBar.removeEventListener("click", onModeBarClick)'), "prism-sudoku destroy() must detach modeBar listener");
  assert.ok(destroyBody.includes('backBtn.removeEventListener("click", onBackClick)'), "prism-sudoku destroy() must detach backBtn listener");
});



// 27. SKY GLIDE dailySeed determinism, FeelKit 8-arg comfortMode, audio/lifecycle/A11y & teardown contract (v2.93.0)
const skyGlideV293Mod = await import("../src/games/sky-glide/engine.js");
test("27. SKY GLIDE dailySeed, FeelKit 8-arg comfortMode, persistScore/quick-restart & A11y contract", () => {
  const {
    SkyGlideEngine,
    SKY_GLIDE_MODE_ORDER,
    MAX_PIPES,
  } = skyGlideV293Mod;

  // 1) dailySeed determinism across all 3 difficulty tiers + distinct-seed divergence
  for (const mode of SKY_GLIDE_MODE_ORDER) {
    const a = new SkyGlideEngine({ seed: 0x20270101, mode });
    const b = new SkyGlideEngine({ seed: 0x20270101, mode });
    const c = new SkyGlideEngine({ seed: 0x98765432, mode });
    a.flap();
    b.flap();
    c.flap();
    for (let f = 0; f < 180; f++) {
      a.step(1 / 60);
      b.step(1 / 60);
      c.step(1 / 60);
    }
    const gapsA = Array.from(a.pipeGapY.slice(0, MAX_PIPES));
    const gapsB = Array.from(b.pipeGapY.slice(0, MAX_PIPES));
    const gapsC = Array.from(c.pipeGapY.slice(0, MAX_PIPES));
    assert.deepEqual(gapsA, gapsB, `sky-glide ${mode} same dailySeed must generate identical gate gaps`);
    const differs = gapsA.some((y, idx) => Math.abs(y - gapsC[idx]) > 1e-3);
    assert.equal(differs, true, `sky-glide ${mode} distinct seeds must diverge`);
  }

  // 2) Static contract on sky-glide/index.js
  const uiSrc = fs.readFileSync("src/games/sky-glide/index.js", "utf8");
  assert.ok(uiSrc.includes("dailySeed = null") && uiSrc.includes("resolveRunSeed()"), "sky-glide/index.js must wire dailySeed via resolveRunSeed()");
  assert.ok(uiSrc.includes("每日同盤"), "sky-glide/index.js must surface 每日同盤 cues when dailySeed is active");
  assert.ok(!uiSrc.includes("playNewBestFanfare"), "sky-glide/index.js must not duplicate or misfire playNewBestFanfare");
  assert.ok(!/ctx\.setLineDash\(\s*\[/.test(uiSrc), "sky-glide/index.js must not allocate setLineDash array per frame");
  assert.ok(uiSrc.includes('canvas.setAttribute("aria-label"'), "sky-glide/index.js must set canvas aria-label");
  assert.ok(uiSrc.includes("focus?.({ preventScroll: true })"), "sky-glide/index.js must focus modal primary action with preventScroll");
  assert.ok(!/\bsetInterval\s*\(|\bsetTimeout\s*\(/.test(uiSrc), "sky-glide/index.js must have zero timer leaks");

  // FeelKit canonical 8-arg signatures with comfortMode
  const burstMatches = uiSrc.match(/feel\.spawnBurst\([^\n]+\)/g) || [];
  const ringMatches = uiSrc.match(/feel\.spawnRing\([^\n]+\)/g) || [];
  assert.equal(burstMatches.length, 3, "sky-glide/index.js must have 3 feel.spawnBurst calls");
  assert.equal(ringMatches.length, 2, "sky-glide/index.js must have 2 feel.spawnRing calls");
  for (const call of [...burstMatches, ...ringMatches]) {
    const args = call.slice(call.indexOf("(") + 1, call.lastIndexOf(")")).split(",");
    assert.equal(args.length, 8, `FeelKit call must use canonical 8-arg signature: ${call}`);
    assert.ok(args[7].trim() === "comfort", `FeelKit call must forward comfortMode as 8th arg: ${call}`);
  }

  // startNewRun() persists pending score before resetting savedRun
  const startIdx = uiSrc.indexOf("function startNewRun()");
  const switchIdx = uiSrc.indexOf("function switchMode(");
  assert.ok(startIdx > 0 && switchIdx > startIdx);
  const startBody = uiSrc.slice(startIdx, switchIdx);
  const pIdx = startBody.indexOf("persistScore()");
  const sIdx = startBody.indexOf("savedRun = false");
  assert.ok(pIdx >= 0 && sIdx > pIdx, "startNewRun() must call persistScore() before resetting savedRun");

  // onKeyDown modifier guard + STATUS_OVER quick-restart
  const kdStart = uiSrc.indexOf("function onKeyDown(e)");
  const kdEnd = uiSrc.indexOf("function onVisibilityChange()");
  assert.ok(kdStart > 0 && kdEnd > kdStart);
  const kdBody = uiSrc.slice(kdStart, kdEnd);
  assert.ok(kdBody.includes("e.metaKey || e.ctrlKey || e.altKey"), "sky-glide onKeyDown must ignore modifier shortcuts");
  assert.ok(kdBody.includes("isInteractiveControl"), "sky-glide onKeyDown must guard interactive controls");
  assert.ok(kdBody.includes("STATUS_OVER") && kdBody.includes("startNewRun()"), "sky-glide onKeyDown must support quick-restart on STATUS_OVER");

  // destroy() clears full gradient cache state
  const destroyStart = uiSrc.indexOf("destroy() {");
  assert.ok(destroyStart > 0);
  const destroyBody = uiSrc.slice(destroyStart);
  assert.ok(
    destroyBody.includes("cachedBgGrad = null") &&
      destroyBody.includes("cachedBgComfort = null") &&
      destroyBody.includes("cachedBgH = -1") &&
      destroyBody.includes("cachedGroundGrad = null") &&
      destroyBody.includes("cachedGroundComfort = null"),
    "sky-glide destroy() must clear all gradient cache fields"
  );
});



// 28. NEON WHACK dailySeed determinism, per-tier DRM2- trackId/rank, zero layout-thrash, FeelKit/A11y & full listener teardown (v2.94.0)
const neonWhackV294Mod = await import("../src/games/neon-whack/engine.js");
test("28. NEON WHACK dailySeed, per-tier DRM2- trackId/rank, FeelKit/A11y & listener teardown contract", () => {
  const { NeonWhackEngine, WHACK_MODES } = neonWhackV294Mod;

  // 1) dailySeed determinism across all 3 tiers + distinct-seed divergence
  for (const modeId of Object.keys(WHACK_MODES)) {
    const a = new NeonWhackEngine(modeId, 0x20270101);
    const b = new NeonWhackEngine(modeId, 0x20270101);
    const c = new NeonWhackEngine(modeId, 0x98765432);
    a.start();
    b.start();
    c.start();
    for (let f = 0; f < 180; f++) {
      a.step(1 / 60);
      b.step(1 / 60);
      c.step(1 / 60);
    }
    assert.deepEqual(Array.from(a.cellKind), Array.from(b.cellKind), `neon-whack ${modeId} same dailySeed must match cellKind`);
    assert.deepEqual(Array.from(a.cellLife), Array.from(b.cellLife), `neon-whack ${modeId} same dailySeed must match cellLife`);
    const differs =
      Array.from(a.cellKind).some((v, i) => v !== c.cellKind[i]) ||
      Math.abs(a.spawnTimer - c.spawnTimer) > 1e-4;
    assert.equal(differs, true, `neon-whack ${modeId} distinct seeds must diverge`);
  }

  // 2) Per-tier DRM2- save code roundtrip
  saveState({ version: 2, settings: {}, records: {}, favorites: [] });
  recordGameResult("neon-whack", { score: 480, combo: 9, rank: "A", trackId: "relaxed" });
  recordGameResult("neon-whack", { score: 1320, combo: 16, rank: "S", trackId: "challenge" });
  const rt = importSaveCode(exportSaveCode());
  assert.equal(rt.ok, true);
  assert.equal(rt.state.records["neon-whack"].tracks.relaxed.bestScore, 480);
  assert.equal(rt.state.records["neon-whack"].tracks.challenge.bestScore, 1320);
  assert.equal(rt.state.records["neon-whack"].bestScore, 1320);

  // 3) Static contract on neon-whack/index.js
  const uiSrc = fs.readFileSync("src/games/neon-whack/index.js", "utf8");
  assert.ok(uiSrc.includes("dailySeed = null") && uiSrc.includes("resolveRunSeed()"), "neon-whack/index.js must wire dailySeed via resolveRunSeed()");
  assert.ok(uiSrc.includes("每日同盤"), "neon-whack/index.js must surface 每日同盤 cues when dailySeed is active");
  assert.ok(uiSrc.includes("trackId: engine.modeId"), "neon-whack/index.js must persist per-tier trackId");
  assert.ok(uiSrc.includes("combo: engine.maxCombo"), "neon-whack/index.js must pass canonical combo field to recordGameResult");
  assert.ok(uiSrc.includes("computeWhackRank("), "neon-whack/index.js must compute anti-inflation rank");
  assert.ok(uiSrc.includes("readTierBest("), "neon-whack/index.js must read per-tier best with legacy standard fallback");
  assert.ok(!uiSrc.includes("playNewBestFanfare"), "neon-whack/index.js must not duplicate hub playNewBestFanfare");
  assert.ok(!uiSrc.includes("container.clientWidth"), "neon-whack/index.js must not query container.clientWidth per frame in render()");
  assert.ok(!uiSrc.includes("feel.hitStopSec ="), "neon-whack/index.js must use feel.triggerHitStop instead of direct hitStopSec assignment");
  assert.ok(uiSrc.includes("feel.triggerHitStop(0.02, comfort)"), "neon-whack/index.js must call feel.triggerHitStop(0.02, comfort)");
  assert.ok(uiSrc.includes('canvas.setAttribute("aria-label"'), "neon-whack/index.js must set canvas aria-label");
  assert.ok(uiSrc.includes('overlay.setAttribute("aria-label"'), "neon-whack/index.js must set overlay aria-label");
  assert.ok(uiSrc.includes('role="group"') && uiSrc.includes("aria-pressed"), "neon-whack/index.js must expose mode group ARIA & aria-pressed");
  assert.ok(uiSrc.includes('aria-live="polite"'), "neon-whack/index.js must expose aria-live on HUD score");
  assert.ok(uiSrc.includes("focus?.({ preventScroll: true })"), "neon-whack/index.js must focus modal primary action with preventScroll");
  assert.ok(!/\bsetInterval\s*\(|\bsetTimeout\s*\(/.test(uiSrc), "neon-whack/index.js must have zero timer leaks");

  // 4) resetRun() persists pending score before resetting scoreSavedForRun
  const resetIdx = uiSrc.indexOf("function resetRun(");
  const cellIdx = uiSrc.indexOf("function cellCenter(");
  assert.ok(resetIdx > 0 && cellIdx > resetIdx);
  const resetBody = uiSrc.slice(resetIdx, cellIdx);
  const pIdx = resetBody.indexOf("saveFinalScore()");
  const sIdx = resetBody.indexOf("scoreSavedForRun = false");
  assert.ok(pIdx >= 0 && sIdx > pIdx, "resetRun() must call saveFinalScore() before resetting scoreSavedForRun");

  // 5) onKeyDown modifier, interactive control, repeat & Escape-pause guards
  const kdStart = uiSrc.indexOf("function onKeyDown(e)");
  const kdEnd = uiSrc.indexOf("function resumeFromPause()");
  assert.ok(kdStart > 0 && kdEnd > kdStart);
  const kdBody = uiSrc.slice(kdStart, kdEnd);
  assert.ok(kdBody.includes("e.metaKey || e.ctrlKey || e.altKey"), "neon-whack onKeyDown must ignore modifier shortcuts");
  assert.ok(kdBody.includes("isInteractiveControl"), "neon-whack onKeyDown must guard interactive controls");
  assert.ok(kdBody.includes("e.repeat"), "neon-whack onKeyDown must block key repeat");
  assert.ok(kdBody.includes('engine.state === "playing"') && kdBody.includes("engine.pause()"), "neon-whack Escape must pause first while playing");

  // 6) destroy() detaches all named listeners, saves pending score & clears gradient caches
  const destroyStart = uiSrc.indexOf("destroy() {");
  assert.ok(destroyStart > 0);
  const destroyBody = uiSrc.slice(destroyStart);
  assert.ok(destroyBody.includes("saveFinalScore()"), "neon-whack destroy() must persist pending score");
  assert.ok(destroyBody.includes("feel.reset?.()"), "neon-whack destroy() must reset FeelKit");
  assert.ok(destroyBody.includes("bgGrad = null") && destroyBody.includes("bgGradComfort = null"), "neon-whack destroy() must clear bgGrad & bgGradComfort");
  assert.ok(destroyBody.includes('backBtn.removeEventListener("click", onBackClick)'), "neon-whack destroy() must detach backBtn");
  assert.ok(destroyBody.includes('restartBtn.removeEventListener("click", onRestartClick)'), "neon-whack destroy() must detach restartBtn");
  assert.ok(destroyBody.includes('modeBar.removeEventListener("click", onModeBarClick)'), "neon-whack destroy() must detach modeBar");
  assert.ok(destroyBody.includes('ovPrimary.removeEventListener("click", onOvPrimaryClick)'), "neon-whack destroy() must detach ovPrimary");
  assert.ok(destroyBody.includes('ovExit.removeEventListener("click", onOvExitClick)'), "neon-whack destroy() must detach ovExit");
});


// 29. PRISM MATCH dailySeed determinism, audioNow clock, canonical 8-arg FeelKit, zero-GC render, A11y & teardown (v2.95.0)
const prismMatchV295Mod = await import("../src/games/prism-match/engine.js");
test("29. PRISM MATCH dailySeed, audioNow clock, canonical FeelKit, zero-GC render & A11y contract", () => {
  const { PrismMatchEngine } = prismMatchV295Mod;

  // 1) dailySeed determinism + distinct-seed divergence
  const a = new PrismMatchEngine({ seed: 0x20270101 });
  const b = new PrismMatchEngine({ seed: 0x20270101 });
  const c = new PrismMatchEngine({ seed: 0x98765432 });
  assert.deepEqual(Array.from(a.board), Array.from(b.board), "prism-match same dailySeed must generate identical initial board");
  assert.equal(a.hintA, b.hintA, "prism-match same dailySeed must generate identical initial hintA");
  assert.equal(a.hintB, b.hintB, "prism-match same dailySeed must generate identical initial hintB");
  assert.ok(Array.from(a.board).some((v, i) => v !== c.board[i]), "prism-match distinct seeds must diverge");

  // 2) DRM2- roundtrip
  saveState({ version: 2, settings: {}, records: {}, favorites: [] });
  recordGameResult("prism-match", { score: 2680, combo: 4, rank: "A" });
  const rt = importSaveCode(exportSaveCode());
  assert.equal(rt.ok, true);
  assert.equal(rt.state.records["prism-match"].bestScore, 2680);

  // 3) Static contract on prism-match/index.js
  const uiSrc = fs.readFileSync("src/games/prism-match/index.js", "utf8");
  assert.ok(uiSrc.includes("dailySeed = null") && uiSrc.includes("resolveRunSeed()"), "prism-match/index.js must wire dailySeed via resolveRunSeed()");
  assert.ok(uiSrc.includes("每日同盤"), "prism-match/index.js must surface 每日同盤 cues when dailySeed is active");
  assert.ok(uiSrc.includes("const audioNow = audio?.currentTime || 0"), "prism-match/index.js must read audio?.currentTime || 0");
  assert.ok(!/audio\?\.(?:playLead|playChord)\?\.\(\s*0\s*,/.test(uiSrc), "prism-match/index.js must not pass hardcoded t=0 to playLead/playChord");
  assert.ok(uiSrc.includes("feel.spawnBurst(cx, cy, comfort ? 3 : 6, color, 90, 260, 4, comfort)"), "prism-match/index.js must use canonical 8-arg feel.spawnBurst");
  assert.ok(uiSrc.includes("feel.spawnRing(") && uiSrc.includes("0.34,\n            4,\n            comfort"), "prism-match/index.js must use canonical 8-arg feel.spawnRing with comfort");
  assert.ok(!uiSrc.includes("const shake = {"), "prism-match/index.js must not allocate shake object per frame");
  assert.ok(!uiSrc.includes("[engine.hintA, engine.hintB]"), "prism-match/index.js must not allocate hint array literal per frame");
  assert.ok(!uiSrc.includes("playNewBestFanfare"), "prism-match/index.js must not duplicate hub playNewBestFanfare");
  assert.ok(uiSrc.includes('canvas.setAttribute("aria-label"'), "prism-match/index.js must set canvas aria-label");
  assert.ok(uiSrc.includes('overlay.setAttribute("aria-label"'), "prism-match/index.js must set overlay aria-label");
  assert.ok(uiSrc.includes("focus?.({ preventScroll: true })"), "prism-match/index.js must focus modal primary action with preventScroll");
  assert.ok(!/\bsetInterval\s*\(|\bsetTimeout\s*\(/.test(uiSrc), "prism-match/index.js must have zero timer leaks");

  // 4) startNewRun() persists pending score before resetting savedRun
  const snrIdx = uiSrc.indexOf("function startNewRun()");
  const hevIdx = uiSrc.indexOf("function handleEngineEvents()");
  assert.ok(snrIdx > 0 && hevIdx > snrIdx);
  const snrBody = uiSrc.slice(snrIdx, hevIdx);
  const pIdx = snrBody.indexOf("persistScore()");
  const sIdx = snrBody.indexOf("savedRun = false");
  assert.ok(pIdx >= 0 && sIdx > pIdx, "startNewRun() must call persistScore() before resetting savedRun");

  // 5) onKeyDown modifier, interactive-control, KeyR & repeat guards
  const kdStart = uiSrc.indexOf("function onKeyDown(e)");
  const kdEnd = uiSrc.indexOf("function onBackClick(");
  assert.ok(kdStart > 0 && kdEnd > kdStart);
  const kdBody = uiSrc.slice(kdStart, kdEnd);
  assert.ok(kdBody.includes("e.metaKey || e.ctrlKey || e.altKey"), "prism-match onKeyDown must ignore modifier shortcuts");
  assert.ok(kdBody.includes("isInteractiveControl"), "prism-match onKeyDown must guard interactive controls");
  assert.ok(kdBody.includes('e.code === "KeyR"'), "prism-match onKeyDown must support KeyR quick restart");
  assert.ok(kdBody.includes("e.repeat"), "prism-match onKeyDown must block key repeat");

  // 6) destroy() persists pending score, resets FeelKit & clears cachedBgGrad
  const destroyStart = uiSrc.indexOf("destroy() {");
  assert.ok(destroyStart > 0);
  const destroyBody = uiSrc.slice(destroyStart);
  assert.ok(destroyBody.includes("persistScore()"), "prism-match destroy() must persist pending score");
  assert.ok(destroyBody.includes("cachedBgGrad = null"), "prism-match destroy() must clear cachedBgGrad");
  assert.ok(destroyBody.includes("feel.reset()"), "prism-match destroy() must reset FeelKit");
});


// 30. STAR RICOCHET dailySeed determinism, mid-volley aim guard, canonical 8-arg FeelKit, zero-GC bgGrad, A11y & teardown (v2.96.0)
const starRicochetV296Mod = await import("../src/games/star-ricochet/engine.js");
test("30. STAR RICOCHET dailySeed, aim guard, canonical FeelKit, zero-GC render & A11y contract", () => {
  const { StarRicochetEngine, makeMulberry32 } = starRicochetV296Mod;

  // 1) dailySeed determinism + distinct-seed divergence
  const a = new StarRicochetEngine(makeMulberry32(0x20270101));
  const b = new StarRicochetEngine(makeMulberry32(0x20270101));
  const c = new StarRicochetEngine(makeMulberry32(0x98765432));
  assert.deepEqual(Array.from(a.brickKind), Array.from(b.brickKind), "star-ricochet same dailySeed must generate identical initial brickKind");
  assert.deepEqual(Array.from(a.brickHp), Array.from(b.brickHp), "star-ricochet same dailySeed must generate identical initial brickHp");
  const differs =
    Array.from(a.brickKind).some((v, i) => v !== c.brickKind[i]) ||
    Array.from(a.brickHp).some((v, i) => v !== c.brickHp[i]);
  assert.equal(differs, true, "star-ricochet distinct seeds must diverge");

  // 2) DRM2- roundtrip
  saveState({ version: 2, settings: {}, records: {}, favorites: [] });
  recordGameResult("star-ricochet", { score: 1940, combo: 12, rank: "A", accuracy: 1 });
  const rt = importSaveCode(exportSaveCode());
  assert.equal(rt.ok, true);
  assert.equal(rt.state.records["star-ricochet"].bestScore, 1940);

  // 3) Static contract on star-ricochet/index.js
  const uiSrc = fs.readFileSync("src/games/star-ricochet/index.js", "utf8");
  assert.ok(uiSrc.includes("dailySeed = null") && uiSrc.includes("resolveRunSeed()"), "star-ricochet/index.js must wire dailySeed via resolveRunSeed()");
  assert.ok(uiSrc.includes("每日同盤"), "star-ricochet/index.js must surface 每日同盤 cues when dailySeed is active");
  assert.ok(!uiSrc.includes("playNewBestFanfare"), "star-ricochet/index.js must not duplicate hub playNewBestFanfare");
  assert.ok(!uiSrc.includes("visibilitychange"), "star-ricochet/index.js must preserve Test 59 zero-pressure (no visibilitychange)");
  assert.ok(!uiSrc.includes("bgGradKey"), "star-ricochet/index.js must use primitive bgGradH/bgGradComfort instead of per-frame template string");
  assert.ok(uiSrc.includes("bgGradH !== viewH || bgGradComfort !== comfort"), "star-ricochet/index.js must cache bgGrad with primitive keys");
  assert.ok(!uiSrc.includes("canvasRect || canvas.getBoundingClientRect()"), "star-ricochet/index.js must drop dead getBoundingClientRect fallback in updatePointerWorld");
  assert.ok(!uiSrc.includes("loadState"), "star-ricochet/index.js must use recordGameResult return value without redundant loadState()");
  assert.ok(uiSrc.includes('canvas.setAttribute("aria-label"'), "star-ricochet/index.js must set canvas aria-label");
  assert.ok(uiSrc.includes('overlay.setAttribute("aria-label"'), "star-ricochet/index.js must set overlay aria-label");
  assert.ok(uiSrc.includes('aria-live="polite"'), "star-ricochet/index.js must expose aria-live on HUD score");
  assert.ok(uiSrc.includes("focus({ preventScroll: true })"), "star-ricochet/index.js must focus modal primary action with preventScroll");
  assert.ok(!/\bsetInterval\s*\(|\bsetTimeout\s*\(/.test(uiSrc), "star-ricochet/index.js must have zero timer leaks");

  // 4) Canonical 8-arg FeelKit calls forwarding comfortMode
  const burstMatches = uiSrc.match(/feel\.spawnBurst\([^\n]+\)/g) || [];
  const ringMatches = uiSrc.match(/feel\.spawnRing\([^\n]+\)/g) || [];
  assert.equal(burstMatches.length, 3, "star-ricochet/index.js must have 3 feel.spawnBurst calls");
  assert.equal(ringMatches.length, 3, "star-ricochet/index.js must have 3 feel.spawnRing calls");
  for (const call of [...burstMatches, ...ringMatches]) {
    const args = call.slice(call.indexOf("(") + 1, call.lastIndexOf(")")).split(",");
    assert.equal(args.length, 8, `FeelKit call must use canonical 8-arg signature: ${call}`);
    assert.ok(args[7].trim() === "comfort", `FeelKit call must forward comfort as 8th arg: ${call}`);
  }

  // 5) Mid-volley aim hijack guard & HUD cache reset
  const pmStart = uiSrc.indexOf("function onPointerMove(e)");
  const pmEnd = uiSrc.indexOf("function onPointerUp(e)");
  assert.ok(pmStart > 0 && pmEnd > pmStart);
  const pmBody = uiSrc.slice(pmStart, pmEnd);
  assert.ok(pmBody.includes("engine.state !== STATE_AIM"), "star-ricochet onPointerMove must guard STATE_AIM to prevent mid-volley aim hijack");

  const kdStart = uiSrc.indexOf("function onKeyDown(e)");
  const kdEnd = uiSrc.indexOf("function onBackClick(e)");
  assert.ok(kdStart > 0 && kdEnd > kdStart);
  const kdBody = uiSrc.slice(kdStart, kdEnd);
  assert.ok(kdBody.includes("e.metaKey || e.ctrlKey || e.altKey"), "star-ricochet onKeyDown must ignore modifier shortcuts");
  assert.ok(kdBody.includes("KeyR") && kdBody.indexOf('e.code === "KeyR"') < kdBody.indexOf("if (resultShown)"), "star-ricochet KeyR quick-restart must work on game over");
  assert.ok(kdBody.includes("isDragging = false") && kdBody.includes("activePointerId = -1"), "star-ricochet keyboard launch must clear drag state");

  // 6) destroy() detaches all named listeners & resets FeelKit/cache
  const destroyStart = uiSrc.indexOf("return () => {");
  assert.ok(destroyStart > 0);
  const destroyBody = uiSrc.slice(destroyStart);
  assert.ok(destroyBody.includes('backBtn.removeEventListener("click", onBackClick)'), "star-ricochet destroy() must detach backBtn");
  assert.ok(destroyBody.includes('restartBtn.removeEventListener("click", onRestartClick)'), "star-ricochet destroy() must detach restartBtn");
  assert.ok(destroyBody.includes('recallBtn.removeEventListener("click", onRecallClick)'), "star-ricochet destroy() must detach recallBtn");
  assert.ok(destroyBody.includes("detachOverlayListeners()"), "star-ricochet destroy() must detach overlay buttons");
  assert.ok(destroyBody.includes("feel.reset?.()"), "star-ricochet destroy() must reset FeelKit");
  assert.ok(destroyBody.includes("bgGrad = null") && destroyBody.includes("bgGradH = 0") && destroyBody.includes("bgGradComfort = null"), "star-ricochet destroy() must clear bgGrad cache");
});

console.log(`[verify-all-cartridges] ${playable.length}/${playable.length} cartridges audited — Passed: ${passed}, Failed: ${failed}`);
if (failed > 0) process.exit(1);
