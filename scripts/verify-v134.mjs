/**
 * Suite 33 (v1.34.0) — Roguelite Draft Synergy Preview, 60Hz Zero-GC Bitmask Cache & Comfort Palette:
 *  33a: getReadySynergyPreviews() single synergy, dual synergy, already-active non-duplication & invalid input guard
 *  33b: 60Hz zero-GC bitmask synergy cache (identical frozen ref, zero Array.prototype.filter calls, push invalidation)
 *  33c: Non-roguelite mode isolation (arcade / rhythm / hallucination zero pollution + Rhythm EMPTY_LIST ref)
 *  33d: Simulation openRelicDraft() attaches synergyPreviews only for roguelite & preserves plugin contract
 *  33e: Mock DOM HudController.openRelicDraft() badge, aria-label, Comfort Mode #FFD166 remapping & 320px CSS contract
 *  33f: v1.34.0 PWA cache / package.json / README.md version sync
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GameSimulation } from "../src/core/simulation.js";
import {
  ROGUELITE_RELICS,
  getReadySynergyPreviews,
  RogueliteRuleModule,
} from "../src/core/rules/roguelite-mode.js";
import { RhythmRuleModule } from "../src/core/rules/rhythm-mode.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

// =========================================================================
// 33a. getReadySynergyPreviews() — Single, Dual, Already-Active, Invalid Guards
// =========================================================================
{
  // Empty owned -> nothing immediately completes
  assert.deepEqual(getReadySynergyPreviews([], "zero_damp"), []);

  // Single synergy completion: zero_damp + echo_chain -> perpetual_resonance
  const single = getReadySynergyPreviews([{ id: "zero_damp" }], "echo_chain");
  assert.equal(single.length, 1);
  assert.equal(single[0].id, "perpetual_resonance");
  assert.equal(single[0].name, "永動共振");

  // Dual synergy completion: owning zero_damp + tesla_arc, candidate echo_chain completes both
  const dual = getReadySynergyPreviews(["zero_damp", "tesla_arc"], "echo_chain");
  assert.equal(dual.length, 2, "echo_chain must complete both perpetual_resonance and storm_reactor");
  const dualIds = dual.map((s) => s.id);
  assert.ok(dualIds.includes("perpetual_resonance"));
  assert.ok(dualIds.includes("storm_reactor"));

  // Already active synergy must NOT duplicate
  const dupOwned = getReadySynergyPreviews(["zero_damp", "echo_chain"], "echo_chain");
  assert.deepEqual(dupOwned, [], "Already-owned candidate must return empty preview");

  const nextNew = getReadySynergyPreviews(["zero_damp", "echo_chain"], "tesla_arc");
  assert.equal(nextNew.length, 1, "Only newly completed storm_reactor should be previewed");
  assert.equal(nextNew[0].id, "storm_reactor");

  // Invalid inputs never throw
  assert.deepEqual(getReadySynergyPreviews(null, "echo_chain"), []);
  assert.deepEqual(getReadySynergyPreviews([], null), []);
  assert.deepEqual(getReadySynergyPreviews([], "nonexistent_relic"), []);

  console.log("[verify-v134] 33a SYNERGY PREVIEW PURE LOGIC PASS");
}

// =========================================================================
// 33b. 60Hz Zero-GC Bitmask Synergy Cache & Push Invalidation
// =========================================================================
{
  const sim = new GameSimulation({ width: 1280, height: 720, modeId: "roguelite" });
  sim.startRun("roguelite");
  sim.relics.push(ROGUELITE_RELICS.find((r) => r.id === "vortex_singularity"));
  sim.relics.push(ROGUELITE_RELICS.find((r) => r.id === "chrono_dilation"));

  const firstRef = sim.getActiveSynergies();
  assert.equal(firstRef.length, 1);
  assert.equal(firstRef[0].id, "event_horizon");
  assert.ok(Object.isFrozen(firstRef), "Cached active synergies list must be frozen");

  // Count Array.prototype.filter calls over 600 steady-state frames
  const origFilter = Array.prototype.filter;
  let filterCalls = 0;
  Array.prototype.filter = function (...args) {
    filterCalls++;
    return origFilter.apply(this, args);
  };
  try {
    for (let i = 0; i < 600; i++) {
      const ref = sim.getActiveSynergies();
      assert.equal(ref, firstRef, "Steady-state getActiveSynergies must return identical cached reference");
      const hudText = sim.getHudSummary();
      assert.ok(hudText.includes("聯動 1"), "HUD summary must reflect cached synergy count");
    }
    assert.equal(filterCalls, 0, `60Hz steady-state must execute 0 filter() calls, got ${filterCalls}`);
  } finally {
    Array.prototype.filter = origFilter;
  }

  // Direct relics.push() immediately invalidates bitmask cache
  sim.relics.push(ROGUELITE_RELICS.find((r) => r.id === "shatter_prism"));
  sim.relics.push(ROGUELITE_RELICS.find((r) => r.id === "orbital_mines"));
  const updatedRef = sim.getActiveSynergies();
  assert.equal(updatedRef.length, 2, "Bitmask cache must invalidate immediately after relics.push()");
  assert.ok(sim.getHudSummary().includes("聯動 2"));

  // startRun resets cache cleanly
  sim.startRun("roguelite");
  assert.equal(sim.getActiveSynergies().length, 0);

  console.log("[verify-v134] 33b 60HZ ZERO-GC BITMASK CACHE PASS");
}

// =========================================================================
// 33c. Non-Roguelite Mode Isolation & Rhythm EMPTY_LIST Singleton
// =========================================================================
{
  const a1 = RhythmRuleModule.getActiveSynergies();
  const a2 = RhythmRuleModule.getActiveSynergies();
  const p1 = RhythmRuleModule.getRelicPool();
  assert.equal(a1, a2, "RhythmRuleModule.getActiveSynergies must reuse frozen EMPTY_LIST");
  assert.equal(a1, p1, "RhythmRuleModule.getRelicPool must reuse frozen EMPTY_LIST");
  assert.ok(Object.isFrozen(a1) && a1.length === 0);

  for (const modeId of ["arcade", "rhythm", "hallucination"]) {
    const sim = new GameSimulation({ width: 1280, height: 720, modeId });
    sim.startRun(modeId);
    assert.equal(sim.getActiveSynergies().length, 0, `${modeId} must have 0 synergies`);
  }

  console.log("[verify-v134] 33c NON-ROGUELITE ISOLATION & EMPTY_LIST PASS");
}

// =========================================================================
// 33d. Simulation openRelicDraft() Payload Contract
// =========================================================================
{
  const events = [];
  const sim = new GameSimulation({
    width: 1280,
    height: 720,
    modeId: "roguelite",
    onEvent(evt) {
      if (evt.type === "relic_draft") events.push(evt);
    },
  });
  sim.startRun("roguelite");
  sim.relics.push(ROGUELITE_RELICS.find((r) => r.id === "zero_damp"));
  sim.openRelicDraft("ACT2");
  assert.equal(events.length, 1);
  assert.ok(events[0].synergyPreviews && typeof events[0].synergyPreviews === "object");
  for (const opt of events[0].options) {
    assert.ok(Array.isArray(events[0].synergyPreviews[opt.id]), `Option ${opt.id} must have preview array`);
  }

  // Arcade mode openRelicDraft sets synergyPreviews = null without throwing
  const arcadeEvents = [];
  const arcSim = new GameSimulation({
    width: 1280,
    height: 720,
    modeId: "arcade",
    onEvent(evt) {
      if (evt.type === "relic_draft") arcadeEvents.push(evt);
    },
  });
  arcSim.startRun("arcade");
  arcSim.openRelicDraft("ACT2");
  assert.equal(arcadeEvents.length, 1);
  assert.equal(arcadeEvents[0].synergyPreviews, null, "Arcade draft must not emit roguelite synergy previews");

  console.log("[verify-v134] 33d OPEN RELIC DRAFT PAYLOAD CONTRACT PASS");
}

// =========================================================================
// 33e. Mock DOM openRelicDraft(), ARIA, Comfort Palette & 320px CSS Contract
// =========================================================================
{
  function makeMockEl(tag = "div") {
    const el = {
      tagName: tag.toUpperCase(),
      className: "",
      textContent: "",
      style: {},
      children: [],
      attrs: Object.create(null),
      listeners: Object.create(null),
      classList: {
        _set: new Set(),
        add(c) { this._set.add(c); },
        remove(c) { this._set.delete(c); },
        toggle(c, f) { if (f === undefined ? !this._set.has(c) : f) this._set.add(c); else this._set.delete(c); },
        contains(c) { return this._set.has(c); },
      },
      appendChild(child) { this.children.push(child); return child; },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return this.attrs[k] ?? null; },
      addEventListener(evt, fn) { this.listeners[evt] = fn; },
      querySelector(sel) {
        if (sel === ".relic-card") return this.children[0] || null;
        return null;
      },
      focus() {},
      set innerHTML(v) { if (v === "") this.children.length = 0; },
    };
    return el;
  }

  const origDoc = globalThis.document;
  globalThis.document = {
    body: { classList: makeMockEl().classList },
    createElement(tag) { return makeMockEl(tag); },
    getElementById() { return null; },
    querySelector() { return null; },
    addEventListener() {},
  };

  try {
    const { HudController } = await import("../src/platform/hud.js");
    const mockHud = Object.create(HudController.prototype);
    mockHud.comfortMode = true;
    mockHud._focusStack = [];
    mockHud._syncModalIsolation = () => {};
    mockHud.onChooseRelic = () => {};
    mockHud.isCalibrating = true;
    mockHud.el = {
      relicKicker: makeMockEl(),
      relicTitle: makeMockEl(),
      relicGrid: makeMockEl(),
      relicModal: makeMockEl(),
      calibPulse: makeMockEl("button"),
      endTitle: makeMockEl(),
    };

    const opt1 = ROGUELITE_RELICS.find((r) => r.id === "echo_chain");
    const opt2 = ROGUELITE_RELICS.find((r) => r.id === "chrono_dilation");
    const previews = {
      echo_chain: getReadySynergyPreviews([{ id: "zero_damp" }], "echo_chain"),
      chrono_dilation: getReadySynergyPreviews([{ id: "zero_damp" }], "chrono_dilation"),
    };

    mockHud.openRelicDraft([opt1, opt2], "roguelite", previews);
    assert.equal(mockHud.el.relicGrid.children.length, 2);

    const card1 = mockHud.el.relicGrid.children[0];
    const card2 = mockHud.el.relicGrid.children[1];
    assert.ok(card1.className.includes("has-synergy"), "Synergy-ready card must have has-synergy class");
    assert.ok(!card2.className.includes("has-synergy"), "Non-synergy card must NOT have has-synergy class");
    assert.ok(
      card1.children.some((c) => c.className === "relic-synergy-tag" && c.textContent.includes("永動共振")),
      "Synergy-ready card must render static synergy tag"
    );
    assert.ok(
      !card2.children.some((c) => c.className === "relic-synergy-tag"),
      "Non-synergy card must NOT render spoiler tag"
    );
    assert.ok(
      card1.getAttribute("aria-label").includes("立即觸發聯動：永動共振"),
      "Synergy-ready card must include clear aria-label"
    );

    // Comfort Mode #FFD166 remap in updateCalibrationPulse
    mockHud.updateCalibrationPulse(0.1, true);
    assert.equal(
      mockHud.el.calibPulse.style.borderColor,
      "#E0B85C",
      "Comfort Mode calibPulse downbeat must remap #FFD166 -> #E0B85C"
    );
  } finally {
    globalThis.document = origDoc;
  }

  // 320px & Comfort CSS static contract
  const css = fs.readFileSync(path.join(rootDir, "styles/main.css"), "utf8");
  assert.ok(css.includes("min-height: 44px;"), "main.css .relic-card must declare min-height: 44px");
  assert.ok(css.includes("overflow-wrap: anywhere;"), "main.css .relic-card must guard 320px wrapping");
  assert.ok(css.includes("body.comfort-mode .relic-card.has-synergy"), "main.css must include Comfort override for .has-synergy");
  assert.ok(css.includes("body.comfort-mode .relic-synergy-tag"), "main.css must include Comfort override for .relic-synergy-tag");

  console.log("[verify-v134] 33e MOCK DOM SYNERGY CARD, ARIA, COMFORT & 320PX CSS PASS");
}

// =========================================================================
// 33f. Version & PWA Cache Sync (v1.34.0)
// =========================================================================
{
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  const sw = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  const readme = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");

  assert.equal(pkg.version, "1.34.0", "package.json version must be 1.34.0");
  assert.ok(sw.includes('"dream-heresy132-v1.34.0"'), "sw.js CACHE_NAME must be dream-heresy132-v1.34.0");
  assert.ok(readme.includes("### v1.34.0"), "README.md must document v1.34.0");

  console.log("[verify-v134] 33f VERSION & PWA CACHE SYNC PASS");
}

console.log("[verify-v134] ALL 6/6 v1.34.0 CHECKS PASSED!");
