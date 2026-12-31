/**
 * Dream 2.0 — NEON SLICE Pure Headless Physics & Arcade Engine
 * Zero external dependencies, zero-GC Structure-of-Arrays (SoA) pools,
 * continuous line-segment vs circle collision (zero tunneling at 120Hz),
 * safe-zone calibrated parabolic arcs (peakY strictly below y = 166 HUD),
 * 140ms multi-slice combo window + 36ms Hitstop, and 3 objective difficulty modes.
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const SAFE_TOP = 166;
export const PLAY_TOP = 178;
export const PLAY_BOTTOM = 626;
export const LAUNCH_Y = 638;

export const STATE_PLAYING = 0;
export const STATE_PAUSED = 1;
export const STATE_GAME_OVER = 2;

export const DIFF_RELAXED = 0;
export const DIFF_STANDARD = 1;
export const DIFF_CHALLENGE = 2;

export const KIND_ORB = 0;
export const KIND_MINE = 1;

export const EVT_NONE = 0;
export const EVT_SLICE = 1;
export const EVT_COMBO = 2;
export const EVT_MINE_HIT = 3;
export const EVT_MISS = 4;
export const EVT_GAME_OVER = 5;
export const EVT_NEW_RECORD = 6;

const MAX_ORBS = 24;
const MAX_HALVES = 36;
const MAX_PARTICLES = 64;
const MAX_BLADE = 18;
const MAX_POPUPS = 10;
const MAX_EVENTS = 16;

const BLADE_TTL = 0.135;
const COMBO_WINDOW = 0.145;
const HITSTOP_COMBO = 0.036;
const HITSTOP_MINE = 0.065;
const ORB_HIT_PAD = 7;
const MINE_HIT_SCALE = 0.84;

export const NEON_SLICE_MODE_ORDER = Object.freeze(["easy", "standard", "challenge"]);

const DIFF_CONFIG = [
  {
    key: "easy",
    label: "輕鬆",
    maxLives: 5,
    orbR: 26,
    mineR: 22,
    gravity: 500,
    mineChance: 0,
    minInterval: 1.12,
    startInterval: 1.62,
    maxWaveSize: 3,
    scoreMult: 1,
  },
  {
    key: "standard",
    label: "標準",
    maxLives: 3,
    orbR: 23,
    mineR: 22,
    gravity: 610,
    mineChance: 0.22,
    minInterval: 0.84,
    startInterval: 1.42,
    maxWaveSize: 4,
    scoreMult: 1,
  },
  {
    key: "challenge",
    label: "挑戰",
    maxLives: 1,
    orbR: 20,
    mineR: 22,
    gravity: 720,
    mineChance: 0.31,
    minInterval: 0.64,
    startInterval: 1.16,
    maxWaveSize: 5,
    scoreMult: 2,
  },
];

export const NEON_SLICE_MODES = Object.freeze({
  easy: Object.freeze(DIFF_CONFIG[DIFF_RELAXED]),
  standard: Object.freeze(DIFF_CONFIG[DIFF_STANDARD]),
  challenge: Object.freeze(DIFF_CONFIG[DIFF_CHALLENGE]),
});

export function normalizeNeonSliceMode(mode) {
  return typeof mode === "string" && Object.prototype.hasOwnProperty.call(NEON_SLICE_MODES, mode)
    ? mode
    : "standard";
}

export function getDifficultyKey(diff) {
  return DIFF_CONFIG[diff]?.key || DIFF_CONFIG[DIFF_STANDARD].key;
}

export function getDifficultyLabel(diff) {
  return DIFF_CONFIG[diff]?.label || DIFF_CONFIG[DIFF_STANDARD].label;
}

export function computeNeonSliceRank(rawScore) {
  const s = Number.isFinite(rawScore) ? rawScore : 0;
  if (s >= 80) return "S";
  if (s >= 45) return "A";
  if (s >= 20) return "B";
  return "C";
}

/**
 * Exact squared distance from point (px, py) to segment (x0, y0)-(x1, y1).
 * Prevents high-speed swipe tunneling across frames.
 */
export function distPointToSegmentSq(px, py, x0, y0, x1, y1) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-6) {
    const ex = px - x0;
    const ey = py - y0;
    return ex * ex + ey * ey;
  }
  let t = ((px - x0) * dx + (py - y0) * dy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = x0 + t * dx;
  const cy = y0 + t * dy;
  const ex = px - cx;
  const ey = py - cy;
  return ex * ex + ey * ey;
}

export class NeonSliceEngine {
  constructor(initialBest = 0, difficulty = DIFF_STANDARD) {
    this.bestScore = Math.max(0, Math.floor(initialBest || 0));
    this.difficulty = DIFF_CONFIG[difficulty] ? difficulty : DIFF_STANDARD;

    // Seedable deterministic PRNG (Mulberry32) for reproducible headless tests
    this._seed = 0x51a7c3d1;

    // Active orbs SoA pool
    this.orbActive = new Uint8Array(MAX_ORBS);
    this.orbKind = new Uint8Array(MAX_ORBS);
    this.orbStyle = new Uint8Array(MAX_ORBS);
    this.orbWasInPlay = new Uint8Array(MAX_ORBS);
    this.orbX = new Float32Array(MAX_ORBS);
    this.orbY = new Float32Array(MAX_ORBS);
    this.orbVx = new Float32Array(MAX_ORBS);
    this.orbVy = new Float32Array(MAX_ORBS);
    this.orbR = new Float32Array(MAX_ORBS);
    this.orbRot = new Float32Array(MAX_ORBS);
    this.orbVrot = new Float32Array(MAX_ORBS);

    // Sliced halves SoA pool
    this.halfActive = new Uint8Array(MAX_HALVES);
    this.halfStyle = new Uint8Array(MAX_HALVES);
    this.halfSide = new Int8Array(MAX_HALVES);
    this.halfX = new Float32Array(MAX_HALVES);
    this.halfY = new Float32Array(MAX_HALVES);
    this.halfVx = new Float32Array(MAX_HALVES);
    this.halfVy = new Float32Array(MAX_HALVES);
    this.halfR = new Float32Array(MAX_HALVES);
    this.halfAngle = new Float32Array(MAX_HALVES);
    this.halfVrot = new Float32Array(MAX_HALVES);
    this.halfLife = new Float32Array(MAX_HALVES);
    this.halfMaxLife = new Float32Array(MAX_HALVES);

    // Spark particles SoA pool
    this.partX = new Float32Array(MAX_PARTICLES);
    this.partY = new Float32Array(MAX_PARTICLES);
    this.partVx = new Float32Array(MAX_PARTICLES);
    this.partVy = new Float32Array(MAX_PARTICLES);
    this.partLife = new Float32Array(MAX_PARTICLES);
    this.partMaxLife = new Float32Array(MAX_PARTICLES);
    this.partSize = new Float32Array(MAX_PARTICLES);
    this.partColor = new Uint8Array(MAX_PARTICLES);
    this.particleCount = 0;

    // Blade trail ring buffer (newest at index 0)
    this.bladeX = new Float32Array(MAX_BLADE);
    this.bladeY = new Float32Array(MAX_BLADE);
    this.bladeLife = new Float32Array(MAX_BLADE);
    this.bladeCount = 0;

    // Floating popups SoA pool
    this.popActive = new Uint8Array(MAX_POPUPS);
    this.popX = new Float32Array(MAX_POPUPS);
    this.popY = new Float32Array(MAX_POPUPS);
    this.popVy = new Float32Array(MAX_POPUPS);
    this.popLife = new Float32Array(MAX_POPUPS);
    this.popMaxLife = new Float32Array(MAX_POPUPS);
    this.popKind = new Uint8Array(MAX_POPUPS); // 0=score, 1=combo, 2=danger
    this.popValue = new Int16Array(MAX_POPUPS);

    // Event ring buffer
    this.eventTypes = new Uint8Array(MAX_EVENTS);
    this.eventValues = new Int16Array(MAX_EVENTS);
    this.eventCount = 0;

    this.reset(this.difficulty);
  }

  setSeed(seed) {
    this._seed = (seed >>> 0) || 1;
  }

  _rand() {
    let t = (this._seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  get config() {
    return DIFF_CONFIG[this.difficulty];
  }

  reset(difficulty = this.difficulty, seed = null) {
    if (DIFF_CONFIG[difficulty]) {
      this.difficulty = difficulty;
    }
    if (Number.isFinite(seed)) {
      this.setSeed(seed);
    }
    const cfg = this.config;
    this.state = STATE_PLAYING;
    this.score = 0;
    this.rawScore = 0;
    this.lives = cfg.maxLives;
    this.maxLives = cfg.maxLives;
    this.slicedTotal = 0;
    this.bestCombo = 0;
    this.waveCount = 0;
    this.elapsed = 0;
    this.spawnTimer = 0.42;
    this.hitstop = 0;
    this.flashTimer = 0;
    this.flashKind = 0; // 0=none, 1=combo, 2=danger
    this.newRecordEmitted = false;

    this.comboTimer = 0;
    this.comboCount = 0;
    this.comboX = WORLD_W * 0.5;
    this.comboY = WORLD_H * 0.45;

    this.orbActive.fill(0);
    this.halfActive.fill(0);
    this.popActive.fill(0);
    this.particleCount = 0;
    this.bladeCount = 0;
    this.eventCount = 0;
  }

  setDifficulty(diff, seed = null) {
    if (!DIFF_CONFIG[diff]) return;
    this.reset(diff, seed);
  }

  getRank() {
    return computeNeonSliceRank(this.rawScore);
  }

  pause() {
    if (this.state === STATE_PLAYING) {
      this.state = STATE_PAUSED;
      return true;
    }
    return false;
  }

  resume() {
    if (this.state === STATE_PAUSED) {
      this.state = STATE_PLAYING;
      return true;
    }
    return false;
  }

  _pushEvent(type, value = 0) {
    if (this.eventCount >= MAX_EVENTS) return;
    this.eventTypes[this.eventCount] = type;
    this.eventValues[this.eventCount] = value;
    this.eventCount++;
  }

  consumeEvents() {
    const count = this.eventCount;
    this.eventCount = 0;
    return count;
  }

  _allocOrb() {
    for (let i = 0; i < MAX_ORBS; i++) {
      if (!this.orbActive[i]) return i;
    }
    return -1;
  }

  _allocHalf() {
    for (let i = 0; i < MAX_HALVES; i++) {
      if (!this.halfActive[i]) return i;
    }
    return -1;
  }

  _spawnPopup(x, y, kind, value) {
    let slot = -1;
    for (let i = 0; i < MAX_POPUPS; i++) {
      if (!this.popActive[i]) {
        slot = i;
        break;
      }
    }
    if (slot < 0) slot = 0;
    this.popActive[slot] = 1;
    this.popX[slot] = Math.max(48, Math.min(WORLD_W - 48, x));
    this.popY[slot] = Math.max(PLAY_TOP + 22, Math.min(PLAY_BOTTOM - 28, y));
    this.popVy[slot] = -54;
    this.popLife[slot] = 0.72;
    this.popMaxLife[slot] = 0.72;
    this.popKind[slot] = kind;
    this.popValue[slot] = value;
  }

  _spawnParticles(x, y, count, colorIndex, speedScale = 1, comfort = false) {
    const actual = comfort ? Math.max(3, Math.floor(count * 0.45)) : count;
    for (let i = 0; i < actual; i++) {
      if (this.particleCount >= MAX_PARTICLES) break;
      const idx = this.particleCount++;
      const angle = this._rand() * Math.PI * 2;
      const spd = (65 + this._rand() * 175) * speedScale;
      this.partX[idx] = x;
      this.partY[idx] = y;
      this.partVx[idx] = Math.cos(angle) * spd;
      this.partVy[idx] = Math.sin(angle) * spd - 35;
      const life = 0.24 + this._rand() * 0.24;
      this.partLife[idx] = life;
      this.partMaxLife[idx] = life;
      this.partSize[idx] = 2.4 + this._rand() * 2.8;
      this.partColor[idx] = colorIndex;
    }
  }

  _spawnHalves(x, y, vx, vy, r, style, sliceAngle) {
    const nx = -Math.sin(sliceAngle);
    const ny = Math.cos(sliceAngle);
    for (let s = -1; s <= 1; s += 2) {
      const slot = this._allocHalf();
      if (slot < 0) break;
      this.halfActive[slot] = 1;
      this.halfStyle[slot] = style;
      this.halfSide[slot] = s;
      this.halfX[slot] = x + nx * s * 4;
      this.halfY[slot] = y + ny * s * 4;
      this.halfVx[slot] = vx * 0.55 + nx * s * (72 + this._rand() * 34);
      this.halfVy[slot] = Math.min(vy * 0.55, -60) + ny * s * 36;
      this.halfR[slot] = r;
      this.halfAngle[slot] = sliceAngle;
      this.halfVrot[slot] = s * (3.2 + this._rand() * 2.8);
      this.halfLife[slot] = 0.85;
      this.halfMaxLife[slot] = 0.85;
    }
  }

  /**
   * Spawns a single calibrated orb or mine whose apex is guaranteed inside
   * [PLAY_TOP + r + 10, 345], strictly below SAFE_TOP = 166.
   */
  spawnOrb(kind = KIND_ORB, opts = null) {
    const idx = this._allocOrb();
    if (idx < 0) return -1;
    const cfg = this.config;
    const r = kind === KIND_MINE ? cfg.mineR : cfg.orbR;

    const startX = opts?.x ?? 46 + this._rand() * (WORLD_W - 92);
    const startY = opts?.y ?? LAUNCH_Y;

    // Choose apex height strictly below SAFE_TOP (166) with comfortable margin
    const minPeakY = PLAY_TOP + r + 16; // >= 214..220
    const maxPeakY = 336;
    const peakY = opts?.peakY ?? minPeakY + this._rand() * (maxPeakY - minPeakY);
    const rise = Math.max(120, startY - peakY);
    const vy = opts?.vy ?? -Math.sqrt(2 * cfg.gravity * rise);

    // Aim gently toward opposite side so arcs cross the middle cleanly
    const targetX = 66 + this._rand() * (WORLD_W - 132);
    const flightTime = (2 * Math.abs(vy)) / cfg.gravity;
    const vx = opts?.vx ?? Math.max(-135, Math.min(135, (targetX - startX) / Math.max(0.9, flightTime)));

    this.orbActive[idx] = 1;
    this.orbKind[idx] = kind;
    this.orbStyle[idx] = opts?.style ?? Math.floor(this._rand() * 4);
    this.orbWasInPlay[idx] = startY < 590 ? 1 : 0;
    this.orbX[idx] = startX;
    this.orbY[idx] = startY;
    this.orbVx[idx] = vx;
    this.orbVy[idx] = vy;
    this.orbR[idx] = r;
    this.orbRot[idx] = this._rand() * Math.PI * 2;
    this.orbVrot[idx] = (this._rand() < 0.5 ? -1 : 1) * (1.1 + this._rand() * 2.2);
    return idx;
  }

  _spawnWave() {
    const cfg = this.config;
    this.waveCount++;

    // Gentle ramp up: wave 1 always 1-2 pure orbs (3-second zero-text onboarding)
    let count = 1;
    if (this.waveCount === 1) {
      count = 2;
    } else {
      const ramp = Math.min(1, this.waveCount / 14);
      const maxNow = Math.max(2, Math.min(cfg.maxWaveSize, Math.floor(2 + ramp * (cfg.maxWaveSize - 1.2))));
      count = 1 + Math.floor(this._rand() * maxNow);
    }

    let minesInWave = 0;
    const maxMines = this.waveCount < 2 || cfg.mineChance <= 0 ? 0 : 1;

    for (let i = 0; i < count; i++) {
      let kind = KIND_ORB;
      if (minesInWave < maxMines && i > 0 && this._rand() < cfg.mineChance) {
        kind = KIND_MINE;
        minesInWave++;
      }
      // Spread x positions across wave so orbs don't overlap identically
      const lane = (i + 0.5) / count;
      const jitter = (this._rand() - 0.5) * 44;
      const x = Math.max(48, Math.min(WORLD_W - 48, 44 + lane * (WORLD_W - 88) + jitter));
      this.spawnOrb(kind, { x });
    }

    const ramp = Math.min(1, this.waveCount / 22);
    this.spawnTimer = cfg.startInterval - ramp * (cfg.startInterval - cfg.minInterval);
  }

  addBladePoint(x, y) {
    // Shift existing points back by 1 (zero-GC ring shift)
    const limit = Math.min(this.bladeCount, MAX_BLADE - 1);
    for (let i = limit; i >= 1; i--) {
      this.bladeX[i] = this.bladeX[i - 1];
      this.bladeY[i] = this.bladeY[i - 1];
      this.bladeLife[i] = this.bladeLife[i - 1];
    }
    this.bladeX[0] = x;
    this.bladeY[0] = y;
    this.bladeLife[0] = BLADE_TTL;
    if (this.bladeCount < MAX_BLADE) this.bladeCount++;
  }

  clearBlade() {
    this.bladeCount = 0;
  }

  /**
   * Sweeps a continuous blade segment (x0, y0) -> (x1, y1) against all active orbs/mines.
   * Returns number of orbs sliced in this segment.
   */
  sliceSegment(x0, y0, x1, y1, comfort = false) {
    if (this.state !== STATE_PLAYING) return 0;

    const dx = x1 - x0;
    const dy = y1 - y0;
    const segLenSq = dx * dx + dy * dy;
    if (segLenSq < 9) return 0; // Require >= 3px motion to count as a slash

    this.addBladePoint(x1, y1);
    const sliceAngle = Math.atan2(dy, dx);
    let slicedNow = 0;

    for (let i = 0; i < MAX_ORBS; i++) {
      if (!this.orbActive[i]) continue;
      const cx = this.orbX[i];
      const cy = this.orbY[i];
      // Only allow slicing once visible in the playfield
      if (cy > PLAY_BOTTOM + 24) continue;

      const isMine = this.orbKind[i] === KIND_MINE;
      const hitR = isMine ? this.orbR[i] * MINE_HIT_SCALE : this.orbR[i] + ORB_HIT_PAD;
      const distSq = distPointToSegmentSq(cx, cy, x0, y0, x1, y1);
      if (distSq > hitR * hitR) continue;

      this.orbActive[i] = 0;

      if (isMine) {
        this._handleMineHit(cx, cy, comfort);
        if (this.state === STATE_GAME_OVER) break;
      } else {
        slicedNow++;
        this._handleOrbSliced(i, cx, cy, sliceAngle, comfort);
      }
    }

    return slicedNow;
  }

  _addScore(pts) {
    this.score += pts;
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      if (!this.newRecordEmitted && this.score >= 5) {
        this.newRecordEmitted = true;
        this._pushEvent(EVT_NEW_RECORD, this.bestScore);
      }
    }
  }

  _handleOrbSliced(idx, cx, cy, sliceAngle, comfort) {
    const cfg = this.config;
    const style = this.orbStyle[idx];
    const pts = cfg.scoreMult;

    this.slicedTotal++;
    this.rawScore += 1;
    this._addScore(pts);
    this._spawnHalves(cx, cy, this.orbVx[idx], this.orbVy[idx], this.orbR[idx], style, sliceAngle);
    this._spawnParticles(cx, cy, 10, style, 1.0, comfort);
    this._spawnPopup(cx, cy - 8, 0, pts);

    // Multi-slice combo window
    this.comboCount++;
    this.comboTimer = COMBO_WINDOW;
    this.comboX = cx;
    this.comboY = cy;

    if (this.comboCount > this.bestCombo) {
      this.bestCombo = this.comboCount;
    }

    this._pushEvent(EVT_SLICE, this.comboCount);
  }

  _flushCombo(comfort) {
    if (this.comboCount >= 3) {
      const bonus = this.comboCount * this.config.scoreMult;
      this.rawScore += this.comboCount;
      this._addScore(bonus);
      this.hitstop = Math.max(this.hitstop, HITSTOP_COMBO);
      this.flashTimer = 0.16;
      this.flashKind = 1;
      this._spawnParticles(this.comboX, this.comboY, 14, 4, 1.25, comfort);
      this._spawnPopup(this.comboX, this.comboY - 20, 1, this.comboCount);
      this._pushEvent(EVT_COMBO, this.comboCount);
    }
    this.comboCount = 0;
    this.comboTimer = 0;
  }

  _handleMineHit(cx, cy, comfort) {
    this.comboCount = 0;
    this.comboTimer = 0;
    this.lives = Math.max(0, this.lives - 1);
    this.hitstop = HITSTOP_MINE;
    this.flashTimer = 0.24;
    this.flashKind = 2;
    this._spawnParticles(cx, cy, 18, 5, 1.35, comfort);
    this._spawnPopup(cx, cy - 10, 2, -1);
    this._pushEvent(EVT_MINE_HIT, this.lives);

    if (this.lives <= 0) {
      this.state = STATE_GAME_OVER;
      this._pushEvent(EVT_GAME_OVER, this.score);
    }
  }

  _handleOrbMissed(cx) {
    if (this.state !== STATE_PLAYING) return;
    this.lives = Math.max(0, this.lives - 1);
    this.flashTimer = 0.18;
    this.flashKind = 2;
    this._spawnPopup(cx, PLAY_BOTTOM - 26, 2, -1);
    this._pushEvent(EVT_MISS, this.lives);

    if (this.lives <= 0) {
      this.state = STATE_GAME_OVER;
      this._pushEvent(EVT_GAME_OVER, this.score);
    }
  }

  step(rawDt, comfort = false) {
    const dt = Math.min(0.05, Math.max(0, rawDt || 0));
    if (this.state === STATE_PAUSED) return;

    // Decay blade trail even during hitstop/game over so visuals settle cleanly
    let writeBlade = 0;
    for (let i = 0; i < this.bladeCount; i++) {
      const life = this.bladeLife[i] - dt;
      if (life > 0) {
        this.bladeX[writeBlade] = this.bladeX[i];
        this.bladeY[writeBlade] = this.bladeY[i];
        this.bladeLife[writeBlade] = life;
        writeBlade++;
      }
    }
    this.bladeCount = writeBlade;

    // Decay flash timer
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
    }

    // Update particles
    let writePart = 0;
    for (let i = 0; i < this.particleCount; i++) {
      const life = this.partLife[i] - dt;
      if (life > 0) {
        this.partX[writePart] = this.partX[i] + this.partVx[i] * dt;
        this.partY[writePart] = this.partY[i] + this.partVy[i] * dt;
        this.partVx[writePart] = this.partVx[i] * 0.96;
        this.partVy[writePart] = this.partVy[i] + 420 * dt;
        this.partLife[writePart] = life;
        this.partMaxLife[writePart] = this.partMaxLife[i];
        this.partSize[writePart] = this.partSize[i];
        this.partColor[writePart] = this.partColor[i];
        writePart++;
      }
    }
    this.particleCount = writePart;

    // Update floating popups
    for (let i = 0; i < MAX_POPUPS; i++) {
      if (!this.popActive[i]) continue;
      this.popLife[i] -= dt;
      if (this.popLife[i] <= 0) {
        this.popActive[i] = 0;
      } else {
        this.popY[i] += this.popVy[i] * dt;
      }
    }

    // Update sliced halves
    const grav = this.config.gravity;
    for (let i = 0; i < MAX_HALVES; i++) {
      if (!this.halfActive[i]) continue;
      this.halfLife[i] -= dt;
      if (this.halfLife[i] <= 0 || this.halfY[i] > WORLD_H + 60) {
        this.halfActive[i] = 0;
        continue;
      }
      this.halfVy[i] += grav * 1.15 * dt;
      this.halfX[i] += this.halfVx[i] * dt;
      this.halfY[i] += this.halfVy[i] * dt;
      this.halfAngle[i] += this.halfVrot[i] * dt;
    }

    if (this.state !== STATE_PLAYING) return;

    // Hitstop freeze for tactile combo/mine impact
    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - dt);
      return;
    }

    this.elapsed += dt;

    // Combo window resolution
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this._flushCombo(comfort);
      }
    }

    // Wave spawner
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this._spawnWave();
    }

    // 2x substepping for crisp 120Hz arc integration
    const subDt = dt * 0.5;
    for (let sub = 0; sub < 2; sub++) {
      for (let i = 0; i < MAX_ORBS; i++) {
        if (!this.orbActive[i]) continue;
        this.orbVy[i] += grav * subDt;
        this.orbX[i] += this.orbVx[i] * subDt;
        this.orbY[i] += this.orbVy[i] * subDt;
        this.orbRot[i] += this.orbVrot[i] * subDt;

        // Soft horizontal wall bounce to keep arcs inside 360px portrait stage
        const r = this.orbR[i];
        const minX = 16 + r;
        const maxX = WORLD_W - 16 - r;
        if (this.orbX[i] < minX) {
          this.orbX[i] = minX;
          this.orbVx[i] = Math.abs(this.orbVx[i]) * 0.85;
        } else if (this.orbX[i] > maxX) {
          this.orbX[i] = maxX;
          this.orbVx[i] = -Math.abs(this.orbVx[i]) * 0.85;
        }

        // Ceiling safety clamp so nothing ever overlaps y < SAFE_TOP
        const minY = PLAY_TOP + r;
        if (this.orbY[i] < minY) {
          this.orbY[i] = minY;
          if (this.orbVy[i] < 0) this.orbVy[i] = Math.abs(this.orbVy[i]) * 0.35;
        }

        if (this.orbY[i] < 580) {
          this.orbWasInPlay[i] = 1;
        }

        // Off-bottom exit check
        if (this.orbWasInPlay[i] && this.orbY[i] > WORLD_H + r + 14 && this.orbVy[i] > 0) {
          const wasMine = this.orbKind[i] === KIND_MINE;
          const x = this.orbX[i];
          this.orbActive[i] = 0;
          if (!wasMine) {
            this._handleOrbMissed(x);
            if (this.state === STATE_GAME_OVER) return;
          }
        }
      }
    }
  }

  getActiveOrbCount() {
    let n = 0;
    for (let i = 0; i < MAX_ORBS; i++) {
      if (this.orbActive[i]) n++;
    }
    return n;
  }
}
