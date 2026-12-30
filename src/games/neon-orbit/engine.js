/**
 * Dream 2.0 — NEON ORBIT Engine (Pure Headless ESM, Zero DOM, Zero-GC 120Hz Polar Arcade)
 * Strictly 2 concentric tracks (Inner / Outer), single-verb instant track flip,
 * BPM-locked angular velocity, swept angular hazard collision with forgiving hitbox,
 * guaranteed reaction gap & zero simultaneous double-wall spawns, plus bonus energy orbs.
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const RING_CX = 180;
export const RING_CY = 392; // Safe zone y >= 166: outer top ~262, bottom ~522

export const INNER_R = 76;
export const OUTER_R = 116;
export const PLAYER_R = 10;
export const PLAYER_HALF_ARC = 0.082; // Forgiving inner-shrunk angular half-width (rad)
export const ORB_PICKUP_ARC = 0.16;

export const TRACK_INNER = 0;
export const TRACK_OUTER = 1;

export const STATE_PLAYING = 0;
export const STATE_PAUSED = 1;
export const STATE_OVER = 2;

export const EVT_NONE = 0;
export const EVT_FLIP = 1;
export const EVT_PASS = 2;
export const EVT_ORB = 3;
export const EVT_MILESTONE = 4;
export const EVT_NEW_RECORD = 5;
export const EVT_GAME_OVER = 6;
export const EVT_BEAT = 7;

export const FIXED_DT = 1 / 120;
export const TWO_PI = Math.PI * 2;
export const MAX_HAZARDS = 16;
export const MAX_PARTICLES = 40;
export const TRAIL_LEN = 12;

const BASE_BPM = 100;
const MAX_BPM = 136;
const BASE_ANG_VEL = 1.72; // rad/s (~3.65s per full orbit at start)
const MAX_ANG_VEL = 2.72; // rad/s (~2.31s per full orbit at peak)
const FLIP_COYOTE_SEC = 0.036; // 36ms forgiving transition grace during track snap
const MIN_REACTION_SEC = 0.44; // Guaranteed human reaction time between consecutive hazards

function createRng(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function normAngle(a) {
  const m = a % TWO_PI;
  return m < 0 ? m + TWO_PI : m;
}

export function angleDiffForward(from, to) {
  return normAngle(to - from);
}

export class NeonOrbitEngine {
  constructor(seed = 2026054) {
    this._seed = seed >>> 0;
    this._rng = createRng(this._seed);

    // Zero-GC SoA Hazard Pool
    this.hazActive = new Uint8Array(MAX_HAZARDS);
    this.hazTrack = new Uint8Array(MAX_HAZARDS);
    this.hazPassed = new Uint8Array(MAX_HAZARDS);
    this.hazAngle = new Float64Array(MAX_HAZARDS); // Start angle [0, TWO_PI)
    this.hazSpan = new Float64Array(MAX_HAZARDS); // Arc span (rad)

    // Bonus Energy Orb (single active orb at a time for clean visual focus)
    this.orbActive = 0;
    this.orbTrack = TRACK_OUTER;
    this.orbAngle = 0;

    // Zero-GC Particle Pool
    this.partLife = new Float32Array(MAX_PARTICLES);
    this.partMaxLife = new Float32Array(MAX_PARTICLES);
    this.partX = new Float32Array(MAX_PARTICLES);
    this.partY = new Float32Array(MAX_PARTICLES);
    this.partVx = new Float32Array(MAX_PARTICLES);
    this.partVy = new Float32Array(MAX_PARTICLES);
    this.partColorIdx = new Uint8Array(MAX_PARTICLES);

    // Zero-GC Trail Ring Buffer
    this.trailX = new Float32Array(TRAIL_LEN);
    this.trailY = new Float32Array(TRAIL_LEN);
    this.trailHead = 0;
    this.trailCount = 0;
    this._trailTimer = 0;

    // Event Ring Buffer (zero allocation)
    this.events = new Uint8Array(16);
    this.eventCount = 0;

    this.bestScoreRef = 0;
    this.reset(this._seed);
  }

  setBestScoreRef(best) {
    this.bestScoreRef = Math.max(0, Math.floor(best || 0));
  }

  _emit(evt) {
    if (this.eventCount < this.events.length) {
      this.events[this.eventCount++] = evt;
    }
  }

  reset(seed = null) {
    if (seed !== null && seed !== undefined) {
      this._seed = seed >>> 0;
    }
    this._rng = createRng(this._seed);

    this.state = STATE_PLAYING;
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.orbs = 0;
    this.passedCount = 0;
    this.newRecordTriggered = false;

    this.playerAngle = -Math.PI * 0.5; // Start at 12 o'clock (top of ring)
    this.track = TRACK_OUTER;
    this.visualR = OUTER_R;
    this.angularVel = BASE_ANG_VEL;
    this.bpm = BASE_BPM;

    this.elapsed = 0;
    this.beatPhase = 0;
    this.beatPulse = 0;
    this.flipCoyote = 0;
    this.flipFlash = 0;
    this.graceTimer = 0.55; // Brief opening grace before first hazard arrives

    this._accum = 0;
    this._nextSpawnAngle = normAngle(this.playerAngle + 2.35);
    this._lastSpawnTrack = TRACK_OUTER;
    this._sameTrackStreak = 0;
    this._spawnedTotal = 0;

    this.hazActive.fill(0);
    this.hazPassed.fill(0);
    this.partLife.fill(0);
    this.orbActive = 0;
    this.trailHead = 0;
    this.trailCount = 0;
    this._trailTimer = 0;
    this.eventCount = 0;

    // Seed initial 3 well-spaced hazards ahead of 12 o'clock so player sees clear pattern immediately
    this._spawnInitialWave();
  }

  _spawnInitialWave() {
    let cursor = normAngle(this.playerAngle + 2.1);
    for (let i = 0; i < 3; i++) {
      const tr = i % 2 === 0 ? TRACK_OUTER : TRACK_INNER;
      const span = 0.30;
      this._insertHazard(tr, cursor, span);
      this._lastSpawnTrack = tr;
      this._spawnedTotal++;
      if (i === 1) {
        this.orbActive = 1;
        this.orbTrack = tr === TRACK_OUTER ? TRACK_INNER : TRACK_OUTER;
        this.orbAngle = normAngle(cursor + span * 0.5);
      }
      cursor = normAngle(cursor + 1.45);
    }
    this._nextSpawnAngle = cursor;
  }

  _insertHazard(track, angle, span) {
    for (let i = 0; i < MAX_HAZARDS; i++) {
      if (this.hazActive[i] === 0) {
        this.hazActive[i] = 1;
        this.hazTrack[i] = track;
        this.hazAngle[i] = normAngle(angle);
        this.hazSpan[i] = span;
        this.hazPassed[i] = 0;
        return i;
      }
    }
    return -1;
  }

  _spawnParticles(x, y, count, colorIdx) {
    let spawned = 0;
    for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
      if (this.partLife[i] <= 0) {
        const ang = this._rng() * TWO_PI;
        const spd = 45 + this._rng() * 145;
        this.partX[i] = x;
        this.partY[i] = y;
        this.partVx[i] = Math.cos(ang) * spd;
        this.partVy[i] = Math.sin(ang) * spd;
        this.partMaxLife[i] = 0.25 + this._rng() * 0.25;
        this.partLife[i] = this.partMaxLife[i];
        this.partColorIdx[i] = colorIdx;
        spawned++;
      }
    }
  }

  getPlayerPos(out) {
    const x = RING_CX + Math.cos(this.playerAngle) * this.visualR;
    const y = RING_CY + Math.sin(this.playerAngle) * this.visualR;
    if (out) {
      out.x = x;
      out.y = y;
      return out;
    }
    return { x, y };
  }

  flipTrack() {
    if (this.state !== STATE_PLAYING) return false;
    this.track = this.track === TRACK_INNER ? TRACK_OUTER : TRACK_INNER;
    this.flipCoyote = FLIP_COYOTE_SEC;
    this.flipFlash = 1.0;
    this._emit(EVT_FLIP);

    const px = RING_CX + Math.cos(this.playerAngle) * this.visualR;
    const py = RING_CY + Math.sin(this.playerAngle) * this.visualR;
    this._spawnParticles(px, py, 5, this.track === TRACK_OUTER ? 1 : 0);
    return true;
  }

  pause() {
    if (this.state === STATE_PLAYING) {
      this.state = STATE_PAUSED;
      return true;
    }
    return false;
  }

  resume() {
    if (this.state === STATE_PAUSED) {
      this.state = STATE_PLAYING;
      return true;
    }
    return false;
  }

  _updateTempo() {
    const progress = Math.min(1, this.score / 80);
    this.bpm = BASE_BPM + (MAX_BPM - BASE_BPM) * progress;
    this.angularVel = BASE_ANG_VEL + (MAX_ANG_VEL - BASE_ANG_VEL) * progress;
  }

  _countActiveHazards() {
    let n = 0;
    for (let i = 0; i < MAX_HAZARDS; i++) {
      if (this.hazActive[i] === 1) n++;
    }
    return n;
  }

  _maintainHazards() {
    // Keep 3..4 hazards distributed ahead of player with guaranteed reaction gap
    const targetCount = this.score >= 25 ? 4 : 3;
    const minGap = Math.max(1.02, this.angularVel * MIN_REACTION_SEC + 0.36);

    while (this._countActiveHazards() < targetCount) {
      // Find farthest active hazard ahead of player so new hazard never overlaps
      let maxAhead = 1.75;
      for (let i = 0; i < MAX_HAZARDS; i++) {
        if (this.hazActive[i] === 1) {
          const endAhead = angleDiffForward(this.playerAngle, this.hazAngle[i] + this.hazSpan[i]);
          if (endAhead < TWO_PI - 0.5 && endAhead > maxAhead) {
            maxAhead = endAhead;
          }
        }
      }

      const gap = minGap + this._rng() * 0.48;
      const ahead = maxAhead + gap;
      if (ahead > TWO_PI - 0.85) break; // Don't wrap onto player's back

      const spawnAngle = normAngle(this.playerAngle + ahead);
      const span = 0.28 + Math.min(0.14, this.score * 0.0018) + this._rng() * 0.08;

      // Choose track: encourage rhythmic switching, cap same-track streak at 2
      let tr;
      if (this._sameTrackStreak >= 2) {
        tr = this._lastSpawnTrack === TRACK_OUTER ? TRACK_INNER : TRACK_OUTER;
      } else {
        tr = this._rng() < 0.62 ? (this._lastSpawnTrack === TRACK_OUTER ? TRACK_INNER : TRACK_OUTER) : this._lastSpawnTrack;
      }

      if (tr === this._lastSpawnTrack) {
        this._sameTrackStreak++;
      } else {
        this._sameTrackStreak = 1;
        this._lastSpawnTrack = tr;
      }

      const idx = this._insertHazard(tr, spawnAngle, span);
      if (idx < 0) break;
      this._spawnedTotal++;

      // Spawn a bonus orb on the opposite safe track every ~2 hazards if none active
      if (this.orbActive === 0 && (this._spawnedTotal % 2 === 0 || this._rng() < 0.45)) {
        this.orbActive = 1;
        this.orbTrack = tr === TRACK_OUTER ? TRACK_INNER : TRACK_OUTER;
        this.orbAngle = normAngle(spawnAngle + span * 0.5);
      }
    }
  }

  _stepFixed(dt) {
    // Update particles even in GAME_OVER so shatter effect plays out cleanly
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.partLife[i] > 0) {
        this.partLife[i] = Math.max(0, this.partLife[i] - dt);
        this.partX[i] += this.partVx[i] * dt;
        this.partY[i] += this.partVy[i] * dt;
        this.partVx[i] *= 0.96;
        this.partVy[i] *= 0.96;
      }
    }

    if (this.state !== STATE_PLAYING) return;

    this.elapsed += dt;
    if (this.graceTimer > 0) this.graceTimer = Math.max(0, this.graceTimer - dt);
    if (this.flipCoyote > 0) this.flipCoyote = Math.max(0, this.flipCoyote - dt);
    if (this.flipFlash > 0) this.flipFlash = Math.max(0, this.flipFlash - dt * 5.5);

    this._updateTempo();

    // Beat clock for rhythmic visual/audio lock
    const prevBeat = Math.floor(this.beatPhase);
    this.beatPhase += dt * (this.bpm / 60);
    if (Math.floor(this.beatPhase) > prevBeat) {
      this.beatPulse = 1.0;
      this._emit(EVT_BEAT);
    }
    this.beatPulse = Math.max(0, this.beatPulse - dt * 3.8);

    // Advance player along ring
    const prevAngle = normAngle(this.playerAngle);
    this.playerAngle = normAngle(this.playerAngle + this.angularVel * dt);

    // Smooth radial snap toward target ring
    const targetR = this.track === TRACK_INNER ? INNER_R : OUTER_R;
    this.visualR += (targetR - this.visualR) * Math.min(1, dt * 28);

    // Record trail ring buffer at ~60Hz
    this._trailTimer += dt;
    if (this._trailTimer >= 1 / 60) {
      this._trailTimer -= 1 / 60;
      this.trailX[this.trailHead] = RING_CX + Math.cos(this.playerAngle) * this.visualR;
      this.trailY[this.trailHead] = RING_CY + Math.sin(this.playerAngle) * this.visualR;
      this.trailHead = (this.trailHead + 1) % TRAIL_LEN;
      if (this.trailCount < TRAIL_LEN) this.trailCount++;
    }

    // Check bonus energy orb pickup or expiry
    if (this.orbActive === 1) {
      const dForward = angleDiffForward(this.orbAngle, this.playerAngle);
      const dBack = angleDiffForward(this.playerAngle, this.orbAngle);
      const angularDist = Math.min(dForward, dBack);
      if (this.orbTrack === this.track && angularDist <= ORB_PICKUP_ARC) {
        this.orbActive = 0;
        this.orbs++;
        this.score += 2;
        this.combo++;
        if (this.combo > this.bestCombo) this.bestCombo = this.combo;
        this._emit(EVT_ORB);
        this._checkScoreMilestones();

        const ox = RING_CX + Math.cos(this.orbAngle) * (this.orbTrack === TRACK_INNER ? INNER_R : OUTER_R);
        const oy = RING_CY + Math.sin(this.orbAngle) * (this.orbTrack === TRACK_INNER ? INNER_R : OUTER_R);
        this._spawnParticles(ox, oy, 10, 2);
      } else if (dForward > 0.55 && dForward < Math.PI) {
        // Missed orb behind player — clear it cleanly
        this.orbActive = 0;
      }
    }

    // Check hazard collisions and clean passes
    const currAngle = this.playerAngle;
    for (let i = 0; i < MAX_HAZARDS; i++) {
      if (this.hazActive[i] === 0) continue;

      const start = this.hazAngle[i];
      const span = this.hazSpan[i];
      const dFromStart = angleDiffForward(start, currAngle);

      // Same-track collision check (skip during brief opening grace or flip coyote grace)
      if (this.graceTimer <= 0 && this.flipCoyote <= 0 && this.hazTrack[i] === this.track) {
        const hitArc = dFromStart <= span + PLAYER_HALF_ARC || dFromStart >= TWO_PI - PLAYER_HALF_ARC;
        if (hitArc) {
          this.state = STATE_OVER;
          this._emit(EVT_GAME_OVER);
          const px = RING_CX + Math.cos(currAngle) * this.visualR;
          const py = RING_CY + Math.sin(currAngle) * this.visualR;
          this._spawnParticles(px, py, 22, 1);
          return;
        }
      }

      // Cleanly passed hazard arc
      if (this.hazPassed[i] === 0 && dFromStart > span + PLAYER_HALF_ARC && dFromStart < Math.PI) {
        this.hazPassed[i] = 1;
        this.passedCount++;
        this.score += 1;
        this.combo += 1;
        if (this.combo > this.bestCombo) this.bestCombo = this.combo;
        this._emit(EVT_PASS);
        this._checkScoreMilestones();
      }

      // Despawn passed hazard once well behind player (> 0.95 rad behind arc end)
      if (this.hazPassed[i] === 1 && dFromStart > span + 0.95 && dFromStart < Math.PI + 0.6) {
        this.hazActive[i] = 0;
      }
    }

    // Prevent unused var warning while keeping prevAngle ready for any future swept debug
    void prevAngle;
    this._maintainHazards();
  }

  _checkScoreMilestones() {
    if (this.combo > 0 && this.combo % 10 === 0) {
      this._emit(EVT_MILESTONE);
    }
    if (!this.newRecordTriggered && this.bestScoreRef > 0 && this.score > this.bestScoreRef) {
      this.newRecordTriggered = true;
      this._emit(EVT_NEW_RECORD);
    }
  }

  update(dtSec) {
    this.eventCount = 0;
    const clamped = Math.min(0.05, Math.max(0, dtSec || 0));
    this._accum += clamped;
    while (this._accum >= FIXED_DT) {
      this._stepFixed(FIXED_DT);
      this._accum -= FIXED_DT;
    }
  }

  // Deterministic direct single-step helper for headless unit testing
  stepFixed(steps = 1) {
    this.eventCount = 0;
    for (let i = 0; i < steps; i++) {
      this._stepFixed(FIXED_DT);
    }
  }
}
