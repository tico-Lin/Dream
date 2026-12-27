/**
 * Rhythm Master Mode (音遊大師).
 * Authentic 132 BPM Beatmap Notes (Approach Circles + Guide Paths + Pentatonic Synth Feedback),
 * strict competitive timing windows (±38ms / ±85ms), signed Early/Late ms telemetry,
 * real missed-note tracking, live accuracy percentage, and fever multiplier.
 */

import { BEAT_S, computeBlastFloatY } from "../constants.js";

// Normalized [0..1] arena anchor phrases for 3 progressive musical acts (zero-GC pre-allocated)
const EMPTY_LIST = Object.freeze([]);

const TIMING_WINDOWS = Object.freeze({ perfectSec: 0.038, goodSec: 0.085 });
const PHYSICS_PARAMS = Object.freeze({
  damp: 0.92,
  wallBounce: 0.72,
  centerPull: 28,
  haloRadius: 145,
  blastCd: 0.12,
  overSyncThreshold: 0.985,
  bulletSpeedScale: 0.95,
});

const CHART_ACT1 = Object.freeze([
  { nx: 0.34, ny: 0.38 },
  { nx: 0.66, ny: 0.38 },
  { nx: 0.66, ny: 0.64 },
  { nx: 0.34, ny: 0.64 },
]);

const CHART_ACT2 = Object.freeze([
  { nx: 0.26, ny: 0.34 },
  { nx: 0.50, ny: 0.28 },
  { nx: 0.74, ny: 0.34 },
  { nx: 0.74, ny: 0.68 },
  { nx: 0.50, ny: 0.74 },
  { nx: 0.26, ny: 0.68 },
]);

const CHART_BOSS = Object.freeze([
  { nx: 0.50, ny: 0.26 },
  { nx: 0.72, ny: 0.42 },
  { nx: 0.64, ny: 0.70 },
  { nx: 0.36, ny: 0.70 },
  { nx: 0.28, ny: 0.42 },
  { nx: 0.50, ny: 0.76 },
]);

function removeNoteOrdered(notes, idx) {
  const last = notes.length - 1;
  for (let i = idx; i < last; i++) {
    notes[i] = notes[i + 1];
  }
  notes.length = last;
}

/**
 * Pure helper (v1.41): honest Rhythm Master accuracy including expired beatmap notes
 * (notesMissed) in the denominator so ignored notes cannot yield a fake 100.0% [S+].
 */
export function computeRhythmAccuracyPct(st) {
  if (!st) return 0.0;
  const judged = Number.isFinite(st.judged) && st.judged > 0 ? st.judged : 0;
  const missed = Number.isFinite(st.notesMissed) && st.notesMissed > 0 ? st.notesMissed : 0;
  const total = judged + missed;
  if (total <= 0) return 0.0;
  const perfect = Number.isFinite(st.perfect) && st.perfect > 0 ? st.perfect : 0;
  const good = Number.isFinite(st.good) && st.good > 0 ? st.good : 0;
  return (perfect * 100 + good * 60) / total;
}

function clampNotePos(nx, ny, width, height) {
  const safeW = Number.isFinite(width) && width > 0 ? Math.max(320, width) : 1280;
  const safeH = Number.isFinite(height) && height > 0 ? Math.max(320, height) : 720;
  const minX = Math.min(72, safeW * 0.2);
  const maxX = Math.max(minX, safeW - minX);
  const minY = Math.min(92, safeH * 0.25);
  const maxY = Math.max(minY, safeH - 64);
  return {
    x: Math.max(minX, Math.min(maxX, nx * safeW)),
    y: Math.max(minY, Math.min(maxY, ny * safeH)),
  };
}

export const RhythmRuleModule = {
  id: "rhythm",
  name: "音遊大師",
  shortTag: "RHYTHM",
  subtitle: "132 BPM 實戰譜面音符 · ±38ms 嚴格判定 · 旋律演奏回饋",
  allowsRelics: false,
  showCalibrationByDefault: true,

  onRunStart(sim) {
    sim.loopCount = 1;
    sim.maxHp = 5;
    sim.hp = 5;
    sim.rhythmNotes = [];
    sim.rhythmStats = {
      perfect: 0,
      good: 0,
      miss: 0,
      notesHit: 0,
      notesMissed: 0,
      chartSeq: 0,
      lastOffsetMs: 0,
      totalAbsMs: 0,
      judged: 0,
    };
  },

  onStageEnter(sim) {
    if (sim.rhythmNotes) sim.rhythmNotes.length = 0;
  },

  _ensureRhythmStats(sim) {
    if (!sim.rhythmStats) {
      sim.rhythmStats = {
        perfect: 0,
        good: 0,
        miss: 0,
        notesHit: 0,
        notesMissed: 0,
        chartSeq: 0,
        lastOffsetMs: 0,
        totalAbsMs: 0,
        judged: 0,
      };
    }
    if (!sim.rhythmNotes) sim.rhythmNotes = [];
  },

  getTimingWindows() {
    return TIMING_WINDOWS;
  },

  getPhysicsParams() {
    return PHYSICS_PARAMS;
  },

  getRelicPool() {
    return EMPTY_LIST;
  },

  getActiveSynergies() {
    return EMPTY_LIST;
  },

  computeBlastPower(sim, grade, basePower) {
    if (grade === "MISS") return basePower * 0.45;
    // Fever multiplier rewards pure Perfect streaks up to +80%
    const fever = 1 + Math.min(0.8, sim.streak * 0.08);
    return basePower * fever;
  },

  onBeatTick(sim, beatIdx) {
    if (!sim.isPlaying() || sim.isInWarmup()) return;
    this._ensureRhythmStats(sim);
    if (!sim.rhythmNotes) sim.rhythmNotes = [];

    const step = beatIdx & 3;
    let shouldSpawn = false;
    let table = CHART_ACT1;
    let kind = "tap";

    if (sim.state === "ACT1") {
      // Steady half-note melody (Beat 1 Accent, Beat 3 Tap)
      if (step === 0 || step === 2) {
        shouldSpawn = true;
        table = CHART_ACT1;
        kind = step === 0 ? "accent" : "tap";
      }
    } else if (sim.state === "ACT2") {
      // 3-beat rhythmic phrase + 1-beat breather (Beats 1, 2, 3)
      if (step !== 3) {
        shouldSpawn = true;
        table = CHART_ACT2;
        kind = step === 0 ? "accent" : "tap";
      }
    } else if (sim.state === "BOSS" && sim.boss.active && !sim.boss.devourPending) {
      // High-energy Boss chorus chart: Beats 1, 2, 3, 4 in P2/P3, Beats 1 & 3 in P1
      if (sim.boss.phase >= 2 || step === 0 || step === 2) {
        shouldSpawn = true;
        table = CHART_BOSS;
        kind = step === 0 ? "accent" : "tap";
      }
    }

    if (!shouldSpawn || sim.rhythmNotes.length >= 6) return;
    const seq = sim.rhythmStats.chartSeq++;
    const anchor = table[seq % table.length];
    const pos = clampNotePos(anchor.nx, anchor.ny, sim.width, sim.height);
    const leadTime = BEAT_S * 2;
    sim.rhythmNotes.push({
      x: pos.x,
      y: pos.y,
      leadTime,
      timeLeft: leadTime,
      kind,
      seq: (seq % 8) + 1,
      noteIdx: seq & 7,
    });
  },

  onAudioClockStep(sim, dt) {
    if (!sim.isPlaying() || !sim.rhythmNotes || sim.rhythmNotes.length === 0) return;
    const notes = sim.rhythmNotes;
    const { goodSec } = this.getTimingWindows(sim);
    const missCutoff = -(goodSec + 0.05);
    let writeIdx = 0;
    let anyMissed = false;
    for (let i = 0, len = notes.length; i < len; i++) {
      const note = notes[i];
      note.timeLeft -= dt;
      if (!Number.isFinite(note.timeLeft) || note.timeLeft < missCutoff) {
        this._ensureRhythmStats(sim);
        sim.rhythmStats.notesMissed++;
        sim.streak = 0;
        sim.perfectStreak = 0;
        sim.addFloat(note.x, computeBlastFloatY(note.y, sim.height, sim.touchInput, 16), "MISS", "rgba(255,140,140,0.85)", 12);
        anyMissed = true;
        continue;
      }
      notes[writeIdx++] = note;
    }
    if (writeIdx !== notes.length) notes.length = writeIdx;
    if (anyMissed) sim.emit("hud_dirty");
  },

  onBeatBlast(sim, grade, beatPhase, blastCtx) {
    const preVentMult = Number.isFinite(blastCtx?.preVentMult) ? blastCtx.preVentMult : sim.getMultiplier();
    this._ensureRhythmStats(sim);
    const st = sim.rhythmStats;
    const signedMs = Math.round((beatPhase.signedSec || 0) * 1000);
    st.lastOffsetMs = signedMs;
    // v1.13/v1.15 All-Ages Warmup Forgiveness: MISS test taps during ACT1 interactive warmup do not pollute accuracy
    if (sim.isInWarmup() && grade === "MISS") {
      return;
    }
    st.totalAbsMs += Math.abs(signedMs);
    st.judged++;

    if (grade === "PERFECT") {
      st.perfect++;
      const tag = Math.abs(signedMs) <= 8 ? "EXACT" : signedMs < 0 ? `EARLY ${signedMs}ms` : `LATE +${signedMs}ms`;
      sim.addFloat(sim.mx, computeBlastFloatY(sim.my, sim.height, sim.touchInput, 20), tag, "#9BF6FF", 12);
      if (sim.perfectStreak > 0 && sim.perfectStreak % 4 === 0 && sim.hp < sim.maxHp) {
        sim.hp++;
        sim.addFloat(sim.mx, computeBlastFloatY(sim.my, sim.height, sim.touchInput, 38), "♥ 節奏回復 +1", "#FF6B8A", 13);
      }
    } else if (grade === "GOOD") {
      st.good++;
      const tag = signedMs < 0 ? `EARLY ${signedMs}ms` : `LATE +${signedMs}ms`;
      sim.addFloat(sim.mx, computeBlastFloatY(sim.my, sim.height, sim.touchInput, 20), tag, "#FFD166", 11);
    } else {
      st.miss++;
    }

    // Check Beatmap Note Hit (authentic rhythm gameplay reward + pentatonic synth)
    if ((grade === "PERFECT" || grade === "GOOD") && sim.rhythmNotes && sim.rhythmNotes.length > 0) {
      const hitRadius = sim.getBlastRadius(grade) + 46;
      const timeWindow = 0.14;
      let bestIdx = -1;
      let bestAbsTime = Infinity;
      for (let i = 0, len = sim.rhythmNotes.length; i < len; i++) {
        const note = sim.rhythmNotes[i];
        const absT = Math.abs(note.timeLeft);
        if (absT <= timeWindow && Math.hypot(note.x - sim.mx, note.y - sim.my) <= hitRadius && absT < bestAbsTime) {
          bestAbsTime = absT;
          bestIdx = i;
        }
      }
      if (bestIdx !== -1) {
        const hitNote = sim.rhythmNotes[bestIdx];
        removeNoteOrdered(sim.rhythmNotes, bestIdx);
        st.notesHit++;
        const isAccent = hitNote.kind === "accent";
        const noteBonus = (isAccent ? 120 : 75) * (grade === "PERFECT" ? 1.35 : 1.0);
        sim.score += noteBonus * preVentMult;
        sim.spawnEmbers(hitNote.x, hitNote.y, isAccent ? 20 : 12, isAccent ? "#FFD166" : "#00FFD1", 280);
        sim.rings.push({
          x: hitNote.x,
          y: hitNote.y,
          r: 14,
          maxR: isAccent ? 86 : 64,
          color: isAccent ? "#FFD166" : "#00FFD1",
          life: 0.9,
        });
        sim.emit("sound", { name: "rhythmNote", step: hitNote.noteIdx, accent: isAccent });
        sim.addFloat(
          hitNote.x,
          computeBlastFloatY(hitNote.y, sim.height, sim.touchInput, 18),
          isAccent ? `★ 重拍音符 +${Math.round(noteBonus)}` : `♪ 音符命中`,
          isAccent ? "#FFD166" : "#9BF6FF",
          14
        );

        // Channel note hit into direct combat impact on ACT2 nodes or Boss
        const noteDmg = (isAccent ? 150 : 90) * (grade === "PERFECT" ? 1.25 : 0.85);
        if (sim.state === "ACT2" && sim.nodes.length > 0) {
          let targetIdx = 0;
          let bestDist = Infinity;
          for (let k = 0, len = sim.nodes.length; k < len; k++) {
            const d = Math.hypot(sim.nodes[k].x - hitNote.x, sim.nodes[k].y - hitNote.y);
            if (d < bestDist) {
              bestDist = d;
              targetIdx = k;
            }
          }
          const nd = sim.nodes[targetIdx];
          nd.hp -= noteDmg;
          nd.flash = 0.16;
          if (nd.hp <= 0) {
            sim._swapRemove(sim.nodes, targetIdx);
            sim.score += 180;
            sim.addFloat(nd.x, nd.y, "節點擊破！", "#4ECDC4", 18);
          }
        } else if (sim.state === "BOSS" && sim.boss.active) {
          sim.damageBoss(noteDmg);
        }
      }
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
    return computeRhythmAccuracyPct(sim.rhythmStats);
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
    const hits = sim.rhythmStats?.notesHit ?? 0;
    return `RHYTHM [${rank}] ${acc.toFixed(1)}% (${sign}ms) · ♪${hits} · 連拍 ${sim.streak}`;
  },
};
