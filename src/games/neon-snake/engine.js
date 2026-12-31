/**
 * Dream 2.0 — NEON SNAKE Pure Deterministic Engine
 * Zero external dependencies, zero per-tick allocations,
 * 16x16 grid with dual-buffer prev/curr TypedArrays for 60/120Hz smooth interpolation,
 * 2-slot direction input buffer preventing 180-degree self-collision,
 * safe tail-chasing semantics, O(N) guaranteed food spawn, and 3-tier logistic S-curve speed ramps.
 */

export const GRID_SIZE = 16;
export const CELL_COUNT = GRID_SIZE * GRID_SIZE; // 256

export const DIR_UP = 0;
export const DIR_RIGHT = 1;
export const DIR_DOWN = 2;
export const DIR_LEFT = 3;

export const EVT_EAT = 1 << 0;
export const EVT_CRASH = 1 << 1;
export const EVT_WIN = 1 << 2;
export const EVT_GAME_OVER = 1 << 3;
export const EVT_TURN = 1 << 4;

const DX = new Int8Array([0, 1, 0, -1]);
const DY = new Int8Array([-1, 0, 1, 0]);
const START_X = new Int8Array([7, 6, 5]);
const START_Y = new Int8Array([8, 8, 8]);

export const MAX_STEP_SEC = 0.175; // ~5.7 tiles/sec initial (standard baseline)
export const MIN_STEP_SEC = 0.078; // ~12.8 tiles/sec cap (standard baseline)

export const NEON_SNAKE_MODE_ORDER = Object.freeze(["easy", "standard", "challenge"]);
export const NEON_SNAKE_MODES = Object.freeze({
  easy: Object.freeze({
    id: "easy",
    label: "輕鬆",
    maxStepSec: 0.22,
    minStepSec: 0.118,
    slope: 0.12,
    midpoint: 18,
    scoreMult: 0.85,
  }),
  standard: Object.freeze({
    id: "standard",
    label: "標準",
    maxStepSec: MAX_STEP_SEC,
    minStepSec: MIN_STEP_SEC,
    slope: 0.14,
    midpoint: 14,
    scoreMult: 1.0,
  }),
  challenge: Object.freeze({
    id: "challenge",
    label: "挑戰",
    maxStepSec: 0.145,
    minStepSec: 0.062,
    slope: 0.16,
    midpoint: 10,
    scoreMult: 1.35,
  }),
});

export function normalizeNeonSnakeMode(mode) {
  return typeof mode === "string" && Object.prototype.hasOwnProperty.call(NEON_SNAKE_MODES, mode)
    ? mode
    : "standard";
}

export function makeMulberry32(seed = 1337) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class NeonSnakeEngine {
  constructor(rngOrOpts = makeMulberry32(1337), options = {}) {
    let initialRng = makeMulberry32(1337);
    let initialMode = "standard";
    if (typeof rngOrOpts === "function") {
      initialRng = rngOrOpts;
      initialMode = options?.mode;
    } else if (rngOrOpts && typeof rngOrOpts === "object") {
      initialRng =
        typeof rngOrOpts.rng === "function"
          ? rngOrOpts.rng
          : makeMulberry32(rngOrOpts.seed ?? 1337);
      initialMode = rngOrOpts.mode;
    }

    this.rng = initialRng;
    this.mode = normalizeNeonSnakeMode(initialMode);
    this.modeSpec = NEON_SNAKE_MODES[this.mode];

    // Head is index 0, tail is index length - 1
    this.segX = new Uint8Array(CELL_COUNT);
    this.segY = new Uint8Array(CELL_COUNT);
    this.prevX = new Uint8Array(CELL_COUNT);
    this.prevY = new Uint8Array(CELL_COUNT);
    this.occ = new Uint8Array(CELL_COUNT);
    this._freeCells = new Uint8Array(CELL_COUNT);

    // 2-slot ring direction queue
    this.inputQueue = new Uint8Array(2);
    this.qHead = 0;
    this.qLen = 0;

    this.length = 3;
    this.dir = DIR_RIGHT;
    this.foodX = 11;
    this.foodY = 8;

    this.score = 0;
    this.eaten = 0;
    this.stepAccum = 0;
    this.stepSec = this.modeSpec.maxStepSec;
    this.wavePos = -1; // Energy wave traveling 0 -> length on eat
    this.waitingForInput = true;
    this.paused = false;
    this.won = false;
    this.gameOver = false;
    this._events = 0;

    this.reset(this.rng);
  }

  setMode(mode, rng = this.rng) {
    this.mode = normalizeNeonSnakeMode(mode);
    this.modeSpec = NEON_SNAKE_MODES[this.mode];
    this.reset(rng);
    return this.mode;
  }

  reset(rng = this.rng) {
    this.rng = typeof rng === "function" ? rng : makeMulberry32(rng ?? 1337);
    this.occ.fill(0);
    this.qHead = 0;
    this.qLen = 0;

    // Spawn centered away from walls, facing RIGHT (zero-GC)
    this.length = 3;
    this.dir = DIR_RIGHT;
    for (let i = 0; i < 3; i++) {
      const x = START_X[i];
      const y = START_Y[i];
      this.segX[i] = x;
      this.segY[i] = y;
      this.prevX[i] = x;
      this.prevY[i] = y;
      this.occ[y * GRID_SIZE + x] = 1;
    }

    this.score = 0;
    this.eaten = 0;
    this.stepAccum = 0;
    this.stepSec = this._computeStepSec(0);
    this.wavePos = -1;
    this.waitingForInput = true;
    this.paused = false;
    this.won = false;
    this.gameOver = false;
    this._events = 0;

    this._spawnFood();
  }

  /**
   * Deterministic state loader for headless unit tests.
   * segments: [[x, y], ...] with index 0 as head.
   */
  loadState(segments, dir, foodX, foodY, eaten = 0) {
    this.occ.fill(0);
    this.qHead = 0;
    this.qLen = 0;
    this.length = Math.min(CELL_COUNT, Math.max(1, segments.length));
    this.dir = dir;
    for (let i = 0; i < this.length; i++) {
      const x = segments[i][0];
      const y = segments[i][1];
      this.segX[i] = x;
      this.segY[i] = y;
      this.prevX[i] = x;
      this.prevY[i] = y;
      this.occ[y * GRID_SIZE + x] = 1;
    }
    this.foodX = foodX;
    this.foodY = foodY;
    this.eaten = Math.max(0, eaten);
    this.score = Math.round(this.eaten * 100 * this.modeSpec.scoreMult);
    this.stepAccum = 0;
    this.stepSec = this._computeStepSec(this.eaten);
    this.wavePos = -1;
    this.waitingForInput = false;
    this.paused = false;
    this.won = false;
    this.gameOver = false;
    this._events = 0;
  }

  _computeStepSec(eaten) {
    const spec = this.modeSpec;
    const sig = 1 / (1 + Math.exp(spec.slope * (eaten - spec.midpoint)));
    return spec.minStepSec + (spec.maxStepSec - spec.minStepSec) * sig;
  }

  _spawnFood() {
    let freeCount = 0;
    for (let i = 0; i < CELL_COUNT; i++) {
      if (this.occ[i] === 0) {
        this._freeCells[freeCount++] = i;
      }
    }
    if (freeCount === 0) {
      this.foodX = -1;
      this.foodY = -1;
      return false;
    }
    const pick = Math.min(freeCount - 1, Math.floor(this.rng() * freeCount));
    const cell = this._freeCells[pick];
    this.foodX = cell % GRID_SIZE;
    this.foodY = (cell / GRID_SIZE) | 0;
    return true;
  }

  setPaused(paused) {
    if (this.gameOver) return false;
    const next = Boolean(paused);
    if (this.paused === next) return this.paused;
    this.paused = next;
    return this.paused;
  }

  queueDirection(dir) {
    if (dir !== DIR_UP && dir !== DIR_RIGHT && dir !== DIR_DOWN && dir !== DIR_LEFT) {
      return false;
    }
    if (this.gameOver || this.paused) return false;

    // First input starts the run immediately (rejecting 180-deg reverse into neck)
    if (this.waitingForInput) {
      if ((dir ^ 2) === this.dir) return false;
      this.waitingForInput = false;
      if (dir !== this.dir) {
        this.inputQueue[0] = dir;
        this.qHead = 0;
        this.qLen = 1;
      }
      // Trigger immediate first step feel without waiting a full tick
      this.stepAccum = this.stepSec * 0.85;
      return true;
    }

    if (this.qLen >= 2) return false;
    const refDir =
      this.qLen > 0 ? this.inputQueue[(this.qHead + this.qLen - 1) & 1] : this.dir;

    // Reject same direction or 180-degree reversal
    if (dir === refDir || (dir ^ 2) === refDir) return false;

    const tailSlot = (this.qHead + this.qLen) & 1;
    this.inputQueue[tailSlot] = dir;
    this.qLen += 1;
    return true;
  }

  stepTick() {
    if (this.gameOver || this.paused || this.waitingForInput) return false;

    // Pop 1 buffered direction if present
    if (this.qLen > 0) {
      const nextDir = this.inputQueue[this.qHead];
      this.qHead = (this.qHead + 1) & 1;
      this.qLen -= 1;
      if (nextDir !== this.dir && (nextDir ^ 2) !== this.dir) {
        this.dir = nextDir;
        this._events |= EVT_TURN;
      }
    }

    const headX = this.segX[0];
    const headY = this.segY[0];
    const nx = headX + DX[this.dir];
    const ny = headY + DY[this.dir];

    // Wall collision
    if (nx < 0 || nx >= GRID_SIZE || ny < 0 || ny >= GRID_SIZE) {
      this.gameOver = true;
      this._events |= EVT_CRASH | EVT_GAME_OVER;
      return false;
    }

    const willEat = nx === this.foodX && ny === this.foodY;
    const tailIdx = this.length - 1;
    const oldTailCell = this.segY[tailIdx] * GRID_SIZE + this.segX[tailIdx];

    // Safe tail-chasing: if NOT eating, tail vacates before head collision check
    if (!willEat) {
      this.occ[oldTailCell] = 0;
    }

    const nextCell = ny * GRID_SIZE + nx;
    if (this.occ[nextCell] === 1) {
      // Restore tail occupancy for accurate visual state on crash
      if (!willEat) this.occ[oldTailCell] = 1;
      this.gameOver = true;
      this._events |= EVT_CRASH | EVT_GAME_OVER;
      return false;
    }

    // Snapshot current positions into prevX/prevY for smooth 60/120Hz interpolation
    for (let i = 0; i < this.length; i++) {
      this.prevX[i] = this.segX[i];
      this.prevY[i] = this.segY[i];
    }

    if (willEat && this.length < CELL_COUNT) {
      // New tail stays at previous tail position for 1 tick (zero snap/teleport)
      const tailX = this.segX[tailIdx];
      const tailY = this.segY[tailIdx];
      this.segX[this.length] = tailX;
      this.segY[this.length] = tailY;
      this.prevX[this.length] = tailX;
      this.prevY[this.length] = tailY;
      this.length += 1;
    }

    // Shift body segments forward (head at 0)
    const shiftEnd = willEat ? this.length - 2 : this.length - 1;
    for (let i = shiftEnd; i >= 1; i--) {
      this.segX[i] = this.segX[i - 1];
      this.segY[i] = this.segY[i - 1];
    }
    this.segX[0] = nx;
    this.segY[0] = ny;
    this.occ[nextCell] = 1;

    if (willEat) {
      this.eaten += 1;
      const basePts = 100 + Math.min(200, Math.floor(this.eaten / 5) * 20);
      this.score += Math.round(basePts * this.modeSpec.scoreMult);
      this.stepSec = this._computeStepSec(this.eaten);
      this.wavePos = 0;
      this._events |= EVT_EAT;

      const spawned = this._spawnFood();
      if (!spawned) {
        // Full-board victory!
        this.won = true;
        this.gameOver = true;
        this.score += Math.round(5000 * this.modeSpec.scoreMult);
        this._events |= EVT_WIN | EVT_GAME_OVER;
      }
    }

    return true;
  }

  step(dt) {
    const clamped = Number.isFinite(dt) ? Math.min(0.05, Math.max(0, dt)) : 0;
    if (this.gameOver || this.paused || this.waitingForInput) return;

    if (this.wavePos >= 0) {
      this.wavePos += clamped * 28;
      if (this.wavePos > this.length + 2) this.wavePos = -1;
    }

    this.stepAccum += clamped;
    // Cap catch-up to 2 ticks max so extreme stalls never teleport into walls
    let ticks = 0;
    while (this.stepAccum >= this.stepSec && ticks < 2 && !this.gameOver) {
      this.stepAccum -= this.stepSec;
      this.stepTick();
      ticks += 1;
    }
  }

  getInterpAlpha() {
    if (this.waitingForInput || this.gameOver || this.stepSec <= 0) return 1;
    return Math.min(1, Math.max(0, this.stepAccum / this.stepSec));
  }

  consumeEvents() {
    const e = this._events;
    this._events = 0;
    return e;
  }

  getRank() {
    const m = this.modeSpec.scoreMult;
    if (this.won || this.eaten >= 45 || this.score >= 6000 * m) return "S";
    if (this.eaten >= 25 || this.score >= 3000 * m) return "A";
    if (this.eaten >= 12 || this.score >= 1300 * m) return "B";
    return "C";
  }

  getSummary() {
    return {
      score: Math.floor(this.score),
      length: this.length,
      eaten: this.eaten,
      combo: this.eaten,
      won: this.won,
      rank: this.getRank(),
      trackId: this.mode,
    };
  }
}
