/**
 * NEON WHACK — Headless Zero-GC 3x3 Reflex Arcade Engine
 * Pure ESM, zero external dependencies, fixed 9-cell TypedArray state machine for 60/120Hz.
 * World coordinates: 360 x 640 portrait logical canvas, safe top y >= 166.
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const SAFE_TOP_Y = 166;
export const GRID_COLS = 3;
export const GRID_ROWS = 3;
export const CELL_COUNT = 9;
export const FEVER_COMBO = 8;
export const MAX_EVENTS = 32;

export const CELL_EMPTY = 0;
export const CELL_CORE = 1;
export const CELL_GOLD = 2;
export const CELL_HAZARD = 3;

export const EVT_SPAWN = 1;
export const EVT_HIT_CORE = 2;
export const EVT_HIT_GOLD = 3;
export const EVT_HIT_HAZARD = 4;
export const EVT_MISS_EMPTY = 5;
export const EVT_EXPIRE = 6;
export const EVT_FEVER_ON = 7;
export const EVT_FINISH = 8;

export const WHACK_MODES = {
  relaxed: {
    id: "relaxed",
    label: "輕鬆 慢拍",
    duration: 45,
    spawnInterval: 0.72,
    minInterval: 0.48,
    lifeCore: 1.55,
    lifeGold: 1.25,
    lifeHazard: 1.45,
    maxActive: 3,
    hazardChance: 0.14,
    goldChance: 0.18,
    scoreMult: 1.0,
  },
  standard: {
    id: "standard",
    label: "標準 連擊",
    duration: 45,
    spawnInterval: 0.56,
    minInterval: 0.34,
    lifeCore: 1.18,
    lifeGold: 0.94,
    lifeHazard: 1.15,
    maxActive: 4,
    hazardChance: 0.20,
    goldChance: 0.16,
    scoreMult: 1.25,
  },
  challenge: {
    id: "challenge",
    label: "挑戰 極速",
    duration: 45,
    spawnInterval: 0.42,
    minInterval: 0.24,
    lifeCore: 0.88,
    lifeGold: 0.72,
    lifeHazard: 0.92,
    maxActive: 5,
    hazardChance: 0.26,
    goldChance: 0.16,
    scoreMult: 1.6,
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

export class NeonWhackEngine {
  constructor(modeId = "standard", seed = 26701) {
    this.seed = seed >>> 0;
    this.rng = createRng(this.seed);

    // Pre-allocated Zero-GC 9-cell TypedArray state
    this.cellKind = new Uint8Array(CELL_COUNT);
    this.cellLife = new Float32Array(CELL_COUNT);
    this.cellMaxLife = new Float32Array(CELL_COUNT);
    this.cellPop = new Float32Array(CELL_COUNT);
    this.cellFlash = new Float32Array(CELL_COUNT);
    this.cellFlashKind = new Uint8Array(CELL_COUNT);

    // Zero-GC Event Buffer
    this.evtType = new Uint8Array(MAX_EVENTS);
    this.evtCell = new Int8Array(MAX_EVENTS);
    this.evtVal = new Int16Array(MAX_EVENTS);
    this.evtCount = 0;

    this.modeId = "standard";
    this.cfg = WHACK_MODES.standard;
    this.state = "ready"; // ready | playing | paused | gameover
    this.timeLeft = 45;
    this.spawnTimer = 0;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.hits = 0;
    this.hazardHits = 0;
    this.fever = false;

    this.reset(modeId, seed);
  }

  _emit(type, cell = -1, val = 0) {
    if (this.evtCount >= MAX_EVENTS) return;
    const i = this.evtCount++;
    this.evtType[i] = type;
    this.evtCell[i] = cell;
    this.evtVal[i] = val;
  }

  consumeEvents() {
    const n = this.evtCount;
    this.evtCount = 0;
    return n;
  }

  reset(modeId = this.modeId, seed = this.seed) {
    this.modeId = WHACK_MODES[modeId] ? modeId : "standard";
    this.cfg = WHACK_MODES[this.modeId];
    this.seed = seed >>> 0;
    this.rng = createRng(this.seed);

    this.cellKind.fill(CELL_EMPTY);
    this.cellLife.fill(0);
    this.cellMaxLife.fill(0);
    this.cellPop.fill(0);
    this.cellFlash.fill(0);
    this.cellFlashKind.fill(0);
    this.evtCount = 0;

    this.state = "ready";
    this.timeLeft = this.cfg.duration;
    this.spawnTimer = 0.18;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.hits = 0;
    this.hazardHits = 0;
    this.fever = false;
  }

  start() {
    if (this.state === "ready") {
      this.state = "playing";
      this._spawnOne(CELL_CORE);
    } else if (this.state === "gameover") {
      this.reset(this.modeId, (this.seed + 7919) >>> 0);
      this.state = "playing";
      this._spawnOne(CELL_CORE);
    }
  }

  pause() {
    if (this.state === "playing") {
      this.state = "paused";
      return true;
    }
    return false;
  }

  resume() {
    if (this.state === "paused") {
      this.state = "playing";
      return true;
    }
    return false;
  }

  getActiveCount() {
    let n = 0;
    for (let i = 0; i < CELL_COUNT; i++) {
      if (this.cellKind[i] !== CELL_EMPTY) n += 1;
    }
    return n;
  }

  _spawnOne(forcedKind = -1) {
    if (this.getActiveCount() >= this.cfg.maxActive) return false;

    // Count empty cells without allocation
    let emptyCount = 0;
    for (let i = 0; i < CELL_COUNT; i++) {
      if (this.cellKind[i] === CELL_EMPTY) emptyCount += 1;
    }
    if (emptyCount === 0) return false;

    let pick = Math.floor(this.rng() * emptyCount);
    let cell = 0;
    for (let i = 0; i < CELL_COUNT; i++) {
      if (this.cellKind[i] === CELL_EMPTY) {
        if (pick === 0) {
          cell = i;
          break;
        }
        pick -= 1;
      }
    }

    let kind = forcedKind;
    if (kind < 0) {
      const r = this.rng();
      if (r < this.cfg.hazardChance) {
        kind = CELL_HAZARD;
      } else if (r < this.cfg.hazardChance + this.cfg.goldChance) {
        kind = CELL_GOLD;
      } else {
        kind = CELL_CORE;
      }
    }

    // Ramp speed gently over the 45-second sprint
    const progress = 1 - this.timeLeft / this.cfg.duration;
    const speedScale = 1 - progress * 0.24;
    const baseLife =
      kind === CELL_GOLD
        ? this.cfg.lifeGold
        : kind === CELL_HAZARD
        ? this.cfg.lifeHazard
        : this.cfg.lifeCore;
    const life = Math.max(0.48, baseLife * speedScale);

    this.cellKind[cell] = kind;
    this.cellLife[cell] = life;
    this.cellMaxLife[cell] = life;
    this.cellPop[cell] = 0;
    this._emit(EVT_SPAWN, cell, kind);
    return true;
  }

  hit(cell) {
    if (cell < 0 || cell >= CELL_COUNT) return false;
    if (this.state === "ready") {
      this.start();
    }
    if (this.state !== "playing") return false;

    const kind = this.cellKind[cell];
    if (kind === CELL_EMPTY) {
      this.combo = 0;
      this.fever = false;
      this.cellFlash[cell] = 1;
      this.cellFlashKind[cell] = CELL_EMPTY;
      this._emit(EVT_MISS_EMPTY, cell, 0);
      return false;
    }

    this.cellKind[cell] = CELL_EMPTY;
    this.cellLife[cell] = 0;
    this.cellPop[cell] = 0;
    this.cellFlash[cell] = 1;
    this.cellFlashKind[cell] = kind;

    if (kind === CELL_HAZARD) {
      this.combo = 0;
      this.fever = false;
      this.hazardHits += 1;
      this.score = Math.max(0, this.score - 15);
      this._emit(EVT_HIT_HAZARD, cell, -15);
      return true;
    }

    this.hits += 1;
    this.combo += 1;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;

    const wasFever = this.fever;
    if (this.combo >= FEVER_COMBO) {
      this.fever = true;
      if (!wasFever) {
        this._emit(EVT_FEVER_ON, cell, this.combo);
      }
    }

    const basePts = kind === CELL_GOLD ? 25 : 10;
    const feverMult = this.fever ? 2 : 1;
    const comboBonus = Math.min(20, Math.floor(this.combo / 4) * 5);
    const pts = Math.round((basePts + comboBonus) * feverMult * this.cfg.scoreMult);
    this.score += pts;

    this._emit(kind === CELL_GOLD ? EVT_HIT_GOLD : EVT_HIT_CORE, cell, pts);
    return true;
  }

  step(rawDt) {
    if (this.state !== "playing") return;
    const dt = Math.min(0.05, Math.max(0, rawDt));
    if (dt <= 0) return;

    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.state = "gameover";
      this._emit(EVT_FINISH, -1, this.score);
      return;
    }

    // Update active cells & flash decay
    for (let i = 0; i < CELL_COUNT; i++) {
      if (this.cellFlash[i] > 0) {
        this.cellFlash[i] = Math.max(0, this.cellFlash[i] - dt * 4.5);
      }
      const kind = this.cellKind[i];
      if (kind === CELL_EMPTY) continue;

      this.cellPop[i] = Math.min(1, this.cellPop[i] + dt * 9.5);
      this.cellLife[i] -= dt;
      if (this.cellLife[i] <= 0) {
        this.cellKind[i] = CELL_EMPTY;
        this.cellLife[i] = 0;
        this.cellPop[i] = 0;
        if (kind === CELL_CORE || kind === CELL_GOLD) {
          this.combo = 0;
          this.fever = false;
        }
        this._emit(EVT_EXPIRE, i, kind);
      }
    }

    // Rhythmic spawn schedule
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const progress = 1 - this.timeLeft / this.cfg.duration;
      const interval =
        this.cfg.spawnInterval - (this.cfg.spawnInterval - this.cfg.minInterval) * progress;
      this.spawnTimer = interval * (0.85 + this.rng() * 0.3);
      this._spawnOne();
    }
  }
}
