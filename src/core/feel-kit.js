/**
 * Dream 2.0 — Arcade Feel Kit (Zero-GC Game Feel Toolbox)
 * Provides hit-stop, damped screen shake, spring pulses, pooled particles,
 * frame-rate-independent expanding shockwave rings, and safe mobile haptics.
 */

export class FeelKit {
  constructor(maxParticles = 160, maxRings = 24) {
    this.shakeTrauma = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.hitStopSec = 0;
    this.bassPump = 0;
    this.ringScale = 1;
    this.ringVel = 0;
    this._prevComfort = false;

    this.particles = new Array(maxParticles);
    for (let i = 0; i < maxParticles; i++) {
      this.particles[i] = {
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 3,
        life: 0,
        maxLife: 0.4,
        color: "#00f5d4",
        gravity: 340,
      };
    }
    this._pCursor = 0;

    this.rings = new Array(maxRings);
    for (let i = 0; i < maxRings; i++) {
      this.rings[i] = {
        active: false,
        x: 0,
        y: 0,
        startR: 20,
        r: 20,
        maxR: 120,
        life: 0,
        maxLife: 0.35,
        color: "#00f5d4",
        lineWidth: 4,
      };
    }
    this._rCursor = 0;
  }

  reset() {
    this.shakeTrauma = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.hitStopSec = 0;
    this.bassPump = 0;
    this.ringScale = 1;
    this.ringVel = 0;
    this._prevComfort = false;
    for (let i = 0; i < this.particles.length; i++) this.particles[i].active = false;
    for (let i = 0; i < this.rings.length; i++) this.rings[i].active = false;
  }

  addShake(amount, comfortMode = false) {
    if (!Number.isFinite(amount)) return;
    const mult = comfortMode ? 0.18 : 1.0;
    this.shakeTrauma = Math.min(1, Math.max(0, this.shakeTrauma + amount * mult));
  }

  triggerHitStop(sec, comfortMode = false) {
    if (comfortMode || !Number.isFinite(sec) || sec <= 0) return;
    this.hitStopSec = Math.max(this.hitStopSec, Math.min(0.055, sec));
  }

  triggerBassPump(amount = 0.7, comfortMode = false) {
    if (!Number.isFinite(amount)) return;
    const mult = comfortMode ? 0.3 : 1.0;
    this.bassPump = Math.min(1, Math.max(this.bassPump, amount * mult));
  }

  kickRingSpring(impulse = 4.2, comfortMode = false) {
    if (!Number.isFinite(impulse)) return;
    const mult = comfortMode ? 0.35 : 1.0;
    this.ringVel += impulse * mult;
  }

  dampenForComfort() {
    this.shakeTrauma = Math.min(this.shakeTrauma, 0.18);
    this.hitStopSec = 0;
    this.bassPump *= 0.3;
    this.ringVel *= 0.35;
  }

  spawnBurst(x, y, count, color, speedMin = 90, speedMax = 320, size = 4, comfortMode = false) {
    if (typeof count === "string" && typeof color === "number") {
      const legacyColor = count;
      const legacyCount = color;
      if (typeof speedMin === "boolean") {
        comfortMode = speedMin;
        speedMin = 90;
      }
      count = legacyCount;
      color = legacyColor;
    }
    if (!Number.isFinite(count) || count <= 0) return;
    const pool = this.particles;
    const len = pool.length;
    if (len === 0) return;
    const actualCount = comfortMode ? Math.max(1, Math.ceil(count * 0.5)) : Math.floor(count);
    for (let n = 0; n < actualCount; n++) {
      const p = pool[this._pCursor];
      this._pCursor = (this._pCursor + 1) % len;
      const angle = (Math.PI * 2 * n) / actualCount + (Math.random() - 0.5) * 0.45;
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 60;
      p.size = size * (0.7 + Math.random() * 0.7);
      p.maxLife = 0.28 + Math.random() * 0.26;
      p.life = p.maxLife;
      p.color = color;
      p.gravity = 380;
    }
  }

  spawnRing(x, y, startR, maxR, color, maxLife = 0.34, lineWidth = 4, comfortMode = false) {
    if (typeof startR === "string" && typeof maxR === "number") {
      color = startR;
      startR = Math.max(6, maxR * 0.2);
    }
    if (!Number.isFinite(maxLife) || maxLife <= 0) return;
    const r = this.rings[this._rCursor];
    this._rCursor = (this._rCursor + 1) % this.rings.length;
    r.active = true;
    r.x = x;
    r.y = y;
    r.startR = startR;
    r.r = startR;
    r.maxR = maxR;
    r.life = maxLife;
    r.maxLife = maxLife;
    r.color = color;
    r.lineWidth = comfortMode ? Math.max(1.5, lineWidth * 0.65) : lineWidth;
  }

  vibrate(pattern, comfortMode = false) {
    if (comfortMode) return;
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(pattern);
      }
    } catch {
      // Haptics optional
    }
  }

  step(dt, comfortMode = false) {
    const clamped = Number.isFinite(dt) ? Math.min(0.05, Math.max(0, dt)) : 0;
    const isComfort = Boolean(comfortMode);
    if (isComfort && !this._prevComfort) {
      this.dampenForComfort();
    }
    this._prevComfort = isComfort;

    if (isComfort) {
      this.hitStopSec = 0;
      if (this.shakeTrauma > 0.18) this.shakeTrauma = 0.18;
    } else if (this.hitStopSec > 0) {
      this.hitStopSec = Math.max(0, this.hitStopSec - clamped);
    }

    // Damped shake
    if (this.shakeTrauma > 0.001) {
      this.shakeTrauma = Math.max(0, this.shakeTrauma - clamped * 3.4);
      const amp = this.shakeTrauma * this.shakeTrauma * 14;
      this.shakeX = (Math.random() * 2 - 1) * amp;
      this.shakeY = (Math.random() * 2 - 1) * amp;
    } else {
      this.shakeTrauma = 0;
      this.shakeX = 0;
      this.shakeY = 0;
    }

    // Bass pump decay
    this.bassPump = Math.max(0, this.bassPump - clamped * 3.2);

    // Critically-damped spring for target ring bounce
    const stiffness = 240;
    const damping = 18;
    const force = (1 - this.ringScale) * stiffness - this.ringVel * damping;
    this.ringVel += force * clamped;
    this.ringScale += this.ringVel * clamped;

    // Particles
    const pool = this.particles;
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (!p.active) continue;
      p.life -= clamped;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vy += p.gravity * clamped;
      p.x += p.vx * clamped;
      p.y += p.vy * clamped;
    }

    // Shockwave rings (pure time-normalized ease-out, 100% frame-rate independent)
    const rings = this.rings;
    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      if (!r.active) continue;
      r.life -= clamped;
      if (r.life <= 0) {
        r.active = false;
        continue;
      }
      const t = 1 - r.life / r.maxLife;
      const eased = 1 - (1 - t) * (1 - t);
      r.r = r.startR + (r.maxR - r.startR) * eased;
    }
  }

  render(ctx) {
    // Shockwave rings (lazy batched state save/restore)
    const rings = this.rings;
    let ringSaved = false;
    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      if (!r.active) continue;
      if (!ringSaved) {
        ctx.save();
        ringSaved = true;
      }
      const alpha = Math.max(0, r.life / r.maxLife);
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(1, r.lineWidth * alpha);
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (ringSaved) ctx.restore();

    // Particles with lazy save/restore and fillStyle deduplication
    const pool = this.particles;
    let lastColor = "";
    let partSaved = false;
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (!p.active) continue;
      if (!partSaved) {
        ctx.save();
        partSaved = true;
      }
      const alpha = Math.max(0, p.life / p.maxLife);
      if (p.color !== lastColor) {
        ctx.fillStyle = p.color;
        lastColor = p.color;
      }
      ctx.globalAlpha = alpha;
      const s = p.size * (0.4 + 0.6 * alpha);
      ctx.fillRect(p.x - s * 0.5, p.y - s * 0.5, s, s);
    }
    if (partSaved) ctx.restore();
  }
}
