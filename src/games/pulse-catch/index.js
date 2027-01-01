/**
 * Dream 2.0 — PULSE CATCH Cartridge (Continuous 1D Star Catcher)
 * Zero external dependencies, portrait-optimized 360x640 logical arena (y >= 166 safe zone),
 * decoupled bottom thumb drag rail (y >= 560) so the thumb never occludes the floating catcher (y = 526),
 * dual-coded shapes (4-point Star / Gold Twin-Ring / Crimson Spike X), comfortMode softened palette,
 * musical pentatonic catch & combo groove, and strict Test 58 real-time auto-pause compliance.
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  PLAY_TOP,
  CATCHER_Y,
  CATCHER_H,
  PERFECT_HALF_W,
  MAX_ITEMS,
  MAX_LIVES,
  STATUS_READY,
  STATUS_PLAYING,
  STATUS_PAUSED,
  STATUS_OVER,
  KIND_STAR,
  KIND_GOLD,
  KIND_HAZARD,
  EVT_CATCH,
  EVT_PERFECT,
  EVT_GOLD,
  EVT_HAZARD,
  EVT_MISS,
  EVT_GAME_OVER,
  EVT_BEAT,
  makeMulberry32,
  PulseCatchEngine,
} from "./engine.js";

const PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
const CHORD_GOLD = [64, 67, 71, 76];
const CHORD_OVER = [55, 58, 62];
const HEARTS_LUT = Object.freeze(["♡♡♡", "♥♡♡", "♥♥♡", "♥♥♥"]);
const DASH_RAIL = Object.freeze([6, 6]);
const DASH_NONE = Object.freeze([]);

const VIVID_PALETTE = {
  bgTop: "#090e1d",
  bgBottom: "#111932",
  topLine: "rgba(56, 189, 248, 0.28)",
  trackBg: "rgba(15, 23, 42, 0.65)",
  trackBorder: "rgba(56, 189, 248, 0.30)",
  catcherFill: "#00f5d4",
  catcherStroke: "#99f6e4",
  catcherCore: "#ffd166",
  starFill: "#38bdf8",
  starStroke: "#bae6fd",
  goldFill: "#fbbf24",
  goldStroke: "#fef08a",
  hazardFill: "#fb7185",
  hazardStroke: "#fda4af",
  hazardMark: "#0b0f19",
  subText: "rgba(203, 213, 225, 0.78)",
  perfectText: "#ffd166",
};

const COMFORT_PALETTE = {
  bgTop: "#131722",
  bgBottom: "#191e2b",
  topLine: "rgba(124, 181, 210, 0.24)",
  trackBg: "rgba(24, 30, 44, 0.68)",
  trackBorder: "rgba(124, 181, 210, 0.24)",
  catcherFill: "#6fb8ac",
  catcherStroke: "#a4d4cc",
  catcherCore: "#d9c27a",
  starFill: "#7cb5d2",
  starStroke: "#b5d6e8",
  goldFill: "#d9c27a",
  goldStroke: "#ece0b4",
  hazardFill: "#cf8da9",
  hazardStroke: "#e4b7c9",
  hazardMark: "#131722",
  subText: "rgba(203, 213, 225, 0.66)",
  perfectText: "#d9c27a",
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

function drawFourPointStar(ctx, cx, cy, outerR, innerR) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4 - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const px = cx + Math.cos(ang) * r;
    const py = cy + Math.sin(ang) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export function mountPulseCatch(container, { audio, dailySeed = null, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.className = "game-stage pulse-catch-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
  canvas.style.touchAction = "none";
  canvas.setAttribute("aria-label", "星雨接接樂遊戲畫布");
  container.appendChild(canvas);
  const ctx = canvas.getContext("2d");

  const initialBest = loadState().records["pulse-catch"]?.bestScore || 0;
  const isDailyRun = Number.isFinite(dailySeed) && dailySeed !== null;

  function createRunRng() {
    return isDailyRun ? makeMulberry32((dailySeed >>> 0) || 1) : Math.random;
  }

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <button type="button" class="pill-btn" data-ui-control="1" id="pcBackBtn" aria-label="返回大廳">← 大廳</button>
    <div class="bd-score-box" aria-live="polite">
      <div class="bd-score-val" id="pcScore">0</div>
      <div class="bd-stems">
        <span class="on" id="pcLives">${HEARTS_LUT[MAX_LIVES]}</span>
        <span class="on" id="pcCombo">×1</span>
        <span class="on" id="pcBest">最佳 ${initialBest.toLocaleString()}</span>
      </div>
    </div>
    <button type="button" class="pill-btn" data-ui-control="1" id="pcRestartBtn" aria-label="重新開始">↻</button>
  `;
  container.appendChild(hud);

  const pauseOverlay = document.createElement("div");
  pauseOverlay.className = "bd-overlay hidden";
  pauseOverlay.setAttribute("role", "dialog");
  pauseOverlay.setAttribute("aria-modal", "true");
  pauseOverlay.setAttribute("aria-labelledby", "pcPauseTitle");
  pauseOverlay.setAttribute("data-ui-control", "1");
  pauseOverlay.innerHTML = `
    <div class="bd-result-card">
      <h2 id="pcPauseTitle">已暫停</h2>
      <p style="color:var(--muted,#94a3b8);margin:0 0 14px;font-size:14px;">隨時準備好再繼續接星</p>
      <div class="bd-result-actions">
        <button type="button" class="primary-btn" data-ui-control="1" id="pcResumeBtn">繼續遊戲</button>
        <button type="button" class="ghost-btn" data-ui-control="1" id="pcPauseRestartBtn">重新開始</button>
      </div>
    </div>
  `;
  container.appendChild(pauseOverlay);

  const overlay = document.createElement("div");
  overlay.className = "bd-overlay hidden";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "pcResultTitle");
  overlay.setAttribute("data-ui-control", "1");
  overlay.innerHTML = `
    <div class="bd-result-card">
      <div class="bd-result-rank" id="pcResultRank">B</div>
      <h2 id="pcResultTitle">星雨結算</h2>
      <p id="pcResultSub" style="color:var(--muted,#94a3b8);margin:0 0 12px;font-size:14px;">點擊再來一局</p>
      <div class="bd-result-stats">
        <div><span>本局分數</span><strong id="pcFinalScore">0</strong></div>
        <div><span>歷史最佳</span><strong id="pcFinalBest">${initialBest.toLocaleString()}</strong></div>
        <div><span>最高連擊</span><strong id="pcFinalCombo">0</strong></div>
      </div>
      <div class="bd-result-actions">
        <button type="button" class="primary-btn" data-ui-control="1" id="pcPlayAgainBtn">再來一局</button>
        <button type="button" class="ghost-btn" data-ui-control="1" id="pcReturnHubBtn">返回大廳</button>
      </div>
    </div>
  `;
  container.appendChild(overlay);

  const backBtn = hud.querySelector("#pcBackBtn");
  const restartBtn = hud.querySelector("#pcRestartBtn");
  const scoreEl = hud.querySelector("#pcScore");
  const livesEl = hud.querySelector("#pcLives");
  const comboEl = hud.querySelector("#pcCombo");
  const bestEl = hud.querySelector("#pcBest");
  const resumeBtn = pauseOverlay.querySelector("#pcResumeBtn");
  const pauseRestartBtn = pauseOverlay.querySelector("#pcPauseRestartBtn");
  const resultRankEl = overlay.querySelector("#pcResultRank");
  const resultSubEl = overlay.querySelector("#pcResultSub");
  const finalScoreEl = overlay.querySelector("#pcFinalScore");
  const finalBestEl = overlay.querySelector("#pcFinalBest");
  const finalComboEl = overlay.querySelector("#pcFinalCombo");
  const playAgainBtn = overlay.querySelector("#pcPlayAgainBtn");
  const returnHubBtn = overlay.querySelector("#pcReturnHubBtn");

  const engine = new PulseCatchEngine({ rng: createRunRng() });
  const feel = new FeelKit(110, 18);

  // Viewport & coordinate mapping (360x640 logical space centered cleanly)
  let viewW = WORLD_W;
  let viewH = WORLD_H;
  let dpr = 1;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;

  // Input state (multi-touch hijack guard + keyboard left/right)
  let activePointerId = -1;
  let pointerStartClientX = 0;
  let catcherStartX = WORLD_W * 0.5;
  let keyLeft = false;
  let keyRight = false;
  let resumeGuardUntilMs = 0;
  let resultRecorded = false;

  // Audio throttle timestamps (ms)
  let lastCatchSfxMs = 0;

  // HUD dirty cache
  let lastHudScore = -1;
  let lastHudLives = -1;
  let lastHudCombo = -1;
  let bestScore = initialBest;
  let lastHudBest = initialBest;

  // Floating feedback scalar
  let perfectToastTimer = 0;
  let perfectToastX = WORLD_W * 0.5;

  let destroyed = false;
  let rafId = 0;
  let lastTs = 0;
  let bgGrad = null;
  let bgGradComfort = null;
  let canvasRect = null;

  function isComfort() {
    return Boolean(getSettings?.().comfortMode);
  }

  function computeLayout() {
    const rect = container.getBoundingClientRect();
    viewW = Math.max(320, Math.round(rect.width || window.innerWidth || WORLD_W));
    viewH = Math.max(540, Math.round(rect.height || window.innerHeight || WORLD_H));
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
    canvasRect = canvas.getBoundingClientRect();
  }

  function syncHud(force = false) {
    if (force || engine.score !== lastHudScore) {
      lastHudScore = engine.score;
      scoreEl.textContent = engine.score.toLocaleString();
    }
    if (force || engine.lives !== lastHudLives) {
      lastHudLives = engine.lives;
      livesEl.textContent = HEARTS_LUT[Math.max(0, Math.min(MAX_LIVES, engine.lives))];
    }
    const mult = engine.getMultiplier();
    if (force || engine.combo !== lastHudCombo) {
      lastHudCombo = engine.combo;
      comboEl.textContent = engine.combo > 0 ? `${engine.combo} 連擊 · ×${mult}` : `×${mult}`;
    }
    if (engine.score > bestScore) {
      bestScore = engine.score;
    }
    if (force || bestScore !== lastHudBest) {
      lastHudBest = bestScore;
      bestEl.textContent = `最佳 ${bestScore.toLocaleString()}`;
    }
  }

  function persistScore() {
    if (resultRecorded || engine.score <= 0) return null;
    resultRecorded = true;
    const saved = recordGameResult("pulse-catch", {
      score: engine.score,
      combo: engine.maxCombo,
      rank: engine.getRank(),
      accuracy: engine.getAccuracy(),
    });
    if (saved?.record?.bestScore > bestScore) {
      bestScore = saved.record.bestScore;
    }
    onScoreSaved?.(saved);
    return saved;
  }

  function showGameOver() {
    const saved = persistScore();
    syncHud(true);
    resultRankEl.textContent = engine.getRank();
    finalScoreEl.textContent = engine.score.toLocaleString();
    finalBestEl.textContent = bestScore.toLocaleString();
    finalComboEl.textContent = String(engine.maxCombo);
    const dailyTag = isDailyRun ? "・每日同盤" : "";
    resultSubEl.textContent =
      engine.perfectCount > 0
        ? `核心完美接取 ${engine.perfectCount} 次 · 準確率 ${engine.getAccuracy()}%${dailyTag}`
        : `成功接取 ${engine.caughtCount} 顆星${dailyTag} · 點擊再挑戰`;

    const now = audio?.currentTime ?? audio?.ctx?.currentTime ?? 0;
    if (!saved?.isNewBest) {
      audio?.playChord?.(now + 0.04, CHORD_OVER, 0.44, isComfort() ? 0.11 : 0.15, true);
    }

    pauseOverlay.classList.add("hidden");
    overlay.classList.remove("hidden");
    playAgainBtn.focus?.({ preventScroll: true });
  }

  function pauseGame() {
    if (engine.setPaused(true)) {
      activePointerId = -1;
      keyLeft = false;
      keyRight = false;
      pauseOverlay.classList.remove("hidden");
      resumeBtn.focus?.({ preventScroll: true });
    }
  }

  function resumeGame() {
    if (engine.setPaused(false)) {
      pauseOverlay.classList.add("hidden");
      resumeGuardUntilMs = performance.now() + 180;
      lastTs = 0;
    }
  }

  function startNewRun() {
    persistScore();
    pauseOverlay.classList.add("hidden");
    overlay.classList.add("hidden");
    activePointerId = -1;
    keyLeft = false;
    keyRight = false;
    resultRecorded = false;
    perfectToastTimer = 0;
    engine.reset({ rng: createRunRng(), startPlaying: false });
    feel.reset();
    lastTs = 0;
    syncHud(true);
  }

  function handleEngineEvents(flags) {
    if (!flags) return;
    const comfort = isComfort();
    const nowSec = audio?.currentTime ?? audio?.ctx?.currentTime ?? 0;
    const nowMs = performance.now();
    const ex = engine.lastEventX;
    const ey = engine.lastEventY;

    if (flags & EVT_CATCH) {
      if (nowMs - lastCatchSfxMs >= 38) {
        lastCatchSfxMs = nowMs;
        const midi = PENTATONIC[engine.combo % PENTATONIC.length];
        audio?.playLead?.(nowSec, midi, 0.15, comfort ? 0.11 : 0.16, false);
        if (flags & EVT_GOLD) {
          audio?.playChord?.(nowSec + 0.02, CHORD_GOLD, 0.34, comfort ? 0.10 : 0.15, true);
        }
      }
      const burstColor = flags & EVT_GOLD ? (comfort ? "#d9c27a" : "#fbbf24") : comfort ? "#7cb5d2" : "#38bdf8";
      feel.spawnBurst(ex, ey, comfort ? 6 : flags & EVT_GOLD ? 18 : 11, burstColor, 55, 200, 3.4, comfort);
      feel.spawnRing(ex, ey, 8, flags & EVT_PERFECT ? 44 : 28, burstColor, 0.24, 2.4, comfort);
      if (flags & EVT_PERFECT) {
        perfectToastTimer = 0.42;
        perfectToastX = ex;
        feel.vibrate(10, comfort);
      } else {
        feel.vibrate(6, comfort);
      }
    }

    if (flags & (EVT_HAZARD | EVT_MISS)) {
      audio?.playHitFeedback?.("MISS");
      feel.addShake(0.44, comfort);
      feel.spawnRing(ex, ey, 10, 48, comfort ? "#cf8da9" : "#fb7185", 0.28, 2.8, comfort);
      feel.vibrate([16, 20, 16], comfort);
    }

    if (flags & EVT_BEAT) {
      // Dynamic musical groove layer as combo climbs
      if (engine.combo >= 8) {
        const beatMod = engine._beatIndex & 3;
        if (beatMod === 0 || beatMod === 2) {
          audio?.playKick?.(nowSec, comfort ? 0.32 : 0.48);
        } else {
          audio?.playHat?.(nowSec, false, comfort ? 0.12 : 0.18);
        }
      }
      if (engine.combo >= 16 && (engine._beatIndex & 1) === 0) {
        const bassMidi = (engine._beatIndex & 4) === 0 ? 45 : 41;
        audio?.playBass?.(nowSec, bassMidi, 0.22, comfort ? 0.12 : 0.18);
      }
    }

    if (flags & EVT_GAME_OVER) {
      showGameOver();
    }
  }

  function clientXToWorldX(clientX) {
    const rect = canvasRect || (canvasRect = canvas.getBoundingClientRect());
    if (rect.width <= 0 || scale <= 0) return WORLD_W * 0.5;
    return (clientX - rect.left - offsetX) / scale;
  }

  function onPointerDown(e) {
    if (destroyed) return;
    if (e.target && e.target.closest?.("[data-ui-control='1']")) return;
    if (engine.status === STATUS_PAUSED || engine.status === STATUS_OVER) return;
    if (performance.now() < resumeGuardUntilMs) return;
    if (activePointerId !== -1) return; // Multi-touch hijack guard
    if (e.button !== undefined && e.button !== 0) return;

    e.preventDefault();
    audio?.unlock?.();
    activePointerId = e.pointerId;
    pointerStartClientX = e.clientX;
    catcherStartX = engine.catcherX;

    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch (_) {
      // Ignore synthetic events
    }

    if (engine.status === STATUS_READY) {
      engine.start();
    }
    canvasRect = canvas.getBoundingClientRect();
    // On direct tap/mouse down, smoothly move to pointer X if outside thumb offset drag
    if (e.pointerType !== "touch") {
      engine.setCatcherX(clientXToWorldX(e.clientX));
    }
  }

  function onPointerMove(e) {
    if (destroyed || engine.status !== STATUS_PLAYING) return;
    if (activePointerId !== -1) {
      if (e.pointerId !== activePointerId) return;
      e.preventDefault();
      if (e.pointerType === "touch") {
        // 1:1 relative horizontal drag from bottom thumb zone -> zero thumb jump or occlusion
        const dxWorld = (e.clientX - pointerStartClientX) / Math.max(0.1, scale);
        engine.setCatcherX(catcherStartX + dxWorld);
      } else {
        engine.setCatcherX(clientXToWorldX(e.clientX));
      }
    } else if (e.pointerType === "mouse") {
      // Smooth desktop mouse hover tracking
      engine.setCatcherX(clientXToWorldX(e.clientX));
    }
  }

  function onPointerUp(e) {
    if (activePointerId === -1) return;
    if (e && e.pointerId !== undefined && e.pointerId !== activePointerId) return;
    activePointerId = -1;
  }

  function onPointerCancel(e) {
    if (activePointerId === -1) return;
    if (e && e.pointerId !== undefined && e.pointerId !== activePointerId) return;
    activePointerId = -1;
  }

  function syncKeyboardDir() {
    const dir = (keyRight ? 1 : 0) - (keyLeft ? 1 : 0);
    engine.setMoveDir(dir);
  }

  function onKeyDown(e) {
    if (destroyed) return;
    const tag = e.target?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    const key = e.key;
    if (key === "Escape" || key === "p" || key === "P") {
      if (e.repeat) return;
      if (engine.status === STATUS_PLAYING) {
        e.preventDefault();
        pauseGame();
      } else if (engine.status === STATUS_PAUSED) {
        e.preventDefault();
        resumeGame();
      } else if (key === "Escape" && engine.status === STATUS_OVER) {
        e.preventDefault();
        onReturnHubClick();
      }
      return;
    }

    if (key === "r" || key === "R") {
      if (e.repeat) return;
      e.preventDefault();
      audio?.unlock?.();
      startNewRun();
      return;
    }

    if (engine.status === STATUS_OVER) {
      if ((key === "Enter" || key === " ") && tag !== "BUTTON") {
        if (e.repeat) return;
        e.preventDefault();
        playAgainBtn.click();
      }
      return;
    }

    if (engine.status === STATUS_PAUSED) {
      if ((key === "Enter" || key === " ") && tag !== "BUTTON") {
        if (e.repeat) return;
        e.preventDefault();
        resumeBtn.click();
      }
      return;
    }

    if ((key === "Enter" || key === " ") && tag === "BUTTON") return;

    if (key === "ArrowLeft" || key === "a" || key === "A") {
      e.preventDefault();
      audio?.unlock?.();
      keyLeft = true;
      syncKeyboardDir();
    } else if (key === "ArrowRight" || key === "d" || key === "D") {
      e.preventDefault();
      audio?.unlock?.();
      keyRight = true;
      syncKeyboardDir();
    } else if ((key === " " || key === "Enter") && engine.status === STATUS_READY) {
      if (e.repeat) return;
      e.preventDefault();
      audio?.unlock?.();
      engine.start();
    }
  }

  function onKeyUp(e) {
    if (destroyed) return;
    const key = e.key;
    if (key === "ArrowLeft" || key === "a" || key === "A") {
      keyLeft = false;
      syncKeyboardDir();
    } else if (key === "ArrowRight" || key === "d" || key === "D") {
      keyRight = false;
      syncKeyboardDir();
    }
  }

  function onVisibilityChange() {
    if (document.hidden && engine.status === STATUS_PLAYING) {
      pauseGame();
    }
  }

  function onWindowBlur() {
    if (engine.status === STATUS_PLAYING) {
      pauseGame();
    }
  }

  function render() {
    const comfort = isComfort();
    const pal = comfort ? COMFORT_PALETTE : VIVID_PALETTE;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Full-viewport background gradient (cached)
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

    // Enter logical 360x640 arena space
    ctx.translate(offsetX + (feel.shakeX || 0), offsetY + (feel.shakeY || 0));
    ctx.scale(scale, scale);

    // 1. Subtle top safe-zone boundary (y = 166)
    ctx.strokeStyle = pal.topLine;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(16, PLAY_TOP);
    ctx.lineTo(WORLD_W - 16, PLAY_TOP);
    ctx.stroke();

    // 2. Decoupled bottom thumb drag rail (y = 564..622, below floating catcher y = 526)
    drawRoundedRect(ctx, 18, 566, WORLD_W - 36, 52, 26);
    ctx.fillStyle = pal.trackBg;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = pal.trackBorder;
    ctx.stroke();

    // Subtle alignment guide connecting thumb rail to catcher
    ctx.save();
    ctx.setLineDash(DASH_RAIL);
    ctx.strokeStyle = pal.topLine;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(engine.catcherX, CATCHER_Y + CATCHER_H * 0.5 + 4);
    ctx.lineTo(engine.catcherX, 588);
    ctx.stroke();
    ctx.setLineDash(DASH_NONE);
    ctx.restore();

    // Thumb indicator pill inside bottom rail
    drawRoundedRect(ctx, engine.catcherX - 18, 584, 36, 16, 8);
    ctx.fillStyle = pal.trackBorder;
    ctx.fill();

    // 3. Falling items (dual-coded shapes + symbols)
    for (let i = 0; i < MAX_ITEMS; i++) {
      if (engine.itemActive[i] === 0) continue;
      const ix = engine.itemX[i];
      const iy = engine.itemY[i];
      const ir = engine.itemR[i];
      const kind = engine.itemKind[i];

      if (kind === KIND_STAR) {
        ctx.beginPath();
        ctx.arc(ix, iy, ir, 0, Math.PI * 2);
        ctx.fillStyle = pal.starFill;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = pal.starStroke;
        ctx.stroke();

        drawFourPointStar(ctx, ix, iy, ir * 0.68, ir * 0.28);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
      } else if (kind === KIND_GOLD) {
        // Outer double ring + golden star core
        ctx.beginPath();
        ctx.arc(ix, iy, ir, 0, Math.PI * 2);
        ctx.fillStyle = pal.goldFill;
        ctx.fill();
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = pal.goldStroke;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(ix, iy, ir + 4, 0, Math.PI * 2);
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = pal.goldStroke;
        ctx.stroke();

        drawFourPointStar(ctx, ix, iy, ir * 0.72, ir * 0.30);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
      } else if (kind === KIND_HAZARD) {
        // Sharp warning triangle + high-contrast dark X mark
        ctx.beginPath();
        ctx.moveTo(ix, iy - ir);
        ctx.lineTo(ix + ir, iy + ir * 0.85);
        ctx.lineTo(ix - ir, iy + ir * 0.85);
        ctx.closePath();
        ctx.fillStyle = pal.hazardFill;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = pal.hazardStroke;
        ctx.stroke();

        ctx.strokeStyle = pal.hazardMark;
        ctx.lineWidth = 2.4;
        ctx.lineCap = "round";
        const arm = ir * 0.34;
        const cy = iy + ir * 0.2;
        ctx.beginPath();
        ctx.moveTo(ix - arm, cy - arm);
        ctx.lineTo(ix + arm, cy + arm);
        ctx.moveTo(ix + arm, cy - arm);
        ctx.lineTo(ix - arm, cy + arm);
        ctx.stroke();
      }
    }

    // 4. Floating catcher paddle (with glowing golden PERFECT core)
    const cw = engine.catcherW;
    const ch = CATCHER_H;
    const cx = engine.catcherX - cw * 0.5;
    const cy = CATCHER_Y - ch * 0.5;
    const blinkAlpha = engine.invulnSec > 0 && !comfort ? 0.7 + 0.3 * Math.sin(engine.invulnSec * 12) : engine.invulnSec > 0 ? 0.65 : 1;

    ctx.save();
    ctx.globalAlpha = blinkAlpha;
    drawRoundedRect(ctx, cx, cy, cw, ch, 7);
    ctx.fillStyle = pal.catcherFill;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = pal.catcherStroke;
    ctx.stroke();

    // Center PERFECT zone core
    drawRoundedRect(ctx, engine.catcherX - PERFECT_HALF_W, cy + 2, PERFECT_HALF_W * 2, ch - 4, 5);
    ctx.fillStyle = pal.catcherCore;
    ctx.fill();
    ctx.restore();

    // 5. Floating PERFECT toast
    if (perfectToastTimer > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, perfectToastTimer / 0.25);
      ctx.font = "800 13px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = pal.perfectText;
      ctx.fillText("PERFECT!", perfectToastX, CATCHER_Y - 26 - (0.42 - perfectToastTimer) * 32);
      ctx.restore();
    }

    // 6. Subtle zero-clutter start cue
    if (engine.status === STATUS_READY) {
      ctx.font = "700 14px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = pal.subText;
      ctx.fillText("◀ 滑動底部軌道接星 · 避開紅刺 ▶", WORLD_W * 0.5, 360);
    }

    // 7. FeelKit particles & rings
    feel.render(ctx);

    ctx.restore();
  }

  function loop(ts) {
    if (destroyed) return;
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;

    const comfort = isComfort();
    const flags = engine.step(dt);
    handleEngineEvents(flags);
    if (perfectToastTimer > 0) {
      perfectToastTimer = Math.max(0, perfectToastTimer - dt);
    }
    feel.step(dt, comfort);
    syncHud(false);
    render();
    rafId = requestAnimationFrame(loop);
  }

  function onBackClick() {
    backBtn.blur();
    persistScore();
    onExit?.();
  }

  function onRestartClick() {
    restartBtn.blur();
    audio?.unlock?.();
    startNewRun();
  }

  function onResumeClick() {
    resumeBtn.blur();
    audio?.unlock?.();
    resumeGame();
  }

  function onPauseRestartClick() {
    pauseRestartBtn.blur();
    audio?.unlock?.();
    startNewRun();
  }

  function onPlayAgainClick() {
    playAgainBtn.blur();
    audio?.unlock?.();
    startNewRun();
  }

  function onReturnHubClick() {
    returnHubBtn.blur();
    persistScore();
    onExit?.();
  }

  backBtn.addEventListener("click", onBackClick);
  restartBtn.addEventListener("click", onRestartClick);
  resumeBtn.addEventListener("click", onResumeClick);
  pauseRestartBtn.addEventListener("click", onPauseRestartClick);
  playAgainBtn.addEventListener("click", onPlayAgainClick);
  returnHubBtn.addEventListener("click", onReturnHubClick);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("lostpointercapture", onPointerCancel);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("resize", computeLayout);
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("blur", onWindowBlur);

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
      resumeBtn.removeEventListener("click", onResumeClick);
      pauseRestartBtn.removeEventListener("click", onPauseRestartClick);
      playAgainBtn.removeEventListener("click", onPlayAgainClick);
      returnHubBtn.removeEventListener("click", onReturnHubClick);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerCancel);
      canvas.removeEventListener("lostpointercapture", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("resize", computeLayout);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", onWindowBlur);
      feel.reset();
      bgGrad = null;
      bgGradComfort = null;
      canvasRect = null;
      container.innerHTML = "";
    },
  };
}
