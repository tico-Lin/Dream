/**
 * Dream 2.0 — BEAT DROP Headless Game Engine
 * Pure deterministic 1K / 3K / 5K judging, combo, dynamic stem tiering,
 * per-lane independent hold notes, pause safety, and scoring.
 * Zero DOM dependencies so automated headless tests can verify every edge case.
 */

import { buildTrackChart, getTrackById, getTrackRecordKey, normalizeLaneCount } from "./tracks.js";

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
  constructor(trackId = "neon-pulse", laneCount = 1) {
    this.laneCount = normalizeLaneCount(laneCount);
    this.loadTrack(trackId, this.laneCount);
  }

  loadTrack(trackId, laneCount = this.laneCount) {
    this.track = getTrackById(trackId);
    this.laneCount = normalizeLaneCount(laneCount);
    const built = buildTrackChart(this.track, this.laneCount);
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
    this.activeHolds = new Array(this.laneCount).fill(null);
    this.lastFeedback = null;
    this.finished = false;
    this.paused = false;
  }

  // Backward-compatible activeHold accessor (returns first active hold across lanes)
  get activeHold() {
    for (let i = 0; i < this.activeHolds.length; i++) {
      if (this.activeHolds[i]) return this.activeHolds[i];
    }
    return null;
  }

  set activeHold(val) {
    this.activeHolds[0] = val || null;
  }

  setPaused(paused) {
    const next = Boolean(paused);
    if (this.paused === next) return this.paused;
    this.paused = next;
    if (next) {
      // Safely release all in-flight holds on pause so returning never leaves a stuck hold
      for (let i = 0; i < this.activeHolds.length; i++) {
        const h = this.activeHolds[i];
        if (h) {
          h.holding = false;
          this.activeHolds[i] = null;
        }
      }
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

  _resolveLane(lane) {
    if (this.laneCount === 1) return 0;
    const n = Number(lane);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(this.laneCount - 1, Math.floor(n)));
  }

  /**
   * Advances simulation clock to songTimeSec, resolving missed notes and per-lane hold ticks.
   * Returns an array of discrete events for audio/visual reactions.
   */
  update(songTimeSec) {
    if (this.paused || typeof songTimeSec !== "number" || !Number.isFinite(songTimeSec)) {
      return [];
    }
    this.songTimeSec = songTimeSec;
    const events = [];

    // 1. Update active hold note ticks and auto-complete at tail independently per lane
    const curBeat = songTimeSec / this.secPerBeat;
    for (let l = 0; l < this.activeHolds.length; l++) {
      const h = this.activeHolds[l];
      if (!h) continue;
      while (curBeat >= h.nextTickBeat && h.nextTickBeat < h.endBeat - 0.1) {
        h.nextTickBeat += 0.5;
        this.score += 40 * this.multiplier;
        events.push({ type: "hold-tick", note: h, lane: l });
      }
      if (songTimeSec >= h.endTimeSec) {
        h.holding = false;
        h.holdFinished = true;
        this.activeHolds[l] = null;
        this.score += 150 * this.multiplier;
        this.combo += 1;
        if (this.combo > this.maxCombo) this.maxCombo = this.combo;
        this.lastFeedback = { grade: "PERFECT", deltaMs: 0, label: "HOLD CLEAR!", at: songTimeSec, lane: l };
        events.push({ type: "hold-clear", note: h, lane: l, grade: "PERFECT" });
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
        this.lastFeedback = { grade: "MISS", deltaMs: 180, label: "MISS", at: songTimeSec, lane: n.lane };
        events.push({ type: "miss", note: n, lane: n.lane });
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
   * Evaluates a player tap/press on a specific lane at the current songTimeSec.
   */
  press(songTimeSec = this.songTimeSec, lane = 0) {
    if (this.paused || this.finished || typeof songTimeSec !== "number" || !Number.isFinite(songTimeSec)) {
      return { hit: false };
    }

    const targetLane = this._resolveLane(lane);
    let bestNote = null;
    let bestAbs = Infinity;
    let bestDelta = 0;

    for (let i = 0; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (n.judged) continue;
      if (n.timeSec - songTimeSec > TIMING_WINDOWS.GOOD) break;
      if (n.lane !== targetLane) continue;
      const delta = songTimeSec - n.timeSec; // negative = early, positive = late
      const abs = Math.abs(delta);
      if (abs <= TIMING_WINDOWS.GOOD && abs < bestAbs) {
        bestAbs = abs;
        bestDelta = delta;
        bestNote = n;
      }
    }

    if (!bestNote) {
      return { hit: false, lane: targetLane };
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
      const prevHold = this.activeHolds[targetLane];
      if (prevHold && prevHold !== bestNote) {
        prevHold.holding = false;
      }
      bestNote.holding = true;
      this.activeHolds[targetLane] = bestNote;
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
      lane: targetLane,
    };

    return {
      hit: true,
      grade,
      deltaMs,
      note: bestNote,
      lane: targetLane,
      combo: this.combo,
      stemLevel: this.stemLevel,
    };
  }

  /**
   * Evaluates a player release on a specific lane (relevant for Hold notes).
   */
  release(songTimeSec = this.songTimeSec, lane = 0) {
    if (this.paused || typeof songTimeSec !== "number" || !Number.isFinite(songTimeSec)) {
      return { released: false };
    }
    const targetLane = this._resolveLane(lane);
    const h = this.activeHolds[targetLane];
    if (!h) {
      return { released: false, lane: targetLane };
    }
    h.holding = false;
    this.activeHolds[targetLane] = null;

    const remaining = h.endTimeSec - songTimeSec;
    if (remaining <= TIMING_WINDOWS.HOLD_RELEASE) {
      h.holdFinished = true;
      this.score += 150 * this.multiplier;
      this.combo += 1;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      this.lastFeedback = { grade: "PERFECT", deltaMs: 0, label: "HOLD CLEAR!", at: songTimeSec, lane: targetLane };
      return { released: true, cleared: true, grade: "PERFECT", note: h, lane: targetLane };
    }

    // Released early: keep combo forgiving, no harsh penalty, just end hold early
    this.lastFeedback = { grade: "GOOD", deltaMs: Math.round(-remaining * 1000), label: "提早放開", at: songTimeSec, lane: targetLane };
    return { released: true, cleared: false, grade: "GOOD", note: h, lane: targetLane };
  }

  getSummary() {
    return {
      trackId: getTrackRecordKey(this.track.id, this.laneCount),
      baseTrackId: this.track.id,
      laneCount: this.laneCount,
      score: this.score,
      combo: this.maxCombo,
      accuracy: this.accuracy,
      rank: this.rank,
      counts: { ...this.counts },
    };
  }
}

export function clampAudioOffsetMs(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-150, Math.min(150, Math.round(n)));
}

export function computeTapCalibrationOffsetMs(deltasMs, fallbackMs = 0) {
  const safeFallback = clampAudioOffsetMs(fallbackMs);
  if (!Array.isArray(deltasMs)) return safeFallback;
  const valid = deltasMs
    .map(Number)
    .filter((d) => Number.isFinite(d) && Math.abs(d) <= 250)
    .sort((a, b) => a - b);
  if (valid.length < 3) return safeFallback;
  const mid = valid.length >> 1;
  const median = valid.length % 2 === 1 ? valid[mid] : (valid[mid - 1] + valid[mid]) * 0.5;
  return clampAudioOffsetMs(Math.round(median / 5) * 5);
}
