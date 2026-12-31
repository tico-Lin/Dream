/**
 * Dream 2.0 — SKY GLIDE Cartridge (One-Tap Neon Gravity Glider)
 * Zero external dependencies, portrait-optimized 360x640 logical arena (y >= 166 safe zone),
 * objective 3-tier difficulty (輕鬆 / 標準 / 挑戰) with per-tier DRM2- records,
 * single-tap mobile + Space/ArrowUp/W desktop parity, forgiving inset hitbox,
 * dual-coded neon gates with diagonal hazard stripes & center-thread diamond sweet spot,
 * comfortMode low-glare palette, pentatonic musical pass feedback,
 * and strict Test 58 real-time auto-pause compliance.
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  PLAY_TOP,
  GROUND_Y,
  PLAYER_X,
  PLAYER_VISUAL_R,
  PIPE_W,
  MAX_PIPES,
  SKY_GLIDE_MODES,
  SKY_GLIDE_MODE_ORDER,
  STATUS_READY,
  STATUS_PLAYING,
  STATUS_PAUSED,
  STATUS_OVER,
  EVT_FLAP,
  EVT_PASS,
  EVT_PERFECT,
  EVT_CRASH,
  SkyGlideEngine,
} from "./engine.js";

const PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
const CHORD_PERFECT = [64, 67, 71, 76];
const CHORD_OVER = [55, 58, 62];
const TRAIL_LEN = 12;
const BG_STARS = 22;

const VIVID_PALETTE = {
  bgTop: "#080d1c",
  bgBottom: "#121b36",
  topLine: "rgba(56, 189, 248, 0.30)",
  starDot: "rgba(186, 230, 253, 0.45)",
  groundTop: "#172554",
  groundBottom: "#0b1120",
  groundLine: "#38bdf8",
  groundChevron: "rgba(56, 189, 248, 0.28)",
  pipeBody: "#1e293b",
  pipeStroke: "#f43f5e",
  pipeCap: "#fb7185",
  pipeStripe: "rgba(251, 113, 133, 0.24)",
  gapDiamond: "rgba(251, 191, 36, 0.72)",
  gapDiamondFill: "rgba(251, 191, 36, 0.16)",
  craftBody: "#38bdf8",
  craftWing: "#00f5d4",
  craftCore: "#f8fafc",
  trailColor: "rgba(56, 189, 248, 0.55)",
  perfectColor: "#fbbf24",
  readyHint: "rgba(226, 232, 240, 0.85)",
};

const COMFORT_PALETTE = {
  bgTop: "#131722",
  bgBottom: "#1b2130",
  topLine: "rgba(148, 163, 184, 0.28)",
  starDot: "rgba(203, 213, 225, 0.25)",
  groundTop: "#1e293b",
  groundBottom: "#141926",
  groundLine: "#7dd3fc",
  groundChevron: "rgba(148, 163, 184, 0.22)",
  pipeBody: "#242c3d",
  pipeStroke: "#d9777f",
  pipeCap: "#e2959c",
  pipeStripe: "rgba(226, 149, 156, 0.18)",
  gapDiamond: "rgba(234, 179, 8, 0.65)",
  gapDiamondFill: "rgba(234, 179, 8, 0.12)",
  craftBody: "#7dd3fc",
  craftWing: "#5eead4",
  craftCore: "#f1f5f9",
  trailColor: "rgba(125, 211, 252, 0.35)",
  perfectColor: "#eab308",
  readyHint: "rgba(203, 213, 225, 0.78)",
};

function drawDiamond(ctx, cx, cy, r) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r, cy);
  ctx.closePath();
}

export function mountSkyGlide(container, { audio, getSettings, onExit, onScoreSaved, dailySeed = null }) {
  container.innerHTML = "";
  container.className = "game-stage sky-glide-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
  canvas.setAttribute("aria-label", "霓虹滑翔遊戲畫布");
  canvas.style.touchAction = "none";
  container.appendChild(canvas);
  const ctx = canvas.getContext("2d");

  let selectedMode = "standard";
  const hasDailySeed = Number.isFinite(dailySeed) && dailySeed !== null;
  function resolveRunSeed() {
    return hasDailySeed
      ? (dailySeed >>> 0)
      : ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0);
  }

  function readTierBest(mode) {
    const rec = loadState().records["sky-glide"];
    if (!rec) return 0;
    const tierRec = rec.tracks?.[mode];
    if (tierRec && Number.isFinite(tierRec.bestScore)) return tierRec.bestScore;
    return mode === "standard" ? rec.bestScore || 0 : 0;
  }

  const initialBest = readTierBest(selectedMode);

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <button class="pill-btn" data-ui-control="1" id="sgBackBtn" aria-label="返回大廳">← 大廳</button>
    <div class="bd-score-box" aria-live="polite">
      <div class="bd-score-val" id="sgScore">0</div>
      <div class="bd-stems">
        <span class="on" id="sgGates">閘門 0</span>
        <span class="on" id="sgStreak">精準 ×0</span>
        <span class="on" id="sgBest">最佳 ${initialBest.toLocaleString()}</span>
      </div>
    </div>
    <button class="pill-btn" data-ui-control="1" id="sgRestartBtn" aria-label="重新開始">↻</button>
  `;
  container.appendChild(hud);

  const modeBar = document.createElement("div");
  modeBar.className = "pb-mode-bar";
  modeBar.setAttribute("role", "group");
  modeBar.setAttribute("aria-label", "難度選擇");
  modeBar.dataset.uiControl = "1";
  modeBar.innerHTML = SKY_GLIDE_MODE_ORDER
    .map((id) => {
      const m = SKY_GLIDE_MODES[id];
      const active = id === selectedMode;
      return `<button type="button" class="pb-mode-btn${active ? " active" : ""}" data-ui-control="1" data-mode="${id}" aria-pressed="${active ? "true" : "false"}">${m.label}</button>`;
    })
    .join("");
  container.appendChild(modeBar);
  const modeBtns = Array.from(modeBar.querySelectorAll(".pb-mode-btn"));

  const pauseOverlay = document.createElement("div");
  pauseOverlay.className = "bd-overlay hidden";
  pauseOverlay.setAttribute("role", "dialog");
  pauseOverlay.setAttribute("aria-modal", "true");
  pauseOverlay.setAttribute("aria-label", "遊戲暫停");
  pauseOverlay.setAttribute("data-ui-control", "1");
  pauseOverlay.innerHTML = `
    <div class="bd-result-card">
      <h2>${hasDailySeed ? "已暫停・每日同盤" : "已暫停"}</h2>
      <p style="color:var(--muted,#94a3b8);margin:0 0 14px;font-size:14px;">隨時準備好再繼續滑翔</p>
      <div class="bd-result-actions">
        <button class="primary-btn" data-ui-control="1" id="sgResumeBtn">繼續遊戲</button>
        <button class="ghost-btn" data-ui-control="1" id="sgPauseRestartBtn">重新開始</button>
      </div>
    </div>
  `;
  container.appendChild(pauseOverlay);

  const overlay = document.createElement("div");
  overlay.className = "bd-overlay hidden";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "滑翔結算");
  overlay.setAttribute("data-ui-control", "1");
  overlay.innerHTML = `
    <div class="bd-result-card">
      <div class="bd-result-rank" id="sgResultRank">B</div>
      <h2 id="sgResultTitle">滑翔結算</h2>
      <p id="sgResultSub" style="color:var(--muted,#94a3b8);margin:0 0 12px;font-size:14px;">點擊再來一局</p>
      <div class="bd-result-stats">
        <div><span>本局分數</span><strong id="sgFinalScore">0</strong></div>
        <div><span>歷史最佳</span><strong id="sgFinalBest">${initialBest.toLocaleString()}</strong></div>
        <div><span>通過閘門</span><strong id="sgFinalGates">0</strong></div>
      </div>
      <div class="bd-result-actions">
        <button class="primary-btn" data-ui-control="1" id="sgPlayAgainBtn">再來一局</button>
        <button class="ghost-btn" data-ui-control="1" id="sgReturnHubBtn">返回大廳</button>
      </div>
    </div>
  `;
  container.appendChild(overlay);

  const backBtn = hud.querySelector("#sgBackBtn");
  const restartBtn = hud.querySelector("#sgRestartBtn");
  const scoreEl = hud.querySelector("#sgScore");
  const gatesEl = hud.querySelector("#sgGates");
  const streakEl = hud.querySelector("#sgStreak");
  const bestEl = hud.querySelector("#sgBest");
  const resumeBtn = pauseOverlay.querySelector("#sgResumeBtn");
  const pauseRestartBtn = pauseOverlay.querySelector("#sgPauseRestartBtn");
  const resultRankEl = overlay.querySelector("#sgResultRank");
  const resultTitleEl = overlay.querySelector("#sgResultTitle");
  const resultSubEl = overlay.querySelector("#sgResultSub");
  const finalScoreEl = overlay.querySelector("#sgFinalScore");
  const finalBestEl = overlay.querySelector("#sgFinalBest");
  const finalGatesEl = overlay.querySelector("#sgFinalGates");
  const playAgainBtn = overlay.querySelector("#sgPlayAgainBtn");
  const returnHubBtn = overlay.querySelector("#sgReturnHubBtn");

  const engine = new SkyGlideEngine({ seed: resolveRunSeed(), mode: selectedMode });
  const feel = new FeelKit();

  // Preallocated zero-GC visual buffers
  const trailX = new Float32Array(TRAIL_LEN);
  const trailY = new Float32Array(TRAIL_LEN);
  let trailHead = 0;
  let trailFilled = 0;
  let trailTimer = 0;

  const starX = new Float32Array(BG_STARS);
  const starY = new Float32Array(BG_STARS);
  const starR = new Float32Array(BG_STARS);
  const starSpd = new Float32Array(BG_STARS);
  for (let i = 0; i < BG_STARS; i++) {
    starX[i] = ((i * 73 + 19) % WORLD_W);
    starY[i] = PLAY_TOP + 12 + ((i * 59 + 11) % (GROUND_Y - PLAY_TOP - 28));
    starR[i] = 1 + (i % 3) * 0.55;
    starSpd[i] = 14 + (i % 4) * 9;
  }

  let bestScore = initialBest;
  let savedRun = false;
  let destroyed = false;
  let rafId = 0;
  let lastFrameMs = 0;
  let resumeGuardUntilMs = 0;
  let activePointerId = null;

  // Floating "+2 PERFECT" cue (zero-GC scalar state)
  let popText = "";
  let popX = PLAYER_X;
  let popY = 300;
  let popTimer = 0;

  // Layout transform
  let viewW = WORLD_W;
  let viewH = WORLD_H;
  let dpr = 1;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;

  // Cached HUD strings
  let lastHudScore = -1;
  let lastHudGates = -1;
  let lastHudStreak = -1;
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
  }

  function syncModeButtons() {
    for (let i = 0; i < modeBtns.length; i++) {
      const btn = modeBtns[i];
      const active = btn.dataset.mode === selectedMode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    }
  }

  function syncHud(force = false) {
    if (force || engine.score !== lastHudScore) {
      lastHudScore = engine.score;
      scoreEl.textContent = engine.score.toLocaleString();
    }
    if (force || engine.gatesPassed !== lastHudGates) {
      lastHudGates = engine.gatesPassed;
      gatesEl.textContent = `閘門 ${engine.gatesPassed}`;
    }
    if (force || engine.perfectStreak !== lastHudStreak) {
      lastHudStreak = engine.perfectStreak;
      streakEl.textContent = `精準 ×${engine.perfectStreak}`;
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
    const res = recordGameResult("sky-glide", {
      score: engine.score,
      combo: engine.maxPerfectStreak,
      rank: engine.getRank(),
      trackId: engine.mode,
    });
    const tierBest = res?.record?.tracks?.[engine.mode]?.bestScore;
    if (Number.isFinite(tierBest) && tierBest > bestScore) {
      bestScore = tierBest;
    } else if (engine.mode === "standard" && res?.record?.bestScore > bestScore) {
      bestScore = res.record.bestScore;
    }
    onScoreSaved?.(res);
  }

  function showGameOver() {
    const prevBest = bestScore;
    persistScore();
    const isNewBest = engine.score > prevBest && engine.score > 0;
    const modeLabel = SKY_GLIDE_MODES[engine.mode]?.label || "標準";
    resultRankEl.textContent = engine.getRank();
    const dailyTag = hasDailySeed ? "・每日同盤" : "";
    resultTitleEl.textContent = (isNewBest ? "刷新最佳紀錄！" : `滑翔結算（${modeLabel}）`) + dailyTag;
    resultSubEl.textContent =
      engine.maxPerfectStreak >= 3
        ? `最高中心精準連貫 ×${engine.maxPerfectStreak}`
        : "抓準節奏穿越光閘中心可獲雙倍加分";
    finalScoreEl.textContent = engine.score.toLocaleString();
    finalBestEl.textContent = Math.max(bestScore, engine.score).toLocaleString();
    finalGatesEl.textContent = `${engine.gatesPassed}`;
    overlay.classList.remove("hidden");
    playAgainBtn?.focus?.({ preventScroll: true });
  }

  function pauseGame() {
    if (engine.status !== STATUS_PLAYING) return;
    if (engine.setPaused(true)) {
      activePointerId = null;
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
    persistScore();
    overlay.classList.add("hidden");
    pauseOverlay.classList.add("hidden");
    savedRun = false;
    activePointerId = null;
    trailHead = 0;
    trailFilled = 0;
    trailTimer = 0;
    popTimer = 0;
    feel.reset();
    engine.reset(resolveRunSeed());
    lastFrameMs = 0;
    syncHud(true);
  }

  function switchMode(nextMode) {
    if (!nextMode || nextMode === selectedMode || !SKY_GLIDE_MODES[nextMode]) return;
    persistScore();
    selectedMode = nextMode;
    overlay.classList.add("hidden");
    pauseOverlay.classList.add("hidden");
    savedRun = false;
    activePointerId = null;
    trailHead = 0;
    trailFilled = 0;
    trailTimer = 0;
    popTimer = 0;
    feel.reset();
    engine.setMode(selectedMode, resolveRunSeed());
    bestScore = readTierBest(selectedMode);
    lastFrameMs = 0;
    syncModeButtons();
    syncHud(true);
    audio?.playUiClick?.(560);
  }

  function triggerFlap() {
    if (performance.now() < resumeGuardUntilMs) return;
    if (engine.status === STATUS_PAUSED || engine.status === STATUS_OVER) return;
    audio?.unlock?.();
    engine.flap();
  }

  function handleEngineEvents() {
    const comfort = Boolean(getSettings?.().comfortMode);
    const pal = comfort ? COMFORT_PALETTE : VIVID_PALETTE;
    for (let i = 0; i < engine.evtCount; i++) {
      const type = engine.evtType[i];
      const ex = engine.evtX[i];
      const ey = engine.evtY[i];
      const val = engine.evtVal[i];

      if (type === EVT_FLAP) {
        audio?.playUiClick?.(500);
        feel.spawnBurst(ex - 10, ey + 4, comfort ? 3 : 5, pal.craftWing, 90, 260, 3.5, comfort);
      } else if (type === EVT_PASS) {
        const midi = PENTATONIC[(val - 1) % PENTATONIC.length];
        audio?.playLead?.(0, midi, 0.14, 0.16);
        feel.spawnRing(ex, ey, 6, comfort ? 24 : 34, pal.craftBody, 0.34, 3.5, comfort);
      } else if (type === EVT_PERFECT) {
        const midi = PENTATONIC[Math.min(PENTATONIC.length - 1, (val - 1) % PENTATONIC.length)];
        audio?.playLead?.(0, midi + 12, 0.18, 0.18);
        audio?.playChord?.(0, CHORD_PERFECT, 0.18, 0.11);
        feel.spawnBurst(ex, ey, comfort ? 6 : 12, pal.perfectColor, 100, 300, 4, comfort);
        feel.spawnRing(ex, ey, 8, comfort ? 34 : 52, pal.perfectColor, 0.38, 4, comfort);
        feel.vibrate?.(12, comfort);
        popText = val >= 2 ? `PERFECT ×${val}` : "PERFECT +2";
        popX = ex + 18;
        popY = Math.max(PLAY_TOP + 26, ey - 22);
        popTimer = 0.72;
      } else if (type === EVT_CRASH) {
        audio?.playHitFeedback?.("MISS");
        audio?.playChord?.(0, CHORD_OVER, 0.28, 0.16, true);
        feel.spawnBurst(ex, ey, comfort ? 10 : 18, pal.pipeCap, 110, 340, 4.5, comfort);
        feel.addShake(0.58, comfort);
        feel.triggerHitStop(0.05, comfort);
        feel.vibrate?.(35, comfort);
        showGameOver();
      }
    }
    engine.clearEvents();
  }

  let cachedBgGrad = null;
  let cachedBgComfort = null;
  let cachedBgH = -1;
  let cachedGroundGrad = null;
  let cachedGroundComfort = null;

  function render() {
    const comfort = Boolean(getSettings?.().comfortMode);
    const pal = comfort ? COMFORT_PALETTE : VIVID_PALETTE;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Letterbox backdrop (cached per viewport height & comfortMode)
    if (!cachedBgGrad || cachedBgComfort !== comfort || cachedBgH !== viewH) {
      const g = ctx.createLinearGradient(0, 0, 0, viewH);
      g.addColorStop(0, pal.bgTop);
      g.addColorStop(1, pal.bgBottom);
      cachedBgGrad = g;
      cachedBgComfort = comfort;
      cachedBgH = viewH;
    }
    ctx.fillStyle = cachedBgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.translate(offsetX + feel.shakeX * scale, offsetY + feel.shakeY * scale);
    ctx.scale(scale, scale);

    // Clip to logical world
    ctx.beginPath();
    ctx.rect(0, 0, WORLD_W, WORLD_H);
    ctx.clip();

    // Parallax starfield
    ctx.fillStyle = pal.starDot;
    for (let i = 0; i < BG_STARS; i++) {
      const sx = ((starX[i] - engine.scrollDist * (starSpd[i] / 120)) % WORLD_W + WORLD_W) % WORLD_W;
      ctx.beginPath();
      ctx.arc(sx, starY[i], starR[i], 0, Math.PI * 2);
      ctx.fill();
    }

    // Top HUD safe-zone boundary line
    ctx.strokeStyle = pal.topLine;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(12, PLAY_TOP);
    ctx.lineTo(WORLD_W - 12, PLAY_TOP);
    ctx.stroke();

    // Draw neon gates (dual-coded: beveled caps + diagonal stripes + center sweet-spot diamond)
    const perfectHalfH = engine.getPerfectHalfH();
    for (let i = 0; i < MAX_PIPES; i++) {
      if (!engine.pipeActive[i]) continue;
      const px = engine.pipeX[i];
      const gapY = engine.pipeGapY[i];
      const halfGap = engine.pipeGapH[i] * 0.5;
      const gapTop = gapY - halfGap;
      const gapBottom = gapY + halfGap;
      const capH = 14;

      // Upper pylon
      const upperH = gapTop - PLAY_TOP;
      if (upperH > 0) {
        ctx.fillStyle = pal.pipeBody;
        ctx.fillRect(px, PLAY_TOP, PIPE_W, upperH);
        ctx.strokeStyle = pal.pipeStroke;
        ctx.lineWidth = 2;
        ctx.strokeRect(px + 1, PLAY_TOP + 1, PIPE_W - 2, Math.max(0, upperH - 2));

        // Diagonal hazard stripes
        ctx.save();
        ctx.beginPath();
        ctx.rect(px + 2, PLAY_TOP + 2, PIPE_W - 4, Math.max(0, upperH - capH - 2));
        ctx.clip();
        ctx.strokeStyle = pal.pipeStripe;
        ctx.lineWidth = 4;
        for (let sy = PLAY_TOP - PIPE_W; sy < gapTop; sy += 16) {
          ctx.beginPath();
          ctx.moveTo(px - 4, sy);
          ctx.lineTo(px + PIPE_W + 4, sy + PIPE_W * 0.6);
          ctx.stroke();
        }
        ctx.restore();

        // Beveled end-cap
        ctx.fillStyle = pal.pipeCap;
        ctx.fillRect(px - 3, gapTop - capH, PIPE_W + 6, capH);
      }

      // Lower pylon
      const lowerH = GROUND_Y - gapBottom;
      if (lowerH > 0) {
        ctx.fillStyle = pal.pipeBody;
        ctx.fillRect(px, gapBottom, PIPE_W, lowerH);
        ctx.strokeStyle = pal.pipeStroke;
        ctx.lineWidth = 2;
        ctx.strokeRect(px + 1, gapBottom + 1, PIPE_W - 2, Math.max(0, lowerH - 2));

        // Diagonal hazard stripes
        ctx.save();
        ctx.beginPath();
        ctx.rect(px + 2, gapBottom + capH, PIPE_W - 4, Math.max(0, lowerH - capH - 2));
        ctx.clip();
        ctx.strokeStyle = pal.pipeStripe;
        ctx.lineWidth = 4;
        for (let sy = gapBottom; sy < GROUND_Y + PIPE_W; sy += 16) {
          ctx.beginPath();
          ctx.moveTo(px - 4, sy);
          ctx.lineTo(px + PIPE_W + 4, sy + PIPE_W * 0.6);
          ctx.stroke();
        }
        ctx.restore();

        // Beveled end-cap
        ctx.fillStyle = pal.pipeCap;
        ctx.fillRect(px - 3, gapBottom, PIPE_W + 6, capH);
      }

      // Dual-coded PERFECT center-thread diamond marker (only while unscored)
      if (!engine.pipeScored[i]) {
        const cx = px + PIPE_W * 0.5;
        drawDiamond(ctx, cx, gapY, 7);
        ctx.fillStyle = pal.gapDiamondFill;
        ctx.fill();
        ctx.strokeStyle = pal.gapDiamond;
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Subtle vertical bracket ticks for PERFECT zone
        ctx.strokeStyle = pal.gapDiamondFill;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx, gapY - perfectHalfH);
        ctx.lineTo(cx, gapY - 11);
        ctx.moveTo(cx, gapY + 11);
        ctx.lineTo(cx, gapY + perfectHalfH);
        ctx.stroke();
      }
    }

    // Ground & bottom tap zone (cached per comfortMode)
    if (!cachedGroundGrad || cachedGroundComfort !== comfort) {
      const g = ctx.createLinearGradient(0, GROUND_Y, 0, WORLD_H);
      g.addColorStop(0, pal.groundTop);
      g.addColorStop(1, pal.groundBottom);
      cachedGroundGrad = g;
      cachedGroundComfort = comfort;
    }
    ctx.fillStyle = cachedGroundGrad;
    ctx.fillRect(0, GROUND_Y, WORLD_W, WORLD_H - GROUND_Y);

    ctx.strokeStyle = pal.groundLine;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    ctx.lineTo(WORLD_W, GROUND_Y);
    ctx.stroke();

    // Moving ground chevrons for clear velocity feedback
    const chevronOffset = engine.scrollDist % 36;
    ctx.strokeStyle = pal.groundChevron;
    ctx.lineWidth = 2;
    for (let gx = -chevronOffset; gx < WORLD_W + 36; gx += 36) {
      ctx.beginPath();
      ctx.moveTo(gx + 10, GROUND_Y + 12);
      ctx.lineTo(gx, GROUND_Y + 22);
      ctx.lineTo(gx + 10, GROUND_Y + 32);
      ctx.stroke();
    }

    // Glider trail (zero-GC ring buffer)
    if (trailFilled > 1) {
      for (let i = 0; i < trailFilled; i++) {
        const idx = (trailHead - 1 - i + TRAIL_LEN) % TRAIL_LEN;
        const alpha = (1 - i / TRAIL_LEN) * (comfort ? 0.35 : 0.6);
        const rad = Math.max(1.5, (1 - i / TRAIL_LEN) * 6.5);
        ctx.fillStyle = pal.trailColor;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(trailX[idx], trailY[idx], rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // Neon glider craft
    ctx.save();
    ctx.translate(PLAYER_X, engine.playerY);
    ctx.rotate(engine.playerAngle);

    // Outer wing silhouette (arrow-diamond shape for dual coding)
    ctx.beginPath();
    ctx.moveTo(PLAYER_VISUAL_R + 4, 0);
    ctx.lineTo(-PLAYER_VISUAL_R + 1, -PLAYER_VISUAL_R + 2);
    ctx.lineTo(-PLAYER_VISUAL_R + 6, 0);
    ctx.lineTo(-PLAYER_VISUAL_R + 1, PLAYER_VISUAL_R - 2);
    ctx.closePath();
    ctx.fillStyle = pal.craftBody;
    ctx.fill();
    ctx.strokeStyle = pal.craftWing;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Inner bright core
    ctx.beginPath();
    ctx.arc(2, 0, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = pal.craftCore;
    ctx.fill();
    ctx.restore();

    // FeelKit bursts & shockwave rings
    feel.render(ctx);

    // Floating PERFECT cue
    if (popTimer > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(comfort ? 0.8 : 1, popTimer * 2);
      ctx.fillStyle = pal.perfectColor;
      ctx.font = "700 14px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(popText, popX, popY - (0.72 - popTimer) * 28);
      ctx.restore();
    }

    // Zero-text visual ready pulse (3-second onboarding)
    if (engine.status === STATUS_READY) {
      const pulse = comfort ? 0.72 : (0.55 + 0.45 * Math.sin(engine.elapsed * 5.2));
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.strokeStyle = pal.readyHint;
      ctx.lineWidth = 2.5;
      // Upward chevron above craft
      const cy = engine.playerY - 34;
      ctx.beginPath();
      ctx.moveTo(PLAYER_X - 10, cy + 6);
      ctx.lineTo(PLAYER_X, cy - 4);
      ctx.lineTo(PLAYER_X + 10, cy + 6);
      ctx.stroke();

      ctx.fillStyle = pal.readyHint;
      ctx.font = "700 15px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(hasDailySeed ? "輕點螢幕 ／ 空白鍵起飛・每日同盤" : "輕點螢幕 ／ 空白鍵起飛", WORLD_W * 0.5, GROUND_Y + 52);
      ctx.restore();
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
    const hitStopActive = feel.hitStopSec > 0;
    if (!hitStopActive) {
      engine.step(rawDt);
      handleEngineEvents();
      if (popTimer > 0) popTimer = Math.max(0, popTimer - rawDt);

      // Update glider trail ring buffer
      if (engine.status === STATUS_PLAYING || engine.status === STATUS_READY) {
        const shift = (engine.status === STATUS_PLAYING ? engine.getCurrentSpeed() : 55) * rawDt;
        for (let i = 0; i < trailFilled; i++) {
          trailX[i] -= shift;
        }
        trailTimer += rawDt;
        if (trailTimer >= 0.025) {
          trailTimer = 0;
          trailX[trailHead] = PLAYER_X - 10;
          trailY[trailHead] = engine.playerY;
          trailHead = (trailHead + 1) % TRAIL_LEN;
          if (trailFilled < TRAIL_LEN) trailFilled++;
        }
      }
    }

    syncHud(false);
    render();
  }

  function onPointerDown(e) {
    if (e.target && e.target.closest?.("[data-ui-control='1']")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (activePointerId !== null && activePointerId !== e.pointerId) return;
    activePointerId = e.pointerId;
    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore synthetic pointers
    }
    triggerFlap();
  }

  function onPointerUp(e) {
    if (e.pointerId === activePointerId) {
      activePointerId = null;
    }
  }

  function onPointerCancel() {
    activePointerId = null;
  }

  function onKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    const isInteractiveControl = tag === "BUTTON" || tag === "A" || Boolean(e.target?.closest?.("[data-ui-control='1']"));

    if (e.code === "Escape" || e.code === "KeyP") {
      if (e.repeat) return;
      if (engine.status === STATUS_PLAYING) {
        e.preventDefault();
        pauseGame();
      } else if (engine.status === STATUS_PAUSED) {
        e.preventDefault();
        resumeGame();
      }
      return;
    }

    if (e.code === "KeyR" && (engine.status === STATUS_OVER || engine.status === STATUS_PAUSED)) {
      if (e.repeat) return;
      e.preventDefault();
      startNewRun();
      return;
    }

    if (engine.status === STATUS_OVER && (e.code === "Space" || e.code === "Enter")) {
      if (isInteractiveControl || e.repeat) return;
      e.preventDefault();
      startNewRun();
      return;
    }

    if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
      if (isInteractiveControl || e.repeat) return;
      e.preventDefault();
      triggerFlap();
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

  function onBackClick(e) {
    if (e?.detail > 0) backBtn.blur();
    persistScore();
    onExit?.();
  }

  function onRestartClick(e) {
    if (e?.detail > 0) restartBtn.blur();
    startNewRun();
  }

  function onModeClick(e) {
    const btn = e.target?.closest?.(".pb-mode-btn");
    if (!btn) return;
    e.stopPropagation();
    if (e?.detail > 0) btn.blur();
    switchMode(btn.dataset.mode);
  }

  function onResumeClick(e) {
    if (e?.detail > 0) resumeBtn.blur();
    resumeGame();
  }

  function onPauseRestartClick(e) {
    if (e?.detail > 0) pauseRestartBtn.blur();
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
  modeBar.addEventListener("click", onModeClick);
  resumeBtn.addEventListener("click", onResumeClick);
  pauseRestartBtn.addEventListener("click", onPauseRestartClick);
  playAgainBtn.addEventListener("click", onPlayAgainClick);
  returnHubBtn.addEventListener("click", onReturnHubClick);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("lostpointercapture", onPointerCancel);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("resize", computeLayout);
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("blur", onWindowBlur);

  computeLayout();
  syncModeButtons();
  syncHud(true);
  rafId = requestAnimationFrame(loop);

  return {
    destroy() {
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      persistScore();
      backBtn.removeEventListener("click", onBackClick);
      restartBtn.removeEventListener("click", onRestartClick);
      modeBar.removeEventListener("click", onModeClick);
      resumeBtn.removeEventListener("click", onResumeClick);
      pauseRestartBtn.removeEventListener("click", onPauseRestartClick);
      playAgainBtn.removeEventListener("click", onPlayAgainClick);
      returnHubBtn.removeEventListener("click", onReturnHubClick);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerCancel);
      canvas.removeEventListener("lostpointercapture", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", computeLayout);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", onWindowBlur);
      cachedBgGrad = null;
      cachedBgComfort = null;
      cachedBgH = -1;
      cachedGroundGrad = null;
      cachedGroundComfort = null;
      feel.reset();
      container.innerHTML = "";
    },
  };
}
