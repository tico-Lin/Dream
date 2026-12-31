/**
 * Dream 2.0 — GRID 2048 Pure Deterministic Engine
 * Zero external dependencies, zero per-move object allocations,
 * fixed-pool TypedArray slide & pop animation buffers, strict single-merge rules,
 * 3-tier objective spawn/milestone curves (輕鬆／標準／挑戰), anti-inflation rawScore ranking,
 * milestone with optional endless continuation, and full Node headless testability.
 */

export const GRID_SIZE = 4;
export const CELL_COUNT = 16;

export const DIR_UP = 0;
export const DIR_RIGHT = 1;
export const DIR_DOWN = 2;
export const DIR_LEFT = 3;

export const EVT_MOVE = 1 << 0;
export const EVT_MERGE = 1 << 1;
export const EVT_SPAWN = 1 << 2;
export const EVT_WIN = 1 << 3;
export const EVT_GAME_OVER = 1 << 4;
export const EVT_INVALID = 1 << 5;

export const SLIDE_SEC = 0.11;
export const POP_SEC = 0.14;
export const SPAWN_SEC = 0.14;

export const GRID_2048_MODE_ORDER = Object.freeze(["easy", "standard", "challenge"]);
export const GRID_2048_MODES = Object.freeze({
  easy: Object.freeze({
    id: "easy",
    label: "輕鬆",
    prob4: 0.0,
    targetExp: 10, // 1024 milestone (with endless continuation to 2048+)
    scoreMult: 0.8,
  }),
  standard: Object.freeze({
    id: "standard",
    label: "標準",
    prob4: 0.1, // 90% 2 / 10% 4 (100% classic baseline)
    targetExp: 11, // 2048
    scoreMult: 1.0,
  }),
  challenge: Object.freeze({
    id: "challenge",
    label: "挑戰",
    prob4: 0.25, // 75% 2 / 25% 4 (higher early fragmentation pressure)
    targetExp: 11, // 2048
    scoreMult: 1.3,
  }),
});

export function normalizeGrid2048Mode(mode) {
  return typeof mode === "string" && Object.prototype.hasOwnProperty.call(GRID_2048_MODES, mode)
    ? mode
    : "standard";
}

export const TILE_LABELS = Object.freeze([
  "",
  "2",
  "4",
  "8",
  "16",
  "32",
  "64",
  "128",
  "256",
  "512",
  "1024",
  "2048",
  "4096",
  "8192",
  "16384",
  "32768",
  "65536",
  "131072",
]);

export function makeMulberry32(seed = 2048) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function valueToExp(val) {
  if (!Number.isFinite(val) || val < 2) return 0;
  let exp = 0;
  let v = Math.floor(val);
  while (v > 1 && exp < 17) {
    v >>= 1;
    exp += 1;
  }
  return exp;
}

export class Grid2048Engine {
  constructor(rngOrOpts = makeMulberry32(2048), options = {}) {
    let initialRng = makeMulberry32(2048);
    let initialMode = "standard";
    if (typeof rngOrOpts === "function") {
      initialRng = rngOrOpts;
      initialMode = options?.mode;
    } else if (rngOrOpts && typeof rngOrOpts === "object") {
      initialRng =
        typeof rngOrOpts.rng === "function"
          ? rngOrOpts.rng
          : makeMulberry32(rngOrOpts.seed ?? 2048);
      initialMode = rngOrOpts.mode;
    }

    this.rng = initialRng;
    this.mode = normalizeGrid2048Mode(initialMode);
    this.modeSpec = GRID_2048_MODES[this.mode];

    this.grid = new Uint8Array(CELL_COUNT);
    this._nextGrid = new Uint8Array(CELL_COUNT);
    this._freeCells = new Uint8Array(CELL_COUNT);
    this._lineIdx = new Uint8Array(GRID_SIZE);
    this._srcIdx = new Uint8Array(GRID_SIZE);
    this._srcExp = new Uint8Array(GRID_SIZE);

    // Zero-GC slide animation pool (at most 16 moving tiles per swipe)
    this.animCount = 0;
    this.animExp = new Uint8Array(CELL_COUNT);
    this.animFromCol = new Uint8Array(CELL_COUNT);
    this.animFromRow = new Uint8Array(CELL_COUNT);
    this.animToCol = new Uint8Array(CELL_COUNT);
    this.animToRow = new Uint8Array(CELL_COUNT);
    this.animMerged = new Uint8Array(CELL_COUNT);
    this.slideTimer = 0;

    // Per-cell pop & spawn timers
    this.cellPopTimer = new Float32Array(CELL_COUNT);
    this.cellSpawnTimer = new Float32Array(CELL_COUNT);

    // Last-move feedback metadata (zero-GC)
    this.lastMergeCount = 0;
    this.lastMergeCells = new Uint8Array(8);
    this.lastMergeExps = new Uint8Array(8);
    this.lastMaxMergedExp = 0;
    this.lastSpawnCell = -1;
    this.lastInvalidDir = -1;
    this.invalidShakeTimer = 0;

    this.rawScore = 0;
    this.score = 0;
    this.moves = 0;
    this.maxExp = 0;
    this.mergeCombo = 0;
    this.maxCombo = 0;
    this.won = false;
    this.continueAfterWin = false;
    this.gameOver = false;
    this._events = 0;

    this.reset(this.rng);
  }

  get targetExp() {
    return this.modeSpec.targetExp;
  }

  get targetTile() {
    return 1 << this.modeSpec.targetExp;
  }

  setMode(mode, rng = this.rng) {
    this.mode = normalizeGrid2048Mode(mode);
    this.modeSpec = GRID_2048_MODES[this.mode];
    this.reset(rng);
    return this.mode;
  }

  reset(rng = this.rng) {
    this.rng = typeof rng === "function" ? rng : makeMulberry32(rng ?? 2048);
    this.grid.fill(0);
    this._nextGrid.fill(0);
    this.cellPopTimer.fill(0);
    this.cellSpawnTimer.fill(0);
    this.animCount = 0;
    this.slideTimer = 0;
    this.lastMergeCount = 0;
    this.lastMaxMergedExp = 0;
    this.lastSpawnCell = -1;
    this.lastInvalidDir = -1;
    this.invalidShakeTimer = 0;

    this.rawScore = 0;
    this.score = 0;
    this.moves = 0;
    this.maxExp = 0;
    this.mergeCombo = 0;
    this.maxCombo = 0;
    this.won = false;
    this.continueAfterWin = false;
    this.gameOver = false;
    this._events = 0;

    this._spawnTile();
    this._spawnTile();
    this._recomputeMaxExp();
  }

  /**
   * Deterministic board loader for headless tests (values like [2, 2, 4, 0, ...]).
   */
  loadBoard(values, score = 0) {
    this.grid.fill(0);
    this.cellPopTimer.fill(0);
    this.cellSpawnTimer.fill(0);
    this.animCount = 0;
    this.slideTimer = 0;
    this.lastMergeCount = 0;
    this.lastMaxMergedExp = 0;
    this.lastSpawnCell = -1;
    this.rawScore = Math.max(0, Math.floor(score));
    this.score = Math.round(this.rawScore * this.modeSpec.scoreMult);
    this.moves = 0;
    this.mergeCombo = 0;
    this.maxCombo = 0;
    this.won = false;
    this.continueAfterWin = false;
    this.gameOver = false;
    this._events = 0;
    for (let i = 0; i < CELL_COUNT && i < values.length; i++) {
      this.grid[i] = valueToExp(values[i]);
    }
    this._recomputeMaxExp();
    if (this.maxExp >= this.modeSpec.targetExp) this.won = true;
    this.gameOver = !this.hasMoves();
  }

  _recomputeMaxExp() {
    let m = 0;
    for (let i = 0; i < CELL_COUNT; i++) {
      if (this.grid[i] > m) m = this.grid[i];
    }
    this.maxExp = m;
  }

  _spawnTile() {
    let freeLen = 0;
    for (let i = 0; i < CELL_COUNT; i++) {
      if (this.grid[i] === 0) {
        this._freeCells[freeLen++] = i;
      }
    }
    if (freeLen === 0) {
      this.lastSpawnCell = -1;
      return -1;
    }
    const pick = Math.min(freeLen - 1, Math.floor(this.rng() * freeLen));
    const idx = this._freeCells[pick];
    const r = this.rng();
    const exp = r < 1 - this.modeSpec.prob4 ? 1 : 2;
    this.grid[idx] = exp;
    this.cellSpawnTimer[idx] = SPAWN_SEC;
    this.lastSpawnCell = idx;
    if (exp > this.maxExp) this.maxExp = exp;
    return idx;
  }

  getEmptyCount() {
    let n = 0;
    for (let i = 0; i < CELL_COUNT; i++) {
      if (this.grid[i] === 0) n += 1;
    }
    return n;
  }

  hasMoves() {
    const g = this.grid;
    for (let r = 0; r < GRID_SIZE; r++) {
      const rowOff = r * GRID_SIZE;
      for (let c = 0; c < GRID_SIZE; c++) {
        const v = g[rowOff + c];
        if (v === 0) return true;
        if (c + 1 < GRID_SIZE && g[rowOff + c + 1] === v) return true;
        if (r + 1 < GRID_SIZE && g[rowOff + GRID_SIZE + c] === v) return true;
      }
    }
    return false;
  }

  getTileValue(idx) {
    const exp = this.grid[idx];
    return exp > 0 ? 1 << exp : 0;
  }

  getMaxTile() {
    return this.maxExp > 0 ? 1 << this.maxExp : 0;
  }

  continueEndless() {
    if (this.won && !this.gameOver) {
      this.continueAfterWin = true;
      return true;
    }
    return false;
  }

  finishRun() {
    if (!this.gameOver) {
      this.gameOver = true;
      this._events |= EVT_GAME_OVER;
    }
  }

  move(dir) {
    if (dir !== DIR_UP && dir !== DIR_RIGHT && dir !== DIR_DOWN && dir !== DIR_LEFT) {
      return false;
    }
    if (this.gameOver) return false;
    if (this.won && !this.continueAfterWin) return false;

    const g = this.grid;
    const next = this._nextGrid;
    next.fill(0);

    let animCount = 0;
    let mergeCount = 0;
    let maxMergedExp = 0;
    let moved = false;
    let gainedScore = 0;

    for (let line = 0; line < GRID_SIZE; line++) {
      // Build ordered cell indices along the swipe direction (0 = target edge)
      for (let pos = 0; pos < GRID_SIZE; pos++) {
        let r = 0;
        let c = 0;
        if (dir === DIR_LEFT) {
          r = line;
          c = pos;
        } else if (dir === DIR_RIGHT) {
          r = line;
          c = GRID_SIZE - 1 - pos;
        } else if (dir === DIR_UP) {
          r = pos;
          c = line;
        } else {
          r = GRID_SIZE - 1 - pos;
          c = line;
        }
        this._lineIdx[pos] = r * GRID_SIZE + c;
      }

      // Gather non-empty tiles in this line
      let srcLen = 0;
      for (let pos = 0; pos < GRID_SIZE; pos++) {
        const idx = this._lineIdx[pos];
        const exp = g[idx];
        if (exp > 0) {
          this._srcIdx[srcLen] = idx;
          this._srcExp[srcLen] = exp;
          srcLen += 1;
        }
      }

      // Compress & single-merge pass
      let k = 0;
      let targetPos = 0;
      while (k < srcLen) {
        const dstIdx = this._lineIdx[targetPos];
        const dstRow = dstIdx >> 2;
        const dstCol = dstIdx & 3;
        const s0Idx = this._srcIdx[k];
        const s0Exp = this._srcExp[k];

        if (k + 1 < srcLen && s0Exp === this._srcExp[k + 1]) {
          const s1Idx = this._srcIdx[k + 1];
          const newExp = Math.min(17, s0Exp + 1);
          next[dstIdx] = newExp;
          moved = true;
          gainedScore += 1 << newExp;

          if (mergeCount < 8) {
            this.lastMergeCells[mergeCount] = dstIdx;
            this.lastMergeExps[mergeCount] = newExp;
          }
          mergeCount += 1;
          if (newExp > maxMergedExp) maxMergedExp = newExp;

          // Record both source tiles sliding into dstIdx
          this.animExp[animCount] = s0Exp;
          this.animFromRow[animCount] = s0Idx >> 2;
          this.animFromCol[animCount] = s0Idx & 3;
          this.animToRow[animCount] = dstRow;
          this.animToCol[animCount] = dstCol;
          this.animMerged[animCount] = 1;
          animCount += 1;

          this.animExp[animCount] = s0Exp;
          this.animFromRow[animCount] = s1Idx >> 2;
          this.animFromCol[animCount] = s1Idx & 3;
          this.animToRow[animCount] = dstRow;
          this.animToCol[animCount] = dstCol;
          this.animMerged[animCount] = 1;
          animCount += 1;

          k += 2;
          targetPos += 1;
        } else {
          next[dstIdx] = s0Exp;
          if (s0Idx !== dstIdx) moved = true;

          this.animExp[animCount] = s0Exp;
          this.animFromRow[animCount] = s0Idx >> 2;
          this.animFromCol[animCount] = s0Idx & 3;
          this.animToRow[animCount] = dstRow;
          this.animToCol[animCount] = dstCol;
          this.animMerged[animCount] = 0;
          animCount += 1;

          k += 1;
          targetPos += 1;
        }
      }
    }

    if (!moved && mergeCount === 0) {
      this.lastInvalidDir = dir;
      this.invalidShakeTimer = 0.14;
      this._events |= EVT_INVALID;
      return false;
    }

    // Commit move
    g.set(next);
    this.animCount = animCount;
    this.slideTimer = SLIDE_SEC;
    this.lastMergeCount = mergeCount;
    this.lastMaxMergedExp = maxMergedExp;
    this.rawScore += gainedScore;
    this.score = Math.round(this.rawScore * this.modeSpec.scoreMult);
    this.moves += 1;

    this.cellPopTimer.fill(0);
    for (let i = 0; i < mergeCount && i < 8; i++) {
      this.cellPopTimer[this.lastMergeCells[i]] = POP_SEC;
    }

    this._events |= EVT_MOVE;
    if (mergeCount > 0) {
      this._events |= EVT_MERGE;
      this.mergeCombo += 1;
      if (this.mergeCombo > this.maxCombo) this.maxCombo = this.mergeCombo;
    } else {
      this.mergeCombo = 0;
    }

    this._recomputeMaxExp();
    const spawned = this._spawnTile();
    if (spawned >= 0) {
      this._events |= EVT_SPAWN;
    }

    if (!this.won && this.maxExp >= this.modeSpec.targetExp) {
      this.won = true;
      this._events |= EVT_WIN;
    }

    if (!this.hasMoves()) {
      this.gameOver = true;
      this._events |= EVT_GAME_OVER;
    }

    return true;
  }

  step(dt) {
    const clamped = Number.isFinite(dt) ? Math.min(0.05, Math.max(0, dt)) : 0;
    if (this.slideTimer > 0) {
      this.slideTimer = Math.max(0, this.slideTimer - clamped);
    }
    if (this.invalidShakeTimer > 0) {
      this.invalidShakeTimer = Math.max(0, this.invalidShakeTimer - clamped);
    }
    for (let i = 0; i < CELL_COUNT; i++) {
      if (this.cellPopTimer[i] > 0) {
        this.cellPopTimer[i] = Math.max(0, this.cellPopTimer[i] - clamped);
      }
      if (this.cellSpawnTimer[i] > 0) {
        this.cellSpawnTimer[i] = Math.max(0, this.cellSpawnTimer[i] - clamped);
      }
    }
  }

  consumeEvents() {
    const e = this._events;
    this._events = 0;
    return e;
  }

  // Anti-inflation: evaluate rank against unmultiplied rawScore & maxTile
  getRank() {
    const maxTile = this.getMaxTile();
    if (maxTile >= 2048 || this.rawScore >= 16000) return "S";
    if (maxTile >= 512 || this.rawScore >= 5000) return "A";
    if (maxTile >= 256 || this.rawScore >= 2000) return "B";
    return "C";
  }

  getSummary() {
    return {
      score: Math.floor(this.score),
      maxTile: this.getMaxTile(),
      moves: this.moves,
      combo: this.maxCombo,
      rank: this.getRank(),
      trackId: this.mode,
    };
  }
}
