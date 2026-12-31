/**
 * Dream 2.0 — ORBIT MERGE Headless 2D Circle Physics & Merge Engine (v2.89.0)
 * Zero external dependencies, fixed-pool zero-GC TypedArray SoA solver,
 * 3-tier objective difficulty (easy / standard / challenge), deterministic
 * mulberry32 PRNG for dailySeed parity, anti-inflation rawScore ranking,
 * 6-substep collision + Baumgarte position correction, triple-merge lock,
 * danger-line grace timer, drop cooldown, and supernova max-tier resolution.
 */

import {
  WORLD_W,
  WORLD_H,
  DROP_Y,
  DANGER_Y,
  DROP_COOLDOWN_SEC,
  DANGER_LIMIT_SEC,
  COMBO_WINDOW_SEC,
  MAX_DROPPABLE_TIER,
  PLANETS,
  MAX_TIER,
  SUPERNOVA_BONUS,
  getMergeMidi,
} from "./planets.js";

export const MAX_BODIES = 128;
const GRAVITY = 1320;
const SUBSTEPS = 6;
const MAX_STEP_DT = 0.05;
const MAX_SPEED = 1150;
const E_BALL = 0.14;
const E_WALL = 0.2;
const V_RESTITUTION_THRESHOLD = 46;
const AIR_DAMP = 0.9982;
const MU_BALL = 0.22;
const MU_WALL = 0.34;
const SLOP = 0.4;
const CORRECT_PCT = 0.46;
const FRESH_GRACE_AGE = 0.65;

export const EVT_MERGE = 1;
export const EVT_SUPERNOVA = 2;
export const EVT_DROP = 3;
export const EVT_GAME_OVER = 4;

export const ORBIT_MERGE_MODE_ORDER = Object.freeze(["easy", "standard", "challenge"]);

export const ORBIT_MERGE_MODES = Object.freeze({
  easy: Object.freeze({
    id: "easy",
    label: "輕鬆",
    dangerLimitSec: 3.6,
    dropCooldownSec: 0.36,
    gravity: 1200,
    maxDroppableTier: 3,
    dropWeightExp: 1.55,
    comboWindowSec: 1.55,
    scoreMult: 0.85,
  }),
  standard: Object.freeze({
    id: "standard",
    label: "標準",
    dangerLimitSec: DANGER_LIMIT_SEC,
    dropCooldownSec: DROP_COOLDOWN_SEC,
    gravity: GRAVITY,
    maxDroppableTier: MAX_DROPPABLE_TIER,
    dropWeightExp: 1.35,
    comboWindowSec: COMBO_WINDOW_SEC,
    scoreMult: 1.0,
  }),
  challenge: Object.freeze({
    id: "challenge",
    label: "挑戰",
    dangerLimitSec: 1.7,
    dropCooldownSec: 0.48,
    gravity: 1460,
    maxDroppableTier: MAX_DROPPABLE_TIER,
    dropWeightExp: 1.12,
    comboWindowSec: 1.0,
    scoreMult: 1.25,
  }),
});

export function normalizeOrbitMergeMode(mode) {
  return typeof mode === "string" && Object.prototype.hasOwnProperty.call(ORBIT_MERGE_MODES, mode)
    ? mode
    : "standard";
}

export function makeMulberry32(seed = 2026) {
  let a = (Number(seed) >>> 0) || 1;
  return function nextRand() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function computeOrbitMergeRank(rawScore, maxTierReached = 0) {
  if (rawScore >= 3000 || maxTierReached >= 8) return "S";
  if (rawScore >= 1400 || maxTierReached >= 6) return "A";
  if (rawScore >= 500 || maxTierReached >= 4) return "B";
  return "C";
}

export class OrbitMergeEngine {
  constructor(rngOrOpts = Math.random, options = {}) {
    let initialRng = Math.random;
    let initialMode = "standard";

    if (typeof rngOrOpts === "function") {
      initialRng = rngOrOpts;
      initialMode = options?.mode;
    } else if (rngOrOpts && typeof rngOrOpts === "object") {
      if (typeof rngOrOpts.rng === "function") {
        initialRng = rngOrOpts.rng;
      } else if (Number.isFinite(rngOrOpts.seed)) {
        initialRng = makeMulberry32(rngOrOpts.seed);
      }
      initialMode = rngOrOpts.mode;
    }

    this._rng = initialRng;
    this.mode = normalizeOrbitMergeMode(initialMode);
    this.modeSpec = ORBIT_MERGE_MODES[this.mode];

    // Pre-allocated SoA entity pool (zero GC during gameplay)
    this.active = new Uint8Array(MAX_BODIES);
    this.tier = new Uint8Array(MAX_BODIES);
    this.settled = new Uint8Array(MAX_BODIES);
    this.merging = new Uint8Array(MAX_BODIES);
    this.x = new Float32Array(MAX_BODIES);
    this.y = new Float32Array(MAX_BODIES);
    this.vx = new Float32Array(MAX_BODIES);
    this.vy = new Float32Array(MAX_BODIES);
    this.r = new Float32Array(MAX_BODIES);
    this.invM = new Float32Array(MAX_BODIES);
    this.age = new Float32Array(MAX_BODIES);
    this.squash = new Float32Array(MAX_BODIES); // 0..1 pop animation

    // Pre-allocated merge pair buffer (prevents index mutation mid-loop)
    this._pairA = new Int16Array(64);
    this._pairB = new Int16Array(64);
    this._pairCount = 0;

    // Pre-allocated event ring for renderer / audio consumption
    this.evtType = new Uint8Array(32);
    this.evtX = new Float32Array(32);
    this.evtY = new Float32Array(32);
    this.evtTier = new Uint8Array(32);
    this.evtCombo = new Uint8Array(32);
    this.evtMidi = new Uint8Array(32);
    this.evtScore = new Int32Array(32);
    this.evtCount = 0;

    this.reset();
  }

  setMode(mode, nextRng = null) {
    this.mode = normalizeOrbitMergeMode(mode);
    this.modeSpec = ORBIT_MERGE_MODES[this.mode];
    this.reset(nextRng);
  }

  reset(nextRng = null) {
    if (typeof nextRng === "function") {
      this._rng = nextRng;
    } else if (Number.isFinite(nextRng)) {
      this._rng = makeMulberry32(nextRng);
    }

    this.active.fill(0);
    this.settled.fill(0);
    this.merging.fill(0);
    this.evtCount = 0;

    this.bodyCount = 0;
    this.rawScore = 0;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.comboTimer = 0;
    this.maxTierReached = 0;
    this.dropCount = 0;

    this.aimX = WORLD_W * 0.5;
    this.cooldown = 0;
    this.dangerTimer = 0;
    this.gameOver = false;
    this.paused = false;

    // Guaranteed first 2 drops are Tier 0 so every player hears a merge chime in < 3s
    this.currentTier = 0;
    this.nextTier = 0;
  }

  _rollNextTier() {
    if (this.dropCount < 2) return 0;
    const cap = Math.min(this.modeSpec.maxDroppableTier, Math.max(2, this.maxTierReached + 1));
    const u = this._rng();
    // Weighted toward smaller planets for satisfying stacking
    const weighted = Math.floor(Math.pow(u, this.modeSpec.dropWeightExp) * (cap + 1));
    return Math.max(0, Math.min(cap, weighted));
  }

  _pushEvent(type, x, y, tier, combo, midi, score) {
    if (this.evtCount >= this.evtType.length) return;
    const idx = this.evtCount++;
    this.evtType[idx] = type;
    this.evtX[idx] = x;
    this.evtY[idx] = y;
    this.evtTier[idx] = tier;
    this.evtCombo[idx] = combo;
    this.evtMidi[idx] = midi;
    this.evtScore[idx] = score;
  }

  clearEvents() {
    this.evtCount = 0;
  }

  setAimX(worldX) {
    const rad = PLANETS[this.currentTier].r;
    const clamped = Number.isFinite(worldX) ? worldX : WORLD_W * 0.5;
    this.aimX = Math.max(rad, Math.min(WORLD_W - rad, clamped));
  }

  spawnBody(tierIdx, px, py, vx = 0, vy = 0, isSettled = 0) {
    let slot = -1;
    for (let i = 0; i < MAX_BODIES; i++) {
      if (!this.active[i]) {
        slot = i;
        break;
      }
    }
    if (slot === -1) return -1;

    const p = PLANETS[tierIdx];
    const rad = p.r;
    const clampedX = Math.max(rad, Math.min(WORLD_W - rad, px));
    const clampedY = Math.min(WORLD_H - rad, py);

    this.active[slot] = 1;
    this.tier[slot] = tierIdx;
    this.settled[slot] = isSettled;
    this.merging[slot] = 0;
    this.x[slot] = clampedX;
    this.y[slot] = clampedY;
    this.vx[slot] = vx;
    this.vy[slot] = vy;
    this.r[slot] = rad;
    this.invM[slot] = 100 / (rad * rad);
    this.age[slot] = isSettled ? FRESH_GRACE_AGE + 0.1 : 0;
    this.squash[slot] = 1.0;

    this.bodyCount += 1;
    if (tierIdx > this.maxTierReached) this.maxTierReached = tierIdx;
    return slot;
  }

  _removeBody(slot) {
    if (!this.active[slot]) return;
    this.active[slot] = 0;
    this.merging[slot] = 0;
    this.bodyCount = Math.max(0, this.bodyCount - 1);
  }

  drop(atX = this.aimX) {
    if (this.gameOver || this.paused || this.cooldown > 0) return -1;
    this.setAimX(atX);
    const tierIdx = this.currentTier;
    const slot = this.spawnBody(tierIdx, this.aimX, DROP_Y, 0, 25, 0);
    if (slot === -1) return -1;

    this.dropCount += 1;
    this.cooldown = this.modeSpec.dropCooldownSec;
    this.currentTier = this.nextTier;
    this.nextTier = this._rollNextTier();
    this.setAimX(this.aimX);

    this._pushEvent(EVT_DROP, this.x[slot], this.y[slot], tierIdx, 0, 0, 0);
    return slot;
  }

  step(rawDt) {
    if (this.gameOver || this.paused) return;
    const dt = Math.min(MAX_STEP_DT, Math.max(0, Number.isFinite(rawDt) ? rawDt : 0));
    if (dt <= 0) return;

    if (this.cooldown > 0) {
      this.cooldown = Math.max(0, this.cooldown - dt);
    }

    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0) this.combo = 0;
    }

    const subDt = dt / SUBSTEPS;

    for (let s = 0; s < SUBSTEPS; s++) {
      this._integrateAndClamp(subDt);
      this._solveCollisions();
      this._resolveMerges();
    }

    // Age, squash decay & danger-line grace timer
    let anyOverDanger = false;
    for (let i = 0; i < MAX_BODIES; i++) {
      if (!this.active[i]) continue;
      this.age[i] += dt;
      if (this.squash[i] > 0) {
        this.squash[i] = Math.max(0, this.squash[i] - dt * 4.5);
      }
      if (this.age[i] >= FRESH_GRACE_AGE) {
        this.settled[i] = 1;
      }
      if (this.settled[i] && this.y[i] - this.r[i] < DANGER_Y) {
        anyOverDanger = true;
      }
    }

    if (anyOverDanger) {
      this.dangerTimer += dt;
      if (this.dangerTimer >= this.modeSpec.dangerLimitSec) {
        this.gameOver = true;
        this._pushEvent(EVT_GAME_OVER, WORLD_W * 0.5, DANGER_Y, this.maxTierReached, this.maxCombo, 0, this.score);
      }
    } else {
      this.dangerTimer = Math.max(0, this.dangerTimer - dt * 2.2);
    }
  }

  _integrateAndClamp(subDt) {
    // Frame-rate-independent damping calibrated to 60Hz * 6 substeps = 360 substeps/s
    const stepScale = subDt * 360;
    const airDamp = Math.pow(AIR_DAMP, stepScale);
    const floorDamp = Math.pow(0.6, stepScale);
    const gravity = this.modeSpec.gravity;
    for (let i = 0; i < MAX_BODIES; i++) {
      if (!this.active[i]) continue;

      let vx = this.vx[i] * airDamp;
      let vy = (this.vy[i] + gravity * subDt) * airDamp;

      const spSq = vx * vx + vy * vy;
      if (spSq > MAX_SPEED * MAX_SPEED) {
        const inv = MAX_SPEED / Math.sqrt(spSq);
        vx *= inv;
        vy *= inv;
      }

      let x = this.x[i] + vx * subDt;
      let y = this.y[i] + vy * subDt;
      const rad = this.r[i];

      // Left / Right wall clamping
      if (x < rad) {
        x = rad;
        if (vx < 0) vx = Math.abs(vx) > V_RESTITUTION_THRESHOLD ? -vx * E_WALL : 0;
        vy *= 1 - MU_WALL * subDt * 6;
      } else if (x > WORLD_W - rad) {
        x = WORLD_W - rad;
        if (vx > 0) vx = Math.abs(vx) > V_RESTITUTION_THRESHOLD ? -vx * E_WALL : 0;
        vy *= 1 - MU_WALL * subDt * 6;
      }

      // Floor clamping
      if (y > WORLD_H - rad) {
        y = WORLD_H - rad;
        this.settled[i] = 1;
        if (vy > 0) {
          vy = vy > V_RESTITUTION_THRESHOLD ? -vy * E_WALL : 0;
        }
        vx *= 1 - MU_WALL * subDt * 10;
        if (vx * vx + vy * vy < 20) {
          vx *= floorDamp;
          vy *= floorDamp;
        }
      }

      this.x[i] = x;
      this.y[i] = y;
      this.vx[i] = vx;
      this.vy[i] = vy;
    }
  }

  _solveCollisions() {
    this._pairCount = 0;

    for (let i = 0; i < MAX_BODIES; i++) {
      if (!this.active[i]) continue;
      for (let j = i + 1; j < MAX_BODIES; j++) {
        if (!this.active[j]) continue;

        const dx = this.x[j] - this.x[i];
        const dy = this.y[j] - this.y[i];
        const minDist = this.r[i] + this.r[j];
        const distSq = dx * dx + dy * dy;

        if (distSq >= minDist * minDist) continue;

        // Touching marks both as settled (prevents fresh drop from floating forever)
        this.settled[i] = 1;
        this.settled[j] = 1;

        // Same-tier merge queue (strictly locked to max 1 merge per body per substep)
        if (this.tier[i] === this.tier[j] && !this.merging[i] && !this.merging[j]) {
          if (this._pairCount < this._pairA.length) {
            this.merging[i] = 1;
            this.merging[j] = 1;
            this._pairA[this._pairCount] = i;
            this._pairB[this._pairCount] = j;
            this._pairCount += 1;
          }
          continue;
        }

        const dist = distSq > 1e-6 ? Math.sqrt(distSq) : 0.001;
        const nx = dx / dist;
        const ny = dy / dist;
        const pen = minDist - dist;

        const invMa = this.invM[i];
        const invMb = this.invM[j];
        const invSum = invMa + invMb;
        if (invSum <= 0) continue;

        // Baumgarte position correction with slop
        const corr = (Math.max(pen - SLOP, 0) / invSum) * CORRECT_PCT;
        this.x[i] -= nx * corr * invMa;
        this.y[i] -= ny * corr * invMa;
        this.x[j] += nx * corr * invMb;
        this.y[j] += ny * corr * invMb;

        // Relative velocity along normal
        const rvx = this.vx[j] - this.vx[i];
        const rvy = this.vy[j] - this.vy[i];
        const vn = rvx * nx + rvy * ny;
        if (vn >= 0) continue;

        const e = vn < -V_RESTITUTION_THRESHOLD ? E_BALL : 0;
        const jImp = (-(1 + e) * vn) / invSum;
        const impX = jImp * nx;
        const impY = jImp * ny;

        this.vx[i] -= impX * invMa;
        this.vy[i] -= impY * invMa;
        this.vx[j] += impX * invMb;
        this.vy[j] += impY * invMb;

        // Tangential friction
        const tx = -ny;
        const ty = nx;
        const vt = rvx * tx + rvy * ty;
        let jt = -vt / invSum;
        const maxJt = jImp * MU_BALL;
        if (jt > maxJt) jt = maxJt;
        else if (jt < -maxJt) jt = -maxJt;

        this.vx[i] -= jt * tx * invMa;
        this.vy[i] -= jt * ty * invMa;
        this.vx[j] += jt * tx * invMb;
        this.vy[j] += jt * ty * invMb;
      }
    }
  }

  _resolveMerges() {
    for (let p = 0; p < this._pairCount; p++) {
      const a = this._pairA[p];
      const b = this._pairB[p];
      if (!this.active[a] || !this.active[b]) continue;

      const t = this.tier[a];
      const mx = (this.x[a] + this.x[b]) * 0.5;
      const my = (this.y[a] + this.y[b]) * 0.5;
      const mvx = (this.vx[a] + this.vx[b]) * 0.35;
      const mvy = Math.min(-45, (this.vy[a] + this.vy[b]) * 0.35);

      this._removeBody(a);
      this._removeBody(b);

      this.combo = Math.min(12, this.combo + 1);
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      this.comboTimer = this.modeSpec.comboWindowSec;
      const comboMult = 1 + Math.min(this.combo - 1, 8) * 0.25;

      if (t >= MAX_TIER) {
        // Max-tier supernova annihilation: clears space + massive bonus + gentle radial wave
        const rawGain = Math.round(SUPERNOVA_BONUS * comboMult);
        const gain = Math.round(rawGain * this.modeSpec.scoreMult);
        this.rawScore += rawGain;
        this.score += gain;
        this._applySupernovaPush(mx, my);
        this._pushEvent(EVT_SUPERNOVA, mx, my, MAX_TIER, this.combo, getMergeMidi(MAX_TIER, this.combo), gain);
      } else {
        const nextTier = t + 1;
        const rawGain = Math.round(PLANETS[nextTier].score * comboMult);
        const gain = Math.round(rawGain * this.modeSpec.scoreMult);
        this.rawScore += rawGain;
        this.score += gain;
        this.spawnBody(nextTier, mx, my, mvx, mvy, 1);
        this._pushEvent(EVT_MERGE, mx, my, nextTier, this.combo, getMergeMidi(nextTier, this.combo), gain);
      }
    }
    this._pairCount = 0;
  }

  _applySupernovaPush(cx, cy) {
    const radius = 250;
    for (let i = 0; i < MAX_BODIES; i++) {
      if (!this.active[i]) continue;
      const dx = this.x[i] - cx;
      const dy = this.y[i] - cy;
      const d = Math.hypot(dx, dy);
      if (d <= 1 || d > radius) continue;
      const strength = (1 - d / radius) * 320;
      this.vx[i] += (dx / d) * strength;
      this.vy[i] += (dy / d) * strength - 80;
    }
  }

  getRank() {
    return computeOrbitMergeRank(this.rawScore, this.maxTierReached);
  }

  getSummary() {
    return {
      score: this.score,
      rawScore: this.rawScore,
      combo: this.maxCombo,
      rank: this.getRank(),
      accuracy: Math.min(100, Math.round(((this.maxTierReached + 1) / PLANETS.length) * 100)),
      maxTier: this.maxTierReached,
      trackId: this.mode,
    };
  }
}
