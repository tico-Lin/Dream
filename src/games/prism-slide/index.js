/**
 * Dream 2.0 — PRISM SLIDE Cartridge (3x3 / 4x4 Classic Sliding Tile Puzzle)
 * Zero external dependencies, portrait-optimized 360x640 arena (safe zone y >= 166),
 * WCAG 2.2 AAA huge tiles (100px for 3x3, 73.5px for 4x4), single-tap multi-tile row/column push
 * + directional swipe & desktop Arrow/WASD parity, dual-coded home-slot check/border + ghost slot numerals,
 * deterministic dailySeed support for both 3x3 and 4x4 boards, C-major pentatonic chimes with comfort
 * gain attenuation, comfortMode low-glare static palette,
 * and strict Test 59 zero-pressure compliance (NO visibilitychange / window.blur pause modals).
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  BOARD_X,
  BOARD_Y,
  BOARD_SIZE,
  STATE_PLAYING,
  EVT_SLIDE,
  EVT_LOCK,
  EVT_CLEAR,
  EVT_NEW_RECORD,
  MAX_PARTICLES,
  getCellMetrics,
  PrismSlideEngine,
} from "./engine.js";

const SLIDE_AUDIO_THROTTLE_MS = 40;
const LOCK_AUDIO_THROTTLE_MS = 40;
const SLOT_DASH = Object.freeze([6, 5]);
const EMPTY_DASH = Object.freeze([]);
const PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
const CHORD_CLEAR = [60, 64, 67, 72, 76];
const CHORD_RECORD = [64, 69, 72, 76];

const VIVID_THEME = {
  bgTop: "#060b18",
  bgBottom: "#0f1b35",
  boardBg: "#0b1326",
  boardBorder: "rgba(56, 189, 248, 0.28)",
  slotBg: "rgba(15, 23, 42, 0.72)",
  slotDash: "rgba(148, 163, 184, 0.26)",
  ghostNum: "rgba(148, 163, 184, 0.20)",
  tileBg: "#162444",
  tileBorder: "rgba(148, 163, 184, 0.34)",
  tileRim: "rgba(56, 189, 248, 0.55)",
  tileLockedBg: "#0f2e3d",
  tileLockedBorder: "#22d3ee",
  tileLockedBadge: "#34d399",
  tileText: "#e2e8f0",
  tileLockedText: "#f0fdfa",
  barTrack: "rgba(148, 163, 184, 0.16)",
  barFill: "#22d3ee",
  textSub: "rgba(203, 213, 225, 0.72)",
  particles: ["#22d3ee", "#34d399", "#fde047"],
};

const COMFORT_THEME = {
  bgTop: "#131824",
  bgBottom: "#1a2232",
  boardBg: "#151c2b",
  boardBorder: "rgba(148, 163, 184, 0.24)",
  slotBg: "rgba(24, 32, 48, 0.75)",
  slotDash: "rgba(148, 163, 184, 0.24)",
  ghostNum: "rgba(148, 163, 184, 0.22)",
  tileBg: "#1e293b",
  tileBorder: "rgba(148, 163, 184, 0.32)",
  tileRim: "rgba(98, 174, 199, 0.45)",
  tileLockedBg: "#1d323e",
  tileLockedBorder: "#62aec7",
  tileLockedBadge: "#68b594",
  tileText: "#e2e8f0",
  tileLockedText: "#f1f5f9",
  barTrack: "rgba(148, 163, 184, 0.16)",
  barFill: "#62aec7",
  textSub: "rgba(203, 213, 225, 0.65)",
  particles: ["#62aec7", "#68b594", "#d6be6b"],
};

function drawRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export function mountPrismSlide(container, { audio, getSettings, onExit, onScoreSaved, dailySeed = null }) {
  const hasDailySeed = Number.isFinite(dailySeed);
  const dailyBaseSeed = hasDailySeed ? Math.trunc(dailySeed) >>> 0 : null;

  function resolveRunSeed(size) {
    if (dailyBaseSeed !== null) {
      const salt = size === 4 ? 0x9e3779b1 : 0x517cc1b7;
      return ((dailyBaseSeed ^ salt) >>> 0) || 1;
    }
    return ((Date.now() ^ ((Math.random() * 0xffffffff) >>> 0)) >>> 0) || 1;
  }

  container.innerHTML = "";
  container.className = "bd-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "bd-canvas";
  canvas.style.touchAction = "none";
  canvas.setAttribute("aria-label", "光稜滑盤 PRISM SLIDE 遊戲舞台");
  container.appendChild(canvas);

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <div class="bd-hud-left">
      <button type="button" class="bd-btn-icon" data-action="exit" data-ui-control="1" aria-label="返回大廳">←</button>
      <div class="bd-stat">
        <span class="bd-label">步數</span>
        <strong class="bd-val" data-field="moves">0</strong>
      </div>
    </div>
    <div class="bd-hud-right">
      <div class="bd-stat">
        <span class="bd-label">最高</span>
        <strong class="bd-val" data-field="best">0</strong>
      </div>
      <button type="button" class="bd-btn-icon" data-action="mode" data-ui-control="1" aria-label="切換 3×3 或 4×4 盤面">3×3</button>
      <button type="button" class="bd-btn-icon" data-action="restart" data-ui-control="1" aria-label="重新洗牌">↻</button>
    </div>
  `;
  container.appendChild(hud);

  const overlay = document.createElement("div");
  overlay.className = "bd-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "psDialogTitle");
  overlay.style.display = "none";
  container.appendChild(overlay);

  const movesEl = hud.querySelector('[data-field="moves"]');
  const bestEl = hud.querySelector('[data-field="best"]');
  const modeBtn = hud.querySelector('[data-action="mode"]');

  const ctx = canvas.getContext("2d", { alpha: false });
  const feel = new FeelKit();
  const engine = new PrismSlideEngine(3, resolveRunSeed(3));

  const savedRec = loadState()?.records?.["prism-slide"] || null;
  let bestScore = savedRec?.bestScore || 0;
  engine.setBestScoreRef(bestScore);
  if (bestEl) bestEl.textContent = String(bestScore);

  let viewW = WORLD_W;
  let viewH = WORLD_H;
  let dpr = 1;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let canvasRect = null;

  let cachedMetrics = getCellMetrics(3);
  let cachedMetricsSize = 3;
  let cachedNudgeIdx = -2;
  const tmpPt = { x: 0, y: 0 };

  let bgGrad = null;
  let bgGradH = 0;
  let bgGradComfort = -1;

  let lastHudMoves = -1;
  let lastHudBest = -1;
  let lastSlideAudioMs = 0;
  let lastLockAudioMs = 0;
  let resultSaved = false;
  let destroyed = false;
  let rafId = 0;
  let lastFrameMs = 0;

  // Pointer tracking for tap + swipe dual gesture
  let activePointerId = null;
  let pointerStartX = 0;
  let pointerStartY = 0;
  let pointerStartCell = -1;
  let pointerSwiped = false;

  function isComfort() {
    return Boolean(getSettings && getSettings().comfortMode);
  }

  function getMetrics(size) {
    if (size !== cachedMetricsSize) {
      cachedMetrics = getCellMetrics(size);
      cachedMetricsSize = size;
    }
    return cachedMetrics;
  }

  function resize() {
    if (destroyed) return;
    const rect = container.getBoundingClientRect();
    viewW = Math.max(320, Math.round(rect.width || WORLD_W));
    viewH = Math.max(480, Math.round(rect.height || WORLD_H));
    dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));

    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = `${viewW}px`;
    canvas.style.height = `${viewH}px`;

    scale = Math.min(viewW / WORLD_W, viewH / WORLD_H);
    offsetX = (viewW - WORLD_W * scale) * 0.5;
    offsetY = (viewH - WORLD_H * scale) * 0.5;
    canvasRect = rect;
  }

  function clientToWorld(clientX, clientY) {
    const left = canvasRect ? canvasRect.left || 0 : 0;
    const top = canvasRect ? canvasRect.top || 0 : 0;
    tmpPt.x = (clientX - left - offsetX) / scale;
    tmpPt.y = (clientY - top - offsetY) / scale;
    return tmpPt;
  }

  function hitTestCell(wx, wy) {
    const m = getMetrics(engine.size);
    const rx = wx - m.originX;
    const ry = wy - m.originY;
    if (rx < 0 || ry < 0) return -1;
    const col = Math.floor(rx / m.step);
    const row = Math.floor(ry / m.step);
    if (col < 0 || col >= engine.size || row < 0 || row >= engine.size) return -1;
    return row * engine.size + col;
  }

  function hideOverlay() {
    overlay.style.display = "none";
    overlay.innerHTML = "";
  }

  function showClearOverlay(isNewBest = false) {
    const modeLabel = engine.size === 4 ? "4×4 標準" : "3×3 輕鬆";
    const nextSizeLabel = engine.size === 3 ? "挑戰 4×4" : "再來一局";
    const prefix = hasDailySeed ? "每日同盤 ・ " : "";
    overlay.setAttribute("aria-label", isNewBest ? "刷新紀錄" : "全盤歸位");
    overlay.innerHTML = `
      <div class="bd-card">
        <h2 id="psDialogTitle" class="bd-title">${isNewBest ? "刷新紀錄" : "全盤歸位"}</h2>
        <p class="bd-sub">${prefix}${modeLabel} ・ 零壓力完成</p>
        <div class="bd-summary">
          <div class="bd-sum-item"><span>分數</span><strong>${engine.score}</strong></div>
          <div class="bd-sum-item"><span>步數</span><strong>${engine.moves}</strong></div>
          <div class="bd-sum-item"><span>最高</span><strong>${bestScore}</strong></div>
        </div>
        <div class="bd-actions">
          <button type="button" class="bd-btn bd-btn-primary" data-action="${engine.size === 3 ? "next-size" : "restart"}" data-ui-control="1">${nextSizeLabel}</button>
          <button type="button" class="bd-btn" data-action="restart" data-ui-control="1">同盤重排</button>
          <button type="button" class="bd-btn" data-action="exit" data-ui-control="1">返回大廳</button>
        </div>
      </div>
    `;
    overlay.style.display = "flex";
    overlay.querySelector(".bd-btn-primary")?.focus?.({ preventScroll: true });
  }

  function startBoard(nextSize) {
    if (destroyed) return;
    audio?.unlock?.();
    engine.reset(nextSize, resolveRunSeed(nextSize));
    engine.setBestScoreRef(bestScore);
    cachedNudgeIdx = -2;
    feel.reset?.();
    if (modeBtn) modeBtn.textContent = nextSize === 4 ? "4×4" : "3×3";
    resultSaved = false;
    lastSlideAudioMs = 0;
    lastLockAudioMs = 0;
    hideOverlay();
    if (audio) audio.playUiClick(nextSize === 4 ? 720 : 600);
  }

  function saveFinalResult() {
    if (resultSaved || engine.score <= 0) return false;
    resultSaved = true;
    const prevBest = bestScore;
    const rank =
      engine.score >= 2200 ? "S" : engine.score >= 1500 ? "A" : engine.score >= 1000 ? "B" : "C";
    const res = recordGameResult("prism-slide", {
      score: engine.score,
      combo: engine.bestCombo,
      rank,
    });
    if (res?.record?.bestScore > bestScore) {
      bestScore = res.record.bestScore;
      engine.setBestScoreRef(bestScore);
    }
    if (onScoreSaved) onScoreSaved(res);
    return Boolean(res?.isNewBest ?? engine.score > prevBest);
  }

  function processEvents(comfort) {
    if (!engine.eventCount) return;
    const now = performance.now();
    const audioNow = audio?.currentTime || 0;
    const gainScale = comfort ? 0.78 : 1;

    for (let i = 0; i < engine.eventCount; i++) {
      const evt = engine.events[i];
      if (evt === EVT_SLIDE) {
        if (audio && now - lastSlideAudioMs >= SLIDE_AUDIO_THROTTLE_MS) {
          lastSlideAudioMs = now;
          const pitch = 520 + Math.min(3, engine.lastPushCount) * 70;
          audio.playUiClick(pitch);
        }
      } else if (evt === EVT_LOCK) {
        if (audio && now - lastLockAudioMs >= LOCK_AUDIO_THROTTLE_MS) {
          lastLockAudioMs = now;
          const midi = PENTATONIC[engine.combo % PENTATONIC.length];
          audio.playLead(audioNow, midi, 0.1, 0.2 * gainScale);
        }
        feel.addShake(0.12, comfort);
      } else if (evt === EVT_CLEAR) {
        if (audio) audio.playChord(audioNow, CHORD_CLEAR, 0.42, 0.24 * gainScale, true);
        feel.addShake(0.4, comfort);
        const isNewBest = saveFinalResult();
        showClearOverlay(isNewBest);
      } else if (evt === EVT_NEW_RECORD) {
        if (audio) audio.playChord(audioNow, CHORD_RECORD, 0.32, 0.24 * gainScale, true);
      }
    }
  }

  function handleUiAction(action, targetBtn, e) {
    if (targetBtn && e && e.detail > 0 && typeof targetBtn.blur === "function") {
      targetBtn.blur();
    }
    if (action === "exit") {
      if (audio) audio.playUiClick(460);
      if (onExit) onExit();
    } else if (action === "mode") {
      startBoard(engine.size === 3 ? 4 : 3);
    } else if (action === "next-size") {
      startBoard(4);
    } else if (action === "restart") {
      startBoard(engine.size);
    }
  }

  function onHudClick(e) {
    const btn = e.target && e.target.closest ? e.target.closest("[data-action]") : null;
    if (!btn) return;
    e.stopPropagation();
    handleUiAction(btn.dataset.action, btn, e);
  }

  function onOverlayClick(e) {
    const btn = e.target && e.target.closest ? e.target.closest("[data-action]") : null;
    if (!btn) return;
    e.stopPropagation();
    handleUiAction(btn.dataset.action, btn, e);
  }

  function onPointerDown(e) {
    if (destroyed) return;
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target && e.target.closest && e.target.closest('[data-ui-control="1"]')) return;
    if (engine.state !== STATE_PLAYING) return;
    if (e.cancelable) e.preventDefault();
    audio?.unlock?.();
    activePointerId = e.pointerId ?? 0;
    pointerStartX = e.clientX;
    pointerStartY = e.clientY;
    pointerSwiped = false;
    const pt = clientToWorld(e.clientX, e.clientY);
    pointerStartCell = hitTestCell(pt.x, pt.y);
  }

  function onPointerMove(e) {
    if (activePointerId === null || (e.pointerId ?? 0) !== activePointerId) return;
    if (pointerSwiped || engine.state !== STATE_PLAYING) return;
    const dx = e.clientX - pointerStartX;
    const dy = e.clientY - pointerStartY;
    if (Math.abs(dx) < 20 && Math.abs(dy) < 20) return;
    pointerSwiped = true;
    const moved =
      Math.abs(dx) >= Math.abs(dy)
        ? engine.slideDir(0, dx > 0 ? 1 : -1)
        : engine.slideDir(dy > 0 ? 1 : -1, 0);
    if (moved) processEvents(isComfort());
  }

  function onPointerUp(e) {
    if (activePointerId === null || (e.pointerId ?? 0) !== activePointerId) return;
    const cell = pointerStartCell;
    const swiped = pointerSwiped;
    activePointerId = null;
    pointerStartCell = -1;
    pointerSwiped = false;
    if (!swiped && cell >= 0 && engine.state === STATE_PLAYING) {
      if (engine.tapCell(cell)) {
        processEvents(isComfort());
      }
    }
  }

  function onPointerCancel() {
    activePointerId = null;
    pointerStartCell = -1;
    pointerSwiped = false;
  }

  function onKeyDown(e) {
    if (destroyed || e.repeat) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target && (e.target.isContentEditable || e.target.closest?.("input, textarea, select"))) return;

    const code = e.code;
    if (code === "KeyR") {
      e.preventDefault();
      startBoard(engine.size);
      return;
    }
    if (code === "KeyM") {
      e.preventDefault();
      startBoard(engine.size === 3 ? 4 : 3);
      return;
    }
    if (engine.state !== STATE_PLAYING) return;
    let moved = false;
    if (code === "ArrowUp" || code === "KeyW") {
      e.preventDefault();
      moved = engine.slideDir(-1, 0);
    } else if (code === "ArrowDown" || code === "KeyS") {
      e.preventDefault();
      moved = engine.slideDir(1, 0);
    } else if (code === "ArrowLeft" || code === "KeyA") {
      e.preventDefault();
      moved = engine.slideDir(0, -1);
    } else if (code === "ArrowRight" || code === "KeyD") {
      e.preventDefault();
      moved = engine.slideDir(0, 1);
    }
    if (moved) {
      audio?.unlock?.();
      processEvents(isComfort());
    }
  }

  function render(comfort) {
    const theme = comfort ? COMFORT_THEME : VIVID_THEME;

    if (!bgGrad || bgGradH !== viewH || bgGradComfort !== (comfort ? 1 : 0)) {
      bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
      bgGrad.addColorStop(0, theme.bgTop);
      bgGrad.addColorStop(1, theme.bgBottom);
      bgGradH = viewH;
      bgGradComfort = comfort ? 1 : 0;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.save();
    ctx.translate(offsetX + feel.shakeX, offsetY + feel.shakeY);
    ctx.scale(scale, scale);

    const n = engine.size * engine.size;
    const totalTiles = n - 1;
    const lockedCount = engine.countLocked();

    // Subtle progress bar above board (y = 180..186, inside safe zone y >= 166)
    ctx.fillStyle = theme.barTrack;
    drawRoundRect(ctx, BOARD_X, 180, BOARD_SIZE, 6, 3);
    ctx.fill();
    if (lockedCount > 0) {
      ctx.fillStyle = theme.barFill;
      drawRoundRect(ctx, BOARD_X, 180, (BOARD_SIZE * lockedCount) / totalTiles, 6, 3);
      ctx.fill();
    }

    // Main board chassis
    ctx.fillStyle = theme.boardBg;
    drawRoundRect(ctx, BOARD_X, BOARD_Y, BOARD_SIZE, BOARD_SIZE, 14);
    ctx.fill();
    ctx.strokeStyle = theme.boardBorder;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    const m = getMetrics(engine.size);
    const radius = engine.size === 3 ? 12 : 10;

    // 1. Draw recessed board slots + ghost target numerals (zero-text onboarding!)
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / engine.size);
      const c = i % engine.size;
      const sx = m.originX + c * m.step;
      const sy = m.originY + r * m.step;

      ctx.fillStyle = theme.slotBg;
      drawRoundRect(ctx, sx, sy, m.cellSize, m.cellSize, radius);
      ctx.fill();

      // Dashed recessed border on current empty slot (dual-coded empty indicator)
      if (i === engine.emptyIdx) {
        ctx.save();
        ctx.strokeStyle = theme.slotDash;
        ctx.lineWidth = 1.6;
        ctx.setLineDash(SLOT_DASH);
        drawRoundRect(ctx, sx + 2, sy + 2, m.cellSize - 4, m.cellSize - 4, radius - 1);
        ctx.stroke();
        ctx.setLineDash(EMPTY_DASH);
        ctx.restore();
      }

      if (i < n - 1) {
        ctx.fillStyle = theme.ghostNum;
        ctx.font = `700 ${engine.size === 3 ? 28 : 20}px system-ui, -apple-system, sans-serif`;
        ctx.fillText(String(i + 1), sx + m.cellSize * 0.5, sy + m.cellSize * 0.5);
      }
    }

    // Gentle 3-second zero-text nudge cue cached once per opening board (zero per-frame array GC)
    let nudgeIdx = -1;
    if (engine.moves === 0 && engine.idleSec > 1.2 && !comfort) {
      if (cachedNudgeIdx === -2) cachedNudgeIdx = engine.getNudgeTileIdx();
      nudgeIdx = cachedNudgeIdx;
    }
    const nudgeAmt = nudgeIdx >= 0 ? Math.max(0, Math.sin((engine.idleSec - 1.2) * 4.5)) * 5 : 0;
    const er = Math.floor(engine.emptyIdx / engine.size);
    const ec = engine.emptyIdx % engine.size;

    // 2. Draw tiles with 90ms smooth tween offsets & dual-coded home lock badges
    for (let i = 0; i < n; i++) {
      const val = engine.board[i];
      if (val === 0) continue;

      const r = Math.floor(i / engine.size);
      const c = i % engine.size;
      let tx = m.originX + (c + engine.offsetX[i]) * m.step;
      let ty = m.originY + (r + engine.offsetY[i]) * m.step;

      if (i === nudgeIdx && nudgeAmt > 0) {
        tx += Math.sign(ec - c) * nudgeAmt;
        ty += Math.sign(er - r) * nudgeAmt;
      }

      const isLocked = val === i + 1;
      const movable = engine.isMovable(i);

      ctx.fillStyle = isLocked ? theme.tileLockedBg : theme.tileBg;
      drawRoundRect(ctx, tx, ty, m.cellSize, m.cellSize, radius);
      ctx.fill();

      ctx.lineWidth = isLocked ? 2.4 : movable ? 1.8 : 1.2;
      ctx.strokeStyle = isLocked ? theme.tileLockedBorder : movable ? theme.tileRim : theme.tileBorder;
      ctx.stroke();

      // Subtle lock flash highlight (disabled in comfortMode)
      if (!comfort && engine.lockFlash[i] > 0) {
        ctx.save();
        ctx.globalAlpha = engine.lockFlash[i] * 0.35;
        ctx.fillStyle = theme.tileLockedBorder;
        drawRoundRect(ctx, tx, ty, m.cellSize, m.cellSize, radius);
        ctx.fill();
        ctx.restore();
      }

      // Dual-coding: crisp corner checkmark badge when tile is locked on home slot
      if (isLocked) {
        ctx.fillStyle = theme.tileLockedBadge;
        ctx.font = `700 ${engine.size === 3 ? 13 : 11}px system-ui, -apple-system, sans-serif`;
        ctx.textAlign = "right";
        ctx.textBaseline = "top";
        ctx.fillText("✓", tx + m.cellSize - 7, ty + 6);
      }

      // Bold high-contrast numeral
      ctx.fillStyle = isLocked ? theme.tileLockedText : theme.tileText;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `800 ${engine.size === 3 ? 38 : 28}px system-ui, -apple-system, sans-serif`;
      ctx.fillText(String(val), tx + m.cellSize * 0.5, ty + m.cellSize * 0.52);
    }

    // 3. Particles (zero-GC pool)
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (engine.partLife[i] <= 0) continue;
      const alpha = engine.partLife[i] / engine.partMaxLife[i];
      ctx.globalAlpha = comfort ? alpha * 0.55 : alpha;
      ctx.fillStyle = theme.particles[engine.partColorIdx[i] % theme.particles.length];
      ctx.beginPath();
      ctx.arc(engine.partX[i], engine.partY[i], 2.2 + alpha * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 4. Compact bottom status line (no verbose instructions)
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = theme.textSub;
    ctx.font = "600 13px system-ui, -apple-system, sans-serif";
    const modeTag = engine.size === 4 ? "4×4 標準" : "3×3 輕鬆";
    ctx.fillText(
      `${hasDailySeed ? "每日同盤  ・  " : ""}${modeTag}  ・  已歸位 ${lockedCount}/${totalTiles}`,
      WORLD_W * 0.5,
      566
    );

    ctx.restore();

    if (engine.moves !== lastHudMoves) {
      lastHudMoves = engine.moves;
      if (movesEl) movesEl.textContent = String(engine.moves);
    }
    const displayBest = Math.max(bestScore, engine.score);
    if (displayBest !== lastHudBest) {
      lastHudBest = displayBest;
      if (bestEl) bestEl.textContent = String(displayBest);
    }
  }

  function frame(now) {
    if (destroyed) return;
    const dt = lastFrameMs > 0 ? Math.min(0.05, (now - lastFrameMs) / 1000) : 1 / 60;
    lastFrameMs = now;

    const comfort = isComfort();
    engine.step(dt);
    feel.step(dt, comfort);
    render(comfort);

    rafId = requestAnimationFrame(frame);
  }

  // Test 59 zero-pressure: NO visibilitychange or window.blur pause listeners!
  resize();
  hud.addEventListener("click", onHudClick);
  overlay.addEventListener("click", onOverlayClick);
  canvas.addEventListener("pointerdown", onPointerDown, { passive: false });
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerCancel);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("resize", resize);

  lastFrameMs = performance.now();
  rafId = requestAnimationFrame(frame);

  return function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (rafId) cancelAnimationFrame(rafId);
    hud.removeEventListener("click", onHudClick);
    overlay.removeEventListener("click", onOverlayClick);
    canvas.removeEventListener("pointerdown", onPointerDown);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerCancel);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("resize", resize);
    feel.reset?.();
    bgGrad = null;
    bgGradH = 0;
    bgGradComfort = -1;
    canvasRect = null;
    container.innerHTML = "";
  };
}
