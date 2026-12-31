/**
 * Dream 2.0 — PRISM PUTT Cartridge (Zero-Pressure 120Hz Mini-Golf)
 * Zero external dependencies, portrait-optimized 360x640 logical arena (FIELD_TOP = 172 >= 166 safe zone),
 * virtual slingshot anchor anywhere in playfield (100% zero thumb occlusion),
 * WCAG 2.2 AAA >= 44px bottom mode/reset controls (輕鬆 / 標準 / 挑戰 + ↺ 重推),
 * optical sightline raycast (2-bounce / 1-bounce / direction-only), dual-coded cup & walls,
 * comfortMode low-glare palette, pentatonic bank-shot harmonics, desktop Arrow/WASD + Space/Enter + R parity,
 * and strict Test 59 zero-pressure turn-based compliance (NEVER pops pause modals on focus loss).
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  FIELD_LEFT,
  FIELD_RIGHT,
  FIELD_TOP,
  FIELD_BOTTOM,
  FIELD_W,
  FIELD_H,
  MODE_BTNS,
  RESET_BTN,
  BALL_R,
  CUP_R,
  SINK_ANIM_DUR,
  STATE_AIM,
  STATE_SINKING,
  MODE_RELAXED,
  MODE_STANDARD,
  MODE_CHALLENGE,
  EVT_SHOOT,
  EVT_BOUNCE,
  EVT_SINK,
  EVT_HOLE_IN_ONE,
  EVT_HOLE_RESET,
  EVT_CANCEL,
  EVT_POWER_TICK,
  EVT_MODE_CHANGE,
  MAX_PARTICLES,
  TRAIL_LEN,
  PrismPuttEngine,
} from "./engine.js";

// A-minor pentatonic for crisp glass-prism bank-shot resonance
const PENTATONIC = [69, 72, 74, 76, 79, 81, 84, 86, 88];
const CHORD_SINK = [69, 73, 76, 81];
const CHORD_HIO = [69, 73, 76, 81, 85];
const AUDIO_THROTTLE_MS = 45;

const VIVID_THEME = {
  bgTop: "#060b18",
  bgBottom: "#0e1a32",
  fieldBg: "rgba(11, 21, 40, 0.92)",
  fieldGrid: "rgba(56, 189, 248, 0.08)",
  fieldBorder: "rgba(56, 189, 248, 0.55)",
  wallFill: "#1e293b",
  wallStroke: "#38bdf8",
  prismStroke: "#f472b6",
  prismCore: "#fbcfe8",
  cupOuter: "#34d399",
  cupInner: "#020617",
  cupFlag: "#fbbf24",
  ballFill: "#f8fafc",
  ballRim: "#22d3ee",
  sightLow: "#34d399",
  sightMid: "#fbbf24",
  sightHigh: "#fb7185",
  btnBg: "rgba(22, 33, 56, 0.92)",
  btnActiveBg: "rgba(34, 211, 238, 0.24)",
  btnBorder: "rgba(148, 163, 184, 0.34)",
  btnActiveBorder: "#22d3ee",
  textMain: "#f8fafc",
  textSub: "rgba(203, 213, 225, 0.84)",
  particles: ["#22d3ee", "#fbbf24", "#f472b6", "#34d399"],
};

const COMFORT_THEME = {
  bgTop: "#131824",
  bgBottom: "#1b2232",
  fieldBg: "rgba(22, 30, 46, 0.94)",
  fieldGrid: "rgba(148, 163, 184, 0.07)",
  fieldBorder: "rgba(148, 163, 184, 0.44)",
  wallFill: "#253047",
  wallStroke: "#73a4c2",
  prismStroke: "#b8799b",
  prismCore: "#e2e8f0",
  cupOuter: "#64ad90",
  cupInner: "#0f172a",
  cupFlag: "#c9ad63",
  ballFill: "#e2e8f0",
  ballRim: "#62aec7",
  sightLow: "#64ad90",
  sightMid: "#c9ad63",
  sightHigh: "#c47884",
  btnBg: "rgba(30, 40, 58, 0.9)",
  btnActiveBg: "rgba(98, 174, 199, 0.24)",
  btnBorder: "rgba(148, 163, 184, 0.3)",
  btnActiveBorder: "#62aec7",
  textMain: "#e2e8f0",
  textSub: "rgba(203, 213, 225, 0.72)",
  particles: ["#62aec7", "#c9ad63", "#b8799b", "#64ad90"],
};

export function mountPrismPutt(container, { audio, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.className = "bd-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "bd-canvas";
  canvas.style.touchAction = "none";
  canvas.setAttribute("aria-label", "光稜推桿遊戲畫布");
  container.appendChild(canvas);

  const ctx = canvas.getContext("2d", { alpha: false });
  const feel = new FeelKit();
  const engine = new PrismPuttEngine(MODE_STANDARD);

  // Top HUD overlay (stays strictly above y = 166 safe zone)
  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <div class="bd-hud-left">
      <div class="bd-pill"><span class="bd-label">洞次</span><span class="bd-val" data-k="hole">1</span></div>
      <div class="bd-pill"><span class="bd-label">桿數</span><span class="bd-val" data-k="strokes">0/1</span></div>
    </div>
    <div class="bd-hud-right">
      <div class="bd-pill"><span class="bd-label">連勝</span><span class="bd-val" data-k="streak">0</span></div>
      <div class="bd-pill"><span class="bd-label">分數</span><span class="bd-val" data-k="score">0</span></div>
    </div>
  `;
  container.appendChild(hud);

  const hudHoleEl = hud.querySelector('[data-k="hole"]');
  const hudStrokesEl = hud.querySelector('[data-k="strokes"]');
  const hudStreakEl = hud.querySelector('[data-k="streak"]');
  const hudScoreEl = hud.querySelector('[data-k="score"]');

  // Track best score from storage
  const savedRec = loadState()?.records?.["prism-putt"] || null;
  let bestScore = savedRec?.bestScore || 0;

  let viewW = WORLD_W;
  let viewH = WORLD_H;
  let dpr = 1;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let canvasRect = null;

  let bgGrad = null;
  let bgGradH = 0;
  let bgGradComfort = -1;

  // HUD dirty checks (zero redundant DOM writes)
  let lastHudHole = -1;
  let lastHudStrokes = -1;
  let lastHudPar = -1;
  let lastHudStreak = -1;
  let lastHudScore = -1;

  // Pointer tracking (single active pointer, zero multi-touch hijack)
  let activePointerId = null;
  let lastAudioMs = 0;
  let lastFrameMs = 0;
  let rafId = 0;
  let destroyed = false;

  const _pt = { x: 0, y: 0 };

  function resize() {
    const rect = container.getBoundingClientRect();
    viewW = Math.max(1, rect.width || WORLD_W);
    viewH = Math.max(1, rect.height || WORLD_H);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    scale = Math.min(viewW / WORLD_W, viewH / WORLD_H);
    offsetX = (viewW - WORLD_W * scale) * 0.5;
    offsetY = (viewH - WORLD_H * scale) * 0.5;
    canvasRect = canvas.getBoundingClientRect();
    bgGrad = null;
  }

  function clientToWorld(clientX, clientY, out) {
    const rect = canvasRect || canvas.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      out.x = -999;
      out.y = -999;
      return out;
    }
    const lx = ((clientX - rect.left) / rect.width) * viewW;
    const ly = ((clientY - rect.top) / rect.height) * viewH;
    out.x = (lx - offsetX) / scale;
    out.y = (ly - offsetY) / scale;
    return out;
  }

  function hitRect(wx, wy, r) {
    return wx >= r.x && wx <= r.x + r.w && wy >= r.y && wy <= r.y + r.h;
  }

  function syncHud() {
    const holeNum = engine.holeIndex + 1;
    if (holeNum !== lastHudHole) {
      lastHudHole = holeNum;
      hudHoleEl.textContent = String(holeNum);
    }
    const par = engine.course.par;
    if (engine.strokes !== lastHudStrokes || par !== lastHudPar) {
      lastHudStrokes = engine.strokes;
      lastHudPar = par;
      hudStrokesEl.textContent = `${engine.strokes}/${par}`;
    }
    if (engine.parStreak !== lastHudStreak) {
      lastHudStreak = engine.parStreak;
      hudStreakEl.textContent = String(engine.parStreak);
    }
    if (engine.score !== lastHudScore) {
      lastHudScore = engine.score;
      hudScoreEl.textContent = String(engine.score);
    }
  }

  function persistProgress() {
    if (engine.score <= 0) return;
    if (engine.score > bestScore) bestScore = engine.score;
    const res = recordGameResult("prism-putt", {
        score: engine.score,
        combo: engine.bestStreak,
        rank: engine.score >= 3000 ? "S" : engine.score >= 1800 ? "A" : engine.score >= 900 ? "B" : "C",
        holesCleared: engine.holesCleared,
        holeInOnes: engine.holeInOnes,
      });
    if (typeof onScoreSaved === "function") {
      onScoreSaved(res);
    }
  }

  function handleEvents(nowMs) {
    const evt = engine.consumeEvents();
    if (!evt) return;
    const comfort = Boolean(getSettings?.().comfortMode);

    if (evt & EVT_MODE_CHANGE) {
      audio?.playUiClick?.(1.12);
    }
    if (evt & EVT_HOLE_RESET) {
      audio?.playUiClick?.(0.76);
      feel.addShake(0.2, comfort);
    }
    if (evt & EVT_CANCEL) {
      audio?.playUiClick?.(0.68);
    }
    if (evt & EVT_POWER_TICK) {
      if (nowMs - lastAudioMs >= AUDIO_THROTTLE_MS) {
        lastAudioMs = nowMs;
        audio?.playUiClick?.(0.88 + engine.lastPowerBucket * 0.14);
      }
    }
    if (evt & EVT_SHOOT) {
      audio?.playLead?.(0, 64, 0.08, 0.18, true);
      feel.addShake(0.18, comfort);
    }
    if (evt & EVT_BOUNCE) {
      if (nowMs - lastAudioMs >= AUDIO_THROTTLE_MS) {
        lastAudioMs = nowMs;
        const idx = (engine.bounceCount - 1) % PENTATONIC.length;
        const gain = Math.min(0.24, 0.09 + (engine.lastBounceSpeed / 760) * 0.15);
        audio?.playLead?.(0, PENTATONIC[idx], 0.09, gain, false);
      }
      if (engine.lastBounceSpeed > 240) {
        feel.addShake(Math.min(0.32, engine.lastBounceSpeed / 1800), comfort);
      }
    }
    if (evt & EVT_HOLE_IN_ONE) {
      const shift = Math.min(4, engine.parStreak);
      audio?.playChord?.(
        0,
        CHORD_HIO.map((m) => m + shift),
        0.55,
        0.26,
        true
      );
      feel.addShake(0.5, comfort);
      persistProgress();
    } else if (evt & EVT_SINK) {
      const shift = Math.min(4, engine.parStreak);
      audio?.playChord?.(
        0,
        CHORD_SINK.map((m) => m + shift),
        0.42,
        0.22,
        true
      );
      feel.addShake(0.32, comfort);
      persistProgress();
    }
  }

  function onPointerDown(e) {
    if (destroyed) return;
    if (e.button !== undefined && e.button !== 0) return;
    if (activePointerId !== null) return;
    canvasRect = canvas.getBoundingClientRect();
    clientToWorld(e.clientX, e.clientY, _pt);
    const wx = _pt.x;
    const wy = _pt.y;

    // Check bottom WCAG 2.2 AAA mode buttons
    for (let i = 0; i < MODE_BTNS.length; i++) {
      if (hitRect(wx, wy, MODE_BTNS[i])) {
        engine.setMode(MODE_BTNS[i].mode);
        handleEvents(performance.now());
        syncHud();
        return;
      }
    }

    // Check reset hole button
    if (hitRect(wx, wy, RESET_BTN)) {
      engine.resetHole();
      handleEvents(performance.now());
      syncHud();
      return;
    }

    // Virtual slingshot anchor anywhere inside playfield
    if (wx >= FIELD_LEFT - 12 && wx <= FIELD_RIGHT + 12 && wy >= FIELD_TOP - 12 && wy <= FIELD_BOTTOM + 12) {
      if (engine.beginAim(wx, wy)) {
        activePointerId = e.pointerId ?? 0;
        try {
          canvas.setPointerCapture?.(activePointerId);
        } catch {
          // ignore headless or detached capture errors
        }
      }
    }
  }

  function onPointerMove(e) {
    if (destroyed || activePointerId === null) return;
    if ((e.pointerId ?? 0) !== activePointerId) return;
    clientToWorld(e.clientX, e.clientY, _pt);
    engine.updateAim(_pt.x, _pt.y);
    handleEvents(performance.now());
  }

  function onPointerUp(e) {
    if (destroyed || activePointerId === null) return;
    if ((e.pointerId ?? 0) !== activePointerId) return;
    activePointerId = null;
    try {
      canvas.releasePointerCapture?.(e.pointerId ?? 0);
    } catch {
      // ignore
    }
    engine.releaseAim();
    handleEvents(performance.now());
    syncHud();
  }

  function cancelActivePointer() {
    if (activePointerId !== null) {
      activePointerId = null;
    }
    if (engine.aiming) {
      engine.cancelAim();
    }
  }

  function onKeyDown(e) {
    if (destroyed) return;
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "BUTTON" || t.isContentEditable || (typeof t.closest === "function" && t.closest("[data-ui-control]")))) {
      if (e.code !== "Escape") return;
    }
    if (e.code === "Escape") {
      if (engine.aiming) {
        engine.cancelAim();
        activePointerId = null;
        return;
      }
      if (typeof onExit === "function") onExit();
      return;
    }
    if (e.code === "KeyR") {
      if (e.repeat) return;
      e.preventDefault();
      engine.resetHole();
      handleEvents(performance.now());
      syncHud();
      return;
    }
    if (e.code === "Digit1") {
      if (e.repeat) return;
      engine.setMode(MODE_RELAXED);
      handleEvents(performance.now());
      syncHud();
      return;
    }
    if (e.code === "Digit2") {
      if (e.repeat) return;
      engine.setMode(MODE_STANDARD);
      handleEvents(performance.now());
      syncHud();
      return;
    }
    if (e.code === "Digit3") {
      if (e.repeat) return;
      engine.setMode(MODE_CHALLENGE);
      handleEvents(performance.now());
      syncHud();
      return;
    }
    if (e.code === "ArrowLeft" || e.code === "KeyA") {
      e.preventDefault();
      engine.adjustKeyboardAim(-0.06, 0);
      return;
    }
    if (e.code === "ArrowRight" || e.code === "KeyD") {
      e.preventDefault();
      engine.adjustKeyboardAim(0.06, 0);
      return;
    }
    if (e.code === "ArrowUp" || e.code === "KeyW") {
      e.preventDefault();
      engine.adjustKeyboardAim(0, 0.06);
      return;
    }
    if (e.code === "ArrowDown" || e.code === "KeyS") {
      e.preventDefault();
      engine.adjustKeyboardAim(0, -0.06);
      return;
    }
    if (e.code === "Space" || e.code === "Enter") {
      if (e.repeat) return;
      e.preventDefault();
      engine.shootKeyboard();
      handleEvents(performance.now());
      syncHud();
    }
  }

  function render() {
    const comfort = Boolean(getSettings?.().comfortMode);
    const theme = comfort ? COMFORT_THEME : VIVID_THEME;
    const cFlag = comfort ? 1 : 0;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (!bgGrad || bgGradH !== viewH || bgGradComfort !== cFlag) {
      bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
      bgGrad.addColorStop(0, theme.bgTop);
      bgGrad.addColorStop(1, theme.bgBottom);
      bgGradH = viewH;
      bgGradComfort = cFlag;
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.save();
    ctx.translate(offsetX + feel.shakeX * scale, offsetY + feel.shakeY * scale);
    ctx.scale(scale, scale);

    // 1. Arena fairway background & subtle grid
    ctx.fillStyle = theme.fieldBg;
    ctx.fillRect(FIELD_LEFT, FIELD_TOP, FIELD_W, FIELD_H);

    ctx.strokeStyle = theme.fieldGrid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = FIELD_LEFT + 32; x < FIELD_RIGHT; x += 32) {
      ctx.moveTo(x, FIELD_TOP);
      ctx.lineTo(x, FIELD_BOTTOM);
    }
    for (let y = FIELD_TOP + 32; y < FIELD_BOTTOM; y += 32) {
      ctx.moveTo(FIELD_LEFT, y);
      ctx.lineTo(FIELD_RIGHT, y);
    }
    ctx.stroke();

    // Outer neon rails
    ctx.strokeStyle = theme.fieldBorder;
    ctx.lineWidth = 3;
    ctx.strokeRect(FIELD_LEFT, FIELD_TOP, FIELD_W, FIELD_H);

    // 2. Static AABB walls (dual-coded diagonal hatch inside)
    const walls = engine.course.walls;
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      ctx.fillStyle = theme.wallFill;
      ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.strokeStyle = theme.wallStroke;
      ctx.lineWidth = 2;
      ctx.strokeRect(w.x + 1, w.y + 1, w.w - 2, w.h - 2);
    }

    // 3. Static 45-deg prism deflectors (dual-coded double-stroke bar + end nodes)
    const prisms = engine.course.prisms;
    ctx.lineCap = "round";
    for (let i = 0; i < prisms.length; i++) {
      const p = prisms[i];
      ctx.strokeStyle = theme.prismStroke;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(p.x1, p.y1);
      ctx.lineTo(p.x2, p.y2);
      ctx.stroke();

      ctx.strokeStyle = theme.prismCore;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x1, p.y1);
      ctx.lineTo(p.x2, p.y2);
      ctx.stroke();
    }

    // 4. Cup (dual-coded concentric bullseye ring + crisp flag icon)
    const cx = engine.course.cupX;
    const cy = engine.course.cupY;
    ctx.fillStyle = theme.cupInner;
    ctx.beginPath();
    ctx.arc(cx, cy, CUP_R, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = theme.cupOuter;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, CUP_R, 0, Math.PI * 2);
    ctx.stroke();

    // Inner bullseye ring
    ctx.strokeStyle = theme.cupOuter;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, CUP_R * 0.55, 0, Math.PI * 2);
    ctx.stroke();

    // Crisp minimal flag marker (stays clear of ball when sinking)
    if (engine.state !== STATE_SINKING) {
      ctx.strokeStyle = theme.cupFlag;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx, cy - 22);
      ctx.stroke();
      ctx.fillStyle = theme.cupFlag;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 22);
      ctx.lineTo(cx + 12, cy - 17);
      ctx.lineTo(cx, cy - 12);
      ctx.closePath();
      ctx.fill();
    }

    // 5. Ball trail
    for (let i = 0; i < TRAIL_LEN; i++) {
      const a = engine.trailAlpha[i];
      if (a <= 0.01) continue;
      ctx.globalAlpha = a * (comfort ? 0.35 : 0.55);
      ctx.fillStyle = engine.parStreak >= 2 ? theme.cupFlag : theme.ballRim;
      ctx.beginPath();
      ctx.arc(engine.trailX[i], engine.trailY[i], BALL_R * (0.3 + 0.55 * a), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 6. Optical sightline + virtual slingshot tension arc
    if (engine.state === STATE_AIM && (engine.aiming || engine.kbAimActive) && engine.aimPower > 0.001) {
      const pwr = engine.aimPower;
      const sightColor = pwr < 0.45 ? theme.sightLow : pwr < 0.8 ? theme.sightMid : theme.sightHigh;

      if (engine.sightCount >= 2) {
        ctx.save();
        ctx.strokeStyle = sightColor;
        ctx.lineWidth = 2.6;
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.moveTo(engine.sightX[0], engine.sightY[0]);
        for (let i = 1; i < engine.sightCount; i++) {
          ctx.lineTo(engine.sightX[i], engine.sightY[i]);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // Reflection point diamond markers
        for (let i = 1; i < engine.sightCount; i++) {
          const sx = engine.sightX[i];
          const sy = engine.sightY[i];
          ctx.fillStyle = sightColor;
          ctx.beginPath();
          ctx.arc(sx, sy, i === engine.sightCount - 1 ? 4 : 3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Power ring around ball (color + arc-length dual coding)
      ctx.strokeStyle = sightColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(
        engine.ballX,
        engine.ballY,
        BALL_R + 7,
        -Math.PI * 0.5,
        -Math.PI * 0.5 + Math.PI * 2 * pwr
      );
      ctx.stroke();

      // Subtle virtual anchor feedback at touch point (never occludes ball)
      if (engine.aiming) {
        ctx.strokeStyle = theme.textSub;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(engine.anchorX, engine.anchorY, 8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(engine.anchorX, engine.anchorY);
        ctx.lineTo(engine.dragX, engine.dragY);
        ctx.stroke();
      }
    }

    // 7. Ball (with smooth shrink on sink)
    const sinkScale = engine.state === STATE_SINKING ? Math.max(0.15, engine.sinkTimer / SINK_ANIM_DUR) : 1;
    const br = BALL_R * sinkScale;
    ctx.fillStyle = theme.ballFill;
    ctx.beginPath();
    ctx.arc(engine.ballX, engine.ballY, br, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = theme.ballRim;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Inner dot dual-coding so ball stays legible in all palettes
    ctx.fillStyle = theme.ballRim;
    ctx.beginPath();
    ctx.arc(engine.ballX, engine.ballY, br * 0.32, 0, Math.PI * 2);
    ctx.fill();

    // 8. Particles
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (!engine.pActive[i]) continue;
      const ratio = Math.max(0, engine.pLife[i] / engine.pMaxLife[i]);
      ctx.globalAlpha = ratio * (comfort ? 0.65 : 0.9);
      ctx.fillStyle = theme.particles[engine.pHue[i] % theme.particles.length];
      ctx.beginPath();
      ctx.arc(engine.pX[i], engine.pY[i], 2.2 + 2.4 * ratio, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 9. Floating clear banner (brief, non-blocking)
    if (engine.bannerTimer > 0 && engine.lastClearLabel) {
      const alpha = Math.min(1, engine.bannerTimer * 1.6);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = theme.textMain;
      ctx.font = "700 22px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(engine.lastClearLabel, WORLD_W * 0.5, FIELD_TOP + 34);
      ctx.globalAlpha = 1;
    }

    // 10. Bottom WCAG 2.2 AAA (>= 44px) mode & reset buttons
    ctx.font = "700 14px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i < MODE_BTNS.length; i++) {
      const b = MODE_BTNS[i];
      const active = engine.mode === b.mode;
      ctx.fillStyle = active ? theme.btnActiveBg : theme.btnBg;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = active ? theme.btnActiveBorder : theme.btnBorder;
      ctx.lineWidth = active ? 2.4 : 1.5;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = active ? theme.textMain : theme.textSub;
      ctx.fillText(b.label, b.x + b.w * 0.5, b.y + b.h * 0.5);
    }

    ctx.fillStyle = theme.btnBg;
    ctx.fillRect(RESET_BTN.x, RESET_BTN.y, RESET_BTN.w, RESET_BTN.h);
    ctx.strokeStyle = theme.btnBorder;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(RESET_BTN.x, RESET_BTN.y, RESET_BTN.w, RESET_BTN.h);
    ctx.fillStyle = theme.textMain;
    ctx.fillText("↺ 重推", RESET_BTN.x + RESET_BTN.w * 0.5, RESET_BTN.y + RESET_BTN.h * 0.5);

    ctx.restore();
  }

  function frame(nowMs) {
    if (destroyed) return;
    const dt = lastFrameMs > 0 ? (nowMs - lastFrameMs) / 1000 : 1 / 60;
    lastFrameMs = nowMs;
    const comfort = Boolean(getSettings?.().comfortMode);

    engine.step(dt);
    feel.step(Math.min(0.05, Math.max(0, dt)), comfort);
    handleEvents(nowMs);
    syncHud();
    render();

    rafId = requestAnimationFrame(frame);
  }

  resize();
  syncHud();
  render();

  window.addEventListener("resize", resize);
  window.addEventListener("blur", cancelActivePointer);
  window.addEventListener("keydown", onKeyDown);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", cancelActivePointer);
  canvas.addEventListener("lostpointercapture", cancelActivePointer);

  rafId = requestAnimationFrame(frame);

  return function destroy() {
    destroyed = true;
    if (rafId) cancelAnimationFrame(rafId);
    window.removeEventListener("resize", resize);
    window.removeEventListener("blur", cancelActivePointer);
    window.removeEventListener("keydown", onKeyDown);
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointercancel", cancelActivePointer);
    canvas.removeEventListener("lostpointercapture", cancelActivePointer);
    container.innerHTML = "";
  };
}
