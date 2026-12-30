/**
 * Dream 2.0 — PRISM LIGHTS Engine (5x5 GF(2) Lights Out Puzzle)
 * Pure ESM, zero external dependencies, zero-GC Uint32 bitmask core.
 *
 * Guarantees:
 * - 360x640 portrait logical layout with BOARD_Y = 204 (>= SAFE_TOP 166)
 * - 5x5 grid with CELL_SIZE = 58px (>= 44px WCAG 2.2 AAA)
 * - 100% solvable reverse-click level generation
 * - Exact optimal minimum-step PAR via 5x5 GF(2) nullspace-2 quiet patterns
 * - Level 1 deterministic 1-click center cross for instant zero-text onboarding
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const SAFE_TOP = 166;

export const GRID_SIZE = 5;
export const TILE_COUNT = 25;
export const CELL_SIZE = 58;
export const CELL_GAP = 6;
export const BOARD_SPAN = GRID_SIZE * CELL_SIZE + (GRID_SIZE - 1) * CELL_GAP; // 314px
export const BOARD_X = Math.floor((WORLD_W - BOARD_SPAN) / 2); // 23px
export const BOARD_Y = 204; // >= 166px safe zone; bottom = 518px

export const STATUS_PLAYING = 0;
export const STATUS_CLEARED = 1;

export const EVT_TOGGLE = 1;
export const EVT_CLEAR = 2;
export const EVT_RESET_LEVEL = 3;

// Precomputed 25-bit orthogonal cross toggle masks (zero GC)
export const TOGGLE_MASKS = new Uint32Array(TILE_COUNT);
for (let r = 0; r < GRID_SIZE; r++) {
  for (let c = 0; c < GRID_SIZE; c++) {
    const idx = r * GRID_SIZE + c;
    let mask = 1 << idx;
    if (r > 0) mask |= 1 << ((r - 1) * GRID_SIZE + c);
    if (r < GRID_SIZE - 1) mask |= 1 << ((r + 1) * GRID_SIZE + c);
    if (c > 0) mask |= 1 << (r * GRID_SIZE + c - 1);
    if (c < GRID_SIZE - 1) mask |= 1 << (r * GRID_SIZE + c + 1);
    TOGGLE_MASKS[idx] = mask >>> 0;
  }
}

// 5x5 Lights Out GF(2) nullspace (dim = 2 -> 4 quiet patterns where applyMask(q) === 0)
export const QUIET_PATTERNS = new Uint32Array([
  0x0000000,
  0x0eaeeae,
  0x15a82b5,
  0x1b06c1b,
]);

export function popcount25(mask) {
  let x = mask & 0x1ffffff;
  let count = 0;
  while (x) {
    x &= x - 1;
    count++;
  }
  return count;
}

export function applySolutionMask(solMask) {
  let board = 0;
  let x = solMask & 0x1ffffff;
  for (let i = 0; i < TILE_COUNT; i++) {
    if ((x >>> i) & 1) {
      board ^= TOGGLE_MASKS[i];
    }
  }
  return board >>> 0;
}

export function computeOptimalSolution(rawSolMask) {
  const base = rawSolMask & 0x1ffffff;
  let bestSol = base;
  let bestPop = popcount25(base);
  for (let i = 1; i < 4; i++) {
    const cand = (base ^ QUIET_PATTERNS[i]) & 0x1ffffff;
    const pop = popcount25(cand);
    if (pop < bestPop) {
      bestPop = pop;
      bestSol = cand;
    }
  }
  return { optimalMask: bestSol >>> 0, par: bestPop };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class PrismLightsEngine {
  constructor({ seed = 0x2600c0de } = {}) {
    this.seed = seed >>> 0;
    this.rng = mulberry32(this.seed);

    this.level = 1;
    this.status = STATUS_PLAYING;
    this.board = 0;
    this.initialBoard = 0;
    this.optimalMask = 0;
    this.par = 1;
    this.moves = 0;
    this.score = 0;
    this.levelsCleared = 0;
    this.parStreak = 0;
    this.bestStreak = 0;
    this.lastClearBonus = 0;
    this.lastClearWasPar = false;
    this.clearDelay = 0;

    // Zero-GC event ring buffer (capacity 8)
    this.evtCount = 0;
    this.evtType = new Uint8Array(8);
    this.evtIdx = new Int8Array(8);
    this.evtVal = new Int32Array(8);

    // Per-tile flip animation progress (0..1)
    this.flipAnim = new Float32Array(TILE_COUNT);

    this.loadLevel(1);
  }

  _emit(type, idx, val) {
    if (this.evtCount >= 8) return;
    const i = this.evtCount++;
    this.evtType[i] = type;
    this.evtIdx[i] = idx;
    this.evtVal[i] = val;
  }

  clearEvents() {
    this.evtCount = 0;
  }

  reset(seed = this.seed) {
    this.seed = seed >>> 0;
    this.rng = mulberry32(this.seed);
    this.level = 1;
    this.score = 0;
    this.levelsCleared = 0;
    this.parStreak = 0;
    this.bestStreak = 0;
    this.lastClearBonus = 0;
    this.lastClearWasPar = false;
    this.clearDelay = 0;
    this.evtCount = 0;
    this.flipAnim.fill(0);
    this.loadLevel(1);
  }

  loadLevel(levelNum) {
    this.level = Math.max(1, levelNum | 0);
    this.status = STATUS_PLAYING;
    this.moves = 0;
    this.clearDelay = 0;
    this.flipAnim.fill(0);

    let rawSol = 0;
    if (this.level === 1) {
      // Deterministic 1-click center cross: instant 1.5s zero-text onboarding
      rawSol = 1 << 12;
    } else if (this.level === 2) {
      // Deterministic 2-click symmetric pair: teaches cross overlap cancellation
      rawSol = (1 << 7) | (1 << 17);
    } else {
      const targetSteps = Math.min(10, 2 + Math.floor((this.level + 1) / 2));
      const minPar = Math.min(targetSteps, this.level <= 4 ? 2 : 3);
      for (let attempt = 0; attempt < 32; attempt++) {
        let cand = 0;
        let picked = 0;
        let guard = 0;
        while (picked < targetSteps && guard < 100) {
          guard++;
          const idx = Math.floor(this.rng() * TILE_COUNT);
          const bit = 1 << idx;
          if ((cand & bit) === 0) {
            cand |= bit;
            picked++;
          }
        }
        const opt = computeOptimalSolution(cand);
        const b = applySolutionMask(opt.optimalMask);
        if (b !== 0 && opt.par >= minPar) {
          rawSol = opt.optimalMask;
          break;
        }
      }
      if (rawSol === 0) {
        // Guaranteed non-zero fallback
        rawSol = (1 << 6) | (1 << 12) | (1 << 18);
      }
    }

    const opt = computeOptimalSolution(rawSol);
    this.optimalMask = opt.optimalMask;
    this.par = opt.par;
    this.initialBoard = applySolutionMask(this.optimalMask);
    this.board = this.initialBoard;
  }

  restartLevel() {
    if (this.status !== STATUS_PLAYING) return false;
    this.board = this.initialBoard;
    this.moves = 0;
    this.flipAnim.fill(0);
    this._emit(EVT_RESET_LEVEL, -1, this.level);
    return true;
  }

  getLitCount() {
    return popcount25(this.board);
  }

  isLit(idx) {
    if (idx < 0 || idx >= TILE_COUNT) return false;
    return ((this.board >>> idx) & 1) === 1;
  }

  getTileCenter(idx) {
    const r = Math.floor(idx / GRID_SIZE);
    const c = idx % GRID_SIZE;
    return {
      x: BOARD_X + c * (CELL_SIZE + CELL_GAP) + CELL_SIZE * 0.5,
      y: BOARD_Y + r * (CELL_SIZE + CELL_GAP) + CELL_SIZE * 0.5,
    };
  }

  hitTest(wx, wy) {
    if (
      wx < BOARD_X ||
      wy < BOARD_Y ||
      wx > BOARD_X + BOARD_SPAN ||
      wy > BOARD_Y + BOARD_SPAN
    ) {
      return -1;
    }
    const stride = CELL_SIZE + CELL_GAP;
    const relX = wx - BOARD_X;
    const relY = wy - BOARD_Y;
    const c = Math.floor(relX / stride);
    const r = Math.floor(relY / stride);
    if (c < 0 || c >= GRID_SIZE || r < 0 || r >= GRID_SIZE) return -1;
    // Allow generous touch forgiveness across the 6px gap by clamping to nearest cell
    return r * GRID_SIZE + c;
  }

  toggle(idx) {
    if (this.status !== STATUS_PLAYING) return false;
    if (idx < 0 || idx >= TILE_COUNT) return false;

    const mask = TOGGLE_MASKS[idx];
    this.board = (this.board ^ mask) >>> 0;
    this.moves++;

    for (let i = 0; i < TILE_COUNT; i++) {
      if ((mask >>> i) & 1) {
        this.flipAnim[i] = 1.0;
      }
    }

    const remaining = this.getLitCount();
    this._emit(EVT_TOGGLE, idx, remaining);

    if (this.board === 0) {
      this.status = STATUS_CLEARED;
      this.levelsCleared++;
      const isPar = this.moves <= this.par;
      this.lastClearWasPar = isPar;
      if (isPar) {
        this.parStreak++;
        if (this.parStreak > this.bestStreak) this.bestStreak = this.parStreak;
      } else {
        this.parStreak = 0;
      }
      const basePts = 100 + this.level * 20;
      const effBonus = isPar ? 100 : this.moves <= this.par + 2 ? 50 : 0;
      const streakMult = 1 + Math.min(4, this.parStreak) * 0.25;
      const earned = Math.round((basePts + effBonus) * streakMult);
      this.lastClearBonus = earned;
      this.score += earned;
      this.clearDelay = 0.72;
      this._emit(EVT_CLEAR, idx, earned);
    }

    return true;
  }

  advanceLevel() {
    this.loadLevel(this.level + 1);
  }

  step(dt) {
    const clamped = Math.min(0.05, Math.max(0, Number.isFinite(dt) ? dt : 0));
    if (clamped <= 0) return;

    for (let i = 0; i < TILE_COUNT; i++) {
      if (this.flipAnim[i] > 0) {
        this.flipAnim[i] = Math.max(0, this.flipAnim[i] - clamped * 5.2);
      }
    }

    if (this.status === STATUS_CLEARED && this.clearDelay > 0) {
      this.clearDelay -= clamped;
      if (this.clearDelay <= 0) {
        this.clearDelay = 0;
        this.advanceLevel();
      }
    }
  }

  getRank() {
    if (this.score >= 3200 || this.levelsCleared >= 12) return "S";
    if (this.score >= 1600 || this.levelsCleared >= 7) return "A";
    if (this.score >= 600 || this.levelsCleared >= 3) return "B";
    return "C";
  }
}
