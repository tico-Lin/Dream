/**
 * Dream 2.0 — NEON CONNECT Headless Engine (7x6 Connect Four vs 3-Tier Zero-GC AI)
 * Zero DOM dependencies, deterministic 120Hz fixed-timestep gravity drop + micro-bounce,
 * in-place make/unmake Alpha-Beta AI (Relaxed / Standard / Challenge) with center-first
 * move ordering (< 4ms budget), zero-GC TypedArrays, particle-isolated PRNG, and auto-alternating rematch starter.
 */

export const WORLD_W = 360;
export const WORLD_H = 640;

export const COLS = 7;
export const ROWS = 6;
export const CELL_SIZE = 48; // 7 * 48 = 336px (>= 44px WCAG 2.2 AAA!)
export const BOARD_LEFT = 12;
export const BOARD_TOP = 228; // >= 166 safe zone, leaves y=172..224 for drop preview
export const BOARD_W = COLS * CELL_SIZE; // 336
export const BOARD_H = ROWS * CELL_SIZE; // 288
export const BOARD_RIGHT = BOARD_LEFT + BOARD_W; // 348
export const BOARD_BOTTOM = BOARD_TOP + BOARD_H; // 516
export const PREVIEW_Y = 198;

// Bottom WCAG 2.2 AAA (>= 44px) control bar
export const MODE_BTNS = Object.freeze([
  Object.freeze({ mode: 0, label: "輕鬆", x: 12, y: 540, w: 78, h: 46 }),
  Object.freeze({ mode: 1, label: "標準", x: 98, y: 540, w: 78, h: 46 }),
  Object.freeze({ mode: 2, label: "挑戰", x: 184, y: 540, w: 78, h: 46 }),
]);
export const RESET_BTN = Object.freeze({ x: 270, y: 540, w: 78, h: 46 });

export const EMPTY = 0;
export const PLAYER = 1;
export const AI = 2;

export const MODE_RELAXED = 0;
export const MODE_STANDARD = 1;
export const MODE_CHALLENGE = 2;

export const STATE_PLAYER_TURN = 0;
export const STATE_DROPPING = 1;
export const STATE_AI_THINK = 2;
export const STATE_GAME_OVER = 3;

export const FIXED_DT = 1 / 120;
export const MAX_FRAME_DT = 0.05;
const GRAVITY = 4200;
const AI_THINK_SEC = 0.22;
const DEFAULT_SEED = 0x20261230;

// Event bitflags (zero-GC)
export const EVT_DROP_START = 1 << 0;
export const EVT_LAND = 1 << 1;
export const EVT_PLAYER_WIN = 1 << 2;
export const EVT_AI_WIN = 1 << 3;
export const EVT_DRAW = 1 << 4;
export const EVT_MODE_CHANGE = 1 << 5;
export const EVT_NEW_GAME = 1 << 6;
export const EVT_COL_INVALID = 1 << 7;

export const MAX_PARTICLES = 36;

// Center-first column ordering maximizes Alpha-Beta cutoffs
const COL_ORDER = new Uint8Array([3, 2, 4, 1, 5, 0, 6]);
const COL_WEIGHTS = new Int8Array([1, 2, 4, 6, 4, 2, 1]);
const WIN_DIRS = Object.freeze([
  Object.freeze([0, 1]),
  Object.freeze([1, 0]),
  Object.freeze([1, 1]),
  Object.freeze([1, -1]),
]);

function normalizeSeed(seed) {
  if (typeof seed !== "number" || !Number.isFinite(seed)) return DEFAULT_SEED;
  const s = seed >>> 0;
  return s === 0 ? 0x9e3779b9 : s;
}

export class NeonConnectEngine {
  constructor(mode = MODE_STANDARD, seed = DEFAULT_SEED) {
    this.board = new Int8Array(ROWS * COLS);
    this.colHeight = new Uint8Array(COLS);
    this.winCells = new Int8Array(8); // [r0,c0, r1,c1, r2,c2, r3,c3]
    this.winCount = 0;

    this.mode = MODE_STANDARD;
    this.state = STATE_PLAYER_TURN;
    this.winner = EMPTY; // EMPTY = ongoing or draw, PLAYER, AI
    this.isDraw = false;
    this.starter = PLAYER;
    this.activePlayer = PLAYER;
    this.moves = 0;
    this.selectedCol = 3;
    this.lastRow = -1;
    this.lastCol = -1;

    // Session stats
    this.score = 0;
    this.wins = 0;
    this.losses = 0;
    this.draws = 0;
    this.winStreak = 0;
    this.bestStreak = 0;

    // Active falling disc physics
    this.dropCol = -1;
    this.dropTargetRow = -1;
    this.dropPiece = EMPTY;
    this.dropY = PREVIEW_Y;
    this.dropVy = 0;
    this.dropBounced = false;

    this.aiTimer = 0;
    this.winBeamProgress = 0;

    // Zero-GC particle pool
    this.pActive = new Uint8Array(MAX_PARTICLES);
    this.pX = new Float32Array(MAX_PARTICLES);
    this.pY = new Float32Array(MAX_PARTICLES);
    this.pVX = new Float32Array(MAX_PARTICLES);
    this.pVY = new Float32Array(MAX_PARTICLES);
    this.pLife = new Float32Array(MAX_PARTICLES);
    this.pMaxLife = new Float32Array(MAX_PARTICLES);
    this.pHue = new Uint8Array(MAX_PARTICLES); // 0=cyan, 1=magenta, 2=gold

    this._rng = normalizeSeed(seed);
    this._accum = 0;
    this._evtFlags = 0;

    this.setMode(mode, true);
    this.newMatch(PLAYER, true);
  }

  setSeed(seed) {
    this._rng = normalizeSeed(seed);
  }

  resetSession() {
    this.score = 0;
    this.wins = 0;
    this.losses = 0;
    this.draws = 0;
    this.winStreak = 0;
    this.bestStreak = 0;
  }

  _nextRand() {
    let x = this._rng | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this._rng = x;
    return (x >>> 0) / 4294967296;
  }

  consumeEvents() {
    const f = this._evtFlags;
    this._evtFlags = 0;
    return f;
  }

  setMode(mode, silent = false, seed = null) {
    const m = mode === MODE_RELAXED || mode === MODE_CHALLENGE ? mode : MODE_STANDARD;
    if (this.mode === m && !silent) return false;
    this.mode = m;
    if (seed !== null && seed !== undefined) {
      this.setSeed(seed);
    }
    if (!silent) {
      this._evtFlags |= EVT_MODE_CHANGE;
      this.newMatch(PLAYER, true);
    }
    return true;
  }

  newMatch(starter = null, silent = false, seed = null) {
    if (seed !== null && seed !== undefined) {
      this.setSeed(seed);
    }
    if (starter === PLAYER || starter === AI) {
      this.starter = starter;
    } else if (this.state === STATE_GAME_OVER) {
      // Auto-alternate starter on rematch
      this.starter = this.starter === PLAYER ? AI : PLAYER;
    } else {
      this.starter = PLAYER;
    }

    this.board.fill(EMPTY);
    this.colHeight.fill(0);
    this.winCount = 0;
    this.winner = EMPTY;
    this.isDraw = false;
    this.moves = 0;
    this.lastRow = -1;
    this.lastCol = -1;
    this.selectedCol = 3;
    this.dropCol = -1;
    this.dropTargetRow = -1;
    this.dropPiece = EMPTY;
    this.dropBounced = false;
    this.winBeamProgress = 0;
    this.pActive.fill(0);

    this.activePlayer = this.starter;
    if (this.starter === AI) {
      this.state = STATE_AI_THINK;
      this.aiTimer = AI_THINK_SEC;
    } else {
      this.state = STATE_PLAYER_TURN;
      this.aiTimer = 0;
    }
    if (!silent) {
      this._evtFlags |= EVT_NEW_GAME;
    }
  }

  canDrop(col) {
    return col >= 0 && col < COLS && this.colHeight[col] < ROWS;
  }

  getLandingRow(col) {
    if (!this.canDrop(col)) return -1;
    return ROWS - 1 - this.colHeight[col];
  }

  selectCol(col) {
    const c = Math.max(0, Math.min(COLS - 1, col | 0));
    this.selectedCol = c;
  }

  moveSelection(delta) {
    this.selectedCol = (this.selectedCol + delta + COLS) % COLS;
  }

  dropInColumn(col) {
    if (this.state !== STATE_PLAYER_TURN) return false;
    const c = col | 0;
    if (!this.canDrop(c)) {
      this._evtFlags |= EVT_COL_INVALID;
      return false;
    }
    this.selectedCol = c;
    this._startDrop(c, PLAYER);
    return true;
  }

  _startDrop(col, piece) {
    this.dropCol = col;
    this.dropTargetRow = ROWS - 1 - this.colHeight[col];
    this.dropPiece = piece;
    this.dropY = PREVIEW_Y;
    this.dropVy = 260;
    this.dropBounced = false;
    this.state = STATE_DROPPING;
    this._evtFlags |= EVT_DROP_START;
  }

  _placeRaw(col, piece) {
    const row = ROWS - 1 - this.colHeight[col];
    this.board[row * COLS + col] = piece;
    this.colHeight[col] += 1;
    return row;
  }

  _undoRaw(col) {
    this.colHeight[col] -= 1;
    const row = ROWS - 1 - this.colHeight[col];
    this.board[row * COLS + col] = EMPTY;
  }

  _checkWinAt(row, col, piece, recordCells = false) {
    for (let d = 0; d < 4; d++) {
      const dr = WIN_DIRS[d][0];
      const dc = WIN_DIRS[d][1];
      let count = 1;

      // Forward
      let r = row + dr;
      let c = col + dc;
      while (r >= 0 && r < ROWS && c >= 0 && c < COLS && this.board[r * COLS + c] === piece) {
        count++;
        r += dr;
        c += dc;
      }
      const endR = r - dr;
      const endC = c - dc;

      // Backward
      r = row - dr;
      c = col - dc;
      while (r >= 0 && r < ROWS && c >= 0 && c < COLS && this.board[r * COLS + c] === piece) {
        count++;
        r -= dr;
        c -= dc;
      }
      const startR = r + dr;
      const startC = c + dc;

      if (count >= 4) {
        if (recordCells) {
          this.winCount = 4;
          for (let k = 0; k < 4; k++) {
            this.winCells[k * 2] = startR + dr * k;
            this.winCells[k * 2 + 1] = startC + dc * k;
          }
          // Ensure endpoint spans full 4-run cleanly
          if (Math.abs(endR - startR) >= 3 || Math.abs(endC - startC) >= 3) {
            this.winCells[6] = startR + dr * 3;
            this.winCells[7] = startC + dc * 3;
          }
        }
        return true;
      }
    }
    return false;
  }

  _hasAnyWin(piece) {
    // Horizontal
    for (let r = 0; r < ROWS; r++) {
      const base = r * COLS;
      for (let c = 0; c <= COLS - 4; c++) {
        if (
          this.board[base + c] === piece &&
          this.board[base + c + 1] === piece &&
          this.board[base + c + 2] === piece &&
          this.board[base + c + 3] === piece
        ) return true;
      }
    }
    // Vertical
    for (let c = 0; c < COLS; c++) {
      for (let r = 0; r <= ROWS - 4; r++) {
        if (
          this.board[r * COLS + c] === piece &&
          this.board[(r + 1) * COLS + c] === piece &&
          this.board[(r + 2) * COLS + c] === piece &&
          this.board[(r + 3) * COLS + c] === piece
        ) return true;
      }
    }
    // Diag down-right
    for (let r = 0; r <= ROWS - 4; r++) {
      for (let c = 0; c <= COLS - 4; c++) {
        if (
          this.board[r * COLS + c] === piece &&
          this.board[(r + 1) * COLS + c + 1] === piece &&
          this.board[(r + 2) * COLS + c + 2] === piece &&
          this.board[(r + 3) * COLS + c + 3] === piece
        ) return true;
      }
    }
    // Diag up-right
    for (let r = 3; r < ROWS; r++) {
      for (let c = 0; c <= COLS - 4; c++) {
        if (
          this.board[r * COLS + c] === piece &&
          this.board[(r - 1) * COLS + c + 1] === piece &&
          this.board[(r - 2) * COLS + c + 2] === piece &&
          this.board[(r - 3) * COLS + c + 3] === piece
        ) return true;
      }
    }
    return false;
  }

  _evalWindow(a, b, c, d) {
    let aiCnt = 0;
    let plCnt = 0;
    if (a === AI) aiCnt++; else if (a === PLAYER) plCnt++;
    if (b === AI) aiCnt++; else if (b === PLAYER) plCnt++;
    if (c === AI) aiCnt++; else if (c === PLAYER) plCnt++;
    if (d === AI) aiCnt++; else if (d === PLAYER) plCnt++;

    if (aiCnt > 0 && plCnt > 0) return 0;
    if (aiCnt === 4) return 10000;
    if (plCnt === 4) return -10000;
    if (aiCnt === 3) return 42;
    if (plCnt === 3) return -50;
    if (aiCnt === 2) return 9;
    if (plCnt === 2) return -10;
    return 0;
  }

  _evaluateBoard() {
    let score = 0;
    // Center preference
    for (let r = 0; r < ROWS; r++) {
      const base = r * COLS;
      for (let c = 0; c < COLS; c++) {
        const v = this.board[base + c];
        if (v === AI) score += COL_WEIGHTS[c];
        else if (v === PLAYER) score -= COL_WEIGHTS[c];
      }
    }
    // Horizontal windows
    for (let r = 0; r < ROWS; r++) {
      const base = r * COLS;
      for (let c = 0; c <= COLS - 4; c++) {
        score += this._evalWindow(
          this.board[base + c],
          this.board[base + c + 1],
          this.board[base + c + 2],
          this.board[base + c + 3]
        );
      }
    }
    // Vertical windows
    for (let c = 0; c < COLS; c++) {
      for (let r = 0; r <= ROWS - 4; r++) {
        score += this._evalWindow(
          this.board[r * COLS + c],
          this.board[(r + 1) * COLS + c],
          this.board[(r + 2) * COLS + c],
          this.board[(r + 3) * COLS + c]
        );
      }
    }
    // Diagonal down-right
    for (let r = 0; r <= ROWS - 4; r++) {
      for (let c = 0; c <= COLS - 4; c++) {
        score += this._evalWindow(
          this.board[r * COLS + c],
          this.board[(r + 1) * COLS + c + 1],
          this.board[(r + 2) * COLS + c + 2],
          this.board[(r + 3) * COLS + c + 3]
        );
      }
    }
    // Diagonal up-right
    for (let r = 3; r < ROWS; r++) {
      for (let c = 0; c <= COLS - 4; c++) {
        score += this._evalWindow(
          this.board[r * COLS + c],
          this.board[(r - 1) * COLS + c + 1],
          this.board[(r - 2) * COLS + c + 2],
          this.board[(r - 3) * COLS + c + 3]
        );
      }
    }
    return score;
  }

  _alphaBeta(depth, alpha, beta, maximizing) {
    if (this._hasAnyWin(AI)) return 100000 + depth * 100;
    if (this._hasAnyWin(PLAYER)) return -100000 - depth * 100;

    let anyMove = false;
    for (let i = 0; i < COLS; i++) {
      if (this.colHeight[i] < ROWS) { anyMove = true; break; }
    }
    if (!anyMove) return 0;
    if (depth === 0) return this._evaluateBoard();

    if (maximizing) {
      let best = -1e9;
      for (let i = 0; i < COLS; i++) {
        const c = COL_ORDER[i];
        if (this.colHeight[c] >= ROWS) continue;
        this._placeRaw(c, AI);
        const val = this._alphaBeta(depth - 1, alpha, beta, false);
        this._undoRaw(c);
        if (val > best) best = val;
        if (best > alpha) alpha = best;
        if (alpha >= beta) break;
      }
      return best;
    } else {
      let best = 1e9;
      for (let i = 0; i < COLS; i++) {
        const c = COL_ORDER[i];
        if (this.colHeight[c] >= ROWS) continue;
        this._placeRaw(c, PLAYER);
        const val = this._alphaBeta(depth - 1, alpha, beta, true);
        this._undoRaw(c);
        if (val < best) best = val;
        if (best < beta) beta = best;
        if (alpha >= beta) break;
      }
      return best;
    }
  }

  chooseAiColumn() {
    // 1. Always check immediate winning move for AI
    for (let i = 0; i < COLS; i++) {
      const c = COL_ORDER[i];
      if (!this.canDrop(c)) continue;
      const r = this._placeRaw(c, AI);
      const win = this._checkWinAt(r, c, AI, false);
      this._undoRaw(c);
      if (win) return c;
    }

    // 2. Check immediate winning block for Player
    let blockCol = -1;
    for (let i = 0; i < COLS; i++) {
      const c = COL_ORDER[i];
      if (!this.canDrop(c)) continue;
      const r = this._placeRaw(c, PLAYER);
      const win = this._checkWinAt(r, c, PLAYER, false);
      this._undoRaw(c);
      if (win) { blockCol = c; break; }
    }

    if (this.mode === MODE_RELAXED) {
      if (blockCol !== -1 && this._nextRand() < 0.65) return blockCol;
      // Pick randomly among valid columns with mild center bias
      let bestC = -1;
      let bestScore = -1e9;
      for (let i = 0; i < COLS; i++) {
        const c = COL_ORDER[i];
        if (!this.canDrop(c)) continue;
        const s = COL_WEIGHTS[c] + this._nextRand() * 14;
        if (s > bestScore) { bestScore = s; bestC = c; }
      }
      return bestC;
    }

    if (blockCol !== -1) return blockCol;

    // Opening variety on move 0/1 so matches stay fresh
    if (this.moves === 0) {
      const r = this._nextRand();
      return r < 0.5 ? 3 : r < 0.75 ? 2 : 4;
    }

    const depth = this.mode === MODE_CHALLENGE ? 5 : 3;
    let bestCol = -1;
    let bestVal = -1e9;
    for (let i = 0; i < COLS; i++) {
      const c = COL_ORDER[i];
      if (!this.canDrop(c)) continue;
      this._placeRaw(c, AI);
      const val = this._alphaBeta(depth - 1, -1e9, 1e9, false);
      this._undoRaw(c);
      // Slight deterministic tie-break in Standard mode
      const jitter = this.mode === MODE_STANDARD ? this._nextRand() * 2 : 0;
      if (val + jitter > bestVal) {
        bestVal = val + jitter;
        bestCol = c;
      }
    }
    return bestCol;
  }

  _spawnParticles(x, y, count, hue, speedScale) {
    let spawned = 0;
    for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
      if (this.pActive[i]) continue;
      // Keep visual particles on independent Math.random() so they never perturb AI PRNG
      const a = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.65) * speedScale;
      this.pActive[i] = 1;
      this.pX[i] = x;
      this.pY[i] = y;
      this.pVX[i] = Math.cos(a) * spd;
      this.pVY[i] = Math.sin(a) * spd;
      this.pMaxLife[i] = 0.25 + Math.random() * 0.25;
      this.pLife[i] = this.pMaxLife[i];
      this.pHue[i] = hue;
      spawned++;
    }
  }

  _stepParticles(dt) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (!this.pActive[i]) continue;
      this.pLife[i] -= dt;
      if (this.pLife[i] <= 0) {
        this.pActive[i] = 0;
        continue;
      }
      this.pX[i] += this.pVX[i] * dt;
      this.pY[i] += this.pVY[i] * dt;
      this.pVX[i] *= 0.94;
      this.pVY[i] *= 0.94;
    }
  }

  _finishDrop() {
    const col = this.dropCol;
    const piece = this.dropPiece;
    const row = this._placeRaw(col, piece);
    this.lastRow = row;
    this.lastCol = col;
    this.moves += 1;
    this._evtFlags |= EVT_LAND;

    const px = BOARD_LEFT + col * CELL_SIZE + CELL_SIZE * 0.5;
    const py = BOARD_TOP + row * CELL_SIZE + CELL_SIZE * 0.5;
    this._spawnParticles(px, py, 6, piece === PLAYER ? 0 : 1, 110);

    if (this._checkWinAt(row, col, piece, true)) {
      this.winner = piece;
      this.state = STATE_GAME_OVER;
      this.winBeamProgress = 0;
      if (piece === PLAYER) {
        this.wins += 1;
        this.winStreak += 1;
        if (this.winStreak > this.bestStreak) this.bestStreak = this.winStreak;
        const mult = this.mode === MODE_CHALLENGE ? 2.5 : this.mode === MODE_STANDARD ? 1.5 : 1.0;
        const speedBonus = Math.max(0, 42 - this.moves) * 15;
        this.score += Math.round((200 + speedBonus + Math.min(5, this.winStreak) * 40) * mult);
        this._evtFlags |= EVT_PLAYER_WIN;
        this._spawnParticles(px, py, 18, 2, 190);
      } else {
        this.losses += 1;
        this.winStreak = 0;
        this._evtFlags |= EVT_AI_WIN;
      }
      return;
    }

    if (this.moves >= ROWS * COLS) {
      this.isDraw = true;
      this.winner = EMPTY;
      this.state = STATE_GAME_OVER;
      this.draws += 1;
      this.score += 50;
      this._evtFlags |= EVT_DRAW;
      return;
    }

    if (piece === PLAYER) {
      this.activePlayer = AI;
      this.state = STATE_AI_THINK;
      this.aiTimer = AI_THINK_SEC;
    } else {
      this.activePlayer = PLAYER;
      this.state = STATE_PLAYER_TURN;
    }
  }

  _stepFixed(dt) {
    this._stepParticles(dt);

    if (this.state === STATE_GAME_OVER && this.winner !== EMPTY) {
      this.winBeamProgress = Math.min(1, this.winBeamProgress + dt * 4.2);
      return;
    }

    if (this.state === STATE_AI_THINK) {
      this.aiTimer -= dt;
      if (this.aiTimer <= 0) {
        const col = this.chooseAiColumn();
        if (col >= 0 && this.canDrop(col)) {
          this._startDrop(col, AI);
        } else {
          this.isDraw = true;
          this.state = STATE_GAME_OVER;
          this._evtFlags |= EVT_DRAW;
        }
      }
      return;
    }

    if (this.state === STATE_DROPPING) {
      const targetY = BOARD_TOP + this.dropTargetRow * CELL_SIZE + CELL_SIZE * 0.5;
      this.dropVy += GRAVITY * dt;
      this.dropY += this.dropVy * dt;
      if (this.dropY >= targetY) {
        this.dropY = targetY;
        if (!this.dropBounced && this.dropVy > 340) {
          this.dropBounced = true;
          this.dropVy = -this.dropVy * 0.2;
        } else {
          this._finishDrop();
        }
      }
    }
  }

  step(dt) {
    const clamped = Math.max(0, Math.min(MAX_FRAME_DT, Number.isFinite(dt) ? dt : 0));
    this._accum += clamped;
    while (this._accum >= FIXED_DT) {
      this._stepFixed(FIXED_DT);
      this._accum -= FIXED_DT;
    }
  }
}
