/**
 * Dream 2.0 — LUMEN PIPE Pure ESM Headless Engine (v2.42.0)
 * Classic Pipe Rotation / Netwalk topology puzzle:
 * - Zero external dependencies, zero-GC pre-allocated TypedArrays
 * - Deterministic mulberry32 PRNG + Randomized Iterative DFS Spanning Tree
 *   guaranteeing 100% solvability, zero islands, and zero boundary leaks
 * - Mathematical Spanning Tree theorem: litCount === totalCells guarantees
 *   all edges matched, zero leaks, and full power connectivity (naturally
 *   accepting symmetric 180-deg straight pipes and alternative valid trees)
 * - Progressive portrait-safe grid sizing (4x4 -> 5x5 -> 6x6), every cell >= 52px
 * - Strict Test 59 zero-pressure puzzle (no countdown timer, no pause-on-blur)
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const SAFE_TOP = 166;

export const MAX_GRID = 6;
export const MAX_CELLS = MAX_GRID * MAX_GRID; // 36

export const DIR_N = 1; // 0001
export const DIR_E = 2; // 0010
export const DIR_S = 4; // 0100
export const DIR_W = 8; // 1000

export const BAR_X = 20;
export const BAR_Y = 524;
export const BAR_W = 320;
export const BAR_H = 12;

export const HINT_BTN = Object.freeze({ x: 20, y: 552, w: 152, h: 52 });
export const RESET_BTN = Object.freeze({ x: 188, y: 552, w: 152, h: 52 });

export const ROT_ANIM_SEC = 0.1;
export const PULSE_ANIM_SEC = 0.28;
export const CLEAR_CELEBRATE_SEC = 0.55;
export const HINT_DURATION_SEC = 1.8;

export const STATUS_PLAY = 0;
export const STATUS_CLEARED = 1;

export const EVT_ROTATE = 1;
export const EVT_TERMINAL = 2;
export const EVT_CLEAR = 3;
export const EVT_NOOP = 4;
export const EVT_HINT = 5;
export const EVT_RESET = 6;

const MAX_EVENTS = 24;

// Neighbor offsets for [N, E, S, W]
const DR = new Int8Array([-1, 0, 1, 0]);
const DC = new Int8Array([0, 1, 0, -1]);
const BIT = new Uint8Array([DIR_N, DIR_E, DIR_S, DIR_W]);
const OPP = new Uint8Array([DIR_S, DIR_W, DIR_N, DIR_E]);

// 4-bit popcount lookup table
const POP4 = new Uint8Array([0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4]);

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rotCW(mask) {
  return ((mask << 1) | (mask >>> 3)) & 0x0f;
}

export function getMaskPeriod(mask) {
  if (mask === 0 || mask === 15) return 1;
  if (mask === 5 || mask === 10) return 2;
  return 4;
}

export function popcount4(mask) {
  return POP4[mask & 0x0f];
}

export function getGridMetrics(grid) {
  if (grid <= 4) {
    // 4 * 76 + 3 * 4 = 316 -> x = 22..338, y = 186..502
    return { grid: 4, cellSize: 76, gap: 4, boardPx: 316, boardX: 22, boardY: 186 };
  }
  if (grid === 5) {
    // 5 * 60 + 4 * 4 = 316 -> x = 22..338, y = 186..502
    return { grid: 5, cellSize: 60, gap: 4, boardPx: 316, boardX: 22, boardY: 186 };
  }
  // 6 * 52 + 5 * 2 = 322 -> x = 19..341, y = 186..508
  return { grid: 6, cellSize: 52, gap: 2, boardPx: 322, boardX: 19, boardY: 186 };
}

export function getStageGridSize(stage) {
  if (stage <= 1) return 4;
  if (stage <= 3) return 5;
  return 6;
}

export class LumenPipeEngine {
  constructor(seed = 20260242) {
    this.baseSeed = (seed >>> 0) || 20260242;

    // Zero-GC pre-allocated state arrays
    this.baseMask = new Uint8Array(MAX_CELLS);
    this.initialMask = new Uint8Array(MAX_CELLS);
    this.currMask = new Uint8Array(MAX_CELLS);
    this.isTerminal = new Uint8Array(MAX_CELLS);
    this.litMask = new Uint8Array(MAX_CELLS);
    this.prevLitMask = new Uint8Array(MAX_CELLS);
    this.litDist = new Uint8Array(MAX_CELLS);
    this.rotAnim = new Float32Array(MAX_CELLS);
    this.pulseAnim = new Float32Array(MAX_CELLS);

    // Zero-GC traversal scratch buffers
    this.bfsQueue = new Uint16Array(MAX_CELLS);
    this.dfsStack = new Uint16Array(MAX_CELLS);
    this.visitStamp = new Uint32Array(MAX_CELLS);
    this._stamp = 0;
    this._dirOrder = new Uint8Array(4);

    // Fixed-size event ring buffer
    this.evtType = new Uint8Array(MAX_EVENTS);
    this.evtA = new Int32Array(MAX_EVENTS);
    this.evtB = new Int32Array(MAX_EVENTS);
    this.evtCount = 0;

    // Scalar game state
    this.status = STATUS_PLAY;
    this.stage = 1;
    this.grid = 4;
    this.totalCells = 16;
    this.cellSize = 76;
    this.gap = 4;
    this.boardPx = 316;
    this.boardX = 22;
    this.boardY = 186;
    this.sourceIdx = 10;

    this.moves = 0;
    this.parMoves = 0;
    this.litCount = 0;
    this.litTerminals = 0;
    this.totalTerminals = 0;
    this.maxLitDist = 1;

    this.score = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.stagesCleared = 0;
    this.clearTimer = 0;
    this.hintIdx = -1;
    this.hintTimer = 0;
    this.hintsUsedStage = 0;
    this.timeSec = 0;

    this.startNewRun(this.baseSeed);
  }

  _pushEvent(type, a = 0, b = 0) {
    if (this.evtCount >= MAX_EVENTS) return;
    const i = this.evtCount++;
    this.evtType[i] = type;
    this.evtA[i] = a;
    this.evtB[i] = b;
  }

  clearEvents() {
    this.evtCount = 0;
  }

  startNewRun(seed = this.baseSeed) {
    this.baseSeed = (seed >>> 0) || 20260242;
    this.stage = 1;
    this.score = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.stagesCleared = 0;
    this.timeSec = 0;
    this.clearEvents();
    this._loadStage(this.stage);
  }

  _nextStamp() {
    this._stamp = (this._stamp + 1) >>> 0;
    if (this._stamp === 0) {
      this.visitStamp.fill(0);
      this._stamp = 1;
    }
    return this._stamp;
  }

  _loadStage(stageNum) {
    this.stage = stageNum;
    const g = getStageGridSize(stageNum);
    const m = getGridMetrics(g);
    this.grid = m.grid;
    this.totalCells = g * g;
    this.cellSize = m.cellSize;
    this.gap = m.gap;
    this.boardPx = m.boardPx;
    this.boardX = m.boardX;
    this.boardY = m.boardY;

    const mid = (g >> 1);
    this.sourceIdx = mid * g + mid;

    this.status = STATUS_PLAY;
    this.moves = 0;
    this.clearTimer = 0;
    this.hintIdx = -1;
    this.hintTimer = 0;
    this.hintsUsedStage = 0;

    this.baseMask.fill(0);
    this.initialMask.fill(0);
    this.currMask.fill(0);
    this.isTerminal.fill(0);
    this.litMask.fill(0);
    this.prevLitMask.fill(0);
    this.litDist.fill(0);
    this.rotAnim.fill(0);
    this.pulseAnim.fill(0);

    const rng = mulberry32((this.baseSeed ^ Math.imul(stageNum, 0x9e3779b1)) >>> 0);

    // 1. Randomized Iterative DFS Spanning Tree from sourceIdx
    const stamp = this._nextStamp();
    let sp = 0;
    this.dfsStack[sp++] = this.sourceIdx;
    this.visitStamp[this.sourceIdx] = stamp;

    const dirs = this._dirOrder;
    while (sp > 0) {
      const cur = this.dfsStack[sp - 1];
      const cr = (cur / g) | 0;
      const cc = cur - cr * g;

      // Fisher-Yates shuffle 4 directions in-place
      dirs[0] = 0;
      dirs[1] = 1;
      dirs[2] = 2;
      dirs[3] = 3;
      for (let i = 3; i > 0; i--) {
        const j = (rng() * (i + 1)) | 0;
        const tmp = dirs[i];
        dirs[i] = dirs[j];
        dirs[j] = tmp;
      }

      let carved = false;
      for (let k = 0; k < 4; k++) {
        const d = dirs[k];
        const nr = cr + DR[d];
        const nc = cc + DC[d];
        if (nr < 0 || nr >= g || nc < 0 || nc >= g) continue;
        const ni = nr * g + nc;
        if (this.visitStamp[ni] === stamp) continue;

        this.visitStamp[ni] = stamp;
        this.baseMask[cur] |= BIT[d];
        this.baseMask[ni] |= OPP[d];
        this.dfsStack[sp++] = ni;
        carved = true;
        break;
      }

      if (!carved) {
        sp--;
      }
    }

    // 2. Mark terminal bulbs (degree 1, excluding source)
    let termCount = 0;
    for (let i = 0; i < this.totalCells; i++) {
      if (i !== this.sourceIdx && POP4[this.baseMask[i]] === 1) {
        this.isTerminal[i] = 1;
        termCount++;
      }
    }
    this.totalTerminals = termCount;

    // 3. Deterministic scramble with guaranteed unsolved initial board
    let par = 0;
    let rotatedTiles = 0;
    const scrambleProb = stageNum <= 1 ? 0.62 : stageNum <= 3 ? 0.78 : 0.86;

    for (let i = 0; i < this.totalCells; i++) {
      const base = this.baseMask[i];
      const period = getMaskPeriod(base);
      let mask = base;
      let rotSteps = 0;

      if (period > 1 && rng() < scrambleProb) {
        rotSteps = 1 + ((rng() * (period - 1)) | 0);
        for (let r = 0; r < rotSteps; r++) {
          mask = rotCW(mask);
        }
        rotatedTiles++;
        par += (period - rotSteps) % period;
      }

      this.currMask[i] = mask;
      this.initialMask[i] = mask;
    }

    // Ensure at least 3 rotated tiles (or all rotatable if fewer)
    if (rotatedTiles < 3) {
      for (let i = 0; i < this.totalCells && rotatedTiles < 3; i++) {
        if (this.currMask[i] !== this.baseMask[i]) continue;
        const period = getMaskPeriod(this.baseMask[i]);
        if (period <= 1) continue;
        this.currMask[i] = rotCW(this.currMask[i]);
        this.initialMask[i] = this.currMask[i];
        rotatedTiles++;
        par += (period - 1) % period;
      }
    }

    this._recomputePower(false);

    // Extra safety: guarantee initial board is NEVER already solved
    if (this.litCount >= this.totalCells) {
      for (let i = 0; i < this.totalCells; i++) {
        const period = getMaskPeriod(this.baseMask[i]);
        if (period > 1) {
          this.currMask[i] = rotCW(this.currMask[i]);
          this.initialMask[i] = this.currMask[i];
          break;
        }
      }
      par = this._computeMinMovesToSolution();
      this._recomputePower(false);
    }

    this.parMoves = Math.max(1, par);
  }

  _computeMinMovesToSolution() {
    let total = 0;
    for (let i = 0; i < this.totalCells; i++) {
      const target = this.baseMask[i];
      const period = getMaskPeriod(target);
      if (period <= 1) continue;
      let m = this.currMask[i];
      for (let k = 0; k < period; k++) {
        if (m === target) {
          total += k;
          break;
        }
        m = rotCW(m);
      }
    }
    return total;
  }

  _recomputePower(recordPulse = true) {
    const g = this.grid;
    const total = this.totalCells;

    for (let i = 0; i < total; i++) {
      this.prevLitMask[i] = this.litMask[i];
      this.litMask[i] = 0;
      this.litDist[i] = 0;
    }

    const stamp = this._nextStamp();
    let head = 0;
    let tail = 0;

    this.bfsQueue[tail++] = this.sourceIdx;
    this.visitStamp[this.sourceIdx] = stamp;
    this.litMask[this.sourceIdx] = 1;
    this.litDist[this.sourceIdx] = 0;

    let lit = 0;
    let terms = 0;
    let maxD = 1;

    while (head < tail) {
      const cur = this.bfsQueue[head++];
      const curMask = this.currMask[cur];
      const curDist = this.litDist[cur];
      lit++;
      if (this.isTerminal[cur]) terms++;
      if (curDist > maxD) maxD = curDist;

      const cr = (cur / g) | 0;
      const cc = cur - cr * g;

      for (let d = 0; d < 4; d++) {
        if ((curMask & BIT[d]) === 0) continue;
        const nr = cr + DR[d];
        const nc = cc + DC[d];
        if (nr < 0 || nr >= g || nc < 0 || nc >= g) continue;
        const ni = nr * g + nc;
        if (this.visitStamp[ni] === stamp) continue;
        if ((this.currMask[ni] & OPP[d]) === 0) continue;

        this.visitStamp[ni] = stamp;
        this.litMask[ni] = 1;
        this.litDist[ni] = curDist + 1;
        this.bfsQueue[tail++] = ni;
      }
    }

    if (recordPulse) {
      for (let i = 0; i < total; i++) {
        if (this.litMask[i] === 1 && this.prevLitMask[i] === 0) {
          this.pulseAnim[i] = PULSE_ANIM_SEC;
        }
      }
    }

    this.litCount = lit;
    this.litTerminals = terms;
    this.maxLitDist = maxD;
  }

  rotateCell(idx) {
    if (this.status !== STATUS_PLAY) return false;
    if (idx < 0 || idx >= this.totalCells) return false;

    const cur = this.currMask[idx];
    if (cur === 0 || cur === 15) {
      this._pushEvent(EVT_NOOP, idx, 0);
      return false;
    }

    const prevLit = this.litCount;
    const prevTerms = this.litTerminals;

    this.currMask[idx] = rotCW(cur);
    this.rotAnim[idx] = -Math.PI * 0.5;
    this.moves++;

    this._recomputePower(true);

    if (this.hintIdx === idx && this.currMask[idx] === this.baseMask[idx]) {
      this.hintIdx = -1;
      this.hintTimer = 0;
    }

    const deltaLit = this.litCount - prevLit;
    this._pushEvent(EVT_ROTATE, idx, deltaLit);

    if (this.litTerminals > prevTerms) {
      this._pushEvent(EVT_TERMINAL, this.litTerminals, this.totalTerminals);
    }

    if (this.litCount === this.totalCells) {
      this.status = STATUS_CLEARED;
      this.clearTimer = CLEAR_CELEBRATE_SEC;
      this.stagesCleared++;
      this.streak++;
      if (this.streak > this.bestStreak) this.bestStreak = this.streak;

      const basePts = 100 + this.stage * 30;
      const parBonus =
        this.moves <= this.parMoves && this.hintsUsedStage === 0
          ? 80 + this.stage * 15
          : Math.max(0, 40 - Math.max(0, this.moves - this.parMoves) * 5);
      const streakBonus = Math.min(this.streak, 10) * 15;
      this.score += basePts + parBonus + streakBonus;

      // Pulse all tiles for high-voltage clear celebration
      for (let i = 0; i < this.totalCells; i++) {
        this.pulseAnim[i] = PULSE_ANIM_SEC;
      }

      this._pushEvent(EVT_CLEAR, this.stage, this.score);
    }

    return true;
  }

  resetCurrentStage() {
    if (this.status !== STATUS_PLAY) return false;
    if (this.moves === 0 && this.hintIdx < 0) return false;
    for (let i = 0; i < this.totalCells; i++) {
      this.currMask[i] = this.initialMask[i];
      this.rotAnim[i] = 0;
      this.pulseAnim[i] = 0;
    }
    this.moves = 0;
    this.hintIdx = -1;
    this.hintTimer = 0;
    this._recomputePower(false);
    this._pushEvent(EVT_RESET, this.stage, 0);
    return true;
  }

  requestHint() {
    if (this.status !== STATUS_PLAY) return -1;
    const g = this.grid;
    let bestIdx = -1;

    // Prefer a misaligned tile that is already lit or adjacent to a lit tile
    for (let i = 0; i < this.totalCells; i++) {
      if (this.currMask[i] === this.baseMask[i]) continue;
      if (this.litMask[i] === 1) {
        bestIdx = i;
        break;
      }
      const r = (i / g) | 0;
      const c = i - r * g;
      let adjLit = false;
      for (let d = 0; d < 4; d++) {
        const nr = r + DR[d];
        const nc = c + DC[d];
        if (nr < 0 || nr >= g || nc < 0 || nc >= g) continue;
        if (this.litMask[nr * g + nc] === 1) {
          adjLit = true;
          break;
        }
      }
      if (adjLit && bestIdx < 0) {
        bestIdx = i;
      }
    }

    if (bestIdx < 0) {
      for (let i = 0; i < this.totalCells; i++) {
        if (this.currMask[i] !== this.baseMask[i]) {
          bestIdx = i;
          break;
        }
      }
    }

    if (bestIdx >= 0) {
      this.hintIdx = bestIdx;
      this.hintTimer = HINT_DURATION_SEC;
      this.hintsUsedStage++;
      this._pushEvent(EVT_HINT, bestIdx, 0);
    }
    return bestIdx;
  }

  hitTestCell(wx, wy) {
    const rx = wx - this.boardX;
    const ry = wy - this.boardY;
    if (rx < 0 || ry < 0 || rx >= this.boardPx || ry >= this.boardPx) return -1;
    const stride = this.cellSize + this.gap;
    const col = Math.floor(rx / stride);
    const row = Math.floor(ry / stride);
    if (col < 0 || col >= this.grid || row < 0 || row >= this.grid) return -1;
    return row * this.grid + col;
  }

  getCellRect(idx) {
    const r = (idx / this.grid) | 0;
    const c = idx - r * this.grid;
    const stride = this.cellSize + this.gap;
    return {
      x: this.boardX + c * stride,
      y: this.boardY + r * stride,
      w: this.cellSize,
      h: this.cellSize,
    };
  }

  step(dt) {
    const clamped = dt > 0.05 ? 0.05 : dt < 0 ? 0 : dt;
    this.timeSec += clamped;

    const rotStep = (Math.PI * 0.5 / ROT_ANIM_SEC) * clamped;
    for (let i = 0; i < this.totalCells; i++) {
      const ra = this.rotAnim[i];
      if (ra < 0) {
        const next = ra + rotStep;
        this.rotAnim[i] = next >= 0 ? 0 : next;
      }
      const pa = this.pulseAnim[i];
      if (pa > 0) {
        const next = pa - clamped;
        this.pulseAnim[i] = next <= 0 ? 0 : next;
      }
    }

    if (this.hintTimer > 0) {
      this.hintTimer = Math.max(0, this.hintTimer - clamped);
      if (this.hintTimer === 0) this.hintIdx = -1;
    }

    if (this.status === STATUS_CLEARED) {
      this.clearTimer -= clamped;
      if (this.clearTimer <= 0) {
        this._loadStage(this.stage + 1);
      }
    }
  }
}
