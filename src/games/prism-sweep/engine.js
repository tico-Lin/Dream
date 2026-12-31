/**
 * Dream 2.0 — PRISM SWEEP Pure ESM Headless Engine (Classic Logic Minesweeper)
 * Zero external dependencies, zero-GC preallocated TypedArrays,
 * guaranteed first-click 3x3 safe zone (0-cluster flood-fill),
 * iterative BFS flood-fill (zero recursion overflow), 1-tap chord reveal,
 * flag safety guard, and endless board-clear streak scoring.
 */

export const DEFAULT_COLS = 7;
export const DEFAULT_ROWS = 9;
export const DEFAULT_MINES = 10;

export const PRISM_SWEEP_MODES = Object.freeze({
  easy: Object.freeze({
    id: "easy",
    label: "輕鬆",
    cols: 6,
    rows: 8,
    mineCount: 6,
    scoreMult: 0.85,
  }),
  standard: Object.freeze({
    id: "standard",
    label: "標準",
    cols: DEFAULT_COLS,
    rows: DEFAULT_ROWS,
    mineCount: DEFAULT_MINES,
    scoreMult: 1.0,
  }),
  challenge: Object.freeze({
    id: "challenge",
    label: "挑戰",
    cols: DEFAULT_COLS,
    rows: DEFAULT_ROWS,
    mineCount: 15,
    scoreMult: 1.35,
  }),
});

export function normalizeDifficulty(difficulty) {
  return Object.prototype.hasOwnProperty.call(PRISM_SWEEP_MODES, difficulty)
    ? difficulty
    : "standard";
}

export const STATE_HIDDEN = 0;
export const STATE_REVEALED = 1;
export const STATE_FLAGGED = 2;
export const STATE_EXPLODED = 3;

export const STATUS_READY = 0; // Waiting for first click (mines not yet placed)
export const STATUS_PLAYING = 1;
export const STATUS_WON = 2;
export const STATUS_LOST = 3;

export const EVT_NONE = 0;
export const EVT_REVEAL = 1 << 0;
export const EVT_FLAG = 1 << 1;
export const EVT_UNFLAG = 1 << 2;
export const EVT_CHORD = 1 << 3;
export const EVT_CHORD_HINT = 1 << 4;
export const EVT_WIN = 1 << 5;
export const EVT_BOOM = 1 << 6;

const NEIGHBOR_DC = new Int8Array([-1, 0, 1, -1, 1, -1, 0, 1]);
const NEIGHBOR_DR = new Int8Array([-1, -1, -1, 0, 0, 1, 1, 1]);

export function makeMulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class PrismSweepEngine {
  constructor({
    cols,
    rows,
    mineCount,
    difficulty = "standard",
    rng = Math.random,
  } = {}) {
    this.difficulty = normalizeDifficulty(difficulty);
    const mode = PRISM_SWEEP_MODES[this.difficulty];
    this.scoreMult = mode.scoreMult;
    this.cols = Math.max(3, (cols !== undefined ? cols : mode.cols) | 0);
    this.rows = Math.max(3, (rows !== undefined ? rows : mode.rows) | 0);
    this.cellCount = this.cols * this.rows;
    const maxAllowedMines = Math.max(1, this.cellCount - 1);
    const targetMines = mineCount !== undefined ? mineCount : mode.mineCount;
    this.mineCount = Math.min(Math.max(1, targetMines | 0), maxAllowedMines);
    this.rng = typeof rng === "function" ? rng : Math.random;

    // Preallocated zero-GC TypedArrays sized to max tier capacity (zero alloc on tier switch)
    this.capacity = Math.max(DEFAULT_COLS * DEFAULT_ROWS, this.cellCount);
    this.mines = new Uint8Array(this.capacity);
    this.counts = new Uint8Array(this.capacity);
    this.state = new Uint8Array(this.capacity);
    this.revealDist = new Uint8Array(this.capacity);
    this.revealDelay = new Float32Array(this.capacity);

    // Preallocated BFS & shuffle scratch buffers
    this.bfsQueue = new Int16Array(this.capacity);
    this.bfsStamp = new Uint16Array(this.capacity);
    this._stampId = 0;
    this.shuffleBuf = new Int16Array(this.capacity);

    // Per-action event outputs (zero allocation)
    this.lastRevealed = new Int16Array(this.capacity);
    this.lastRevealedCount = 0;
    this.lastMaxDist = 0;
    this.hintCells = new Int16Array(8);
    this.hintCount = 0;
    this.hintTimer = 0;
    this.lastActionCell = -1;
    this.eventFlags = EVT_NONE;

    // Session & board counters
    this.status = STATUS_READY;
    this.revealedSafeCount = 0;
    this.flagCount = 0;
    this.safeTarget = this.cellCount - this.mineCount;
    this.score = 0;
    this.streak = 0;
    this.boardsCleared = 0;
    this.moves = 0;
    this.elapsedSec = 0;
  }

  /**
   * Reset current board. When keepStreak is true, preserves cumulative score & streak
   * for endless board-clear progression ("下一局").
   */
  reset({ keepStreak = false, rng = null, difficulty = null } = {}) {
    if (typeof rng === "function") this.rng = rng;
    if (difficulty !== null && difficulty !== undefined) {
      this.difficulty = normalizeDifficulty(difficulty);
      const mode = PRISM_SWEEP_MODES[this.difficulty];
      this.cols = mode.cols;
      this.rows = mode.rows;
      this.cellCount = this.cols * this.rows;
      this.mineCount = Math.min(mode.mineCount, Math.max(1, this.cellCount - 1));
      this.scoreMult = mode.scoreMult;
    }
    this.mines.fill(0);
    this.counts.fill(0);
    this.state.fill(STATE_HIDDEN);
    this.revealDist.fill(0);
    this.revealDelay.fill(0);
    this.lastRevealedCount = 0;
    this.lastMaxDist = 0;
    this.hintCount = 0;
    this.hintTimer = 0;
    this.lastActionCell = -1;
    this.eventFlags = EVT_NONE;

    this.status = STATUS_READY;
    this.revealedSafeCount = 0;
    this.flagCount = 0;
    this.safeTarget = this.cellCount - this.mineCount;
    this.moves = 0;
    if (!keepStreak) {
      this.score = 0;
      this.streak = 0;
      this.boardsCleared = 0;
      this.elapsedSec = 0;
    }
  }

  indexOf(c, r) {
    if (!Number.isInteger(c) || !Number.isInteger(r)) return -1;
    if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) return -1;
    return r * this.cols + c;
  }

  getRemainingMines() {
    return this.mineCount - this.flagCount;
  }

  /**
   * Place mines lazily on first click so the tapped cell and its 3x3 neighborhood
   * are guaranteed mine-free (0-cluster flood-fill for 3-second zero-text onboarding).
   */
  _placeMinesSafe(safeC, safeR) {
    this.mines.fill(0);
    this.counts.fill(0);

    // Collect candidate cells excluding 3x3 neighborhood
    let candCount = 0;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        if (Math.abs(c - safeC) <= 1 && Math.abs(r - safeR) <= 1) continue;
        this.shuffleBuf[candCount++] = r * this.cols + c;
      }
    }

    // Fallback for tiny custom test boards where 3x3 exclusion leaves fewer cells than mineCount
    if (candCount < this.mineCount) {
      candCount = 0;
      const safeIdx = safeR * this.cols + safeC;
      for (let i = 0; i < this.cellCount; i++) {
        if (i === safeIdx) continue;
        this.shuffleBuf[candCount++] = i;
      }
    }

    // Partial Fisher-Yates shuffle for O(N) uniform mine placement
    const toPlace = Math.min(this.mineCount, candCount);
    for (let i = 0; i < toPlace; i++) {
      const randVal = this.rng();
      const clamped = Number.isFinite(randVal) ? Math.min(0.9999999, Math.max(0, randVal)) : 0;
      const j = i + Math.floor(clamped * (candCount - i));
      const tmp = this.shuffleBuf[i];
      this.shuffleBuf[i] = this.shuffleBuf[j];
      this.shuffleBuf[j] = tmp;
      this.mines[this.shuffleBuf[i]] = 1;
    }

    // Precompute neighbor mine counts (0..8)
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const idx = r * this.cols + c;
        if (this.mines[idx]) {
          this.counts[idx] = 0;
          continue;
        }
        let n = 0;
        for (let k = 0; k < 8; k++) {
          const nc = c + NEIGHBOR_DC[k];
          const nr = r + NEIGHBOR_DR[k];
          if (nc >= 0 && nc < this.cols && nr >= 0 && nr < this.rows) {
            n += this.mines[nr * this.cols + nc];
          }
        }
        this.counts[idx] = n;
      }
    }
  }

  _nextBfsStamp() {
    this._stampId = (this._stampId + 1) & 0xffff;
    if (this._stampId === 0) {
      this.bfsStamp.fill(0);
      this._stampId = 1;
    }
    return this._stampId;
  }

  /**
   * Iterative zero-GC BFS flood-fill starting from seedIdx.
   * Never reveals flagged cells and never overflows the JS call stack.
   */
  _floodRevealFrom(seedIdx) {
    const stamp = this._nextBfsStamp();
    let head = 0;
    let tail = 0;
    this.bfsQueue[tail++] = seedIdx;
    this.bfsStamp[seedIdx] = stamp;
    this.revealDist[seedIdx] = 0;

    let maxDist = 0;
    let newlyRevealed = 0;

    while (head < tail) {
      const cur = this.bfsQueue[head++];
      if (this.state[cur] !== STATE_HIDDEN) continue;
      if (this.mines[cur]) continue;

      this.state[cur] = STATE_REVEALED;
      const dist = this.revealDist[cur];
      if (dist > maxDist) maxDist = dist;
      this.revealDelay[cur] = dist * 0.026;
      this.lastRevealed[this.lastRevealedCount++] = cur;
      this.revealedSafeCount++;
      newlyRevealed++;

      if (this.counts[cur] === 0) {
        const cc = cur % this.cols;
        const cr = (cur - cc) / this.cols;
        for (let k = 0; k < 8; k++) {
          const nc = cc + NEIGHBOR_DC[k];
          const nr = cr + NEIGHBOR_DR[k];
          if (nc < 0 || nc >= this.cols || nr < 0 || nr >= this.rows) continue;
          const nIdx = nr * this.cols + nc;
          if (this.state[nIdx] !== STATE_HIDDEN) continue;
          if (this.bfsStamp[nIdx] === stamp) continue;
          this.bfsStamp[nIdx] = stamp;
          this.revealDist[nIdx] = dist + 1;
          this.bfsQueue[tail++] = nIdx;
        }
      }
    }

    if (maxDist > this.lastMaxDist) this.lastMaxDist = maxDist;
    return newlyRevealed;
  }

  _checkWin() {
    if (this.status !== STATUS_PLAYING) return false;
    if (this.revealedSafeCount >= this.safeTarget) {
      this.status = STATUS_WON;
      this.streak++;
      this.boardsCleared++;
      // Auto-flag remaining unflagged mines for crisp visual closure
      for (let i = 0; i < this.cellCount; i++) {
        if (this.mines[i] && this.state[i] === STATE_HIDDEN) {
          this.state[i] = STATE_FLAGGED;
          this.flagCount++;
        }
      }
      // Clear bonus + streak bonus
      this.score += Math.round((500 + this.streak * 200) * this.scoreMult);
      this.eventFlags |= EVT_WIN;
      return true;
    }
    return false;
  }

  _triggerBoom(idx) {
    this.state[idx] = STATE_EXPLODED;
    this.status = STATUS_LOST;
    this.lastActionCell = idx;
    this.eventFlags |= EVT_BOOM;
  }

  /**
   * Toggle flag on a hidden/flagged cell. No-op on revealed cells or finished boards.
   */
  toggleFlag(c, r) {
    this.eventFlags = EVT_NONE;
    this.lastRevealedCount = 0;
    this.hintCount = 0;

    if (this.status === STATUS_WON || this.status === STATUS_LOST) return EVT_NONE;
    const idx = this.indexOf(c, r);
    if (idx < 0) return EVT_NONE;

    const st = this.state[idx];
    if (st === STATE_HIDDEN) {
      this.state[idx] = STATE_FLAGGED;
      this.flagCount++;
      this.lastActionCell = idx;
      this.eventFlags = EVT_FLAG;
      return this.eventFlags;
    }
    if (st === STATE_FLAGGED) {
      this.state[idx] = STATE_HIDDEN;
      this.flagCount = Math.max(0, this.flagCount - 1);
      this.lastActionCell = idx;
      this.eventFlags = EVT_UNFLAG;
      return this.eventFlags;
    }
    return EVT_NONE;
  }

  /**
   * Reveal a hidden cell, or perform 1-tap Chord reveal on an already-revealed numbered cell.
   * Tapping a flagged cell is a strict no-op (flag safety guard).
   */
  reveal(c, r) {
    this.eventFlags = EVT_NONE;
    this.lastRevealedCount = 0;
    this.lastMaxDist = 0;
    this.hintCount = 0;

    if (this.status === STATUS_WON || this.status === STATUS_LOST) return EVT_NONE;
    const idx = this.indexOf(c, r);
    if (idx < 0) return EVT_NONE;

    const st = this.state[idx];
    // Flagged cells are protected from accidental reveal taps
    if (st === STATE_FLAGGED) return EVT_NONE;

    // 1-tap Chord reveal on already revealed numbered tile
    if (st === STATE_REVEALED) {
      return this.chord(c, r);
    }

    // First click initializes board with guaranteed 3x3 safe zone
    if (this.status === STATUS_READY) {
      this._placeMinesSafe(c, r);
      this.status = STATUS_PLAYING;
    }

    this.moves++;
    this.lastActionCell = idx;

    if (this.mines[idx]) {
      this._triggerBoom(idx);
      return this.eventFlags;
    }

    const opened = this._floodRevealFrom(idx);
    if (opened > 0) {
      this.score += Math.round(opened * 20 * this.scoreMult);
      this.eventFlags |= EVT_REVEAL;
      this._checkWin();
    }
    return this.eventFlags;
  }

  /**
   * 1-tap Chord open: when adjacent flags === counts[idx], reveal all unflagged hidden neighbors.
   * Otherwise emit EVT_CHORD_HINT with remaining hidden neighbors for gentle visual feedback.
   */
  chord(c, r) {
    this.eventFlags = EVT_NONE;
    this.lastRevealedCount = 0;
    this.lastMaxDist = 0;
    this.hintCount = 0;

    if (this.status !== STATUS_PLAYING) return EVT_NONE;
    const idx = this.indexOf(c, r);
    if (idx < 0) return EVT_NONE;
    if (this.state[idx] !== STATE_REVEALED) return EVT_NONE;

    const targetCount = this.counts[idx];
    if (targetCount === 0) return EVT_NONE;

    let adjFlags = 0;
    let hiddenCount = 0;
    for (let k = 0; k < 8; k++) {
      const nc = c + NEIGHBOR_DC[k];
      const nr = r + NEIGHBOR_DR[k];
      if (nc < 0 || nc >= this.cols || nr < 0 || nr >= this.rows) continue;
      const nIdx = nr * this.cols + nc;
      if (this.state[nIdx] === STATE_FLAGGED) {
        adjFlags++;
      } else if (this.state[nIdx] === STATE_HIDDEN) {
        this.hintCells[hiddenCount++] = nIdx;
      }
    }

    if (hiddenCount === 0) return EVT_NONE;

    if (adjFlags !== targetCount) {
      this.hintCount = hiddenCount;
      this.hintTimer = 0.24;
      this.lastActionCell = idx;
      this.eventFlags = EVT_CHORD_HINT;
      return this.eventFlags;
    }

    this.moves++;
    this.lastActionCell = idx;

    // First check if any unflagged hidden neighbor is a mine (wrong flag placed)
    let explodedIdx = -1;
    let totalOpened = 0;
    for (let i = 0; i < hiddenCount; i++) {
      const nIdx = this.hintCells[i];
      if (this.state[nIdx] !== STATE_HIDDEN) continue;
      if (this.mines[nIdx]) {
        if (explodedIdx < 0) explodedIdx = nIdx;
      } else {
        totalOpened += this._floodRevealFrom(nIdx);
      }
    }

    if (explodedIdx >= 0) {
      this._triggerBoom(explodedIdx);
      return this.eventFlags;
    }

    if (totalOpened > 0) {
      this.score += Math.round(totalOpened * 20 * this.scoreMult);
      this.eventFlags |= EVT_REVEAL | EVT_CHORD;
      this._checkWin();
    }
    return this.eventFlags;
  }

  /**
   * Advance cosmetic animation timers safely with strict dt clamping.
   */
  step(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    const clamped = Math.min(dt, 0.05);

    if (this.status === STATUS_PLAYING) {
      this.elapsedSec += clamped;
    }

    if (this.hintTimer > 0) {
      this.hintTimer = Math.max(0, this.hintTimer - clamped);
      if (this.hintTimer === 0) this.hintCount = 0;
    }

    for (let i = 0; i < this.cellCount; i++) {
      if (this.revealDelay[i] > 0) {
        const next = this.revealDelay[i] - clamped;
        this.revealDelay[i] = next > 0 ? next : 0;
      }
    }
  }

  getRank() {
    if (this.boardsCleared >= 5 || this.score >= 8000) return "S";
    if (this.boardsCleared >= 3 || this.score >= 4000) return "A";
    if (this.boardsCleared >= 1 || this.score >= 1500) return "B";
    return "C";
  }

  getAccuracy() {
    if (this.safeTarget <= 0) return 100;
    if (this.status === STATUS_WON) return 100;
    return Math.min(99, Math.round((this.revealedSafeCount / this.safeTarget) * 100));
  }
}
