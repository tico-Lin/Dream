/**
 * Dream 2.0 — CHROMA FLOOD Cartridge (10x10 Zero-Pressure Flood-It)
 * Zero external dependencies, portrait-optimized 360x640 logical arena (y >= 166 safe zone),
 * WCAG AAA 58x58px dual-coded color+emblem swatch buttons (Circle/Square/Triangle/Diamond/Plus),
 * tap-swatch OR tap-board-tile instant flood, unified owned-territory luminous contour,
 * pentatonic ascending wave arpeggio, comfortMode low-glare palette, desktop 1-5 / Arrow / Enter
 * keyboard parity, and strict Test 59 zero-pressure compliance (never pops pause modals on focus loss).
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  GRID,
  BOARD_LEN,
  NUM_COLORS,
  CELL_SIZE,
  BOARD_PX,
  BOARD_X,
  BOARD_Y,
  BAR_X,
  BAR_Y,
  BAR_W,
  BAR_H,
  SWATCH_X,
  SWATCH_Y,
  SWATCH_W,
  SWATCH_H,
  SWATCH_GAP,
  RIPPLE_ANIM_SEC,
  STATUS_PLAY,
  STATUS_CLEARED,
  STATUS_OVER,
  EVT_FLOOD,
  EVT_NOOP,
  EVT_CLEAR,
  EVT_OVER,
  ChromaFloodEngine,
} from "./engine.js";

const PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
const CHORD_CLEAR = [60, 64, 67, 72];
const CHORD_OVER = [55, 58, 62];

const VIVID_COLORS = [
  { fill: "#22d3ee", stroke: "#cffafe", emblem: "#083344", label: "青圓" }, // 0: Circle
  { fill: "#f472b6", stroke: "#fce7f3", emblem: "#500724", label: "粉方" }, // 1: Square
  { fill: "#fbbf24", stroke: "#fef3c7", emblem: "#451a03", label: "金角" }, // 2: Triangle
  { fill: "#34d399", stroke: "#d1fae5", emblem: "#064e3b", label: "翠菱" }, // 3: Diamond
  { fill: "#a78bfa", stroke: "#ede9fe", emblem: "#2e1065", label: "紫十" }, // 4: Plus
];

const COMFORT_COLORS = [
  { fill: "#5ca9c4", stroke: "#cbd5e1", emblem: "#102330", label: "青圓" },
  { fill: "#c97ba3", stroke: "#e2e8f0", emblem: "#2b1622", label: "粉方" },
  { fill: "#cfb05c", stroke: "#e2e8f0", emblem: "#2a2210", label: "金角" },
  { fill: "#63b393", stroke: "#cbd5e1", emblem: "#112820", label: "翠菱" },
  { fill: "#9586c9", stroke: "#e2e8f0", emblem: "#1f1b33", label: "紫十" },
];

const VIVID_UI = {
  bgTop: "#070c1a",
  bgBottom: "#111930",
  boardBg: "rgba(15, 23, 42, 0.88)",
  boardBorder: "rgba(34, 211, 238, 0.36)",
  contour: "#f8fafc",
  contourGlow: "rgba(248, 250, 252, 0.45)",
  barBg: "rgba(30, 41, 59, 0.85)",
  barFill: "#22d3ee",
  textMain: "#f8fafc",
  textSub: "rgba(203, 213, 225, 0.82)",
  cursorStroke: "#fbbf24",
};

const COMFORT_UI = {
  bgTop: "#131722",
  bgBottom: "#1b2231",
  boardBg: "rgba(26, 33, 48, 0.92)",
  boardBorder: "rgba(148, 163, 184, 0.34)",
  contour: "#e2e8f0",
  contourGlow: "rgba(226, 232, 240, 0.28)",
  barBg: "rgba(38, 46, 66, 0.85)",
  barFill: "#5ca9c4",
  textMain: "#e2e8f0",
  textSub: "rgba(203, 213, 225, 0.72)",
  cursorStroke: "#cfb05c",
};

/**
 * Dual-coded geometric emblem renderer so all 5 colors remain distinct even in grayscale.
 */
function drawEmblem(ctx, colorIdx, cx, cy, r, strokeColor) {
  ctx.save();
  ctx.fillStyle = strokeColor;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = Math.max(1.8, r * 0.28);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (colorIdx === 0) {
    // 0: Circle ring
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
    ctx.stroke();
  } else if (colorIdx === 1) {
    // 1: Solid rounded square
    const s = r * 0.64;
    ctx.fillRect(cx - s, cy - s, s * 2, s * 2);
  } else if (colorIdx === 2) {
    // 2: Upward triangle
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.78);
    ctx.lineTo(cx + r * 0.78, cy + r * 0.66);
    ctx.lineTo(cx - r * 0.78, cy + r * 0.66);
    ctx.closePath();
    ctx.fill();
  } else if (colorIdx === 3) {
    // 3: Diamond
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.82);
    ctx.lineTo(cx + r * 0.74, cy);
    ctx.lineTo(cx, cy + r * 0.82);
    ctx.lineTo(cx - r * 0.74, cy);
    ctx.closePath();
    ctx.fill();
  } else {
    // 4: Bold Plus
    const arm = r * 0.76;
    ctx.beginPath();
    ctx.moveTo(cx - arm, cy);
    ctx.lineTo(cx + arm, cy);
    ctx.moveTo(cx, cy - arm);
    ctx.lineTo(cx, cy + arm);
    ctx.stroke();
  }
  ctx.restore();
}

export function mountChromaFlood(container, { audio, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.className = "game-stage chroma-flood-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
  canvas.style.touchAction = "none";
  container.appendChild(canvas);
  const ctx = canvas.getContext("2d");

  const initialBest = loadState().records["chroma-flood"]?.bestScore || 0;

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <button class="pill-btn" data-ui-control="1" id="cfBackBtn" aria-label="返回大廳">← 大廳</button>
    <div class="bd-score-box" aria-live="polite">
      <div class="bd-score-val" id="cfScore">0</div>
      <div class="bd-stems">
        <span class="on" id="cfMoves">剩餘 20 步</span>
        <span class="on" id="cfStreak">連清 ×0</span>
        <span class="on" id="cfBest">最佳 ${initialBest.toLocaleString()}</span>
      </div>
    </div>
    <button class="pill-btn" data-ui-control="1" id="cfRestartBtn" aria-label="重新開始">↻</button>
  `;
  container.appendChild(hud);

  const overlay = document.createElement("div");
  overlay.className = "bd-overlay hidden";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("data-ui-control", "1");
  overlay.innerHTML = `
    <div class="bd-result-card">
      <div class="bd-result-rank" id="cfResultRank">B</div>
      <h2 id="cfResultTitle">染域結算</h2>
      <p id="cfResultSub" style="color:var(--muted,#94a3b8);margin:0 0 12px;font-size:14px;">點擊再來一局</p>
      <div class="bd-result-stats">
        <div><span>本局分數</span><strong id="cfFinalScore">0</strong></div>
        <div><span>歷史最佳</span><strong id="cfFinalBest">${initialBest.toLocaleString()}</strong></div>
        <div><span>清空盤數</span><strong id="cfFinalBoards">0</strong></div>
      </div>
      <div class="bd-result-actions">
        <button class="primary-btn" data-ui-control="1" id="cfPlayAgainBtn">再來一局</button>
        <button class="ghost-btn" data-ui-control="1" id="cfReturnHubBtn">返回大廳</button>
      </div>
    </div>
  `;
  container.appendChild(overlay);

  const backBtn = hud.querySelector("#cfBackBtn");
  const restartBtn = hud.querySelector("#cfRestartBtn");
  const scoreEl = hud.querySelector("#cfScore");
  const movesEl = hud.querySelector("#cfMoves");
  const streakEl = hud.querySelector("#cfStreak");
  const bestEl = hud.querySelector("#cfBest");
  const resultRankEl = overlay.querySelector("#cfResultRank");
  const resultTitleEl = overlay.querySelector("#cfResultTitle");
  const resultSubEl = overlay.querySelector("#cfResultSub");
  const finalScoreEl = overlay.querySelector("#cfFinalScore");
  const finalBestEl = overlay.querySelector("#cfFinalBest");
  const finalBoardsEl = overlay.querySelector("#cfFinalBoards");
  const playAgainBtn = overlay.querySelector("#cfPlayAgainBtn");
  const returnHubBtn = overlay.querySelector("#cfReturnHubBtn");

  const engine = new ChromaFloodEngine({ seed: Date.now() >>> 0 });
  const feel = new FeelKit();

  let bestScore = initialBest;
  let savedRun = false;
  let destroyed = false;
  let rafId = 0;
  let lastFrameMs = 0;

  let activePointerId = null;
  let pressedSwatch = -1;
  let kbCursor = -1;

  let toastText = "";
  let toastTimer = 0;

  // Layout scalars
  let viewW = WORLD_W;
  let viewH = WORLD_H;
  let dpr = 1;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let canvasRect = null;
  let bgGrad = null;
  let lastComfort = null;

  // Dirty-checked HUD scalars
  let lastHudScore = -1;
  let lastHudMoves = -1;
  let lastHudStreak = -1;
  let lastHudBest = -1;

  function isComfort() {
    return Boolean(getSettings?.()?.comfortMode);
  }

  function computeLayout() {
    const rect = container.getBoundingClientRect();
    viewW = Math.max(320, rect.width || window.innerWidth);
    viewH = Math.max(480, rect.height || window.innerHeight);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = `${viewW}px`;
    canvas.style.height = `${viewH}px`;

    scale = Math.min(viewW / WORLD_W, viewH / WORLD_H);
    offsetX = (viewW - WORLD_W * scale) * 0.5;
    offsetY = (viewH - WORLD_H * scale) * 0.5;
    canvasRect = canvas.getBoundingClientRect();
    bgGrad = null;
  }

  function clientToWorld(clientX, clientY) {
    const rect = canvasRect || canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - offsetX) / scale,
      y: (clientY - rect.top - offsetY) / scale,
    };
  }

  function syncHud(force = false) {
    if (force || engine.score !== lastHudScore) {
      lastHudScore = engine.score;
      scoreEl.textContent = engine.score.toLocaleString();
    }
    if (force || engine.movesLeft !== lastHudMoves) {
      lastHudMoves = engine.movesLeft;
      movesEl.textContent = `剩餘 ${engine.movesLeft} 步`;
    }
    if (force || engine.boardsCleared !== lastHudStreak) {
      lastHudStreak = engine.boardsCleared;
      streakEl.textContent = `連清 ×${engine.boardsCleared}`;
    }
    const displayBest = Math.max(bestScore, engine.score);
    if (force || displayBest !== lastHudBest) {
      lastHudBest = displayBest;
      bestEl.textContent = `最佳 ${displayBest.toLocaleString()}`;
    }
  }

  function persistScore() {
    if (savedRun || engine.score <= 0) return;
    savedRun = true;
    const prevBest = bestScore;
    const saved = recordGameResult("chroma-flood", {
      score: engine.score,
      maxCombo: engine.bestStreak,
      extra: { boardsCleared: engine.boardsCleared },
    });
    bestScore = Math.max(prevBest, saved?.records?.["chroma-flood"]?.bestScore || engine.score);
    onScoreSaved?.(saved);
  }

  function showGameOver() {
    persistScore();
    const s = engine.score;
    const rank = s >= 4500 ? "S" : s >= 2600 ? "A" : s >= 1200 ? "B" : "C";
    resultRankEl.textContent = rank;
    resultTitleEl.textContent = engine.boardsCleared > 0 ? `完成 ${engine.boardsCleared} 盤染域` : "步數耗盡";
    resultSubEl.textContent = `最終覆蓋 ${engine.ownedCount}% · 按再來一局重新挑戰`;
    finalScoreEl.textContent = s.toLocaleString();
    finalBestEl.textContent = Math.max(bestScore, s).toLocaleString();
    finalBoardsEl.textContent = String(engine.boardsCleared);
    overlay.classList.remove("hidden");
  }

  function startNewRun() {
    savedRun = false;
    pressedSwatch = -1;
    kbCursor = -1;
    toastText = "";
    toastTimer = 0;
    overlay.classList.add("hidden");
    engine.reset((Date.now() ^ (Math.random() * 0xffffffff)) >>> 0);
    feel.reset();
    syncHud(true);
  }

  function playFloodAudio(captured) {
    if (!audio) return;
    const notes = Math.max(1, Math.min(4, Math.ceil(captured / 4)));
    const baseIdx = Math.min(PENTATONIC.length - notes, Math.max(0, Math.floor(engine.ownedCount / 14)));
    for (let i = 0; i < notes; i++) {
      const midi = PENTATONIC[baseIdx + i];
      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      audio.playTone?.(freq, { duration: 0.11, gain: 0.11, type: "triangle", delay: i * 0.032 });
    }
  }

  function playClearAudio() {
    if (!audio) return;
    for (let i = 0; i < CHORD_CLEAR.length; i++) {
      const freq = 440 * Math.pow(2, (CHORD_CLEAR[i] - 69) / 12);
      audio.playTone?.(freq, { duration: 0.24, gain: 0.11, type: "triangle", delay: i * 0.045 });
    }
  }

  function playOverAudio() {
    if (!audio) return;
    for (let i = 0; i < CHORD_OVER.length; i++) {
      const freq = 440 * Math.pow(2, (CHORD_OVER[i] - 69) / 12);
      audio.playTone?.(freq, { duration: 0.22, gain: 0.09, type: "sine", delay: i * 0.06 });
    }
  }

  function triggerColor(color) {
    if (engine.status === STATUS_CLEARED) {
      engine.nextBoard();
      syncHud(true);
      return;
    }
    if (engine.status !== STATUS_PLAY) return;

    audio?.unlock?.();
    engine.clearEvents();
    const res = engine.applyColor(color);
    const comfort = isComfort();
    const palette = comfort ? COMFORT_COLORS : VIVID_COLORS;

    if (!res.changed) {
      audio?.playUiClick?.(240);
      return;
    }

    for (let i = 0; i < engine.evtCount; i++) {
      const t = engine.evtType[i];
      const a = engine.evtA[i];
      if (t === EVT_FLOOD) {
        playFloodAudio(a);
        const sx = SWATCH_X + color * (SWATCH_W + SWATCH_GAP) + SWATCH_W * 0.5;
        const sy = SWATCH_Y + SWATCH_H * 0.5;
        feel.spawnBurst(sx, sy, comfort ? 6 : Math.min(18, 6 + a), palette[color].fill, 70, comfort ? 120 : 180, 4, comfort);
        if (a >= 8) {
          toastText = `+${a} 格擴散！`;
          toastTimer = 0.7;
          feel.spawnRing(BOARD_X + BOARD_PX * 0.5, BOARD_Y + BOARD_PX * 0.5, 18, comfort ? 48 : 84, palette[color].fill, 0.34, 4, comfort);
        }
      } else if (t === EVT_CLEAR) {
        playClearAudio();
        toastText = `全盤清空！+${a}`;
        toastTimer = 0.9;
        feel.spawnRing(BOARD_X + BOARD_PX * 0.5, BOARD_Y + BOARD_PX * 0.5, 22, comfort ? 70 : 135, palette[color].fill, 0.38, 4, comfort);
        feel.spawnBurst(BOARD_X + BOARD_PX * 0.5, BOARD_Y + BOARD_PX * 0.5, comfort ? 10 : 24, palette[color].fill, 90, comfort ? 150 : 230, 4, comfort);
      } else if (t === EVT_OVER) {
        playOverAudio();
        showGameOver();
      } else if (t === EVT_NOOP) {
        audio?.playUiClick?.(240);
      }
    }

    syncHud(false);
  }

  function hitTestSwatch(wx, wy) {
    if (wy < SWATCH_Y - 6 || wy > SWATCH_Y + SWATCH_H + 6) return -1;
    for (let i = 0; i < NUM_COLORS; i++) {
      const x = SWATCH_X + i * (SWATCH_W + SWATCH_GAP);
      if (wx >= x - 3 && wx <= x + SWATCH_W + 3) return i;
    }
    return -1;
  }

  function hitTestBoardCell(wx, wy) {
    if (wx < BOARD_X || wx >= BOARD_X + BOARD_PX || wy < BOARD_Y || wy >= BOARD_Y + BOARD_PX) return -1;
    const c = Math.floor((wx - BOARD_X) / CELL_SIZE);
    const r = Math.floor((wy - BOARD_Y) / CELL_SIZE);
    if (r < 0 || r >= GRID || c < 0 || c >= GRID) return -1;
    return r * GRID + c;
  }

  function onPointerDown(e) {
    if (destroyed || engine.status === STATUS_OVER) return;
    if (e.target?.closest?.("[data-ui-control='1']")) return;
    e.preventDefault();
    activePointerId = e.pointerId;
    canvas.setPointerCapture?.(e.pointerId);

    const { x, y } = clientToWorld(e.clientX, e.clientY);
    const sw = hitTestSwatch(x, y);
    if (sw >= 0) {
      pressedSwatch = sw;
      kbCursor = sw;
      triggerColor(sw);
      return;
    }

    const cellIdx = hitTestBoardCell(x, y);
    if (cellIdx >= 0) {
      const tileColor = engine.board[cellIdx];
      pressedSwatch = tileColor;
      triggerColor(tileColor);
    }
  }

  function onPointerUp(e) {
    if (e.pointerId !== activePointerId) return;
    activePointerId = null;
    pressedSwatch = -1;
  }

  function onPointerCancel(e) {
    if (activePointerId !== null && e.pointerId === activePointerId) {
      activePointerId = null;
    }
    pressedSwatch = -1;
  }

  function onKeyDown(e) {
    if (destroyed) return;
    const tag = e.target?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;

    if (e.code === "KeyR") {
      if (e.repeat) return;
      e.preventDefault();
      startNewRun();
      return;
    }

    if (engine.status === STATUS_OVER) {
      if (e.code === "Enter" || e.code === "Space") {
        if (e.target?.closest?.("[data-ui-control='1']") || tag === "BUTTON") return;
        e.preventDefault();
        startNewRun();
      }
      return;
    }

    // Direct 1-5 number keys
    if (e.code >= "Digit1" && e.code <= "Digit5") {
      if (e.repeat) return;
      e.preventDefault();
      const idx = Number(e.code.charCodeAt(5) - 49);
      kbCursor = idx;
      triggerColor(idx);
      return;
    }

    if (e.code === "ArrowLeft" || e.code === "KeyA") {
      e.preventDefault();
      kbCursor = kbCursor < 0 ? 0 : (kbCursor + NUM_COLORS - 1) % NUM_COLORS;
      return;
    }

    if (e.code === "ArrowRight" || e.code === "KeyD") {
      e.preventDefault();
      kbCursor = kbCursor < 0 ? 0 : (kbCursor + 1) % NUM_COLORS;
      return;
    }

    if (e.code === "Enter" || e.code === "Space") {
      if (e.target?.closest?.("[data-ui-control='1']") || tag === "BUTTON") return;
      if (e.repeat) return;
      e.preventDefault();
      if (kbCursor < 0) {
        kbCursor = engine.getBestMoveColor();
        if (kbCursor < 0) kbCursor = 0;
      }
      triggerColor(kbCursor);
    }
  }

  function draw(nowSec) {
    const comfort = isComfort();
    const ui = comfort ? COMFORT_UI : VIVID_UI;
    const palette = comfort ? COMFORT_COLORS : VIVID_COLORS;

    if (!bgGrad || lastComfort !== comfort) {
      lastComfort = comfort;
      bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
      bgGrad.addColorStop(0, ui.bgTop);
      bgGrad.addColorStop(1, ui.bgBottom);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    // Subtle board outer frame
    ctx.fillStyle = ui.boardBg;
    ctx.strokeStyle = ui.boardBorder;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(BOARD_X - 6, BOARD_Y - 6, BOARD_PX + 12, BOARD_PX + 12, 12);
    ctx.fill();
    ctx.stroke();

    // Draw 10x10 dual-coded tiles
    const curColor = engine.currentColor;
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        const idx = r * GRID + c;
        const x = BOARD_X + c * CELL_SIZE;
        const y = BOARD_Y + r * CELL_SIZE;
        const t = engine.rippleTimer[idx];
        const colorIdx = t < 0 ? engine.ripplePrev[idx] : engine.board[idx];
        const style = palette[colorIdx];

        let popScale = 1;
        if (t >= 0 && t < RIPPLE_ANIM_SEC && !comfort) {
          const p = t / RIPPLE_ANIM_SEC;
          popScale = 0.86 + 0.14 * Math.sin(p * Math.PI * 0.5);
        }

        const owned = engine.ownerMask[idx] === 1;
        const inset = owned ? 0.5 : 1.5;
        const w = (CELL_SIZE - inset * 2) * popScale;
        const h = (CELL_SIZE - inset * 2) * popScale;
        const dx = x + (CELL_SIZE - w) * 0.5;
        const dy = y + (CELL_SIZE - h) * 0.5;

        ctx.fillStyle = style.fill;
        ctx.beginPath();
        ctx.roundRect(dx, dy, w, h, owned ? 3 : 5);
        ctx.fill();

        // Draw crisp dual-coded emblem
        drawEmblem(
          ctx,
          colorIdx,
          x + CELL_SIZE * 0.5,
          y + CELL_SIZE * 0.5,
          CELL_SIZE * 0.28,
          style.emblem
        );
      }
    }

    // Draw unified luminous contour around owned territory
    ctx.save();
    ctx.strokeStyle = ui.contour;
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    if (!comfort) {
      ctx.shadowColor = ui.contourGlow;
      ctx.shadowBlur = 6;
    }
    ctx.beginPath();
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        const idx = r * GRID + c;
        if (engine.ownerMask[idx] !== 1) continue;
        const x = BOARD_X + c * CELL_SIZE;
        const y = BOARD_Y + r * CELL_SIZE;
        if (r === 0 || engine.ownerMask[idx - GRID] === 0) {
          ctx.moveTo(x, y);
          ctx.lineTo(x + CELL_SIZE, y);
        }
        if (r === GRID - 1 || engine.ownerMask[idx + GRID] === 0) {
          ctx.moveTo(x, y + CELL_SIZE);
          ctx.lineTo(x + CELL_SIZE, y + CELL_SIZE);
        }
        if (c === 0 || engine.ownerMask[idx - 1] === 0) {
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + CELL_SIZE);
        }
        if (c === GRID - 1 || engine.ownerMask[idx + 1] === 0) {
          ctx.moveTo(x + CELL_SIZE, y);
          ctx.lineTo(x + CELL_SIZE, y + CELL_SIZE);
        }
      }
    }
    ctx.stroke();
    ctx.restore();

    // Move-0 zero-text onboarding pulse on origin (0,0)
    if (engine.movesUsed === 0 && engine.status === STATUS_PLAY) {
      const pulse = 0.5 + 0.5 * Math.sin(nowSec * 5.2);
      ctx.save();
      ctx.strokeStyle = ui.contour;
      ctx.globalAlpha = 0.45 + 0.45 * pulse;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(BOARD_X + CELL_SIZE * 0.5, BOARD_Y + CELL_SIZE * 0.5, 11 + pulse * 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Coverage progress bar (y = 508..530)
    const ratio = engine.ownedCount / BOARD_LEN;
    ctx.fillStyle = ui.barBg;
    ctx.beginPath();
    ctx.roundRect(BAR_X, BAR_Y, BAR_W, BAR_H, 11);
    ctx.fill();

    if (ratio > 0) {
      ctx.fillStyle = palette[curColor].fill;
      ctx.beginPath();
      ctx.roundRect(BAR_X, BAR_Y, Math.max(14, BAR_W * ratio), BAR_H, 11);
      ctx.fill();
    }

    ctx.fillStyle = ui.textMain;
    ctx.font = "700 12px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      `領地覆蓋 ${engine.ownedCount}%  ·  第 ${engine.boardsCleared + 1} 盤`,
      BAR_X + BAR_W * 0.5,
      BAR_Y + BAR_H * 0.5 + 0.5
    );

    // 5 bottom dual-coded swatch buttons (58x58px WCAG AAA)
    const hintColor = engine.movesUsed === 0 && engine.status === STATUS_PLAY ? engine.getBestMoveColor() : -1;
    for (let i = 0; i < NUM_COLORS; i++) {
      const sx = SWATCH_X + i * (SWATCH_W + SWATCH_GAP);
      const sy = SWATCH_Y;
      const style = palette[i];
      const isCurrent = i === curColor;
      const isPressed = i === pressedSwatch;
      const isKb = i === kbCursor;

      ctx.save();
      if (isCurrent) {
        ctx.globalAlpha = 0.36;
      }
      const lift = isPressed ? 2 : 0;
      ctx.fillStyle = style.fill;
      ctx.strokeStyle = isKb ? ui.cursorStroke : style.stroke;
      ctx.lineWidth = isKb ? 3 : 2;
      ctx.beginPath();
      ctx.roundRect(sx, sy + lift, SWATCH_W, SWATCH_H, 14);
      ctx.fill();
      ctx.stroke();

      drawEmblem(
        ctx,
        i,
        sx + SWATCH_W * 0.5,
        sy + lift + SWATCH_H * 0.5 - 3,
        SWATCH_W * 0.26,
        style.emblem
      );

      // Subtle key badge (1-5) at bottom corner
      ctx.fillStyle = style.emblem;
      ctx.font = "700 10px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(String(i + 1), sx + SWATCH_W * 0.5, sy + lift + SWATCH_H - 4);

      // Gentle onboarding pulse on recommended first move
      if (i === hintColor && !isCurrent) {
        const pulse = 0.5 + 0.5 * Math.sin(nowSec * 5.2);
        ctx.strokeStyle = ui.contour;
        ctx.lineWidth = 2.4;
        ctx.globalAlpha = 0.55 + 0.45 * pulse;
        ctx.beginPath();
        ctx.roundRect(sx - 3, sy - 3, SWATCH_W + 6, SWATCH_H + 6, 16);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Floating toast feedback
    if (toastTimer > 0 && toastText) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, toastTimer * 2.5);
      ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
      ctx.strokeStyle = palette[curColor].fill;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(WORLD_W * 0.5 - 88, BOARD_Y - 22, 176, 30, 15);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ui.textMain;
      ctx.font = "700 13px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(toastText, WORLD_W * 0.5, BOARD_Y - 7);
      ctx.restore();
    }

    // FeelKit particles & rings
    feel.render(ctx);

    ctx.restore();
  }

  function loop(nowMs) {
    if (destroyed) return;
    if (!lastFrameMs) lastFrameMs = nowMs;
    const dt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    const prevStatus = engine.status;
    engine.step(dt);
    feel.step(dt, isComfort());
    if (toastTimer > 0) toastTimer = Math.max(0, toastTimer - dt);

    if (prevStatus === STATUS_CLEARED && engine.status === STATUS_PLAY) {
      syncHud(true);
    }

    draw(nowMs * 0.001);
    rafId = requestAnimationFrame(loop);
  }

  function onBackClick() {
    backBtn.blur();
    persistScore();
    onExit?.();
  }

  function onRestartClick() {
    restartBtn.blur();
    startNewRun();
  }

  function onPlayAgainClick() {
    playAgainBtn.blur();
    startNewRun();
  }

  function onReturnHubClick() {
    returnHubBtn.blur();
    persistScore();
    onExit?.();
  }

  backBtn.addEventListener("click", onBackClick);
  restartBtn.addEventListener("click", onRestartClick);
  playAgainBtn.addEventListener("click", onPlayAgainClick);
  returnHubBtn.addEventListener("click", onReturnHubClick);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("lostpointercapture", onPointerCancel);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("resize", computeLayout);

  computeLayout();
  syncHud(true);
  rafId = requestAnimationFrame(loop);

  return {
    destroy() {
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      backBtn.removeEventListener("click", onBackClick);
      restartBtn.removeEventListener("click", onRestartClick);
      playAgainBtn.removeEventListener("click", onPlayAgainClick);
      returnHubBtn.removeEventListener("click", onReturnHubClick);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerCancel);
      canvas.removeEventListener("lostpointercapture", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", computeLayout);
      bgGrad = null;
      feel.reset();
      container.innerHTML = "";
    },
  };
}
