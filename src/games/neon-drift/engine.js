/**
 * Dream 2.0 — NEON DRIFT Headless 30s Arcade Dodger & Near-Miss Engine
 * Zero external dependencies, fixed-pool zero-GC TypedArray SoA solver,
 * 3-lane critically-damped steering, guaranteed solvable wave generator,
 * player-favoring dual hitbox, deduplicated near-miss graze multiplier,
 * and full 30-second run guarantee (hits reset multiplier + i-frames, never kick players out).
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const LANE_COUNT = 3;
export const ROAD_LEFT = 42;
export const LANE_W = 92;
export const ROAD_RIGHT = ROAD_LEFT + LANE_COUNT * LANE_W; // 318
export const PLAYER_Y = 448; // ~70% height so bottom 30% is thumb-safe blind control zone
export const GAME_DURATION = 30.0;

export const MAX_OBS = 48;
export const MAX_EVENTS = 32;
export const MAX_MULTIPLIER = 8;

const MAX_STEP_DT = 0.05;
const SMOOTH_TIME = 0.044;
export const GRAZE_DECAY_SEC = 2.8;
const INVULN_SEC = 1.1;
const SLOWDOWN_SEC = 0.85;

// Dual hitbox: forgiving core vs generous near-miss zone
const CORE_HALF_W = 11;
const CORE_HALF_H = 14;
const GRAZE_HALF_X = LANE_W + 14;
const GRAZE_PASS_HALF_Y = 30;

export const EVT_NONE = 0;
export const EVT_SWITCH = 1;
export const EVT_GRAZE = 2;
export const EVT_HIT = 3;
export const EVT_FINISH = 4;

export const KIND_BLOCK = 0;
export const KIND_LONG = 1;

const PENTATONIC_GRAZE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];

export function laneCenterX(lane) {
  return ROAD_LEFT + LANE_W * 0.5 + lane * LANE_W;
}

export function getGrazeMidi(combo) {
  const idx = Math.min(PENTATONIC_GRAZE.length - 1, Math.max(0, combo - 1));
  return 69 + PENTATONIC_GRAZE[idx];
}

export class NeonDriftEngine {
  constructor(rng = Math.random) {
    this._rng = rng;

    // Pre-allocated SoA obstacle pool (zero GC during gameplay)
    this.obsActive = new Uint8Array(MAX_OBS);
    this.obsLane = new Uint8Array(MAX_OBS);
    this.obsKind = new Uint8Array(MAX_OBS);
    this.obsGrazed = new Uint8Array(MAX_OBS);
    this.obsPassed = new Uint8Array(MAX_OBS);
    this.obsY = new Float32Array(MAX_OBS);
    this.obsW = new Float32Array(MAX_OBS);
    this.obsH = new Float32Array(MAX_OBS);

    // Pre-allocated event ring (zero GC)
    this.evtType = new Uint8Array(MAX_EVENTS);
    this.evtX = new Float32Array(MAX_EVENTS);
    this.evtY = new Float32Array(MAX_EVENTS);
    this.evtVal = new Int32Array(MAX_EVENTS);
    this.evtMidi = new Uint8Array(MAX_EVENTS);
    this.evtCount = 0;

    // Scratch lane permutation array (zero GC)
    this._laneOrder = new Uint8Array(LANE_COUNT);

    this.reset();
  }

  reset() {
    this.obsActive.fill(0);
    this.obsGrazed.fill(0);
    this.obsPassed.fill(0);
    this.evtCount = 0;

    this.elapsed = 0;
    this.timeLeft = GAME_DURATION;
    this.score = 0;
    this.distance = 0;
    this.speed = 310;
    this.roadScroll = 0;

    this.targetLane = 1;
    this.playerX = laneCenterX(1);
    this.playerVx = 0;
    this.bankAngle = 0;
    this.switchCount = 0;

    this.grazeCount = 0;
    this.grazeCombo = 0;
    this.maxCombo = 0;
    this.grazeTimer = 0;
    this.multiplier = 1;
    this.maxMultiplier = 1;

    this.hitsTaken = 0;
    this.passedWaves = 0;
    this.invulnTimer = 0;
    this.slowdownTimer = 0;

    this.lastSafeLane = 1;
    this.waveCount = 0;
    // First 2.0s guarantee: center lane clear while player orients
    this.spawnDistAccum = 420;

    this.paused = false;
    this.finished = false;
  }

  _pushEvent(type, x, y, val, midi = 0) {
    let idx;
    if (this.evtCount >= MAX_EVENTS) {
      if (type !== EVT_FINISH) return;
      idx = MAX_EVENTS - 1;
    } else {
      idx = this.evtCount++;
    }
    this.evtType[idx] = type;
    this.evtX[idx] = x;
    this.evtY[idx] = y;
    this.evtVal[idx] = val;
    this.evtMidi[idx] = midi;
  }

  clearEvents() {
    this.evtCount = 0;
  }

  moveLane(delta) {
    if (this.finished || this.paused) return false;
    const step = delta < 0 ? -1 : delta > 0 ? 1 : 0;
    if (step === 0) return false;
    const next = Math.max(0, Math.min(LANE_COUNT - 1, this.targetLane + step));
    if (next === this.targetLane) return false;
    this.targetLane = next;
    this.switchCount += 1;
    this._pushEvent(EVT_SWITCH, this.playerX, PLAYER_Y, step, 0);
    return true;
  }

  setLane(laneIdx) {
    if (this.finished || this.paused) return false;
    const next = Math.max(0, Math.min(LANE_COUNT - 1, laneIdx | 0));
    if (next === this.targetLane) return false;
    const dir = next > this.targetLane ? 1 : -1;
    this.targetLane = next;
    this.switchCount += 1;
    this._pushEvent(EVT_SWITCH, this.playerX, PLAYER_Y, dir, 0);
    return true;
  }

  _computeMultiplier(combo) {
    if (combo >= 8) return MAX_MULTIPLIER;
    if (combo >= 4) return 4;
    if (combo >= 2) return 2;
    return 1;
  }

  _allocSlot() {
    for (let i = 0; i < MAX_OBS; i++) {
      if (this.obsActive[i] === 0) return i;
    }
    return -1;
  }

  spawnObstacle(lane, y, kind = KIND_BLOCK) {
    const slot = this._allocSlot();
    if (slot < 0) return -1;
    const clampedLane = Math.max(0, Math.min(LANE_COUNT - 1, lane | 0));
    this.obsActive[slot] = 1;
    this.obsLane[slot] = clampedLane;
    this.obsKind[slot] = kind;
    this.obsGrazed[slot] = 0;
    this.obsPassed[slot] = 0;
    this.obsY[slot] = y;
    this.obsW[slot] = 62;
    this.obsH[slot] = kind === KIND_LONG ? 82 : 44;
    return slot;
  }

  _spawnGuaranteedWave() {
    this.waveCount += 1;

    // First wave always keeps center lane (1) safe so 3-second zero-text start never ambushes
    let safeLane = 1;
    if (this.waveCount > 1) {
      const maxShift = this.elapsed >= 18 ? 1 : 2;
      const minSafe = Math.max(0, this.lastSafeLane - maxShift);
      const maxSafe = Math.min(LANE_COUNT - 1, this.lastSafeLane + maxShift);
      safeLane = minSafe + Math.floor(this._rng() * (maxSafe - minSafe + 1));
    }
    this.lastSafeLane = safeLane;

    // Strictly <= LANE_COUNT - 1 blocked lanes (always >= 1 open lane)
    let blockCount = 1;
    if (this.waveCount > 1) {
      if (this.elapsed >= 18) {
        blockCount = this._rng() < 0.72 ? 2 : 1;
      } else if (this.elapsed >= 8) {
        blockCount = this._rng() < 0.5 ? 2 : 1;
      } else {
        blockCount = 1;
      }
    }

    let candLen = 0;
    for (let l = 0; l < LANE_COUNT; l++) {
      if (l !== safeLane) this._laneOrder[candLen++] = l;
    }
    for (let i = candLen - 1; i > 0; i--) {
      const j = Math.floor(this._rng() * (i + 1));
      const tmp = this._laneOrder[i];
      this._laneOrder[i] = this._laneOrder[j];
      this._laneOrder[j] = tmp;
    }

    const spawnY = -58;
    for (let k = 0; k < blockCount && k < candLen; k++) {
      const lane = this._laneOrder[k];
      const kind = this.elapsed >= 10 && this._rng() < 0.25 ? KIND_LONG : KIND_BLOCK;
      this.spawnObstacle(lane, spawnY, kind);
    }
  }

  _stepSmoothDamp(dt) {
    const targetX = laneCenterX(this.targetLane);
    const omega = 2.0 / SMOOTH_TIME;
    const x = omega * dt;
    const exp = 1.0 / (1.0 + x + 0.48 * x * x + 0.235 * x * x * x);
    const change = this.playerX - targetX;
    const temp = (this.playerVx + omega * change) * dt;
    this.playerVx = (this.playerVx - omega * temp) * exp;
    this.playerX = targetX + (change + temp) * exp;

    if (Math.abs(this.playerX - targetX) < 0.05 && Math.abs(this.playerVx) < 0.5) {
      this.playerX = targetX;
      this.playerVx = 0;
    }

    const targetBank = Math.max(-0.3, Math.min(0.3, this.playerVx / 1150));
    this.bankAngle += (targetBank - this.bankAngle) * Math.min(1, dt * 16);
  }

  step(rawDt) {
    if (this.finished || this.paused) return;
    const dt = Number.isFinite(rawDt) ? Math.min(MAX_STEP_DT, Math.max(0, rawDt)) : 0;
    if (dt <= 0) return;

    this.elapsed = Math.min(GAME_DURATION, this.elapsed + dt);
    this.timeLeft = Math.max(0, GAME_DURATION - this.elapsed);

    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.slowdownTimer > 0) this.slowdownTimer = Math.max(0, this.slowdownTimer - dt);

    // 3-stage smooth speed ramp: 310 -> 570 px/s, briefly damped after collision
    const progress = this.elapsed / GAME_DURATION;
    let targetSpeed = 310 + progress * 250 + (this.multiplier - 1) * 8;
    if (this.slowdownTimer > 0) targetSpeed *= 0.68;
    this.speed += (targetSpeed - this.speed) * Math.min(1, dt * 5.0);

    const dy = this.speed * dt;
    this.roadScroll = (this.roadScroll + dy) % 64;
    this.distance += dy;
    this.score += dy * 0.24 * this.multiplier;

    if (this.grazeTimer > 0) {
      this.grazeTimer = Math.max(0, this.grazeTimer - dt);
      if (this.grazeTimer === 0) {
        this.grazeCombo = 0;
        this.multiplier = 1;
      }
    }

    this._stepSmoothDamp(dt);

    // Stop spawning new waves in final 1.2s so player crosses clean finish line
    if (this.timeLeft > 1.2) {
      this.spawnDistAccum -= dy;
      if (this.spawnDistAccum <= 0) {
        this._spawnGuaranteedWave();
        const waveGap = Math.max(178, this.speed * 0.42);
        this.spawnDistAccum += waveGap;
      }
    }

    const px = this.playerX;
    const py = PLAYER_Y;

    for (let i = 0; i < MAX_OBS; i++) {
      if (this.obsActive[i] === 0) continue;

      const oy = this.obsY[i] + dy;
      this.obsY[i] = oy;

      if (oy > WORLD_H + 80) {
        this.obsActive[i] = 0;
        continue;
      }

      const ox = laneCenterX(this.obsLane[i]);
      const halfW = this.obsW[i] * 0.5;
      const halfH = this.obsH[i] * 0.5;
      const adx = Math.abs(px - ox);
      const ady = Math.abs(py - oy);

      // Forgiving core collision check (shrunk inner hitbox)
      if (adx < halfW - 6 + CORE_HALF_W && ady < halfH - 4 + CORE_HALF_H) {
        this.obsActive[i] = 0;
        if (this.invulnTimer <= 0) {
          this.hitsTaken += 1;
          this.invulnTimer = INVULN_SEC;
          this.slowdownTimer = SLOWDOWN_SEC;
          this.grazeCombo = 0;
          this.grazeTimer = 0;
          this.multiplier = 1;
          this._pushEvent(EVT_HIT, px, py, this.hitsTaken, 0);
        }
        continue;
      }

      // Track cleanly passed obstacles for accuracy calculation
      if (this.obsPassed[i] === 0 && oy - halfH > py + CORE_HALF_H) {
        this.obsPassed[i] = 1;
        this.passedWaves += 1;
      }

      // Deduplicated Near-Miss Graze check (adjacent pass or daring late dodge)
      if (
        this.obsGrazed[i] === 0 &&
        adx <= GRAZE_HALF_X &&
        ady <= halfH + GRAZE_PASS_HALF_Y
      ) {
        this.obsGrazed[i] = 1;
        this.grazeCount += 1;
        this.grazeCombo += 1;
        if (this.grazeCombo > this.maxCombo) this.maxCombo = this.grazeCombo;
        this.grazeTimer = GRAZE_DECAY_SEC;
        this.multiplier = this._computeMultiplier(this.grazeCombo);
        if (this.multiplier > this.maxMultiplier) this.maxMultiplier = this.multiplier;

        const bonus = 120 * this.multiplier;
        this.score += bonus;
        this._pushEvent(
          EVT_GRAZE,
          (px + ox) * 0.5,
          (py + oy) * 0.5,
          bonus,
          getGrazeMidi(this.grazeCombo)
        );
      }
    }

    if (this.timeLeft <= 0) {
      this.finished = true;
      this._pushEvent(EVT_FINISH, px, py, Math.floor(this.score), 0);
    }
  }

  getAccuracy() {
    const total = this.passedWaves + this.hitsTaken;
    if (total === 0) return 100;
    return Math.max(0, Math.min(100, Math.round((this.passedWaves / total) * 100)));
  }

  getRank() {
    const s = Math.floor(this.score);
    if (s >= 14000 && this.hitsTaken <= 1) return "S";
    if (s >= 9000) return "A";
    if (s >= 5000) return "B";
    return "C";
  }

  getSummary() {
    return {
      score: Math.floor(this.score),
      combo: this.maxCombo,
      rank: this.getRank(),
      accuracy: this.getAccuracy(),
      grazeCount: this.grazeCount,
      maxMultiplier: this.maxMultiplier,
      hitsTaken: this.hitsTaken,
    };
  }
}
