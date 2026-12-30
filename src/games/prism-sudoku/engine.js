/**
 * PRISM SUDOKU — Headless Zero-GC Mini-Sudoku Engine (4x4 & 6x6)
 * Pure ESM, zero external dependencies, deterministic 100% unique-solution generator.
 * World coordinates: 360 x 640 portrait logical canvas, safe top y >= 166.
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const SAFE_TOP_Y = 166;
export const MAX_CELLS = 36;
export const MAX_UNDO = 128;
export const MAX_EVENTS = 32;

export const EVT_SELECT = 1;
export const EVT_PLACE = 2;
export const EVT_CLEAR = 3;
export const EVT_CONFLICT = 4;
export const EVT_UNIT_CLEAR = 5;
export const EVT_STAGE_CLEAR = 6;
export const EVT_UNDO = 7;

export const SUDOKU_MODES = {
  relaxed: {
    id: "relaxed",
    label: "輕鬆 4×4",
    size: 4,
    boxR: 2,
    boxC: 2,
    targetEmpty: 8,
    baseScore: 120,
    unitBonus: 25,
  },
  standard: {
    id: "standard",
    label: "標準 6×6",
    size: 6,
    boxR: 2,
    boxC: 3,
    targetEmpty: 17,
    baseScore: 220,
    unitBonus: 35,
  },
  challenge: {
    id: "challenge",
    label: "挑戰 6×6",
    size: 6,
    boxR: 2,
    boxC: 3,
    targetEmpty: 22,
    baseScore: 340,
    unitBonus: 50,
  },
};

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleArray(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
}

/**
 * Counts solutions up to limit (2) using fast bitmask backtracking.
 * Guarantees 100% unique solution when return value === 1.
 */
export function countSolutions(grid, size, boxR, boxC, limit = 2) {
  const total = size * size;
  const fullMask = (1 << size) - 1;
  const rowMask = new Int32Array(size);
  const colMask = new Int32Array(size);
  const boxMask = new Int32Array(size);
  const emptyIdx = new Int32Array(total);
  let emptyLen = 0;

  const boxesPerRow = size / boxC;

  for (let idx = 0; idx < total; idx++) {
    const v = grid[idx];
    const r = (idx / size) | 0;
    const c = idx % size;
    const b = ((r / boxR) | 0) * boxesPerRow + ((c / boxC) | 0);
    if (v === 0) {
      emptyIdx[emptyLen++] = idx;
    } else {
      const bit = 1 << (v - 1);
      if ((rowMask[r] & bit) || (colMask[c] & bit) || (boxMask[b] & bit)) {
        return 0;
      }
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;
    }
  }

  let solutions = 0;

  function dfs(pos) {
    if (solutions >= limit) return;
    if (pos === emptyLen) {
      solutions += 1;
      return;
    }

    // MRV heuristic: pick empty cell with fewest legal candidates
    let bestPos = pos;
    let bestCount = size + 1;
    let bestCand = 0;

    for (let k = pos; k < emptyLen; k++) {
      const idx = emptyIdx[k];
      const r = (idx / size) | 0;
      const c = idx % size;
      const b = ((r / boxR) | 0) * boxesPerRow + ((c / boxC) | 0);
      const used = rowMask[r] | colMask[c] | boxMask[b];
      const cand = fullMask & ~used;
      if (cand === 0) return;

      // Popcount
      let cnt = 0;
      let m = cand;
      while (m) {
        m &= m - 1;
        cnt += 1;
      }
      if (cnt < bestCount) {
        bestCount = cnt;
        bestPos = k;
        bestCand = cand;
        if (cnt === 1) break;
      }
    }

    // Swap bestPos into pos
    const chosenIdx = emptyIdx[bestPos];
    emptyIdx[bestPos] = emptyIdx[pos];
    emptyIdx[pos] = chosenIdx;

    const r = (chosenIdx / size) | 0;
    const c = chosenIdx % size;
    const b = ((r / boxR) | 0) * boxesPerRow + ((c / boxC) | 0);

    let m = bestCand;
    while (m && solutions < limit) {
      const bit = m & -m;
      m ^= bit;
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;
      dfs(pos + 1);
      rowMask[r] ^= bit;
      colMask[c] ^= bit;
      boxMask[b] ^= bit;
    }

    // Restore swap
    emptyIdx[pos] = emptyIdx[bestPos];
    emptyIdx[bestPos] = chosenIdx;
  }

  dfs(0);
  return solutions;
}

export class PrismSudokuEngine {
  constructor(modeId = "standard", seed = 26601) {
    this.seed = seed >>> 0;
    this.modeId = SUDOKU_MODES[modeId] ? modeId : "standard";
    this.cfg = SUDOKU_MODES[this.modeId];

    // Pre-allocated Zero-GC TypedArrays
    this.solution = new Uint8Array(MAX_CELLS);
    this.board = new Uint8Array(MAX_CELLS);
    this.fixed = new Uint8Array(MAX_CELLS);
    this.conflict = new Uint8Array(MAX_CELLS);

    this.rowDone = new Uint8Array(6);
    this.colDone = new Uint8Array(6);
    this.boxDone = new Uint8Array(6);

    // Fixed undo ring: [cellIndex, prevValue]
    this.undoCell = new Uint8Array(MAX_UNDO);
    this.undoPrev = new Uint8Array(MAX_UNDO);
    this.undoLen = 0;

    // Zero-GC Event buffer
    this.evtType = new Uint8Array(MAX_EVENTS);
    this.evtIdx = new Int16Array(MAX_EVENTS);
    this.evtVal = new Int16Array(MAX_EVENTS);
    this.evtCount = 0;

    this.size = this.cfg.size;
    this.boxR = this.cfg.boxR;
    this.boxC = this.cfg.boxC;
    this.selected = -1;
    this.stage = 1;
    this.score = 0;
    this.moves = 0;
    this.mistakes = 0;
    this.clears = 0;
    this.state = "playing"; // playing | stage_clear

    this.loadStage(1);
  }

  _emit(type, idx = -1, val = 0) {
    if (this.evtCount >= MAX_EVENTS) return;
    const i = this.evtCount++;
    this.evtType[i] = type;
    this.evtIdx[i] = idx;
    this.evtVal[i] = val;
  }

  consumeEvents() {
    const n = this.evtCount;
    this.evtCount = 0;
    return n;
  }

  setMode(modeId, seed = this.seed) {
    this.modeId = SUDOKU_MODES[modeId] ? modeId : "standard";
    this.cfg = SUDOKU_MODES[this.modeId];
    this.seed = seed >>> 0;
    this.score = 0;
    this.clears = 0;
    this.loadStage(1);
  }

  loadStage(stageNum = 1) {
    this.stage = Math.max(1, stageNum | 0);
    this.size = this.cfg.size;
    this.boxR = this.cfg.boxR;
    this.boxC = this.cfg.boxC;

    const total = this.size * this.size;
    const rng = createRng((this.seed ^ (this.stage * 2654435761) ^ (this.size * 97)) >>> 0);

    this.solution.fill(0);
    this.board.fill(0);
    this.fixed.fill(0);
    this.conflict.fill(0);
    this.rowDone.fill(0);
    this.colDone.fill(0);
    this.boxDone.fill(0);
    this.undoLen = 0;
    this.evtCount = 0;
    this.moves = 0;
    this.mistakes = 0;
    this.state = "playing";

    // 1. Construct canonical valid solved grid & permute bands/rows/stacks/cols/symbols
    const symbols = Array.from({ length: this.size }, (_, i) => i + 1);
    shuffleArray(symbols, rng);

    const numBands = this.size / this.boxR;
    const numStacks = this.size / this.boxC;
    const bandOrder = Array.from({ length: numBands }, (_, i) => i);
    const stackOrder = Array.from({ length: numStacks }, (_, i) => i);
    shuffleArray(bandOrder, rng);
    shuffleArray(stackOrder, rng);

    const rowMap = [];
    for (const b of bandOrder) {
      const inner = Array.from({ length: this.boxR }, (_, i) => b * this.boxR + i);
      shuffleArray(inner, rng);
      for (const r of inner) rowMap.push(r);
    }

    const colMap = [];
    for (const s of stackOrder) {
      const inner = Array.from({ length: this.boxC }, (_, i) => s * this.boxC + i);
      shuffleArray(inner, rng);
      for (const c of inner) colMap.push(c);
    }

    // Canonical base pattern: ((r % boxR) * boxC + Math.floor(r / boxR) + c) % size
    for (let r = 0; r < this.size; r++) {
      const br = rowMap[r];
      for (let c = 0; c < this.size; c++) {
        const bc = colMap[c];
        const baseDigit = ((br % this.boxR) * this.boxC + ((br / this.boxR) | 0) + bc) % this.size;
        const val = symbols[baseDigit];
        this.solution[r * this.size + c] = val;
        this.board[r * this.size + c] = val;
      }
    }

    // 2. Carve clues while strictly maintaining countSolutions === 1
    const order = Array.from({ length: total }, (_, i) => i);
    shuffleArray(order, rng);
    let carved = 0;
    for (let k = 0; k < total && carved < this.cfg.targetEmpty; k++) {
      const idx = order[k];
      const backup = this.board[idx];
      this.board[idx] = 0;
      if (countSolutions(this.board, this.size, this.boxR, this.boxC, 2) === 1) {
        carved += 1;
      } else {
        this.board[idx] = backup;
      }
    }

    // Mark given clues as fixed & auto-select first empty cell
    this.selected = -1;
    for (let i = 0; i < total; i++) {
      if (this.board[i] !== 0) {
        this.fixed[i] = 1;
      } else if (this.selected === -1) {
        this.selected = i;
      }
    }

    this._recomputeConflicts();
    this._syncCompletedUnits(false);
  }

  getEmptyCount() {
    const total = this.size * this.size;
    let n = 0;
    for (let i = 0; i < total; i++) {
      if (this.board[i] === 0) n += 1;
    }
    return n;
  }

  selectCell(idx) {
    const total = this.size * this.size;
    if (idx < 0 || idx >= total) return false;
    this.selected = idx;
    this._emit(EVT_SELECT, idx, this.board[idx]);
    return true;
  }

  moveSelection(dr, dc) {
    const total = this.size * this.size;
    const cur = this.selected >= 0 && this.selected < total ? this.selected : 0;
    const r = (((cur / this.size) | 0) + dr + this.size) % this.size;
    const c = ((cur % this.size) + dc + this.size) % this.size;
    return this.selectCell(r * this.size + c);
  }

  _recomputeConflicts() {
    const n = this.size;
    const total = n * n;
    this.conflict.fill(0);

    for (let i = 0; i < total; i++) {
      const v = this.board[i];
      if (v === 0) continue;
      const r = (i / n) | 0;
      const c = i % n;

      // Row check
      for (let cc = 0; cc < n; cc++) {
        if (cc !== c && this.board[r * n + cc] === v) {
          this.conflict[i] = 1;
          this.conflict[r * n + cc] = 1;
        }
      }
      // Col check
      for (let rr = 0; rr < n; rr++) {
        if (rr !== r && this.board[rr * n + c] === v) {
          this.conflict[i] = 1;
          this.conflict[rr * n + c] = 1;
        }
      }
      // Box check
      const br0 = ((r / this.boxR) | 0) * this.boxR;
      const bc0 = ((c / this.boxC) | 0) * this.boxC;
      for (let rr = br0; rr < br0 + this.boxR; rr++) {
        for (let cc = bc0; cc < bc0 + this.boxC; cc++) {
          const j = rr * n + cc;
          if (j !== i && this.board[j] === v) {
            this.conflict[i] = 1;
            this.conflict[j] = 1;
          }
        }
      }
    }
  }

  _syncCompletedUnits(emitRewards) {
    const n = this.size;
    const fullMask = (1 << n) - 1;
    const boxesPerRow = n / this.boxC;
    let newlyCleared = 0;

    // Rows
    for (let r = 0; r < n; r++) {
      let mask = 0;
      let ok = true;
      for (let c = 0; c < n; c++) {
        const idx = r * n + c;
        const v = this.board[idx];
        if (v === 0 || this.conflict[idx]) {
          ok = false;
          break;
        }
        mask |= 1 << (v - 1);
      }
      const done = ok && mask === fullMask ? 1 : 0;
      if (done && !this.rowDone[r] && emitRewards) {
        newlyCleared += 1;
        this.score += this.cfg.unitBonus;
        this._emit(EVT_UNIT_CLEAR, r, 0);
      }
      this.rowDone[r] = done;
    }

    // Cols
    for (let c = 0; c < n; c++) {
      let mask = 0;
      let ok = true;
      for (let r = 0; r < n; r++) {
        const idx = r * n + c;
        const v = this.board[idx];
        if (v === 0 || this.conflict[idx]) {
          ok = false;
          break;
        }
        mask |= 1 << (v - 1);
      }
      const done = ok && mask === fullMask ? 1 : 0;
      if (done && !this.colDone[c] && emitRewards) {
        newlyCleared += 1;
        this.score += this.cfg.unitBonus;
        this._emit(EVT_UNIT_CLEAR, c, 1);
      }
      this.colDone[c] = done;
    }

    // Boxes
    for (let b = 0; b < n; b++) {
      const br0 = ((b / boxesPerRow) | 0) * this.boxR;
      const bc0 = (b % boxesPerRow) * this.boxC;
      let mask = 0;
      let ok = true;
      for (let rr = br0; rr < br0 + this.boxR; rr++) {
        for (let cc = bc0; cc < bc0 + this.boxC; cc++) {
          const idx = rr * n + cc;
          const v = this.board[idx];
          if (v === 0 || this.conflict[idx]) {
            ok = false;
            break;
          }
          mask |= 1 << (v - 1);
        }
        if (!ok) break;
      }
      const done = ok && mask === fullMask ? 1 : 0;
      if (done && !this.boxDone[b] && emitRewards) {
        newlyCleared += 1;
        this.score += this.cfg.unitBonus;
        this._emit(EVT_UNIT_CLEAR, b, 2);
      }
      this.boxDone[b] = done;
    }

    return newlyCleared;
  }

  isSolved() {
    const total = this.size * this.size;
    for (let i = 0; i < total; i++) {
      if (this.board[i] === 0 || this.conflict[i]) return false;
    }
    return true;
  }

  inputDigit(digit) {
    if (this.state !== "playing") return false;
    const idx = this.selected;
    const total = this.size * this.size;
    if (idx < 0 || idx >= total) return false;
    if (this.fixed[idx]) return false;
    if (digit < 0 || digit > this.size) return false;

    const prev = this.board[idx];
    // Tapping the same digit clears the cell for frictionless 1-tap editing
    const next = prev === digit ? 0 : digit;
    if (prev === next) return false;

    // Push undo entry (circular shift if full)
    if (this.undoLen < MAX_UNDO) {
      this.undoCell[this.undoLen] = idx;
      this.undoPrev[this.undoLen] = prev;
      this.undoLen += 1;
    } else {
      for (let i = 1; i < MAX_UNDO; i++) {
        this.undoCell[i - 1] = this.undoCell[i];
        this.undoPrev[i - 1] = this.undoPrev[i];
      }
      this.undoCell[MAX_UNDO - 1] = idx;
      this.undoPrev[MAX_UNDO - 1] = prev;
    }

    this.board[idx] = next;
    this.moves += 1;
    this._recomputeConflicts();

    if (next === 0) {
      this._syncCompletedUnits(false);
      this._emit(EVT_CLEAR, idx, 0);
      return true;
    }

    if (this.conflict[idx]) {
      this.mistakes += 1;
      this._syncCompletedUnits(false);
      this._emit(EVT_CONFLICT, idx, next);
      return true;
    }

    this._emit(EVT_PLACE, idx, next);
    this._syncCompletedUnits(true);

    if (this.isSolved()) {
      this.state = "stage_clear";
      this.clears += 1;
      const cleanBonus = this.mistakes === 0 ? 60 : 0;
      this.score += this.cfg.baseScore + cleanBonus;
      this._emit(EVT_STAGE_CLEAR, this.stage, this.score);
    }
    return true;
  }

  undo() {
    if (this.state !== "playing" || this.undoLen === 0) return false;
    this.undoLen -= 1;
    const idx = this.undoCell[this.undoLen];
    const prev = this.undoPrev[this.undoLen];
    this.board[idx] = prev;
    this.selected = idx;
    this._recomputeConflicts();
    this._syncCompletedUnits(false);
    this._emit(EVT_UNDO, idx, prev);
    return true;
  }
}
