/**
 * Dream 2.0 — NEON TRIS Cartridge (Portrait-First Falling Tetromino)
 * Zero external dependencies, 360x640 portrait logical layout (BOARD_Y = 174 >= 166),
 * decoupled bottom touch rail + dedicated Hard Drop pad (zero thumb occlusion,
 * zero accidental swipe-down Hard Drop), single NEXT preview, no Hold clutter,
 * 7 dual-coded geometric block emblems + comfortMode low-glare palette,
 * pentatonic line-clear chords, desktop DAS/ARR parity, and strict Test 58 compliance.
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  COLS,
  VISIBLE_ROWS,
  HIDDEN_ROWS,
  CELL,
  BOARD_X,
  BOARD_Y,
  BOARD_W,
  BOARD_H,
  TOUCH_Y,
  TOUCH_H,
  RAIL_X,
  RAIL_W,
  DROP_X,
  DROP_W,
  STATUS_READY,
  STATUS_PLAYING,
  STATUS_PAUSED,
  STATUS_OVER,
  EVT_MOVE,
  EVT_ROTATE,
  EVT_HARD_DROP,
  EVT_LOCK,
  EVT_CLEAR,
  EVT_LEVEL,
  EVT_OVER,
  PIECE_SHAPES,
  getShapeOffset,
  NEON_TRIS_MODES,
  NEON_TRIS_MODE_ORDER,
  normalizeNeonTrisMode,
  NeonTrisEngine,
} from "./engine.js";

const PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
const CHORD_SINGLE = [60, 64, 67];
const CHORD_DOUBLE = [62, 67, 71];
const CHORD_TRIPLE = [64, 69, 72, 76];
const CHORD_QUAD = [60, 64, 67, 72, 76];
const CHORD_OVER = [55, 58, 62];

// Vivid & Comfort palettes for piece IDs 1..7 (index 0 unused)
const VIVID_PIECES = [
  null,
  { fill: "#22d3ee", light: "#a5f3fc", dark: "#0e7490" }, // 1: I (Cyan)
  { fill: "#fbbf24", light: "#fef08a", dark: "#b45309" }, // 2: O (Amber)
  { fill: "#c084fc", light: "#e9d5ff", dark: "#7e22ce" }, // 3: T (Violet)
  { fill: "#34d399", light: "#a7f3d0", dark: "#047857" }, // 4: S (Emerald)
  { fill: "#fb7185", light: "#fecdd3", dark: "#be123c" }, // 5: Z (Rose)
  { fill: "#60a5fa", light: "#bfdbfe", dark: "#1d4ed8" }, // 6: J (Blue)
  { fill: "#fb923c", light: "#fed7aa", dark: "#c2410c" }, // 7: L (Orange)
];

const COMFORT_PIECES = [
  null,
  { fill: "#5aa9bd", light: "#9bd0de", dark: "#316878" }, // 1: I
  { fill: "#c9a853", light: "#e4cf92", dark: "#7e6526" }, // 2: O
  { fill: "#9d83be", light: "#c6b5dc", dark: "#5c4878" }, // 3: T
  { fill: "#5ca686", light: "#96ccb4", dark: "#31664f" }, // 4: S
  { fill: "#c4747e", light: "#dfa4ac", dark: "#7d3f47" }, // 5: Z
  { fill: "#6b93c9", light: "#a5bfe2", dark: "#3b5b88" }, // 6: J
  { fill: "#c48c5a", light: "#e0ba96", dark: "#7d522c" }, // 7: L
];

const VIVID_THEME = {
  bgTop: "#080d1d",
  bgBottom: "#111a33",
  wellBg: "#0b1224",
  wellBorder: "rgba(56, 189, 248, 0.38)",
  gridLine: "rgba(148, 163, 184, 0.09)",
  panelBg: "rgba(15, 23, 42, 0.84)",
  panelBorder: "rgba(148, 163, 184, 0.24)",
  label: "#94a3b8",
  value: "#f8fafc",
  railBg: "rgba(15, 23, 42, 0.78)",
  railBorder: "rgba(56, 189, 248, 0.32)",
  dropBg: "rgba(56, 189, 248, 0.18)",
  dropBorder: "rgba(56, 189, 248, 0.62)",
  dropText: "#e0f2fe",
  ghostAlpha: 0.26,
  flashColor: "rgba(248, 250, 252, 0.75)",
  beamColor: "rgba(56, 189, 248, 0.26)",
};

const COMFORT_THEME = {
  bgTop: "#131722",
  bgBottom: "#1a2030",
  wellBg: "#151b29",
  wellBorder: "rgba(148, 163, 184, 0.30)",
  gridLine: "rgba(148, 163, 184, 0.06)",
  panelBg: "rgba(24, 30, 44, 0.88)",
  panelBorder: "rgba(148, 163, 184, 0.20)",
  label: "#94a3b8",
  value: "#e2e8f0",
  railBg: "rgba(24, 30, 44, 0.85)",
  railBorder: "rgba(148, 163, 184, 0.26)",
  dropBg: "rgba(125, 211, 252, 0.12)",
  dropBorder: "rgba(125, 211, 252, 0.42)",
  dropText: "#cbd5e1",
  ghostAlpha: 0.20,
  flashColor: "rgba(226, 232, 240, 0.38)",
  beamColor: "rgba(148, 163, 184, 0.16)",
};

function drawRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/**
 * Dual-coded block renderer: color + distinct inner geometric emblem per piece ID 1..7
 * so every piece remains distinguishable in grayscale / color-vision deficiency.
 */
function drawDualCodedCell(ctx, x, y, size, type, palette, comfort) {
  const col = palette[type];
  if (!col) return;
  const pad = 1;
  const bx = x + pad;
  const by = y + pad;
  const bs = size - pad * 2;

  ctx.fillStyle = col.fill;
  drawRoundRect(ctx, bx, by, bs, bs, 3.5);
  ctx.fill();

  // Subtle bevel top & bottom
  ctx.fillStyle = col.light;
  ctx.fillRect(bx + 2, by + 1, bs - 4, 2);
  ctx.fillStyle = col.dark;
  ctx.fillRect(bx + 2, by + bs - 3, bs - 4, 2);

  // Distinct geometric emblem per piece type (dual coding)
  const cx = x + size * 0.5;
  const cy = y + size * 0.5;
  ctx.strokeStyle = comfort ? "rgba(15, 23, 42, 0.55)" : "rgba(15, 23, 42, 0.45)";
  ctx.fillStyle = comfort ? "rgba(241, 245, 249, 0.55)" : "rgba(255, 255, 255, 0.65)";
  ctx.lineWidth = 1.4;

  if (type === 1) {
    // I: horizontal bar
    ctx.fillRect(cx - 4.5, cy - 1.2, 9, 2.4);
  } else if (type === 2) {
    // O: inner hollow square
    ctx.strokeRect(cx - 3.5, cy - 3.5, 7, 7);
  } else if (type === 3) {
    // T: center dot
    ctx.beginPath();
    ctx.arc(cx, cy, 2.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 4) {
    // S: forward slash
    ctx.beginPath();
    ctx.moveTo(cx - 3.5, cy + 3.5);
    ctx.lineTo(cx + 3.5, cy - 3.5);
    ctx.stroke();
  } else if (type === 5) {
    // Z: back slash
    ctx.beginPath();
    ctx.moveTo(cx - 3.5, cy - 3.5);
    ctx.lineTo(cx + 3.5, cy + 3.5);
    ctx.stroke();
  } else if (type === 6) {
    // J: small diamond
    ctx.beginPath();
    ctx.moveTo(cx, cy - 3.5);
    ctx.lineTo(cx + 3.5, cy);
    ctx.lineTo(cx, cy + 3.5);
    ctx.lineTo(cx - 3.5, cy);
    ctx.closePath();
    ctx.stroke();
  } else if (type === 7) {
    // L: small triangle
    ctx.beginPath();
    ctx.moveTo(cx, cy - 3.5);
    ctx.lineTo(cx + 3.5, cy + 3);
    ctx.lineTo(cx - 3.5, cy + 3);
    ctx.closePath();
    ctx.stroke();
  }
}

const COMFORT_GHOST_DASH = Object.freeze([3, 3]);

function drawStatBox(ctx, theme, sideX, sideW, y, label, valText, highlight = false) {
  ctx.fillStyle = theme.panelBg;
  ctx.strokeStyle = highlight ? theme.dropBorder : theme.panelBorder;
  ctx.lineWidth = 1.2;
  drawRoundRect(ctx, sideX, y, sideW, 64, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = theme.label;
  ctx.font = "700 11px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(label, sideX + sideW * 0.5, y + 22);
  ctx.fillStyle = highlight ? "#fbbf24" : theme.value;
  ctx.font = "800 20px system-ui, -apple-system, sans-serif";
  ctx.fillText(valText, sideX + sideW * 0.5, y + 48);
}

export function mountNeonTris(container, { audio, dailySeed = null, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.className = "game-stage neon-tris-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
  canvas.style.touchAction = "none";
  canvas.setAttribute("aria-label", "霓虹落塊 NEON TRIS 遊戲畫布");
  container.appendChild(canvas);
  const ctx = canvas.getContext("2d");

  const hasDailySeed = Number.isFinite(dailySeed);
  function resolveRunSeed() {
    if (hasDailySeed) return dailySeed >>> 0;
    return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
  }

  function readTierBest(mode) {
    const rec = loadState().records["neon-tris"];
    if (rec?.tracks?.[mode]?.bestScore != null) return rec.tracks[mode].bestScore;
    return mode === "standard" ? rec?.bestScore || 0 : 0;
  }

  let selectedMode = "standard";
  const initialBest = readTierBest(selectedMode);

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <button class="pill-btn" data-ui-control="1" id="ntBackBtn" aria-label="返回大廳">← 大廳</button>
    <div class="bd-score-box" aria-live="polite">
      <div class="bd-score-val" id="ntScore">0</div>
      <div class="bd-stems">
        <span class="on" id="ntLines">消行 0</span>
        <span class="on" id="ntLevel">LV 1</span>
        <span class="on" id="ntBest">最佳 ${initialBest.toLocaleString()}</span>
      </div>
    </div>
    <button class="pill-btn" data-ui-control="1" id="ntRestartBtn" aria-label="重新開始">↻</button>
  `;
  container.appendChild(hud);

  const modeBar = document.createElement("div");
  modeBar.className = "pb-mode-bar";
  modeBar.setAttribute("role", "group");
  modeBar.setAttribute("aria-label", "選擇落塊難度");
  modeBar.setAttribute("data-ui-control", "1");
  modeBar.innerHTML = NEON_TRIS_MODE_ORDER.map((id) => {
    const spec = NEON_TRIS_MODES[id];
    const active = id === selectedMode;
    return `<button type="button" class="pb-mode-btn${active ? " active" : ""}" data-mode="${id}" data-ui-control="1" aria-pressed="${active ? "true" : "false"}">${spec.label}</button>`;
  }).join("");
  container.appendChild(modeBar);

  const pauseOverlay = document.createElement("div");
  pauseOverlay.className = "bd-overlay hidden";
  pauseOverlay.setAttribute("role", "dialog");
  pauseOverlay.setAttribute("aria-modal", "true");
  pauseOverlay.setAttribute("aria-label", "遊戲暫停");
  pauseOverlay.setAttribute("data-ui-control", "1");
  pauseOverlay.innerHTML = `
    <div class="bd-result-card">
      <h2>已暫停</h2>
      <p style="color:var(--muted,#94a3b8);margin:0 0 14px;font-size:14px;">隨時準備好再繼續落塊</p>
      <div class="bd-result-actions">
        <button class="primary-btn" data-ui-control="1" id="ntResumeBtn">繼續遊戲</button>
        <button class="ghost-btn" data-ui-control="1" id="ntPauseRestartBtn">重新開始</button>
      </div>
    </div>
  `;
  container.appendChild(pauseOverlay);

  const overlay = document.createElement("div");
  overlay.className = "bd-overlay hidden";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "對局結算");
  overlay.setAttribute("data-ui-control", "1");
  overlay.innerHTML = `
    <div class="bd-result-card">
      <div class="bd-rank" id="ntResultRank">A</div>
      <h2 id="ntResultTitle">落塊結算</h2>
      <p id="ntResultSub" style="color:var(--muted,#94a3b8);margin:0 0 14px;font-size:14px;"></p>
      <div class="bd-result-grid">
        <div><span>本局得分</span><strong id="ntFinalScore">0</strong></div>
        <div><span>最高紀錄</span><strong id="ntFinalBest">0</strong></div>
        <div><span>累計消行</span><strong id="ntFinalLines">0</strong></div>
      </div>
      <div class="bd-result-actions">
        <button class="primary-btn" data-ui-control="1" id="ntAgainBtn">再來一局</button>
        <button class="ghost-btn" data-ui-control="1" id="ntHomeBtn">回大廳</button>
      </div>
    </div>
  `;
  container.appendChild(overlay);

  const scoreEl = hud.querySelector("#ntScore");
  const linesEl = hud.querySelector("#ntLines");
  const levelEl = hud.querySelector("#ntLevel");
  const bestEl = hud.querySelector("#ntBest");
  const backBtn = hud.querySelector("#ntBackBtn");
  const restartBtn = hud.querySelector("#ntRestartBtn");
  const resumeBtn = pauseOverlay.querySelector("#ntResumeBtn");
  const pauseRestartBtn = pauseOverlay.querySelector("#ntPauseRestartBtn");
  const againBtn = overlay.querySelector("#ntAgainBtn");
  const homeBtn = overlay.querySelector("#ntHomeBtn");
  const resultRankEl = overlay.querySelector("#ntResultRank");
  const resultTitleEl = overlay.querySelector("#ntResultTitle");
  const resultSubEl = overlay.querySelector("#ntResultSub");
  const finalScoreEl = overlay.querySelector("#ntFinalScore");
  const finalBestEl = overlay.querySelector("#ntFinalBest");
  const finalLinesEl = overlay.querySelector("#ntFinalLines");

  const feel = new FeelKit();
  const engine = new NeonTrisEngine({
    seed: resolveRunSeed(),
    mode: selectedMode,
  });

  let bestScore = initialBest;
  let savedRun = false;
  let destroyed = false;
  let rafId = 0;
  let lastFrameMs = 0;
  let resumeGuardUntilMs = 0;

  let viewW = WORLD_W;
  let viewH = WORLD_H;
  let dpr = 1;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;

  // Cached HUD state (avoid redundant DOM writes)
  let lastHudScore = -1;
  let lastHudLines = -1;
  let lastHudLevel = -1;
  let lastHudBest = -1;

  // Lightweight visual FX timers (zero GC)
  let flashTimer = 0;
  const flashRows = new Int8Array(4);
  let flashRowCount = 0;
  let dropBeamTimer = 0;
  let dropPadFlash = 0;
  let popText = "";
  let popX = BOARD_X + BOARD_W * 0.5;
  let popY = BOARD_Y + 80;
  let popTimer = 0;

  // Pointer gesture state (decoupled bottom rail + zero accidental swipe Hard Drop)
  let activePointerId = null;
  let ptrStartX = 0;
  let ptrStartY = 0;
  let ptrAnchorX = 0;
  let ptrStartMs = 0;
  let ptrMovedHoriz = false;
  let ptrSoftDropping = false;
  let ptrOnDropPad = false;

  // Desktop keyboard DAS / ARR state
  const DAS_MS = 135;
  const ARR_MS = 38;
  let keyLeftHeld = false;
  let keyRightHeld = false;
  let keyDownHeld = false;
  let dasDir = 0;
  let dasElapsedMs = 0;
  let arrElapsedMs = 0;
  let lastMoveSoundMs = 0;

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
  }

  function clientToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const wx = (clientX - rect.left - offsetX) / scale;
    const wy = (clientY - rect.top - offsetY) / scale;
    return { wx, wy };
  }

  function clearInputState() {
    activePointerId = null;
    ptrMovedHoriz = false;
    ptrSoftDropping = false;
    ptrOnDropPad = false;
    keyLeftHeld = false;
    keyRightHeld = false;
    keyDownHeld = false;
    dasDir = 0;
    dasElapsedMs = 0;
    arrElapsedMs = 0;
    engine.setSoftDrop(false);
  }

  function syncHud(force = false) {
    if (force || engine.score !== lastHudScore) {
      lastHudScore = engine.score;
      scoreEl.textContent = engine.score.toLocaleString();
    }
    if (force || engine.lines !== lastHudLines) {
      lastHudLines = engine.lines;
      linesEl.textContent = `消行 ${engine.lines}`;
    }
    if (force || engine.level !== lastHudLevel) {
      lastHudLevel = engine.level;
      levelEl.textContent = `LV ${engine.level}`;
    }
    const displayBest = Math.max(bestScore, engine.score);
    if (force || displayBest !== lastHudBest) {
      lastHudBest = displayBest;
      bestEl.textContent = `最佳 ${displayBest.toLocaleString()}`;
    }
  }

  function persistScore() {
    if (savedRun || engine.score <= 0) return;
    savedRun = true;
    const prevBest = bestScore;
    const res = recordGameResult("neon-tris", {
      score: engine.score,
      combo: engine.maxCombo,
      rank: engine.getRank(),
      trackId: engine.mode,
    });
    const tierBest = res?.record?.tracks?.[engine.mode]?.bestScore ?? res?.record?.bestScore ?? 0;
    if (tierBest > bestScore) {
      bestScore = tierBest;
    }
    onScoreSaved?.(res);
    if (engine.score > prevBest && prevBest > 0) {
      audio?.playNewBestFanfare?.();
    }
  }

  function showGameOver() {
    const prevBest = bestScore;
    persistScore();
    const isNewBest = engine.score > prevBest && engine.score > 0;
    resultRankEl.textContent = engine.getRank();
    resultTitleEl.textContent = isNewBest ? "刷新最佳紀錄！" : "落塊結算";
    resultSubEl.textContent =
      engine.maxCombo >= 2
        ? `最高連續消行 ×${engine.maxCombo}・抵達 LV ${engine.level}`
        : `完成 ${engine.lines} 行消除・抵達 LV ${engine.level}`;
    finalScoreEl.textContent = engine.score.toLocaleString();
    finalBestEl.textContent = Math.max(bestScore, engine.score).toLocaleString();
    finalLinesEl.textContent = `${engine.lines}`;
    overlay.classList.remove("hidden");
    againBtn?.focus?.({ preventScroll: true });
  }

  function pauseGame() {
    if (engine.status !== STATUS_PLAYING) return;
    if (engine.setPaused(true)) {
      clearInputState();
      pauseOverlay.classList.remove("hidden");
      resumeBtn?.focus?.({ preventScroll: true });
    }
  }

  function resumeGame() {
    if (engine.status !== STATUS_PAUSED) return;
    pauseOverlay.classList.add("hidden");
    engine.setPaused(false);
    lastFrameMs = 0;
    resumeGuardUntilMs = performance.now() + 180;
  }

  function startNewRun() {
    overlay.classList.add("hidden");
    pauseOverlay.classList.add("hidden");
    savedRun = false;
    clearInputState();
    flashTimer = 0;
    flashRowCount = 0;
    dropBeamTimer = 0;
    dropPadFlash = 0;
    popTimer = 0;
    feel.reset();
    engine.reset(resolveRunSeed());
    lastFrameMs = 0;
    syncHud(true);
  }

  function onModeClick(e) {
    const btn = e.target.closest("button[data-mode]");
    if (!btn) return;
    btn.blur();
    const nextMode = normalizeNeonTrisMode(btn.dataset.mode);
    if (nextMode === selectedMode && engine.status === STATUS_READY) return;
    audio?.unlock?.();
    audio?.playUiClick?.(520);
    persistScore();
    selectedMode = nextMode;
    bestScore = readTierBest(selectedMode);
    for (const b of modeBar.querySelectorAll("button[data-mode]")) {
      const isAct = b.dataset.mode === selectedMode;
      b.classList.toggle("active", isAct);
      b.setAttribute("aria-pressed", isAct ? "true" : "false");
    }
    overlay.classList.add("hidden");
    pauseOverlay.classList.add("hidden");
    savedRun = false;
    clearInputState();
    flashTimer = 0;
    flashRowCount = 0;
    dropBeamTimer = 0;
    dropPadFlash = 0;
    popTimer = 0;
    feel.reset();
    engine.setMode(selectedMode, resolveRunSeed());
    lastFrameMs = 0;
    syncHud(true);
  }

  function handleEngineEvents() {
    const comfort = Boolean(getSettings?.().comfortMode);
    const piecesPal = comfort ? COMFORT_PIECES : VIVID_PIECES;
    const nowMs = performance.now();

    for (let i = 0; i < engine.evtCount; i++) {
      const type = engine.evtType[i];
      const ex = engine.evtX[i];
      const ey = engine.evtY[i];
      const val = engine.evtVal[i];

      if (type === EVT_MOVE) {
        if (nowMs - lastMoveSoundMs >= 42) {
          lastMoveSoundMs = nowMs;
          audio?.playUiClick?.(440);
        }
      } else if (type === EVT_ROTATE) {
        audio?.playUiClick?.(560);
      } else if (type === EVT_HARD_DROP) {
        dropBeamTimer = 0.14;
        dropPadFlash = 0.14;
        const pCol = piecesPal[engine.lastDropType]?.fill || "#38bdf8";
        audio?.playBass?.(0, 48, 0.08, 0.16);
        feel.spawnBurst(ex, ey, comfort ? 4 : 8, pCol, 55, 190, 3.2, comfort);
        feel.addShake(0.18, comfort);
        feel.vibrate?.(10, comfort);
      } else if (type === EVT_LOCK) {
        audio?.playUiClick?.(300);
      } else if (type === EVT_CLEAR) {
        flashTimer = 0.13;
        flashRowCount = Math.min(4, engine.clearRowCount);
        for (let k = 0; k < flashRowCount; k++) {
          flashRows[k] = engine.clearRows[k];
        }
        const midi = PENTATONIC[Math.min(PENTATONIC.length - 1, (engine.combo + val - 1) % PENTATONIC.length)];
        audio?.playLead?.(0, midi + 12, 0.18, 0.18);
        const chord =
          val >= 4 ? CHORD_QUAD : val === 3 ? CHORD_TRIPLE : val === 2 ? CHORD_DOUBLE : CHORD_SINGLE;
        audio?.playChord?.(0, chord, 0.22, 0.13);
        const burstColor = val >= 4 ? "#fbbf24" : "#38bdf8";
        feel.spawnBurst(ex, ey, comfort ? 6 + val * 2 : 12 + val * 4, burstColor, 70, 240, 3.6, comfort);
        feel.spawnRing(ex, ey, 10, comfort ? 28 + val * 6 : 42 + val * 10, burstColor, 0.32, 3, comfort);
        feel.addShake(Math.min(0.54, 0.18 + val * 0.09), comfort);
        if (val >= 3) feel.triggerHitStop(0.045, comfort);
        feel.vibrate?.(val >= 4 ? 26 : 14, comfort);

        const label =
          val >= 4 ? "QUAD +800" : val === 3 ? "TRIPLE" : val === 2 ? "DOUBLE" : "CLEAR";
        popText = engine.combo >= 2 ? `${label} ×${engine.combo}` : label;
        popX = BOARD_X + BOARD_W * 0.5;
        popY = Math.max(BOARD_Y + 30, ey - 10);
        popTimer = 0.72;
      } else if (type === EVT_LEVEL) {
        audio?.playLead?.(0, 76, 0.16, 0.16);
        popText = `LEVEL ${val}`;
        popX = BOARD_X + BOARD_W * 0.5;
        popY = BOARD_Y + 56;
        popTimer = 0.85;
      } else if (type === EVT_OVER) {
        audio?.playHitFeedback?.("MISS");
        audio?.playChord?.(0, CHORD_OVER, 0.28, 0.16, true);
        feel.addShake(0.56, comfort);
        feel.vibrate?.(32, comfort);
        showGameOver();
      }
    }
    engine.clearEvents();
  }

  let cachedBgGrad = null;
  let cachedBgH = 0;
  let cachedBgComfort = null;

  function render() {
    const comfort = Boolean(getSettings?.().comfortMode);
    const theme = comfort ? COMFORT_THEME : VIVID_THEME;
    const piecesPal = comfort ? COMFORT_PIECES : VIVID_PIECES;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Full canvas backdrop (cached across frames)
    if (!cachedBgGrad || cachedBgH !== viewH || cachedBgComfort !== comfort) {
      cachedBgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
      cachedBgGrad.addColorStop(0, theme.bgTop);
      cachedBgGrad.addColorStop(1, theme.bgBottom);
      cachedBgH = viewH;
      cachedBgComfort = comfort;
    }
    ctx.fillStyle = cachedBgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    // Logical 360x640 transform with feel shake
    const shakeX = feel.shakeX || 0;
    const shakeY = feel.shakeY || 0;
    ctx.translate(offsetX + shakeX * scale, offsetY + shakeY * scale);
    ctx.scale(scale, scale);

    // 1. Well background & subtle grid
    ctx.fillStyle = theme.wellBg;
    drawRoundRect(ctx, BOARD_X - 3, BOARD_Y - 3, BOARD_W + 6, BOARD_H + 6, 8);
    ctx.fill();
    ctx.strokeStyle = theme.wellBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.strokeStyle = theme.gridLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 1; c < COLS; c++) {
      const gx = BOARD_X + c * CELL;
      ctx.moveTo(gx, BOARD_Y);
      ctx.lineTo(gx, BOARD_Y + BOARD_H);
    }
    for (let r = 1; r < VISIBLE_ROWS; r++) {
      const gy = BOARD_Y + r * CELL;
      ctx.moveTo(BOARD_X, gy);
      ctx.lineTo(BOARD_X + BOARD_W, gy);
    }
    ctx.stroke();

    // 2. Hard-drop beam trail
    if (dropBeamTimer > 0 && engine.lastDropType > 0) {
      const alpha = (dropBeamTimer / 0.14) * (comfort ? 0.5 : 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = theme.beamColor;
      const base = getShapeOffset(engine.lastDropType, 0);
      const bx = BOARD_X + (engine.lastDropX + 1) * CELL;
      const topY = BOARD_Y + Math.max(0, engine.lastDropFromY - HIDDEN_ROWS) * CELL;
      const botY = BOARD_Y + Math.min(VISIBLE_ROWS, engine.lastDropToY - HIDDEN_ROWS + 2) * CELL;
      if (botY > topY) {
        ctx.fillRect(bx, topY, CELL * 2, botY - topY);
      }
      ctx.restore();
    }

    // 3. Locked cells inside visible well (rows HIDDEN_ROWS..TOTAL_ROWS-1)
    for (let r = 0; r < VISIBLE_ROWS; r++) {
      const br = r + HIDDEN_ROWS;
      const rowOff = br * COLS;
      const py = BOARD_Y + r * CELL;
      for (let c = 0; c < COLS; c++) {
        const cellType = engine.board[rowOff + c];
        if (cellType !== 0) {
          drawDualCodedCell(ctx, BOARD_X + c * CELL, py, CELL, cellType, piecesPal, comfort);
        }
      }
    }

    // 4. Ghost piece (always on for crisp portrait depth judgement)
    if (engine.status !== STATUS_OVER && engine.curType > 0) {
      const base = getShapeOffset(engine.curType, engine.curRot);
      const pCol = piecesPal[engine.curType];
      ctx.save();
      ctx.strokeStyle = pCol.fill;
      ctx.fillStyle = pCol.fill;
      ctx.lineWidth = comfort ? 1.2 : 1.6;
      if (comfort) ctx.setLineDash(COMFORT_GHOST_DASH);
      for (let i = 0; i < 8; i += 2) {
        const gx = engine.curX + PIECE_SHAPES[base + i];
        const gy = engine.ghostY + PIECE_SHAPES[base + i + 1] - HIDDEN_ROWS;
        if (gy >= 0 && gy < VISIBLE_ROWS) {
          const px = BOARD_X + gx * CELL + 2;
          const py = BOARD_Y + gy * CELL + 2;
          ctx.globalAlpha = theme.ghostAlpha * 0.45;
          drawRoundRect(ctx, px, py, CELL - 4, CELL - 4, 3);
          ctx.fill();
          ctx.globalAlpha = theme.ghostAlpha * 2.1;
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // 5. Active falling piece
    if (engine.status !== STATUS_OVER && engine.curType > 0) {
      const base = getShapeOffset(engine.curType, engine.curRot);
      for (let i = 0; i < 8; i += 2) {
        const cx = engine.curX + PIECE_SHAPES[base + i];
        const cy = engine.curY + PIECE_SHAPES[base + i + 1] - HIDDEN_ROWS;
        if (cy >= 0 && cy < VISIBLE_ROWS) {
          drawDualCodedCell(
            ctx,
            BOARD_X + cx * CELL,
            BOARD_Y + cy * CELL,
            CELL,
            engine.curType,
            piecesPal,
            comfort
          );
        }
      }
    }

    // 6. Line-clear flash sweep (<= 130ms)
    if (flashTimer > 0 && flashRowCount > 0) {
      const ratio = flashTimer / 0.13;
      ctx.save();
      ctx.globalAlpha = ratio;
      ctx.fillStyle = theme.flashColor;
      for (let k = 0; k < flashRowCount; k++) {
        const vr = flashRows[k] - HIDDEN_ROWS;
        if (vr >= 0 && vr < VISIBLE_ROWS) {
          ctx.fillRect(BOARD_X, BOARD_Y + vr * CELL, BOARD_W, CELL);
        }
      }
      ctx.restore();
    }

    // 7. Side Panel: single NEXT preview + LINES + LEVEL + COMBO
    const sideX = 240;
    const sideW = 104;

    // NEXT Card
    ctx.fillStyle = theme.panelBg;
    ctx.strokeStyle = theme.panelBorder;
    ctx.lineWidth = 1.2;
    drawRoundRect(ctx, sideX, BOARD_Y, sideW, 96, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = theme.label;
    ctx.font = "700 11px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("NEXT", sideX + sideW * 0.5, BOARD_Y + 20);

    if (engine.nextType > 0) {
      const nBase = getShapeOffset(engine.nextType, 0);
      const mini = 16;
      let minX = 4;
      let maxX = 0;
      let minY = 4;
      let maxY = 0;
      for (let i = 0; i < 8; i += 2) {
        const nx = PIECE_SHAPES[nBase + i];
        const ny = PIECE_SHAPES[nBase + i + 1];
        if (nx < minX) minX = nx;
        if (nx > maxX) maxX = nx;
        if (ny < minY) minY = ny;
        if (ny > maxY) maxY = ny;
      }
      const pw = (maxX - minX + 1) * mini;
      const ph = (maxY - minY + 1) * mini;
      const ox = sideX + (sideW - pw) * 0.5 - minX * mini;
      const oy = BOARD_Y + 30 + (58 - ph) * 0.5 - minY * mini;
      for (let i = 0; i < 8; i += 2) {
        const nx = PIECE_SHAPES[nBase + i];
        const ny = PIECE_SHAPES[nBase + i + 1];
        drawDualCodedCell(
          ctx,
          ox + nx * mini,
          oy + ny * mini,
          mini,
          engine.nextType,
          piecesPal,
          comfort
        );
      }
    }

    // Stat cards (LINES, LEVEL, COMBO)
    drawStatBox(ctx, theme, sideX, sideW, BOARD_Y + 110, "LINES", `${engine.lines}`);
    drawStatBox(ctx, theme, sideX, sideW, BOARD_Y + 186, "LEVEL", `${engine.level}`);
    drawStatBox(ctx, theme, sideX, sideW, BOARD_Y + 262, "COMBO", engine.combo > 0 ? `×${engine.combo}` : "—", engine.combo >= 2);

    // 8. Decoupled Bottom Touch Strip (y = 546..624, zero thumb occlusion)
    ctx.fillStyle = theme.railBg;
    ctx.strokeStyle = theme.railBorder;
    ctx.lineWidth = 1.4;
    drawRoundRect(ctx, RAIL_X, TOUCH_Y, RAIL_W, TOUCH_H, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = theme.label;
    ctx.font = "700 12px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("◀ 滑動移動  •  輕點旋轉  •  下滑緩降 ▶", RAIL_X + RAIL_W * 0.5, TOUCH_Y + 34);
    ctx.font = "600 11px system-ui, -apple-system, sans-serif";
    ctx.fillStyle = "rgba(148, 163, 184, 0.72)";
    ctx.fillText("觸控帶操作不遮擋棋盤", RAIL_X + RAIL_W * 0.5, TOUCH_Y + 56);

    // Dedicated Hard Drop Pad (86x78 WCAG AAA)
    ctx.fillStyle = dropPadFlash > 0 ? theme.dropBorder : theme.dropBg;
    ctx.strokeStyle = theme.dropBorder;
    ctx.lineWidth = 1.6;
    drawRoundRect(ctx, DROP_X, TOUCH_Y, DROP_W, TOUCH_H, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = theme.dropText;
    ctx.font = "800 22px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("⬇", DROP_X + DROP_W * 0.5, TOUCH_Y + 38);
    ctx.font = "700 11px system-ui, -apple-system, sans-serif";
    ctx.fillText("速降", DROP_X + DROP_W * 0.5, TOUCH_Y + 59);

    // 9. Ready zero-text onboarding pulse hint
    if (engine.status === STATUS_READY) {
      ctx.save();
      ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
      drawRoundRect(ctx, BOARD_X + 18, BOARD_Y + 148, BOARD_W - 36, 56, 12);
      ctx.fill();
      ctx.strokeStyle = theme.wellBorder;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = theme.value;
      ctx.font = "700 13px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("點擊旋轉・左右滑動即開始", BOARD_X + BOARD_W * 0.5, BOARD_Y + 181);
      ctx.restore();
    }

    // 10. Floating pop text & FeelKit particles/rings
    feel.render(ctx);

    if (popTimer > 0 && popText) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, popTimer * 2);
      ctx.fillStyle = comfort ? "#e2e8f0" : "#fbbf24";
      ctx.font = "800 15px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(popText, popX, popY - (0.75 - popTimer) * 26);
      ctx.restore();
    }

    ctx.restore();
  }

  function stepKeyboardDas(dtMs) {
    if (engine.status !== STATUS_PLAYING) return;
    if (performance.now() < resumeGuardUntilMs) return;

    const dir = (keyRightHeld ? 1 : 0) - (keyLeftHeld ? 1 : 0);
    if (dir === 0) {
      dasDir = 0;
      dasElapsedMs = 0;
      arrElapsedMs = 0;
      return;
    }
    if (dir !== dasDir) {
      dasDir = dir;
      dasElapsedMs = 0;
      arrElapsedMs = 0;
      return;
    }
    dasElapsedMs += dtMs;
    if (dasElapsedMs >= DAS_MS) {
      arrElapsedMs += dtMs;
      while (arrElapsedMs >= ARR_MS) {
        arrElapsedMs -= ARR_MS;
        if (!engine.move(dir)) break;
      }
    }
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

    const guarded = nowMs < resumeGuardUntilMs;
    if (!guarded) {
      stepKeyboardDas(rawDt * 1000);
      engine.step(rawDt);
      handleEngineEvents();
    }

    feel.step(rawDt, Boolean(getSettings?.().comfortMode));
    if (flashTimer > 0) flashTimer = Math.max(0, flashTimer - rawDt);
    if (dropBeamTimer > 0) dropBeamTimer = Math.max(0, dropBeamTimer - rawDt);
    if (dropPadFlash > 0) dropPadFlash = Math.max(0, dropPadFlash - rawDt);
    if (popTimer > 0) popTimer = Math.max(0, popTimer - rawDt);

    syncHud(false);
    render();
  }

  // Pointer handlers (single activePointerId, decoupled bottom rail + dedicated Hard Drop pad)
  function onPointerDown(e) {
    if (e.target?.closest?.('[data-ui-control="1"]')) return;
    if (engine.status === STATUS_PAUSED || engine.status === STATUS_OVER) return;
    if (performance.now() < resumeGuardUntilMs) return;
    if (activePointerId !== null) return;

    e.preventDefault();
    audio?.unlock?.();
    activePointerId = e.pointerId;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (_) {
      // Ignore synthetic events without active pointer capture
    }

    const { wx, wy } = clientToWorld(e.clientX, e.clientY);
    ptrStartX = wx;
    ptrStartY = wy;
    ptrAnchorX = wx;
    ptrStartMs = performance.now();
    ptrMovedHoriz = false;
    ptrSoftDropping = false;
    ptrOnDropPad = wx >= DROP_X - 4 && wx <= DROP_X + DROP_W + 4 && wy >= TOUCH_Y - 6 && wy <= TOUCH_Y + TOUCH_H + 10;

    if (ptrOnDropPad) {
      engine.hardDrop();
      handleEngineEvents();
      syncHud(false);
      return;
    }

    if (engine.status === STATUS_READY) {
      engine.start();
    }
  }

  function onPointerMove(e) {
    if (activePointerId === null || e.pointerId !== activePointerId) return;
    if (ptrOnDropPad || engine.status !== STATUS_PLAYING) return;
    if (performance.now() < resumeGuardUntilMs) return;

    e.preventDefault();
    const { wx, wy } = clientToWorld(e.clientX, e.clientY);
    const dxAnchor = wx - ptrAnchorX;
    const STEP_PX = 18;

    while (dxAnchor <= -STEP_PX && wx - ptrAnchorX <= -STEP_PX) {
      engine.move(-1);
      ptrAnchorX -= STEP_PX;
      ptrMovedHoriz = true;
    }
    while (dxAnchor >= STEP_PX && wx - ptrAnchorX >= STEP_PX) {
      engine.move(1);
      ptrAnchorX += STEP_PX;
      ptrMovedHoriz = true;
    }

    // Downward drag triggers controlled Soft Drop (NEVER accidental Hard Drop)
    const dyTotal = wy - ptrStartY;
    if (dyTotal >= 24 && Math.abs(wy - ptrStartY) > Math.abs(wx - ptrStartX) * 0.7) {
      if (!ptrSoftDropping) {
        ptrSoftDropping = true;
        engine.setSoftDrop(true);
      }
    } else if (ptrSoftDropping && dyTotal < 16) {
      ptrSoftDropping = false;
      engine.setSoftDrop(false);
    }

    handleEngineEvents();
  }

  function endPointer(e, cancelled) {
    if (activePointerId === null || e.pointerId !== activePointerId) return;
    try {
      if (canvas.hasPointerCapture?.(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    } catch (_) {
      // Ignore release errors
    }

    const wasDropPad = ptrOnDropPad;
    const wasMoved = ptrMovedHoriz;
    const wasSoft = ptrSoftDropping;
    const elapsed = performance.now() - ptrStartMs;
    const { wx, wy } = clientToWorld(e.clientX, e.clientY);
    const dist = Math.hypot(wx - ptrStartX, wy - ptrStartY);

    activePointerId = null;
    ptrMovedHoriz = false;
    ptrSoftDropping = false;
    ptrOnDropPad = false;
    engine.setSoftDrop(false);

    if (cancelled || wasDropPad || engine.status !== STATUS_PLAYING) return;
    if (performance.now() < resumeGuardUntilMs) return;

    // Crisp tap rotates 90 deg CW
    if (!wasMoved && !wasSoft && dist < 12 && elapsed < 240) {
      engine.rotate(1);
      handleEngineEvents();
    }
  }

  function onPointerUp(e) {
    endPointer(e, false);
  }

  function onPointerCancel(e) {
    endPointer(e, true);
  }

  function onLostPointerCapture(e) {
    endPointer(e, true);
  }

  function onKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const code = e.code;
    const target = e.target;
    const active = document.activeElement;
    const isInteractive = (el) =>
      Boolean(
        el &&
          (el.tagName === "INPUT" ||
            el.tagName === "TEXTAREA" ||
            el.tagName === "BUTTON" ||
            el.isContentEditable ||
            (typeof el.closest === "function" && el.closest("[data-ui-control]")))
      );
    if (code !== "Escape" && (isInteractive(target) || isInteractive(active))) {
      return;
    }
    if (
      code === "ArrowLeft" ||
      code === "ArrowRight" ||
      code === "ArrowUp" ||
      code === "ArrowDown" ||
      code === "Space"
    ) {
      e.preventDefault();
    }

    if (code === "Escape" || code === "KeyP") {
      if (engine.status === STATUS_PLAYING) {
        pauseGame();
      } else if (engine.status === STATUS_PAUSED) {
        resumeGame();
      }
      return;
    }

    if (engine.status === STATUS_PAUSED || engine.status === STATUS_OVER) return;
    if (performance.now() < resumeGuardUntilMs) return;

    audio?.unlock?.();

    if (code === "ArrowLeft" || code === "KeyA") {
      if (!keyLeftHeld) {
        keyLeftHeld = true;
        dasDir = -1;
        dasElapsedMs = 0;
        arrElapsedMs = 0;
        engine.move(-1);
        handleEngineEvents();
      }
    } else if (code === "ArrowRight" || code === "KeyD") {
      if (!keyRightHeld) {
        keyRightHeld = true;
        dasDir = 1;
        dasElapsedMs = 0;
        arrElapsedMs = 0;
        engine.move(1);
        handleEngineEvents();
      }
    } else if (code === "ArrowUp" || code === "KeyW" || code === "KeyX") {
      if (!e.repeat) {
        engine.rotate(1);
        handleEngineEvents();
      }
    } else if (code === "KeyZ") {
      if (!e.repeat) {
        engine.rotate(-1);
        handleEngineEvents();
      }
    } else if (code === "ArrowDown" || code === "KeyS") {
      if (!keyDownHeld) {
        keyDownHeld = true;
        if (engine.status === STATUS_READY) engine.start();
        engine.setSoftDrop(true);
      }
    } else if (code === "Space") {
      if (!e.repeat) {
        engine.hardDrop();
        handleEngineEvents();
        syncHud(false);
      }
    }
  }

  function onKeyUp(e) {
    const code = e.code;
    if (code === "ArrowLeft" || code === "KeyA") {
      keyLeftHeld = false;
    } else if (code === "ArrowRight" || code === "KeyD") {
      keyRightHeld = false;
    } else if (code === "ArrowDown" || code === "KeyS") {
      keyDownHeld = false;
      if (!ptrSoftDropping) engine.setSoftDrop(false);
    }
  }

  function onVisibilityChange() {
    if (document.hidden) {
      pauseGame();
    }
  }

  function onWindowBlur() {
    pauseGame();
  }

  // Wire UI buttons with blur() to prevent Space/Enter re-triggering
  backBtn.addEventListener("click", () => {
    backBtn.blur();
    audio?.playUiClick?.(420);
    persistScore();
    onExit?.();
  });

  restartBtn.addEventListener("click", () => {
    restartBtn.blur();
    audio?.playUiClick?.(520);
    startNewRun();
  });

  resumeBtn.addEventListener("click", () => {
    resumeBtn.blur();
    audio?.playUiClick?.(540);
    resumeGame();
  });

  pauseRestartBtn.addEventListener("click", () => {
    pauseRestartBtn.blur();
    audio?.playUiClick?.(500);
    startNewRun();
  });

  againBtn.addEventListener("click", () => {
    againBtn.blur();
    audio?.playUiClick?.(540);
    startNewRun();
  });

  homeBtn.addEventListener("click", () => {
    homeBtn.blur();
    audio?.playUiClick?.(420);
    onExit?.();
  });

  modeBar.addEventListener("click", onModeClick);
  canvas.addEventListener("pointerdown", onPointerDown, { passive: false });
  canvas.addEventListener("pointermove", onPointerMove, { passive: false });
  canvas.addEventListener("pointerup", onPointerUp, { passive: false });
  canvas.addEventListener("pointercancel", onPointerCancel, { passive: false });
  canvas.addEventListener("lostpointercapture", onLostPointerCapture);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("blur", onWindowBlur);

  resize();
  syncHud(true);
  rafId = requestAnimationFrame(tick);

  return function unmountNeonTris() {
    destroyed = true;
    cancelAnimationFrame(rafId);
    cachedBgGrad = null;
    persistScore();
    modeBar.removeEventListener("click", onModeClick);
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointercancel", onPointerCancel);
    canvas.removeEventListener("lostpointercapture", onLostPointerCapture);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("resize", resize);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("blur", onWindowBlur);
    container.innerHTML = "";
  };
}
