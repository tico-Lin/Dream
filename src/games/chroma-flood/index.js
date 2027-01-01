/**
 * Dream 2.0 — CHROMA FLOOD Cartridge (10x10 Zero-Pressure Flood-It)
 * Zero external dependencies, portrait-optimized 360x640 logical arena (y >= 166 safe zone),
 * WCAG AAA 58x58px dual-coded color+emblem swatch buttons (Circle/Square/Triangle/Diamond/Plus),
 * tap-swatch OR tap-board-tile instant flood, unified owned-territory luminous contour,
 * deterministic dailySeed support across boards & restarts, pentatonic ascending wave arpeggio
 * with throttle & comfortMode gain scaling, desktop 1-5 / Arrow / Enter keyboard parity,
 * and strict Test 59 zero-pressure compliance.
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

const FLOOD_AUDIO_THROTTLE_MS = 75;
const KEY_LABELS = Object.freeze(["1", "2", "3", "4", "5"]);
const PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
const CHORD_CLEAR = [60, 64, 67, 72];
const CHORD_OVER = [55, 58, 62];

const VIVID_COLORS = [
  { fill: "#22d3ee", stroke: "#cffafe", emblem: "#083344" }, // 0: Circle
  { fill: "#f472b6", stroke: "#fce7f3", emblem: "#500724" }, // 1: Square
  { fill: "#fbbf24", stroke: "#fef3c7", emblem: "#451a03" }, // 2: Triangle
  { fill: "#34d399", stroke: "#d1fae5", emblem: "#064e3b" }, // 3: Diamond
  { fill: "#a78bfa", stroke: "#ede9fe", emblem: "#2e1065" }, // 4: Plus
];

const COMFORT_COLORS = [
  { fill: "#5ca9c4", stroke: "#cbd5e1", emblem: "#102330" },
  { fill: "#c97ba3", stroke: "#e2e8f0", emblem: "#2b1622" },
  { fill: "#cfb05c", stroke: "#e2e8f0", emblem: "#2a2210" },
  { fill: "#63b393", stroke: "#cbd5e1", emblem: "#112820" },
  { fill: "#9586c9", stroke: "#e2e8f0", emblem: "#1f1b33" },
];

const VIVID_UI = {
  bgTop: "#070c1a",
  bgBottom: "#111930",
  boardBg: "rgba(15, 23, 42, 0.88)",
  boardBorder: "rgba(34, 211, 238, 0.36)",
  contour: "#f8fafc",
  contourGlow: "rgba(248, 250, 252, 0.45)",
  barBg: "rgba(30, 41, 59, 0.85)",
  textMain: "#f8fafc",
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
  textMain: "#e2e8f0",
  cursorStroke: "#cfb05c",
};

/**
 * Dual-coded geometric emblem renderer so all 5 colors remain distinct even in grayscale.
 * Zero ctx.save()/restore() per tile: callers set lineCap/lineJoin once per batch.
 */
function drawEmblem(ctx, colorIdx, cx, cy, r, strokeColor) {
  ctx.fillStyle = strokeColor;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = Math.max(1.8, r * 0.28);

  if (colorIdx === 0) {
    // 0: Circle ring
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
    ctx.stroke();
  } else if (colorIdx === 1) {
    // 1: Solid square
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
}

export function mountChromaFlood(container, { audio, getSettings, onExit, onScoreSaved, dailySeed = null }) {
  const hasDailySeed = Number.isFinite(dailySeed);
  const dailyBaseSeed = hasDailySeed ? Math.trunc(dailySeed) >>> 0 : null;

  function resolveRunSeed() {
    if (dailyBaseSeed !== null) {
      return ((dailyBaseSeed ^ 0x517cc1b7) >>> 0) || 1;
    }
    return ((Date.now() ^ ((Math.random() * 0xffffffff) >>> 0)) >>> 0) || 1;
  }

  container.innerHTML = "";
  container.className = "game-stage chroma-flood-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
  canvas.style.touchAction = "none";
  canvas.setAttribute("aria-label", "光域擴散 CHROMA FLOOD 染域棋盤，可使用 1 至 5 鍵或方向鍵與 Enter 填色");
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
  overlay.setAttribute("aria-labelledby", "cfResultTitle");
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

  const engine = new ChromaFloodEngine({ seed: resolveRunSeed() });
  const feel = new FeelKit();

  let bestScore = initialBest;
  let savedRun = false;
  let isNewBestRun = false;
  let fanfarePlayed = false;
  let lastFloodAudioMs = 0;
  let destroyed = false;
  let rafId = 0;
  let lastFrameMs = 0;

  let activePointerId = null;
  let pressedSwatch = -1;
  let kbCursor = -1;

  let toastText = "";
  let toastTimer = 0;

  // Layout scalars & zero-GC scratch
  let viewW = WORLD_W;
  let viewH = WORLD_H;
  let dpr = 1;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let canvasRect = null;
  const tmpPt = { x: 0, y: 0 };
  let bgGrad = null;
  let bgGradH = 0;
  let lastComfort = null;

  // Dirty-checked HUD & canvas text caches
  let lastHudScore = -1;
  let lastHudMoves = -1;
  let lastHudStreak = -1;
  let lastHudBest = -1;
  let lastBarOwned = -1;
  let lastBarBoard = -1;
  let cachedBarText = "";
  let cachedHintBoardIdx = -1;
  let cachedHintColor = -1;

  function isComfort() {
    return Boolean(getSettings?.()?.comfortMode);
  }

  function getAudioNow() {
    return Number.isFinite(audio?.currentTime) ? audio.currentTime : 0;
  }

  function computeLayout() {
    if (destroyed) return;
    const rect = container.getBoundingClientRect();
    viewW = Math.max(320, rect.width || window.innerWidth || WORLD_W);
    viewH = Math.max(480, rect.height || window.innerHeight || WORLD_H);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = `${viewW}px`;
    canvas.style.height = `${viewH}px`;

    scale = Math.min(viewW / WORLD_W, viewH / WORLD_H);
    offsetX = (viewW - WORLD_W * scale) * 0.5;
    offsetY = (viewH - WORLD_H * scale) * 0.5;
    canvasRect = rect;
    bgGrad = null;
    bgGradH = 0;
  }

  function clientToWorld(clientX, clientY) {
    const left = canvasRect ? canvasRect.left || 0 : 0;
    const top = canvasRect ? canvasRect.top || 0 : 0;
    tmpPt.x = (clientX - left - offsetX) / scale;
    tmpPt.y = (clientY - top - offsetY) / scale;
    return tmpPt;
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
    if (savedRun || engine.score <= 0) return false;
    savedRun = true;
    const prevBest = bestScore;
    const saved = recordGameResult("chroma-flood", {
      score: engine.score,
      combo: engine.bestStreak,
      rank: engine.score >= 4500 ? "S" : engine.score >= 2600 ? "A" : engine.score >= 1200 ? "B" : "C",
    });
    bestScore = Math.max(prevBest, saved?.record?.bestScore || engine.score);
    isNewBestRun = Boolean(saved?.isNewBest ?? engine.score > prevBest);
    onScoreSaved?.(saved);
    return isNewBestRun;
  }

  function showGameOver() {
    const isNewBest = persistScore() || isNewBestRun;
    if (isNewBest && !fanfarePlayed) {
      fanfarePlayed = true;
      audio?.playNewBestFanfare?.();
    }
    const s = engine.score;
    const rank = s >= 4500 ? "S" : s >= 2600 ? "A" : s >= 1200 ? "B" : "C";
    const dailyPrefix = hasDailySeed ? "每日同盤 · " : "";
    const recordPrefix = isNewBest ? "刷新紀錄！ · " : "";
    resultRankEl.textContent = rank;
    resultTitleEl.textContent = engine.boardsCleared > 0 ? `完成 ${engine.boardsCleared} 盤染域` : "步數耗盡";
    resultSubEl.textContent = `${dailyPrefix}${recordPrefix}最終覆蓋 ${engine.ownedCount}% · 按再來一局重新挑戰`;
    finalScoreEl.textContent = s.toLocaleString();
    finalBestEl.textContent = Math.max(bestScore, s).toLocaleString();
    finalBoardsEl.textContent = String(engine.boardsCleared);
    overlay.classList.remove("hidden");
    playAgainBtn.focus?.({ preventScroll: true });
  }

  function startNewRun() {
    if (destroyed) return;
    persistScore();
    savedRun = false;
    isNewBestRun = false;
    fanfarePlayed = false;
    lastFloodAudioMs = 0;
    pressedSwatch = -1;
    kbCursor = -1;
    toastText = "";
    toastTimer = 0;
    cachedHintBoardIdx = -1;
    cachedHintColor = -1;
    overlay.classList.add("hidden");
    engine.reset(resolveRunSeed());
    feel.reset();
    syncHud(true);
  }

  function playFloodAudio(captured, comfort) {
    if (!audio) return;
    const nowMs = performance.now();
    if (nowMs - lastFloodAudioMs < FLOOD_AUDIO_THROTTLE_MS) return;
    lastFloodAudioMs = nowMs;
    const audioNow = getAudioNow();
    const gain = comfort ? 0.08 : 0.11;
    const notes = Math.max(1, Math.min(4, Math.ceil(captured / 4)));
    const baseIdx = Math.min(PENTATONIC.length - notes, Math.max(0, Math.floor(engine.ownedCount / 14)));
    for (let i = 0; i < notes; i++) {
      const midi = PENTATONIC[baseIdx + i];
      audio.playLead?.(audioNow + i * 0.032, midi, 0.11, gain);
    }
  }

  function playClearAudio(comfort) {
    if (!audio) return;
    const audioNow = getAudioNow();
    const gain = comfort ? 0.08 : 0.11;
    for (let i = 0; i < CHORD_CLEAR.length; i++) {
      audio.playLead?.(audioNow + i * 0.045, CHORD_CLEAR[i], 0.24, gain);
    }
  }

  function playOverAudio(comfort) {
    if (!audio) return;
    const audioNow = getAudioNow();
    const gain = comfort ? 0.065 : 0.09;
    for (let i = 0; i < CHORD_OVER.length; i++) {
      audio.playLead?.(audioNow + i * 0.06, CHORD_OVER[i], 0.22, gain);
    }
  }

  function triggerColor(color) {
    if (engine.status === STATUS_CLEARED) {
      toastText = "";
      toastTimer = 0;
      pressedSwatch = -1;
      cachedHintBoardIdx = -1;
      cachedHintColor = -1;
      audio?.playUiClick?.(560);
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
        playFloodAudio(a, comfort);
        const sx = SWATCH_X + color * (SWATCH_W + SWATCH_GAP) + SWATCH_W * 0.5;
        const sy = SWATCH_Y + SWATCH_H * 0.5;
        feel.spawnBurst(sx, sy, comfort ? 6 : Math.min(18, 6 + a), palette[color].fill, 70, comfort ? 120 : 180, 4, comfort);
        if (a >= 8) {
          toastText = `+${a} 格擴散！`;
          toastTimer = 0.7;
          feel.spawnRing(BOARD_X + BOARD_PX * 0.5, BOARD_Y + BOARD_PX * 0.5, 18, comfort ? 48 : 84, palette[color].fill, 0.34, 4, comfort);
        }
      } else if (t === EVT_CLEAR) {
        playClearAudio(comfort);
        toastText = `全盤清空！+${a}`;
        toastTimer = 0.9;
        feel.spawnRing(BOARD_X + BOARD_PX * 0.5, BOARD_Y + BOARD_PX * 0.5, 22, comfort ? 70 : 135, palette[color].fill, 0.38, 4, comfort);
        feel.spawnBurst(BOARD_X + BOARD_PX * 0.5, BOARD_Y + BOARD_PX * 0.5, comfort ? 10 : 24, palette[color].fill, 90, comfort ? 150 : 230, 4, comfort);
      } else if (t === EVT_OVER) {
        playOverAudio(comfort);
        showGameOver();
      } else if (t === EVT_NOOP) {
        audio?.playUiClick?.(240);
      }
    }

    if (engine.status !== STATUS_OVER && bestScore > 0 && engine.score > bestScore && !fanfarePlayed) {
      fanfarePlayed = true;
      isNewBestRun = true;
      toastText = "突破紀錄！";
      toastTimer = 0.95;
      audio?.playNewBestFanfare?.();
      feel.spawnRing(BOARD_X + BOARD_PX * 0.5, BOARD_Y + BOARD_PX * 0.5, 24, comfort ? 76 : 140, palette[color].fill, 0.4, 4, comfort);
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
    if (e.button !== undefined && e.button !== 0) return;
    if (activePointerId !== null) return;
    if (e.target?.closest?.("[data-ui-control='1']")) return;
    if (e.cancelable) e.preventDefault();
    activePointerId = e.pointerId;
    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch (_) {
      // Ignore synthetic events without active pointer capture
    }

    const pt = clientToWorld(e.clientX, e.clientY);
    const sw = hitTestSwatch(pt.x, pt.y);
    if (sw >= 0) {
      pressedSwatch = sw;
      kbCursor = sw;
      triggerColor(sw);
      return;
    }

    const cellIdx = hitTestBoardCell(pt.x, pt.y);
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
      pressedSwatch = -1;
    }
  }

  function onKeyDown(e) {
    if (destroyed) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target;
    const tag = target?.tagName;
    if (
      target &&
      (target.isContentEditable ||
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target.closest?.("input, textarea, select"))
    ) {
      return;
    }

    const onUiControl = Boolean(target && (tag === "BUTTON" || target.closest?.("[data-ui-control='1']")));

    if (e.code === "KeyR") {
      if (e.repeat) return;
      e.preventDefault();
      startNewRun();
      return;
    }

    if (engine.status === STATUS_OVER) {
      if (e.code === "Enter" || e.code === "Space") {
        if (onUiControl) return;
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
      if (onUiControl) return;
      if (e.repeat) return;
      e.preventDefault();
      if (kbCursor < 0) {
        kbCursor = engine.getBestMoveColor();
        if (kbCursor < 0) kbCursor = 0;
      }
      triggerColor(kbCursor);
    }
  }

  function draw(nowSec, comfort) {
    const ui = comfort ? COMFORT_UI : VIVID_UI;
    const palette = comfort ? COMFORT_COLORS : VIVID_COLORS;

    if (!bgGrad || lastComfort !== comfort || bgGradH !== viewH) {
      lastComfort = comfort;
      bgGradH = viewH;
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

    // Draw 10x10 dual-coded tiles (batch lineCap/lineJoin once, zero per-tile save/restore)
    const curColor = engine.currentColor;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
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

    if (engine.ownedCount !== lastBarOwned || engine.boardsCleared !== lastBarBoard) {
      lastBarOwned = engine.ownedCount;
      lastBarBoard = engine.boardsCleared;
      cachedBarText = `${hasDailySeed ? "每日同盤 · " : ""}領地覆蓋 ${engine.ownedCount}%  ·  第 ${engine.boardsCleared + 1} 盤`;
    }
    ctx.fillStyle = ui.textMain;
    ctx.font = "700 12px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(cachedBarText, BAR_X + BAR_W * 0.5, BAR_Y + BAR_H * 0.5 + 0.5);

    // 5 bottom dual-coded swatch buttons (58x58px WCAG AAA); cache move-0 hint once per board
    let hintColor = -1;
    if (engine.movesUsed === 0 && engine.status === STATUS_PLAY) {
      if (cachedHintBoardIdx !== engine.boardIndex) {
        cachedHintBoardIdx = engine.boardIndex;
        cachedHintColor = engine.getBestMoveColor();
      }
      hintColor = cachedHintColor;
    }

    ctx.lineCap = "round";
    ctx.lineJoin = "round";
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
      ctx.fillText(KEY_LABELS[i], sx + SWATCH_W * 0.5, sy + lift + SWATCH_H - 4);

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

    const comfort = isComfort();
    const prevStatus = engine.status;
    engine.step(dt);
    feel.step(dt, comfort);
    if (toastTimer > 0) toastTimer = Math.max(0, toastTimer - dt);

    if (prevStatus === STATUS_CLEARED && engine.status === STATUS_PLAY) {
      cachedHintBoardIdx = -1;
      cachedHintColor = -1;
      syncHud(true);
    }

    draw(nowMs * 0.001, comfort);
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
      if (destroyed) return;
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      persistScore();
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
      activePointerId = null;
      pressedSwatch = -1;
      canvasRect = null;
      bgGrad = null;
      bgGradH = 0;
      feel.reset();
      container.innerHTML = "";
    },
  };
}
