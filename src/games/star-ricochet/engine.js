/**
 * Dream 2.0 — STAR RICOCHET Pure ESM Headless Engine (v2.6.0)
 * Zero DOM dependencies, zero-GC fixed TypedArray SoA pools, deterministic PRNG,
 * 4-substep ball-brick AABB collision, anti-horizontal-stall safeguard,
 * auto speed-up, one-tap ball recall, and All-Clear bonuses.
 */

export const WORLD_W = 360;
export const WORLD_H = 560;
export const COLS = 6;
export const ROWS = 8;
export const GRID_CELLS = COLS * ROWS;
export const CELL_W = WORLD_W / COLS;
export const CELL_H = 54;
export const GRID_TOP = 36;
export const LAUNCH_Y = WORLD_H - 18;
export const BALL_R = 7;
export const BALL_SPEED = 560;
export const FIRE_INTERVAL = 0.065;
export const SUBSTEPS = 4;
export const MAX_BALLS = 64;
export const MAX_EVENTS = 64;

export const MIN_ELEV_RAD = (12 * Math.PI) / 180;
export const MIN_AIM_ANGLE = -Math.PI + MIN_ELEV_RAD;
export const MAX_AIM_ANGLE = -MIN_ELEV_RAD;

export const KIND_EMPTY = 0;
export const KIND_BRICK = 1;
export const KIND_PLUS_BALL = 2;
export const KIND_GOLD = 3;

export const STATE_AIM = 0;
export const STATE_SHOOTING = 1;
export const STATE_GAME_OVER = 2;

export const EVT_NONE = 0;
export const EVT_BRICK_HIT = 1;
export const EVT_BRICK_BREAK = 2;
export const EVT_PLUS_BALL = 3;
export const EVT_WAVE_CLEAR = 4;
export const EVT_ALL_CLEAR = 5;
export const EVT_GAME_OVER = 6;

export function makeMulberry32(seed) {
  let a = seed >>> 0 || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clampAimAngle(rad) {
  if (!Number.isFinite(rad)) return -Math.PI * 0.5;
  if (rad < MIN_AIM_ANGLE) return MIN_AIM_ANGLE;
  if (rad > MAX_AIM_ANGLE) return MAX_AIM_ANGLE;
  return rad;
}

export class StarRicochetEngine {
  constructor(rng = Math.random) {
    this._rng = typeof rng === "function" ? rng : Math.random;

    // Fixed TypedArray SoA pools (allocated once, zero GC across resets)
    this.brickHp = new Uint16Array(GRID_CELLS);
    this.brickMaxHp = new Uint16Array(GRID_CELLS);
    this.brickKind = new Uint8Array(GRID_CELLS);
    this.brickFlash = new Float32Array(GRID_CELLS);

    this.ballActive = new Uint8Array(MAX_BALLS);
    this.ballX = new Float32Array(MAX_BALLS);
    this.ballY = new Float32Array(MAX_BALLS);
    this.ballVx = new Float32Array(MAX_BALLS);
    this.ballVy = new Float32Array(MAX_BALLS);
    this.ballWallBounces = new Uint8Array(MAX_BALLS);

    this.evtType = new Uint8Array(MAX_EVENTS);
    this.evtX = new Float32Array(MAX_EVENTS);
    this.evtY = new Float32Array(MAX_EVENTS);
    this.evtVal = new Int32Array(MAX_EVENTS);
    this.evtCount = 0;

    this.reset(this._rng);
  }

  reset(nextRng = null) {
    if (typeof nextRng === "function") this._rng = nextRng;

    this.brickHp.fill(0);
    this.brickMaxHp.fill(0);
    this.brickKind.fill(KIND_EMPTY);
    this.brickFlash.fill(0);

    this.ballActive.fill(0);
    this.ballX.fill(0);
    this.ballY.fill(0);
    this.ballVx.fill(0);
    this.ballVy.fill(0);
    this.ballWallBounces.fill(0);
    this.evtCount = 0;

    this.state = STATE_AIM;
    this.paused = false;
    this.wave = 1;
    this.score = 0;
    this.totalBalls = 3;
    this.pendingExtraBalls = 0;
    this.launchX = WORLD_W * 0.5;
    this.nextLaunchX = -1;
    this.aimAngle = -Math.PI * 0.5;
    this.aimHitBrickIdx = -1;

    this.ballsToFire = 0;
    this.fireTimer = 0;
    this.activeBallCount = 0;
    this.roundElapsed = 0;
    this.turnHits = 0;
    this.maxChain = 0;
    this.bricksBroken = 0;
    this.allClears = 0;
    this.shotsFired = 0;

    // Seed initial gentle row at row 1 for immediate 3-second action
    this._spawnTopRow(1);
    this._shiftRowsDown();
  }

  clearEvents() {
    this.evtCount = 0;
  }

  _pushEvent(type, x, y, val = 0) {
    if (this.evtCount >= MAX_EVENTS) return;
    const idx = this.evtCount++;
    this.evtType[idx] = type;
    this.evtX[idx] = x;
    this.evtY[idx] = y;
    this.evtVal[idx] = val;
  }

  setAimAngle(rad) {
    this.aimAngle = clampAimAngle(rad);
    return this.aimAngle;
  }

  setAimToward(tx, ty) {
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) return false;
    const dx = tx - this.launchX;
    const dy = ty - LAUNCH_Y;
    if (dy >= -10) return false; // Below launch line -> cancel zone
    const rad = Math.atan2(dy, dx);
    this.aimAngle = clampAimAngle(rad);
    return true;
  }

  getSpeedMultiplier() {
    if (this.state !== STATE_SHOOTING) return 1;
    if (this.roundElapsed >= 8.5) return 3;
    if (this.roundElapsed >= 4.5) return 2;
    return 1;
  }

  launch(angleRad = null) {
    if (this.paused || this.state !== STATE_AIM) return false;
    if (angleRad !== null) this.aimAngle = clampAimAngle(angleRad);

    this.state = STATE_SHOOTING;
    this.ballsToFire = Math.min(MAX_BALLS, Math.max(1, this.totalBalls));
    this.fireTimer = 0;
    this.activeBallCount = 0;
    this.nextLaunchX = -1;
    this.roundElapsed = 0;
    this.turnHits = 0;
    this.shotsFired += 1;
    this._fireOneBall();
    return true;
  }

  recallBalls() {
    if (this.paused || this.state !== STATE_SHOOTING) return false;
    this.ballsToFire = 0;
    for (let i = 0; i < MAX_BALLS; i++) {
      if (this.ballActive[i]) {
        if (this.nextLaunchX < 0) {
          this.nextLaunchX = Math.max(BALL_R + 12, Math.min(WORLD_W - BALL_R - 12, this.ballX[i]));
        }
        this.ballActive[i] = 0;
      }
    }
    this.activeBallCount = 0;
    this._finishTurn();
    return true;
  }

  _fireOneBall() {
    if (this.ballsToFire <= 0) return false;
    for (let i = 0; i < MAX_BALLS; i++) {
      if (!this.ballActive[i]) {
        this.ballActive[i] = 1;
        this.ballX[i] = this.launchX;
        this.ballY[i] = LAUNCH_Y;
        this.ballVx[i] = Math.cos(this.aimAngle) * BALL_SPEED;
        this.ballVy[i] = Math.sin(this.aimAngle) * BALL_SPEED;
        this.ballWallBounces[i] = 0;
        this.ballsToFire -= 1;
        this.activeBallCount += 1;
        return true;
      }
    }
    this.ballsToFire = 0;
    return false;
  }

  _hasSolidBricks() {
    for (let i = 0; i < GRID_CELLS; i++) {
      const k = this.brickKind[i];
      if ((k === KIND_BRICK || k === KIND_GOLD) && this.brickHp[i] > 0) return true;
    }
    return false;
  }

  _spawnTopRow(waveNum) {
    // Clear row 0 first
    for (let c = 0; c < COLS; c++) {
      this.brickKind[c] = KIND_EMPTY;
      this.brickHp[c] = 0;
      this.brickMaxHp[c] = 0;
      this.brickFlash[c] = 0;
    }

    // Guarantee at least one +1 ball pickup every wave until near MAX_BALLS
    const plusCol = this.totalBalls + this.pendingExtraBalls < MAX_BALLS
      ? Math.floor(this._rng() * COLS)
      : -1;

    let bricksPlaced = 0;
    const baseHp = waveNum <= 2 ? waveNum : Math.max(2, Math.round(waveNum * 1.15));
    const fillChance = waveNum <= 2 ? 0.55 : Math.min(0.76, 0.52 + waveNum * 0.014);

    for (let c = 0; c < COLS; c++) {
      if (c === plusCol) {
        this.brickKind[c] = KIND_PLUS_BALL;
        this.brickHp[c] = 1;
        this.brickMaxHp[c] = 1;
        continue;
      }
      if (this._rng() < fillChance) {
        const isGold = waveNum >= 2 && this._rng() < 0.16;
        const hpJitter = waveNum <= 2 ? 0 : Math.floor(this._rng() * Math.max(1, Math.floor(waveNum * 0.35)));
        const hp = Math.min(999, Math.max(1, baseHp + hpJitter));
        this.brickKind[c] = isGold ? KIND_GOLD : KIND_BRICK;
        this.brickHp[c] = hp;
        this.brickMaxHp[c] = hp;
        bricksPlaced += 1;
      }
    }

    // Guarantee at least 2 bricks in the wave
    if (bricksPlaced < 2) {
      for (let c = 0; c < COLS && bricksPlaced < 2; c++) {
        if (this.brickKind[c] === KIND_EMPTY) {
          this.brickKind[c] = KIND_BRICK;
          this.brickHp[c] = baseHp;
          this.brickMaxHp[c] = baseHp;
          bricksPlaced += 1;
        }
      }
    }
  }

  _shiftRowsDown() {
    // Move rows bottom-up: row r-1 -> row r
    for (let r = ROWS - 1; r >= 1; r--) {
      const dstOff = r * COLS;
      const srcOff = (r - 1) * COLS;
      for (let c = 0; c < COLS; c++) {
        this.brickKind[dstOff + c] = this.brickKind[srcOff + c];
        this.brickHp[dstOff + c] = this.brickHp[srcOff + c];
        this.brickMaxHp[dstOff + c] = this.brickMaxHp[srcOff + c];
        this.brickFlash[dstOff + c] = this.brickFlash[srcOff + c];
      }
    }
    for (let c = 0; c < COLS; c++) {
      this.brickKind[c] = KIND_EMPTY;
      this.brickHp[c] = 0;
      this.brickMaxHp[c] = 0;
      this.brickFlash[c] = 0;
    }

    // Check danger row (bottom row = ROWS - 1)
    const dangerOff = (ROWS - 1) * COLS;
    let gameOver = false;
    for (let c = 0; c < COLS; c++) {
      const k = this.brickKind[dangerOff + c];
      if (k === KIND_PLUS_BALL) {
        // Pickups reaching bottom harmlessly vanish
        this.brickKind[dangerOff + c] = KIND_EMPTY;
        this.brickHp[dangerOff + c] = 0;
      } else if ((k === KIND_BRICK || k === KIND_GOLD) && this.brickHp[dangerOff + c] > 0) {
        gameOver = true;
      }
    }
    return gameOver;
  }

  _finishTurn() {
    if (this.nextLaunchX >= 0) {
      this.launchX = Math.max(BALL_R + 12, Math.min(WORLD_W - BALL_R - 12, this.nextLaunchX));
    }
    this.nextLaunchX = -1;

    if (this.pendingExtraBalls > 0) {
      this.totalBalls = Math.min(MAX_BALLS, this.totalBalls + this.pendingExtraBalls);
      this.pendingExtraBalls = 0;
    }

    if (this.turnHits > this.maxChain) {
      this.maxChain = this.turnHits;
    }

    // Check All-Clear bonus before advancing wave
    if (!this._hasSolidBricks()) {
      this.allClears += 1;
      const bonus = 150 + this.wave * 35;
      this.score += bonus;
      this._pushEvent(EVT_ALL_CLEAR, WORLD_W * 0.5, WORLD_H * 0.42, bonus);
    }

    this.wave += 1;
    this._pushEvent(EVT_WAVE_CLEAR, this.launchX, LAUNCH_Y - 24, this.wave);

    this._spawnTopRow(this.wave);
    const hitBottom = this._shiftRowsDown();
    if (hitBottom) {
      this.state = STATE_GAME_OVER;
      this._pushEvent(EVT_GAME_OVER, WORLD_W * 0.5, WORLD_H * 0.5, this.score);
    } else {
      this.state = STATE_AIM;
    }
  }

  step(dt) {
    if (this.paused || this.state === STATE_GAME_OVER) return;
    if (!Number.isFinite(dt) || dt <= 0) return;
    const clampedDt = Math.min(0.05, dt);

    // Decay brick hit flash timers
    for (let i = 0; i < GRID_CELLS; i++) {
      if (this.brickFlash[i] > 0) {
        this.brickFlash[i] = Math.max(0, this.brickFlash[i] - clampedDt * 5.5);
      }
    }

    if (this.state !== STATE_SHOOTING) return;

    this.roundElapsed += clampedDt;
    const speedMult = this.getSpeedMultiplier();
    const simDt = clampedDt * speedMult;

    // Staggered multi-ball launching
    if (this.ballsToFire > 0) {
      this.fireTimer += simDt;
      while (this.ballsToFire > 0 && this.fireTimer >= FIRE_INTERVAL) {
        this.fireTimer -= FIRE_INTERVAL;
        this._fireOneBall();
      }
    }

    const subDt = simDt / SUBSTEPS;
    const minVy = BALL_SPEED * 0.14;

    for (let s = 0; s < SUBSTEPS; s++) {
      for (let i = 0; i < MAX_BALLS; i++) {
        if (!this.ballActive[i]) continue;

        let bx = this.ballX[i] + this.ballVx[i] * subDt;
        let by = this.ballY[i] + this.ballVy[i] * subDt;
        let vx = this.ballVx[i];
        let vy = this.ballVy[i];

        // Left / right walls
        if (bx - BALL_R < 0) {
          bx = BALL_R;
          vx = Math.abs(vx);
          this.ballWallBounces[i] = Math.min(255, this.ballWallBounces[i] + 1);
        } else if (bx + BALL_R > WORLD_W) {
          bx = WORLD_W - BALL_R;
          vx = -Math.abs(vx);
          this.ballWallBounces[i] = Math.min(255, this.ballWallBounces[i] + 1);
        }

        // Ceiling
        if (by - BALL_R < GRID_TOP) {
          by = GRID_TOP + BALL_R;
          vy = Math.abs(vy);
        }

        // Anti-horizontal-stall safeguard
        if (this.ballWallBounces[i] >= 6 || Math.abs(vy) < minVy) {
          vy = vy >= 0 ? Math.max(minVy, vy + BALL_SPEED * 0.22) : Math.min(-minVy, vy - BALL_SPEED * 0.12);
          if (this.ballWallBounces[i] >= 6) {
            vy = Math.abs(vy) + BALL_SPEED * 0.24;
            this.ballWallBounces[i] = 0;
          }
          const mag = Math.hypot(vx, vy) || 1;
          vx = (vx / mag) * BALL_SPEED;
          vy = (vy / mag) * BALL_SPEED;
        }

        // Floor -> ball returns
        if (by + BALL_R >= WORLD_H) {
          this.ballActive[i] = 0;
          this.activeBallCount = Math.max(0, this.activeBallCount - 1);
          if (this.nextLaunchX < 0) {
            this.nextLaunchX = Math.max(BALL_R + 12, Math.min(WORLD_W - BALL_R - 12, bx));
          }
          continue;
        }

        // Check nearby grid cells for brick & +1 orb collision
        const minCol = Math.max(0, Math.floor((bx - BALL_R) / CELL_W));
        const maxCol = Math.min(COLS - 1, Math.floor((bx + BALL_R) / CELL_W));
        const minRow = Math.max(0, Math.floor((by - BALL_R - GRID_TOP) / CELL_H));
        const maxRow = Math.min(ROWS - 1, Math.floor((by + BALL_R - GRID_TOP) / CELL_H));

        for (let r = minRow; r <= maxRow; r++) {
          const rowOff = r * COLS;
          const ry = GRID_TOP + r * CELL_H + 3;
          const rh = CELL_H - 6;
          for (let c = minCol; c <= maxCol; c++) {
            const idx = rowOff + c;
            const kind = this.brickKind[idx];
            if (kind === KIND_EMPTY) continue;

            const rx = c * CELL_W + 3;
            const rw = CELL_W - 6;

            if (kind === KIND_PLUS_BALL) {
              const ox = rx + rw * 0.5;
              const oy = ry + rh * 0.5;
              const distSq = (bx - ox) * (bx - ox) + (by - oy) * (by - oy);
              const pickupR = BALL_R + 13;
              if (distSq <= pickupR * pickupR) {
                this.brickKind[idx] = KIND_EMPTY;
                this.brickHp[idx] = 0;
                this.pendingExtraBalls += 1;
                this.score += 25;
                this._pushEvent(EVT_PLUS_BALL, ox, oy, this.totalBalls + this.pendingExtraBalls);
              }
              continue;
            }

            // Circle vs AABB collision
            const cx = bx < rx ? rx : bx > rx + rw ? rx + rw : bx;
            const cy = by < ry ? ry : by > ry + rh ? ry + rh : by;
            const dx = bx - cx;
            const dy = by - cy;
            const distSq = dx * dx + dy * dy;

            if (distSq < BALL_R * BALL_R) {
              const dist = Math.sqrt(distSq);
              if (dist > 1e-5) {
                const overlap = BALL_R - dist;
                if (Math.abs(dx) > Math.abs(dy)) {
                  bx += (dx > 0 ? 1 : -1) * overlap;
                  vx = dx > 0 ? Math.abs(vx) : -Math.abs(vx);
                } else {
                  by += (dy > 0 ? 1 : -1) * overlap;
                  vy = dy > 0 ? Math.abs(vy) : -Math.abs(vy);
                }
              } else {
                vy = -vy;
              }

              this.ballWallBounces[i] = 0;
              this.turnHits += 1;
              this.brickFlash[idx] = 1;

              const mult = kind === KIND_GOLD ? 2 : 1;
              const chainMult = Math.min(4, 1 + Math.floor(this.turnHits / 15));
              this.score += 10 * mult * chainMult;

              if (this.brickHp[idx] > 1) {
                this.brickHp[idx] -= 1;
                this._pushEvent(EVT_BRICK_HIT, rx + rw * 0.5, ry + rh * 0.5, this.turnHits);
              } else {
                this.brickHp[idx] = 0;
                this.brickKind[idx] = KIND_EMPTY;
                this.bricksBroken += 1;
                this.score += 30 * mult * chainMult;
                this._pushEvent(EVT_BRICK_BREAK, rx + rw * 0.5, ry + rh * 0.5, kind);
              }
              break;
            }
          }
        }

        this.ballX[i] = bx;
        this.ballY[i] = by;
        this.ballVx[i] = vx;
        this.ballVy[i] = vy;
      }
    }

    if (this.ballsToFire === 0 && this.activeBallCount === 0) {
      this._finishTurn();
    }
  }

  /**
   * Computes a real 1-bounce laser preview (walls + ceiling + active brick AABBs)
   * into a reusable Float32Array(6): [x0, y0, x1, y1, x2, y2]. Zero allocations.
   * Sets this.aimHitBrickIdx to the first hit brick index (or -1 for wall/ceiling).
   */
  getAimPreview(outPts) {
    const x0 = this.launchX;
    const y0 = LAUNCH_Y;
    const dx = Math.cos(this.aimAngle);
    const dy = Math.sin(this.aimAngle);

    // 1. Distance to left/right wall and ceiling
    let tHit = 9999;
    let hitVertical = false;
    let hitBrickIdx = -1;

    if (dx < -1e-5) {
      const tL = (BALL_R - x0) / dx;
      if (tL > 0 && tL < tHit) {
        tHit = tL;
        hitVertical = true;
      }
    } else if (dx > 1e-5) {
      const tR = (WORLD_W - BALL_R - x0) / dx;
      if (tR > 0 && tR < tHit) {
        tHit = tR;
        hitVertical = true;
      }
    }
    if (dy < -1e-5) {
      const tTop = (GRID_TOP + BALL_R - y0) / dy;
      if (tTop > 0 && tTop < tHit) {
        tHit = tTop;
        hitVertical = false;
      }
    }

    // 2. Zero-GC slab ray-AABB intersection against active bricks (expanded by BALL_R)
    const hasDx = Math.abs(dx) > 1e-6;
    const hasDy = Math.abs(dy) > 1e-6;
    const invDx = hasDx ? 1 / dx : 0;
    const invDy = hasDy ? 1 / dy : 0;

    for (let r = 0; r < ROWS; r++) {
      const rowOff = r * COLS;
      const minY = GRID_TOP + r * CELL_H + 3 - BALL_R;
      const maxY = GRID_TOP + (r + 1) * CELL_H - 3 + BALL_R;

      let tyMin = -Infinity;
      let tyMax = Infinity;
      if (hasDy) {
        const t3 = (minY - y0) * invDy;
        const t4 = (maxY - y0) * invDy;
        tyMin = t3 < t4 ? t3 : t4;
        tyMax = t3 < t4 ? t4 : t3;
      } else if (y0 < minY || y0 > maxY) {
        continue;
      }
      if (tyMax < 0 || tyMin >= tHit) continue;

      for (let c = 0; c < COLS; c++) {
        const idx = rowOff + c;
        const kind = this.brickKind[idx];
        if (kind !== KIND_BRICK && kind !== KIND_GOLD) continue;

        const minX = c * CELL_W + 3 - BALL_R;
        const maxX = (c + 1) * CELL_W - 3 + BALL_R;

        let txMin = -Infinity;
        let txMax = Infinity;
        if (hasDx) {
          const t1 = (minX - x0) * invDx;
          const t2 = (maxX - x0) * invDx;
          txMin = t1 < t2 ? t1 : t2;
          txMax = t1 < t2 ? t2 : t1;
        } else if (x0 < minX || x0 > maxX) {
          continue;
        }

        const tEnter = txMin > tyMin ? txMin : tyMin;
        const tExit = txMax < tyMax ? txMax : tyMax;
        if (tExit >= 0 && tEnter > 0 && tEnter < tExit && tEnter < tHit) {
          tHit = tEnter;
          hitVertical = txMin > tyMin;
          hitBrickIdx = idx;
        }
      }
    }

    this.aimHitBrickIdx = hitBrickIdx;

    const x1 = x0 + dx * tHit;
    const y1 = y0 + dy * tHit;

    // 3. Reflected bounce preview segment clamped cleanly along true reflection ray
    const rdx = hitVertical ? -dx : dx;
    const rdy = hitVertical ? dy : -dy;
    let bounceLen = 135;
    if (rdx < -1e-5) {
      const tW = (BALL_R - x1) / rdx;
      if (tW >= 0 && tW < bounceLen) bounceLen = tW;
    } else if (rdx > 1e-5) {
      const tW = (WORLD_W - BALL_R - x1) / rdx;
      if (tW >= 0 && tW < bounceLen) bounceLen = tW;
    }
    if (rdy < -1e-5) {
      const tC = (GRID_TOP + BALL_R - y1) / rdy;
      if (tC >= 0 && tC < bounceLen) bounceLen = tC;
    } else if (rdy > 1e-5) {
      const tF = (LAUNCH_Y - y1) / rdy;
      if (tF >= 0 && tF < bounceLen) bounceLen = tF;
    }

    const x2 = x1 + rdx * bounceLen;
    const y2 = y1 + rdy * bounceLen;

    outPts[0] = x0;
    outPts[1] = y0;
    outPts[2] = x1;
    outPts[3] = y1;
    outPts[4] = x2;
    outPts[5] = y2;
    return outPts;
  }

  getSummary() {
    let rank = "C";
    if (this.score >= 8000 || this.wave >= 16) rank = "S";
    else if (this.score >= 3500 || this.wave >= 10) rank = "A";
    else if (this.score >= 1200 || this.wave >= 5) rank = "B";

    const accuracy = Math.min(100, Math.round((this.bricksBroken / Math.max(1, this.shotsFired * 2)) * 100));
    return {
      score: this.score,
      wave: this.wave,
      combo: this.maxChain,
      totalBalls: this.totalBalls,
      bricksBroken: this.bricksBroken,
      allClears: this.allClears,
      rank,
      accuracy,
    };
  }
}
