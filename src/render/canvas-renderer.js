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
} from "../core/constants.js";
import { getComfortScales } from "../platform/comfort.js";

const BAR_ANGLES = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];
const TARGET_DASH = [4, 4];
const DEVOUR_DASH = [8, 6];
const SHARD_DASH = [6, 5];
const EMPTY_DASH = [];
const CURSOR_RING_DESKTOP = Object.freeze({ ringMin: 11, ringSpan: 44, rArcRadius: 18, cueOffset: 33 });
const CURSOR_RING_TOUCH = Object.freeze({ ringMin: 24, ringSpan: 52, rArcRadius: 33, cueOffset: 51 });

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

      // #5 16x9 Spore Grid glow
      const cw = W / h.sporeCols;
      const ch = H / h.sporeRows;
      for (let r = 0; r < h.sporeRows; r++) {
        for (let col = 0; col < h.sporeCols; col++) {
          const val = h.spores[r * h.sporeCols + col];
          if (val > 0.06) {
            ctx.fillStyle = `rgba(255, 42, 85, ${(val * 0.34).toFixed(3)})`;
            ctx.fillRect(col * cw, r * ch, cw, ch);
          }
        }
      }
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

    // Sacred Geometry Astrolabe (stronger golden pulse on Beat 1 for unmistakable 4/4 groove)
    ctx.strokeStyle = isP3
      ? `rgba(255, 42, 42, ${(isDownbeat ? 0.22 : 0.14) + beatFlash * 0.18})`
      : isDownbeat
      ? `rgba(255, 209, 102, ${0.22 + beatFlash * 0.24})`
      : isAct2
      ? `rgba(78, 205, 196, ${0.12 + beatFlash * 0.12})`
      : `rgba(212, 175, 55, ${0.12 + beatFlash * 0.12})`;
    ctx.lineWidth = isDownbeat ? 1.8 + beatFlash * 1.4 : 1;
    ctx.beginPath();
    ctx.arc(cx, cy, dishR, 0, Math.PI * 2);
    ctx.stroke();
    for (let b = 0; b < 4; b++) {
      const ang = BAR_ANGLES[b];
      const bxDot = cx + Math.cos(ang) * dishR;
      const byDot = cy + Math.sin(ang) * dishR;
      const isActive = b === activeBeatStep;
      const isDown = b === 0;
      const dotR = isActive ? (muted ? (isDown ? 6.5 : 5.2) : (isDown ? 4.8 : 3.8)) : isDown ? 3 : 2.2;
      ctx.fillStyle = isActive
        ? isDown
          ? "#FFD166"
          : "#00FFD1"
        : muted
        ? "rgba(255, 255, 255, 0.26)"
        : "rgba(255, 255, 255, 0.14)";
      ctx.beginPath();
      ctx.arc(bxDot, byDot, dotR, 0, Math.PI * 2);
      ctx.fill();
    }

    // Order parameter R perimeter arc (v1.5/v1.13 Eye-Safe Over-Sync pulse)
    ctx.strokeStyle = sim.overSyncWarning
      ? c.softBossFlash ? "#FF8A65" : "#FF2A4A"
      : sim.R > 0.78
      ? "#FFD166"
      : "rgba(212, 175, 55, 0.35)";
    ctx.lineWidth = sim.overSyncWarning ? (c.softBossFlash ? 3.2 : 3.5 + beatFlash * 2) : 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, dishR + 8, -Math.PI / 2, -Math.PI / 2 + sim.R * Math.PI * 2);
    ctx.stroke();

    // 132 Kuramoto Particles
    const hotGold = sim.R > 0.72;
    const execCol = c.softBossFlash ? "#FFE8A3" : "#FFFFFF";
    for (let i = 0; i < N; i++) {
      const pCol =
        sim.state === "EXEC"
          ? execCol
          : hotGold
          ? "#FFE082"
          : sim.pfac[i] === 0
          ? "#D4AF37"
          : sim.pfac[i] === 1
          ? "#4ECDC4"
          : "#E06D53";
      ctx.fillStyle = pCol;
      ctx.beginPath();
      ctx.arc(sim.px[i], sim.py[i], sim.state === "EXEC" ? 3.2 : 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Act II Resonance Nodes (v1.16 world-space range lock & hit-confirm flash)
    if (sim.state === "ACT2") {
      const nodeHitRange = sim.getNodeHitRange ? sim.getNodeHitRange("GOOD") : 193;
      const lockCol = c.softBossFlash ? "#FFE8A3" : "#00FFD1";
      for (let i = 0, len = sim.nodes.length; i < len; i++) {
        const nd = sim.nodes[i];
        const inRange = Math.hypot(nd.x - sim.mx, nd.y - sim.my) < nodeHitRange;
        if (inRange) {
          ctx.save();
          ctx.setLineDash(TARGET_DASH);
          ctx.strokeStyle = c.softBossFlash ? "rgba(255, 232, 163, 0.42)" : "rgba(0, 255, 209, 0.42)";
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
        ctx.strokeStyle = inRange ? lockCol : "#00FFD1";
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
          ctx.fillStyle = c.softBossFlash ? "rgba(255, 232, 163, 0.3)" : "rgba(255, 255, 255, 0.34)";
          ctx.fill();
        }
        ctx.stroke();
        ctx.restore();

        ctx.strokeStyle = c.softBossFlash ? "#FFE8A3" : "#FFFFFF";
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
        const pipCol = bp.distSec <= bossPerfectWin ? (c.softBossFlash ? "#FFE8A3" : "#FFFFFF") : "#00FFD1";
        const inRange = Boolean(sim.parryInRange);

        // Dual-encoded range tether: solid line when in range, dashed line when too far
        ctx.save();
        if (!inRange) ctx.setLineDash(TARGET_DASH);
        ctx.strokeStyle = inRange
          ? c.softBossFlash ? "rgba(255, 232, 163, 0.5)" : "rgba(0, 255, 209, 0.55)"
          : "rgba(255, 209, 102, 0.48)";
        ctx.lineWidth = inRange ? 2.4 : 1.6;
        ctx.beginPath();
        ctx.moveTo(sim.mx - bx, sim.my - by);
        ctx.lineTo(0, 0);
        ctx.stroke();
        ctx.setLineDash(EMPTY_DASH);
        ctx.restore();

        ctx.strokeStyle = sim.aiWarnType === "pull" ? "rgba(255, 42, 42, 0.75)" : "rgba(255, 209, 102, 0.75)";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, pipDist, 0, Math.PI * 2);
        ctx.stroke();

        for (let p = 0; p < sim.bossParry.pipsRemaining; p++) {
          const ang = p * Math.PI + prog * Math.PI * 1.25;
          const px = Math.cos(ang) * pipDist;
          const py = Math.sin(ang) * pipDist;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(ang + Math.PI / 4);
          ctx.fillStyle = pipCol;
          ctx.strokeStyle = "#FFD166";
          ctx.lineWidth = 2;
          ctx.fillRect(-7, -7, 14, 14);
          ctx.strokeRect(-7, -7, 14, 14);
          ctx.restore();
        }

        // World-space numeric step countdown (2 -> 1) + range prompt
        ctx.save();
        ctx.font = "700 13px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = inRange ? (c.softBossFlash ? "#FFE8A3" : "#00FFD1") : "#FFD166";
        const labelY = Math.max(-by + 64, -pipDist - 12);
        const labelText = inRange
          ? `彈反 ${sim.bossParry.pipsRemaining}`
          : `靠近 · 彈反 ${sim.bossParry.pipsRemaining}`;
        ctx.fillText(labelText, 0, labelY);
        ctx.restore();
      } else if (sim.aiWarnTimer > 0) {
        ctx.strokeStyle = sim.aiWarnType === "pull" ? "#FF2A2A" : "#FFD166";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 70 + sim.aiWarnTimer * 60, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.rotate(sim.boss.angle);
      const col =
        sim.boss.flash > 0
          ? c.softBossFlash ? "#FFE8A3" : "#FFFFFF"
          : sim.boss.phase === 1
          ? "#D4AF37"
          : sim.boss.phase === 2
          ? "#4ECDC4"
          : "#FF2A2A";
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
      ctx.fillStyle = sim.boss.flash > 0 ? (c.softBossFlash ? "rgba(255,232,163,0.22)" : "rgba(255,255,255,0.45)") : "rgba(12, 6, 8, 0.86)";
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
          ctx.strokeStyle = c.softBossFlash ? "rgba(78, 205, 196, 0.16)" : "rgba(0, 255, 209, 0.16)";
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(0, 0, BOSS_SHIELD_R, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = c.softBossFlash ? "#4ECDC4" : "#00FFD1";
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(0, 0, BOSS_SHIELD_R, -Math.PI / 2, -Math.PI / 2 + shieldRatio * Math.PI * 2);
          ctx.stroke();
        }
      }
      if (sim.boss.vulnerable) {
        ctx.fillStyle = c.softBossFlash
          ? `rgba(255, 232, 163, ${0.32 + beatFlash * 0.3})`
          : `rgba(255, 255, 255, ${0.4 + beatFlash * 0.5})`;
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // v1.5 0.5s HUD Devour Telegraph crimson suction beams
      if (sim.boss.devourPending && sim.boss.devourTelegraphTimer > 0) {
        const pullProg = 1 - sim.boss.devourTelegraphTimer / 0.5;
        const anchors = this._devourAnchors;
        anchors[0].x = Math.min(140, W * 0.25);
        anchors[0].y = 44;
        anchors[1].x = W * 0.5;
        anchors[1].y = 74;
        anchors[2].x = Math.max(W - 180, W * 0.75);
        anchors[2].y = 44;
        anchors[3].x = W * 0.5;
        anchors[3].y = H - 44;
        ctx.save();
        const beamAlpha = (0.35 + pullProg * 0.6) * (c.softBossFlash ? 0.55 : 1);
        ctx.strokeStyle = `rgba(255, 42, 74, ${beamAlpha.toFixed(2)})`;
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
        ctx.strokeStyle = armed ? (c.softBossFlash ? "#FFE8A3" : "#FFD166") : "rgba(255, 232, 163, 0.78)";
        ctx.lineWidth = armed ? 3.2 : 2;
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(-sh.w / 2, -sh.h / 2, sh.w, sh.h, 8);
        } else {
          ctx.rect(-sh.w / 2, -sh.h / 2, sh.w, sh.h);
        }
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#FF6B6B";
        ctx.font = "bold 13px monospace";
        ctx.textAlign = "center";
        ctx.fillText(`【${sh.word}】`, 0, -1);
        ctx.fillStyle = "#FFE8A3";
        ctx.font = "10px monospace";
        ctx.fillText(sh.label, 0, 12);
        ctx.restore();
      }
    }

    // Bullets
    const bulletCoreCol = c.softBossFlash ? "#FFE8A3" : "#FFFFFF";
    for (let i = 0, len = sim.bullets.length; i < len; i++) {
      const b = sim.bullets[i];
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = bulletCoreCol;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }

    // Blast Rings
    for (let i = 0, len = sim.rings.length; i < len; i++) {
      const r = sim.rings[i];
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = Math.max(0, r.life);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // 256-Ember Pool
    for (let i = 0; i < MAX_EMBERS; i++) {
      if (sim.elife[i] > 0) {
        ctx.fillStyle = sim.ecol[i];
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
      const lockColor = c.softBossFlash ? "#FFE8A3" : "#FFFFFF";

      // Fixed dashed sweet-spot landing ring at ringMin (+ v1.17 crisp inPerfect lock glow)
      ctx.save();
      if (inPerfect) {
        ctx.fillStyle = isDownbeat ? "rgba(255, 209, 102, 0.24)" : "rgba(0, 255, 209, 0.18)";
        ctx.beginPath();
        ctx.arc(sim.mx, sim.my, ringMin, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.setLineDash(TARGET_DASH);
      ctx.strokeStyle = inPerfect ? (isDownbeat ? "#FFD166" : lockColor) : "rgba(0, 255, 209, 0.34)";
      ctx.lineWidth = inPerfect ? 2.4 : 1.2;
      ctx.beginPath();
      ctx.arc(sim.mx, sim.my, ringMin, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash(EMPTY_DASH);
      ctx.restore();

      // v1.10/v1.13 Zero-pop beat ring: pin through post-beat Perfect window, then fade in smoothly on reset
      const postPerfectFrac = Math.min(0.45, perfectWin / BEAT_S);
      let ringR = ringMin;
      let ringAlpha = 1;
      if (bp.frac > postPerfectFrac) {
        const ringT = (bp.frac - postPerfectFrac) / (1 - postPerfectFrac);
        ringR = ringMin + (1 - ringT) * ringSpan;
        ringAlpha = ringT < 0.16 ? ringT / 0.16 : 1;
      }
      ctx.globalAlpha = ringAlpha;
      ctx.strokeStyle = inPerfect ? lockColor : "#00FFD1";
      ctx.lineWidth = inPerfect ? 3 : 1.8;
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
        ctx.strokeStyle = c.softBossFlash ? "rgba(255, 138, 101, 0.45)" : "rgba(255, 42, 74, 0.45)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(sim.mx, sim.my, rArcRadius + 3.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = sim.overSyncWarning
        ? c.softBossFlash ? "#FF8A65" : "#FF2A4A"
        : inOverdrive
        ? "#FFD166"
        : "rgba(0, 255, 209, 0.5)";
      ctx.lineWidth = sim.overSyncWarning ? 3.2 : inOverdrive ? 2.6 : 2;
      ctx.beginPath();
      ctx.arc(sim.mx, sim.my, rArcRadius, -Math.PI / 2, -Math.PI / 2 + sim.R * Math.PI * 2);
      ctx.stroke();
      if (sim.overSyncWarning) {
        ctx.font = "bold 12px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = c.softBossFlash ? "#FFE8A3" : "#FF8FA3";
        const cueX = Math.max(48, Math.min(W - 48, sim.mx));
        const cueY = Math.max(64, sim.my - cueOffset);
        ctx.fillText("放開洩壓！", cueX, cueY);
      }
      ctx.restore();

      ctx.fillStyle = sim.invuln > 0 ? "#00FFD1" : h && h.invertCore ? "#FF2A4A" : "#F8FFFF";
      ctx.beginPath();
      ctx.arc(sim.mx, sim.my, h && h.deadParry ? 8 : 6, 0, Math.PI * 2);
      ctx.fill();

      // #7 4-Beat Phantom Cursor + #4 Lissajous Phase Line (collapses to straight line in vacuum silence)
      if (h) {
        if (h.phantom.active) {
          ctx.save();
          ctx.strokeStyle = h.phantom.btn > 0 ? "rgba(192, 132, 252, 0.78)" : "rgba(0, 255, 209, 0.42)";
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
        ctx.strokeStyle = h.vacuumSilent ? "#FF2A4A" : "rgba(255, 209, 102, 0.55)";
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
      ctx.fillStyle = f.color;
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
      ctx.strokeStyle = "#00FFD1";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, 46 + subFrac * 34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#F8FFFF";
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
