/**
 * Pure Canvas2D Cosmic Alchemy Renderer.
 * Reads simulation state without mutating physics; handles DPR scaling and offscreen text sampling.
 */

import {
  N,
  MAX_EMBERS,
  BEAT_S,
  SHARD_PULL_EXTRA_R,
  SHARD_IMPACT_SPEED,
  BOSS_P2_SHIELD_MAX,
  BOSS_SHIELD_R,
  CUE_TOP_SAFE_Y,
  CUE_BOTTOM_SAFE_Y,
  CUE_FLIP_HYSTERESIS_PX,
  CURSOR_TICK_INSET,
  CURSOR_TICK_OUT_DOWNBEAT,
  CURSOR_TICK_OUT_BEAT,
  computeBossParryLabelY,
  computeDevourAnchorCoords,
  computeDownbeatRingState,
} from "../core/constants.js";
import { getComfortScales, resolveComfortColor } from "../platform/comfort.js";

const BAR_ANGLES = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];
const BAR_TICK_COS = Object.freeze([0, 1, 0, -1]);
const BAR_TICK_SIN = Object.freeze([-1, 0, 1, 0]);
const TARGET_DASH = [4, 4];
const DEVOUR_DASH = [8, 6];
const SHARD_DASH = [6, 5];
const EMPTY_DASH = [];
const NOTE_SEQ_LABELS = Object.freeze(["", "1", "2", "3", "4", "5", "6", "7", "8"]);
const CURSOR_RING_DESKTOP = Object.freeze({ ringMin: 11, ringSpan: 44, rArcRadius: 18, cueOffset: 33 });
const CURSOR_RING_TOUCH = Object.freeze({ ringMin: 24, ringSpan: 52, rArcRadius: 33, cueOffset: 51 });
export const PARTICLE_FACTION_COLORS = Object.freeze(["#D4AF37", "#4ECDC4", "#E06D53"]);
const TWO_PI = Math.PI * 2;
export const BULLET_DIAMOND_SCALE = 1.25;
export const BULLET_CORE_RATIO = 0.44;
export const BULLET_OUTLINE_COLOR = "rgba(8, 8, 12, 0.92)";
export const BULLET_OUTLINE_WIDTH = 1.75;

/**
 * Zero-GC all-ages shape + contrast double-encoding for enemy bullets (v1.39.0).
 * Friendly 132 particles are always circles; enemy bullets are sharp 45-deg diamonds
 * with a high-contrast dark outline (area = 2 * (1.25r)^2 ≈ 3.125r^2 ≈ pi*r^2) so all players,
 * including color-vision-deficient players, distinguish hazards at a glance without new UI.
 */
export function drawEnemyBullet(ctx, x, y, r, fillColor, coreColor) {
  if (!(r > 0) || !Number.isFinite(x) || !Number.isFinite(y)) return;
  const d = r * BULLET_DIAMOND_SCALE;
  const cd = d * BULLET_CORE_RATIO;

  ctx.fillStyle = fillColor;
  ctx.beginPath();
  ctx.moveTo(x, y - d);
  ctx.lineTo(x + d, y);
  ctx.lineTo(x, y + d);
  ctx.lineTo(x - d, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = coreColor;
  ctx.beginPath();
  ctx.moveTo(x, y - cd);
  ctx.lineTo(x + cd, y);
  ctx.lineTo(x, y + cd);
  ctx.lineTo(x - cd, y);
  ctx.closePath();
  ctx.fill();
}

/**
 * v1.49.0 All-Ages Shape-Coding SSOT for ACT1 Energy Targets.
 * Renders a static-orientation concentric bullseye circle (outer ring + inner ring + center dot)
 * to eliminate the v1.39.0 45-degree diamond collision with enemy bullets ("diamonds dodge, bullseyes hit").
 * Zero GC, zero save()/restore(), Comfort-Mode safe (zero spinning motion).
 */
export function drawAct1Target(ctx, x, y, radius, strokeColor, lineWidth = 2.2) {
  if (!ctx || !Number.isFinite(x) || !Number.isFinite(y)) return;
  const r = Number.isFinite(radius) && radius > 0 ? Math.max(4, radius) : 22;
  const innerR = r * 0.48;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.moveTo(x + innerR, y);
  ctx.arc(x, y, innerR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = strokeColor;
  ctx.beginPath();
  ctx.arc(x, y, 2.8, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * v1.51.0 All-Ages Shape-Coding SSOT for Boss Dual-Beat Parry Pips.
 * Renders a static-orientation concentric bullseye orb (filled outer ring + inner ring)
 * to eliminate the 45-degree diamond collision with Boss P1 #FFD166 enemy bullets
 * ("diamonds dodge, bullseyes hit"). Zero GC, zero save()/restore()/rotate().
 */
export function drawBossParryPip(ctx, x, y, radius = 9, fillColor = "#00FFD1", strokeColor = "#FFD166", lineWidth = 2) {
  if (!ctx || !Number.isFinite(x) || !Number.isFinite(y)) return;
  const r = Number.isFinite(radius) && radius > 0 ? Math.max(4, radius) : 9;
  const innerR = r * 0.48;
  ctx.fillStyle = fillColor;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(x, y, innerR, 0, Math.PI * 2);
  ctx.stroke();
}

/**
 * Zero-GC SSOT cursor geometry for desktop and touch.
 * Guarantees clear radial separation between the 6-8px core, inner dashed beat target ring,
 * outer solid R-as-Ammo energy arc, and overload release cue.
 */
export function getCursorRingMetrics(touchInput) {
  return touchInput ? CURSOR_RING_TOUCH : CURSOR_RING_DESKTOP;
}

/**
 * Pure clamped [0, 1] ratio for Boss P2 shield progress arc.
 * Guards NaN, Infinity, <= 0, and overflow values so Canvas2D arcs stay finite.
 */
export function computeBossShieldRatio(shield, maxShield = BOSS_P2_SHIELD_MAX) {
  if (!Number.isFinite(shield) || !Number.isFinite(maxShield) || maxShield <= 0 || shield <= 0) {
    return 0;
  }
  return Math.min(1, Math.max(0, shield / maxShield));
}

/**
 * Pure zero-GC overload cue placement with top-edge auto-flip and hysteresis deadband.
 * Prevents the "放開洩壓！" cue from colliding with the top HUD or the player's finger/ring,
 * while preventing 30-60Hz flip-flop flicker when hovering near the top safe boundary.
 */
export function computeOverloadCuePlacement(
  mx,
  my,
  width,
  height,
  cueOffset,
  wasFlippedBelow = false,
  out = null
) {
  const res = out || { x: 0, y: 0, flippedBelow: false };
  const safeW = Number.isFinite(width) && width > 0 ? width : 320;
  const safeH = Number.isFinite(height) && height > 0 ? height : 568;
  const safeMx = Number.isFinite(mx) ? mx : safeW * 0.5;
  const safeMy = Number.isFinite(my) ? my : safeH * 0.5;
  const safeOff = Number.isFinite(cueOffset) && cueOffset > 0 ? cueOffset : 33;

  const maxX = Math.max(48, safeW - 48);
  const maxY = Math.max(CUE_TOP_SAFE_Y, safeH - CUE_BOTTOM_SAFE_Y);
  const aboveY = safeMy - safeOff;

  let flippedBelow = Boolean(wasFlippedBelow);
  if (!flippedBelow) {
    if (aboveY < CUE_TOP_SAFE_Y) flippedBelow = true;
  } else {
    if (aboveY >= CUE_TOP_SAFE_Y + CUE_FLIP_HYSTERESIS_PX) flippedBelow = false;
  }

  // Canvas alphabetic text draws ~12px upward from baseline y; +12 preserves matching clearance below the halo.
  const rawY = flippedBelow ? safeMy + safeOff + 12 : aboveY;
  res.x = Math.max(48, Math.min(maxX, safeMx));
  res.y = Math.max(CUE_TOP_SAFE_Y, Math.min(maxY, rawY));
  res.flippedBelow = flippedBelow;
  return res;
}

export class CanvasRenderer {
  /**
   * @param {HTMLCanvasElement} canvas
   */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.width = 1280;
    this.height = 720;
    this.dpr = 1;
    this._frameCount = 0;
    this.comfortMode = false;
    this._comfort = getComfortScales(false);
    this.touchInput = false;
    this._cuePlacement = { x: 0, y: 0, flippedBelow: false };
    this._downbeatRingState = { targetBeatInBar: 0, isTargetDownbeat: false, anticipatingDownbeat: false };
    this._devourAnchors = [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ];
    this._lumaCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
    if (this._lumaCanvas) {
      this._lumaCanvas.width = 16;
      this._lumaCanvas.height = 16;
      this._lumaCtx = this._lumaCanvas.getContext("2d", { willReadFrequently: true });
    } else {
      this._lumaCtx = null;
    }
  }

  setComfortMode(enabled) {
    this.comfortMode = Boolean(enabled);
    this._comfort = getComfortScales(this.comfortMode);
  }

  setTouchMode(isTouch) {
    this.touchInput = Boolean(isTouch);
  }

  resize(width, height, dpr = 1) {
    this.width = Math.max(1, Number.isFinite(width) ? width : 1);
    this.height = Math.max(1, Number.isFinite(height) ? height : 1);
    this.dpr = Math.min(dpr || 1, 2);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  /**
   * Samples pixel coordinates for victory execution calligraphy ("已弒神") offscreen
   * so core/simulation.js remains 100% DOM-free.
   */
  sampleTextTargets(text, width, height) {
    const off = document.createElement("canvas");
    off.width = 360;
    off.height = 120;
    const octx = off.getContext("2d");
    octx.fillStyle = "#fff";
    octx.font = "bold 78px Georgia, 'Noto Serif TC', serif";
    octx.textAlign = "center";
    octx.textBaseline = "middle";
    octx.fillText(text, 180, 62);
    const data = octx.getImageData(0, 0, 360, 120).data;
    const pts = [];
    const scale = Math.min(1.45, (width * 0.78) / 360);
    for (let y = 0; y < 120; y += 5) {
      for (let x = 0; x < 360; x += 5) {
        if (data[(y * 360 + x) * 4 + 3] > 128) {
          pts.push({
            x: width * 0.5 + (x - 180) * scale,
            y: height * 0.46 + (y - 60) * scale,
          });
        }
      }
    }
    return pts;
  }

  /**
   * @param {import("../core/simulation.js").GameSimulation} sim
   * @param {{ index?: number, beatInBar?: number, frac: number, distSec: number }} bp
   * @param {boolean} [muted=false]
   */
  render(sim, bp, muted = false) {
    const ctx = this.ctx;
    const W = sim.width;
    const H = sim.height;
    const c = this._comfort;
    const pal = c.palette;
    const soft = c.softBossFlash;
    const beatFlash = Math.pow(1 - bp.frac, 3) * c.flash;
    const isP3 = sim.boss.active && sim.boss.phase === 3;
    const isAct2 = sim.state === "ACT2" || (sim.boss.active && sim.boss.phase === 2);

    ctx.save();
    const effShake = sim.shake * c.shake;
    if (effShake > 0.3) {
      ctx.translate((Math.random() - 0.5) * effShake, (Math.random() - 0.5) * effShake);
    }

    const h = sim.hallucination;
    if (h && sim.isPlaying()) {
      // #10 Recursive Abyss (disabled in eye-safe comfort mode to prevent motion nausea)
      this._frameCount++;
      if (c.distort > 0) {
        ctx.save();
        ctx.translate(W * 0.5, H * 0.5);
        const twist = (h.jitterNorm - 0.15) * 0.014 * c.distort;
        const scale = 0.986 - h.glassWave * 0.025 * c.distort;
        ctx.rotate(twist);
        ctx.scale(scale, scale);
        ctx.globalAlpha = 0.86;
        ctx.drawImage(this.canvas, 0, 0, this.canvas.width, this.canvas.height, -W * 0.5, -H * 0.5, W, H);
        ctx.restore();
        ctx.fillStyle = h.breakTimer > 0 ? "rgba(4, 18, 22, 0.24)" : "rgba(10, 4, 10, 0.22)";
        ctx.fillRect(0, 0, W, H);
      } else {
        ctx.fillStyle = h.breakTimer > 0 ? "rgba(6, 16, 20, 0.36)" : "rgba(10, 6, 12, 0.34)";
        ctx.fillRect(0, 0, W, H);
      }

      // #10 16x16 offscreen luma judgment every 4 frames (<0.1ms)
      if (this._lumaCtx && this._frameCount % 4 === 0) {
        this._lumaCtx.drawImage(this.canvas, 0, 0, 16, 16);
        const data = this._lumaCtx.getImageData(0, 0, 16, 16).data;
        let sum = 0;
        for (let i = 0; i < data.length; i += 4) {
          sum += (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) / 255;
        }
        sim.setBrightnessSample(sum / 256);
      }

      // #1 Non-Euclidean fear-driven shear/fold transform (suppressed in comfort mode)
      const k = Math.sin(bp.frac * 6.2831853) * h.jitterNorm * 0.14 * c.distort;
      if (Math.abs(k) > 0.001) {
        ctx.translate(W * 0.5, H * 0.5);
        ctx.transform(1 - Math.abs(k), k, -k, 1 - Math.abs(k), 0, 0);
        ctx.translate(-W * 0.5, -H * 0.5);
      }

      // #5 16x9 Spore Grid glow (v1.28 zero-GC static palette + globalAlpha)
      const cw = W / h.sporeCols;
      const ch = H / h.sporeRows;
      const sporeScale = soft ? 0.24 : 0.34;
      ctx.fillStyle = pal.spore;
      for (let r = 0; r < h.sporeRows; r++) {
        for (let col = 0; col < h.sporeCols; col++) {
          const val = h.spores[r * h.sporeCols + col];
          if (val > 0.06) {
            ctx.globalAlpha = val * sporeScale;
            ctx.fillRect(col * cw, r * ch, cw, ch);
          }
        }
      }
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = isP3
        ? "rgba(22, 4, 6, 0.34)"
        : isAct2
        ? "rgba(6, 12, 16, 0.32)"
        : "rgba(8, 8, 12, 0.3)";
      ctx.fillRect(0, 0, W, H);
    }

    const cx = W * 0.5;
    const cy = H * 0.5;
    const dishR = Math.min(W, H) * 0.43;

    // v1.9/v1.17 4/4 Measure Beat Anchors & Beat 1 Downbeat Emphasis on Astrolabe
    const activeBeatStep = typeof bp.beatInBar === "number" ? bp.beatInBar : (bp.index || 0) & 3;
    const isDownbeat = activeBeatStep === 0;

    // Sacred Geometry Astrolabe (stronger golden pulse on Beat 1; v1.28 zero-GC static palette + globalAlpha)
    if (isP3) {
      ctx.strokeStyle = pal.dangerWarn;
      ctx.globalAlpha = (isDownbeat ? 0.22 : 0.14) + beatFlash * 0.18;
    } else if (isDownbeat) {
      ctx.strokeStyle = resolveComfortColor("#FFD166", soft);
      ctx.globalAlpha = 0.22 + beatFlash * 0.24;
    } else if (isAct2) {
      ctx.strokeStyle = "#4ECDC4";
      ctx.globalAlpha = 0.12 + beatFlash * 0.12;
    } else {
      ctx.strokeStyle = "#D4AF37";
      ctx.globalAlpha = 0.12 + beatFlash * 0.12;
    }
    ctx.lineWidth = isDownbeat ? 1.8 + beatFlash * 1.4 : 1;
    ctx.beginPath();
    ctx.arc(cx, cy, dishR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    for (let b = 0; b < 4; b++) {
      const ang = BAR_ANGLES[b];
      const bxDot = cx + Math.cos(ang) * dishR;
      const byDot = cy + Math.sin(ang) * dishR;
      const isActive = b === activeBeatStep;
      const isDown = b === 0;
      const dotR = isActive ? (muted ? (isDown ? 6.5 : 5.2) : (isDown ? 4.8 : 3.8)) : isDown ? 3 : 2.2;
      ctx.fillStyle = isActive
        ? isDown
          ? resolveComfortColor("#FFD166", soft)
          : pal.cyan
        : muted
        ? "rgba(255, 255, 255, 0.26)"
        : "rgba(255, 255, 255, 0.14)";
      ctx.beginPath();
      ctx.arc(bxDot, byDot, dotR, 0, Math.PI * 2);
      ctx.fill();
    }

    // Order parameter R perimeter arc (v1.5/v1.13 Eye-Safe Over-Sync pulse)
    ctx.strokeStyle = sim.overSyncWarning
      ? pal.danger
      : sim.R > 0.78
      ? resolveComfortColor("#FFD166", soft)
      : "rgba(212, 175, 55, 0.35)";
    ctx.lineWidth = sim.overSyncWarning ? (c.softBossFlash ? 3.2 : 3.5 + beatFlash * 2) : 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, dishR + 8, -Math.PI / 2, -Math.PI / 2 + sim.R * Math.PI * 2);
    ctx.stroke();

    // 132 Kuramoto Particles (v1.60.0 zero-GC same-color batched draw calls: 132 -> 1 or 3)
    const hotGold = sim.R > 0.72;
    const isExec = sim.state === "EXEC";
    const execCol = pal.core;
    const particleR = isExec ? 3.2 : 2.5;
    if (isExec || hotGold) {
      ctx.fillStyle = isExec ? execCol : "#FFE082";
      ctx.beginPath();
      for (let i = 0; i < N; i++) {
        const px = sim.px[i];
        const py = sim.py[i];
        ctx.moveTo(px + particleR, py);
        ctx.arc(px, py, particleR, 0, TWO_PI);
      }
      ctx.fill();
    } else {
      for (let f = 0; f < 3; f++) {
        let drawn = false;
        for (let i = 0; i < N; i++) {
          const bucket = sim.pfac[i] === 0 ? 0 : sim.pfac[i] === 1 ? 1 : 2;
          if (bucket !== f) continue;
          if (!drawn) {
            ctx.fillStyle = PARTICLE_FACTION_COLORS[f];
            ctx.beginPath();
            drawn = true;
          }
          const px = sim.px[i];
          const py = sim.py[i];
          ctx.moveTo(px + particleR, py);
          ctx.arc(px, py, particleR, 0, TWO_PI);
        }
        if (drawn) ctx.fill();
      }
    }

    // Act I Energy Target Orbs (v1.33 active spatial goal for all ages)
    if (sim.state === "ACT1" && sim.act1Targets && sim.act1Targets.length > 0) {
      const hitRange = sim.getNodeHitRange ? sim.getNodeHitRange("GOOD") : 193;
      const lockCol = soft ? pal.core : pal.cyan;
      for (let i = 0, len = sim.act1Targets.length; i < len; i++) {
        const tgt = sim.act1Targets[i];
        const inRange = Math.hypot(tgt.x - sim.mx, tgt.y - sim.my) < hitRange;
        if (inRange) {
          ctx.save();
          ctx.setLineDash(TARGET_DASH);
          ctx.strokeStyle = pal.cyanTether;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(sim.mx, sim.my);
          ctx.lineTo(tgt.x, tgt.y);
          ctx.stroke();
          ctx.setLineDash(EMPTY_DASH);
          ctx.restore();
        }
        const targetCol = inRange ? lockCol : resolveComfortColor("#FFD166", soft);
        const r = Math.max(4, (Number.isFinite(tgt.r) ? tgt.r : 22) + (soft ? 0 : beatFlash * 5));
        drawAct1Target(ctx, tgt.x, tgt.y, r, targetCol, inRange ? 3 : 2.2);
      }
    }

    // Rhythm Master Beatmap Notes (v1.33 132 BPM Approach Circles + Guide Path + In-Range Lock)
    if (sim.rhythmNotes && sim.rhythmNotes.length > 0) {
      const noteHitRange = (sim.getBlastRadius ? sim.getBlastRadius("GOOD") : 165) + 46;
      const goldCol = resolveComfortColor("#FFD166", soft);
      if (sim.rhythmNotes.length > 1) {
        ctx.save();
        ctx.setLineDash(TARGET_DASH);
        ctx.strokeStyle = pal.cyanTether;
        ctx.globalAlpha = soft ? 0.35 : 0.45;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        let started = false;
        for (let i = 0, len = sim.rhythmNotes.length; i < len; i++) {
          const n = sim.rhythmNotes[i];
          if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) continue;
          if (!started) {
            ctx.moveTo(n.x, n.y);
            started = true;
          } else {
            ctx.lineTo(n.x, n.y);
          }
        }
        if (started) ctx.stroke();
        ctx.setLineDash(EMPTY_DASH);
        ctx.globalAlpha = 1;
        ctx.restore();
      }
      ctx.save();
      ctx.font = "700 14px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = 0, len = sim.rhythmNotes.length; i < len; i++) {
        const note = sim.rhythmNotes[i];
        if (!Number.isFinite(note.x) || !Number.isFinite(note.y)) continue;
        const isAccent = note.kind === "accent";
        const inRange = Math.hypot(note.x - sim.mx, note.y - sim.my) <= noteHitRange;
        const col = isAccent ? goldCol : pal.cyan;
        const safeLead = Number.isFinite(note.leadTime) && note.leadTime > 0.01 ? note.leadTime : 0.9;
        const safeTime = Number.isFinite(note.timeLeft) ? note.timeLeft : 0;
        const fracLeft = Math.max(0, Math.min(1, safeTime / safeLead));
        const approachR = Math.max(22, 22 + fracLeft * 38);
        ctx.strokeStyle = col;
        ctx.globalAlpha = soft ? 0.45 + (1 - fracLeft) * 0.4 : 0.35 + (1 - fracLeft) * 0.65;
        ctx.lineWidth = isAccent ? 2.8 : 2.0;
        ctx.beginPath();
        ctx.arc(note.x, note.y, approachR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.globalAlpha = inRange ? 0.96 : 0.82;
        ctx.lineWidth = inRange ? 3.2 : (isAccent ? 3.0 : 2.2);
        ctx.beginPath();
        ctx.arc(note.x, note.y, 22, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = col;
        const label = isAccent ? "★" : (NOTE_SEQ_LABELS[note.seq] || "");
        ctx.fillText(label, note.x, note.y);
      }
      ctx.textBaseline = "alphabetic";
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    // Roguelite Orbital Mines & Tesla Arcs (v1.33 visual build identity, WCAG eye-safe)
    if (sim.orbitalMines && sim.orbitalMines.length > 0) {
      const goldCol = resolveComfortColor("#FFD166", soft);
      for (let i = 0, len = sim.orbitalMines.length; i < len; i++) {
        const m = sim.orbitalMines[i];
        if (!Number.isFinite(m.x) || !Number.isFinite(m.y)) continue;
        const safeR = Number.isFinite(m.r) && m.r > 0 ? m.r : 22;
        ctx.save();
        ctx.setLineDash(TARGET_DASH);
        ctx.strokeStyle = pal.cyanTether;
        ctx.globalAlpha = soft ? 0.35 : 0.45;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(m.x, m.y, safeR + 12, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash(EMPTY_DASH);
        ctx.globalAlpha = soft ? 0.8 : 0.9;
        ctx.strokeStyle = goldCol;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(m.x, m.y, Math.max(4, 10 + beatFlash * 4), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.restore();
      }
    }
    if (sim.teslaArcs && sim.teslaArcs.length > 0) {
      ctx.save();
      for (let i = 0, len = sim.teslaArcs.length; i < len; i++) {
        const arc = sim.teslaArcs[i];
        if (!Number.isFinite(arc.x1) || !Number.isFinite(arc.y1) || !Number.isFinite(arc.x2) || !Number.isFinite(arc.y2)) continue;
        const safeLife = Number.isFinite(arc.life) ? arc.life : 0;
        const bend = soft ? 0 : Math.sin(arc.x1 * 0.1 + arc.y2 * 0.1) * 10;
        const mx = (arc.x1 + arc.x2) * 0.5 + bend;
        const my = (arc.y1 + arc.y2) * 0.5 - bend;
        ctx.strokeStyle = resolveComfortColor(arc.color, soft);
        ctx.globalAlpha = Math.max(0, Math.min(soft ? 0.72 : 1, safeLife * 4));
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(arc.x1, arc.y1);
        ctx.lineTo(mx, my);
        ctx.lineTo(arc.x2, arc.y2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    // Act II Resonance Nodes (v1.16 world-space range lock & hit-confirm flash)
    if (sim.state === "ACT2") {
      const nodeHitRange = sim.getNodeHitRange ? sim.getNodeHitRange("GOOD") : 193;
      const lockCol = soft ? pal.core : pal.cyan;
      for (let i = 0, len = sim.nodes.length; i < len; i++) {
        const nd = sim.nodes[i];
        const inRange = Math.hypot(nd.x - sim.mx, nd.y - sim.my) < nodeHitRange;
        if (inRange) {
          ctx.save();
          ctx.setLineDash(TARGET_DASH);
          ctx.strokeStyle = pal.cyanTether;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(sim.mx, sim.my);
          ctx.lineTo(nd.x, nd.y);
          ctx.stroke();
          ctx.setLineDash(EMPTY_DASH);
          ctx.restore();

          ctx.strokeStyle = lockCol;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(nd.x, nd.y, 36, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.save();
        ctx.translate(nd.x, nd.y);
        ctx.rotate(sim.runTime * 1.5);
        ctx.strokeStyle = inRange ? lockCol : pal.cyan;
        ctx.lineWidth = inRange ? 3 : 2.2;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          const r = 24;
          if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        if (nd.flash > 0) {
          ctx.fillStyle = pal.nodeFlashFill;
          ctx.fill();
        }
        ctx.stroke();
        ctx.restore();

        ctx.strokeStyle = pal.core;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(nd.x, nd.y, 30, -Math.PI / 2, -Math.PI / 2 + (nd.hp / nd.maxHp) * Math.PI * 2);
        ctx.stroke();
      }
    }

    // Boss《第132號偽神》
    if (sim.boss.active) {
      const bx = sim.boss.x;
      const by = sim.boss.y;
      ctx.save();
      ctx.translate(bx, by);

      // v1.5/v1.16 Visible Dual-Pip Boss Parry convergence + causal range tether & step countdown
      if (sim.bossParry && sim.bossParry.active && sim.bossParry.pipsRemaining > 0) {
        const prog = 1 - Math.max(0, Math.min(1, sim.bossParry.timer / Math.max(0.01, sim.bossParry.duration)));
        const pipDist = 118 - prog * 54;
        const bossPerfectWin = sim.rules?.getTimingWindows ? sim.rules.getTimingWindows(sim).perfectSec : 0.056;
        const pipCol = bp.distSec <= bossPerfectWin ? pal.core : pal.cyan;
        const inRange = Boolean(sim.parryInRange);

        // Dual-encoded range tether: solid line when in range, dashed line when too far
        ctx.save();
        if (!inRange) ctx.setLineDash(TARGET_DASH);
        ctx.strokeStyle = inRange
          ? pal.cyanParryTether
          : "rgba(255, 209, 102, 0.48)";
        ctx.lineWidth = inRange ? 2.4 : 1.6;
        ctx.beginPath();
        ctx.moveTo(sim.mx - bx, sim.my - by);
        ctx.lineTo(0, 0);
        ctx.stroke();
        ctx.setLineDash(EMPTY_DASH);
        ctx.restore();

        ctx.strokeStyle = sim.aiWarnType === "pull" ? pal.dangerWarnAlpha : "rgba(255, 209, 102, 0.75)";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, pipDist, 0, Math.PI * 2);
        ctx.stroke();

        const pipStroke = resolveComfortColor("#FFD166", soft);
        for (let p = 0; p < sim.bossParry.pipsRemaining; p++) {
          const ang = p * Math.PI + prog * Math.PI * 1.25;
          const px = Math.cos(ang) * pipDist;
          const py = Math.sin(ang) * pipDist;
          drawBossParryPip(ctx, px, py, 9, pipCol, pipStroke, 2);
        }

        // World-space numeric step countdown (2 -> 1) + range prompt
        ctx.save();
        ctx.font = "700 13px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = inRange ? (soft ? pal.core : pal.cyan) : resolveComfortColor("#FFD166", soft);
        const labelY = computeBossParryLabelY(by, pipDist, W);
        const labelText = inRange
          ? `彈反 ${sim.bossParry.pipsRemaining}`
          : `靠近 · 彈反 ${sim.bossParry.pipsRemaining}`;
        ctx.fillText(labelText, 0, labelY);
        ctx.restore();
      } else if (sim.aiWarnTimer > 0) {
        ctx.strokeStyle = sim.aiWarnType === "pull" ? pal.dangerWarn : resolveComfortColor("#FFD166", soft);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 70 + sim.aiWarnTimer * 60, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.rotate(sim.boss.angle);
      const col =
        sim.boss.flash > 0
          ? pal.core
          : sim.boss.phase === 1
          ? "#D4AF37"
          : sim.boss.phase === 2
          ? "#4ECDC4"
          : pal.dangerWarn;
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.6;

      const spikes = sim.boss.phase === 1 ? 12 : sim.boss.phase === 2 ? 6 : 9;
      ctx.beginPath();
      for (let k = 0; k < spikes * 2; k++) {
        const a = (k / (spikes * 2)) * Math.PI * 2;
        const r = k % 2 === 0 ? 56 + beatFlash * 8 : 28;
        if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = sim.boss.flash > 0 ? pal.flashFill : "rgba(12, 6, 8, 0.86)";
      ctx.fill();
      ctx.stroke();

      if (sim.boss.phase === 1) {
        for (let r = 0; r < sim.boss.ringCount; r++) {
          ctx.strokeStyle = "rgba(255, 209, 102, 0.55)";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, 72 + r * 14, 0, Math.PI * 1.4);
          ctx.stroke();
        }
      }
      if (sim.boss.phase === 2 && sim.boss.shield > 0) {
        const shieldRatio = computeBossShieldRatio(sim.boss.shield, sim.boss.maxShield || BOSS_P2_SHIELD_MAX);
        if (shieldRatio > 0) {
          ctx.strokeStyle = pal.shieldTrack;
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(0, 0, BOSS_SHIELD_R, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = pal.cyan;
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(0, 0, BOSS_SHIELD_R, -Math.PI / 2, -Math.PI / 2 + shieldRatio * Math.PI * 2);
          ctx.stroke();
        }
      }
      if (sim.boss.vulnerable) {
        ctx.fillStyle = pal.core;
        ctx.globalAlpha = soft ? 0.32 + beatFlash * 0.3 : 0.4 + beatFlash * 0.5;
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.restore();

      // v1.5 0.5s HUD Devour Telegraph crimson suction beams
      if (sim.boss.devourPending && sim.boss.devourTelegraphTimer > 0) {
        const pullProg = 1 - sim.boss.devourTelegraphTimer / 0.5;
        const anchors = computeDevourAnchorCoords(W, H, this._devourAnchors);
        ctx.save();
        const beamAlpha = (0.35 + pullProg * 0.6) * (soft ? 0.55 : 1);
        ctx.strokeStyle = pal.danger;
        ctx.globalAlpha = beamAlpha;
        ctx.lineWidth = 2 + pullProg * 3;
        ctx.setLineDash(DEVOUR_DASH);
        for (let i = 0; i < 4; i++) {
          const a = anchors[i];
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(bx, by);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Phase-3 Devoured UI Armor Shards (v1.24 SSOT pull range & armed-speed feedback)
    if (sim.state === "BOSS" && sim.boss.phase === 3) {
      const shardPullRange = sim.getShardPullRange ? sim.getShardPullRange() : sim.getHaloRadius() + SHARD_PULL_EXTRA_R;
      for (let i = 0, len = sim.uiShards.length; i < len; i++) {
        const sh = sim.uiShards[i];
        if (!sh.alive) continue;
        const d = Math.hypot(sh.x - sim.mx, sh.y - sim.my);
        const armed = Math.hypot(sh.vx, sh.vy) > SHARD_IMPACT_SPEED;
        if (d < shardPullRange) {
          ctx.save();
          ctx.strokeStyle = armed
            ? (c.softBossFlash ? "rgba(255, 232, 163, 0.88)" : "rgba(255, 209, 102, 0.95)")
            : "rgba(255, 232, 163, 0.72)";
          ctx.setLineDash(SHARD_DASH);
          ctx.lineWidth = sim.tetherDown ? 2.5 : 1.5;
          ctx.beginPath();
          ctx.moveTo(sim.mx, sim.my);
          ctx.lineTo(sh.x, sh.y);
          ctx.stroke();
          ctx.restore();
        }

        ctx.save();
        ctx.translate(sh.x, sh.y);
        ctx.fillStyle = armed ? "rgba(66, 28, 6, 0.94)" : "rgba(38, 6, 8, 0.92)";
        ctx.strokeStyle = armed ? (c.softBossFlash ? "#FFE8A3" : resolveComfortColor("#FFD166", soft)) : "rgba(255, 232, 163, 0.78)";
        ctx.lineWidth = armed ? 3.2 : 2;
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(-sh.w / 2, -sh.h / 2, sh.w, sh.h, 8);
        } else {
          ctx.rect(-sh.w / 2, -sh.h / 2, sh.w, sh.h);
        }
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = resolveComfortColor("#FF6B6B", soft);
        ctx.font = "bold 13px monospace";
        ctx.textAlign = "center";
        ctx.fillText(`【${sh.word}】`, 0, -1);
        ctx.fillStyle = "#FFE8A3";
        ctx.font = "10px monospace";
        ctx.fillText(sh.label, 0, 12);
        ctx.restore();
      }
    }

    // Bullets (v1.39.0: sharp 45-deg diamond + dark outline double-encoding vs round friendly particles)
    const bulletLen = sim.bullets.length;
    if (bulletLen > 0) {
      const bulletCoreCol = pal.core;
      ctx.strokeStyle = BULLET_OUTLINE_COLOR;
      ctx.lineWidth = BULLET_OUTLINE_WIDTH;
      ctx.lineJoin = "miter";
      for (let i = 0; i < bulletLen; i++) {
        const b = sim.bullets[i];
        drawEnemyBullet(ctx, b.x, b.y, b.r, resolveComfortColor(b.color, soft), bulletCoreCol);
      }
    }

    // Blast Rings
    for (let i = 0, len = sim.rings.length; i < len; i++) {
      const r = sim.rings[i];
      ctx.strokeStyle = resolveComfortColor(r.color, soft);
      ctx.globalAlpha = Math.max(0, r.life);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // 256-Ember Pool (v1.60.0 fillStyle state deduplication)
    let lastRawEmberCol = "";
    let lastResolvedEmberCol = "";
    for (let i = 0; i < MAX_EMBERS; i++) {
      if (sim.elife[i] > 0) {
        const rawCol = sim.ecol[i];
        if (rawCol !== lastRawEmberCol) {
          lastRawEmberCol = rawCol;
          const resolved = resolveComfortColor(rawCol, soft);
          if (resolved !== lastResolvedEmberCol) {
            lastResolvedEmberCol = resolved;
            ctx.fillStyle = resolved;
          }
        }
        ctx.globalAlpha = Math.min(1, sim.elife[i] * 1.5);
        ctx.fillRect(sim.ex[i] - 1.5, sim.ey[i] - 1.5, 3, 3);
      }
    }
    ctx.globalAlpha = 1;

    // Cursor Metronome + Gravity Halo + 6px Hitbox Core
    if (sim.isPlaying()) {
      const haloR = sim.getHaloRadius();
      ctx.strokeStyle = sim.tetherDown ? "rgba(255, 232, 163, 0.55)" : "rgba(255, 255, 255, 0.14)";
      ctx.lineWidth = sim.tetherDown ? 2 : 1;
      ctx.beginPath();
      ctx.arc(sim.mx, sim.my, haloR, 0, Math.PI * 2);
      ctx.stroke();

      // v1.7/v1.9/v1.20 Honest mode-synced sweet-spot target ring + separated R-arc geometry (zero-GC)
      const { ringMin, ringSpan, rArcRadius, cueOffset } = getCursorRingMetrics(this.touchInput);
      const perfectWin = sim.rules?.getTimingWindows ? sim.rules.getTimingWindows(sim).perfectSec : 0.056;
      const inPerfect = bp.distSec <= perfectWin;
      const lockColor = pal.core;

      // v1.10/v1.13/v1.36 Zero-pop beat ring + ~400ms Beat-1 downbeat anticipation + foveal 4/4 micro-ticks
      const postPerfectFrac = Math.min(0.45, perfectWin / BEAT_S);
      const dbRing = computeDownbeatRingState(bp.beatInBar, bp.frac, postPerfectFrac, this._downbeatRingState);
      const downbeatGold = resolveComfortColor("#FFD166", soft);

      // Fixed dashed sweet-spot landing ring at ringMin (+ v1.17 lock glow + v1.36 Beat-1 anticipation)
      ctx.save();
      if (inPerfect) {
        ctx.fillStyle = isDownbeat
          ? (soft ? "rgba(255, 232, 163, 0.16)" : "rgba(255, 209, 102, 0.24)")
          : pal.cyanFill;
        ctx.beginPath();
        ctx.arc(sim.mx, sim.my, ringMin, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.setLineDash(TARGET_DASH);
      ctx.strokeStyle = inPerfect
        ? (isDownbeat ? downbeatGold : lockColor)
        : dbRing.anticipatingDownbeat
        ? downbeatGold
        : pal.cyanRing;
      ctx.lineWidth = inPerfect ? 2.4 : dbRing.anticipatingDownbeat ? 1.8 : 1.2;
      ctx.beginPath();
      ctx.arc(sim.mx, sim.my, ringMin, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash(EMPTY_DASH);

      // v1.36 Foveal 4/4 beat micro-ticks around ringMin (zero trig, clears core & R-as-Ammo arc)
      const tickInnerR = ringMin - CURSOR_TICK_INSET;
      for (let t = 0; t < 4; t++) {
        const isActiveTick = t === dbRing.targetBeatInBar;
        const tickOuterR = ringMin + (t === 0 ? CURSOR_TICK_OUT_DOWNBEAT : CURSOR_TICK_OUT_BEAT);
        const cx = BAR_TICK_COS[t];
        const cy = BAR_TICK_SIN[t];
        ctx.globalAlpha = isActiveTick ? 0.95 : t === 0 ? (soft ? 0.5 : 0.6) : (soft ? 0.35 : 0.45);
        ctx.strokeStyle = t === 0 ? downbeatGold : isActiveTick ? lockColor : pal.cyanRing;
        ctx.lineWidth = isActiveTick ? (t === 0 ? 2.2 : 1.8) : 1.2;
        ctx.beginPath();
        ctx.moveTo(sim.mx + cx * tickInnerR, sim.my + cy * tickInnerR);
        ctx.lineTo(sim.mx + cx * tickOuterR, sim.my + cy * tickOuterR);
        ctx.stroke();
      }
      ctx.restore();

      let ringR = ringMin;
      let ringAlpha = 1;
      if (bp.frac > postPerfectFrac) {
        const ringT = (bp.frac - postPerfectFrac) / (1 - postPerfectFrac);
        ringR = ringMin + (1 - ringT) * ringSpan;
        ringAlpha = ringT < 0.16 ? ringT / 0.16 : 1;
      }
      const ringGold = dbRing.isTargetDownbeat;
      ctx.globalAlpha = ringAlpha;
      ctx.strokeStyle = ringGold ? downbeatGold : inPerfect ? lockColor : pal.cyan;
      ctx.lineWidth = inPerfect ? (ringGold ? 3.4 : 3) : ringGold ? (soft ? 2.2 : 2.5) : 1.8;
      ctx.beginPath();
      ctx.arc(sim.mx, sim.my, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      // v1.5/v1.7/v1.11/v1.17/v1.20 Separated solid R-as-Ammo arc gauge (zero double-dash collision)
      const inOverdrive = sim.R >= 0.65 && !sim.overSyncWarning;
      ctx.save();
      ctx.lineCap = "round";
      if (sim.overSyncWarning) {
        // Subtle solid outer warning halo (colorblind-friendly & eye-safe, zero dash conflict with ringMin)
        ctx.strokeStyle = pal.dangerSoft;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(sim.mx, sim.my, rArcRadius + 3.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = sim.overSyncWarning
        ? pal.danger
        : inOverdrive
        ? resolveComfortColor("#FFD166", soft)
        : pal.cyanSoft;
      ctx.lineWidth = sim.overSyncWarning ? 3.2 : inOverdrive ? 2.6 : 2;
      ctx.beginPath();
      ctx.arc(sim.mx, sim.my, rArcRadius, -Math.PI / 2, -Math.PI / 2 + sim.R * Math.PI * 2);
      ctx.stroke();
      if (sim.overSyncWarning) {
        ctx.font = "bold 12px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = pal.dangerCue;
        const cuePos = computeOverloadCuePlacement(
          sim.mx,
          sim.my,
          W,
          H,
          cueOffset,
          this._cuePlacement.flippedBelow,
          this._cuePlacement
        );
        ctx.fillText("放開洩壓！", cuePos.x, cuePos.y);
      } else {
        this._cuePlacement.flippedBelow = false;
      }
      ctx.restore();

      ctx.fillStyle = sim.invuln > 0 ? pal.cyan : h && h.invertCore ? pal.danger : pal.cursorCore;
      ctx.beginPath();
      ctx.arc(sim.mx, sim.my, h && h.deadParry ? 8 : 6, 0, Math.PI * 2);
      ctx.fill();

      // #7 4-Beat Phantom Cursor + #4 Lissajous Phase Line (collapses to straight line in vacuum silence)
      if (h) {
        if (h.phantom.active) {
          ctx.save();
          ctx.strokeStyle = h.phantom.btn > 0 ? "rgba(192, 132, 252, 0.78)" : pal.cyanTether;
          ctx.setLineDash(TARGET_DASH);
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(h.phantom.x, h.phantom.y, 18, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = "rgba(192, 132, 252, 0.65)";
          ctx.beginPath();
          ctx.arc(h.phantom.x, h.phantom.y, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // #4 Lissajous phase indicator around cursor
        ctx.save();
        ctx.translate(sim.mx, sim.my);
        ctx.strokeStyle = h.vacuumSilent ? pal.danger : "rgba(255, 209, 102, 0.55)";
        ctx.lineWidth = h.vacuumSilent ? 2.4 : 1.2;
        ctx.beginPath();
        const phaseDelta = h.vacuumSilent ? 0 : Math.PI * 0.5 * (0.2 + h.jitterNorm);
        for (let s = 0; s <= 32; s++) {
          const t = (s / 32) * Math.PI * 2;
          const lx = Math.sin(t * 2 + bp.frac * 6.28) * 34;
          const ly = Math.sin(t * 2 + bp.frac * 6.28 + phaseDelta) * (h.vacuumSilent ? 0 : 34);
          if (s === 0) ctx.moveTo(lx, ly);
          else ctx.lineTo(lx, ly);
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    // Floating Text Popups
    ctx.textAlign = "center";
    for (let i = 0, len = sim.floats.length; i < len; i++) {
      const f = sim.floats[i];
      ctx.globalAlpha = Math.max(0, f.life);
      ctx.fillStyle = resolveComfortColor(f.color, soft);
      ctx.font = `bold ${f.size}px ui-monospace, monospace`;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    // v1.21 2-Beat Visual Resume Countdown (phase-locked to 132 BPM SoundClock bp.frac)
    if (sim.isPlaying() && !sim.paused && sim.resumeCountdown > 0) {
      const beatNum = Math.min(2, Math.max(1, Math.ceil(sim.resumeCountdown / BEAT_S)));
      const beatFrac = Math.max(0, Math.min(1, Number.isFinite(bp?.frac) ? bp.frac : 0));
      const subFrac = 1 - beatFrac;
      ctx.save();
      ctx.fillStyle = "rgba(8, 8, 12, 0.36)";
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = pal.cyan;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, 46 + subFrac * 34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = pal.cursorCore;
      ctx.font = "bold 46px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(beatNum), cx, cy - 4);
      ctx.fillStyle = "#FFE8A3";
      ctx.font = "13px ui-monospace, monospace";
      ctx.fillText("準備接拍 · 132 BPM", cx, cy + 36);
      ctx.restore();
    }

    ctx.restore();
  }
}
