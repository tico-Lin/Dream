/**
 * Dream 2.0 — BLOCK FLUX Cartridge (8x8 Polyomino Drag-and-Clear)
 * Zero external dependencies, portrait-optimized 8x8 grid (40x40px cells on 360x640, y >= 166),
 * bottom 3-piece tray with >= 48x48px hitboxes, touch-upward lift offset with dynamic top-edge clamp,
 * live simultaneous row+column clear glow preview, desktop mouse drag + keyboard (1/2/3 + Arrows + Enter),
 * dual-coded tile bevels/pips, comfortMode softened palette, and Test 59 zero-pressure compliance.
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  BOARD_SIZE,
  TRAY_SIZE,
  EVT_PLACE,
  EVT_CLEAR,
  EVT_GAME_OVER,
  PIECE_DEFS,
  makeMulberry32,
  BlockFluxEngine,
} from "./engine.js";

const CLEAR_PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
const CHORD_MULTI = [60, 64, 67, 71];
const CHORD_OVER = [55, 58, 62];
const DASH_GHOST = Object.freeze([5, 4]);
const DASH_NONE = Object.freeze([]);

// Vivid neon-slate palette (7 piece colors + clear preview glow)
const VIVID_PALETTE = {
  bgTop: "#0a0f1f",
  bgBottom: "#121a30",
  boardBg: "#11192c",
  boardBorder: "rgba(167, 139, 250, 0.36)",
  cellEmpty: "#1b253d",
  cellEmptyBorder: "rgba(148, 163, 184, 0.14)",
  trayBg: "#131c31",
  trayBorder: "rgba(148, 163, 184, 0.20)",
  traySelectedBorder: "#00f5d4",
  ghostFill: "rgba(0, 245, 212, 0.24)",
  ghostStroke: "#00f5d4",
  clearPreviewFill: "rgba(255, 209, 102, 0.32)",
  clearPreviewStroke: "#ffd166",
  pipLight: "rgba(255, 255, 255, 0.34)",
  disabledCross: "rgba(248, 113, 113, 0.78)",
  subText: "rgba(203, 213, 225, 0.72)",
  blocks: [
    null,
    { fill: "#38bdf8", border: "#7dd3fc" }, // 1 sky
    { fill: "#2dd4bf", border: "#5eead4" }, // 2 teal
    { fill: "#fb7185", border: "#fda4af" }, // 3 rose
    { fill: "#fbbf24", border: "#fde047" }, // 4 amber
    { fill: "#4ade80", border: "#86efac" }, // 5 emerald
    { fill: "#a78bfa", border: "#c4b5fd" }, // 6 violet
    { fill: "#f472b6", border: "#f9a8d4" }, // 7 pink
  ],
};

// ComfortMode softened eye-care palette (lower saturation, warm matte contrast)
const COMFORT_PALETTE = {
  bgTop: "#131722",
  bgBottom: "#191e2b",
  boardBg: "#1a202f",
  boardBorder: "rgba(174, 147, 207, 0.28)",
  cellEmpty: "#222a3d",
  cellEmptyBorder: "rgba(160, 174, 192, 0.12)",
  trayBg: "#1c2333",
  trayBorder: "rgba(160, 174, 192, 0.16)",
  traySelectedBorder: "#6fb8ac",
  ghostFill: "rgba(111, 184, 172, 0.22)",
  ghostStroke: "#6fb8ac",
  clearPreviewFill: "rgba(217, 194, 122, 0.24)",
  clearPreviewStroke: "#d9c27a",
  pipLight: "rgba(255, 255, 255, 0.22)",
  disabledCross: "rgba(212, 138, 138, 0.72)",
  subText: "rgba(203, 213, 225, 0.62)",
  blocks: [
    null,
    { fill: "#7cb5d2", border: "#9ec9df" }, // 1
    { fill: "#6fb8ac", border: "#94ccc3" }, // 2
    { fill: "#cf8da9", border: "#dfa9bf" }, // 3
    { fill: "#d9c27a", border: "#e6d49b" }, // 4
    { fill: "#82b98f", border: "#a5cea9" }, // 5
    { fill: "#ae93cf", border: "#c5b0de" }, // 6
    { fill: "#d8a074", border: "#e5ba98" }, // 7
  ],
};

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawBlockCell(ctx, x, y, size, style, pipColor, alpha = 1) {
  if (!style) return;
  const radius = Math.max(4, Math.round(size * 0.2));
  ctx.save();
  if (alpha < 1) ctx.globalAlpha = alpha;
  drawRoundedRect(ctx, x, y, size, size, radius);
  ctx.fillStyle = style.fill;
  ctx.fill();
  ctx.lineWidth = Math.max(1.2, size * 0.045);
  ctx.strokeStyle = style.border;
  ctx.stroke();

  // Dual-coded inner bevel pip so occupied cells are unmistakable even in grayscale
  const pip = Math.max(3, size * 0.18);
  drawRoundedRect(ctx, x + size * 0.24, y + size * 0.2, pip, pip * 0.65, 2);
  ctx.fillStyle = pipColor;
  ctx.fill();
  ctx.restore();
}

export function mountBlockFlux(container, { audio, dailySeed = null, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.className = "game-stage block-flux-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
  canvas.style.touchAction = "none";
  canvas.setAttribute("aria-label", "霓虹聚塊遊戲畫布");
  container.appendChild(canvas);
  const ctx = canvas.getContext("2d");

  const initialBest = loadState().records["block-flux"]?.bestScore || 0;
  const isDailyRun = Number.isFinite(dailySeed) && dailySeed !== null;

  function createRunRng() {
    return isDailyRun ? makeMulberry32((dailySeed >>> 0) || 1) : Math.random;
  }

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <button type="button" class="pill-btn" data-ui-control="1" id="bfBackBtn" aria-label="返回大廳">← 大廳</button>
    <div class="bd-score-box" aria-live="polite">
      <div class="bd-score-val" id="bfScore">0</div>
      <div class="bd-stems">
        <span class="on" id="bfBest">最佳 ${initialBest.toLocaleString()}</span>
        <span class="on" id="bfLines">消行 0</span>
      </div>
    </div>
    <button type="button" class="pill-btn" data-ui-control="1" id="bfRestartBtn" aria-label="重新開始">↻</button>
  `;
  container.appendChild(hud);

  const overlay = document.createElement("div");
  overlay.className = "bd-overlay hidden";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "bfResultTitle");
  overlay.innerHTML = `
    <div class="bd-result-card">
      <div class="bd-result-rank" id="bfResultRank">B</div>
      <h2 id="bfResultTitle">空間已滿</h2>
      <p id="bfResultSub" style="color:var(--muted,#94a3b8);margin:0 0 12px;font-size:14px;">已無可放置位置</p>
      <div class="bd-result-stats">
        <div><span>本局分數</span><strong id="bfFinalScore">0</strong></div>
        <div><span>歷史最佳</span><strong id="bfFinalBest">${initialBest.toLocaleString()}</strong></div>
        <div><span>累計消行</span><strong id="bfFinalLines">0</strong></div>
      </div>
      <div class="bd-result-actions">
        <button type="button" class="primary-btn" id="bfPlayAgainBtn">再來一局</button>
        <button type="button" class="ghost-btn" id="bfReturnHubBtn">返回大廳</button>
      </div>
    </div>
  `;
  container.appendChild(overlay);

  const backBtn = hud.querySelector("#bfBackBtn");
  const restartBtn = hud.querySelector("#bfRestartBtn");
  const scoreEl = hud.querySelector("#bfScore");
  const bestEl = hud.querySelector("#bfBest");
  const linesEl = hud.querySelector("#bfLines");
  const resultRankEl = overlay.querySelector("#bfResultRank");
  const resultSubEl = overlay.querySelector("#bfResultSub");
  const finalScoreEl = overlay.querySelector("#bfFinalScore");
  const finalBestEl = overlay.querySelector("#bfFinalBest");
  const finalLinesEl = overlay.querySelector("#bfFinalLines");
  const playAgainBtn = overlay.querySelector("#bfPlayAgainBtn");
  const returnHubBtn = overlay.querySelector("#bfReturnHubBtn");

  const engine = new BlockFluxEngine({ rng: createRunRng() });
  const feel = new FeelKit(110, 18);

  // Layout geometry (360x640 guaranteed boardY >= 166, cellSize = 40px, trayH >= 110px)
  let viewW = 360;
  let viewH = 640;
  let dpr = 1;
  let boardX = 20;
  let boardY = 172;
  let boardW = 320;
  let boardH = 320;
  let cellSize = 40;
  let trayX = 20;
  let trayY = 508;
  let trayW = 320;
  let trayH = 116;
  let slotW = 106;
  let miniCell = 18;

  // Drag & keyboard interaction state (zero-GC scalars)
  let activePointerId = -1;
  let dragSlot = -1;
  let dragPointerType = "mouse";
  let dragX = 0;
  let dragY = 0;
  let dragVx = 0;
  let dragVy = 0;
  let hoverCol = -1;
  let hoverRow = -1;
  let hoverValid = false;

  // Desktop keyboard flow (1/2/3 select slot, Arrows/WASD move anchor, Enter/Space place)
  let kbSlot = -1;
  let kbCol = 2;
  let kbRow = 2;

  // Cached HUD dirty values
  let lastHudScore = -1;
  let lastHudLines = -1;
  let bestScore = initialBest;
  let lastHudBest = initialBest;

  let destroyed = false;
  let resultRecorded = false;
  let rafId = 0;
  let lastTs = 0;
  let bgGrad = null;
  let bgGradComfort = null;
  let canvasRect = null;

  function isComfort() {
    return Boolean(getSettings?.().comfortMode);
  }

  function computeLayout() {
    const rect = container.getBoundingClientRect();
    viewW = Math.max(320, Math.round(rect.width || window.innerWidth || 360));
    viewH = Math.max(540, Math.round(rect.height || window.innerHeight || 640));
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = `${viewW}px`;
    canvas.style.height = `${viewH}px`;

    // Safe top clearance >= 166px on narrow portrait (360x640)
    const topSafe = viewW <= 480 ? 166 : 112;
    const trayGap = 14;
    const bottomPad = 14;
    const sidePad = 20;
    const desiredTrayH = viewW <= 480 ? 116 : 126;

    const availW = Math.max(256, viewW - sidePad * 2);
    const availBoardH = Math.max(240, viewH - topSafe - trayGap - desiredTrayH - bottomPad);
    const maxCell = viewW <= 480 ? 40 : 48;

    cellSize = Math.max(32, Math.min(maxCell, Math.floor(Math.min(availW / BOARD_SIZE, availBoardH / BOARD_SIZE))));
    boardW = cellSize * BOARD_SIZE;
    boardH = cellSize * BOARD_SIZE;
    boardX = Math.round((viewW - boardW) * 0.5);

    const totalStackH = boardH + trayGap + desiredTrayH;
    const freeH = Math.max(0, viewH - topSafe - bottomPad - totalStackH);
    boardY = Math.round(topSafe + Math.min(18, freeH * 0.35));

    trayW = boardW;
    trayX = boardX;
    trayY = boardY + boardH + trayGap;
    trayH = Math.min(desiredTrayH, Math.max(96, viewH - trayY - bottomPad));
    slotW = trayW / TRAY_SIZE;
    miniCell = Math.max(14, Math.min(20, Math.floor(Math.min((slotW - 16) / 5, (trayH - 22) / 5))));

    bgGrad = null;
    bgGradComfort = null;
    canvasRect = canvas.getBoundingClientRect();
  }

  function syncHud() {
    if (engine.score !== lastHudScore) {
      lastHudScore = engine.score;
      scoreEl.textContent = engine.score.toLocaleString();
    }
    if (engine.totalLinesCleared !== lastHudLines) {
      lastHudLines = engine.totalLinesCleared;
      linesEl.textContent = `消行 ${engine.totalLinesCleared}`;
    }
    if (engine.score > bestScore) {
      bestScore = engine.score;
    }
    if (bestScore !== lastHudBest) {
      lastHudBest = bestScore;
      bestEl.textContent = `最佳 ${bestScore.toLocaleString()}`;
    }
  }

  function persistBestScore() {
    if (resultRecorded || engine.score <= 0) return;
    resultRecorded = true;
    const saved = recordGameResult("block-flux", {
      score: engine.score,
      combo: engine.maxCombo,
      rank: engine.getRank(),
      accuracy: engine.getAccuracy(),
    });
    if (saved?.record?.bestScore > bestScore) {
      bestScore = saved.record.bestScore;
    }
    onScoreSaved?.(saved);
  }

  function showGameOver() {
    persistBestScore();
    syncHud();
    resultRankEl.textContent = engine.getRank();
    finalScoreEl.textContent = engine.score.toLocaleString();
    finalBestEl.textContent = bestScore.toLocaleString();
    finalLinesEl.textContent = String(engine.totalLinesCleared);
    const dailyTag = isDailyRun ? "・每日同盤" : "";
    resultSubEl.textContent =
      engine.maxCombo > 1
        ? `最高連消 ${engine.maxCombo} 回合${dailyTag} · 點擊再挑戰`
        : `已無可放置位置${dailyTag} · 點擊再來一局`;
    overlay.classList.remove("hidden");
    playAgainBtn?.focus?.({ preventScroll: true });
  }

  function hideOverlay() {
    overlay.classList.add("hidden");
  }

  function clearDragState() {
    activePointerId = -1;
    dragSlot = -1;
    hoverValid = false;
    hoverCol = -1;
    hoverRow = -1;
    engine.previewRowMask = 0;
    engine.previewColMask = 0;
  }

  /**
   * Compute dynamic upward lift offset on touch so the thumb never occludes the piece,
   * while clamping near top edge so the visual piece never clips into the top HUD (y < 166).
   */
  function getVisualDragCenter(px, py, def) {
    const baseOffset = dragPointerType === "touch" ? Math.round(cellSize * 1.5) : 0;
    const halfH = def.h * cellSize * 0.5;
    const minCenterY = Math.max(boardY + halfH - cellSize * 0.35, 166 + halfH);
    dragVx = px;
    dragVy = Math.max(minCenterY, py - baseOffset);
  }

  function updateHoverFromVisual(slot, vx, vy) {
    const pieceId = engine.tray[slot];
    if (pieceId < 0) {
      hoverValid = false;
      engine.previewRowMask = 0;
      engine.previewColMask = 0;
      return;
    }
    const def = PIECE_DEFS[pieceId];
    const topLeftX = vx - def.w * cellSize * 0.5;
    const topLeftY = vy - def.h * cellSize * 0.5;
    const c = Math.round((topLeftX - boardX) / cellSize);
    const r = Math.round((topLeftY - boardY) / cellSize);

    if (engine.canPlaceSlot(slot, c, r)) {
      hoverCol = c;
      hoverRow = r;
      hoverValid = true;
      engine.previewClear(slot, c, r);
    } else {
      hoverCol = -1;
      hoverRow = -1;
      hoverValid = false;
      engine.previewRowMask = 0;
      engine.previewColMask = 0;
    }
  }

  function handlePlacementFeedback(flags, c, r, def) {
    const comfort = isComfort();
    const audioNow = audio?.currentTime ?? audio?.ctx?.currentTime ?? 0;
    const gainScale = comfort ? 0.72 : 1;
    const cx = boardX + (c + def.w * 0.5) * cellSize;
    const cy = boardY + (r + def.h * 0.5) * cellSize;

    if (flags & EVT_CLEAR) {
      const lines = engine.lastClearedLines;
      const steps = Math.min(5, lines + 1);
      for (let i = 0; i < steps; i++) {
        const midi = CLEAR_PENTATONIC[(i + Math.min(4, engine.combo)) % CLEAR_PENTATONIC.length];
        audio?.playLead?.(audioNow + i * 0.04, midi, 0.16, 0.17 * gainScale, false);
      }
      if (lines >= 2) {
        audio?.playChord?.(audioNow + 0.05, CHORD_MULTI, 0.42, 0.16 * gainScale, true);
      }
      feel.spawnBurst(cx, cy, comfort ? 8 : 18 + lines * 4, comfort ? "#d9c27a" : "#ffd166", 70, 230, 3.8, comfort);
      feel.spawnRing(cx, cy, cellSize * 0.4, cellSize * (1.5 + lines * 0.4), comfort ? "#6fb8ac" : "#00f5d4", 0.34, 3.2, comfort);
      feel.addShake(Math.min(0.55, 0.22 + lines * 0.08), comfort);
      feel.vibrate(lines >= 2 ? [14, 24, 18] : 14, comfort);
    } else if (flags & EVT_PLACE) {
      audio?.playUiClick?.(620);
      feel.spawnRing(cx, cy, cellSize * 0.25, cellSize * 0.85, comfort ? "#7cb5d2" : "#38bdf8", 0.22, 2.2, comfort);
      feel.vibrate(8, comfort);
    }

    if (flags & EVT_GAME_OVER) {
      audio?.playKick?.(audioNow, 0.8 * gainScale);
      audio?.playChord?.(audioNow + 0.05, CHORD_OVER, 0.45, 0.15 * gainScale, true);
      showGameOver();
    }

    syncHud();
  }

  function commitPlacement(slot, c, r) {
    const pieceId = engine.tray[slot];
    if (pieceId < 0) return false;
    const def = PIECE_DEFS[pieceId];
    const flags = engine.place(slot, c, r);
    if (!flags) return false;
    handlePlacementFeedback(flags, c, r, def);
    return true;
  }

  function startNewRun() {
    persistBestScore();
    hideOverlay();
    clearDragState();
    kbSlot = -1;
    resultRecorded = false;
    engine.reset({ rng: createRunRng() });
    feel.reset();
    syncHud();
  }

  function onPointerDown(e) {
    if (destroyed) return;
    if (e.target && e.target.closest?.("[data-ui-control='1']")) return;
    if (!overlay.classList.contains("hidden")) return;
    // Ignore secondary/multi-touch hijack while dragging
    if (activePointerId !== -1) return;
    if (e.button !== undefined && e.button !== 0) return;

    audio?.unlock?.();
    kbSlot = -1;

    canvasRect = canvas.getBoundingClientRect();
    const x = e.clientX - canvasRect.left;
    const y = e.clientY - canvasRect.top;

    // Check 3-piece tray hitboxes (each slot >= 106x116px on 360x640)
    if (x >= trayX && x <= trayX + trayW && y >= trayY - 8 && y <= trayY + trayH + 12) {
      const slot = Math.min(TRAY_SIZE - 1, Math.max(0, Math.floor((x - trayX) / slotW)));
      if (engine.tray[slot] >= 0) {
        e.preventDefault();
        activePointerId = e.pointerId;
        dragSlot = slot;
        dragPointerType = e.pointerType || "touch";
        dragX = x;
        dragY = y;
        try {
          canvas.setPointerCapture?.(e.pointerId);
        } catch (_) {
          // Ignore if synthetic event has no active pointer
        }
        const def = PIECE_DEFS[engine.tray[slot]];
        getVisualDragCenter(x, y, def);
        updateHoverFromVisual(slot, dragVx, dragVy);
        audio?.playUiClick?.(720);
      }
    }
  }

  function onPointerMove(e) {
    if (destroyed || activePointerId === -1 || e.pointerId !== activePointerId) return;
    e.preventDefault();
    const rect = canvasRect || (canvasRect = canvas.getBoundingClientRect());
    dragX = e.clientX - rect.left;
    dragY = e.clientY - rect.top;
    const pieceId = engine.tray[dragSlot];
    if (pieceId >= 0) {
      const def = PIECE_DEFS[pieceId];
      getVisualDragCenter(dragX, dragY, def);
      updateHoverFromVisual(dragSlot, dragVx, dragVy);
    }
  }

  function onPointerUp(e) {
    if (destroyed || activePointerId === -1 || e.pointerId !== activePointerId) return;
    e.preventDefault();
    const slot = dragSlot;
    const canDrop = hoverValid && hoverCol >= 0 && hoverRow >= 0;
    const c = hoverCol;
    const r = hoverRow;
    clearDragState();
    if (canDrop) {
      commitPlacement(slot, c, r);
    }
  }

  function onPointerCancel(e) {
    if (activePointerId === -1) return;
    if (e && e.pointerId !== undefined && e.pointerId !== activePointerId) return;
    clearDragState();
  }

  function selectKeyboardSlot(slot) {
    if (engine.tray[slot] < 0) return;
    kbSlot = slot;
    const def = PIECE_DEFS[engine.tray[slot]];
    kbCol = Math.min(BOARD_SIZE - def.w, Math.max(0, kbCol));
    kbRow = Math.min(BOARD_SIZE - def.h, Math.max(0, kbRow));
    engine.previewClear(kbSlot, kbCol, kbRow);
  }

  function onKeyDown(e) {
    if (destroyed) return;
    const tag = e.target?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    const key = e.key;
    if (!overlay.classList.contains("hidden")) {
      if (key === "Escape") {
        if (e.repeat) return;
        e.preventDefault();
        onReturnHubClick();
        return;
      }
      if (key === "r" || key === "R") {
        if (e.repeat) return;
        e.preventDefault();
        audio?.unlock?.();
        startNewRun();
        return;
      }
      if ((key === "Enter" || key === " ") && tag !== "BUTTON") {
        if (e.repeat) return;
        e.preventDefault();
        playAgainBtn.click();
      }
      return;
    }

    if (key === "Escape") {
      if (e.repeat) return;
      e.preventDefault();
      if (activePointerId !== -1) {
        clearDragState();
        return;
      }
      if (kbSlot >= 0) {
        kbSlot = -1;
        engine.previewRowMask = 0;
        engine.previewColMask = 0;
        return;
      }
      onBackClick();
      return;
    }

    if (activePointerId !== -1) return;
    if ((key === "Enter" || key === " ") && tag === "BUTTON") return;

    if (key === "1" || key === "2" || key === "3") {
      if (e.repeat) return;
      e.preventDefault();
      audio?.unlock?.();
      selectKeyboardSlot(Number(key) - 1);
      return;
    }
    if (key === "r" || key === "R") {
      if (e.repeat) return;
      e.preventDefault();
      audio?.unlock?.();
      startNewRun();
      return;
    }

    // Auto-select first available tray slot on arrow key
    if (kbSlot < 0 || engine.tray[kbSlot] < 0) {
      if (
        key === "ArrowLeft" ||
        key === "ArrowRight" ||
        key === "ArrowUp" ||
        key === "ArrowDown" ||
        key === "w" ||
        key === "a" ||
        key === "s" ||
        key === "d" ||
        key === "W" ||
        key === "A" ||
        key === "S" ||
        key === "D"
      ) {
        for (let s = 0; s < TRAY_SIZE; s++) {
          if (engine.tray[s] >= 0) {
            selectKeyboardSlot(s);
            break;
          }
        }
      }
      if (kbSlot < 0) return;
    }

    const def = PIECE_DEFS[engine.tray[kbSlot]];
    const maxC = BOARD_SIZE - def.w;
    const maxR = BOARD_SIZE - def.h;

    if (key === "ArrowLeft" || key === "a" || key === "A") {
      e.preventDefault();
      kbCol = kbCol > 0 ? kbCol - 1 : maxC;
      engine.previewClear(kbSlot, kbCol, kbRow);
    } else if (key === "ArrowRight" || key === "d" || key === "D") {
      e.preventDefault();
      kbCol = kbCol < maxC ? kbCol + 1 : 0;
      engine.previewClear(kbSlot, kbCol, kbRow);
    } else if (key === "ArrowUp" || key === "w" || key === "W") {
      e.preventDefault();
      kbRow = kbRow > 0 ? kbRow - 1 : maxR;
      engine.previewClear(kbSlot, kbCol, kbRow);
    } else if (key === "ArrowDown" || key === "s" || key === "S") {
      e.preventDefault();
      kbRow = kbRow < maxR ? kbRow + 1 : 0;
      engine.previewClear(kbSlot, kbCol, kbRow);
    } else if (key === "Enter" || key === " ") {
      if (e.repeat) return;
      e.preventDefault();
      audio?.unlock?.();
      if (commitPlacement(kbSlot, kbCol, kbRow)) {
        kbSlot = -1;
        for (let s = 0; s < TRAY_SIZE; s++) {
          if (engine.tray[s] >= 0) {
            selectKeyboardSlot(s);
            break;
          }
        }
      }
    }
  }

  function render() {
    const comfort = isComfort();
    const pal = comfort ? COMFORT_PALETTE : VIVID_PALETTE;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Background gradient (cached per resize & comfortMode)
    if (comfort) {
      if (!bgGradComfort) {
        bgGradComfort = ctx.createLinearGradient(0, 0, 0, viewH);
        bgGradComfort.addColorStop(0, pal.bgTop);
        bgGradComfort.addColorStop(1, pal.bgBottom);
      }
      ctx.fillStyle = bgGradComfort;
    } else {
      if (!bgGrad) {
        bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
        bgGrad.addColorStop(0, pal.bgTop);
        bgGrad.addColorStop(1, pal.bgBottom);
      }
      ctx.fillStyle = bgGrad;
    }
    ctx.fillRect(0, 0, viewW, viewH);

    // Subtle FeelKit micro-shake
    const shakeX = feel.shakeX || 0;
    const shakeY = feel.shakeY || 0;
    if (shakeX !== 0 || shakeY !== 0) {
      ctx.translate(shakeX, shakeY);
    }

    // 1. Board outer frame
    const pad = 6;
    drawRoundedRect(ctx, boardX - pad, boardY - pad, boardW + pad * 2, boardH + pad * 2, 14);
    ctx.fillStyle = pal.boardBg;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = pal.boardBorder;
    ctx.stroke();

    // 2. Render 8x8 cells
    const gap = 3;
    const inner = cellSize - gap;
    const radius = Math.max(5, Math.round(cellSize * 0.18));
    const rMask = engine.previewRowMask;
    const cMask = engine.previewColMask;

    for (let r = 0; r < BOARD_SIZE; r++) {
      const rowWillClear = (rMask & (1 << r)) !== 0;
      for (let c = 0; c < BOARD_SIZE; c++) {
        const colWillClear = (cMask & (1 << c)) !== 0;
        const idx = r * BOARD_SIZE + c;
        const x = boardX + c * cellSize + gap * 0.5;
        const y = boardY + r * cellSize + gap * 0.5;

        // Base empty cell
        drawRoundedRect(ctx, x, y, inner, inner, radius);
        ctx.fillStyle = pal.cellEmpty;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = pal.cellEmptyBorder;
        ctx.stroke();

        const colorId = engine.board[idx];
        if (colorId > 0) {
          const pAnim = engine.placeAnim[idx];
          const scale = pAnim > 0 ? 1 + (pAnim / 0.16) * 0.08 : 1;
          const s = inner * scale;
          const ox = x + (inner - s) * 0.5;
          const oy = y + (inner - s) * 0.5;
          drawBlockCell(ctx, ox, oy, s, pal.blocks[colorId], pal.pipLight, 1);
        } else if (engine.clearAnim[idx] > 0) {
          const t = engine.clearAnim[idx] / 0.28;
          const s = inner * t;
          const ox = x + (inner - s) * 0.5;
          const oy = y + (inner - s) * 0.5;
          drawBlockCell(ctx, ox, oy, s, pal.blocks[engine.clearColor[idx]] || pal.blocks[4], pal.pipLight, t);
        }

        // Highlight full row/col about to clear during hover preview
        if (rowWillClear || colWillClear) {
          drawRoundedRect(ctx, x, y, inner, inner, radius);
          ctx.fillStyle = pal.clearPreviewFill;
          ctx.fill();
          ctx.lineWidth = 1.6;
          ctx.strokeStyle = pal.clearPreviewStroke;
          ctx.stroke();
        }
      }
    }

    // 3. Ghost placement preview (drag or keyboard cursor)
    const previewSlot = dragSlot >= 0 ? dragSlot : kbSlot;
    const pCol = dragSlot >= 0 ? hoverCol : kbCol;
    const pRow = dragSlot >= 0 ? hoverRow : kbRow;
    const pValid = dragSlot >= 0 ? hoverValid : kbSlot >= 0 && engine.canPlaceSlot(kbSlot, kbCol, kbRow);

    if (previewSlot >= 0 && engine.tray[previewSlot] >= 0 && pCol >= 0 && pRow >= 0) {
      const def = PIECE_DEFS[engine.tray[previewSlot]];
      const cells = def.cells;
      ctx.save();
      ctx.setLineDash(DASH_GHOST);
      ctx.lineWidth = 2;
      ctx.fillStyle = pValid ? pal.ghostFill : "rgba(248, 113, 113, 0.16)";
      ctx.strokeStyle = pValid ? pal.ghostStroke : pal.disabledCross;
      for (let i = 0; i < cells.length; i += 2) {
        const gx = boardX + (pCol + cells[i]) * cellSize + gap * 0.5;
        const gy = boardY + (pRow + cells[i + 1]) * cellSize + gap * 0.5;
        drawRoundedRect(ctx, gx, gy, inner, inner, radius);
        ctx.fill();
        ctx.stroke();
      }
      ctx.setLineDash(DASH_NONE);
      ctx.restore();
    }

    // 4. Bottom 3-piece tray
    drawRoundedRect(ctx, trayX - pad, trayY, trayW + pad * 2, trayH, 14);
    ctx.fillStyle = pal.trayBg;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = pal.trayBorder;
    ctx.stroke();

    for (let s = 0; s < TRAY_SIZE; s++) {
      const pid = engine.tray[s];
      if (pid < 0 || s === dragSlot) continue;

      const def = PIECE_DEFS[pid];
      const slotCx = trayX + (s + 0.5) * slotW;
      const slotCy = trayY + trayH * 0.5;
      const pw = def.w * miniCell;
      const ph = def.h * miniCell;
      const startX = slotCx - pw * 0.5;
      const startY = slotCy - ph * 0.5;
      const canFit = engine.trayFit[s] === 1;

      if (s === kbSlot) {
        drawRoundedRect(ctx, trayX + s * slotW + 4, trayY + 6, slotW - 8, trayH - 12, 10);
        ctx.lineWidth = 2;
        ctx.strokeStyle = pal.traySelectedBorder;
        ctx.stroke();
      }

      const cells = def.cells;
      const style = pal.blocks[def.colorId];
      for (let i = 0; i < cells.length; i += 2) {
        const cx = startX + cells[i] * miniCell + 1;
        const cy = startY + cells[i + 1] * miniCell + 1;
        drawBlockCell(ctx, cx, cy, miniCell - 2, style, pal.pipLight, canFit ? 1 : 0.35);
      }

      // Dual-coded X indicator on unplaceable pieces
      if (!canFit) {
        ctx.save();
        ctx.strokeStyle = pal.disabledCross;
        ctx.lineWidth = 2.4;
        ctx.lineCap = "round";
        const arm = 9;
        ctx.beginPath();
        ctx.moveTo(slotCx - arm, slotCy - arm);
        ctx.lineTo(slotCx + arm, slotCy + arm);
        ctx.moveTo(slotCx + arm, slotCy - arm);
        ctx.lineTo(slotCx - arm, slotCy + arm);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 5. Floating dragged piece (lifted upward on touch, clamped clear of top HUD)
    if (dragSlot >= 0 && engine.tray[dragSlot] >= 0) {
      const def = PIECE_DEFS[engine.tray[dragSlot]];
      getVisualDragCenter(dragX, dragY, def);
      const startX = dragVx - def.w * cellSize * 0.5;
      const startY = dragVy - def.h * cellSize * 0.5;
      const cells = def.cells;
      const style = pal.blocks[def.colorId];
      for (let i = 0; i < cells.length; i += 2) {
        const dx = startX + cells[i] * cellSize + gap * 0.5;
        const dy = startY + cells[i + 1] * cellSize + gap * 0.5;
        drawBlockCell(ctx, dx, dy, inner, style, pal.pipLight, 0.94);
      }
    }

    // Subtle first-move visual cue
    if (engine.moves === 0 && boardY >= 140) {
      ctx.font = "600 12px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = pal.subText;
      ctx.fillText("拖放方塊填滿橫列或直行即可消除", viewW * 0.5, boardY - 16);
    }

    // 6. FeelKit particles & rings
    feel.render(ctx);

    ctx.restore();
  }

  function loop(ts) {
    if (destroyed) return;
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;

    const comfort = isComfort();
    engine.step(dt);
    feel.step(dt, comfort);
    render();
    rafId = requestAnimationFrame(loop);
  }

  function onBackClick() {
    backBtn.blur();
    persistBestScore();
    onExit?.();
  }

  function onRestartClick() {
    restartBtn.blur();
    audio?.unlock?.();
    startNewRun();
  }

  function onPlayAgainClick() {
    playAgainBtn.blur();
    audio?.unlock?.();
    startNewRun();
  }

  function onReturnHubClick() {
    returnHubBtn.blur();
    persistBestScore();
    onExit?.();
  }

  backBtn.addEventListener("click", onBackClick);
  restartBtn.addEventListener("click", onRestartClick);
  playAgainBtn.addEventListener("click", onPlayAgainClick);
  returnHubBtn.addEventListener("click", onReturnHubClick);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("lostpointercapture", onPointerCancel);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("resize", computeLayout);

  computeLayout();
  syncHud();
  rafId = requestAnimationFrame(loop);

  return {
    destroy() {
      persistBestScore();
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      backBtn.removeEventListener("click", onBackClick);
      restartBtn.removeEventListener("click", onRestartClick);
      playAgainBtn.removeEventListener("click", onPlayAgainClick);
      returnHubBtn.removeEventListener("click", onReturnHubClick);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerCancel);
      canvas.removeEventListener("lostpointercapture", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", computeLayout);
      feel.reset();
      bgGrad = null;
      bgGradComfort = null;
      canvasRect = null;
      container.innerHTML = "";
    },
  };
}
