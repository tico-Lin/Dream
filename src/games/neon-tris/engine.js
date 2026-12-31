/**
 * Dream 2.0 — NEON TRIS Headless Engine
 * Zero external dependencies, pure ESM, zero-GC hot path (TypedArrays only).
 * Portrait-first 10x18 visible well (20 total rows with 2 hidden spawn rows)
 * designed for 360x640 logical coordinates (BOARD_Y = 174 >= 166 safe zone)
 * with a decoupled bottom touch rail (TOUCH_Y = 546..624) and dedicated Hard Drop pad.
 *
 * Occam's Razor Design:
 * - Deterministic mulberry32 PRNG + dual 7-Bag ring buffer (guaranteed fair distribution)
 * - Clean basic wall-kick offsets (no bloated T-Spin/SRS tables)
 * - No Hold clutter, single NEXT preview
 * - Fixed 120Hz timestep accumulator + 500ms Lock Delay (max 12 resets)
 * - Strict Test 58 real-time idempotent pause support
 */

export const WORLD_W = 360;
export const WORLD_H = 640;

export const COLS = 10;
export const VISIBLE_ROWS = 18;
export const HIDDEN_ROWS = 2;
export const TOTAL_ROWS = VISIBLE_ROWS + HIDDEN_ROWS; // 20
export const CELL = 20;

export const BOARD_X = 28;
export const BOARD_Y = 174; // >= 166 safe zone; well ends at y = 534
export const BOARD_W = COLS * CELL; // 200
export const BOARD_H = VISIBLE_ROWS * CELL; // 360

// Decoupled bottom touch strip (y = 546..624, zero thumb occlusion of well)
export const TOUCH_Y = 546;
export const TOUCH_H = 78;
export const RAIL_X = 16;
export const RAIL_W = 232;
export const DROP_X = 258;
export const DROP_W = 86; // 86x78 >= 44x44 WCAG 2.2 AAA

export const STATUS_READY = 0;
export const STATUS_PLAYING = 1;
export const STATUS_PAUSED = 2;
export const STATUS_OVER = 3;

export const EVT_MOVE = 1;
export const EVT_ROTATE = 2;
export const EVT_HARD_DROP = 3;
export const EVT_LOCK = 4;
export const EVT_CLEAR = 5;
export const EVT_LEVEL = 6;
export const EVT_OVER = 7;

export const PIECE_COUNT = 7; // 1:I, 2:O, 3:T, 4:S, 5:Z, 6:J, 7:L
export const LOCK_DELAY = 0.5;
export const MAX_LOCK_RESETS = 12;

export const NEON_TRIS_MODE_ORDER = Object.freeze(["easy", "standard", "challenge"]);
export const NEON_TRIS_MODES = Object.freeze({
  easy: Object.freeze({
    id: "easy",
    label: "輕鬆",
    gravityStart: 1.02,
    gravityMin: 0.2,
    gravityDecay: 0.88,
    lockDelay: 0.65,
    scoreMult: 0.85,
  }),
  standard: Object.freeze({
    id: "standard",
    label: "標準",
    gravityStart: 0.78,
    gravityMin: 0.1,
    gravityDecay: 0.84,
    lockDelay: LOCK_DELAY,
    scoreMult: 1.0,
  }),
  challenge: Object.freeze({
    id: "challenge",
    label: "挑戰",
    gravityStart: 0.56,
    gravityMin: 0.07,
    gravityDecay: 0.8,
    lockDelay: 0.38,
    scoreMult: 1.3,
  }),
});

export function normalizeNeonTrisMode(mode) {
  return typeof mode === "string" && Object.prototype.hasOwnProperty.call(NEON_TRIS_MODES, mode)
    ? mode
    : "standard";
}

const FIXED_DT = 1 / 120;
const MAX_STEP_DT = 0.05;
const SOFT_DROP_INTERVAL = 0.045;
const LINE_POINTS = new Int32Array([0, 100, 300, 500, 800]);

// Flat Int8Array: 7 pieces x 4 rotations x 4 cells x 2 (dx, dy) = 224 entries
// Coordinates inside a 4x4 local bounding box (0..3)
export const PIECE_SHAPES = new Int8Array([
  // 0 -> Piece 1 (I)
  0, 1, 1, 1, 2, 1, 3, 1,
  2, 0, 2, 1, 2, 2, 2, 3,
  0, 2, 1, 2, 2, 2, 3, 2,
  1, 0, 1, 1, 1, 2, 1, 3,
  // 1 -> Piece 2 (O)
  1, 0, 2, 0, 1, 1, 2, 1,
  1, 0, 2, 0, 1, 1, 2, 1,
  1, 0, 2, 0, 1, 1, 2, 1,
  1, 0, 2, 0, 1, 1, 2, 1,
  // 2 -> Piece 3 (T)
  1, 0, 0, 1, 1, 1, 2, 1,
  1, 0, 1, 1, 2, 1, 1, 2,
  0, 1, 1, 1, 2, 1, 1, 2,
  1, 0, 0, 1, 1, 1, 1, 2,
  // 3 -> Piece 4 (S)
  1, 0, 2, 0, 0, 1, 1, 1,
  1, 0, 1, 1, 2, 1, 2, 2,
  1, 1, 2, 1, 0, 2, 1, 2,
  0, 0, 0, 1, 1, 1, 1, 2,
  // 4 -> Piece 5 (Z)
  0, 0, 1, 0, 1, 1, 2, 1,
  2, 0, 1, 1, 2, 1, 1, 2,
  0, 1, 1, 1, 1, 2, 2, 2,
  1, 0, 0, 1, 1, 1, 0, 2,
  // 5 -> Piece 6 (J)
  0, 0, 0, 1, 1, 1, 2, 1,
  1, 0, 2, 0, 1, 1, 1, 2,
  0, 1, 1, 1, 2, 1, 2, 2,
  1, 0, 1, 1, 0, 2, 1, 2,
  // 6 -> Piece 7 (L)
  2, 0, 0, 1, 1, 1, 2, 1,
  1, 0, 1, 1, 1, 2, 2, 2,
  0, 1, 1, 1, 2, 1, 0, 2,
  0, 0, 1, 0, 1, 1, 1, 2,
]);

// Clean, intuitive basic wall-kick offsets (dx, dy pairs)
const KICK_OFFSETS = new Int8Array([
  0, 0,
  -1, 0,
  1, 0,
  -2, 0,
  2, 0,
  0, -1,
]);

function createRng(seed) {
  let state = (seed >>> 0) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getShapeOffset(type, rot) {
  return ((type - 1) * 4 + (rot & 3)) * 8;
}

export class NeonTrisEngine {
  constructor({ seed = 0x2390cafe, mode = "standard" } = {}) {
    this.board = new Uint8Array(TOTAL_ROWS * COLS);
    this.bag = new Uint8Array(14);
    this.clearRows = new Int8Array(4);
    this.clearRowCount = 0;

    // Pre-allocated event queue (zero GC)
    this.evtCap = 16;
    this.evtType = new Uint8Array(this.evtCap);
    this.evtX = new Float32Array(this.evtCap);
    this.evtY = new Float32Array(this.evtCap);
    this.evtVal = new Int32Array(this.evtCap);
    this.evtCount = 0;

    this.mode = normalizeNeonTrisMode(mode);
    this.modeSpec = NEON_TRIS_MODES[this.mode];
    this._rng = createRng(seed);
    this.reset(seed);
  }

  setMode(mode, seed = this._seed) {
    this.mode = normalizeNeonTrisMode(mode);
    this.modeSpec = NEON_TRIS_MODES[this.mode];
    this.reset(seed);
    return this.mode;
  }

  reset(seed = 0x2390cafe) {
    this._seed = (seed >>> 0) || 0x2390cafe;
    this._rng = createRng(this._seed);
    this.board.fill(0);
    this.clearRows.fill(-1);
    this.clearRowCount = 0;

    this.status = STATUS_READY;
    this.score = 0;
    this.lines = 0;
    this.level = 1;
    this.combo = 0;
    this.maxCombo = 0;
    this.piecesLocked = 0;

    this.bagIndex = 0;
    this._fillBagHalf(0);
    this._fillBagHalf(7);

    this.curType = 0;
    this.curRot = 0;
    this.curX = 3;
    this.curY = 0;
    this.ghostY = 0;
    this.nextType = this.bag[0];

    this.gravityTimer = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
    this.isGrounded = false;
    this.softDropActive = false;
    this._accum = 0;

    // Last hard-drop trail info for renderer
    this.lastDropX = 0;
    this.lastDropFromY = 0;
    this.lastDropToY = 0;
    this.lastDropType = 0;

    this.clearEvents();
    this._spawnNext(false);
  }

  start() {
    if (this.status === STATUS_READY) {
      this.status = STATUS_PLAYING;
      return true;
    }
    return false;
  }

  setPaused(paused) {
    if (paused) {
      if (this.status !== STATUS_PLAYING) return false;
      this.status = STATUS_PAUSED;
      this.softDropActive = false;
      this._accum = 0;
      return true;
    }
    if (this.status !== STATUS_PAUSED) return false;
    this.status = STATUS_PLAYING;
    this._accum = 0;
    return true;
  }

  setSoftDrop(active) {
    if (this.status !== STATUS_PLAYING) {
      this.softDropActive = false;
      return;
    }
    this.softDropActive = Boolean(active);
  }

  getGravityInterval() {
    const lvl = Math.max(1, this.level);
    const spec = this.modeSpec;
    return Math.max(spec.gravityMin, spec.gravityStart * Math.pow(spec.gravityDecay, lvl - 1));
  }

  getLockDelay() {
    return this.modeSpec.lockDelay;
  }

  getRank() {
    if (this.score >= 8000 || this.lines >= 45) return "S";
    if (this.score >= 4500 || this.lines >= 28) return "A";
    if (this.score >= 2000 || this.lines >= 14) return "B";
    return "C";
  }

  clearEvents() {
    this.evtCount = 0;
  }

  _emit(type, x, y, val) {
    if (this.evtCount >= this.evtCap) {
      if (type !== EVT_OVER) return;
      const last = this.evtCap - 1;
      this.evtType[last] = type;
      this.evtX[last] = x;
      this.evtY[last] = y;
      this.evtVal[last] = val;
      return;
    }
    const i = this.evtCount++;
    this.evtType[i] = type;
    this.evtX[i] = x;
    this.evtY[i] = y;
    this.evtVal[i] = val;
  }

  _fillBagHalf(offset) {
    for (let i = 0; i < 7; i++) {
      this.bag[offset + i] = i + 1;
    }
    for (let i = 6; i > 0; i--) {
      const j = Math.floor(this._rng() * (i + 1));
      const tmp = this.bag[offset + i];
      this.bag[offset + i] = this.bag[offset + j];
      this.bag[offset + j] = tmp;
    }
  }

  _popBag() {
    const type = this.bag[this.bagIndex];
    this.bagIndex++;
    if (this.bagIndex === 7) {
      // Shift second half into first half and generate a fresh 7-bag in second half
      for (let i = 0; i < 7; i++) {
        this.bag[i] = this.bag[7 + i];
      }
      this._fillBagHalf(7);
      this.bagIndex = 0;
    }
    this.nextType = this.bag[this.bagIndex];
    return type;
  }

  _collides(type, rot, px, py) {
    const base = getShapeOffset(type, rot);
    for (let i = 0; i < 8; i += 2) {
      const cx = px + PIECE_SHAPES[base + i];
      const cy = py + PIECE_SHAPES[base + i + 1];
      if (cx < 0 || cx >= COLS || cy >= TOTAL_ROWS) return true;
      if (cy >= 0 && this.board[cy * COLS + cx] !== 0) return true;
    }
    return false;
  }

  _updateGhost() {
    let gy = this.curY;
    while (!this._collides(this.curType, this.curRot, this.curX, gy + 1)) {
      gy++;
    }
    this.ghostY = gy;
    this.isGrounded = gy === this.curY;
  }

  _pieceCenterWorldX() {
    return BOARD_X + (this.curX + 2) * CELL;
  }

  _pieceCenterWorldY() {
    return BOARD_Y + (this.curY - HIDDEN_ROWS + 1.5) * CELL;
  }

  _spawnNext(checkGameOver = true) {
    this.curType = this._popBag();
    this.curRot = 0;
    this.curX = 3;
    this.curY = this.curType === 1 ? 0 : 1; // I piece spawns slightly higher in hidden zone
    this.gravityTimer = 0;
    this.lockTimer = 0;
    this.lockResets = 0;

    if (checkGameOver && this._collides(this.curType, this.curRot, this.curX, this.curY)) {
      this.status = STATUS_OVER;
      this._emit(EVT_OVER, BOARD_X + BOARD_W * 0.5, BOARD_Y + 40, this.score);
      return false;
    }

    this._updateGhost();
    return true;
  }

  move(dx) {
    if (this.status === STATUS_READY) this.status = STATUS_PLAYING;
    if (this.status !== STATUS_PLAYING || dx === 0) return false;
    const step = dx > 0 ? 1 : -1;
    if (this._collides(this.curType, this.curRot, this.curX + step, this.curY)) {
      return false;
    }
    this.curX += step;
    const wasGrounded = this.isGrounded;
    this._updateGhost();
    if (wasGrounded && this.lockResets < MAX_LOCK_RESETS) {
      this.lockTimer = 0;
      this.lockResets++;
    }
    this._emit(EVT_MOVE, this._pieceCenterWorldX(), this._pieceCenterWorldY(), step);
    return true;
  }

  rotate(dir = 1) {
    if (this.status === STATUS_READY) this.status = STATUS_PLAYING;
    if (this.status !== STATUS_PLAYING) return false;
    const nextRot = (this.curRot + (dir >= 0 ? 1 : 3)) & 3;

    // O piece rotates in-place cleanly without shifting
    if (this.curType === 2) {
      this.curRot = nextRot;
      this._emit(EVT_ROTATE, this._pieceCenterWorldX(), this._pieceCenterWorldY(), dir);
      return true;
    }

    for (let k = 0; k < KICK_OFFSETS.length; k += 2) {
      const kx = KICK_OFFSETS[k];
      const ky = KICK_OFFSETS[k + 1];
      if (!this._collides(this.curType, nextRot, this.curX + kx, this.curY + ky)) {
        this.curX += kx;
        this.curY += ky;
        this.curRot = nextRot;
        const wasGrounded = this.isGrounded;
        this._updateGhost();
        if (wasGrounded && this.lockResets < MAX_LOCK_RESETS) {
          this.lockTimer = 0;
          this.lockResets++;
        }
        this._emit(EVT_ROTATE, this._pieceCenterWorldX(), this._pieceCenterWorldY(), dir);
        return true;
      }
    }
    return false;
  }

  hardDrop() {
    if (this.status === STATUS_READY) this.status = STATUS_PLAYING;
    if (this.status !== STATUS_PLAYING) return 0;

    const startY = this.curY;
    const dropDist = Math.max(0, this.ghostY - startY);
    this.lastDropX = this.curX;
    this.lastDropFromY = startY;
    this.lastDropToY = this.ghostY;
    this.lastDropType = this.curType;

    this.curY = this.ghostY;
    this.score += dropDist * 2;
    this._emit(EVT_HARD_DROP, this._pieceCenterWorldX(), this._pieceCenterWorldY(), dropDist);
    this._lockCurrentPiece();
    return dropDist;
  }

  _lockCurrentPiece() {
    const base = getShapeOffset(this.curType, this.curRot);
    let allHidden = true;

    for (let i = 0; i < 8; i += 2) {
      const cx = this.curX + PIECE_SHAPES[base + i];
      const cy = this.curY + PIECE_SHAPES[base + i + 1];
      if (cy >= HIDDEN_ROWS) allHidden = false;
      if (cy >= 0 && cy < TOTAL_ROWS && cx >= 0 && cx < COLS) {
        this.board[cy * COLS + cx] = this.curType;
      }
    }

    this.piecesLocked++;
    this._emit(EVT_LOCK, this._pieceCenterWorldX(), this._pieceCenterWorldY(), this.curType);

    // Detect full rows (single-pass, non-double-counted)
    let cleared = 0;
    for (let r = 0; r < TOTAL_ROWS; r++) {
      const rowStart = r * COLS;
      let full = true;
      for (let c = 0; c < COLS; c++) {
        if (this.board[rowStart + c] === 0) {
          full = false;
          break;
        }
      }
      if (full) {
        if (cleared < 4) this.clearRows[cleared] = r;
        cleared++;
      }
    }
    this.clearRowCount = cleared;

    if (cleared > 0) {
      // Compact board downwards in-place without allocations
      let writeRow = TOTAL_ROWS - 1;
      for (let readRow = TOTAL_ROWS - 1; readRow >= 0; readRow--) {
        let isCleared = false;
        for (let k = 0; k < cleared; k++) {
          if (this.clearRows[k] === readRow) {
            isCleared = true;
            break;
          }
        }
        if (!isCleared) {
          if (writeRow !== readRow) {
            this.board.copyWithin(writeRow * COLS, readRow * COLS, (readRow + 1) * COLS);
          }
          writeRow--;
        }
      }
      while (writeRow >= 0) {
        this.board.fill(0, writeRow * COLS, (writeRow + 1) * COLS);
        writeRow--;
      }

      this.combo++;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;

      const clampedClear = Math.min(4, cleared);
      const basePts = LINE_POINTS[clampedClear] * this.level;
      const comboBonus = this.combo > 1 ? 50 * (this.combo - 1) * this.level : 0;
      this.score += Math.round((basePts + comboBonus) * this.modeSpec.scoreMult);
      this.lines += cleared;

      const avgRow = this.clearRows[0] - HIDDEN_ROWS;
      this._emit(
        EVT_CLEAR,
        BOARD_X + BOARD_W * 0.5,
        BOARD_Y + Math.max(0.5, avgRow + 0.5) * CELL,
        cleared
      );

      const newLevel = Math.floor(this.lines / 10) + 1;
      if (newLevel > this.level) {
        this.level = newLevel;
        this._emit(EVT_LEVEL, BOARD_X + BOARD_W * 0.5, BOARD_Y + BOARD_H * 0.4, this.level);
      }
    } else {
      this.combo = 0;
      if (allHidden) {
        this.status = STATUS_OVER;
        this._emit(EVT_OVER, BOARD_X + BOARD_W * 0.5, BOARD_Y + 40, this.score);
        return;
      }
    }

    this._spawnNext(true);
  }

  _stepFixed(dt) {
    if (this.status !== STATUS_PLAYING) return;

    const interval = this.softDropActive
      ? Math.min(SOFT_DROP_INTERVAL, this.getGravityInterval())
      : this.getGravityInterval();

    if (!this.isGrounded) {
      this.gravityTimer += dt;
      while (this.gravityTimer >= interval) {
        this.gravityTimer -= interval;
        if (!this._collides(this.curType, this.curRot, this.curX, this.curY + 1)) {
          this.curY++;
          if (this.softDropActive) {
            this.score += 1;
          }
          this._updateGhost();
          if (this.isGrounded) {
            this.gravityTimer = 0;
            break;
          }
        } else {
          this.isGrounded = true;
          this.gravityTimer = 0;
          break;
        }
      }
    } else {
      // Piece is resting on stack/floor -> advance lock delay
      const lockRate = this.softDropActive ? 2.2 : 1.0;
      this.lockTimer += dt * lockRate;
      if (this.lockTimer >= this.getLockDelay()) {
        this._lockCurrentPiece();
      }
    }
  }

  step(rawDt) {
    if (this.status !== STATUS_PLAYING) return;
    if (!Number.isFinite(rawDt) || rawDt <= 0) return;

    const dt = Math.min(rawDt, MAX_STEP_DT);
    this._accum += dt;
    while (this._accum >= FIXED_DT) {
      this._accum -= FIXED_DT;
      this._stepFixed(FIXED_DT);
      if (this.status !== STATUS_PLAYING) {
        this._accum = 0;
        break;
      }
    }
  }
}
