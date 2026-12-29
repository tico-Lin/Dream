/**
 * Dream 2.0 — NEON DART Headless Deterministic Engine
 * Classic one-tap rotating-wheel dart-throw arcade (Knife Hit / aa quadrant).
 * Zero external dependencies, 120Hz fixed-step simulation (60Hz/120Hz parity),
 * zero-GC TypedArray embedded dart storage, O(1) angular-clearance collision,
 * readable smooth speed modulation (zero unfair snaps), and strict Test 58 pause support.
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const SAFE_TOP = 166;

export const WHEEL_X = 180;
export const WHEEL_Y = 304;
export const WHEEL_R = 68;
export const DART_LEN = 38; // Outer tip reaches WHEEL_Y - WHEEL_R - DART_LEN = 198 >= SAFE_TOP (166)
export const LAUNCH_Y = 552;
export const DART_SPEED = 1520;
export const COLLISION_ARC_RAD = 0.235; // ~13.5 deg fair clearance

export const FIXED_DT = 1 / 120;
export const MAX_FRAME_DT = 0.05;
export const MAX_EMBEDDED = 24;

export const STATUS_PLAY = 0;
export const STATUS_PAUSED = 1;
export const STATUS_OVER = 2;

export const EVT_LAUNCH = 1;
export const EVT_EMBED = 2;
export const EVT_STAGE_CLEAR = 3;
export const EVT_CLASH = 4;

const TWO_PI = Math.PI * 2;

export function wrapAngle(a) {
  let r = (a + Math.PI) % TWO_PI;
  if (r < 0) r += TWO_PI;
  return r - Math.PI;
}

export class NeonDartEngine {
  constructor(seed = 2026048) {
    this.initialSeed = seed >>> 0;
    this.embeddedAngles = new Float32Array(MAX_EMBEDDED);
    this.embeddedTypes = new Uint8Array(MAX_EMBEDDED); // 0 = pre-embedded obstacle, 1 = player dart
    this.events = new Uint8Array(12);
    this.eventCount = 0;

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

    this.stage = 1;
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.totalHits = 0;
    this.totalThrows = 0;

    this.wheelAngle = 0;
    this.wheelVel = 1.65;
    this.wheelBaseVel = 1.65;
    this.wheelModAmp = 0;
    this.wheelModFreq = 0;
    this.wheelDir = 1;
    this.stageTime = 0;
    this.clearDelay = 0;
    this.hitPulse = 0;

    this.embeddedCount = 0;
    this.dartsTotal = 6;
    this.dartsLeft = 6;

    this.flying = false;
    this.flyingY = LAUNCH_Y;
    this.clashActive = false;
    this.clashX = WHEEL_X;
    this.clashY = WHEEL_Y + WHEEL_R;
    this.clashVx = 0;
    this.clashVy = 0;
    this.clashRot = 0;

    this.eventCount = 0;
    this._setupStage(1);
  }

  _setupStage(stage) {
    this.stage = stage;
    this.stageTime = 0;
    this.embeddedCount = 0;
    this.flying = false;
    this.flyingY = LAUNCH_Y;

    this.dartsTotal = Math.min(12, 5 + stage);
    this.dartsLeft = this.dartsTotal;

    // Smooth, readable rotation curve (zero sudden unfair snaps)
    this.wheelDir = stage % 2 === 1 ? 1 : -1;
    this.wheelBaseVel = Math.min(3.15, 1.55 + (stage - 1) * 0.22);
    if (stage <= 2) {
      this.wheelModAmp = 0;
      this.wheelModFreq = 0;
    } else if (stage <= 4) {
      this.wheelModAmp = 0.42;
      this.wheelModFreq = 1.15;
    } else {
      // Stage 5+: smooth sinusoidal oscillation that gently eases through 0 and reverses
      this.wheelModAmp = 1.15;
      this.wheelModFreq = Math.min(1.55, 0.95 + (stage - 5) * 0.08);
    }
    this.wheelVel = this.wheelDir * this.wheelBaseVel;

    // Pre-embedded obstacle darts starting Stage 2, guaranteed well-spaced
    const preCount = stage === 1 ? 0 : Math.min(4, stage - 1);
    const minSep = COLLISION_ARC_RAD * 2.4;
    for (let p = 0; p < preCount; p++) {
      let placed = false;
      for (let attempt = 0; attempt < 24; attempt++) {
        const cand = wrapAngle(this._nextRand() * TWO_PI);
        let ok = true;
        for (let i = 0; i < this.embeddedCount; i++) {
          if (Math.abs(wrapAngle(cand - this.embeddedAngles[i])) < minSep) {
            ok = false;
            break;
          }
        }
        if (ok) {
          this.embeddedAngles[this.embeddedCount] = cand;
          this.embeddedTypes[this.embeddedCount] = 0;
          this.embeddedCount++;
          placed = true;
          break;
        }
      }
      if (!placed && this.embeddedCount < MAX_EMBEDDED) {
        this.embeddedAngles[this.embeddedCount] = wrapAngle((p * TWO_PI) / Math.max(1, preCount));
        this.embeddedTypes[this.embeddedCount] = 0;
        this.embeddedCount++;
      }
    }
  }

  setPaused(paused) {
    if (this.status === STATUS_OVER) return false;
    const next = paused ? STATUS_PAUSED : STATUS_PLAY;
    if (this.status === next) return false;
    this.status = next;
    return true;
  }

  launch() {
    if (this.status !== STATUS_PLAY) return false;
    if (this.clearDelay > 0 || this.flying || this.dartsLeft <= 0) return false;

    this.started = true;
    this.flying = true;
    this.flyingY = LAUNCH_Y;
    this.totalThrows++;
    this._pushEvent(EVT_LAUNCH);
    return true;
  }

  _subStep(dt) {
    this.timeSec += dt;
    this.stageTime += dt;
    if (this.hitPulse > 0) this.hitPulse = Math.max(0, this.hitPulse - dt * 6);

    // Smooth wheel angular velocity
    if (this.wheelModAmp > 0) {
      const mod = 1 + this.wheelModAmp * Math.sin(this.stageTime * this.wheelModFreq);
      this.wheelVel = this.wheelDir * this.wheelBaseVel * mod;
    } else {
      this.wheelVel = this.wheelDir * this.wheelBaseVel;
    }
    this.wheelAngle = wrapAngle(this.wheelAngle + this.wheelVel * dt);

    // Stage clear transition timer
    if (this.clearDelay > 0) {
      this.clearDelay -= dt;
      if (this.clearDelay <= 0) {
        this.clearDelay = 0;
        this._setupStage(this.stage + 1);
      }
      return;
    }

    // Flying dart kinematics & O(1) rim impact check
    if (this.flying) {
      this.flyingY -= DART_SPEED * dt;
      const rimY = WHEEL_Y + WHEEL_R;
      if (this.flyingY <= rimY) {
        this.flying = false;
        const relAngle = wrapAngle(Math.PI * 0.5 - this.wheelAngle);

        let clashed = false;
        for (let i = 0; i < this.embeddedCount; i++) {
          if (Math.abs(wrapAngle(relAngle - this.embeddedAngles[i])) < COLLISION_ARC_RAD) {
            clashed = true;
            break;
          }
        }

        if (clashed) {
          this.status = STATUS_OVER;
          this.combo = 0;
          this.clashActive = true;
          this.clashX = WHEEL_X;
          this.clashY = rimY + 6;
          this.clashVx = (this.wheelVel >= 0 ? -1 : 1) * 140;
          this.clashVy = 320;
          this.clashRot = 0;
          this._pushEvent(EVT_CLASH);
          return;
        }

        // Embed dart cleanly
        if (this.embeddedCount < MAX_EMBEDDED) {
          this.embeddedAngles[this.embeddedCount] = relAngle;
          this.embeddedTypes[this.embeddedCount] = 1;
          this.embeddedCount++;
        }
        this.dartsLeft--;
        this.totalHits++;
        this.combo++;
        if (this.combo > this.bestCombo) this.bestCombo = this.combo;
        this.hitPulse = 1;

        const pts = (60 + this.stage * 15) * Math.min(this.combo, 8);
        this.score += pts;
        this._pushEvent(EVT_EMBED);

        if (this.dartsLeft <= 0) {
          this.score += 250 * this.stage;
          this.clearDelay = 0.42;
          this._pushEvent(EVT_STAGE_CLEAR);
        }
      }
    }
  }

  step(dtSec) {
    this.eventCount = 0;
    if (this.status !== STATUS_PLAY) {
      // Animate clashed dart ricochet visually after game over without advancing game state
      if (this.status === STATUS_OVER && this.clashActive) {
        const cdt = Math.min(MAX_FRAME_DT, Math.max(0, Number(dtSec) || 0));
        this.clashX += this.clashVx * cdt;
        this.clashY += this.clashVy * cdt;
        this.clashVy += 980 * cdt;
        this.clashRot += 9 * cdt;
        if (this.clashY > WORLD_H + 80) this.clashActive = false;
      }
      return 0;
    }

    const clamped = Math.min(MAX_FRAME_DT, Math.max(0, Number(dtSec) || 0));
    this._accum += clamped;

    while (this._accum >= FIXED_DT - 1e-9 && this.status === STATUS_PLAY) {
      this._subStep(FIXED_DT);
      this._accum = Math.max(0, this._accum - FIXED_DT);
    }

    return this.eventCount;
  }

  getRank() {
    if (this.stage >= 6 || this.score >= 8500) return "S";
    if (this.stage >= 4 || this.score >= 4500) return "A";
    if (this.stage >= 2 || this.score >= 1800) return "B";
    return "C";
  }

  getAccuracy() {
    if (this.totalThrows <= 0) return 100;
    return Math.min(100, Math.round((this.totalHits / this.totalThrows) * 100));
  }
}
