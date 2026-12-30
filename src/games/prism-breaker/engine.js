/**
 * Dream 2.0 — PRISM BREAKER Headless Pure-ESM Engine (v2.74.0)
 * Classic real-time Breakout arcade cartridge (16th playable):
 * - Three-tier difficulty presets: easy (輕鬆) / standard (標準) / challenge (挑戰)
 * - Zero-GC pre-allocated TypedArrays (8x7 brick grid, event ring buffer)
 * - 120Hz fixed-timestep accumulator + 2 substeps per tick (zero tunneling)
 * - Strict anti-horizontal-loop invariant (|vy| / speed >= 0.25)
 * - Single-brick-hit-per-substep non-double-count guard
 * - Paddle bounce angle control + gentle endgame anti-stall assist
 * - Deterministic mulberry32 stage patterns with infinite escalation
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const PLAY_TOP = 166;

export const ARENA_X = 14;
export const ARENA_W = 332; // 14..346
export const ARENA_RIGHT = ARENA_X + ARENA_W; // 346
export const ARENA_TOP = 172; // >= 166 safe zone
export const ARENA_BOTTOM = 550;

export const COLS = 8;
export const ROWS = 7;
export const MAX_BRICKS = COLS * ROWS; // 56
export const BRICK_W = 38;
export const BRICK_H = 18;
export const BRICK_GAP = 4;
export const BRICK_TOP = 186; // >= 166 safe zone; bottom = 186 + 7*18 + 6*4 = 336

export const PADDLE_W = 84;
export const PADDLE_H = 14;
export const PADDLE_Y = 532; // visual contact 532..546, above decoupled thumb rail
export const PADDLE_SPEED = 420;

export const RAIL_Y = 562;
export const RAIL_H = 62; // 562..624 <= 640, >= 44px WCAG 2.2 AAA

export const BALL_R = 6.5;
export const BASE_SPEED = 295;
export const MAX_SPEED = 430;
export const MIN_VY_RATIO = 0.25; // ~14.5 deg minimum vertical ratio (anti-horizontal loop)

export const FIXED_DT = 1 / 120;
export const SUBSTEPS = 2;
export const MAX_FRAME_DT = 0.05;

export const INITIAL_LIVES = 3;

export const PRISM_BREAKER_MODES = Object.freeze({
  easy: Object.freeze({
    id: "easy",
    label: "輕鬆",
    paddleW: 102,
    baseSpeed: 245,
    maxSpeed: 355,
    stageSpeedStep: 12,
    initialLives: 4,
    armorBase: 0.08,
    armorStep: 0.04,
    armorMax: 0.28,
    scoreMult: 0.85,
  }),
  standard: Object.freeze({
    id: "standard",
    label: "標準",
    paddleW: PADDLE_W,
    baseSpeed: BASE_SPEED,
    maxSpeed: MAX_SPEED,
    stageSpeedStep: 18,
    initialLives: INITIAL_LIVES,
    armorBase: 0.14,
    armorStep: 0.06,
    armorMax: 0.45,
    scoreMult: 1.0,
  }),
  challenge: Object.freeze({
    id: "challenge",
    label: "挑戰",
    paddleW: 68,
    baseSpeed: 345,
    maxSpeed: 500,
    stageSpeedStep: 24,
    initialLives: 2,
    armorBase: 0.22,
    armorStep: 0.08,
    armorMax: 0.6,
    scoreMult: 1.35,
  }),
});

export function normalizeDifficulty(mode) {
  if (mode === "easy" || mode === "challenge") return mode;
  return "standard";
}

export const STATUS_SERVE = 0;
export const STATUS_PLAY = 1;
export const STATUS_PAUSED = 2;
export const STATUS_OVER = 3;

export const EVT_LAUNCH = 1;
export const EVT_WALL = 2;
export const EVT_PADDLE = 3;
export const EVT_BRICK_HIT = 4;
export const EVT_BRICK_BREAK = 5;
export const EVT_STAGE_CLEAR = 6;
export const EVT_LIFE_LOST = 7;
export const EVT_GAME_OVER = 8;

const MAX_EVENTS = 24;

function createMulberry32(seed) {
  let a = seed >>> 0;
  return function nextRand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class PrismBreakerEngine {
  constructor({ seed = 2026, difficulty = "standard" } = {}) {
    this.baseSeed = seed >>> 0;
    this.rng = createMulberry32(this.baseSeed);
    this.difficulty = normalizeDifficulty(difficulty);
    this.modeConfig = PRISM_BREAKER_MODES[this.difficulty];
    this.paddleW = this.modeConfig.paddleW;
    this.maxLives = this.modeConfig.initialLives;

    // Zero-GC pre-allocated TypedArrays
    this.brickHp = new Uint8Array(MAX_BRICKS);
    this.brickMaxHp = new Uint8Array(MAX_BRICKS);
    this.brickColor = new Uint8Array(MAX_BRICKS);
    this.brickFlash = new Float32Array(MAX_BRICKS);

    // Event ring buffer
    this.evtType = new Uint8Array(MAX_EVENTS);
    this.evtA = new Int32Array(MAX_EVENTS);
    this.evtB = new Int32Array(MAX_EVENTS);
    this.evtCount = 0;

    this.score = 0;
    this.stage = 1;
    this.lives = this.maxLives;
    this.combo = 0;
    this.maxCombo = 0;
    this.bricksLeft = 0;
    this.status = STATUS_SERVE;
    this.prevActiveStatus = STATUS_SERVE;

    this.paddleX = WORLD_W * 0.5;
    this.paddleVelX = 0;
    this.targetPaddleX = WORLD_W * 0.5;
    this.hasPointerTarget = false;

    this.ballX = WORLD_W * 0.5;
    this.ballY = PADDLE_Y - BALL_R - 1;
    this.ballVx = 0;
    this.ballVy = 0;
    this.ballSpeed = this.modeConfig.baseSpeed;
    this.serveAngle = -Math.PI * 0.5 + 0.24;

    this.accumDt = 0;
    this.elapsedSec = 0;
    this.noBrickHitSec = 0;

    this.reset(this.baseSeed);
  }

  setDifficulty(mode, seed = this.baseSeed) {
    this.difficulty = normalizeDifficulty(mode);
    this.modeConfig = PRISM_BREAKER_MODES[this.difficulty];
    this.paddleW = this.modeConfig.paddleW;
    this.maxLives = this.modeConfig.initialLives;
    this.reset(seed);
  }

  clearEvents() {
    this.evtCount = 0;
  }

  _emit(type, a = 0, b = 0) {
    if (this.evtCount < MAX_EVENTS) {
      const idx = this.evtCount++;
      this.evtType[idx] = type;
      this.evtA[idx] = a;
      this.evtB[idx] = b;
    }
  }

  reset(seed = this.baseSeed) {
    this.baseSeed = seed >>> 0;
    this.rng = createMulberry32(this.baseSeed);
    this.score = 0;
    this.stage = 1;
    this.lives = this.maxLives;
    this.combo = 0;
    this.maxCombo = 0;
    this.accumDt = 0;
    this.elapsedSec = 0;
    this.noBrickHitSec = 0;
    this.paddleX = WORLD_W * 0.5;
    this.targetPaddleX = WORLD_W * 0.5;
    this.paddleVelX = 0;
    this.hasPointerTarget = false;
    this.clearEvents();
    this._buildStage(1);
    this._dockBall();
  }

  _buildStage(stageNum) {
    this.brickHp.fill(0);
    this.brickMaxHp.fill(0);
    this.brickColor.fill(0);
    this.brickFlash.fill(0);

    const cfg = this.modeConfig;
    const pattern = (stageNum - 1) % 5;
    const armorChance = Math.min(cfg.armorMax, cfg.armorBase + (stageNum - 1) * cfg.armorStep);
    let count = 0;

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        let present = false;
        if (pattern === 0) {
          // Classic solid upper 5 rows
          present = r < 5;
        } else if (pattern === 1) {
          // Chevron / V formation
          const dist = Math.abs(c - 3.5);
          present = (r < 6 && (r + Math.floor(dist)) % 2 === 0) || r === 0;
        } else if (pattern === 2) {
          // Twin towers with center gap
          present = r < 6 && ((c !== 3 && c !== 4) || r === 0 || r === 5);
        } else if (pattern === 3) {
          // Diamond prism
          const d = Math.abs(r - 3) + Math.abs(c - 3.5);
          present = d <= 4.5;
        } else {
          // Fortress checkerboard + full top crown
          present = r === 0 || r === 1 || (r < 6 && (r + c) % 2 === 0);
        }

        if (!present) continue;
        const idx = r * COLS + c;
        const isArmored = r === 0 ? stageNum >= 2 : this.rng() < armorChance;
        const hp = isArmored ? 2 : 1;
        this.brickHp[idx] = hp;
        this.brickMaxHp[idx] = hp;
        this.brickColor[idx] = r % 4;
        count += 1;
      }
    }

    // Safety fallback: guarantee at least 8 bricks
    if (count === 0) {
      for (let c = 0; c < COLS; c++) {
        this.brickHp[c] = 1;
        this.brickMaxHp[c] = 1;
        this.brickColor[c] = 0;
        count += 1;
      }
    }

    this.bricksLeft = count;
    this.ballSpeed = Math.min(cfg.maxSpeed, cfg.baseSpeed + (stageNum - 1) * cfg.stageSpeedStep);
  }

  _dockBall() {
    this.status = STATUS_SERVE;
    this.prevActiveStatus = STATUS_SERVE;
    this.combo = 0;
    this.noBrickHitSec = 0;
    this.ballX = this.paddleX;
    this.ballY = PADDLE_Y - BALL_R - 1;
    this.ballVx = 0;
    this.ballVy = 0;
    const dir = this.rng() < 0.5 ? -1 : 1;
    this.serveAngle = -Math.PI * 0.5 + dir * (0.22 + this.rng() * 0.16);
  }

  setPaused(paused) {
    if (paused) {
      if (this.status === STATUS_PLAY || this.status === STATUS_SERVE) {
        this.prevActiveStatus = this.status;
        this.status = STATUS_PAUSED;
      }
      return;
    }
    if (this.status === STATUS_PAUSED) {
      this.status = this.prevActiveStatus === STATUS_PLAY ? STATUS_PLAY : STATUS_SERVE;
    }
  }

  setPaddleTargetX(worldX) {
    if (!Number.isFinite(worldX)) return;
    const half = this.paddleW * 0.5;
    this.targetPaddleX = Math.max(ARENA_X + half, Math.min(ARENA_RIGHT - half, worldX));
    this.hasPointerTarget = true;
  }

  clearPointerTarget() {
    this.hasPointerTarget = false;
  }

  launch() {
    if (this.status !== STATUS_SERVE) return false;
    this.status = STATUS_PLAY;
    this.prevActiveStatus = STATUS_PLAY;
    this.ballVx = Math.cos(this.serveAngle) * this.ballSpeed;
    this.ballVy = Math.sin(this.serveAngle) * this.ballSpeed;
    this._enforceMinVerticalSpeed();
    this._emit(EVT_LAUNCH, Math.round(this.ballX), Math.round(this.ballY));
    return true;
  }

  _enforceMinVerticalSpeed() {
    const speed = Math.hypot(this.ballVx, this.ballVy) || this.ballSpeed;
    const minVy = speed * MIN_VY_RATIO;
    if (Math.abs(this.ballVy) < minVy) {
      const signY = this.ballVy >= 0 ? 1 : -1;
      const signX = this.ballVx >= 0 ? 1 : -1;
      this.ballVy = signY * minVy;
      this.ballVx = signX * Math.sqrt(Math.max(0, speed * speed - minVy * minVy));
    }
    // Re-normalize to exact target speed
    const cur = Math.hypot(this.ballVx, this.ballVy) || 1;
    this.ballVx = (this.ballVx / cur) * this.ballSpeed;
    this.ballVy = (this.ballVy / cur) * this.ballSpeed;
  }

  _brickRectX(col) {
    return ARENA_X + col * (BRICK_W + BRICK_GAP);
  }

  _brickRectY(row) {
    return BRICK_TOP + row * (BRICK_H + BRICK_GAP);
  }

  step(rawDt, keyDir = 0) {
    if (!Number.isFinite(rawDt) || rawDt <= 0) return;
    if (this.status === STATUS_PAUSED || this.status === STATUS_OVER) return;

    const dt = Math.min(rawDt, MAX_FRAME_DT);
    this.accumDt += dt;
    let steps = 0;

    while (this.accumDt >= FIXED_DT - 1e-9 && steps < 8) {
      this._fixedTick(FIXED_DT, keyDir);
      this.accumDt -= FIXED_DT;
      if (this.accumDt < 0) this.accumDt = 0;
      steps += 1;
      if (this.status === STATUS_OVER || this.status === STATUS_PAUSED) break;
    }
  }

  _fixedTick(dt, keyDir) {
    this.elapsedSec += dt;

    // Decay brick hit flashes
    for (let i = 0; i < MAX_BRICKS; i++) {
      if (this.brickFlash[i] > 0) {
        this.brickFlash[i] = Math.max(0, this.brickFlash[i] - dt * 6);
      }
    }

    // Update paddle horizontally
    const half = this.paddleW * 0.5;
    const prevPaddleX = this.paddleX;
    if (keyDir !== 0) {
      this.hasPointerTarget = false;
      this.paddleX += keyDir * PADDLE_SPEED * dt;
    } else if (this.hasPointerTarget) {
      const diff = this.targetPaddleX - this.paddleX;
      const maxMove = 960 * dt;
      if (Math.abs(diff) <= maxMove) this.paddleX = this.targetPaddleX;
      else this.paddleX += Math.sign(diff) * maxMove;
    }
    this.paddleX = Math.max(ARENA_X + half, Math.min(ARENA_RIGHT - half, this.paddleX));
    this.paddleVelX = (this.paddleX - prevPaddleX) / dt;

    if (this.status === STATUS_SERVE) {
      this.ballX = this.paddleX;
      this.ballY = PADDLE_Y - BALL_R - 1;
      return;
    }

    this.noBrickHitSec += dt;

    // Sub-stepped ball physics (zero tunneling)
    const subDt = dt / SUBSTEPS;
    for (let s = 0; s < SUBSTEPS; s++) {
      if (this.status !== STATUS_PLAY) break;
      this._substepBall(subDt);
    }
  }

  _substepBall(subDt) {
    this.ballX += this.ballVx * subDt;
    this.ballY += this.ballVy * subDt;

    // Left / right walls
    if (this.ballX - BALL_R < ARENA_X) {
      this.ballX = ARENA_X + BALL_R;
      this.ballVx = Math.abs(this.ballVx);
      this._enforceMinVerticalSpeed();
      this._emit(EVT_WALL, Math.round(this.ballX), Math.round(this.ballY));
    } else if (this.ballX + BALL_R > ARENA_RIGHT) {
      this.ballX = ARENA_RIGHT - BALL_R;
      this.ballVx = -Math.abs(this.ballVx);
      this._enforceMinVerticalSpeed();
      this._emit(EVT_WALL, Math.round(this.ballX), Math.round(this.ballY));
    }

    // Top wall (strictly >= ARENA_TOP >= 166)
    if (this.ballY - BALL_R < ARENA_TOP) {
      this.ballY = ARENA_TOP + BALL_R;
      this.ballVy = Math.abs(this.ballVy);
      this._enforceMinVerticalSpeed();
      this._emit(EVT_WALL, Math.round(this.ballX), Math.round(this.ballY));
    }

    // Paddle collision (only when descending)
    const halfW = this.paddleW * 0.5;
    const pLeft = this.paddleX - halfW;
    const pRight = this.paddleX + halfW;
    if (
      this.ballVy > 0 &&
      this.ballY + BALL_R >= PADDLE_Y &&
      this.ballY - BALL_R <= PADDLE_Y + PADDLE_H &&
      this.ballX + BALL_R >= pLeft &&
      this.ballX - BALL_R <= pRight
    ) {
      this.ballY = PADDLE_Y - BALL_R;
      const offset = Math.max(-1, Math.min(1, (this.ballX - this.paddleX) / halfW));
      // Map offset to ±62 degrees from straight up, plus subtle paddle english
      let angle = -Math.PI * 0.5 + offset * 1.08 + Math.max(-0.12, Math.min(0.12, this.paddleVelX * 0.00025));
      angle = Math.max(-Math.PI + 0.36, Math.min(-0.36, angle));

      // Gentle endgame anti-stall assist if <= 2 bricks left for >= 6s
      if (this.bricksLeft <= 2 && this.noBrickHitSec >= 6.0) {
        for (let i = 0; i < MAX_BRICKS; i++) {
          if (this.brickHp[i] > 0) {
            const r = (i / COLS) | 0;
            const c = i - r * COLS;
            const tx = this._brickRectX(c) + BRICK_W * 0.5;
            const ty = this._brickRectY(r) + BRICK_H * 0.5;
            const aim = Math.atan2(ty - this.ballY, tx - this.ballX);
            if (aim < -0.35 && aim > -Math.PI + 0.35) {
              angle = angle * 0.55 + aim * 0.45;
            }
            break;
          }
        }
      }

      this.ballVx = Math.cos(angle) * this.ballSpeed;
      this.ballVy = Math.sin(angle) * this.ballSpeed;
      this._enforceMinVerticalSpeed();
      this.combo = 0;
      this._emit(EVT_PADDLE, Math.round(this.ballX), PADDLE_Y);
    }

    // Brick collision: at most ONE brick hit per substep (prevents seam double-scoring)
    let hitIdx = -1;
    let bestDistSq = Infinity;
    let hitNearestX = 0;
    let hitNearestY = 0;

    for (let i = 0; i < MAX_BRICKS; i++) {
      if (this.brickHp[i] === 0) continue;
      const r = (i / COLS) | 0;
      const c = i - r * COLS;
      const bx = this._brickRectX(c);
      const by = this._brickRectY(r);
      const nx = Math.max(bx, Math.min(this.ballX, bx + BRICK_W));
      const ny = Math.max(by, Math.min(this.ballY, by + BRICK_H));
      const dx = this.ballX - nx;
      const dy = this.ballY - ny;
      const d2 = dx * dx + dy * dy;
      if (d2 <= BALL_R * BALL_R && d2 < bestDistSq) {
        bestDistSq = d2;
        hitIdx = i;
        hitNearestX = nx;
        hitNearestY = ny;
      }
    }

    if (hitIdx >= 0) {
      const dx = this.ballX - hitNearestX;
      const dy = this.ballY - hitNearestY;
      if (Math.abs(dx) > Math.abs(dy)) {
        this.ballVx = dx >= 0 ? Math.abs(this.ballVx) : -Math.abs(this.ballVx);
      } else {
        this.ballVy = dy >= 0 ? Math.abs(this.ballVy) : -Math.abs(this.ballVy);
      }
      this._enforceMinVerticalSpeed();
      this.noBrickHitSec = 0;

      this.brickHp[hitIdx] -= 1;
      this.brickFlash[hitIdx] = 1;

      const cfg = this.modeConfig;
      if (this.brickHp[hitIdx] === 0) {
        this.bricksLeft -= 1;
        this.combo += 1;
        if (this.combo > this.maxCombo) this.maxCombo = this.combo;
        const mult = Math.min(8, this.combo);
        const pts = Math.round((this.brickMaxHp[hitIdx] >= 2 ? 80 : 50) * mult * cfg.scoreMult);
        this.score += pts;
        this._emit(EVT_BRICK_BREAK, hitIdx, this.combo);

        // Mild speed ramp as bricks clear
        this.ballSpeed = Math.min(cfg.maxSpeed, this.ballSpeed + 1.4);
        this._enforceMinVerticalSpeed();

        if (this.bricksLeft <= 0) {
          const clearBonus = Math.round((500 + this.lives * 150) * cfg.scoreMult);
          this.score += clearBonus;
          this.stage += 1;
          this._emit(EVT_STAGE_CLEAR, this.stage, clearBonus);
          this._buildStage(this.stage);
          this._dockBall();
          return;
        }
      } else {
        this.score += Math.round(20 * cfg.scoreMult);
        this._emit(EVT_BRICK_HIT, hitIdx, this.brickHp[hitIdx]);
      }
    }

    // Bottom miss (life lost)
    if (this.ballY - BALL_R > ARENA_BOTTOM) {
      this.lives -= 1;
      this.combo = 0;
      if (this.lives <= 0) {
        this.lives = 0;
        this.status = STATUS_OVER;
        this._emit(EVT_GAME_OVER, this.score, this.stage);
      } else {
        this._emit(EVT_LIFE_LOST, this.lives, 0);
        this._dockBall();
      }
    }
  }
}
