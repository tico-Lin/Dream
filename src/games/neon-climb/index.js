/**
 * Dream 2.0 — NEON CLIMB Cartridge (120Hz Endless Vertical Wrap-Around Jumper)
 * Zero external dependencies, portrait-optimized 360x640 arena,
 * single-finger relative drag steering (zero finger occlusion) + desktop Arrow/A/D parity,
 * opposite-edge wrap-around ghost preview, 3 dual-coded platform types (Solid / Moving / Fragile) + Spring Pads,
 * world-space best-score dashed horizon line, C-major pentatonic ascent chimes, comfortMode low-glare palette,
 * and strict Test 58 real-time auto-pause (visibilitychange + window.blur, never auto-resume on focus, 180ms guard).
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  PLAYER_R,
  PLAT_H,
  PLAT_SOLID,
  PLAT_MOVING,
  PLAT_FRAGILE,
  STATE_PLAYING,
  STATE_PAUSED,
  STATE_OVER,
  EVT_BOUNCE,
  EVT_SPRING,
  EVT_SHATTER,
  EVT_GAME_OVER,
  EVT_NEW_RECORD,
  MAX_PLATS,
  MAX_PARTICLES,
  NeonClimbEngine,
} from "./engine.js";

const RESUME_GUARD_MS = 180;
const PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
const CHORD_SPRING = [64, 69, 72, 76];
const CHORD_RECORD = [60, 64, 67, 72];
const CHORD_OVER = [57, 60, 64];

const VIVID_THEME = {
  bgTop: "#050a16",
  bgBottom: "#0e1a36",
  gridLine: "rgba(56, 189, 248, 0.06)",
  playerFill: "#22d3ee",
  playerCore: "#e0f2fe",
  solidFill: "#22d3ee",
  solidEdge: "#a5f3fc",
  movingFill: "#f472b6",
  movingEdge: "#fbcfe8",
  fragileFill: "#fbbf24",
  fragileEdge: "#fef08a",
  springFill: "#34d399",
  bestLine: "rgba(253, 224, 71, 0.6)",
  particles: ["#22d3ee", "#f472b6", "#fde047"],
};

const COMFORT_THEME = {
  bgTop: "#131824",
  bgBottom: "#1b2232",
  gridLine: "rgba(148, 163, 184, 0.05)",
  playerFill: "#62aec7",
  playerCore: "#e2e8f0",
  solidFill: "#62aec7",
  solidEdge: "#cbd5e1",
  movingFill: "#c27d9e",
  movingEdge: "#e2e8f0",
  fragileFill: "#d6be6b",
  fragileEdge: "#f1f5f9",
  springFill: "#68b594",
  bestLine: "rgba(214, 190, 107, 0.45)",
  particles: ["#62aec7", "#c27d9e", "#d6be6b"],
};

function drawPlatform(ctx, x, y, w, h, type, hasSpring, theme) {
  ctx.save();
  if (type === PLAT_SOLID) {
    ctx.fillStyle = theme.solidFill;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 5);
    ctx.fill();
    // Dual-code: crisp solid inner highlight bar
    ctx.fillStyle = theme.solidEdge;
    ctx.fillRect(x + 8, y + 3, w - 16, 2);
  } else if (type === PLAT_MOVING) {
    ctx.fillStyle = theme.movingFill;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 5);
    ctx.fill();
    // Dual-code: ◄ ► directional chevrons
    ctx.fillStyle = theme.movingEdge;
    const cy = y + h * 0.5;
    ctx.beginPath();
    ctx.moveTo(x + 7, cy);
    ctx.lineTo(x + 13, cy - 3);
    ctx.lineTo(x + 13, cy + 3);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + w - 7, cy);
    ctx.lineTo(x + w - 13, cy - 3);
    ctx.lineTo(x + w - 13, cy + 3);
    ctx.closePath();
    ctx.fill();
  } else {
    // Fragile platform: dashed amber bar + crack notch
    ctx.strokeStyle = theme.fragileFill;
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 4]);
    ctx.beginPath();
    ctx.roundRect(x + 1, y + 1, w - 2, h - 2, 4);
    ctx.stroke();
    ctx.setLineDash([]);
    // Center crack X glyph
    const cx = x + w * 0.5;
    const cy = y + h * 0.5;
    ctx.strokeStyle = theme.fragileEdge;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - 4, cy - 3);
    ctx.lineTo(cx + 4, cy + 3);
    ctx.moveTo(cx + 4, cy - 3);
    ctx.lineTo(cx - 4, cy + 3);
    ctx.stroke();
  }

  // Optional spring pad (dual-coded ▲▲ chevron on top)
  if (hasSpring) {
    const sx = x + w * 0.5;
    const sy = y - 7;
    ctx.fillStyle = theme.springFill;
    ctx.beginPath();
    ctx.roundRect(sx - 12, sy, 24, 7, 3);
    ctx.fill();
    ctx.strokeStyle = "#06101f";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(sx - 5, sy + 5);
    ctx.lineTo(sx, sy + 1.5);
    ctx.lineTo(sx + 5, sy + 5);
    ctx.stroke();
  }
  ctx.restore();
}

function drawJumper(ctx, x, y, squash, facing, theme, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  const sx = 1 + squash * 0.35;
  const sy = 1 - squash * 0.35;
  ctx.scale(sx, sy);

  // Glowing capsule orb
  ctx.fillStyle = theme.playerFill;
  ctx.beginPath();
  ctx.arc(0, 0, PLAYER_R, 0, Math.PI * 2);
  ctx.fill();

  // Inner bright core + directional visor dot
  ctx.fillStyle = theme.playerCore;
  ctx.beginPath();
  ctx.arc(facing * 3.5, -2.5, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function mountNeonClimb(container, { audio, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.className = "bd-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "bd-canvas";
  canvas.style.touchAction = "none";
  canvas.setAttribute("aria-label", "星梯躍升 NEON CLIMB 遊戲舞台");
  container.appendChild(canvas);

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <div class="bd-hud-left">
      <button type="button" class="bd-btn-icon" data-action="exit" data-ui-control="1" aria-label="返回大廳">←</button>
      <div class="bd-stat">
        <span class="bd-label">高度</span>
        <strong class="bd-val" data-field="score">0</strong>
      </div>
    </div>
    <div class="bd-hud-right">
      <div class="bd-stat">
        <span class="bd-label">最高</span>
        <strong class="bd-val" data-field="best">0</strong>
      </div>
      <button type="button" class="bd-btn-icon" data-action="pause" data-ui-control="1" aria-label="暫停遊戲">⏸</button>
    </div>
  `;
  container.appendChild(hud);

  const overlay = document.createElement("div");
  overlay.className = "bd-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.style.display = "none";
  container.appendChild(overlay);

  const scoreEl = hud.querySelector('[data-field="score"]');
  const bestEl = hud.querySelector('[data-field="best"]');

  const ctx = canvas.getContext("2d", { alpha: false });
  const feel = new FeelKit();
  const engine = new NeonClimbEngine();

  const savedRec = loadState()?.records?.["neon-climb"] || null;
  let bestScore = savedRec?.bestScore || 0;
  engine.setBestScoreRef(bestScore);
  bestEl.textContent = String(bestScore);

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

  let lastHudScore = -1;
  let lastHudBest = -1;
  let resultSaved = false;
  let pausedAtMs = 0;
  let lastFrameMs = 0;
  let rafId = 0;
  let destroyed = false;

  // Input state (cleared cleanly on blur / pause / pointercancel / lostpointercapture)
  let heldLeft = false;
  let heldRight = false;
  let activePointerId = null;
  let lastPointerClientX = 0;

  function clearInputs() {
    heldLeft = false;
    heldRight = false;
    activePointerId = null;
  }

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

  function syncHud() {
    if (engine.score !== lastHudScore) {
      lastHudScore = engine.score;
      scoreEl.textContent = String(engine.score);
    }
    const displayBest = Math.max(bestScore, engine.score);
    if (displayBest !== lastHudBest) {
      lastHudBest = displayBest;
      bestEl.textContent = String(displayBest);
    }
  }

  function saveFinalScore() {
    if (resultSaved || engine.score <= 0) return;
    resultSaved = true;
    const prevBest = bestScore;
    if (engine.score > bestScore) bestScore = engine.score;
    const updated = recordGameResult("neon-climb", {
        score: engine.score,
        combo: engine.bestCombo,
        rank: engine.getRank(),
      });
    if (typeof onScoreSaved === "function") {
      onScoreSaved("neon-climb", updated, engine.score > prevBest);
    }
  }

  function showPauseModal() {
    overlay.innerHTML = `
      <div class="bd-modal">
        <h2 class="bd-modal-title">已暫停</h2>
        <p class="bd-modal-sub">高度 ${engine.score} · 最高 ${Math.max(bestScore, engine.score)}</p>
        <div class="bd-modal-actions">
          <button type="button" class="bd-btn-primary" data-action="resume" data-ui-control="1">繼續攀升</button>
          <button type="button" class="bd-btn-secondary" data-action="restart" data-ui-control="1">重新開始</button>
          <button type="button" class="bd-btn-secondary" data-action="exit" data-ui-control="1">返回大廳</button>
        </div>
      </div>
    `;
    overlay.style.display = "flex";
  }

  function showGameOverModal() {
    const rank = engine.getRank();
    overlay.innerHTML = `
      <div class="bd-modal">
        <h2 class="bd-modal-title">墜落結算 · 評價 ${rank}</h2>
        <p class="bd-modal-sub">高度 ${engine.score} · 最高 ${Math.max(bestScore, engine.score)} · 彈跳 ${engine.bounces} 次</p>
        <div class="bd-modal-actions">
          <button type="button" class="bd-btn-primary" data-action="restart" data-ui-control="1">再來一局</button>
          <button type="button" class="bd-btn-secondary" data-action="exit" data-ui-control="1">返回大廳</button>
        </div>
      </div>
    `;
    overlay.style.display = "flex";
  }

  function hideOverlay() {
    overlay.style.display = "none";
    overlay.innerHTML = "";
  }

  function pauseGame() {
    clearInputs();
    if (engine.setPaused(true)) {
      pausedAtMs = performance.now();
      showPauseModal();
    }
  }

  function resumeGame() {
    if (performance.now() - pausedAtMs < RESUME_GUARD_MS) return;
    if (engine.setPaused(false)) {
      hideOverlay();
      lastFrameMs = 0;
    }
  }

  function restartGame() {
    resultSaved = false;
    clearInputs();
    hideOverlay();
    engine.setBestScoreRef(bestScore);
    engine.reset((Date.now() & 0xfffffff) ^ ((Math.random() * 0xffff) | 0));
    feel.reset();
    lastFrameMs = 0;
    syncHud();
  }

  function handleEvents() {
    const evt = engine.consumeEvents();
    if (!evt) return;
    const comfort = Boolean(getSettings?.().comfortMode);

    if (evt & EVT_SPRING) {
      audio?.playChord?.(0, CHORD_SPRING, 0.28, 0.22, false);
      feel.addShake(0.32, comfort);
    } else if (evt & EVT_BOUNCE) {
      const idx = engine.bounces % PENTATONIC.length;
      audio?.playLead?.(0, PENTATONIC[idx], 0.08, 0.15, false);
      feel.addShake(0.1, comfort);
    }
    if (evt & EVT_SHATTER) {
      audio?.playUiClick?.(0.68);
    }
    if (evt & EVT_NEW_RECORD) {
      audio?.playChord?.(0, CHORD_RECORD, 0.36, 0.2, false);
    }
    if (evt & EVT_GAME_OVER) {
      audio?.playChord?.(0, CHORD_OVER, 0.45, 0.22, true);
      feel.addShake(0.45, comfort);
      clearInputs();
      saveFinalScore();
      showGameOverModal();
    }
  }

  // UI button delegation (Test 60: blur button on pointer click so Space doesn't re-trigger)
  function onUiClick(e) {
    const btn = e.target?.closest?.("[data-action]");
    if (!btn) return;
    if (e.detail > 0 && typeof btn.blur === "function") btn.blur();
    const act = btn.getAttribute("data-action");
    audio?.playUiClick?.(1.0);
    if (act === "pause") {
      if (engine.state === STATE_PLAYING) pauseGame();
      else if (engine.state === STATE_PAUSED) resumeGame();
    } else if (act === "resume") {
      resumeGame();
    } else if (act === "restart") {
      restartGame();
    } else if (act === "exit") {
      if (typeof onExit === "function") onExit();
    }
  }

  function onPointerDown(e) {
    if (destroyed || engine.state !== STATE_PLAYING) return;
    if (e.button !== undefined && e.button !== 0) return;
    canvasRect = canvas.getBoundingClientRect();
    activePointerId = e.pointerId;
    lastPointerClientX = e.clientX;
    if (typeof canvas.setPointerCapture === "function") {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (_) {}
    }
  }

  function onPointerMove(e) {
    if (destroyed || engine.state !== STATE_PLAYING) return;
    if (activePointerId === null || e.pointerId !== activePointerId) return;
    const dxPx = e.clientX - lastPointerClientX;
    lastPointerClientX = e.clientX;
    const worldDx = (dxPx / Math.max(0.25, scale)) * 1.18;
    engine.nudgeX(worldDx);
  }

  function onPointerEnd(e) {
    if (e.pointerId === activePointerId) {
      activePointerId = null;
    }
  }

  function onKeyDown(e) {
    if (destroyed) return;
    const k = e.key;
    if (k === "Escape" || k === "p" || k === "P") {
      e.preventDefault();
      if (engine.state === STATE_PLAYING) pauseGame();
      else if (engine.state === STATE_PAUSED) resumeGame();
      return;
    }
    if (k === "r" || k === "R") {
      restartGame();
      return;
    }
    if (engine.state === STATE_OVER && (k === " " || k === "Enter")) {
      e.preventDefault();
      restartGame();
      return;
    }
    if (k === "ArrowLeft" || k === "a" || k === "A") {
      heldLeft = true;
    } else if (k === "ArrowRight" || k === "d" || k === "D") {
      heldRight = true;
    }
  }

  function onKeyUp(e) {
    const k = e.key;
    if (k === "ArrowLeft" || k === "a" || k === "A") {
      heldLeft = false;
    } else if (k === "ArrowRight" || k === "d" || k === "D") {
      heldRight = false;
    }
  }

  // Test 58 strict real-time auto-pause (NEVER auto-resume on focus!)
  function onVisibilityChange() {
    if (document.hidden && engine.state === STATE_PLAYING) {
      pauseGame();
    }
  }

  function onWindowBlur() {
    clearInputs();
    if (engine.state === STATE_PLAYING) {
      pauseGame();
    }
  }

  function render() {
    const comfort = Boolean(getSettings?.().comfortMode);
    const theme = comfort ? COMFORT_THEME : VIVID_THEME;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!bgGrad || bgGradH !== viewH || bgGradComfort !== (comfort ? 1 : 0)) {
      bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
      bgGrad.addColorStop(0, theme.bgTop);
      bgGrad.addColorStop(1, theme.bgBottom);
      bgGradH = viewH;
      bgGradComfort = comfort ? 1 : 0;
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.save();
    ctx.translate(offsetX + feel.shakeX * scale, offsetY + feel.shakeY * scale);
    ctx.scale(scale, scale);

    // Subtle parallax altitude grid lines
    const gridSpacing = 80;
    const gridOffset = ((-engine.camY) % gridSpacing + gridSpacing) % gridSpacing;
    ctx.strokeStyle = theme.gridLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gy = gridOffset; gy < WORLD_H; gy += gridSpacing) {
      ctx.moveTo(0, gy);
      ctx.lineTo(WORLD_W, gy);
    }
    ctx.stroke();

    // World-space best-score horizon line (zero-text motivation)
    if (bestScore > 0) {
      const bestWorldY = 520 - bestScore * 2;
      const bestScreenY = bestWorldY - engine.camY;
      if (bestScreenY > 150 && bestScreenY < WORLD_H - 20) {
        ctx.save();
        ctx.strokeStyle = theme.bestLine;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(12, bestScreenY);
        ctx.lineTo(WORLD_W - 12, bestScreenY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = theme.bestLine;
        ctx.font = "700 10px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "right";
        ctx.textBaseline = "bottom";
        ctx.fillText(`BEST ${bestScore}`, WORLD_W - 14, bestScreenY - 3);
        ctx.restore();
      }
    }

    // Platforms
    for (let i = 0; i < MAX_PLATS; i++) {
      if (!engine.platActive[i]) continue;
      const sy = engine.platY[i] - engine.camY + engine.platBounceT[i] * 4;
      if (sy < -24 || sy > WORLD_H + 24) continue;
      drawPlatform(
        ctx,
        engine.platX[i],
        sy,
        engine.platW[i],
        PLAT_H,
        engine.platType[i],
        engine.platSpring[i],
        theme
      );
    }

    // Particles
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (!engine.partActive[i]) continue;
      const alpha = Math.max(0, engine.partLife[i] / engine.partMaxLife[i]);
      ctx.globalAlpha = comfort ? alpha * 0.45 : alpha;
      ctx.fillStyle = theme.particles[engine.partColorIdx[i]];
      ctx.beginPath();
      ctx.arc(engine.partX[i], engine.partY[i] - engine.camY, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Player jumper + opposite-edge wrap-around ghost preview
    const playerSy = engine.py - engine.camY;
    drawJumper(ctx, engine.px, playerSy, engine.squash, engine.facing, theme, 1);
    if (engine.px < 44) {
      drawJumper(ctx, engine.px + WORLD_W, playerSy, engine.squash, engine.facing, theme, 0.35);
    } else if (engine.px > WORLD_W - 44) {
      drawJumper(ctx, engine.px - WORLD_W, playerSy, engine.squash, engine.facing, theme, 0.35);
    }

    ctx.restore();
  }

  function frame(nowMs) {
    if (destroyed) return;
    if (!lastFrameMs) lastFrameMs = nowMs;
    const dt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    const comfort = Boolean(getSettings?.().comfortMode);
    feel.step(dt, comfort);
    if (engine.state === STATE_PLAYING) {
      const steer = (heldRight ? 1 : 0) - (heldLeft ? 1 : 0);
      engine.step(dt, steer);
      handleEvents();
      syncHud();
    }
    render();

    rafId = window.requestAnimationFrame(frame);
  }

  resize();
  syncHud();
  hud.addEventListener("click", onUiClick);
  overlay.addEventListener("click", onUiClick);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerEnd);
  canvas.addEventListener("pointercancel", onPointerEnd);
  canvas.addEventListener("lostpointercapture", onPointerEnd);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("resize", resize);
  window.addEventListener("blur", onWindowBlur);
  document.addEventListener("visibilitychange", onVisibilityChange);
  rafId = window.requestAnimationFrame(frame);

  return function destroy() {
    destroyed = true;
    if (rafId) window.cancelAnimationFrame(rafId);
    hud.removeEventListener("click", onUiClick);
    overlay.removeEventListener("click", onUiClick);
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", onPointerEnd);
    canvas.removeEventListener("pointercancel", onPointerEnd);
    canvas.removeEventListener("lostpointercapture", onPointerEnd);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("resize", resize);
    window.removeEventListener("blur", onWindowBlur);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    saveFinalScore();
    container.innerHTML = "";
  };
}
