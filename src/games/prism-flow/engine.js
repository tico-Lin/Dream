/**
 * Dream 2.0 — PRISM FLOW Pure Headless Zero-GC Engine (5x5 / 6x6)
 * Full-grid orthogonal color-pair path puzzle with curated 100% Hamiltonian-partition levels,
 * deterministic dailySeed level order + D4 dihedral symmetry transforms (8x geometric variants
 * per level), isolated cosmetic particle PRNG, drag-step interpolation, intuitive backtracking,
 * clean cross-path cutting, and keyboard cursor parity.
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const BOARD_X = 12;
export const BOARD_Y = 198;
export const BOARD_SIZE = 336;
export const BOARD_PAD = 4;

export const MAX_N = 6;
export const MAX_CELLS = MAX_N * MAX_N;
export const MAX_PAIRS = 6;
export const MAX_PARTICLES = 40;
export const MAX_EVENTS = 64;

export const STATE_PLAYING = 0;
export const STATE_CLEARED = 1;

export const EVT_STEP = 1;
export const EVT_BACKTRACK = 2;
export const EVT_CUT = 3;
export const EVT_CONNECT = 4;
export const EVT_CLEAR = 5;
export const EVT_NEW_RECORD = 6;

// 12 curated 5x5 exact full-grid Hamiltonian-partition levels (4–5 pairs, non-adjacent endpoints)
export const LEVELS_5X5 = [
  [[2,1,0,5,10,15,20,21,22,23,24,19],[14,9,4,3,8],[13,18,17,16,11],[6,7,12]],
  [[12,7,2,1,0,5,6,11,10,15,20,21],[16,17,22,23,24,19,18],[13,14,9],[8,3,4]],
  [[18,23,24,19,14,13,12,17,22,21],[20,15,16,11,10,5],[0,1,6],[7,2,3],[4,9,8]],
  [[8,3,4,9,14,19,24],[23,18,13,12,7,2,1,0,5],[6,11,10],[15,20,21],[16,17,22]],
  [[2,1,0,5,10,15,20,21,22,23],[24,19,18,17,16],[11,6,7],[12,13,14,9],[8,3,4]],
  [[8,3,4,9,14,13,18,19,24,23],[22,17,12,7],[2,1,0,5,6],[11,10,15],[20,21,16]],
  [[12,17,22,23,24,19],[18,13,14],[9,4,3,8,7,2,1,0,5,6],[11,10,15],[16,21,20]],
  [[6,5,0,1,2,3,4],[9,14,19,24,23,22,21],[20,15,10,11],[16,17,18,13],[8,7,12]],
  [[18,19,24,23,22,17,16,21],[20,15,10,11,12,13,14,9],[4,3,8],[7,2,1],[6,5,0]],
  [[18,23,24,19,14,9,4,3,2,1,0],[5,10,15],[20,21,22,17,16],[11,6,7],[12,13,8]],
  [[20,15,10,5,0,1,2,3],[4,9,14,19,24,23,18,13],[8,7,6],[11,12,17],[22,21,16]],
  [[18,19,24],[23,22,21,20,15,16,17,12,13],[14,9,4],[3,8,7,2,1],[0,5,10,11,6]],
];

// 12 curated 6x6 exact full-grid Hamiltonian-partition levels (5–6 pairs, non-adjacent endpoints)
export const LEVELS_6X6 = [
  [[13,12,6,0,1,7,8],[2,3,9,10,4,5,11,17,16],[15,14,20],[21,22,23,29,35],[34,28,27,33,32,26,25,31,30,24,18,19]],
  [[11,5,4],[3,2,1,0,6,12,18,24,30,31],[25,19,13,7,8,14,20,26,32,33,27,21,15,9,10,16],[17,23,22,28],[34,35,29]],
  [[16,17,11,5,4,10,9,3,2,8,14,15,21,22,23,29,35],[34,28,27],[33,32,26,20,19],[13,7,1],[0,6,12,18,24,30,31,25]],
  [[31,30,24,25,26,32,33,27,28,34],[35,29,23,22,21,20,19],[18,12,13,14],[15,16,17,11,5],[4,10,9],[3,2,8,7,6,0,1]],
  [[32,33,34,35,29,23,17,11],[5,4,3],[2,1,0,6,7,8,9,10,16,15],[14,13,12,18,19,20,21],[22,28,27,26,25],[31,30,24]],
  [[7,1,0,6,12,13,19,18,24,30,31,25,26,32,33],[27,21,20,14],[15,16,22,28],[34,35,29,23,17,11],[5,4,10,9],[8,2,3]],
  [[22,23,29,35,34,28,27,33,32,31,30],[24,18,12,6,0,1,2,3,4,5],[11,17,16,10,9],[15,21,20],[26,25,19,13],[14,8,7]],
  [[17,23,29,35,34,33,32,31,30],[24,25,26,27,28,22,16,10,11],[5,4,3,9],[15,21,20,19,18,12,13],[14,8,2,1],[0,6,7]],
  [[27,33,34,35,29,28,22,23,17,11,5,4,10,16],[15,21,20,14,8,9,3,2,1,0],[6,7,13],[12,18,19],[25,24,30],[31,32,26]],
  [[34,35,29,28,27,33,32,26],[20,21,22,23,17,16,15,14,8,9,10,11,5,4,3],[2,1,0],[6,7,13],[12,18,19,25],[31,30,24]],
  [[20,21,15,14,8,9],[3,2,1,0,6,7,13,12,18,19,25],[24,30,31,32,26],[27,33,34,35],[29,28,22,23,17],[16,10,4,5,11]],
  [[31,30,24,18,12,6,0,1,7,13,19,25,26,32,33],[34,35,29,28,27,21,20,14,15],[16,22,23],[17,11,5],[4,10,9],[8,2,3]],
];

function mix32(x) {
  let h = x >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

export function getCellMetrics(gridSize) {
  const n = gridSize === 6 ? 6 : 5;
  const inner = BOARD_SIZE - BOARD_PAD * 2;
  const cellSize = inner / n;
  return {
    n,
    boardX: BOARD_X,
    boardY: BOARD_Y,
    boardSize: BOARD_SIZE,
    originX: BOARD_X + BOARD_PAD,
    originY: BOARD_Y + BOARD_PAD,
    cellSize,
  };
}

export function transformCell(cell, n, rot, flip) {
  let r = (cell / n) | 0;
  let c = cell % n;
  if (flip) c = n - 1 - c;
  const k = rot & 3;
  for (let i = 0; i < k; i++) {
    const nr = c;
    const nc = n - 1 - r;
    r = nr;
    c = nc;
  }
  return r * n + c;
}

export function validateLevel(paths, n) {
  const total = n * n;
  if (!Array.isArray(paths) || paths.length < 3 || paths.length > MAX_PAIRS) return false;
  const seen = new Uint8Array(total);
  let count = 0;
  for (let p = 0; p < paths.length; p++) {
    const seg = paths[p];
    if (!Array.isArray(seg) || seg.length < 3) return false;
    for (let i = 0; i < seg.length; i++) {
      const cell = seg[i];
      if (!Number.isInteger(cell) || cell < 0 || cell >= total) return false;
      if (seen[cell]) return false;
      seen[cell] = 1;
      count++;
      if (i > 0) {
        const prev = seg[i - 1];
        const dr = Math.abs(((cell / n) | 0) - ((prev / n) | 0));
        const dc = Math.abs((cell % n) - (prev % n));
        if (dr + dc !== 1) return false;
      }
    }
    const a = seg[0];
    const b = seg[seg.length - 1];
    const dr = Math.abs(((a / n) | 0) - ((b / n) | 0));
    const dc = Math.abs((a % n) - (b % n));
    if (dr + dc <= 1) return false;
  }
  return count === total;
}

export class PrismFlowEngine {
  constructor(gridSize = 5, seed = 1337, dailySeed = null) {
    this.seed = (seed >>> 0) || 1337;
    this.fxSeed = ((this.seed ^ 0x9e3779b9) >>> 0) || 1;
    this.hasDailySeed = typeof dailySeed === "number" && Number.isFinite(dailySeed);
    this.dailySeed = this.hasDailySeed ? (Math.trunc(dailySeed) >>> 0) : 0;

    this.gridSize = gridSize === 6 ? 6 : 5;
    this.totalCells = this.gridSize * this.gridSize;
    this.pairCount = 0;
    this.levelIndex = 0;
    this.boardsCleared = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.score = 0;
    this.bestScoreRef = 0;
    this.recordBroken = false;
    this.moves = 0;
    this.state = STATE_PLAYING;
    this.time = 0;
    this.clearAnimTimer = 0;
    this.hasInteracted = false;

    // Active drag state
    this.activePair = -1;
    this.dragMoved = false;
    this.dragStartedOnFilledEndpoint = false;

    // Keyboard cursor state
    this.cursorCell = 0;
    this.cursorVisible = false;

    // Zero-GC board & path buffers
    this.endpointAt = new Int8Array(MAX_CELLS);
    this.ownerAt = new Int8Array(MAX_CELLS);
    this.pairPaths = new Int8Array(MAX_PAIRS * MAX_CELLS);
    this.pairLens = new Uint8Array(MAX_PAIRS);
    this.pairConnected = new Uint8Array(MAX_PAIRS);
    this.epA = new Int8Array(MAX_PAIRS);
    this.epB = new Int8Array(MAX_PAIRS);
    this.solutionPaths = [];
    this._dailyOrder = new Uint8Array(LEVELS_5X5.length);
    this._stats = {
      connectedPairs: 0,
      pairCount: 0,
      filledCells: 0,
      totalCells: this.totalCells,
      allConnectedNotFull: false,
    };

    // Zero-GC particles
    this.pX = new Float32Array(MAX_PARTICLES);
    this.pY = new Float32Array(MAX_PARTICLES);
    this.pVx = new Float32Array(MAX_PARTICLES);
    this.pVy = new Float32Array(MAX_PARTICLES);
    this.pLife = new Float32Array(MAX_PARTICLES);
    this.pMaxLife = new Float32Array(MAX_PARTICLES);
    this.pSize = new Float32Array(MAX_PARTICLES);
    this.pColor = new Uint8Array(MAX_PARTICLES);
    this.particleCount = 0;

    // Zero-GC event buffer
    this.evtType = new Int16Array(MAX_EVENTS);
    this.evtA = new Int16Array(MAX_EVENTS);
    this.evtB = new Int16Array(MAX_EVENTS);
    this.eventCount = 0;

    this.loadLevel(0);
  }

  // Strictly isolated cosmetic particle PRNG (never affects deterministic dailySeed board order)
  _rand() {
    let t = (this.fxSeed += 0x6d2b79f5) | 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  _buildDailyOrder(len) {
    if (this._dailyOrder.length !== len) {
      this._dailyOrder = new Uint8Array(len);
    }
    for (let i = 0; i < len; i++) this._dailyOrder[i] = i;
    const salt = this.gridSize === 6 ? 0x9e3779b9 : 0x5f3759df;
    let state = mix32(this.dailySeed ^ salt) || 1;
    for (let i = len - 1; i > 0; i--) {
      state = mix32(state + 0x6d2b79f5);
      const j = state % (i + 1);
      const tmp = this._dailyOrder[i];
      this._dailyOrder[i] = this._dailyOrder[j];
      this._dailyOrder[j] = tmp;
    }
  }

  _pushEvent(type, a = 0, b = 0) {
    if (this.eventCount >= MAX_EVENTS) return;
    const i = this.eventCount++;
    this.evtType[i] = type;
    this.evtA[i] = a;
    this.evtB[i] = b;
  }

  clearEvents() {
    this.eventCount = 0;
  }

  setBestScoreRef(val) {
    this.bestScoreRef = Math.max(0, Number(val) || 0);
  }

  setGridSize(n) {
    const next = n === 6 ? 6 : 5;
    this.gridSize = next;
    this.totalCells = next * next;
    this.levelIndex = 0;
    this.boardsCleared = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.score = 0;
    this.recordBroken = false;
    this.hasInteracted = false;
    this.loadLevel(0);
  }

  loadLevel(index) {
    const bank = this.gridSize === 6 ? LEVELS_6X6 : LEVELS_5X5;
    const n = this.gridSize;
    this.levelIndex = ((index % bank.length) + bank.length) % bank.length;
    const cycle = Math.floor(index / bank.length);

    let bankIdx = this.levelIndex;
    let rot = (cycle + this.levelIndex) & 3;
    let flip = ((cycle >> 1) + (this.levelIndex >> 2)) & 1;

    if (this.hasDailySeed) {
      this._buildDailyOrder(bank.length);
      bankIdx = this._dailyOrder[this.levelIndex];
      const symHash = mix32(
        this.dailySeed ^
          Math.imul(n, 0x27d4eb2d) ^
          Math.imul(cycle + 1, 0x165667b1) ^
          Math.imul(this.levelIndex + 1, 0x9e3779b9)
      );
      rot = symHash & 3;
      flip = (symHash >>> 2) & 1;
    }

    const base = bank[bankIdx];

    this.endpointAt.fill(-1);
    this.ownerAt.fill(-1);
    this.pairLens.fill(0);
    this.pairConnected.fill(0);
    this.epA.fill(-1);
    this.epB.fill(-1);
    this.pairCount = base.length;
    this.solutionPaths = [];

    for (let p = 0; p < this.pairCount; p++) {
      const seg = base[p];
      const transformed = new Int8Array(seg.length);
      for (let i = 0; i < seg.length; i++) {
        transformed[i] = transformCell(seg[i], n, rot, flip);
      }
      this.solutionPaths.push(transformed);
      const a = transformed[0];
      const b = transformed[transformed.length - 1];
      this.epA[p] = a;
      this.epB[p] = b;
      this.endpointAt[a] = p;
      this.endpointAt[b] = p;
    }

    this.moves = 0;
    this.state = STATE_PLAYING;
    this.clearAnimTimer = 0;
    this.activePair = -1;
    this.dragMoved = false;
    this.dragStartedOnFilledEndpoint = false;
    this.cursorCell = this.epA[0] >= 0 ? this.epA[0] : 0;
    this.particleCount = 0;
    this.clearEvents();
  }

  clearBoard() {
    if (this.state === STATE_CLEARED) {
      this.loadLevel(this.levelIndex);
      return;
    }
    this.ownerAt.fill(-1);
    this.pairLens.fill(0);
    this.pairConnected.fill(0);
    this.activePair = -1;
    this.dragMoved = false;
    this.moves = 0;
  }

  nextBoard() {
    this.loadLevel(this.boardsCleared);
  }

  _clearPairPath(p) {
    const base = p * MAX_CELLS;
    const len = this.pairLens[p];
    for (let i = 0; i < len; i++) {
      const cell = this.pairPaths[base + i];
      if (this.ownerAt[cell] === p) this.ownerAt[cell] = -1;
    }
    this.pairLens[p] = 0;
    this.pairConnected[p] = 0;
  }

  _truncatePairPath(p, newLen) {
    const base = p * MAX_CELLS;
    const oldLen = this.pairLens[p];
    if (newLen >= oldLen) return;
    for (let i = newLen; i < oldLen; i++) {
      const cell = this.pairPaths[base + i];
      if (this.ownerAt[cell] === p) this.ownerAt[cell] = -1;
    }
    this.pairLens[p] = newLen;
    this.pairConnected[p] = 0;
  }

  _findCellInPair(p, cell) {
    const base = p * MAX_CELLS;
    const len = this.pairLens[p];
    for (let i = 0; i < len; i++) {
      if (this.pairPaths[base + i] === cell) return i;
    }
    return -1;
  }

  _isAdjacent(a, b) {
    const n = this.gridSize;
    const ra = (a / n) | 0;
    const ca = a % n;
    const rb = (b / n) | 0;
    const cb = b % n;
    return Math.abs(ra - rb) + Math.abs(ca - cb) === 1;
  }

  cellToWorldCenter(cell) {
    const m = getCellMetrics(this.gridSize);
    const r = (cell / m.n) | 0;
    const c = cell % m.n;
    return {
      x: m.originX + (c + 0.5) * m.cellSize,
      y: m.originY + (r + 0.5) * m.cellSize,
    };
  }

  worldToCell(wx, wy) {
    const m = getCellMetrics(this.gridSize);
    const c = Math.floor((wx - m.originX) / m.cellSize);
    const r = Math.floor((wy - m.originY) / m.cellSize);
    if (r < 0 || r >= m.n || c < 0 || c >= m.n) return -1;
    return r * m.n + c;
  }

  _spawnBurst(cell, colorIdx, count, speed = 78) {
    const pos = this.cellToWorldCenter(cell);
    for (let i = 0; i < count; i++) {
      if (this.particleCount >= MAX_PARTICLES) break;
      const idx = this.particleCount++;
      const ang = (Math.PI * 2 * i) / count + this._rand() * 0.45;
      const spd = speed * (0.55 + this._rand() * 0.65);
      this.pX[idx] = pos.x;
      this.pY[idx] = pos.y;
      this.pVx[idx] = Math.cos(ang) * spd;
      this.pVy[idx] = Math.sin(ang) * spd;
      this.pMaxLife[idx] = 0.28 + this._rand() * 0.22;
      this.pLife[idx] = this.pMaxLife[idx];
      this.pSize[idx] = 2.6 + this._rand() * 2.4;
      this.pColor[idx] = colorIdx;
    }
  }

  beginDrag(cell) {
    if (this.state !== STATE_PLAYING) return false;
    if (cell < 0 || cell >= this.totalCells) return false;

    const ep = this.endpointAt[cell];
    if (ep >= 0) {
      this.hasInteracted = true;
      const hadPath = this.pairLens[ep] > 1;
      this._clearPairPath(ep);
      this.pairPaths[ep * MAX_CELLS] = cell;
      this.pairLens[ep] = 1;
      this.ownerAt[cell] = ep;
      this.activePair = ep;
      this.dragMoved = false;
      this.dragStartedOnFilledEndpoint = hadPath;
      this.cursorCell = cell;
      return true;
    }

    const owner = this.ownerAt[cell];
    if (owner >= 0) {
      const idx = this._findCellInPair(owner, cell);
      if (idx >= 0) {
        this.hasInteracted = true;
        this._truncatePairPath(owner, idx + 1);
        this.activePair = owner;
        this.dragMoved = false;
        this.dragStartedOnFilledEndpoint = false;
        this.cursorCell = cell;
        return true;
      }
    }

    return false;
  }

  _stepSingleCell(targetCell) {
    const p = this.activePair;
    if (p < 0 || this.state !== STATE_PLAYING) return false;
    if (targetCell < 0 || targetCell >= this.totalCells) return false;

    const base = p * MAX_CELLS;
    const len = this.pairLens[p];
    if (len <= 0) return false;
    const head = this.pairPaths[base + len - 1];
    if (targetCell === head) return false;

    // 1) Backtrack if targetCell is already earlier in this pair's path
    const existingIdx = this._findCellInPair(p, targetCell);
    if (existingIdx >= 0 && existingIdx < len - 1) {
      this._truncatePairPath(p, existingIdx + 1);
      this.dragMoved = true;
      this.cursorCell = targetCell;
      this._pushEvent(EVT_BACKTRACK, p, existingIdx + 1);
      return true;
    }

    // Must be orthogonally adjacent to current head
    if (!this._isAdjacent(head, targetCell)) return false;

    // If already connected to the partner endpoint, cannot extend further (must backtrack)
    if (this.pairConnected[p]) return false;

    // 2) Block overwriting another color's endpoint
    const targetEp = this.endpointAt[targetCell];
    if (targetEp >= 0 && targetEp !== p) return false;

    // 3) Cleanly cut another color's non-endpoint path if crossing it
    const other = this.ownerAt[targetCell];
    if (other >= 0 && other !== p) {
      const cutIdx = this._findCellInPair(other, targetCell);
      if (cutIdx >= 0) {
        this._truncatePairPath(other, cutIdx);
        this._pushEvent(EVT_CUT, other, targetCell);
        this._spawnBurst(targetCell, other, 5, 58);
      }
    }

    // 4) Append cell to active pair
    this.pairPaths[base + len] = targetCell;
    this.pairLens[p] = len + 1;
    this.ownerAt[targetCell] = p;
    this.dragMoved = true;
    this.cursorCell = targetCell;

    // 5) Check if we reached the partner endpoint
    const startCell = this.pairPaths[base];
    const partnerEp = startCell === this.epA[p] ? this.epB[p] : this.epA[p];
    if (targetCell === partnerEp) {
      this.pairConnected[p] = 1;
      this._pushEvent(EVT_CONNECT, p, len + 1);
      this._spawnBurst(targetCell, p, 10, 92);
      this._checkBoardClear();
    } else {
      this._pushEvent(EVT_STEP, p, len + 1);
    }

    return true;
  }

  moveDrag(targetCell) {
    if (this.activePair < 0 || this.state !== STATE_PLAYING) return false;
    if (targetCell < 0 || targetCell >= this.totalCells) return false;

    const p = this.activePair;
    const base = p * MAX_CELLS;
    const len = this.pairLens[p];
    if (len <= 0) return false;
    const head = this.pairPaths[base + len - 1];
    if (targetCell === head) return false;

    // Direct adjacent or backtrack step
    if (this._isAdjacent(head, targetCell) || this._findCellInPair(p, targetCell) >= 0) {
      return this._stepSingleCell(targetCell);
    }

    // Fast-swipe orthogonal straight-line interpolation (same row or same column)
    const n = this.gridSize;
    const r0 = (head / n) | 0;
    const c0 = head % n;
    const r1 = (targetCell / n) | 0;
    const c1 = targetCell % n;

    if (r0 === r1 || c0 === c1) {
      const dr = Math.sign(r1 - r0);
      const dc = Math.sign(c1 - c0);
      let r = r0;
      let c = c0;
      let movedAny = false;
      for (let guard = 0; guard < n; guard++) {
        if (r === r1 && c === c1) break;
        r += dr;
        c += dc;
        const ok = this._stepSingleCell(r * n + c);
        if (!ok) break;
        movedAny = true;
        if (this.state !== STATE_PLAYING || this.pairConnected[p]) break;
      }
      return movedAny;
    }

    return false;
  }

  endDrag() {
    const p = this.activePair;
    if (p < 0) return;

    if (!this.dragMoved) {
      // Tapping an endpoint that already had a path clears it cleanly
      if (this.dragStartedOnFilledEndpoint) {
        this._clearPairPath(p);
      } else if (this.pairLens[p] === 1) {
        // Single-cell tap on an empty endpoint leaves board tidy
        this._clearPairPath(p);
      }
    } else {
      this.moves++;
      if (this.pairLens[p] === 1) {
        this._clearPairPath(p);
      }
    }

    this.activePair = -1;
    this.dragMoved = false;
    this.dragStartedOnFilledEndpoint = false;
  }

  // Keyboard cursor controls
  moveCursor(dr, dc) {
    if (this.state !== STATE_PLAYING) return false;
    this.cursorVisible = true;
    const n = this.gridSize;
    const r = ((this.cursorCell / n) | 0) + dr;
    const c = (this.cursorCell % n) + dc;
    if (r < 0 || r >= n || c < 0 || c >= n) return false;
    const nextCell = r * n + c;
    if (this.activePair >= 0) {
      const stepped = this.moveDrag(nextCell);
      if (stepped && this.pairConnected[this.activePair]) {
        this.endDrag();
      }
      return stepped;
    }
    this.cursorCell = nextCell;
    return true;
  }

  toggleCursorFlow() {
    if (this.state !== STATE_PLAYING) return false;
    this.cursorVisible = true;
    if (this.activePair >= 0) {
      this.endDrag();
      return true;
    }
    return this.beginDrag(this.cursorCell);
  }

  cycleNextEndpoint() {
    if (this.state !== STATE_PLAYING) return false;
    this.cursorVisible = true;
    if (this.activePair >= 0) this.endDrag();
    for (let offset = 1; offset <= this.pairCount; offset++) {
      const p = (this.endpointAt[this.cursorCell] + offset + this.pairCount) % this.pairCount;
      if (!this.pairConnected[p]) {
        this.cursorCell = this.epA[p];
        return true;
      }
    }
    return false;
  }

  getFlowStats() {
    let connectedPairs = 0;
    for (let p = 0; p < this.pairCount; p++) {
      if (this.pairConnected[p]) connectedPairs++;
    }
    let filledCells = 0;
    for (let i = 0; i < this.totalCells; i++) {
      if (this.ownerAt[i] >= 0) filledCells++;
    }
    const s = this._stats;
    s.connectedPairs = connectedPairs;
    s.pairCount = this.pairCount;
    s.filledCells = filledCells;
    s.totalCells = this.totalCells;
    s.allConnectedNotFull = connectedPairs === this.pairCount && filledCells < this.totalCells;
    return s;
  }

  _checkBoardClear() {
    const stats = this.getFlowStats();
    if (stats.connectedPairs !== this.pairCount || stats.filledCells !== this.totalCells) {
      return false;
    }

    this.state = STATE_CLEARED;
    this.activePair = -1;
    this.boardsCleared++;
    this.streak++;
    if (this.streak > this.bestStreak) this.bestStreak = this.streak;

    const base = this.gridSize === 6 ? 250 : 150;
    const streakBonus = Math.min(400, (this.streak - 1) * 35);
    const parMoves = this.pairCount;
    const extraMoves = Math.max(0, this.moves - parMoves);
    const effBonus = Math.max(0, 80 - extraMoves * 12);
    this.score += base + streakBonus + effBonus;

    this.clearAnimTimer = 0.85;
    this._pushEvent(EVT_CLEAR, this.score, this.streak);

    for (let p = 0; p < this.pairCount; p++) {
      this._spawnBurst(this.epA[p], p, 5, 110);
      this._spawnBurst(this.epB[p], p, 5, 110);
    }

    if (this.score > this.bestScoreRef) {
      this.bestScoreRef = this.score;
      this.recordBroken = true;
      this._pushEvent(EVT_NEW_RECORD, this.score, this.streak);
    }

    return true;
  }

  step(dt, comfort = false) {
    const clamped = !Number.isFinite(dt) || dt < 0 ? 0 : dt > 0.05 ? 0.05 : dt;
    this.time += clamped;
    if (this.clearAnimTimer > 0) {
      this.clearAnimTimer = Math.max(0, this.clearAnimTimer - clamped);
    }

    const drag = comfort ? 0.90 : 0.93;
    let i = 0;
    while (i < this.particleCount) {
      this.pLife[i] -= clamped;
      if (this.pLife[i] <= 0) {
        const last = --this.particleCount;
        if (i < last) {
          this.pX[i] = this.pX[last];
          this.pY[i] = this.pY[last];
          this.pVx[i] = this.pVx[last];
          this.pVy[i] = this.pVy[last];
          this.pLife[i] = this.pLife[last];
          this.pMaxLife[i] = this.pMaxLife[last];
          this.pSize[i] = this.pSize[last];
          this.pColor[i] = this.pColor[last];
        }
        continue;
      }
      this.pX[i] += this.pVx[i] * clamped;
      this.pY[i] += this.pVy[i] * clamped;
      this.pVx[i] *= drag;
      this.pVy[i] *= drag;
      i++;
    }
  }
}
