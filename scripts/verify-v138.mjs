/**
 * Headless Node.js ESM verification for Dream v1.38.0:
 * Roguelite Synergy Banner 0ms-Overwrite Fix & Exact New-Unlock Detection (Suite 37a–37f).
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { GameSimulation } from "../src/core/simulation.js";
import {
  getNewlyUnlockedSynergies,
  formatRogueliteStageBanner,
} from "../src/core/rules/roguelite-mode.js";

// =========================================================================
// 37a. Pure helper getNewlyUnlockedSynergies() — single, dual, stale-free
// =========================================================================
{
  // Acquiring first relic unlocks no synergy
  assert.deepEqual(getNewlyUnlockedSynergies([], ["zero_damp"]), []);

  // Completing perpetual_resonance (zero_damp + echo_chain) unlocks exactly 1 synergy
  const single = getNewlyUnlockedSynergies(["zero_damp"], ["zero_damp", "echo_chain"]);
  assert.equal(single.length, 1);
  assert.equal(single[0].id, "perpetual_resonance");
  assert.equal(single[0].name, "永動共振");

  // Picking an unrelated 3rd relic MUST NOT re-fire perpetual_resonance
  const unrelated = getNewlyUnlockedSynergies(
    ["zero_damp", "echo_chain"],
    ["zero_damp", "echo_chain", "blood_tempo"]
  );
  assert.deepEqual(unrelated, [], "Unrelated relic must not re-fire an already-active synergy");

  // Single pick completing TWO synergies simultaneously (zero_damp + tesla_arc -> adding echo_chain)
  const dual = getNewlyUnlockedSynergies(
    ["zero_damp", "tesla_arc"],
    ["zero_damp", "tesla_arc", "echo_chain"]
  );
  assert.equal(dual.length, 2, "Adding echo_chain to zero_damp+tesla_arc must unlock both synergies");
  const ids = dual.map((s) => s.id).sort();
  assert.deepEqual(ids, ["perpetual_resonance", "storm_reactor"]);

  // Resilient to invalid / empty inputs
  assert.deepEqual(getNewlyUnlockedSynergies(null, undefined), []);
  assert.deepEqual(getNewlyUnlockedSynergies(["unknown_id"], ["unknown_id"]), []);
}

// =========================================================================
// 37b. Pure helper formatRogueliteStageBanner() — merged atomic formatting
// =========================================================================
{
  const mut = { id: "mirror_walls", name: "鏡面彈壁", desc: "場地四壁彈性大幅強化" };
  const plain = formatRogueliteStageBanner("ACT2", mut, []);
  assert.equal(plain.tag, "第二關 · 異變【鏡面彈壁】");
  assert.equal(plain.quote, "場地四壁彈性大幅強化");

  const merged = formatRogueliteStageBanner("BOSS", mut, [
    { id: "crimson_threshold", name: "血色臨界", desc: "R > 0.72 踩出 PERFECT 觸發額外 ×1.5 乘法處決" },
  ]);
  assert.ok(merged.tag.includes("★ 流派聯動：血色臨界"), "Merged tag must celebrate newly unlocked synergy");
  assert.ok(merged.tag.includes("頭目戰·異變【鏡面彈壁】"), "Merged tag must retain stage & mutator");
  assert.ok(merged.quote.includes("×1.5") && merged.quote.includes("鏡面") === false && merged.quote.includes("場地四壁彈性大幅強化"), "Merged quote must include synergy & mutator description");

  // Null-mutator resilience
  const fallback = formatRogueliteStageBanner("ACT1", null, [{ id: "event_horizon", name: "事件視界", desc: "蒸發彈幕" }]);
  assert.equal(fallback.tag, "★ 流派聯動：事件視界 // 第一關");
  assert.equal(fallback.quote, "蒸發彈幕");
}

// =========================================================================
// 37c. Integration: Roguelite chooseRelic() emits EXACTLY 1 atomic banner
//      (zero 0ms overwrite!) when unlocking a synergy
// =========================================================================
{
  const banners = [];
  const sim = new GameSimulation({
    width: 1280,
    height: 720,
    modeId: "roguelite",
    onEvent: (e) => {
      if (e.type === "banner") banners.push(e);
    },
  });
  sim.startRun("roguelite");
  banners.length = 0;

  // Draft 1 -> pick blood_tempo (no synergy yet) -> ACT2
  sim.state = "RELIC1";
  sim._pendingNextState = "ACT2";
  sim.chooseRelic("blood_tempo");
  assert.equal(sim.state, "ACT2");
  assert.equal(banners.length, 1, "Roguelite chooseRelic -> ACT2 must emit strictly 1 banner (zero overwrite)");
  assert.ok(!banners[0].tag.includes("流派聯動"), "Single relic without synergy must not show synergy banner");
  assert.ok(banners[0].tag.includes("第二關 · 異變【"), "Stage mutator banner must be shown");

  // Draft 2 -> pick glass_sync (completes 血色臨界!) -> BOSS
  banners.length = 0;
  sim.state = "RELIC2";
  sim._pendingNextState = "BOSS";
  sim.chooseRelic("glass_sync");
  assert.equal(sim.state, "BOSS");
  assert.equal(banners.length, 1, "Synergy-completing chooseRelic -> BOSS must emit strictly 1 merged banner (zero 0ms overwrite)");
  assert.ok(banners[0].tag.includes("★ 流派聯動：血色臨界"), `Expected merged synergy tag, got: ${banners[0].tag}`);
  assert.ok(banners[0].tag.includes("頭目戰·異變【"), `Expected stage mutator in merged tag, got: ${banners[0].tag}`);
}

// =========================================================================
// 37d. Integration: Subsequent unrelated relic pick in Loop 2+ MUST NOT
//      re-fire already-announced synergy
// =========================================================================
{
  const banners = [];
  const sim = new GameSimulation({
    width: 1280,
    height: 720,
    modeId: "roguelite",
    onEvent: (e) => {
      if (e.type === "banner") banners.push(e);
    },
  });
  sim.startRun("roguelite");
  sim.state = "RELIC1";
  sim._pendingNextState = "ACT2";
  sim.chooseRelic("blood_tempo");
  sim.state = "RELIC2";
  sim._pendingNextState = "BOSS";
  sim.chooseRelic("glass_sync");

  // Next draft: pick unrelated relic (devour_overdrive)
  banners.length = 0;
  sim.state = "RELIC1";
  sim._pendingNextState = "ACT2";
  sim.chooseRelic("devour_overdrive");
  assert.equal(banners.length, 1, "Unrelated relic transition must still emit strictly 1 banner");
  assert.ok(!banners[0].tag.includes("血色臨界"), "Already-announced synergy must NOT re-fire on unrelated relic pick");
  assert.ok(banners[0].tag.includes("第二關 · 異變【"));
}

// =========================================================================
// 37e. Zero regression on Arcade, Rhythm, and Hallucination stage banners
// =========================================================================
{
  for (const modeId of ["arcade", "rhythm", "hallucination"]) {
    const banners = [];
    const sim = new GameSimulation({
      width: 1280,
      height: 720,
      modeId,
      onEvent: (e) => {
        if (e.type === "banner") banners.push(e);
      },
    });
    sim.startRun(modeId);
    banners.length = 0;
    sim.enterAct2();
    assert.equal(banners.length, 1, `${modeId} enterAct2() must emit exactly 1 default banner`);
    assert.ok(banners[0].tag.includes("第二關"), `${modeId} ACT2 banner tag mismatch: ${banners[0].tag}`);

    banners.length = 0;
    sim.enterBoss();
    assert.equal(banners.length, 1, `${modeId} enterBoss() must emit exactly 1 default banner`);
    assert.ok(banners[0].tag.includes("頭目戰"), `${modeId} BOSS banner tag mismatch: ${banners[0].tag}`);
  }
}

// =========================================================================
// 37f. Static parity: v1.38.0 cache/package/README & 4-button .safe-controls guard
// =========================================================================
{
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const sw = fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8");
  const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const readme = fs.readFileSync(new URL("../README.md", import.meta.url), "utf8");

  const safeControlsMatch = html.match(/<div class="safe-controls">([\s\S]*?)<\/div>/);
  assert.ok(safeControlsMatch, ".safe-controls block must exist");
  const topBtnCount = (safeControlsMatch[1].match(/<button\b/g) || []).length;
  assert.equal(topBtnCount, 4, ".safe-controls must remain strictly 4 buttons (zero HUD bloat)");

  assert.ok(sw.includes('"dream-heresy132-v1.38.0"'), "sw.js cache version must bump to v1.38.0");
  assert.equal(pkg.version, "1.38.0", "package.json version must bump to v1.38.0");
  assert.ok(readme.includes("### v1.38.0"), "README.md must document v1.38.0");
}

console.log("PASS: v1.38.0 Roguelite Synergy Banner Merge & Exact New-Unlock Detection (Suite 37a–37f, 6/6)");
