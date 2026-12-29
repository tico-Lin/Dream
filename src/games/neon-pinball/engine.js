/**
 * Dream 2.0 — NEON PINBALL Headless Deterministic Engine
 * Classic vertical dual-flipper neon pinball arcade.
 * Zero external dependencies, fixed 240Hz sub-step physics (60/120Hz parity, zero tunneling),
 * capsule flipper kinematics with angular velocity impulse (v = omega x r),
 * 3 glowing bumpers, 2 slingshots, 3 drop-target multiplier bank (x1..x5),
 * anti-stuck watchdog, 3-ball arcade match, and strict Test 58 pause idempotency.
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const SAFE_TOP = 166;

export const TABLE_LEFT = 16;
export const TABLE_RIGHT = 344;
export const TABLE_TOP = 172;
export const TABLE_BOTTOM = 626;
export const TABLE_CX = 180;

export const BALL_R = 9;
export const FLIP_R = 8;
export const FLIP_LEN = 66;
export const LEFT_PIVOT_X = 94;
export const RIGHT_PIVOT_X = 266;
export const FLIP_PIVOT_Y = 562;

export const FLIP_REST_ANGLE = 0.45; // +25.8 deg down
export const FLIP_ACTIVE_ANGLE = -0.52; // -29.8 deg up
export const FLIP_UP_OMEGA = 17.5;
export const FLIP_DOWN_OMEGA = 11.5;

export const FIXED_DT = 1 / 240;
export const MAX_DT = 0.05;
export const GRAVITY = 560;
export const MAX_BALL_SPEED = 760;
export const START_BALLS = 3;
export const SERVE_COOLDOWN_SEC = 0.75;
export const TRAIL_CAP = 14;

export const STATUS_PLAY = 0;
export const STATUS_PAUSED = 1;
export const STATUS_OVER = 2;

export const EVT_BUMPER = 1;
export const EVT_SLINGSHOT = 2;
export const EVT_TARGET = 3;
export const EVT_BANK_CLEAR = 4;
export const EVT_FLIP_HIT = 5;
export const EVT_WALL = 6;
export const EVT_DRAIN = 7;
export const EVT_GAME_OVER = 8;
export const EVT_LAUNCH = 9;

// Static table wall segments: [x1, y1, x2, y2, bounce]
export const WALL_SEGMENTS = [
  // Top-left & top-right corner bevels (smooth arch, zero 90-deg traps)
  [TABLE_LEFT, TABLE_TOP + 52, TABLE_LEFT + 52, TABLE_TOP, 0.85],
  [TABLE_RIGHT - 52, TABLE_TOP, TABLE_RIGHT, TABLE_TOP + 52, 0.85],
  // Top horizontal ceiling between bevels
  [TABLE_LEFT + 52, TABLE_TOP, TABLE_RIGHT - 52, TABLE_TOP, 0.85],
  // Left & right outer walls down to funnel
  [TABLE_LEFT, TABLE_TOP + 52, TABLE_LEFT, 514, 0.85],
  [TABLE_RIGHT, TABLE_TOP + 52, TABLE_RIGHT, 514, 0.85],
  // Lower funnel guides leading cleanly to flipper pivots
  [TABLE_LEFT, 514, LEFT_PIVOT_X, FLIP_PIVOT_Y, 0.72],
  [TABLE_RIGHT, 514, RIGHT_PIVOT_X, FLIP_PIVOT_Y, 0.72],
];

// Bouncy slingshot segments: [x1, y1, x2, y2]
export const SLING_SEGMENTS = [
  [50, 444, 92, 502],
  [310, 444, 268, 502],
];

// 3 circular bumpers: [x, y, r, basePoints]
export const BUMPERS = [
  [124, 278, 22, 100],
  [236, 278, 22, 100],
  [180, 346, 24, 150],
];

// 3 top drop-target sensors: [x, y, r]
export const TARGETS = [
  [124, 212, 13],
  [180, 200, 13],
  [236, 212, 13],
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export class NeonPinballEngine {
  constructor(seed = 2026046) {
    this.initialSeed = seed >>> 0;
    this.events = new Uint8Array(24);
    this.eventCount = 0;

    this.bumperFlash = new Float32Array(BUMPERS.length);
    this.slingFlash = new Float32Array(SLING_SEGMENTS.length);
    this.targetLit = new Uint8Array(TARGETS.length);

    this.trailX = new Float32Array(TRAIL_CAP);
    this.trailY = new Float32Array(TRAIL_CAP);
    this.trailHead = 0;
    this.trailLen = 0;

    this.reset(this.initialSeed);
  }

  _nextRand() {
    let t = (this._rng += 0x6d2b79f5) | 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  _pushEvent(evt) {
    if (this.eventCount < this.events.length) {
      this.events[this.eventCount++] = evt;
    }
  }

  reset(seed = this.initialSeed) {
    this.initialSeed = seed >>> 0;
    this._rng = this.initialSeed || 1;

    this.status = STATUS_PLAY;
    this.started = false;
    this.timeSec = 0;
    this._accum = 0;
    this.eventCount = 0;

    this.score = 0;
    this.ballsLeft = START_BALLS;
    this.multiplier = 1;
    this.combo = 0;
    this.bestCombo = 0;
    this.bumperHits = 0;
    this.banksCleared = 0;

    this.leftHeld = false;
    this.rightHeld = false;
    this.leftAngle = FLIP_REST_ANGLE;
    this.rightAngle = Math.PI - FLIP_REST_ANGLE;
    this.leftOmega = 0;
    this.rightOmega = 0;

    this.serveTimer = 0;
    this.stuckTimer = 0;
    this.lastHitX = TABLE_CX;
    this.lastHitY = 300;
    this.lastHitKind = 0;

    this.bumperFlash.fill(0);
    this.slingFlash.fill(0);
    this.targetLit.fill(0);

    this._placeBallReady();
  }

  _placeBallReady() {
    this.ballX = TABLE_CX;
    this.ballY = 238;
    this.ballVx = 0;
    this.ballVy = 0;
    this.stuckTimer = 0;
    this.trailHead = 0;
    this.trailLen = 0;
  }

  _launchBall() {
    const spread = (this._nextRand() * 2 - 1) * 165;
    this.ballX = TABLE_CX + (this._nextRand() - 0.5) * 28;
    this.ballY = 224;
    this.ballVx = spread === 0 ? 95 : spread;
    this.ballVy = -140 - this._nextRand() * 60;
    this.stuckTimer = 0;
    this.trailHead = 0;
    this.trailLen = 0;
    this._pushEvent(EVT_LAUNCH);
  }

  wakeStart() {
    if (this.status !== STATUS_PLAY || this.started) return false;
    this.started = true;
    this._launchBall();
    return true;
  }

  setFlippers(left, right) {
    this.leftHeld = Boolean(left);
    this.rightHeld = Boolean(right);
  }

  setPaused(paused) {
    if (this.status === STATUS_OVER) return false;
    const next = paused ? STATUS_PAUSED : STATUS_PLAY;
    if (this.status === next) return false;
    this.status = next;
    return true;
  }

  getRank() {
    if (this.score >= 8000) return "S";
    if (this.score >= 4500) return "A";
    if (this.score >= 2000) return "B";
    return "C";
  }

  getAccuracy() {
    const total = this.bumperHits + this.banksCleared * 3;
    return Math.min(100, Math.round((total / Math.max(1, total + (START_BALLS - this.ballsLeft))) * 100));
  }

  step(dt) {
    this.eventCount = 0;
    if (this.status !== STATUS_PLAY) return 0;

    const clampedDt = clamp(Number.isFinite(dt) ? dt : 0, 0, MAX_DT);

    // Decay visual flashes even before start
    for (let i = 0; i < this.bumperFlash.length; i++) {
      if (this.bumperFlash[i] > 0) this.bumperFlash[i] = Math.max(0, this.bumperFlash[i] - clampedDt * 4.5);
    }
    for (let i = 0; i < this.slingFlash.length; i++) {
      if (this.slingFlash[i] > 0) this.slingFlash[i] = Math.max(0, this.slingFlash[i] - clampedDt * 5);
    }

    if (!this.started) {
      this._stepFlippers(clampedDt);
      return 0;
    }

    this._accum += clampedDt;
    let steps = 0;
    while (this._accum >= FIXED_DT - 1e-9 && steps < 16) {
      this._accum -= FIXED_DT;
      this._subStep(FIXED_DT);
      steps++;
      if (this.status !== STATUS_PLAY) break;
    }
    return this.eventCount;
  }

  _stepFlippers(dt) {
    // Left flipper: rest +0.45 -> active -0.52 (negative omega = upward)
    const lTarget = this.leftHeld ? FLIP_ACTIVE_ANGLE : FLIP_REST_ANGLE;
    const lPrev = this.leftAngle;
    if (lTarget < this.leftAngle) {
      this.leftAngle = Math.max(lTarget, this.leftAngle - FLIP_UP_OMEGA * dt);
    } else if (lTarget > this.leftAngle) {
      this.leftAngle = Math.min(lTarget, this.leftAngle + FLIP_DOWN_OMEGA * dt);
    }
    this.leftOmega = dt > 0 ? (this.leftAngle - lPrev) / dt : 0;

    // Right flipper: rest PI-0.45 -> active PI+0.52 (positive omega = upward)
    const rRest = Math.PI - FLIP_REST_ANGLE;
    const rAct = Math.PI - FLIP_ACTIVE_ANGLE;
    const rTarget = this.rightHeld ? rAct : rRest;
    const rPrev = this.rightAngle;
    if (rTarget > this.rightAngle) {
      this.rightAngle = Math.min(rTarget, this.rightAngle + FLIP_UP_OMEGA * dt);
    } else if (rTarget < this.rightAngle) {
      this.rightAngle = Math.max(rTarget, this.rightAngle - FLIP_DOWN_OMEGA * dt);
    }
    this.rightOmega = dt > 0 ? (this.rightAngle - rPrev) / dt : 0;
  }

  _clampBallSpeed() {
    const spd = Math.hypot(this.ballVx, this.ballVy);
    if (spd > MAX_BALL_SPEED) {
      const s = MAX_BALL_SPEED / spd;
      this.ballVx *= s;
      this.ballVy *= s;
    }
  }

  _resolveSegment(x1, y1, x2, y2, radius, bounce, extraKick = 0) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 1e-6) {
      t = clamp(((this.ballX - x1) * dx + (this.ballY - y1) * dy) / lenSq, 0, 1);
    }
    const cx = x1 + t * dx;
    const cy = y1 + t * dy;
    const nxRaw = this.ballX - cx;
    const nyRaw = this.ballY - cy;
    const distSq = nxRaw * nxRaw + nyRaw * nyRaw;
    if (distSq >= radius * radius) return false;

    const dist = Math.sqrt(distSq);
    let nx = 0;
    let ny = -1;
    if (dist > 1e-5) {
      nx = nxRaw / dist;
      ny = nyRaw / dist;
    }

    this.ballX = cx + nx * (radius + 0.35);
    this.ballY = cy + ny * (radius + 0.35);

    const vn = this.ballVx * nx + this.ballVy * ny;
    if (vn < 0) {
      this.ballVx -= (1 + bounce) * vn * nx;
      this.ballVy -= (1 + bounce) * vn * ny;
    }
    if (extraKick > 0) {
      this.ballVx += nx * extraKick;
      this.ballVy += ny * extraKick;
    }
    return true;
  }

  _resolveFlipper(px, py, angle, omega) {
    const ex = px + Math.cos(angle) * FLIP_LEN;
    const ey = py + Math.sin(angle) * FLIP_LEN;
    const dx = ex - px;
    const dy = ey - py;
    const lenSq = dx * dx + dy * dy;
    const t = clamp(((this.ballX - px) * dx + (this.ballY - py) * dy) / lenSq, 0, 1);
    const cx = px + t * dx;
    const cy = py + t * dy;

    const minR = BALL_R + FLIP_R;
    const rx = this.ballX - cx;
    const ry = this.ballY - cy;
    const distSq = rx * rx + ry * ry;
    if (distSq >= minR * minR) return false;

    const dist = Math.sqrt(distSq);
    let nx = 0;
    let ny = -1;
    if (dist > 1e-5) {
      nx = rx / dist;
      ny = ry / dist;
    }

    // Separate ball cleanly from flipper capsule
    this.ballX = cx + nx * (minR + 0.45);
    this.ballY = cy + ny * (minR + 0.45);

    // Contact point linear velocity from angular velocity: v = omega x r
    const armX = cx - px;
    const armY = cy - py;
    const fVx = -omega * armY;
    const fVy = omega * armX;

    const relVx = this.ballVx - fVx;
    const relVy = this.ballVy - fVy;
    const relN = relVx * nx + relVy * ny;

    if (relN < 0) {
      const restitution = 0.78;
      this.ballVx -= (1 + restitution) * relN * nx;
      this.ballVy -= (1 + restitution) * relN * ny;
    }

    // Sweet-spot upward flick boost when actively swinging upward
    const swingingUp = (px < TABLE_CX && omega < -2) || (px > TABLE_CX && omega > 2);
    if (swingingUp) {
      const lever = 0.55 + t * 0.75;
      this.ballVx += fVx * 0.35 + nx * 130 * lever;
      this.ballVy += fVy * 0.35 + ny * 210 * lever - 95 * lever;
      this._pushEvent(EVT_FLIP_HIT);
      this.lastHitX = cx;
      this.lastHitY = cy;
    }
    this._clampBallSpeed();
    return true;
  }

  _subStep(dt) {
    this.timeSec += dt;
    this._stepFlippers(dt);

    if (this.serveTimer > 0) {
      this.serveTimer -= dt;
      if (this.serveTimer <= 0) {
        this.serveTimer = 0;
        this._launchBall();
      }
      return;
    }

    // Gravity + air drag
    this.ballVy += GRAVITY * dt;
    this.ballVx *= 0.9997;
    this.ballVy *= 0.9997;
    this._clampBallSpeed();

    this.ballX += this.ballVx * dt;
    this.ballY += this.ballVy * dt;

    // Trail update (~60Hz)
    if (((this.timeSec * 240) | 0) % 4 === 0) {
      this.trailX[this.trailHead] = this.ballX;
      this.trailY[this.trailHead] = this.ballY;
      this.trailHead = (this.trailHead + 1) % TRAIL_CAP;
      if (this.trailLen < TRAIL_CAP) this.trailLen++;
    }

    // Static walls
    let hitWall = false;
    for (let i = 0; i < WALL_SEGMENTS.length; i++) {
      const w = WALL_SEGMENTS[i];
      if (this._resolveSegment(w[0], w[1], w[2], w[3], BALL_R, w[4])) {
        hitWall = true;
      }
    }
    if (hitWall && Math.hypot(this.ballVx, this.ballVy) > 120) {
      this._pushEvent(EVT_WALL);
    }

    // Slingshots
    for (let i = 0; i < SLING_SEGMENTS.length; i++) {
      const s = SLING_SEGMENTS[i];
      if (this._resolveSegment(s[0], s[1], s[2], s[3], BALL_R + 3, 1.05, 220)) {
        this.slingFlash[i] = 1;
        this.combo++;
        if (this.combo > this.bestCombo) this.bestCombo = this.combo;
        this.score += 75 * this.multiplier;
        this.lastHitX = this.ballX;
        this.lastHitY = this.ballY;
        this._pushEvent(EVT_SLINGSHOT);
      }
    }

    // Circular bumpers
    for (let i = 0; i < BUMPERS.length; i++) {
      const b = BUMPERS[i];
      const dx = this.ballX - b[0];
      const dy = this.ballY - b[1];
      const minD = BALL_R + b[2];
      const dSq = dx * dx + dy * dy;
      if (dSq < minD * minD) {
        const d = Math.sqrt(dSq) || 1;
        const nx = dx / d;
        const ny = dy / d;
        this.ballX = b[0] + nx * (minD + 0.5);
        this.ballY = b[1] + ny * (minD + 0.5);
        const outSpd = Math.max(360, Math.min(MAX_BALL_SPEED, Math.hypot(this.ballVx, this.ballVy) * 1.15 + 110));
        this.ballVx = nx * outSpd;
        this.ballVy = ny * outSpd;
        this.bumperFlash[i] = 1;
        this.bumperHits++;
        this.combo++;
        if (this.combo > this.bestCombo) this.bestCombo = this.combo;
        this.score += b[3] * this.multiplier;
        this.lastHitX = b[0] + nx * b[2];
        this.lastHitY = b[1] + ny * b[2];
        this._pushEvent(EVT_BUMPER);
      }
    }

    // Top drop-target sensors (trigger on overlap, no hard bounce)
    for (let i = 0; i < TARGETS.length; i++) {
      if (this.targetLit[i]) continue;
      const t = TARGETS[i];
      const dx = this.ballX - t[0];
      const dy = this.ballY - t[1];
      const hitR = BALL_R + t[2];
      if (dx * dx + dy * dy < hitR * hitR) {
        this.targetLit[i] = 1;
        this.combo++;
        if (this.combo > this.bestCombo) this.bestCombo = this.combo;
        this.score += 150 * this.multiplier;
        this.lastHitX = t[0];
        this.lastHitY = t[1];
        this._pushEvent(EVT_TARGET);

        if (this.targetLit[0] && this.targetLit[1] && this.targetLit[2]) {
          this.banksCleared++;
          this.multiplier = Math.min(5, this.multiplier + 1);
          this.score += 500 * this.multiplier;
          this.targetLit.fill(0);
          this._pushEvent(EVT_BANK_CLEAR);
        }
      }
    }

    // Dual capsule flippers
    this._resolveFlipper(LEFT_PIVOT_X, FLIP_PIVOT_Y, this.leftAngle, this.leftOmega);
    this._resolveFlipper(RIGHT_PIVOT_X, FLIP_PIVOT_Y, this.rightAngle, this.rightOmega);
    this._clampBallSpeed();

    // Outer safety clamp (never escape left/right/top)
    this.ballX = clamp(this.ballX, TABLE_LEFT + BALL_R, TABLE_RIGHT - BALL_R);
    if (this.ballY < TABLE_TOP + BALL_R) {
      this.ballY = TABLE_TOP + BALL_R;
      this.ballVy = Math.abs(this.ballVy) * 0.85;
    }

    // Anti-stuck watchdog
    const spd = Math.hypot(this.ballVx, this.ballVy);
    if (spd < 34) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 1.2) {
        this.ballVx += (TABLE_CX - this.ballX) * 1.6 + (this.ballX <= TABLE_CX ? 80 : -80);
        this.ballVy = -280;
        this.stuckTimer = 0;
      }
    } else {
      this.stuckTimer = 0;
    }

    // Drain check
    if (this.ballY > TABLE_BOTTOM + BALL_R + 4) {
      this.ballsLeft--;
      this.combo = 0;
      this.multiplier = 1;
      this.targetLit.fill(0);
      this._placeBallReady();
      this._pushEvent(EVT_DRAIN);

      if (this.ballsLeft <= 0) {
        this.status = STATUS_OVER;
        this._pushEvent(EVT_GAME_OVER);
      } else {
        this.serveTimer = SERVE_COOLDOWN_SEC;
      }
    }
  }
}
