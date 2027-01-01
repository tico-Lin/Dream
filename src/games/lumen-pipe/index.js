/**
 * Dream 2.0 — LUMEN PIPE Cartridge (Zero-Pressure Pipe Rotation Topology Puzzle)
 * Zero external dependencies, portrait-optimized 360x640 logical arena (y >= 166 safe zone),
 * progressive 4x4 -> 5x5 -> 6x6 sizing (every tile >= 52x52px WCAG 2.2 AAA),
 * single-tap 90-deg CW rotation with instant BFS surge illumination,
 * deterministic dailySeed topology support, dual-coded conduits (glowing solid white core vs muted dashed hollow),
 * comfortMode low-glare palette + 0.78 audio gain, pentatonic ascending surge audio,
 * desktop Arrow/WASD + Space/Enter + H/R + Escape parity, and strict Test 59 zero-pressure compliance
 * (never pops pause modals on visibilitychange or window.blur).
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  DIR_N,
  DIR_E,
  DIR_S,
  DIR_W,
  BAR_X,
  BAR_Y,
  BAR_W,
  BAR_H,
  HINT_BTN,
  RESET_BTN,
  PULSE_ANIM_SEC,
  STATUS_PLAY,
  STATUS_CLEARED,
  EVT_ROTATE,
  EVT_TERMINAL,
  EVT_CLEAR,
  EVT_NOOP,
  EVT_HINT,
  EVT_RESET,
  LumenPipeEngine,
} from "./engine.js";

const PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
const CHORD_CLEAR = [60, 64, 67, 72];
const AUDIO_THROTTLE_MS = 35;
const UNLIT_DASH = Object.freeze([4, 4]);
const EMPTY_DASH = Object.freeze([]);

const VIVID_THEME = {
  bgTop: "#070c1a",
  bgBottom: "#101b33",
  boardBg: "rgba(15, 23, 42, 0.88)",
  boardBorder: "rgba(34, 211, 238, 0.36)",
  cellBg: "rgba(21, 31, 52, 0.92)",
  cellLitBg: "rgba(16, 48, 68, 0.92)",
  cellBorder: "rgba(148, 163, 184, 0.16)",
  cellLitBorder: "rgba(34, 211, 238, 0.38)",
  pipeDarkOuter: "#334155",
  pipeDarkInner: "#1e293b",
  pipeDarkDash: "rgba(148, 163, 184, 0.38)",
  pipeLitOuter: "#22d3ee",
  pipeLitGlow: "rgba(34, 211, 238, 0.55)",
  pipeLitCore: "#f8fafc",
  sourceFill: "#fbbf24",
  sourceCore: "#fffbeb",
  termDarkFill: "#1e293b",
  termDarkStroke: "#64748b",
  termLitFill: "#34d399",
  termLitCore: "#ecfdf5",
  barBg: "rgba(30, 41, 59, 0.86)",
  barFill: "#22d3ee",
  btnBg: "rgba(30, 41, 59, 0.9)",
  btnBorder: "rgba(56, 189, 248, 0.38)",
  textMain: "#f8fafc",
  textSub: "rgba(203, 213, 225, 0.82)",
  cursorStroke: "#fbbf24",
  hintStroke: "#f472b6",
};

const COMFORT_THEME = {
  bgTop: "#131722",
  bgBottom: "#1b2231",
  boardBg: "rgba(26, 33, 48, 0.92)",
  boardBorder: "rgba(148, 163, 184, 0.34)",
  cellBg: "rgba(31, 40, 58, 0.92)",
  cellLitBg: "rgba(35, 56, 72, 0.92)",
  cellBorder: "rgba(148, 163, 184, 0.18)",
  cellLitBorder: "rgba(125, 185, 206, 0.36)",
  pipeDarkOuter: "#475569",
  pipeDarkInner: "#263145",
  pipeDarkDash: "rgba(203, 213, 225, 0.35)",
  pipeLitOuter: "#62aec7",
  pipeLitGlow: "rgba(98, 174, 199, 0.25)",
  pipeLitCore: "#e2e8f0",
  sourceFill: "#cfb05c",
  sourceCore: "#f8fafc",
  termDarkFill: "#263145",
  termDarkStroke: "#94a3b8",
  termLitFill: "#68b596",
  termLitCore: "#f1f5f9",
  barBg: "rgba(38, 46, 66, 0.86)",
  barFill: "#62aec7",
  btnBg: "rgba(36, 45, 64, 0.92)",
  btnBorder: "rgba(148, 163, 184, 0.34)",
  textMain: "#e2e8f0",
  textSub: "rgba(203, 213, 225, 0.72)",
  cursorStroke: "#cfb05c",
  hintStroke: "#c97ba3",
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

function strokeArms(ctx, mask, half) {
  ctx.beginPath();
  if (mask & DIR_N) {
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -half);
  }
  if (mask & DIR_E) {
    ctx.moveTo(0, 0);
    ctx.lineTo(half, 0);
  }
  if (mask & DIR_S) {
    ctx.moveTo(0, 0);
    ctx.lineTo(0, half);
  }
  if (mask & DIR_W) {
    ctx.moveTo(0, 0);
    ctx.lineTo(-half, 0);
  }
  ctx.stroke();
}

function drawPill(ctx, rect, label, accent, theme) {
  drawRoundRect(ctx, rect.x, rect.y, rect.w, rect.h, 12);
  ctx.fillStyle = theme.btnBg;
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = theme.textMain;
  ctx.font = "700 15px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, rect.x + rect.w * 0.5, rect.y + rect.h * 0.5);
}

function hitRect(wx, wy, rect) {
  return wx >= rect.x && wx <= rect.x + rect.w && wy >= rect.y && wy <= rect.y + rect.h;
}

export function mountLumenPipe(container, { audio, getSettings, onExit, onScoreSaved, dailySeed = null }) {
  container.innerHTML = "";
  container.className = "bd-stage";

  const hasDailySeed = dailySeed != null && Number.isFinite(Number(dailySeed));
  const dailyBaseSeed = hasDailySeed ? (Number(dailySeed) >>> 0) : 0;

  function resolveRunSeed() {
    if (hasDailySeed) {
      return (((dailyBaseSeed ^ 0x517cc1b7) >>> 0) || 1);
    }
    return (((Date.now() & 0xfffffff) ^ 0x51a7c3) >>> 0) || 1;
  }

  const canvas = document.createElement("canvas");
  canvas.className = "bd-canvas";
  canvas.style.touchAction = "none";
  canvas.setAttribute("aria-label", "光路旋轉 LUMEN PIPE 遊戲棋盤");
  container.appendChild(canvas);

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <div class="bd-hud-left">
      <button type="button" class="bd-btn-icon" data-action="exit" data-ui-control="1" aria-label="返回大廳">←</button>
      <div class="bd-stat">
        <span class="bd-label">關卡</span>
        <strong class="bd-val" data-field="stage">1</strong>
      </div>
    </div>
    <div class="bd-hud-center">
      <div class="bd-stat">
        <span class="bd-label">分數</span>
        <strong class="bd-val" data-field="score">0</strong>
      </div>
      <div class="bd-stat">
        <span class="bd-label">步數 / 基準</span>
        <strong class="bd-val" data-field="moves">0/1</strong>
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

  const stageEl = hud.querySelector('[data-field="stage"]');
  const scoreEl = hud.querySelector('[data-field="score"]');
  const movesEl = hud.querySelector('[data-field="moves"]');
  const bestEl = hud.querySelector('[data-field="best"]');
  const exitBtn = hud.querySelector('[data-action="exit"]');

  const ctx = canvas.getContext("2d");
  const feel = new FeelKit();

  const saved = loadState().records?.["lumen-pipe"];
  let bestScore = Math.max(0, Number(saved?.bestScore || 0));

  const engine = new LumenPipeEngine(resolveRunSeed());

  // Scratch pointer coordinates (zero-GC)
  const tmpPt = { x: 0, y: 0 };

  let dpr = 1;
  let viewW = WORLD_W;
  let viewH = WORLD_H;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let canvasRect = null;
  let bgGrad = null;
  let bgGradComfort = null;

  let cursorIdx = engine.sourceIdx;
  let showKeyboardCursor = false;
  let activePointerId = -1;
  let lastAudioMs = 0;
  let lastPersistedScore = 0;

  let lastStageText = "";
  let lastScoreText = "";
  let lastMovesText = "";
  let lastBestText = "";

  let rafId = 0;
  let lastTs = 0;
  let destroyed = false;

  function syncHud() {
    const stTxt = `${engine.stage}`;
    const scTxt = `${engine.score}`;
    const mvTxt = `${engine.moves}/${engine.parMoves}`;
    const bsTxt = `${Math.max(bestScore, engine.score)}`;

    if (stTxt !== lastStageText) {
      stageEl.textContent = stTxt;
      lastStageText = stTxt;
    }
    if (scTxt !== lastScoreText) {
      scoreEl.textContent = scTxt;
      lastScoreText = scTxt;
    }
    if (mvTxt !== lastMovesText) {
      movesEl.textContent = mvTxt;
      lastMovesText = mvTxt;
    }
    if (bsTxt !== lastBestText) {
      bestEl.textContent = bsTxt;
      lastBestText = bsTxt;
    }
  }

  function persistProgress() {
    if (engine.score <= lastPersistedScore) return;
    lastPersistedScore = engine.score;
    const prevBest = bestScore;
    if (engine.score > bestScore) bestScore = engine.score;
    const eff = Math.min(100, Math.round((engine.parMoves / Math.max(1, engine.moves)) * 100));
    const rank = engine.moves <= engine.parMoves ? "S" : engine.moves <= engine.parMoves + 4 ? "A" : "B";
    const updated = recordGameResult("lumen-pipe", {
      score: engine.score,
      combo: engine.bestStreak,
      rank,
      accuracy: eff,
    });
    if (typeof onScoreSaved === "function") {
      onScoreSaved(updated, Boolean(updated?.isNewBest || engine.score > prevBest));
    }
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
    canvasRect = canvas.getBoundingClientRect();
  }

  function clientToWorld(clientX, clientY) {
    const rect = canvasRect || (canvasRect = canvas.getBoundingClientRect());
    tmpPt.x = (clientX - rect.left - offsetX) / scale;
    tmpPt.y = (clientY - rect.top - offsetY) / scale;
    return tmpPt;
  }

  function playEvents() {
    if (!engine.evtCount) return;
    const nowMs = performance.now();
    const comfort = Boolean(getSettings?.().comfortMode);
    const audioNow = audio?.currentTime ?? audio?.ctx?.currentTime ?? 0;
    const gainScale = comfort ? 0.78 : 1;

    for (let i = 0; i < engine.evtCount; i++) {
      const type = engine.evtType[i];
      const a = engine.evtA[i];
      const b = engine.evtB[i];

      if (type === EVT_ROTATE) {
        if (nowMs - lastAudioMs >= AUDIO_THROTTLE_MS) {
          lastAudioMs = nowMs;
          const ratio = engine.litCount / Math.max(1, engine.totalCells);
          const noteIdx = Math.min(PENTATONIC.length - 1, Math.floor(ratio * PENTATONIC.length));
          if (b > 0) {
            audio?.playLead?.(audioNow, PENTATONIC[noteIdx], 0.085, 0.14 * gainScale);
          } else {
            audio?.playLead?.(audioNow, 48 + (noteIdx % 5) * 2, 0.045, 0.09 * gainScale);
          }
        }
        const rect = engine.getCellRect(a);
        if (b > 0) {
          feel.spawnBurst(rect.x + rect.w * 0.5, rect.y + rect.h * 0.5, 5, comfort ? "#62aec7" : "#22d3ee", 60, 150, 3.5, comfort);
        }
      } else if (type === EVT_TERMINAL) {
        const noteIdx = Math.min(PENTATONIC.length - 1, 3 + (a % 6));
        audio?.playLead?.(audioNow + 0.02, PENTATONIC[noteIdx], 0.13, 0.14 * gainScale);
      } else if (type === EVT_CLEAR) {
        for (let k = 0; k < CHORD_CLEAR.length; k++) {
          audio?.playLead?.(audioNow + k * 0.045, CHORD_CLEAR[k], 0.24, 0.14 * gainScale);
        }
        feel.spawnRing(
          engine.boardX + engine.boardPx * 0.5,
          engine.boardY + engine.boardPx * 0.5,
          16,
          comfort ? 72 : 120,
          comfort ? "#62aec7" : "#22d3ee",
          0.34,
          4,
          comfort
        );
        persistProgress();
      } else if (type === EVT_HINT || type === EVT_RESET) {
        audio?.playUiClick?.();
      } else if (type === EVT_NOOP) {
        audio?.playUiClick?.(180);
      }
    }

    engine.clearEvents();
  }

  function handlePointerDown(e) {
    if (destroyed) return;
    if (e.button !== undefined && e.button !== 0) return;
    if (activePointerId !== -1 && activePointerId !== e.pointerId) return;

    activePointerId = e.pointerId;
    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore capture errors in headless or unsupported environments
    }

    audio?.unlock?.();
    showKeyboardCursor = false;

    const pt = clientToWorld(e.clientX, e.clientY);
    const cellIdx = engine.hitTestCell(pt.x, pt.y);
    if (cellIdx >= 0) {
      cursorIdx = cellIdx;
      engine.rotateCell(cellIdx);
      playEvents();
      syncHud();
      return;
    }

    if (hitRect(pt.x, pt.y, HINT_BTN)) {
      const idx = engine.requestHint();
      if (idx >= 0) cursorIdx = idx;
      playEvents();
      syncHud();
      return;
    }

    if (hitRect(pt.x, pt.y, RESET_BTN)) {
      engine.resetCurrentStage();
      playEvents();
      syncHud();
    }
  }

  function releasePointer(e) {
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
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target && (e.target.isContentEditable || e.target.closest?.("button, input, textarea, select"))) {
      return;
    }

    const key = e.key;
    if (key === "Escape") {
      if (e.repeat) return;
      e.preventDefault();
      persistProgress();
      onExit?.();
      return;
    }

    const g = engine.grid;
    if (cursorIdx < 0 || cursorIdx >= engine.totalCells) {
      cursorIdx = engine.sourceIdx;
    }

    let r = (cursorIdx / g) | 0;
    let c = cursorIdx - r * g;

    if (key === "ArrowUp" || key === "w" || key === "W") {
      e.preventDefault();
      showKeyboardCursor = true;
      r = (r - 1 + g) % g;
      cursorIdx = r * g + c;
    } else if (key === "ArrowDown" || key === "s" || key === "S") {
      e.preventDefault();
      showKeyboardCursor = true;
      r = (r + 1) % g;
      cursorIdx = r * g + c;
    } else if (key === "ArrowLeft" || key === "a" || key === "A") {
      e.preventDefault();
      showKeyboardCursor = true;
      c = (c - 1 + g) % g;
      cursorIdx = r * g + c;
    } else if (key === "ArrowRight" || key === "d" || key === "D") {
      e.preventDefault();
      showKeyboardCursor = true;
      c = (c + 1) % g;
      cursorIdx = r * g + c;
    } else if (key === " " || key === "Enter") {
      if (e.repeat) return;
      e.preventDefault();
      audio?.unlock?.();
      showKeyboardCursor = true;
      engine.rotateCell(cursorIdx);
      playEvents();
      syncHud();
    } else if (key === "h" || key === "H") {
      if (e.repeat) return;
      e.preventDefault();
      audio?.unlock?.();
      const idx = engine.requestHint();
      if (idx >= 0) {
        cursorIdx = idx;
        showKeyboardCursor = true;
      }
      playEvents();
      syncHud();
    } else if (key === "r" || key === "R") {
      if (e.repeat) return;
      e.preventDefault();
      audio?.unlock?.();
      engine.resetCurrentStage();
      playEvents();
      syncHud();
    }
  }

  function handleExitClick(e) {
    e.currentTarget?.blur?.();
    audio?.playUiClick?.();
    persistProgress();
    onExit?.();
  }

  function drawPipeArms(mask, half, lit, theme, comfort) {
    const outerW = Math.max(10, half * 0.44);
    const innerW = Math.max(4, half * 0.16);

    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (lit) {
      if (!comfort) {
        ctx.shadowColor = theme.pipeLitGlow;
        ctx.shadowBlur = 10;
      }
      ctx.strokeStyle = theme.pipeLitOuter;
      ctx.lineWidth = outerW;
      strokeArms(ctx, mask, half);

      ctx.shadowBlur = 0;
      ctx.strokeStyle = theme.pipeLitCore;
      ctx.lineWidth = innerW;
      strokeArms(ctx, mask, half);
    } else {
      ctx.strokeStyle = theme.pipeDarkOuter;
      ctx.lineWidth = outerW;
      strokeArms(ctx, mask, half);

      ctx.strokeStyle = theme.pipeDarkInner;
      ctx.lineWidth = outerW * 0.56;
      strokeArms(ctx, mask, half);

      // Dual-coded dashed inner seam for unlit pipes (readable in grayscale, zero-GC)
      ctx.setLineDash(UNLIT_DASH);
      ctx.strokeStyle = theme.pipeDarkDash;
      ctx.lineWidth = 1.6;
      strokeArms(ctx, mask, half);
      ctx.setLineDash(EMPTY_DASH);
    }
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

    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    // Board frame
    drawRoundRect(
      ctx,
      engine.boardX - 6,
      engine.boardY - 6,
      engine.boardPx + 12,
      engine.boardPx + 12,
      14
    );
    ctx.fillStyle = theme.boardBg;
    ctx.fill();
    ctx.strokeStyle =
      engine.status === STATUS_CLEARED ? theme.pipeLitOuter : theme.boardBorder;
    ctx.lineWidth = engine.status === STATUS_CLEARED ? 2.4 : 1.5;
    ctx.stroke();

    const g = engine.grid;
    const cell = engine.cellSize;
    const half = cell * 0.5;
    const stride = cell + engine.gap;

    for (let i = 0; i < engine.totalCells; i++) {
      const r = (i / g) | 0;
      const c = i - r * g;
      const x = engine.boardX + c * stride;
      const y = engine.boardY + r * stride;
      const lit = engine.litMask[i] === 1;
      const pulse = engine.pulseAnim[i] / PULSE_ANIM_SEC;

      // Cell tile background
      drawRoundRect(ctx, x, y, cell, cell, 8);
      ctx.fillStyle = lit ? theme.cellLitBg : theme.cellBg;
      ctx.fill();
      ctx.strokeStyle = lit ? theme.cellLitBorder : theme.cellBorder;
      ctx.lineWidth = 1;
      ctx.stroke();

      if (pulse > 0 && !comfort) {
        ctx.globalAlpha = pulse * 0.25;
        drawRoundRect(ctx, x + 1, y + 1, cell - 2, cell - 2, 7);
        ctx.fillStyle = theme.pipeLitOuter;
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // Rotated pipe arms
      ctx.save();
      ctx.translate(x + half, y + half);
      if (engine.rotAnim[i] !== 0) {
        ctx.rotate(engine.rotAnim[i]);
      }

      drawPipeArms(engine.currMask[i], half - 2, lit, theme, comfort);

      // Center hub / source / terminal node
      if (i === engine.sourceIdx) {
        const sr = Math.max(9, half * 0.42);
        if (!comfort) {
          ctx.shadowColor = theme.sourceFill;
          ctx.shadowBlur = 12;
        }
        ctx.fillStyle = theme.sourceFill;
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const ang = (k * Math.PI) / 4;
          const rad = k % 2 === 0 ? sr : sr * 0.72;
          const px = Math.cos(ang) * rad;
          const py = Math.sin(ang) * rad;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.fillStyle = theme.sourceCore;
        ctx.beginPath();
        ctx.arc(0, 0, sr * 0.38, 0, Math.PI * 2);
        ctx.fill();
      } else if (engine.isTerminal[i] === 1) {
        const tr = Math.max(7, half * 0.34);
        if (lit) {
          if (!comfort) {
            ctx.shadowColor = theme.termLitFill;
            ctx.shadowBlur = 10;
          }
          ctx.fillStyle = theme.termLitFill;
          ctx.beginPath();
          ctx.arc(0, 0, tr, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;

          ctx.fillStyle = theme.termLitCore;
          ctx.beginPath();
          ctx.arc(0, 0, tr * 0.44, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Dual-coded hollow diamond socket for unlit terminal
          ctx.fillStyle = theme.termDarkFill;
          ctx.strokeStyle = theme.termDarkStroke;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(0, -tr);
          ctx.lineTo(tr, 0);
          ctx.lineTo(0, tr);
          ctx.lineTo(-tr, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      } else {
        // Pipe elbow/junction center cap
        ctx.fillStyle = lit ? theme.pipeLitCore : theme.pipeDarkOuter;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(3, half * 0.14), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      // Hint pulse ring
      if (engine.hintIdx === i && engine.hintTimer > 0) {
        const blink = comfort ? 0.8 : 0.55 + 0.45 * Math.sin(engine.timeSec * 10);
        ctx.globalAlpha = blink;
        drawRoundRect(ctx, x + 2, y + 2, cell - 4, cell - 4, 7);
        ctx.strokeStyle = theme.hintStroke;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Keyboard focus cursor
      if (showKeyboardCursor && cursorIdx === i) {
        drawRoundRect(ctx, x + 1.5, y + 1.5, cell - 3, cell - 3, 7);
        ctx.strokeStyle = theme.cursorStroke;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
    }

    // Powered coverage progress bar
    const ratio = engine.litCount / Math.max(1, engine.totalCells);
    drawRoundRect(ctx, BAR_X, BAR_Y, BAR_W, BAR_H, 6);
    ctx.fillStyle = theme.barBg;
    ctx.fill();

    const fillW = Math.max(8, BAR_W * ratio);
    drawRoundRect(ctx, BAR_X, BAR_Y, fillW, BAR_H, 6);
    ctx.fillStyle = engine.status === STATUS_CLEARED ? theme.termLitFill : theme.barFill;
    ctx.fill();

    // Compact status caption between bar and buttons
    ctx.fillStyle = theme.textSub;
    ctx.font = "600 11px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(
      `通電 ${engine.litCount}/${engine.totalCells} · 節點 ${engine.litTerminals}/${engine.totalTerminals}`,
      BAR_X,
      BAR_Y + 21
    );
    ctx.textAlign = "right";
    const rightCaption =
      engine.status === STATUS_CLEARED
        ? hasDailySeed
          ? "全線通電 · 每日同盤"
          : "全線通電！"
        : hasDailySeed
          ? "每日同盤 · 單擊旋轉"
          : `${engine.grid}×${engine.grid} 單擊旋轉`;
    ctx.fillText(rightCaption, BAR_X + BAR_W, BAR_Y + 21);

    // Bottom WCAG AAA action pills (52px height)
    drawPill(ctx, HINT_BTN, "提示 (H)", theme.hintStroke, theme);
    drawPill(ctx, RESET_BTN, "重來 (R)", theme.btnBorder, theme);

    feel.render?.(ctx, WORLD_W, WORLD_H, { comfort });
    ctx.restore();
  }

  function frame(ts) {
    if (destroyed) return;
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;

    const comfort = Boolean(getSettings?.()?.comfortMode);
    const prevStage = engine.stage;
    engine.step(dt);
    feel.step(dt, comfort);

    if (engine.stage !== prevStage) {
      cursorIdx = engine.sourceIdx;
      syncHud();
    }

    render(comfort);
    rafId = requestAnimationFrame(frame);
  }

  canvas.addEventListener("pointerdown", handlePointerDown);
  canvas.addEventListener("pointerup", releasePointer);
  canvas.addEventListener("pointercancel", releasePointer);
  canvas.addEventListener("lostpointercapture", releasePointer);
  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("resize", resize);
  exitBtn.addEventListener("click", handleExitClick);

  resize();
  syncHud();
  rafId = requestAnimationFrame(frame);

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      persistProgress();
      canvas.removeEventListener("pointerdown", handlePointerDown);
      canvas.removeEventListener("pointerup", releasePointer);
      canvas.removeEventListener("pointercancel", releasePointer);
      canvas.removeEventListener("lostpointercapture", releasePointer);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", resize);
      exitBtn.removeEventListener("click", handleExitClick);
      feel.reset?.();
      canvasRect = null;
      bgGrad = null;
      bgGradComfort = null;
      container.innerHTML = "";
    },
  };
}
