/**
 * Dream 2.0 — PRISM BUBBLE Cartridge (Hex-Grid Neon Bubble Shooter)
 * Zero external dependencies, portrait-optimized 360x640 arena (BOARD_TOP = 172 >= 166 safe zone),
 * 44px WCAG 2.2 AAA hex bubbles, bottom drag-aim + 1-bounce laser sightline (zero thumb occlusion),
 * 5 dual-coded geometric glyphs + high-contrast colors, comfortMode low-glare palette,
 * falling avalanche drop physics + A-minor pentatonic harmonics,
 * and strict Test 58 real-time auto-pause (visibilitychange + window.blur, never auto-resume on focus, 180ms guard).
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  PLAY_LEFT,
  PLAY_RIGHT,
  BOARD_TOP,
  BUBBLE_R,
  GRID_COLS,
  GRID_ROWS,
  DANGER_Y,
  SHOOTER_X,
  SHOOTER_Y,
  SWAP_BTN,
  STATUS_PLAY,
  STATUS_PAUSED,
  STATUS_OVER,
  EVT_FIRE,
  EVT_SNAP,
  EVT_POP,
  EVT_DROP,
  EVT_CEILING_PUSH,
  EVT_WAVE_CLEAR,
  EVT_GAME_OVER,
  PrismBubbleEngine,
} from "./engine.js";

const PENTATONIC = [69, 72, 74, 76, 79, 81, 84, 86, 88];
const CHORD_CLEAR = [69, 72, 76, 81];
const CHORD_OVER = [57, 60, 63];
const AUDIO_THROTTLE_MS = 40;
const RESUME_GUARD_MS = 180;
const DANGER_DASH = Object.freeze([6, 6]);
const RAY_DASH = Object.freeze([5, 6]);

const VIVID_COLORS = [
  "",
  "#22d3ee", // 1: Cyan (Circle)
  "#fbbf24", // 2: Amber (Square)
  "#f472b6", // 3: Pink (Triangle)
  "#34d399", // 4: Emerald (Diamond)
  "#a78bfa", // 5: Violet (Cross)
];

const COMFORT_COLORS = [
  "",
  "#62aec7",
  "#c9ad63",
  "#b8799b",
  "#64ad90",
  "#9284bf",
];

const VIVID_THEME = {
  bgTop: "#070b18",
  bgBottom: "#101b33",
  wallBorder: "rgba(56, 189, 248, 0.32)",
  dangerLine: "rgba(244, 63, 94, 0.55)",
  rayColor: "rgba(226, 232, 240, 0.65)",
  shooterRing: "#38bdf8",
  btnBg: "rgba(30, 41, 59, 0.88)",
  btnBorder: "rgba(56, 189, 248, 0.42)",
  textMain: "#f8fafc",
  textSub: "rgba(203, 213, 225, 0.82)",
};

const COMFORT_THEME = {
  bgTop: "#131722",
  bgBottom: "#1b2231",
  wallBorder: "rgba(148, 163, 184, 0.28)",
  dangerLine: "rgba(196, 120, 132, 0.5)",
  rayColor: "rgba(203, 213, 225, 0.5)",
  shooterRing: "#62aec7",
  btnBg: "rgba(30, 41, 59, 0.82)",
  btnBorder: "rgba(148, 163, 184, 0.35)",
  textMain: "#e2e8f0",
  textSub: "rgba(203, 213, 225, 0.72)",
};

function drawBubble(ctx, cx, cy, r, kind, palette, comfort) {
  const color = palette[kind] || palette[1];
  ctx.fillStyle = comfort ? "#1f293d" : "#0f172a";
  ctx.beginPath();
  ctx.arc(cx, cy, r - 1.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Dual-coded inner geometric glyph (5 distinct shapes for colorblind clarity)
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.2;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const g = r * 0.42;

  if (kind === 1) {
    ctx.beginPath();
    ctx.arc(cx, cy, g * 0.82, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 2) {
    ctx.strokeRect(cx - g * 0.78, cy - g * 0.78, g * 1.56, g * 1.56);
  } else if (kind === 3) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - g * 0.9);
    ctx.lineTo(cx + g * 0.88, cy + g * 0.72);
    ctx.lineTo(cx - g * 0.88, cy + g * 0.72);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 4) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - g * 0.95);
    ctx.lineTo(cx + g * 0.9, cy);
    ctx.lineTo(cx, cy + g * 0.95);
    ctx.lineTo(cx - g * 0.9, cy);
    ctx.closePath();
    ctx.stroke();
  } else {
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - g * 0.85, cy);
    ctx.lineTo(cx + g * 0.85, cy);
    ctx.moveTo(cx, cy - g * 0.85);
    ctx.lineTo(cx, cy + g * 0.85);
    ctx.stroke();
  }
}

export function mountPrismBubble(container, { audio, getSettings, onExit, onScoreSaved, dailySeed = null }) {
  container.innerHTML = "";
  container.className = "bd-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "bd-canvas";
  canvas.style.touchAction = "none";
  canvas.setAttribute("aria-label", "光稜泡泡龍 PRISM BUBBLE 遊戲舞台");
  container.appendChild(canvas);

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <div class="bd-hud-left">
      <button type="button" class="bd-btn-icon" data-action="exit" data-ui-control="1" aria-label="返回大廳">←</button>
      <div class="bd-stat">
        <span class="bd-label">波次</span>
        <strong class="bd-val" data-field="wave">1</strong>
      </div>
    </div>
    <div class="bd-hud-center">
      <div class="bd-stat">
        <span class="bd-label">分數</span>
        <strong class="bd-val" data-field="score">0</strong>
      </div>
      <div class="bd-stat">
        <span class="bd-label">連消</span>
        <strong class="bd-val" data-field="combo">0</strong>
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

  const waveEl = hud.querySelector('[data-field="wave"]');
  const scoreEl = hud.querySelector('[data-field="score"]');
  const comboEl = hud.querySelector('[data-field="combo"]');
  const bestEl = hud.querySelector('[data-field="best"]');

  const ctx = canvas.getContext("2d");
  const feel = new FeelKit();

  const saved = loadState().records?.["prism-bubble"];
  let bestScore = Math.max(0, Number(saved?.bestScore || 0));

  const hasDailySeed = Number.isFinite(dailySeed);
  const activeDailySeed = hasDailySeed ? ((((dailySeed >>> 0) ^ 0x517cc1b7) >>> 0) || 1) : 0;

  function resolveRunSeed() {
    if (hasDailySeed) return activeDailySeed;
    return (((Date.now() & 0xfffffff) ^ ((Math.random() * 0xffff) | 0)) >>> 0) || 1;
  }

  const engine = new PrismBubbleEngine(resolveRunSeed());

  // Zero-GC falling avalanche bubbles & pop sparks
  const MAX_FALL = 40;
  const fX = new Float32Array(MAX_FALL);
  const fY = new Float32Array(MAX_FALL);
  const fVx = new Float32Array(MAX_FALL);
  const fVy = new Float32Array(MAX_FALL);
  const fColor = new Uint8Array(MAX_FALL);
  const fLife = new Float32Array(MAX_FALL);
  let fCursor = 0;

  const MAX_SPARKS = 32;
  const spX = new Float32Array(MAX_SPARKS);
  const spY = new Float32Array(MAX_SPARKS);
  const spVx = new Float32Array(MAX_SPARKS);
  const spVy = new Float32Array(MAX_SPARKS);
  const spColor = new Uint8Array(MAX_SPARKS);
  const spLife = new Float32Array(MAX_SPARKS);
  let spCursor = 0;

  let dpr = 1;
  let viewW = WORLD_W;
  let viewH = WORLD_H;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let canvasRect = null;
  let bgGrad = null;
  let bgGradComfort = null;

  let activePointerId = -1;
  let isAiming = false;
  let keyLeft = false;
  let keyRight = false;
  let lastAudioMs = 0;
  let pausedAtMs = 0;
  let resultSaved = false;

  let lastWaveText = "";
  let lastScoreText = "";
  let lastComboText = "";
  let lastBestText = "";
  let lastDropsLeft = -1;
  let lastDropsText = "";

  let rafId = 0;
  let lastTs = 0;
  let destroyed = false;

  function spawnSparks(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const idx = spCursor;
      spCursor = (spCursor + 1) % MAX_SPARKS;
      const ang = (Math.PI * 2 * i) / count + (idx & 3) * 0.25;
      const spd = 75 + ((idx * 31) % 120);
      spX[idx] = x;
      spY[idx] = y;
      spVx[idx] = Math.cos(ang) * spd;
      spVy[idx] = Math.sin(ang) * spd;
      spColor[idx] = color;
      spLife[idx] = 0.28;
    }
  }

  function spawnFall(x, y, color) {
    const idx = fCursor;
    fCursor = (fCursor + 1) % MAX_FALL;
    fX[idx] = x;
    fY[idx] = y;
    fVx[idx] = ((idx % 5) - 2) * 32;
    fVy[idx] = -70 - (idx % 3) * 28;
    fColor[idx] = color;
    fLife[idx] = 0.72;
  }

  function syncHud() {
    const wTxt = `${engine.wave}`;
    const sTxt = `${engine.score}`;
    const cTxt = `${engine.combo}`;
    const bTxt = `${Math.max(bestScore, engine.score)}`;

    if (wTxt !== lastWaveText) {
      waveEl.textContent = wTxt;
      lastWaveText = wTxt;
    }
    if (sTxt !== lastScoreText) {
      scoreEl.textContent = sTxt;
      lastScoreText = sTxt;
    }
    if (cTxt !== lastComboText) {
      comboEl.textContent = cTxt;
      lastComboText = cTxt;
    }
    if (bTxt !== lastBestText) {
      bestEl.textContent = bTxt;
      lastBestText = bTxt;
    }
  }

  function persistScore() {
    if (resultSaved || engine.score <= 0) return;
    resultSaved = true;
    const prevBest = bestScore;
    if (engine.score > bestScore) bestScore = engine.score;
    const updated = recordGameResult("prism-bubble", {
      score: engine.score,
      combo: engine.bestCombo,
      rank: engine.getRank(),
      accuracy: engine.getAccuracy(),
    });
    if (typeof onScoreSaved === "function") {
      onScoreSaved(updated, engine.score > prevBest);
    }
  }

  function showPauseModal() {
    const dailySuffix = hasDailySeed ? " · 每日同盤" : "";
    overlay.setAttribute("aria-labelledby", "pbModalTitle");
    overlay.innerHTML = `
      <div class="bd-modal">
        <h2 class="bd-modal-title" id="pbModalTitle">已暫停</h2>
        <p class="bd-modal-sub">第 ${engine.wave} 波 · 分數 ${engine.score}${dailySuffix}</p>
        <div class="bd-modal-actions">
          <button type="button" class="bd-btn-primary" data-action="resume" data-ui-control="1">繼續遊戲</button>
          <button type="button" class="bd-btn-secondary" data-action="restart" data-ui-control="1">重新開始</button>
          <button type="button" class="bd-btn-secondary" data-action="exit" data-ui-control="1">返回大廳</button>
        </div>
      </div>
    `;
    overlay.style.display = "flex";
    overlay.querySelector(".bd-btn-primary")?.focus?.({ preventScroll: true });
  }

  function showGameOverModal() {
    const rank = engine.getRank();
    const dailySuffix = hasDailySeed ? " · 每日同盤" : "";
    overlay.setAttribute("aria-labelledby", "pbModalTitle");
    overlay.innerHTML = `
      <div class="bd-modal">
        <h2 class="bd-modal-title" id="pbModalTitle">防線突破 · 評價 ${rank}</h2>
        <p class="bd-modal-sub">第 ${engine.wave} 波 · 分數 ${engine.score} · 最高連消 ${engine.bestCombo}${dailySuffix}</p>
        <div class="bd-modal-actions">
          <button type="button" class="bd-btn-primary" data-action="restart" data-ui-control="1">再來一局</button>
          <button type="button" class="bd-btn-secondary" data-action="exit" data-ui-control="1">返回大廳</button>
        </div>
      </div>
    `;
    overlay.style.display = "flex";
    overlay.querySelector(".bd-btn-primary")?.focus?.({ preventScroll: true });
  }

  function hideOverlay() {
    overlay.style.display = "none";
    overlay.removeAttribute("aria-labelledby");
    overlay.innerHTML = "";
  }

  function pauseGame() {
    if (engine.setPaused(true)) {
      pausedAtMs = performance.now();
      releasePointer();
      keyLeft = false;
      keyRight = false;
      showPauseModal();
    }
  }

  function resumeGame() {
    if (performance.now() - pausedAtMs < RESUME_GUARD_MS) return;
    if (engine.setPaused(false)) {
      hideOverlay();
      lastTs = 0;
    }
  }

  function restartGame() {
    persistScore();
    resultSaved = false;
    keyLeft = false;
    keyRight = false;
    releasePointer();
    hideOverlay();
    engine.reset(resolveRunSeed());
    feel.reset();
    fLife.fill(0);
    spLife.fill(0);
    lastTs = 0;
    syncHud();
  }

  function processEvents(nowMs) {
    const settings = getSettings?.() || {};
    const comfort = Boolean(settings.comfortMode);
    const audioNow = audio?.currentTime ?? audio?.ctx?.currentTime ?? 0;
    const gainScale = comfort ? 0.78 : 1;

    for (let i = 0; i < engine.eventCount; i++) {
      const evt = engine.events[i];
      if (evt === EVT_FIRE) {
        if (nowMs - lastAudioMs >= AUDIO_THROTTLE_MS) {
          lastAudioMs = nowMs;
          audio?.playUiClick?.(720);
        }
      } else if (evt === EVT_SNAP) {
        if (nowMs - lastAudioMs >= AUDIO_THROTTLE_MS) {
          lastAudioMs = nowMs;
          audio?.playUiClick?.(420);
        }
      } else if (evt === EVT_POP) {
        for (let k = 0; k < engine.poppedCount; k++) {
          spawnSparks(engine.poppedX[k], engine.poppedY[k], engine.poppedColor[k], 4);
        }
        feel.addShake(0.28, comfort);
        const idx = Math.min(engine.combo - 1, PENTATONIC.length - 1);
        audio?.playLead?.(audioNow, PENTATONIC[Math.max(0, idx)], 0.14, 0.18 * gainScale);
      } else if (evt === EVT_DROP) {
        for (let k = 0; k < engine.droppedCount; k++) {
          spawnFall(engine.droppedX[k], engine.droppedY[k], engine.droppedColor[k]);
        }
        feel.addShake(0.42, comfort);
        audio?.playChord?.(audioNow, CHORD_CLEAR, 0.24, 0.16 * gainScale);
      } else if (evt === EVT_CEILING_PUSH) {
        feel.addShake(0.22, comfort);
        audio?.playLead?.(audioNow, 57, 0.1, 0.12 * gainScale);
      } else if (evt === EVT_WAVE_CLEAR) {
        feel.addShake(0.55, comfort);
        audio?.playChord?.(audioNow, CHORD_CLEAR, 0.36, 0.2 * gainScale, true);
      } else if (evt === EVT_GAME_OVER) {
        feel.addShake(0.55, comfort);
        audio?.playChord?.(audioNow, CHORD_OVER, 0.3, 0.18 * gainScale, true);
        persistScore();
        showGameOverModal();
      }
    }
  }

  function releasePointer() {
    if (activePointerId !== -1) {
      try {
        if (canvas.hasPointerCapture?.(activePointerId)) {
          canvas.releasePointerCapture(activePointerId);
        }
      } catch {
        // Ignore capture release errors
      }
      activePointerId = -1;
    }
    isAiming = false;
  }

  function clientToWorld(clientX, clientY) {
    const rect = canvasRect || (canvasRect = canvas.getBoundingClientRect());
    return {
      x: (clientX - rect.left - offsetX) / scale,
      y: (clientY - rect.top - offsetY) / scale,
    };
  }

  function hitSwap(wx, wy) {
    return (
      wx >= SWAP_BTN.x &&
      wx <= SWAP_BTN.x + SWAP_BTN.w &&
      wy >= SWAP_BTN.y &&
      wy <= SWAP_BTN.y + SWAP_BTN.h
    );
  }

  function resize() {
    const rect = container.getBoundingClientRect();
    viewW = Math.max(320, rect.width || WORLD_W);
    viewH = Math.max(480, rect.height || WORLD_H);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);

    scale = Math.min(viewW / WORLD_W, viewH / WORLD_H);
    offsetX = (viewW - WORLD_W * scale) * 0.5;
    offsetY = (viewH - WORLD_H * scale) * 0.5;

    bgGrad = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    bgGrad.addColorStop(0, VIVID_THEME.bgTop);
    bgGrad.addColorStop(1, VIVID_THEME.bgBottom);

    bgGradComfort = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    bgGradComfort.addColorStop(0, COMFORT_THEME.bgTop);
    bgGradComfort.addColorStop(1, COMFORT_THEME.bgBottom);
    canvasRect = canvas.getBoundingClientRect();
  }

  function handlePointerDown(e) {
    if (destroyed || engine.status !== STATUS_PLAY) return;
    if (e.target && e.target.closest?.('[data-ui-control="1"]')) return;
    if (activePointerId !== -1) return;

    audio?.unlock?.();
    canvasRect = canvas.getBoundingClientRect();
    const pt = clientToWorld(e.clientX, e.clientY);
    if (hitSwap(pt.x, pt.y)) {
      if (engine.swapBubble()) audio?.playUiClick?.(560);
      return;
    }

    activePointerId = e.pointerId;
    isAiming = true;
    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
    engine.aimAtPoint(pt.x, pt.y);
  }

  function handlePointerMove(e) {
    if (destroyed || e.pointerId !== activePointerId || !isAiming) return;
    const pt = clientToWorld(e.clientX, e.clientY);
    engine.aimAtPoint(pt.x, pt.y);
  }

  function handlePointerUp(e) {
    if (e.pointerId !== activePointerId) return;
    const shouldFire = isAiming && engine.status === STATUS_PLAY;
    releasePointer();
    if (shouldFire && engine.fire()) {
      processEvents(performance.now());
    }
  }

  function handlePointerCancel(e) {
    if (e.pointerId === activePointerId) {
      releasePointer();
    }
  }

  function handleKeyDown(e) {
    if (destroyed) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const target = e.target;
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable)
    ) {
      return;
    }
    const isButtonFocus = target?.tagName === "BUTTON";

    if (e.code === "Escape" || e.code === "KeyP") {
      if (e.repeat) return;
      e.preventDefault();
      if (engine.status === STATUS_PLAY) pauseGame();
      else if (engine.status === STATUS_PAUSED) resumeGame();
      else if (engine.status === STATUS_OVER && e.code === "Escape") {
        persistScore();
        onExit?.();
      }
      return;
    }
    if ((engine.status === STATUS_OVER || engine.status === STATUS_PAUSED) && e.code === "KeyR") {
      if (e.repeat) return;
      e.preventDefault();
      restartGame();
      return;
    }
    if (engine.status === STATUS_OVER && (e.code === "Space" || e.code === "Enter")) {
      if (e.repeat || isButtonFocus) return;
      e.preventDefault();
      restartGame();
      return;
    }
    if (engine.status !== STATUS_PLAY) return;

    if (e.code === "ArrowLeft" || e.code === "KeyA") keyLeft = true;
    else if (e.code === "ArrowRight" || e.code === "KeyD") keyRight = true;
    else if (e.code === "KeyS" || e.code === "ShiftLeft" || e.code === "ShiftRight") {
      if (e.repeat) return;
      if (engine.swapBubble()) audio?.playUiClick?.(560);
    } else if (
      !e.repeat &&
      (e.code === "Space" || e.code === "Enter" || e.code === "ArrowUp" || e.code === "KeyW")
    ) {
      if (isButtonFocus && (e.code === "Space" || e.code === "Enter")) return;
      e.preventDefault();
      audio?.unlock?.();
      if (engine.fire()) {
        processEvents(performance.now());
      }
    }
  }

  function handleKeyUp(e) {
    if (e.code === "ArrowLeft" || e.code === "KeyA") keyLeft = false;
    else if (e.code === "ArrowRight" || e.code === "KeyD") keyRight = false;
  }

  function handleClick(e) {
    const btn = e.target?.closest?.("[data-action]");
    if (!btn) return;
    btn.blur?.();
    const action = btn.getAttribute("data-action");
    if (action === "pause") {
      if (engine.status === STATUS_PLAY) pauseGame();
      else if (engine.status === STATUS_PAUSED) resumeGame();
    } else if (action === "resume") {
      resumeGame();
    } else if (action === "restart") {
      restartGame();
    } else if (action === "exit") {
      persistScore();
      onExit?.();
    }
  }

  function handleVisibilityChange() {
    if (document.hidden && engine.status === STATUS_PLAY) {
      pauseGame();
    }
  }

  function handleWindowBlur() {
    if (engine.status === STATUS_PLAY) {
      pauseGame();
    }
  }

  function render(dt, settings) {
    const comfort = Boolean(settings.comfortMode);
    const theme = comfort ? COMFORT_THEME : VIVID_THEME;
    const palette = comfort ? COMFORT_COLORS : VIVID_COLORS;

    const isPlaying = engine.status === STATUS_PLAY;
    if (isPlaying) feel.step(dt, comfort);

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = theme.bgTop;
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.translate(offsetX + feel.shakeX * scale, offsetY + feel.shakeY * scale);
    ctx.scale(scale, scale);

    ctx.fillStyle = comfort ? bgGradComfort : bgGrad;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Side & ceiling arena bounds
    ctx.strokeStyle = theme.wallBorder;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(PLAY_LEFT, DANGER_Y);
    ctx.lineTo(PLAY_LEFT, BOARD_TOP);
    ctx.lineTo(PLAY_RIGHT, BOARD_TOP);
    ctx.lineTo(PLAY_RIGHT, DANGER_Y);
    ctx.stroke();

    // Dashed danger boundary line
    ctx.save();
    ctx.setLineDash(DANGER_DASH);
    ctx.strokeStyle = theme.dangerLine;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(PLAY_LEFT, DANGER_Y);
    ctx.lineTo(PLAY_RIGHT, DANGER_Y);
    ctx.stroke();
    ctx.restore();

    // Single-bounce laser aim sightline
    if (engine.status === STATUS_PLAY && !engine.flying) {
      ctx.save();
      ctx.setLineDash(RAY_DASH);
      ctx.strokeStyle = theme.rayColor;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(engine.rayX[0], engine.rayY[0]);
      for (let i = 1; i < engine.rayLen; i++) {
        ctx.lineTo(engine.rayX[i], engine.rayY[i]);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Hex grid bubbles
    for (let r = 0; r < GRID_ROWS; r++) {
      const cols = engine.rowCols(r);
      const cy = engine.cellY(r);
      for (let c = 0; c < cols; c++) {
        const kind = engine.grid[r * GRID_COLS + c];
        if (kind === 0) continue;
        drawBubble(ctx, engine.cellX(r, c), cy, BUBBLE_R, kind, palette, comfort);
      }
    }

    // Flying bubble
    if (engine.flying) {
      drawBubble(ctx, engine.flyX, engine.flyY, BUBBLE_R, engine.flyColor, palette, comfort);
    }

    // Falling avalanche bubbles
    for (let i = 0; i < MAX_FALL; i++) {
      if (fLife[i] <= 0) continue;
      if (isPlaying) {
        fLife[i] -= dt;
        fX[i] += fVx[i] * dt;
        fY[i] += fVy[i] * dt;
        fVy[i] += 760 * dt;
      }
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, fLife[i] * 2));
      drawBubble(ctx, fX[i], fY[i], BUBBLE_R * 0.92, fColor[i], palette, comfort);
      ctx.restore();
    }

    // Pop sparks
    for (let i = 0; i < MAX_SPARKS; i++) {
      if (spLife[i] <= 0) continue;
      if (isPlaying) {
        spLife[i] -= dt;
        spX[i] += spVx[i] * dt;
        spY[i] += spVy[i] * dt;
      }
      const a = Math.max(0, spLife[i] * 3.5);
      ctx.save();
      ctx.globalAlpha = comfort ? a * 0.6 : a;
      ctx.fillStyle = palette[spColor[i]] || theme.shooterRing;
      ctx.fillRect(spX[i] - 2.5, spY[i] - 2.5, 5, 5);
      ctx.restore();
    }

    // Shooter base & loaded bubble
    ctx.strokeStyle = theme.shooterRing;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(SHOOTER_X, SHOOTER_Y, BUBBLE_R + 5, 0, Math.PI * 2);
    ctx.stroke();
    if (!engine.flying && engine.status === STATUS_PLAY) {
      drawBubble(ctx, SHOOTER_X, SHOOTER_Y, BUBBLE_R, engine.currentColor, palette, comfort);
    }

    // Ceiling-drop countdown pips (left of shooter)
    const dropsLeft = Math.max(0, engine.shotsPerDrop - engine.shotsSinceDrop);
    if (dropsLeft !== lastDropsLeft) {
      lastDropsLeft = dropsLeft;
      lastDropsText = `下壓 ${dropsLeft}`;
    }
    ctx.fillStyle = theme.textSub;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "600 11px system-ui, -apple-system, sans-serif";
    ctx.fillText(lastDropsText, 74, SHOOTER_Y);

    // Next-bubble swap button (WCAG AAA 68x52px)
    ctx.fillStyle = theme.btnBg;
    ctx.fillRect(SWAP_BTN.x, SWAP_BTN.y, SWAP_BTN.w, SWAP_BTN.h);
    ctx.strokeStyle = theme.btnBorder;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(SWAP_BTN.x, SWAP_BTN.y, SWAP_BTN.w, SWAP_BTN.h);
    drawBubble(
      ctx,
      SWAP_BTN.x + SWAP_BTN.w * 0.5,
      SWAP_BTN.y + 20,
      14,
      engine.nextColor,
      palette,
      comfort
    );
    ctx.fillStyle = theme.textSub;
    ctx.font = "600 10px system-ui, -apple-system, sans-serif";
    ctx.fillText("切換 (S)", SWAP_BTN.x + SWAP_BTN.w * 0.5, SWAP_BTN.y + 42);

    // Minimal first-shot cue
    if (!engine.started && engine.status === STATUS_PLAY) {
      ctx.fillStyle = theme.textSub;
      ctx.font = "600 13px system-ui, -apple-system, sans-serif";
      ctx.fillText(hasDailySeed ? "每日同盤 · 拖曳瞄準放開射出" : "拖曳瞄準放開射出 · 同色 3 顆消除", SHOOTER_X, DANGER_Y + 22);
    }

    ctx.restore();
  }

  function frame(ts) {
    if (destroyed) return;
    rafId = requestAnimationFrame(frame);
    const dt = lastTs > 0 ? Math.min(0.05, Math.max(0, (ts - lastTs) / 1000)) : 1 / 60;
    lastTs = ts;

    if (engine.status === STATUS_PLAY && (keyLeft || keyRight)) {
      const dir = (keyRight ? 1 : 0) - (keyLeft ? 1 : 0);
      engine.setAimAngle(engine.aimAngle + dir * 1.9 * dt);
    }

    if (engine.step(dt) > 0) {
      processEvents(performance.now());
      syncHud();
    }
    render(dt, getSettings?.() || {});
  }

  resize();
  syncHud();

  canvas.addEventListener("pointerdown", handlePointerDown);
  canvas.addEventListener("pointermove", handlePointerMove);
  canvas.addEventListener("pointerup", handlePointerUp);
  canvas.addEventListener("pointercancel", handlePointerCancel);
  canvas.addEventListener("lostpointercapture", handlePointerCancel);
  container.addEventListener("click", handleClick);
  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("keyup", handleKeyUp);
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("blur", handleWindowBlur);

  rafId = requestAnimationFrame(frame);

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      keyLeft = false;
      keyRight = false;
      cancelAnimationFrame(rafId);
      releasePointer();
      persistScore();
      canvas.removeEventListener("pointerdown", handlePointerDown);
      canvas.removeEventListener("pointermove", handlePointerMove);
      canvas.removeEventListener("pointerup", handlePointerUp);
      canvas.removeEventListener("pointercancel", handlePointerCancel);
      canvas.removeEventListener("lostpointercapture", handlePointerCancel);
      container.removeEventListener("click", handleClick);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleWindowBlur);
      feel.reset();
      canvasRect = null;
      bgGrad = null;
      bgGradComfort = null;
      container.innerHTML = "";
    },
  };
}
