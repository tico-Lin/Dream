/**
 * Dream 2.0 — SKY STACK Headless Pure-ESM Engine
 * Zero external dependencies, zero per-frame allocations (fixed TypedArray ring buffers).
 * Pure 2D front-view precision tower stacking with generous Perfect snap,
 * comeback width expansion on 3+ Perfect streaks, parabolic sliced offcut debris,
 * anti-double-drop debounce, and deterministic physics.
 */

export const WORLD_W = 360;
export const WORLD_H = 600;
export const BLOCK_H = 28;
export const BASE_Y = 490;
export const INITIAL_W = 192;
export const MIN_PLAYABLE_W = 8;
export const PERFECT_EPS = 9;
export const EXPAND_STEP = 12;
export const EXPAND_STREAK = 3;
export const DROP_DEBOUNCE_SEC = 0.07;

export const MAX_LAYERS = 32; // Fixed ring buffer for visible tower layers
export const MAX_DEBRIS = 16; // Fixed pool for falling sliced offcuts
export const MAX_EVENTS = 16;

export const STATE_PLAYING = 0;
export const STATE_GAME_OVER = 1;

export const EVT_PLACE = 1;
export const EVT_PERFECT = 2;
export const EVT_EXPAND = 3;
export const EVT_GAME_OVER = 4;

export const PALETTE_COUNT = 8;

export class SkyStackEngine {
  constructor() {
    // Fixed ring buffer for tower slabs
    this.layerX = new Float32Array(MAX_LAYERS);
    this.layerW = new Float32Array(MAX_LAYERS);
    this.layerFloor = new Int32Array(MAX_LAYERS);
    this.layerColor = new Uint8Array(MAX_LAYERS);
    this.layerPerfect = new Uint8Array(MAX_LAYERS);

    // Fixed pool for sliced falling debris
    this.debrisActive = new Uint8Array(MAX_DEBRIS);
    this.debrisX = new Float32Array(MAX_DEBRIS);
    this.debrisY = new Float32Array(MAX_DEBRIS);
    this.debrisW = new Float32Array(MAX_DEBRIS);
    this.debrisVx = new Float32Array(MAX_DEBRIS);
    this.debrisVy = new Float32Array(MAX_DEBRIS);
    this.debrisRot = new Float32Array(MAX_DEBRIS);
    this.debrisVrot = new Float32Array(MAX_DEBRIS);
    this.debrisLife = new Float32Array(MAX_DEBRIS);
    this.debrisColor = new Uint8Array(MAX_DEBRIS);

    // Fixed event ring
    this.evtType = new Uint8Array(MAX_EVENTS);
    this.evtX = new Float32Array(MAX_EVENTS);
    this.evtY = new Float32Array(MAX_EVENTS);
    this.evtW = new Float32Array(MAX_EVENTS);
    this.evtVal = new Int32Array(MAX_EVENTS);
    this.evtCount = 0;

    this.reset();
  }

  reset() {
    this.layerX.fill(0);
    this.layerW.fill(0);
    this.layerFloor.fill(-1);
    this.layerColor.fill(0);
    this.layerPerfect.fill(0);
    this.debrisActive.fill(0);
    this.debrisLife.fill(0);
    this.evtCount = 0;

    this.state = STATE_PLAYING;
    this.paused = false;
    this.floors = 0;
    this.score = 0;
    this.perfectStreak = 0;
    this.maxStreak = 0;
    this.perfectCount = 0;
    this.dropCount = 0;
    this.dropCooldown = 0;

    // Foundation slab (floor 0)
    const startX = (WORLD_W - INITIAL_W) * 0.5;
    this.head = 0;
    this.layerCount = 1;
    this.layerX[0] = startX;
    this.layerW[0] = INITIAL_W;
    this.layerFloor[0] = 0;
    this.layerColor[0] = 0;
    this.layerPerfect[0] = 0;

    this.topX = startX;
    this.topW = INITIAL_W;
    this.camY = 0;
    this.targetCamY = 0;
    this.debrisCursor = 0;

    this._spawnNextSlider();
  }

  clearEvents() {
    this.evtCount = 0;
  }

  _pushEvent(type, x, y, w, val) {
    if (this.evtCount >= MAX_EVENTS) return;
    const i = this.evtCount++;
    this.evtType[i] = type;
    this.evtX[i] = x;
    this.evtY[i] = y;
    this.evtW[i] = w;
    this.evtVal[i] = val;
  }

  _spawnDebris(x, y, w, dir, colorIdx) {
    if (w <= 0.5) return;
    const idx = this.debrisCursor;
    this.debrisCursor = (this.debrisCursor + 1) % MAX_DEBRIS;
    this.debrisActive[idx] = 1;
    this.debrisX[idx] = x;
    this.debrisY[idx] = y;
    this.debrisW[idx] = w;
    this.debrisVx[idx] = dir * (65 + Math.min(75, w * 0.4));
    this.debrisVy[idx] = -70;
    this.debrisRot[idx] = 0;
    this.debrisVrot[idx] = dir * 2.4;
    this.debrisLife[idx] = 1.1;
    this.debrisColor[idx] = colorIdx;
  }

  getSliderSpeed() {
    // Smooth ramp from gentle 150 px/s to exciting 340 px/s cap (all-ages friendly)
    return Math.min(340, 150 + this.floors * 5.2);
  }

  getFloorWorldY(floorNum) {
    return BASE_Y - floorNum * BLOCK_H;
  }

  _spawnNextSlider() {
    const nextFloor = this.floors + 1;
    this.curW = this.topW;
    this.curColor = nextFloor % PALETTE_COUNT;
    this.curSpeed = this.getSliderSpeed();
    // Alternate entry side cleanly so rhythm feels balanced
    if ((nextFloor & 1) === 1) {
      this.curX = 12;
      this.curDir = 1;
    } else {
      this.curX = WORLD_W - 12 - this.curW;
      this.curDir = -1;
    }
    this.targetCamY = Math.max(0, (nextFloor - 7) * BLOCK_H);
  }

  step(rawDt) {
    if (this.paused) return;
    if (typeof rawDt !== "number" || !Number.isFinite(rawDt) || rawDt <= 0) return;
    const dt = Math.min(0.05, rawDt);

    if (this.dropCooldown > 0) {
      this.dropCooldown = Math.max(0, this.dropCooldown - dt);
    }

    // Smooth camera rise
    this.camY += (this.targetCamY - this.camY) * Math.min(1, dt * 8.5);

    // Update falling sliced offcut debris
    for (let i = 0; i < MAX_DEBRIS; i++) {
      if (!this.debrisActive[i]) continue;
      this.debrisVy[i] += 760 * dt;
      this.debrisX[i] += this.debrisVx[i] * dt;
      this.debrisY[i] += this.debrisVy[i] * dt;
      this.debrisRot[i] += this.debrisVrot[i] * dt;
      this.debrisLife[i] -= dt;
      if (this.debrisLife[i] <= 0) {
        this.debrisActive[i] = 0;
      }
    }

    if (this.state !== STATE_PLAYING) return;

    // Move active sliding block and bounce strictly within playfield margins
    this.curX += this.curDir * this.curSpeed * dt;
    const minX = 10;
    const maxX = Math.max(minX, WORLD_W - 10 - this.curW);
    if (this.curX <= minX) {
      this.curX = minX;
      this.curDir = 1;
    } else if (this.curX >= maxX) {
      this.curX = maxX;
      this.curDir = -1;
    }
  }

  drop() {
    if (this.state !== STATE_PLAYING || this.paused) return false;
    if (this.dropCooldown > 0) return false;
    this.dropCooldown = DROP_DEBOUNCE_SEC;
    this.dropCount += 1;

    const prevX = this.topX;
    const prevW = this.topW;
    const nextFloor = this.floors + 1;
    const blockY = this.getFloorWorldY(nextFloor);
    const delta = this.curX - prevX;

    // Check overlap
    const left = Math.max(this.curX, prevX);
    const right = Math.min(this.curX + this.curW, prevX + prevW);
    const overlap = right - left;

    if (overlap <= 0) {
      // Complete miss -> whole block tumbles down
      const dir = delta >= 0 ? 1 : -1;
      this._spawnDebris(this.curX, blockY, this.curW, dir, this.curColor);
      this.state = STATE_GAME_OVER;
      this.perfectStreak = 0;
      this._pushEvent(EVT_GAME_OVER, this.curX + this.curW * 0.5, blockY, this.curW, this.floors);
      return true;
    }

    let placedX = left;
    let placedW = overlap;
    let isPerfect = false;
    let expanded = false;

    if (Math.abs(delta) <= PERFECT_EPS) {
      // Generous Perfect snap!
      isPerfect = true;
      placedX = prevX;
      placedW = prevW;
      this.perfectStreak += 1;
      this.perfectCount += 1;
      if (this.perfectStreak > this.maxStreak) this.maxStreak = this.perfectStreak;

      // Comeback expansion on 3+ consecutive Perfects (clamped cleanly inside playfield & INITIAL_W)
      if (this.perfectStreak >= EXPAND_STREAK && placedW < INITIAL_W) {
        const nextW = Math.min(INITIAL_W, placedW + EXPAND_STEP);
        const grow = nextW - placedW;
        placedW = nextW;
        placedX = Math.max(10, Math.min(WORLD_W - 10 - placedW, placedX - grow * 0.5));
        expanded = true;
      }
    } else {
      // Partial slice -> spawn offcut debris on the overhanging side
      this.perfectStreak = 0;
      if (this.curX < prevX) {
        const cutW = prevX - this.curX;
        this._spawnDebris(this.curX, blockY, cutW, -1, this.curColor);
      } else {
        const cutX = prevX + prevW;
        const cutW = (this.curX + this.curW) - cutX;
        this._spawnDebris(cutX, blockY, cutW, 1, this.curColor);
      }
    }

    // Commit slab to fixed ring buffer
    this.floors = nextFloor;
    this.topX = placedX;
    this.topW = placedW;

    this.head = (this.head + 1) % MAX_LAYERS;
    if (this.layerCount < MAX_LAYERS) this.layerCount += 1;
    this.layerX[this.head] = placedX;
    this.layerW[this.head] = placedW;
    this.layerFloor[this.head] = nextFloor;
    this.layerColor[this.head] = this.curColor;
    this.layerPerfect[this.head] = isPerfect ? 1 : 0;

    // Scoring: base + perfect streak bonus
    const gain = isPerfect ? 100 + this.perfectStreak * 50 : Math.max(25, Math.round(50 * (placedW / INITIAL_W)));
    this.score += gain;

    const cx = placedX + placedW * 0.5;
    if (expanded) {
      this._pushEvent(EVT_EXPAND, cx, blockY, placedW, this.perfectStreak);
    } else if (isPerfect) {
      this._pushEvent(EVT_PERFECT, cx, blockY, placedW, this.perfectStreak);
    } else {
      this._pushEvent(EVT_PLACE, cx, blockY, placedW, gain);
    }

    // Check if remaining sliver is too thin to continue comfortably
    if (placedW < MIN_PLAYABLE_W) {
      this.state = STATE_GAME_OVER;
      this._pushEvent(EVT_GAME_OVER, cx, blockY, placedW, this.floors);
      return true;
    }

    this._spawnNextSlider();
    return true;
  }

  getSummary() {
    const accuracy = this.dropCount > 0 ? Math.round((this.perfectCount / this.dropCount) * 100) : 0;
    let rank = "C";
    if (this.floors >= 25 || this.score >= 4500) rank = "S";
    else if (this.floors >= 15 || this.score >= 2200) rank = "A";
    else if (this.floors >= 8 || this.score >= 900) rank = "B";

    return {
      score: this.score,
      combo: this.maxStreak,
      floors: this.floors,
      perfectCount: this.perfectCount,
      accuracy,
      rank,
    };
  }
}
