/**
 * Dream 2.0 — GRID 2048 Cartridge (Classic 4x4 Sliding Number Merge)
 * Zero external dependencies, silky 110ms cubic slide interpolation,
 * 3-tier objective spawn/milestone curves (輕鬆／標準／挑戰), deterministic dailySeed wiring,
 * pentatonic ascending merge synth, high-contrast dual-coded tiles,
 * comfortMode softened palette, safe mobile swipe (24px threshold + diagonal guard),
 * and zero-pressure turn-based flow (no intrusive blur pause modal).
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  GRID_SIZE,
  CELL_COUNT,
  DIR_UP,
  DIR_RIGHT,
  DIR_DOWN,
  DIR_LEFT,
  EVT_MOVE,
  EVT_MERGE,
  EVT_WIN,
  EVT_GAME_OVER,
  EVT_INVALID,
  SLIDE_SEC,
  POP_SEC,
  SPAWN_SEC,
  TILE_LABELS,
  GRID_2048_MODES,
  GRID_2048_MODE_ORDER,
  normalizeGrid2048Mode,
  makeMulberry32,
  Grid2048Engine,
} from "./engine.js";

// Pentatonic MIDI ladder from C4 upwards for ascending merge satisfaction
const MERGE_PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84, 86, 88];
const CHORD_MILESTONE = [60, 64, 67, 71];
const CHORD_WIN = [60, 64, 67, 71, 74];
const CHORD_OVER = [57, 60, 64];

const SWIPE_THRESHOLD_PX = 24;
const DIAGONAL_DEADZONE_PX = 6;

// Vivid neon-slate palette (all text/bg pairs calibrated for high legibility)
const VIVID_STYLES = [
  { bg: "#171e30", fg: "#94a3b8", border: "rgba(148,163,184,0.16)" }, // 0 empty
  { bg: "#e2e8f0", fg: "#0f172a", border: "#cbd5e1" }, // 2
  { bg: "#cbd5e1", fg: "#0f172a", border: "#94a3b8" }, // 4
  { bg: "#38bdf8", fg: "#082f49", border: "#7dd3fc" }, // 8
  { bg: "#2dd4bf", fg: "#042f2e", border: "#5eead4" }, // 16
  { bg: "#4ade80", fg: "#052e16", border: "#86efac" }, // 32
  { bg: "#facc15", fg: "#422006", border: "#fde047" }, // 64
  { bg: "#fb923c", fg: "#431407", border: "#fdba74" }, // 128
  { bg: "#f472b6", fg: "#500724", border: "#f9a8d4" }, // 256
  { bg: "#c084fc", fg: "#2e1065", border: "#d8b4fe" }, // 512
  { bg: "#818cf8", fg: "#ffffff", border: "#a5b4fc" }, // 1024
  { bg: "#00f5d4", fg: "#042f2e", border: "#ffffff" }, // 2048
  { bg: "#ffd166", fg: "#1e1b4b", border: "#ffffff" }, // 4096+
];

// ComfortMode softened eye-care palette (lower saturation, warm dark surface)
const COMFORT_STYLES = [
  { bg: "#1a202c", fg: "#94a3b8", border: "rgba(148,163,184,0.14)" }, // 0 empty
  { bg: "#d6dce5", fg: "#1e293b", border: "#b8c2d1" }, // 2
  { bg: "#c3ccd9", fg: "#1e293b", border: "#9aa6b8" }, // 4
  { bg: "#7cb5d2", fg: "#0f172a", border: "#9ec9df" }, // 8
  { bg: "#6fb8ac", fg: "#0f172a", border: "#94ccc3" }, // 16
  { bg: "#82b98f", fg: "#0f172a", border: "#a5cea9" }, // 32
  { bg: "#d9c27a", fg: "#261b08", border: "#e6d49b" }, // 64
  { bg: "#d8a074", fg: "#291408", border: "#e5ba98" }, // 128
  { bg: "#cf8da9", fg: "#2a0e1b", border: "#dfa9bf" }, // 256
  { bg: "#ae93cf", fg: "#1f1135", border: "#c5b0de" }, // 512
  { bg: "#7f8ec7", fg: "#ffffff", border: "#a4b0db" }, // 1024
  { bg: "#6bc2b5", fg: "#0f172a", border: "#d6f5ef" }, // 2048
  { bg: "#d9c079", fg: "#1e1b4b", border: "#f5ebd0" }, // 4096+
];

function getTileStyle(exp, comfort) {
  const table = comfort ? COMFORT_STYLES : VIVID_STYLES;
  const idx = exp < table.length ? exp : table.length - 1;
  return table[idx];
}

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

export function mountGrid2048(container, { audio, dailySeed = null, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.className = "game-stage grid-2048-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
  canvas.style.touchAction = "none";
  canvas.setAttribute("aria-label", "霓虹 2048 GRID 2048 遊戲畫布");
  container.appendChild(canvas);
  const ctx = canvas.getContext("2d");

  const hasDailySeed = Number.isFinite(dailySeed);
  function resolveRunSeed() {
    if (hasDailySeed) return dailySeed >>> 0;
    return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
  }

  function readTierBest(mode) {
    const rec = loadState().records["grid-2048"];
    if (rec?.tracks?.[mode]?.bestScore != null) return rec.tracks[mode].bestScore;
    return mode === "standard" ? rec?.bestScore || 0 : 0;
  }

  let selectedMode = "standard";
  const initialBest = readTierBest(selectedMode);

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <button class="pill-btn" data-ui-control="1" id="g2048BackBtn" type="button" aria-label="返回大廳">← 大廳</button>
    <div class="bd-score-box" aria-live="polite">
      <div class="bd-score-val" id="g2048Score">0</div>
      <div class="bd-stems">
        <span class="on" id="g2048Best">最佳 ${initialBest.toLocaleString()}</span>
        <span class="on" id="g2048MaxTile">最大 2</span>
      </div>
    </div>
    <button class="pill-btn" data-ui-control="1" id="g2048RestartBtn" type="button" aria-label="重新開始">↻</button>
  `;
  container.appendChild(hud);

  const modeBar = document.createElement("div");
  modeBar.className = "pb-mode-bar";
  modeBar.setAttribute("role", "group");
  modeBar.setAttribute("aria-label", "選擇合併難度");
  modeBar.setAttribute("data-ui-control", "1");
  modeBar.innerHTML = GRID_2048_MODE_ORDER.map((id) => {
    const spec = GRID_2048_MODES[id];
    const active = id === selectedMode;
    return `<button type="button" class="pb-mode-btn${active ? " is-active" : ""}" data-mode="${id}" data-ui-control="1" aria-pressed="${active ? "true" : "false"}">${spec.label}</button>`;
  }).join("");
  container.appendChild(modeBar);

  const overlay = document.createElement("div");
  overlay.className = "bd-overlay hidden";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "對局彈窗");
  container.appendChild(overlay);

  const engine = new Grid2048Engine(makeMulberry32(resolveRunSeed()), { mode: selectedMode });
  const feel = new FeelKit(96, 16);

  const scoreEl = hud.querySelector("#g2048Score");
  const bestEl = hud.querySelector("#g2048Best");
  const maxTileEl = hud.querySelector("#g2048MaxTile");
  const backBtn = hud.querySelector("#g2048BackBtn");
  const restartBtn = hud.querySelector("#g2048RestartBtn");

  let rafId = 0;
  let lastFrameMs = 0;
  let destroyed = false;
  let resultShown = false;
  let winPromptShown = false;
  let scoreSaved = false;
  let bestScoreCache = initialBest;

  // HUD dirty-check cache (zero redundant DOM writes)
  let lastHudScore = -1;
  let lastHudBest = -1;
  let lastHudMaxTile = -1;

  // Cached layout geometry (updated only on resize)
  let viewW = 360;
  let viewH = 640;
  let dpr = 1;
  let boardX = 16;
  let boardY = 172;
  let boardSize = 328;
  let boardPad = 10;
  let cellGap = 10;
  let cellSize = 70;
  let cellRadius = 12;

  // Zero-GC single-pointer swipe state
  let activePointerId = -1;
  let swipeStartX = 0;
  let swipeStartY = 0;
  let swipeFired = false;

  // Cached background gradient
  let cachedBgGrad = null;
  let cachedBgComfort = null;
  let cachedBgH = 0;

  function resize() {
    const rect = container.getBoundingClientRect();
    viewW = Math.max(280, rect.width || window.innerWidth);
    viewH = Math.max(440, rect.height || window.innerHeight);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(viewW * dpr);
    canvas.height = Math.floor(viewH * dpr);

    // Safe portrait & desktop square board clearing #stageQuickControls (y <= 162) & .pb-mode-bar
    const sideMargin = Math.max(14, Math.min(viewW * 0.045, 28));
    const topSafe = 168;
    const bottomSafe = 44;
    const availW = viewW - sideMargin * 2;
    const availH = Math.max(220, viewH - topSafe - bottomSafe);
    boardSize = Math.floor(Math.min(availW, availH, 440));
    boardX = Math.floor((viewW - boardSize) * 0.5);
    boardY = Math.floor(topSafe + Math.max(0, (availH - boardSize) * 0.44));

    boardPad = Math.max(8, Math.round(boardSize * 0.03));
    cellGap = Math.max(7, Math.round(boardSize * 0.028));
    cellSize = (boardSize - boardPad * 2 - cellGap * (GRID_SIZE - 1)) / GRID_SIZE;
    cellRadius = Math.max(8, Math.round(cellSize * 0.16));
    cachedBgGrad = null;
  }

  function cellX(col) {
    return boardX + boardPad + col * (cellSize + cellGap);
  }

  function cellY(row) {
    return boardY + boardPad + row * (cellSize + cellGap);
  }

  function clearPointerState() {
    activePointerId = -1;
    swipeFired = false;
  }

  function updateHud() {
    const s = Math.floor(engine.score);
    if (s > bestScoreCache) bestScoreCache = s;
    if (s !== lastHudScore) {
      lastHudScore = s;
      scoreEl.textContent = s.toLocaleString();
    }
    if (bestScoreCache !== lastHudBest) {
      lastHudBest = bestScoreCache;
      bestEl.textContent = `最佳 ${bestScoreCache.toLocaleString()}`;
    }
    const mt = engine.getMaxTile();
    if (mt !== lastHudMaxTile) {
      lastHudMaxTile = mt;
      maxTileEl.textContent = `最大 ${mt || 2}`;
    }
  }

  function persistScore() {
    if (scoreSaved || engine.score <= 0) return null;
    scoreSaved = true;
    const summary = engine.getSummary();
    const saved = recordGameResult("grid-2048", {
      ...summary,
      trackId: engine.mode,
    });
    const tierBest = saved?.record?.tracks?.[engine.mode]?.bestScore ?? saved?.record?.bestScore ?? 0;
    if (tierBest > bestScoreCache) bestScoreCache = tierBest;
    if (onScoreSaved) {
      onScoreSaved(saved);
    } else if (saved?.isNewBest && audio?.ctx) {
      audio.playNewBestFanfare?.();
    }
    return { summary, saved };
  }

  function startNewRun() {
    audio?.unlock?.();
    persistScore();
    engine.reset(makeMulberry32(resolveRunSeed()));
    feel.reset();
    clearPointerState();
    resultShown = false;
    winPromptShown = false;
    scoreSaved = false;
    bestScoreCache = readTierBest(selectedMode);
    overlay.classList.add("hidden");
    lastHudScore = -1;
    lastHudBest = -1;
    lastHudMaxTile = -1;
    updateHud();
  }

  function onModeClick(e) {
    const btn = e.target.closest("button[data-mode]");
    if (!btn) return;
    btn.blur();
    const nextMode = normalizeGrid2048Mode(btn.dataset.mode);
    if (nextMode === selectedMode && engine.moves === 0 && !engine.gameOver) return;
    audio?.unlock?.();
    audio?.playUiClick?.(560);
    persistScore();
    selectedMode = nextMode;
    bestScoreCache = readTierBest(selectedMode);
    for (const b of modeBar.querySelectorAll("button[data-mode]")) {
      const isAct = b.dataset.mode === selectedMode;
      b.classList.toggle("is-active", isAct);
      b.setAttribute("aria-pressed", isAct ? "true" : "false");
    }
    engine.setMode(selectedMode, makeMulberry32(resolveRunSeed()));
    feel.reset();
    clearPointerState();
    resultShown = false;
    winPromptShown = false;
    scoreSaved = false;
    overlay.classList.add("hidden");
    lastHudScore = -1;
    lastHudBest = -1;
    lastHudMaxTile = -1;
    updateHud();
  }

  function showWinPrompt() {
    const targetTile = engine.targetTile;
    overlay.setAttribute("aria-label", `達成 ${targetTile} 里程碑`);
    overlay.classList.remove("hidden");
    overlay.innerHTML = `
      <div class="bd-card bd-results" data-ui-control="1">
        <div class="bd-rank-badge rank-S">${targetTile}</div>
        <h2 class="bd-title">達成 ${targetTile}！</h2>
        <div class="bd-big-score">${Math.floor(engine.score).toLocaleString()}</div>
        <div class="bd-actions">
          <button class="primary-cta" data-ui-control="1" id="g2048ContinueBtn" type="button">無盡續玩</button>
          <button class="secondary-cta" data-ui-control="1" id="g2048FinishBtn" type="button">立即結算</button>
        </div>
      </div>
    `;
    const continueBtn = overlay.querySelector("#g2048ContinueBtn");
    const finishBtn = overlay.querySelector("#g2048FinishBtn");
    continueBtn.addEventListener("click", (e) => {
      if (e.detail > 0) continueBtn.blur();
      audio?.playUiClick?.(760);
      engine.continueEndless();
      overlay.classList.add("hidden");
      clearPointerState();
    });
    finishBtn.addEventListener("click", (e) => {
      if (e.detail > 0) finishBtn.blur();
      audio?.playUiClick?.(580);
      engine.finishRun();
      handleEvents(engine.consumeEvents());
    });
    if (continueBtn && typeof continueBtn.focus === "function") {
      continueBtn.focus({ preventScroll: true });
    }
  }

  function showResults(summary, isNewBest) {
    overlay.setAttribute("aria-label", "對局結算");
    overlay.classList.remove("hidden");
    const tierBest = Math.max(readTierBest(selectedMode), summary.score);
    overlay.innerHTML = `
      <div class="bd-card bd-results" data-ui-control="1">
        <div class="bd-rank-badge rank-${summary.rank}">${summary.rank}</div>
        ${isNewBest ? '<div class="bd-new-best">NEW BEST! 刷新紀錄</div>' : ""}
        <h2 class="bd-title">霓虹 2048</h2>
        <div class="bd-big-score">${summary.score.toLocaleString()}</div>
        <div class="bd-stats-grid">
          <div><span>最大方塊</span><strong>${summary.maxTile}</strong></div>
          <div><span>總步數</span><strong>${summary.moves} 步</strong></div>
          <div><span>最高連併</span><strong>${summary.combo}</strong></div>
          <div><span>最高紀錄</span><strong>${tierBest.toLocaleString()}</strong></div>
        </div>
        <div class="bd-actions">
          <button class="primary-cta" data-ui-control="1" id="g2048PlayAgain" type="button">再玩一局</button>
          <button class="secondary-cta" data-ui-control="1" id="g2048ReturnHub" type="button">返回大廳</button>
        </div>
      </div>
    `;
    const playAgainBtn = overlay.querySelector("#g2048PlayAgain");
    const returnHubBtn = overlay.querySelector("#g2048ReturnHub");
    playAgainBtn.addEventListener("click", (e) => {
      if (e.detail > 0) playAgainBtn.blur();
      audio?.playUiClick?.(720);
      startNewRun();
    });
    returnHubBtn.addEventListener("click", (e) => {
      if (e.detail > 0) returnHubBtn.blur();
      audio?.playUiClick?.(520);
      persistScore();
      onExit?.();
    });
    if (playAgainBtn && typeof playAgainBtn.focus === "function") {
      playAgainBtn.focus({ preventScroll: true });
    }
  }

  function handleEvents(evt) {
    if (!evt) return;
    const comfort = Boolean(getSettings?.().comfortMode);
    const gainScale = comfort ? 0.74 : 1.0;
    const now = audio?.currentTime ?? 0;

    if (evt & EVT_INVALID) {
      if (audio?.ctx) audio.playHitFeedback("MISS");
      feel.vibrate(8, comfort);
      return;
    }

    if ((evt & EVT_MOVE) && !(evt & EVT_MERGE)) {
      if (audio?.ctx) audio.playUiClick(480);
    }

    if (evt & EVT_MERGE) {
      const count = Math.min(engine.lastMergeCount, 8);
      for (let i = 0; i < count; i++) {
        const idx = engine.lastMergeCells[i];
        const exp = engine.lastMergeExps[i];
        const col = idx & 3;
        const row = idx >> 2;
        const cx = cellX(col) + cellSize * 0.5;
        const cy = cellY(row) + cellSize * 0.5;
        const st = getTileStyle(exp, comfort);

        if (audio?.ctx) {
          const noteIdx = Math.min(
            MERGE_PENTATONIC.length - 1,
            Math.max(0, exp - 2 + Math.min(3, i))
          );
          audio.playLead(now + i * 0.038, MERGE_PENTATONIC[noteIdx], 0.15, 0.2 * gainScale);
        }

        if (exp >= 5) {
          feel.spawnBurst(cx, cy, comfort ? 4 : Math.min(14, 4 + exp), st.bg, 60, 210, 3.5, comfort);
          feel.spawnRing(cx, cy, cellSize * 0.3, cellSize * 0.85, st.bg, 0.3, 3, comfort);
        }
      }

      if (engine.lastMaxMergedExp >= 8) {
        if (audio?.ctx) audio.playChord(now, CHORD_MILESTONE, 0.42, 0.16 * gainScale);
        feel.addShake(0.28, comfort);
        feel.vibrate(14, comfort);
      } else {
        feel.addShake(0.1, comfort);
        feel.vibrate(6, comfort);
      }
    }

    if ((evt & EVT_WIN) && !winPromptShown) {
      winPromptShown = true;
      if (audio?.ctx) audio.playChord(now, CHORD_WIN, 0.55, 0.2 * gainScale, true);
      feel.spawnRing(
        boardX + boardSize * 0.5,
        boardY + boardSize * 0.5,
        boardSize * 0.15,
        boardSize * 0.65,
        comfort ? "#6bc2b5" : "#00f5d4",
        0.5,
        4,
        comfort
      );
      if (!(evt & EVT_GAME_OVER)) {
        showWinPrompt();
      }
    }

    if ((evt & EVT_GAME_OVER) && !resultShown) {
      resultShown = true;
      clearPointerState();
      const persisted = persistScore();
      const summary = persisted?.summary ?? engine.getSummary();
      const isNewBest = Boolean(persisted?.saved?.isNewBest || persisted?.saved?.isTrackBest);
      if (audio?.ctx && !isNewBest) {
        audio.playChord(now, CHORD_OVER, 0.42, 0.16 * gainScale);
      }
      showResults(summary, isNewBest);
    }

    updateHud();
  }

  function triggerDirection(dir) {
    if (destroyed || !overlay.classList.contains("hidden")) return;
    audio?.unlock?.();
    engine.move(dir);
    handleEvents(engine.consumeEvents());
  }

  // Pointer swipe handlers (24px threshold + 6px diagonal deadzone)
  function onPointerDown(e) {
    if (destroyed) return;
    if (e.target && e.target.closest && e.target.closest("[data-ui-control]")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (!overlay.classList.contains("hidden")) return;
    if (activePointerId !== -1) return;

    if (e.cancelable) e.preventDefault();
    activePointerId = e.pointerId;
    swipeStartX = e.clientX;
    swipeStartY = e.clientY;
    swipeFired = false;
    if (typeof canvas.setPointerCapture === "function") {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic or detached pointer
      }
    }
  }

  function onPointerMove(e) {
    if (destroyed || e.pointerId !== activePointerId || swipeFired) return;
    const dx = e.clientX - swipeStartX;
    const dy = e.clientY - swipeStartY;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    if (Math.max(ax, ay) < SWIPE_THRESHOLD_PX) return;
    if (Math.abs(ax - ay) < DIAGONAL_DEADZONE_PX) return;

    swipeFired = true;
    if (ax > ay) {
      triggerDirection(dx > 0 ? DIR_RIGHT : DIR_LEFT);
    } else {
      triggerDirection(dy > 0 ? DIR_DOWN : DIR_UP);
    }
  }

  function onPointerEnd(e) {
    if (!e || e.pointerId === activePointerId) {
      clearPointerState();
    }
  }

  function onKeyDown(e) {
    if (destroyed) return;
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    const target = e.target;
    const active = document.activeElement;
    const isInteractive = (el) =>
      Boolean(
        el &&
          (el.tagName === "INPUT" ||
            el.tagName === "TEXTAREA" ||
            el.tagName === "SELECT" ||
            el.tagName === "BUTTON" ||
            el.isContentEditable ||
            (typeof el.closest === "function" && el.closest("[data-ui-control]")))
      );
    if (isInteractive(target) || isInteractive(active)) {
      return;
    }
    if (!overlay.classList.contains("hidden")) return;

    let dir = -1;
    if (e.code === "ArrowUp" || e.code === "KeyW") dir = DIR_UP;
    else if (e.code === "ArrowRight" || e.code === "KeyD") dir = DIR_RIGHT;
    else if (e.code === "ArrowDown" || e.code === "KeyS") dir = DIR_DOWN;
    else if (e.code === "ArrowLeft" || e.code === "KeyA") dir = DIR_LEFT;

    if (dir !== -1) {
      e.preventDefault();
      triggerDirection(dir);
    }
  }

  // Zero-pressure turn-based cartridge: blur/visibilitychange never opens a pause modal;
  // it only resets active swipe pointer and frame delta so returning is seamless.
  function onVisibilityOrBlur() {
    clearPointerState();
    lastFrameMs = 0;
  }

  function drawTile(x, y, size, exp, scale, alpha, comfort) {
    if (exp <= 0 || scale <= 0.01) return;
    const st = getTileStyle(exp, comfort);
    const label = exp < TILE_LABELS.length ? TILE_LABELS[exp] : String(1 << exp);

    ctx.save();
    if (alpha < 0.999) ctx.globalAlpha = alpha;
    const cx = x + size * 0.5;
    const cy = y + size * 0.5;
    if (Math.abs(scale - 1) > 0.001) {
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);
      ctx.translate(-cx, -cy);
    }

    drawRoundedRect(ctx, x, y, size, size, cellRadius);
    ctx.fillStyle = st.bg;
    ctx.fill();

    ctx.lineWidth = exp >= 11 ? 2.5 : 1.5;
    ctx.strokeStyle = st.border;
    ctx.stroke();

    // Subtle geometric tier pip in top-right corner for dual-coded visual hierarchy
    if (exp >= 7) {
      ctx.fillStyle = st.fg;
      ctx.globalAlpha = alpha * 0.32;
      ctx.beginPath();
      ctx.arc(x + size - 10, y + 10, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = alpha;
    }

    // Responsive font size by digit count
    const digits = label.length;
    const fontScale = digits <= 2 ? 0.44 : digits === 3 ? 0.36 : digits === 4 ? 0.29 : 0.23;
    const fontPx = Math.max(14, Math.floor(size * fontScale));
    ctx.font = `800 ${fontPx}px system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.fillStyle = st.fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, cx, cy + 1);
    ctx.restore();
  }

  function render() {
    const comfort = Boolean(getSettings?.().comfortMode);
    ctx.save();
    ctx.scale(dpr, dpr);

    // Cached vertical background gradient
    if (!cachedBgGrad || cachedBgComfort !== comfort || cachedBgH !== viewH) {
      cachedBgComfort = comfort;
      cachedBgH = viewH;
      const g = ctx.createLinearGradient(0, 0, 0, viewH);
      if (comfort) {
        g.addColorStop(0, "#10151f");
        g.addColorStop(1, "#161d29");
      } else {
        g.addColorStop(0, "#0b1020");
        g.addColorStop(1, "#121933");
      }
      cachedBgGrad = g;
    }
    ctx.fillStyle = cachedBgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    // Subtle invalid-swipe nudge offset
    let nudgeX = 0;
    let nudgeY = 0;
    if (engine.invalidShakeTimer > 0) {
      const mag = Math.sin((engine.invalidShakeTimer / 0.14) * Math.PI) * (comfort ? 2.5 : 5.5);
      if (engine.lastInvalidDir === DIR_LEFT) nudgeX = -mag;
      else if (engine.lastInvalidDir === DIR_RIGHT) nudgeX = mag;
      else if (engine.lastInvalidDir === DIR_UP) nudgeY = -mag;
      else if (engine.lastInvalidDir === DIR_DOWN) nudgeY = mag;
    }

    ctx.translate(feel.shakeX + nudgeX, feel.shakeY + nudgeY);

    // Board frame
    drawRoundedRect(ctx, boardX, boardY, boardSize, boardSize, cellRadius + 6);
    ctx.fillStyle = comfort ? "#131924" : "#0e1526";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle =
      engine.getEmptyCount() <= 2
        ? comfort
          ? "rgba(216,160,116,0.45)"
          : "rgba(251,146,60,0.58)"
        : "rgba(148,163,184,0.22)";
    ctx.stroke();

    // Empty cell slots
    const emptyStyle = getTileStyle(0, comfort);
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const x = cellX(c);
        const y = cellY(r);
        drawRoundedRect(ctx, x, y, cellSize, cellSize, cellRadius);
        ctx.fillStyle = emptyStyle.bg;
        ctx.fill();
      }
    }

    // Active tiles: either interpolating slide or resting/popping/spawning
    if (engine.slideTimer > 0 && engine.animCount > 0) {
      const rawT = 1 - engine.slideTimer / SLIDE_SEC;
      const easeT = 1 - (1 - rawT) * (1 - rawT) * (1 - rawT); // cubic ease-out
      for (let i = 0; i < engine.animCount; i++) {
        const fx = cellX(engine.animFromCol[i]);
        const fy = cellY(engine.animFromRow[i]);
        const tx = cellX(engine.animToCol[i]);
        const ty = cellY(engine.animToRow[i]);
        const x = fx + (tx - fx) * easeT;
        const y = fy + (ty - fy) * easeT;
        drawTile(x, y, cellSize, engine.animExp[i], 1, 1, comfort);
      }
    } else {
      for (let i = 0; i < CELL_COUNT; i++) {
        const exp = engine.grid[i];
        if (exp <= 0) continue;
        const row = i >> 2;
        const col = i & 3;
        let scale = 1;
        let alpha = 1;
        const popT = engine.cellPopTimer[i];
        const spawnT = engine.cellSpawnTimer[i];
        if (popT > 0) {
          const p = 1 - popT / POP_SEC;
          const amp = comfort ? 0.055 : 0.15;
          scale = 1 + Math.sin(p * Math.PI) * amp;
        } else if (spawnT > 0) {
          const p = 1 - spawnT / SPAWN_SEC;
          scale = 0.55 + 0.45 * (1 - (1 - p) * (1 - p));
          alpha = Math.min(1, p * 1.4);
        }
        drawTile(cellX(col), cellY(row), cellSize, exp, scale, alpha, comfort);
      }
    }

    // Subtle footer hint (no text wall, 3-second clarity)
    const hintY = Math.min(viewH - 18, boardY + boardSize + 26);
    ctx.font = "600 12px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillStyle = "rgba(148,163,184,0.68)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("滑動或方向鍵 / WASD 合併相同數字", viewW * 0.5, hintY);

    feel.render(ctx);
    ctx.restore();
  }

  function frame(nowMs) {
    if (destroyed) return;
    if (!lastFrameMs) lastFrameMs = nowMs;
    const rawDt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    const comfort = Boolean(getSettings?.().comfortMode);
    engine.step(rawDt);
    feel.step(rawDt, comfort);
    render();
    rafId = requestAnimationFrame(frame);
  }

  backBtn.addEventListener("click", (e) => {
    if (e.detail > 0) backBtn.blur();
    audio?.playUiClick?.(520);
    persistScore();
    onExit?.();
  });

  restartBtn.addEventListener("click", (e) => {
    if (e.detail > 0) restartBtn.blur();
    audio?.playUiClick?.(680);
    startNewRun();
  });

  modeBar.addEventListener("click", onModeClick);
  canvas.addEventListener("pointerdown", onPointerDown, { passive: false });
  canvas.addEventListener("lostpointercapture", onPointerEnd);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerEnd);
  window.addEventListener("pointercancel", onPointerEnd);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("resize", resize);
  window.addEventListener("blur", onVisibilityOrBlur);
  document.addEventListener("visibilitychange", onVisibilityOrBlur);

  resize();
  updateHud();
  rafId = requestAnimationFrame(frame);

  return function destroy() {
    destroyed = true;
    cancelAnimationFrame(rafId);
    persistScore();
    modeBar.removeEventListener("click", onModeClick);
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("lostpointercapture", onPointerEnd);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerEnd);
    window.removeEventListener("pointercancel", onPointerEnd);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("resize", resize);
    window.removeEventListener("blur", onVisibilityOrBlur);
    document.removeEventListener("visibilitychange", onVisibilityOrBlur);
    cachedBgGrad = null;
    container.innerHTML = "";
  };
}
