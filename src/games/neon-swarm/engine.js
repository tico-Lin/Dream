/**
 * Dream 2.0 — NEON SWARM Pure ESM Headless Engine (v2.44.0)
 * Classic Vertical Wave Defense Arcade Shooter (Space Invaders / Galaga style):
 * - Zero external dependencies, zero-GC pre-allocated SoA TypedArray pools
 * - 120Hz fixed-timestep accumulator (60Hz/120Hz equivalence & anti-tunneling)
 * - First-input start (formation hovers calmly until player's first move/tap)
 * - Combo-driven firepower escalation (1-stream -> 2-stream -> 3-stream fan)
 * - 3 dual-coded enemy silhouettes + Boss Core every 3rd wave
 * - Hard cap on concurrent enemy projectiles (<= 6) ensuring fair dodge lanes
 * - Player-forgiving hitbox (PLAYER_HIT_R = 8 vs visual 14) & 1.1s hit grace
 * - Strict Test 58 real-time pause support
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const SAFE_TOP = 166;
export const ARENA_TOP = 172;
export const PLAYER_Y = 528;
export const RAIL_TOP = 562;
export const RAIL_BOTTOM = 626;

export const PLAYER_VIS_R = 14;
export const PLAYER_HIT_R = 8;
export const PLAYER_MARGIN = 22;
export const PLAYER_KEY_SPEED = 270;

export const FIXED_DT = 1 / 120;
export const MAX_FRAME_DT = 0.05;

export const MAX_ENEMIES = 48;
export const MAX_PBULLETS = 64;
export const MAX_EBULLETS = 24;
export const MAX_ACTIVE_EBULLETS = 6;

export const ENEMY_SCOUT = 0; // Triangle, 1 HP
export const ENEMY_STRIKER = 1; // Diamond/Hex, 2 HP
export const ENEMY_CARRIER = 2; // Square, 3 HP
export const ENEMY_BOSS = 3; // Octagon Core, Boss wave (every 3rd wave)

export const STATUS_PLAY = 0;
export const STATUS_PAUSED = 1;
export const STATUS_OVER = 2;

export const EVT_FIRE = 1;
export const EVT_ENEMY_HIT = 2;
export const EVT_ENEMY_KILL = 3;
export const EVT_WAVE_CLEAR = 4;
export const EVT_PLAYER_HIT = 5;
export const EVT_GAME_OVER = 6;

const MAX_EVENTS = 32;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class NeonSwarmEngine {
  constructor(seed = 20260244) {
    this.baseSeed = (seed >>> 0) || 20260244;

    // SoA Enemy Pool
    this.eAlive = new Uint8Array(MAX_ENEMIES);
    this.eType = new Uint8Array(MAX_ENEMIES);
    this.eHp = new Uint8Array(MAX_ENEMIES);
    this.eMaxHp = new Uint8Array(MAX_ENEMIES);
    this.eX = new Float32Array(MAX_ENEMIES);
    this.eY = new Float32Array(MAX_ENEMIES);
    this.eBaseX = new Float32Array(MAX_ENEMIES);
    this.eBaseY = new Float32Array(MAX_ENEMIES);
    this.eRadius = new Float32Array(MAX_ENEMIES);
    this.eFlash = new Float32Array(MAX_ENEMIES);

    // SoA Player Bullet Pool
    this.pbAlive = new Uint8Array(MAX_PBULLETS);
    this.pbX = new Float32Array(MAX_PBULLETS);
    this.pbY = new Float32Array(MAX_PBULLETS);
    this.pbVx = new Float32Array(MAX_PBULLETS);
    this.pbVy = new Float32Array(MAX_PBULLETS);

    // SoA Enemy Bullet Pool
    this.ebAlive = new Uint8Array(MAX_EBULLETS);
    this.ebX = new Float32Array(MAX_EBULLETS);
    this.ebY = new Float32Array(MAX_EBULLETS);
    this.ebVx = new Float32Array(MAX_EBULLETS);
    this.ebVy = new Float32Array(MAX_EBULLETS);

    // Event ring buffer
    this.evtType = new Uint8Array(MAX_EVENTS);
    this.evtA = new Int32Array(MAX_EVENTS);
    this.evtB = new Int32Array(MAX_EVENTS);
    this.evtCount = 0;

    this._rng = mulberry32(this.baseSeed);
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
    this.baseSeed = (seed >>> 0) || 20260244;
    this._rng = mulberry32(this.baseSeed);

    this.status = STATUS_PLAY;
    this.started = false;
    this.accum = 0;
    this.timeSec = 0;

    this.playerX = WORLD_W * 0.5;
    this.targetX = WORLD_W * 0.5;
    this.keyDir = 0;
    this.lives = 3;
    this.invulnSec = 0;
    this.hitStopSec = 0;

    this.wave = 1;
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.kills = 0;

    this.fireCd = 0.08;
    this.enemyFireCd = 0.9;
    this.waveBannerSec = 0;
    this.swarmDir = 1;
    this.swarmOffsetX = 0;
    this.swarmDropY = 0;

    this.eAlive.fill(0);
    this.pbAlive.fill(0);
    this.ebAlive.fill(0);
    this.clearEvents();

    this._spawnWave(1);
  }

  getFireTier() {
    if (this.combo >= 14) return 3;
    if (this.combo >= 6) return 2;
    return 1;
  }

  getActiveEnemyCount() {
    let n = 0;
    for (let i = 0; i < MAX_ENEMIES; i++) {
      if (this.eAlive[i]) n++;
    }
    return n;
  }

  getActiveEnemyBulletCount() {
    let n = 0;
    for (let i = 0; i < MAX_EBULLETS; i++) {
      if (this.ebAlive[i]) n++;
    }
    return n;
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

  setPlayerTargetX(x) {
    if (this.status !== STATUS_PLAY) return;
    this.started = true;
    const clamped = Math.max(PLAYER_MARGIN, Math.min(WORLD_W - PLAYER_MARGIN, x));
    this.targetX = clamped;
    this.playerX = clamped;
  }

  setKeyDir(dir) {
    this.keyDir = dir < 0 ? -1 : dir > 0 ? 1 : 0;
    if (this.keyDir !== 0 && this.status === STATUS_PLAY) {
      this.started = true;
    }
  }

  wakeStart() {
    if (this.status === STATUS_PLAY) {
      this.started = true;
    }
  }

  _spawnWave(waveNum) {
    this.eAlive.fill(0);
    this.ebAlive.fill(0);
    this.swarmDir = 1;
    this.swarmOffsetX = 0;
    this.swarmDropY = 0;
    this.enemyFireCd = Math.max(0.45, 0.95 - waveNum * 0.04);

    if (waveNum % 3 === 0) {
      // Boss Wave: 1 central Octagon Core + 4 Striker escorts
      const bossHp = Math.min(250, 12 + waveNum * 3);
      this.eAlive[0] = 1;
      this.eType[0] = ENEMY_BOSS;
      this.eHp[0] = bossHp;
      this.eMaxHp[0] = bossHp;
      this.eBaseX[0] = WORLD_W * 0.5;
      this.eBaseY[0] = ARENA_TOP + 54;
      this.eX[0] = this.eBaseX[0];
      this.eY[0] = this.eBaseY[0];
      this.eRadius[0] = 24;
      this.eFlash[0] = 0;

      const escortXs = [78, 126, 234, 282];
      for (let k = 0; k < escortXs.length; k++) {
        const idx = k + 1;
        this.eAlive[idx] = 1;
        this.eType[idx] = ENEMY_STRIKER;
        this.eHp[idx] = 2;
        this.eMaxHp[idx] = 2;
        this.eBaseX[idx] = escortXs[k];
        this.eBaseY[idx] = ARENA_TOP + 104;
        this.eX[idx] = escortXs[k];
        this.eY[idx] = ARENA_TOP + 104;
        this.eRadius[idx] = 12;
        this.eFlash[idx] = 0;
      }
      return;
    }

    const cols = 6;
    const rows = Math.min(4, 3 + (waveNum >= 4 ? 1 : 0));
    const spacingX = 46;
    const spacingY = 36;
    const startX = (WORLD_W - (cols - 1) * spacingX) * 0.5;
    const startY = ARENA_TOP + 30;

    let idx = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (idx >= MAX_ENEMIES) break;
        let type = ENEMY_SCOUT;
        let hp = 1;
        let rad = 11;

        if (r === 0 && waveNum >= 2) {
          type = ENEMY_CARRIER;
          hp = 3;
          rad = 13;
        } else if (r <= 1) {
          type = ENEMY_STRIKER;
          hp = 2;
          rad = 12;
        }

        this.eAlive[idx] = 1;
        this.eType[idx] = type;
        this.eHp[idx] = hp;
        this.eMaxHp[idx] = hp;
        this.eBaseX[idx] = startX + c * spacingX;
        this.eBaseY[idx] = startY + r * spacingY;
        this.eX[idx] = this.eBaseX[idx];
        this.eY[idx] = this.eBaseY[idx];
        this.eRadius[idx] = rad;
        this.eFlash[idx] = 0;
        idx++;
      }
    }
  }

  _spawnPlayerBullet(x, y, vx, vy) {
    for (let i = 0; i < MAX_PBULLETS; i++) {
      if (!this.pbAlive[i]) {
        this.pbAlive[i] = 1;
        this.pbX[i] = x;
        this.pbY[i] = y;
        this.pbVx[i] = vx;
        this.pbVy[i] = vy;
        this.shotsFired++;
        return true;
      }
    }
    return false;
  }

  _spawnEnemyBullet(x, y, vx, vy) {
    if (this.getActiveEnemyBulletCount() >= MAX_ACTIVE_EBULLETS) return false;
    for (let i = 0; i < MAX_EBULLETS; i++) {
      if (!this.ebAlive[i]) {
        this.ebAlive[i] = 1;
        this.ebX[i] = x;
        this.ebY[i] = y;
        this.ebVx[i] = vx;
        this.ebVy[i] = vy;
        return true;
      }
    }
    return false;
  }

  _firePlayerVolley() {
    const tier = this.getFireTier();
    const vy = -520;
    const py = PLAYER_Y - 16;

    if (tier === 1) {
      this._spawnPlayerBullet(this.playerX, py, 0, vy);
    } else if (tier === 2) {
      this._spawnPlayerBullet(this.playerX - 7, py + 2, 0, vy);
      this._spawnPlayerBullet(this.playerX + 7, py + 2, 0, vy);
    } else {
      this._spawnPlayerBullet(this.playerX, py - 2, 0, vy);
      this._spawnPlayerBullet(this.playerX - 9, py + 4, -55, vy * 0.98);
      this._spawnPlayerBullet(this.playerX + 9, py + 4, 55, vy * 0.98);
    }
    this._pushEvent(EVT_FIRE, tier, 0);
  }

  _fireEnemyVolley() {
    // Collect active shooters without allocating arrays (reservoir sampling)
    let chosen = -1;
    let seen = 0;
    for (let i = 0; i < MAX_ENEMIES; i++) {
      if (!this.eAlive[i]) continue;
      if (this.eType[i] === ENEMY_BOSS) {
        chosen = i;
        break;
      }
      seen++;
      if (this._rng() * seen < 1) {
        chosen = i;
      }
    }
    if (chosen < 0) return;

    const sx = this.eX[chosen];
    const sy = this.eY[chosen] + this.eRadius[chosen] + 4;
    const speed = Math.min(250, 145 + this.wave * 11);

    if (this.eType[chosen] === ENEMY_BOSS) {
      // Rhythmic 3-way fan from boss core
      this._spawnEnemyBullet(sx, sy, 0, speed);
      this._spawnEnemyBullet(sx - 10, sy, -55, speed * 0.95);
      this._spawnEnemyBullet(sx + 10, sy, 55, speed * 0.95);
    } else {
      const aimDx = this.eType[chosen] === ENEMY_CARRIER ? Math.max(-55, Math.min(55, (this.playerX - sx) * 0.25)) : 0;
      this._spawnEnemyBullet(sx, sy, aimDx, speed);
    }
  }

  _damagePlayer() {
    if (this.invulnSec > 0 || this.status !== STATUS_PLAY) return;
    this.lives--;
    this.combo = 0;
    this.invulnSec = 1.1;
    this.hitStopSec = 0.06;
    this._pushEvent(EVT_PLAYER_HIT, this.lives, 0);

    if (this.lives <= 0) {
      this.status = STATUS_OVER;
      this._pushEvent(EVT_GAME_OVER, this.score, this.wave);
    }
  }

  _fixedStep(dt) {
    this.timeSec += dt;

    if (this.invulnSec > 0) {
      this.invulnSec = Math.max(0, this.invulnSec - dt);
    }
    if (this.waveBannerSec > 0) {
      this.waveBannerSec = Math.max(0, this.waveBannerSec - dt);
    }

    // Keyboard movement
    if (this.keyDir !== 0) {
      this.playerX = Math.max(
        PLAYER_MARGIN,
        Math.min(WORLD_W - PLAYER_MARGIN, this.playerX + this.keyDir * PLAYER_KEY_SPEED * dt)
      );
      this.targetX = this.playerX;
    }

    // Update enemy hit-flash timers
    for (let i = 0; i < MAX_ENEMIES; i++) {
      if (this.eAlive[i] && this.eFlash[i] > 0) {
        this.eFlash[i] = Math.max(0, this.eFlash[i] - dt);
      }
    }

    // Before first input, gently breathe formation without firing or descending
    if (!this.started) {
      const sway = Math.sin(this.timeSec * 1.8) * 10;
      for (let i = 0; i < MAX_ENEMIES; i++) {
        if (!this.eAlive[i]) continue;
        this.eX[i] = this.eBaseX[i] + sway;
        this.eY[i] = this.eBaseY[i];
      }
      return;
    }

    // Auto-fire player laser
    this.fireCd -= dt;
    if (this.fireCd <= 0) {
      this._firePlayerVolley();
      this.fireCd = 0.16;
    }

    // Advance swarm horizontal march + boundary bounce & drop
    const activeCount = this.getActiveEnemyCount();
    const speedBoost = 1 + (1 - Math.min(1, activeCount / 18)) * 0.55;
    const marchSpeed = Math.min(110, (34 + this.wave * 6) * speedBoost);
    this.swarmOffsetX += this.swarmDir * marchSpeed * dt;

    let hitWall = false;
    for (let i = 0; i < MAX_ENEMIES; i++) {
      if (!this.eAlive[i]) continue;
      const nx = this.eBaseX[i] + this.swarmOffsetX;
      const r = this.eRadius[i];
      if ((this.swarmDir > 0 && nx + r >= WORLD_W - 10) || (this.swarmDir < 0 && nx - r <= 10)) {
        hitWall = true;
        break;
      }
    }

    if (hitWall) {
      this.swarmDir = -this.swarmDir;
      // Boss waves oscillate gently without crushing into bottom
      const drop = this.wave % 3 === 0 ? 6 : 14;
      this.swarmDropY += drop;
    }

    // Update enemy positions and check breach
    for (let i = 0; i < MAX_ENEMIES; i++) {
      if (!this.eAlive[i]) continue;
      this.eX[i] = this.eBaseX[i] + this.swarmOffsetX;
      this.eY[i] = this.eBaseY[i] + this.swarmDropY;
      if (this.eY[i] + this.eRadius[i] >= PLAYER_Y - 12) {
        this.lives = 0;
        this.status = STATUS_OVER;
        this._pushEvent(EVT_GAME_OVER, this.score, this.wave);
        return;
      }
    }

    // Enemy volley cadence
    this.enemyFireCd -= dt;
    if (this.enemyFireCd <= 0) {
      this._fireEnemyVolley();
      const baseCd = Math.max(0.38, 0.92 - this.wave * 0.05);
      this.enemyFireCd = baseCd * (0.8 + this._rng() * 0.4);
    }

    // Move player bullets & check enemy hits
    for (let b = 0; b < MAX_PBULLETS; b++) {
      if (!this.pbAlive[b]) continue;
      this.pbX[b] += this.pbVx[b] * dt;
      this.pbY[b] += this.pbVy[b] * dt;

      if (this.pbY[b] < ARENA_TOP - 8 || this.pbX[b] < -8 || this.pbX[b] > WORLD_W + 8) {
        this.pbAlive[b] = 0;
        continue;
      }

      const bx = this.pbX[b];
      const by = this.pbY[b];
      for (let e = 0; e < MAX_ENEMIES; e++) {
        if (!this.eAlive[e]) continue;
        const dx = bx - this.eX[e];
        const dy = by - this.eY[e];
        const hitR = this.eRadius[e] + 4;
        if (dx * dx + dy * dy <= hitR * hitR) {
          this.pbAlive[b] = 0;
          this.shotsHit++;
          this.eHp[e]--;
          this.eFlash[e] = 0.09;

          if (this.eHp[e] <= 0) {
            this.eAlive[e] = 0;
            this.kills++;
            this.combo++;
            if (this.combo > this.bestCombo) this.bestCombo = this.combo;
            const pts =
              this.eType[e] === ENEMY_BOSS
                ? 1000
                : this.eType[e] === ENEMY_CARRIER
                  ? 350
                  : this.eType[e] === ENEMY_STRIKER
                    ? 200
                    : 100;
            const mult = Math.min(4, 1 + Math.floor(this.combo / 6) * 0.5);
            this.score += Math.round(pts * mult);
            this._pushEvent(EVT_ENEMY_KILL, e, this.eType[e]);
          } else {
            this._pushEvent(EVT_ENEMY_HIT, e, this.eType[e]);
          }
          break;
        }
      }
    }

    // Move enemy bullets & check forgiving player hitbox
    for (let b = 0; b < MAX_EBULLETS; b++) {
      if (!this.ebAlive[b]) continue;
      this.ebX[b] += this.ebVx[b] * dt;
      this.ebY[b] += this.ebVy[b] * dt;

      if (this.ebY[b] > RAIL_TOP + 6 || this.ebX[b] < -12 || this.ebX[b] > WORLD_W + 12) {
        this.ebAlive[b] = 0;
        continue;
      }

      const dx = this.ebX[b] - this.playerX;
      const dy = this.ebY[b] - PLAYER_Y;
      const hitR = PLAYER_HIT_R + 4;
      if (dx * dx + dy * dy <= hitR * hitR) {
        this.ebAlive[b] = 0;
        this._damagePlayer();
        if (this.status !== STATUS_PLAY) return;
      }
    }

    // Check wave clear
    if (this.getActiveEnemyCount() === 0) {
      this.score += 250 * this.wave;
      this._pushEvent(EVT_WAVE_CLEAR, this.wave, this.score);
      this.wave++;
      this.waveBannerSec = 1.2;
      this._spawnWave(this.wave);
    }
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
