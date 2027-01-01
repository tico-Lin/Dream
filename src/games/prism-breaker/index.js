/**
 * Dream 2.0 — PRISM BREAKER Cartridge (Classic Real-Time Breakout, v2.74.0)
 * Zero external dependencies, portrait-optimized 360x640 logical arena (y >= 166 safe zone),
 * three-tier difficulty selector (輕鬆 / 標準 / 挑戰) with per-tier DRM2- records,
 * decoupled bottom thumb drag rail (y = 562..624, 62px >= 44px WCAG 2.2 AAA) eliminating thumb occlusion,
 * dual-coded normal & reinforced bricks (grayscale-distinguishable), comfortMode low-glare palette,
 * kinetic FeelKit shake/vibrate + pentatonic/chord/kick/fanfare audio with >= 35ms throttle,
 * desktop keyboard/mouse parity, and strict Test 58 real-time auto-pause.
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  ARENA_X,
  ARENA_W,
  ARENA_TOP,
  ARENA_BOTTOM,
  COLS,
  MAX_BRICKS,
  BRICK_W,
  BRICK_H,
  BRICK_GAP,
  BRICK_TOP,
  PADDLE_H,
  PADDLE_Y,
  RAIL_Y,
  RAIL_H,
  BALL_R,
  PRISM_BREAKER_MODES,
  normalizeDifficulty,
  STATUS_SERVE,
  STATUS_PLAY,
  STATUS_PAUSED,
  STATUS_OVER,
  EVT_LAUNCH,
  EVT_WALL,
  EVT_PADDLE,
  EVT_BRICK_HIT,
  EVT_BRICK_BREAK,
  EVT_STAGE_CLEAR,
  EVT_LIFE_LOST,
  EVT_GAME_OVER,
  PrismBreakerEngine,
} from "./engine.js";

const PENTATONIC = Object.freeze([60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84]);
const CHORD_CLEAR = Object.freeze([60, 64, 67, 72]);
const CHORD_OVER = Object.freeze([55, 58, 62]);
const SERVE_DASH = Object.freeze([5, 5]);
const MODE_ORDER = Object.freeze(["easy", "standard", "challenge"]);
const TIER_SEED_SALT = Object.freeze({ easy: 0x13579bdf, standard: 0, challenge: 0x2468ace1 });
const RESUME_GUARD_MS = 180;
const SFX_THROTTLE_MS = 35;

const VIVID_BRICKS = [
  { fill: "#38bdf8", stroke: "#bae6fd", inner: "#082f49" }, // 0: Cyan
  { fill: "#f472b6", stroke: "#fbcfe8", inner: "#500724" }, // 1: Pink
  { fill: "#fbbf24", stroke: "#fef08a", inner: "#451a03" }, // 2: Gold
  { fill: "#34d399", stroke: "#a7f3d0", inner: "#064e3b" }, // 3: Emerald
];

const COMFORT_BRICKS = [
  { fill: "#62aecb", stroke: "#cbd5e1", inner: "#132634" },
  { fill: "#c97ba3", stroke: "#e2e8f0", inner: "#2b1622" },
  { fill: "#cfb05c", stroke: "#e2e8f0", inner: "#2a2210" },
  { fill: "#63b393", stroke: "#cbd5e1", inner: "#112820" },
];

const VIVID_UI = {
  bgTop: "#070c1a",
  bgBottom: "#10182f",
  arenaBg: "rgba(15, 23, 42, 0.72)",
  arenaBorder: "rgba(56, 189, 248, 0.34)",
  paddleFill: "#38bdf8",
  paddleCore: "#e0f2fe",
  ballFill: "#f8fafc",
  ballGlow: "rgba(56, 189, 248, 0.7)",
  railBg: "rgba(30, 41, 59, 0.75)",
  railBorder: "rgba(56, 189, 248, 0.42)",
  railText: "rgba(203, 213, 225, 0.80)",
  aimLine: "rgba(248, 250, 252, 0.65)",
  armorBorder: "#f8fafc",
  lifeOn: "#38bdf8",
  lifeOff: "rgba(148, 163, 184, 0.25)",
};

const COMFORT_UI = {
  bgTop: "#131722",
  bgBottom: "#1b2231",
  arenaBg: "rgba(26, 33, 48, 0.84)",
  arenaBorder: "rgba(148, 163, 184, 0.30)",
  paddleFill: "#62aecb",
  paddleCore: "#e2e8f0",
  ballFill: "#e2e8f0",
  ballGlow: "rgba(98, 174, 203, 0.35)",
  railBg: "rgba(38, 46, 66, 0.78)",
  railBorder: "rgba(148, 163, 184, 0.38)",
  railText: "rgba(203, 213, 225, 0.70)",
  aimLine: "rgba(226, 232, 240, 0.55)",
  armorBorder: "#cbd5e1",
  lifeOn: "#62aecb",
  lifeOff: "rgba(148, 163, 184, 0.22)",
};

export function mountPrismBreaker(container, { audio, dailySeed = null, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.className = "game-stage prism-breaker-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
  canvas.style.touchAction = "none";
  canvas.setAttribute("aria-label", "光稜打磚塊遊戲畫布");
  container.appendChild(canvas);
  const ctx = canvas.getContext("2d");

  const parsedDailySeed = dailySeed !== null && dailySeed !== undefined ? Number(dailySeed) : NaN;
  const hasDailySeed = Number.isFinite(parsedDailySeed);
  const baseDailySeed = hasDailySeed ? parsedDailySeed >>> 0 : 0;

  function resolveRunSeed(mode) {
    if (hasDailySeed) {
      return (baseDailySeed ^ (TIER_SEED_SALT[mode] || 0)) >>> 0;
    }
    return (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0;
  }

  function computeRank(score) {
    return score >= 8000 ? "S" : score >= 4500 ? "A" : score >= 2000 ? "B" : "C";
  }

  let selectedMode = "standard";

  function readTierBest(mode) {
    const rec = loadState().records["prism-breaker"];
    if (!rec) return 0;
    const tierRec = rec.tracks?.[mode];
    if (tierRec && typeof tierRec.bestScore === "number") return tierRec.bestScore;
    return mode === "standard" ? rec.bestScore || 0 : 0;
  }

  let bestScore = readTierBest(selectedMode);

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <button type="button" class="pill-btn" data-ui-control="1" id="pbBackBtn" aria-label="返回大廳">← 大廳</button>
    <div class="bd-score-box" aria-live="polite">
      <div class="bd-score-val" id="pbScore">0</div>
      <div class="bd-stems">
        <span class="on" id="pbStage">第 1 關</span>
        <span class="on" id="pbCombo">連擊 ×0</span>
        <span class="on" id="pbBest">最佳 ${bestScore.toLocaleString()}</span>
      </div>
    </div>
    <button type="button" class="pill-btn" data-ui-control="1" id="pbRestartBtn" aria-label="重新開始">↻</button>
  `;
  container.appendChild(hud);

  const modeBar = document.createElement("div");
  modeBar.className = "pb-mode-bar";
  modeBar.setAttribute("role", "group");
  modeBar.setAttribute("aria-label", "難度選擇");
  modeBar.setAttribute("data-ui-control", "1");
  modeBar.innerHTML = MODE_ORDER.map((m) => {
    const cfg = PRISM_BREAKER_MODES[m];
    const active = m === selectedMode;
    return `<button class="pb-mode-btn${active ? " is-active" : ""}" type="button" data-ui-control="1" data-pb-mode="${m}" aria-pressed="${active ? "true" : "false"}">${cfg.label}</button>`;
  }).join("");
  container.appendChild(modeBar);

  const pauseOverlay = document.createElement("div");
  pauseOverlay.className = "bd-overlay hidden";
  pauseOverlay.setAttribute("role", "dialog");
  pauseOverlay.setAttribute("aria-modal", "true");
  pauseOverlay.setAttribute("aria-labelledby", "pbPauseTitle");
  pauseOverlay.setAttribute("data-ui-control", "1");
  pauseOverlay.innerHTML = `
    <div class="bd-result-card">
      <h2 id="pbPauseTitle">已暫停</h2>
      <p style="color:var(--muted,#94a3b8);margin:0 0 14px;font-size:14px;">隨時準備好再繼續擊磚</p>
      <div class="bd-result-actions">
        <button type="button" class="primary-btn" data-ui-control="1" id="pbResumeBtn">繼續遊戲</button>
        <button type="button" class="ghost-btn" data-ui-control="1" id="pbPauseRestartBtn">重新開始</button>
      </div>
    </div>
  `;
  container.appendChild(pauseOverlay);

  const overlay = document.createElement("div");
  overlay.className = "bd-overlay hidden";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "pbResultTitle");
  overlay.setAttribute("data-ui-control", "1");
  overlay.innerHTML = `
    <div class="bd-result-card">
      <div class="bd-result-rank" id="pbResultRank">B</div>
      <h2 id="pbResultTitle">擊磚結算</h2>
      <p id="pbResultSub" style="color:var(--muted,#94a3b8);margin:0 0 12px;font-size:14px;">點擊再來一局</p>
      <div class="bd-result-stats">
        <div><span>本局分數</span><strong id="pbFinalScore">0</strong></div>
        <div><span>本檔最佳</span><strong id="pbFinalBest">${bestScore.toLocaleString()}</strong></div>
        <div><span>最高連擊</span><strong id="pbFinalCombo">×0</strong></div>
      </div>
      <div class="bd-result-actions">
        <button type="button" class="primary-btn" data-ui-control="1" id="pbPlayAgainBtn">再來一局</button>
        <button type="button" class="ghost-btn" data-ui-control="1" id="pbReturnHubBtn">返回大廳</button>
      </div>
    </div>
  `;
  container.appendChild(overlay);

  const backBtn = hud.querySelector("#pbBackBtn");
  const restartBtn = hud.querySelector("#pbRestartBtn");
  const scoreEl = hud.querySelector("#pbScore");
  const stageEl = hud.querySelector("#pbStage");
  const comboEl = hud.querySelector("#pbCombo");
  const bestEl = hud.querySelector("#pbBest");
  const modeBtns = Array.from(modeBar.querySelectorAll("[data-pb-mode]"));
  const resumeBtn = pauseOverlay.querySelector("#pbResumeBtn");
  const pauseRestartBtn = pauseOverlay.querySelector("#pbPauseRestartBtn");
  const resultRankEl = overlay.querySelector("#pbResultRank");
  const resultTitleEl = overlay.querySelector("#pbResultTitle");
  const resultSubEl = overlay.querySelector("#pbResultSub");
  const finalScoreEl = overlay.querySelector("#pbFinalScore");
  const finalBestEl = overlay.querySelector("#pbFinalBest");
  const finalComboEl = overlay.querySelector("#pbFinalCombo");
  const playAgainBtn = overlay.querySelector("#pbPlayAgainBtn");
  const returnHubBtn = overlay.querySelector("#pbReturnHubBtn");

  const engine = new PrismBreakerEngine({ seed: resolveRunSeed(selectedMode), difficulty: selectedMode });
  const feel = new FeelKit();

  let savedRun = false;
  let destroyed = false;
  let rafId = 0;
  let lastFrameMs = 0;

  let activePointerId = -1;
  let keyLeft = false;
  let keyRight = false;
  let resumeGuardUntilMs = 0;
  let lastSfxMs = 0;

  let toastText = "";
  let toastTimer = 0;

  // Layout scalars
  let viewW = WORLD_W;
  let viewH = WORLD_H;
  let dpr = 1;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let canvasRect = null;
  let bgGrad = null;
  let lastComfort = null;

  // Dirty-checked HUD scalars
  let lastHudScore = -1;
  let lastHudStage = -1;
  let lastHudCombo = -1;
  let lastHudBest = -1;

  function isComfort() {
    return Boolean(getSettings?.()?.comfortMode);
  }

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
    bgGrad = null;
  }

  function clientToWorldX(clientX) {
    const rect = canvasRect || (canvasRect = canvas.getBoundingClientRect());
    return (clientX - rect.left - offsetX) / scale;
  }

  function syncModeButtons() {
    for (let i = 0; i < modeBtns.length; i++) {
      const btn = modeBtns[i];
      const active = btn.dataset.pbMode === selectedMode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    }
  }

  function syncHud(force = false) {
    if (force || engine.score !== lastHudScore) {
      lastHudScore = engine.score;
      scoreEl.textContent = engine.score.toLocaleString();
    }
    if (force || engine.stage !== lastHudStage) {
      lastHudStage = engine.stage;
      stageEl.textContent = `第 ${engine.stage} 關`;
    }
    if (force || engine.combo !== lastHudCombo) {
      lastHudCombo = engine.combo;
      comboEl.textContent = `連擊 ×${engine.combo}`;
    }
    const displayBest = Math.max(bestScore, engine.score);
    if (force || displayBest !== lastHudBest) {
      lastHudBest = displayBest;
      bestEl.textContent = `最佳 ${displayBest.toLocaleString()}`;
    }
  }

  function persistScore() {
    if (savedRun || engine.score <= 0) return false;
    savedRun = true;
    const prevBest = bestScore;
    const saved = recordGameResult("prism-breaker", {
      score: engine.score,
      combo: engine.maxCombo,
      rank: computeRank(engine.score),
      trackId: engine.difficulty,
      extra: { stage: engine.stage, difficulty: engine.difficulty },
    });
    const tierBest = saved?.record?.tracks?.[engine.difficulty]?.bestScore || engine.score;
    bestScore = Math.max(prevBest, tierBest);
    onScoreSaved?.(saved);
    return Boolean(saved?.isNewBest || saved?.isTrackBest);
  }

  function setPaused(paused) {
    if (paused) {
      if (engine.status !== STATUS_PLAY && engine.status !== STATUS_SERVE) return;
      engine.setPaused(true);
      keyLeft = false;
      keyRight = false;
      activePointerId = -1;
      engine.clearPointerTarget();
      pauseOverlay.classList.remove("hidden");
      resumeBtn?.focus?.({ preventScroll: true });
      return;
    }
    if (engine.status !== STATUS_PAUSED) return;
    engine.setPaused(false);
    resumeGuardUntilMs = performance.now() + RESUME_GUARD_MS;
    lastFrameMs = 0;
    pauseOverlay.classList.add("hidden");
  }

  function showGameOver(isNewBest) {
    const s = engine.score;
    const rank = computeRank(s);
    const modeLabel = PRISM_BREAKER_MODES[engine.difficulty].label;
    const dailyTag = hasDailySeed ? "・每日同盤" : "";
    resultRankEl.textContent = rank;
    resultTitleEl.textContent = `${modeLabel} · 抵達第 ${engine.stage} 關`;
    resultSubEl.textContent = isNewBest ? `NEW BEST! 刷新本檔紀錄${dailyTag}` : `點擊再來一局刷新紀錄${dailyTag}`;
    finalScoreEl.textContent = s.toLocaleString();
    finalBestEl.textContent = Math.max(bestScore, s).toLocaleString();
    finalComboEl.textContent = `×${engine.maxCombo}`;
    overlay.classList.remove("hidden");
    playAgainBtn?.focus?.({ preventScroll: true });
  }

  function startNewRun(nextMode = selectedMode) {
    persistScore();
    selectedMode = normalizeDifficulty(nextMode);
    bestScore = readTierBest(selectedMode);
    savedRun = false;
    keyLeft = false;
    keyRight = false;
    activePointerId = -1;
    toastText = "";
    toastTimer = 0;
    pauseOverlay.classList.add("hidden");
    overlay.classList.add("hidden");
    engine.setDifficulty(selectedMode, resolveRunSeed(selectedMode));
    feel.reset();
    lastFrameMs = 0;
    syncModeButtons();
    syncHud(true);
  }

  function consumeEvents(nowMs) {
    const comfort = isComfort();
    const palette = comfort ? COMFORT_BRICKS : VIVID_BRICKS;
    const tNow = audio?.currentTime ?? audio?.ctx?.currentTime ?? 0;
    const sfxScale = comfort ? 0.78 : 1;

    for (let i = 0; i < engine.evtCount; i++) {
      const t = engine.evtType[i];
      const a = engine.evtA[i];
      const b = engine.evtB[i];

      if (t === EVT_LAUNCH) {
        audio?.playLead?.(tNow, 67, 0.08, 0.09 * sfxScale);
      } else if (t === EVT_WALL) {
        if (nowMs - lastSfxMs >= SFX_THROTTLE_MS) {
          lastSfxMs = nowMs;
          audio?.playUiClick?.(220);
        }
      } else if (t === EVT_PADDLE) {
        if (nowMs - lastSfxMs >= SFX_THROTTLE_MS) {
          lastSfxMs = nowMs;
          audio?.playLead?.(tNow, 63, 0.065, 0.09 * sfxScale);
        }
        feel.vibrate(6, comfort);
        feel.spawnRing(a, b, 8, comfort ? 18 : 30, comfort ? COMFORT_UI.paddleFill : VIVID_UI.paddleFill, 0.26, 3, comfort);
      } else if (t === EVT_BRICK_HIT) {
        feel.addShake(0.12, comfort);
        if (nowMs - lastSfxMs >= SFX_THROTTLE_MS) {
          lastSfxMs = nowMs;
          audio?.playLead?.(tNow, 65, 0.06, 0.08 * sfxScale);
        }
      } else if (t === EVT_BRICK_BREAK) {
        const r = (a / COLS) | 0;
        const c = a - r * COLS;
        const bx = ARENA_X + c * (BRICK_W + BRICK_GAP) + BRICK_W * 0.5;
        const by = BRICK_TOP + r * (BRICK_H + BRICK_GAP) + BRICK_H * 0.5;
        const col = palette[engine.brickColor[a] % palette.length].fill;
        feel.spawnBurst(bx, by, comfort ? 5 : 11, col, 65, comfort ? 110 : 175, 3.5, comfort);
        feel.addShake(b >= 4 ? 0.28 : 0.16, comfort);
        feel.vibrate(b >= 4 ? 10 : 6, comfort);
        if (nowMs - lastSfxMs >= SFX_THROTTLE_MS) {
          lastSfxMs = nowMs;
          const midi = PENTATONIC[Math.min(PENTATONIC.length - 1, Math.max(0, b - 1))];
          audio?.playLead?.(tNow, midi, 0.1, 0.11 * sfxScale);
          if (b >= 4) {
            audio?.playKick?.(tNow, comfort ? 0.35 : 0.52);
          }
        }
      } else if (t === EVT_STAGE_CLEAR) {
        toastText = `第 ${a - 1} 關清空！+${b}`;
        toastTimer = 1.05;
        feel.addShake(0.35, comfort);
        feel.vibrate([12, 30, 18], comfort);
        feel.spawnRing(WORLD_W * 0.5, 290, 20, comfort ? 70 : 140, comfort ? "#62aecb" : "#38bdf8", 0.36, 4, comfort);
        audio?.playChord?.(tNow, CHORD_CLEAR, 0.36, comfort ? 0.11 : 0.15, true);
      } else if (t === EVT_LIFE_LOST) {
        toastText = `剩餘 ${a} 顆光球`;
        toastTimer = 0.8;
        feel.addShake(0.42, comfort);
        feel.vibrate([18, 24, 18], comfort);
        audio?.playBass?.(tNow, 52, 0.18, 0.12 * sfxScale);
        audio?.playKick?.(tNow, comfort ? 0.38 : 0.55);
      } else if (t === EVT_GAME_OVER) {
        const isBest = persistScore();
        if (isBest) {
          audio?.playNewBestFanfare?.();
        } else {
          audio?.playChord?.(tNow, CHORD_OVER, 0.34, comfort ? 0.09 : 0.12, true);
        }
        showGameOver(isBest);
      }
    }
    engine.clearEvents();
  }

  function onPointerDown(e) {
    if (destroyed || engine.status === STATUS_PAUSED || engine.status === STATUS_OVER) return;
    if (performance.now() < resumeGuardUntilMs) return;
    if (e.target?.closest?.("[data-ui-control='1']")) return;
    e.preventDefault();
    audio?.unlock?.();
    activePointerId = e.pointerId;
    canvas.setPointerCapture?.(e.pointerId);
    canvasRect = canvas.getBoundingClientRect();
    engine.setPaddleTargetX(clientToWorldX(e.clientX));
    if (engine.status === STATUS_SERVE) {
      engine.launch();
    }
  }

  function onPointerMove(e) {
    if (destroyed || engine.status === STATUS_PAUSED || engine.status === STATUS_OVER) return;
    if (performance.now() < resumeGuardUntilMs) return;
    if (e.pointerType === "mouse" || e.pointerId === activePointerId) {
      engine.setPaddleTargetX(clientToWorldX(e.clientX));
    }
  }

  function onPointerUp(e) {
    if (e.pointerId !== activePointerId) return;
    activePointerId = -1;
  }

  function onPointerCancel(e) {
    if (activePointerId !== -1 && e.pointerId === activePointerId) {
      activePointerId = -1;
    }
    engine.clearPointerTarget();
  }

  function onKeyDown(e) {
    if (destroyed) return;
    const tag = e.target?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    if (e.code === "Escape" || e.code === "KeyP") {
      if (e.repeat) return;
      if (engine.status === STATUS_OVER) {
        if (e.code === "Escape") {
          e.preventDefault();
          onReturnHubClick();
        }
        return;
      }
      e.preventDefault();
      setPaused(engine.status !== STATUS_PAUSED);
      return;
    }

    if (e.code === "KeyR") {
      if (e.repeat) return;
      e.preventDefault();
      startNewRun();
      return;
    }

    if (engine.status === STATUS_PAUSED) {
      if ((e.code === "Space" || e.code === "Enter") && !e.repeat) {
        if (e.target?.closest?.("[data-ui-control='1']") || tag === "BUTTON") return;
        e.preventDefault();
        setPaused(false);
      }
      return;
    }

    if (engine.status === STATUS_OVER) {
      if ((e.code === "Space" || e.code === "Enter") && !e.repeat) {
        if (e.target?.closest?.("[data-ui-control='1']") || tag === "BUTTON") return;
        e.preventDefault();
        startNewRun();
      }
      return;
    }

    if (performance.now() < resumeGuardUntilMs) return;

    if (e.code === "ArrowLeft" || e.code === "KeyA") {
      e.preventDefault();
      keyLeft = true;
    } else if (e.code === "ArrowRight" || e.code === "KeyD") {
      e.preventDefault();
      keyRight = true;
    } else if (e.code === "Space" || e.code === "Enter") {
      if (e.target?.closest?.("[data-ui-control='1']") || tag === "BUTTON") return;
      if (e.repeat) return;
      e.preventDefault();
      audio?.unlock?.();
      engine.launch();
    }
  }

  function onKeyUp(e) {
    if (e.code === "ArrowLeft" || e.code === "KeyA") keyLeft = false;
    else if (e.code === "ArrowRight" || e.code === "KeyD") keyRight = false;
  }

  function onVisibilityChange() {
    if (document.hidden) setPaused(true);
  }

  function onWindowBlur() {
    setPaused(true);
  }

  function draw(nowSec) {
    const comfort = isComfort();
    const ui = comfort ? COMFORT_UI : VIVID_UI;
    const palette = comfort ? COMFORT_BRICKS : VIVID_BRICKS;

    if (!bgGrad || lastComfort !== comfort) {
      lastComfort = comfort;
      bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
      bgGrad.addColorStop(0, ui.bgTop);
      bgGrad.addColorStop(1, ui.bgBottom);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.save();
    ctx.translate(offsetX + feel.shakeX * scale, offsetY + feel.shakeY * scale);
    ctx.scale(scale, scale);

    // Arena background & boundary (y = 172..550)
    ctx.fillStyle = ui.arenaBg;
    ctx.strokeStyle = ui.arenaBorder;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(ARENA_X - 2, ARENA_TOP - 2, ARENA_W + 4, ARENA_BOTTOM - ARENA_TOP + 4, 12);
    ctx.fill();
    ctx.stroke();

    // Draw dual-coded bricks
    for (let i = 0; i < MAX_BRICKS; i++) {
      const hp = engine.brickHp[i];
      if (hp === 0) continue;
      const r = (i / COLS) | 0;
      const c = i - r * COLS;
      const bx = ARENA_X + c * (BRICK_W + BRICK_GAP);
      const by = BRICK_TOP + r * (BRICK_H + BRICK_GAP);
      const style = palette[engine.brickColor[i] % palette.length];
      const isArmored = engine.brickMaxHp[i] >= 2;
      const flash = engine.brickFlash[i];

      ctx.fillStyle = flash > 0.25 && !comfort ? "#f8fafc" : style.fill;
      ctx.strokeStyle = isArmored ? ui.armorBorder : style.stroke;
      ctx.lineWidth = isArmored ? 2.2 : 1.2;
      ctx.beginPath();
      ctx.roundRect(bx, by, BRICK_W, BRICK_H, 4);
      ctx.fill();
      ctx.stroke();

      // Dual-coded inner emblem (distinguishable in grayscale)
      const cx = bx + BRICK_W * 0.5;
      const cy = by + BRICK_H * 0.5;
      ctx.strokeStyle = style.inner;
      ctx.fillStyle = style.inner;
      if (isArmored && hp === 2) {
        // Armored intact: center diamond rivet
        ctx.beginPath();
        ctx.moveTo(cx, cy - 4.5);
        ctx.lineTo(cx + 5, cy);
        ctx.lineTo(cx, cy + 4.5);
        ctx.lineTo(cx - 5, cy);
        ctx.closePath();
        ctx.fill();
      } else if (isArmored && hp === 1) {
        // Armored cracked: diagonal crack line
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - 6, cy - 4);
        ctx.lineTo(cx, cy + 1);
        ctx.lineTo(cx + 6, cy - 3);
        ctx.stroke();
      } else {
        // Standard 1-HP brick: crisp horizontal bar
        ctx.fillRect(cx - 6, cy - 1.5, 12, 3);
      }
    }

    // Serve trajectory guide (3-second zero-text onboarding)
    if (engine.status === STATUS_SERVE) {
      const pulse = 0.5 + 0.5 * Math.sin(nowSec * 5);
      ctx.save();
      ctx.strokeStyle = ui.aimLine;
      ctx.lineWidth = 2;
      ctx.setLineDash(SERVE_DASH);
      ctx.globalAlpha = 0.5 + 0.4 * pulse;
      ctx.beginPath();
      ctx.moveTo(engine.ballX, engine.ballY);
      ctx.lineTo(
        engine.ballX + Math.cos(engine.serveAngle) * 76,
        engine.ballY + Math.sin(engine.serveAngle) * 76
      );
      ctx.stroke();
      ctx.restore();
    }

    // Paddle (elevated at y = 532, zero thumb occlusion)
    const pW = engine.paddleW;
    const pLeft = engine.paddleX - pW * 0.5;
    ctx.fillStyle = ui.paddleFill;
    ctx.beginPath();
    ctx.roundRect(pLeft, PADDLE_Y, pW, PADDLE_H, 7);
    ctx.fill();
    // Bright center highlight strip
    const coreW = Math.min(36, pW * 0.45);
    ctx.fillStyle = ui.paddleCore;
    ctx.beginPath();
    ctx.roundRect(engine.paddleX - coreW * 0.5, PADDLE_Y + 3, coreW, 4, 2);
    ctx.fill();

    // Ball
    ctx.save();
    if (!comfort) {
      ctx.shadowColor = ui.ballGlow;
      ctx.shadowBlur = 10;
    }
    ctx.fillStyle = ui.ballFill;
    ctx.beginPath();
    ctx.arc(engine.ballX, engine.ballY, BALL_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Decoupled bottom thumb rail (y = 562..624, 62px WCAG AAA)
    ctx.fillStyle = ui.railBg;
    ctx.strokeStyle = ui.railBorder;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(ARENA_X, RAIL_Y, ARENA_W, RAIL_H, 16);
    ctx.fill();
    ctx.stroke();

    // Lives orbs inside top of rail + thumb track indicator
    for (let i = 0; i < engine.maxLives; i++) {
      ctx.fillStyle = i < engine.lives ? ui.lifeOn : ui.lifeOff;
      ctx.beginPath();
      ctx.arc(ARENA_X + 24 + i * 16, RAIL_Y + 18, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mirror thumb indicator on rail
    const railKnobX = Math.max(ARENA_X + 28, Math.min(ARENA_X + ARENA_W - 28, engine.paddleX));
    ctx.fillStyle = ui.paddleFill;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.roundRect(railKnobX - 24, RAIL_Y + 34, 48, 12, 6);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.fillStyle = ui.railText;
    ctx.font = "600 11px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(
      engine.status === STATUS_SERVE ? "滑動或點擊發球" : "左右滑動控板",
      ARENA_X + ARENA_W - 14,
      RAIL_Y + 18
    );

    // Toast feedback
    if (toastTimer > 0 && toastText) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, toastTimer * 2.5);
      ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
      ctx.strokeStyle = ui.paddleFill;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(WORLD_W * 0.5 - 92, 360, 184, 32, 16);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#f8fafc";
      ctx.font = "700 13px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(toastText, WORLD_W * 0.5, 376);
      ctx.restore();
    }

    feel.render(ctx);
    ctx.restore();
  }

  function loop(nowMs) {
    if (destroyed) return;
    if (!lastFrameMs) lastFrameMs = nowMs;
    const dt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    const keyDir = (keyRight ? 1 : 0) - (keyLeft ? 1 : 0);
    engine.step(dt, keyDir);
    consumeEvents(nowMs);
    feel.step(dt, isComfort());
    if (toastTimer > 0) toastTimer = Math.max(0, toastTimer - dt);

    syncHud(false);
    draw(nowMs * 0.001);
    rafId = requestAnimationFrame(loop);
  }

  function onModeClick(e) {
    const btn = e.target?.closest?.("[data-pb-mode]");
    if (!btn) return;
    const nextMode = normalizeDifficulty(btn.dataset.pbMode);
    if (e.detail > 0) btn.blur();
    audio?.unlock?.();
    audio?.playUiClick?.(720);
    if (nextMode === selectedMode && engine.status === STATUS_SERVE && engine.score === 0) return;
    if (engine.score > 0) persistScore();
    startNewRun(nextMode);
  }

  function onBackClick() {
    backBtn.blur();
    persistScore();
    onExit?.();
  }

  function onRestartClick() {
    restartBtn.blur();
    startNewRun();
  }

  function onResumeClick() {
    resumeBtn.blur();
    setPaused(false);
  }

  function onPauseRestartClick() {
    pauseRestartBtn.blur();
    startNewRun();
  }

  function onPlayAgainClick() {
    playAgainBtn.blur();
    startNewRun();
  }

  function onReturnHubClick() {
    returnHubBtn.blur();
    persistScore();
    onExit?.();
  }

  modeBar.addEventListener("click", onModeClick);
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
  syncModeButtons();
  syncHud(true);
  rafId = requestAnimationFrame(loop);

  return {
    destroy() {
      persistScore();
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      modeBar.removeEventListener("click", onModeClick);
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
      bgGrad = null;
      canvasRect = null;
      lastComfort = null;
      feel.reset();
      container.innerHTML = "";
    },
  };
}
