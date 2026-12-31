/**
 * Dream 2.0 — PULSE RING Pure Headless Radial-Orbit BPM Rhythm Engine (Cartridge #43)
 * Zero external dependencies, zero-GC TypedArray chart & event ring buffers,
 * polar-clock radial orbit (1 beat = 90°, 4 beats = 1 full revolution),
 * 3 objective BPM tiers (96 / 120 / 144 BPM), symmetric judgment windows,
 * and audioOffsetMs compensation compatible with global settings.
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const SAFE_TOP = 166;
export const RING_CX = 180;
export const RING_CY = 378;
export const RING_R = 108;

export const MAX_NODES = 128;
export const LEAD_IN_BEATS = 4;
export const LEAD_OUT_BEATS = 2;

export const STATUS_READY = 0;
export const STATUS_PLAYING = 1;
export const STATUS_FINISHED = 2;

export const NODE_SINGLE = 0; // Quarter-note pulse (Cyan Circle)
export const NODE_DOUBLE = 1; // Eighth-note syncopation (Amber Diamond)

export const NODE_PENDING = 0;
export const NODE_HIT = 1;
export const NODE_MISSED = 2;

export const GRADE_NONE = 0;
export const GRADE_PERFECT = 1;
export const GRADE_GREAT = 2;
export const GRADE_GOOD = 3;
export const GRADE_MISS = 4;

export const PULSE_RING_MODE_ORDER = Object.freeze(["easy", "standard", "challenge"]);

export const PULSE_RING_MODES = Object.freeze({
  easy: Object.freeze({
    id: "easy",
    label: "輕鬆",
    bpm: 96,
    totalBeats: 48,
    perfectMs: 68,
    greatMs: 125,
    goodMs: 185,
    syncopationRate: 0.0,
    scoreMult: 0.85,
  }),
  standard: Object.freeze({
    id: "standard",
    label: "標準",
    bpm: 120,
    totalBeats: 64,
    perfectMs: 52,
    greatMs: 100,
    goodMs: 155,
    syncopationRate: 0.25,
    scoreMult: 1.0,
  }),
  challenge: Object.freeze({
    id: "challenge",
    label: "挑戰",
    bpm: 144,
    totalBeats: 80,
    perfectMs: 40,
    greatMs: 82,
    goodMs: 132,
    syncopationRate: 0.45,
    scoreMult: 1.25,
  }),
});

export function normalizePulseRingMode(mode) {
  return Object.prototype.hasOwnProperty.call(PULSE_RING_MODES, mode) ? mode : "standard";
}

export function clampOffsetMs(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-150, Math.min(150, Math.round(n)));
}

export function beatToAngle(beat) {
  return ((beat % 4) + 4) % 4 * (Math.PI * 0.5) - Math.PI * 0.5;
}

export class PulseRingEngine {
  constructor({ mode = "standard", seed = 2026081 } = {}) {
    this.mode = normalizePulseRingMode(mode);
    this._baseSeed = (seed >>> 0) || 2026081;
    this._seed = this._baseSeed;

    // Pre-allocated zero-GC TypedArray chart storage
    this.nodeBeat = new Float32Array(MAX_NODES);
    this.nodeTime = new Float32Array(MAX_NODES);
    this.nodeAngle = new Float32Array(MAX_NODES);
    this.nodeKind = new Uint8Array(MAX_NODES);
    this.nodeState = new Uint8Array(MAX_NODES);
    this.nodeCount = 0;

    this.reset(this.mode, this._baseSeed);
  }

  _rand() {
    let t = (this._seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  getModeConfig() {
    return PULSE_RING_MODES[this.mode];
  }

  setMode(mode, seed = this._baseSeed) {
    this.mode = normalizePulseRingMode(mode);
    this.reset(this.mode, seed);
  }

  reset(mode = this.mode, seed = this._baseSeed) {
    this.mode = normalizePulseRingMode(mode);
    this._baseSeed = (seed >>> 0) || 2026081;
    this._seed = this._baseSeed ^ (this.mode.length * 0x9e3779b1);

    const cfg = PULSE_RING_MODES[this.mode];
    this.bpm = cfg.bpm;
    this.secPerBeat = 60 / cfg.bpm;
    this.totalBeats = cfg.totalBeats;
    this.durationSec = (LEAD_IN_BEATS + cfg.totalBeats + LEAD_OUT_BEATS) * this.secPerBeat;

    this.status = STATUS_READY;
    this.elapsedSec = 0;
    this.currentBeat = 0;
    this.lastQuarterBeat = -1;
    this.lastEighthBeat = -1;

    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.perfectCount = 0;
    this.greatCount = 0;
    this.goodCount = 0;
    this.missCount = 0;
    this.resolvedCount = 0;
    this.nextNodeIdx = 0;

    this.lastGrade = GRADE_NONE;
    this.lastDeltaMs = 0;
    this.lastJudgeTimer = 0;
    this.ringPulse = 0;

    // Build deterministic musical phrase chart (zero allocation)
    this.nodeBeat.fill(0);
    this.nodeTime.fill(0);
    this.nodeAngle.fill(0);
    this.nodeKind.fill(NODE_SINGLE);
    this.nodeState.fill(NODE_PENDING);

    let n = 0;
    const endBeat = LEAD_IN_BEATS + cfg.totalBeats;
    for (let b = LEAD_IN_BEATS; b < endBeat && n < MAX_NODES; b++) {
      const barBeat = (b - LEAD_IN_BEATS) % 4;
      const barIdx = Math.floor((b - LEAD_IN_BEATS) / 4);
      // Rest on beat 3 of every 4th phrase bar to create musical breathing room
      if (barIdx % 4 === 3 && barBeat === 3) continue;

      this.nodeBeat[n] = b;
      this.nodeTime[n] = b * this.secPerBeat;
      this.nodeAngle[n] = beatToAngle(b);
      this.nodeKind[n] = NODE_SINGLE;
      this.nodeState[n] = NODE_PENDING;
      n++;

      // Optional 8th-note double tap on upbeat (barBeat 1 or 3) based on tier syncopationRate
      if (
        cfg.syncopationRate > 0 &&
        (barBeat === 1 || barBeat === 3) &&
        n < MAX_NODES &&
        b + 0.5 < endBeat &&
        this._rand() < cfg.syncopationRate
      ) {
        this.nodeBeat[n] = b + 0.5;
        this.nodeTime[n] = (b + 0.5) * this.secPerBeat;
        this.nodeAngle[n] = beatToAngle(b + 0.5);
        this.nodeKind[n] = NODE_DOUBLE;
        this.nodeState[n] = NODE_PENDING;
        n++;
      }
    }
    this.nodeCount = n;
  }

  start() {
    if (this.status === STATUS_FINISHED) {
      this.reset(this.mode, this._baseSeed);
    }
    this.status = STATUS_PLAYING;
    return true;
  }

  getPointerAngle() {
    return beatToAngle(this.currentBeat);
  }

  getAccuracy() {
    if (this.resolvedCount <= 0) return 100;
    const weighted =
      this.perfectCount * 1.0 +
      this.greatCount * 0.75 +
      this.goodCount * 0.45;
    return Math.round((weighted / this.resolvedCount) * 100);
  }

  getRank() {
    const acc = this.getAccuracy();
    if (acc >= 95 && this.missCount === 0) return "S";
    if (acc >= 88) return "A";
    if (acc >= 75) return "B";
    return "C";
  }

  /**
   * Advance simulation monotonically.
   * Returns a bitmask: bit 0 = quarter beat fired, bit 1 = eighth beat fired, bit 2 = auto-miss occurred, bit 3 = finished.
   */
  step(rawDt, audioOffsetMs = 0) {
    const dt = Math.min(0.05, Math.max(0, Number(rawDt) || 0));
    if (this.lastJudgeTimer > 0) {
      this.lastJudgeTimer = Math.max(0, this.lastJudgeTimer - dt);
    }
    if (this.ringPulse > 0) {
      this.ringPulse = Math.max(0, this.ringPulse - dt * 4.5);
    }

    if (this.status !== STATUS_PLAYING) return 0;

    let flags = 0;
    this.elapsedSec += dt;
    this.currentBeat = this.elapsedSec / this.secPerBeat;

    const qBeat = Math.floor(this.currentBeat);
    if (qBeat > this.lastQuarterBeat) {
      this.lastQuarterBeat = qBeat;
      this.ringPulse = 1.0;
      flags |= 1;
    }

    const eBeat = Math.floor(this.currentBeat * 2);
    if (eBeat > this.lastEighthBeat) {
      this.lastEighthBeat = eBeat;
      flags |= 2;
    }

    const cfg = PULSE_RING_MODES[this.mode];
    const goodSec = cfg.goodMs / 1000;
    const judgeSec = this.elapsedSec - clampOffsetMs(audioOffsetMs) / 1000;

    // Auto-miss overdue pending nodes
    while (this.nextNodeIdx < this.nodeCount) {
      const idx = this.nextNodeIdx;
      if (this.nodeState[idx] !== NODE_PENDING) {
        this.nextNodeIdx++;
        continue;
      }
      if (judgeSec - this.nodeTime[idx] > goodSec) {
        this.nodeState[idx] = NODE_MISSED;
        this.missCount++;
        this.resolvedCount++;
        this.combo = 0;
        this.lastGrade = GRADE_MISS;
        this.lastDeltaMs = Math.round((judgeSec - this.nodeTime[idx]) * 1000);
        this.lastJudgeTimer = 0.55;
        this.nextNodeIdx++;
        flags |= 4;
      } else {
        break;
      }
    }

    if (this.elapsedSec >= this.durationSec || (this.resolvedCount >= this.nodeCount && this.elapsedSec >= this.nodeTime[Math.max(0, this.nodeCount - 1)] + this.secPerBeat * 1.5)) {
      this.status = STATUS_FINISHED;
      flags |= 8;
    }

    return flags;
  }

  /**
   * Evaluate a player tap at current elapsedSec with audioOffsetMs compensation.
   * Returns grade constant (GRADE_NONE if outside window / not playing).
   */
  tap(audioOffsetMs = 0) {
    if (this.status === STATUS_READY) {
      this.start();
      return GRADE_NONE;
    }
    if (this.status !== STATUS_PLAYING) return GRADE_NONE;

    const cfg = PULSE_RING_MODES[this.mode];
    const judgeSec = this.elapsedSec - clampOffsetMs(audioOffsetMs) / 1000;

    let bestIdx = -1;
    let bestAbsMs = Infinity;
    let bestSignedMs = 0;

    for (let i = this.nextNodeIdx; i < this.nodeCount; i++) {
      if (this.nodeState[i] !== NODE_PENDING) continue;
      const signedMs = (judgeSec - this.nodeTime[i]) * 1000;
      const absMs = Math.abs(signedMs);
      if (absMs < bestAbsMs) {
        bestAbsMs = absMs;
        bestSignedMs = signedMs;
        bestIdx = i;
      }
      // Since nodeTime is sorted ascending, stop once far in the future
      if (signedMs < -cfg.goodMs - 80) break;
    }

    if (bestIdx < 0 || bestAbsMs > cfg.goodMs) {
      return GRADE_NONE;
    }

    let grade = GRADE_GOOD;
    let basePts = 400;
    if (bestAbsMs <= cfg.perfectMs) {
      grade = GRADE_PERFECT;
      basePts = 1000;
      this.perfectCount++;
    } else if (bestAbsMs <= cfg.greatMs) {
      grade = GRADE_GREAT;
      basePts = 700;
      this.greatCount++;
    } else {
      this.goodCount++;
    }

    this.nodeState[bestIdx] = NODE_HIT;
    this.resolvedCount++;
    this.combo++;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;

    const comboMult = 1 + Math.min(1.5, Math.floor(this.combo / 8) * 0.25);
    this.score += Math.round(basePts * comboMult * cfg.scoreMult);

    this.lastGrade = grade;
    this.lastDeltaMs = Math.round(bestSignedMs);
    this.lastJudgeTimer = 0.6;
    this.ringPulse = 1.0;

    while (this.nextNodeIdx < this.nodeCount && this.nodeState[this.nextNodeIdx] !== NODE_PENDING) {
      this.nextNodeIdx++;
    }

    return grade;
  }
}
