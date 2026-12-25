/**
 * Rhythm Master Mode (音遊大師).
 * Pure skill fairness: zero relic stat inflation, strict competitive timing windows (±38ms / ±85ms),
 * signed early/late timing telemetry, live accuracy percentage, and fever multiplier.
 */

export const RhythmRuleModule = {
  id: "rhythm",
  name: "音遊大師",
  shortTag: "RHYTHM",
  subtitle: "零遺物純技術公平 · ±38ms 嚴格判定 · 準度與延遲校準",
  allowsRelics: false,
  showCalibrationByDefault: true,

  onRunStart(sim) {
    sim.loopCount = 1;
    sim.maxHp = 5;
    sim.hp = 5;
    sim.rhythmStats = {
      perfect: 0,
      good: 0,
      miss: 0,
      lastOffsetMs: 0,
      totalAbsMs: 0,
      judged: 0,
    };
  },

  getTimingWindows() {
    return {
      perfectSec: 0.038,
      goodSec: 0.085,
    };
  },

  getPhysicsParams() {
    return {
      damp: 0.92,
      wallBounce: 0.72,
      centerPull: 28,
      haloRadius: 145,
      blastCd: 0.12,
      overSyncThreshold: 0.985,
      bulletSpeedScale: 1.0,
    };
  },

  getRelicPool() {
    return [];
  },

  getActiveSynergies() {
    return [];
  },

  computeBlastPower(sim, grade, basePower) {
    if (grade === "MISS") return basePower * 0.45;
    // Fever multiplier rewards pure Perfect streaks up to +80%
    const fever = 1 + Math.min(0.8, sim.streak * 0.08);
    return basePower * fever;
  },

  onBeatBlast(sim, grade, beatPhase) {
    if (!sim.rhythmStats) this.onRunStart(sim);
    const st = sim.rhythmStats;
    const signedMs = Math.round((beatPhase.signedSec || 0) * 1000);
    st.lastOffsetMs = signedMs;
    // v1.13 All-Ages Warmup Forgiveness: MISS test taps during the 4-beat ACT1 warmup do not pollute accuracy
    if (sim.state === "ACT1" && sim.warmupBeats <= 4 && grade === "MISS") {
      return;
    }
    st.totalAbsMs += Math.abs(signedMs);
    st.judged++;

    if (grade === "PERFECT") {
      st.perfect++;
      const tag = Math.abs(signedMs) <= 8 ? "EXACT" : signedMs < 0 ? `EARLY ${signedMs}ms` : `LATE +${signedMs}ms`;
      sim.addFloat(sim.mx, sim.my - 46, tag, "#9BF6FF", 12);
      if (sim.perfectStreak > 0 && sim.perfectStreak % 4 === 0 && sim.hp < sim.maxHp) {
        sim.hp++;
        sim.addFloat(sim.mx, sim.my - 64, "♥ 節奏回復 +1", "#FF6B8A", 13);
      }
    } else if (grade === "GOOD") {
      st.good++;
      const tag = signedMs < 0 ? `EARLY ${signedMs}ms` : `LATE +${signedMs}ms`;
      sim.addFloat(sim.mx, sim.my - 42, tag, "#FFD166", 11);
    } else {
      st.miss++;
    }
  },

  onWallBounce() {},

  onAct1Complete(sim) {
    // Pure skill mode: skip relic draft
    sim.enterAct2();
  },

  onAct2Complete(sim) {
    sim.enterBoss();
  },

  onBossDefeated(sim) {
    sim.triggerExecution();
  },

  getAccuracyPct(sim) {
    const st = sim.rhythmStats;
    if (!st || st.judged === 0) return 0.0;
    const pts = st.perfect * 100 + st.good * 60;
    return pts / st.judged;
  },

  getRank(acc) {
    if (acc >= 97) return "S+";
    if (acc >= 92) return "S";
    if (acc >= 84) return "A";
    if (acc >= 72) return "B";
    return "C";
  },

  getHudSummary(sim) {
    const acc = this.getAccuracyPct(sim);
    const rank = this.getRank(acc);
    const off = sim.rhythmStats?.lastOffsetMs ?? 0;
    const sign = off > 0 ? `+${off}` : `${off}`;
    return `RHYTHM [${rank}] ${acc.toFixed(1)}% (${sign}ms) · 連拍 ${sim.streak}`;
  },
};
