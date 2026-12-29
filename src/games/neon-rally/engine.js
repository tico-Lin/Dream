/**
 * Dream 2.0 — NEON RALLY Headless Deterministic Engine
 * True 2D half-court neon air hockey vs dynamic AI.
 * Zero external dependencies, fixed 120Hz sub-step physics (60/120Hz parity),
 * anti-tunneling speed clamp, momentum-transfer smash hits, anti-corner-stuck nudge,
 * 3 objective difficulty tiers (輕鬆 / 標準 / 挑戰), and strict Test 58 pause idempotency.
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const SAFE_TOP = 166;

export const RINK_LEFT = 16;
export const RINK_RIGHT = 344;
export const RINK_TOP = 172;
export const RINK_BOTTOM = 620;
export const RINK_MID_Y = 396;
export const RINK_CENTER_X = 180;

export const GOAL_W = 136;
export const GOAL_LEFT = RINK_CENTER_X - GOAL_W * 0.5; // 112
export const GOAL_RIGHT = RINK_CENTER_X + GOAL_W * 0.5; // 248

export const STRIKER_R = 24; // 48px diameter >= 44px WCAG 2.2 AAA
export const PUCK_R = 13;
export const WIN_GOALS = 5;

export const FIXED_DT = 1 / 120;
export const MAX_DT = 0.05;
export const MAX_PUCK_SPEED = 640;
export const SMASH_SPEED = 450;
export const SERVE_COOLDOWN_SEC = 0.75;
export const TRAIL_CAP = 14;

export const MODE_CHILL = 0;
export const MODE_STANDARD = 1;
export const MODE_INTENSE = 2;

export const MODE_META = [
  {
    id: "chill",
    label: "輕鬆",
    mult: 1.0,
    aiSpeed: 225,
    aiChaseY: 292,
    aiErr: 22,
    aiStrikeSpd: 265,
    serveSpd: 230,
  },
  {
    id: "standard",
    label: "標準",
    mult: 1.25,
    aiSpeed: 320,
    aiChaseY: 344,
    aiErr: 13,
    aiStrikeSpd: 365,
    serveSpd: 270,
  },
  {
    id: "intense",
    label: "挑戰",
    mult: 1.5,
    aiSpeed: 420,
    aiChaseY: 366,
    aiErr: 5,
    aiStrikeSpd: 455,
    serveSpd: 315,
  },
];

export const STATUS_PLAY = 0;
export const STATUS_PAUSED = 1;
export const STATUS_OVER = 2;

export const EVT_PLAYER_HIT = 1;
export const EVT_SMASH_HIT = 2;
export const EVT_AI_HIT = 3;
export const EVT_WALL_HIT = 4;
export const EVT_PLAYER_GOAL = 5;
export const EVT_AI_GOAL = 6;
export const EVT_MATCH_WIN = 7;
export const EVT_MATCH_LOSE = 8;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export class NeonRallyEngine {
  constructor(seed = 2026045, modeIndex = MODE_STANDARD) {
    this.initialSeed = seed >>> 0;
    this.modeIndex = clamp(modeIndex | 0, MODE_CHILL, MODE_INTENSE);
    this.events = new Uint8Array(16);
    this.eventCount = 0;

    this.trailX = new Float32Array(TRAIL_CAP);
    this.trailY = new Float32Array(TRAIL_CAP);
    this.trailHead = 0;
    this.trailLen = 0;

    this.reset(this.initialSeed, this.modeIndex);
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

  setMode(modeIndex) {
    this.modeIndex = clamp(modeIndex | 0, MODE_CHILL, MODE_INTENSE);
    this.reset(this.initialSeed, this.modeIndex);
  }

  reset(seed = this.initialSeed, modeIndex = this.modeIndex) {
    this.initialSeed = seed >>> 0;
    this._rng = this.initialSeed || 1;
    this.modeIndex = clamp(modeIndex | 0, MODE_CHILL, MODE_INTENSE);

    this.status = STATUS_PLAY;
    this.started = false;
    this.timeSec = 0;
    this._accum = 0;
    this.eventCount = 0;

    this.playerGoals = 0;
    this.aiGoals = 0;
    this.score = 0;
    this.rally = 0;
    this.bestRally = 0;
    this.playerHits = 0;
    this.smashHits = 0;
    this.playerWon = false;

    this.serveTimer = 0;
    this.serveSide = 1; // 1 = serve toward player, -1 = toward AI
    this.stuckTimer = 0;
    this.lastHitX = RINK_CENTER_X;
    this.lastHitY = RINK_MID_Y;

    // Player striker (lower half)
    this.pX = RINK_CENTER_X;
    this.pY = RINK_BOTTOM - 76;
    this.pTargetX = this.pX;
    this.pTargetY = this.pY;
    this.pVx = 0;
    this.pVy = 0;

    // AI striker (upper half)
    this.aiX = RINK_CENTER_X;
    this.aiY = RINK_TOP + 76;
    this.aiVx = 0;
    this.aiVy = 0;
    this._aiErrOffset = 0;
    this._aiErrTimer = 0;

    // Puck
    this._resetPuck(0);
    this.trailHead = 0;
    this.trailLen = 0;
  }

  _resetPuck(serveDir) {
    this.puckX = RINK_CENTER_X;
    this.puckY = RINK_MID_Y;
    this.stuckTimer = 0;
    this.trailHead = 0;
    this.trailLen = 0;

    if (serveDir === 0) {
      this.puckVx = 0;
      this.puckVy = 0;
      return;
    }

    const meta = MODE_META[this.modeIndex];
    const angleSpread = (this._nextRand() - 0.5) * 0.72;
    const spd = meta.serveSpd;
    this.puckVx = Math.sin(angleSpread) * spd;
    this.puckVy = Math.cos(angleSpread) * spd * serveDir;
  }

  wakeStart() {
    if (this.status !== STATUS_PLAY || this.started) return false;
    this.started = true;
    this.serveSide = 1;
    this._resetPuck(1);
    return true;
  }

  setPlayerTarget(x, y) {
    const minX = RINK_LEFT + STRIKER_R;
    const maxX = RINK_RIGHT - STRIKER_R;
    const minY = RINK_MID_Y + STRIKER_R;
    const maxY = RINK_BOTTOM - STRIKER_R;
    this.pTargetX = clamp(x, minX, maxX);
    this.pTargetY = clamp(y, minY, maxY);
  }

  movePlayerBy(dx, dy) {
    this.setPlayerTarget(this.pTargetX + dx, this.pTargetY + dy);
  }

  setPaused(paused) {
    if (this.status === STATUS_OVER) return false;
    const next = paused ? STATUS_PAUSED : STATUS_PLAY;
    if (this.status === next) return false;
    this.status = next;
    return true;
  }

  getRank() {
    if (this.playerWon) {
      if (this.aiGoals === 0) return "S";
      if (this.aiGoals <= 2) return "A";
      return "B";
    }
    if (this.playerGoals >= 3) return "B";
    return "C";
  }

  getAccuracy() {
    const total = this.playerGoals + this.aiGoals;
    if (total <= 0) return 0;
    return Math.round((this.playerGoals / total) * 100);
  }

  step(dt) {
    this.eventCount = 0;
    if (this.status !== STATUS_PLAY) return 0;

    const clampedDt = clamp(Number.isFinite(dt) ? dt : 0, 0, MAX_DT);
    if (!this.started) {
      // Gently glide player striker to target even before first serve
      this._stepPlayer(clampedDt);
      return 0;
    }

    this._accum += clampedDt;
    let steps = 0;
    while (this._accum >= FIXED_DT - 1e-9 && steps < 8) {
      this._accum -= FIXED_DT;
      this._subStep(FIXED_DT);
      steps++;
      if (this.status !== STATUS_PLAY) break;
    }
    return this.eventCount;
  }

  _stepPlayer(dt) {
    if (dt <= 0) return;
    const prevX = this.pX;
    const prevY = this.pY;
    const maxStep = 980 * dt;
    const dx = this.pTargetX - this.pX;
    const dy = this.pTargetY - this.pY;
    const dist = Math.hypot(dx, dy);
    if (dist <= maxStep || dist < 1e-4) {
      this.pX = this.pTargetX;
      this.pY = this.pTargetY;
    } else {
      const inv = maxStep / dist;
      this.pX += dx * inv;
      this.pY += dy * inv;
    }
    this.pX = clamp(this.pX, RINK_LEFT + STRIKER_R, RINK_RIGHT - STRIKER_R);
    this.pY = clamp(this.pY, RINK_MID_Y + STRIKER_R, RINK_BOTTOM - STRIKER_R);
    this.pVx = (this.pX - prevX) / dt;
    this.pVy = (this.pY - prevY) / dt;
  }

  _stepAI(dt) {
    const meta = MODE_META[this.modeIndex];
    this._aiErrTimer -= dt;
    if (this._aiErrTimer <= 0) {
      this._aiErrTimer = 0.28 + this._nextRand() * 0.24;
      this._aiErrOffset = (this._nextRand() * 2 - 1) * meta.aiErr;
    }

    const minX = RINK_LEFT + STRIKER_R;
    const maxX = RINK_RIGHT - STRIKER_R;
    const minY = RINK_TOP + STRIKER_R + 6;
    const maxY = RINK_MID_Y - STRIKER_R;

    let goalX = RINK_CENTER_X;
    let goalY = RINK_TOP + 62;
    let maxSpd = meta.aiSpeed;

    if (this.serveTimer <= 0) {
      const puckInAiHalf = this.puckY < RINK_MID_Y + 12;
      if (puckInAiHalf) {
        if (this.puckY < this.aiY - 4) {
          // Puck is behind AI: retreat laterally to avoid own-goal
          goalX = this.puckX < RINK_CENTER_X ? this.puckX + 46 : this.puckX - 46;
          goalY = Math.max(minY, this.puckY - 22);
          maxSpd = meta.aiSpeed * 0.92;
        } else {
          // Attack puck toward player goal
          const aimX = RINK_CENTER_X + this._aiErrOffset * 1.4;
          const toGoalX = aimX - this.puckX;
          const toGoalY = RINK_BOTTOM - this.puckY;
          const len = Math.hypot(toGoalX, toGoalY) || 1;
          goalX = this.puckX - (toGoalX / len) * 14 + this._aiErrOffset * 0.5;
          goalY = clamp(this.puckY - (toGoalY / len) * 10, minY, meta.aiChaseY);
          maxSpd = meta.aiStrikeSpd;
        }
      } else {
        // Defensive tracking when puck is in player half
        const trackX =
          this.puckVy < -20
            ? this.puckX + this.puckVx * 0.18
            : RINK_CENTER_X + (this.puckX - RINK_CENTER_X) * 0.55;
        goalX = trackX + this._aiErrOffset;
        goalY = RINK_TOP + 58;
        maxSpd = meta.aiSpeed * 0.85;
      }
    }

    goalX = clamp(goalX, minX, maxX);
    goalY = clamp(goalY, minY, maxY);

    const prevX = this.aiX;
    const prevY = this.aiY;
    const dx = goalX - this.aiX;
    const dy = goalY - this.aiY;
    const dist = Math.hypot(dx, dy);
    const maxStep = maxSpd * dt;
    if (dist <= maxStep || dist < 1e-4) {
      this.aiX = goalX;
      this.aiY = goalY;
    } else {
      const inv = maxStep / dist;
      this.aiX += dx * inv;
      this.aiY += dy * inv;
    }
    this.aiX = clamp(this.aiX, minX, maxX);
    this.aiY = clamp(this.aiY, minY, maxY);
    this.aiVx = (this.aiX - prevX) / dt;
    this.aiVy = (this.aiY - prevY) / dt;
  }

  _resolveStrikerHit(sx, sy, svx, svy, isPlayer) {
    const dx = this.puckX - sx;
    const dy = this.puckY - sy;
    const minDist = STRIKER_R + PUCK_R;
    const distSq = dx * dx + dy * dy;
    if (distSq >= minDist * minDist) return false;

    const dist = Math.sqrt(distSq);
    let nx = 0;
    let ny = isPlayer ? -1 : 1;
    if (dist > 1e-4) {
      nx = dx / dist;
      ny = dy / dist;
    }

    // Separate overlap cleanly
    this.puckX = sx + nx * (minDist + 0.5);
    this.puckY = sy + ny * (minDist + 0.5);

    // Relative velocity along normal
    const rvx = this.puckVx - svx;
    const rvy = this.puckVy - svy;
    const relNormal = rvx * nx + rvy * ny;

    if (relNormal < 0) {
      const restitution = 0.92;
      this.puckVx -= (1 + restitution) * relNormal * nx;
      this.puckVy -= (1 + restitution) * relNormal * ny;
    }

    // Transfer striker momentum + angle control
    this.puckVx += svx * 0.48 + nx * 55;
    this.puckVy += svy * 0.48 + ny * 55;

    // Ensure crisp minimum exit speed & clamp maximum speed
    const spd = Math.hypot(this.puckVx, this.puckVy);
    const minSpd = 210;
    if (spd < minSpd) {
      const scale = minSpd / (spd || 1);
      this.puckVx *= scale;
      this.puckVy *= scale;
    } else if (spd > MAX_PUCK_SPEED) {
      const scale = MAX_PUCK_SPEED / spd;
      this.puckVx *= scale;
      this.puckVy *= scale;
    }

    this.lastHitX = this.puckX;
    this.lastHitY = this.puckY;
    this.stuckTimer = 0;

    if (isPlayer) {
      this.playerHits++;
      this.rally++;
      if (this.rally > this.bestRally) this.bestRally = this.rally;
      const finalSpd = Math.hypot(this.puckVx, this.puckVy);
      const isSmash = finalSpd >= SMASH_SPEED;
      const meta = MODE_META[this.modeIndex];
      const basePts = 10 * Math.min(this.rally, 12) + (isSmash ? 25 : 0);
      this.score += Math.round(basePts * meta.mult);
      if (isSmash) {
        this.smashHits++;
        this._pushEvent(EVT_SMASH_HIT);
      } else {
        this._pushEvent(EVT_PLAYER_HIT);
      }
    } else {
      this._pushEvent(EVT_AI_HIT);
    }
    return true;
  }

  _subStep(dt) {
    this.timeSec += dt;
    this._stepPlayer(dt);
    this._stepAI(dt);

    if (this.serveTimer > 0) {
      this.serveTimer -= dt;
      if (this.serveTimer <= 0) {
        this.serveTimer = 0;
        this._resetPuck(this.serveSide);
      }
      return;
    }

    // Move puck & apply subtle air-table friction
    this.puckX += this.puckVx * dt;
    this.puckY += this.puckVy * dt;
    this.puckVx *= 0.9993;
    this.puckVy *= 0.9993;

    // Trail update (every 2nd substep roughly -> smooth 60fps ring)
    if (((this.timeSec * 120) | 0) % 2 === 0) {
      this.trailX[this.trailHead] = this.puckX;
      this.trailY[this.trailHead] = this.puckY;
      this.trailHead = (this.trailHead + 1) % TRAIL_CAP;
      if (this.trailLen < TRAIL_CAP) this.trailLen++;
    }

    // Side wall collisions
    let wallHit = false;
    if (this.puckX - PUCK_R < RINK_LEFT) {
      this.puckX = RINK_LEFT + PUCK_R;
      this.puckVx = Math.abs(this.puckVx) * 0.94;
      wallHit = true;
    } else if (this.puckX + PUCK_R > RINK_RIGHT) {
      this.puckX = RINK_RIGHT - PUCK_R;
      this.puckVx = -Math.abs(this.puckVx) * 0.94;
      wallHit = true;
    }

    const inGoalX = this.puckX > GOAL_LEFT + PUCK_R * 0.4 && this.puckX < GOAL_RIGHT - PUCK_R * 0.4;

    // Top wall / AI goal
    if (this.puckY - PUCK_R < RINK_TOP) {
      if (inGoalX) {
        if (this.puckY < RINK_TOP - PUCK_R * 0.6) {
          this._scoreGoal(true);
          return;
        }
      } else {
        this.puckY = RINK_TOP + PUCK_R;
        this.puckVy = Math.abs(this.puckVy) * 0.94;
        wallHit = true;
      }
    }

    // Bottom wall / Player goal
    if (this.puckY + PUCK_R > RINK_BOTTOM) {
      if (inGoalX) {
        if (this.puckY > RINK_BOTTOM + PUCK_R * 0.6) {
          this._scoreGoal(false);
          return;
        }
      } else {
        this.puckY = RINK_BOTTOM - PUCK_R;
        this.puckVy = -Math.abs(this.puckVy) * 0.94;
        wallHit = true;
      }
    }

    if (wallHit) {
      this.lastHitX = this.puckX;
      this.lastHitY = this.puckY;
      this._pushEvent(EVT_WALL_HIT);
    }

    // Striker collisions
    this._resolveStrikerHit(this.pX, this.pY, this.pVx, this.pVy, true);
    this._resolveStrikerHit(this.aiX, this.aiY, this.aiVx, this.aiVy, false);

    // Clamp puck inside rink after striker push (except inside goal mouth)
    this.puckX = clamp(this.puckX, RINK_LEFT + PUCK_R, RINK_RIGHT - PUCK_R);
    if (!inGoalX) {
      this.puckY = clamp(this.puckY, RINK_TOP + PUCK_R, RINK_BOTTOM - PUCK_R);
    }

    // Anti-corner-stuck nudge
    const spd = Math.hypot(this.puckVx, this.puckVy);
    if (spd < 55) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 0.6) {
        const toCx = RINK_CENTER_X - this.puckX;
        const toCy = RINK_MID_Y - this.puckY;
        const len = Math.hypot(toCx, toCy) || 1;
        this.puckVx += (toCx / len) * 180;
        this.puckVy += (toCy / len) * 180;
        this.stuckTimer = 0;
      }
    } else {
      this.stuckTimer = 0;
    }
  }

  _scoreGoal(playerScored) {
    const meta = MODE_META[this.modeIndex];
    if (playerScored) {
      this.playerGoals++;
      const goalPts = Math.round((200 + this.rally * 15) * meta.mult);
      this.score += goalPts;
      this.rally = 0;
      this.serveSide = -1;
      this._pushEvent(EVT_PLAYER_GOAL);
    } else {
      this.aiGoals++;
      this.rally = 0;
      this.serveSide = 1;
      this._pushEvent(EVT_AI_GOAL);
    }

    this._resetPuck(0);

    if (this.playerGoals >= WIN_GOALS) {
      this.playerWon = true;
      this.score += Math.round(500 * meta.mult);
      this.status = STATUS_OVER;
      this._pushEvent(EVT_MATCH_WIN);
    } else if (this.aiGoals >= WIN_GOALS) {
      this.playerWon = false;
      this.status = STATUS_OVER;
      this._pushEvent(EVT_MATCH_LOSE);
    } else {
      this.serveTimer = SERVE_COOLDOWN_SEC;
    }
  }
}
