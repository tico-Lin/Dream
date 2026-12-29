/**
 * Dream 2.0 — NEON HOP Cartridge (Classic Orthogonal Traffic Crossing Arcade)
 * Zero external dependencies, portrait-optimized 360x640 logical arena (y >= 168 safe zone),
 * tap-to-hop-forward + clear-threshold swipe left/right/back (zero D-pad occlusion),
 * 120Hz fixed-timestep anti-tunneling, player-forgiving hitboxes, close-call bonus,
 * dual-coded directional vehicles (headlights + chevron stripes), comfortMode palette,
 * pentatonic ascending hop audio, and strict Test 58 real-time auto-pause
 * (visibilitychange + window.blur idempotent pause, focus never auto-resumes, 180ms resume guard).
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  ARENA_TOP,
  ARENA_BOTTOM,
  COLS,
  CELL,
  LANE_POOL,
  WRAP_W,
  LANE_SAFE,
  LANE_ROAD,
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
const CHORD_OVER = [52, 55, 58];

const SWIPE_THRESHOLD = 22;
const RESUME_GUARD_MS = 180;
const AUDIO_THROTTLE_MS = 35;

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

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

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

export function mountNeonHop(container, { audio, getSettings, onExit, onScoreSaved }) {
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
    </div>
  `;
  container.appendChild(hud);

  const pauseOverlay = document.createElement("div");
  pauseOverlay.className = "bd-overlay hidden";
  pauseOverlay.setAttribute("role", "dialog");
  pauseOverlay.setAttribute("aria-modal", "true");
  pauseOverlay.setAttribute("aria-label", "遊戲已暫停");
  pauseOverlay.innerHTML = `
    <div class="bd-card" data-ui-control="1">
      <h2>已暫停</h2>
      <p class="bd-sub">點擊繼續即可恢復穿越</p>
      <div class="bd-actions">
        <button type="button" class="bd-btn-primary" data-action="resume" data-ui-control="1">繼續遊戲</button>
        <button type="button" class="bd-btn-ghost" data-action="restart" data-ui-control="1">重新開始</button>
      </div>
    </div>
  `;
  container.appendChild(pauseOverlay);

  const overOverlay = document.createElement("div");
  overOverlay.className = "bd-overlay hidden";
  overOverlay.setAttribute("role", "dialog");
  overOverlay.setAttribute("aria-modal", "true");
  overOverlay.setAttribute("aria-label", "本局結算");
  overOverlay.innerHTML = `
    <div class="bd-card" data-ui-control="1">
      <h2 data-field="overTitle">本局結束</h2>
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
  const overTitleEl = overOverlay.querySelector('[data-field="overTitle"]');
  const overStatsEl = overOverlay.querySelector('[data-field="overStats"]');

  const ctx = canvas.getContext("2d");
  const feel = new FeelKit();

  const saved = loadState().records?.["neon-hop"];
  let bestScore = Math.max(0, Number(saved?.bestScore || 0));

  const engine = new NeonHopEngine((Date.now() & 0xfffffff) ^ 0x62b4d9);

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
  let pausedAtMs = 0;
  let resumeGuardUntilMs = 0;
  let lastAudioMs = 0;

  let lastRowsText = "";
  let lastScoreText = "";
  let lastComboText = "";
  let lastBestText = "";

  let rafId = 0;
  let lastTs = 0;
  let destroyed = false;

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
    const prevBest = bestScore;
    if (engine.score > bestScore) bestScore = engine.score;
    const rank =
      engine.maxRow >= 40 ? "S" : engine.maxRow >= 24 ? "A" : engine.maxRow >= 12 ? "B" : "C";
    const updated = recordGameResult("neon-hop", {
      score: engine.score,
      combo: engine.bestCombo,
      rank,
      accuracy: Math.min(100, Math.round((engine.maxRow / Math.max(1, engine.maxRow + 4)) * 100)),
    });
    if (typeof onScoreSaved === "function") {
      onScoreSaved(updated);
    }
    return engine.score > prevBest;
  }

  function showPauseOverlay(show) {
    pauseOverlay.classList.toggle("hidden", !show);
  }

  function showOverOverlay(show, isNewBest = false) {
    overOverlay.classList.toggle("hidden", !show);
    if (show) {
      overTitleEl.textContent = isNewBest ? "新紀錄！" : "本局結束";
      overStatsEl.textContent = `分數 ${engine.score} · 推進 ${engine.maxRow} 列 · 擦身 ${engine.closeCalls} 次`;
    }
  }

  function pauseGame() {
    if (destroyed || engine.status !== STATUS_PLAY || !engine.started) return;
    if (engine.setPaused(true)) {
      pausedAtMs = performance.now();
      activePointerId = -1;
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
    audio?.unlock?.();
    activePointerId = -1;
    engine.startNewRun((Date.now() & 0xfffffff) ^ ((Math.random() * 0xffff) | 0));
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
  }

  function playEvents() {
    if (!engine.evtCount) return;
    const nowMs = performance.now();
    const comfort = Boolean(getSettings?.().comfortMode);

    for (let i = 0; i < engine.evtCount; i++) {
      const type = engine.evtType[i];
      const a = engine.evtA[i];
      const b = engine.evtB[i];

      if (type === EVT_HOP) {
        if (nowMs - lastAudioMs >= AUDIO_THROTTLE_MS) {
          lastAudioMs = nowMs;
          const idx = Math.min(PENTATONIC.length - 1, engine.combo % PENTATONIC.length);
          const midi = a === DIR_UP ? PENTATONIC[idx] : 52;
          audio?.playTone?.(midiToFreq(midi), {
            duration: 0.06,
            gain: 0.11,
            type: "triangle",
          });
        }
      } else if (type === EVT_MEDIAN) {
        for (let k = 0; k < CHORD_MEDIAN.length; k++) {
          audio?.playTone?.(midiToFreq(CHORD_MEDIAN[k]), {
            duration: 0.18,
            gain: 0.11,
            type: "triangle",
            delay: k * 0.035,
          });
        }
        const pos = engine.getPlayerWorldPos();
        feel.ring?.(pos.x, engine.rowToWorldY(pos.row), comfort ? "#68b596" : "#34d399", comfort ? 0.5 : 0.9);
      } else if (type === EVT_CLOSE_CALL) {
        audio?.playTone?.(midiToFreq(81), { duration: 0.09, gain: 0.13, type: "sine" });
        const pos = engine.getPlayerWorldPos();
        feel.burst?.(pos.x, engine.rowToWorldY(pos.row), comfort ? "#cfb05c" : "#fbbf24", 6);
      } else if (type === EVT_HIT) {
        for (let k = 0; k < CHORD_OVER.length; k++) {
          audio?.playTone?.(midiToFreq(CHORD_OVER[k]), {
            duration: 0.22,
            gain: 0.12,
            type: "sawtooth",
            delay: k * 0.03,
          });
        }
        const pos = engine.getPlayerWorldPos();
        feel.burst?.(pos.x, engine.rowToWorldY(pos.row), comfort ? "#c97482" : "#f43f5e", comfort ? 6 : 12);
        const isNewBest = persistScore();
        showOverOverlay(true, isNewBest);
      } else if (type === EVT_ADVANCE && b >= 5) {
        const pos = engine.getPlayerWorldPos();
        feel.burst?.(pos.x, engine.rowToWorldY(pos.row), comfort ? "#62aec7" : "#22d3ee", 4);
      }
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
    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore capture errors in headless mode
    }
    audio?.unlock?.();
  }

  function handlePointerUp(e) {
    if (activePointerId !== e.pointerId) return;
    activePointerId = -1;
    try {
      if (canvas.hasPointerCapture?.(e.pointerId)) {
        canvas.releasePointerCapture?.(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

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
    playEvents();
    syncHud();
  }

  function handlePointerCancel(e) {
    if (activePointerId !== e.pointerId) return;
    activePointerId = -1;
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
    if (e.target && e.target.closest?.("input, textarea, select")) return;

    const key = e.key;
    if (key === "Escape" || key === "p" || key === "P") {
      e.preventDefault();
      if (engine.status === STATUS_PLAY) pauseGame();
      else if (engine.status === STATUS_PAUSED) resumeGame();
      return;
    }

    if (key === "r" || key === "R") {
      e.preventDefault();
      restartGame();
      return;
    }

    if (engine.status === STATUS_OVER && (key === " " || key === "Enter")) {
      e.preventDefault();
      restartGame();
      return;
    }

    if (engine.status !== STATUS_PLAY) return;
    if (performance.now() < resumeGuardUntilMs) return;

    let dir = 0;
    if (key === "ArrowUp" || key === "w" || key === "W" || key === " ") dir = DIR_UP;
    else if (key === "ArrowDown" || key === "s" || key === "S") dir = DIR_DOWN;
    else if (key === "ArrowLeft" || key === "a" || key === "A") dir = DIR_LEFT;
    else if (key === "ArrowRight" || key === "d" || key === "D") dir = DIR_RIGHT;

    if (dir) {
      e.preventDefault();
      audio?.unlock?.();
      engine.queueHop(dir);
      playEvents();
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
      if (engine.score > 0 && engine.status !== STATUS_OVER) persistScore();
      onExit?.();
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

  function render() {
    const comfort = Boolean(getSettings?.().comfortMode);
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

    ctx.translate(offsetX, offsetY);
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

    // Draw player glider/hopper with squash-stretch hop arc
    const pos = engine.getPlayerWorldPos();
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

    // Directional inner arrow indicator (dual-coded orientation)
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
      ctx.fillText("點擊前跳 · 左右滑動變換位置", WORLD_W * 0.5, ARENA_BOTTOM - 16);
    }

    ctx.restore();

    feel.render?.(ctx, WORLD_W, WORLD_H, { comfort });
    ctx.restore();
  }

  function frame(ts) {
    if (destroyed) return;
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;

    engine.step(dt);
    playEvents();
    feel.update?.(dt);
    syncHud();
    render();
    rafId = requestAnimationFrame(frame);
  }

  canvas.addEventListener("pointerdown", handlePointerDown);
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
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      canvas.removeEventListener("pointerdown", handlePointerDown);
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
      container.innerHTML = "";
    },
  };
}
