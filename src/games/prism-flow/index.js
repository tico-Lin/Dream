/**
 * Dream 2.0 — PRISM FLOW Cartridge (5x5 / 6x6 Full-Grid Color-Pair Path Puzzle)
 * Zero external dependencies, portrait-optimized 360x640 arena (safe zone y >= 166),
 * WCAG 2.2 AAA touch targets (65.6px for 5x5, 54.67px for 6x6), colorblind dual-coded
 * endpoint symbols (circle, square, triangle, diamond, star, plus), deterministic dailySeed
 * level order & D4 symmetry, per-mode trackId (5x5/6x6) isolation, drag-to-connect with
 * intuitive backtracking & cross-path cutting, ascending C-major pentatonic chimes with
 * comfortMode attenuation, and strict Test 59 zero-pressure compliance.
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  BOARD_X,
  BOARD_Y,
  BOARD_SIZE,
  MAX_CELLS,
  STATE_PLAYING,
  STATE_CLEARED,
  EVT_STEP,
  EVT_BACKTRACK,
  EVT_CUT,
  EVT_CONNECT,
  EVT_CLEAR,
  EVT_NEW_RECORD,
  getCellMetrics,
  PrismFlowEngine,
} from "./engine.js";

const PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84];
const CHORD_CONNECT = [64, 67, 72];
const CHORD_CLEAR = [60, 64, 67, 72, 76];
const CHORD_RECORD = [64, 69, 72, 76];

const VIVID_THEME = {
  bgTop: "#060b18",
  bgBottom: "#0f1b35",
  boardBg: "#0b1326",
  boardBorder: "rgba(56, 189, 248, 0.30)",
  gridLine: "rgba(148, 163, 184, 0.14)",
  emptyPulse: "rgba(56, 189, 248, 0.36)",
  cursorStroke: "#f8fafc",
  barTrack: "rgba(148, 163, 184, 0.16)",
  barFill: "#22d3ee",
  textMain: "#f1f5f9",
  textSub: "rgba(203, 213, 225, 0.72)",
  pairs: [
    { fill: "#22d3ee", glow: "rgba(34, 211, 238, 0.34)", cellBg: "rgba(34, 211, 238, 0.13)", symbol: "#06202a" }, // 0: Cyan (Circle)
    { fill: "#fb7185", glow: "rgba(251, 113, 133, 0.34)", cellBg: "rgba(251, 113, 133, 0.13)", symbol: "#2d0710" }, // 1: Rose (Square)
    { fill: "#fbbf24", glow: "rgba(251, 191, 36, 0.34)", cellBg: "rgba(251, 191, 36, 0.13)", symbol: "#2a1b04" }, // 2: Amber (Triangle)
    { fill: "#34d399", glow: "rgba(52, 211, 153, 0.34)", cellBg: "rgba(52, 211, 153, 0.13)", symbol: "#05261a" }, // 3: Emerald (Diamond)
    { fill: "#a78bfa", glow: "rgba(167, 139, 250, 0.34)", cellBg: "rgba(167, 139, 250, 0.13)", symbol: "#1d1038" }, // 4: Violet (Star)
    { fill: "#fb923c", glow: "rgba(251, 146, 60, 0.34)", cellBg: "rgba(251, 146, 60, 0.13)", symbol: "#2c1304" }, // 5: Orange (Plus)
  ],
};

const COMFORT_THEME = {
  bgTop: "#131824",
  bgBottom: "#1a2232",
  boardBg: "#151c2b",
  boardBorder: "rgba(148, 163, 184, 0.24)",
  gridLine: "rgba(148, 163, 184, 0.13)",
  emptyPulse: "rgba(98, 174, 199, 0.32)",
  cursorStroke: "#e2e8f0",
  barTrack: "rgba(148, 163, 184, 0.16)",
  barFill: "#62aec7",
  textMain: "#e2e8f0",
  textSub: "rgba(203, 213, 225, 0.65)",
  pairs: [
    { fill: "#5fb3cc", glow: "rgba(95, 179, 204, 0.18)", cellBg: "rgba(95, 179, 204, 0.10)", symbol: "#0f1e26" },
    { fill: "#d97b8a", glow: "rgba(217, 123, 138, 0.18)", cellBg: "rgba(217, 123, 138, 0.10)", symbol: "#261015" },
    { fill: "#d9b35f", glow: "rgba(217, 179, 95, 0.18)", cellBg: "rgba(217, 179, 95, 0.10)", symbol: "#241b09" },
    { fill: "#67b898", glow: "rgba(103, 184, 152, 0.18)", cellBg: "rgba(103, 184, 152, 0.10)", symbol: "#0d2219" },
    { fill: "#9e8bd4", glow: "rgba(158, 139, 212, 0.18)", cellBg: "rgba(158, 139, 212, 0.10)", symbol: "#1b142b" },
    { fill: "#d68f5e", glow: "rgba(214, 143, 94, 0.18)", cellBg: "rgba(214, 143, 94, 0.10)", symbol: "#26150a" },
  ],
};

function drawRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

// Colorblind dual-coded geometric vector symbols (no emoji font variance)
function drawPairSymbol(ctx, shapeIdx, cx, cy, r, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, r * 0.34);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  switch (shapeIdx % 6) {
    case 0: // Ring / Circle dot
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.52, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 1: // Square
      ctx.fillRect(cx - r * 0.48, cy - r * 0.48, r * 0.96, r * 0.96);
      break;
    case 2: // Triangle
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.62);
      ctx.lineTo(cx + r * 0.58, cy + r * 0.46);
      ctx.lineTo(cx - r * 0.58, cy + r * 0.46);
      ctx.closePath();
      ctx.fill();
      break;
    case 3: // Diamond
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.64);
      ctx.lineTo(cx + r * 0.6, cy);
      ctx.lineTo(cx, cy + r * 0.64);
      ctx.lineTo(cx - r * 0.6, cy);
      ctx.closePath();
      ctx.fill();
      break;
    case 4: { // 5-point Star
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const ang = -Math.PI / 2 + (i * Math.PI) / 5;
        const rad = i % 2 === 0 ? r * 0.68 : r * 0.31;
        const px = cx + Math.cos(ang) * rad;
        const py = cy + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    default: // Plus cross
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.52, cy);
      ctx.lineTo(cx + r * 0.52, cy);
      ctx.moveTo(cx, cy - r * 0.52);
      ctx.lineTo(cx, cy + r * 0.52);
      ctx.stroke();
      break;
  }

  ctx.restore();
}

export function mountPrismFlow(container, { audio, getSettings, onExit, onScoreSaved, dailySeed = null }) {
  container.innerHTML = "";
  container.className = "bd-stage";

  const hasDailySeed = typeof dailySeed === "number" && Number.isFinite(dailySeed);

  const canvas = document.createElement("canvas");
  canvas.className = "bd-canvas";
  canvas.style.touchAction = "none";
  if (typeof canvas.setAttribute === "function") {
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "星流連線 PRISM FLOW 遊戲舞台");
  }
  container.appendChild(canvas);

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <div class="bd-hud-left">
      <button type="button" class="bd-btn-icon" data-action="exit" data-ui-control="1" aria-label="返回大廳">←</button>
      <div class="bd-stat">
        <span class="bd-label">分數</span>
        <strong class="bd-val" data-field="score">0</strong>
      </div>
    </div>
    <div class="bd-hud-right">
      <div class="bd-stat">
        <span class="bd-label">最佳</span>
        <strong class="bd-val" data-field="best">0</strong>
      </div>
      <button type="button" class="bd-btn-icon" data-action="mode" data-ui-control="1" aria-label="切換 5×5 或 6×6 盤面">5×5</button>
      <button type="button" class="bd-btn-icon" data-action="restart" data-ui-control="1" aria-label="重設目前盤面">↻</button>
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
  const modeBtn = hud.querySelector('[data-action="mode"]');

  const ctx = canvas.getContext("2d", { alpha: false });
  const feel = new FeelKit();
  const engine = new PrismFlowEngine(
    5,
    Date.now() & 0xffffffff,
    hasDailySeed ? dailySeed : null
  );

  function getTrackId() {
    return engine.gridSize === 6 ? "6x6" : "5x5";
  }

  function readTrackBest(trackId) {
    const rec = loadState()?.records?.["prism-flow"] || null;
    const trackBest = rec?.tracks?.[trackId]?.bestScore;
    if (typeof trackBest === "number" && Number.isFinite(trackBest)) return trackBest;
    return trackId === "5x5" ? (rec?.bestScore || 0) : 0;
  }

  let bestScore = readTrackBest(getTrackId());
  engine.setBestScoreRef(bestScore);
  if (bestEl) bestEl.textContent = String(bestScore);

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
  let lastHudGridSize = -1;
  let lastLeadAudioMs = 0;
  let resultSavedForBoard = -1;
  let destroyed = false;
  let rafId = 0;
  let lastFrameMs = 0;

  let activePointerId = null;
  const _pt = { x: 0, y: 0 };

  function isComfort() {
    return Boolean(getSettings && getSettings().comfortMode);
  }

  function audioNow() {
    return audio?.ctx?.currentTime ?? audio?.currentTime ?? 0;
  }

  function releaseActivePointer() {
    if (activePointerId === null) return;
    const pid = activePointerId;
    activePointerId = null;
    try {
      canvas.releasePointerCapture?.(pid);
    } catch {}
    engine.endDrag();
  }

  function resize() {
    const rect = container.getBoundingClientRect();
    viewW = Math.max(320, rect.width || WORLD_W);
    viewH = Math.max(480, rect.height || WORLD_H);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    scale = Math.min(viewW / WORLD_W, viewH / WORLD_H);
    offsetX = (viewW - WORLD_W * scale) * 0.5;
    offsetY = (viewH - WORLD_H * scale) * 0.5;
    canvasRect = rect;
    bgGrad = null;
  }

  function clientToWorld(clientX, clientY, out) {
    const rect = canvasRect || canvas.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      out.x = -999;
      out.y = -999;
      return out;
    }
    out.x = (clientX - rect.left - offsetX) / scale;
    out.y = (clientY - rect.top - offsetY) / scale;
    return out;
  }

  function syncHud() {
    if (engine.score !== lastHudScore) {
      lastHudScore = engine.score;
      if (scoreEl) scoreEl.textContent = String(engine.score);
    }
    const displayBest = Math.max(bestScore, engine.score);
    if (displayBest !== lastHudBest) {
      lastHudBest = displayBest;
      if (bestEl) bestEl.textContent = String(displayBest);
    }
    if (engine.gridSize !== lastHudGridSize) {
      lastHudGridSize = engine.gridSize;
      if (modeBtn) modeBtn.textContent = engine.gridSize === 6 ? "6×6" : "5×5";
    }
  }

  function saveProgress() {
    if (resultSavedForBoard === engine.boardsCleared) return null;
    resultSavedForBoard = engine.boardsCleared;
    const trackId = getTrackId();
    const rank =
      engine.streak >= 6 ? "S" :
      engine.streak >= 3 ? "A" :
      engine.boardsCleared >= 1 ? "B" : "C";
    const res = recordGameResult("prism-flow", {
      score: engine.score,
      combo: engine.bestStreak,
      rank,
      trackId,
    });
    const trackBest = res?.record?.tracks?.[trackId]?.bestScore;
    if (typeof trackBest === "number" && trackBest > bestScore) {
      bestScore = trackBest;
      engine.setBestScoreRef(bestScore);
    } else if (engine.score > bestScore) {
      bestScore = engine.score;
      engine.setBestScoreRef(bestScore);
    }
    if (onScoreSaved) onScoreSaved(res);
    return res;
  }

  function hideOverlay() {
    overlay.style.display = "none";
    if (typeof overlay.removeAttribute === "function") {
      overlay.removeAttribute("aria-labelledby");
    }
    overlay.innerHTML = "";
  }

  function focusPrimaryOverlayBtn() {
    const primary = overlay.querySelector(".bd-btn-primary");
    if (primary && typeof primary.focus === "function") {
      try {
        primary.focus({ preventScroll: true });
      } catch {
        primary.focus();
      }
    }
  }

  function showClearOverlay(isNewBest = false) {
    const modeLabel = engine.gridSize === 6 ? "6×6 標準" : "5×5 輕鬆";
    const dailyTag = hasDailySeed ? " ・ 每日同盤" : "";
    if (typeof overlay.setAttribute === "function") {
      overlay.setAttribute("aria-labelledby", "pfClearTitle");
    }
    overlay.innerHTML = `
      <div class="bd-card">
        <div class="bd-card-kicker">${modeLabel}${dailyTag} ・ 第 ${engine.boardsCleared} 關通關</div>
        <h2 class="bd-card-title" id="pfClearTitle">星流貫通</h2>
        ${isNewBest ? '<div class="bd-new-best">NEW BEST! 刷新紀錄</div>' : ""}
        <div class="bd-card-stats">
          <div><span>分數</span><strong>${engine.score}</strong></div>
          <div><span>連勝</span><strong>${engine.streak}</strong></div>
          <div><span>步數</span><strong>${engine.moves}</strong></div>
        </div>
        <div class="bd-card-actions">
          <button type="button" class="bd-btn-primary" data-action="next" data-ui-control="1">下一關</button>
          <button type="button" class="bd-btn-secondary" data-action="toggle-mode" data-ui-control="1">切換 ${engine.gridSize === 6 ? "5×5" : "6×6"}</button>
          <button type="button" class="bd-btn-secondary" data-action="exit" data-ui-control="1">返回大廳</button>
        </div>
      </div>
    `;
    overlay.style.display = "flex";
    focusPrimaryOverlayBtn();
  }

  function switchGridSize(nextSize) {
    hideOverlay();
    releaseActivePointer();
    engine.setGridSize(nextSize);
    resultSavedForBoard = -1;
    lastHudScore = -1;
    lastHudBest = -1;
    lastHudGridSize = -1;
    bestScore = readTrackBest(getTrackId());
    engine.setBestScoreRef(bestScore);
    syncHud();
  }

  function flushEvents(nowMs) {
    if (engine.eventCount <= 0) return;
    const comfort = isComfort();
    const volScale = comfort ? 0.76 : 1.0;
    const at = audioNow();

    let clearTriggered = false;
    let newRecordTriggered = false;
    let connectPair = -1;

    for (let i = 0; i < engine.eventCount; i++) {
      const t = engine.evtType[i];
      const a = engine.evtA[i];
      const b = engine.evtB[i];
      if (t === EVT_STEP) {
        if (audio && nowMs - lastLeadAudioMs >= 36) {
          lastLeadAudioMs = nowMs;
          const note = PENTATONIC[Math.min(PENTATONIC.length - 1, Math.max(0, b - 1))];
          audio.playLead?.(at, note, 0.085, 0.14 * volScale);
        }
      } else if (t === EVT_BACKTRACK) {
        if (audio && nowMs - lastLeadAudioMs >= 42) {
          lastLeadAudioMs = nowMs;
          const note = PENTATONIC[Math.min(PENTATONIC.length - 1, Math.max(0, b - 1))] - 12;
          audio.playLead?.(at, Math.max(48, note), 0.07, 0.10 * volScale);
        }
      } else if (t === EVT_CUT) {
        audio?.playUiClick?.(0.75);
        feel.addShake(0.16, comfort);
      } else if (t === EVT_CONNECT) {
        connectPair = a;
        feel.addShake(0.24, comfort);
      } else if (t === EVT_CLEAR) {
        clearTriggered = true;
        feel.addShake(0.44, comfort);
      } else if (t === EVT_NEW_RECORD) {
        newRecordTriggered = true;
      }
    }

    if (audio) {
      if (clearTriggered) {
        audio.playChord?.(at, CHORD_CLEAR, 0.48, 0.22 * volScale, true);
      } else if (newRecordTriggered) {
        audio.playChord?.(at, CHORD_RECORD, 0.35, 0.18 * volScale, true);
      } else if (connectPair >= 0) {
        const shift = (connectPair % 3) * 2;
        audio.playChord?.(at, CHORD_CONNECT.map((m) => m + shift), 0.24, 0.16 * volScale, false);
      }
    }

    if (clearTriggered) {
      const res = saveProgress();
      const isNewBest = Boolean(res?.isNewBest) || newRecordTriggered;
      showClearOverlay(isNewBest);
    }

    engine.clearEvents();
  }

  function handlePointerDown(e) {
    if (destroyed || engine.state !== STATE_PLAYING) return;
    if (e.isPrimary === false) return;
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target && e.target.closest && e.target.closest('[data-ui-control="1"]')) return;
    if (activePointerId !== null) return;

    audio?.unlock?.();
    clientToWorld(e.clientX, e.clientY, _pt);
    const cell = engine.worldToCell(_pt.x, _pt.y);
    if (cell < 0) return;

    if (engine.beginDrag(cell)) {
      activePointerId = e.pointerId;
      engine.cursorVisible = false;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {}
      audio?.playUiClick?.(1.12);
    }
  }

  function handlePointerMove(e) {
    if (destroyed || activePointerId === null || e.pointerId !== activePointerId) return;
    clientToWorld(e.clientX, e.clientY, _pt);
    const cell = engine.worldToCell(_pt.x, _pt.y);
    if (cell >= 0) {
      engine.moveDrag(cell);
      flushEvents(performance.now());
      syncHud();
    }
  }

  function handlePointerUp(e) {
    if (destroyed || activePointerId === null || e.pointerId !== activePointerId) return;
    releaseActivePointer();
    flushEvents(performance.now());
    syncHud();
  }

  function handleHudClick(e) {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    if (e.detail > 0) btn.blur();
    audio?.unlock?.();
    audio?.playUiClick?.(1.0);

    const action = btn.dataset.action;
    if (action === "exit") {
      onExit?.();
    } else if (action === "mode") {
      switchGridSize(engine.gridSize === 5 ? 6 : 5);
    } else if (action === "restart") {
      hideOverlay();
      engine.clearBoard();
      syncHud();
    }
  }

  function handleOverlayClick(e) {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    if (e.detail > 0) btn.blur();
    audio?.unlock?.();
    audio?.playUiClick?.(1.05);

    const action = btn.dataset.action;
    if (action === "next") {
      hideOverlay();
      engine.nextBoard();
      syncHud();
    } else if (action === "toggle-mode") {
      switchGridSize(engine.gridSize === 5 ? 6 : 5);
    } else if (action === "exit") {
      onExit?.();
    }
  }

  function handleKeyDown(e) {
    if (destroyed) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key;
    const t = e.target;
    if (
      t &&
      (t.tagName === "INPUT" ||
        t.tagName === "TEXTAREA" ||
        t.tagName === "SELECT" ||
        t.tagName === "BUTTON" ||
        t.isContentEditable ||
        (typeof t.closest === "function" && t.closest("[data-ui-control]")))
    ) {
      if (key !== "Escape") return;
    }

    if (key === "Escape") {
      if (e.repeat) return;
      e.preventDefault();
      onExit?.();
      return;
    }

    if (engine.state === STATE_CLEARED) {
      if (key === "Enter" || key === " ") {
        if (e.repeat) return;
        e.preventDefault();
        hideOverlay();
        engine.nextBoard();
        syncHud();
      }
      return;
    }

    if (key === "ArrowUp" || key === "w" || key === "W") {
      e.preventDefault();
      audio?.unlock?.();
      engine.moveCursor(-1, 0);
    } else if (key === "ArrowDown" || key === "s" || key === "S") {
      e.preventDefault();
      audio?.unlock?.();
      engine.moveCursor(1, 0);
    } else if (key === "ArrowLeft" || key === "a" || key === "A") {
      e.preventDefault();
      audio?.unlock?.();
      engine.moveCursor(0, -1);
    } else if (key === "ArrowRight" || key === "d" || key === "D") {
      e.preventDefault();
      audio?.unlock?.();
      engine.moveCursor(0, 1);
    } else if (key === " " || key === "Enter") {
      if (e.repeat) return;
      e.preventDefault();
      audio?.unlock?.();
      engine.toggleCursorFlow();
      audio?.playUiClick?.(1.1);
    } else if (key === "Tab") {
      if (e.repeat) return;
      e.preventDefault();
      audio?.unlock?.();
      engine.cycleNextEndpoint();
    } else if (key === "r" || key === "R") {
      if (e.repeat) return;
      e.preventDefault();
      audio?.unlock?.();
      engine.clearBoard();
    } else if (key === "m" || key === "M") {
      if (e.repeat) return;
      e.preventDefault();
      audio?.unlock?.();
      switchGridSize(engine.gridSize === 5 ? 6 : 5);
      return;
    } else {
      return;
    }

    flushEvents(performance.now());
    syncHud();
  }

  function render() {
    const comfort = isComfort();
    const theme = comfort ? COMFORT_THEME : VIVID_THEME;
    const m = getCellMetrics(engine.gridSize);
    const stats = engine.getFlowStats();
    const ox = m.originX;
    const oy = m.originY;
    const cs = m.cellSize;
    const gn = m.n;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Background gradient
    const comfortKey = comfort ? 1 : 0;
    if (!bgGrad || bgGradH !== viewH || bgGradComfort !== comfortKey) {
      bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
      bgGrad.addColorStop(0, theme.bgTop);
      bgGrad.addColorStop(1, theme.bgBottom);
      bgGradH = viewH;
      bgGradComfort = comfortKey;
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    // World transform + FeelKit shake
    ctx.translate(offsetX + feel.shakeX * scale, offsetY + feel.shakeY * scale);
    ctx.scale(scale, scale);

    // Status header above board (y = 172..191, strictly inside safe zone y >= 166)
    const pct = Math.round((stats.filledCells / stats.totalCells) * 100);
    ctx.fillStyle = theme.textMain;
    ctx.font = "700 13px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(`連線 ${stats.connectedPairs}/${stats.pairCount}`, BOARD_X + 2, 172);

    ctx.fillStyle = theme.textSub;
    ctx.textAlign = "right";
    ctx.font = "600 12px system-ui, -apple-system, sans-serif";
    const rightStatus = hasDailySeed
      ? `每日同盤 ・ 填滿 ${pct}% ・ 連勝 ${engine.streak}`
      : `填滿 ${pct}% ・ 連勝 ${engine.streak}`;
    ctx.fillText(rightStatus, BOARD_X + BOARD_SIZE - 2, 172);

    // Fill progress bar
    const barY = 185;
    drawRoundRect(ctx, BOARD_X, barY, BOARD_SIZE, 6, 3);
    ctx.fillStyle = theme.barTrack;
    ctx.fill();
    if (stats.filledCells > 0) {
      const fillW = Math.max(6, (BOARD_SIZE * stats.filledCells) / stats.totalCells);
      drawRoundRect(ctx, BOARD_X, barY, fillW, 6, 3);
      ctx.fillStyle = theme.barFill;
      ctx.fill();
    }

    // Board container
    drawRoundRect(ctx, BOARD_X, BOARD_Y, BOARD_SIZE, BOARD_SIZE, 16);
    ctx.fillStyle = theme.boardBg;
    ctx.fill();
    ctx.strokeStyle = theme.boardBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Cell tint fills for owned cells + gentle empty pulse when all pairs connected
    const pulseAlpha = comfort ? 0.25 : 0.22 + 0.22 * Math.sin(engine.time * 5.2);
    for (let cell = 0; cell < engine.totalCells; cell++) {
      const r = (cell / gn) | 0;
      const c = cell % gn;
      const cx = ox + c * cs;
      const cy = oy + r * cs;
      const owner = engine.ownerAt[cell];
      if (owner >= 0) {
        ctx.fillStyle = theme.pairs[owner % theme.pairs.length].cellBg;
        ctx.fillRect(cx + 1, cy + 1, cs - 2, cs - 2);
      } else if (stats.allConnectedNotFull) {
        ctx.fillStyle = theme.emptyPulse;
        ctx.globalAlpha = pulseAlpha;
        drawRoundRect(ctx, cx + 6, cy + 6, cs - 12, cs - 12, 8);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }

    // Crisp grid lines
    ctx.strokeStyle = theme.gridLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < gn; i++) {
      const gx = ox + i * cs;
      const gy = oy + i * cs;
      ctx.moveTo(gx, oy);
      ctx.lineTo(gx, oy + cs * gn);
      ctx.moveTo(ox, gy);
      ctx.lineTo(ox + cs * gn, gy);
    }
    ctx.stroke();

    // Draw continuous flow pipes (zero-GC inline cell center math)
    const pipeWidth = cs * 0.34;
    for (let p = 0; p < engine.pairCount; p++) {
      const len = engine.pairLens[p];
      if (len < 2) continue;
      const style = theme.pairs[p % theme.pairs.length];
      const base = p * MAX_CELLS;

      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // Soft outer glow pass (subtle in comfortMode)
      if (!comfort) {
        ctx.strokeStyle = style.glow;
        ctx.lineWidth = pipeWidth * 1.55;
        ctx.beginPath();
        for (let i = 0; i < len; i++) {
          const cell = engine.pairPaths[base + i];
          const px = ox + ((cell % gn) + 0.5) * cs;
          const py = oy + (((cell / gn) | 0) + 0.5) * cs;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }

      // Main crisp pipe
      ctx.strokeStyle = style.fill;
      ctx.lineWidth = pipeWidth;
      ctx.beginPath();
      for (let i = 0; i < len; i++) {
        const cell = engine.pairPaths[base + i];
        const px = ox + ((cell % gn) + 0.5) * cs;
        const py = oy + (((cell / gn) | 0) + 0.5) * cs;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // Inner bright core line when connected
      if (engine.pairConnected[p]) {
        ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
        ctx.lineWidth = pipeWidth * 0.24;
        ctx.stroke();
      }

      ctx.restore();
    }

    // 3-second zero-text opening visual cue on pair 0 before first interaction
    if (!engine.hasInteracted && engine.state === STATE_PLAYING && engine.pairCount > 0) {
      const cA = engine.epA[0];
      const cB = engine.epB[0];
      const ax = ox + ((cA % gn) + 0.5) * cs;
      const ay = oy + (((cA / gn) | 0) + 0.5) * cs;
      const bx = ox + ((cB % gn) + 0.5) * cs;
      const by = oy + (((cB / gn) | 0) + 0.5) * cs;
      const ringR = cs * (0.36 + 0.08 * Math.sin(engine.time * 4.2));
      const pStyle = theme.pairs[0];
      ctx.save();
      ctx.strokeStyle = pStyle.fill;
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = comfort ? 0.55 : 0.72;
      ctx.beginPath();
      ctx.arc(ax, ay, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(bx, by, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Draw colorblind dual-coded endpoints (zero-GC unrolled pair endpoints)
    const nodeR = cs * 0.33;
    for (let p = 0; p < engine.pairCount; p++) {
      const style = theme.pairs[p % theme.pairs.length];
      const isActive = engine.activePair === p;
      const isDone = engine.pairConnected[p] === 1;

      for (let k = 0; k < 2; k++) {
        const epCell = k === 0 ? engine.epA[p] : engine.epB[p];
        const px = ox + ((epCell % gn) + 0.5) * cs;
        const py = oy + (((epCell / gn) | 0) + 0.5) * cs;
        ctx.save();

        if ((isActive || isDone) && !comfort) {
          ctx.beginPath();
          ctx.arc(px, py, nodeR * 1.28, 0, Math.PI * 2);
          ctx.fillStyle = style.glow;
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(px, py, nodeR, 0, Math.PI * 2);
        ctx.fillStyle = style.fill;
        ctx.fill();

        if (isDone) {
          ctx.lineWidth = 2.2;
          ctx.strokeStyle = "rgba(255, 255, 255, 0.78)";
          ctx.stroke();
        }

        drawPairSymbol(ctx, p, px, py, nodeR * 0.74, style.symbol);
        ctx.restore();
      }
    }

    // Keyboard cursor highlight
    if (engine.cursorVisible && engine.state === STATE_PLAYING) {
      const r = (engine.cursorCell / gn) | 0;
      const c = engine.cursorCell % gn;
      const cx = ox + c * cs;
      const cy = oy + r * cs;
      ctx.save();
      drawRoundRect(ctx, cx + 3, cy + 3, cs - 6, cs - 6, 8);
      ctx.strokeStyle = theme.cursorStroke;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }

    // Particles
    for (let i = 0; i < engine.particleCount; i++) {
      const alpha = Math.max(0, engine.pLife[i] / engine.pMaxLife[i]);
      const pStyle = theme.pairs[engine.pColor[i] % theme.pairs.length];
      ctx.globalAlpha = comfort ? alpha * 0.55 : alpha;
      ctx.fillStyle = pStyle.fill;
      ctx.beginPath();
      ctx.arc(engine.pX[i], engine.pY[i], engine.pSize[i] * alpha, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Minimal footer hint (concise, zero age stereotypes)
    ctx.fillStyle = theme.textSub;
    ctx.font = "500 12px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const footerText = stats.allConnectedNotFull
      ? "將所有空格填滿即可通關"
      : "拖曳連接同色圖案並填滿全盤";
    ctx.fillText(footerText, WORLD_W * 0.5, BOARD_Y + BOARD_SIZE + 28);

    ctx.restore();
  }

  function frame(nowMs) {
    if (destroyed) return;
    const dt = lastFrameMs ? Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000)) : 0.016;
    lastFrameMs = nowMs;

    const comfort = isComfort();
    feel.step(dt, comfort);
    engine.step(dt, comfort);
    flushEvents(nowMs);
    syncHud();
    render();

    rafId = requestAnimationFrame(frame);
  }

  resize();
  syncHud();

  window.addEventListener("resize", resize);
  window.addEventListener("keydown", handleKeyDown);
  canvas.addEventListener("pointerdown", handlePointerDown);
  window.addEventListener("pointermove", handlePointerMove);
  window.addEventListener("pointerup", handlePointerUp);
  window.addEventListener("pointercancel", handlePointerUp);
  hud.addEventListener("click", handleHudClick);
  overlay.addEventListener("click", handleOverlayClick);

  rafId = requestAnimationFrame(frame);

  return function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    releaseActivePointer();
    feel.reset();
    bgGrad = null;
    bgGradH = 0;
    bgGradComfort = -1;
    canvasRect = null;
    window.removeEventListener("resize", resize);
    window.removeEventListener("keydown", handleKeyDown);
    canvas.removeEventListener("pointerdown", handlePointerDown);
    window.removeEventListener("pointermove", handlePointerMove);
    window.removeEventListener("pointerup", handlePointerUp);
    window.removeEventListener("pointercancel", handlePointerUp);
    hud.removeEventListener("click", handleHudClick);
    overlay.removeEventListener("click", handleOverlayClick);
    container.innerHTML = "";
  };
}
