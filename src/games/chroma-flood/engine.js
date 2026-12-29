/**
 * Dream 2.0 — CHROMA FLOOD Headless Pure-ESM Engine (v2.40.0)
 * 10x10 zero-pressure Flood-It puzzle with 5 dual-coded colors,
 * zero-GC pre-allocated TypedArrays, iterative BFS territory expansion,
 * greedy-solver-verified fair move budgets (parMoves + 2),
 * ripple animation timers, and endless streak progression.
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const PLAY_TOP = 166;

export const GRID = 10;
export const BOARD_LEN = GRID * GRID; // 100
export const NUM_COLORS = 5;
export const CELL_SIZE = 32;
export const BOARD_PX = GRID * CELL_SIZE; // 320
export const BOARD_X = (WORLD_W - BOARD_PX) / 2; // 20
export const BOARD_Y = 178; // >= 166 safe zone; bottom = 498

export const BAR_X = BOARD_X;
export const BAR_Y = 508;
export const BAR_W = BOARD_PX;
export const BAR_H = 22;

export const SWATCH_W = 58;
export const SWATCH_H = 58; // >= 44x44px WCAG 2.2 AAA
export const SWATCH_GAP = 8;
export const SWATCH_TOTAL_W = NUM_COLORS * SWATCH_W + (NUM_COLORS - 1) * SWATCH_GAP; // 322
export const SWATCH_X = (WORLD_W - SWATCH_TOTAL_W) / 2; // 19
export const SWATCH_Y = 548; // 548..606 <= 640

export const RIPPLE_STEP_SEC = 0.016;
export const RIPPLE_MAX_DELAY = 0.11;
export const RIPPLE_ANIM_SEC = 0.14;
export const CLEAR_ADVANCE_SEC = 0.72;

export const STATUS_PLAY = 0;
export const STATUS_CLEARED = 1;
export const STATUS_OVER = 2;

export const EVT_FLOOD = 1;
export const EVT_NOOP = 2;
export const EVT_CLEAR = 3;
export const EVT_OVER = 4;

const MAX_EVENTS = 16;

function createMulberry32(seed) {
  let a = seed >>> 0;
  return function nextRand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class ChromaFloodEngine {
  constructor({ seed = 1337 } = {}) {
    this.baseSeed = seed >>> 0;
    this.rng = createMulberry32(this.baseSeed);

    // Zero-GC pre-allocated TypedArrays
    this.board = new Uint8Array(BOARD_LEN);
    this.ownerMask = new Uint8Array(BOARD_LEN);
    this.bfsQueue = new Uint16Array(BOARD_LEN);
    this.bfsDist = new Uint8Array(BOARD_LEN);
    this.visitStamp = new Uint32Array(BOARD_LEN);
    this.stampCounter = 0;

    // Visual ripple buffers (zero-GC)
    this.ripplePrev = new Uint8Array(BOARD_LEN);
    this.rippleTimer = new Float32Array(BOARD_LEN);

    // Scratch buffers for zero-GC greedy solvability solver
    this.simBoard = new Uint8Array(BOARD_LEN);
    this.simMask = new Uint8Array(BOARD_LEN);
    this.simQueue = new Uint16Array(BOARD_LEN);
    this.simStamp = new Uint32Array(BOARD_LEN);
    this.simStampCounter = 0;

    // Event ring buffer
    this.evtType = new Uint8Array(MAX_EVENTS);
    this.evtA = new Int32Array(MAX_EVENTS);
    this.evtB = new Int32Array(MAX_EVENTS);
    this.evtCount = 0;

    this.score = 0;
    this.boardsCleared = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.movesUsed = 0;
    this.parMoves = 18;
    this.maxMoves = 20;
    this.movesLeft = 20;
    this.ownedCount = 1;
    this.lastCaptured = 0;
    this.status = STATUS_PLAY;
    this.elapsedSec = 0;
    this.clearDelayTimer = 0;
    this.boardIndex = 0;

    this.reset(this.baseSeed);
  }

  clearEvents() {
    this.evtCount = 0;
  }

  _emit(type, a = 0, b = 0) {
    if (this.evtCount < MAX_EVENTS) {
      const idx = this.evtCount++;
      this.evtType[idx] = type;
      this.evtA[idx] = a;
      this.evtB[idx] = b;
    }
  }

  _nextStamp() {
    this.stampCounter += 1;
    if (this.stampCounter >= 0xfffffffe) {
      this.visitStamp.fill(0);
      this.stampCounter = 1;
    }
    return this.stampCounter;
  }

  _nextSimStamp() {
    this.simStampCounter += 1;
    if (this.simStampCounter >= 0xfffffffe) {
      this.simStamp.fill(0);
      this.simStampCounter = 1;
    }
    return this.simStampCounter;
  }

  reset(seed = this.baseSeed) {
    this.baseSeed = seed >>> 0;
    this.rng = createMulberry32(this.baseSeed);
    this.score = 0;
    this.boardsCleared = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.boardIndex = 0;
    this.elapsedSec = 0;
    this.clearEvents();
    this._generateBoard();
  }

  nextBoard() {
    this.boardIndex += 1;
    this.clearEvents();
    this._generateBoard();
  }

  _generateBoard() {
    let attempts = 0;
    do {
      attempts += 1;
      for (let i = 0; i < BOARD_LEN; i++) {
        this.board[i] = (this.rng() * NUM_COLORS) | 0;
      }
      this._recomputeInitialOwner();
    } while (this.ownedCount >= BOARD_LEN && attempts < 16);

    // Guarantee non-trivial board even on degenerate RNG
    if (this.ownedCount >= BOARD_LEN) {
      this.board[BOARD_LEN - 1] = (this.board[0] + 1) % NUM_COLORS;
      this._recomputeInitialOwner();
    }

    for (let i = 0; i < BOARD_LEN; i++) {
      this.ripplePrev[i] = this.board[i];
      this.rippleTimer[i] = RIPPLE_ANIM_SEC;
    }

    const greedySteps = this._solveGreedy();
    this.parMoves = Math.max(1, greedySteps);
    // Fair budget: greedy optimal + 2 spare moves (tightens to +1 only after 5+ streak, never below par)
    const margin = this.boardsCleared >= 5 ? 1 : 2;
    this.maxMoves = this.parMoves + margin;
    this.movesUsed = 0;
    this.movesLeft = this.maxMoves;
    this.lastCaptured = 0;
    this.status = STATUS_PLAY;
    this.clearDelayTimer = 0;
  }

  _recomputeInitialOwner() {
    this.ownerMask.fill(0);
    const startColor = this.board[0];
    const stamp = this._nextStamp();
    let head = 0;
    let tail = 0;
    this.bfsQueue[tail++] = 0;
    this.visitStamp[0] = stamp;
    this.ownerMask[0] = 1;
    let count = 1;

    while (head < tail) {
      const idx = this.bfsQueue[head++];
      const r = (idx / GRID) | 0;
      const c = idx - r * GRID;

      if (r > 0) {
        const n = idx - GRID;
        if (this.visitStamp[n] !== stamp && this.board[n] === startColor) {
          this.visitStamp[n] = stamp;
          this.ownerMask[n] = 1;
          this.bfsQueue[tail++] = n;
          count += 1;
        }
      }
      if (r < GRID - 1) {
        const n = idx + GRID;
        if (this.visitStamp[n] !== stamp && this.board[n] === startColor) {
          this.visitStamp[n] = stamp;
          this.ownerMask[n] = 1;
          this.bfsQueue[tail++] = n;
          count += 1;
        }
      }
      if (c > 0) {
        const n = idx - 1;
        if (this.visitStamp[n] !== stamp && this.board[n] === startColor) {
          this.visitStamp[n] = stamp;
          this.ownerMask[n] = 1;
          this.bfsQueue[tail++] = n;
          count += 1;
        }
      }
      if (c < GRID - 1) {
        const n = idx + 1;
        if (this.visitStamp[n] !== stamp && this.board[n] === startColor) {
          this.visitStamp[n] = stamp;
          this.ownerMask[n] = 1;
          this.bfsQueue[tail++] = n;
          count += 1;
        }
      }
    }
    this.ownedCount = count;
  }

  /**
   * Zero-GC greedy solver: runs on simBoard/simMask to verify exact solvability
   * and determine a fair par move budget.
   */
  _solveGreedy() {
    this.simBoard.set(this.board);
    this.simMask.set(this.ownerMask);
    let owned = this.ownedCount;
    let steps = 0;

    while (owned < BOARD_LEN && steps < 40) {
      const curColor = this.simBoard[0];
      let bestColor = -1;
      let bestGain = -1;

      for (let color = 0; color < NUM_COLORS; color++) {
        if (color === curColor) continue;
        const gain = this._simCountGain(color);
        if (gain > bestGain) {
          bestGain = gain;
          bestColor = color;
        }
      }

      if (bestColor < 0 || bestGain <= 0) break;
      owned += this._simApply(bestColor);
      steps += 1;
    }

    return Math.max(1, steps);
  }

  _simCountGain(targetColor) {
    const stamp = this._nextSimStamp();
    let head = 0;
    let tail = 0;
    let gain = 0;

    for (let i = 0; i < BOARD_LEN; i++) {
      if (this.simMask[i] === 1) {
        this.simStamp[i] = stamp;
        this.simQueue[tail++] = i;
      }
    }

    while (head < tail) {
      const idx = this.simQueue[head++];
      const r = (idx / GRID) | 0;
      const c = idx - r * GRID;

      if (r > 0) {
        const n = idx - GRID;
        if (this.simStamp[n] !== stamp && this.simBoard[n] === targetColor) {
          this.simStamp[n] = stamp;
          this.simQueue[tail++] = n;
          gain += 1;
        }
      }
      if (r < GRID - 1) {
        const n = idx + GRID;
        if (this.simStamp[n] !== stamp && this.simBoard[n] === targetColor) {
          this.simStamp[n] = stamp;
          this.simQueue[tail++] = n;
          gain += 1;
        }
      }
      if (c > 0) {
        const n = idx - 1;
        if (this.simStamp[n] !== stamp && this.simBoard[n] === targetColor) {
          this.simStamp[n] = stamp;
          this.simQueue[tail++] = n;
          gain += 1;
        }
      }
      if (c < GRID - 1) {
        const n = idx + 1;
        if (this.simStamp[n] !== stamp && this.simBoard[n] === targetColor) {
          this.simStamp[n] = stamp;
          this.simQueue[tail++] = n;
          gain += 1;
        }
      }
    }
    return gain;
  }

  _simApply(targetColor) {
    const stamp = this._nextSimStamp();
    let head = 0;
    let tail = 0;
    let gain = 0;

    for (let i = 0; i < BOARD_LEN; i++) {
      if (this.simMask[i] === 1) {
        this.simBoard[i] = targetColor;
        this.simStamp[i] = stamp;
        this.simQueue[tail++] = i;
      }
    }

    while (head < tail) {
      const idx = this.simQueue[head++];
      const r = (idx / GRID) | 0;
      const c = idx - r * GRID;

      if (r > 0) {
        const n = idx - GRID;
        if (this.simStamp[n] !== stamp && this.simBoard[n] === targetColor) {
          this.simStamp[n] = stamp;
          this.simMask[n] = 1;
          this.simQueue[tail++] = n;
          gain += 1;
        }
      }
      if (r < GRID - 1) {
        const n = idx + GRID;
        if (this.simStamp[n] !== stamp && this.simBoard[n] === targetColor) {
          this.simStamp[n] = stamp;
          this.simMask[n] = 1;
          this.simQueue[tail++] = n;
          gain += 1;
        }
      }
      if (c > 0) {
        const n = idx - 1;
        if (this.simStamp[n] !== stamp && this.simBoard[n] === targetColor) {
          this.simStamp[n] = stamp;
          this.simMask[n] = 1;
          this.simQueue[tail++] = n;
          gain += 1;
        }
      }
      if (c < GRID - 1) {
        const n = idx + 1;
        if (this.simStamp[n] !== stamp && this.simBoard[n] === targetColor) {
          this.simStamp[n] = stamp;
          this.simMask[n] = 1;
          this.simQueue[tail++] = n;
          gain += 1;
        }
      }
    }
    return gain;
  }

  get currentColor() {
    return this.board[0];
  }

  /**
   * Side-effect-free preview of how many new tiles selecting `color` would capture.
   */
  getPreviewCapture(color) {
    if (color < 0 || color >= NUM_COLORS || color === this.board[0]) return 0;
    this.simBoard.set(this.board);
    this.simMask.set(this.ownerMask);
    return this._simCountGain(color);
  }

  /**
   * Returns the greedy-best next color for optional subtle move-0 hint or headless autoplay.
   */
  getBestMoveColor() {
    const cur = this.board[0];
    let bestColor = -1;
    let bestGain = -1;
    for (let c = 0; c < NUM_COLORS; c++) {
      if (c === cur) continue;
      const g = this.getPreviewCapture(c);
      if (g > bestGain) {
        bestGain = g;
        bestColor = c;
      }
    }
    return bestColor;
  }

  applyColor(color) {
    if (this.status !== STATUS_PLAY) {
      return { changed: false, captured: 0, status: this.status };
    }
    if (!Number.isInteger(color) || color < 0 || color >= NUM_COLORS) {
      return { changed: false, captured: 0, status: this.status };
    }

    const prevColor = this.board[0];
    if (color === prevColor) {
      this._emit(EVT_NOOP, color, 0);
      return { changed: false, captured: 0, status: this.status };
    }

    const stamp = this._nextStamp();
    let head = 0;
    let tail = 0;
    let captured = 0;

    // Seed BFS with all currently owned cells, ripple outward by Manhattan distance from (0,0)
    for (let i = 0; i < BOARD_LEN; i++) {
      if (this.ownerMask[i] === 1) {
        this.ripplePrev[i] = prevColor;
        this.board[i] = color;
        const r = (i / GRID) | 0;
        const c = i - r * GRID;
        const delay = Math.min(RIPPLE_MAX_DELAY, (r + c) * RIPPLE_STEP_SEC * 0.5);
        this.rippleTimer[i] = -delay;
        this.visitStamp[i] = stamp;
        this.bfsDist[i] = 0;
        this.bfsQueue[tail++] = i;
      }
    }

    while (head < tail) {
      const idx = this.bfsQueue[head++];
      const nextDist = this.bfsDist[idx] + 1;
      const r = (idx / GRID) | 0;
      const c = idx - r * GRID;

      if (r > 0) {
        const n = idx - GRID;
        if (this.visitStamp[n] !== stamp && this.board[n] === color) {
          this.visitStamp[n] = stamp;
          this.ownerMask[n] = 1;
          this.bfsDist[n] = nextDist;
          this.ripplePrev[n] = prevColor;
          this.rippleTimer[n] = -Math.min(RIPPLE_MAX_DELAY, nextDist * RIPPLE_STEP_SEC);
          this.bfsQueue[tail++] = n;
          captured += 1;
        }
      }
      if (r < GRID - 1) {
        const n = idx + GRID;
        if (this.visitStamp[n] !== stamp && this.board[n] === color) {
          this.visitStamp[n] = stamp;
          this.ownerMask[n] = 1;
          this.bfsDist[n] = nextDist;
          this.ripplePrev[n] = prevColor;
          this.rippleTimer[n] = -Math.min(RIPPLE_MAX_DELAY, nextDist * RIPPLE_STEP_SEC);
          this.bfsQueue[tail++] = n;
          captured += 1;
        }
      }
      if (c > 0) {
        const n = idx - 1;
        if (this.visitStamp[n] !== stamp && this.board[n] === color) {
          this.visitStamp[n] = stamp;
          this.ownerMask[n] = 1;
          this.bfsDist[n] = nextDist;
          this.ripplePrev[n] = prevColor;
          this.rippleTimer[n] = -Math.min(RIPPLE_MAX_DELAY, nextDist * RIPPLE_STEP_SEC);
          this.bfsQueue[tail++] = n;
          captured += 1;
        }
      }
      if (c < GRID - 1) {
        const n = idx + 1;
        if (this.visitStamp[n] !== stamp && this.board[n] === color) {
          this.visitStamp[n] = stamp;
          this.ownerMask[n] = 1;
          this.bfsDist[n] = nextDist;
          this.ripplePrev[n] = prevColor;
          this.rippleTimer[n] = -Math.min(RIPPLE_MAX_DELAY, nextDist * RIPPLE_STEP_SEC);
          this.bfsQueue[tail++] = n;
          captured += 1;
        }
      }
    }

    this.ownedCount += captured;
    this.lastCaptured = captured;
    this.movesUsed += 1;
    this.movesLeft = Math.max(0, this.maxMoves - this.movesUsed);

    // Move score
    const movePts = captured * 10 + (captured >= 8 ? captured * 5 : 0);
    this.score += movePts;

    // Check WIN before LOSS (clearing on the final move is a win!)
    if (this.ownedCount >= BOARD_LEN) {
      this.boardsCleared += 1;
      this.streak += 1;
      if (this.streak > this.bestStreak) this.bestStreak = this.streak;
      const clearBonus = 500 + this.movesLeft * 120 + this.streak * 150;
      this.score += clearBonus;
      this.status = STATUS_CLEARED;
      this.clearDelayTimer = CLEAR_ADVANCE_SEC;
      this._emit(EVT_FLOOD, captured, this.ownedCount);
      this._emit(EVT_CLEAR, clearBonus, this.streak);
      return { changed: true, captured, status: this.status };
    }

    this._emit(EVT_FLOOD, captured, this.ownedCount);

    if (this.movesLeft <= 0) {
      this.status = STATUS_OVER;
      this._emit(EVT_OVER, this.score, this.boardsCleared);
      return { changed: true, captured, status: this.status };
    }

    return { changed: true, captured, status: this.status };
  }

  step(rawDt) {
    if (!Number.isFinite(rawDt) || rawDt <= 0) return;
    const dt = Math.min(rawDt, 0.05);
    this.elapsedSec += dt;

    for (let i = 0; i < BOARD_LEN; i++) {
      if (this.rippleTimer[i] < RIPPLE_ANIM_SEC) {
        const next = this.rippleTimer[i] + dt;
        this.rippleTimer[i] = next > RIPPLE_ANIM_SEC ? RIPPLE_ANIM_SEC : next;
      }
    }

    if (this.status === STATUS_CLEARED) {
      this.clearDelayTimer -= dt;
      if (this.clearDelayTimer <= 0) {
        this.nextBoard();
      }
    }
  }
}
