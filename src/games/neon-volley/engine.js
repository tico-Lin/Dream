/**
 * Dream 2.0 — NEON VOLLEY Pure Headless Zero-GC Physics Engine (120Hz 2x-Substep)
 * Side-view 1v1 gravity volleyball natively tuned for 360x640 portrait (safe zone y >= 166):
 * low-gravity high-arc hang time, rounded net-cap anti-stall collision, automatic
 * bump/set/apex-spike hit vectors, 3-tier predictive AI (Easy/Standard/Challenge),
 * first-to-5 fast set scoring, and zero-GC SoA particle/trail/event pools.
 */

export const WORLD_W = 360;
export const WORLD_H = 640;

export const COURT_LEFT = 12;
export const COURT_RIGHT = 348;
export const COURT_TOP = 176;
export const FLOOR_Y = 476;
export const NET_X = 180;
export const NET_HALF_W = 4;
export const NET_TOP_Y = 394;
export const NET_CAP_R = 5;

export const PLAYER_R = 24;
export const BALL_R = 13;

export const WIN_POINTS = 5;

export const STATE_PLAYING = 0;
export const STATE_POINT_PAUSE = 1;
export const STATE_PAUSED = 2;
export const STATE_SET_OVER = 3;

export const DIFF_EASY = 0;
export const DIFF_STANDARD = 1;
export const DIFF_CHALLENGE = 2;

export const EVT_HIT_BUMP = 1;
export const EVT_HIT_SET = 2;
export const EVT_HIT_SPIKE = 3;
export const EVT_WALL_BOUNCE = 4;
export const EVT_POINT_PLAYER = 5;
export const EVT_POINT_AI = 6;
export const EVT_SET_WIN = 7;
export const EVT_SET_LOSE = 8;
export const EVT_NEW_RECORD = 9;

export const MAX_TRAIL = 16;
export const MAX_PARTICLES = 40;
export const MAX_EVENTS = 32;

const BASE_BALL_GRAV = 540;
const BASE_MAX_BALL_SPEED = 560;
const PLAYER_GRAV = 1150;
const PLAYER_JUMP_VY = -435;
const PLAYER_MOVE_SPEED = 320;

const DIFF_CONFIG = [
  { label: "輕鬆", speedScale: 0.90, aiSpeed: 195, aiErr: 22, aiJumpChance: 0.35 },
  { label: "標準", speedScale: 1.00, aiSpeed: 255, aiErr: 11, aiJumpChance: 0.65 },
  { label: "挑戰", speedScale: 1.12, aiSpeed: 315, aiErr: 4,  aiJumpChance: 0.90 },
];

export function getDifficultyLabel(diff) {
  return (DIFF_CONFIG[diff] || DIFF_CONFIG[DIFF_STANDARD]).label;
}

export class NeonVolleyEngine {
  constructor(difficulty = DIFF_STANDARD, seed = 202657) {
    this.seed = (seed >>> 0) || 202657;
    this.difficulty = difficulty === DIFF_EASY || difficulty === DIFF_CHALLENGE ? difficulty : DIFF_STANDARD;

    this.state = STATE_PLAYING;
    this.prevStateBeforePause = STATE_PLAYING;
    this.time = 0;
    this.hitStopTimer = 0;
    this.pointPauseTimer = 0;
    this.hasInteracted = false;

    // Scores & session progression
    this.playerPoints = 0;
    this.aiPoints = 0;
    this.rally = 0;
    this.bestRally = 0;
    this.score = 0;
    this.bestScoreRef = 0;
    this.recordBroken = false;
    this.setsWon = 0;
    this.serveSide = 0; // 0: player side, 1: AI side
    this.lastScorer = 0; // 0: player, 1: AI

    // Player (left dome)
    this.pX = 96;
    this.pY = FLOOR_Y;
    this.pVx = 0;
    this.pVy = 0;
    this.pOnGround = true;
    this.pJumpBuffer = 0;

    // AI (right dome)
    this.aiX = 264;
    this.aiY = FLOOR_Y;
    this.aiVx = 0;
    this.aiVy = 0;
    this.aiOnGround = true;
    this.aiTargetOffset = 0;

    // Ball
    this.bX = 96;
    this.bY = 270;
    this.bVx = 0;
    this.bVy = 0;
    this.bSpiked = false;
    this.bHitCooldown = 0;

    // Input state
    this.keyLeft = false;
    this.keyRight = false;
    this.pointerActive = false;
    this.pointerTargetX = 96;

    // Zero-GC ball trail ring
    this.trailX = new Float32Array(MAX_TRAIL);
    this.trailY = new Float32Array(MAX_TRAIL);
    this.trailSpike = new Uint8Array(MAX_TRAIL);
    this.trailCount = 0;
    this.trailAccum = 0;

    // Zero-GC particle pool
    this.partX = new Float32Array(MAX_PARTICLES);
    this.partY = new Float32Array(MAX_PARTICLES);
    this.partVx = new Float32Array(MAX_PARTICLES);
    this.partVy = new Float32Array(MAX_PARTICLES);
    this.partLife = new Float32Array(MAX_PARTICLES);
    this.partMaxLife = new Float32Array(MAX_PARTICLES);
    this.partSize = new Float32Array(MAX_PARTICLES);
    this.partColor = new Uint8Array(MAX_PARTICLES); // 0: cyan, 1: rose, 2: gold
    this.particleCount = 0;

    // Zero-GC event buffer
    this.evtType = new Int16Array(MAX_EVENTS);
    this.evtA = new Int16Array(MAX_EVENTS);
    this.evtB = new Int16Array(MAX_EVENTS);
    this.eventCount = 0;

    this.resetSet(false);
  }

  _rand() {
    let t = (this.seed += 0x6d2b79f5) | 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  _pushEvent(type, a = 0, b = 0) {
    if (this.eventCount >= MAX_EVENTS) return;
    const i = this.eventCount++;
    this.evtType[i] = type;
    this.evtA[i] = a;
    this.evtB[i] = b;
  }

  clearEvents() {
    this.eventCount = 0;
  }

  setBestScoreRef(val) {
    this.bestScoreRef = Math.max(0, Number(val) || 0);
  }

  setDifficulty(diff) {
    this.difficulty = diff === DIFF_EASY || diff === DIFF_CHALLENGE ? diff : DIFF_STANDARD;
    this.resetSet(false);
  }

  cycleDifficulty() {
    const next = (this.difficulty + 1) % 3;
    this.setDifficulty(next);
    return next;
  }

  pause() {
    if (this.state === STATE_PAUSED || this.state === STATE_SET_OVER) return false;
    this.prevStateBeforePause = this.state;
    this.state = STATE_PAUSED;
    this.keyLeft = false;
    this.keyRight = false;
    this.pointerActive = false;
    this.pJumpBuffer = 0;
    return true;
  }

  resume() {
    if (this.state !== STATE_PAUSED) return false;
    this.state = this.prevStateBeforePause;
    return true;
  }

  resetSet(keepSessionScore = false) {
    if (!keepSessionScore) {
      this.score = 0;
      this.setsWon = 0;
      this.bestRally = 0;
      this.recordBroken = false;
    }
    this.playerPoints = 0;
    this.aiPoints = 0;
    this.serveSide = 0;
    this.state = STATE_PLAYING;
    this.hitStopTimer = 0;
    this.pointPauseTimer = 0;
    this.particleCount = 0;
    this.clearEvents();
    this._resetServe(0);
  }

  _resetServe(side) {
    this.pX = 96;
    this.pY = FLOOR_Y;
    this.pVx = 0;
    this.pVy = 0;
    this.pOnGround = true;
    this.pJumpBuffer = 0;

    this.aiX = 264;
    this.aiY = FLOOR_Y;
    this.aiVx = 0;
    this.aiVy = 0;
    this.aiOnGround = true;
    const cfg = DIFF_CONFIG[this.difficulty];
    this.aiTargetOffset = (this._rand() * 2 - 1) * cfg.aiErr;

    this.bX = side === 0 ? 96 : 264;
    this.bY = 260;
    this.bVx = 0;
    this.bVy = -45;
    this.bSpiked = false;
    this.bHitCooldown = 0;
    this.rally = 0;
    this.trailCount = 0;
    this.trailAccum = 0;
  }

  setPointerTarget(worldX) {
    this.hasInteracted = true;
    this.pointerActive = true;
    const minX = COURT_LEFT + PLAYER_R;
    const maxX = NET_X - NET_HALF_W - PLAYER_R;
    this.pointerTargetX = Math.max(minX, Math.min(maxX, worldX));
  }

  releasePointer() {
    this.pointerActive = false;
  }

  triggerJump() {
    this.hasInteracted = true;
    if (this.state !== STATE_PLAYING) return false;
    this.pJumpBuffer = 0.09;
    return true;
  }

  _spawnParticles(x, y, colorIdx, count, speed = 120) {
    for (let i = 0; i < count; i++) {
      if (this.particleCount >= MAX_PARTICLES) break;
      const idx = this.particleCount++;
      const ang = (Math.PI * 2 * i) / count + this._rand() * 0.5;
      const spd = speed * (0.5 + this._rand() * 0.7);
      this.partX[idx] = x;
      this.partY[idx] = y;
      this.partVx[idx] = Math.cos(ang) * spd;
      this.partVy[idx] = Math.sin(ang) * spd;
      this.partMaxLife[idx] = 0.24 + this._rand() * 0.20;
      this.partLife[idx] = this.partMaxLife[idx];
      this.partSize[idx] = 2.4 + this._rand() * 2.4;
      this.partColor[idx] = colorIdx;
    }
  }

  _predictBallLandingX(grav) {
    // Analytical projectile landing prediction at y = FLOOR_Y - PLAYER_R * 0.7
    const targetY = FLOOR_Y - PLAYER_R * 0.75;
    if (this.bVy === 0 && this.bY >= targetY) return this.bX;
    const a = 0.5 * grav;
    const b = this.bVy;
    const c = this.bY - targetY;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return this.bX;
    const t = (-b + Math.sqrt(disc)) / (2 * a);
    if (t <= 0 || t > 3.5) return this.bX;
    let predX = this.bX + this.bVx * t;
    // Reflect once off right wall if predicted beyond right boundary
    const maxR = COURT_RIGHT - BALL_R;
    const minL = COURT_LEFT + BALL_R;
    if (predX > maxR) predX = maxR - (predX - maxR);
    if (predX < minL) predX = minL + (minL - predX);
    return predX;
  }

  _updatePlayer(dt) {
    const minX = COURT_LEFT + PLAYER_R;
    const maxX = NET_X - NET_HALF_W - PLAYER_R;

    if (this.pointerActive) {
      const diff = this.pointerTargetX - this.pX;
      const maxStep = PLAYER_MOVE_SPEED * 1.35 * dt;
      if (Math.abs(diff) <= maxStep) {
        this.pVx = diff / Math.max(dt, 0.001);
        this.pX = this.pointerTargetX;
      } else {
        const dir = Math.sign(diff);
        this.pVx = dir * PLAYER_MOVE_SPEED * 1.35;
        this.pX += dir * maxStep;
      }
    } else {
      const dir = (this.keyRight ? 1 : 0) - (this.keyLeft ? 1 : 0);
      this.pVx = dir * PLAYER_MOVE_SPEED;
      this.pX += this.pVx * dt;
    }

    if (this.pX < minX) {
      this.pX = minX;
      this.pVx = 0;
    } else if (this.pX > maxX) {
      this.pX = maxX;
      this.pVx = 0;
    }

    if (this.pJumpBuffer > 0) {
      this.pJumpBuffer = Math.max(0, this.pJumpBuffer - dt);
      if (this.pOnGround) {
        this.pVy = PLAYER_JUMP_VY;
        this.pOnGround = false;
        this.pJumpBuffer = 0;
      }
    }

    if (!this.pOnGround) {
      this.pVy += PLAYER_GRAV * dt;
      this.pY += this.pVy * dt;
      if (this.pY >= FLOOR_Y) {
        this.pY = FLOOR_Y;
        this.pVy = 0;
        this.pOnGround = true;
      }
    }
  }

  _updateAI(dt, grav) {
    const cfg = DIFF_CONFIG[this.difficulty];
    const minX = NET_X + NET_HALF_W + PLAYER_R;
    const maxX = COURT_RIGHT - PLAYER_R;

    let desiredX = 264;
    const ballComingToAI = this.bX > NET_X - 18 || this.bVx > 20;
    if (ballComingToAI) {
      const landX = this._predictBallLandingX(grav);
      if (landX >= NET_X - 10) {
        // Position slightly right of ball so dome pushes ball cleanly left over the net
        desiredX = landX + 10 + this.aiTargetOffset;
      } else {
        desiredX = 250;
      }
    } else {
      desiredX = 264;
    }

    desiredX = Math.max(minX, Math.min(maxX, desiredX));
    const dx = desiredX - this.aiX;
    const maxStep = cfg.aiSpeed * dt;
    if (Math.abs(dx) <= maxStep) {
      this.aiVx = dx / Math.max(dt, 0.001);
      this.aiX = desiredX;
    } else {
      const dir = Math.sign(dx);
      this.aiVx = dir * cfg.aiSpeed;
      this.aiX += dir * maxStep;
    }

    // AI jump to spike/block when ball is overhead on AI side
    if (
      this.aiOnGround &&
      this.bX > NET_X + 10 &&
      this.bX < COURT_RIGHT - 16 &&
      Math.abs(this.bX - this.aiX) < 34 &&
      this.bY > 290 &&
      this.bY < FLOOR_Y - 58 &&
      this.bVy > -40
    ) {
      if (this._rand() < cfg.aiJumpChance * dt * 12) {
        this.aiVy = PLAYER_JUMP_VY * 0.96;
        this.aiOnGround = false;
      }
    }

    if (!this.aiOnGround) {
      this.aiVy += PLAYER_GRAV * dt;
      this.aiY += this.aiVy * dt;
      if (this.aiY >= FLOOR_Y) {
        this.aiY = FLOOR_Y;
        this.aiVy = 0;
        this.aiOnGround = true;
      }
    }
  }

  _collideDome(isPlayer, maxBallSpeed) {
    const cx = isPlayer ? this.pX : this.aiX;
    const cy = isPlayer ? this.pY : this.aiY;
    const vx = isPlayer ? this.pVx : this.aiVx;
    const vy = isPlayer ? this.pVy : this.aiVy;
    const onGround = isPlayer ? this.pOnGround : this.aiOnGround;

    const dx = this.bX - cx;
    const dy = this.bY - cy;
    const minDist = PLAYER_R + BALL_R;
    const distSq = dx * dx + dy * dy;
    if (distSq >= minDist * minDist || distSq < 0.0001) return false;

    const dist = Math.sqrt(distSq);
    let nx = dx / dist;
    let ny = dy / dist;
    // Keep dome hits directed mostly upward/outward (avoid trapping ball under flat base)
    if (ny > 0.25) ny = -0.35;
    const len = Math.hypot(nx, ny) || 1;
    nx /= len;
    ny /= len;

    // Push ball outside collider
    this.bX = cx + nx * (minDist + 1.2);
    this.bY = cy + ny * (minDist + 1.2);

    if (this.bHitCooldown > 0) return false;
    this.bHitCooldown = 0.055;

    const towardNet = isPlayer ? 1 : -1;
    const isApexSpike = !onGround && this.bY < NET_TOP_Y + 26 && vy >= -180;
    const isRisingSet = !onGround && !isApexSpike;

    if (isApexSpike) {
      // Explosive cross-net spike!
      const hSpeed = (275 + Math.abs(vx) * 0.22) * (maxBallSpeed / BASE_MAX_BALL_SPEED);
      this.bVx = towardNet * hSpeed + nx * 70;
      this.bVy = Math.min(-150, -210 + ny * 90);
      this.bSpiked = true;
      this.hitStopTimer = 0.038;
      this._pushEvent(EVT_HIT_SPIKE, isPlayer ? 0 : 1, this.rally + 1);
      this._spawnParticles(this.bX, this.bY, 2, 12, 175);
    } else if (isRisingSet) {
      // Fast rising set
      this.bVx = nx * 225 + vx * 0.35 + towardNet * 55;
      this.bVy = Math.min(-280, ny * 330 + vy * 0.25);
      this.bSpiked = false;
      this.hitStopTimer = 0.018;
      this._pushEvent(EVT_HIT_SET, isPlayer ? 0 : 1, this.rally + 1);
      this._spawnParticles(this.bX, this.bY, isPlayer ? 0 : 1, 7, 115);
    } else {
      // Ground defensive bump: generous high readable arc
      this.bVx = nx * 210 + vx * 0.38 + towardNet * 42;
      this.bVy = -375;
      this.bSpiked = false;
      this._pushEvent(EVT_HIT_BUMP, isPlayer ? 0 : 1, this.rally + 1);
      this._spawnParticles(this.bX, this.bY, isPlayer ? 0 : 1, 5, 95);
    }

    // Clamp max ball speed
    const spd = Math.hypot(this.bVx, this.bVy);
    if (spd > maxBallSpeed) {
      const s = maxBallSpeed / spd;
      this.bVx *= s;
      this.bVy *= s;
    }

    this.rally++;
    if (this.rally > this.bestRally) this.bestRally = this.rally;
    if (isPlayer) {
      this.score += this.bSpiked ? 25 : 10;
      const cfg = DIFF_CONFIG[this.difficulty];
      this.aiTargetOffset = (this._rand() * 2 - 1) * cfg.aiErr;
    }

    return true;
  }

  _collideNet() {
    // 1) Rounded cap at top of net (prevents vertical stall!)
    const dx = this.bX - NET_X;
    const dy = this.bY - NET_TOP_Y;
    const capMin = BALL_R + NET_CAP_R;
    const d2 = dx * dx + dy * dy;
    if (d2 < capMin * capMin && d2 > 0.0001) {
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      this.bX = NET_X + nx * (capMin + 0.8);
      this.bY = NET_TOP_Y + ny * (capMin + 0.8);
      const dot = this.bVx * nx + this.bVy * ny;
      if (dot < 0) {
        this.bVx -= 1.85 * dot * nx;
        this.bVy -= 1.85 * dot * ny;
      }
      // Guarantee non-zero horizontal push off net cap
      if (Math.abs(this.bVx) < 75) {
        this.bVx = (nx >= 0 ? 1 : -1) * 95;
      }
      this.bSpiked = false;
      this._pushEvent(EVT_WALL_BOUNCE, 1, 0);
      return;
    }

    // 2) Vertical net shaft below NET_TOP_Y
    if (this.bY > NET_TOP_Y) {
      const minX = NET_HALF_W + BALL_R;
      if (Math.abs(this.bX - NET_X) < minX) {
        if (this.bX < NET_X) {
          this.bX = NET_X - minX;
          this.bVx = -Math.abs(this.bVx) * 0.78 - 20;
        } else {
          this.bX = NET_X + minX;
          this.bVx = Math.abs(this.bVx) * 0.78 + 20;
        }
        this.bSpiked = false;
        this._pushEvent(EVT_WALL_BOUNCE, 1, 0);
      }
    }
  }

  _scorePoint(playerScored) {
    this.lastScorer = playerScored ? 0 : 1;
    if (playerScored) {
      this.playerPoints++;
      const rallyBonus = Math.min(200, this.rally * 15);
      const diffMult = this.difficulty === DIFF_CHALLENGE ? 1.5 : this.difficulty === DIFF_STANDARD ? 1.2 : 1.0;
      this.score += Math.round((100 + rallyBonus) * diffMult);
      this._pushEvent(EVT_POINT_PLAYER, this.playerPoints, this.rally);
      this._spawnParticles(this.bX, FLOOR_Y - 6, 0, 14, 150);
    } else {
      this.aiPoints++;
      this._pushEvent(EVT_POINT_AI, this.aiPoints, this.rally);
      this._spawnParticles(this.bX, FLOOR_Y - 6, 1, 12, 130);
    }

    if (this.score > this.bestScoreRef) {
      this.bestScoreRef = this.score;
      this.recordBroken = true;
      this._pushEvent(EVT_NEW_RECORD, this.score, this.bestRally);
    }

    if (this.playerPoints >= WIN_POINTS) {
      this.setsWon++;
      this.score += 200;
      if (this.score > this.bestScoreRef) {
        this.bestScoreRef = this.score;
        this.recordBroken = true;
      }
      this.state = STATE_SET_OVER;
      this._pushEvent(EVT_SET_WIN, this.score, this.setsWon);
    } else if (this.aiPoints >= WIN_POINTS) {
      this.state = STATE_SET_OVER;
      this._pushEvent(EVT_SET_LOSE, this.score, this.bestRally);
    } else {
      this.serveSide = playerScored ? 0 : 1;
      this.state = STATE_POINT_PAUSE;
      this.pointPauseTimer = 0.65;
    }
  }

  _stepParticles(dt, comfort) {
    const drag = comfort ? 0.89 : 0.92;
    let i = 0;
    while (i < this.particleCount) {
      this.partLife[i] -= dt;
      if (this.partLife[i] <= 0) {
        const last = --this.particleCount;
        if (i < last) {
          this.partX[i] = this.partX[last];
          this.partY[i] = this.partY[last];
          this.partVx[i] = this.partVx[last];
          this.partVy[i] = this.partVy[last];
          this.partLife[i] = this.partLife[last];
          this.partMaxLife[i] = this.partMaxLife[last];
          this.partSize[i] = this.partSize[last];
          this.partColor[i] = this.partColor[last];
        }
        continue;
      }
      this.partX[i] += this.partVx[i] * dt;
      this.partY[i] += this.partVy[i] * dt;
      this.partVx[i] *= drag;
      this.partVy[i] *= drag;
      i++;
    }
  }

  step(dt, comfort = false) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    if (this.state === STATE_PAUSED) return;

    const clamped = dt > 0.04 ? 0.04 : dt;
    this.time += clamped;
    this._stepParticles(clamped, comfort);

    if (this.state === STATE_SET_OVER) return;

    if (this.state === STATE_POINT_PAUSE) {
      this.pointPauseTimer -= clamped;
      if (this.pointPauseTimer <= 0) {
        this._resetServe(this.serveSide);
        this.state = STATE_PLAYING;
      }
      return;
    }

    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - clamped);
      return;
    }

    const cfg = DIFF_CONFIG[this.difficulty];
    const grav = BASE_BALL_GRAV * cfg.speedScale;
    const maxBallSpeed = BASE_MAX_BALL_SPEED * cfg.speedScale;

    // 2x physics substep for zero-tunneling 120Hz accuracy
    const subDt = clamped * 0.5;
    for (let s = 0; s < 2; s++) {
      if (this.state !== STATE_PLAYING) break;
      if (this.bHitCooldown > 0) this.bHitCooldown = Math.max(0, this.bHitCooldown - subDt);

      this._updatePlayer(subDt);
      this._updateAI(subDt, grav);

      // Integrate ball
      this.bVy += grav * subDt;
      this.bX += this.bVx * subDt;
      this.bY += this.bVy * subDt;

      // Side walls & ceiling
      if (this.bX < COURT_LEFT + BALL_R) {
        this.bX = COURT_LEFT + BALL_R;
        this.bVx = Math.abs(this.bVx) * 0.88;
        this._pushEvent(EVT_WALL_BOUNCE, 0, 0);
      } else if (this.bX > COURT_RIGHT - BALL_R) {
        this.bX = COURT_RIGHT - BALL_R;
        this.bVx = -Math.abs(this.bVx) * 0.88;
        this._pushEvent(EVT_WALL_BOUNCE, 0, 0);
      }

      if (this.bY < COURT_TOP + BALL_R) {
        this.bY = COURT_TOP + BALL_R;
        this.bVy = Math.abs(this.bVy) * 0.75;
        this._pushEvent(EVT_WALL_BOUNCE, 0, 0);
      }

      // Collisions
      this._collideDome(true, maxBallSpeed);
      this._collideDome(false, maxBallSpeed);
      this._collideNet();

      // Floor hit -> point scored
      if (this.bY >= FLOOR_Y - BALL_R) {
        this.bY = FLOOR_Y - BALL_R;
        this._scorePoint(this.bX >= NET_X);
        break;
      }
    }

    // Update ball trail
    this.trailAccum += clamped;
    if (this.trailAccum >= 0.016) {
      this.trailAccum = 0;
      const limit = Math.min(this.trailCount, MAX_TRAIL - 1);
      for (let i = limit; i > 0; i--) {
        this.trailX[i] = this.trailX[i - 1];
        this.trailY[i] = this.trailY[i - 1];
        this.trailSpike[i] = this.trailSpike[i - 1];
      }
      this.trailX[0] = this.bX;
      this.trailY[0] = this.bY;
      this.trailSpike[0] = this.bSpiked ? 1 : 0;
      if (this.trailCount < MAX_TRAIL) this.trailCount++;
    }
  }
}
