/**
 * Dream 2.0 — NEON HOP Cartridge (Classic Orthogonal Traffic Crossing Arcade)
 * Zero external dependencies, portrait-optimized 360x640 logical arena (y >= 168 safe zone),
 * tap-to-hop-forward + instant pointermove swipe left/right/back (zero D-pad occlusion),
 * 120Hz fixed-timestep anti-tunneling, player-forgiving hitboxes, close-call bonus,
 * dual-coded directional vehicles (headlights + chevron stripes), comfortMode palette,
 * deterministic dailySeed support, pentatonic ascending hop audio with comfort gain attenuation,
 * and strict Test 58 real-time auto-pause (visibilitychange + window.blur idempotent pause,
 * focus never auto-resumes, 180ms resume guard, full FeelKit freeze during pause).
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  ARENA_TOP,
  ARENA_BOTTOM,
  CELL,
  LANE_POOL,
  WRAP_W,
  LANE_SAFE,
  DIR_UP,
  DIR_DOWN,
  DIR_LEFT,
  DIR_RIGHT,
  PLAYER_VIS_R,
  STATUS_PLAY,
  STATUS_PAUSED,
  STATUS_OVER,
  EVT_HOP,
  EVT_ADVANCE,
  EVT_MEDIAN,
  EVT_CLOSE_CALL,
  EVT_HIT,
  NeonHopEngine,
} from "./engine.js";

const PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
const CHORD_MEDIAN = [60, 64, 67, 72];
const CHORD_RECORD = [64, 67, 71, 76];
const CHORD_OVER = [52, 55, 58];

const SWIPE_THRESHOLD = 22;
const RESUME_GUARD_MS = 180;
const HOP_AUDIO_THROTTLE_MS = 35;
const CLOSE_AUDIO_THROTTLE_MS = 80;

const VIVID_THEME = {
  bgTop: "#070c1a",
  bgBottom: "#101a30",
  safeBg: "#112238",
  safeAccent: "rgba(52, 211, 153, 0.24)",
  roadBg: "#0b1222",
  roadDash: "rgba(148, 163, 184, 0.22)",
  playerFill: "#22d3ee",
  playerCore: "#ecfeff",
  playerGlow: "rgba(34, 211, 238, 0.55)",
  scanline: "#f43f5e",
  cars: ["#f43f5e", "#f59e0b", "#a78bfa", "#ec4899"],
  carHeadlight: "#fef08a",
  carStripe: "rgba(15, 23, 42, 0.58)",
  textSub: "rgba(203, 213, 225, 0.85)",
};

const COMFORT_THEME = {
  bgTop: "#131722",
  bgBottom: "#1b2231",
  safeBg: "#1e2e3d",
  safeAccent: "rgba(104, 181, 150, 0.2)",
  roadBg: "#161d2b",
  roadDash: "rgba(148, 163, 184, 0.18)",
  playerFill: "#62aec7",
  playerCore: "#e2e8f0",
  playerGlow: "rgba(98, 174, 199, 0.25)",
  scanline: "#c97482",
  cars: ["#c97482", "#cfb05c", "#9586c9", "#c97ba3"],
  carHeadlight: "#e2e8f0",
  carStripe: "rgba(15, 23, 42, 0.5)",
  textSub: "rgba(203, 213, 225, 0.72)",
};

function drawRoundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function mountNeonHop(container, { audio, getSettings, onExit, onScoreSaved, dailySeed = null }) {
  const hasDailySeed = Number.isFinite(dailySeed);
  const dailyBaseSeed = hasDailySeed ? Math.trunc(dailySeed) >>> 0 : null;

  function resolveRunSeed() {
    if (dailyBaseSeed !== null) {
      return ((dailyBaseSeed ^ 0x517cc1b7) >>> 0) || 1;
    }
    return ((Date.now() & 0xfffffff) ^ ((Math.random() * 0xffff) | 0)) || 1;
  }

  container.innerHTML = "";
  container.className = "bd-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "bd-canvas";
  canvas.style.touchAction = "none";
  canvas.setAttribute("aria-label", "霓虹躍遷 NEON HOP 遊戲舞台");
  container.appendChild(canvas);

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <div class="bd-hud-left">
      <button type="button" class="bd-btn-icon" data-action="exit" data-ui-control="1" aria-label="返回大廳">←</button>
      <div class="bd-stat">
        <span class="bd-label">推進</span>
        <strong class="bd-val" data-field="rows">0</strong>
      </div>
    </div>
    <div class="bd-hud-center">
      <div class="bd-stat">
        <span class="bd-label">分數</span>
        <strong class="bd-val" data-field="score">0</strong>
      </div>
      <div class="bd-stat">
        <span class="bd-label">連跳</span>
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

  const pauseOverlay = document.createElement("div");
  pauseOverlay.className = "bd-overlay hidden";
  pauseOverlay.setAttribute("role", "dialog");
  pauseOverlay.setAttribute("aria-modal", "true");
  pauseOverlay.setAttribute("aria-labelledby", "nhPauseTitle");
  pauseOverlay.setAttribute("aria-label", "遊戲已暫停");
  pauseOverlay.innerHTML = `
    <div class="bd-card" data-ui-control="1">
      <h2 id="nhPauseTitle">已暫停</h2>
      <p class="bd-sub">${hasDailySeed ? "每日同盤 · 點擊繼續即可恢復穿越" : "點擊繼續即可恢復穿越"}</p>
      <div class="bd-actions">
        <button type="button" class="bd-btn-primary" data-action="resume" data-ui-control="1">繼續遊戲</button>
        <button type="button" class="bd-btn-ghost" data-action="restart" data-ui-control="1">重新開始</button>
        <button type="button" class="bd-btn-ghost" data-action="exit" data-ui-control="1">返回大廳</button>
      </div>
    </div>
  `;
  container.appendChild(pauseOverlay);

  const overOverlay = document.createElement("div");
  overOverlay.className = "bd-overlay hidden";
  overOverlay.setAttribute("role", "dialog");
  overOverlay.setAttribute("aria-modal", "true");
  overOverlay.setAttribute("aria-labelledby", "nhOverTitle");
  overOverlay.setAttribute("aria-label", "本局結算");
  overOverlay.innerHTML = `
    <div class="bd-card" data-ui-control="1">
      <h2 id="nhOverTitle" data-field="overTitle">本局結束</h2>
      <p class="bd-sub" data-field="overStats">分數 0 · 推進 0 列</p>
      <div class="bd-actions">
        <button type="button" class="bd-btn-primary" data-action="restart" data-ui-control="1">再來一局</button>
        <button type="button" class="bd-btn-ghost" data-action="exit" data-ui-control="1">返回大廳</button>
      </div>
    </div>
  `;
  container.appendChild(overOverlay);

  const rowsEl = hud.querySelector('[data-field="rows"]');
  const scoreEl = hud.querySelector('[data-field="score"]');
  const comboEl = hud.querySelector('[data-field="combo"]');
  const bestEl = hud.querySelector('[data-field="best"]');
  const resumeBtn = pauseOverlay.querySelector('[data-action="resume"]');
  const restartOverBtn = overOverlay.querySelector('[data-action="restart"]');
  const overTitleEl = overOverlay.querySelector('[data-field="overTitle"]');
  const overStatsEl = overOverlay.querySelector('[data-field="overStats"]');

  const ctx = canvas.getContext("2d");
  const feel = new FeelKit();

  const saved = loadState().records?.["neon-hop"];
  let bestScore = Math.max(0, Number(saved?.bestScore || 0));
  let runStartBest = bestScore;
  let newBestAnnounced = false;
  let resultSaved = false;

  const engine = new NeonHopEngine(resolveRunSeed());

  // Zero-GC reusable scratch object for player world position
  const playerPos = { x: 0, row: 0, arc: 0 };

  let dpr = 1;
  let viewW = WORLD_W;
  let viewH = WORLD_H;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let bgGrad = null;
  let bgGradComfort = null;

  let activePointerId = -1;
  let downX = 0;
  let downY = 0;
  let pointerSwiped = false;
  let pausedAtMs = 0;
  let resumeGuardUntilMs = 0;
  let lastHopAudioMs = 0;
  let lastCloseAudioMs = 0;

  let lastRowsText = "";
  let lastScoreText = "";
  let lastComboText = "";
  let lastBestText = "";

  let rafId = 0;
  let lastTs = 0;
  let destroyed = false;

  function readPlayerPos() {
    const t = engine.hopT;
    const ease = t < 1 ? 1 - (1 - t) * (1 - t) : 1;
    const col = engine.fromCol + (engine.playerCol - engine.fromCol) * ease;
    playerPos.x = col * CELL + CELL * 0.5;
    playerPos.row = engine.fromRow + (engine.playerRow - engine.fromRow) * ease;
    playerPos.arc = t < 1 ? Math.sin(t * Math.PI) : 0;
    return playerPos;
  }

  function syncHud() {
    const rTxt = `${engine.maxRow}`;
    const sTxt = `${engine.score}`;
    const cTxt = `${engine.combo}`;
    const bTxt = `${Math.max(bestScore, engine.score)}`;

    if (rTxt !== lastRowsText) {
      rowsEl.textContent = rTxt;
      lastRowsText = rTxt;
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
    if (resultSaved || engine.score <= 0) return false;
    resultSaved = true;
    const prevBest = bestScore;
    const rank =
      engine.maxRow >= 40 ? "S" : engine.maxRow >= 24 ? "A" : engine.maxRow >= 12 ? "B" : "C";
    const updated = recordGameResult("neon-hop", {
      score: engine.score,
      combo: engine.bestCombo,
      rank,
      accuracy: Math.min(100, Math.round((engine.maxRow / Math.max(1, engine.maxRow + 4)) * 100)),
    });
    if (engine.score > bestScore) bestScore = engine.score;
    if (typeof onScoreSaved === "function") {
      onScoreSaved(updated);
    }
    return Boolean(updated?.isNewBest ?? engine.score > prevBest);
  }

  function showPauseOverlay(show) {
    pauseOverlay.classList.toggle("hidden", !show);
    if (show) {
      resumeBtn?.focus?.({ preventScroll: true });
    }
  }

  function showOverOverlay(show, isNewBest = false) {
    overOverlay.classList.toggle("hidden", !show);
    if (show) {
      const reasonLabel = engine.deathReason === 2 ? "掃描線吞沒" : "車流碰撞";
      const prefix = hasDailySeed ? "每日同盤 · " : "";
      overTitleEl.textContent = isNewBest ? "新紀錄！" : "本局結束";
      overStatsEl.textContent = `${prefix}${reasonLabel} · 分數 ${engine.score} · 推進 ${engine.maxRow} 列 · 擦身 ${engine.closeCalls} 次`;
      restartOverBtn?.focus?.({ preventScroll: true });
    }
  }

  function pauseGame() {
    if (destroyed || engine.status !== STATUS_PLAY || !engine.started) return;
    if (engine.setPaused(true)) {
      pausedAtMs = performance.now();
      activePointerId = -1;
      pointerSwiped = false;
      showPauseOverlay(true);
    }
  }

  function resumeGame() {
    if (destroyed || engine.status !== STATUS_PAUSED) return;
    const now = performance.now();
    if (now - pausedAtMs < RESUME_GUARD_MS) return;
    if (engine.setPaused(false)) {
      resumeGuardUntilMs = now + RESUME_GUARD_MS;
      lastTs = 0;
      showPauseOverlay(false);
    }
  }

  function restartGame() {
    if (destroyed) return;
    if (engine.score > 0 && !resultSaved) persistScore();
    audio?.unlock?.();
    activePointerId = -1;
    pointerSwiped = false;
    pausedAtMs = 0;
    resumeGuardUntilMs = 0;
    lastHopAudioMs = 0;
    lastCloseAudioMs = 0;
    resultSaved = false;
    runStartBest = bestScore;
    newBestAnnounced = false;
    engine.startNewRun(resolveRunSeed());
    feel.reset?.();
    showPauseOverlay(false);
    showOverOverlay(false);
    lastTs = 0;
    syncHud();
  }

  function resize() {
    if (destroyed) return;
    const rect = container.getBoundingClientRect();
    viewW = Math.max(1, rect.width || window.innerWidth || WORLD_W);
    viewH = Math.max(1, rect.height || window.innerHeight || WORLD_H);
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = `${viewW}px`;
    canvas.style.height = `${viewH}px`;

    scale = Math.min(viewW / WORLD_W, viewH / WORLD_H);
    offsetX = (viewW - WORLD_W * scale) * 0.5;
    offsetY = (viewH - WORLD_H * scale) * 0.5;
    bgGrad = null;
    bgGradComfort = null;
  }

  function playEvents(comfort) {
    if (!engine.evtCount) return;
    const nowMs = performance.now();
    const audioNow = audio?.currentTime || 0;
    const gainScale = comfort ? 0.78 : 1;

    for (let i = 0; i < engine.evtCount; i++) {
      const type = engine.evtType[i];
      const a = engine.evtA[i];
      const b = engine.evtB[i];

      if (type === EVT_HOP) {
        if (nowMs - lastHopAudioMs >= HOP_AUDIO_THROTTLE_MS) {
          lastHopAudioMs = nowMs;
          const idx = Math.min(PENTATONIC.length - 1, engine.combo % PENTATONIC.length);
          const midi = a === DIR_UP ? PENTATONIC[idx] : 52;
          audio?.playLead?.(audioNow, midi, 0.06, 0.11 * gainScale);
        }
      } else if (type === EVT_MEDIAN) {
        for (let k = 0; k < CHORD_MEDIAN.length; k++) {
          audio?.playLead?.(audioNow + k * 0.035, CHORD_MEDIAN[k], 0.18, 0.11 * gainScale);
        }
        const pos = readPlayerPos();
        feel.spawnRing(pos.x, engine.rowToWorldY(pos.row), 10, comfort ? 44 : 74, comfort ? "#68b596" : "#34d399", 0.3, 3.5, comfort);
      } else if (type === EVT_CLOSE_CALL) {
        if (nowMs - lastCloseAudioMs >= CLOSE_AUDIO_THROTTLE_MS) {
          lastCloseAudioMs = nowMs;
          audio?.playLead?.(audioNow, 81, 0.09, 0.13 * gainScale);
        }
        const pos = readPlayerPos();
        feel.spawnBurst(pos.x, engine.rowToWorldY(pos.row), 6, comfort ? "#cfb05c" : "#fbbf24", 70, 170, 3.5, comfort);
        feel.addShake(0.28, comfort);
      } else if (type === EVT_HIT) {
        for (let k = 0; k < CHORD_OVER.length; k++) {
          audio?.playLead?.(audioNow + k * 0.03, CHORD_OVER[k], 0.22, 0.12 * gainScale);
        }
        const pos = readPlayerPos();
        feel.spawnBurst(pos.x, engine.rowToWorldY(pos.row), comfort ? 6 : 12, comfort ? "#c97482" : "#f43f5e", 80, 220, 4, comfort);
        feel.addShake(0.55, comfort);
        const isNewBest = persistScore();
        showOverOverlay(true, isNewBest);
      } else if (type === EVT_ADVANCE && b >= 5) {
        const pos = readPlayerPos();
        feel.spawnBurst(pos.x, engine.rowToWorldY(pos.row), 4, comfort ? "#62aec7" : "#22d3ee", 60, 140, 3, comfort);
      }
    }

    if (runStartBest > 0 && !newBestAnnounced && engine.status === STATUS_PLAY && engine.score > runStartBest) {
      newBestAnnounced = true;
      for (let k = 0; k < CHORD_RECORD.length; k++) {
        audio?.playLead?.(audioNow + k * 0.035, CHORD_RECORD[k], 0.18, 0.1 * gainScale);
      }
      const pos = readPlayerPos();
      feel.spawnRing(pos.x, engine.rowToWorldY(pos.row), 12, comfort ? 50 : 84, comfort ? "#cfb05c" : "#fbbf24", 0.34, 3.5, comfort);
    }

    engine.clearEvents();
  }

  function handlePointerDown(e) {
    if (destroyed) return;
    if (e.button !== undefined && e.button !== 0) return;
    if (performance.now() < resumeGuardUntilMs) return;
    if (engine.status !== STATUS_PLAY) return;
    if (activePointerId !== -1 && activePointerId !== e.pointerId) return;

    activePointerId = e.pointerId;
    downX = e.clientX;
    downY = e.clientY;
    pointerSwiped = false;
    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore capture errors in headless mode
    }
    audio?.unlock?.();
  }

  function handlePointerMove(e) {
    if (activePointerId !== e.pointerId || pointerSwiped) return;
    if (destroyed || engine.status !== STATUS_PLAY) return;
    if (performance.now() < resumeGuardUntilMs) return;

    const dx = e.clientX - downX;
    const dy = e.clientY - downY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    if (absX < SWIPE_THRESHOLD && absY < SWIPE_THRESHOLD) return;

    pointerSwiped = true;
    let dir = DIR_UP;
    if (absX > absY) {
      dir = dx > 0 ? DIR_RIGHT : DIR_LEFT;
    } else {
      dir = dy > 0 ? DIR_DOWN : DIR_UP;
    }

    engine.queueHop(dir);
    playEvents(Boolean(getSettings?.()?.comfortMode));
    syncHud();
  }

  function handlePointerUp(e) {
    if (activePointerId !== e.pointerId) return;
    const alreadySwiped = pointerSwiped;
    activePointerId = -1;
    pointerSwiped = false;
    try {
      if (canvas.hasPointerCapture?.(e.pointerId)) {
        canvas.releasePointerCapture?.(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    if (alreadySwiped) return;
    if (destroyed || engine.status !== STATUS_PLAY) return;
    if (performance.now() < resumeGuardUntilMs) return;

    const dx = e.clientX - downX;
    const dy = e.clientY - downY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    let dir = DIR_UP;
    if (absX >= SWIPE_THRESHOLD || absY >= SWIPE_THRESHOLD) {
      if (absX > absY) {
        dir = dx > 0 ? DIR_RIGHT : DIR_LEFT;
      } else {
        dir = dy > 0 ? DIR_DOWN : DIR_UP;
      }
    }

    engine.queueHop(dir);
    playEvents(Boolean(getSettings?.()?.comfortMode));
    syncHud();
  }

  function handlePointerCancel(e) {
    if (activePointerId !== e.pointerId) return;
    activePointerId = -1;
    pointerSwiped = false;
    try {
      if (canvas.hasPointerCapture?.(e.pointerId)) {
        canvas.releasePointerCapture?.(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }
  }

  function handleKeyDown(e) {
    if (destroyed) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target && (e.target.isContentEditable || e.target.closest?.("input, textarea, select"))) return;

    const key = e.key;
    if (key === "Escape" || key === "p" || key === "P") {
      if (e.repeat) return;
      e.preventDefault();
      if (engine.status === STATUS_PLAY) pauseGame();
      else if (engine.status === STATUS_PAUSED) resumeGame();
      return;
    }

    if (key === "r" || key === "R") {
      if (e.repeat) return;
      e.preventDefault();
      restartGame();
      return;
    }

    if (engine.status === STATUS_OVER && (key === " " || key === "Enter")) {
      if (e.repeat) return;
      if (e.target?.closest?.("button, [data-ui-control]")) return;
      e.preventDefault();
      restartGame();
      return;
    }

    if (engine.status !== STATUS_PLAY) return;
    if (performance.now() < resumeGuardUntilMs) return;

    if (key === " " && e.target?.closest?.("button, [data-ui-control]")) return;

    let dir = 0;
    if (key === "ArrowUp" || key === "w" || key === "W" || key === " ") dir = DIR_UP;
    else if (key === "ArrowDown" || key === "s" || key === "S") dir = DIR_DOWN;
    else if (key === "ArrowLeft" || key === "a" || key === "A") dir = DIR_LEFT;
    else if (key === "ArrowRight" || key === "d" || key === "D") dir = DIR_RIGHT;

    if (dir) {
      e.preventDefault();
      audio?.unlock?.();
      engine.queueHop(dir);
      playEvents(Boolean(getSettings?.()?.comfortMode));
      syncHud();
    }
  }

  function handleVisibilityChange() {
    if (document.hidden) pauseGame();
  }

  function handleWindowBlur() {
    pauseGame();
  }

  function handleUiClick(e) {
    const btn = e.target?.closest?.("[data-action]");
    if (!btn) return;
    btn.blur?.();
    const action = btn.getAttribute("data-action");
    audio?.playUiClick?.();
    if (action === "exit") {
      if (engine.score > 0 && !resultSaved) persistScore();
      onExit?.();
    } else if (action === "pause") {
      if (engine.status === STATUS_PLAY) pauseGame();
      else if (engine.status === STATUS_PAUSED) resumeGame();
    } else if (action === "resume") {
      resumeGame();
    } else if (action === "restart") {
      restartGame();
    }
  }

  function drawVehicle(x, y, len, dir, style, theme) {
    const h = CELL - 12;
    const top = y - h * 0.5;
    const color = theme.cars[style % theme.cars.length];

    drawRoundRect(ctx, x, top, len, h, 7);
    ctx.fillStyle = color;
    ctx.fill();

    // Dual-coded directional chevron / racing stripe
    ctx.fillStyle = theme.carStripe;
    const cabinX = dir > 0 ? x + len * 0.28 : x + len * 0.22;
    drawRoundRect(ctx, cabinX, top + 4, len * 0.5, h - 8, 4);
    ctx.fill();

    // Dual-coded directional headlights on leading edge
    ctx.fillStyle = theme.carHeadlight;
    const hx = dir > 0 ? x + len - 5 : x + 1;
    ctx.fillRect(hx, top + 4, 4, 5);
    ctx.fillRect(hx, top + h - 9, 4, 5);
  }

  function render(comfort) {
    const theme = comfort ? COMFORT_THEME : VIVID_THEME;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (!bgGrad || bgGradComfort !== comfort) {
      bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
      bgGrad.addColorStop(0, theme.bgTop);
      bgGrad.addColorStop(1, theme.bgBottom);
      bgGradComfort = comfort;
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.translate(offsetX + (feel.shakeX || 0) * scale, offsetY + (feel.shakeY || 0) * scale);
    ctx.scale(scale, scale);

    // Clip to safe play arena (y >= ARENA_TOP = 168 >= 166)
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, ARENA_TOP, WORLD_W, ARENA_BOTTOM - ARENA_TOP);
    ctx.clip();

    const minVisRow = Math.floor(engine.cameraRow) - 1;
    const maxVisRow = Math.ceil(engine.cameraRow) + 12;

    for (let r = minVisRow; r <= maxVisRow; r++) {
      const slot = ((r % LANE_POOL) + LANE_POOL) % LANE_POOL;
      if (engine.laneRow[slot] !== r) continue;
      const cy = engine.rowToWorldY(r);
      const top = cy - CELL * 0.5;
      if (top > ARENA_BOTTOM || top + CELL < ARENA_TOP) continue;

      if (engine.laneType[slot] === LANE_SAFE) {
        ctx.fillStyle = theme.safeBg;
        ctx.fillRect(0, top, WORLD_W, CELL);
        ctx.fillStyle = theme.safeAccent;
        ctx.fillRect(0, top, WORLD_W, 2);
        ctx.fillRect(0, top + CELL - 2, WORLD_W, 2);
      } else {
        ctx.fillStyle = theme.roadBg;
        ctx.fillRect(0, top, WORLD_W, CELL);
        ctx.fillStyle = theme.roadDash;
        for (let gx = 8; gx < WORLD_W; gx += 32) {
          ctx.fillRect(gx, cy - 1, 14, 2);
        }

        // Draw vehicles
        const count = engine.laneCarCount[slot];
        const spacing = engine.laneSpacing[slot];
        const len = engine.laneCarLen[slot];
        const phase = engine.lanePhase[slot];
        const dir = engine.laneDir[slot];
        const style = engine.laneStyle[slot];

        for (let i = 0; i < count; i++) {
          let left = (phase + i * spacing) % WRAP_W;
          if (left < 0) left += WRAP_W;
          left -= len;
          if (left + len < -4 || left > WORLD_W + 4) continue;
          drawVehicle(left, cy, len, dir, style, theme);
        }
      }
    }

    // Draw player glider/hopper with squash-stretch hop arc & directional arrow
    const pos = readPlayerPos();
    const py = engine.rowToWorldY(pos.row);
    const lift = pos.arc * 8;
    const scalePop = 1 + pos.arc * 0.16;

    ctx.save();
    ctx.translate(pos.x, py - lift);
    ctx.scale(scalePop, scalePop);
    if (!comfort) {
      ctx.shadowColor = theme.playerGlow;
      ctx.shadowBlur = 12;
    }
    ctx.fillStyle = theme.playerFill;
    ctx.beginPath();
    ctx.arc(0, 0, PLAYER_VIS_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Directional inner arrow indicator rotated by engine.facing
    if (engine.facing === DIR_RIGHT) ctx.rotate(Math.PI * 0.5);
    else if (engine.facing === DIR_DOWN) ctx.rotate(Math.PI);
    else if (engine.facing === DIR_LEFT) ctx.rotate(-Math.PI * 0.5);
    ctx.fillStyle = theme.playerCore;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(6, 5);
    ctx.lineTo(0, 2);
    ctx.lineTo(-6, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Rising scanline warning at bottom edge once started
    if (engine.started) {
      ctx.fillStyle = theme.scanline;
      ctx.fillRect(0, ARENA_BOTTOM - 3, WORLD_W, 3);
    } else {
      ctx.fillStyle = theme.textSub;
      ctx.font = "600 12px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        hasDailySeed ? "每日同盤 · 點擊前跳 · 滑動變向" : "點擊前跳 · 滑動變向",
        WORLD_W * 0.5,
        ARENA_BOTTOM - 16
      );
    }

    ctx.restore();

    feel.render?.(ctx);
    ctx.restore();
  }

  function frame(ts) {
    if (destroyed) return;
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;

    const comfort = Boolean(getSettings?.()?.comfortMode);
    if (engine.status !== STATUS_PAUSED) {
      engine.step(dt);
      playEvents(comfort);
      feel.step(dt, comfort);
    }
    syncHud();
    render(comfort);
    rafId = requestAnimationFrame(frame);
  }

  canvas.addEventListener("pointerdown", handlePointerDown);
  canvas.addEventListener("pointermove", handlePointerMove);
  canvas.addEventListener("pointerup", handlePointerUp);
  canvas.addEventListener("pointercancel", handlePointerCancel);
  canvas.addEventListener("lostpointercapture", handlePointerCancel);
  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("resize", resize);
  window.addEventListener("blur", handleWindowBlur);
  document.addEventListener("visibilitychange", handleVisibilityChange);
  container.addEventListener("click", handleUiClick);

  resize();
  syncHud();
  rafId = requestAnimationFrame(frame);

  return {
    destroy() {
      if (destroyed) return;
      if (engine.score > 0 && !resultSaved) persistScore();
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      canvas.removeEventListener("pointerdown", handlePointerDown);
      canvas.removeEventListener("pointermove", handlePointerMove);
      canvas.removeEventListener("pointerup", handlePointerUp);
      canvas.removeEventListener("pointercancel", handlePointerCancel);
      canvas.removeEventListener("lostpointercapture", handlePointerCancel);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", resize);
      window.removeEventListener("blur", handleWindowBlur);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      container.removeEventListener("click", handleUiClick);
      feel.reset?.();
      bgGrad = null;
      bgGradComfort = null;
      container.innerHTML = "";
    },
  };
}
