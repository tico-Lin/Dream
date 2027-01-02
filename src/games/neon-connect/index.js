/**
 * Dream 2.0 — NEON CONNECT Cartridge (Zero-Pressure 7x6 Connect Four vs 3-Tier AI)
 * Zero external dependencies, portrait-optimized 360x640 logical arena (BOARD_TOP = 228 >= 166 safe zone),
 * 48px-wide full-column tap zones (WCAG 2.2 AAA >= 44px), dual-coded discs (Cyan ring vs Magenta diamond),
 * bottom >= 44px mode/rematch controls (輕鬆 / 標準 / 挑戰 + ↺ 新局), comfortMode low-glare palette,
 * deterministic per-tier dailySeed & DRM2- trackId isolation, pentatonic column-mapped chimes,
 * desktop Arrow/WASD/1-7/Space/R parity, and strict Test 59 zero-pressure turn-based compliance.
 */

import { FeelKit } from "../../core/feel-kit.js";
import { loadState, recordGameResult } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  COLS,
  ROWS,
  CELL_SIZE,
  BOARD_LEFT,
  BOARD_TOP,
  BOARD_W,
  BOARD_H,
  BOARD_RIGHT,
  BOARD_BOTTOM,
  PREVIEW_Y,
  MODE_BTNS,
  RESET_BTN,
  EMPTY,
  PLAYER,
  AI,
  MODE_RELAXED,
  MODE_STANDARD,
  MODE_CHALLENGE,
  STATE_PLAYER_TURN,
  STATE_DROPPING,
  STATE_AI_THINK,
  STATE_GAME_OVER,
  EVT_DROP_START,
  EVT_LAND,
  EVT_PLAYER_WIN,
  EVT_AI_WIN,
  EVT_DRAW,
  EVT_MODE_CHANGE,
  EVT_NEW_GAME,
  EVT_COL_INVALID,
  MAX_PARTICLES,
  NeonConnectEngine,
} from "./engine.js";

const LANDING_DASH = Object.freeze([4, 4]);
const EMPTY_DASH = Object.freeze([]);
const MODE_TRACK_IDS = Object.freeze(["relaxed", "standard", "challenge"]);

// Column-mapped pentatonic scale (7 columns)
const COL_NOTES = [64, 67, 69, 72, 74, 76, 79];
const CHORD_WIN = [64, 68, 71, 76];
const CHORD_LOSE = [62, 65, 69];
const CHORD_DRAW = [64, 69, 71];

const VIVID_THEME = {
  bgTop: "#060b18",
  bgBottom: "#0e1a32",
  boardBg: "rgba(15, 25, 48, 0.94)",
  boardBorder: "rgba(56, 189, 248, 0.52)",
  slotFill: "#070d1c",
  slotStroke: "rgba(148, 163, 184, 0.2)",
  colHover: "rgba(34, 211, 238, 0.09)",
  playerFill: "#22d3ee",
  playerCore: "#083344",
  aiFill: "#f472b6",
  aiCore: "#500724",
  lastRing: "#fde047",
  winBeam: "#fde047",
  btnBg: "rgba(22, 33, 56, 0.92)",
  btnActiveBg: "rgba(34, 211, 238, 0.24)",
  btnBorder: "rgba(148, 163, 184, 0.34)",
  btnActiveBorder: "#22d3ee",
  textMain: "#f8fafc",
  textSub: "rgba(203, 213, 225, 0.84)",
  particles: ["#22d3ee", "#f472b6", "#fde047"],
};

const COMFORT_THEME = {
  bgTop: "#131824",
  bgBottom: "#1b2232",
  boardBg: "rgba(24, 32, 50, 0.95)",
  boardBorder: "rgba(148, 163, 184, 0.42)",
  slotFill: "#111726",
  slotStroke: "rgba(148, 163, 184, 0.2)",
  colHover: "rgba(148, 163, 184, 0.08)",
  playerFill: "#62aec7",
  playerCore: "#152533",
  aiFill: "#c27d9e",
  aiCore: "#2e1a24",
  lastRing: "#d6be6b",
  winBeam: "#d6be6b",
  btnBg: "rgba(30, 40, 58, 0.9)",
  btnActiveBg: "rgba(98, 174, 199, 0.24)",
  btnBorder: "rgba(148, 163, 184, 0.3)",
  btnActiveBorder: "#62aec7",
  textMain: "#e2e8f0",
  textSub: "rgba(203, 213, 225, 0.74)",
  particles: ["#62aec7", "#c27d9e", "#d6be6b"],
};

function getTrackId(mode) {
  return MODE_TRACK_IDS[mode] || "standard";
}

function readTierBest(mode) {
  const rec = loadState()?.records?.["neon-connect"];
  if (!rec) return 0;
  const trackBest = rec.tracks?.[getTrackId(mode)]?.bestScore;
  if (typeof trackBest === "number" && trackBest > 0) return trackBest;
  return mode === MODE_STANDARD ? (rec.bestScore || 0) : 0;
}

/**
 * Dual-coded disc renderer:
 *  - PLAYER (1): Solid circle + crisp inner ring
 *  - AI (2): Solid circle + crisp inner diamond glyph
 * Guarantees instant visual separation even without color vision.
 */
function drawDisc(ctx, piece, cx, cy, r, theme, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const fill = piece === PLAYER ? theme.playerFill : theme.aiFill;
  const core = piece === PLAYER ? theme.playerCore : theme.aiCore;

  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  if (piece === PLAYER) {
    // Dual-code: concentric inner ring
    ctx.strokeStyle = core;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.5, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // Dual-code: inner diamond glyph
    const d = r * 0.56;
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.moveTo(cx, cy - d);
    ctx.lineTo(cx + d, cy);
    ctx.lineTo(cx, cy + d);
    ctx.lineTo(cx - d, cy);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function mountNeonConnect(container, { audio, getSettings, onExit, onScoreSaved, dailySeed = null }) {
  container.innerHTML = "";
  container.className = "game-stage";

  const hasDailySeed = typeof dailySeed === "number" && Number.isFinite(dailySeed);

  function dailySeedForMode(mode) {
    if (!hasDailySeed) {
      return ((Date.now() ^ Math.imul((mode | 0) + 1, 0x9e3779b9)) >>> 0) || 1;
    }
    const base = dailySeed >>> 0;
    const salt = mode === MODE_RELAXED ? 0x13579bdf : mode === MODE_CHALLENGE ? 0x2468ace1 : 0x5a5a5a5a;
    return (((base ^ salt) + Math.imul((mode | 0) + 1, 0x9e3779b9)) >>> 0) || 1;
  }

  function audioNow() {
    return audio?.ctx?.currentTime ?? audio?.currentTime ?? 0;
  }

  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
  canvas.style.touchAction = "none";
  if (typeof canvas.setAttribute === "function") {
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "霓虹四子棋遊戲畫布");
  }
  container.appendChild(canvas);

  const ctx = canvas.getContext("2d", { alpha: false });
  const feel = new FeelKit();
  const engine = new NeonConnectEngine(MODE_STANDARD, dailySeedForMode(MODE_STANDARD));

  // Top HUD overlay (strictly above y = 166 safe zone; reuses shared .bd-hud & .pill-btn)
  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <button type="button" class="pill-btn" data-ui-control="1" id="ncBackBtn" aria-label="返回大廳">← 大廳</button>
    <div class="bd-score-box" aria-live="polite">
      <div class="bd-score-val" data-k="score">0</div>
      <div class="bd-stems">
        <span class="on" data-k="wins">勝場 0</span>
        <span class="on" data-k="streak">連勝 0</span>
        <span class="on" data-k="best">最佳 0</span>
      </div>
    </div>
    <button type="button" class="pill-btn" data-ui-control="1" id="ncRestartBtn" aria-label="重新開始">↻</button>
  `;
  container.appendChild(hud);

  const backBtn = hud.querySelector("#ncBackBtn");
  const restartBtn = hud.querySelector("#ncRestartBtn");
  const hudWinsEl = hud.querySelector('[data-k="wins"]');
  const hudStreakEl = hud.querySelector('[data-k="streak"]');
  const hudBestEl = hud.querySelector('[data-k="best"]');
  const hudScoreEl = hud.querySelector('[data-k="score"]');

  let viewW = WORLD_W;
  let viewH = WORLD_H;
  let dpr = 1;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let canvasRect = null;

  let bgGrad = null;
  let bgGradH = 0;
  let bgGradComfort = -1;

  let tierBest = readTierBest(engine.mode);
  let isNewBest = false;
  let lastHudWins = -1;
  let lastHudStreak = -1;
  let lastHudBest = -1;
  let lastHudScore = -1;

  let lastFrameMs = 0;
  let rafId = 0;
  let destroyed = false;

  const _pt = { x: 0, y: 0 };

  function resize() {
    const rect = container.getBoundingClientRect();
    viewW = Math.max(1, rect.width || WORLD_W);
    viewH = Math.max(1, rect.height || WORLD_H);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    scale = Math.min(viewW / WORLD_W, viewH / WORLD_H);
    offsetX = (viewW - WORLD_W * scale) * 0.5;
    offsetY = (viewH - WORLD_H * scale) * 0.5;
    canvasRect = canvas.getBoundingClientRect();
    bgGrad = null;
  }

  function clientToWorld(clientX, clientY, out) {
    const rect = canvasRect || canvas.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      out.x = -999;
      out.y = -999;
      return out;
    }
    const lx = ((clientX - rect.left) / rect.width) * viewW;
    const ly = ((clientY - rect.top) / rect.height) * viewH;
    out.x = (lx - offsetX) / scale;
    out.y = (ly - offsetY) / scale;
    return out;
  }

  function hitRect(wx, wy, r) {
    return wx >= r.x && wx <= r.x + r.w && wy >= r.y && wy <= r.y + r.h;
  }

  function syncHud() {
    const displayBest = Math.max(tierBest, engine.score);
    if (engine.wins !== lastHudWins) {
      lastHudWins = engine.wins;
      if (hudWinsEl) hudWinsEl.textContent = `勝場 ${engine.wins}`;
    }
    if (engine.winStreak !== lastHudStreak) {
      lastHudStreak = engine.winStreak;
      if (hudStreakEl) hudStreakEl.textContent = `連勝 ${engine.winStreak}`;
    }
    if (displayBest !== lastHudBest) {
      lastHudBest = displayBest;
      if (hudBestEl) hudBestEl.textContent = `最佳 ${displayBest}`;
    }
    if (engine.score !== lastHudScore) {
      lastHudScore = engine.score;
      if (hudScoreEl) hudScoreEl.textContent = String(engine.score);
    }
  }

  let persistedScore = 0;
  function persistProgress() {
    if (engine.score <= 0 || engine.score <= persistedScore) return;
    const prevBest = tierBest;
    persistedScore = engine.score;
    const res = recordGameResult("neon-connect", {
      score: engine.score,
      combo: engine.bestStreak,
      rank: engine.score >= 2500 ? "S" : engine.score >= 1500 ? "A" : engine.score >= 700 ? "B" : "C",
      trackId: getTrackId(engine.mode),
    });
    if (engine.score > prevBest || res?.isNewBest) {
      isNewBest = true;
    }
    tierBest = Math.max(tierBest, engine.score);
    if (typeof onScoreSaved === "function") {
      onScoreSaved(res);
    }
  }

  function switchMode(nextMode) {
    if (nextMode === engine.mode) return;
    persistProgress();
    engine.resetSession();
    persistedScore = 0;
    isNewBest = false;
    engine.setMode(nextMode, false, dailySeedForMode(nextMode));
    tierBest = readTierBest(engine.mode);
    handleEvents();
    syncHud();
  }

  function restartFresh() {
    persistProgress();
    isNewBest = false;
    engine.newMatch(PLAYER, false, hasDailySeed ? dailySeedForMode(engine.mode) : null);
    handleEvents();
    syncHud();
  }

  function rematch() {
    isNewBest = false;
    engine.newMatch();
    handleEvents();
    syncHud();
  }

  function handleEvents() {
    const evt = engine.consumeEvents();
    if (!evt) return;
    const comfort = Boolean(getSettings?.().comfortMode);
    const t = audioNow();

    if (evt & EVT_MODE_CHANGE) {
      audio?.playUiClick?.(748);
    }
    if (evt & EVT_NEW_GAME) {
      audio?.playUiClick?.(626);
    }
    if (evt & EVT_COL_INVALID) {
      audio?.playUiClick?.(374);
    }
    if (evt & EVT_DROP_START) {
      const col = Math.max(0, Math.min(COLS - 1, engine.dropCol));
      audio?.playUiClick?.(571 + col * 34);
    }
    if (evt & EVT_LAND) {
      const col = Math.max(0, Math.min(COLS - 1, engine.lastCol));
      const baseNote = COL_NOTES[col];
      const note = engine.board[engine.lastRow * COLS + col] === PLAYER ? baseNote : baseNote - 5;
      audio?.playLead?.(t, note, 0.09, comfort ? 0.12 : 0.16, false);
      feel.addShake(0.14, comfort);
    }
    if (evt & EVT_PLAYER_WIN) {
      audio?.playChord?.(t, CHORD_WIN, 0.55, comfort ? 0.19 : 0.25, true);
      feel.addShake(0.42, comfort);
      persistProgress();
    } else if (evt & EVT_AI_WIN) {
      audio?.playChord?.(t, CHORD_LOSE, 0.45, comfort ? 0.15 : 0.2, true);
      feel.addShake(0.28, comfort);
    } else if (evt & EVT_DRAW) {
      audio?.playChord?.(t, CHORD_DRAW, 0.4, comfort ? 0.14 : 0.18, true);
      persistProgress();
    }
  }

  function onPointerMove(e) {
    if (destroyed) return;
    if (e.isPrimary === false) return;
    clientToWorld(e.clientX, e.clientY, _pt);
    if (_pt.x >= BOARD_LEFT && _pt.x < BOARD_RIGHT && _pt.y >= 172 && _pt.y <= BOARD_BOTTOM) {
      const col = Math.floor((_pt.x - BOARD_LEFT) / CELL_SIZE);
      engine.selectCol(col);
    }
  }

  function onPointerDown(e) {
    if (destroyed) return;
    if (e.isPrimary === false) return;
    if (e.target?.closest?.('[data-ui-control="1"]')) return;
    if (e.button !== undefined && e.button !== 0) return;
    audio?.unlock?.();
    clientToWorld(e.clientX, e.clientY, _pt);
    const wx = _pt.x;
    const wy = _pt.y;

    // Bottom WCAG 2.2 AAA mode buttons
    for (let i = 0; i < MODE_BTNS.length; i++) {
      if (hitRect(wx, wy, MODE_BTNS[i])) {
        switchMode(MODE_BTNS[i].mode);
        return;
      }
    }

    // New match / rematch button
    if (hitRect(wx, wy, RESET_BTN)) {
      restartFresh();
      return;
    }

    // Tap anywhere on board after game over to start instant alternating rematch
    if (engine.state === STATE_GAME_OVER && wx >= BOARD_LEFT && wx <= BOARD_RIGHT && wy >= 172 && wy <= BOARD_BOTTOM) {
      rematch();
      return;
    }

    // Tap any column (48 x 344px generous touch column)
    if (wx >= BOARD_LEFT && wx < BOARD_RIGHT && wy >= 172 && wy <= BOARD_BOTTOM) {
      const col = Math.floor((wx - BOARD_LEFT) / CELL_SIZE);
      engine.dropInColumn(col);
      handleEvents();
      syncHud();
    }
  }

  function onKeyDown(e) {
    if (destroyed) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.tagName === "BUTTON" || t.isContentEditable || (typeof t.closest === "function" && t.closest("[data-ui-control]")))) {
      if (e.code !== "Escape") return;
    }
    if (e.code === "Escape") {
      persistProgress();
      if (typeof onExit === "function") onExit();
      return;
    }
    audio?.unlock?.();
    if (e.code === "KeyR") {
      if (e.repeat) return;
      e.preventDefault();
      restartFresh();
      return;
    }
    if (e.code === "ArrowLeft" || e.code === "KeyA") {
      e.preventDefault();
      engine.moveSelection(-1);
      return;
    }
    if (e.code === "ArrowRight" || e.code === "KeyD") {
      e.preventDefault();
      engine.moveSelection(1);
      return;
    }
    if (e.code === "Space" || e.code === "Enter" || e.code === "ArrowDown" || e.code === "KeyS") {
      if (e.repeat) return;
      e.preventDefault();
      if (engine.state === STATE_GAME_OVER) {
        rematch();
      } else {
        engine.dropInColumn(engine.selectedCol);
        handleEvents();
        syncHud();
      }
      return;
    }
    // Direct column keys 1..7
    if (e.code.startsWith("Digit")) {
      if (e.repeat) return;
      const num = parseInt(e.code.slice(5), 10);
      if (num >= 1 && num <= 7) {
        engine.dropInColumn(num - 1);
        handleEvents();
        syncHud();
      }
    }
  }

  function render() {
    const comfort = Boolean(getSettings?.().comfortMode);
    const theme = comfort ? COMFORT_THEME : VIVID_THEME;
    const cFlag = comfort ? 1 : 0;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (!bgGrad || bgGradH !== viewH || bgGradComfort !== cFlag) {
      bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
      bgGrad.addColorStop(0, theme.bgTop);
      bgGrad.addColorStop(1, theme.bgBottom);
      bgGradH = viewH;
      bgGradComfort = cFlag;
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.save();
    ctx.translate(offsetX + feel.shakeX * scale, offsetY + feel.shakeY * scale);
    ctx.scale(scale, scale);

    // 1. Top status / drop-preview zone (y = 172..224, strictly >= 166 safe zone)
    if (hasDailySeed) {
      ctx.fillStyle = theme.textSub;
      ctx.font = "600 11px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText("每日同盤", BOARD_RIGHT, 174);
    }

    if (engine.state === STATE_PLAYER_TURN) {
      const col = engine.selectedCol;
      const cx = BOARD_LEFT + col * CELL_SIZE + CELL_SIZE * 0.5;
      if (engine.canDrop(col)) {
        drawDisc(ctx, PLAYER, cx, PREVIEW_Y, 17, theme, 0.86);
      }
    } else if (engine.state === STATE_AI_THINK) {
      ctx.fillStyle = theme.aiFill;
      ctx.font = "700 15px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("對手落子中…", WORLD_W * 0.5, PREVIEW_Y);
    } else if (engine.state === STATE_GAME_OVER) {
      ctx.fillStyle = engine.winner === PLAYER ? theme.playerFill : engine.winner === AI ? theme.aiFill : theme.textMain;
      ctx.font = "700 17px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const label =
        engine.winner === PLAYER
          ? isNewBest
            ? "四連獲勝 · NEW BEST!"
            : "四連獲勝! 點擊棋盤再開"
          : engine.winner === AI
            ? "對手連線! 點擊棋盤再戰"
            : "平手! 點擊棋盤再開";
      ctx.fillText(label, WORLD_W * 0.5, PREVIEW_Y);
    }

    // 2. Board frame & hovered column guide
    ctx.fillStyle = theme.boardBg;
    ctx.fillRect(BOARD_LEFT, BOARD_TOP, BOARD_W, BOARD_H);

    if (engine.state === STATE_PLAYER_TURN && engine.canDrop(engine.selectedCol)) {
      const hx = BOARD_LEFT + engine.selectedCol * CELL_SIZE;
      ctx.fillStyle = theme.colHover;
      ctx.fillRect(hx, BOARD_TOP, CELL_SIZE, BOARD_H);

      // Subtle landing slot ring
      const landRow = engine.getLandingRow(engine.selectedCol);
      if (landRow >= 0) {
        ctx.strokeStyle = theme.playerFill;
        ctx.lineWidth = 1.6;
        ctx.setLineDash(LANDING_DASH);
        ctx.beginPath();
        ctx.arc(
          hx + CELL_SIZE * 0.5,
          BOARD_TOP + landRow * CELL_SIZE + CELL_SIZE * 0.5,
          17,
          0,
          Math.PI * 2
        );
        ctx.stroke();
        ctx.setLineDash(EMPTY_DASH);
      }
    }

    // 3. Slots & settled discs
    const discR = 18;
    for (let r = 0; r < ROWS; r++) {
      const cy = BOARD_TOP + r * CELL_SIZE + CELL_SIZE * 0.5;
      for (let c = 0; c < COLS; c++) {
        const cx = BOARD_LEFT + c * CELL_SIZE + CELL_SIZE * 0.5;
        ctx.fillStyle = theme.slotFill;
        ctx.beginPath();
        ctx.arc(cx, cy, discR + 1, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = theme.slotStroke;
        ctx.lineWidth = 1;
        ctx.stroke();

        const v = engine.board[r * COLS + c];
        if (v !== EMPTY) {
          drawDisc(ctx, v, cx, cy, discR, theme, 1);
          if (r === engine.lastRow && c === engine.lastCol) {
            ctx.strokeStyle = theme.lastRing;
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.arc(cx, cy, discR + 2.5, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }
    }

    // 4. Active falling disc
    if (engine.state === STATE_DROPPING && engine.dropCol >= 0) {
      const fx = BOARD_LEFT + engine.dropCol * CELL_SIZE + CELL_SIZE * 0.5;
      drawDisc(ctx, engine.dropPiece, fx, engine.dropY, discR, theme, 1);
    }

    // 5. Outer board border
    ctx.strokeStyle = theme.boardBorder;
    ctx.lineWidth = 2.4;
    ctx.strokeRect(BOARD_LEFT, BOARD_TOP, BOARD_W, BOARD_H);

    // 6. Winning 4-in-a-row laser strike + highlight rings
    if (engine.state === STATE_GAME_OVER && engine.winCount === 4) {
      const x0 = BOARD_LEFT + engine.winCells[1] * CELL_SIZE + CELL_SIZE * 0.5;
      const y0 = BOARD_TOP + engine.winCells[0] * CELL_SIZE + CELL_SIZE * 0.5;
      const x1 = BOARD_LEFT + engine.winCells[7] * CELL_SIZE + CELL_SIZE * 0.5;
      const y1 = BOARD_TOP + engine.winCells[6] * CELL_SIZE + CELL_SIZE * 0.5;
      const p = engine.winBeamProgress;

      ctx.strokeStyle = theme.winBeam;
      ctx.lineWidth = comfort ? 4 : 5.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + (x1 - x0) * p, y0 + (y1 - y0) * p);
      ctx.stroke();

      ctx.lineWidth = 2.6;
      for (let k = 0; k < 4; k++) {
        const wx = BOARD_LEFT + engine.winCells[k * 2 + 1] * CELL_SIZE + CELL_SIZE * 0.5;
        const wy = BOARD_TOP + engine.winCells[k * 2] * CELL_SIZE + CELL_SIZE * 0.5;
        ctx.beginPath();
        ctx.arc(wx, wy, discR + 3, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 7. Particles
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (!engine.pActive[i]) continue;
      const ratio = Math.max(0, engine.pLife[i] / engine.pMaxLife[i]);
      ctx.globalAlpha = ratio * (comfort ? 0.6 : 0.88);
      ctx.fillStyle = theme.particles[engine.pHue[i] % theme.particles.length];
      ctx.beginPath();
      ctx.arc(engine.pX[i], engine.pY[i], 2 + 2.4 * ratio, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 8. Bottom WCAG 2.2 AAA (>= 44px) mode & rematch bar
    ctx.font = "700 14px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i < MODE_BTNS.length; i++) {
      const b = MODE_BTNS[i];
      const active = engine.mode === b.mode;
      ctx.fillStyle = active ? theme.btnActiveBg : theme.btnBg;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = active ? theme.btnActiveBorder : theme.btnBorder;
      ctx.lineWidth = active ? 2.4 : 1.5;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = active ? theme.textMain : theme.textSub;
      ctx.fillText(b.label, b.x + b.w * 0.5, b.y + b.h * 0.5);
    }

    ctx.fillStyle = theme.btnBg;
    ctx.fillRect(RESET_BTN.x, RESET_BTN.y, RESET_BTN.w, RESET_BTN.h);
    ctx.strokeStyle = theme.btnBorder;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(RESET_BTN.x, RESET_BTN.y, RESET_BTN.w, RESET_BTN.h);
    ctx.fillStyle = theme.textMain;
    ctx.fillText("↺ 新局", RESET_BTN.x + RESET_BTN.w * 0.5, RESET_BTN.y + RESET_BTN.h * 0.5);

    ctx.restore();
  }

  function frame(nowMs) {
    if (destroyed) return;
    const dt = lastFrameMs > 0 ? (nowMs - lastFrameMs) / 1000 : 1 / 60;
    lastFrameMs = nowMs;
    const comfort = Boolean(getSettings?.().comfortMode);

    engine.step(dt);
    feel.step(Math.min(0.05, Math.max(0, dt)), comfort);
    handleEvents();
    syncHud();
    render();

    rafId = requestAnimationFrame(frame);
  }

  resize();
  syncHud();
  render();

  function onBackClick() {
    backBtn?.blur?.();
    audio?.unlock?.();
    audio?.playUiClick?.(510);
    persistProgress();
    if (typeof onExit === "function") onExit();
  }

  function onRestartClick() {
    restartBtn?.blur?.();
    audio?.unlock?.();
    restartFresh();
  }

  backBtn?.addEventListener("click", onBackClick);
  restartBtn?.addEventListener("click", onRestartClick);
  window.addEventListener("resize", resize);
  window.addEventListener("keydown", onKeyDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerdown", onPointerDown);

  rafId = requestAnimationFrame(frame);

  return function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    persistProgress();
    feel.reset();
    bgGrad = null;
    bgGradH = 0;
    bgGradComfort = -1;
    canvasRect = null;
    backBtn?.removeEventListener("click", onBackClick);
    restartBtn?.removeEventListener("click", onRestartClick);
    window.removeEventListener("resize", resize);
    window.removeEventListener("keydown", onKeyDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerdown", onPointerDown);
    container.innerHTML = "";
  };
}
