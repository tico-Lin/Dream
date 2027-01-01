/**
 * Dream 2.0 — PRISM BOXES Cartridge (4x4 Spatial Territory Dots & Boxes)
 * Zero external dependencies, pure ESM, 360x640 portrait safe zone (BOARD_Y = 216 >= 166),
 * >= 44x44px edge touch bands, 3 objective AI tiers (輕鬆/標準/挑戰) + Local 2P (雙人),
 * dual-coded Cyan ○ / Rose ◆ boxes (vivid & comfortMode), FeelKit + AudioEngine feedback,
 * full dialog ARIA, zero per-frame GC, and strict DRM2- 2P isolation.
 */

import { FeelKit } from "../../core/feel-kit.js";
import { loadState, recordGameResult } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  GRID,
  DOTS,
  EDGE_COUNT,
  BOX_COUNT,
  CELL,
  BOARD_X,
  BOARD_Y,
  BOARD_W,
  BOARD_H,
  P1,
  P2,
  STATUS_PLAYING,
  STATUS_OVER,
  EVT_EDGE,
  EVT_CLAIM,
  EVT_AI_EDGE,
  EVT_OVER,
  PRISM_BOXES_MODES,
  PRISM_BOXES_MODE_ORDER,
  getEdgeEndpoints,
  PrismBoxesEngine,
} from "./engine.js";

const PREVIEW_DASH = Object.freeze([6, 5]);
const EMPTY_DASH = Object.freeze([]);
const PENTATONIC = Object.freeze([60, 62, 64, 67, 69, 72, 74, 76, 79]);
const CHORD_WIN = Object.freeze([60, 64, 67, 72]);
const CHORD_DRAW = Object.freeze([60, 65, 69]);
const CHORD_LOSE = Object.freeze([55, 58, 62]);

const VIVID_THEME = Object.freeze({
  bgTop: "#070c1a",
  bgBottom: "#111a34",
  boardBg: "rgba(11, 18, 36, 0.88)",
  boardBorder: "rgba(56, 189, 248, 0.34)",
  guideEdge: "rgba(148, 163, 184, 0.18)",
  dot: "#e2e8f0",
  dotGlow: "rgba(56, 189, 248, 0.45)",
  p1Edge: "#22d3ee",
  p1Fill: "rgba(34, 211, 238, 0.24)",
  p1Stroke: "#67e8f9",
  p2Edge: "#fb7185",
  p2Fill: "rgba(251, 113, 133, 0.24)",
  p2Stroke: "#fda4af",
  panelBg: "rgba(15, 23, 42, 0.82)",
  panelBorder: "rgba(148, 163, 184, 0.24)",
  text: "#f8fafc",
  muted: "#94a3b8",
  highlight: "#fbbf24",
});

const COMFORT_THEME = Object.freeze({
  bgTop: "#131722",
  bgBottom: "#1a2030",
  boardBg: "rgba(21, 27, 41, 0.92)",
  boardBorder: "rgba(148, 163, 184, 0.26)",
  guideEdge: "rgba(148, 163, 184, 0.14)",
  dot: "#cbd5e1",
  dotGlow: "rgba(148, 163, 184, 0.22)",
  p1Edge: "#5aa9bd",
  p1Fill: "rgba(90, 169, 189, 0.22)",
  p1Stroke: "#9bd0de",
  p2Edge: "#c4747e",
  p2Fill: "rgba(196, 116, 126, 0.22)",
  p2Stroke: "#dfa4ac",
  panelBg: "rgba(24, 30, 44, 0.88)",
  panelBorder: "rgba(148, 163, 184, 0.20)",
  text: "#e2e8f0",
  muted: "#94a3b8",
  highlight: "#c9a853",
});

function drawRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export function mountPrismBoxes(container, { audio, dailySeed = null, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.className = "game-stage prism-boxes-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
  canvas.style.touchAction = "none";
  canvas.setAttribute("aria-label", "棱鏡點格遊戲畫布");
  container.appendChild(canvas);
  const ctx = canvas.getContext("2d");

  const initialBest = loadState().records["prism-boxes"]?.bestScore || 0;

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <button class="pill-btn" data-ui-control="1" id="pbxBackBtn" aria-label="返回大廳">← 大廳</button>
    <div class="bd-score-box" aria-live="polite">
      <div class="bd-score-val" id="pbxScore">0 : 0</div>
      <div class="bd-stems">
        <span class="on" id="pbxModeTag">標準 AI</span>
        <span class="on" id="pbxBest">最佳 ${initialBest.toLocaleString()}</span>
      </div>
    </div>
    <button class="pill-btn" data-ui-control="1" id="pbxRestartBtn" aria-label="重新開始">↻</button>
  `;
  container.appendChild(hud);

  const modeBar = document.createElement("div");
  modeBar.className = "pb-mode-bar";
  modeBar.setAttribute("role", "group");
  modeBar.setAttribute("aria-label", "對弈模式");
  modeBar.setAttribute("data-ui-control", "1");
  modeBar.innerHTML = PRISM_BOXES_MODE_ORDER.map((id) => {
    const cfg = PRISM_BOXES_MODES[id];
    const active = id === "standard";
    return `<button class="pb-mode-btn${active ? " active" : ""}" type="button" data-ui-control="1" data-mode="${id}" aria-pressed="${active}">${cfg.label}</button>`;
  }).join("");
  container.appendChild(modeBar);

  const overlay = document.createElement("div");
  overlay.className = "bd-overlay hidden";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "pbxResultTitle");
  overlay.setAttribute("aria-label", "棱鏡點格結算");
  overlay.setAttribute("data-ui-control", "1");
  overlay.innerHTML = `
    <div class="bd-result-card">
      <div class="bd-rank" id="pbxResultRank">A</div>
      <h2 id="pbxResultTitle">對弈結算</h2>
      <p id="pbxResultSub" style="color:var(--muted,#94a3b8);margin:0 0 14px;font-size:14px;"></p>
      <div class="bd-result-grid">
        <div><span id="pbxLblA">P1 ○ 領地</span><strong id="pbxValA">0</strong></div>
        <div><span id="pbxLblB">AI ◆ 領地</span><strong id="pbxValB">0</strong></div>
        <div><span id="pbxLblC">本局積分</span><strong id="pbxValC">0</strong></div>
      </div>
      <div class="bd-result-actions">
        <button class="primary-btn" data-ui-control="1" id="pbxAgainBtn">再來一局</button>
        <button class="ghost-btn" data-ui-control="1" id="pbxHomeBtn">回大廳</button>
      </div>
    </div>
  `;
  container.appendChild(overlay);

  const backBtn = hud.querySelector("#pbxBackBtn");
  const restartBtn = hud.querySelector("#pbxRestartBtn");
  const scoreEl = hud.querySelector("#pbxScore");
  const modeTagEl = hud.querySelector("#pbxModeTag");
  const bestEl = hud.querySelector("#pbxBest");
  const modeBtns = Array.from(modeBar.querySelectorAll(".pb-mode-btn"));
  const resultRankEl = overlay.querySelector("#pbxResultRank");
  const resultTitleEl = overlay.querySelector("#pbxResultTitle");
  const resultSubEl = overlay.querySelector("#pbxResultSub");
  const lblA = overlay.querySelector("#pbxLblA");
  const lblB = overlay.querySelector("#pbxLblB");
  const lblC = overlay.querySelector("#pbxLblC");
  const valA = overlay.querySelector("#pbxValA");
  const valB = overlay.querySelector("#pbxValB");
  const valC = overlay.querySelector("#pbxValC");
  const againBtn = overlay.querySelector("#pbxAgainBtn");
  const homeBtn = overlay.querySelector("#pbxHomeBtn");

  const hasDailySeed = Number.isFinite(dailySeed);
  function resolveRunSeed() {
    return hasDailySeed
      ? (dailySeed >>> 0) || 1
      : (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
  }

  const feel = new FeelKit();
  const engine = new PrismBoxesEngine({
    mode: "standard",
    seed: resolveRunSeed(),
    bestScore: initialBest,
  });

  // Reusable scratch objects (zero GC on pointermove & render)
  const edgePts = { x1: 0, y1: 0, x2: 0, y2: 0, horizontal: true };
  const pointerWorld = { wx: 0, wy: 0 };
  let canvasRect = null;

  let bestScore = initialBest;
  let savedRun = false;
  let destroyed = false;
  let rafId = 0;
  let lastFrameMs = 0;

  let viewW = WORLD_W;
  let viewH = WORLD_H;
  let dpr = 1;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;

  let hoverEdge = -1;
  let focusEdge = 0;
  let popText = "";
  let popX = BOARD_X + BOARD_W * 0.5;
  let popY = BOARD_Y + 24;
  let popTimer = 0;

  // Cached HUD state
  let lastHudP1 = -1;
  let lastHudP2 = -1;
  let lastHudMode = "";
  let lastHudBest = -1;

  // Cached background gradient
  let cachedBgGrad = null;
  let cachedBgH = 0;
  let cachedBgComfort = null;

  function resize() {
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
    canvasRect = canvas.getBoundingClientRect();
  }

  function clientToWorld(clientX, clientY, out = pointerWorld) {
    const rect = canvasRect || canvas.getBoundingClientRect();
    out.wx = (clientX - rect.left - offsetX) / scale;
    out.wy = (clientY - rect.top - offsetY) / scale;
    return out;
  }

  function syncHud(force = false) {
    if (force || engine.p1Boxes !== lastHudP1 || engine.p2Boxes !== lastHudP2) {
      lastHudP1 = engine.p1Boxes;
      lastHudP2 = engine.p2Boxes;
      scoreEl.textContent = `${engine.p1Boxes} : ${engine.p2Boxes}`;
    }
    if (force || engine.mode !== lastHudMode) {
      lastHudMode = engine.mode;
      modeTagEl.textContent = engine.isTwoPlayer ? "同機雙人 2P" : `${engine.modeConfig.label} AI${hasDailySeed ? "・每日同盤" : ""}`;
    }
    const displayBest = Math.max(bestScore, engine.score);
    if (force || displayBest !== lastHudBest) {
      lastHudBest = displayBest;
      bestEl.textContent = engine.isTwoPlayer ? "雙人不計榜" : `最佳 ${displayBest.toLocaleString()}`;
    }
  }

  function syncModeButtons() {
    for (const btn of modeBtns) {
      const isAct = btn.dataset.mode === engine.mode;
      btn.classList.toggle("active", isAct);
      btn.setAttribute("aria-pressed", String(isAct));
    }
  }

  function persistScore() {
    // Strict DRM2- isolation: Local 2P matches never mutate single-player records
    if (engine.isTwoPlayer) return;
    if (savedRun || engine.status !== STATUS_OVER || engine.score <= 0) return;
    savedRun = true;
    const res = recordGameResult("prism-boxes", {
      score: engine.score,
      combo: engine.maxP1Chain,
      rank: engine.getRank(),
      trackId: engine.mode,
    });
    if (res?.record?.bestScore > bestScore) {
      bestScore = res.record.bestScore;
    }
    onScoreSaved?.(res);
  }

  function showGameOver() {
    const prevBest = bestScore;
    persistScore();

    if (engine.isTwoPlayer) {
      resultRankEl.textContent = engine.winner === P1 ? "P1" : engine.winner === P2 ? "P2" : "=";
      resultTitleEl.textContent =
        engine.winner === P1 ? "P1 ○ 獲勝！" : engine.winner === P2 ? "P2 ◆ 獲勝！" : "平手收官！";
      resultSubEl.textContent = "同機雙人對弈完賽（不寫入單人最佳紀錄）";
      lblA.textContent = "P1 ○ 領地";
      lblB.textContent = "P2 ◆ 領地";
      lblC.textContent = "總格數";
      valA.textContent = `${engine.p1Boxes}`;
      valB.textContent = `${engine.p2Boxes}`;
      valC.textContent = `${BOX_COUNT}`;
    } else {
      const isNewBest = engine.score > prevBest && engine.score > 0;
      resultRankEl.textContent = engine.getRank();
      resultTitleEl.textContent =
        engine.winner === P1
          ? isNewBest
            ? "刷新最佳紀錄！"
            : "奪陣勝利！"
          : engine.winner === 0
            ? "平手收官！"
            : "AI 搶先收官";
      resultSubEl.textContent = `${engine.modeConfig.label}模式・最高連下 ×${Math.max(1, engine.maxP1Chain)}${hasDailySeed ? "・每日同盤" : ""}`;
      lblA.textContent = "你的領地";
      lblB.textContent = "AI 領地";
      lblC.textContent = "本局積分";
      valA.textContent = `${engine.p1Boxes}`;
      valB.textContent = `${engine.p2Boxes}`;
      valC.textContent = engine.score.toLocaleString();
    }

    overlay.classList.remove("hidden");
    againBtn?.focus?.({ preventScroll: true });
  }

  function startNewRun(nextMode = engine.mode) {
    persistScore();
    overlay.classList.add("hidden");
    savedRun = false;
    hoverEdge = -1;
    popTimer = 0;
    feel.reset();
    engine.setMode(nextMode, resolveRunSeed());
    lastFrameMs = 0;
    syncModeButtons();
    syncHud(true);
  }

  function handleEngineEvents() {
    const comfort = Boolean(getSettings?.().comfortMode);
    const theme = comfort ? COMFORT_THEME : VIVID_THEME;
    const audioNow = audio?.currentTime || 0;

    for (let i = 0; i < engine.evtCount; i++) {
      const type = engine.evtType[i];
      const ex = engine.evtX[i];
      const ey = engine.evtY[i];
      const val = engine.evtVal[i];

      if (type === EVT_EDGE) {
        audio?.playUiClick?.(520);
        feel.spawnBurst(ex, ey, 6, theme.p1Edge, 65, 190, 3.2, comfort);
        feel.vibrate?.(8, comfort);
      } else if (type === EVT_AI_EDGE) {
        audio?.playUiClick?.(400);
        feel.spawnBurst(ex, ey, 6, theme.p2Edge, 65, 190, 3.2, comfort);
      } else if (type === EVT_CLAIM) {
        const isP1 = val > 0;
        const chain = Math.abs(val);
        const midi = PENTATONIC[Math.min(PENTATONIC.length - 1, chain - 1)];
        audio?.playLead?.(audioNow, isP1 ? midi + 12 : midi, 0.18, comfort ? 0.14 : 0.18);
        const col = isP1 ? theme.p1Edge : theme.p2Edge;
        feel.spawnBurst(ex, ey, 12, col, 80, 220, 3.6, comfort);
        feel.spawnRing(ex, ey, 8, comfort ? 26 : 38, col, 0.34, 3.2, comfort);
        feel.addShake(Math.min(0.42, 0.14 + chain * 0.05), comfort);
        feel.vibrate?.(14, comfort);
        popText = chain >= 2 ? `連下 ×${chain}` : "搶地 +1";
        popX = ex;
        popY = Math.max(BOARD_Y + 14, ey - 8);
        popTimer = 0.68;
      } else if (type === EVT_OVER) {
        if (val === P1) {
          audio?.playChord?.(audioNow, CHORD_WIN, 0.34, comfort ? 0.13 : 0.16);
          feel.addShake(0.32, comfort);
          feel.vibrate?.(22, comfort);
        } else if (val === 0) {
          audio?.playChord?.(audioNow, CHORD_DRAW, 0.28, comfort ? 0.11 : 0.14);
        } else {
          audio?.playChord?.(audioNow, CHORD_LOSE, 0.28, comfort ? 0.12 : 0.15, true);
          feel.addShake(0.38, comfort);
        }
        showGameOver();
      }
    }
    engine.clearEvents();
  }

  function render() {
    const comfort = Boolean(getSettings?.().comfortMode);
    const theme = comfort ? COMFORT_THEME : VIVID_THEME;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Cached backdrop gradient
    if (!cachedBgGrad || cachedBgH !== viewH || cachedBgComfort !== comfort) {
      cachedBgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
      cachedBgGrad.addColorStop(0, theme.bgTop);
      cachedBgGrad.addColorStop(1, theme.bgBottom);
      cachedBgH = viewH;
      cachedBgComfort = comfort;
    }
    ctx.fillStyle = cachedBgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    const shakeX = feel.shakeX || 0;
    const shakeY = feel.shakeY || 0;
    ctx.translate(offsetX + shakeX * scale, offsetY + shakeY * scale);
    ctx.scale(scale, scale);

    // 1. Turn indicator pill (y = 168..200, safely >= 166)
    const isP1Turn = engine.turn === P1;
    const activeCol = isP1Turn ? theme.p1Edge : theme.p2Edge;
    ctx.fillStyle = theme.panelBg;
    ctx.strokeStyle = activeCol;
    ctx.lineWidth = 1.5;
    drawRoundRect(ctx, 44, 168, 272, 32, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = theme.text;
    ctx.font = "700 13px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    const turnLabel =
      engine.status === STATUS_OVER
        ? "全盤收官"
        : isP1Turn
          ? engine.chainCount > 0
            ? "P1 ○ 連下回合！"
            : engine.isTwoPlayer
              ? "P1 ○ 玩家一回合"
              : "P1 ○ 你的回合"
          : engine.isTwoPlayer
            ? engine.chainCount > 0
              ? "P2 ◆ 連下回合！"
              : "P2 ◆ 玩家二回合"
            : "AI ◆ 思考中…";
    ctx.fillText(turnLabel, WORLD_W * 0.5, 189);

    // 2. Board container
    ctx.fillStyle = theme.boardBg;
    ctx.strokeStyle = theme.boardBorder;
    ctx.lineWidth = 1.5;
    drawRoundRect(ctx, BOARD_X - 14, BOARD_Y - 14, BOARD_W + 28, BOARD_H + 28, 16);
    ctx.fill();
    ctx.stroke();

    // 3. Claimed boxes with dual-coded geometric emblems (○ vs ◆)
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        const owner = engine.boxes[r * GRID + c];
        if (owner === 0) continue;
        const bx = BOARD_X + c * CELL;
        const by = BOARD_Y + r * CELL;
        const isP1Box = owner === P1;

        ctx.fillStyle = isP1Box ? theme.p1Fill : theme.p2Fill;
        drawRoundRect(ctx, bx + 5, by + 5, CELL - 10, CELL - 10, 8);
        ctx.fill();

        const cx = bx + CELL * 0.5;
        const cy = by + CELL * 0.5;
        ctx.strokeStyle = isP1Box ? theme.p1Stroke : theme.p2Stroke;
        ctx.lineWidth = 2.4;
        if (isP1Box) {
          ctx.beginPath();
          ctx.arc(cx, cy, 12, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(cx, cy - 13);
          ctx.lineTo(cx + 13, cy);
          ctx.lineTo(cx, cy + 13);
          ctx.lineTo(cx - 13, cy);
          ctx.closePath();
          ctx.stroke();
        }
      }
    }

    // 4. Unclaimed guide edges & claimed edges
    ctx.lineCap = "round";
    for (let e = 0; e < EDGE_COUNT; e++) {
      getEdgeEndpoints(e, edgePts);
      const owner = engine.edges[e];
      if (owner === 0) {
        ctx.strokeStyle = theme.guideEdge;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(edgePts.x1, edgePts.y1);
        ctx.lineTo(edgePts.x2, edgePts.y2);
        ctx.stroke();
      } else {
        const isLast = e === engine.lastEdge;
        ctx.strokeStyle = owner === P1 ? theme.p1Edge : theme.p2Edge;
        ctx.lineWidth = isLast ? 6.5 : 5;
        ctx.beginPath();
        ctx.moveTo(edgePts.x1, edgePts.y1);
        ctx.lineTo(edgePts.x2, edgePts.y2);
        ctx.stroke();
      }
    }

    // 5. Hovered / preview edge
    const previewIdx = hoverEdge >= 0 && engine.edges[hoverEdge] === 0 ? hoverEdge : -1;
    if (previewIdx >= 0 && engine.status === STATUS_PLAYING && (engine.isTwoPlayer || engine.turn === P1)) {
      getEdgeEndpoints(previewIdx, edgePts);
      ctx.save();
      ctx.strokeStyle = activeCol;
      ctx.lineWidth = 5;
      ctx.setLineDash(PREVIEW_DASH);
      ctx.beginPath();
      ctx.moveTo(edgePts.x1, edgePts.y1);
      ctx.lineTo(edgePts.x2, edgePts.y2);
      ctx.stroke();
      ctx.setLineDash(EMPTY_DASH);
      ctx.restore();
    }

    // 6. 5x5 Prism Vertex Dots
    for (let r = 0; r < DOTS; r++) {
      const dy = BOARD_Y + r * CELL;
      for (let c = 0; c < DOTS; c++) {
        const dx = BOARD_X + c * CELL;
        ctx.fillStyle = theme.dotGlow;
        ctx.beginPath();
        ctx.arc(dx, dy, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = theme.dot;
        ctx.beginPath();
        ctx.arc(dx, dy, 4.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 7. Bottom Scoreboard & Zero-Text Hint (y = 516..610)
    const cardY = 516;
    const cardW = 130;
    const cardH = 56;

    // P1 card
    ctx.fillStyle = theme.panelBg;
    ctx.strokeStyle = isP1Turn && engine.status === STATUS_PLAYING ? theme.p1Edge : theme.panelBorder;
    ctx.lineWidth = isP1Turn ? 1.8 : 1.2;
    drawRoundRect(ctx, 44, cardY, cardW, cardH, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = theme.p1Stroke;
    ctx.font = "700 12px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("P1 ○ 領地", 44 + cardW * 0.5, cardY + 21);
    ctx.fillStyle = theme.text;
    ctx.font = "800 22px system-ui, -apple-system, sans-serif";
    ctx.fillText(`${engine.p1Boxes}`, 44 + cardW * 0.5, cardY + 46);

    // P2 / AI card
    ctx.fillStyle = theme.panelBg;
    ctx.strokeStyle = !isP1Turn && engine.status === STATUS_PLAYING ? theme.p2Edge : theme.panelBorder;
    ctx.lineWidth = !isP1Turn ? 1.8 : 1.2;
    drawRoundRect(ctx, 186, cardY, cardW, cardH, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = theme.p2Stroke;
    ctx.font = "700 12px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(engine.isTwoPlayer ? "P2 ◆ 領地" : "AI ◆ 領地", 186 + cardW * 0.5, cardY + 21);
    ctx.fillStyle = theme.text;
    ctx.font = "800 22px system-ui, -apple-system, sans-serif";
    ctx.fillText(`${engine.p2Boxes}`, 186 + cardW * 0.5, cardY + 46);

    ctx.fillStyle = theme.muted;
    ctx.font = "600 12px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("點擊兩點間的邊線連線・圍成方格即搶地連下", WORLD_W * 0.5, 598);

    // 8. FeelKit particles/rings & pop text
    feel.render(ctx);

    if (popTimer > 0 && popText) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, popTimer * 2);
      ctx.fillStyle = theme.highlight;
      ctx.font = "800 15px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(popText, popX, popY - (0.68 - popTimer) * 24);
      ctx.restore();
    }

    ctx.restore();
  }

  function tick(nowMs) {
    if (destroyed) return;
    rafId = requestAnimationFrame(tick);

    if (lastFrameMs === 0) {
      lastFrameMs = nowMs;
      render();
      return;
    }

    const rawDt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    engine.step(rawDt);
    handleEngineEvents();
    feel.step(rawDt, Boolean(getSettings?.().comfortMode));
    if (popTimer > 0) popTimer = Math.max(0, popTimer - rawDt);

    syncHud(false);
    render();
  }

  function onPointerMove(e) {
    if (engine.status !== STATUS_PLAYING) return;
    if (!engine.isTwoPlayer && engine.turn !== P1) {
      hoverEdge = -1;
      return;
    }
    const { wx, wy } = clientToWorld(e.clientX, e.clientY);
    hoverEdge = engine.hitTestEdge(wx, wy);
  }

  function onPointerDown(e) {
    if (e.target?.closest?.('[data-ui-control="1"]')) return;
    if (engine.status !== STATUS_PLAYING) return;
    if (!engine.isTwoPlayer && engine.turn !== P1) return;

    e.preventDefault();
    audio?.unlock?.();
    const { wx, wy } = clientToWorld(e.clientX, e.clientY);
    const edgeIdx = engine.hitTestEdge(wx, wy);
    if (edgeIdx >= 0 && engine.playEdge(edgeIdx)) {
      hoverEdge = -1;
      handleEngineEvents();
      syncHud(false);
    }
  }

  function onPointerLeave() {
    hoverEdge = -1;
  }

  function findNextUnclaimedEdge(start, step) {
    for (let k = 1; k <= EDGE_COUNT; k++) {
      const idx = (start + k * step + EDGE_COUNT * 4) % EDGE_COUNT;
      if (engine.edges[idx] === 0) return idx;
    }
    return -1;
  }

  function isTextEntryTarget(target) {
    if (!target || typeof target !== "object") return false;
    const tag = target.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || Boolean(target.isContentEditable);
  }

  function isInteractiveControl(target) {
    if (!target || typeof target !== "object") return false;
    if (isTextEntryTarget(target)) return true;
    const tag = target.tagName;
    if (tag === "BUTTON" || tag === "A") return true;
    return Boolean(target.closest?.('[data-ui-control="1"]'));
  }

  function onKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.repeat) return;
    const code = e.code;
    if (isTextEntryTarget(e.target)) return;
    if (code === "Escape") {
      audio?.playUiClick?.(420);
      persistScore();
      onExit?.();
      return;
    }
    if (code === "KeyR") {
      audio?.playUiClick?.(520);
      startNewRun();
      return;
    }
    if (engine.status !== STATUS_PLAYING) return;
    if (isInteractiveControl(e.target)) return;
    if (!engine.isTwoPlayer && engine.turn !== P1) return;

    if (code === "ArrowRight" || code === "KeyD" || code === "ArrowDown" || code === "KeyS") {
      e.preventDefault();
      const next = findNextUnclaimedEdge(focusEdge, 1);
      if (next >= 0) {
        focusEdge = next;
        hoverEdge = next;
      }
    } else if (code === "ArrowLeft" || code === "KeyA" || code === "ArrowUp" || code === "KeyW") {
      e.preventDefault();
      const prev = findNextUnclaimedEdge(focusEdge, -1);
      if (prev >= 0) {
        focusEdge = prev;
        hoverEdge = prev;
      }
    } else if (code === "Space" || code === "Enter") {
      e.preventDefault();
      audio?.unlock?.();
      const target = hoverEdge >= 0 && engine.edges[hoverEdge] === 0 ? hoverEdge : findNextUnclaimedEdge(focusEdge - 1, 1);
      if (target >= 0 && engine.playEdge(target)) {
        hoverEdge = findNextUnclaimedEdge(target, 1);
        if (hoverEdge >= 0) focusEdge = hoverEdge;
        handleEngineEvents();
        syncHud(false);
      }
    }
  }

  function onModeClick(e) {
    const btn = e.target?.closest?.(".pb-mode-btn");
    if (!btn) return;
    btn.blur();
    const nextMode = btn.dataset.mode;
    if (!nextMode || nextMode === engine.mode) return;
    audio?.playUiClick?.(540);
    startNewRun(nextMode);
  }

  function onBackClick() {
    backBtn.blur();
    audio?.playUiClick?.(420);
    persistScore();
    onExit?.();
  }

  function onRestartClick() {
    restartBtn.blur();
    audio?.playUiClick?.(520);
    startNewRun();
  }

  function onAgainClick() {
    againBtn.blur();
    audio?.playUiClick?.(540);
    startNewRun();
  }

  function onHomeClick() {
    homeBtn.blur();
    audio?.playUiClick?.(420);
    onExit?.();
  }

  backBtn.addEventListener("click", onBackClick);
  restartBtn.addEventListener("click", onRestartClick);
  againBtn.addEventListener("click", onAgainClick);
  homeBtn.addEventListener("click", onHomeClick);
  modeBar.addEventListener("click", onModeClick);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerdown", onPointerDown, { passive: false });
  canvas.addEventListener("pointerleave", onPointerLeave);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("resize", resize);

  resize();
  syncModeButtons();
  syncHud(true);
  rafId = requestAnimationFrame(tick);

  return function unmountPrismBoxes() {
    destroyed = true;
    cancelAnimationFrame(rafId);
    feel.reset();
    cachedBgGrad = null;
    cachedBgH = 0;
    cachedBgComfort = null;
    canvasRect = null;
    persistScore();
    backBtn.removeEventListener("click", onBackClick);
    restartBtn.removeEventListener("click", onRestartClick);
    againBtn.removeEventListener("click", onAgainClick);
    homeBtn.removeEventListener("click", onHomeClick);
    modeBar.removeEventListener("click", onModeClick);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointerleave", onPointerLeave);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("resize", resize);
    container.innerHTML = "";
  };
}
