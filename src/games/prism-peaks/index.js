/**
 * Dream 2.0 — PRISM PEAKS Cartridge (Zero-Pressure Compact Twin-Peak ±1 Solitaire)
 * Zero external dependencies, portrait-optimized 360x640 logical arena (y >= 196 > 166 safe zone),
 * 50x66px WCAG 2.2 AAA card hitboxes (>= 44px), dual-coded ranks + geometric emblems,
 * per-mode deterministic dailySeed support, automatic ±1 playable glow (including A <-> K wrap),
 * pentatonic streak escalation, comfortMode low-glare palette & soft audio, desktop Arrow/Space/S/1-3/R parity,
 * and strict Test 59 zero-pressure turn-based compliance (NEVER pops pause modals on focus loss).
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  CARD_W,
  CARD_H,
  STOCK_RECT,
  BASE_RECT,
  MODE_RELAXED,
  MODE_STANDARD,
  MODE_CHALLENGE,
  MODE_BTNS,
  RESET_BTN,
  STATE_PLAYING,
  STATE_WIN,
  STATE_LOSE,
  EVT_CARD_CLEAR,
  EVT_PEAK_CLEAR,
  EVT_STOCK_DRAW,
  EVT_WIN,
  EVT_LOSE,
  EVT_INVALID,
  EVT_MODE_CHANGE,
  EVT_NEW_GAME,
  MAX_FLY,
  MAX_PARTICLES,
  RANK_LABELS,
  PrismPeaksEngine,
} from "./engine.js";

// C-major pentatonic ascending streak scale (C4 -> A5)
const STREAK_NOTES = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
const CHORD_PEAK = [64, 67, 72, 76];
const CHORD_WIN = [60, 64, 67, 72, 76];
const CHORD_LOSE = [57, 60, 64];
const MODE_TRACK_IDS = Object.freeze(["relaxed", "standard", "challenge"]);

// Reusable options object for zero-GC card rendering
const _cardOpts = {
  playable: false,
  blocked: false,
  selected: false,
  isBase: false,
  pulse: 0,
  comfort: false,
};

const VIVID_THEME = {
  bgTop: "#060b18",
  bgBottom: "#101b36",
  cardBackBg: "#121f3d",
  cardBackBorder: "rgba(99, 102, 241, 0.45)",
  cardBackPattern: "rgba(56, 189, 248, 0.22)",
  cardFaceBg: "#0f1a33",
  cardFaceBlockedBg: "#0b1326",
  cardBorder: "rgba(148, 163, 184, 0.34)",
  cardPlayableBorder: "#22d3ee",
  cardPlayableGlow: "rgba(34, 211, 238, 0.28)",
  baseBg: "#152445",
  baseBorder: "#fde047",
  stockBg: "#132242",
  stockBorder: "rgba(148, 163, 184, 0.45)",
  stockGlow: "#38bdf8",
  tierColors: ["#22d3ee", "#f472b6", "#fbbf24", "#a78bfa"],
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
  cardBackBg: "#1c2538",
  cardBackBorder: "rgba(148, 163, 184, 0.35)",
  cardBackPattern: "rgba(148, 163, 184, 0.16)",
  cardFaceBg: "#1f293e",
  cardFaceBlockedBg: "#161e2e",
  cardBorder: "rgba(148, 163, 184, 0.3)",
  cardPlayableBorder: "#62aec7",
  cardPlayableGlow: "rgba(98, 174, 199, 0.2)",
  baseBg: "#243049",
  baseBorder: "#d6be6b",
  stockBg: "#1e2940",
  stockBorder: "rgba(148, 163, 184, 0.38)",
  stockGlow: "#62aec7",
  tierColors: ["#62aec7", "#c27d9e", "#d6be6b", "#968ec7"],
  btnBg: "rgba(30, 40, 58, 0.9)",
  btnActiveBg: "rgba(98, 174, 199, 0.24)",
  btnBorder: "rgba(148, 163, 184, 0.3)",
  btnActiveBorder: "#62aec7",
  textMain: "#e2e8f0",
  textSub: "rgba(203, 213, 225, 0.74)",
  particles: ["#62aec7", "#c27d9e", "#d6be6b"],
};

function drawRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/**
 * Dual-coded geometric emblem (colorblind-safe companion to rank & color):
 * 0: Diamond, 1: Ring, 2: Triangle, 3: Square
 */
function drawEmblem(ctx, tier, cx, cy, size, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  const s = size;
  if (tier === 0) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - s);
    ctx.lineTo(cx + s, cy);
    ctx.lineTo(cx, cy + s);
    ctx.lineTo(cx - s, cy);
    ctx.closePath();
    ctx.fill();
  } else if (tier === 1) {
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.85, 0, Math.PI * 2);
    ctx.stroke();
  } else if (tier === 2) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - s);
    ctx.lineTo(cx + s, cy + s * 0.85);
    ctx.lineTo(cx - s, cy + s * 0.85);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillRect(cx - s * 0.75, cy - s * 0.75, s * 1.5, s * 1.5);
  }
  ctx.restore();
}

function drawCardFace(ctx, x, y, w, h, rank, tier, theme, opts) {
  const { playable, blocked, selected, isBase, pulse, comfort } = opts;
  const accent = theme.tierColors[tier & 3];

  ctx.save();
  if (playable && !comfort) {
    ctx.fillStyle = theme.cardPlayableGlow;
    drawRoundRect(ctx, x - 3, y - 3, w + 6, h + 6, 11);
    ctx.fill();
  }

  ctx.fillStyle = isBase
    ? theme.baseBg
    : blocked
      ? theme.cardFaceBlockedBg
      : theme.cardFaceBg;
  drawRoundRect(ctx, x, y, w, h, 8);
  ctx.fill();

  ctx.lineWidth = isBase ? 2.4 : playable ? 2.2 : selected ? 1.8 : 1.2;
  ctx.strokeStyle = isBase
    ? theme.baseBorder
    : playable
      ? theme.cardPlayableBorder
      : selected
        ? theme.textMain
        : theme.cardBorder;
  if (playable && !comfort) {
    ctx.globalAlpha = 0.82 + 0.18 * Math.sin(pulse * 5.2);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Dim blocked cards subtly so exposed & playable cards pop immediately
  const contentAlpha = blocked ? 0.52 : 1;
  ctx.globalAlpha = contentAlpha;

  // Bold high-contrast rank
  const rankText = RANK_LABELS[rank] || "";
  ctx.fillStyle = playable || isBase ? theme.textMain : accent;
  ctx.font = isBase
    ? "800 30px system-ui, -apple-system, sans-serif"
    : "800 22px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(rankText, x + w * 0.5, y + h * (isBase ? 0.44 : 0.42));

  // Geometric emblem below rank (dual-coded)
  drawEmblem(ctx, tier, x + w * 0.5, y + h * (isBase ? 0.76 : 0.75), isBase ? 6 : 4.6, accent);

  // Subtle top-left mini rank for partially overlapped cards
  if (!isBase) {
    ctx.fillStyle = theme.textSub;
    ctx.font = "700 10px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(rankText, x + 5, y + 4);
  }

  ctx.restore();
}

function drawCardBack(ctx, x, y, w, h, theme) {
  ctx.save();
  ctx.fillStyle = theme.cardBackBg;
  drawRoundRect(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = theme.cardBackBorder;
  ctx.stroke();

  // Subtle inner diamond pattern
  ctx.strokeStyle = theme.cardBackPattern;
  ctx.lineWidth = 1.2;
  const cx = x + w * 0.5;
  const cy = y + h * 0.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 11);
  ctx.lineTo(cx + 9, cy);
  ctx.lineTo(cx, cy + 11);
  ctx.lineTo(cx - 9, cy);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

export function mountPrismPeaks(container, { audio, getSettings, onExit, onScoreSaved, dailySeed } = {}) {
  container.innerHTML = "";
  container.className = "bd-stage";

  const hasDailySeed = typeof dailySeed === "number" && Number.isFinite(dailySeed);
  const baseDailySeed = hasDailySeed ? Math.trunc(dailySeed) : null;

  function dailySeedForMode(mode) {
    if (!hasDailySeed) return null;
    let h = (baseDailySeed ^ Math.imul(mode + 1, 0x9e3779b1)) >>> 0;
    h ^= h >>> 16;
    h = Math.imul(h, 0x7feb352d) >>> 0;
    h ^= h >>> 15;
    h = Math.imul(h, 0x846ca68b) >>> 0;
    h ^= h >>> 16;
    return h || 0x9e3779b9;
  }

  const canvas = document.createElement("canvas");
  canvas.className = "bd-canvas";
  canvas.style.touchAction = "none";
  if (typeof canvas.setAttribute === "function") {
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "光稜接龍遊戲畫布");
  }
  container.appendChild(canvas);

  const ctx = canvas.getContext("2d", { alpha: false });
  const feel = new FeelKit();
  const engine = new PrismPeaksEngine(MODE_STANDARD, dailySeedForMode(MODE_STANDARD));

  // Top HUD overlay (strictly above y = 166 safe zone)
  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <div class="bd-hud-left">
      <div class="bd-pill"><span class="bd-label">連擊</span><span class="bd-val" data-k="streak">0</span></div>
      <div class="bd-pill"><span class="bd-label">剩牌</span><span class="bd-val" data-k="rem">18</span></div>
    </div>
    <div class="bd-hud-right">
      <div class="bd-pill"><span class="bd-label">分數</span><span class="bd-val" data-k="score">0</span></div>
    </div>
  `;
  container.appendChild(hud);

  const hudStreakEl = hud.querySelector('[data-k="streak"]');
  const hudRemEl = hud.querySelector('[data-k="rem"]');
  const hudScoreEl = hud.querySelector('[data-k="score"]');

  const savedRec = loadState()?.records?.["prism-peaks"] || null;
  let bestScore = savedRec?.bestScore || 0;
  let lastSavedScore = 0;
  let isNewBest = false;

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

  let lastHudStreak = -1;
  let lastHudRem = -1;
  let lastHudScore = -1;

  let lastFrameMs = 0;
  let rafId = 0;
  let destroyed = false;

  const _pt = { x: 0, y: 0 };

  function audioNow() {
    const t = audio?.now?.();
    return typeof t === "number" && Number.isFinite(t) ? t : 0;
  }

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
    if (engine.streak !== lastHudStreak) {
      lastHudStreak = engine.streak;
      hudStreakEl.textContent = engine.streak > 1 ? `×${engine.streak}` : String(engine.streak);
    }
    if (engine.remainingCards !== lastHudRem) {
      lastHudRem = engine.remainingCards;
      hudRemEl.textContent = String(engine.remainingCards);
    }
    if (engine.score !== lastHudScore) {
      lastHudScore = engine.score;
      hudScoreEl.textContent = String(engine.score);
    }
  }

  function persistProgress() {
    if (engine.score <= 0 || engine.score === lastSavedScore) return;
    if (engine.score > bestScore) {
      bestScore = engine.score;
      isNewBest = true;
    }
    lastSavedScore = engine.score;
    const res = recordGameResult("prism-peaks", {
      score: engine.score,
      combo: engine.bestStreak,
      rank: engine.score >= 6000 ? "S" : engine.score >= 3500 ? "A" : engine.score >= 1800 ? "B" : "C",
      clears: engine.clears,
      trackId: MODE_TRACK_IDS[engine.mode] || "standard",
    });
    if (res?.record?.bestScore > bestScore) {
      bestScore = res.record.bestScore;
    }
    if (typeof onScoreSaved === "function") {
      onScoreSaved(res);
    }
  }

  function switchMode(mode) {
    persistProgress();
    lastSavedScore = 0;
    isNewBest = false;
    engine.setMode(mode, true, dailySeedForMode(mode));
    handleEvents();
    syncHud();
  }

  function startNewDeal(keepScore) {
    if (!keepScore) {
      persistProgress();
      lastSavedScore = 0;
      isNewBest = false;
      engine.dealNewBoard(true, false, dailySeedForMode(engine.mode));
    } else {
      engine.dealNewBoard(true, true);
    }
    handleEvents();
    syncHud();
  }

  function handleEvents() {
    const evt = engine.consumeEvents();
    if (!evt) return;
    const comfort = Boolean(getSettings?.().comfortMode);
    const gainScale = comfort ? 0.76 : 1;
    const now = audioNow();

    if (evt & EVT_MODE_CHANGE) {
      audio?.playUiClick?.(748);
    }
    if (evt & EVT_NEW_GAME) {
      audio?.playUiClick?.(626);
    }
    if (evt & EVT_INVALID) {
      audio?.playUiClick?.(374);
    }
    if (evt & EVT_STOCK_DRAW) {
      audio?.playLead?.(now, 55, 0.08, 0.14 * gainScale, false);
    }
    if (evt & EVT_CARD_CLEAR) {
      const idx = Math.min(STREAK_NOTES.length - 1, Math.max(0, engine.streak - 1));
      audio?.playLead?.(now, STREAK_NOTES[idx], 0.11, 0.18 * gainScale, false);
      feel.addShake(Math.min(0.28, 0.1 + engine.streak * 0.02), comfort);
    }
    if (evt & EVT_PEAK_CLEAR) {
      audio?.playChord?.(now, CHORD_PEAK, 0.32, 0.2 * gainScale, false);
      feel.addShake(0.3, comfort);
    }
    if (evt & EVT_WIN) {
      audio?.playChord?.(now, CHORD_WIN, 0.55, 0.25 * gainScale, true);
      feel.addShake(0.42, comfort);
      persistProgress();
    } else if (evt & EVT_LOSE) {
      audio?.playChord?.(now, CHORD_LOSE, 0.42, 0.19 * gainScale, true);
      persistProgress();
    }
  }

  function onPointerDown(e) {
    if (destroyed) return;
    if (e.isPrimary === false) return;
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

    // Bottom reset / new deal button
    if (hitRect(wx, wy, RESET_BTN)) {
      startNewDeal(false);
      return;
    }

    // Win/Lose tap-to-continue
    if (engine.state !== STATE_PLAYING) {
      if (wy >= 180 && wy <= 550) {
        startNewDeal(engine.state === STATE_WIN);
      }
      return;
    }

    // Stock pile draw
    if (hitRect(wx, wy, STOCK_RECT)) {
      engine.drawFromStock();
      handleEvents();
      syncHud();
      return;
    }

    // Tableau card tap
    const cardIdx = engine.hitTestCard(wx, wy);
    if (cardIdx >= 0) {
      engine.selectedIdx = cardIdx;
      engine.playCard(cardIdx);
      handleEvents();
      syncHud();
    }
  }

  function onKeyDown(e) {
    if (destroyed) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    const t = e.target;
    if (
      t &&
      (t.tagName === "INPUT" ||
        t.tagName === "TEXTAREA" ||
        t.tagName === "SELECT" ||
        t.tagName === "BUTTON" ||
        t.isContentEditable ||
        (typeof t.closest === "function" && t.closest("[data-ui-control]")))
    ) {
      if (k !== "Escape") return;
    }
    if (k === "Escape") {
      if (typeof onExit === "function") onExit();
      return;
    }
    if (k === "ArrowLeft" || k === "a" || k === "A") {
      if (engine.state !== STATE_PLAYING) return;
      e.preventDefault();
      engine.cycleSelection(-1);
      return;
    }
    if (k === "ArrowRight" || k === "d" || k === "D") {
      if (engine.state !== STATE_PLAYING) return;
      e.preventDefault();
      engine.cycleSelection(1);
      return;
    }
    if (e.repeat) return;
    if (k === "1") {
      audio?.unlock?.();
      switchMode(MODE_RELAXED);
      return;
    }
    if (k === "2") {
      audio?.unlock?.();
      switchMode(MODE_STANDARD);
      return;
    }
    if (k === "3") {
      audio?.unlock?.();
      switchMode(MODE_CHALLENGE);
      return;
    }
    if (k === "r" || k === "R") {
      audio?.unlock?.();
      startNewDeal(false);
      return;
    }
    if (engine.state !== STATE_PLAYING) {
      if (k === " " || k === "Enter") {
        e.preventDefault();
        audio?.unlock?.();
        startNewDeal(engine.state === STATE_WIN);
      }
      return;
    }
    if (k === "s" || k === "S") {
      e.preventDefault();
      audio?.unlock?.();
      engine.drawFromStock();
      handleEvents();
      syncHud();
      return;
    }
    if (k === " " || k === "Enter") {
      e.preventDefault();
      audio?.unlock?.();
      if (engine.selectedIdx >= 0 && engine.isCardPlayable(engine.selectedIdx)) {
        engine.playCard(engine.selectedIdx);
      } else {
        engine.drawFromStock();
      }
      handleEvents();
      syncHud();
    }
  }

  function render() {
    const comfort = Boolean(getSettings?.().comfortMode);
    const theme = comfort ? COMFORT_THEME : VIVID_THEME;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!bgGrad || bgGradH !== viewH || bgGradComfort !== (comfort ? 1 : 0)) {
      bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
      bgGrad.addColorStop(0, theme.bgTop);
      bgGrad.addColorStop(1, theme.bgBottom);
      bgGradH = viewH;
      bgGradComfort = comfort ? 1 : 0;
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.save();
    ctx.translate(offsetX + feel.shakeX * scale, offsetY + feel.shakeY * scale);
    ctx.scale(scale, scale);

    // Compact status line above tableau (y = 180)
    ctx.fillStyle = theme.textSub;
    ctx.font = "600 11px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const anyPlayable = engine.hasAnyPlayableCard();
    const dailyPrefix = hasDailySeed ? "每日同盤 · " : "";
    const statusText =
      engine.state === STATE_WIN
        ? `全盤清空！剩餘牌庫 +${engine.lastBonus} 分`
        : engine.state === STATE_LOSE
          ? `無牌可接 · 最高連擊 ×${engine.bestStreak}`
          : anyPlayable
            ? `${dailyPrefix}點選亮框 ±1 牌消牌（A ↔ K 循環）`
            : `${dailyPrefix}無可接牌，點左下牌庫抽牌`;
    ctx.fillText(statusText, WORLD_W * 0.5, 180);

    // Tableau Twin-Peak cards (drawn top-to-bottom so lower rows overlap upper rows cleanly)
    _cardOpts.isBase = false;
    _cardOpts.pulse = engine.pulseClock;
    _cardOpts.comfort = comfort;
    for (let i = 0; i < engine.cardCount; i++) {
      if (!engine.cardAlive[i]) continue;
      const x = engine.cardX[i];
      const y = engine.cardY[i];
      if (!engine.cardFaceUp[i]) {
        drawCardBack(ctx, x, y, CARD_W, CARD_H, theme);
      } else {
        const blocked = engine.isCardBlocked(i);
        const playable = !blocked && engine.isCardPlayable(i);
        _cardOpts.playable = playable;
        _cardOpts.blocked = blocked;
        _cardOpts.selected = i === engine.selectedIdx;
        const flipScaleX = 0.2 + 0.8 * engine.cardFlipT[i];
        if (flipScaleX < 0.999) {
          ctx.save();
          ctx.translate(x + CARD_W * 0.5, y + CARD_H * 0.5);
          ctx.scale(flipScaleX, 1);
          drawCardFace(ctx, -CARD_W * 0.5, -CARD_H * 0.5, CARD_W, CARD_H, engine.cardRank[i], engine.cardTier[i], theme, _cardOpts);
          ctx.restore();
        } else {
          drawCardFace(ctx, x, y, CARD_W, CARD_H, engine.cardRank[i], engine.cardTier[i], theme, _cardOpts);
        }
      }
    }

    // Stock Pile (bottom-left, y=458..532, 96x74px)
    const needDraw = engine.state === STATE_PLAYING && !anyPlayable && engine.stockRemaining > 0;
    ctx.save();
    if (needDraw && !comfort) {
      ctx.fillStyle = theme.cardPlayableGlow;
      drawRoundRect(ctx, STOCK_RECT.x - 4, STOCK_RECT.y - 4, STOCK_RECT.w + 8, STOCK_RECT.h + 8, 13);
      ctx.fill();
    }
    // Stacked deck illusion
    if (engine.stockRemaining > 2) {
      ctx.fillStyle = theme.cardBackBg;
      drawRoundRect(ctx, STOCK_RECT.x - 3, STOCK_RECT.y + 3, STOCK_RECT.w, STOCK_RECT.h, 10);
      ctx.fill();
    }
    ctx.fillStyle = engine.stockRemaining > 0 ? theme.stockBg : "rgba(15, 23, 42, 0.45)";
    drawRoundRect(ctx, STOCK_RECT.x, STOCK_RECT.y, STOCK_RECT.w, STOCK_RECT.h, 10);
    ctx.fill();
    ctx.lineWidth = needDraw ? 2.4 : 1.4;
    ctx.strokeStyle = needDraw ? theme.stockGlow : theme.stockBorder;
    ctx.stroke();

    ctx.fillStyle = engine.stockRemaining > 0 ? theme.textMain : theme.textSub;
    ctx.font = "800 18px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      engine.stockRemaining > 0 ? `抽牌 (${engine.stockRemaining})` : "已抽完",
      STOCK_RECT.x + STOCK_RECT.w * 0.5,
      STOCK_RECT.y + STOCK_RECT.h * 0.5
    );
    ctx.restore();

    // Active Base Card (bottom-right, y=452..538, 72x86px)
    const pulseScale = 1 + engine.basePulse * 0.08;
    _cardOpts.playable = false;
    _cardOpts.blocked = false;
    _cardOpts.selected = false;
    _cardOpts.isBase = true;
    _cardOpts.pulse = engine.pulseClock;
    _cardOpts.comfort = comfort;
    ctx.save();
    ctx.translate(BASE_RECT.x + BASE_RECT.w * 0.5, BASE_RECT.y + BASE_RECT.h * 0.5);
    ctx.scale(pulseScale, pulseScale);
    drawCardFace(
      ctx,
      -BASE_RECT.w * 0.5,
      -BASE_RECT.h * 0.5,
      BASE_RECT.w,
      BASE_RECT.h,
      engine.baseRank,
      engine.baseTier,
      theme,
      _cardOpts
    );
    ctx.restore();

    // Subtle ±1 indicator badge next to base card
    ctx.fillStyle = theme.textSub;
    ctx.font = "700 12px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const prevR = engine.baseRank === 1 ? 13 : engine.baseRank - 1;
    const nextR = engine.baseRank === 13 ? 1 : engine.baseRank + 1;
    ctx.fillText(`可接`, BASE_RECT.x + BASE_RECT.w + 10, BASE_RECT.y + 30);
    ctx.fillStyle = theme.cardPlayableBorder;
    ctx.font = "800 14px system-ui, -apple-system, sans-serif";
    ctx.fillText(`${RANK_LABELS[prevR]} / ${RANK_LABELS[nextR]}`, BASE_RECT.x + BASE_RECT.w + 10, BASE_RECT.y + 52);

    // Flying cards (parabolic arc)
    _cardOpts.playable = true;
    _cardOpts.blocked = false;
    _cardOpts.selected = false;
    _cardOpts.isBase = false;
    _cardOpts.pulse = 0;
    _cardOpts.comfort = comfort;
    for (let i = 0; i < MAX_FLY; i++) {
      if (!engine.flyActive[i]) continue;
      const t = engine.flyT[i];
      const ease = 1 - (1 - t) * (1 - t);
      const fx = engine.flyStartX[i] + (engine.flyEndX[i] - engine.flyStartX[i]) * ease;
      const fy = engine.flyStartY[i] + (engine.flyEndY[i] - engine.flyStartY[i]) * ease - Math.sin(t * Math.PI) * 34;
      drawCardFace(ctx, fx - CARD_W * 0.5, fy - CARD_H * 0.5, CARD_W, CARD_H, engine.flyRank[i], engine.flyTier[i], theme, _cardOpts);
    }

    // Particles
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (!engine.pActive[i]) continue;
      const alpha = Math.max(0, engine.pLife[i] / engine.pMaxLife[i]);
      ctx.globalAlpha = comfort ? alpha * 0.5 : alpha;
      ctx.fillStyle = theme.particles[engine.pColorIdx[i]];
      ctx.beginPath();
      ctx.arc(engine.pX[i], engine.pY[i], 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Compact end-of-round banner (win / lose)
    if (engine.state !== STATE_PLAYING) {
      ctx.save();
      ctx.fillStyle = "rgba(6, 11, 24, 0.86)";
      drawRoundRect(ctx, 34, 272, 292, 138, 16);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = engine.state === STATE_WIN ? theme.baseBorder : theme.cardPlayableBorder;
      ctx.stroke();

      ctx.fillStyle = theme.textMain;
      ctx.font = "800 22px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(engine.state === STATE_WIN ? "全峰清空！" : "本局結束", WORLD_W * 0.5, 304);

      if (isNewBest || hasDailySeed) {
        ctx.fillStyle = isNewBest ? theme.baseBorder : theme.cardPlayableBorder;
        ctx.font = "700 11px system-ui, -apple-system, sans-serif";
        const badgeText =
          isNewBest && hasDailySeed
            ? "NEW BEST · 刷新紀錄 · 每日同盤"
            : isNewBest
              ? "NEW BEST · 刷新紀錄"
              : "每日同盤挑戰";
        ctx.fillText(badgeText, WORLD_W * 0.5, 328);
      }

      ctx.fillStyle = theme.textSub;
      ctx.font = "600 13px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        `分數 ${engine.score} · 最高 ${Math.max(bestScore, engine.score)} · 連擊 ×${engine.bestStreak}`,
        WORLD_W * 0.5,
        isNewBest || hasDailySeed ? 352 : 344
      );

      ctx.fillStyle = theme.cardPlayableBorder;
      ctx.font = "700 14px system-ui, -apple-system, sans-serif";
      ctx.fillText(engine.state === STATE_WIN ? "點擊畫面進入下一局 ▸" : "點擊畫面再來一局 ↺", WORLD_W * 0.5, 384);
      ctx.restore();
    }

    // Bottom WCAG 2.2 AAA mode & reset buttons
    for (let i = 0; i < MODE_BTNS.length; i++) {
      const b = MODE_BTNS[i];
      const active = engine.mode === b.mode;
      ctx.fillStyle = active ? theme.btnActiveBg : theme.btnBg;
      drawRoundRect(ctx, b.x, b.y, b.w, b.h, 10);
      ctx.fill();
      ctx.lineWidth = active ? 1.8 : 1.2;
      ctx.strokeStyle = active ? theme.btnActiveBorder : theme.btnBorder;
      ctx.stroke();
      ctx.fillStyle = theme.textMain;
      ctx.font = "700 14px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(b.label, b.x + b.w * 0.5, b.y + b.h * 0.5);
    }

    ctx.fillStyle = theme.btnBg;
    drawRoundRect(ctx, RESET_BTN.x, RESET_BTN.y, RESET_BTN.w, RESET_BTN.h, 10);
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = theme.btnBorder;
    ctx.stroke();
    ctx.fillStyle = theme.textMain;
    ctx.font = "700 14px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(RESET_BTN.label, RESET_BTN.x + RESET_BTN.w * 0.5, RESET_BTN.y + RESET_BTN.h * 0.5);

    ctx.restore();
  }

  function frame(nowMs) {
    if (destroyed) return;
    if (!lastFrameMs) lastFrameMs = nowMs;
    const dt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    const comfort = Boolean(getSettings?.().comfortMode);
    feel.step(dt, comfort);
    engine.step(dt);
    handleEvents();
    syncHud();
    render();

    rafId = window.requestAnimationFrame(frame);
  }

  // Test 59 zero-pressure compliance: NO visibilitychange / blur pause modals
  resize();
  syncHud();
  canvas.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("resize", resize);
  rafId = window.requestAnimationFrame(frame);

  return function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    canvas.removeEventListener("pointerdown", onPointerDown);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("resize", resize);
    persistProgress();
    feel.reset?.();
    bgGrad = null;
    bgGradH = 0;
    bgGradComfort = -1;
    canvasRect = null;
    container.innerHTML = "";
  };
}
