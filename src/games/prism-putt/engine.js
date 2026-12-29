/**
 * Dream 2.0 — PRISM PUTT Headless Engine (120Hz 4x-Substep Zero-GC Mini-Golf)
 * Zero DOM dependencies, deterministic fixed-timestep physics, pure static geometry
 * (outer rails, axis-aligned neon walls, 45-deg prism deflectors), optical sightline
 * raycaster, cup lip-catch magnetism, hard low-speed stop cutoff, and 12 handcrafted
 * endless-tour par courses.
 */

export const WORLD_W = 360;
export const WORLD_H = 640;

// Portrait 360x640 safe zone (FIELD_TOP >= 166)
export const FIELD_LEFT = 22;
export const FIELD_RIGHT = 338;
export const FIELD_TOP = 172;
export const FIELD_BOTTOM = 576;
export const FIELD_W = FIELD_RIGHT - FIELD_LEFT; // 316
export const FIELD_H = FIELD_BOTTOM - FIELD_TOP; // 404

// Bottom WCAG 2.2 AAA (>= 44px) control bar buttons
export const MODE_BTNS = Object.freeze([
  Object.freeze({ mode: 0, label: "輕鬆", x: 22, y: 584, w: 74, h: 46 }),
  Object.freeze({ mode: 1, label: "標準", x: 102, y: 584, w: 74, h: 46 }),
  Object.freeze({ mode: 2, label: "挑戰", x: 182, y: 584, w: 74, h: 46 }),
]);
export const RESET_BTN = Object.freeze({ x: 264, y: 584, w: 74, h: 46 });

export const BALL_R = 10;
export const CUP_R = 16;
export const FIXED_DT = 1 / 120;
export const MAX_FRAME_DT = 0.05;
export const SUBSTEPS = 4;
export const CANCEL_DEADZONE = 16;
export const MAX_DRAG = 140;
export const MAX_SPEED = 760;
export const STOP_SPEED = 9;
export const SINK_ANIM_DUR = 0.52;

export const STATE_AIM = 0;
export const STATE_ROLLING = 1;
export const STATE_SINKING = 2;

export const MODE_RELAXED = 0;
export const MODE_STANDARD = 1;
export const MODE_CHALLENGE = 2;

export const MODE_CONFIGS = Object.freeze([
  Object.freeze({
    id: MODE_RELAXED,
    name: "輕鬆",
    friction: 2.05,
    maxBounces: 2,
    sightLen: 260,
    cupMagnetR: 28,
    cupSinkR: 17,
    cupCaptureSpeed: 290,
    strokeCapDelta: 99, // unlimited strokes
  }),
  Object.freeze({
    id: MODE_STANDARD,
    name: "標準",
    friction: 1.65,
    maxBounces: 1,
    sightLen: 200,
    cupMagnetR: 23,
    cupSinkR: 15,
    cupCaptureSpeed: 225,
    strokeCapDelta: 99, // par scored, never kicks player out
  }),
  Object.freeze({
    id: MODE_CHALLENGE,
    name: "挑戰",
    friction: 1.35,
    maxBounces: 0,
    sightLen: 105,
    cupMagnetR: 18,
    cupSinkR: 13.5,
    cupCaptureSpeed: 170,
    strokeCapDelta: 2, // exceeding par + 2 resets hole & streak
  }),
]);

// Event bitflags (zero-GC)
export const EVT_SHOOT = 1 << 0;
export const EVT_BOUNCE = 1 << 1;
export const EVT_SINK = 1 << 2;
export const EVT_HOLE_IN_ONE = 1 << 3;
export const EVT_HOLE_RESET = 1 << 4;
export const EVT_CANCEL = 1 << 5;
export const EVT_POWER_TICK = 1 << 6;
export const EVT_MODE_CHANGE = 1 << 7;

export const MAX_PARTICLES = 48;
export const TRAIL_LEN = 18;
export const MAX_SIGHT_PTS = 5;

const WALL_RESTITUTION = 0.82;
const PRISM_RESTITUTION = 0.88;

/**
 * 12 handcrafted, geometrically verified par courses inside [22..338] x [172..576].
 * Every corridor has >= 52px clearance so BALL_R=10 never wedges or deadlocks.
 */
export const COURSES = Object.freeze([
  // Hole 1 (Par 1): Straight 3-second zero-text opening fairway
  Object.freeze({
    par: 1,
    teeX: 180,
    teeY: 516,
    cupX: 180,
    cupY: 236,
    walls: Object.freeze([]),
    prisms: Object.freeze([]),
  }),
  // Hole 2 (Par 2): Center neon divider -> clean left/right bank shot
  Object.freeze({
    par: 2,
    teeX: 180,
    teeY: 522,
    cupX: 180,
    cupY: 228,
    walls: Object.freeze([
      Object.freeze({ x: 106, y: 360, w: 148, h: 24 }),
    ]),
    prisms: Object.freeze([]),
  }),
  // Hole 3 (Par 2): 45-deg prism corner reflector
  Object.freeze({
    par: 2,
    teeX: 92,
    teeY: 520,
    cupX: 274,
    cupY: 238,
    walls: Object.freeze([
      Object.freeze({ x: 162, y: 306, w: 176, h: 24 }),
    ]),
    prisms: Object.freeze([
      Object.freeze({ x1: 22, y1: 242, x2: 92, y2: 172 }),
    ]),
  }),
  // Hole 4 (Par 2): Twin gate pillars (thread the needle or bank wide)
  Object.freeze({
    par: 2,
    teeX: 180,
    teeY: 524,
    cupX: 180,
    cupY: 224,
    walls: Object.freeze([
      Object.freeze({ x: 22, y: 362, w: 122, h: 24 }),
      Object.freeze({ x: 216, y: 362, w: 122, h: 24 }),
    ]),
    prisms: Object.freeze([]),
  }),
  // Hole 5 (Par 3): S-curve alternating baffles with corner prism
  Object.freeze({
    par: 3,
    teeX: 84,
    teeY: 526,
    cupX: 276,
    cupY: 224,
    walls: Object.freeze([
      Object.freeze({ x: 22, y: 424, w: 214, h: 22 }),
      Object.freeze({ x: 124, y: 300, w: 214, h: 22 }),
    ]),
    prisms: Object.freeze([
      Object.freeze({ x1: 276, y1: 424, x2: 338, y2: 362 }),
      Object.freeze({ x1: 22, y1: 234, x2: 84, y2: 172 }),
    ]),
  }),
  // Hole 6 (Par 2): Central diamond prism splitter
  Object.freeze({
    par: 2,
    teeX: 180,
    teeY: 526,
    cupX: 180,
    cupY: 224,
    walls: Object.freeze([]),
    prisms: Object.freeze([
      Object.freeze({ x1: 180, y1: 318, x2: 236, y2: 374 }),
      Object.freeze({ x1: 236, y1: 374, x2: 180, y2: 430 }),
      Object.freeze({ x1: 180, y1: 430, x2: 124, y2: 374 }),
      Object.freeze({ x1: 124, y1: 374, x2: 180, y2: 318 }),
    ]),
  }),
  // Hole 7 (Par 3): Dual 45-deg prism Z-bank
  Object.freeze({
    par: 3,
    teeX: 276,
    teeY: 522,
    cupX: 84,
    cupY: 226,
    walls: Object.freeze([
      Object.freeze({ x: 22, y: 364, w: 196, h: 22 }),
    ]),
    prisms: Object.freeze([
      Object.freeze({ x1: 268, y1: 172, x2: 338, y2: 242 }),
      Object.freeze({ x1: 22, y1: 506, x2: 92, y2: 576 }),
    ]),
  }),
  // Hole 8 (Par 3): Offset pocket chamber
  Object.freeze({
    par: 3,
    teeX: 90,
    teeY: 524,
    cupX: 102,
    cupY: 234,
    walls: Object.freeze([
      Object.freeze({ x: 22, y: 332, w: 204, h: 24 }),
      Object.freeze({ x: 202, y: 244, w: 24, h: 112 }),
    ]),
    prisms: Object.freeze([
      Object.freeze({ x1: 268, y1: 172, x2: 338, y2: 242 }),
    ]),
  }),
  // Hole 9 (Par 3): Staggered neon gates
  Object.freeze({
    par: 3,
    teeX: 180,
    teeY: 528,
    cupX: 180,
    cupY: 220,
    walls: Object.freeze([
      Object.freeze({ x: 86, y: 432, w: 188, h: 20 }),
      Object.freeze({ x: 22, y: 314, w: 116, h: 20 }),
      Object.freeze({ x: 222, y: 314, w: 116, h: 20 }),
    ]),
    prisms: Object.freeze([]),
  }),
  // Hole 10 (Par 3): Prism triangle gallery
  Object.freeze({
    par: 3,
    teeX: 82,
    teeY: 522,
    cupX: 274,
    cupY: 228,
    walls: Object.freeze([
      Object.freeze({ x: 168, y: 344, w: 24, h: 116 }),
    ]),
    prisms: Object.freeze([
      Object.freeze({ x1: 22, y1: 242, x2: 92, y2: 172 }),
      Object.freeze({ x1: 268, y1: 576, x2: 338, y2: 506 }),
      Object.freeze({ x1: 132, y1: 274, x2: 228, y2: 274 }),
    ]),
  }),
  // Hole 11 (Par 3): Wide spiral pocket
  Object.freeze({
    par: 3,
    teeX: 278,
    teeY: 526,
    cupX: 180,
    cupY: 316,
    walls: Object.freeze([
      Object.freeze({ x: 108, y: 382, w: 144, h: 22 }),
      Object.freeze({ x: 108, y: 248, w: 22, h: 156 }),
      Object.freeze({ x: 230, y: 248, w: 22, h: 156 }),
    ]),
    prisms: Object.freeze([
      Object.freeze({ x1: 22, y1: 240, x2: 90, y2: 172 }),
      Object.freeze({ x1: 270, y1: 172, x2: 338, y2: 240 }),
    ]),
  }),
  // Hole 12 (Par 4): Grand prism finale
  Object.freeze({
    par: 4,
    teeX: 82,
    teeY: 528,
    cupX: 276,
    cupY: 220,
    walls: Object.freeze([
      Object.freeze({ x: 22, y: 438, w: 186, h: 20 }),
      Object.freeze({ x: 152, y: 344, w: 186, h: 20 }),
      Object.freeze({ x: 22, y: 256, w: 164, h: 20 }),
    ]),
    prisms: Object.freeze([
      Object.freeze({ x1: 274, y1: 438, x2: 338, y2: 374 }),
      Object.freeze({ x1: 22, y1: 344, x2: 86, y2: 280 }),
      Object.freeze({ x1: 274, y1: 172, x2: 338, y2: 236 }),
    ]),
  }),
]);

export class PrismPuttEngine {
  constructor(mode = MODE_STANDARD) {
    this.mode = MODE_STANDARD;
    this.config = MODE_CONFIGS[MODE_STANDARD];
    this.state = STATE_AIM;
    this.holeIndex = 0; // 0-based endless hole counter
    this.course = COURSES[0];

    this.ballX = 180;
    this.ballY = 516;
    this.vx = 0;
    this.vy = 0;
    this.sinkTimer = 0;
    this.lastShotFromX = 180;
    this.lastShotFromY = 516;

    this.strokes = 0;
    this.totalStrokes = 0;
    this.holesCleared = 0;
    this.score = 0;
    this.parStreak = 0;
    this.bestStreak = 0;
    this.holeInOnes = 0;
    this.bounceCount = 0;
    this.lastBounceSpeed = 0;
    this.lastClearLabel = "";
    this.bannerTimer = 0;

    // Virtual slingshot aim state (zero thumb occlusion)
    this.aiming = false;
    this.anchorX = 0;
    this.anchorY = 0;
    this.dragX = 0;
    this.dragY = 0;
    this.aimAngle = -Math.PI * 0.5;
    this.aimPower = 0; // 0..1
    this.lastPowerBucket = 0;

    // Keyboard aim fallback state
    this.kbAimActive = false;
    this.kbPower = 0.52;

    // Pre-allocated optical sightline polyline
    this.sightX = new Float32Array(MAX_SIGHT_PTS);
    this.sightY = new Float32Array(MAX_SIGHT_PTS);
    this.sightCount = 0;

    // Zero-GC ball trail ring buffer
    this.trailX = new Float32Array(TRAIL_LEN);
    this.trailY = new Float32Array(TRAIL_LEN);
    this.trailAlpha = new Float32Array(TRAIL_LEN);
    this.trailHead = 0;
    this.trailTimer = 0;

    // Zero-GC particle SoA pool
    this.pActive = new Uint8Array(MAX_PARTICLES);
    this.pX = new Float32Array(MAX_PARTICLES);
    this.pY = new Float32Array(MAX_PARTICLES);
    this.pVX = new Float32Array(MAX_PARTICLES);
    this.pVY = new Float32Array(MAX_PARTICLES);
    this.pLife = new Float32Array(MAX_PARTICLES);
    this.pMaxLife = new Float32Array(MAX_PARTICLES);
    this.pHue = new Uint8Array(MAX_PARTICLES); // 0=cyan, 1=gold, 2=pink, 3=emerald

    this._accum = 0;
    this._evtFlags = 0;
    this._rng = 0x51f15e;

    this.setMode(mode, true);
    this.resetRun();
  }

  _nextRand() {
    let x = this._rng | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this._rng = x;
    return (x >>> 0) / 4294967296;
  }

  setMode(mode, silent = false) {
    const m = mode === MODE_RELAXED || mode === MODE_CHALLENGE ? mode : MODE_STANDARD;
    if (this.mode === m && !silent) return false;
    this.mode = m;
    this.config = MODE_CONFIGS[m];
    if (!silent) {
      this._evtFlags |= EVT_MODE_CHANGE;
      this.loadHole(this.holeIndex);
    }
    return true;
  }

  resetRun() {
    this.holeIndex = 0;
    this.totalStrokes = 0;
    this.holesCleared = 0;
    this.score = 0;
    this.parStreak = 0;
    this.bestStreak = 0;
    this.holeInOnes = 0;
    this.lastClearLabel = "";
    this.bannerTimer = 0;
    this._accum = 0;
    this._evtFlags = 0;
    this.pActive.fill(0);
    this.loadHole(0);
  }

  loadHole(idx) {
    this.holeIndex = Math.max(0, idx | 0);
    this.course = COURSES[this.holeIndex % COURSES.length];
    this.ballX = this.course.teeX;
    this.ballY = this.course.teeY;
    this.lastShotFromX = this.ballX;
    this.lastShotFromY = this.ballY;
    this.vx = 0;
    this.vy = 0;
    this.strokes = 0;
    this.bounceCount = 0;
    this.sinkTimer = 0;
    this.state = STATE_AIM;
    this.aiming = false;
    this.aimPower = 0;
    this.lastPowerBucket = 0;
    this.sightCount = 0;
    this.trailAlpha.fill(0);
    this.trailHead = 0;
    this.aimAngle = Math.atan2(this.course.cupY - this.ballY, this.course.cupX - this.ballX);
  }

  resetHole() {
    if (this.state === STATE_SINKING) return false;
    this.parStreak = 0;
    this.loadHole(this.holeIndex);
    this._evtFlags |= EVT_HOLE_RESET;
    return true;
  }

  consumeEvents() {
    const f = this._evtFlags;
    this._evtFlags = 0;
    return f;
  }

  beginAim(wx, wy) {
    if (this.state !== STATE_AIM) return false;
    this.aiming = true;
    this.kbAimActive = false;
    this.anchorX = wx;
    this.anchorY = wy;
    this.dragX = wx;
    this.dragY = wy;
    this.aimPower = 0;
    this.lastPowerBucket = 0;
    this.sightCount = 0;
    return true;
  }

  updateAim(wx, wy) {
    if (!this.aiming || this.state !== STATE_AIM) return false;
    this.dragX = wx;
    this.dragY = wy;
    // Virtual slingshot: pulling down/back shoots up/forward
    const dx = this.anchorX - wx;
    const dy = this.anchorY - wy;
    const dist = Math.hypot(dx, dy);
    if (dist < CANCEL_DEADZONE) {
      this.aimPower = 0;
      this.lastPowerBucket = 0;
      this.sightCount = 0;
      return true;
    }
    this.aimAngle = Math.atan2(dy, dx);
    const norm = Math.min(1, (dist - CANCEL_DEADZONE) / (MAX_DRAG - CANCEL_DEADZONE));
    this.aimPower = norm;
    const bucket = Math.min(4, Math.floor(norm * 4 + 0.0001));
    if (bucket !== this.lastPowerBucket && bucket > 0) {
      this.lastPowerBucket = bucket;
      this._evtFlags |= EVT_POWER_TICK;
    }
    this.computeSightline();
    return true;
  }

  cancelAim() {
    if (!this.aiming) return false;
    this.aiming = false;
    this.aimPower = 0;
    this.lastPowerBucket = 0;
    this.sightCount = 0;
    this._evtFlags |= EVT_CANCEL;
    return true;
  }

  releaseAim() {
    if (!this.aiming || this.state !== STATE_AIM) return false;
    this.aiming = false;
    if (this.aimPower <= 0.001) {
      this.sightCount = 0;
      this._evtFlags |= EVT_CANCEL;
      return false;
    }
    return this.shoot(this.aimAngle, this.aimPower);
  }

  adjustKeyboardAim(dAngle, dPower) {
    if (this.state !== STATE_AIM) return;
    this.kbAimActive = true;
    this.aiming = false;
    this.aimAngle += dAngle;
    this.kbPower = Math.max(0.12, Math.min(1, this.kbPower + dPower));
    this.aimPower = this.kbPower;
    this.computeSightline();
  }

  shootKeyboard() {
    if (this.state !== STATE_AIM) return false;
    this.kbAimActive = false;
    return this.shoot(this.aimAngle, this.kbPower);
  }

  shoot(angle, power) {
    if (this.state !== STATE_AIM) return false;
    const p = Math.max(0.05, Math.min(1, power));
    // Smooth nonlinear curve: easier fine control on short putts, crisp power on full draw
    const speed = (0.14 + 0.86 * (p * p * 0.45 + p * 0.55)) * MAX_SPEED;
    this.lastShotFromX = this.ballX;
    this.lastShotFromY = this.ballY;
    this.vx = Math.cos(angle) * speed;
    this.vy = Math.sin(angle) * speed;
    this.strokes += 1;
    this.totalStrokes += 1;
    this.bounceCount = 0;
    this.state = STATE_ROLLING;
    this.aimPower = 0;
    this.sightCount = 0;
    this._evtFlags |= EVT_SHOOT;
    this._spawnParticles(this.ballX, this.ballY, 6, 0, 90);
    return true;
  }

  computeSightline() {
    const cfg = this.config;
    const maxLen = cfg.sightLen * (0.35 + 0.65 * this.aimPower);
    let ox = this.ballX;
    let oy = this.ballY;
    let dx = Math.cos(this.aimAngle);
    let dy = Math.sin(this.aimAngle);

    this.sightX[0] = ox;
    this.sightY[0] = oy;
    this.sightCount = 1;

    let rem = maxLen;
    const walls = this.course.walls;
    const prisms = this.course.prisms;

    for (let seg = 0; seg <= cfg.maxBounces && rem > 2 && this.sightCount < MAX_SIGHT_PTS; seg++) {
      let bestT = rem;
      let hitNx = 0;
      let hitNy = 0;
      let hit = false;

      // 1. Outer bounds inset by BALL_R
      const minX = FIELD_LEFT + BALL_R;
      const maxX = FIELD_RIGHT - BALL_R;
      const minY = FIELD_TOP + BALL_R;
      const maxY = FIELD_BOTTOM - BALL_R;

      if (dx < -1e-6) {
        const t = (minX - ox) / dx;
        if (t > 0.5 && t < bestT) { bestT = t; hitNx = 1; hitNy = 0; hit = true; }
      } else if (dx > 1e-6) {
        const t = (maxX - ox) / dx;
        if (t > 0.5 && t < bestT) { bestT = t; hitNx = -1; hitNy = 0; hit = true; }
      }
      if (dy < -1e-6) {
        const t = (minY - oy) / dy;
        if (t > 0.5 && t < bestT) { bestT = t; hitNx = 0; hitNy = 1; hit = true; }
      } else if (dy > 1e-6) {
        const t = (maxY - oy) / dy;
        if (t > 0.5 && t < bestT) { bestT = t; hitNx = 0; hitNy = -1; hit = true; }
      }

      // 2. Expanded AABB walls
      for (let i = 0; i < walls.length; i++) {
        const w = walls[i];
        const rx0 = w.x - BALL_R;
        const ry0 = w.y - BALL_R;
        const rx1 = w.x + w.w + BALL_R;
        const ry1 = w.y + w.h + BALL_R;

        let tmin = -1e9;
        let tmax = 1e9;
        let nx = 0;
        let ny = 0;

        if (Math.abs(dx) < 1e-6) {
          if (ox < rx0 || ox > rx1) continue;
        } else {
          let tx1 = (rx0 - ox) / dx;
          let tx2 = (rx1 - ox) / dx;
          let snx = -1;
          if (tx1 > tx2) { const tmp = tx1; tx1 = tx2; tx2 = tmp; snx = 1; }
          if (tx1 > tmin) { tmin = tx1; nx = snx; ny = 0; }
          if (tx2 < tmax) tmax = tx2;
          if (tmin > tmax) continue;
        }

        if (Math.abs(dy) < 1e-6) {
          if (oy < ry0 || oy > ry1) continue;
        } else {
          let ty1 = (ry0 - oy) / dy;
          let ty2 = (ry1 - oy) / dy;
          let sny = -1;
          if (ty1 > ty2) { const tmp = ty1; ty1 = ty2; ty2 = tmp; sny = 1; }
          if (ty1 > tmin) { tmin = ty1; nx = 0; ny = sny; }
          if (ty2 < tmax) tmax = ty2;
          if (tmin > tmax) continue;
        }

        if (tmin > 0.5 && tmin < bestT) {
          bestT = tmin;
          hitNx = nx;
          hitNy = ny;
          hit = true;
        }
      }

      // 3. Prism line segments (offset ray-segment intersection)
      for (let i = 0; i < prisms.length; i++) {
        const p = prisms[i];
        const sx = p.x2 - p.x1;
        const sy = p.y2 - p.y1;
        const slen = Math.hypot(sx, sy);
        if (slen < 1e-4) continue;
        let pnx = -sy / slen;
        let pny = sx / slen;
        if (dx * pnx + dy * pny > 0) {
          pnx = -pnx;
          pny = -pny;
        }
        const denom = dx * pnx + dy * pny;
        if (denom > -1e-5) continue;
        const px1 = p.x1 + pnx * BALL_R;
        const py1 = p.y1 + pny * BALL_R;
        const t = ((px1 - ox) * pnx + (py1 - oy) * pny) / denom;
        if (t <= 0.5 || t >= bestT) continue;
        const hx = ox + dx * t;
        const hy = oy + dy * t;
        const proj = ((hx - px1) * sx + (hy - py1) * sy) / (slen * slen);
        if (proj >= -0.04 && proj <= 1.04) {
          bestT = t;
          hitNx = pnx;
          hitNy = pny;
          hit = true;
        }
      }

      ox += dx * bestT;
      oy += dy * bestT;
      this.sightX[this.sightCount] = ox;
      this.sightY[this.sightCount] = oy;
      this.sightCount += 1;
      rem -= bestT;

      if (!hit) break;
      const dot = dx * hitNx + dy * hitNy;
      dx -= 2 * dot * hitNx;
      dy -= 2 * dot * hitNy;
      const inv = 1 / Math.hypot(dx, dy);
      dx *= inv;
      dy *= inv;
    }
  }

  _spawnParticles(x, y, count, hue, speedScale) {
    let spawned = 0;
    for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
      if (this.pActive[i]) continue;
      const a = this._nextRand() * Math.PI * 2;
      const spd = (0.35 + this._nextRand() * 0.65) * speedScale;
      this.pActive[i] = 1;
      this.pX[i] = x;
      this.pY[i] = y;
      this.pVX[i] = Math.cos(a) * spd;
      this.pVY[i] = Math.sin(a) * spd;
      this.pMaxLife[i] = 0.28 + this._nextRand() * 0.28;
      this.pLife[i] = this.pMaxLife[i];
      this.pHue[i] = hue;
      spawned++;
    }
  }

  _stepParticles(dt) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (!this.pActive[i]) continue;
      this.pLife[i] -= dt;
      if (this.pLife[i] <= 0) {
        this.pActive[i] = 0;
        continue;
      }
      this.pX[i] += this.pVX[i] * dt;
      this.pY[i] += this.pVY[i] * dt;
      this.pVX[i] *= 0.96;
      this.pVY[i] *= 0.96;
    }
    for (let i = 0; i < TRAIL_LEN; i++) {
      if (this.trailAlpha[i] > 0) {
        this.trailAlpha[i] = Math.max(0, this.trailAlpha[i] - dt * 2.6);
      }
    }
  }

  _resolveCollisions() {
    let bounced = false;
    let bounceSpd = 0;

    // 1. Outer arena rails
    if (this.ballX - BALL_R < FIELD_LEFT) {
      this.ballX = FIELD_LEFT + BALL_R;
      if (this.vx < 0) { bounceSpd = Math.max(bounceSpd, Math.abs(this.vx)); this.vx = -this.vx * WALL_RESTITUTION; bounced = true; }
    } else if (this.ballX + BALL_R > FIELD_RIGHT) {
      this.ballX = FIELD_RIGHT - BALL_R;
      if (this.vx > 0) { bounceSpd = Math.max(bounceSpd, Math.abs(this.vx)); this.vx = -this.vx * WALL_RESTITUTION; bounced = true; }
    }
    if (this.ballY - BALL_R < FIELD_TOP) {
      this.ballY = FIELD_TOP + BALL_R;
      if (this.vy < 0) { bounceSpd = Math.max(bounceSpd, Math.abs(this.vy)); this.vy = -this.vy * WALL_RESTITUTION; bounced = true; }
    } else if (this.ballY + BALL_R > FIELD_BOTTOM) {
      this.ballY = FIELD_BOTTOM - BALL_R;
      if (this.vy > 0) { bounceSpd = Math.max(bounceSpd, Math.abs(this.vy)); this.vy = -this.vy * WALL_RESTITUTION; bounced = true; }
    }

    // 2. Static AABB walls
    const walls = this.course.walls;
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      const cx = Math.max(w.x, Math.min(this.ballX, w.x + w.w));
      const cy = Math.max(w.y, Math.min(this.ballY, w.y + w.h));
      const dx = this.ballX - cx;
      const dy = this.ballY - cy;
      const distSq = dx * dx + dy * dy;
      if (distSq < BALL_R * BALL_R) {
        let nx = 0;
        let ny = 0;
        let overlap = 0;
        if (distSq > 1e-8) {
          const d = Math.sqrt(distSq);
          nx = dx / d;
          ny = dy / d;
          overlap = BALL_R - d;
        } else {
          // Center inside rect fallback: push out along nearest edge
          const dl = Math.abs(this.ballX - w.x);
          const dr = Math.abs(w.x + w.w - this.ballX);
          const dt = Math.abs(this.ballY - w.y);
          const db = Math.abs(w.y + w.h - this.ballY);
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) { nx = -1; overlap = dl + BALL_R; }
          else if (m === dr) { nx = 1; overlap = dr + BALL_R; }
          else if (m === dt) { ny = -1; overlap = dt + BALL_R; }
          else { ny = 1; overlap = db + BALL_R; }
        }
        this.ballX += nx * overlap;
        this.ballY += ny * overlap;
        const vn = this.vx * nx + this.vy * ny;
        if (vn < 0) {
          bounceSpd = Math.max(bounceSpd, -vn);
          this.vx -= (1 + WALL_RESTITUTION) * vn * nx;
          this.vy -= (1 + WALL_RESTITUTION) * vn * ny;
          bounced = true;
        }
      }
    }

    // 3. Static prism line segments
    const prisms = this.course.prisms;
    for (let i = 0; i < prisms.length; i++) {
      const p = prisms[i];
      const sx = p.x2 - p.x1;
      const sy = p.y2 - p.y1;
      const lenSq = sx * sx + sy * sy;
      if (lenSq < 1e-6) continue;
      let t = ((this.ballX - p.x1) * sx + (this.ballY - p.y1) * sy) / lenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const cx = p.x1 + t * sx;
      const cy = p.y1 + t * sy;
      const dx = this.ballX - cx;
      const dy = this.ballY - cy;
      const distSq = dx * dx + dy * dy;
      if (distSq < BALL_R * BALL_R && distSq > 1e-8) {
        const d = Math.sqrt(distSq);
        const nx = dx / d;
        const ny = dy / d;
        this.ballX += nx * (BALL_R - d);
        this.ballY += ny * (BALL_R - d);
        const vn = this.vx * nx + this.vy * ny;
        if (vn < 0) {
          bounceSpd = Math.max(bounceSpd, -vn);
          this.vx -= (1 + PRISM_RESTITUTION) * vn * nx;
          this.vy -= (1 + PRISM_RESTITUTION) * vn * ny;
          bounced = true;
        }
      }
    }

    if (bounced) {
      this.bounceCount += 1;
      this.lastBounceSpeed = bounceSpd;
      this._evtFlags |= EVT_BOUNCE;
      this._spawnParticles(this.ballX, this.ballY, 5, 2, Math.min(180, 50 + bounceSpd * 0.25));
    }
  }

  _stepFixed(dt) {
    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - dt);
    }
    this._stepParticles(dt);

    if (this.state === STATE_SINKING) {
      this.sinkTimer -= dt;
      // Smoothly pull ball into exact cup center
      this.ballX += (this.course.cupX - this.ballX) * Math.min(1, dt * 16);
      this.ballY += (this.course.cupY - this.ballY) * Math.min(1, dt * 16);
      if (this.sinkTimer <= 0) {
        this.loadHole(this.holeIndex + 1);
      }
      return;
    }

    if (this.state !== STATE_ROLLING) return;

    const cfg = this.config;
    const subDt = dt / SUBSTEPS;
    const damp = Math.exp(-cfg.friction * subDt);

    for (let s = 0; s < SUBSTEPS; s++) {
      this.ballX += this.vx * subDt;
      this.ballY += this.vy * subDt;
      this._resolveCollisions();

      // Cup magnetism & capture check
      const cdx = this.course.cupX - this.ballX;
      const cdy = this.course.cupY - this.ballY;
      const cdist = Math.hypot(cdx, cdy);
      const spd = Math.hypot(this.vx, this.vy);

      if (cdist < cfg.cupMagnetR) {
        if (cdist <= cfg.cupSinkR && spd <= cfg.cupCaptureSpeed) {
          this._onSink();
          return;
        }
        if (spd <= cfg.cupCaptureSpeed * 1.45 && cdist > 1e-4) {
          const pull = (1 - cdist / cfg.cupMagnetR) * 420 * subDt;
          this.vx += (cdx / cdist) * pull;
          this.vy += (cdy / cdist) * pull;
        }
      }

      this.vx *= damp;
      this.vy *= damp;
    }

    // Record trail point
    this.trailTimer += dt;
    if (this.trailTimer >= 0.016) {
      this.trailTimer = 0;
      this.trailX[this.trailHead] = this.ballX;
      this.trailY[this.trailHead] = this.ballY;
      this.trailAlpha[this.trailHead] = 0.85;
      this.trailHead = (this.trailHead + 1) % TRAIL_LEN;
    }

    // Hard low-speed stop cutoff (zero jitter)
    const finalSpd = Math.hypot(this.vx, this.vy);
    if (finalSpd < STOP_SPEED) {
      this.vx = 0;
      this.vy = 0;
      this.state = STATE_AIM;
      this.aimAngle = Math.atan2(this.course.cupY - this.ballY, this.course.cupX - this.ballX);

      // Challenge mode strict stroke cap resets hole & streak cleanly
      if (this.strokes >= this.course.par + cfg.strokeCapDelta) {
        this.parStreak = 0;
        this.lastClearLabel = "超桿重推";
        this.bannerTimer = 1.05;
        this.loadHole(this.holeIndex);
        this._evtFlags |= EVT_HOLE_RESET;
      }
    }
  }

  _onSink() {
    this.vx = 0;
    this.vy = 0;
    this.state = STATE_SINKING;
    this.sinkTimer = SINK_ANIM_DUR;
    this.holesCleared += 1;

    const par = this.course.par;
    const isHio = this.strokes === 1;
    const isUnderOrPar = this.strokes <= par;

    if (isUnderOrPar) {
      this.parStreak += 1;
      if (this.parStreak > this.bestStreak) this.bestStreak = this.parStreak;
    } else {
      this.parStreak = 0;
    }

    let pts = 100;
    if (isHio) {
      this.holeInOnes += 1;
      pts += 250 + Math.min(5, this.parStreak) * 30;
      this.lastClearLabel = "一桿進洞!";
      this._evtFlags |= EVT_HOLE_IN_ONE;
      this._spawnParticles(this.course.cupX, this.course.cupY, 24, 1, 210);
    } else if (this.strokes < par) {
      pts += 120 + Math.min(5, this.parStreak) * 20;
      this.lastClearLabel = "低於標準桿!";
      this._spawnParticles(this.course.cupX, this.course.cupY, 16, 3, 160);
    } else if (this.strokes === par) {
      pts += 60 + Math.min(5, this.parStreak) * 15;
      this.lastClearLabel = "標準桿 PAR";
      this._spawnParticles(this.course.cupX, this.course.cupY, 14, 0, 140);
    } else {
      this.lastClearLabel = `+${this.strokes - par} 進洞`;
      this._spawnParticles(this.course.cupX, this.course.cupY, 10, 0, 110);
    }

    this.score += pts;
    this.bannerTimer = 1.15;
    this._evtFlags |= EVT_SINK;
  }

  step(dt) {
    const clamped = Math.max(0, Math.min(MAX_FRAME_DT, Number.isFinite(dt) ? dt : 0));
    this._accum += clamped;
    while (this._accum >= FIXED_DT) {
      this._stepFixed(FIXED_DT);
      this._accum -= FIXED_DT;
    }
  }
}
