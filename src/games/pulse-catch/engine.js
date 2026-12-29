/**
 * Dream 2.0 — PULSE CATCH Pure ESM Headless Engine
 * Zero external dependencies, zero-GC preallocated TypedArray SoA item pool,
 * 120Hz fixed-timestep accumulator (60Hz/120Hz frame-rate invariant),
 * mathematical reachability fairness guard, decoupled 1D catcher physics,
 * dual-coded Star / Gold / Hazard items, center-core PERFECT bonus, and Test 58 pause states.
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const PLAY_TOP = 166;
export const CATCHER_Y = 526;
export const CATCHER_H = 14;
export const CATCHER_BASE_W = 80;
export const CATCHER_MIN_W = 62;
export const PERFECT_HALF_W = 15;
export const MISS_Y = CATCHER_Y + 34;

export const MAX_ITEMS = 32;
export const MAX_LIVES = 3;
export const MAX_PADDLE_SPEED = 420;
export const FIXED_DT = 1 / 120;
export const MAX_SUBSTEPS = 6;

export const STATUS_READY = 0;
export const STATUS_PLAYING = 1;
export const STATUS_PAUSED = 2;
export const STATUS_OVER = 3;

export const KIND_NONE = 0;
export const KIND_STAR = 1;
export const KIND_GOLD = 2;
export const KIND_HAZARD = 3;

export const EVT_NONE = 0;
export const EVT_CATCH = 1 << 0;
export const EVT_PERFECT = 1 << 1;
export const EVT_GOLD = 1 << 2;
export const EVT_HAZARD = 1 << 3;
export const EVT_MISS = 1 << 4;
export const EVT_GAME_OVER = 1 << 5;
export const EVT_BEAT = 1 << 6;

export function makeMulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class PulseCatchEngine {
  constructor({ rng = Math.random } = {}) {
    this.rng = typeof rng === "function" ? rng : Math.random;

    // Preallocated zero-GC TypedArray SoA pools
    this.itemActive = new Uint8Array(MAX_ITEMS);
    this.itemKind = new Uint8Array(MAX_ITEMS);
    this.itemX = new Float32Array(MAX_ITEMS);
    this.itemY = new Float32Array(MAX_ITEMS);
    this.itemVy = new Float32Array(MAX_ITEMS);
    this.itemR = new Float32Array(MAX_ITEMS);
    this.itemPhase = new Float32Array(MAX_ITEMS);

    this.reset();
  }

  _rand() {
    const v = this.rng();
    return Number.isFinite(v) ? Math.min(0.9999999, Math.max(0, v)) : 0.5;
  }

  reset({ rng = null, startPlaying = false } = {}) {
    if (typeof rng === "function") this.rng = rng;

    this.itemActive.fill(0);
    this.itemKind.fill(KIND_NONE);
    this.itemX.fill(0);
    this.itemY.fill(0);
    this.itemVy.fill(0);
    this.itemR.fill(0);
    this.itemPhase.fill(0);

    this.status = startPlaying ? STATUS_PLAYING : STATUS_READY;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.caughtCount = 0;
    this.perfectCount = 0;
    this.missedCount = 0;
    this.lives = MAX_LIVES;
    this.elapsedSec = 0;

    // Catcher state
    this.catcherX = WORLD_W * 0.5;
    this.catcherW = CATCHER_BASE_W;
    this.targetX = WORLD_W * 0.5;
    this.hasPointerTarget = false;
    this.moveDir = 0; // -1, 0, +1 for keyboard

    // Timers & fairness tracking
    this._accum = 0;
    this._spawnTimer = 0.35;
    this._beatTimer = 0;
    this._beatIndex = 0;
    this.invulnSec = 0;
    this.catchFlash = 0;
    this.lastStarX = WORLD_W * 0.5;
    this.timeSinceLastStar = 1.0;

    // Per-step event outputs
    this.eventFlags = EVT_NONE;
    this.lastEventX = WORLD_W * 0.5;
    this.lastEventY = CATCHER_Y;
    this.lastScoreGain = 0;
  }

  start() {
    if (this.status === STATUS_READY) {
      this.status = STATUS_PLAYING;
    }
  }

  setPaused(paused) {
    if (paused) {
      if (this.status === STATUS_PLAYING) {
        this.status = STATUS_PAUSED;
        this._accum = 0;
        this.moveDir = 0;
        this.hasPointerTarget = false;
        return true;
      }
      return false;
    } else {
      if (this.status === STATUS_PAUSED) {
        this.status = STATUS_PLAYING;
        this._accum = 0;
        return true;
      }
      return false;
    }
  }

  setMoveDir(dir) {
    if (dir < 0) this.moveDir = -1;
    else if (dir > 0) this.moveDir = 1;
    else this.moveDir = 0;
    if (this.moveDir !== 0) {
      this.hasPointerTarget = false;
      if (this.status === STATUS_READY) this.status = STATUS_PLAYING;
    }
  }

  setCatcherX(x) {
    if (!Number.isFinite(x)) return;
    const halfW = this.catcherW * 0.5;
    const clamped = Math.max(halfW + 6, Math.min(WORLD_W - halfW - 6, x));
    this.targetX = clamped;
    this.hasPointerTarget = true;
    if (this.status === STATUS_READY) this.status = STATUS_PLAYING;
    if (this.status === STATUS_PLAYING) {
      this.catcherX = clamped;
    }
  }

  getMultiplier() {
    if (this.combo >= 24) return 4;
    if (this.combo >= 12) return 3;
    if (this.combo >= 5) return 2;
    return 1;
  }

  getSpawnInterval() {
    // Smooth ramp from 0.82s down to 0.38s over 75 seconds
    const t = Math.min(1, this.elapsedSec / 75);
    return 0.82 - 0.44 * t;
  }

  getBaseFallSpeed() {
    // Smooth ramp from 165 px/s up to 315 px/s (always comfortably catchable)
    const t = Math.min(1, this.elapsedSec / 80);
    return 165 + 150 * t;
  }

  _allocSlot() {
    for (let i = 0; i < MAX_ITEMS; i++) {
      if (this.itemActive[i] === 0) return i;
    }
    return -1;
  }

  _spawnItem() {
    const slot = this._allocSlot();
    if (slot < 0) return;

    const rRoll = this._rand();
    // First 6 seconds: zero hazards so player learns catching in 3 seconds
    const hazardChance = this.elapsedSec < 6 ? 0 : Math.min(0.28, 0.14 + (this.elapsedSec / 90) * 0.14);
    const goldChance = this.elapsedSec < 4 ? 0.08 : 0.14;

    let kind = KIND_STAR;
    if (rRoll < hazardChance) {
      kind = KIND_HAZARD;
    } else if (rRoll < hazardChance + goldChance) {
      kind = KIND_GOLD;
    }

    const radius = kind === KIND_GOLD ? 15 : kind === KIND_HAZARD ? 14 : 13;
    const margin = radius + 18;
    const baseSpeed = this.getBaseFallSpeed();
    const interval = this.getSpawnInterval();

    let x = margin + this._rand() * (WORLD_W - margin * 2);

    if (kind === KIND_STAR || kind === KIND_GOLD) {
      // Mathematical reachability fairness invariant:
      // Ensure |x - lastStarX| <= MAX_PADDLE_SPEED * interval * 0.70
      const maxDx = Math.max(72, MAX_PADDLE_SPEED * Math.max(interval, this.timeSinceLastStar) * 0.70);
      const minX = Math.max(margin, this.lastStarX - maxDx);
      const maxX = Math.min(WORLD_W - margin, this.lastStarX + maxDx);
      x = minX + this._rand() * Math.max(1, maxX - minX);
      this.lastStarX = x;
      this.timeSinceLastStar = 0;
    } else {
      // Hazard must not spawn directly overlapping the most recent star lane
      if (this.timeSinceLastStar < 0.45 && Math.abs(x - this.lastStarX) < 56) {
        if (this.lastStarX > WORLD_W * 0.5) {
          x = Math.max(margin, this.lastStarX - 78);
        } else {
          x = Math.min(WORLD_W - margin, this.lastStarX + 78);
        }
      }
    }

    const speedMult = kind === KIND_GOLD ? 1.12 : kind === KIND_HAZARD ? 1.05 : 1.0;

    this.itemActive[slot] = 1;
    this.itemKind[slot] = kind;
    this.itemX[slot] = x;
    this.itemY[slot] = PLAY_TOP + radius + 4;
    this.itemVy[slot] = baseSpeed * speedMult;
    this.itemR[slot] = radius;
    this.itemPhase[slot] = this._rand() * Math.PI * 2;
  }

  _damage(x, y, flag) {
    this.combo = 0;
    this.lives = Math.max(0, this.lives - 1);
    this.invulnSec = 0.75;
    this.eventFlags |= flag;
    this.lastEventX = x;
    this.lastEventY = y;
    if (this.lives <= 0) {
      this.status = STATUS_OVER;
      this.eventFlags |= EVT_GAME_OVER;
    }
  }

  _substep(dt) {
    this.elapsedSec += dt;
    this.timeSinceLastStar += dt;
    if (this.invulnSec > 0) this.invulnSec = Math.max(0, this.invulnSec - dt);
    if (this.catchFlash > 0) this.catchFlash = Math.max(0, this.catchFlash - dt);

    // Subtle risk-reward catcher width scaling as combo rises (never below CATCHER_MIN_W)
    const targetW = Math.max(CATCHER_MIN_W, CATCHER_BASE_W - Math.min(18, Math.floor(this.combo * 0.7)));
    this.catcherW += (targetW - this.catcherW) * Math.min(1, dt * 8);

    const halfW = this.catcherW * 0.5;
    if (this.moveDir !== 0) {
      this.catcherX += this.moveDir * MAX_PADDLE_SPEED * dt;
    } else if (this.hasPointerTarget) {
      this.catcherX = this.targetX;
    }
    this.catcherX = Math.max(halfW + 6, Math.min(WORLD_W - halfW - 6, this.catcherX));

    // Beat pulse timer (120 BPM = 0.5s per beat) for musical groove accompaniment
    this._beatTimer += dt;
    if (this._beatTimer >= 0.5) {
      this._beatTimer -= 0.5;
      this._beatIndex++;
      this.eventFlags |= EVT_BEAT;
    }

    // Spawn timer
    this._spawnTimer -= dt;
    if (this._spawnTimer <= 0) {
      this._spawnItem();
      this._spawnTimer = this.getSpawnInterval();
    }

    // Advance & collide items
    const catchTop = CATCHER_Y - CATCHER_H * 0.5;
    const catchBot = CATCHER_Y + CATCHER_H * 0.5;

    for (let i = 0; i < MAX_ITEMS; i++) {
      if (this.itemActive[i] === 0) continue;

      const ny = this.itemY[i] + this.itemVy[i] * dt;
      this.itemY[i] = ny;
      this.itemPhase[i] += dt * 4.5;

      const ix = this.itemX[i];
      const ir = this.itemR[i];
      const kind = this.itemKind[i];

      // Generous coyote catch hitbox for stars/gold, slightly tighter fair hitbox for hazards
      const xPad = kind === KIND_HAZARD ? -4 : 6;
      const inY = ny + ir >= catchTop && ny - ir <= catchBot + 6;
      const dx = Math.abs(ix - this.catcherX);
      const inX = dx <= halfW + ir * 0.65 + xPad;

      if (inY && inX) {
        this.itemActive[i] = 0;

        if (kind === KIND_HAZARD) {
          if (this.invulnSec <= 0) {
            this._damage(ix, ny, EVT_HAZARD);
            if (this.status === STATUS_OVER) return;
          }
        } else {
          this.combo++;
          if (this.combo > this.maxCombo) this.maxCombo = this.combo;
          this.caughtCount++;
          const isPerfect = dx <= PERFECT_HALF_W;
          const mult = this.getMultiplier();
          const basePts = kind === KIND_GOLD ? 300 : 100;
          const gain = Math.round(basePts * mult * (isPerfect ? 1.5 : 1));
          this.score += gain;
          this.lastScoreGain = gain;
          this.catchFlash = 0.16;
          this.lastEventX = ix;
          this.lastEventY = CATCHER_Y;

          this.eventFlags |= EVT_CATCH;
          if (kind === KIND_GOLD) this.eventFlags |= EVT_GOLD;
          if (isPerfect) {
            this.perfectCount++;
            this.eventFlags |= EVT_PERFECT;
          }
        }
        continue;
      }

      // Check bottom miss
      if (ny - ir > MISS_Y) {
        this.itemActive[i] = 0;
        if (kind === KIND_STAR) {
          this.missedCount++;
          this._damage(ix, MISS_Y, EVT_MISS);
          if (this.status === STATUS_OVER) return;
        }
      }
    }
  }

  /**
   * Frame-rate independent fixed-step update (NaN / negative / extreme dt safe).
   */
  step(dt) {
    this.eventFlags = EVT_NONE;
    this.lastScoreGain = 0;

    if (this.status !== STATUS_PLAYING) return EVT_NONE;
    if (!Number.isFinite(dt) || dt <= 0) return EVT_NONE;

    const clamped = Math.min(dt, 0.05);
    this._accum += clamped;

    let steps = 0;
    while (this._accum >= FIXED_DT - 1e-9 && steps < MAX_SUBSTEPS) {
      this._accum -= FIXED_DT;
      this._substep(FIXED_DT);
      steps++;
      if (this.status !== STATUS_PLAYING) {
        this._accum = 0;
        break;
      }
    }
    return this.eventFlags;
  }

  getActiveCount() {
    let n = 0;
    for (let i = 0; i < MAX_ITEMS; i++) {
      if (this.itemActive[i] !== 0) n++;
    }
    return n;
  }

  getRank() {
    if (this.score >= 12000) return "S";
    if (this.score >= 6000) return "A";
    if (this.score >= 2500) return "B";
    return "C";
  }

  getAccuracy() {
    const total = this.caughtCount + this.missedCount;
    if (total <= 0) return 100;
    return Math.min(100, Math.max(0, Math.round((this.caughtCount / total) * 100)));
  }
}
