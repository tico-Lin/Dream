/**
 * Dream 2.0 — NEON CHOP (霓虹疾斬)
 * Pure ESM, zero-dependency, zero-GC Timberman-style rapid chop arcade engine.
 * Uses a Uint8Array(64) ring buffer with mathematically guaranteed solvability
 * (never placing opposite branches on adjacent segments), optional deterministic
 * per-mode Mulberry32 branch PRNG (isolated from visual flying-log velocity),
 * and preallocated flying-log pool.
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const SAFE_TOP_Y = 166;

export const SIDE_NONE = 0;
export const SIDE_LEFT = 1;
export const SIDE_RIGHT = 2;

export const RING_SIZE = 64;
export const RING_MASK = RING_SIZE - 1;
export const VISIBLE_SEGMENTS = 8;

export const TRUNK_X = WORLD_W * 0.5;
export const TRUNK_W = 72;
export const SEG_H = 52;
export const STUMP_Y = 562;

export const EVT_CHOP = 1;
export const EVT_FEVER = 2;
export const EVT_CRASH = 3;
export const EVT_TIMEOUT = 4;

export const PACE_MODES = {
  relaxed: {
    id: "relaxed",
    label: "輕鬆",
    drainBase: 11.5,
    drainGrowth: 0.085,
    drainMax: 30,
    refill: 8.5,
    branchChance: 0.62,
  },
  standard: {
    id: "standard",
    label: "標準",
    drainBase: 16.5,
    drainGrowth: 0.135,
    drainMax: 44,
    refill: 6.8,
    branchChance: 0.72,
  },
  challenge: {
    id: "challenge",
    label: "挑戰",
    drainBase: 23.0,
    drainGrowth: 0.19,
    drainMax: 58,
    refill: 5.4,
    branchChance: 0.80,
  },
};

const MODE_SEED_SALT = Object.freeze({
  relaxed: 0x9e3779b9,
  standard: 0x517cc1b7,
  challenge: 0x7f4a7c15,
});

function createMulberry32(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MAX_FLYING_LOGS = 10;
const MAX_EVENTS = 16;
const COMBO_WINDOW_SEC = 0.85;
const FEVER_THRESHOLD = 20;

export class NeonChopEngine {
  constructor(modeId = "standard", seed = null) {
    this.modeId = PACE_MODES[modeId] ? modeId : "standard";
    this._baseSeed = typeof seed === "number" && Number.isFinite(seed) ? seed : null;
    this._branchRng = Math.random;
    this.ring = new Uint8Array(RING_SIZE);
    this.head = 0;
    this._runLen = 0;
    this._lastBranchSide = SIDE_NONE;

    // Preallocated flying-log pool (zero GC)
    this.flyingLogs = new Array(MAX_FLYING_LOGS);
    for (let i = 0; i < MAX_FLYING_LOGS; i++) {
      this.flyingLogs[i] = {
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        rot: 0,
        vrot: 0,
        branch: SIDE_NONE,
        life: 0,
        maxLife: 0.45,
      };
    }
    this._flyCursor = 0;

    // Preallocated event buffers (zero GC)
    this.evtType = new Uint8Array(MAX_EVENTS);
    this.evtValue = new Float32Array(MAX_EVENTS);
    this.evtSide = new Uint8Array(MAX_EVENTS);
    this.evtCount = 0;

    this.reset(this.modeId, this._baseSeed);
  }

  get mode() {
    return PACE_MODES[this.modeId] || PACE_MODES.standard;
  }

  setMode(modeId) {
    if (!PACE_MODES[modeId]) return false;
    this.modeId = modeId;
    this.reset(modeId);
    return true;
  }

  reset(modeId = this.modeId, seed = this._baseSeed) {
    if (PACE_MODES[modeId]) {
      this.modeId = modeId;
    }
    this._baseSeed = typeof seed === "number" && Number.isFinite(seed) ? seed : null;
    if (this._baseSeed !== null) {
      const salt = MODE_SEED_SALT[this.modeId] || MODE_SEED_SALT.standard;
      const mixed = (((this._baseSeed >>> 0) ^ salt) >>> 0) || 1;
      this._branchRng = createMulberry32(mixed);
    } else {
      this._branchRng = Math.random;
    }

    this.state = "ready"; // "ready" | "playing" | "gameover"
    this.paused = false;
    this.deathReason = "";
    this.playerSide = SIDE_LEFT;
    this.score = 0;
    this.chops = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.fever = false;
    this.energy = 60;
    this.timeSinceLastChop = 0;
    this.chopAnimTimer = 0;
    this.dropOffset = 0;
    this.evtCount = 0;

    // Reset ring buffer with 3 guaranteed-safe starter segments
    this.head = 0;
    this._runLen = 0;
    this._lastBranchSide = SIDE_NONE;
    for (let i = 0; i < RING_SIZE; i++) {
      if (i < 3) {
        this.ring[i] = SIDE_NONE;
      } else {
        this.ring[i] = this._generateNextBranch(this.ring[i - 1]);
      }
    }

    for (let i = 0; i < MAX_FLYING_LOGS; i++) {
      this.flyingLogs[i].active = false;
    }
  }

  _generateNextBranch(prevSide) {
    const cfg = this.mode;
    const rng = this._branchRng;
    if (prevSide === SIDE_LEFT || prevSide === SIDE_RIGHT) {
      // Mathematical solvability invariant: never place opposite branch on adjacent segment.
      // Either continue same side (up to 4 in a row) or insert a SIDE_NONE gap to allow switching.
      if (this._runLen < 4 && rng() < cfg.branchChance * 0.52) {
        this._runLen += 1;
        return prevSide;
      }
      this._runLen = 0;
      return SIDE_NONE;
    }

    // Previous segment is SIDE_NONE -> safe to place either LEFT or RIGHT (or another gap)
    if (rng() < cfg.branchChance) {
      // Slight bias toward switching sides for lively rhythm
      let side;
      if (this._lastBranchSide === SIDE_LEFT || this._lastBranchSide === SIDE_RIGHT) {
        const alt = this._lastBranchSide === SIDE_LEFT ? SIDE_RIGHT : SIDE_LEFT;
        side = rng() < 0.65 ? alt : this._lastBranchSide;
      } else {
        side = rng() < 0.5 ? SIDE_LEFT : SIDE_RIGHT;
      }
      this._lastBranchSide = side;
      this._runLen = 1;
      return side;
    }
    this._runLen = 0;
    return SIDE_NONE;
  }

  getSegment(offset) {
    return this.ring[(this.head + offset) & RING_MASK];
  }

  _pushEvent(type, value = 0, side = SIDE_NONE) {
    if (this.evtCount >= MAX_EVENTS) return;
    const idx = this.evtCount++;
    this.evtType[idx] = type;
    this.evtValue[idx] = value;
    this.evtSide[idx] = side;
  }

  consumeEvents() {
    const c = this.evtCount;
    this.evtCount = 0;
    return c;
  }

  _spawnFlyingLog(chopSide, branch) {
    const log = this.flyingLogs[this._flyCursor];
    this._flyCursor = (this._flyCursor + 1) % MAX_FLYING_LOGS;
    const dir = chopSide === SIDE_LEFT ? 1 : -1;
    log.active = true;
    log.x = TRUNK_X;
    log.y = STUMP_Y - SEG_H * 0.5;
    // Cosmetic flying-log physics strictly stays on Math.random() so it never perturbs branch PRNG
    log.vx = dir * (260 + Math.random() * 110);
    log.vy = -130 - Math.random() * 70;
    log.rot = 0;
    log.vrot = dir * (6.5 + Math.random() * 4.5);
    log.branch = branch;
    log.maxLife = 0.44;
    log.life = log.maxLife;
  }

  pause() {
    if (this.state === "playing") {
      this.paused = true;
    }
  }

  resume() {
    this.paused = false;
  }

  _triggerCrash(targetSide) {
    this.state = "gameover";
    this.deathReason = "branch";
    this._pushEvent(EVT_CRASH, this.score, targetSide);
    return false;
  }

  /**
   * Perform a chop on targetSide (SIDE_LEFT or SIDE_RIGHT).
   * Returns true if the chop succeeded, false if ignored or caused crash.
   */
  chop(targetSide) {
    if (targetSide !== SIDE_LEFT && targetSide !== SIDE_RIGHT) return false;
    if (this.state === "gameover") return false;
    if (this.paused) this.paused = false;

    if (this.state === "ready") {
      this.state = "playing";
    }

    this.playerSide = targetSide;
    this.chopAnimTimer = 0.11;

    // 1. Check current bottom segment before chopping
    const bottomBranch = this.ring[this.head];
    if (bottomBranch === targetSide) {
      return this._triggerCrash(targetSide);
    }

    // 2. Chop succeeds: eject bottom log and advance ring buffer
    this._spawnFlyingLog(targetSide, bottomBranch);
    const tailIdx = (this.head + RING_SIZE - 1) & RING_MASK;
    const prevTopIdx = (tailIdx + RING_SIZE - 1) & RING_MASK;
    this.head = (this.head + 1) & RING_MASK;
    this.ring[tailIdx] = this._generateNextBranch(this.ring[prevTopIdx]);
    this.dropOffset = SEG_H * 0.48;

    // 3. Check newly dropped bottom segment
    const newBottom = this.ring[this.head];
    if (newBottom === targetSide) {
      return this._triggerCrash(targetSide);
    }

    // 4. Score, combo, fever & energy refill
    this.chops += 1;
    if (this.timeSinceLastChop <= COMBO_WINDOW_SEC || this.chops === 1) {
      this.combo += 1;
    } else {
      this.combo = 1;
    }
    if (this.combo > this.maxCombo) {
      this.maxCombo = this.combo;
    }
    this.timeSinceLastChop = 0;

    const wasFever = this.fever;
    this.fever = this.combo >= FEVER_THRESHOLD;
    if (this.fever && !wasFever) {
      this._pushEvent(EVT_FEVER, this.combo, targetSide);
    }

    const basePts = 10 + Math.min(40, Math.floor(this.combo / 5) * 5);
    const pts = this.fever ? Math.round(basePts * 1.5) : basePts;
    this.score += pts;
    this.energy = Math.min(100, this.energy + this.mode.refill);
    this._pushEvent(EVT_CHOP, pts, targetSide);
    return true;
  }

  getDrainRate() {
    const cfg = this.mode;
    return Math.min(cfg.drainMax, cfg.drainBase + Math.min(this.chops, 250) * cfg.drainGrowth);
  }

  step(dt) {
    const clamped = Number.isFinite(dt) ? Math.min(0.05, Math.max(0, dt)) : 0;
    if (clamped <= 0) return;

    // Visual animations (chop swing, trunk drop, flying logs) settle smoothly
    if (this.chopAnimTimer > 0) {
      this.chopAnimTimer = Math.max(0, this.chopAnimTimer - clamped);
    }
    if (this.dropOffset > 0.2) {
      this.dropOffset *= Math.exp(-clamped * 28);
    } else {
      this.dropOffset = 0;
    }

    for (let i = 0; i < MAX_FLYING_LOGS; i++) {
      const log = this.flyingLogs[i];
      if (!log.active) continue;
      log.life -= clamped;
      if (log.life <= 0) {
        log.active = false;
        continue;
      }
      log.vy += 880 * clamped;
      log.x += log.vx * clamped;
      log.y += log.vy * clamped;
      log.rot += log.vrot * clamped;
    }

    if (this.state !== "playing" || this.paused) return;

    this.timeSinceLastChop += clamped;
    if (this.timeSinceLastChop > COMBO_WINDOW_SEC && this.combo > 0) {
      this.combo = 0;
      this.fever = false;
    }

    this.energy -= this.getDrainRate() * clamped;
    if (this.energy <= 0) {
      this.energy = 0;
      this.state = "gameover";
      this.deathReason = "timeout";
      this._pushEvent(EVT_TIMEOUT, this.score, this.playerSide);
    }
  }

  getRank() {
    if (this.score >= 3000) return "S";
    if (this.score >= 1500) return "A";
    if (this.score >= 700) return "B";
    if (this.score >= 250) return "C";
    return "D";
  }
}
