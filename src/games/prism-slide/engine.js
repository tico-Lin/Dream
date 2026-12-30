/**
 * Dream 2.0 — PRISM SLIDE Engine (Pure Headless ESM, Zero DOM, Zero-GC Sliding Tile Puzzle)
 * Supports 3x3 (輕鬆) & 4x4 (標準) boards with dual-guaranteed 100% solvability
 * (reverse non-backtracking legal walk + mathematical inversion-parity check),
 * single-tap multi-tile row/column push, 90ms zero-GC tween offsets,
 * locked-in home-slot detection, and Test 59 zero-pressure flow (no timer / no Game Over).
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const BOARD_X = 16;
export const BOARD_Y = 204;
export const BOARD_SIZE = 328;
export const BOARD_PAD = 8;
export const CELL_GAP = 6;

export const MAX_CELLS = 16;
export const MAX_PARTICLES = 36;
export const TWEEN_SEC = 0.09; // 90ms crisp tactile slide

export const STATE_PLAYING = 0;
export const STATE_CLEARED = 1;

export const EVT_NONE = 0;
export const EVT_SLIDE = 1;
export const EVT_LOCK = 2;
export const EVT_CLEAR = 3;
export const EVT_NEW_RECORD = 4;

function createRng(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Mathematical solvability invariant for N x N sliding puzzle.
 * - Odd N (3x3): inversions must be even.
 * - Even N (4x4): (inversions + emptyRowFromBottom_1indexed) must be odd.
 */
export function isSolvable(board, size) {
  const n = size * size;
  let inversions = 0;
  let emptyIdx = 0;
  for (let i = 0; i < n; i++) {
    const vi = board[i];
    if (vi === 0) {
      emptyIdx = i;
      continue;
    }
    for (let j = i + 1; j < n; j++) {
      const vj = board[j];
      if (vj !== 0 && vi > vj) inversions++;
    }
  }
  if (size % 2 === 1) {
    return inversions % 2 === 0;
  }
  const emptyRowFromTop = Math.floor(emptyIdx / size);
  const emptyRowFromBottom = size - emptyRowFromTop; // 1-indexed from bottom
  return (inversions + emptyRowFromBottom) % 2 === 1;
}

export function getCellMetrics(size) {
  const inner = BOARD_SIZE - BOARD_PAD * 2;
  const cellSize = (inner - CELL_GAP * (size - 1)) / size;
  const step = cellSize + CELL_GAP;
  return { cellSize, step, originX: BOARD_X + BOARD_PAD, originY: BOARD_Y + BOARD_PAD };
}

export class PrismSlideEngine {
  constructor(size = 3, seed = 2026055) {
    this._seed = seed >>> 0;
    this._rng = createRng(this._seed);

    this.board = new Uint8Array(MAX_CELLS);
    this.offsetX = new Float32Array(MAX_CELLS);
    this.offsetY = new Float32Array(MAX_CELLS);
    this.lockFlash = new Float32Array(MAX_CELLS);
    this._moveBuf = new Uint8Array(4);

    // Zero-GC Particle Pool
    this.partLife = new Float32Array(MAX_PARTICLES);
    this.partMaxLife = new Float32Array(MAX_PARTICLES);
    this.partX = new Float32Array(MAX_PARTICLES);
    this.partY = new Float32Array(MAX_PARTICLES);
    this.partVx = new Float32Array(MAX_PARTICLES);
    this.partVy = new Float32Array(MAX_PARTICLES);
    this.partColorIdx = new Uint8Array(MAX_PARTICLES);

    this.events = new Uint8Array(16);
    this.eventCount = 0;

    this.bestScoreRef = 0;
    this.size = size === 4 ? 4 : 3;
    this.reset(this.size, this._seed);
  }

  setBestScoreRef(best) {
    this.bestScoreRef = Math.max(0, Math.floor(best || 0));
  }

  _emit(evt) {
    if (this.eventCount < this.events.length) {
      this.events[this.eventCount++] = evt;
    }
  }

  reset(size = this.size, seed = null) {
    this.size = size === 4 ? 4 : 3;
    if (seed !== null && seed !== undefined) {
      this._seed = seed >>> 0;
    }
    this._rng = createRng(this._seed);

    const n = this.size * this.size;
    for (let i = 0; i < MAX_CELLS; i++) {
      this.board[i] = i < n - 1 ? i + 1 : 0;
      this.offsetX[i] = 0;
      this.offsetY[i] = 0;
      this.lockFlash[i] = 0;
    }
    this.partLife.fill(0);
    this.emptyIdx = n - 1;
    this.state = STATE_PLAYING;
    this.moves = 0;
    this.lastPushCount = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.score = 0;
    this.elapsed = 0;
    this.idleSec = 0;
    this.clearWave = 0;
    this.newRecordTriggered = false;
    this.eventCount = 0;

    // Reverse legal non-backtracking walk guarantees 100% solvability & balanced scramble
    const walkSteps = this.size === 4 ? 120 : 48;
    let prevEmpty = -1;
    for (let s = 0; s < walkSteps; s++) {
      const er = Math.floor(this.emptyIdx / this.size);
      const ec = this.emptyIdx % this.size;
      let count = 0;
      if (er > 0) {
        const idx = (er - 1) * this.size + ec;
        if (idx !== prevEmpty) this._moveBuf[count++] = idx;
      }
      if (er < this.size - 1) {
        const idx = (er + 1) * this.size + ec;
        if (idx !== prevEmpty) this._moveBuf[count++] = idx;
      }
      if (ec > 0) {
        const idx = er * this.size + (ec - 1);
        if (idx !== prevEmpty) this._moveBuf[count++] = idx;
      }
      if (ec < this.size - 1) {
        const idx = er * this.size + (ec + 1);
        if (idx !== prevEmpty) this._moveBuf[count++] = idx;
      }
      const pick = this._moveBuf[Math.floor(this._rng() * count)];
      prevEmpty = this.emptyIdx;
      this.board[this.emptyIdx] = this.board[pick];
      this.board[pick] = 0;
      this.emptyIdx = pick;
    }

    // Ensure board is never accidentally left in solved state after scramble
    if (this.isSolved()) {
      const swapA = this.emptyIdx > 0 ? this.emptyIdx - 1 : 1;
      this.board[this.emptyIdx] = this.board[swapA];
      this.board[swapA] = 0;
      this.emptyIdx = swapA;
    }
  }

  isSolved() {
    const n = this.size * this.size;
    for (let i = 0; i < n - 1; i++) {
      if (this.board[i] !== i + 1) return false;
    }
    return this.board[n - 1] === 0;
  }

  countLocked() {
    const n = this.size * this.size;
    let locked = 0;
    for (let i = 0; i < n - 1; i++) {
      if (this.board[i] === i + 1) locked++;
    }
    return locked;
  }

  isMovable(idx) {
    if (this.state !== STATE_PLAYING) return false;
    const n = this.size * this.size;
    if (idx < 0 || idx >= n || idx === this.emptyIdx) return false;
    const r = Math.floor(idx / this.size);
    const c = idx % this.size;
    const er = Math.floor(this.emptyIdx / this.size);
    const ec = this.emptyIdx % this.size;
    return r === er || c === ec;
  }

  /**
   * Single-tap multi-tile row/column push:
   * Tapping any tile in the same row or column as the empty slot shifts the entire segment toward emptyIdx.
   */
  tapCell(idx) {
    this.eventCount = 0;
    if (!this.isMovable(idx)) return false;

    const r = Math.floor(idx / this.size);
    const c = idx % this.size;
    const er = Math.floor(this.emptyIdx / this.size);
    const ec = this.emptyIdx % this.size;

    const dr = Math.sign(r - er); // Direction from empty toward tapped tile
    const dc = Math.sign(c - ec);
    const dist = Math.abs(r - er) + Math.abs(c - ec);

    let newlyLocked = 0;
    const metrics = getCellMetrics(this.size);

    for (let step = 0; step < dist; step++) {
      const dstR = er + dr * step;
      const dstC = ec + dc * step;
      const srcR = er + dr * (step + 1);
      const srcC = ec + dc * (step + 1);
      const dstIdx = dstR * this.size + dstC;
      const srcIdx = srcR * this.size + srcC;

      const tileVal = this.board[srcIdx];
      this.board[dstIdx] = tileVal;
      // Offset points back toward previous cell so visual glides smoothly to dstIdx
      this.offsetX[dstIdx] = dc;
      this.offsetY[dstIdx] = dr;

      if (tileVal === dstIdx + 1) {
        newlyLocked++;
        this.lockFlash[dstIdx] = 1.0;
        const px = metrics.originX + dstC * metrics.step + metrics.cellSize * 0.5;
        const py = metrics.originY + dstR * metrics.step + metrics.cellSize * 0.5;
        this._spawnParticles(px, py, 6, 0);
      }
    }

    this.board[idx] = 0;
    this.offsetX[idx] = 0;
    this.offsetY[idx] = 0;
    this.emptyIdx = idx;

    this.moves++;
    this.lastPushCount = dist;
    this.idleSec = 0;

    if (newlyLocked > 0) {
      this.combo += newlyLocked;
      if (this.combo > this.bestCombo) this.bestCombo = this.combo;
      this._emit(EVT_LOCK);
    } else {
      this.combo = 0;
      this._emit(EVT_SLIDE);
    }

    if (this.isSolved()) {
      this.state = STATE_CLEARED;
      this.clearWave = 0;
      const base = this.size === 4 ? 2200 : 1200;
      const par = this.size === 4 ? 65 : 22;
      const effBonus = Math.max(0, (par - this.moves) * (this.size === 4 ? 22 : 30));
      const comboBonus = this.bestCombo * 45;
      this.score = Math.max(200, base + effBonus + comboBonus);
      this._emit(EVT_CLEAR);

      if (!this.newRecordTriggered && this.bestScoreRef > 0 && this.score > this.bestScoreRef) {
        this.newRecordTriggered = true;
        this._emit(EVT_NEW_RECORD);
      }

      // Celebratory center burst
      this._spawnParticles(BOARD_X + BOARD_SIZE * 0.5, BOARD_Y + BOARD_SIZE * 0.5, 24, 2);
    }

    return true;
  }

  /**
   * Directional push: (dr, dc) is the direction the tile moves INTO the empty slot.
   * Example: pressing Right (0, +1) pushes the tile to the left of emptyIdx rightward.
   */
  slideDir(dr, dc) {
    if (this.state !== STATE_PLAYING) return false;
    const er = Math.floor(this.emptyIdx / this.size);
    const ec = this.emptyIdx % this.size;
    const srcR = er - dr;
    const srcC = ec - dc;
    if (srcR < 0 || srcR >= this.size || srcC < 0 || srcC >= this.size) return false;
    return this.tapCell(srcR * this.size + srcC);
  }

  /**
   * Returns an adjacent tile index for gentle 3-second zero-text opening nudge cue.
   */
  getNudgeTileIdx() {
    if (this.state !== STATE_PLAYING) return -1;
    const er = Math.floor(this.emptyIdx / this.size);
    const ec = this.emptyIdx % this.size;
    const dirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    let fallback = -1;
    for (let i = 0; i < 4; i++) {
      const r = er + dirs[i][0];
      const c = ec + dirs[i][1];
      if (r < 0 || r >= this.size || c < 0 || c >= this.size) continue;
      const idx = r * this.size + c;
      if (fallback < 0) fallback = idx;
      // Prefer a tile that would immediately lock into emptyIdx
      if (this.board[idx] === this.emptyIdx + 1) return idx;
    }
    return fallback;
  }

  _spawnParticles(x, y, count, colorIdx) {
    let spawned = 0;
    for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
      if (this.partLife[i] <= 0) {
        const ang = this._rng() * Math.PI * 2;
        const spd = 40 + this._rng() * 140;
        this.partX[i] = x;
        this.partY[i] = y;
        this.partVx[i] = Math.cos(ang) * spd;
        this.partVy[i] = Math.sin(ang) * spd;
        this.partMaxLife[i] = 0.28 + this._rng() * 0.26;
        this.partLife[i] = this.partMaxLife[i];
        this.partColorIdx[i] = colorIdx;
        spawned++;
      }
    }
  }

  step(dtSec) {
    const dt = Math.min(0.05, Math.max(0, dtSec || 0));
    if (this.state === STATE_PLAYING) {
      this.elapsed += dt;
      this.idleSec += dt;
    } else if (this.state === STATE_CLEARED) {
      this.clearWave = Math.min(2.0, this.clearWave + dt * 2.4);
    }

    const decay = dt / TWEEN_SEC;
    const n = this.size * this.size;
    for (let i = 0; i < n; i++) {
      if (this.offsetX[i] !== 0) {
        const v = this.offsetX[i];
        this.offsetX[i] = Math.abs(v) <= decay ? 0 : v - Math.sign(v) * decay;
      }
      if (this.offsetY[i] !== 0) {
        const v = this.offsetY[i];
        this.offsetY[i] = Math.abs(v) <= decay ? 0 : v - Math.sign(v) * decay;
      }
      if (this.lockFlash[i] > 0) {
        this.lockFlash[i] = Math.max(0, this.lockFlash[i] - dt * 3.2);
      }
    }

    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.partLife[i] > 0) {
        this.partLife[i] = Math.max(0, this.partLife[i] - dt);
        this.partX[i] += this.partVx[i] * dt;
        this.partY[i] += this.partVy[i] * dt;
        this.partVx[i] *= 0.95;
        this.partVy[i] *= 0.95;
      }
    }
  }
}
