/**
 * Dream 2.0 — ECHO PULSE Headless Musical Memory Engine
 * Zero external dependencies, zero-GC fixed Uint8Array(64) sequence buffer,
 * strict input lock during demo/transitions, 3-heart forgiveness with replay,
 * generous timing floors for universal readability, and deterministic PRNG support.
 */

export const PAD_COUNT = 4;
export const MAX_SEQ = 64;
export const MAX_LIVES = 3;

export const STATE_DEMO = 1;
export const STATE_INPUT = 2;
export const STATE_ROUND_CLEAR = 3;
export const STATE_MISTAKE = 4;
export const STATE_GAME_OVER = 5;

// Zero-alloc event bitmask
export const EVT_NONE = 0;
export const EVT_DEMO_PAD = 1 << 0;
export const EVT_INPUT_OK = 1 << 1;
export const EVT_ROUND_CLEAR = 1 << 2;
export const EVT_MISTAKE = 1 << 3;
export const EVT_GAME_OVER = 1 << 4;
export const EVT_BEAT_PULSE = 1 << 5;

export const FLOOR_LIT_SEC = 0.26;
export const FLOOR_GAP_SEC = 0.11;

const MAX_STEP_DT = 0.05;
const DEMO_LEAD_IN = 0.42;
const ROUND_CLEAR_HOLD = 0.62;
const MISTAKE_HOLD = 0.72;

// Quadruple-coded pads: high-contrast color + distinct geometry + numeral + pentatonic MIDI (C5, D5, E5, G5)
export const ECHO_PADS = Object.freeze([
  { id: 0, label: "1", shape: "circle",   midi: 72, base: "#123447", lit: "#38bdf8", rim: "#7dd3fc" },
  { id: 1, label: "2", shape: "triangle", midi: 74, base: "#3a1c47", lit: "#e879f9", rim: "#f0abfc" },
  { id: 2, label: "3", shape: "diamond",  midi: 76, base: "#143b2a", lit: "#4ade80", rim: "#86efac" },
  { id: 3, label: "4", shape: "square",   midi: 79, base: "#452d12", lit: "#fbbf24", rim: "#fde68a" },
]);

export function makeMulberry32(seed = 0x51a7f3) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class EchoPulseEngine {
  constructor(rng = null) {
    this._rng = typeof rng === "function" ? rng : makeMulberry32(0x51a7f3);

    // Pre-allocated fixed-capacity buffers (never reallocated on reset)
    this.sequence = new Uint8Array(MAX_SEQ);
    this.tileGlow = new Float32Array(PAD_COUNT);
    this.tileScale = new Float32Array(PAD_COUNT);

    this.reset();
  }

  _nextPad() {
    const val = Math.floor(this._rng() * PAD_COUNT);
    return Math.max(0, Math.min(PAD_COUNT - 1, val));
  }

  getDemoLitSec(comfortMode = false) {
    const raw = 0.48 - (this.round - 1) * 0.016;
    const floor = comfortMode ? 0.34 : FLOOR_LIT_SEC;
    return raw < floor ? floor : raw;
  }

  getDemoGapSec(comfortMode = false) {
    const raw = 0.2 - (this.round - 1) * 0.006;
    const floor = comfortMode ? 0.16 : FLOOR_GAP_SEC;
    return raw < floor ? floor : raw;
  }

  getGrooveLevel() {
    if (this.round >= 9) return 3;
    if (this.round >= 6) return 2;
    if (this.round >= 3) return 1;
    return 0;
  }

  reset(newRng = null) {
    if (typeof newRng === "function") this._rng = newRng;

    this.sequence.fill(0);
    this.tileGlow.fill(0);
    this.tileScale.fill(1);

    this.round = 1;
    this.seqLen = 1;
    this.sequence[0] = this._nextPad();

    this.state = STATE_DEMO;
    this.demoIdx = 0;
    this.demoPhase = 1; // 1 = waiting gap/lead-in, 0 = pad lit
    this.inputIdx = 0;
    this.timer = DEMO_LEAD_IN;

    this.lives = MAX_LIVES;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.correctInputs = 0;
    this.totalInputs = 0;
    this.roundsCleared = 0;
    this.lastPad = -1;
    this.expectedPad = -1;

    this.beatAccum = 0;
    this.beatStep = 0;
    this.paused = false;
  }

  _pulsePad(padIdx) {
    this.tileGlow[padIdx] = 1.0;
    this.tileScale[padIdx] = 1.08;
    this.lastPad = padIdx;
  }

  pressTile(padIdx) {
    // Strict input lock: ignore any press outside STATE_INPUT or while paused
    if (this.paused || this.state !== STATE_INPUT) return EVT_NONE;
    if (padIdx < 0 || padIdx >= PAD_COUNT) return EVT_NONE;

    this._pulsePad(padIdx);
    this.totalInputs += 1;

    const expected = this.sequence[this.inputIdx];
    if (padIdx !== expected) {
      this.expectedPad = expected;
      this.combo = 0;
      this.lives = Math.max(0, this.lives - 1);
      if (this.lives <= 0) {
        this.state = STATE_GAME_OVER;
        return EVT_MISTAKE | EVT_GAME_OVER;
      }
      // Gentle forgiveness: hold mistake cue, then replay current sequence
      this.state = STATE_MISTAKE;
      this.timer = MISTAKE_HOLD;
      return EVT_MISTAKE;
    }

    this.correctInputs += 1;
    this.combo += 1;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.score += 20 + this.round * 10 + Math.min(this.combo, 12) * 5;
    this.inputIdx += 1;

    if (this.inputIdx >= this.seqLen) {
      this.roundsCleared += 1;
      this.score += 50 * this.round;
      if (this.seqLen >= MAX_SEQ) {
        this.state = STATE_GAME_OVER;
        return EVT_INPUT_OK | EVT_ROUND_CLEAR | EVT_GAME_OVER;
      }
      this.state = STATE_ROUND_CLEAR;
      this.timer = ROUND_CLEAR_HOLD;
      return EVT_INPUT_OK | EVT_ROUND_CLEAR;
    }

    return EVT_INPUT_OK;
  }

  step(rawDt, comfortMode = false) {
    if (this.paused) return EVT_NONE;
    const dt = Number.isFinite(rawDt) ? Math.min(MAX_STEP_DT, Math.max(0, rawDt)) : 0;
    if (dt <= 0) return EVT_NONE;

    let evt = EVT_NONE;

    // Smooth visual decay (zero allocation)
    const glowDecay = dt * (comfortMode ? 2.8 : 3.6);
    const scaleLerp = Math.min(1, dt * 12);
    for (let i = 0; i < PAD_COUNT; i++) {
      const g = this.tileGlow[i] - glowDecay;
      this.tileGlow[i] = g > 0 ? g : 0;
      this.tileScale[i] += (1 - this.tileScale[i]) * scaleLerp;
    }

    // Dynamic groove pulse during active play
    if (this.state !== STATE_GAME_OVER) {
      const bpm = 96 + this.getGrooveLevel() * 6;
      const beatInterval = 60 / bpm / 2; // 8th note pulse
      this.beatAccum += dt;
      if (this.beatAccum >= beatInterval) {
        this.beatAccum -= beatInterval;
        this.beatStep = (this.beatStep + 1) & 15;
        evt |= EVT_BEAT_PULSE;
      }
    }

    if (this.state === STATE_DEMO) {
      this.timer -= dt;
      if (this.timer <= 0) {
        if (this.demoPhase === 1) {
          const pad = this.sequence[this.demoIdx];
          this._pulsePad(pad);
          this.demoPhase = 0;
          this.timer = this.getDemoLitSec(comfortMode);
          evt |= EVT_DEMO_PAD;
        } else {
          this.demoIdx += 1;
          if (this.demoIdx >= this.seqLen) {
            this.state = STATE_INPUT;
            this.inputIdx = 0;
          } else {
            this.demoPhase = 1;
            this.timer = this.getDemoGapSec(comfortMode);
          }
        }
      }
    } else if (this.state === STATE_ROUND_CLEAR) {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.round += 1;
        this.sequence[this.seqLen] = this._nextPad();
        this.seqLen += 1;
        this.demoIdx = 0;
        this.demoPhase = 1;
        this.timer = DEMO_LEAD_IN;
        this.state = STATE_DEMO;
      }
    } else if (this.state === STATE_MISTAKE) {
      this.timer -= dt;
      if (this.timer <= 0) {
        // Replay exact same sequence cleanly without losing round progress
        this.demoIdx = 0;
        this.demoPhase = 1;
        this.inputIdx = 0;
        this.expectedPad = -1;
        this.timer = DEMO_LEAD_IN;
        this.state = STATE_DEMO;
      }
    }

    return evt;
  }

  getAccuracy() {
    if (this.totalInputs === 0) return 100;
    return Math.max(0, Math.min(100, Math.round((this.correctInputs / this.totalInputs) * 100)));
  }

  getRank() {
    if (this.roundsCleared >= 10) return "S";
    if (this.roundsCleared >= 7) return "A";
    if (this.roundsCleared >= 4) return "B";
    return "C";
  }

  getSummary() {
    return {
      score: Math.floor(this.score),
      combo: this.maxCombo,
      rank: this.getRank(),
      accuracy: this.getAccuracy(),
      roundsCleared: this.roundsCleared,
    };
  }
}
