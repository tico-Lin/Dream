/**
 * Dream 2.0 — SKY GLIDE Pure ESM Physics & Gate Engine
 * Zero external dependencies, zero-GC TypedArray SoA gate pool,
 * 120Hz fixed-timestep accumulator, forgiving inset circular hitbox,
 * objective 3-tier difficulty (easy / standard / challenge),
 * mathematically fair gap-delta generator, center-thread PERFECT bonus,
 * and idempotent Test 58 pause state machine.
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const PLAY_TOP = 166;
export const GROUND_Y = 556;
export const PLAYER_X = 96;
export const PLAYER_VISUAL_R = 14;
export const PLAYER_HIT_R = 10.5;

export const PIPE_W = 54;
export const MAX_PIPES = 6;
export const GAP_START = 136;
export const GAP_MIN = 102;
export const SPEED_START = 122;
export const SPEED_MAX = 172;
export const PIPE_SPACING_START = 204;
export const PIPE_SPACING_MIN = 176;
export const MAX_GAP_DELTA = 114;
export const PERFECT_HALF_H = 24;

export const GRAVITY = 1080;
export const FLAP_VY = -340;
export const MAX_FALL_VY = 460;

export const SKY_GLIDE_MODE_ORDER = Object.freeze(["easy", "standard", "challenge"]);

export const SKY_GLIDE_MODES = Object.freeze({
  easy: Object.freeze({
    id: "easy",
    label: "輕鬆",
    gapStart: 158,
    gapMin: 124,
    speedStart: 104,
    speedMax: 146,
    spacingStart: 224,
    spacingMin: 196,
    maxGapDelta: 96,
    perfectHalfH: 28,
    gravity: 960,
    flapVy: -320,
    maxFallVy: 420,
  }),
  standard: Object.freeze({
    id: "standard",
    label: "標準",
    gapStart: GAP_START,
    gapMin: GAP_MIN,
    speedStart: SPEED_START,
    speedMax: SPEED_MAX,
    spacingStart: PIPE_SPACING_START,
    spacingMin: PIPE_SPACING_MIN,
    maxGapDelta: MAX_GAP_DELTA,
    perfectHalfH: PERFECT_HALF_H,
    gravity: GRAVITY,
    flapVy: FLAP_VY,
    maxFallVy: MAX_FALL_VY,
  }),
  challenge: Object.freeze({
    id: "challenge",
    label: "挑戰",
    gapStart: 118,
    gapMin: 88,
    speedStart: 142,
    speedMax: 202,
    spacingStart: 188,
    spacingMin: 162,
    maxGapDelta: 128,
    perfectHalfH: 20,
    gravity: 1180,
    flapVy: -358,
    maxFallVy: 500,
  }),
});

export function normalizeSkyGlideMode(mode) {
  if (typeof mode === "string" && Object.prototype.hasOwnProperty.call(SKY_GLIDE_MODES, mode)) {
    return mode;
  }
  return "standard";
}

export const FIXED_DT = 1 / 120;
export const MAX_SUBSTEPS = 6;

export const STATUS_READY = 0;
export const STATUS_PLAYING = 1;
export const STATUS_PAUSED = 2;
export const STATUS_OVER = 3;

export const EVT_FLAP = 1;
export const EVT_PASS = 2;
export const EVT_PERFECT = 3;
export const EVT_CRASH = 4;

const MAX_EVENTS = 16;
const MIN_PYLON_H = 44;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function circleIntersectsRect(cx, cy, r, rx, ry, rw, rh) {
  if (rw <= 0 || rh <= 0) return false;
  let closestX = cx;
  if (cx < rx) closestX = rx;
  else if (cx > rx + rw) closestX = rx + rw;

  let closestY = cy;
  if (cy < ry) closestY = ry;
  else if (cy > ry + rh) closestY = ry + rh;

  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < r * r;
}

export class SkyGlideEngine {
  constructor(options = {}) {
    this._seed = (options.seed ?? 0x51a7c9e3) >>> 0;
    this._rng = mulberry32(this._seed);
    this.mode = normalizeSkyGlideMode(options.mode);
    this._cfg = SKY_GLIDE_MODES[this.mode];

    // Zero-GC TypedArray SoA gate pool
    this.pipeActive = new Uint8Array(MAX_PIPES);
    this.pipeScored = new Uint8Array(MAX_PIPES);
    this.pipeX = new Float32Array(MAX_PIPES);
    this.pipeGapY = new Float32Array(MAX_PIPES);
    this.pipeGapH = new Float32Array(MAX_PIPES);

    // Zero-GC event buffer
    this.evtType = new Uint8Array(MAX_EVENTS);
    this.evtX = new Float32Array(MAX_EVENTS);
    this.evtY = new Float32Array(MAX_EVENTS);
    this.evtVal = new Int32Array(MAX_EVENTS);
    this.evtCount = 0;

    this.reset(this._seed);
  }

  setMode(mode, seed = this._seed) {
    this.mode = normalizeSkyGlideMode(mode);
    this._cfg = SKY_GLIDE_MODES[this.mode];
    this.reset(seed);
    return this.mode;
  }

  getPerfectHalfH() {
    return this._cfg.perfectHalfH;
  }

  reset(seed = this._seed) {
    this._seed = seed >>> 0;
    this._rng = mulberry32(this._seed);

    this.status = STATUS_READY;
    this.score = 0;
    this.gatesPassed = 0;
    this.perfectStreak = 0;
    this.maxPerfectStreak = 0;
    this.elapsed = 0;
    this.scrollDist = 0;
    this._accum = 0;

    const midY = (PLAY_TOP + GROUND_Y) * 0.5;
    this.playerY = midY;
    this.playerVy = 0;
    this.playerAngle = 0;
    this._lastGapY = midY;

    this.pipeActive.fill(0);
    this.pipeScored.fill(0);
    this.pipeX.fill(0);
    this.pipeGapY.fill(midY);
    this.pipeGapH.fill(this._cfg.gapStart);
    this.evtCount = 0;
  }

  clearEvents() {
    this.evtCount = 0;
  }

  _pushEvent(type, x, y, val = 0) {
    if (this.evtCount >= MAX_EVENTS) return;
    const idx = this.evtCount++;
    this.evtType[idx] = type;
    this.evtX[idx] = x;
    this.evtY[idx] = y;
    this.evtVal[idx] = val;
  }

  getCurrentSpeed() {
    const t = Math.min(1, this.gatesPassed / 45);
    return this._cfg.speedStart + (this._cfg.speedMax - this._cfg.speedStart) * t;
  }

  getCurrentGapH() {
    const t = Math.min(1, this.gatesPassed / 40);
    return this._cfg.gapStart - (this._cfg.gapStart - this._cfg.gapMin) * t;
  }

  getCurrentSpacing() {
    const t = Math.min(1, this.gatesPassed / 40);
    return this._cfg.spacingStart - (this._cfg.spacingStart - this._cfg.spacingMin) * t;
  }

  getRank() {
    if (this.score >= 60) return "S";
    if (this.score >= 35) return "A";
    if (this.score >= 16) return "B";
    return "C";
  }

  setPaused(paused) {
    if (paused) {
      if (this.status === STATUS_PLAYING) {
        this.status = STATUS_PAUSED;
        this._accum = 0;
        return true;
      }
      return false;
    }
    if (this.status === STATUS_PAUSED) {
      this.status = STATUS_PLAYING;
      this._accum = 0;
      return true;
    }
    return false;
  }

  flap() {
    if (this.status === STATUS_PAUSED || this.status === STATUS_OVER) {
      return false;
    }
    if (this.status === STATUS_READY) {
      this.status = STATUS_PLAYING;
      this._spawnInitialPipes();
    }
    this.playerVy = this._cfg.flapVy;
    this.playerAngle = -0.44;
    this._pushEvent(EVT_FLAP, PLAYER_X, this.playerY, 0);
    return true;
  }

  _spawnInitialPipes() {
    this.pipeActive.fill(0);
    this.pipeScored.fill(0);
    this._lastGapY = (PLAY_TOP + GROUND_Y) * 0.5;
    let nextX = WORLD_W + 68;
    for (let i = 0; i < 3; i++) {
      this._spawnPipeAt(nextX);
      nextX += this._cfg.spacingStart;
    }
  }

  _spawnPipeAt(x) {
    let slot = -1;
    for (let i = 0; i < MAX_PIPES; i++) {
      if (!this.pipeActive[i]) {
        slot = i;
        break;
      }
    }
    if (slot < 0) return false;

    const gapH = this.getCurrentGapH();
    const minCenter = PLAY_TOP + MIN_PYLON_H + gapH * 0.5;
    const maxCenter = GROUND_Y - MIN_PYLON_H - gapH * 0.5;

    const low = Math.max(minCenter, this._lastGapY - this._cfg.maxGapDelta);
    const high = Math.min(maxCenter, this._lastGapY + this._cfg.maxGapDelta);
    const gapY = low + this._rng() * Math.max(1, high - low);

    this.pipeActive[slot] = 1;
    this.pipeScored[slot] = 0;
    this.pipeX[slot] = x;
    this.pipeGapY[slot] = gapY;
    this.pipeGapH[slot] = gapH;
    this._lastGapY = gapY;
    return true;
  }

  _stepFixed(dt) {
    if (this.status === STATUS_READY) {
      this.elapsed += dt;
      this.scrollDist += this._cfg.speedStart * 0.45 * dt;
      const midY = (PLAY_TOP + GROUND_Y) * 0.5;
      this.playerY = midY + Math.sin(this.elapsed * 4.2) * 9;
      this.playerAngle = Math.cos(this.elapsed * 4.2) * 0.08;
      return;
    }

    if (this.status !== STATUS_PLAYING) return;

    this.elapsed += dt;
    const speed = this.getCurrentSpeed();
    this.scrollDist += speed * dt;

    // Player gravity integration
    this.playerVy = Math.min(this._cfg.maxFallVy, this.playerVy + this._cfg.gravity * dt);
    this.playerY += this.playerVy * dt;

    // Gentle ceiling cushion at PLAY_TOP
    const minY = PLAY_TOP + PLAYER_HIT_R;
    if (this.playerY < minY) {
      this.playerY = minY;
      if (this.playerVy < 0) this.playerVy = 0;
    }

    // Visual pitch angle
    const targetAngle = Math.max(-0.46, Math.min(1.15, this.playerVy / 380));
    this.playerAngle += (targetAngle - this.playerAngle) * Math.min(1, dt * 14);

    // Move pipes, score passes, check collisions
    let rightmostX = -Infinity;
    const perfectHalfH = this._cfg.perfectHalfH;
    for (let i = 0; i < MAX_PIPES; i++) {
      if (!this.pipeActive[i]) continue;
      const nx = this.pipeX[i] - speed * dt;
      this.pipeX[i] = nx;

      if (nx + PIPE_W < -16) {
        this.pipeActive[i] = 0;
        this.pipeScored[i] = 0;
        continue;
      }

      if (nx > rightmostX) rightmostX = nx;

      const gapY = this.pipeGapY[i];
      const halfGap = this.pipeGapH[i] * 0.5;
      const gapTop = gapY - halfGap;
      const gapBottom = gapY + halfGap;

      // Upper pylon & lower pylon collision
      if (
        circleIntersectsRect(
          PLAYER_X,
          this.playerY,
          PLAYER_HIT_R,
          nx,
          PLAY_TOP,
          PIPE_W,
          gapTop - PLAY_TOP
        ) ||
        circleIntersectsRect(
          PLAYER_X,
          this.playerY,
          PLAYER_HIT_R,
          nx,
          gapBottom,
          PIPE_W,
          GROUND_Y - gapBottom
        )
      ) {
        this._crash();
        return;
      }

      // Single-scoring check when gate midpoint passes PLAYER_X
      if (!this.pipeScored[i] && nx + PIPE_W * 0.5 <= PLAYER_X) {
        this.pipeScored[i] = 1;
        this.gatesPassed += 1;
        const distFromCenter = Math.abs(this.playerY - gapY);
        if (distFromCenter <= perfectHalfH) {
          this.perfectStreak += 1;
          if (this.perfectStreak > this.maxPerfectStreak) {
            this.maxPerfectStreak = this.perfectStreak;
          }
          this.score += 2;
          this._pushEvent(EVT_PERFECT, PLAYER_X, gapY, this.perfectStreak);
        } else {
          this.perfectStreak = 0;
          this.score += 1;
          this._pushEvent(EVT_PASS, PLAYER_X, gapY, this.gatesPassed);
        }
      }
    }

    // Floor collision
    if (this.playerY + PLAYER_HIT_R >= GROUND_Y) {
      this.playerY = GROUND_Y - PLAYER_HIT_R;
      this._crash();
      return;
    }

    // Maintain upcoming gate stream
    const spacing = this.getCurrentSpacing();
    if (rightmostX === -Infinity) {
      this._spawnPipeAt(WORLD_W + 40);
    } else if (rightmostX <= WORLD_W + 24) {
      this._spawnPipeAt(rightmostX + spacing);
    }
  }

  _crash() {
    this.status = STATUS_OVER;
    this._accum = 0;
    this._pushEvent(EVT_CRASH, PLAYER_X, this.playerY, this.score);
  }

  step(rawDt) {
    if (!Number.isFinite(rawDt) || rawDt <= 0) return;
    if (this.status === STATUS_PAUSED || this.status === STATUS_OVER) return;

    const clamped = Math.min(rawDt, 0.05);
    this._accum += clamped;

    let steps = 0;
    while (this._accum >= FIXED_DT && steps < MAX_SUBSTEPS) {
      this._stepFixed(FIXED_DT);
      this._accum -= FIXED_DT;
      steps++;
      if (this.status === STATUS_OVER || this.status === STATUS_PAUSED) {
        this._accum = 0;
        break;
      }
    }
  }
}
