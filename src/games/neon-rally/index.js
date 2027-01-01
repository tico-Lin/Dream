/**
 * Dream 2.0 — NEON RALLY Cartridge (2D Half-Court Neon Air Hockey)
 * Zero external dependencies, portrait-optimized 360x640 logical arena (RINK_TOP = 172 >= 166 safe zone),
 * true 2D half-court striker drag (relative offset + direct touch clearance, zero finger occlusion) + WASD/Arrows,
 * 3 objective difficulty tiers (輕鬆 / 標準 / 挑戰), embedded translucent floor scoreboard,
 * comfortMode low-glare palette + dual visual coding (ring+chevron vs diamond+bars, dashed goal lines),
 * >= 45ms throttled pentatonic rally audio + hit-stop smash impact,
 * and strict Test 58 real-time auto-pause (visibilitychange + window.blur idempotent pause,
 * never auto-resumes on window regain, 180ms resume guard).
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  RINK_LEFT,
  RINK_RIGHT,
  RINK_TOP,
  RINK_BOTTOM,
  RINK_MID_Y,
  RINK_CENTER_X,
  GOAL_LEFT,
  GOAL_RIGHT,
  STRIKER_R,
  PUCK_R,
  WIN_GOALS,
  TRAIL_CAP,
  MODE_STANDARD,
  MODE_META,
  STATUS_PLAY,
  STATUS_PAUSED,
  STATUS_OVER,
  EVT_PLAYER_HIT,
  EVT_SMASH_HIT,
  EVT_AI_HIT,
  EVT_WALL_HIT,
  EVT_PLAYER_GOAL,
  EVT_AI_GOAL,
  EVT_MATCH_WIN,
  EVT_MATCH_LOSE,
  NeonRallyEngine,
} from "./engine.js";

const PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
const CHORD_GOAL = [60, 64, 67, 72];
const CHORD_WIN = [60, 64, 67, 72, 76];
const CHORD_LOSE = [52, 55, 58];
const GOAL_DIGITS = ["0", "1", "2", "3", "4", "5"];

const RESUME_GUARD_MS = 180;
const HIT_AUDIO_MS = 45;
const WALL_AUDIO_MS = 50;
const GOAL_LINE_DASH = Object.freeze([7, 6]);

const VIVID_THEME = {
  bgTop: "#060a17",
  bgBottom: "#0f172a",
  rinkFill: "rgba(15, 23, 42, 0.86)",
  rinkWall: "#38bdf8",
  rinkCenter: "rgba(148, 163, 184, 0.28)",
  goalPlayer: "#22d3ee",
  goalAI: "#fb7185",
  floorTextPlayer: "rgba(34, 211, 238, 0.14)",
  floorTextAI: "rgba(251, 113, 133, 0.14)",
  playerOuter: "#22d3ee",
  playerInner: "#ecfeff",
  aiOuter: "#fb7185",
  aiInner: "#fff1f2",
  puckFill: "#fde047",
  puckCore: "#ffffff",
  trail: "rgba(253, 224, 71, 0.45)",
  pipEmpty: "rgba(148, 163, 184, 0.22)",
  textSub: "rgba(203, 213, 225, 0.86)",
};

const COMFORT_THEME = {
  bgTop: "#131722",
  bgBottom: "#1b2231",
  rinkFill: "rgba(23, 30, 44, 0.88)",
  rinkWall: "#6e9eb8",
  rinkCenter: "rgba(148, 163, 184, 0.22)",
  goalPlayer: "#62aec7",
  goalAI: "#c97482",
  floorTextPlayer: "rgba(98, 174, 199, 0.16)",
  floorTextAI: "rgba(201, 116, 130, 0.16)",
  playerOuter: "#62aec7",
  playerInner: "#e2e8f0",
  aiOuter: "#c97482",
  aiInner: "#f1f5f9",
  puckFill: "#d6be6b",
  puckCore: "#f8fafc",
  trail: "rgba(214, 190, 107, 0.32)",
  pipEmpty: "rgba(148, 163, 184, 0.2)",
  textSub: "rgba(203, 213, 225, 0.72)",
};

export function mountNeonRally(container, { audio, getSettings, onExit, onScoreSaved, dailySeed = null }) {
  container.innerHTML = "";
  container.className = "bd-stage";

  const hasDailySeed = dailySeed != null && Number.isFinite(Number(dailySeed));
  const dailyBaseSeed = hasDailySeed ? (Number(dailySeed) >>> 0) : 0;

  function resolveRunSeed(salt, modeIndex) {
    if (hasDailySeed) {
      return (((dailyBaseSeed ^ 0x517cc1b7 ^ Math.imul(modeIndex + 1, 0x9e3779b1)) >>> 0) || 1);
    }
    return (((Date.now() & 0xfffffff) ^ salt) >>> 0) || 1;
  }

  function readTierBest(modeIndex) {
    const rec = loadState().records?.["neon-rally"];
    const modeId = MODE_META[modeIndex]?.id || "standard";
    const trackBest = Number(rec?.tracks?.[modeId]?.bestScore || 0);
    if (trackBest > 0) return trackBest;
    return modeId === "standard" ? Math.max(0, Number(rec?.bestScore || 0)) : 0;
  }

  const canvas = document.createElement("canvas");
  canvas.className = "bd-canvas";
  canvas.style.touchAction = "none";
  canvas.setAttribute("aria-label", "霓虹氣墊球 NEON RALLY 遊戲舞台");
  container.appendChild(canvas);

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <div class="bd-hud-left">
      <button type="button" class="bd-btn-icon" data-action="exit" data-ui-control="1" aria-label="返回大廳">←</button>
      <div class="bd-stat">
        <span class="bd-label">模式</span>
        <strong class="bd-val" data-field="mode">標準</strong>
      </div>
    </div>
    <div class="bd-hud-center">
      <div class="bd-stat">
        <span class="bd-label">比分</span>
        <strong class="bd-val" data-field="goals">0 : 0</strong>
      </div>
      <div class="bd-stat">
        <span class="bd-label">分數</span>
        <strong class="bd-val" data-field="score">0</strong>
      </div>
    </div>
    <div class="bd-hud-right">
      <div class="bd-stat">
        <span class="bd-label">最高</span>
        <strong class="bd-val" data-field="best">0</strong>
      </div>
      <button type="button" class="bd-btn-icon" data-action="pause" data-ui-control="1" aria-label="暫停遊戲">⏸</button>
    </div>
  `;
  container.appendChild(hud);

  const pauseOverlay = document.createElement("div");
  pauseOverlay.className = "bd-overlay hidden";
  pauseOverlay.setAttribute("role", "dialog");
  pauseOverlay.setAttribute("aria-modal", "true");
  pauseOverlay.setAttribute("aria-label", "遊戲已暫停");
  pauseOverlay.setAttribute("aria-labelledby", "nrPauseTitle");
  pauseOverlay.innerHTML = `
    <div class="bd-card" data-ui-control="1">
      <h2 id="nrPauseTitle">已暫停</h2>
      <p class="bd-sub">選擇節奏難度或點擊繼續對戰${hasDailySeed ? " · 每日同盤" : ""}</p>
      <div class="bd-actions" role="group" aria-label="難度切換" style="margin-bottom:8px;">
        <button type="button" class="bd-btn-ghost" data-mode="0" data-ui-control="1" aria-pressed="false">輕鬆</button>
        <button type="button" class="bd-btn-ghost" data-mode="1" data-ui-control="1" aria-pressed="true">標準</button>
        <button type="button" class="bd-btn-ghost" data-mode="2" data-ui-control="1" aria-pressed="false">挑戰</button>
      </div>
      <div class="bd-actions">
        <button type="button" class="bd-btn-primary" data-action="resume" data-ui-control="1">繼續遊戲</button>
        <button type="button" class="bd-btn-ghost" data-action="restart" data-ui-control="1">重新開始</button>
        <button type="button" class="bd-btn-ghost" data-action="exit" data-ui-control="1">返回大廳</button>
      </div>
    </div>
  `;
  container.appendChild(pauseOverlay);

  const overOverlay = document.createElement("div");
  overOverlay.className = "bd-overlay hidden";
  overOverlay.setAttribute("role", "dialog");
  overOverlay.setAttribute("aria-modal", "true");
  overOverlay.setAttribute("aria-label", "本局結算");
  overOverlay.setAttribute("aria-labelledby", "nrOverTitle");
  overOverlay.innerHTML = `
    <div class="bd-card" data-ui-control="1">
      <h2 id="nrOverTitle" data-field="overTitle">對戰結束</h2>
      <p class="bd-sub" data-field="overStats">比分 0 : 0 · 分數 0</p>
      <div class="bd-actions" role="group" aria-label="難度切換" style="margin-bottom:8px;">
        <button type="button" class="bd-btn-ghost" data-mode="0" data-ui-control="1" aria-pressed="false">輕鬆</button>
        <button type="button" class="bd-btn-ghost" data-mode="1" data-ui-control="1" aria-pressed="true">標準</button>
        <button type="button" class="bd-btn-ghost" data-mode="2" data-ui-control="1" aria-pressed="false">挑戰</button>
      </div>
      <div class="bd-actions">
        <button type="button" class="bd-btn-primary" data-action="restart" data-ui-control="1">再戰一局</button>
        <button type="button" class="bd-btn-ghost" data-action="exit" data-ui-control="1">返回大廳</button>
      </div>
    </div>
  `;
  container.appendChild(overOverlay);

  const modeEl = hud.querySelector('[data-field="mode"]');
  const goalsEl = hud.querySelector('[data-field="goals"]');
  const scoreEl = hud.querySelector('[data-field="score"]');
  const bestEl = hud.querySelector('[data-field="best"]');
  const overTitleEl = overOverlay.querySelector('[data-field="overTitle"]');
  const overStatsEl = overOverlay.querySelector('[data-field="overStats"]');

  const ctx = canvas.getContext("2d");
  const feel = new FeelKit();

  let bestScore = readTierBest(MODE_STANDARD);
  const engine = new NeonRallyEngine(resolveRunSeed(0x51a7c3, MODE_STANDARD), MODE_STANDARD);

  // Pre-allocated hit sparks (zero-GC)
  const MAX_SPARKS = 24;
  const spX = new Float32Array(MAX_SPARKS);
  const spY = new Float32Array(MAX_SPARKS);
  const spVx = new Float32Array(MAX_SPARKS);
  const spVy = new Float32Array(MAX_SPARKS);
  const spLife = new Float32Array(MAX_SPARKS);
  const spColor = new Uint8Array(MAX_SPARKS); // 0=gold, 1=cyan, 2=rose
  let spCursor = 0;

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

  let activePointerId = -1;
  let dragAnchorWorldX = 0;
  let dragAnchorWorldY = 0;
  let dragStartStrikerX = 0;
  let dragStartStrikerY = 0;

  let keyLeft = false;
  let keyRight = false;
  let keyUp = false;
  let keyDown = false;

  let pausedAtMs = 0;
  let resumeGuardUntilMs = 0;
  let lastHitAudioMs = 0;
  let lastSmashAudioMs = 0;
  let lastWallAudioMs = 0;
  let hitStopSec = 0;
  let goalFlashSec = 0;
  let goalFlashColor = 1;
  let resultSaved = false;

  let lastModeText = "";
  let lastGoalsText = "";
  let lastScoreText = "";
  let lastBestText = "";

  let rafId = 0;
  let lastTs = 0;
  let destroyed = false;

  function spawnSparks(x, y, count, colorIdx, speedScale = 1) {
    for (let i = 0; i < count; i++) {
      const idx = spCursor;
      spCursor = (spCursor + 1) % MAX_SPARKS;
      const ang = (Math.PI * 2 * i) / count + (idx & 3) * 0.19;
      const spd = (90 + ((idx * 37) % 120)) * speedScale;
      spX[idx] = x;
      spY[idx] = y;
      spVx[idx] = Math.cos(ang) * spd;
      spVy[idx] = Math.sin(ang) * spd;
      spLife[idx] = 0.28 + ((idx & 3) * 0.04);
      spColor[idx] = colorIdx;
    }
  }

  function syncModeButtons() {
    const allModeBtns = container.querySelectorAll("[data-mode]");
    for (let i = 0; i < allModeBtns.length; i++) {
      const btn = allModeBtns[i];
      const idx = Number(btn.getAttribute("data-mode"));
      const active = idx === engine.modeIndex;
      btn.classList.toggle("bd-btn-primary", active);
      btn.classList.toggle("bd-btn-ghost", !active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    }
  }

  function syncHud() {
    const mTxt = MODE_META[engine.modeIndex].label;
    const gTxt = `${engine.playerGoals} : ${engine.aiGoals}`;
    const sTxt = `${engine.score}`;
    const bTxt = `${Math.max(bestScore, engine.score)}`;

    if (mTxt !== lastModeText) {
      modeEl.textContent = mTxt;
      lastModeText = mTxt;
    }
    if (gTxt !== lastGoalsText) {
      goalsEl.textContent = gTxt;
      lastGoalsText = gTxt;
    }
    if (sTxt !== lastScoreText) {
      scoreEl.textContent = sTxt;
      lastScoreText = sTxt;
    }
    if (bTxt !== lastBestText) {
      bestEl.textContent = bTxt;
      lastBestText = bTxt;
    }
  }

  function persistScore() {
    if (resultSaved || engine.score <= 0) return;
    resultSaved = true;
    const prevBest = bestScore;
    if (engine.score > bestScore) bestScore = engine.score;
    const modeId = MODE_META[engine.modeIndex].id;
    const updated = recordGameResult("neon-rally", {
      score: engine.score,
      combo: engine.bestRally,
      rank: engine.getRank(),
      accuracy: engine.getAccuracy(),
      trackId: modeId,
    });
    if (typeof onScoreSaved === "function") {
      onScoreSaved(updated, Boolean(updated?.isNewBest || updated?.isTrackBest || engine.score > prevBest));
    }
  }

  function showOverOverlay() {
    const dailySuffix = hasDailySeed ? " · 每日同盤" : "";
    overTitleEl.textContent = engine.playerWon ? "勝利！霓虹稱霸" : "惜敗！再拚一局";
    overStatsEl.textContent = `比分 ${engine.playerGoals} : ${engine.aiGoals} · 分數 ${engine.score} · 最高連擊 ${engine.bestRally}${dailySuffix}`;
    syncModeButtons();
    overOverlay.classList.remove("hidden");
    overOverlay.querySelector(".bd-btn-primary")?.focus?.({ preventScroll: true });
  }

  function pauseGame() {
    if (destroyed || engine.status !== STATUS_PLAY) return;
    if (!engine.setPaused(true)) return;
    pausedAtMs = performance.now();
    releasePointer();
    keyLeft = false;
    keyRight = false;
    keyUp = false;
    keyDown = false;
    syncModeButtons();
    pauseOverlay.classList.remove("hidden");
    pauseOverlay.querySelector(".bd-btn-primary")?.focus?.({ preventScroll: true });
  }

  function resumeGame() {
    if (destroyed || engine.status !== STATUS_PAUSED) return;
    const now = performance.now();
    if (now - pausedAtMs < RESUME_GUARD_MS) return;
    if (!engine.setPaused(false)) return;
    resumeGuardUntilMs = now + RESUME_GUARD_MS;
    pauseOverlay.classList.add("hidden");
    lastTs = now;
  }

  function restartGame(newModeIndex = engine.modeIndex) {
    const now = performance.now();
    persistScore();
    resultSaved = false;
    keyLeft = false;
    keyRight = false;
    keyUp = false;
    keyDown = false;
    pauseOverlay.classList.add("hidden");
    overOverlay.classList.add("hidden");
    releasePointer();
    feel.reset();
    hitStopSec = 0;
    goalFlashSec = 0;
    resumeGuardUntilMs = now + RESUME_GUARD_MS;
    for (let i = 0; i < MAX_SPARKS; i++) spLife[i] = 0;
    engine.reset(resolveRunSeed(0x73c9e1, newModeIndex), newModeIndex);
    bestScore = readTierBest(engine.modeIndex);
    syncModeButtons();
    syncHud();
    lastTs = now;
  }

  function releasePointer() {
    if (activePointerId !== -1) {
      try {
        if (canvas.hasPointerCapture?.(activePointerId)) {
          canvas.releasePointerCapture(activePointerId);
        }
      } catch {
        // Ignore capture release errors on detached pointers
      }
      activePointerId = -1;
    }
  }

  function clientToWorld(clientX, clientY) {
    const rect = canvasRect || (canvasRect = canvas.getBoundingClientRect());
    tmpPt.x = (clientX - rect.left - offsetX) / scale;
    tmpPt.y = (clientY - rect.top - offsetY) / scale;
    return tmpPt;
  }

  function resize() {
    if (destroyed) return;
    const rect = container.getBoundingClientRect();
    viewW = Math.max(320, rect.width || WORLD_W);
    viewH = Math.max(480, rect.height || WORLD_H);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);

    scale = Math.min(viewW / WORLD_W, viewH / WORLD_H);
    offsetX = (viewW - WORLD_W * scale) * 0.5;
    offsetY = (viewH - WORLD_H * scale) * 0.5;

    bgGrad = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    bgGrad.addColorStop(0, VIVID_THEME.bgTop);
    bgGrad.addColorStop(1, VIVID_THEME.bgBottom);

    bgGradComfort = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    bgGradComfort.addColorStop(0, COMFORT_THEME.bgTop);
    bgGradComfort.addColorStop(1, COMFORT_THEME.bgBottom);
    canvasRect = canvas.getBoundingClientRect();
  }

  function handlePointerDown(e) {
    if (destroyed || engine.status !== STATUS_PLAY) return;
    if (performance.now() < resumeGuardUntilMs) return;
    if (e.target && e.target.closest?.('[data-ui-control="1"]')) return;

    audio?.unlock?.();
    engine.wakeStart();

    if (activePointerId !== -1) return;
    activePointerId = e.pointerId;
    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore synthetic pointer events
    }

    canvasRect = canvas.getBoundingClientRect();
    const pt = clientToWorld(e.clientX, e.clientY);
    const wx = pt.x;
    const wy = pt.y;

    // Relative drag anywhere, with gentle jump if tapping directly inside lower court
    const distToStriker = Math.hypot(wx - engine.pX, wy - engine.pY);
    if (wy >= RINK_MID_Y && distToStriker > STRIKER_R * 2.4) {
      // Offset 24px above finger so thumb never obscures striker
      engine.setPlayerTarget(wx, wy - 24);
    }
    dragAnchorWorldX = wx;
    dragAnchorWorldY = wy;
    dragStartStrikerX = engine.pTargetX;
    dragStartStrikerY = engine.pTargetY;
  }

  function handlePointerMove(e) {
    if (destroyed || e.pointerId !== activePointerId) return;
    if (engine.status !== STATUS_PLAY) return;
    const pt = clientToWorld(e.clientX, e.clientY);
    engine.setPlayerTarget(
      dragStartStrikerX + (pt.x - dragAnchorWorldX),
      dragStartStrikerY + (pt.y - dragAnchorWorldY)
    );
  }

  function handlePointerEnd(e) {
    if (e.pointerId === activePointerId) {
      releasePointer();
    }
  }

  function handleKeyDown(e) {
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

    if (e.code === "Escape" || e.code === "KeyP") {
      if (e.repeat) return;
      e.preventDefault();
      if (engine.status === STATUS_PLAY) pauseGame();
      else if (engine.status === STATUS_PAUSED) resumeGame();
      else if (engine.status === STATUS_OVER && e.code === "Escape") {
        persistScore();
        onExit?.();
      }
      return;
    }
    if ((engine.status === STATUS_PAUSED || engine.status === STATUS_OVER) && e.code === "KeyR") {
      if (e.repeat) return;
      e.preventDefault();
      restartGame(engine.modeIndex);
      return;
    }
    if (engine.status === STATUS_OVER && (e.code === "Space" || e.code === "Enter")) {
      if (e.repeat || isButtonFocus) return;
      e.preventDefault();
      restartGame(engine.modeIndex);
      return;
    }
    if (engine.status !== STATUS_PLAY) return;
    if (performance.now() < resumeGuardUntilMs) return;

    if (e.code === "ArrowLeft" || e.code === "KeyA") {
      if (e.code === "ArrowLeft") e.preventDefault();
      keyLeft = true;
      audio?.unlock?.();
      engine.wakeStart();
    } else if (e.code === "ArrowRight" || e.code === "KeyD") {
      if (e.code === "ArrowRight") e.preventDefault();
      keyRight = true;
      audio?.unlock?.();
      engine.wakeStart();
    } else if (e.code === "ArrowUp" || e.code === "KeyW") {
      if (e.code === "ArrowUp") e.preventDefault();
      keyUp = true;
      audio?.unlock?.();
      engine.wakeStart();
    } else if (e.code === "ArrowDown" || e.code === "KeyS") {
      if (e.code === "ArrowDown") e.preventDefault();
      keyDown = true;
      audio?.unlock?.();
      engine.wakeStart();
    }
  }

  function handleKeyUp(e) {
    if (e.code === "ArrowLeft" || e.code === "KeyA") keyLeft = false;
    else if (e.code === "ArrowRight" || e.code === "KeyD") keyRight = false;
    else if (e.code === "ArrowUp" || e.code === "KeyW") keyUp = false;
    else if (e.code === "ArrowDown" || e.code === "KeyS") keyDown = false;
  }

  function handleVisibilityChange() {
    if (document.hidden) pauseGame();
  }

  function handleWindowBlur() {
    pauseGame();
  }

  function handleClick(e) {
    const modeBtn = e.target?.closest?.("[data-mode]");
    if (modeBtn) {
      modeBtn.blur?.();
      const idx = Number(modeBtn.getAttribute("data-mode"));
      if (!Number.isInteger(idx) || idx < 0 || idx >= MODE_META.length) return;
      if (engine.status === STATUS_PAUSED && idx === engine.modeIndex) return;
      restartGame(idx);
      return;
    }

    const btn = e.target?.closest?.("[data-action]");
    if (!btn) return;
    btn.blur?.();
    const action = btn.getAttribute("data-action");
    if (action === "exit") {
      persistScore();
      onExit?.();
    } else if (action === "pause") {
      if (engine.status === STATUS_PLAY) pauseGame();
      else if (engine.status === STATUS_PAUSED) resumeGame();
    } else if (action === "resume") {
      resumeGame();
    } else if (action === "restart") {
      restartGame(engine.modeIndex);
    }
  }

  function processEvents(nowMs) {
    const settings = getSettings?.() || {};
    const comfort = Boolean(settings.comfortMode);
    const audioNow = audio?.currentTime ?? audio?.ctx?.currentTime ?? 0;
    const gainScale = comfort ? 0.78 : 1;

    for (let i = 0; i < engine.eventCount; i++) {
      const evt = engine.events[i];
      if (evt === EVT_SMASH_HIT) {
        if (nowMs - lastSmashAudioMs >= HIT_AUDIO_MS) {
          lastSmashAudioMs = nowMs;
          const note = PENTATONIC[Math.min(engine.rally, PENTATONIC.length - 1)];
          audio?.playLead?.(audioNow, note + 12, 0.1, 0.18 * gainScale);
        }
        hitStopSec = comfort ? 0.014 : 0.028;
        feel.addShake(0.4, comfort);
        spawnSparks(engine.lastHitX, engine.lastHitY, 12, 0, 1.35);
      } else if (evt === EVT_PLAYER_HIT) {
        if (nowMs - lastHitAudioMs >= HIT_AUDIO_MS) {
          lastHitAudioMs = nowMs;
          const note = PENTATONIC[Math.min(engine.rally, PENTATONIC.length - 1)];
          audio?.playLead?.(audioNow, note, 0.08, 0.14 * gainScale);
        }
        spawnSparks(engine.lastHitX, engine.lastHitY, 7, 1, 1.0);
      } else if (evt === EVT_AI_HIT) {
        if (nowMs - lastHitAudioMs >= HIT_AUDIO_MS) {
          lastHitAudioMs = nowMs;
          audio?.playLead?.(audioNow, 55, 0.07, 0.11 * gainScale);
        }
        spawnSparks(engine.lastHitX, engine.lastHitY, 6, 2, 0.9);
      } else if (evt === EVT_WALL_HIT) {
        if (nowMs - lastWallAudioMs >= WALL_AUDIO_MS) {
          lastWallAudioMs = nowMs;
          audio?.playUiClick?.(290);
        }
        spawnSparks(engine.lastHitX, engine.lastHitY, 4, 0, 0.7);
      } else if (evt === EVT_PLAYER_GOAL) {
        audio?.playChord?.(audioNow, CHORD_GOAL, 0.24, 0.16 * gainScale, true);
        feel.addShake(0.55, comfort);
        goalFlashSec = 0.25;
        goalFlashColor = 1;
        spawnSparks(RINK_CENTER_X, RINK_TOP + 12, 16, 1, 1.5);
      } else if (evt === EVT_AI_GOAL) {
        audio?.playBass?.(audioNow, 54, 0.22, 0.14 * gainScale);
        feel.addShake(0.55, comfort);
        goalFlashSec = 0.25;
        goalFlashColor = 2;
        spawnSparks(RINK_CENTER_X, RINK_BOTTOM - 12, 14, 2, 1.4);
      } else if (evt === EVT_MATCH_WIN) {
        audio?.playChord?.(audioNow, CHORD_WIN, 0.42, 0.18 * gainScale, true);
        persistScore();
        showOverOverlay();
      } else if (evt === EVT_MATCH_LOSE) {
        audio?.playChord?.(audioNow, CHORD_LOSE, 0.35, 0.16 * gainScale, true);
        persistScore();
        showOverOverlay();
      }
    }
  }

  function render(dt, settings) {
    const comfort = Boolean(settings.comfortMode);
    const theme = comfort ? COMFORT_THEME : VIVID_THEME;
    const isPlaying = engine.status === STATUS_PLAY;

    if (isPlaying) feel.step(dt, comfort);

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = theme.bgTop;
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.translate(offsetX + feel.shakeX * scale, offsetY + feel.shakeY * scale);
    ctx.scale(scale, scale);

    // Stage gradient backdrop
    ctx.fillStyle = comfort ? bgGradComfort : bgGrad;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Rink surface
    ctx.fillStyle = theme.rinkFill;
    ctx.fillRect(RINK_LEFT, RINK_TOP, RINK_RIGHT - RINK_LEFT, RINK_BOTTOM - RINK_TOP);

    // Subtle goal flash
    if (goalFlashSec > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(comfort ? 0.1 : 0.22, goalFlashSec * (comfort ? 0.45 : 0.85));
      ctx.fillStyle = goalFlashColor === 1 ? theme.goalPlayer : theme.goalAI;
      ctx.fillRect(RINK_LEFT, RINK_TOP, RINK_RIGHT - RINK_LEFT, RINK_BOTTOM - RINK_TOP);
      ctx.restore();
    }

    // Center line & face-off circle
    ctx.strokeStyle = theme.rinkCenter;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(RINK_LEFT, RINK_MID_Y);
    ctx.lineTo(RINK_RIGHT, RINK_MID_Y);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(RINK_CENTER_X, RINK_MID_Y, 44, 0, Math.PI * 2);
    ctx.stroke();

    // Goal creases
    ctx.beginPath();
    ctx.arc(RINK_CENTER_X, RINK_TOP, 56, 0, Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(RINK_CENTER_X, RINK_BOTTOM, 56, Math.PI, Math.PI * 2);
    ctx.stroke();

    // Embedded translucent floor scoreboard (zero HUD bloat)
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "800 72px system-ui, -apple-system, sans-serif";
    ctx.fillStyle = theme.floorTextAI;
    ctx.fillText(GOAL_DIGITS[Math.min(engine.aiGoals, WIN_GOALS)], RINK_CENTER_X, RINK_TOP + 112);
    ctx.fillStyle = theme.floorTextPlayer;
    ctx.fillText(
      GOAL_DIGITS[Math.min(engine.playerGoals, WIN_GOALS)],
      RINK_CENTER_X,
      RINK_BOTTOM - 112
    );
    ctx.restore();

    // Sideline energy pips (first to 5 goals)
    for (let i = 0; i < WIN_GOALS; i++) {
      const pyAI = RINK_MID_Y - 22 - i * 16;
      ctx.fillStyle = i < engine.aiGoals ? theme.goalAI : theme.pipEmpty;
      ctx.fillRect(RINK_LEFT + 6, pyAI - 4, 5, 10);

      const pyPl = RINK_MID_Y + 22 + i * 16;
      ctx.fillStyle = i < engine.playerGoals ? theme.goalPlayer : theme.pipEmpty;
      ctx.fillRect(RINK_LEFT + 6, pyPl - 6, 5, 10);
    }

    // Solid rink walls (leaving goal mouths open)
    ctx.strokeStyle = theme.rinkWall;
    ctx.lineWidth = 3;
    ctx.beginPath();
    // Left wall + top-left lip
    ctx.moveTo(GOAL_LEFT, RINK_TOP);
    ctx.lineTo(RINK_LEFT, RINK_TOP);
    ctx.lineTo(RINK_LEFT, RINK_BOTTOM);
    ctx.lineTo(GOAL_LEFT, RINK_BOTTOM);
    // Right wall + top-right lip
    ctx.moveTo(GOAL_RIGHT, RINK_TOP);
    ctx.lineTo(RINK_RIGHT, RINK_TOP);
    ctx.lineTo(RINK_RIGHT, RINK_BOTTOM);
    ctx.lineTo(GOAL_RIGHT, RINK_BOTTOM);
    ctx.stroke();

    // Dashed goal lines (dual visual coding: solid walls vs dashed goals)
    ctx.save();
    ctx.setLineDash(GOAL_LINE_DASH);
    ctx.lineWidth = 3;
    ctx.strokeStyle = theme.goalAI;
    ctx.beginPath();
    ctx.moveTo(GOAL_LEFT, RINK_TOP);
    ctx.lineTo(GOAL_RIGHT, RINK_TOP);
    ctx.stroke();

    ctx.strokeStyle = theme.goalPlayer;
    ctx.beginPath();
    ctx.moveTo(GOAL_LEFT, RINK_BOTTOM);
    ctx.lineTo(GOAL_RIGHT, RINK_BOTTOM);
    ctx.stroke();
    ctx.restore();

    // Puck trail (zero-GC ring buffer, single fillStyle + alpha reset)
    if (engine.trailLen > 1 && engine.serveTimer <= 0) {
      const alphaScale = comfort ? 0.24 : 0.36;
      ctx.fillStyle = theme.puckFill;
      for (let i = 0; i < engine.trailLen; i++) {
        const idx = (engine.trailHead - engine.trailLen + i + TRAIL_CAP) % TRAIL_CAP;
        const t = (i + 1) / engine.trailLen;
        ctx.globalAlpha = t * alphaScale;
        ctx.beginPath();
        ctx.arc(engine.trailX[idx], engine.trailY[idx], PUCK_R * (0.45 + t * 0.45), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // AI Striker (Dual-coded: Rose outer ring + hollow diamond + downward double-bar)
    ctx.fillStyle = theme.aiOuter;
    ctx.beginPath();
    ctx.arc(engine.aiX, engine.aiY, STRIKER_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = theme.aiInner;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(engine.aiX, engine.aiY - 10);
    ctx.lineTo(engine.aiX + 10, engine.aiY);
    ctx.lineTo(engine.aiX, engine.aiY + 10);
    ctx.lineTo(engine.aiX - 10, engine.aiY);
    ctx.closePath();
    ctx.stroke();

    // Player Striker (Dual-coded: Cyan outer ring + solid core + upward chevron)
    ctx.fillStyle = theme.playerOuter;
    ctx.beginPath();
    ctx.arc(engine.pX, engine.pY, STRIKER_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = theme.playerInner;
    ctx.beginPath();
    ctx.arc(engine.pX, engine.pY, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = theme.bgTop;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(engine.pX - 6, engine.pY + 2);
    ctx.lineTo(engine.pX, engine.pY - 4);
    ctx.lineTo(engine.pX + 6, engine.pY + 2);
    ctx.stroke();

    // Puck (Dual-coded: Gold disc + white inner ring)
    if (engine.serveTimer <= 0) {
      ctx.fillStyle = theme.puckFill;
      ctx.beginPath();
      ctx.arc(engine.puckX, engine.puckY, PUCK_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = theme.puckCore;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(engine.puckX, engine.puckY, PUCK_R * 0.52, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Hit sparks (frozen during pause, zero save/restore inside loop)
    const sparkAlphaScale = comfort ? 0.65 : 1;
    for (let i = 0; i < MAX_SPARKS; i++) {
      if (spLife[i] <= 0) continue;
      if (isPlaying) {
        spLife[i] -= dt;
        spX[i] += spVx[i] * dt;
        spY[i] += spVy[i] * dt;
      }
      const alpha = Math.max(0, spLife[i] * 3.1);
      ctx.globalAlpha = alpha * sparkAlphaScale;
      ctx.fillStyle =
        spColor[i] === 1 ? theme.playerOuter : spColor[i] === 2 ? theme.aiOuter : theme.puckFill;
      ctx.fillRect(spX[i] - 2.5, spY[i] - 2.5, 5, 5);
    }
    ctx.globalAlpha = 1;

    // Pre-start 3-second zero-text cue
    if (!engine.started && engine.status === STATUS_PLAY) {
      ctx.fillStyle = theme.textSub;
      ctx.font = "600 14px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(hasDailySeed ? "每日同盤 · 拖曳下方半場或按方向鍵開球" : "拖曳下方半場或按方向鍵開球", RINK_CENTER_X, RINK_MID_Y + 74);
    }

    ctx.restore();
  }

  function frame(ts) {
    if (destroyed) return;
    rafId = requestAnimationFrame(frame);

    const rawDt = lastTs > 0 ? Math.min(0.05, Math.max(0, (ts - lastTs) / 1000)) : 1 / 60;
    lastTs = ts;

    if (engine.status === STATUS_PLAY) {
      if (goalFlashSec > 0) goalFlashSec = Math.max(0, goalFlashSec - rawDt);
      if (hitStopSec > 0) {
        hitStopSec = Math.max(0, hitStopSec - rawDt);
      } else {
        const keySpeed = 420;
        let dx = 0;
        let dy = 0;
        if (keyLeft) dx -= keySpeed * rawDt;
        if (keyRight) dx += keySpeed * rawDt;
        if (keyUp) dy -= keySpeed * rawDt;
        if (keyDown) dy += keySpeed * rawDt;
        if (dx !== 0 || dy !== 0) {
          engine.movePlayerBy(dx, dy);
        }

        engine.step(rawDt);
        processEvents(ts);
        syncHud();
      }
    }

    render(rawDt, getSettings?.() || {});
  }

  resize();
  syncModeButtons();
  syncHud();

  canvas.addEventListener("pointerdown", handlePointerDown);
  canvas.addEventListener("pointermove", handlePointerMove);
  canvas.addEventListener("pointerup", handlePointerEnd);
  canvas.addEventListener("pointercancel", handlePointerEnd);
  canvas.addEventListener("lostpointercapture", handlePointerEnd);
  container.addEventListener("click", handleClick);
  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("keyup", handleKeyUp);
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("blur", handleWindowBlur);

  rafId = requestAnimationFrame(frame);

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      keyLeft = false;
      keyRight = false;
      keyUp = false;
      keyDown = false;
      cancelAnimationFrame(rafId);
      releasePointer();
      persistScore();
      canvas.removeEventListener("pointerdown", handlePointerDown);
      canvas.removeEventListener("pointermove", handlePointerMove);
      canvas.removeEventListener("pointerup", handlePointerEnd);
      canvas.removeEventListener("pointercancel", handlePointerEnd);
      canvas.removeEventListener("lostpointercapture", handlePointerEnd);
      container.removeEventListener("click", handleClick);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleWindowBlur);
      feel.reset();
      canvasRect = null;
      bgGrad = null;
      bgGradComfort = null;
      container.innerHTML = "";
    },
  };
}
