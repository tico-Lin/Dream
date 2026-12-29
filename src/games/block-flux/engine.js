/**
 * Dream 2.0 — BLOCK FLUX Pure ESM Headless Engine (8x8 Polyomino Drag-and-Clear)
 * Zero external dependencies, zero-GC preallocated TypedArrays,
 * 8x8 grid with 3-piece tray, anti-unfair heavy-piece cap,
 * simultaneous union row+column bitmask clearing (no intersection double-count),
 * live previewClear() bitmasks, combo streak scoring, and exhaustive dead-end detection.
 */

export const BOARD_SIZE = 8;
export const CELL_COUNT = BOARD_SIZE * BOARD_SIZE; // 64
export const TRAY_SIZE = 3;

export const STATUS_PLAYING = 0;
export const STATUS_LOST = 1;

export const EVT_NONE = 0;
export const EVT_PLACE = 1 << 0;
export const EVT_CLEAR = 1 << 1;
export const EVT_REFILL = 1 << 2;
export const EVT_GAME_OVER = 1 << 3;

// 16 classic polyomino definitions (no rotation — pure 1010! spatial strategy)
// Each entry: { w, h, heavy, colorId, cells: [dc, dr, ...] }
export const PIECE_DEFS = Object.freeze([
  // 0: 1x1 dot
  Object.freeze({ w: 1, h: 1, heavy: 0, colorId: 1, cells: new Int8Array([0, 0]) }),
  // 1: 2x1 horizontal domino
  Object.freeze({ w: 2, h: 1, heavy: 0, colorId: 2, cells: new Int8Array([0, 0, 1, 0]) }),
  // 2: 1x2 vertical domino
  Object.freeze({ w: 1, h: 2, heavy: 0, colorId: 2, cells: new Int8Array([0, 0, 0, 1]) }),
  // 3: 3x1 horizontal bar
  Object.freeze({ w: 3, h: 1, heavy: 0, colorId: 3, cells: new Int8Array([0, 0, 1, 0, 2, 0]) }),
  // 4: 1x3 vertical bar
  Object.freeze({ w: 1, h: 3, heavy: 0, colorId: 3, cells: new Int8Array([0, 0, 0, 1, 0, 2]) }),
  // 5: 2x2 square
  Object.freeze({ w: 2, h: 2, heavy: 0, colorId: 4, cells: new Int8Array([0, 0, 1, 0, 0, 1, 1, 1]) }),
  // 6: small L (bottom-left)
  Object.freeze({ w: 2, h: 2, heavy: 0, colorId: 5, cells: new Int8Array([0, 0, 0, 1, 1, 1]) }),
  // 7: small L (top-right)
  Object.freeze({ w: 2, h: 2, heavy: 0, colorId: 5, cells: new Int8Array([0, 0, 1, 0, 1, 1]) }),
  // 8: 4x1 horizontal bar
  Object.freeze({ w: 4, h: 1, heavy: 0, colorId: 6, cells: new Int8Array([0, 0, 1, 0, 2, 0, 3, 0]) }),
  // 9: 1x4 vertical bar
  Object.freeze({ w: 1, h: 4, heavy: 0, colorId: 6, cells: new Int8Array([0, 0, 0, 1, 0, 2, 0, 3]) }),
  // 10: T-shape
  Object.freeze({ w: 3, h: 2, heavy: 0, colorId: 7, cells: new Int8Array([0, 0, 1, 0, 2, 0, 1, 1]) }),
  // 11: L-tetromino
  Object.freeze({ w: 2, h: 3, heavy: 0, colorId: 1, cells: new Int8Array([0, 0, 0, 1, 0, 2, 1, 2]) }),
  // 12: Z-tetromino
  Object.freeze({ w: 3, h: 2, heavy: 0, colorId: 3, cells: new Int8Array([0, 0, 1, 0, 1, 1, 2, 1]) }),
  // 13: 5x1 heavy horizontal bar
  Object.freeze({ w: 5, h: 1, heavy: 1, colorId: 6, cells: new Int8Array([0, 0, 1, 0, 2, 0, 3, 0, 4, 0]) }),
  // 14: 1x5 heavy vertical bar
  Object.freeze({ w: 1, h: 5, heavy: 1, colorId: 6, cells: new Int8Array([0, 0, 0, 1, 0, 2, 0, 3, 0, 4]) }),
  // 15: 3x3 heavy square
  Object.freeze({
    w: 3,
    h: 3,
    heavy: 1,
    colorId: 4,
    cells: new Int8Array([0, 0, 1, 0, 2, 0, 0, 1, 1, 1, 2, 1, 0, 2, 1, 2, 2, 2]),
  }),
]);

export const PIECE_COUNT = PIECE_DEFS.length;

export function makeMulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function popcount8(mask) {
  let m = mask & 0xff;
  let c = 0;
  while (m) {
    m &= m - 1;
    c++;
  }
  return c;
}

export class BlockFluxEngine {
  constructor({ rng = Math.random } = {}) {
    this.rng = typeof rng === "function" ? rng : Math.random;

    // Preallocated zero-GC TypedArrays
    this.board = new Uint8Array(CELL_COUNT);
    this.tray = new Int8Array(TRAY_SIZE); // pieceId or -1 when placed
    this.trayFit = new Uint8Array(TRAY_SIZE); // 1 if currently placeable somewhere
    this.clearAnim = new Float32Array(CELL_COUNT); // per-cell flash/shrink timer
    this.clearColor = new Uint8Array(CELL_COUNT); // color preserved during clear anim
    this.placeAnim = new Float32Array(CELL_COUNT); // per-cell pop-in timer

    // Scratch buffers for zero-GC dealing & preview
    this._fitBuf = new Uint8Array(PIECE_COUNT);
    this._candBuf = new Int8Array(PIECE_COUNT);

    // Preview outputs (zero allocation)
    this.previewRowMask = 0;
    this.previewColMask = 0;

    // Per-action event outputs
    this.eventFlags = EVT_NONE;
    this.lastClearedLines = 0;
    this.lastClearedCells = 0;
    this.lastClearRowMask = 0;
    this.lastClearColMask = 0;
    this.lastScoreGain = 0;

    // Session metrics
    this.status = STATUS_PLAYING;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.totalLinesCleared = 0;
    this.moves = 0;
    this.elapsedSec = 0;

    this.reset();
  }

  _randInt(maxExclusive) {
    if (maxExclusive <= 1) return 0;
    const v = this.rng();
    const clamped = Number.isFinite(v) ? Math.min(0.9999999, Math.max(0, v)) : 0;
    return Math.floor(clamped * maxExclusive);
  }

  reset({ rng = null } = {}) {
    if (typeof rng === "function") this.rng = rng;
    this.board.fill(0);
    this.tray.fill(-1);
    this.trayFit.fill(0);
    this.clearAnim.fill(0);
    this.clearColor.fill(0);
    this.placeAnim.fill(0);

    this.previewRowMask = 0;
    this.previewColMask = 0;
    this.eventFlags = EVT_NONE;
    this.lastClearedLines = 0;
    this.lastClearedCells = 0;
    this.lastClearRowMask = 0;
    this.lastClearColMask = 0;
    this.lastScoreGain = 0;

    this.status = STATUS_PLAYING;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.totalLinesCleared = 0;
    this.moves = 0;
    this.elapsedSec = 0;

    this._dealTray();
    this._refreshTrayFitAndStatus();
  }

  /**
   * Check whether pieceId can be placed with top-left anchor (c, r).
   */
  canPlacePiece(pieceId, c, r) {
    if (!Number.isInteger(pieceId) || pieceId < 0 || pieceId >= PIECE_COUNT) return false;
    if (!Number.isInteger(c) || !Number.isInteger(r)) return false;
    const def = PIECE_DEFS[pieceId];
    if (c < 0 || r < 0 || c + def.w > BOARD_SIZE || r + def.h > BOARD_SIZE) return false;

    const cells = def.cells;
    for (let i = 0; i < cells.length; i += 2) {
      const nc = c + cells[i];
      const nr = r + cells[i + 1];
      if (this.board[nr * BOARD_SIZE + nc] !== 0) return false;
    }
    return true;
  }

  canPlaceSlot(slot, c, r) {
    if (!Number.isInteger(slot) || slot < 0 || slot >= TRAY_SIZE) return false;
    const pieceId = this.tray[slot];
    if (pieceId < 0) return false;
    return this.canPlacePiece(pieceId, c, r);
  }

  _canPieceFitAnywhere(pieceId) {
    if (pieceId < 0 || pieceId >= PIECE_COUNT) return false;
    const def = PIECE_DEFS[pieceId];
    const maxC = BOARD_SIZE - def.w;
    const maxR = BOARD_SIZE - def.h;
    for (let r = 0; r <= maxR; r++) {
      for (let c = 0; c <= maxC; c++) {
        if (this.canPlacePiece(pieceId, c, r)) return true;
      }
    }
    return false;
  }

  /**
   * Deal 3 fresh pieces with anti-unfair guard:
   * - At most 1 heavy piece (5x1, 1x5, 3x3) per tray
   * - If at least one piece in the catalog fits the current board, guarantee slot 0 fits
   */
  _dealTray() {
    let heavyCount = 0;
    let anyFitCount = 0;
    for (let p = 0; p < PIECE_COUNT; p++) {
      const fits = this._canPieceFitAnywhere(p) ? 1 : 0;
      this._fitBuf[p] = fits;
      if (fits) anyFitCount++;
    }

    for (let s = 0; s < TRAY_SIZE; s++) {
      let candCount = 0;
      const requireFit = s === 0 && anyFitCount > 0;
      for (let p = 0; p < PIECE_COUNT; p++) {
        if (heavyCount >= 1 && PIECE_DEFS[p].heavy) continue;
        if (requireFit && !this._fitBuf[p]) continue;
        this._candBuf[candCount++] = p;
      }
      // Fallback if heavy filter removed all fitting pieces
      if (candCount === 0) {
        for (let p = 0; p < PIECE_COUNT; p++) {
          if (requireFit && !this._fitBuf[p]) continue;
          this._candBuf[candCount++] = p;
        }
      }
      if (candCount === 0) {
        this.tray[s] = this._randInt(PIECE_COUNT);
      } else {
        const picked = this._candBuf[this._randInt(candCount)];
        this.tray[s] = picked;
        if (PIECE_DEFS[picked].heavy) heavyCount++;
      }
    }
  }

  _refreshTrayFitAndStatus() {
    let anyMove = false;
    for (let s = 0; s < TRAY_SIZE; s++) {
      const pid = this.tray[s];
      if (pid < 0) {
        this.trayFit[s] = 0;
        continue;
      }
      const fits = this._canPieceFitAnywhere(pid) ? 1 : 0;
      this.trayFit[s] = fits;
      if (fits) anyMove = true;
    }
    if (!anyMove) {
      this.status = STATUS_LOST;
      return false;
    }
    return true;
  }

  /**
   * Compute previewRowMask & previewColMask for hovering slot at (c, r) without mutating board.
   */
  previewClear(slot, c, r) {
    this.previewRowMask = 0;
    this.previewColMask = 0;
    if (!this.canPlaceSlot(slot, c, r)) return false;

    const def = PIECE_DEFS[this.tray[slot]];
    const cells = def.cells;

    // Temporarily stamp cells onto board to check full rows & cols, then restore
    for (let i = 0; i < cells.length; i += 2) {
      this.board[(r + cells[i + 1]) * BOARD_SIZE + (c + cells[i])] = 9;
    }

    let rMask = 0;
    let cMask = 0;
    for (let row = 0; row < BOARD_SIZE; row++) {
      let full = true;
      const base = row * BOARD_SIZE;
      for (let col = 0; col < BOARD_SIZE; col++) {
        if (this.board[base + col] === 0) {
          full = false;
          break;
        }
      }
      if (full) rMask |= 1 << row;
    }
    for (let col = 0; col < BOARD_SIZE; col++) {
      let full = true;
      for (let row = 0; row < BOARD_SIZE; row++) {
        if (this.board[row * BOARD_SIZE + col] === 0) {
          full = false;
          break;
        }
      }
      if (full) cMask |= 1 << col;
    }

    // Restore board
    for (let i = 0; i < cells.length; i += 2) {
      this.board[(r + cells[i + 1]) * BOARD_SIZE + (c + cells[i])] = 0;
    }

    this.previewRowMask = rMask;
    this.previewColMask = cMask;
    return true;
  }

  /**
   * Place tray[slot] at anchor (c, r).
   * Simultaneously detects full rows & columns, clears their union, updates score & combo,
   * refills tray when empty, and checks dead-end status.
   */
  place(slot, c, r) {
    this.eventFlags = EVT_NONE;
    this.lastClearedLines = 0;
    this.lastClearedCells = 0;
    this.lastClearRowMask = 0;
    this.lastClearColMask = 0;
    this.lastScoreGain = 0;

    if (this.status !== STATUS_PLAYING) return EVT_NONE;
    if (!this.canPlaceSlot(slot, c, r)) return EVT_NONE;

    const pieceId = this.tray[slot];
    const def = PIECE_DEFS[pieceId];
    const cells = def.cells;
    const placedCells = cells.length >> 1;

    // 1. Stamp piece onto board
    for (let i = 0; i < cells.length; i += 2) {
      const idx = (r + cells[i + 1]) * BOARD_SIZE + (c + cells[i]);
      this.board[idx] = def.colorId;
      this.placeAnim[idx] = 0.16;
    }

    // Consume tray slot
    this.tray[slot] = -1;
    this.moves++;
    this.eventFlags |= EVT_PLACE;

    // 2. Scan full rows & columns SIMULTANEOUSLY before clearing any cell
    let rowMask = 0;
    let colMask = 0;
    for (let row = 0; row < BOARD_SIZE; row++) {
      let full = true;
      const base = row * BOARD_SIZE;
      for (let col = 0; col < BOARD_SIZE; col++) {
        if (this.board[base + col] === 0) {
          full = false;
          break;
        }
      }
      if (full) rowMask |= 1 << row;
    }
    for (let col = 0; col < BOARD_SIZE; col++) {
      let full = true;
      for (let row = 0; row < BOARD_SIZE; row++) {
        if (this.board[row * BOARD_SIZE + col] === 0) {
          full = false;
          break;
        }
      }
      if (full) colMask |= 1 << col;
    }

    const clearedLines = popcount8(rowMask) + popcount8(colMask);
    let clearedCells = 0;

    // 3. Clear union of full rows & columns (zero double-counting on intersections)
    if (clearedLines > 0) {
      for (let row = 0; row < BOARD_SIZE; row++) {
        const rowHit = (rowMask & (1 << row)) !== 0;
        const base = row * BOARD_SIZE;
        for (let col = 0; col < BOARD_SIZE; col++) {
          const colHit = (colMask & (1 << col)) !== 0;
          if (rowHit || colHit) {
            const idx = base + col;
            if (this.board[idx] !== 0) {
              this.clearColor[idx] = this.board[idx];
              this.clearAnim[idx] = 0.28;
              this.board[idx] = 0;
              clearedCells++;
            }
          }
        }
      }

      this.combo++;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      this.totalLinesCleared += clearedLines;
      this.lastClearedLines = clearedLines;
      this.lastClearedCells = clearedCells;
      this.lastClearRowMask = rowMask;
      this.lastClearColMask = colMask;
      this.eventFlags |= EVT_CLEAR;
    } else {
      this.combo = 0;
    }

    // 4. Score calculation: placement + multi-line quadratic bonus + streak bonus
    const lineBonus = clearedLines > 0 ? clearedLines * 100 * clearedLines : 0;
    const comboBonus = this.combo > 1 ? (this.combo - 1) * 60 : 0;
    const gain = placedCells * 10 + lineBonus + comboBonus;
    this.score += gain;
    this.lastScoreGain = gain;

    // 5. Refill tray if all 3 slots consumed
    let remaining = 0;
    for (let s = 0; s < TRAY_SIZE; s++) {
      if (this.tray[s] >= 0) remaining++;
    }
    if (remaining === 0) {
      this._dealTray();
      this.eventFlags |= EVT_REFILL;
    }

    // 6. Exhaustive dead-end check
    if (!this._refreshTrayFitAndStatus()) {
      this.eventFlags |= EVT_GAME_OVER;
    }

    this.previewRowMask = 0;
    this.previewColMask = 0;
    return this.eventFlags;
  }

  /**
   * Advance cosmetic cell animations with strict dt clamping (NaN/negative/extreme safe).
   */
  step(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    const clamped = Math.min(dt, 0.05);
    if (this.status === STATUS_PLAYING) {
      this.elapsedSec += clamped;
    }
    for (let i = 0; i < CELL_COUNT; i++) {
      if (this.clearAnim[i] > 0) {
        const next = this.clearAnim[i] - clamped;
        this.clearAnim[i] = next > 0 ? next : 0;
      }
      if (this.placeAnim[i] > 0) {
        const next = this.placeAnim[i] - clamped;
        this.placeAnim[i] = next > 0 ? next : 0;
      }
    }
  }

  getOccupiedCount() {
    let n = 0;
    for (let i = 0; i < CELL_COUNT; i++) {
      if (this.board[i] !== 0) n++;
    }
    return n;
  }

  getRank() {
    if (this.score >= 5000) return "S";
    if (this.score >= 2500) return "A";
    if (this.score >= 1000) return "B";
    return "C";
  }

  getAccuracy() {
    if (this.moves <= 0) return 100;
    return Math.min(100, Math.max(50, Math.round(60 + Math.min(40, this.totalLinesCleared * 3))));
  }
}
