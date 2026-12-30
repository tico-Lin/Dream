// NEON BILLIARDS — Pure Headless Multi-Ball Elastic Physics Engine (Zero DOM, Zero Per-Frame GC)
// Portrait logical world: 360x640, top safe zone y < 166, outer rail y = 168..592

export const WORLD_W = 360;
export const WORLD_H = 640;

export const RAIL_THICKNESS = 18;
export const TABLE_X = 56;
export const TABLE_Y = 186;
export const TABLE_W = 248;
export const TABLE_H = 388;

export const TABLE_RIGHT = TABLE_X + TABLE_W;   // 304
export const TABLE_BOTTOM = TABLE_Y + TABLE_H;  // 574
export const OUTER_TOP = TABLE_Y - RAIL_THICKNESS; // 168 (>= 166 safe zone)

export const BALL_R = 10;
export const MAX_BALLS = 10; // index 0 = cue ball, 1..9 = neon target balls
export const CUE_INDEX = 0;

export const CORNER_POCKET_R = 16;
export const SIDE_POCKET_R = 14.5; // slightly tighter so side rails don't accidentally swallow grazing balls

export const MAX_SHOT_SPEED = 760;
export const MIN_SHOT_SPEED = 110;
export const STOP_SPEED = 14;
export const FRICTION_DECAY = 1.48; // smooth felt deceleration per second
export const RESTITUTION_WALL = 0.86;
export const RESTITUTION_BALL = 0.94;
export const SUBSTEPS = 8;

export const CUE_SPOT_X = TABLE_X + TABLE_W * 0.5;          // 180
export const CUE_SPOT_Y = TABLE_Y + TABLE_H * 0.76;         // 480.88
export const RACK_APEX_X = TABLE_X + TABLE_W * 0.5;         // 180
export const RACK_APEX_Y = TABLE_Y + TABLE_H * 0.30;        // 302.4

// 6 pockets: 4 corners + 2 side pockets
export const POCKETS = [
  { x: TABLE_X + 3, y: TABLE_Y + 3, r: CORNER_POCKET_R, side: false },
  { x: TABLE_RIGHT - 3, y: TABLE_Y + 3, r: CORNER_POCKET_R, side: false },
  { x: TABLE_X - 2, y: TABLE_Y + TABLE_H * 0.5, r: SIDE_POCKET_R, side: true },
  { x: TABLE_RIGHT + 2, y: TABLE_Y + TABLE_H * 0.5, r: SIDE_POCKET_R, side: true },
  { x: TABLE_X + 3, y: TABLE_BOTTOM - 3, r: CORNER_POCKET_R, side: false },
  { x: TABLE_RIGHT - 3, y: TABLE_BOTTOM - 3, r: CORNER_POCKET_R, side: false },
];

// Event types written into pre-allocated event queue (zero GC)
export const EVT_NONE = 0;
export const EVT_SHOT = 1;
export const EVT_BALL_HIT = 2;
export const EVT_WALL_HIT = 3;
export const EVT_POCKET = 4;
export const EVT_SCRATCH = 5;
export const EVT_STAGE_CLEAR = 6;
export const EVT_GAME_OVER = 7;

export const MAX_EVENTS = 32;

// Ball color indices (mapped to vivid / comfort palettes in renderer)
export const BALL_COLORS_VIVID = [
  "#f8fafc", // 0: cue ball
  "#00f5d4", // 1: cyan
  "#ff4d94", // 2: magenta
  "#fbbf24", // 3: amber
  "#38bdf8", // 4: sky
  "#a78bfa", // 5: violet
  "#4ade80", // 6: emerald
  "#fb7185", // 7: rose
  "#f97316", // 8: orange
  "#2dd4bf", // 9: teal
];

export const BALL_COLORS_COMFORT = [
  "#eef2f6",
  "#4ecdc4",
  "#d9789e",
  "#d8b468",
  "#6baed6",
  "#9e8cc8",
  "#6dc08c",
  "#d4838f",
  "#d89264",
  "#5cb8b0",
];

// Pre-computed stage rack offsets relative to (RACK_APEX_X, RACK_APEX_Y) in units of ball spacing
const SPACING = BALL_R * 2.08;
const ROW_DY = SPACING * 0.875;

const STAGE_LAYOUTS = [
  // Stage 1: 3-ball straight-in triangle (3-second instant satisfaction)
  {
    shots: 6,
    balls: [
      [0, 0],
      [-0.52, -1],
      [0.52, -1],
    ],
  },
  // Stage 2: 4-ball diamond
  {
    shots: 6,
    balls: [
      [0, 0.5],
      [-0.65, -0.5],
      [0.65, -0.5],
      [0, -1.5],
    ],
  },
  // Stage 3: 6-ball classic triangle rack
  {
    shots: 7,
    balls: [
      [0, 0.4],
      [-0.5, -0.6],
      [0.5, -0.6],
      [-1.0, -1.6],
      [0, -1.6],
      [1.0, -1.6],
    ],
  },
  // Stage 4: 7-ball neon hex cluster
  {
    shots: 8,
    balls: [
      [0, -0.6],
      [-1.0, -0.6],
      [1.0, -0.6],
      [-0.5, 0.4],
      [0.5, 0.4],
      [-0.5, -1.6],
      [0.5, -1.6],
    ],
  },
  // Stage 5+: 9-ball full diamond rack
  {
    shots: 9,
    balls: [
      [0, 1.0],
      [-0.5, 0.0],
      [0.5, 0.0],
      [-1.0, -1.0],
      [0, -1.0],
      [1.0, -1.0],
      [-0.5, -2.0],
      [0.5, -2.0],
      [0, -3.0],
    ],
  },
];

export class NeonBilliardsEngine {
  constructor() {
    // Structure-of-Arrays (SoA) ball pool — zero GC
    this.ballX = new Float32Array(MAX_BALLS);
    this.ballY = new Float32Array(MAX_BALLS);
    this.ballVx = new Float32Array(MAX_BALLS);
    this.ballVy = new Float32Array(MAX_BALLS);
    this.ballActive = new Uint8Array(MAX_BALLS);
    this.ballColor = new Uint8Array(MAX_BALLS);

    // Pre-allocated event ring buffer
    this.evtType = new Uint8Array(MAX_EVENTS);
    this.evtX = new Float32Array(MAX_EVENTS);
    this.evtY = new Float32Array(MAX_EVENTS);
    this.evtValue = new Float32Array(MAX_EVENTS);
    this.evtCount = 0;

    // Pre-allocated aim preview struct (mutated in-place, zero GC)
    this.preview = {
      valid: false,
      hitBallIndex: -1,
      ghostX: 0,
      ghostY: 0,
      targetDirX: 0,
      targetDirY: 0,
      reflectDirX: 0,
      reflectDirY: 0,
    };

    this.reset();
  }

  reset() {
    this.state = "aim"; // "aim" | "moving" | "gameover"
    this.stage = 1;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.totalShots = 0;
    this.totalPotted = 0;
    this.shotPottedCount = 0;
    this.cueScratchedThisShot = false;
    this.shotsLeft = 0;
    this.evtCount = 0;
    this.lastClearBonus = 0;
    this.loadStage(1, 0);
  }

  loadStage(stageNum, bonusShots = 0) {
    this.stage = stageNum;
    const layoutIdx = (stageNum - 1) % STAGE_LAYOUTS.length;
    const layout = STAGE_LAYOUTS[layoutIdx];
    const loopCycle = Math.floor((stageNum - 1) / STAGE_LAYOUTS.length);
    const baseShots = Math.max(5, layout.shots - Math.min(2, loopCycle));
    this.shotsLeft = baseShots + Math.min(3, bonusShots);

    this.ballActive.fill(0);
    this.ballVx.fill(0);
    this.ballVy.fill(0);

    // Cue ball
    this.ballActive[CUE_INDEX] = 1;
    this.ballX[CUE_INDEX] = CUE_SPOT_X;
    this.ballY[CUE_INDEX] = CUE_SPOT_Y;
    this.ballColor[CUE_INDEX] = 0;

    // Slight horizontal offset on higher loops for fresh angles
    const xJitter = loopCycle > 0 ? ((stageNum % 2 === 0 ? 1 : -1) * 8) : 0;

    for (let i = 0; i < layout.balls.length && i + 1 < MAX_BALLS; i++) {
      const idx = i + 1;
      const [colOff, rowOff] = layout.balls[i];
      this.ballActive[idx] = 1;
      this.ballX[idx] = RACK_APEX_X + colOff * SPACING + xJitter;
      this.ballY[idx] = RACK_APEX_Y + rowOff * ROW_DY;
      this.ballColor[idx] = ((i + stageNum - 1) % 9) + 1;
    }

    this.state = "aim";
    this.shotPottedCount = 0;
    this.cueScratchedThisShot = false;
  }

  pushEvent(type, x, y, value = 0) {
    if (this.evtCount >= MAX_EVENTS) return;
    const k = this.evtCount++;
    this.evtType[k] = type;
    this.evtX[k] = x;
    this.evtY[k] = y;
    this.evtValue[k] = value;
  }

  consumeEvents() {
    const count = this.evtCount;
    this.evtCount = 0;
    return count;
  }

  getRemainingTargetCount() {
    let count = 0;
    for (let i = 1; i < MAX_BALLS; i++) {
      if (this.ballActive[i]) count++;
    }
    return count;
  }

  isAnyBallMoving() {
    for (let i = 0; i < MAX_BALLS; i++) {
      if (!this.ballActive[i]) continue;
      if (this.ballVx[i] !== 0 || this.ballVy[i] !== 0) return true;
    }
    return false;
  }

  /**
   * Shoot cue ball along unit direction (dirX, dirY) with normalized power [0..1].
   * Returns true if shot was accepted.
   */
  shoot(dirX, dirY, powerNorm) {
    if (this.state !== "aim" || !this.ballActive[CUE_INDEX] || this.shotsLeft <= 0) {
      return false;
    }
    const len = Math.hypot(dirX, dirY);
    if (len < 1e-4) return false;
    const clampedPower = Math.max(0.05, Math.min(1, powerNorm));
    const speed = MIN_SHOT_SPEED + (MAX_SHOT_SPEED - MIN_SHOT_SPEED) * clampedPower;

    this.ballVx[CUE_INDEX] = (dirX / len) * speed;
    this.ballVy[CUE_INDEX] = (dirY / len) * speed;
    this.shotsLeft -= 1;
    this.totalShots += 1;
    this.shotPottedCount = 0;
    this.cueScratchedThisShot = false;
    this.state = "moving";
    this.pushEvent(EVT_SHOT, this.ballX[CUE_INDEX], this.ballY[CUE_INDEX], clampedPower);
    return true;
  }

  /**
   * Place cue ball back on the break spot (shifting slightly if overlapped by another ball).
   */
  respawnCueBall() {
    let rx = CUE_SPOT_X;
    let ry = CUE_SPOT_Y;
    const minDist = BALL_R * 2.25;
    // Try up to 9 offsets so cue ball never spawns overlapping an active target ball
    for (let attempt = 0; attempt < 9; attempt++) {
      const offsetX = attempt === 0 ? 0 : (attempt % 2 === 1 ? 1 : -1) * Math.ceil(attempt / 2) * (BALL_R * 2.4);
      const testX = Math.max(TABLE_X + BALL_R + 6, Math.min(TABLE_RIGHT - BALL_R - 6, CUE_SPOT_X + offsetX));
      let clear = true;
      for (let i = 1; i < MAX_BALLS; i++) {
        if (!this.ballActive[i]) continue;
        if (Math.hypot(this.ballX[i] - testX, this.ballY[i] - ry) < minDist) {
          clear = false;
          break;
        }
      }
      if (clear) {
        rx = testX;
        break;
      }
    }
    this.ballActive[CUE_INDEX] = 1;
    this.ballX[CUE_INDEX] = rx;
    this.ballY[CUE_INDEX] = ry;
    this.ballVx[CUE_INDEX] = 0;
    this.ballVy[CUE_INDEX] = 0;
  }

  step(dt) {
    if (this.state !== "moving") return;
    const clampedDt = Math.min(0.05, Math.max(0, dt));
    if (clampedDt <= 0) return;

    const sdt = clampedDt / SUBSTEPS;
    const frictionFactor = Math.exp(-FRICTION_DECAY * sdt);

    for (let s = 0; s < SUBSTEPS; s++) {
      // 1. Integrate positions & apply cloth friction
      for (let i = 0; i < MAX_BALLS; i++) {
        if (!this.ballActive[i]) continue;
        let vx = this.ballVx[i];
        let vy = this.ballVy[i];
        if (vx === 0 && vy === 0) continue;

        this.ballX[i] += vx * sdt;
        this.ballY[i] += vy * sdt;

        vx *= frictionFactor;
        vy *= frictionFactor;

        if (vx * vx + vy * vy < STOP_SPEED * STOP_SPEED) {
          vx = 0;
          vy = 0;
        }
        this.ballVx[i] = vx;
        this.ballVy[i] = vy;
      }

      // 2. Pocket capture check (before wall clamp so corner/side pockets smoothly capture balls)
      for (let i = 0; i < MAX_BALLS; i++) {
        if (!this.ballActive[i]) continue;
        const bx = this.ballX[i];
        const by = this.ballY[i];
        for (let p = 0; p < POCKETS.length; p++) {
          const pk = POCKETS[p];
          const dx = bx - pk.x;
          const dy = by - pk.y;
          const captureR = pk.r;
          if (dx * dx + dy * dy <= captureR * captureR) {
            this.ballActive[i] = 0;
            this.ballVx[i] = 0;
            this.ballVy[i] = 0;
            if (i === CUE_INDEX) {
              this.cueScratchedThisShot = true;
              this.pushEvent(EVT_SCRATCH, pk.x, pk.y, 0);
            } else {
              this.shotPottedCount += 1;
              this.totalPotted += 1;
              const multiBonus = this.shotPottedCount > 1 ? 150 * (this.shotPottedCount - 1) : 0;
              const pts = 100 + multiBonus + this.combo * 50;
              this.score += pts;
              this.pushEvent(EVT_POCKET, pk.x, pk.y, pts);
            }
            break;
          }
        }
      }

      // 3. Cushion (wall) collisions
      const minX = TABLE_X + BALL_R;
      const maxX = TABLE_RIGHT - BALL_R;
      const minY = TABLE_Y + BALL_R;
      const maxY = TABLE_BOTTOM - BALL_R;

      for (let i = 0; i < MAX_BALLS; i++) {
        if (!this.ballActive[i]) continue;
        let hitSpeed = 0;
        if (this.ballX[i] < minX) {
          this.ballX[i] = minX;
          hitSpeed = Math.abs(this.ballVx[i]);
          this.ballVx[i] = Math.abs(this.ballVx[i]) * RESTITUTION_WALL;
        } else if (this.ballX[i] > maxX) {
          this.ballX[i] = maxX;
          hitSpeed = Math.abs(this.ballVx[i]);
          this.ballVx[i] = -Math.abs(this.ballVx[i]) * RESTITUTION_WALL;
        }
        if (this.ballY[i] < minY) {
          this.ballY[i] = minY;
          hitSpeed = Math.max(hitSpeed, Math.abs(this.ballVy[i]));
          this.ballVy[i] = Math.abs(this.ballVy[i]) * RESTITUTION_WALL;
        } else if (this.ballY[i] > maxY) {
          this.ballY[i] = maxY;
          hitSpeed = Math.max(hitSpeed, Math.abs(this.ballVy[i]));
          this.ballVy[i] = -Math.abs(this.ballVy[i]) * RESTITUTION_WALL;
        }
        if (hitSpeed > 45) {
          this.pushEvent(EVT_WALL_HIT, this.ballX[i], this.ballY[i], Math.min(1, hitSpeed / MAX_SHOT_SPEED));
        }
      }

      // 4. Ball-ball elastic collisions + positional separation (prevents tunneling & sticking)
      const minDist = BALL_R * 2;
      const minDistSq = minDist * minDist;

      for (let i = 0; i < MAX_BALLS; i++) {
        if (!this.ballActive[i]) continue;
        for (let j = i + 1; j < MAX_BALLS; j++) {
          if (!this.ballActive[j]) continue;
          const dx = this.ballX[j] - this.ballX[i];
          const dy = this.ballY[j] - this.ballY[i];
          const distSq = dx * dx + dy * dy;
          if (distSq >= minDistSq) continue;

          const dist = Math.sqrt(distSq) || 0.0001;
          const nx = dx / dist;
          const ny = dy / dist;

          // Positional separation (50/50 symmetric push-out)
          const overlap = (minDist - dist) * 0.505;
          this.ballX[i] -= nx * overlap;
          this.ballY[i] -= ny * overlap;
          this.ballX[j] += nx * overlap;
          this.ballY[j] += ny * overlap;

          // Relative velocity along collision normal
          const rvx = this.ballVx[j] - this.ballVx[i];
          const rvy = this.ballVy[j] - this.ballVy[i];
          const velAlongNormal = rvx * nx + rvy * ny;

          if (velAlongNormal < 0) {
            const impulse = -(1 + RESTITUTION_BALL) * velAlongNormal * 0.5;
            this.ballVx[i] -= impulse * nx;
            this.ballVy[i] -= impulse * ny;
            this.ballVx[j] += impulse * nx;
            this.ballVy[j] += impulse * ny;

            const impact = Math.abs(velAlongNormal);
            if (impact > 30) {
              this.pushEvent(
                EVT_BALL_HIT,
                (this.ballX[i] + this.ballX[j]) * 0.5,
                (this.ballY[i] + this.ballY[j]) * 0.5,
                Math.min(1, impact / MAX_SHOT_SPEED)
              );
            }
          }
        }
      }
    }

    // 5. Turn settlement check once all balls stop
    if (!this.isAnyBallMoving()) {
      this.settleTurn();
    }
  }

  settleTurn() {
    if (this.cueScratchedThisShot) {
      this.combo = 0;
      this.shotsLeft = Math.max(0, this.shotsLeft - 1);
      this.respawnCueBall();
    } else if (this.shotPottedCount > 0) {
      this.combo += this.shotPottedCount;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      // Reward clean potting streaks with +1 extra shot on multi-pot
      if (this.shotPottedCount >= 2) {
        this.shotsLeft += 1;
      }
    } else {
      this.combo = 0;
    }

    const remaining = this.getRemainingTargetCount();
    if (remaining === 0) {
      const clearBonus = 300 * this.stage + 50 * this.shotsLeft;
      this.score += clearBonus;
      this.lastClearBonus = clearBonus;
      this.pushEvent(EVT_STAGE_CLEAR, RACK_APEX_X, RACK_APEX_Y, clearBonus);
      this.loadStage(this.stage + 1, this.shotsLeft);
      return;
    }

    if (this.shotsLeft <= 0) {
      this.state = "gameover";
      this.pushEvent(EVT_GAME_OVER, CUE_SPOT_X, CUE_SPOT_Y, this.score);
      return;
    }

    this.state = "aim";
  }

  /**
   * Analytical ray-circle & ray-wall ghost-ball preview (zero allocations).
   */
  computeAimPreview(dirX, dirY) {
    const out = this.preview;
    const len = Math.hypot(dirX, dirY);
    if (!this.ballActive[CUE_INDEX] || len < 1e-4) {
      out.valid = false;
      return out;
    }
    const ux = dirX / len;
    const uy = dirY / len;
    const ox = this.ballX[CUE_INDEX];
    const oy = this.ballY[CUE_INDEX];

    const minX = TABLE_X + BALL_R;
    const maxX = TABLE_RIGHT - BALL_R;
    const minY = TABLE_Y + BALL_R;
    const maxY = TABLE_BOTTOM - BALL_R;

    // 1. Distance to cushion bounds
    let bestT = Infinity;
    let hitWallAxis = 0; // 1 = vertical wall (flip X), 2 = horizontal wall (flip Y)

    if (ux < -1e-5) {
      const t = (minX - ox) / ux;
      if (t > 0 && t < bestT) { bestT = t; hitWallAxis = 1; }
    } else if (ux > 1e-5) {
      const t = (maxX - ox) / ux;
      if (t > 0 && t < bestT) { bestT = t; hitWallAxis = 1; }
    }
    if (uy < -1e-5) {
      const t = (minY - oy) / uy;
      if (t > 0 && t < bestT) { bestT = t; hitWallAxis = 2; }
    } else if (uy > 1e-5) {
      const t = (maxY - oy) / uy;
      if (t > 0 && t < bestT) { bestT = t; hitWallAxis = 2; }
    }

    // 2. Earliest intersection with any active target ball (expanded radius 2*BALL_R)
    const hitR = BALL_R * 2;
    const hitRSq = hitR * hitR;
    let hitBallIdx = -1;

    for (let i = 1; i < MAX_BALLS; i++) {
      if (!this.ballActive[i]) continue;
      const fx = ox - this.ballX[i];
      const fy = oy - this.ballY[i];
      const b = 2 * (fx * ux + fy * uy);
      const c = fx * fx + fy * fy - hitRSq;
      const disc = b * b - 4 * c;
      if (disc < 0) continue;
      const t = (-b - Math.sqrt(disc)) * 0.5;
      if (t > 0.01 && t < bestT) {
        bestT = t;
        hitBallIdx = i;
      }
    }

    out.valid = Number.isFinite(bestT);
    out.hitBallIndex = hitBallIdx;
    out.ghostX = ox + ux * bestT;
    out.ghostY = oy + uy * bestT;

    if (hitBallIdx >= 1) {
      const tx = this.ballX[hitBallIdx] - out.ghostX;
      const ty = this.ballY[hitBallIdx] - out.ghostY;
      const tLen = Math.hypot(tx, ty) || 1;
      out.targetDirX = tx / tLen;
      out.targetDirY = ty / tLen;
      out.reflectDirX = 0;
      out.reflectDirY = 0;
    } else {
      out.targetDirX = 0;
      out.targetDirY = 0;
      out.reflectDirX = hitWallAxis === 1 ? -ux : ux;
      out.reflectDirY = hitWallAxis === 2 ? -uy : uy;
    }
    return out;
  }

  getAccuracy() {
    if (this.totalShots <= 0) return 0;
    return Math.min(100, Math.round((this.totalPotted / this.totalShots) * 100));
  }

  getRank() {
    if (this.score >= 3500) return "S";
    if (this.score >= 2200) return "A";
    if (this.score >= 1200) return "B";
    return "C";
  }
}
