/**
 * Dream 2.0 — BEAT DROP Headless Game Engine
 * Pure deterministic judging, combo, dynamic stem tiering, hold notes, pause safety, and scoring.
 * Zero DOM dependencies so automated headless tests can verify every edge case.
 */

import { buildTrackChart, getTrackById } from "./tracks.js";

export const TIMING_WINDOWS = Object.freeze({
  PERFECT: 0.062, // ±62ms
  GREAT: 0.118,   // ±118ms
  GOOD: 0.168,    // ±168ms
  HOLD_RELEASE: 0.16,
});

export const GRADE_SCORE = Object.freeze({
  PERFECT: 300,
  GREAT: 200,
  GOOD: 100,
  MISS: 0,
});

export const GRADE_WEIGHT = Object.freeze({
  PERFECT: 1.0,
  GREAT: 0.75,
  GOOD: 0.45,
  MISS: 0.0,
});

export class BeatDropEngine {
  constructor(trackId = "neon-pulse") {
    this.loadTrack(trackId);
  }

  loadTrack(trackId) {
    this.track = getTrackById(trackId);
    const built = buildTrackChart(this.track);
    this.notes = built.notes;
    this.secPerBeat = built.secPerBeat;
    this.countInBeats = built.countInBeats;
    this.totalBeats = built.totalBeats;
    this.durationSec = built.durationSec;

    this.songTimeSec = 0;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.counts = { PERFECT: 0, GREAT: 0, GOOD: 0, MISS: 0 };
    this.activeHold = null;
    this.lastFeedback = null;
    this.finished = false;
    this.paused = false;
  }

  setPaused(paused) {
    const next = Boolean(paused);
    if (this.paused === next) return this.paused;
    this.paused = next;
    if (next && this.activeHold) {
      // Safely release any in-flight hold on pause so returning never leaves a stuck hold
      this.activeHold.holding = false;
      this.activeHold = null;
    }
    return this.paused;
  }

  get stemLevel() {
    if (this.combo >= 30) return 4;
    if (this.combo >= 16) return 3;
    if (this.combo >= 6) return 2;
    return 1;
  }

  get multiplier() {
    if (this.combo >= 30) return 4;
    if (this.combo >= 16) return 3;
    if (this.combo >= 6) return 2;
    return 1;
  }

  get judgedTotal() {
    return this.counts.PERFECT + this.counts.GREAT + this.counts.GOOD + this.counts.MISS;
  }

  get accuracy() {
    const total = this.judgedTotal;
    if (total === 0) return 100;
    const weighted =
      this.counts.PERFECT * GRADE_WEIGHT.PERFECT +
      this.counts.GREAT * GRADE_WEIGHT.GREAT +
      this.counts.GOOD * GRADE_WEIGHT.GOOD;
    return Math.round((weighted / total) * 100);
  }

  get rank() {
    const acc = this.accuracy;
    if (acc >= 92 && this.counts.MISS <= 1) return "S";
    if (acc >= 82) return "A";
    if (acc >= 66) return "B";
    return "C";
  }

  get progress() {
    if (this.durationSec <= 0) return 0;
    return Math.max(0, Math.min(1, this.songTimeSec / this.durationSec));
  }

  /**
   * Advances simulation clock to songTimeSec, resolving missed notes and hold ticks.
   * Returns an array of discrete events for audio/visual reactions.
   */
  update(songTimeSec) {
    if (this.paused || typeof songTimeSec !== "number" || !Number.isFinite(songTimeSec)) {
      return [];
    }
    this.songTimeSec = songTimeSec;
    const events = [];

    // 1. Update active hold note ticks and auto-complete at tail
    if (this.activeHold) {
      const h = this.activeHold;
      const curBeat = songTimeSec / this.secPerBeat;
      while (curBeat >= h.nextTickBeat && h.nextTickBeat < h.endBeat - 0.1) {
        h.nextTickBeat += 0.5;
        this.score += 40 * this.multiplier;
        events.push({ type: "hold-tick", note: h });
      }
      if (songTimeSec >= h.endTimeSec) {
        h.holding = false;
        h.holdFinished = true;
        this.activeHold = null;
        this.score += 150 * this.multiplier;
        this.combo += 1;
        if (this.combo > this.maxCombo) this.maxCombo = this.combo;
        this.lastFeedback = { grade: "PERFECT", deltaMs: 0, label: "HOLD CLEAR!", at: songTimeSec };
        events.push({ type: "hold-clear", note: h, grade: "PERFECT" });
      }
    }

    // 2. Auto-miss notes that passed beyond GOOD window
    for (let i = 0; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (n.judged) continue;
      if (songTimeSec - n.timeSec > TIMING_WINDOWS.GOOD) {
        n.judged = true;
        n.result = "MISS";
        this.counts.MISS += 1;
        this.combo = 0;
        this.lastFeedback = { grade: "MISS", deltaMs: 180, label: "MISS", at: songTimeSec };
        events.push({ type: "miss", note: n });
      } else if (n.timeSec - songTimeSec > 0.5) {
        break;
      }
    }

    if (songTimeSec >= this.durationSec && !this.finished) {
      this.finished = true;
      events.push({ type: "finish" });
    }

    return events;
  }

  /**
   * Evaluates a player tap/press at the current songTimeSec.
   */
  press(songTimeSec = this.songTimeSec) {
    if (this.paused || this.finished || typeof songTimeSec !== "number" || !Number.isFinite(songTimeSec)) {
      return { hit: false };
    }

    let bestNote = null;
    let bestAbs = Infinity;
    let bestDelta = 0;

    for (let i = 0; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (n.judged) continue;
      const delta = songTimeSec - n.timeSec; // negative = early, positive = late
      const abs = Math.abs(delta);
      if (abs <= TIMING_WINDOWS.GOOD && abs < bestAbs) {
        bestAbs = abs;
        bestDelta = delta;
        bestNote = n;
      }
      if (n.timeSec - songTimeSec > TIMING_WINDOWS.GOOD) break;
    }

    if (!bestNote) {
      return { hit: false };
    }

    let grade = "GOOD";
    if (bestAbs <= TIMING_WINDOWS.PERFECT) grade = "PERFECT";
    else if (bestAbs <= TIMING_WINDOWS.GREAT) grade = "GREAT";

    bestNote.judged = true;
    bestNote.result = grade;
    this.counts[grade] += 1;
    this.combo += 1;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.score += GRADE_SCORE[grade] * this.multiplier;

    if (bestNote.type === "hold") {
      if (this.activeHold && this.activeHold !== bestNote) {
        this.activeHold.holding = false;
      }
      bestNote.holding = true;
      this.activeHold = bestNote;
    }

    const deltaMs = Math.round(bestDelta * 1000);
    const timingHint =
      grade === "PERFECT" ? "" : deltaMs < 0 ? "早了一點" : "晚了一點";
    this.lastFeedback = {
      grade,
      deltaMs,
      label: grade,
      hint: timingHint,
      at: songTimeSec,
    };

    return {
      hit: true,
      grade,
      deltaMs,
      note: bestNote,
      combo: this.combo,
      stemLevel: this.stemLevel,
    };
  }

  /**
   * Evaluates a player release (relevant for Hold notes).
   */
  release(songTimeSec = this.songTimeSec) {
    if (this.paused || !this.activeHold || typeof songTimeSec !== "number" || !Number.isFinite(songTimeSec)) {
      return { released: false };
    }
    const h = this.activeHold;
    h.holding = false;
    this.activeHold = null;

    const remaining = h.endTimeSec - songTimeSec;
    if (remaining <= TIMING_WINDOWS.HOLD_RELEASE) {
      h.holdFinished = true;
      this.score += 150 * this.multiplier;
      this.combo += 1;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      this.lastFeedback = { grade: "PERFECT", deltaMs: 0, label: "HOLD CLEAR!", at: songTimeSec };
      return { released: true, cleared: true, grade: "PERFECT", note: h };
    }

    // Released early: keep combo forgiving, no harsh penalty, just end hold early
    this.lastFeedback = { grade: "GOOD", deltaMs: Math.round(-remaining * 1000), label: "提早放開", at: songTimeSec };
    return { released: true, cleared: false, grade: "GOOD", note: h };
  }

  getSummary() {
    return {
      trackId: this.track.id,
      score: this.score,
      combo: this.maxCombo,
      accuracy: this.accuracy,
      rank: this.rank,
      counts: { ...this.counts },
    };
  }
}
