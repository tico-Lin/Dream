/**
 * Dream 2.0 — PRISM SWEEP Cartridge (Classic Logic Minesweeper)
 * Zero external dependencies, portrait-optimized 7x9 grid (>= 44x44px WCAG AAA cells on 360x640),
 * guaranteed first-click 3x3 safe zone flood-fill, 1-tap chord reveal,
 * dedicated thumb-friendly [ ◈ 翻開 | ⚑ 插旗 ] bottom toggle pill + desktop right-click flagging,
 * dual-coded icons & numerals, comfortMode softened palette, and zero-pressure turn-based flow
 * (Test 59 compliant: no intrusive focus-loss pause modal).
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  DEFAULT_COLS,
  DEFAULT_ROWS,
  DEFAULT_MINES,
  STATE_HIDDEN,
  STATE_REVEALED,
  STATE_FLAGGED,
  STATE_EXPLODED,
  STATUS_READY,
  STATUS_PLAYING,
  STATUS_WON,
  STATUS_LOST,
  EVT_REVEAL,
  EVT_FLAG,
  EVT_UNFLAG,
  EVT_CHORD,
  EVT_CHORD_HINT,
  EVT_WIN,
  EVT_BOOM,
  PRISM_SWEEP_MODES,
  PrismSweepEngine,
  makeMulberry32,
  normalizeDifficulty,
} from "./engine.js";

const REVEAL_PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79];
const CHORD_WIN = [60, 64, 67, 71, 74];
const CHORD_LOST = [55, 58, 62];
const NUM_LABELS = ["", "1", "2", "3", "4", "5", "6", "7", "8"];
const DAILY_MODE_SALT = { easy: 0x243f6a88, standard: 0x85a308d3, challenge: 0x13198a2e };

// High-contrast vivid palette (dark slate surface + neon accents)
const VIVID_PALETTE = {
  bgTop: "#0a1020",
  bgBottom: "#111a30",
  boardBg: "#121a2d",
  boardBorderReveal: "rgba(56, 189, 248, 0.42)",
  boardBorderFlag: "rgba(251, 191, 36, 0.62)",
  cellHidden: "#24324d",
  cellHiddenHighlight: "rgba(255, 255, 255, 0.11)",
  cellHiddenBorder: "rgba(148, 163, 184, 0.28)",
  cellDot: "rgba(148, 163, 184, 0.24)",
  cellRevealed: "#161f33",
  cellRevealedBorder: "rgba(148, 163, 184, 0.12)",
  cellFlagBg: "#2c2833",
  cellFlagBorder: "#fbbf24",
  flagAccent: "#fbbf24",
  cellExploded: "#7f1d1d",
  cellExplodedBorder: "#f87171",
  mineColor: "#f87171",
  mineCore: "#fef2f2",
  wrongCross: "#fb7185",
  hintGlow: "rgba(56, 189, 248, 0.32)",
  cursorStroke: "#38bdf8",
  pillBg: "#162036",
  pillBorder: "rgba(148, 163, 184, 0.28)",
  pillActiveReveal: "#0ea5e9",
  pillActiveFlag: "#d97706",
  pillTextActive: "#ffffff",
  pillTextIdle: "#94a3b8",
  subText: "rgba(203, 213, 225, 0.72)",
  nums: [
    "",
    "#38bdf8", // 1 sky
    "#4ade80", // 2 emerald
    "#fb7185", // 3 rose
    "#a78bfa", // 4 violet
    "#fbbf24", // 5 amber
    "#2dd4bf", // 6 teal
    "#f472b6", // 7 pink
    "#e2e8f0", // 8 slate
  ],
};

// ComfortMode softened eye-care palette (lower saturation, warm matte contrast)
const COMFORT_PALETTE = {
  bgTop: "#131722",
  bgBottom: "#191e2b",
  boardBg: "#1b2130",
  boardBorderReveal: "rgba(124, 181, 210, 0.34)",
  boardBorderFlag: "rgba(217, 194, 122, 0.48)",
  cellHidden: "#2a3347",
  cellHiddenHighlight: "rgba(255, 255, 255, 0.07)",
  cellHiddenBorder: "rgba(160, 174, 192, 0.22)",
  cellDot: "rgba(160, 174, 192, 0.20)",
  cellRevealed: "#1d2433",
  cellRevealedBorder: "rgba(160, 174, 192, 0.10)",
  cellFlagBg: "#2e2b33",
  cellFlagBorder: "#d9c27a",
  flagAccent: "#d9c27a",
  cellExploded: "#5c2626",
  cellExplodedBorder: "#d48a8a",
  mineColor: "#d48a8a",
  mineCore: "#f1e8e8",
  wrongCross: "#d48a8a",
  hintGlow: "rgba(124, 181, 210, 0.24)",
  cursorStroke: "#7cb5d2",
  pillBg: "#1d2434",
  pillBorder: "rgba(160, 174, 192, 0.22)",
  pillActiveReveal: "#4b86a8",
  pillActiveFlag: "#a68a46",
  pillTextActive: "#f8fafc",
  pillTextIdle: "#9aa6b8",
  subText: "rgba(203, 213, 225, 0.62)",
  nums: [
    "",
    "#7cb5d2", // 1
    "#82b98f", // 2
    "#cf8da9", // 3
    "#ae93cf", // 4
    "#d9c27a", // 5
    "#6fb8ac", // 6
    "#d8a074", // 7
    "#d6dce5", // 8
  ],
};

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

function drawFlagIcon(ctx, cx, cy, size, color) {
  const poleH = size * 0.52;
  const poleX = cx - size * 0.14;
  const topY = cy - poleH * 0.52;
  const botY = cy + poleH * 0.48;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2, size * 0.065);
  ctx.lineCap = "round";

  // Flag pole
  ctx.beginPath();
  ctx.moveTo(poleX, topY);
  ctx.lineTo(poleX, botY);
  ctx.stroke();

  // Base foot
  ctx.beginPath();
  ctx.moveTo(poleX - size * 0.12, botY);
  ctx.lineTo(poleX + size * 0.16, botY);
  ctx.stroke();

  // Triangular pennant
  ctx.beginPath();
  ctx.moveTo(poleX, topY);
  ctx.lineTo(poleX + size * 0.38, topY + poleH * 0.28);
  ctx.lineTo(poleX, topY + poleH * 0.56);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawMineIcon(ctx, cx, cy, size, color, coreColor) {
  const r = size * 0.22;
  const spike = size * 0.34;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2, size * 0.065);
  ctx.lineCap = "round";

  // 8-point starburst spikes
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 4;
    const dx = Math.cos(a) * spike;
    const dy = Math.sin(a) * spike;
    ctx.beginPath();
    ctx.moveTo(cx - dx, cy - dy);
    ctx.lineTo(cx + dx, cy + dy);
    ctx.stroke();
  }

  // Mine body
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Specular core highlight
  ctx.fillStyle = coreColor;
  ctx.beginPath();
  ctx.arc(cx - r * 0.3, cy - r * 0.3, r * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function mountPrismSweep(container, { audio, getSettings, onExit, onScoreSaved, dailySeed = null }) {
  container.innerHTML = "";
  container.className = "game-stage prism-sweep-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
  canvas.setAttribute("aria-label", "稜鏡掃雷遊戲畫布");
  canvas.style.touchAction = "none";
  container.appendChild(canvas);
  const ctx = canvas.getContext("2d");

  let selectedMode = "standard";

  function readTierBest(mode) {
    const rec = loadState().records["prism-sweep"];
    if (!rec) return 0;
    const tierRec = rec.tracks?.[mode];
    if (tierRec && Number.isFinite(tierRec.bestScore)) return tierRec.bestScore;
    return mode === "standard" ? rec.bestScore || 0 : 0;
  }

  const initialBest = readTierBest(selectedMode);

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <button type="button" class="pill-btn" data-ui-control="1" id="psBackBtn" aria-label="返回大廳">← 大廳</button>
    <div class="bd-score-box" aria-live="polite">
      <div class="bd-score-val" id="psScore">0</div>
      <div class="bd-stems">
        <span class="on" id="psMinesLeft">⚑ ${DEFAULT_MINES}</span>
        <span class="on" id="psBest">最佳 ${initialBest.toLocaleString()}</span>
      </div>
    </div>
    <button type="button" class="pill-btn" data-ui-control="1" id="psRestartBtn" aria-label="重新開始">↻</button>
  `;
  container.appendChild(hud);

  const modeBar = document.createElement("div");
  modeBar.className = "pb-mode-bar";
  modeBar.setAttribute("role", "group");
  modeBar.setAttribute("aria-label", "難度選擇");
  modeBar.dataset.uiControl = "1";
  modeBar.innerHTML = ["easy", "standard", "challenge"]
    .map((id) => {
      const m = PRISM_SWEEP_MODES[id];
      const active = id === selectedMode;
      return `<button type="button" class="pb-mode-btn${active ? " active" : ""}" data-ui-control="1" data-mode="${id}" aria-pressed="${active ? "true" : "false"}">${m.label}</button>`;
    })
    .join("");
  container.appendChild(modeBar);
  const modeBtns = Array.from(modeBar.querySelectorAll(".pb-mode-btn"));

  const overlay = document.createElement("div");
  overlay.className = "bd-overlay hidden";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "psResultTitle");
  overlay.innerHTML = `
    <div class="bd-result-card">
      <div class="bd-result-rank" id="psResultRank">S</div>
      <h2 id="psResultTitle">盤面清空！</h2>
      <p id="psResultSub" style="color:var(--muted,#94a3b8);margin:0 0 12px;font-size:14px;">連勝 1 局</p>
      <div class="bd-result-stats">
        <div><span>累積分數</span><strong id="psFinalScore">0</strong></div>
        <div><span>歷史最佳</span><strong id="psFinalBest">${initialBest.toLocaleString()}</strong></div>
        <div><span>連勝局數</span><strong id="psFinalStreak">0</strong></div>
      </div>
      <div class="bd-result-actions">
        <button type="button" class="primary-btn" id="psPrimaryActionBtn">下一局 ▸</button>
        <button type="button" class="ghost-btn" id="psReturnHubBtn">返回大廳</button>
      </div>
    </div>
  `;
  container.appendChild(overlay);

  const backBtn = hud.querySelector("#psBackBtn");
  const restartBtn = hud.querySelector("#psRestartBtn");
  const scoreEl = hud.querySelector("#psScore");
  const minesLeftEl = hud.querySelector("#psMinesLeft");
  const bestEl = hud.querySelector("#psBest");
  const resultRankEl = overlay.querySelector("#psResultRank");
  const resultTitleEl = overlay.querySelector("#psResultTitle");
  const resultSubEl = overlay.querySelector("#psResultSub");
  const finalScoreEl = overlay.querySelector("#psFinalScore");
  const finalBestEl = overlay.querySelector("#psFinalBest");
  const finalStreakEl = overlay.querySelector("#psFinalStreak");
  const primaryActionBtn = overlay.querySelector("#psPrimaryActionBtn");
  const returnHubBtn = overlay.querySelector("#psReturnHubBtn");

  const hasDailySeed = Number.isFinite(dailySeed);

  function createRunRng(mode, boardIndex = 0) {
    if (!hasDailySeed) return Math.random;
    const salt = DAILY_MODE_SALT[mode] || 0;
    const seed = ((dailySeed >>> 0) ^ salt ^ Math.imul(boardIndex + 1, 0x9e3779b1)) >>> 0;
    return makeMulberry32(seed);
  }

  const engine = new PrismSweepEngine({
    difficulty: selectedMode,
    rng: createRunRng(selectedMode, 0),
  });
  const feel = new FeelKit(96, 16);

  // Input mode: false = reveal (翻開), true = flag (插旗)
  let flagMode = false;
  let cursorCol = Math.floor(DEFAULT_COLS / 2);
  let cursorRow = Math.floor(DEFAULT_ROWS / 2);
  let showCursor = false;

  // Layout geometry (recomputed on resize; portrait 360x640 guaranteed y >= 166 & cell >= 44px)
  let viewW = 360;
  let viewH = 640;
  let dpr = 1;
  let boardX = 16;
  let boardY = 166;
  let boardW = 315;
  let boardH = 405;
  let cellSize = 45;
  let pillX = 76;
  let pillY = 582;
  let pillW = 208;
  let pillH = 48;

  // Cached HUD dirty values (zero-GC DOM updates)
  let lastHudScore = -1;
  let lastHudMines = 999;
  let bestScore = initialBest;
  let lastHudBest = initialBest;
  let lastPersistedScore = 0;

  let destroyed = false;
  let rafId = 0;
  let lastTs = 0;
  let bgGrad = null;
  let bgGradComfort = null;

  function isComfort() {
    return Boolean(getSettings?.().comfortMode);
  }

  function computeLayout() {
    const rect = container.getBoundingClientRect();
    viewW = Math.max(320, Math.round(rect.width || window.innerWidth || 360));
    viewH = Math.max(540, Math.round(rect.height || window.innerHeight || 640));
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = `${viewW}px`;
    canvas.style.height = `${viewH}px`;

    // Safe top clearance >= 166px on narrow portrait to avoid overlapping top HUD / stage quick controls
    const topSafe = viewW <= 480 ? 166 : 148;
    const bottomReserve = 66; // 48px thumb pill + 18px bottom breathing room
    const sidePad = 16;
    const availW = Math.max(240, viewW - sidePad * 2);
    const availH = Math.max(280, viewH - topSafe - bottomReserve);

    const maxCell = viewW <= 480 ? 48 : 54;
    cellSize = Math.max(36, Math.min(maxCell, Math.floor(Math.min(availW / engine.cols, availH / engine.rows))));

    boardW = cellSize * engine.cols;
    boardH = cellSize * engine.rows;
    boardX = Math.round((viewW - boardW) * 0.5);
    // Keep board strictly below topSafe while centered nicely in available vertical band
    const extraY = Math.max(0, availH - boardH);
    boardY = Math.round(topSafe + extraY * 0.42);

    pillW = Math.min(236, Math.max(196, Math.round(boardW * 0.72)));
    pillH = 48;
    pillX = Math.round((viewW - pillW) * 0.5);
    pillY = Math.min(viewH - pillH - 10, boardY + boardH + 12);

    bgGrad = null;
    bgGradComfort = null;
  }

  function syncHud() {
    if (engine.score !== lastHudScore) {
      lastHudScore = engine.score;
      scoreEl.textContent = engine.score.toLocaleString();
    }
    const rem = engine.getRemainingMines();
    if (rem !== lastHudMines) {
      lastHudMines = rem;
      minesLeftEl.textContent = `⚑ ${rem}`;
    }
    if (engine.score > bestScore) {
      bestScore = engine.score;
    }
    if (bestScore !== lastHudBest) {
      lastHudBest = bestScore;
      bestEl.textContent = `最佳 ${bestScore.toLocaleString()}`;
    }
  }

  function cellCenter(idx) {
    const c = idx % engine.cols;
    const r = (idx - c) / engine.cols;
    return {
      x: boardX + (c + 0.5) * cellSize,
      y: boardY + (r + 0.5) * cellSize,
    };
  }

  function persistBestScore() {
    if (engine.score <= 0 || engine.score === lastPersistedScore) return;
    lastPersistedScore = engine.score;
    const saved = recordGameResult("prism-sweep", {
      score: engine.score,
      combo: engine.streak,
      rank: engine.getRank(),
      accuracy: engine.getAccuracy(),
      trackId: selectedMode,
    });
    const tierBest = saved?.record?.tracks?.[selectedMode]?.bestScore;
    if (Number.isFinite(tierBest) && tierBest > bestScore) {
      bestScore = tierBest;
    } else if (selectedMode === "standard" && saved?.record?.bestScore > bestScore) {
      bestScore = saved.record.bestScore;
    }
    onScoreSaved?.(saved);
  }

  function showOverlay(won) {
    persistBestScore();
    syncHud();
    resultRankEl.textContent = engine.getRank();
    finalScoreEl.textContent = engine.score.toLocaleString();
    finalBestEl.textContent = bestScore.toLocaleString();
    finalStreakEl.textContent = String(engine.streak);

    const dailySuffix = hasDailySeed ? " · 每日同盤" : "";
    if (won) {
      resultTitleEl.textContent = "盤面清空！";
      resultSubEl.textContent = `${PRISM_SWEEP_MODES[selectedMode].label} · 連勝 ${engine.streak} 局 · 繼續挑戰下一盤${dailySuffix}`;
      primaryActionBtn.textContent = "下一局 ▸";
      primaryActionBtn.dataset.mode = "next";
    } else {
      resultTitleEl.textContent = "觸發地雷";
      resultSubEl.textContent =
        engine.boardsCleared > 0
          ? `${PRISM_SWEEP_MODES[selectedMode].label} · 本輪完成 ${engine.boardsCleared} 局 · 點擊立即重開${dailySuffix}`
          : `${PRISM_SWEEP_MODES[selectedMode].label} · 首擊必安全，試著用插旗標記推演地雷${dailySuffix}`;
      primaryActionBtn.textContent = "再來一局";
      primaryActionBtn.dataset.mode = "restart";
    }
    overlay.classList.remove("hidden");
  }

  function hideOverlay() {
    overlay.classList.add("hidden");
  }

  function handleActionEvents(flags, comfort) {
    if (!flags) return;
    const now = audio?.currentTime ?? audio?.ctx?.currentTime ?? 0;
    const gainScale = comfort ? 0.78 : 1;

    if (flags & EVT_FLAG) {
      audio?.playUiClick?.(760);
      if (engine.lastActionCell >= 0) {
        const pt = cellCenter(engine.lastActionCell);
        feel.spawnRing(pt.x, pt.y, cellSize * 0.2, cellSize * 0.58, comfort ? "#d9c27a" : "#fbbf24", 0.24, 2.5, comfort);
      }
      feel.vibrate(10, comfort);
    } else if (flags & EVT_UNFLAG) {
      audio?.playUiClick?.(520);
    } else if (flags & EVT_CHORD_HINT) {
      audio?.playUiClick?.(420);
    }

    if (flags & EVT_REVEAL) {
      const opened = engine.lastRevealedCount;
      const steps = Math.min(5, Math.max(1, Math.ceil(opened / 3)));
      for (let i = 0; i < steps; i++) {
        const midi = REVEAL_PENTATONIC[(i + Math.min(3, engine.streak)) % REVEAL_PENTATONIC.length];
        audio?.playLead?.(now + i * 0.04, midi, 0.14, 0.15 * gainScale, false);
      }
      if (engine.lastActionCell >= 0) {
        const pt = cellCenter(engine.lastActionCell);
        const burstColor = comfort ? "#7cb5d2" : "#38bdf8";
        feel.spawnRing(pt.x, pt.y, cellSize * 0.25, cellSize * (opened > 4 ? 1.45 : 0.72), burstColor, 0.3, 3, comfort);
        if (opened >= 4 || (flags & EVT_CHORD)) {
          feel.spawnBurst(pt.x, pt.y, comfort ? 6 : 12, burstColor, 60, 190, 3.2, comfort);
        }
      }
    }

    if (flags & EVT_WIN) {
      audio?.playChord?.(now, CHORD_WIN, 0.55, 0.18 * gainScale, true);
      feel.spawnBurst(boardX + boardW * 0.5, boardY + boardH * 0.5, comfort ? 12 : 24, comfort ? "#82b98f" : "#4ade80", 90, 260, 4, comfort);
      feel.vibrate([16, 40, 24], comfort);
      showOverlay(true);
    } else if (flags & EVT_BOOM) {
      audio?.playKick?.(now, 0.85 * gainScale);
      audio?.playChord?.(now + 0.04, CHORD_LOST, 0.42, 0.16 * gainScale, true);
      if (engine.lastActionCell >= 0) {
        const pt = cellCenter(engine.lastActionCell);
        feel.spawnBurst(pt.x, pt.y, comfort ? 10 : 22, comfort ? "#d48a8a" : "#f87171", 90, 280, 4.2, comfort);
        feel.spawnRing(pt.x, pt.y, cellSize * 0.2, cellSize * 1.4, comfort ? "#d48a8a" : "#f87171", 0.38, 3.5, comfort);
      }
      feel.addShake(0.6, comfort);
      feel.vibrate([30, 30, 45], comfort);
      showOverlay(false);
    }

    syncHud();
  }

  function startNewBoard(keepStreak) {
    if (!keepStreak) {
      persistBestScore();
      lastPersistedScore = 0;
    }
    hideOverlay();
    const boardIndex = keepStreak ? engine.boardsCleared : 0;
    engine.reset({ keepStreak, rng: createRunRng(selectedMode, boardIndex) });
    if (!keepStreak) flagMode = false;
    feel.reset();
    syncHud();
  }

  function selectDifficulty(mode) {
    const next = normalizeDifficulty(mode);
    if (next === selectedMode && engine.status === STATUS_READY) return;
    if (engine.score > 0 && next !== selectedMode) {
      persistBestScore();
    }
    selectedMode = next;
    for (const btn of modeBtns) {
      const active = btn.dataset.mode === selectedMode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    }
    bestScore = readTierBest(selectedMode);
    lastHudBest = -1;
    lastPersistedScore = 0;
    hideOverlay();
    engine.reset({ keepStreak: false, difficulty: selectedMode, rng: createRunRng(selectedMode, 0) });
    flagMode = false;
    cursorCol = Math.floor(engine.cols / 2);
    cursorRow = Math.floor(engine.rows / 2);
    computeLayout();
    feel.reset();
    syncHud();
    audio?.unlock?.();
    audio?.playUiClick?.(680);
  }

  function toggleMode(explicitFlag) {
    const next = typeof explicitFlag === "boolean" ? explicitFlag : !flagMode;
    if (next !== flagMode) {
      flagMode = next;
      audio?.unlock?.();
      audio?.playUiClick?.(flagMode ? 780 : 600);
      feel.vibrate(8, isComfort());
    }
  }

  function onPointerDown(e) {
    if (destroyed) return;
    if (e.target && e.target.closest?.("[data-ui-control='1']")) return;
    if (!overlay.classList.contains("hidden")) return;

    audio?.unlock?.();
    showCursor = false;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // 1. Check bottom thumb-friendly mode toggle pill [ ◈ 翻開 | ⚑ 插旗 ]
    if (x >= pillX && x <= pillX + pillW && y >= pillY && y <= pillY + pillH) {
      e.preventDefault();
      const hitRightHalf = x >= pillX + pillW * 0.5;
      toggleMode(hitRightHalf);
      return;
    }

    // 2. Check board cell hit
    if (x >= boardX && x < boardX + boardW && y >= boardY && y < boardY + boardH) {
      e.preventDefault();
      const c = Math.floor((x - boardX) / cellSize);
      const r = Math.floor((y - boardY) / cellSize);
      cursorCol = c;
      cursorRow = r;

      const comfort = isComfort();
      const isRightClick = e.button === 2;
      const flags = isRightClick || flagMode ? engine.toggleFlag(c, r) : engine.reveal(c, r);
      handleActionEvents(flags, comfort);
    }
  }

  function onContextMenu(e) {
    e.preventDefault();
  }

  function onKeyDown(e) {
    if (destroyed) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const target = e.target;
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable)
    ) {
      return;
    }
    const isButtonFocus = target?.tagName === "BUTTON";

    if (!overlay.classList.contains("hidden")) {
      if (e.repeat) return;
      if (e.key === "Escape") {
        e.preventDefault();
        onReturnHubClick();
        return;
      }
      if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        audio?.unlock?.();
        startNewBoard(false);
        return;
      }
      if (e.key === "Enter" || e.key === " ") {
        if (isButtonFocus) return;
        e.preventDefault();
        primaryActionBtn.click();
      }
      return;
    }

    const key = e.key;
    if (key === "ArrowLeft" || key === "a" || key === "A") {
      e.preventDefault();
      showCursor = true;
      cursorCol = (cursorCol + engine.cols - 1) % engine.cols;
    } else if (key === "ArrowRight" || key === "d" || key === "D") {
      e.preventDefault();
      showCursor = true;
      cursorCol = (cursorCol + 1) % engine.cols;
    } else if (key === "ArrowUp" || key === "w" || key === "W") {
      e.preventDefault();
      showCursor = true;
      cursorRow = (cursorRow + engine.rows - 1) % engine.rows;
    } else if (key === "ArrowDown" || key === "s" || key === "S") {
      e.preventDefault();
      showCursor = true;
      cursorRow = (cursorRow + 1) % engine.rows;
    } else if (key === "f" || key === "F" || key === " ") {
      if (e.repeat || (key === " " && isButtonFocus)) return;
      e.preventDefault();
      if (showCursor) {
        audio?.unlock?.();
        const flags = engine.toggleFlag(cursorCol, cursorRow);
        handleActionEvents(flags, isComfort());
      } else {
        toggleMode();
      }
    } else if (key === "Enter") {
      if (e.repeat || isButtonFocus) return;
      e.preventDefault();
      audio?.unlock?.();
      showCursor = true;
      const flags = flagMode ? engine.toggleFlag(cursorCol, cursorRow) : engine.reveal(cursorCol, cursorRow);
      handleActionEvents(flags, isComfort());
    } else if (key === "r" || key === "R") {
      if (e.repeat) return;
      e.preventDefault();
      audio?.unlock?.();
      startNewBoard(false);
    }
  }

  function render() {
    const comfort = isComfort();
    const pal = comfort ? COMFORT_PALETTE : VIVID_PALETTE;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Background gradient (cached per resize & comfortMode)
    if (comfort) {
      if (!bgGradComfort) {
        bgGradComfort = ctx.createLinearGradient(0, 0, 0, viewH);
        bgGradComfort.addColorStop(0, pal.bgTop);
        bgGradComfort.addColorStop(1, pal.bgBottom);
      }
      ctx.fillStyle = bgGradComfort;
    } else {
      if (!bgGrad) {
        bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
        bgGrad.addColorStop(0, pal.bgTop);
        bgGrad.addColorStop(1, pal.bgBottom);
      }
      ctx.fillStyle = bgGrad;
    }
    ctx.fillRect(0, 0, viewW, viewH);

    // Apply subtle FeelKit micro-shake (dampened in comfortMode)
    const shakeX = feel.shakeX || 0;
    const shakeY = feel.shakeY || 0;
    if (shakeX !== 0 || shakeY !== 0) {
      ctx.translate(shakeX, shakeY);
    }

    // Board outer frame (color shifts subtly between Reveal cyan and Flag amber)
    const pad = 6;
    drawRoundedRect(ctx, boardX - pad, boardY - pad, boardW + pad * 2, boardH + pad * 2, 14);
    ctx.fillStyle = pal.boardBg;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = flagMode ? pal.boardBorderFlag : pal.boardBorderReveal;
    ctx.stroke();

    // Render 7x9 cells
    const gap = 3;
    const innerSize = cellSize - gap;
    const radius = Math.max(6, Math.round(cellSize * 0.18));
    const fontSize = Math.round(cellSize * 0.48);
    ctx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const showAllMines = engine.status === STATUS_LOST;

    for (let r = 0; r < engine.rows; r++) {
      for (let c = 0; c < engine.cols; c++) {
        const idx = r * engine.cols + c;
        const x = boardX + c * cellSize + gap * 0.5;
        const y = boardY + r * cellSize + gap * 0.5;
        const cx = x + innerSize * 0.5;
        const cy = y + innerSize * 0.5;
        const st = engine.state[idx];
        const delay = engine.revealDelay[idx];
        const visuallyHidden = st === STATE_HIDDEN || (st === STATE_REVEALED && delay > 0);

        if (st === STATE_EXPLODED) {
          drawRoundedRect(ctx, x, y, innerSize, innerSize, radius);
          ctx.fillStyle = pal.cellExploded;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = pal.cellExplodedBorder;
          ctx.stroke();
          drawMineIcon(ctx, cx, cy, innerSize, pal.mineColor, pal.mineCore);
        } else if (showAllMines && engine.mines[idx] && st !== STATE_FLAGGED) {
          drawRoundedRect(ctx, x, y, innerSize, innerSize, radius);
          ctx.fillStyle = pal.cellRevealed;
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = pal.cellExplodedBorder;
          ctx.stroke();
          drawMineIcon(ctx, cx, cy, innerSize, pal.mineColor, pal.mineCore);
        } else if (st === STATE_FLAGGED) {
          drawRoundedRect(ctx, x, y, innerSize, innerSize, radius);
          ctx.fillStyle = pal.cellFlagBg;
          ctx.fill();
          ctx.lineWidth = 1.8;
          ctx.strokeStyle = pal.cellFlagBorder;
          ctx.stroke();
          drawFlagIcon(ctx, cx, cy, innerSize, pal.flagAccent);

          // Mark wrong flag on game over with bold X (dual-coded)
          if (showAllMines && !engine.mines[idx]) {
            ctx.save();
            ctx.strokeStyle = pal.wrongCross;
            ctx.lineWidth = 2.6;
            ctx.lineCap = "round";
            const arm = innerSize * 0.28;
            ctx.beginPath();
            ctx.moveTo(cx - arm, cy - arm);
            ctx.lineTo(cx + arm, cy + arm);
            ctx.moveTo(cx + arm, cy - arm);
            ctx.lineTo(cx - arm, cy + arm);
            ctx.stroke();
            ctx.restore();
          }
        } else if (visuallyHidden) {
          drawRoundedRect(ctx, x, y, innerSize, innerSize, radius);
          ctx.fillStyle = pal.cellHidden;
          ctx.fill();
          // Top subtle bevel highlight
          ctx.fillStyle = pal.cellHiddenHighlight;
          ctx.fillRect(x + radius * 0.5, y + 1, innerSize - radius, 2);
          ctx.lineWidth = 1;
          ctx.strokeStyle = pal.cellHiddenBorder;
          ctx.stroke();

          // Subtle center dot (dual-coded unrevealed texture)
          ctx.fillStyle = pal.cellDot;
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(1.8, innerSize * 0.055), 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Revealed safe tile
          drawRoundedRect(ctx, x, y, innerSize, innerSize, radius);
          ctx.fillStyle = pal.cellRevealed;
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = pal.cellRevealedBorder;
          ctx.stroke();

          const n = engine.counts[idx];
          if (n > 0) {
            ctx.fillStyle = pal.nums[n] || pal.nums[1];
            ctx.fillText(NUM_LABELS[n], cx, cy + 1);
          }
        }
      }
    }

    // Chord hint pulse on unrevealed neighbors when adjacent flags != number
    if (engine.hintTimer > 0 && engine.hintCount > 0) {
      ctx.save();
      ctx.fillStyle = pal.hintGlow;
      for (let i = 0; i < engine.hintCount; i++) {
        const hIdx = engine.hintCells[i];
        const hc = hIdx % engine.cols;
        const hr = (hIdx - hc) / engine.cols;
        const hx = boardX + hc * cellSize + gap * 0.5;
        const hy = boardY + hr * cellSize + gap * 0.5;
        drawRoundedRect(ctx, hx, hy, innerSize, innerSize, radius);
        ctx.fill();
      }
      ctx.restore();
    }

    // Keyboard focus cursor
    if (showCursor && overlay.classList.contains("hidden")) {
      const kx = boardX + cursorCol * cellSize + gap * 0.5;
      const ky = boardY + cursorRow * cellSize + gap * 0.5;
      drawRoundedRect(ctx, kx, ky, innerSize, innerSize, radius);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = pal.cursorStroke;
      ctx.stroke();
    }

    // Bottom thumb-friendly mode toggle pill [ ◈ 翻開 | ⚑ 插旗 ] (height = 48px)
    const halfW = pillW * 0.5;
    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 24);
    ctx.fillStyle = pal.pillBg;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = pal.pillBorder;
    ctx.stroke();

    // Active segment highlight
    const activeX = flagMode ? pillX + halfW + 3 : pillX + 3;
    drawRoundedRect(ctx, activeX, pillY + 3, halfW - 6, pillH - 6, 20);
    ctx.fillStyle = flagMode ? pal.pillActiveFlag : pal.pillActiveReveal;
    ctx.fill();

    ctx.font = "700 15px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = flagMode ? pal.pillTextIdle : pal.pillTextActive;
    ctx.fillText("◈ 翻開", pillX + halfW * 0.5, pillY + pillH * 0.5 + 1);
    ctx.fillStyle = flagMode ? pal.pillTextActive : pal.pillTextIdle;
    ctx.fillText("⚑ 插旗", pillX + halfW * 1.5, pillY + pillH * 0.5 + 1);

    // Subtle first-tap visual cue above board before first click
    if (engine.status === STATUS_READY && boardY >= 140) {
      ctx.font = "600 12px system-ui, -apple-system, sans-serif";
      ctx.fillStyle = pal.subText;
      ctx.fillText(hasDailySeed ? "每日同盤 · 首擊必安全 · 單點數字連鎖展開" : "首擊必安全 · 單點數字可連鎖展開", viewW * 0.5, boardY - 16);
    }

    // FeelKit particles & rings
    feel.render(ctx);

    ctx.restore();
  }

  function loop(ts) {
    if (destroyed) return;
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;

    const comfort = isComfort();
    engine.step(dt);
    feel.step(dt, comfort);
    render();
    rafId = requestAnimationFrame(loop);
  }

  function onBackClick() {
    backBtn.blur();
    persistBestScore();
    onExit?.();
  }

  function onRestartClick() {
    restartBtn.blur();
    audio?.unlock?.();
    startNewBoard(false);
  }

  function onPrimaryActionClick() {
    primaryActionBtn.blur();
    audio?.unlock?.();
    const keepStreak = primaryActionBtn.dataset.mode === "next";
    startNewBoard(keepStreak);
  }

  function onReturnHubClick() {
    returnHubBtn.blur();
    persistBestScore();
    onExit?.();
  }

  function onModeBarClick(e) {
    const btn = e.target?.closest?.(".pb-mode-btn");
    if (!btn) return;
    btn.blur();
    selectDifficulty(btn.dataset.mode);
  }

  modeBar.addEventListener("click", onModeBarClick);
  backBtn.addEventListener("click", onBackClick);
  restartBtn.addEventListener("click", onRestartClick);
  primaryActionBtn.addEventListener("click", onPrimaryActionClick);
  returnHubBtn.addEventListener("click", onReturnHubClick);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("contextmenu", onContextMenu);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("resize", computeLayout);

  computeLayout();
  syncHud();
  rafId = requestAnimationFrame(loop);

  return {
    destroy() {
      if (destroyed) return;
      persistBestScore();
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      modeBar.removeEventListener("click", onModeBarClick);
      backBtn.removeEventListener("click", onBackClick);
      restartBtn.removeEventListener("click", onRestartClick);
      primaryActionBtn.removeEventListener("click", onPrimaryActionClick);
      returnHubBtn.removeEventListener("click", onReturnHubClick);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", computeLayout);
      feel.reset();
      bgGrad = null;
      bgGradComfort = null;
      container.innerHTML = "";
    },
  };
}
