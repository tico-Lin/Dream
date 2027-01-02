/**
 * Dream 2.0 — PRISM PEAKS Engine (Zero-Pressure Compact Twin-Peak ±1 Solitaire)
 * Zero external dependencies, zero-GC hot loop, deterministic reverse-constructed 100% solvable deals,
 * particle-isolated xorshift32 PRNG (safe for seed === 0 & dailySeed replay),
 * 360x640 portrait geometry (all cards 50x66px >= 44px WCAG 2.2 AAA, y >= 196 > 166 safe zone),
 * ±1 rank matching with A <-> K wrap, pentatonic streak escalation, and 3 objective tiers (輕鬆 / 標準 / 挑戰).
 */

export const WORLD_W = 360;
export const WORLD_H = 640;

export const CARD_W = 50;
export const CARD_H = 66;
export const COL_PITCH = 54;
export const BOARD_LEFT = 20; // 20 + 5*54 + 50 = 340 (20px margins)

export const STOCK_RECT = Object.freeze({ x: 46, y: 458, w: 96, h: 74 });
export const BASE_RECT = Object.freeze({ x: 196, y: 452, w: 72, h: 86 });

export const MODE_RELAXED = 0; // 輕鬆: 17 cards, all face-up, 18 stock
export const MODE_STANDARD = 1; // 標準: 18 cards, bottom face-up, 18 stock
export const MODE_CHALLENGE = 2; // 挑戰: 23 cards, 5 rows, bottom face-up, 16 stock

export const MODE_LABELS = Object.freeze(["輕鬆", "標準", "挑戰"]);

// Bottom WCAG 2.2 AAA buttons (78x46px >= 44x44px, y=566..612)
export const MODE_BTNS = Object.freeze([
  { mode: MODE_RELAXED, label: "輕鬆", x: 18, y: 566, w: 78, h: 46 },
  { mode: MODE_STANDARD, label: "標準", x: 100, y: 566, w: 78, h: 46 },
  { mode: MODE_CHALLENGE, label: "挑戰", x: 182, y: 566, w: 78, h: 46 },
]);
export const RESET_BTN = Object.freeze({ label: "↺ 新局", x: 264, y: 566, w: 78, h: 46 });

export const STATE_PLAYING = 0;
export const STATE_WIN = 1;
export const STATE_LOSE = 2;

// Event bitmask (zero-GC)
export const EVT_NONE = 0;
export const EVT_CARD_CLEAR = 1 << 0;
export const EVT_PEAK_CLEAR = 1 << 1;
export const EVT_STOCK_DRAW = 1 << 2;
export const EVT_WIN = 1 << 3;
export const EVT_LOSE = 1 << 4;
export const EVT_INVALID = 1 << 5;
export const EVT_MODE_CHANGE = 1 << 6;
export const EVT_NEW_GAME = 1 << 7;

export const MAX_CARDS = 24;
export const MAX_STOCK = 24;
export const MAX_FLY = 6;
export const MAX_PARTICLES = 40;

export const RANK_LABELS = Object.freeze([
  "",
  "A",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "J",
  "Q",
  "K",
]);

// Compact Twin-Peak layouts (max 6 columns wide -> every card 50x66px >= 44px)
const LAYOUT_RELAXED = Object.freeze([
  // Row 0 (2 peaks)
  { row: 0, slot: 1.0, y: 204 },
  { row: 0, slot: 4.0, y: 204 },
  // Row 1 (4)
  { row: 1, slot: 0.5, y: 252 },
  { row: 1, slot: 1.5, y: 252 },
  { row: 1, slot: 3.5, y: 252 },
  { row: 1, slot: 4.5, y: 252 },
  // Row 2 (6)
  { row: 2, slot: 0.0, y: 300 },
  { row: 2, slot: 1.0, y: 300 },
  { row: 2, slot: 2.0, y: 300 },
  { row: 2, slot: 3.0, y: 300 },
  { row: 2, slot: 4.0, y: 300 },
  { row: 2, slot: 5.0, y: 300 },
  // Row 3 (5 base)
  { row: 3, slot: 0.5, y: 348 },
  { row: 3, slot: 1.5, y: 348 },
  { row: 3, slot: 2.5, y: 348 },
  { row: 3, slot: 3.5, y: 348 },
  { row: 3, slot: 4.5, y: 348 },
]);

const LAYOUT_STANDARD = Object.freeze([
  // Row 0 (2 peaks)
  { row: 0, slot: 1.0, y: 204 },
  { row: 0, slot: 4.0, y: 204 },
  // Row 1 (4)
  { row: 1, slot: 0.5, y: 252 },
  { row: 1, slot: 1.5, y: 252 },
  { row: 1, slot: 3.5, y: 252 },
  { row: 1, slot: 4.5, y: 252 },
  // Row 2 (6)
  { row: 2, slot: 0.0, y: 300 },
  { row: 2, slot: 1.0, y: 300 },
  { row: 2, slot: 2.0, y: 300 },
  { row: 2, slot: 3.0, y: 300 },
  { row: 2, slot: 4.0, y: 300 },
  { row: 2, slot: 5.0, y: 300 },
  // Row 3 (6 base)
  { row: 3, slot: 0.0, y: 348 },
  { row: 3, slot: 1.0, y: 348 },
  { row: 3, slot: 2.0, y: 348 },
  { row: 3, slot: 3.0, y: 348 },
  { row: 3, slot: 4.0, y: 348 },
  { row: 3, slot: 5.0, y: 348 },
]);

const LAYOUT_CHALLENGE = Object.freeze([
  // Row 0 (2 peaks)
  { row: 0, slot: 1.0, y: 196 },
  { row: 0, slot: 4.0, y: 196 },
  // Row 1 (4)
  { row: 1, slot: 0.5, y: 238 },
  { row: 1, slot: 1.5, y: 238 },
  { row: 1, slot: 3.5, y: 238 },
  { row: 1, slot: 4.5, y: 238 },
  // Row 2 (6)
  { row: 2, slot: 0.0, y: 280 },
  { row: 2, slot: 1.0, y: 280 },
  { row: 2, slot: 2.0, y: 280 },
  { row: 2, slot: 3.0, y: 280 },
  { row: 2, slot: 4.0, y: 280 },
  { row: 2, slot: 5.0, y: 280 },
  // Row 3 (5)
  { row: 3, slot: 0.5, y: 322 },
  { row: 3, slot: 1.5, y: 322 },
  { row: 3, slot: 2.5, y: 322 },
  { row: 3, slot: 3.5, y: 322 },
  { row: 3, slot: 4.5, y: 322 },
  // Row 4 (6 base)
  { row: 4, slot: 0.0, y: 364 },
  { row: 4, slot: 1.0, y: 364 },
  { row: 4, slot: 2.0, y: 364 },
  { row: 4, slot: 3.0, y: 364 },
  { row: 4, slot: 4.0, y: 364 },
  { row: 4, slot: 5.0, y: 364 },
]);

const MODE_CONFIGS = Object.freeze([
  { layout: LAYOUT_RELAXED, stockSize: 18, allFaceUp: true, breakProb: 0.14, maxBreaks: 4 },
  { layout: LAYOUT_STANDARD, stockSize: 18, allFaceUp: false, breakProb: 0.2, maxBreaks: 5 },
  { layout: LAYOUT_CHALLENGE, stockSize: 16, allFaceUp: false, breakProb: 0.26, maxBreaks: 6 },
]);

export function isRankAdjacent(a, b) {
  const diff = Math.abs(a - b);
  return diff === 1 || diff === 12;
}

function wrapRank(r) {
  if (r < 1) return 13;
  if (r > 13) return 1;
  return r;
}

function normalizeSeed(seed) {
  if (typeof seed === "number" && Number.isFinite(seed)) {
    return (Math.trunc(seed) >>> 0) || 0x9e3779b9;
  }
  return ((Date.now() ^ 0x9e3779b9) >>> 0) || 1;
}

export class PrismPeaksEngine {
  constructor(initialMode = MODE_STANDARD, initialSeed = null) {
    this.mode = MODE_STANDARD;
    this.state = STATE_PLAYING;
    this.rngState = normalizeSeed(initialSeed);

    // Tableau state (zero-GC TypedArrays)
    this.cardCount = 0;
    this.remainingCards = 0;
    this.cardRank = new Uint8Array(MAX_CARDS);
    this.cardTier = new Uint8Array(MAX_CARDS);
    this.cardX = new Float32Array(MAX_CARDS);
    this.cardY = new Float32Array(MAX_CARDS);
    this.cardRow = new Uint8Array(MAX_CARDS);
    this.cardAlive = new Uint8Array(MAX_CARDS);
    this.cardFaceUp = new Uint8Array(MAX_CARDS);
    this.cardFlipT = new Float32Array(MAX_CARDS);

    // Each card can be covered by up to 2 child cards in the row below
    this.blockA = new Int8Array(MAX_CARDS);
    this.blockB = new Int8Array(MAX_CARDS);

    // Stock deck (index 0 .. stockRemaining-1; draw pops from stockRemaining-1)
    this.stockRank = new Uint8Array(MAX_STOCK);
    this.stockTier = new Uint8Array(MAX_STOCK);
    this.stockTotal = 0;
    this.stockRemaining = 0;

    // Active base card
    this.baseRank = 7;
    this.baseTier = 0;
    this.basePulse = 0;

    // Reverse-construction scratch buffers (zero-GC)
    this._simAlive = new Uint8Array(MAX_CARDS);
    this._avail = new Uint8Array(MAX_CARDS);
    this._peelOrder = new Uint8Array(MAX_CARDS);
    this._breakRanks = new Uint8Array(MAX_STOCK);

    // Scoring & progression
    this.score = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.clears = 0;
    this.peaksCleared = 0;
    this.lastBonus = 0;
    this.selectedIdx = -1;
    this.pulseClock = 0;
    this.events = EVT_NONE;

    // Flying card animation pool (zero-GC)
    this.flyActive = new Uint8Array(MAX_FLY);
    this.flyRank = new Uint8Array(MAX_FLY);
    this.flyTier = new Uint8Array(MAX_FLY);
    this.flyStartX = new Float32Array(MAX_FLY);
    this.flyStartY = new Float32Array(MAX_FLY);
    this.flyEndX = new Float32Array(MAX_FLY);
    this.flyEndY = new Float32Array(MAX_FLY);
    this.flyT = new Float32Array(MAX_FLY);
    this.flyDur = new Float32Array(MAX_FLY);

    // Particle pool (zero-GC)
    this.pActive = new Uint8Array(MAX_PARTICLES);
    this.pX = new Float32Array(MAX_PARTICLES);
    this.pY = new Float32Array(MAX_PARTICLES);
    this.pVx = new Float32Array(MAX_PARTICLES);
    this.pVy = new Float32Array(MAX_PARTICLES);
    this.pLife = new Float32Array(MAX_PARTICLES);
    this.pMaxLife = new Float32Array(MAX_PARTICLES);
    this.pColorIdx = new Uint8Array(MAX_PARTICLES);

    this.setMode(initialMode, false);
  }

  setSeed(seed) {
    this.rngState = normalizeSeed(seed);
  }

  _nextRand() {
    let x = this.rngState | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return this.rngState / 4294967296;
  }

  _randInt(maxExclusive) {
    return Math.floor(this._nextRand() * maxExclusive);
  }

  setMode(mode, emit = true, seed = null) {
    const m = mode === MODE_RELAXED || mode === MODE_CHALLENGE ? mode : MODE_STANDARD;
    this.mode = m;
    this.score = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.clears = 0;
    if (seed !== null && seed !== undefined) {
      this.setSeed(seed);
    }
    this.dealNewBoard(false);
    if (emit) this.events |= EVT_MODE_CHANGE;
  }

  dealNewBoard(emit = true, keepScore = false, seed = null) {
    if (seed !== null && seed !== undefined) {
      this.setSeed(seed);
    }
    const cfg = MODE_CONFIGS[this.mode];
    const layout = cfg.layout;
    const n = layout.length;
    this.cardCount = n;
    this.remainingCards = n;
    this.state = STATE_PLAYING;
    this.streak = 0;
    this.peaksCleared = 0;
    this.lastBonus = 0;
    this.basePulse = 0;
    if (!keepScore) {
      this.score = 0;
      this.bestStreak = 0;
      this.clears = 0;
    }

    this.flyActive.fill(0);
    this.pActive.fill(0);

    // 1. Place geometry & compute exact parent-child blocking relationships
    for (let i = 0; i < n; i++) {
      const def = layout[i];
      this.cardRow[i] = def.row;
      this.cardX[i] = BOARD_LEFT + def.slot * COL_PITCH;
      this.cardY[i] = def.y;
      this.cardAlive[i] = 1;
      this.cardFaceUp[i] = 0;
      this.cardFlipT[i] = 1;
      this.blockA[i] = -1;
      this.blockB[i] = -1;
    }

    for (let i = 0; i < n; i++) {
      const r = layout[i].row;
      const s = layout[i].slot;
      let count = 0;
      for (let j = 0; j < n; j++) {
        if (layout[j].row === r + 1) {
          const dist = Math.abs(layout[j].slot - s);
          if (dist <= 0.55) {
            if (count === 0) this.blockA[i] = j;
            else if (count === 1) this.blockB[i] = j;
            count++;
          }
        }
      }
    }

    // 2. Forward topological peel simulation to guarantee a 100% legal removal order
    for (let i = 0; i < n; i++) this._simAlive[i] = 1;
    for (let step = 0; step < n; step++) {
      let availCount = 0;
      for (let i = 0; i < n; i++) {
        if (!this._simAlive[i]) continue;
        const a = this.blockA[i];
        const b = this.blockB[i];
        const blocked = (a >= 0 && this._simAlive[a]) || (b >= 0 && this._simAlive[b]);
        if (!blocked) {
          this._avail[availCount++] = i;
        }
      }
      const pick = this._avail[this._randInt(availCount)];
      this._peelOrder[step] = pick;
      this._simAlive[pick] = 0;
    }

    // 3. Reverse-construct 100% solvable ±1 rank sequence along peelOrder
    let curRank = 1 + this._randInt(13);
    this.baseRank = curRank;
    this.baseTier = this._randInt(4);

    let breakCount = 0;
    let sinceBreak = 0;
    for (let step = 0; step < n; step++) {
      const cardIdx = this._peelOrder[step];
      // Insert controlled stock breaks to create rich draw decisions while guaranteeing solvability
      if (
        step > 1 &&
        sinceBreak >= 3 &&
        breakCount < cfg.maxBreaks &&
        this._nextRand() < cfg.breakProb
      ) {
        curRank = 1 + this._randInt(13);
        this._breakRanks[breakCount++] = curRank;
        sinceBreak = 0;
      }
      const dir = this._nextRand() < 0.5 ? 1 : -1;
      curRank = wrapRank(curRank + dir);
      this.cardRank[cardIdx] = curRank;
      this.cardTier[cardIdx] = this._randInt(4);
      sinceBreak++;
    }

    // 4. Populate stock deck so the required break ranks sit ready to be drawn in order
    // stock is popped from index (stockRemaining - 1) down to 0
    this.stockTotal = cfg.stockSize;
    this.stockRemaining = cfg.stockSize;
    for (let i = 0; i < cfg.stockSize; i++) {
      this.stockRank[i] = 1 + this._randInt(13);
      this.stockTier[i] = this._randInt(4);
    }
    // Place required break ranks near the top of the stock deck so the guaranteed solution path works cleanly
    for (let b = 0; b < breakCount; b++) {
      const slot = cfg.stockSize - 1 - b;
      if (slot >= 0) {
        this.stockRank[slot] = this._breakRanks[b];
        this.stockTier[slot] = this._randInt(4);
      }
    }

    // 5. Reveal initial face-up cards
    for (let i = 0; i < n; i++) {
      if (cfg.allFaceUp || !this.isCardBlocked(i)) {
        this.cardFaceUp[i] = 1;
      }
    }

    this._syncSelection();
    if (emit) this.events |= EVT_NEW_GAME;
  }

  isCardBlocked(idx) {
    if (idx < 0 || idx >= this.cardCount || !this.cardAlive[idx]) return true;
    const a = this.blockA[idx];
    const b = this.blockB[idx];
    return (a >= 0 && this.cardAlive[a] === 1) || (b >= 0 && this.cardAlive[b] === 1);
  }

  isCardPlayable(idx) {
    if (this.state !== STATE_PLAYING) return false;
    if (idx < 0 || idx >= this.cardCount || !this.cardAlive[idx]) return false;
    if (this.isCardBlocked(idx)) return false;
    return isRankAdjacent(this.cardRank[idx], this.baseRank);
  }

  hasAnyPlayableCard() {
    if (this.state !== STATE_PLAYING) return false;
    for (let i = 0; i < this.cardCount; i++) {
      if (this.isCardPlayable(i)) return true;
    }
    return false;
  }

  _syncSelection() {
    // Prefer first playable card; fallback to first exposed card
    for (let i = 0; i < this.cardCount; i++) {
      if (this.isCardPlayable(i)) {
        this.selectedIdx = i;
        return;
      }
    }
    for (let i = 0; i < this.cardCount; i++) {
      if (this.cardAlive[i] && !this.isCardBlocked(i)) {
        this.selectedIdx = i;
        return;
      }
    }
    this.selectedIdx = -1;
  }

  cycleSelection(dir) {
    if (this.state !== STATE_PLAYING) return;
    let count = 0;
    for (let i = 0; i < this.cardCount; i++) {
      if (this.cardAlive[i] && !this.isCardBlocked(i)) {
        this._avail[count++] = i;
      }
    }
    if (count === 0) {
      this.selectedIdx = -1;
      return;
    }
    let pos = 0;
    for (let k = 0; k < count; k++) {
      if (this._avail[k] === this.selectedIdx) {
        pos = k;
        break;
      }
    }
    pos = (pos + (dir >= 0 ? 1 : -1) + count) % count;
    this.selectedIdx = this._avail[pos];
  }

  hitTestCard(wx, wy) {
    // Check from bottom row (top z-order) to top row
    for (let i = this.cardCount - 1; i >= 0; i--) {
      if (!this.cardAlive[i]) continue;
      const x = this.cardX[i];
      const y = this.cardY[i];
      if (wx >= x && wx <= x + CARD_W && wy >= y && wy <= y + CARD_H) {
        return i;
      }
    }
    return -1;
  }

  playCard(idx) {
    if (this.state !== STATE_PLAYING) return false;
    if (!this.isCardPlayable(idx)) {
      this.events |= EVT_INVALID;
      return false;
    }

    const rank = this.cardRank[idx];
    const tier = this.cardTier[idx];
    const sx = this.cardX[idx] + CARD_W * 0.5;
    const sy = this.cardY[idx] + CARD_H * 0.5;

    this.cardAlive[idx] = 0;
    this.remainingCards--;
    this.baseRank = rank;
    this.baseTier = tier;
    this.basePulse = 1;

    this.streak++;
    if (this.streak > this.bestStreak) this.bestStreak = this.streak;

    const gained = 100 * this.streak;
    this.score += gained;
    this.lastBonus = gained;
    this.events |= EVT_CARD_CLEAR;

    this._spawnFly(rank, tier, sx, sy, BASE_RECT.x + BASE_RECT.w * 0.5, BASE_RECT.y + BASE_RECT.h * 0.5);
    this._spawnBurst(sx, sy, 10, tier % 3);

    // Peak clear bonus (row 0)
    if (this.cardRow[idx] === 0) {
      this.peaksCleared++;
      this.score += 500;
      this.lastBonus += 500;
      this.events |= EVT_PEAK_CLEAR;
      this._spawnBurst(sx, sy, 18, 2);
    }

    // Flip any newly uncovered cards
    for (let i = 0; i < this.cardCount; i++) {
      if (this.cardAlive[i] && !this.cardFaceUp[i] && !this.isCardBlocked(i)) {
        this.cardFaceUp[i] = 1;
        this.cardFlipT[i] = 0;
      }
    }

    // Check board clear
    if (this.remainingCards <= 0) {
      const stockBonus = this.stockRemaining * 150;
      this.score += stockBonus;
      this.lastBonus = stockBonus;
      this.clears++;
      this.state = STATE_WIN;
      this.events |= EVT_WIN;
      this._spawnBurst(WORLD_W * 0.5, 310, 26, 2);
      return true;
    }

    this._checkLoseCondition();
    this._syncSelection();
    return true;
  }

  drawFromStock() {
    if (this.state !== STATE_PLAYING) return false;
    if (this.stockRemaining <= 0) {
      this.events |= EVT_INVALID;
      return false;
    }

    this.stockRemaining--;
    const rank = this.stockRank[this.stockRemaining];
    const tier = this.stockTier[this.stockRemaining];
    this.baseRank = rank;
    this.baseTier = tier;
    this.basePulse = 0.85;
    this.streak = 0;
    this.events |= EVT_STOCK_DRAW;

    this._spawnFly(
      rank,
      tier,
      STOCK_RECT.x + STOCK_RECT.w * 0.5,
      STOCK_RECT.y + STOCK_RECT.h * 0.5,
      BASE_RECT.x + BASE_RECT.w * 0.5,
      BASE_RECT.y + BASE_RECT.h * 0.5
    );

    this._checkLoseCondition();
    this._syncSelection();
    return true;
  }

  _checkLoseCondition() {
    if (this.remainingCards > 0 && this.stockRemaining === 0 && !this.hasAnyPlayableCard()) {
      this.state = STATE_LOSE;
      this.events |= EVT_LOSE;
    }
  }

  _spawnFly(rank, tier, sx, sy, ex, ey) {
    let slot = 0;
    for (let i = 0; i < MAX_FLY; i++) {
      if (!this.flyActive[i]) {
        slot = i;
        break;
      }
    }
    this.flyActive[slot] = 1;
    this.flyRank[slot] = rank;
    this.flyTier[slot] = tier;
    this.flyStartX[slot] = sx;
    this.flyStartY[slot] = sy;
    this.flyEndX[slot] = ex;
    this.flyEndY[slot] = ey;
    this.flyT[slot] = 0;
    this.flyDur[slot] = 0.17;
  }

  _spawnBurst(cx, cy, count, colorIdx) {
    // Visual particles use independent Math.random() so gameplay PRNG remains strictly deterministic
    let spawned = 0;
    for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
      if (!this.pActive[i]) {
        const ang = (Math.PI * 2 * spawned) / count + Math.random() * 0.4;
        const spd = 65 + Math.random() * 145;
        this.pActive[i] = 1;
        this.pX[i] = cx;
        this.pY[i] = cy;
        this.pVx[i] = Math.cos(ang) * spd;
        this.pVy[i] = Math.sin(ang) * spd - 30;
        this.pMaxLife[i] = 0.34 + Math.random() * 0.24;
        this.pLife[i] = this.pMaxLife[i];
        this.pColorIdx[i] = colorIdx % 3;
        spawned++;
      }
    }
  }

  step(dt) {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    this.pulseClock += safeDt;
    if (this.basePulse > 0) {
      this.basePulse = Math.max(0, this.basePulse - safeDt * 4.5);
    }

    for (let i = 0; i < this.cardCount; i++) {
      if (this.cardFlipT[i] < 1) {
        this.cardFlipT[i] = Math.min(1, this.cardFlipT[i] + safeDt * 6.5);
      }
    }

    for (let i = 0; i < MAX_FLY; i++) {
      if (!this.flyActive[i]) continue;
      this.flyT[i] += safeDt / this.flyDur[i];
      if (this.flyT[i] >= 1) {
        this.flyActive[i] = 0;
      }
    }

    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (!this.pActive[i]) continue;
      this.pLife[i] -= safeDt;
      if (this.pLife[i] <= 0) {
        this.pActive[i] = 0;
        continue;
      }
      this.pX[i] += this.pVx[i] * safeDt;
      this.pY[i] += this.pVy[i] * safeDt;
      this.pVy[i] += 260 * safeDt;
    }
  }

  consumeEvents() {
    const e = this.events;
    this.events = EVT_NONE;
    return e;
  }
}
