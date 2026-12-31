/**
 * Dream 2.0 — NEON SNAKE Cartridge (Classic 60/120Hz Smooth-Glide Arcade Snake)
 * Zero external dependencies, continuous rounded-polyline 60/120Hz interpolation,
 * 3-tier objective speed curves (輕鬆／標準／挑戰), deterministic dailySeed wiring,
 * first-input start (zero spawn-death), continuous L-swipe mobile control + WASD/Arrows,
 * 2-slot direction buffer, pentatonic eat audio, dual-coded diamond food & directional eyes,
 * comfortMode softened palette, and Test 58 real-time auto-pause on blur/visibilitychange.
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  GRID_SIZE,
  DIR_UP,
  DIR_RIGHT,
  DIR_DOWN,
  DIR_LEFT,
  EVT_EAT,
  EVT_CRASH,
  EVT_WIN,
  EVT_GAME_OVER,
  NEON_SNAKE_MODES,
  NEON_SNAKE_MODE_ORDER,
  normalizeNeonSnakeMode,
  makeMulberry32,
  NeonSnakeEngine,
} from "./engine.js";

const PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84];
const CHORD_MILESTONE = [60, 64, 67, 71];
const CHORD_WIN = [60, 64, 67, 71, 74];
const CHORD_OVER = [55, 58, 62];

const SWIPE_THRESHOLD_PX = 20;
const DIAGONAL_DEADZONE_PX = 5;

export function mountNeonSnake(container, { audio, dailySeed = null, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.className = "game-stage neon-snake-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
  canvas.style.touchAction = "none";
  canvas.setAttribute("aria-label", "霓虹貪吃蛇 NEON SNAKE 遊戲畫布");
  container.appendChild(canvas);
  const ctx = canvas.getContext("2d");

  const hasDailySeed = Number.isFinite(dailySeed);
  function resolveRunSeed() {
    if (hasDailySeed) return dailySeed >>> 0;
    return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
  }

  function readTierBest(mode) {
    const rec = loadState().records["neon-snake"];
    if (rec?.tracks?.[mode]?.bestScore != null) return rec.tracks[mode].bestScore;
    return mode === "standard" ? rec?.bestScore || 0 : 0;
  }

  let selectedMode = "standard";
  const initialBest = readTierBest(selectedMode);

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <button class="pill-btn" data-ui-control="1" id="nsBackBtn" type="button" aria-label="返回大廳">← 大廳</button>
    <div class="bd-score-box" aria-live="polite">
      <div class="bd-score-val" id="nsScore">0</div>
      <div class="bd-stems">
        <span class="on" id="nsLength">長度 3</span>
        <span class="on" id="nsBest">最佳 ${initialBest.toLocaleString()}</span>
      </div>
    </div>
    <button class="pill-btn" data-ui-control="1" id="nsRestartBtn" type="button" aria-label="重新開始">↻</button>
  `;
  container.appendChild(hud);

  const modeBar = document.createElement("div");
  modeBar.className = "pb-mode-bar";
  modeBar.setAttribute("role", "group");
  modeBar.setAttribute("aria-label", "選擇蛇行節奏");
  modeBar.setAttribute("data-ui-control", "1");
  modeBar.innerHTML = NEON_SNAKE_MODE_ORDER.map((id) => {
    const spec = NEON_SNAKE_MODES[id];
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

  const engine = new NeonSnakeEngine(makeMulberry32(resolveRunSeed()), { mode: selectedMode });
  const feel = new FeelKit(100, 16);

  const scoreEl = hud.querySelector("#nsScore");
  const lengthEl = hud.querySelector("#nsLength");
  const bestEl = hud.querySelector("#nsBest");
  const backBtn = hud.querySelector("#nsBackBtn");
  const restartBtn = hud.querySelector("#nsRestartBtn");

  let rafId = 0;
  let lastFrameMs = 0;
  let elapsedSec = 0;
  let destroyed = false;
  let resultShown = false;
  let scoreSaved = false;
  let bestScoreCache = initialBest;

  // HUD dirty-check cache
  let lastHudScore = -1;
  let lastHudLength = -1;
  let lastHudBest = -1;

  // Layout cache
  let viewW = 360;
  let viewH = 640;
  let dpr = 1;
  let boardX = 16;
  let boardY = 172;
  let boardSize = 328;
  let cellSize = 20.5;

  // Continuous single-pointer L-swipe state
  let activePointerId = -1;
  let swipeOriginX = 0;
  let swipeOriginY = 0;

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

    // Clear #stageQuickControls (y <= 162) & .pb-mode-bar on 360x640 portrait
    const sideMargin = Math.max(14, Math.min(viewW * 0.045, 28));
    const topSafe = 168;
    const bottomSafe = 44;
    const availW = viewW - sideMargin * 2;
    const availH = Math.max(220, viewH - topSafe - bottomSafe);
    boardSize = Math.floor(Math.min(availW, availH, 448));
    boardX = Math.floor((viewW - boardSize) * 0.5);
    boardY = Math.floor(topSafe + Math.max(0, (availH - boardSize) * 0.44));
    cellSize = boardSize / GRID_SIZE;
    cachedBgGrad = null;
  }

  function clearPointerState() {
    activePointerId = -1;
  }

  function updateHud() {
    const s = Math.floor(engine.score);
    if (s > bestScoreCache) bestScoreCache = s;
    if (s !== lastHudScore) {
      lastHudScore = s;
      scoreEl.textContent = s.toLocaleString();
    }
    if (engine.length !== lastHudLength) {
      lastHudLength = engine.length;
      lengthEl.textContent = `長度 ${engine.length}`;
    }
    if (bestScoreCache !== lastHudBest) {
      lastHudBest = bestScoreCache;
      bestEl.textContent = `最佳 ${bestScoreCache.toLocaleString()}`;
    }
  }

  function persistScore() {
    if (scoreSaved || engine.score <= 0) return null;
    scoreSaved = true;
    const summary = engine.getSummary();
    const saved = recordGameResult("neon-snake", {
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

  function renderPauseOverlay() {
    overlay.setAttribute("aria-label", "遊戲暫停");
    overlay.classList.remove("hidden");
    overlay.innerHTML = `
      <div class="bd-card bd-results" data-ui-control="1">
        <div class="bd-rank-badge rank-A">⏸</div>
        <h2 class="bd-title">遊戲已暫停</h2>
        <div class="bd-big-score">${Math.floor(engine.score).toLocaleString()}</div>
        <div class="bd-actions">
          <button class="primary-cta" data-ui-control="1" id="nsResumeBtn" type="button">▶ 繼續前進</button>
          <button class="secondary-cta" data-ui-control="1" id="nsPauseRestartBtn" type="button">↻ 重來</button>
          <button class="secondary-cta" data-ui-control="1" id="nsPauseExitBtn" type="button">← 大廳</button>
        </div>
      </div>
    `;
    const resumeBtn = overlay.querySelector("#nsResumeBtn");
    const pauseRestartBtn = overlay.querySelector("#nsPauseRestartBtn");
    const pauseExitBtn = overlay.querySelector("#nsPauseExitBtn");

    resumeBtn.addEventListener("click", (e) => {
      if (e.detail > 0) resumeBtn.blur();
      audio?.playUiClick?.(720);
      setPaused(false);
    });
    pauseRestartBtn.addEventListener("click", (e) => {
      if (e.detail > 0) pauseRestartBtn.blur();
      audio?.playUiClick?.(660);
      startNewRun();
    });
    pauseExitBtn.addEventListener("click", (e) => {
      if (e.detail > 0) pauseExitBtn.blur();
      audio?.playUiClick?.(520);
      persistScore();
      onExit?.();
    });
    if (resumeBtn && typeof resumeBtn.focus === "function") {
      resumeBtn.focus({ preventScroll: true });
    }
  }

  function setPaused(nextPaused) {
    if (engine.gameOver) return false;
    const target = Boolean(nextPaused);
    if (target && engine.waitingForInput) {
      clearPointerState();
      return false;
    }
    if (engine.paused === target) return engine.paused;

    if (target) {
      engine.setPaused(true);
      clearPointerState();
      renderPauseOverlay();
    } else {
      engine.setPaused(false);
      overlay.classList.add("hidden");
      lastFrameMs = 0;
    }
    return engine.paused;
  }

  function startNewRun() {
    audio?.unlock?.();
    persistScore();
    engine.reset(makeMulberry32(resolveRunSeed()));
    feel.reset();
    clearPointerState();
    resultShown = false;
    scoreSaved = false;
    bestScoreCache = readTierBest(selectedMode);
    lastFrameMs = 0;
    overlay.classList.add("hidden");
    lastHudScore = -1;
    lastHudLength = -1;
    lastHudBest = -1;
    updateHud();
  }

  function onModeClick(e) {
    const btn = e.target.closest("button[data-mode]");
    if (!btn) return;
    btn.blur();
    const nextMode = normalizeNeonSnakeMode(btn.dataset.mode);
    if (nextMode === selectedMode && engine.waitingForInput && !engine.gameOver) return;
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
    scoreSaved = false;
    lastFrameMs = 0;
    overlay.classList.add("hidden");
    lastHudScore = -1;
    lastHudLength = -1;
    lastHudBest = -1;
    updateHud();
  }

  function showResults(summary, isNewBest) {
    overlay.setAttribute("aria-label", "對局結算");
    overlay.classList.remove("hidden");
    const tierBest = Math.max(readTierBest(selectedMode), summary.score);
    overlay.innerHTML = `
      <div class="bd-card bd-results" data-ui-control="1">
        <div class="bd-rank-badge rank-${summary.rank}">${summary.rank}</div>
        ${isNewBest ? '<div class="bd-new-best">NEW BEST! 刷新紀錄</div>' : ""}
        <h2 class="bd-title">${summary.won ? "滿盤制霸！" : "霓虹貪吃蛇"}</h2>
        <div class="bd-big-score">${summary.score.toLocaleString()}</div>
        <div class="bd-stats-grid">
          <div><span>最終長度</span><strong>${summary.length}</strong></div>
          <div><span>吃下能量</span><strong>${summary.eaten} 顆</strong></div>
          <div><span>評價等級</span><strong>${summary.rank}</strong></div>
          <div><span>最高紀錄</span><strong>${tierBest.toLocaleString()}</strong></div>
        </div>
        <div class="bd-actions">
          <button class="primary-cta" data-ui-control="1" id="nsPlayAgain" type="button">再玩一局</button>
          <button class="secondary-cta" data-ui-control="1" id="nsReturnHub" type="button">返回大廳</button>
        </div>
      </div>
    `;
    const playAgainBtn = overlay.querySelector("#nsPlayAgain");
    const returnHubBtn = overlay.querySelector("#nsReturnHub");
    playAgainBtn.addEventListener("click", (e) => {
      if (e.detail > 0) playAgainBtn.blur();
      audio?.playUiClick?.(720);
      startNewRun();
    });
    returnHubBtn.addEventListener("click", (e) => {
      if (e.detail > 0) returnHubBtn.blur();
      audio?.playUiClick?.(520);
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

    if (evt & EVT_EAT) {
      const hx = boardX + (engine.segX[0] + 0.5) * cellSize;
      const hy = boardY + (engine.segY[0] + 0.5) * cellSize;
      const burstColor = comfort ? "#d9c27a" : "#ffd166";
      feel.spawnBurst(hx, hy, comfort ? 5 : 12, burstColor, 70, 220, 3.5, comfort);
      feel.spawnRing(hx, hy, cellSize * 0.35, cellSize * 1.9, burstColor, 0.32, 3, comfort);
      feel.addShake(0.12, comfort);
      feel.vibrate(8, comfort);

      if (audio?.ctx) {
        const midi = PENTATONIC[(engine.eaten - 1) % PENTATONIC.length];
        audio.playLead(now, midi, 0.14, 0.22 * gainScale);
        if (engine.eaten % 5 === 0) {
          audio.playChord(now, CHORD_MILESTONE, 0.36, 0.15 * gainScale);
        }
      }
    }

    if (evt & EVT_CRASH) {
      const hx = boardX + (engine.segX[0] + 0.5) * cellSize;
      const hy = boardY + (engine.segY[0] + 0.5) * cellSize;
      const crashColor = comfort ? "#cf8da9" : "#ff6b9d";
      feel.spawnBurst(hx, hy, comfort ? 8 : 18, crashColor, 80, 260, 4, comfort);
      feel.spawnRing(hx, hy, cellSize * 0.4, cellSize * 2.4, crashColor, 0.38, 3.5, comfort);
      feel.addShake(0.42, comfort);
      feel.vibrate([22, 30, 22], comfort);
      if (audio?.ctx) {
        audio.playKick(now, 0.55 * gainScale);
        audio.playHitFeedback("MISS");
      }
    }

    if ((evt & EVT_GAME_OVER) && !resultShown) {
      resultShown = true;
      clearPointerState();
      const persisted = persistScore();
      const summary = persisted?.summary ?? engine.getSummary();
      const isNewBest = Boolean(persisted?.saved?.isNewBest || persisted?.saved?.isTrackBest);
      if (audio?.ctx && !isNewBest) {
        if (evt & EVT_WIN) {
          audio.playChord(now, CHORD_WIN, 0.55, 0.2 * gainScale, true);
        } else {
          audio.playChord(now, CHORD_OVER, 0.4, 0.14 * gainScale);
        }
      }
      showResults(summary, isNewBest);
    }

    updateHud();
  }

  function submitDirection(dir) {
    if (destroyed || engine.gameOver || engine.paused) return;
    audio?.unlock?.();
    engine.queueDirection(dir);
  }

  // Continuous single-pointer L-swipe (origin resets on every triggered turn)
  function onPointerDown(e) {
    if (destroyed) return;
    if (e.target && e.target.closest && e.target.closest("[data-ui-control]")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (engine.gameOver || engine.paused) return;
    if (activePointerId !== -1) return;

    if (e.cancelable) e.preventDefault();
    audio?.unlock?.();
    activePointerId = e.pointerId;
    swipeOriginX = e.clientX;
    swipeOriginY = e.clientY;
    if (typeof canvas.setPointerCapture === "function") {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic pointer
      }
    }
  }

  function onPointerMove(e) {
    if (destroyed || e.pointerId !== activePointerId) return;
    const dx = e.clientX - swipeOriginX;
    const dy = e.clientY - swipeOriginY;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    if (Math.max(ax, ay) < SWIPE_THRESHOLD_PX) return;
    if (Math.abs(ax - ay) < DIAGONAL_DEADZONE_PX) return;

    if (ax > ay) {
      submitDirection(dx > 0 ? DIR_RIGHT : DIR_LEFT);
    } else {
      submitDirection(dy > 0 ? DIR_DOWN : DIR_UP);
    }
    // Reset origin so continuous single-finger L-turns register seamlessly
    swipeOriginX = e.clientX;
    swipeOriginY = e.clientY;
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
    if (e.code !== "Escape" && (isInteractive(target) || isInteractive(active))) {
      return;
    }

    if (e.code === "Escape" || e.code === "KeyP") {
      if (!engine.gameOver && !engine.waitingForInput) {
        e.preventDefault();
        setPaused(!engine.paused);
      }
      return;
    }

    if (engine.gameOver || engine.paused) return;

    let dir = -1;
    if (e.code === "ArrowUp" || e.code === "KeyW") dir = DIR_UP;
    else if (e.code === "ArrowRight" || e.code === "KeyD") dir = DIR_RIGHT;
    else if (e.code === "ArrowDown" || e.code === "KeyS") dir = DIR_DOWN;
    else if (e.code === "ArrowLeft" || e.code === "KeyA") dir = DIR_LEFT;

    if (dir !== -1) {
      e.preventDefault();
      submitDirection(dir);
    }
  }

  // Test 58 real-time auto-pause: blur + visibilitychange pause idempotently, focus never auto-resumes
  function onVisibilityChange() {
    if (document.hidden) {
      setPaused(true);
    }
  }

  function onWindowBlur() {
    setPaused(true);
  }

  function render() {
    const comfort = Boolean(getSettings?.().comfortMode);
    ctx.save();
    ctx.scale(dpr, dpr);

    // Cached vertical gradient
    if (!cachedBgGrad || cachedBgComfort !== comfort || cachedBgH !== viewH) {
      cachedBgComfort = comfort;
      cachedBgH = viewH;
      const g = ctx.createLinearGradient(0, 0, 0, viewH);
      if (comfort) {
        g.addColorStop(0, "#10161e");
        g.addColorStop(1, "#16202a");
      } else {
        g.addColorStop(0, "#090f1d");
        g.addColorStop(1, "#0f1a2e");
      }
      cachedBgGrad = g;
    }
    ctx.fillStyle = cachedBgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.translate(feel.shakeX, feel.shakeY);

    // Board frame
    ctx.fillStyle = comfort ? "#131b24" : "#0b1324";
    ctx.fillRect(boardX, boardY, boardSize, boardSize);
    ctx.lineWidth = 2;
    ctx.strokeStyle = comfort ? "rgba(124,181,210,0.34)" : "rgba(0,245,212,0.42)";
    ctx.strokeRect(boardX, boardY, boardSize, boardSize);

    // Subtle batched grid lines (zero-GC single path)
    ctx.beginPath();
    ctx.strokeStyle = comfort ? "rgba(148,163,184,0.06)" : "rgba(148,163,184,0.08)";
    ctx.lineWidth = 1;
    for (let i = 1; i < GRID_SIZE; i++) {
      const gx = boardX + i * cellSize;
      const gy = boardY + i * cellSize;
      ctx.moveTo(gx, boardY);
      ctx.lineTo(gx, boardY + boardSize);
      ctx.moveTo(boardX, gy);
      ctx.lineTo(boardX + boardSize, gy);
    }
    ctx.stroke();

    // Dual-coded diamond energy food (distinct shape + glow, zero harsh strobe)
    if (engine.foodX >= 0 && engine.foodY >= 0) {
      const fx = boardX + (engine.foodX + 0.5) * cellSize;
      const fy = boardY + (engine.foodY + 0.5) * cellSize;
      const pulse = comfort ? 1.0 : 1.0 + Math.sin(elapsedSec * 5.2) * 0.09;
      const r = cellSize * 0.38 * pulse;

      ctx.save();
      ctx.translate(fx, fy);
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r, 0);
      ctx.closePath();
      ctx.fillStyle = comfort ? "#d9c27a" : "#ffd166";
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = comfort ? "#f5ebd0" : "#ffffff";
      ctx.stroke();
      ctx.restore();
    }

    // Smooth 60/120Hz interpolated continuous rounded polyline snake body
    const alpha = engine.getInterpAlpha();
    const len = engine.length;
    const headX =
      boardX + (engine.prevX[0] + (engine.segX[0] - engine.prevX[0]) * alpha + 0.5) * cellSize;
    const headY =
      boardY + (engine.prevY[0] + (engine.segY[0] - engine.prevY[0]) * alpha + 0.5) * cellSize;

    const tailIdx = len - 1;
    const tailX =
      boardX +
      (engine.prevX[tailIdx] + (engine.segX[tailIdx] - engine.prevX[tailIdx]) * alpha + 0.5) *
        cellSize;
    const tailY =
      boardY +
      (engine.prevY[tailIdx] + (engine.segY[tailIdx] - engine.prevY[tailIdx]) * alpha + 0.5) *
        cellSize;

    // Outer body stroke
    ctx.beginPath();
    ctx.moveTo(headX, headY);
    for (let i = 1; i < len - 1; i++) {
      const mx = boardX + (engine.segX[i] + 0.5) * cellSize;
      const my = boardY + (engine.segY[i] + 0.5) * cellSize;
      ctx.lineTo(mx, my);
    }
    ctx.lineTo(tailX, tailY);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(8, cellSize * 0.72);
    ctx.strokeStyle = comfort ? "#5ca99c" : "#00e5c3";
    ctx.stroke();

    // Inner core highlight
    ctx.lineWidth = Math.max(3, cellSize * 0.28);
    ctx.strokeStyle = comfort ? "#96cec4" : "#80ffea";
    ctx.stroke();

    // Energy wave pulse traveling head -> tail on eat
    if (engine.wavePos >= 0) {
      const wi = Math.floor(engine.wavePos);
      if (wi >= 0 && wi < len) {
        const wx =
          wi === 0
            ? headX
            : wi === tailIdx
              ? tailX
              : boardX + (engine.segX[wi] + 0.5) * cellSize;
        const wy =
          wi === 0
            ? headY
            : wi === tailIdx
              ? tailY
              : boardY + (engine.segY[wi] + 0.5) * cellSize;
        ctx.beginPath();
        ctx.arc(wx, wy, cellSize * 0.44, 0, Math.PI * 2);
        ctx.fillStyle = comfort ? "rgba(217,194,122,0.55)" : "rgba(255,209,102,0.78)";
        ctx.fill();
      }
    }

    // Directional snake head cap + crisp eyes (colorblind & orientation clarity)
    const headR = cellSize * 0.43;
    ctx.beginPath();
    ctx.arc(headX, headY, headR, 0, Math.PI * 2);
    ctx.fillStyle = comfort ? "#78c7ba" : "#00f5d4";
    ctx.fill();

    // Eye offsets by current facing direction
    let ex1 = 0;
    let ey1 = 0;
    let ex2 = 0;
    let ey2 = 0;
    const fwd = headR * 0.34;
    const side = headR * 0.42;
    if (engine.dir === DIR_RIGHT) {
      ex1 = fwd;
      ey1 = -side;
      ex2 = fwd;
      ey2 = side;
    } else if (engine.dir === DIR_LEFT) {
      ex1 = -fwd;
      ey1 = -side;
      ex2 = -fwd;
      ey2 = side;
    } else if (engine.dir === DIR_UP) {
      ex1 = -side;
      ey1 = -fwd;
      ex2 = side;
      ey2 = -fwd;
    } else {
      ex1 = -side;
      ey1 = fwd;
      ex2 = side;
      ey2 = fwd;
    }
    const eyeR = Math.max(1.8, cellSize * 0.11);
    ctx.fillStyle = "#08141e";
    ctx.beginPath();
    ctx.arc(headX + ex1, headY + ey1, eyeR, 0, Math.PI * 2);
    ctx.arc(headX + ex2, headY + ey2, eyeR, 0, Math.PI * 2);
    ctx.fill();

    // Subtle directional chevron cue while waiting for first input
    if (engine.waitingForInput) {
      const cueOffset = cellSize * (0.95 + (comfort ? 0 : Math.sin(elapsedSec * 4.5) * 0.14));
      ctx.font = "700 14px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.fillStyle = comfort ? "rgba(217,194,122,0.85)" : "rgba(0,245,212,0.9)";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("▸", headX + cueOffset, headY + 1);
    }

    // Minimal footer hint
    const hintY = Math.min(viewH - 18, boardY + boardSize + 26);
    ctx.font = "600 12px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillStyle = "rgba(148,163,184,0.68)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      engine.waitingForInput ? "滑動或按方向鍵 / WASD 出發" : "連續滑動或方向鍵轉向 · Esc/P 暫停",
      viewW * 0.5,
      hintY
    );

    feel.render(ctx);
    ctx.restore();
  }

  function frame(nowMs) {
    if (destroyed) return;
    if (!lastFrameMs) lastFrameMs = nowMs;
    const rawDt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    const comfort = Boolean(getSettings?.().comfortMode);
    if (!engine.paused) {
      elapsedSec += rawDt;
      engine.step(rawDt);
      handleEvents(engine.consumeEvents());
    }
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
  window.addEventListener("blur", onWindowBlur);
  document.addEventListener("visibilitychange", onVisibilityChange);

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
    window.removeEventListener("blur", onWindowBlur);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    cachedBgGrad = null;
    container.innerHTML = "";
  };
}
