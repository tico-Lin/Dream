/**
 * Dream 2.0 — PRISM MATCH Cartridge (7x7 Zero-Pressure Neon Match-3)
 * Zero external dependencies, portrait-optimized 360x640 logical arena (y >= 166 safe zone),
 * WCAG AAA 46x46px touch cells, dual-coded geometric gems (Circle/Diamond/Triangle/Square/Star),
 * snappy <= 135ms swap/clear/fall animations, pentatonic ascending cascade audio,
 * comfortMode low-glare palette, desktop mouse + Arrow/WASD keyboard parity,
 * and strict Test 59 zero-pressure compliance (never pops pause modals on focus loss).
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  PLAY_TOP,
  GRID,
  BOARD_LEN,
  CELL_SIZE,
  BOARD_PX,
  BOARD_X,
  BOARD_Y,
  PHASE_IDLE,
  PHASE_SWAP,
  PHASE_SWAP_BACK,
  PHASE_CLEAR,
  PHASE_FALL,
  PHASE_OVER,
  DUR_SWAP,
  DUR_CLEAR,
  DUR_FALL,
  EVT_SWAP,
  EVT_SWAP_INVALID,
  EVT_CLEAR,
  EVT_SHUFFLE,
  EVT_BONUS_MOVE,
  EVT_GAME_OVER,
  PrismMatchEngine,
} from "./engine.js";

const PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
const CHORD_CASCADE = [64, 67, 71, 76];
const CHORD_OVER = [55, 59, 62];
const SWIPE_PX = 18;

const VIVID_GEMS = [
  { fill: "#38bdf8", stroke: "#bae6fd", inner: "#082f49" }, // 0: Circle
  { fill: "#fbbf24", stroke: "#fef08a", inner: "#451a03" }, // 1: Diamond
  { fill: "#f472b6", stroke: "#fbcfe8", inner: "#500724" }, // 2: Triangle
  { fill: "#34d399", stroke: "#a7f3d0", inner: "#064e3b" }, // 3: Square
  { fill: "#a78bfa", stroke: "#ddd6fe", inner: "#2e1065" }, // 4: Star
];

const COMFORT_GEMS = [
  { fill: "#67b7dc", stroke: "#cbd5e1", inner: "#162436" },
  { fill: "#d9b45a", stroke: "#e2e8f0", inner: "#2b2110" },
  { fill: "#cc7fa8", stroke: "#e2e8f0", inner: "#2e1824" },
  { fill: "#6ab89b", stroke: "#cbd5e1", inner: "#132a22" },
  { fill: "#9c8bd1", stroke: "#e2e8f0", inner: "#211c36" },
];

const VIVID_UI = {
  bgTop: "#080d1c",
  bgBottom: "#121a33",
  boardBg: "rgba(15, 23, 42, 0.84)",
  boardBorder: "rgba(56, 189, 248, 0.34)",
  cellAlt: "rgba(30, 41, 59, 0.55)",
  selectStroke: "#f8fafc",
  hintStroke: "#fbbf24",
  cursorStroke: "#00f5d4",
  subText: "rgba(203, 213, 225, 0.80)",
  bonusText: "#fbbf24",
};

const COMFORT_UI = {
  bgTop: "#131722",
  bgBottom: "#1b2130",
  boardBg: "rgba(26, 33, 48, 0.90)",
  boardBorder: "rgba(148, 163, 184, 0.32)",
  cellAlt: "rgba(38, 46, 66, 0.50)",
  selectStroke: "#e2e8f0",
  hintStroke: "#d9b45a",
  cursorStroke: "#67b7dc",
  subText: "rgba(203, 213, 225, 0.72)",
  bonusText: "#d9b45a",
};

function easeOutCubic(t) {
  const u = 1 - Math.max(0, Math.min(1, t));
  return 1 - u * u * u;
}

/**
 * Dual-coded geometric gem renderer (each kind has a distinct silhouette + inner emblem).
 */
function drawGemShape(ctx, kind, cx, cy, r, style) {
  ctx.fillStyle = style.fill;
  ctx.strokeStyle = style.stroke;
  ctx.lineWidth = 2;

  if (kind === 0) {
    // Circle + inner ring
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = style.inner;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.44, 0, Math.PI * 2);
    ctx.stroke();
  } else if (kind === 1) {
    // Diamond + inner dot
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 1.08);
    ctx.lineTo(cx + r * 1.02, cy);
    ctx.lineTo(cx, cy + r * 1.08);
    ctx.lineTo(cx - r * 1.02, cy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = style.inner;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 2) {
    // Triangle + inner bar
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 1.02);
    ctx.lineTo(cx + r * 1.02, cy + r * 0.86);
    ctx.lineTo(cx - r * 1.02, cy + r * 0.86);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = style.inner;
    ctx.fillRect(cx - r * 0.34, cy + r * 0.12, r * 0.68, r * 0.24);
  } else if (kind === 3) {
    // Rounded Square + inner square
    const s = r * 0.88;
    ctx.beginPath();
    ctx.roundRect(cx - s, cy - s, s * 2, s * 2, 5);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = style.inner;
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - s * 0.44, cy - s * 0.44, s * 0.88, s * 0.88);
  } else {
    // 4-point Star + center cross
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4 - Math.PI / 2;
      const rad = i % 2 === 0 ? r * 1.08 : r * 0.48;
      const px = cx + Math.cos(ang) * rad;
      const py = cy + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = style.inner;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function mountPrismMatch(container, { audio, dailySeed = null, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.className = "game-stage prism-match-stage";

  const isDailyRun = Number.isFinite(dailySeed) && dailySeed > 0;
  function resolveRunSeed() {
    if (isDailyRun) return (dailySeed >>> 0) || 1;
    return ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0) || 1;
  }

  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
  canvas.style.touchAction = "none";
  canvas.setAttribute("aria-label", "光稜三消 7×7 稜鏡棋盤");
  container.appendChild(canvas);
  const ctx = canvas.getContext("2d");

  const initialBest = loadState().records["prism-match"]?.bestScore || 0;

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <button class="pill-btn" data-ui-control="1" id="pmBackBtn" aria-label="返回大廳">← 大廳</button>
    <div class="bd-score-box" aria-live="polite">
      <div class="bd-score-val" id="pmScore">0</div>
      <div class="bd-stems">
        <span class="on" id="pmMoves">剩餘 30 步</span>
        <span class="on" id="pmCombo">連消 ×1</span>
        <span class="on" id="pmBest">最佳 ${initialBest.toLocaleString()}</span>
      </div>
    </div>
    <button class="pill-btn" data-ui-control="1" id="pmRestartBtn" aria-label="重新開始">↻</button>
  `;
  container.appendChild(hud);

  const overlay = document.createElement("div");
  overlay.className = "bd-overlay hidden";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "光稜三消結算");
  overlay.setAttribute("data-ui-control", "1");
  overlay.innerHTML = `
    <div class="bd-result-card">
      <div class="bd-result-rank" id="pmResultRank">B</div>
      <h2 id="pmResultTitle">三消結算</h2>
      <p id="pmResultSub" style="color:var(--muted,#94a3b8);margin:0 0 12px;font-size:14px;">點擊再來一局</p>
      <div class="bd-result-stats">
        <div><span>本局分數</span><strong id="pmFinalScore">0</strong></div>
        <div><span>歷史最佳</span><strong id="pmFinalBest">${initialBest.toLocaleString()}</strong></div>
        <div><span>最高連消</span><strong id="pmFinalCascade">×1</strong></div>
      </div>
      <div class="bd-result-actions">
        <button class="primary-btn" data-ui-control="1" id="pmPlayAgainBtn">再來一局</button>
        <button class="ghost-btn" data-ui-control="1" id="pmReturnHubBtn">返回大廳</button>
      </div>
    </div>
  `;
  container.appendChild(overlay);

  const backBtn = hud.querySelector("#pmBackBtn");
  const restartBtn = hud.querySelector("#pmRestartBtn");
  const scoreEl = hud.querySelector("#pmScore");
  const movesEl = hud.querySelector("#pmMoves");
  const comboEl = hud.querySelector("#pmCombo");
  const bestEl = hud.querySelector("#pmBest");
  const resultRankEl = overlay.querySelector("#pmResultRank");
  const resultTitleEl = overlay.querySelector("#pmResultTitle");
  const resultSubEl = overlay.querySelector("#pmResultSub");
  const finalScoreEl = overlay.querySelector("#pmFinalScore");
  const finalBestEl = overlay.querySelector("#pmFinalBest");
  const finalCascadeEl = overlay.querySelector("#pmFinalCascade");
  const playAgainBtn = overlay.querySelector("#pmPlayAgainBtn");
  const returnHubBtn = overlay.querySelector("#pmReturnHubBtn");

  const engine = new PrismMatchEngine({ seed: resolveRunSeed() });
  const feel = new FeelKit();

  let bestScore = initialBest;
  let savedRun = false;
  let destroyed = false;
  let rafId = 0;
  let lastFrameMs = 0;

  // Selection & pointer drag state
  let selectedIdx = -1;
  let activePointerId = null;
  let dragStartIdx = -1;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragSwapped = false;

  // Desktop keyboard cursor
  let kbCursor = -1;

  // Floating toast (zero-GC scalars)
  let toastText = "";
  let toastTimer = 0;

  // Layout
  let viewW = WORLD_W;
  let viewH = WORLD_H;
  let dpr = 1;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let canvasRect = null;

  // Dirty-checked HUD scalars
  let lastHudScore = -1;
  let lastHudMoves = -1;
  let lastHudCascade = -1;
  let lastHudBest = -1;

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
  }

  function clientToCell(clientX, clientY) {
    if (!canvasRect || canvasRect.width <= 0 || scale <= 0) return -1;
    const wx = (clientX - canvasRect.left - offsetX) / scale;
    const wy = (clientY - canvasRect.top - offsetY) / scale;
    const c = Math.floor((wx - BOARD_X) / CELL_SIZE);
    const r = Math.floor((wy - BOARD_Y) / CELL_SIZE);
    if (c < 0 || c >= GRID || r < 0 || r >= GRID) return -1;
    return r * GRID + c;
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
    const dispCascade = Math.max(1, engine.cascadeDepth || engine.maxCascade || 1);
    if (force || dispCascade !== lastHudCascade) {
      lastHudCascade = dispCascade;
      comboEl.textContent = `連消 ×${dispCascade}`;
    }
    const dispBest = Math.max(bestScore, engine.score);
    if (force || dispBest !== lastHudBest) {
      lastHudBest = dispBest;
      bestEl.textContent = `最佳 ${dispBest.toLocaleString()}`;
    }
  }

  function persistScore() {
    if (savedRun || engine.score <= 0) return;
    savedRun = true;
    const res = recordGameResult("prism-match", {
      score: engine.score,
      combo: engine.maxCascade,
      rank: engine.getRank(),
    });
    if (res?.record?.bestScore > bestScore) {
      bestScore = res.record.bestScore;
    }
    onScoreSaved?.(res);
  }

  function showGameOver() {
    const prevBest = bestScore;
    persistScore();
    const isNewBest = engine.score > prevBest && engine.score > 0;
    resultRankEl.textContent = engine.getRank();
    resultTitleEl.textContent = (isNewBest ? "刷新最佳紀錄！" : "三消結算") + (isDailyRun ? "・每日同盤" : "");
    resultSubEl.textContent = `共消除 ${engine.totalCleared} 顆稜鏡・最高連消 ×${Math.max(1, engine.maxCascade)}`;
    finalScoreEl.textContent = engine.score.toLocaleString();
    finalBestEl.textContent = Math.max(bestScore, engine.score).toLocaleString();
    finalCascadeEl.textContent = `×${Math.max(1, engine.maxCascade)}`;
    overlay.classList.remove("hidden");
    playAgainBtn?.focus?.({ preventScroll: true });
  }

  function startNewRun() {
    persistScore();
    overlay.classList.add("hidden");
    savedRun = false;
    selectedIdx = -1;
    activePointerId = null;
    dragStartIdx = -1;
    dragSwapped = false;
    toastTimer = 0;
    feel.reset();
    engine.reset(resolveRunSeed());
    lastFrameMs = 0;
    syncHud(true);
  }

  function handleEngineEvents() {
    const comfort = Boolean(getSettings?.().comfortMode);
    const gems = comfort ? COMFORT_GEMS : VIVID_GEMS;
    const audioNow = audio?.currentTime || 0;

    for (let i = 0; i < engine.evtCount; i++) {
      const type = engine.evtType[i];
      const a = engine.evtA[i];
      const b = engine.evtB[i];

      if (type === EVT_SWAP) {
        audio?.playUiClick?.(440);
      } else if (type === EVT_SWAP_INVALID) {
        audio?.playHitFeedback?.("MISS");
      } else if (type === EVT_CLEAR) {
        const depth = Math.max(1, b);
        const midi = PENTATONIC[Math.min(PENTATONIC.length - 1, depth - 1)];
        audio?.playLead?.(audioNow, midi, 0.16, 0.17);
        if (depth >= 2 || a >= 4) {
          audio?.playChord?.(audioNow, CHORD_CASCADE, 0.2, 0.11);
        }
        // Spawn bursts on cleared cells (canonical 8-arg FeelKit signature)
        for (let idx = 0; idx < BOARD_LEN; idx++) {
          if (engine.matchMask[idx]) {
            const r = Math.floor(idx / GRID);
            const c = idx % GRID;
            const cx = BOARD_X + (c + 0.5) * CELL_SIZE;
            const cy = BOARD_Y + (r + 0.5) * CELL_SIZE;
            const kind = engine.board[idx];
            const color = gems[kind % gems.length].fill;
            feel.spawnBurst(cx, cy, comfort ? 3 : 6, color, 90, 260, 4, comfort);
          }
        }
        if (depth >= 2) {
          feel.spawnRing(
            WORLD_W * 0.5,
            BOARD_Y + BOARD_PX * 0.5,
            12,
            comfort ? 44 : 68,
            comfort ? "#d9b45a" : "#fbbf24",
            0.34,
            4,
            comfort
          );
          toastText = `連消 ×${depth}！`;
          toastTimer = 0.85;
        }
        feel.vibrate?.(10, comfort);
      } else if (type === EVT_BONUS_MOVE) {
        toastText = "+1 獎勵步數！";
        toastTimer = 0.9;
      } else if (type === EVT_SHUFFLE) {
        audio?.playChord?.(audioNow, CHORD_CASCADE, 0.22, 0.1);
        toastText = "無解自動重洗";
        toastTimer = 1.0;
      } else if (type === EVT_GAME_OVER) {
        audio?.playChord?.(audioNow, CHORD_OVER, 0.3, 0.14, true);
        showGameOver();
      }
    }
    engine.clearEvents();
  }

  let cachedBgGrad = null;
  let cachedBgComfort = null;
  let cachedBgH = -1;

  function render() {
    const comfort = Boolean(getSettings?.().comfortMode);
    const ui = comfort ? COMFORT_UI : VIVID_UI;
    const gems = comfort ? COMFORT_GEMS : VIVID_GEMS;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (!cachedBgGrad || cachedBgComfort !== comfort || cachedBgH !== viewH) {
      const g = ctx.createLinearGradient(0, 0, 0, viewH);
      g.addColorStop(0, ui.bgTop);
      g.addColorStop(1, ui.bgBottom);
      cachedBgGrad = g;
      cachedBgComfort = comfort;
      cachedBgH = viewH;
    }
    ctx.fillStyle = cachedBgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.translate(offsetX + feel.shakeX * scale, offsetY + feel.shakeY * scale);
    ctx.scale(scale, scale);

    // Board container frame
    ctx.fillStyle = ui.boardBg;
    ctx.strokeStyle = ui.boardBorder;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(BOARD_X - 6, BOARD_Y - 6, BOARD_PX + 12, BOARD_PX + 12, 14);
    ctx.fill();
    ctx.stroke();

    // Checkerboard subtle cells
    ctx.fillStyle = ui.cellAlt;
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        if ((r + c) % 2 === 1) {
          ctx.fillRect(BOARD_X + c * CELL_SIZE, BOARD_Y + r * CELL_SIZE, CELL_SIZE, CELL_SIZE);
        }
      }
    }

    // Clip to board interior for smooth falling entries
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(BOARD_X - 2, BOARD_Y - 2, BOARD_PX + 4, BOARD_PX + 4, 10);
    ctx.clip();

    const swapProg =
      engine.phase === PHASE_SWAP
        ? easeOutCubic(engine.phaseTimer / DUR_SWAP)
        : engine.phase === PHASE_SWAP_BACK
        ? 1 - easeOutCubic(engine.phaseTimer / DUR_SWAP)
        : 0;

    const clearProg =
      engine.phase === PHASE_CLEAR ? Math.min(1, engine.phaseTimer / DUR_CLEAR) : 0;

    const fallProg =
      engine.phase === PHASE_FALL ? easeOutCubic(engine.phaseTimer / DUR_FALL) : 1;

    const gemR = CELL_SIZE * 0.34;

    for (let i = 0; i < BOARD_LEN; i++) {
      const kind = engine.board[i];
      if (kind >= gems.length) continue;

      const r = Math.floor(i / GRID);
      const c = i % GRID;
      let cx = BOARD_X + (c + 0.5) * CELL_SIZE;
      let cy = BOARD_Y + (r + 0.5) * CELL_SIZE;
      let scaleGem = 1;

      if (engine.phase === PHASE_SWAP || engine.phase === PHASE_SWAP_BACK) {
        if (i === engine.swapA && engine.swapB >= 0) {
          const rb = Math.floor(engine.swapB / GRID);
          const cb = engine.swapB % GRID;
          cx += (cb - c) * CELL_SIZE * swapProg;
          cy += (rb - r) * CELL_SIZE * swapProg;
        } else if (i === engine.swapB && engine.swapA >= 0) {
          const ra = Math.floor(engine.swapA / GRID);
          const ca = engine.swapA % GRID;
          cx += (ca - c) * CELL_SIZE * swapProg;
          cy += (ra - r) * CELL_SIZE * swapProg;
        }
      } else if (engine.phase === PHASE_CLEAR && engine.matchMask[i]) {
        scaleGem = Math.max(0.05, 1 - clearProg);
      } else if (engine.phase === PHASE_FALL) {
        const fromR = engine.fallFromRow[i];
        if (fromR !== r) {
          const interpR = fromR + (r - fromR) * fallProg;
          cy = BOARD_Y + (interpR + 0.5) * CELL_SIZE;
        }
      }

      if (i === selectedIdx && engine.phase === PHASE_IDLE) {
        scaleGem = 1.12;
      }

      drawGemShape(ctx, kind, cx, cy, gemR * scaleGem, gems[kind]);
    }

    // Idle gentle hint pulse (3-second zero-text onboarding)
    const showHint =
      engine.phase === PHASE_IDLE &&
      engine.hintA >= 0 &&
      engine.hintB >= 0 &&
      ((engine.movesUsed === 0 && engine.idleSec >= 1.4) || engine.idleSec >= 4.2);

    if (showHint) {
      const pulse = comfort ? 0.65 : 0.45 + 0.45 * Math.sin(engine.idleSec * 5.2);
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.strokeStyle = ui.hintStroke;
      ctx.lineWidth = 2.5;
      for (let k = 0; k < 2; k++) {
        const hi = k === 0 ? engine.hintA : engine.hintB;
        const hr = Math.floor(hi / GRID);
        const hc = hi % GRID;
        ctx.strokeRect(
          BOARD_X + hc * CELL_SIZE + 3,
          BOARD_Y + hr * CELL_SIZE + 3,
          CELL_SIZE - 6,
          CELL_SIZE - 6
        );
      }
      ctx.restore();
    }

    // Selected cell highlight
    if (selectedIdx >= 0 && engine.phase === PHASE_IDLE) {
      const sr = Math.floor(selectedIdx / GRID);
      const sc = selectedIdx % GRID;
      ctx.strokeStyle = ui.selectStroke;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(
        BOARD_X + sc * CELL_SIZE + 2,
        BOARD_Y + sr * CELL_SIZE + 2,
        CELL_SIZE - 4,
        CELL_SIZE - 4
      );
    }

    // Keyboard cursor
    if (kbCursor >= 0 && engine.phase === PHASE_IDLE) {
      const kr = Math.floor(kbCursor / GRID);
      const kc = kbCursor % GRID;
      ctx.strokeStyle = ui.cursorStroke;
      ctx.lineWidth = 2;
      ctx.strokeRect(
        BOARD_X + kc * CELL_SIZE + 4,
        BOARD_Y + kr * CELL_SIZE + 4,
        CELL_SIZE - 8,
        CELL_SIZE - 8
      );
    }

    ctx.restore();

    // FeelKit bursts & rings
    feel.render(ctx);

    // Bottom status / toast strip
    ctx.textAlign = "center";
    if (toastTimer > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, toastTimer * 2);
      ctx.fillStyle = ui.bonusText;
      ctx.font = "700 16px system-ui, -apple-system, sans-serif";
      ctx.fillText(toastText, WORLD_W * 0.5, BOARD_Y + BOARD_PX + 42);
      ctx.restore();
    } else {
      ctx.fillStyle = ui.subText;
      ctx.font = "600 13px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        isDailyRun ? "滑動或點擊交換相鄰稜鏡・每日同盤" : "滑動或點擊交換相鄰稜鏡・4連／連消贈步",
        WORLD_W * 0.5,
        BOARD_Y + BOARD_PX + 42
      );
    }

    ctx.restore();
  }

  function loop(nowMs) {
    if (destroyed) return;
    rafId = requestAnimationFrame(loop);

    if (!lastFrameMs) {
      lastFrameMs = nowMs;
      render();
      return;
    }

    const rawDt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    feel.step(rawDt, Boolean(getSettings?.().comfortMode));
    engine.step(rawDt);
    handleEngineEvents();
    if (toastTimer > 0) toastTimer = Math.max(0, toastTimer - rawDt);

    syncHud(false);
    render();
  }

  function onPointerDown(e) {
    if (e.target && e.target.closest?.("[data-ui-control='1']")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (engine.phase !== PHASE_IDLE) return;
    if (activePointerId !== null && activePointerId !== e.pointerId) return;

    canvasRect = canvas.getBoundingClientRect();
    const cell = clientToCell(e.clientX, e.clientY);
    if (cell < 0) {
      selectedIdx = -1;
      return;
    }

    audio?.unlock?.();
    activePointerId = e.pointerId;
    dragStartIdx = cell;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    dragSwapped = false;
    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore synthetic pointers
    }
  }

  function onPointerMove(e) {
    if (e.pointerId !== activePointerId || dragSwapped || dragStartIdx < 0) return;
    if (engine.phase !== PHASE_IDLE) return;

    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;
    if (Math.abs(dx) < SWIPE_PX && Math.abs(dy) < SWIPE_PX) return;

    const r = Math.floor(dragStartIdx / GRID);
    const c = dragStartIdx % GRID;
    let nr = r;
    let nc = c;
    if (Math.abs(dx) >= Math.abs(dy)) {
      nc += dx > 0 ? 1 : -1;
    } else {
      nr += dy > 0 ? 1 : -1;
    }

    if (nr >= 0 && nr < GRID && nc >= 0 && nc < GRID) {
      dragSwapped = true;
      selectedIdx = -1;
      engine.trySwap(dragStartIdx, nr * GRID + nc);
    }
  }

  function onPointerUp(e) {
    if (e.pointerId !== activePointerId) return;
    const startCell = dragStartIdx;
    const didSwap = dragSwapped;
    activePointerId = null;
    dragStartIdx = -1;
    dragSwapped = false;

    if (didSwap || startCell < 0 || engine.phase !== PHASE_IDLE) return;

    // Tap-to-select & tap-adjacent-to-swap
    if (selectedIdx < 0) {
      selectedIdx = startCell;
      audio?.playUiClick?.(520);
    } else if (selectedIdx === startCell) {
      selectedIdx = -1;
    } else if (engine.isAdjacent(selectedIdx, startCell)) {
      const a = selectedIdx;
      selectedIdx = -1;
      engine.trySwap(a, startCell);
    } else {
      selectedIdx = startCell;
      audio?.playUiClick?.(520);
    }
  }

  function onPointerCancel() {
    activePointerId = null;
    dragStartIdx = -1;
    dragSwapped = false;
  }

  function onKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    const isInteractiveControl =
      tag === "BUTTON" || Boolean(e.target?.closest?.("[data-ui-control='1']"));

    if (e.code === "KeyR") {
      if (e.repeat || isInteractiveControl) return;
      e.preventDefault();
      startNewRun();
      return;
    }

    if (engine.phase === PHASE_OVER) {
      if ((e.code === "Space" || e.code === "Enter") && !e.repeat && !isInteractiveControl) {
        e.preventDefault();
        startNewRun();
      }
      return;
    }

    if (engine.phase !== PHASE_IDLE) return;

    const isMoveKey =
      e.code === "ArrowUp" ||
      e.code === "ArrowDown" ||
      e.code === "ArrowLeft" ||
      e.code === "ArrowRight" ||
      e.code === "KeyW" ||
      e.code === "KeyS" ||
      e.code === "KeyA" ||
      e.code === "KeyD";

    if (isMoveKey) {
      e.preventDefault();
      if (kbCursor < 0) kbCursor = Math.floor(BOARD_LEN / 2);
      const r = Math.floor(kbCursor / GRID);
      const c = kbCursor % GRID;
      let nr = r;
      let nc = c;
      if (e.code === "ArrowUp" || e.code === "KeyW") nr = Math.max(0, r - 1);
      else if (e.code === "ArrowDown" || e.code === "KeyS") nr = Math.min(GRID - 1, r + 1);
      else if (e.code === "ArrowLeft" || e.code === "KeyA") nc = Math.max(0, c - 1);
      else if (e.code === "ArrowRight" || e.code === "KeyD") nc = Math.min(GRID - 1, c + 1);

      const next = nr * GRID + nc;
      if (selectedIdx >= 0 && engine.isAdjacent(selectedIdx, next)) {
        const a = selectedIdx;
        selectedIdx = -1;
        kbCursor = next;
        audio?.unlock?.();
        engine.trySwap(a, next);
      } else {
        kbCursor = next;
      }
      return;
    }

    if (e.code === "Space" || e.code === "Enter") {
      if (isInteractiveControl || e.repeat) return;
      e.preventDefault();
      if (kbCursor < 0) kbCursor = Math.floor(BOARD_LEN / 2);
      selectedIdx = selectedIdx === kbCursor ? -1 : kbCursor;
      audio?.unlock?.();
      audio?.playUiClick?.(520);
    }
  }

  function onBackClick(e) {
    if (e?.detail > 0) backBtn.blur();
    persistScore();
    onExit?.();
  }

  function onRestartClick(e) {
    if (e?.detail > 0) restartBtn.blur();
    startNewRun();
  }

  function onPlayAgainClick(e) {
    if (e?.detail > 0) playAgainBtn.blur();
    startNewRun();
  }

  function onReturnHubClick(e) {
    if (e?.detail > 0) returnHubBtn.blur();
    persistScore();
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
  syncHud(true);
  rafId = requestAnimationFrame(loop);

  return {
    destroy() {
      persistScore();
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
      cachedBgGrad = null;
      feel.reset();
      container.innerHTML = "";
    },
  };
}
