/**
 * Dream 2.0 — NEON HOP Pure ESM Headless Engine (v2.43.0)
 * Classic Orthogonal 2D Traffic Crossing Arcade (Frogger / Crossy style):
 * - Zero external dependencies, zero-GC pre-allocated TypedArrays
 * - 120Hz fixed-timestep accumulator (60Hz/120Hz frame-rate equivalence & zero tunneling)
 * - Guaranteed-solvable traffic lane generator (every road lane has gap >= 110px,
 *   never more than 4 consecutive road lanes without a safe median strip)
 * - Player-forgiving inset hitboxes (20% vehicle end inset, 11px player half-width)
 * - 1-slot hop input buffer for crisp rapid-tap arcade responsiveness
 * - First-input start (camera scroll pressure activates only after first hop)
 * - Strict Test 58 real-time pause support
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const SAFE_TOP = 166;
export const ARENA_TOP = 168;
export const ARENA_BOTTOM = 620;

export const COLS = 9;
export const CELL = 40; // 9 * 40 = 360px
export const VISIBLE_ROWS = 11;

export const LANE_POOL = 24;
export const WRAP_W = 540;

export const LANE_SAFE = 0;
export const LANE_ROAD = 1;

export const DIR_NONE = 0;
export const DIR_UP = 1;
export const DIR_DOWN = 2;
export const DIR_LEFT = 3;
export const DIR_RIGHT = 4;

export const FIXED_DT = 1 / 120;
export const MAX_FRAME_DT = 0.05;
export const HOP_SEC = 0.11;

export const PLAYER_VIS_R = 14;
export const PLAYER_HIT_HALF = 11;
export const CAR_INSET_RATIO = 0.2;
export const CLOSE_CALL_MARGIN = 18;

export const STATUS_PLAY = 0;
export const STATUS_PAUSED = 1;
export const STATUS_OVER = 2;

export const EVT_HOP = 1;
export const EVT_ADVANCE = 2;
export const EVT_MEDIAN = 3;
export const EVT_CLOSE_CALL = 4;
export const EVT_HIT = 5;

const MAX_EVENTS = 24;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class NeonHopEngine {
  constructor(seed = 20260243) {
    this.baseSeed = (seed >>> 0) || 20260243;

    // Zero-GC pre-allocated lane ring buffer
    this.laneRow = new Int32Array(LANE_POOL);
    this.laneType = new Uint8Array(LANE_POOL);
    this.laneDir = new Int8Array(LANE_POOL);
    this.laneSpeed = new Float32Array(LANE_POOL);
    this.laneCarLen = new Float32Array(LANE_POOL);
    this.laneCarCount = new Uint8Array(LANE_POOL);
    this.laneSpacing = new Float32Array(LANE_POOL);
    this.lanePhase = new Float32Array(LANE_POOL);
    this.laneStyle = new Uint8Array(LANE_POOL);
    this.laneCloseCalled = new Uint8Array(LANE_POOL);

    // Fixed-size event ring buffer
    this.evtType = new Uint8Array(MAX_EVENTS);
    this.evtA = new Int32Array(MAX_EVENTS);
    this.evtB = new Int32Array(MAX_EVENTS);
    this.evtCount = 0;

    // Scalar state
    this.status = STATUS_PLAY;
    this.started = false;
    this.accum = 0;
    this.timeSec = 0;

    this.playerCol = 4;
    this.playerRow = 0;
    this.fromCol = 4;
    this.fromRow = 0;
    this.hopT = 1; // 1 = landed, <1 = hopping
    this.facing = DIR_UP;
    this.bufferedDir = DIR_NONE;

    this.cameraRow = -0.6;
    this.maxRow = 0;
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.lastAdvanceSec = -10;
    this.closeCalls = 0;
    this.deathReason = 0; // 1 = vehicle, 2 = scanline
    this.hitStopSec = 0;

    this._rng = mulberry32(this.baseSeed);
    this._consecRoads = 0;
    this._lastDir = 1;
    this._generatedUpTo = -1;

    this.startNewRun(this.baseSeed);
  }

  _pushEvent(type, a = 0, b = 0) {
    if (this.evtCount >= MAX_EVENTS) return;
    const i = this.evtCount++;
    this.evtType[i] = type;
    this.evtA[i] = a;
    this.evtB[i] = b;
  }

  clearEvents() {
    this.evtCount = 0;
  }

  startNewRun(seed = this.baseSeed) {
    this.baseSeed = (seed >>> 0) || 20260243;
    this._rng = mulberry32(this.baseSeed);

    this.status = STATUS_PLAY;
    this.started = false;
    this.accum = 0;
    this.timeSec = 0;

    this.playerCol = 4;
    this.playerRow = 0;
    this.fromCol = 4;
    this.fromRow = 0;
    this.hopT = 1;
    this.facing = DIR_UP;
    this.bufferedDir = DIR_NONE;

    this.cameraRow = -0.6;
    this.maxRow = 0;
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.lastAdvanceSec = -10;
    this.closeCalls = 0;
    this.deathReason = 0;
    this.hitStopSec = 0;

    this._consecRoads = 0;
    this._lastDir = 1;
    this._generatedUpTo = -1;

    this.laneRow.fill(-999);
    this.laneCloseCalled.fill(0);
    this.clearEvents();

    // Generate initial visible buffer (-2..16)
    for (let r = -2; r <= 16; r++) {
      this._generateLane(r);
    }
  }

  _slotOf(row) {
    return ((row % LANE_POOL) + LANE_POOL) % LANE_POOL;
  }

  _generateLane(row) {
    const slot = this._slotOf(row);
    this.laneRow[slot] = row;
    this.laneCloseCalled[slot] = 0;

    let isRoad = false;
    if (row <= 1) {
      isRoad = false;
      this._consecRoads = 0;
    } else if (row === 2 || row === 3) {
      // Introductory 2 slow road lanes for 3-second zero-text onboarding
      isRoad = true;
      this._consecRoads++;
    } else if (row === 4) {
      isRoad = false;
      this._consecRoads = 0;
    } else {
      const maxBand = row < 14 ? 2 : row < 30 ? 3 : 4;
      if (this._consecRoads >= maxBand) {
        isRoad = false;
        this._consecRoads = 0;
      } else if (this._consecRoads === 0) {
        isRoad = true;
        this._consecRoads = 1;
      } else {
        const contProb = row < 14 ? 0.55 : row < 30 ? 0.68 : 0.76;
        if (this._rng() < contProb) {
          isRoad = true;
          this._consecRoads++;
        } else {
          isRoad = false;
          this._consecRoads = 0;
        }
      }
    }

    if (!isRoad) {
      this.laneType[slot] = LANE_SAFE;
      this.laneDir[slot] = 0;
      this.laneSpeed[slot] = 0;
      this.laneCarLen[slot] = 0;
      this.laneCarCount[slot] = 0;
      this.laneSpacing[slot] = WRAP_W;
      this.lanePhase[slot] = 0;
      this.laneStyle[slot] = 0;
    } else {
      this.laneType[slot] = LANE_ROAD;
      // Alternate directions mostly for lively cross-traffic readability
      const dir = this._rng() < 0.78 ? -this._lastDir : this._lastDir;
      this._lastDir = dir;
      this.laneDir[slot] = dir;

      const diff = Math.min(1, Math.max(0, (row - 2) / 60));
      const baseSpeed = row <= 3 ? 62 : 70 + diff * 95;
      const speedJitter = (this._rng() - 0.5) * 28;
      this.laneSpeed[slot] = Math.max(52, Math.min(195, baseSpeed + speedJitter));

      const style = (this._rng() * 4) | 0;
      this.laneStyle[slot] = style;

      // Guaranteed passable gap >= 110px:
      // 2 cars -> spacing = 270px, carLen <= 76px -> gap >= 194px
      // 3 cars -> spacing = 180px, carLen <= 64px -> gap >= 116px
      const count = row <= 3 ? 2 : this._rng() < 0.42 + diff * 0.2 ? 3 : 2;
      const spacing = WRAP_W / count;
      const carLen =
        count === 3
          ? 46 + this._rng() * 18 // 46..64 -> gap >= 116px
          : 52 + this._rng() * 26; // 52..78 -> gap >= 192px

      this.laneCarCount[slot] = count;
      this.laneSpacing[slot] = spacing;
      this.laneCarLen[slot] = carLen;
      this.lanePhase[slot] = this._rng() * WRAP_W;
    }

    if (row > this._generatedUpTo) {
      this._generatedUpTo = row;
    }
  }

  _ensureLanesUpTo(targetRow) {
    while (this._generatedUpTo < targetRow) {
      this._generateLane(this._generatedUpTo + 1);
    }
  }

  setPaused(paused) {
    if (this.status === STATUS_OVER) return false;
    if (paused) {
      if (this.status === STATUS_PAUSED) return false;
      this.status = STATUS_PAUSED;
      return true;
    }
    if (this.status !== STATUS_PAUSED) return false;
    this.status = STATUS_PLAY;
    return true;
  }

  queueHop(dir) {
    if (this.status !== STATUS_PLAY) return false;
    if (dir < DIR_UP || dir > DIR_RIGHT) return false;

    if (this.hopT < 1) {
      this.bufferedDir = dir;
      return true;
    }
    return this._executeHop(dir);
  }

  _executeHop(dir) {
    let nextCol = this.playerCol;
    let nextRow = this.playerRow;

    if (dir === DIR_UP) nextRow += 1;
    else if (dir === DIR_DOWN) nextRow -= 1;
    else if (dir === DIR_LEFT) nextCol -= 1;
    else if (dir === DIR_RIGHT) nextCol += 1;

    // Horizontal boundary clamp
    if (nextCol < 0 || nextCol >= COLS) {
      return false;
    }
    // Prevent hopping below visible bottom floor
    const minAllowedRow = Math.max(0, Math.floor(this.cameraRow));
    if (nextRow < minAllowedRow) {
      return false;
    }

    this.started = true;
    this.fromCol = this.playerCol;
    this.fromRow = this.playerRow;
    this.playerCol = nextCol;
    this.playerRow = nextRow;
    this.hopT = 0;
    this.facing = dir;

    this._ensureLanesUpTo(this.playerRow + 15);
    this._pushEvent(EVT_HOP, dir, this.playerRow);

    if (this.playerRow > this.maxRow) {
      this.maxRow = this.playerRow;
      if (this.timeSec - this.lastAdvanceSec <= 1.35) {
        this.combo++;
      } else {
        this.combo = 1;
      }
      if (this.combo > this.bestCombo) this.bestCombo = this.combo;
      this.lastAdvanceSec = this.timeSec;

      const streakBonus = Math.min(this.combo - 1, 8) * 2;
      this.score += 10 + streakBonus;
      this._pushEvent(EVT_ADVANCE, this.maxRow, this.combo);

      // Bonus when stepping onto a safe median strip after crossing road lanes
      const slot = this._slotOf(this.playerRow);
      if (this.playerRow >= 4 && this.laneRow[slot] === this.playerRow && this.laneType[slot] === LANE_SAFE) {
        this.score += 25;
        this._pushEvent(EVT_MEDIAN, this.playerRow, this.score);
      }
    }

    return true;
  }

  getPlayerWorldPos() {
    const t = this.hopT;
    const ease = t < 1 ? 1 - (1 - t) * (1 - t) : 1;
    const col = this.fromCol + (this.playerCol - this.fromCol) * ease;
    const row = this.fromRow + (this.playerRow - this.fromRow) * ease;
    return {
      x: col * CELL + CELL * 0.5,
      row,
      arc: t < 1 ? Math.sin(t * Math.PI) : 0,
    };
  }

  rowToWorldY(row) {
    // Row === cameraRow sits near bottom of arena
    return ARENA_BOTTOM - (row - this.cameraRow + 0.5) * CELL;
  }

  _checkCollisions() {
    const pos = this.getPlayerWorldPos();
    const px = pos.x;
    const checkRow = Math.round(pos.row);
    const slot = this._slotOf(checkRow);

    if (this.laneRow[slot] === checkRow && this.laneType[slot] === LANE_ROAD) {
      const count = this.laneCarCount[slot];
      const spacing = this.laneSpacing[slot];
      const len = this.laneCarLen[slot];
      const phase = this.lanePhase[slot];
      const inset = len * CAR_INSET_RATIO;

      const pLeft = px - PLAYER_HIT_HALF;
      const pRight = px + PLAYER_HIT_HALF;

      for (let i = 0; i < count; i++) {
        // Car left edge in [-len, WRAP_W - len)
        let left = (phase + i * spacing) % WRAP_W;
        if (left < 0) left += WRAP_W;
        left -= len;
        const right = left + len;

        const hitLeft = left + inset;
        const hitRight = right - inset;

        if (pRight > hitLeft && pLeft < hitRight) {
          this.status = STATUS_OVER;
          this.deathReason = 1;
          this.hitStopSec = 0.08;
          this._pushEvent(EVT_HIT, 1, this.score);
          return;
        }

        // Close-call detection (once per lane)
        if (
          this.laneCloseCalled[slot] === 0 &&
          this.hopT >= 0.85 &&
          ((pLeft >= hitRight && pLeft - hitRight <= CLOSE_CALL_MARGIN) ||
            (pRight <= hitLeft && hitLeft - pRight <= CLOSE_CALL_MARGIN))
        ) {
          this.laneCloseCalled[slot] = 1;
          this.closeCalls++;
          this.score += 15;
          this._pushEvent(EVT_CLOSE_CALL, checkRow, this.closeCalls);
        }
      }
    }

    // Rising scanline check (player swept off bottom edge)
    if (this.started && pos.row < this.cameraRow - 0.35) {
      this.status = STATUS_OVER;
      this.deathReason = 2;
      this.hitStopSec = 0.08;
      this._pushEvent(EVT_HIT, 2, this.score);
    }
  }

  _fixedStep(dt) {
    this.timeSec += dt;

    // Advance all active road lanes
    for (let s = 0; s < LANE_POOL; s++) {
      if (this.laneType[s] !== LANE_ROAD) continue;
      let ph = this.lanePhase[s] + this.laneDir[s] * this.laneSpeed[s] * dt;
      if (ph >= WRAP_W) ph -= WRAP_W;
      else if (ph < 0) ph += WRAP_W;
      this.lanePhase[s] = ph;
    }

    // Advance hop animation
    if (this.hopT < 1) {
      this.hopT += dt / HOP_SEC;
      if (this.hopT >= 1) {
        this.hopT = 1;
        if (this.bufferedDir !== DIR_NONE) {
          const nextDir = this.bufferedDir;
          this.bufferedDir = DIR_NONE;
          this._executeHop(nextDir);
        }
      }
    }

    // Smooth camera tracking + gentle forward pressure once started
    if (this.started) {
      const scrollRate = 0.42 + Math.min(0.65, this.maxRow * 0.006);
      this.cameraRow += scrollRate * dt;

      const targetCam = this.playerRow - 2.6;
      if (targetCam > this.cameraRow) {
        const catchup = 1 - Math.exp(-7.5 * dt);
        this.cameraRow += (targetCam - this.cameraRow) * catchup;
      }
    }

    this._checkCollisions();
  }

  step(dt) {
    if (this.status !== STATUS_PLAY) return;
    const clamped = dt > MAX_FRAME_DT ? MAX_FRAME_DT : dt < 0 ? 0 : dt;

    if (this.hitStopSec > 0) {
      this.hitStopSec = Math.max(0, this.hitStopSec - clamped);
      return;
    }

    this.accum += clamped;
    while (this.accum >= FIXED_DT && this.status === STATUS_PLAY) {
      this._fixedStep(FIXED_DT);
      this.accum -= FIXED_DT;
    }
  }
}
