/**
 * NEON BASTION — Headless Zero-GC Arcade Defense Engine
 * Pure ESM, zero external dependencies, TypedArray SoA pools for 60/120Hz.
 * World coordinates: 360 x 640 portrait logical canvas, safe top y >= 166.
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const SAFE_TOP_Y = 166;
export const AIM_MIN_Y = SAFE_TOP_Y + 6; // 172
export const AIM_MAX_Y = 528;
export const DOME_Y = 568;
export const GROUND_Y = 584;
export const LAUNCHER_X = WORLD_W * 0.5; // 180
export const LAUNCHER_Y = 574;

export const MAX_ENEMIES = 48;
export const MAX_INTERCEPTORS = 24;
export const MAX_BLASTS = 32;
export const MAX_DOMES = 5;
export const MAX_EVENTS = 64;

export const KIND_NORMAL = 0;
export const KIND_SPLITTER = 1;
export const KIND_DART = 2;

export const EVT_LAUNCH = 1;
export const EVT_BLAST = 2;
export const EVT_INTERCEPT = 3;
export const EVT_CHAIN = 4;
export const EVT_DOME_HIT = 5;
export const EVT_WAVE_CLEAR = 6;
export const EVT_GAME_OVER = 7;
export const EVT_NO_ENERGY = 8;
export const EVT_DOME_REPAIR = 9;

export const BASTION_MODE_ORDER = Object.freeze(["relaxed", "standard", "challenge"]);

export const BASTION_MODES = {
  relaxed: {
    id: "relaxed",
    label: "輕鬆 慢速",
    domes: 5,
    enemySpeedBase: 46,
    enemySpeedPerWave: 5.5,
    blastRadius: 56,
    blastExpandDur: 0.34,
    blastHoldDur: 0.24,
    energyMax: 6,
    energyRegenSec: 0.54,
    splitWave: 5,
    dartWave: 4,
    waveCountBase: 8,
    spawnIntervalBase: 1.35,
    scoreMult: 1.0,
  },
  standard: {
    id: "standard",
    label: "標準 雙波",
    domes: 4,
    enemySpeedBase: 62,
    enemySpeedPerWave: 7.5,
    blastRadius: 48,
    blastExpandDur: 0.30,
    blastHoldDur: 0.20,
    energyMax: 5,
    energyRegenSec: 0.60,
    splitWave: 3,
    dartWave: 2,
    waveCountBase: 10,
    spawnIntervalBase: 1.12,
    scoreMult: 1.25,
  },
  challenge: {
    id: "challenge",
    label: "挑戰 極速",
    domes: 3,
    enemySpeedBase: 78,
    enemySpeedPerWave: 9.5,
    blastRadius: 42,
    blastExpandDur: 0.26,
    blastHoldDur: 0.17,
    energyMax: 5,
    energyRegenSec: 0.66,
    splitWave: 2,
    dartWave: 1,
    waveCountBase: 12,
    spawnIntervalBase: 0.92,
    scoreMult: 1.6,
  },
};

export function normalizeBastionMode(raw) {
  return typeof raw === "string" && Object.prototype.hasOwnProperty.call(BASTION_MODES, raw)
    ? raw
    : "standard";
}

export function computeBastionRank(rawScore) {
  const s = Number.isFinite(rawScore) ? rawScore : 0;
  if (s >= 4000) return "S";
  if (s >= 2000) return "A";
  if (s >= 800) return "B";
  return "C";
}

const DOME_LAYOUTS = {
  3: [68, 180, 292],
  4: [52, 134, 226, 308],
  5: [42, 111, 180, 249, 318],
};

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class NeonBastionEngine {
  constructor(modeId = "standard", seed = 26501) {
    this.seed = seed >>> 0;
    this.rng = createRng(this.seed);

    // Pre-allocated SoA Enemy Pool
    this.enemyActive = new Uint8Array(MAX_ENEMIES);
    this.enemyKind = new Uint8Array(MAX_ENEMIES);
    this.enemySplitDone = new Uint8Array(MAX_ENEMIES);
    this.enemyStartX = new Float32Array(MAX_ENEMIES);
    this.enemyStartY = new Float32Array(MAX_ENEMIES);
    this.enemyX = new Float32Array(MAX_ENEMIES);
    this.enemyY = new Float32Array(MAX_ENEMIES);
    this.enemyVx = new Float32Array(MAX_ENEMIES);
    this.enemyVy = new Float32Array(MAX_ENEMIES);
    this.enemyTargetX = new Float32Array(MAX_ENEMIES);
    this.enemyTargetY = new Float32Array(MAX_ENEMIES);

    // Pre-allocated SoA Interceptor Pool
    this.intActive = new Uint8Array(MAX_INTERCEPTORS);
    this.intStartX = new Float32Array(MAX_INTERCEPTORS);
    this.intStartY = new Float32Array(MAX_INTERCEPTORS);
    this.intX = new Float32Array(MAX_INTERCEPTORS);
    this.intY = new Float32Array(MAX_INTERCEPTORS);
    this.intTargetX = new Float32Array(MAX_INTERCEPTORS);
    this.intTargetY = new Float32Array(MAX_INTERCEPTORS);

    // Pre-allocated SoA Blast Ring Pool
    this.blastActive = new Uint8Array(MAX_BLASTS);
    this.blastChain = new Uint8Array(MAX_BLASTS);
    this.blastX = new Float32Array(MAX_BLASTS);
    this.blastY = new Float32Array(MAX_BLASTS);
    this.blastR = new Float32Array(MAX_BLASTS);
    this.blastMaxR = new Float32Array(MAX_BLASTS);
    this.blastAge = new Float32Array(MAX_BLASTS);
    this.blastExpandDur = new Float32Array(MAX_BLASTS);
    this.blastTotalDur = new Float32Array(MAX_BLASTS);

    // Pre-allocated Shield Domes
    this.domeAlive = new Uint8Array(MAX_DOMES);
    this.domeX = new Float32Array(MAX_DOMES);
    this.domeFlash = new Float32Array(MAX_DOMES);
    this.domeCount = 4;

    // Zero-GC Event Ring Buffer
    this.evtType = new Uint8Array(MAX_EVENTS);
    this.evtX = new Float32Array(MAX_EVENTS);
    this.evtY = new Float32Array(MAX_EVENTS);
    this.evtVal = new Int16Array(MAX_EVENTS);
    this.evtCount = 0;

    this.modeId = "standard";
    this.cfg = BASTION_MODES.standard;
    this.state = "ready"; // ready | playing | paused | gameover
    this.score = 0;
    this.rawScore = 0;
    this.wave = 1;
    this.combo = 0;
    this.maxChain = 0;
    this.intercepts = 0;
    this.shotsFired = 0;
    this.energy = 5;
    this.waveRemainingToSpawn = 0;
    this.waveSpawnTimer = 0;
    this.waveDelayTimer = 0;
    this.waveDomeHits = 0;

    // Keyboard reticle coordinates
    this.reticleX = WORLD_W * 0.5;
    this.reticleY = 340;

    this.reset(modeId, seed);
  }

  _emit(type, x, y, val = 0) {
    if (this.evtCount >= MAX_EVENTS) return;
    const i = this.evtCount++;
    this.evtType[i] = type;
    this.evtX[i] = x;
    this.evtY[i] = y;
    this.evtVal[i] = val;
  }

  consumeEvents() {
    const n = this.evtCount;
    this.evtCount = 0;
    return n;
  }

  reset(modeId = this.modeId, seed = this.seed) {
    this.modeId = normalizeBastionMode(modeId);
    this.cfg = BASTION_MODES[this.modeId];
    this.seed = seed >>> 0;
    this.rng = createRng(this.seed);

    this.enemyActive.fill(0);
    this.intActive.fill(0);
    this.blastActive.fill(0);
    this.domeAlive.fill(0);
    this.domeFlash.fill(0);
    this.evtCount = 0;

    this.domeCount = this.cfg.domes;
    const layout = DOME_LAYOUTS[this.domeCount] || DOME_LAYOUTS[4];
    for (let i = 0; i < this.domeCount; i++) {
      this.domeAlive[i] = 1;
      this.domeX[i] = layout[i];
      this.domeFlash[i] = 0;
    }

    this.state = "ready";
    this.score = 0;
    this.rawScore = 0;
    this.wave = 1;
    this.combo = 0;
    this.maxChain = 0;
    this.intercepts = 0;
    this.shotsFired = 0;
    this.energy = this.cfg.energyMax;
    this.waveDelayTimer = 0;
    this.waveDomeHits = 0;
    this.reticleX = WORLD_W * 0.5;
    this.reticleY = 340;
    this._setupWave(1);
  }

  _setupWave(waveNum) {
    this.wave = waveNum;
    this.waveDomeHits = 0;
    this.waveRemainingToSpawn = this.cfg.waveCountBase + (waveNum - 1) * 3;
    this.waveSpawnTimer = 0.35;
  }

  start() {
    if (this.state === "ready") {
      this.state = "playing";
    } else if (this.state === "gameover") {
      this.reset(this.modeId, (this.seed + 7919) >>> 0);
      this.state = "playing";
    }
  }

  pause() {
    if (this.state === "playing") {
      this.state = "paused";
      return true;
    }
    return false;
  }

  resume() {
    if (this.state === "paused") {
      this.state = "playing";
      return true;
    }
    return false;
  }

  getAliveDomeCount() {
    let n = 0;
    for (let i = 0; i < this.domeCount; i++) {
      if (this.domeAlive[i]) n += 1;
    }
    return n;
  }

  getActiveEnemyCount() {
    let n = 0;
    for (let i = 0; i < MAX_ENEMIES; i++) {
      if (this.enemyActive[i]) n += 1;
    }
    return n;
  }

  getActiveBlastCount() {
    let n = 0;
    for (let i = 0; i < MAX_BLASTS; i++) {
      if (this.blastActive[i]) n += 1;
    }
    return n;
  }

  fireAt(rawX, rawY) {
    if (this.state === "ready") {
      this.state = "playing";
    }
    if (this.state !== "playing") return false;

    const tx = Math.max(18, Math.min(WORLD_W - 18, rawX));
    const ty = Math.max(AIM_MIN_Y, Math.min(AIM_MAX_Y, rawY));
    this.reticleX = tx;
    this.reticleY = ty;

    if (this.energy < 1) {
      this._emit(EVT_NO_ENERGY, tx, ty, 0);
      return false;
    }

    let slot = -1;
    for (let i = 0; i < MAX_INTERCEPTORS; i++) {
      if (!this.intActive[i]) {
        slot = i;
        break;
      }
    }
    if (slot === -1) return false;

    this.energy -= 1;
    this.shotsFired += 1;
    this.intActive[slot] = 1;
    this.intStartX[slot] = LAUNCHER_X;
    this.intStartY[slot] = LAUNCHER_Y;
    this.intX[slot] = LAUNCHER_X;
    this.intY[slot] = LAUNCHER_Y;
    this.intTargetX[slot] = tx;
    this.intTargetY[slot] = ty;

    this._emit(EVT_LAUNCH, tx, ty, Math.floor(this.energy));
    return true;
  }

  _spawnBlast(x, y, chainLevel) {
    let slot = -1;
    for (let i = 0; i < MAX_BLASTS; i++) {
      if (!this.blastActive[i]) {
        slot = i;
        break;
      }
    }
    if (slot === -1) return false;

    const scale = chainLevel === 0 ? 1.0 : Math.max(0.76, 0.90 - chainLevel * 0.02);
    this.blastActive[slot] = 1;
    this.blastChain[slot] = Math.min(12, chainLevel);
    this.blastX[slot] = x;
    this.blastY[slot] = y;
    this.blastR[slot] = 6;
    this.blastMaxR[slot] = this.cfg.blastRadius * scale;
    this.blastAge[slot] = 0;
    this.blastExpandDur[slot] = this.cfg.blastExpandDur;
    this.blastTotalDur[slot] = this.cfg.blastExpandDur + this.cfg.blastHoldDur + 0.16;

    this._emit(EVT_BLAST, x, y, chainLevel);
    return true;
  }

  _pickAliveDomeIndex() {
    let aliveCount = 0;
    for (let i = 0; i < this.domeCount; i++) {
      if (this.domeAlive[i]) aliveCount += 1;
    }
    if (aliveCount === 0) return -1;
    let pick = Math.floor(this.rng() * aliveCount);
    for (let i = 0; i < this.domeCount; i++) {
      if (this.domeAlive[i]) {
        if (pick === 0) return i;
        pick -= 1;
      }
    }
    return 0;
  }

  _spawnEnemy(overrideStartX = -1, overrideStartY = -1, overrideKind = -1) {
    let slot = -1;
    for (let i = 0; i < MAX_ENEMIES; i++) {
      if (!this.enemyActive[i]) {
        slot = i;
        break;
      }
    }
    if (slot === -1) return false;

    const domeIdx = this._pickAliveDomeIndex();
    if (domeIdx === -1) return false;

    const sx = overrideStartX >= 0 ? overrideStartX : 24 + this.rng() * (WORLD_W - 48);
    const sy = overrideStartY >= 0 ? overrideStartY : SAFE_TOP_Y - 6;
    const tx = this.domeX[domeIdx] + (this.rng() - 0.5) * 14;
    const ty = DOME_Y;

    let kind = overrideKind;
    if (kind < 0) {
      const r = this.rng();
      if (this.wave >= this.cfg.splitWave && r < 0.24) {
        kind = KIND_SPLITTER;
      } else if (this.wave >= this.cfg.dartWave && r < 0.44) {
        kind = KIND_DART;
      } else {
        kind = KIND_NORMAL;
      }
    }

    const baseSpd = this.cfg.enemySpeedBase + (this.wave - 1) * this.cfg.enemySpeedPerWave;
    const kindMult = kind === KIND_DART ? 1.32 : kind === KIND_SPLITTER ? 0.90 : 1.0;
    const spd = Math.min(230, baseSpd * kindMult * (0.92 + this.rng() * 0.16));

    const dx = tx - sx;
    const dy = ty - sy;
    const dist = Math.hypot(dx, dy) || 1;

    this.enemyActive[slot] = 1;
    this.enemyKind[slot] = kind;
    this.enemySplitDone[slot] = overrideKind >= 0 ? 1 : 0;
    this.enemyStartX[slot] = sx;
    this.enemyStartY[slot] = sy;
    this.enemyX[slot] = sx;
    this.enemyY[slot] = sy;
    this.enemyTargetX[slot] = tx;
    this.enemyTargetY[slot] = ty;
    this.enemyVx[slot] = (dx / dist) * spd;
    this.enemyVy[slot] = (dy / dist) * spd;
    return true;
  }

  step(rawDt) {
    if (this.state !== "playing") return;
    const dt = Math.min(0.05, Math.max(0, rawDt));
    if (dt <= 0) return;

    // 1. Recharge interceptor energy
    if (this.energy < this.cfg.energyMax) {
      this.energy = Math.min(this.cfg.energyMax, this.energy + dt / this.cfg.energyRegenSec);
    }

    // Decay dome hit flashes
    for (let i = 0; i < this.domeCount; i++) {
      if (this.domeFlash[i] > 0) {
        this.domeFlash[i] = Math.max(0, this.domeFlash[i] - dt * 2.5);
      }
    }

    // Wave intermission timer
    if (this.waveDelayTimer > 0) {
      this.waveDelayTimer = Math.max(0, this.waveDelayTimer - dt);
      if (this.waveDelayTimer === 0) {
        this._setupWave(this.wave + 1);
      }
    } else if (this.waveRemainingToSpawn > 0) {
      this.waveSpawnTimer -= dt;
      if (this.waveSpawnTimer <= 0) {
        const salvo =
          this.modeId === "challenge" && this.wave >= 2 && this.waveRemainingToSpawn >= 2 && this.rng() < 0.45
            ? 2
            : this.modeId === "standard" && this.wave >= 3 && this.waveRemainingToSpawn >= 2 && this.rng() < 0.30
            ? 2
            : 1;
        for (let k = 0; k < salvo && this.waveRemainingToSpawn > 0; k++) {
          if (this._spawnEnemy()) {
            this.waveRemainingToSpawn -= 1;
          }
        }
        const minInterval = 0.42;
        const interval = Math.max(minInterval, this.cfg.spawnIntervalBase - (this.wave - 1) * 0.06);
        this.waveSpawnTimer = interval * (0.8 + this.rng() * 0.4);
      }
    }

    // 2. Advance Interceptors -> Detonate into Blast Rings
    const INT_SPEED = 560;
    for (let i = 0; i < MAX_INTERCEPTORS; i++) {
      if (!this.intActive[i]) continue;
      const dx = this.intTargetX[i] - this.intX[i];
      const dy = this.intTargetY[i] - this.intY[i];
      const dist = Math.hypot(dx, dy);
      const move = INT_SPEED * dt;
      if (dist <= move) {
        this.intActive[i] = 0;
        this._spawnBlast(this.intTargetX[i], this.intTargetY[i], 0);
      } else {
        this.intX[i] += (dx / dist) * move;
        this.intY[i] += (dy / dist) * move;
      }
    }

    // 3. Advance Blast Rings
    for (let i = 0; i < MAX_BLASTS; i++) {
      if (!this.blastActive[i]) continue;
      this.blastAge[i] += dt;
      const age = this.blastAge[i];
      const exp = this.blastExpandDur[i];
      const total = this.blastTotalDur[i];
      if (age >= total) {
        this.blastActive[i] = 0;
        continue;
      }
      if (age <= exp) {
        const t = age / exp;
        // Ease-out cubic expansion
        const eased = 1 - (1 - t) * (1 - t) * (1 - t);
        this.blastR[i] = 6 + (this.blastMaxR[i] - 6) * eased;
      } else if (age <= total - 0.16) {
        this.blastR[i] = this.blastMaxR[i];
      } else {
        const shrinkT = (total - age) / 0.16;
        this.blastR[i] = Math.max(2, this.blastMaxR[i] * shrinkT);
      }
    }

    // 4. Advance Enemies, MIRV Splits, Blast Interceptions & Dome Impacts
    for (let i = 0; i < MAX_ENEMIES; i++) {
      if (!this.enemyActive[i]) continue;
      this.enemyX[i] += this.enemyVx[i] * dt;
      this.enemyY[i] += this.enemyVy[i] * dt;

      // Splitter warhead splits near mid-sky
      if (
        this.enemyKind[i] === KIND_SPLITTER &&
        !this.enemySplitDone[i] &&
        this.enemyY[i] >= 295
      ) {
        this.enemySplitDone[i] = 1;
        this._spawnEnemy(this.enemyX[i], this.enemyY[i], KIND_NORMAL);
      }

      // Check collision with active blasts
      let intercepted = false;
      for (let b = 0; b < MAX_BLASTS; b++) {
        if (!this.blastActive[b]) continue;
        const dx = this.enemyX[i] - this.blastX[b];
        const dy = this.enemyY[i] - this.blastY[b];
        const hitR = this.blastR[b] + 8;
        if (dx * dx + dy * dy <= hitR * hitR) {
          this.enemyActive[i] = 0;
          intercepted = true;
          const nextChain = this.blastChain[b] + 1;
          this.intercepts += 1;
          this.combo += 1;
          if (nextChain > this.maxChain) this.maxChain = nextChain;
          const rawPts = 25 + (nextChain - 1) * 20;
          this.rawScore += rawPts;
          const pts = Math.round(rawPts * this.cfg.scoreMult);
          this.score += pts;

          this._emit(nextChain >= 2 ? EVT_CHAIN : EVT_INTERCEPT, this.enemyX[i], this.enemyY[i], nextChain);
          this._spawnBlast(this.enemyX[i], this.enemyY[i], nextChain);
          break;
        }
      }
      if (intercepted) continue;

      // Check dome or ground impact
      if (this.enemyY[i] >= DOME_Y) {
        this.enemyActive[i] = 0;
        this.combo = 0;
        let hitIdx = -1;
        let bestDist = 34;
        for (let d = 0; d < this.domeCount; d++) {
          if (!this.domeAlive[d]) continue;
          const dist = Math.abs(this.enemyX[i] - this.domeX[d]);
          if (dist < bestDist) {
            bestDist = dist;
            hitIdx = d;
          }
        }
        if (hitIdx >= 0) {
          this.domeAlive[hitIdx] = 0;
          this.domeFlash[hitIdx] = 1.0;
          this.waveDomeHits += 1;
          this._emit(EVT_DOME_HIT, this.domeX[hitIdx], DOME_Y, hitIdx);
          if (this.getAliveDomeCount() === 0) {
            this.state = "gameover";
            this._emit(EVT_GAME_OVER, LAUNCHER_X, DOME_Y, this.score);
            return;
          }
        }
      }
    }

    // 5. Check Wave Clear
    if (
      this.waveDelayTimer === 0 &&
      this.waveRemainingToSpawn === 0 &&
      this.getActiveEnemyCount() === 0 &&
      this.getActiveBlastCount() === 0
    ) {
      const alive = this.getAliveDomeCount();
      const rawBonus = alive * 80 + this.wave * 40;
      this.rawScore += rawBonus;
      const waveBonus = Math.round(rawBonus * this.cfg.scoreMult);
      this.score += waveBonus;
      this.energy = this.cfg.energyMax;

      // Repair 1 destroyed dome on perfect wave or every 2 waves
      if (alive < this.domeCount && (this.waveDomeHits === 0 || this.wave % 2 === 0)) {
        for (let d = 0; d < this.domeCount; d++) {
          if (!this.domeAlive[d]) {
            this.domeAlive[d] = 1;
            this.domeFlash[d] = 1.0;
            this._emit(EVT_DOME_REPAIR, this.domeX[d], DOME_Y, d);
            break;
          }
        }
      }

      this._emit(EVT_WAVE_CLEAR, WORLD_W * 0.5, 310, this.wave);
      this.waveDelayTimer = 1.35;
    }
  }

  getRank() {
    return computeBastionRank(this.rawScore);
  }

  getSummary() {
    return {
      score: this.score,
      rawScore: this.rawScore,
      rank: this.getRank(),
      wave: this.wave,
      intercepts: this.intercepts,
      maxChain: this.maxChain,
      modeId: this.modeId,
      trackId: this.modeId,
    };
  }
}
