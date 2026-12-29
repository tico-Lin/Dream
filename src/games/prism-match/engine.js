/**
 * Dream 2.0 — PRISM MATCH Pure ESM Match-3 Cascade Engine
 * Zero external dependencies, zero-GC preallocated TypedArrays (7x7 = 49 cells),
 * deterministic PRNG, guaranteed zero initial matches & at least 1 valid move,
 * snappy <= 135ms swap/clear/fall state machine, invalid-swap bounce-back,
 * automatic deadlock shuffle, 30-move arcade score attack with cascade bonus moves,
 * and strict Test 59 zero-pressure turn-based compliance.
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const PLAY_TOP = 166;
export const GRID = 7;
export const BOARD_LEN = GRID * GRID;
export const CELL_SIZE = 46;
export const BOARD_PX = GRID * CELL_SIZE; // 322
export const BOARD_X = (WORLD_W - BOARD_PX) * 0.5; // 19
export const BOARD_Y = 196; // >= PLAY_TOP (166), bottom at 518 -> 122px bottom breathing room

export const GEM_KINDS = 5;
export const EMPTY = 255;
export const INITIAL_MOVES = 30;
export const MAX_MOVES = 30;

export const PHASE_IDLE = 0;
export const PHASE_SWAP = 1;
export const PHASE_SWAP_BACK = 2;
export const PHASE_CLEAR = 3;
export const PHASE_FALL = 4;
export const PHASE_OVER = 5;

export const DUR_SWAP = 0.115;
export const DUR_CLEAR = 0.11;
export const DUR_FALL = 0.135;

export const EVT_SWAP = 1;
export const EVT_SWAP_INVALID = 2;
export const EVT_CLEAR = 3;
export const EVT_SHUFFLE = 4;
export const EVT_BONUS_MOVE = 5;
export const EVT_GAME_OVER = 6;

const MAX_EVENTS = 16;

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

export class PrismMatchEngine {
  constructor(options = {}) {
    this._seed = (options.seed ?? 0x73c1a94d) >>> 0;
    this._rng = mulberry32(this._seed);

    // Zero-GC TypedArrays
    this.board = new Uint8Array(BOARD_LEN);
    this.matchMask = new Uint8Array(BOARD_LEN);
    this.fallFromRow = new Int8Array(BOARD_LEN);

    // Zero-GC event ring buffer
    this.evtType = new Uint8Array(MAX_EVENTS);
    this.evtA = new Int32Array(MAX_EVENTS);
    this.evtB = new Int32Array(MAX_EVENTS);
    this.evtCount = 0;

    // Reusable hint output
    this.hintA = -1;
    this.hintB = -1;

    this.reset(this._seed);
  }

  reset(seed = this._seed) {
    this._seed = seed >>> 0;
    this._rng = mulberry32(this._seed);

    this.phase = PHASE_IDLE;
    this.phaseTimer = 0;
    this.score = 0;
    this.movesLeft = INITIAL_MOVES;
    this.movesUsed = 0;
    this.cascadeDepth = 0;
    this.maxCascade = 0;
    this.totalCleared = 0;
    this.idleSec = 0;

    this.swapA = -1;
    this.swapB = -1;
    this.evtCount = 0;
    this.matchMask.fill(0);
    for (let i = 0; i < BOARD_LEN; i++) {
      this.fallFromRow[i] = Math.floor(i / GRID);
    }

    this._generateValidBoard();
    this._refreshHint();
  }

  clearEvents() {
    this.evtCount = 0;
  }

  _pushEvent(type, a = 0, b = 0) {
    if (this.evtCount >= MAX_EVENTS) return;
    const idx = this.evtCount++;
    this.evtType[idx] = type;
    this.evtA[idx] = a;
    this.evtB[idx] = b;
  }

  getRank() {
    if (this.score >= 3600) return "S";
    if (this.score >= 2200) return "A";
    if (this.score >= 1100) return "B";
    return "C";
  }

  _randGem() {
    return Math.floor(this._rng() * GEM_KINDS);
  }

  _generateValidBoard() {
    for (let attempt = 0; attempt < 40; attempt++) {
      for (let r = 0; r < GRID; r++) {
        for (let c = 0; c < GRID; c++) {
          const idx = r * GRID + c;
          let g = this._randGem();
          // Avoid immediate horizontal or vertical 3-in-a-row
          for (let tries = 0; tries < GEM_KINDS; tries++) {
            const badH =
              c >= 2 &&
              this.board[idx - 1] === g &&
              this.board[idx - 2] === g;
            const badV =
              r >= 2 &&
              this.board[idx - GRID] === g &&
              this.board[idx - GRID * 2] === g;
            if (!badH && !badV) break;
            g = (g + 1) % GEM_KINDS;
          }
          this.board[idx] = g;
        }
      }
      if (this.findValidMove()) return;
    }
    // Deterministic fallback: force a guaranteed valid horizontal swap at (0,0)-(0,1)
    const g = this.board[2];
    this.board[0] = g;
    this.board[1] = (g + 1) % GEM_KINDS;
    this.board[GRID + 1] = g;
    this.board[GRID * 2 + 1] = g;
    // Clear any accidental initial match
    this._breakInitialMatches();
  }

  _breakInitialMatches() {
    for (let guard = 0; guard < 12; guard++) {
      if (this._scanMatches() === 0) break;
      for (let i = 0; i < BOARD_LEN; i++) {
        if (this.matchMask[i]) {
          this.board[i] = (this.board[i] + 1) % GEM_KINDS;
        }
      }
    }
    this.matchMask.fill(0);
  }

  /**
   * Scans board for all horizontal and vertical runs >= 3.
   * Marks matching indices in this.matchMask (deduplicated union) and returns count.
   */
  _scanMatches() {
    this.matchMask.fill(0);

    // Horizontal runs
    for (let r = 0; r < GRID; r++) {
      let c = 0;
      while (c < GRID) {
        const idx = r * GRID + c;
        const val = this.board[idx];
        if (val === EMPTY) {
          c++;
          continue;
        }
        let end = c + 1;
        while (end < GRID && this.board[r * GRID + end] === val) {
          end++;
        }
        if (end - c >= 3) {
          for (let k = c; k < end; k++) {
            this.matchMask[r * GRID + k] = 1;
          }
        }
        c = end;
      }
    }

    // Vertical runs
    for (let c = 0; c < GRID; c++) {
      let r = 0;
      while (r < GRID) {
        const idx = r * GRID + c;
        const val = this.board[idx];
        if (val === EMPTY) {
          r++;
          continue;
        }
        let end = r + 1;
        while (end < GRID && this.board[end * GRID + c] === val) {
          end++;
        }
        if (end - r >= 3) {
          for (let k = r; k < end; k++) {
            this.matchMask[k * GRID + c] = 1;
          }
        }
        r = end;
      }
    }

    let count = 0;
    for (let i = 0; i < BOARD_LEN; i++) {
      if (this.matchMask[i]) count++;
    }
    return count;
  }

  hasMatches() {
    const n = this._scanMatches();
    this.matchMask.fill(0);
    return n > 0;
  }

  _wouldMatchAt(idx) {
    const r = Math.floor(idx / GRID);
    const c = idx % GRID;
    const val = this.board[idx];
    if (val === EMPTY) return false;

    let h = 1;
    for (let k = c - 1; k >= 0 && this.board[r * GRID + k] === val; k--) h++;
    for (let k = c + 1; k < GRID && this.board[r * GRID + k] === val; k++) h++;
    if (h >= 3) return true;

    let v = 1;
    for (let k = r - 1; k >= 0 && this.board[k * GRID + c] === val; k--) v++;
    for (let k = r + 1; k < GRID && this.board[k * GRID + c] === val; k++) v++;
    return v >= 3;
  }

  findValidMove() {
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        const a = r * GRID + c;
        // Right neighbor
        if (c + 1 < GRID) {
          const b = a + 1;
          if (this.board[a] !== this.board[b]) {
            const tmp = this.board[a];
            this.board[a] = this.board[b];
            this.board[b] = tmp;
            const ok = this._wouldMatchAt(a) || this._wouldMatchAt(b);
            this.board[b] = this.board[a];
            this.board[a] = tmp;
            if (ok) {
              this.hintA = a;
              this.hintB = b;
              return true;
            }
          }
        }
        // Bottom neighbor
        if (r + 1 < GRID) {
          const b = a + GRID;
          if (this.board[a] !== this.board[b]) {
            const tmp = this.board[a];
            this.board[a] = this.board[b];
            this.board[b] = tmp;
            const ok = this._wouldMatchAt(a) || this._wouldMatchAt(b);
            this.board[b] = this.board[a];
            this.board[a] = tmp;
            if (ok) {
              this.hintA = a;
              this.hintB = b;
              return true;
            }
          }
        }
      }
    }
    this.hintA = -1;
    this.hintB = -1;
    return false;
  }

  _refreshHint() {
    this.findValidMove();
  }

  _shuffleBoardInPlace() {
    for (let attempt = 0; attempt < 30; attempt++) {
      // Fisher-Yates shuffle on existing board
      for (let i = BOARD_LEN - 1; i > 0; i--) {
        const j = Math.floor(this._rng() * (i + 1));
        const tmp = this.board[i];
        this.board[i] = this.board[j];
        this.board[j] = tmp;
      }
      this._breakInitialMatches();
      if (this.findValidMove()) {
        this._pushEvent(EVT_SHUFFLE, 0, 0);
        return;
      }
    }
    this._generateValidBoard();
    this._pushEvent(EVT_SHUFFLE, 0, 0);
  }

  isAdjacent(a, b) {
    if (a < 0 || a >= BOARD_LEN || b < 0 || b >= BOARD_LEN || a === b) return false;
    const ra = Math.floor(a / GRID);
    const ca = a % GRID;
    const rb = Math.floor(b / GRID);
    const cb = b % GRID;
    return Math.abs(ra - rb) + Math.abs(ca - cb) === 1;
  }

  trySwap(a, b) {
    if (this.phase !== PHASE_IDLE) return false;
    if (!this.isAdjacent(a, b)) return false;

    this.swapA = a;
    this.swapB = b;
    this.phase = PHASE_SWAP;
    this.phaseTimer = 0;
    this.idleSec = 0;
    this._pushEvent(EVT_SWAP, a, b);
    return true;
  }

  _resolveAfterSwap() {
    const a = this.swapA;
    const b = this.swapB;
    const tmp = this.board[a];
    this.board[a] = this.board[b];
    this.board[b] = tmp;

    const matched = this._scanMatches();
    if (matched === 0) {
      // Revert board and animate bounce-back (zero move penalty)
      this.board[b] = this.board[a];
      this.board[a] = tmp;
      this.phase = PHASE_SWAP_BACK;
      this.phaseTimer = 0;
      this._pushEvent(EVT_SWAP_INVALID, a, b);
      return;
    }

    this.movesUsed += 1;
    this.movesLeft = Math.max(0, this.movesLeft - 1);
    this.cascadeDepth = 0;
    this._beginClearPhase(matched);
  }

  _beginClearPhase(matchedCount) {
    this.cascadeDepth += 1;
    if (this.cascadeDepth > this.maxCascade) {
      this.maxCascade = this.cascadeDepth;
    }
    this.totalCleared += matchedCount;

    // Score: 30 per gem, extra bonus for 4+ clear, multiplied by cascade depth
    const sizeBonus = matchedCount >= 5 ? 2.0 : matchedCount === 4 ? 1.4 : 1.0;
    const pts = Math.round(matchedCount * 30 * sizeBonus * this.cascadeDepth);
    this.score += pts;

    // Reward skilled 4+ matches or cascade chains (>= 2) with +1 bonus move (capped at MAX_MOVES)
    if ((matchedCount >= 4 || this.cascadeDepth >= 2) && this.movesLeft < MAX_MOVES) {
      this.movesLeft = Math.min(MAX_MOVES, this.movesLeft + 1);
      this._pushEvent(EVT_BONUS_MOVE, this.movesLeft, this.cascadeDepth);
    }

    this._pushEvent(EVT_CLEAR, matchedCount, this.cascadeDepth);
    this.phase = PHASE_CLEAR;
    this.phaseTimer = 0;
  }

  _applyGravityAndRefill() {
    for (let c = 0; c < GRID; c++) {
      let writeR = GRID - 1;
      for (let r = GRID - 1; r >= 0; r--) {
        const idx = r * GRID + c;
        if (!this.matchMask[idx]) {
          const dst = writeR * GRID + c;
          this.board[dst] = this.board[idx];
          this.fallFromRow[dst] = r;
          writeR--;
        }
      }
      // Spawn new gems above top edge
      let spawnRow = -1;
      for (let r = writeR; r >= 0; r--) {
        const dst = r * GRID + c;
        this.board[dst] = this._randGem();
        this.fallFromRow[dst] = spawnRow;
        spawnRow--;
      }
    }
    this.matchMask.fill(0);
    this.phase = PHASE_FALL;
    this.phaseTimer = 0;
  }

  _finishFall() {
    for (let i = 0; i < BOARD_LEN; i++) {
      this.fallFromRow[i] = Math.floor(i / GRID);
    }

    const matched = this._scanMatches();
    if (matched > 0) {
      this._beginClearPhase(matched);
      return;
    }

    if (this.movesLeft <= 0) {
      this.phase = PHASE_OVER;
      this.phaseTimer = 0;
      this._pushEvent(EVT_GAME_OVER, this.score, this.maxCascade);
      return;
    }

    if (!this.findValidMove()) {
      this._shuffleBoardInPlace();
    }
    this.phase = PHASE_IDLE;
    this.phaseTimer = 0;
    this.idleSec = 0;
  }

  step(rawDt) {
    if (!Number.isFinite(rawDt) || rawDt <= 0) return;
    if (this.phase === PHASE_OVER) return;

    const dt = Math.min(rawDt, 0.05);

    if (this.phase === PHASE_IDLE) {
      this.idleSec += dt;
      return;
    }

    this.phaseTimer += dt;

    if (this.phase === PHASE_SWAP && this.phaseTimer >= DUR_SWAP) {
      this._resolveAfterSwap();
    } else if (this.phase === PHASE_SWAP_BACK && this.phaseTimer >= DUR_SWAP) {
      this.swapA = -1;
      this.swapB = -1;
      this.phase = PHASE_IDLE;
      this.phaseTimer = 0;
    } else if (this.phase === PHASE_CLEAR && this.phaseTimer >= DUR_CLEAR) {
      this._applyGravityAndRefill();
    } else if (this.phase === PHASE_FALL && this.phaseTimer >= DUR_FALL) {
      this._finishFall();
    }
  }
}
