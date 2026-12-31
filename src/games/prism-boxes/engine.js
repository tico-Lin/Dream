/**
 * Dream 2.0 — PRISM BOXES Engine (4x4 Spatial Territory Dots & Boxes)
 * Zero external dependencies, pure ESM, deterministic seeded RNG,
 * zero-GC preallocated TypedArrays, 3 objective AI tiers (輕鬆/標準/挑戰)
 * + Local 2P same-device duel (雙人), and O(40*16) bounded chain-sacrifice AI.
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const SAFE_TOP = 166;

export const GRID = 4; // 4x4 boxes = 16 boxes, 5x5 dots = 25 dots
export const DOTS = GRID + 1; // 5
export const H_EDGE_COUNT = DOTS * GRID; // 5 * 4 = 20
export const V_EDGE_COUNT = GRID * DOTS; // 4 * 5 = 20
export const EDGE_COUNT = H_EDGE_COUNT + V_EDGE_COUNT; // 40
export const BOX_COUNT = GRID * GRID; // 16

export const CELL = 68;
export const BOARD_W = GRID * CELL; // 272
export const BOARD_H = GRID * CELL; // 272
export const BOARD_X = (WORLD_W - BOARD_W) / 2; // 44
export const BOARD_Y = 216; // >= 166 safe zone

export const P1 = 1;
export const P2 = 2;

export const STATUS_PLAYING = 0;
export const STATUS_OVER = 1;

export const EVT_EDGE = 1;
export const EVT_CLAIM = 2;
export const EVT_AI_EDGE = 3;
export const EVT_OVER = 4;

export const PRISM_BOXES_MODE_ORDER = Object.freeze(["easy", "standard", "challenge", "local2p"]);

export const PRISM_BOXES_MODES = Object.freeze({
  easy: Object.freeze({
    id: "easy",
    label: "輕鬆",
    isTwoPlayer: false,
    scoreMult: 0.85,
    aiDelaySec: 0.36,
  }),
  standard: Object.freeze({
    id: "standard",
    label: "標準",
    isTwoPlayer: false,
    scoreMult: 1.0,
    aiDelaySec: 0.32,
  }),
  challenge: Object.freeze({
    id: "challenge",
    label: "挑戰",
    isTwoPlayer: false,
    scoreMult: 1.35,
    aiDelaySec: 0.28,
  }),
  local2p: Object.freeze({
    id: "local2p",
    label: "雙人",
    isTwoPlayer: true,
    scoreMult: 1.0,
    aiDelaySec: 0,
  }),
});

export function normalizePrismBoxesMode(raw) {
  if (typeof raw === "string" && Object.prototype.hasOwnProperty.call(PRISM_BOXES_MODES, raw)) {
    return raw;
  }
  return "standard";
}

function makeMulberry32(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Precomputed adjacency: each edge touches 1 or 2 boxes (-1 if none)
const EDGE_BOX_A = new Int8Array(EDGE_COUNT);
const EDGE_BOX_B = new Int8Array(EDGE_COUNT);
// Precomputed 4 edges per box [top, bottom, left, right]
const BOX_EDGES = new Uint8Array(BOX_COUNT * 4);

(function initTopology() {
  EDGE_BOX_A.fill(-1);
  EDGE_BOX_B.fill(-1);

  // Horizontal edges: idx = r * GRID + c (r: 0..4, c: 0..3)
  for (let r = 0; r < DOTS; r++) {
    for (let c = 0; c < GRID; c++) {
      const e = r * GRID + c;
      let k = 0;
      if (r > 0) {
        const b = (r - 1) * GRID + c;
        EDGE_BOX_A[e] = b;
        k++;
      }
      if (r < GRID) {
        const b = r * GRID + c;
        if (k === 0) EDGE_BOX_A[e] = b;
        else EDGE_BOX_B[e] = b;
      }
    }
  }

  // Vertical edges: idx = H_EDGE_COUNT + r * DOTS + c (r: 0..3, c: 0..4)
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < DOTS; c++) {
      const e = H_EDGE_COUNT + r * DOTS + c;
      let k = 0;
      if (c > 0) {
        const b = r * GRID + (c - 1);
        EDGE_BOX_A[e] = b;
        k++;
      }
      if (c < GRID) {
        const b = r * GRID + c;
        if (k === 0) EDGE_BOX_A[e] = b;
        else EDGE_BOX_B[e] = b;
      }
    }
  }

  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      const b = r * GRID + c;
      const off = b * 4;
      BOX_EDGES[off] = r * GRID + c; // top
      BOX_EDGES[off + 1] = (r + 1) * GRID + c; // bottom
      BOX_EDGES[off + 2] = H_EDGE_COUNT + r * DOTS + c; // left
      BOX_EDGES[off + 3] = H_EDGE_COUNT + r * DOTS + (c + 1); // right
    }
  }
})();

export function getEdgeEndpoints(edgeIdx, out) {
  if (edgeIdx < H_EDGE_COUNT) {
    const r = Math.floor(edgeIdx / GRID);
    const c = edgeIdx % GRID;
    out.x1 = BOARD_X + c * CELL;
    out.y1 = BOARD_Y + r * CELL;
    out.x2 = out.x1 + CELL;
    out.y2 = out.y1;
    out.horizontal = true;
  } else {
    const v = edgeIdx - H_EDGE_COUNT;
    const r = Math.floor(v / DOTS);
    const c = v % DOTS;
    out.x1 = BOARD_X + c * CELL;
    out.y1 = BOARD_Y + r * CELL;
    out.x2 = out.x1;
    out.y2 = out.y1 + CELL;
    out.horizontal = false;
  }
  return out;
}

export class PrismBoxesEngine {
  constructor({ mode = "standard", seed = 2026083, bestScore = 0 } = {}) {
    // Preallocated zero-GC buffers (reused across reset / setMode)
    this.edges = new Uint8Array(EDGE_COUNT);
    this.boxes = new Uint8Array(BOX_COUNT);
    this.boxSides = new Uint8Array(BOX_COUNT);
    this._candidates = new Uint8Array(EDGE_COUNT);
    this._bfsVisited = new Uint8Array(BOX_COUNT);
    this._bfsQueue = new Uint8Array(BOX_COUNT);
    this._simSides = new Uint8Array(BOX_COUNT);

    this.evtType = new Uint8Array(24);
    this.evtX = new Float32Array(24);
    this.evtY = new Float32Array(24);
    this.evtVal = new Int16Array(24);
    this.evtCount = 0;

    this.bestScore = Math.max(0, Math.floor(bestScore || 0));
    this.mode = normalizePrismBoxesMode(mode);
    this.seed = seed >>> 0;
    this._rng = makeMulberry32(this.seed);

    this.reset(this.seed);
  }

  get modeConfig() {
    return PRISM_BOXES_MODES[this.mode];
  }

  get isTwoPlayer() {
    return this.modeConfig.isTwoPlayer;
  }

  setMode(mode, seed = this.seed) {
    this.mode = normalizePrismBoxesMode(mode);
    this.reset(seed);
  }

  reset(seed = this.seed) {
    this.seed = seed >>> 0;
    this._rng = makeMulberry32(this.seed);
    this.edges.fill(0);
    this.boxes.fill(0);
    this.boxSides.fill(0);

    this.status = STATUS_PLAYING;
    this.turn = P1;
    this.p1Boxes = 0;
    this.p2Boxes = 0;
    this.edgesClaimed = 0;
    this.lastEdge = -1;
    this.chainCount = 0;
    this.maxP1Chain = 0;
    this.score = 0;
    this.winner = 0; // 0 = draw/none, 1 = P1, 2 = P2/AI
    this.aiTimer = 0;
    this.evtCount = 0;
  }

  clearEvents() {
    this.evtCount = 0;
  }

  _pushEvent(type, x, y, val) {
    if (this.evtCount >= this.evtType.length) return;
    const i = this.evtCount++;
    this.evtType[i] = type;
    this.evtX[i] = x;
    this.evtY[i] = y;
    this.evtVal[i] = val;
  }

  /**
   * Public move entry for human players (P1 in 1P, or active player in Local 2P).
   */
  playEdge(edgeIdx) {
    if (this.status !== STATUS_PLAYING) return false;
    if (!this.isTwoPlayer && this.turn !== P1) return false;
    return this._applyEdge(edgeIdx, this.turn);
  }

  _applyEdge(edgeIdx, who) {
    if (edgeIdx < 0 || edgeIdx >= EDGE_COUNT) return false;
    if (this.edges[edgeIdx] !== 0) return false;

    this.edges[edgeIdx] = who;
    this.edgesClaimed++;
    this.lastEdge = edgeIdx;

    // Edge midpoint for FX
    let ex;
    let ey;
    if (edgeIdx < H_EDGE_COUNT) {
      const r = Math.floor(edgeIdx / GRID);
      const c = edgeIdx % GRID;
      ex = BOARD_X + (c + 0.5) * CELL;
      ey = BOARD_Y + r * CELL;
    } else {
      const v = edgeIdx - H_EDGE_COUNT;
      const r = Math.floor(v / DOTS);
      const c = v % DOTS;
      ex = BOARD_X + c * CELL;
      ey = BOARD_Y + (r + 0.5) * CELL;
    }

    this._pushEvent(who === P2 ? EVT_AI_EDGE : EVT_EDGE, ex, ey, edgeIdx);

    let claimed = 0;
    const bA = EDGE_BOX_A[edgeIdx];
    const bB = EDGE_BOX_B[edgeIdx];

    if (bA >= 0) {
      this.boxSides[bA]++;
      if (this.boxSides[bA] === 4 && this.boxes[bA] === 0) {
        this.boxes[bA] = who;
        claimed++;
        if (who === P1) this.p1Boxes++;
        else this.p2Boxes++;
        const br = Math.floor(bA / GRID);
        const bc = bA % GRID;
        this.chainCount++;
        if (who === P1 && this.chainCount > this.maxP1Chain) {
          this.maxP1Chain = this.chainCount;
        }
        this._pushEvent(
          EVT_CLAIM,
          BOARD_X + (bc + 0.5) * CELL,
          BOARD_Y + (br + 0.5) * CELL,
          who === P1 ? this.chainCount : -this.chainCount
        );
      }
    }

    if (bB >= 0) {
      this.boxSides[bB]++;
      if (this.boxSides[bB] === 4 && this.boxes[bB] === 0) {
        this.boxes[bB] = who;
        claimed++;
        if (who === P1) this.p1Boxes++;
        else this.p2Boxes++;
        const br = Math.floor(bB / GRID);
        const bc = bB % GRID;
        this.chainCount++;
        if (who === P1 && this.chainCount > this.maxP1Chain) {
          this.maxP1Chain = this.chainCount;
        }
        this._pushEvent(
          EVT_CLAIM,
          BOARD_X + (bc + 0.5) * CELL,
          BOARD_Y + (br + 0.5) * CELL,
          who === P1 ? this.chainCount : -this.chainCount
        );
      }
    }

    // Check match completion
    if (this.p1Boxes + this.p2Boxes >= BOX_COUNT) {
      this.status = STATUS_OVER;
      this.aiTimer = 0;
      if (this.p1Boxes > this.p2Boxes) this.winner = P1;
      else if (this.p2Boxes > this.p1Boxes) this.winner = P2;
      else this.winner = 0;

      if (!this.isTwoPlayer) {
        const winBonus = this.winner === P1 ? 600 : this.winner === 0 ? 250 : 0;
        const marginBonus = Math.max(0, this.p1Boxes - this.p2Boxes) * 120;
        const chainBonus = this.maxP1Chain * 60;
        this.score = Math.round((this.p1Boxes * 150 + winBonus + marginBonus + chainBonus) * this.modeConfig.scoreMult);
        if (this.score > this.bestScore) {
          this.bestScore = this.score;
        }
      } else {
        this.score = 0;
      }

      this._pushEvent(EVT_OVER, BOARD_X + BOARD_W * 0.5, BOARD_Y + BOARD_H * 0.5, this.winner);
      return true;
    }

    if (claimed > 0) {
      // Extra turn on capture!
      if (!this.isTwoPlayer && this.turn === P2) {
        this.aiTimer = this.modeConfig.aiDelaySec * 0.72;
      }
    } else {
      this.chainCount = 0;
      this.turn = who === P1 ? P2 : P1;
      if (!this.isTwoPlayer && this.turn === P2) {
        this.aiTimer = this.modeConfig.aiDelaySec;
      }
    }

    return true;
  }

  step(dt) {
    if (this.status !== STATUS_PLAYING) return false;
    if (this.isTwoPlayer || this.turn !== P2) return false;
    this.aiTimer -= dt;
    if (this.aiTimer <= 0) {
      return this.executeAiTurn();
    }
    return false;
  }

  executeAiTurn() {
    if (this.status !== STATUS_PLAYING || this.isTwoPlayer || this.turn !== P2) return false;
    const edgeIdx = this.chooseAiEdge();
    if (edgeIdx < 0) return false;
    return this._applyEdge(edgeIdx, P2);
  }

  /**
   * Measures how many boxes the opponent can immediately cascade-capture if `edgeIdx` is played.
   * Bounded O(16) zero-GC BFS using preallocated _simSides / _bfsQueue / _bfsVisited.
   */
  _measureOpenedChain(edgeIdx) {
    const sim = this._simSides;
    for (let i = 0; i < BOX_COUNT; i++) sim[i] = this.boxSides[i];
    const vis = this._bfsVisited;
    vis.fill(0);
    const q = this._bfsQueue;
    let head = 0;
    let tail = 0;

    const a = EDGE_BOX_A[edgeIdx];
    const b = EDGE_BOX_B[edgeIdx];
    if (a >= 0) {
      sim[a]++;
      if (sim[a] === 3) {
        vis[a] = 1;
        q[tail++] = a;
      }
    }
    if (b >= 0) {
      sim[b]++;
      if (sim[b] === 3) {
        vis[b] = 1;
        q[tail++] = b;
      }
    }

    let count = 0;
    while (head < tail) {
      const cur = q[head++];
      count++;
      const off = cur * 4;
      for (let k = 0; k < 4; k++) {
        const e = BOX_EDGES[off + k];
        if (e === edgeIdx || this.edges[e] !== 0) continue;
        const nA = EDGE_BOX_A[e];
        const nB = EDGE_BOX_B[e];
        const nb = nA === cur ? nB : nA;
        if (nb >= 0 && !vis[nb] && this.boxes[nb] === 0) {
          sim[nb]++;
          if (sim[nb] >= 3) {
            vis[nb] = 1;
            q[tail++] = nb;
          }
        }
      }
    }
    return count;
  }

  chooseAiEdge() {
    if (this.status !== STATUS_PLAYING || this.isTwoPlayer || this.turn !== P2) return -1;
    const cand = this._candidates;

    // 1. Capture any 3-sided box (challenge prefers double-capture edges first)
    let count = 0;
    let doubleCount = 0;
    for (let e = 0; e < EDGE_COUNT; e++) {
      if (this.edges[e] !== 0) continue;
      const a = EDGE_BOX_A[e];
      const b = EDGE_BOX_B[e];
      const hitA = a >= 0 && this.boxSides[a] === 3 ? 1 : 0;
      const hitB = b >= 0 && this.boxSides[b] === 3 ? 1 : 0;
      const hits = hitA + hitB;
      if (hits === 2 && this.mode === "challenge") {
        cand[doubleCount++] = e;
      } else if (hits >= 1 && doubleCount === 0) {
        cand[count++] = e;
      }
    }
    if (doubleCount > 0) return cand[Math.floor(this._rng() * doubleCount)];
    if (count > 0) return cand[Math.floor(this._rng() * count)];

    // 2. Safe edges (neither adjacent box currently has 2 sides)
    count = 0;
    for (let e = 0; e < EDGE_COUNT; e++) {
      if (this.edges[e] !== 0) continue;
      const a = EDGE_BOX_A[e];
      const b = EDGE_BOX_B[e];
      const safeA = a < 0 || this.boxSides[a] < 2;
      const safeB = b < 0 || this.boxSides[b] < 2;
      if (safeA && safeB) cand[count++] = e;
    }

    if (count > 0) {
      if (this.mode === "easy" && this._rng() < 0.3) {
        // Easy occasionally makes an imprecise move
        let anyCount = 0;
        for (let e = 0; e < EDGE_COUNT; e++) {
          if (this.edges[e] === 0) cand[anyCount++] = e;
        }
        return anyCount > 0 ? cand[Math.floor(this._rng() * anyCount)] : -1;
      }
      return cand[Math.floor(this._rng() * count)];
    }

    // 3. Sacrifice phase: all remaining edges open a chain
    if (this.mode === "easy") {
      count = 0;
      for (let e = 0; e < EDGE_COUNT; e++) {
        if (this.edges[e] === 0) cand[count++] = e;
      }
      return count > 0 ? cand[Math.floor(this._rng() * count)] : -1;
    }

    // Standard & Challenge: pick edge that minimizes opponent's opened chain length
    let bestChain = 999;
    count = 0;
    for (let e = 0; e < EDGE_COUNT; e++) {
      if (this.edges[e] !== 0) continue;
      const chainLen = this._measureOpenedChain(e);
      if (chainLen < bestChain) {
        bestChain = chainLen;
        cand[0] = e;
        count = 1;
      } else if (chainLen === bestChain) {
        cand[count++] = e;
      }
    }
    return count > 0 ? cand[Math.floor(this._rng() * count)] : -1;
  }

  /**
   * Maps logical (wx, wy) pointer position to nearest unclaimed edge within generous >= 44px touch band.
   */
  hitTestEdge(wx, wy, tolerance = 24) {
    if (
      wx < BOARD_X - tolerance ||
      wx > BOARD_X + BOARD_W + tolerance ||
      wy < BOARD_Y - tolerance ||
      wy > BOARD_Y + BOARD_H + tolerance
    ) {
      return -1;
    }

    let bestEdge = -1;
    let bestDist = tolerance;

    // Horizontal edges
    for (let r = 0; r < DOTS; r++) {
      const ey = BOARD_Y + r * CELL;
      const dy = Math.abs(wy - ey);
      if (dy > bestDist) continue;
      for (let c = 0; c < GRID; c++) {
        const e = r * GRID + c;
        if (this.edges[e] !== 0) continue;
        const x1 = BOARD_X + c * CELL;
        const x2 = x1 + CELL;
        if (wx >= x1 + 6 && wx <= x2 - 6) {
          if (dy < bestDist) {
            bestDist = dy;
            bestEdge = e;
          }
        }
      }
    }

    // Vertical edges
    for (let r = 0; r < GRID; r++) {
      const y1 = BOARD_Y + r * CELL;
      const y2 = y1 + CELL;
      if (wy < y1 + 6 || wy > y2 - 6) continue;
      for (let c = 0; c < DOTS; c++) {
        const e = H_EDGE_COUNT + r * DOTS + c;
        if (this.edges[e] !== 0) continue;
        const ex = BOARD_X + c * CELL;
        const dx = Math.abs(wx - ex);
        if (dx < bestDist) {
          bestDist = dx;
          bestEdge = e;
        }
      }
    }

    return bestEdge;
  }

  getRank() {
    if (this.winner === P1 && (this.p1Boxes >= 12 || this.p1Boxes - this.p2Boxes >= 6)) return "S";
    if (this.winner === P1) return "A";
    if (this.winner === 0 || this.p1Boxes >= 6) return "B";
    return "C";
  }
}
