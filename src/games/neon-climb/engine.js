/**
 * Dream 2.0 — NEON CLIMB Engine (120Hz Endless Vertical Wrap-Around Jumper)
 * Zero external dependencies, zero-GC hot loop, swept top-edge 120Hz collision detection
 * (zero tunneling), mathematically guaranteed reachable platform generation (gap <= 0.76 * MAX_JUMP_H),
 * 3 dual-coded platform types (Solid / Moving / Fragile) + occasional Spring Pads,
 * deterministic platform PRNG strictly isolated from cosmetic particle Math.random(),
 * seamless left/right screen wrap-around, squash-and-stretch feedback, and Test 58 pause support.
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const SAFE_TOP = 166;

export const PLAYER_R = 13;
export const PLAT_W = 66;
export const PLAT_H = 12;

export const GRAVITY = 1280; // px/s^2
export const JUMP_VY = -575; // px/s -> max jump height = 575^2 / (2*1280) ≈ 129.1px
export const SPRING_VY = -920; // px/s -> super boost!
export const MAX_JUMP_H = (JUMP_VY * JUMP_VY) / (2 * GRAVITY); // ~129.1px
export const MOVE_SPEED = 290; // keyboard horizontal speed px/s

export const PLAT_SOLID = 0; // Solid cyan bar
export const PLAT_MOVING = 1; // Moving magenta bar with ◄ ► arrows
export const PLAT_FRAGILE = 2; // Fragile amber dashed bar (shatters on 1 bounce)

export const STATE_READY = 0;
export const STATE_PLAYING = 1;
export const STATE_PAUSED = 2;
export const STATE_OVER = 3;

// Event bitmask (zero-GC)
export const EVT_NONE = 0;
export const EVT_BOUNCE = 1 << 0;
export const EVT_SPRING = 1 << 1;
export const EVT_SHATTER = 1 << 2;
export const EVT_GAME_OVER = 1 << 3;
export const EVT_NEW_RECORD = 1 << 4;

export const MAX_PLATS = 28;
export const MAX_PARTICLES = 40;

function normalizeSeed(seed) {
  return (Math.trunc(seed) >>> 0) || 0x9e3779b9;
}

export class NeonClimbEngine {
  constructor(initialSeed = null) {
    this.rngState =
      typeof initialSeed === "number" && Number.isFinite(initialSeed)
        ? normalizeSeed(initialSeed)
        : ((Date.now() ^ 0x9e3779b9) >>> 0) || 1;
    this.state = STATE_READY;

    // Player kinematics (world space: y decreases as player climbs upward)
    this.px = WORLD_W * 0.5;
    this.py = 520;
    this.prevPy = 520;
    this.vx = 0;
    this.vy = JUMP_VY;
    this.squash = 0; // >0 squash on landing, <0 stretch on launch
    this.facing = 1;

    // Camera (top of viewport in world coordinates; decreases as player climbs)
    this.camY = 0;
    this.maxAltitude = 0; // highest altitude reached in pixels
    this.score = 0;
    this.combo = 0; // consecutive climbs / spring streaks
    this.bestCombo = 0;
    this.bestScoreRef = 0;
    this.passedBest = false;
    this.bounces = 0;
    this.springsHit = 0;
    this.events = EVT_NONE;

    // Highest generated platform Y (world coordinates, decreasing)
    this.highestPlatY = 560;
    this.lastPlatFragile = false;

    // Zero-GC Platform Pool
    this.platActive = new Uint8Array(MAX_PLATS);
    this.platX = new Float32Array(MAX_PLATS);
    this.platY = new Float32Array(MAX_PLATS);
    this.platW = new Float32Array(MAX_PLATS);
    this.platType = new Uint8Array(MAX_PLATS);
    this.platVx = new Float32Array(MAX_PLATS);
    this.platSpring = new Uint8Array(MAX_PLATS); // 1 if spring pad mounted on top
    this.platBounceT = new Float32Array(MAX_PLATS); // visual dip timer

    // Zero-GC Particle Pool
    this.partActive = new Uint8Array(MAX_PARTICLES);
    this.partX = new Float32Array(MAX_PARTICLES);
    this.partY = new Float32Array(MAX_PARTICLES);
    this.partVx = new Float32Array(MAX_PARTICLES);
    this.partVy = new Float32Array(MAX_PARTICLES);
    this.partLife = new Float32Array(MAX_PARTICLES);
    this.partMaxLife = new Float32Array(MAX_PARTICLES);
    this.partColorIdx = new Uint8Array(MAX_PARTICLES);

    this.reset(this.rngState);
  }

  _nextRand() {
    let x = this.rngState | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return this.rngState / 4294967296;
  }

  setBestScoreRef(best) {
    this.bestScoreRef = Math.max(0, Math.floor(best || 0));
  }

  reset(seed = null) {
    if (typeof seed === "number" && Number.isFinite(seed)) {
      this.rngState = normalizeSeed(seed);
    }
    this.state = STATE_PLAYING;
    this.px = WORLD_W * 0.5;
    this.py = 520;
    this.prevPy = 520;
    this.vx = 0;
    this.vy = JUMP_VY;
    this.squash = -0.25;
    this.facing = 1;

    this.camY = 0;
    this.maxAltitude = 0;
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.passedBest = false;
    this.bounces = 0;
    this.springsHit = 0;
    this.events = EVT_NONE;

    this.platActive.fill(0);
    this.partActive.fill(0);

    // Guaranteed wide starter platform directly under player
    this._allocPlat(WORLD_W * 0.5 - 52, 548, 104, PLAT_SOLID, 0, 0);
    this.highestPlatY = 548;
    this.lastPlatFragile = false;

    // Populate initial screen & above-screen buffer
    while (this.highestPlatY > this.camY - 220) {
      this._spawnNextPlatform();
    }
  }

  setPaused(paused) {
    if (paused) {
      if (this.state !== STATE_PLAYING) return false;
      this.state = STATE_PAUSED;
      return true;
    } else {
      if (this.state !== STATE_PAUSED) return false;
      this.state = STATE_PLAYING;
      return true;
    }
  }

  _allocPlat(x, y, w, type, vx, hasSpring) {
    let slot = -1;
    for (let i = 0; i < MAX_PLATS; i++) {
      if (!this.platActive[i]) {
        slot = i;
        break;
      }
    }
    if (slot < 0) {
      // Recycle lowest offscreen platform
      let lowestY = -1e9;
      for (let i = 0; i < MAX_PLATS; i++) {
        if (this.platY[i] > lowestY) {
          lowestY = this.platY[i];
          slot = i;
        }
      }
    }
    this.platActive[slot] = 1;
    this.platX[slot] = x;
    this.platY[slot] = y;
    this.platW[slot] = w;
    this.platType[slot] = type;
    this.platVx[slot] = vx;
    this.platSpring[slot] = hasSpring;
    this.platBounceT[slot] = 0;
    return slot;
  }

  _spawnNextPlatform() {
    // Difficulty smoothly scales with altitude (0..1)
    const alt = Math.max(0, 548 - this.highestPlatY);
    const diff = Math.min(1, alt / 12000);

    // Guaranteed reachable vertical gap: 46..96px (always <= 0.75 * MAX_JUMP_H ≈ 96.8px)
    const minGap = 46 + diff * 18;
    const maxGap = Math.min(MAX_JUMP_H * 0.75, 72 + diff * 24);
    const gap = minGap + this._nextRand() * (maxGap - minGap);
    const ny = this.highestPlatY - gap;

    const w = Math.max(54, PLAT_W - diff * 10);
    const nx = 14 + this._nextRand() * (WORLD_W - 28 - w);

    // Decide platform type (never spawn two fragile platforms in a row to guarantee safe footing)
    let type = PLAT_SOLID;
    let vx = 0;
    let hasSpring = 0;
    const r = this._nextRand();
    const movingProb = 0.08 + diff * 0.24;
    const fragileProb = this.lastPlatFragile ? 0 : 0.08 + diff * 0.16;

    if (alt > 260 && r < movingProb) {
      type = PLAT_MOVING;
      const spd = 48 + diff * 68;
      vx = this._nextRand() < 0.5 ? spd : -spd;
    } else if (alt > 360 && r < movingProb + fragileProb) {
      type = PLAT_FRAGILE;
    } else if (alt > 180 && this._nextRand() < 0.12) {
      hasSpring = 1;
    }

    this._allocPlat(nx, ny, w, type, vx, hasSpring);
    this.highestPlatY = ny;
    this.lastPlatFragile = type === PLAT_FRAGILE;
  }

  _spawnParticles(wx, wy, count, colorIdx) {
    // Strictly isolated on Math.random() so cosmetic particles never perturb dailySeed platform PRNG
    let spawned = 0;
    for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
      if (!this.partActive[i]) {
        const ang = (Math.PI * 2 * spawned) / count + Math.random() * 0.5;
        const spd = 55 + Math.random() * 125;
        this.partActive[i] = 1;
        this.partX[i] = wx;
        this.partY[i] = wy;
        this.partVx[i] = Math.cos(ang) * spd;
        this.partVy[i] = Math.sin(ang) * spd - 40;
        this.partMaxLife[i] = 0.26 + Math.random() * 0.22;
        this.partLife[i] = this.partMaxLife[i];
        this.partColorIdx[i] = colorIdx % 3;
        spawned++;
      }
    }
  }

  /**
   * Apply direct horizontal displacement (from single-finger relative drag).
   */
  nudgeX(dx) {
    if (this.state !== STATE_PLAYING) return;
    if (dx !== 0) {
      this.facing = dx > 0 ? 1 : -1;
    }
    this.px += dx;
    this._wrapPlayerX();
  }

  _wrapPlayerX() {
    if (this.px < 0) this.px += WORLD_W;
    else if (this.px >= WORLD_W) this.px -= WORLD_W;
  }

  /**
   * Advance physics by dt seconds (steerDir: -1 left, 0 neutral, +1 right).
   */
  step(dt, steerDir = 0) {
    if (this.state !== STATE_PLAYING) return;
    const safeDt = Math.min(0.05, Math.max(0, dt));
    if (safeDt <= 0) return;

    // 120Hz sub-stepping for rock-solid swept top-edge collision
    const subSteps = safeDt > 0.01 ? 2 : 1;
    const h = safeDt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      this._subStep(h, steerDir);
      if (this.state !== STATE_PLAYING) break;
    }
  }

  _subStep(dt, steerDir) {
    // 1. Update moving platforms & bounce dip timers
    for (let i = 0; i < MAX_PLATS; i++) {
      if (!this.platActive[i]) continue;
      if (this.platType[i] === PLAT_MOVING) {
        let nx = this.platX[i] + this.platVx[i] * dt;
        const maxX = WORLD_W - 10 - this.platW[i];
        if (nx < 10) {
          nx = 10;
          this.platVx[i] = Math.abs(this.platVx[i]);
        } else if (nx > maxX) {
          nx = maxX;
          this.platVx[i] = -Math.abs(this.platVx[i]);
        }
        this.platX[i] = nx;
      }
      if (this.platBounceT[i] > 0) {
        this.platBounceT[i] = Math.max(0, this.platBounceT[i] - dt * 5.5);
      }
    }

    // 2. Player horizontal & vertical integration
    if (steerDir !== 0) {
      this.vx = steerDir * MOVE_SPEED;
      this.facing = steerDir > 0 ? 1 : -1;
    } else {
      // Crisp damping when keyboard released
      this.vx *= Math.pow(0.001, dt);
      if (Math.abs(this.vx) < 2) this.vx = 0;
    }

    this.prevPy = this.py;
    this.px += this.vx * dt;
    this._wrapPlayerX();

    this.vy += GRAVITY * dt;
    this.py += this.vy * dt;

    // Relax squash/stretch back toward 0
    this.squash *= Math.pow(0.002, dt);

    // 3. Swept top-edge platform landing check (ONLY when descending: vy > 0)
    if (this.vy > 0) {
      const prevBottom = this.prevPy + PLAYER_R;
      const currBottom = this.py + PLAYER_R;
      const footHalf = PLAYER_R * 0.82;

      for (let i = 0; i < MAX_PLATS; i++) {
        if (!this.platActive[i]) continue;
        const topY = this.platY[i];
        if (prevBottom <= topY + 6 && currBottom >= topY) {
          const left = this.platX[i] - footHalf;
          const right = this.platX[i] + this.platW[i] + footHalf;
          // Handle wrap-around landing check at screen edges
          const hitDirect = this.px >= left && this.px <= right;
          const hitWrapL = this.px + WORLD_W >= left && this.px + WORLD_W <= right;
          const hitWrapR = this.px - WORLD_W >= left && this.px - WORLD_W <= right;
          if (hitDirect || hitWrapL || hitWrapR) {
            this.py = topY - PLAYER_R;
            this.bounces++;
            this.platBounceT[i] = 1;

            if (this.platSpring[i]) {
              this.vy = SPRING_VY;
              this.squash = -0.38;
              this.springsHit++;
              this.combo += 2;
              if (this.combo > this.bestCombo) this.bestCombo = this.combo;
              this.events |= EVT_SPRING;
              this._spawnParticles(this.px, topY, 14, 2);
            } else {
              this.vy = JUMP_VY;
              this.squash = 0.34;
              this.combo++;
              if (this.combo > this.bestCombo) this.bestCombo = this.combo;
              this.events |= EVT_BOUNCE;
              this._spawnParticles(this.px, topY, 8, this.platType[i] === PLAT_MOVING ? 1 : 0);
            }

            if (this.platType[i] === PLAT_FRAGILE) {
              this.platActive[i] = 0;
              this.events |= EVT_SHATTER;
              this._spawnParticles(this.platX[i] + this.platW[i] * 0.5, topY + 4, 12, 2);
            }
            break;
          }
        }
      }
    }

    // 4. Smooth upward-only camera tracking (keeps player below SAFE_TOP = 166)
    const targetCamY = this.py - 330;
    if (targetCamY < this.camY) {
      this.camY = targetCamY;
      const alt = Math.max(0, 520 - this.py);
      if (alt > this.maxAltitude) {
        this.maxAltitude = alt;
        const newScore = Math.floor(this.maxAltitude * 0.5) + this.springsHit * 50;
        if (newScore > this.score) {
          this.score = newScore;
          if (this.bestScoreRef > 0 && !this.passedBest && this.score > this.bestScoreRef) {
            this.passedBest = true;
            this.events |= EVT_NEW_RECORD;
          }
        }
      }
    }

    // 5. Recycle offscreen platforms & generate new ones above viewport
    const cullY = this.camY + WORLD_H + 36;
    for (let i = 0; i < MAX_PLATS; i++) {
      if (this.platActive[i] && this.platY[i] > cullY) {
        this.platActive[i] = 0;
      }
    }
    while (this.highestPlatY > this.camY - 180) {
      this._spawnNextPlatform();
    }

    // 6. Update particles
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (!this.partActive[i]) continue;
      this.partLife[i] -= dt;
      if (this.partLife[i] <= 0) {
        this.partActive[i] = 0;
        continue;
      }
      this.partX[i] += this.partVx[i] * dt;
      this.partY[i] += this.partVy[i] * dt;
      this.partVy[i] += 360 * dt;
    }

    // 7. Fall below bottom edge -> Game Over
    if (this.py - PLAYER_R > this.camY + WORLD_H + 22) {
      this.state = STATE_OVER;
      this.events |= EVT_GAME_OVER;
    }
  }

  getRank() {
    if (this.score >= 3000) return "S";
    if (this.score >= 1600) return "A";
    if (this.score >= 700) return "B";
    return "C";
  }

  consumeEvents() {
    const e = this.events;
    this.events = EVT_NONE;
    return e;
  }
}
