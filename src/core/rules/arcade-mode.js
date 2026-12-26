/**
 * Default Arcade Mode (無練街機).
 * 3-minute zero-grind physical rhythm loop: Act I -> Relic 1 -> Act II -> Relic 2 -> Boss -> Execution.
 */

import { RELIC_POOL, computeBlastFloatY } from "../constants.js";

const EMPTY_LIST = Object.freeze([]);

export const ArcadeRuleModule = {
  id: "arcade",
  name: "無練街機",
  shortTag: "ARCADE",
  subtitle: "3 分鐘快節奏闖關 · 標準判定 · 三階段頭目戰",
  allowsRelics: true,
  showCalibrationByDefault: false,

  onRunStart(sim) {
    sim.loopCount = 1;
    sim.maxHp = 5;
    sim.hp = 5;
  },

  getTimingWindows(sim) {
    return {
      perfectSec: sim.hasRelic("twin") ? 0.07 : 0.056,
      goodSec: 0.125,
    };
  },

  getPhysicsParams(sim) {
    return {
      damp: sim.hasRelic("perpetual") ? 0.985 : 0.92,
      wallBounce: 0.72,
      centerPull: 28,
      haloRadius: sim.hasRelic("twin") ? 185 : 140,
      blastCd: 0.14,
      overSyncThreshold: 0.985,
      bulletSpeedScale: 1.0,
    };
  },

  getRelicPool() {
    return RELIC_POOL;
  },

  getActiveSynergies() {
    return EMPTY_LIST;
  },

  computeBlastPower(sim, grade, basePower) {
    let power = basePower;
    if (sim.hasRelic("invert")) power *= 1.35;
    if (sim.hasRelic("plague") && sim.R > 0.7) power *= 1.5;
    return power;
  },

  onBeatBlast(sim, grade) {
    if (grade === "PERFECT" && sim.streak > 0 && sim.streak % 3 === 0 && sim.hp < sim.maxHp) {
      sim.hp++;
      sim.addFloat(sim.mx, computeBlastFloatY(sim.my, sim.height, sim.touchInput, 22), "♥ 生命回復 +1", "#FF6B8A", 14);
    }
  },

  onWallBounce() {},

  onAct1Complete(sim) {
    sim.openRelicDraft("ACT2");
  },

  onAct2Complete(sim) {
    sim.openRelicDraft("BOSS");
  },

  onBossDefeated(sim) {
    sim.triggerExecution();
  },

  getHudSummary(sim) {
    return `ARCADE · 連拍 ${sim.streak}`;
  },
};
