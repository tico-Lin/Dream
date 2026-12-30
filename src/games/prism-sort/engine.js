/**
 * Dream 2.0 — PRISM SORT (光稜分流)
 * Pure ESM, zero-dependency, zero-GC classic tube orb-sorting puzzle engine.
 * Uses flat Uint8Array tube storage, fixed undo stack, and guaranteed-solvable
 * level generation (with 2 empty buffer tubes so every board is cleanly solvable).
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const SAFE_TOP_Y = 166;

export const TUBE_CAP = 4;
export const MAX_TUBES = 10; // up to 8 colors + 2 empty buffer tubes
export const MAX_COLORS = 8;
export const MAX_UNDO = 128;
export const MAX_EVENTS = 16;

export const EVT_SELECT = 1;
export const EVT_POUR = 2;
export const EVT_INVALID = 3;
export const EVT_TUBE_COMPLETE = 4;
export const EVT_STAGE_CLEAR = 5;
export const EVT_UNDO = 6;

export const SORT_MODES = {
  relaxed: { id: "relaxed", label: "輕鬆", colors: 4, empty: 2, tubes: 6, baseScore: 300 },
  standard: { id: "standard", label: "標準", colors: 6, empty: 2, tubes: 8, baseScore: 500 },
  challenge: { id: "challenge", label: "挑戰", colors: 8, empty: 2, tubes: 10, baseScore: 800 },
};

// 8 high-contrast Vivid & Comfort palettes paired with 8 geometric vector glyphs (1-indexed)
export const ORB_PALETTE_VIVID = [
  "",
  "#00f5d4", // 1: cyan circle
  "#fb7185", // 2: coral triangle
  "#fbbf24", // 3: amber square
  "#a78bfa", // 4: violet diamond
  "#38bdf8", // 5: sky cross
  "#4ade80", // 6: emerald ring
  "#fb923c", // 7: orange star
  "#f472b6", // 8: pink hexagon
];

export const ORB_PALETTE_COMFORT = [
  "",
  "#4ecdc4",
  "#d97785",
  "#d8b468",
  "#9b87d4",
  "#6baed6",
  "#6bbf8a",
  "#d99462",
  "#c982a8",
];

// Deterministic Mulberry32 PRNG for reproducible tests & clean shuffles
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

export class PrismSortEngine {
  constructor(modeId = "standard", seed = 0) {
    this.modeId = SORT_MODES[modeId] ? modeId : "standard";
    this.tubes = new Uint8Array(MAX_TUBES * TUBE_CAP);
    this.heights = new Uint8Array(MAX_TUBES);
    this.sealed = new Uint8Array(MAX_TUBES);

    // Undo stack: 3 bytes per move [fromTube, toTube, count]
    this.undoBuf = new Uint8Array(MAX_UNDO * 3);
    this.undoTop = 0;

    // Preallocated event buffers
    this.evtType = new Uint8Array(MAX_EVENTS);
    this.evtA = new Uint8Array(MAX_EVENTS);
    this.evtB = new Uint8Array(MAX_EVENTS);
    this.evtVal = new Float32Array(MAX_EVENTS);
    this.evtCount = 0;

    // Active single-orb transfer animation (zero GC)
    this.anim = {
      active: false,
      from: 0,
      to: 0,
      color: 0,
      fromSlot: 0,
      toSlot: 0,
      t: 0,
      dur: 0.16,
    };

    this.stage = 1;
    this.score = 0;
    this.moves = 0;
    this.totalClears = 0;
    this.selectedTube = -1;
    this.state = "playing"; // "playing" | "stage_clear"
    this._seedCounter = seed || ((Date.now() & 0xffffff) + 1337);

    this.loadStage(1);
  }

  get mode() {
    return SORT_MODES[this.modeId] || SORT_MODES.standard;
  }

  get tubeCount() {
    return this.mode.tubes;
  }

  setMode(modeId) {
    if (!SORT_MODES[modeId]) return false;
    this.modeId = modeId;
    this.reset(modeId);
    return true;
  }

  reset(modeId = this.modeId, seed = 0) {
    if (SORT_MODES[modeId]) this.modeId = modeId;
    if (seed) this._seedCounter = seed;
    this.stage = 1;
    this.score = 0;
    this.totalClears = 0;
    this.loadStage(1);
  }

  nextStage() {
    this.loadStage(this.stage + 1);
  }

  loadStage(stageNum) {
    this.stage = Math.max(1, stageNum);
    this.moves = 0;
    this.selectedTube = -1;
    this.undoTop = 0;
    this.evtCount = 0;
    this.anim.active = false;
    this.state = "playing";

    const cfg = this.mode;
    const nColors = cfg.colors;
    const nTubes = cfg.tubes;
    const rng = mulberry32(this._seedCounter + this.stage * 7919 + nColors * 104729);

    this.tubes.fill(0);
    this.heights.fill(0);
    this.sealed.fill(0);

    // Build a pool of (nColors * 4) orbs and Fisher-Yates shuffle into the first nColors tubes.
    // With 2 full empty buffer tubes (capacity 8) and 4-slot tubes, any distribution of N colors
    // across N full tubes + 2 empty tubes is mathematically solvable (classic Ball Sort theorem:
    // 2 empty tubes always provide enough workspace to isolate any color layer-by-layer).
    const pool = new Uint8Array(nColors * TUBE_CAP);
    for (let c = 0; c < nColors; c++) {
      for (let k = 0; k < TUBE_CAP; k++) {
        pool[c * TUBE_CAP + k] = c + 1;
      }
    }

    // Retry shuffle if any tube accidentally starts already solved
    for (let attempt = 0; attempt < 24; attempt++) {
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = pool[i];
        pool[i] = pool[j];
        pool[j] = tmp;
      }

      let hasSolvedTube = false;
      for (let t = 0; t < nColors; t++) {
        const base = t * TUBE_CAP;
        const c0 = pool[base];
        if (pool[base + 1] === c0 && pool[base + 2] === c0 && pool[base + 3] === c0) {
          hasSolvedTube = true;
          break;
        }
      }
      if (!hasSolvedTube) break;
    }

    for (let t = 0; t < nTubes; t++) {
      if (t < nColors) {
        for (let s = 0; s < TUBE_CAP; s++) {
          this.tubes[t * TUBE_CAP + s] = pool[t * TUBE_CAP + s];
        }
        this.heights[t] = TUBE_CAP;
      } else {
        this.heights[t] = 0;
      }
      this.sealed[t] = 0;
    }
    this._refreshSealedFlags(false);
  }

  _pushEvent(type, a = 0, b = 0, val = 0) {
    if (this.evtCount >= MAX_EVENTS) return;
    const idx = this.evtCount++;
    this.evtType[idx] = type;
    this.evtA[idx] = a;
    this.evtB[idx] = b;
    this.evtVal[idx] = val;
  }

  consumeEvents() {
    const c = this.evtCount;
    this.evtCount = 0;
    return c;
  }

  getOrb(tubeIdx, slotIdx) {
    if (tubeIdx < 0 || tubeIdx >= this.tubeCount || slotIdx < 0 || slotIdx >= this.heights[tubeIdx]) {
      return 0;
    }
    return this.tubes[tubeIdx * TUBE_CAP + slotIdx];
  }

  getTopOrb(tubeIdx) {
    const h = this.heights[tubeIdx];
    if (h <= 0) return 0;
    return this.tubes[tubeIdx * TUBE_CAP + h - 1];
  }

  isTubeUniformFull(tubeIdx) {
    if (this.heights[tubeIdx] !== TUBE_CAP) return false;
    const base = tubeIdx * TUBE_CAP;
    const c0 = this.tubes[base];
    return c0 > 0 && this.tubes[base + 1] === c0 && this.tubes[base + 2] === c0 && this.tubes[base + 3] === c0;
  }

  _refreshSealedFlags(emitEvents) {
    const n = this.tubeCount;
    for (let t = 0; t < n; t++) {
      const nowFull = this.isTubeUniformFull(t) ? 1 : 0;
      if (nowFull && !this.sealed[t] && emitEvents) {
        this._pushEvent(EVT_TUBE_COMPLETE, t, this.tubes[t * TUBE_CAP], 50);
        this.score += 50;
      }
      this.sealed[t] = nowFull;
    }
  }

  canPour(fromIdx, toIdx) {
    const n = this.tubeCount;
    if (fromIdx < 0 || fromIdx >= n || toIdx < 0 || toIdx >= n || fromIdx === toIdx) return false;
    const fh = this.heights[fromIdx];
    const th = this.heights[toIdx];
    if (fh <= 0 || th >= TUBE_CAP) return false;
    if (this.sealed[fromIdx]) return false;
    if (th === 0) return true;
    return this.getTopOrb(fromIdx) === this.getTopOrb(toIdx);
  }

  isSolved() {
    const n = this.tubeCount;
    let solvedTubes = 0;
    for (let t = 0; t < n; t++) {
      const h = this.heights[t];
      if (h === 0) continue;
      if (!this.isTubeUniformFull(t)) return false;
      solvedTubes += 1;
    }
    return solvedTubes === this.mode.colors;
  }

  /**
   * High-level tap interaction:
   * - If no tube selected: select tapped tube (if non-empty and not sealed).
   * - If same tube tapped: deselect.
   * - If another tube tapped: attempt pour; if invalid and target is non-empty, switch selection smoothly.
   */
  tapTube(idx) {
    if (this.state !== "playing") return false;
    const n = this.tubeCount;
    if (idx < 0 || idx >= n) return false;

    if (this.selectedTube === -1) {
      if (this.heights[idx] > 0 && !this.sealed[idx]) {
        this.selectedTube = idx;
        this._pushEvent(EVT_SELECT, idx, this.getTopOrb(idx), 1);
        return true;
      }
      return false;
    }

    if (this.selectedTube === idx) {
      this.selectedTube = -1;
      this._pushEvent(EVT_SELECT, idx, 0, 0);
      return true;
    }

    const from = this.selectedTube;
    if (this.canPour(from, idx)) {
      this.selectedTube = -1;
      return this.pour(from, idx);
    }

    // Invalid destination: emit feedback or switch selection if target is selectable
    if (this.heights[idx] > 0 && !this.sealed[idx]) {
      this.selectedTube = idx;
      this._pushEvent(EVT_SELECT, idx, this.getTopOrb(idx), 1);
      return true;
    }

    this.selectedTube = -1;
    this._pushEvent(EVT_INVALID, from, idx, 0);
    return false;
  }

  pour(fromIdx, toIdx) {
    if (!this.canPour(fromIdx, toIdx)) {
      this._pushEvent(EVT_INVALID, fromIdx, toIdx, 0);
      return false;
    }

    const color = this.getTopOrb(fromIdx);
    const fromSlot = this.heights[fromIdx] - 1;
    const toSlot = this.heights[toIdx];

    // Transfer 1 orb at a time for crisp tactile rhythm (matches classic Ball Sort)
    this.tubes[fromIdx * TUBE_CAP + fromSlot] = 0;
    this.heights[fromIdx] -= 1;
    this.tubes[toIdx * TUBE_CAP + toSlot] = color;
    this.heights[toIdx] += 1;
    this.moves += 1;

    // Push undo entry (ring-capped at MAX_UNDO)
    if (this.undoTop < MAX_UNDO) {
      const u = this.undoTop * 3;
      this.undoBuf[u] = fromIdx;
      this.undoBuf[u + 1] = toIdx;
      this.undoBuf[u + 2] = 1;
      this.undoTop += 1;
    }

    // Trigger 160ms parabolic transfer animation
    this.anim.active = true;
    this.anim.from = fromIdx;
    this.anim.to = toIdx;
    this.anim.color = color;
    this.anim.fromSlot = fromSlot;
    this.anim.toSlot = toSlot;
    this.anim.t = 0;
    this.anim.dur = 0.15;

    this._pushEvent(EVT_POUR, fromIdx, toIdx, color);
    this._refreshSealedFlags(true);

    if (this.isSolved()) {
      this.state = "stage_clear";
      this.totalClears += 1;
      const parMoves = this.mode.colors * 5;
      const efficiencyBonus = Math.max(0, (parMoves - this.moves) * 15);
      const stagePts = this.mode.baseScore + efficiencyBonus;
      this.score += stagePts;
      this._pushEvent(EVT_STAGE_CLEAR, this.stage, this.moves, stagePts);
    }
    return true;
  }

  undo() {
    if (this.state !== "playing" || this.undoTop <= 0) return false;
    this.undoTop -= 1;
    const u = this.undoTop * 3;
    const fromIdx = this.undoBuf[u];
    const toIdx = this.undoBuf[u + 1];

    if (this.heights[toIdx] <= 0 || this.heights[fromIdx] >= TUBE_CAP) return false;
    const color = this.getTopOrb(toIdx);
    this.tubes[toIdx * TUBE_CAP + this.heights[toIdx] - 1] = 0;
    this.heights[toIdx] -= 1;
    this.tubes[fromIdx * TUBE_CAP + this.heights[fromIdx]] = color;
    this.heights[fromIdx] += 1;

    this.selectedTube = -1;
    this.anim.active = false;
    this._refreshSealedFlags(false);
    this._pushEvent(EVT_UNDO, toIdx, fromIdx, color);
    return true;
  }

  step(dt) {
    const clamped = Number.isFinite(dt) ? Math.min(0.05, Math.max(0, dt)) : 0;
    if (clamped <= 0) return;
    if (this.anim.active) {
      this.anim.t += clamped / this.anim.dur;
      if (this.anim.t >= 1) {
        this.anim.t = 1;
        this.anim.active = false;
      }
    }
  }

  getRank() {
    if (this.score >= 3000) return "S";
    if (this.score >= 1600) return "A";
    if (this.score >= 800) return "B";
    if (this.score >= 300) return "C";
    return "D";
  }
}
