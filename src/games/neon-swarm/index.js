/**
 * Dream 2.0 — NEON SWARM Cartridge (Classic Vertical Wave Defense Arcade)
 * Zero external dependencies, portrait-optimized 360x640 logical arena (y >= 172 safe zone),
 * decoupled 64px bottom thumb rail (WCAG 2.2 AAA, zero finger occlusion) + zero-reflow relative drag,
 * deterministic dailySeed support, auto-fire with combo-driven 1/2/3-stream firepower escalation,
 * 3 dual-coded enemy silhouettes + Boss Core every 3rd wave,
 * comfortMode low-glare palette + 0.78 audio gain, split hit/kill throttled pentatonic audio,
 * and strict Test 58 real-time auto-pause (visibilitychange + window.blur idempotent pause,
 * focus never auto-resumes, 180ms resume guard).
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  ARENA_TOP,
  PLAYER_Y,
  RAIL_TOP,
  RAIL_BOTTOM,
  PLAYER_VIS_R,
  MAX_ENEMIES,
  MAX_PBULLETS,
  MAX_EBULLETS,
  ENEMY_SCOUT,
  ENEMY_STRIKER,
  ENEMY_CARRIER,
  ENEMY_BOSS,
  STATUS_PLAY,
  STATUS_PAUSED,
  STATUS_OVER,
  EVT_FIRE,
  EVT_ENEMY_HIT,
  EVT_ENEMY_KILL,
  EVT_WAVE_CLEAR,
  EVT_PLAYER_HIT,
  EVT_GAME_OVER,
  NeonSwarmEngine,
} from "./engine.js";

const PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
const CHORD_WAVE = [60, 64, 67, 72];
const CHORD_OVER = [52, 55, 58];

const RESUME_GUARD_MS = 180;
const FIRE_AUDIO_MS = 110;
const HIT_AUDIO_MS = 75;
const KILL_AUDIO_MS = 60;

const VIVID_THEME = {
  bgTop: "#060a17",
  bgBottom: "#0f172a",
  star: "rgba(148, 163, 184, 0.35)",
  railBg: "rgba(30, 41, 59, 0.72)",
  railBorder: "rgba(56, 189, 248, 0.35)",
  railKnob: "#22d3ee",
  playerFill: "#22d3ee",
  playerCore: "#ecfeff",
  pBullet: "#38bdf8",
  eBullet: "#fb7185",
  eBulletCore: "#fff1f2",
  scout: "#34d399",
  striker: "#f59e0b",
  carrier: "#a78bfa",
  boss: "#f43f5e",
  flash: "#ffffff",
  hpBg: "rgba(15, 23, 42, 0.8)",
  textSub: "rgba(203, 213, 225, 0.86)",
};

const COMFORT_THEME = {
  bgTop: "#131722",
  bgBottom: "#1b2231",
  star: "rgba(148, 163, 184, 0.22)",
  railBg: "rgba(30, 41, 59, 0.65)",
  railBorder: "rgba(100, 160, 190, 0.3)",
  railKnob: "#62aec7",
  playerFill: "#62aec7",
  playerCore: "#e2e8f0",
  pBullet: "#7cb9d4",
  eBullet: "#c97482",
  eBulletCore: "#f1f5f9",
  scout: "#68b596",
  striker: "#cfb05c",
  carrier: "#9586c9",
  boss: "#c97482",
  flash: "#cbd5e1",
  hpBg: "rgba(15, 23, 42, 0.75)",
  textSub: "rgba(203, 213, 225, 0.72)",
};

export function mountNeonSwarm(container, { audio, getSettings, onExit, onScoreSaved, dailySeed = null }) {
  container.innerHTML = "";
  container.className = "bd-stage";

  const hasDailySeed = dailySeed != null && Number.isFinite(Number(dailySeed));
  const dailyBaseSeed = hasDailySeed ? (Number(dailySeed) >>> 0) : 0;

  function resolveRunSeed(salt) {
    if (hasDailySeed) {
      return (((dailyBaseSeed ^ 0x517cc1b7) >>> 0) || 1);
    }
    return (((Date.now() & 0xfffffff) ^ ((Math.random() * 0xffff) | 0) ^ salt) >>> 0) || 1;
  }

  const canvas = document.createElement("canvas");
  canvas.className = "bd-canvas";
  canvas.style.touchAction = "none";
  canvas.setAttribute("aria-label", "星群防衛 NEON SWARM 遊戲舞台");
  container.appendChild(canvas);

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <div class="bd-hud-left">
      <button type="button" class="bd-btn-icon" data-action="exit" data-ui-control="1" aria-label="返回大廳">←</button>
      <div class="bd-stat">
        <span class="bd-label">波次</span>
        <strong class="bd-val" data-field="wave">1</strong>
      </div>
    </div>
    <div class="bd-hud-center">
      <div class="bd-stat">
        <span class="bd-label">分數</span>
        <strong class="bd-val" data-field="score">0</strong>
      </div>
      <div class="bd-stat">
        <span class="bd-label">護盾</span>
        <strong class="bd-val" data-field="lives">3</strong>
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
  pauseOverlay.setAttribute("aria-labelledby", "nsPauseTitle");
  pauseOverlay.setAttribute("aria-label", "遊戲已暫停");
  pauseOverlay.innerHTML = `
    <div class="bd-card" data-ui-control="1">
      <h2 id="nsPauseTitle">已暫停</h2>
      <p class="bd-sub">${hasDailySeed ? "每日同盤 · 點擊繼續即可恢復防衛" : "點擊繼續即可恢復防衛"}</p>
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
  overOverlay.setAttribute("aria-labelledby", "nsOverTitle");
  overOverlay.setAttribute("aria-label", "本局結算");
  overOverlay.innerHTML = `
    <div class="bd-card" data-ui-control="1">
      <h2 id="nsOverTitle" data-field="overTitle">防線失守</h2>
      <p class="bd-sub" data-field="overStats">分數 0 · 波次 1</p>
      <div class="bd-actions">
        <button type="button" class="bd-btn-primary" data-action="restart" data-ui-control="1">再戰一局</button>
        <button type="button" class="bd-btn-ghost" data-action="exit" data-ui-control="1">返回大廳</button>
      </div>
    </div>
  `;
  container.appendChild(overOverlay);

  const waveEl = hud.querySelector('[data-field="wave"]');
  const scoreEl = hud.querySelector('[data-field="score"]');
  const livesEl = hud.querySelector('[data-field="lives"]');
  const bestEl = hud.querySelector('[data-field="best"]');
  const overTitleEl = overOverlay.querySelector('[data-field="overTitle"]');
  const overStatsEl = overOverlay.querySelector('[data-field="overStats"]');

  const ctx = canvas.getContext("2d");
  const feel = new FeelKit();

  const saved = loadState().records?.["neon-swarm"];
  let bestScore = Math.max(0, Number(saved?.bestScore || 0));

  const engine = new NeonSwarmEngine(resolveRunSeed(0x91e4a7));

  // Pre-allocated starfield background (zero-GC)
  const STAR_COUNT = 28;
  const starX = new Float32Array(STAR_COUNT);
  const starY = new Float32Array(STAR_COUNT);
  const starSpd = new Float32Array(STAR_COUNT);
  for (let i = 0; i < STAR_COUNT; i++) {
    starX[i] = ((i * 67 + 19) % WORLD_W);
    starY[i] = ARENA_TOP + ((i * 97 + 13) % (RAIL_TOP - ARENA_TOP));
    starSpd[i] = 14 + (i % 3) * 12;
  }

  let dpr = 1;
  let viewW = WORLD_W;
  let viewH = WORLD_H;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let canvasRect = null;
  let bgGrad = null;
  let bgGradComfort = null;

  const tmpPt = { x: 0, y: 0 };

  let activePointerId = -1;
  let dragAnchorWorldX = 0;
  let dragStartPlayerX = 0;
  let dragOnRail = false;

  let leftHeld = false;
  let rightHeld = false;

  let pausedAtMs = 0;
  let resumeGuardUntilMs = 0;
  let lastFireAudioMs = 0;
  let lastHitAudioMs = 0;
  let lastKillAudioMs = 0;
  let resultSaved = false;

  let lastWaveText = "";
  let lastScoreText = "";
  let lastLivesText = "";
  let lastBestText = "";

  let rafId = 0;
  let lastTs = 0;
  let destroyed = false;

  function releasePointer() {
    if (activePointerId !== -1) {
      const pid = activePointerId;
      activePointerId = -1;
      try {
        if (canvas.hasPointerCapture?.(pid)) {
          canvas.releasePointerCapture?.(pid);
        }
      } catch {
        // Ignore release errors
      }
    }
  }

  function syncHud() {
    const wTxt = `${engine.wave}`;
    const sTxt = `${engine.score}`;
    const lTxt = `${Math.max(0, engine.lives)}`;
    const bTxt = `${Math.max(bestScore, engine.score)}`;

    if (wTxt !== lastWaveText) {
      waveEl.textContent = wTxt;
      lastWaveText = wTxt;
    }
    if (sTxt !== lastScoreText) {
      scoreEl.textContent = sTxt;
      lastScoreText = sTxt;
    }
    if (lTxt !== lastLivesText) {
      livesEl.textContent = lTxt;
      lastLivesText = lTxt;
    }
    if (bTxt !== lastBestText) {
      bestEl.textContent = bTxt;
      lastBestText = bTxt;
    }
  }

  function persistScore() {
    if (resultSaved || engine.score <= 0) return false;
    resultSaved = true;
    const prevBest = bestScore;
    if (engine.score > bestScore) bestScore = engine.score;
    const rank =
      engine.wave >= 7 ? "S" : engine.wave >= 5 ? "A" : engine.wave >= 3 ? "B" : "C";
    const accuracy =
      engine.shotsFired > 0
        ? Math.min(100, Math.round((engine.shotsHit / engine.shotsFired) * 100))
        : 0;
    const updated = recordGameResult("neon-swarm", {
      score: engine.score,
      combo: engine.bestCombo,
      rank,
      accuracy,
    });
    const isNewBest = Boolean(updated?.isNewBest || engine.score > prevBest);
    if (typeof onScoreSaved === "function") {
      onScoreSaved(updated, isNewBest);
    }
    return isNewBest;
  }

  function showPauseOverlay(show) {
    pauseOverlay.classList.toggle("hidden", !show);
    if (show) {
      pauseOverlay.querySelector(".bd-btn-primary")?.focus?.({ preventScroll: true });
    }
  }

  function showOverOverlay(show, isNewBest = false) {
    overOverlay.classList.toggle("hidden", !show);
    if (show) {
      const dailySuffix = hasDailySeed ? " · 每日同盤" : "";
      overTitleEl.textContent = isNewBest ? "新紀錄！" : "防線失守";
      overStatsEl.textContent = `分數 ${engine.score} · 波次 ${engine.wave} · 擊墜 ${engine.kills}${dailySuffix}`;
      overOverlay.querySelector(".bd-btn-primary")?.focus?.({ preventScroll: true });
    }
  }

  function pauseGame() {
    if (destroyed || engine.status !== STATUS_PLAY) return;
    if (engine.setPaused(true)) {
      pausedAtMs = performance.now();
      releasePointer();
      leftHeld = false;
      rightHeld = false;
      engine.setKeyDir(0);
      showPauseOverlay(true);
    }
  }

  function resumeGame() {
    if (destroyed || engine.status !== STATUS_PAUSED) return;
    const now = performance.now();
    if (now - pausedAtMs < RESUME_GUARD_MS) return;
    if (engine.setPaused(false)) {
      resumeGuardUntilMs = now + RESUME_GUARD_MS;
      lastTs = 0;
      showPauseOverlay(false);
    }
  }

  function restartGame() {
    if (destroyed) return;
    const now = performance.now();
    audio?.unlock?.();
    persistScore();
    resultSaved = false;
    releasePointer();
    leftHeld = false;
    rightHeld = false;
    engine.setKeyDir(0);
    engine.startNewRun(resolveRunSeed(0x4b7c29));
    feel.reset?.();
    showPauseOverlay(false);
    showOverOverlay(false);
    resumeGuardUntilMs = now + RESUME_GUARD_MS;
    lastTs = 0;
    syncHud();
  }

  function resize() {
    if (destroyed) return;
    const rect = container.getBoundingClientRect();
    viewW = Math.max(1, rect.width || window.innerWidth || WORLD_W);
    viewH = Math.max(1, rect.height || window.innerHeight || WORLD_H);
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

  function clientToWorld(clientX, clientY) {
    const rect = canvasRect || (canvasRect = canvas.getBoundingClientRect());
    tmpPt.x = (clientX - rect.left - offsetX) / (scale || 1);
    tmpPt.y = (clientY - rect.top - offsetY) / (scale || 1);
    return tmpPt;
  }

  function playEvents(comfort) {
    if (!engine.evtCount) return;
    const nowMs = performance.now();
    const audioNow = audio?.currentTime ?? audio?.ctx?.currentTime ?? 0;
    const gainScale = comfort ? 0.78 : 1;

    for (let i = 0; i < engine.evtCount; i++) {
      const type = engine.evtType[i];
      const a = engine.evtA[i];
      const b = engine.evtB[i];

      if (type === EVT_FIRE) {
        if (nowMs - lastFireAudioMs >= FIRE_AUDIO_MS) {
          lastFireAudioMs = nowMs;
          audio?.playLead?.(audioNow, 72 + a * 2, 0.035, 0.06 * gainScale);
        }
      } else if (type === EVT_ENEMY_HIT) {
        if (nowMs - lastHitAudioMs >= HIT_AUDIO_MS) {
          lastHitAudioMs = nowMs;
          audio?.playLead?.(audioNow, 64, 0.04, 0.06 * gainScale);
        }
      } else if (type === EVT_ENEMY_KILL) {
        if (nowMs - lastKillAudioMs >= KILL_AUDIO_MS) {
          lastKillAudioMs = nowMs;
          const idx = Math.min(PENTATONIC.length - 1, engine.combo % PENTATONIC.length);
          audio?.playLead?.(audioNow, PENTATONIC[idx], 0.09, 0.12 * gainScale);
        }
        const color =
          b === ENEMY_BOSS
            ? comfort ? "#c97482" : "#f43f5e"
            : b === ENEMY_CARRIER
              ? comfort ? "#9586c9" : "#a78bfa"
              : comfort ? "#cfb05c" : "#fbbf24";
        feel.spawnBurst(engine.eX[a], engine.eY[a], comfort ? 5 : 10, color, 70, 200, 3.5, comfort);
      } else if (type === EVT_WAVE_CLEAR) {
        for (let k = 0; k < CHORD_WAVE.length; k++) {
          audio?.playLead?.(audioNow + k * 0.04, CHORD_WAVE[k], 0.2, 0.12 * gainScale);
        }
        feel.spawnRing(WORLD_W * 0.5, ARENA_TOP + 120, 14, comfort ? 60 : 110, comfort ? "#62aec7" : "#22d3ee", 0.34, 4, comfort);
      } else if (type === EVT_PLAYER_HIT) {
        audio?.playBass?.(audioNow, 45, 0.18, 0.14 * gainScale);
        feel.spawnBurst(engine.playerX, PLAYER_Y, comfort ? 6 : 12, comfort ? "#c97482" : "#f43f5e", 80, 220, 4, comfort);
      } else if (type === EVT_GAME_OVER) {
        for (let k = 0; k < CHORD_OVER.length; k++) {
          audio?.playLead?.(audioNow + k * 0.035, CHORD_OVER[k], 0.24, 0.12 * gainScale);
        }
        const isNewBest = persistScore();
        showOverOverlay(true, isNewBest);
      }
    }

    engine.clearEvents();
  }

  function handlePointerDown(e) {
    if (destroyed) return;
    if (e.button !== undefined && e.button !== 0) return;
    if (performance.now() < resumeGuardUntilMs) return;
    if (engine.status !== STATUS_PLAY) return;
    if (e.target && e.target.closest?.('[data-ui-control="1"]')) return;
    if (activePointerId !== -1 && activePointerId !== e.pointerId) return;

    canvasRect = canvas.getBoundingClientRect();
    const pt = clientToWorld(e.clientX, e.clientY);
    activePointerId = e.pointerId;
    dragOnRail = pt.y >= RAIL_TOP - 8;
    dragAnchorWorldX = pt.x;
    dragStartPlayerX = engine.playerX;

    if (dragOnRail) {
      engine.setPlayerTargetX(pt.x);
    } else {
      engine.wakeStart();
    }

    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore capture errors in headless mode
    }
    audio?.unlock?.();
  }

  function handlePointerMove(e) {
    if (destroyed || activePointerId !== e.pointerId) return;
    if (engine.status !== STATUS_PLAY) return;
    if (performance.now() < resumeGuardUntilMs) return;

    const pt = clientToWorld(e.clientX, e.clientY);
    if (dragOnRail) {
      engine.setPlayerTargetX(pt.x);
    } else {
      // Relative drag anywhere above rail for zero thumb occlusion
      engine.setPlayerTargetX(dragStartPlayerX + (pt.x - dragAnchorWorldX));
    }
  }

  function handlePointerUp(e) {
    if (activePointerId !== e.pointerId) return;
    releasePointer();
  }

  function handlePointerCancel(e) {
    if (activePointerId !== e.pointerId) return;
    releasePointer();
  }

  function syncKeyDir() {
    const dir = (rightHeld ? 1 : 0) - (leftHeld ? 1 : 0);
    engine.setKeyDir(dir);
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

    const key = e.key;
    if (key === "Escape" || key === "p" || key === "P") {
      if (e.repeat) return;
      e.preventDefault();
      if (engine.status === STATUS_PLAY) pauseGame();
      else if (engine.status === STATUS_PAUSED) resumeGame();
      else if (engine.status === STATUS_OVER && key === "Escape") {
        persistScore();
        onExit?.();
      }
      return;
    }

    if ((engine.status === STATUS_PAUSED || engine.status === STATUS_OVER) && (key === "r" || key === "R")) {
      if (e.repeat) return;
      e.preventDefault();
      restartGame();
      return;
    }

    if (engine.status === STATUS_OVER && (key === " " || key === "Enter")) {
      if (e.repeat || isButtonFocus) return;
      e.preventDefault();
      restartGame();
      return;
    }

    if (engine.status !== STATUS_PLAY) return;
    if (performance.now() < resumeGuardUntilMs) return;

    if (key === "ArrowLeft" || key === "a" || key === "A") {
      e.preventDefault();
      audio?.unlock?.();
      leftHeld = true;
      syncKeyDir();
    } else if (key === "ArrowRight" || key === "d" || key === "D") {
      e.preventDefault();
      audio?.unlock?.();
      rightHeld = true;
      syncKeyDir();
    } else if (key === " " || key === "ArrowUp" || key === "w" || key === "W") {
      if (e.repeat || isButtonFocus) return;
      e.preventDefault();
      audio?.unlock?.();
      engine.wakeStart();
    }
  }

  function handleKeyUp(e) {
    const key = e.key;
    if (key === "ArrowLeft" || key === "a" || key === "A") {
      leftHeld = false;
      syncKeyDir();
    } else if (key === "ArrowRight" || key === "d" || key === "D") {
      rightHeld = false;
      syncKeyDir();
    }
  }

  function handleVisibilityChange() {
    if (document.hidden && engine.status === STATUS_PLAY && engine.started) {
      pauseGame();
    }
  }

  function handleWindowBlur() {
    if (engine.status === STATUS_PLAY && engine.started) {
      pauseGame();
    }
  }

  function handleUiClick(e) {
    const btn = e.target?.closest?.("[data-action]");
    if (!btn) return;
    btn.blur?.();
    const action = btn.getAttribute("data-action");
    audio?.playUiClick?.();
    if (action === "pause") {
      if (engine.status === STATUS_PLAY) pauseGame();
      else if (engine.status === STATUS_PAUSED) resumeGame();
    } else if (action === "exit") {
      persistScore();
      onExit?.();
    } else if (action === "resume") {
      resumeGame();
    } else if (action === "restart") {
      restartGame();
    }
  }

  function drawEnemy(i, theme) {
    const x = engine.eX[i];
    const y = engine.eY[i];
    const r = engine.eRadius[i];
    const type = engine.eType[i];
    const flashing = engine.eFlash[i] > 0;

    ctx.fillStyle = flashing
      ? theme.flash
      : type === ENEMY_BOSS
        ? theme.boss
        : type === ENEMY_CARRIER
          ? theme.carrier
          : type === ENEMY_STRIKER
            ? theme.striker
            : theme.scout;

    if (type === ENEMY_SCOUT) {
      // Downward Triangle silhouette
      ctx.beginPath();
      ctx.moveTo(x, y + r);
      ctx.lineTo(x + r, y - r * 0.8);
      ctx.lineTo(x - r, y - r * 0.8);
      ctx.closePath();
      ctx.fill();
    } else if (type === ENEMY_STRIKER) {
      // Diamond silhouette
      ctx.beginPath();
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r, y);
      ctx.closePath();
      ctx.fill();
    } else if (type === ENEMY_CARRIER) {
      // Armored Square silhouette with inner HP pips
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.fillStyle = theme.hpBg;
      ctx.fillRect(x - r + 3, y - 3, (r - 3) * 2, 6);
      ctx.fillStyle = theme.flash;
      const hp = engine.eHp[i];
      for (let p = 0; p < hp; p++) {
        ctx.fillRect(x - 7 + p * 5, y - 2, 3, 4);
      }
    } else {
      // Boss Octagon Core + HP bar
      ctx.beginPath();
      for (let s = 0; s < 8; s++) {
        const ang = (s * Math.PI) / 4 + Math.PI / 8;
        const px = x + Math.cos(ang) * r;
        const py = y + Math.sin(ang) * r;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      // Boss HP bar
      const barW = 54;
      const ratio = Math.max(0, engine.eHp[i] / Math.max(1, engine.eMaxHp[i]));
      ctx.fillStyle = theme.hpBg;
      ctx.fillRect(x - barW * 0.5, y - r - 10, barW, 5);
      ctx.fillStyle = theme.flash;
      ctx.fillRect(x - barW * 0.5, y - r - 10, barW * ratio, 5);
    }
  }

  function render(dt, comfort) {
    const theme = comfort ? COMFORT_THEME : VIVID_THEME;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (!bgGrad || bgGradComfort !== comfort) {
      bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
      bgGrad.addColorStop(0, theme.bgTop);
      bgGrad.addColorStop(1, theme.bgBottom);
      bgGradComfort = comfort;
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    // Subtle scrolling starfield (paused when game is paused)
    ctx.fillStyle = theme.star;
    for (let i = 0; i < STAR_COUNT; i++) {
      if (engine.status === STATUS_PLAY) {
        starY[i] += starSpd[i] * dt;
        if (starY[i] > RAIL_TOP) starY[i] = ARENA_TOP;
      }
      ctx.fillRect(starX[i], starY[i], 2, 2);
    }

    // Enemies
    for (let i = 0; i < MAX_ENEMIES; i++) {
      if (engine.eAlive[i]) drawEnemy(i, theme);
    }

    // Player bullets (vertical laser streaks)
    ctx.fillStyle = theme.pBullet;
    for (let b = 0; b < MAX_PBULLETS; b++) {
      if (!engine.pbAlive[b]) continue;
      ctx.fillRect(engine.pbX[b] - 2, engine.pbY[b] - 7, 4, 14);
    }

    // Enemy bullets (dual-coded diamond spikes so never confused with player lasers)
    for (let b = 0; b < MAX_EBULLETS; b++) {
      if (!engine.ebAlive[b]) continue;
      const ex = engine.ebX[b];
      const ey = engine.ebY[b];
      ctx.fillStyle = theme.eBullet;
      ctx.beginPath();
      ctx.moveTo(ex, ey - 6);
      ctx.lineTo(ex + 5, ey);
      ctx.lineTo(ex, ey + 6);
      ctx.lineTo(ex - 5, ey);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = theme.eBulletCore;
      ctx.fillRect(ex - 1.5, ey - 1.5, 3, 3);
    }

    // Player starfighter (blinks gently during hit invulnerability)
    const blinkHide = !comfort && engine.invulnSec > 0 && Math.floor(engine.invulnSec * 16) % 2 === 0;
    if (!blinkHide) {
      const px = engine.playerX;
      ctx.fillStyle = theme.playerFill;
      ctx.beginPath();
      ctx.moveTo(px, PLAYER_Y - PLAYER_VIS_R);
      ctx.lineTo(px + PLAYER_VIS_R, PLAYER_Y + PLAYER_VIS_R * 0.85);
      ctx.lineTo(px, PLAYER_Y + PLAYER_VIS_R * 0.35);
      ctx.lineTo(px - PLAYER_VIS_R, PLAYER_Y + PLAYER_VIS_R * 0.85);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = theme.playerCore;
      ctx.beginPath();
      ctx.arc(px, PLAYER_Y + 1, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Decoupled bottom thumb rail (y = 562..626, height = 64px >= 44px AAA)
    const railH = RAIL_BOTTOM - RAIL_TOP;
    ctx.fillStyle = theme.railBg;
    ctx.fillRect(14, RAIL_TOP, WORLD_W - 28, railH);
    ctx.strokeStyle = theme.railBorder;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(14, RAIL_TOP, WORLD_W - 28, railH);

    // Rail thumb indicator synced with playerX
    const railMidY = RAIL_TOP + railH * 0.5;
    ctx.fillStyle = theme.railKnob;
    ctx.fillRect(engine.playerX - 24, railMidY - 5, 48, 10);

    if (!engine.started) {
      ctx.fillStyle = theme.textSub;
      ctx.font = "600 12px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        hasDailySeed ? "每日同盤 · 左右滑動控艦 · 自動連射清場" : "左右滑動控艦 · 自動連射清場",
        WORLD_W * 0.5,
        RAIL_TOP - 14
      );
    }

    feel.render?.(ctx);
    ctx.restore();
  }

  function frame(ts) {
    if (destroyed) return;
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;

    const comfort = Boolean(getSettings?.()?.comfortMode);
    engine.step(dt);
    playEvents(comfort);
    if (engine.status === STATUS_PLAY) {
      feel.step(dt, comfort);
    }
    syncHud();
    render(dt, comfort);
    rafId = requestAnimationFrame(frame);
  }

  canvas.addEventListener("pointerdown", handlePointerDown);
  canvas.addEventListener("pointermove", handlePointerMove);
  canvas.addEventListener("pointerup", handlePointerUp);
  canvas.addEventListener("pointercancel", handlePointerCancel);
  canvas.addEventListener("lostpointercapture", handlePointerCancel);
  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("keyup", handleKeyUp);
  window.addEventListener("resize", resize);
  window.addEventListener("blur", handleWindowBlur);
  document.addEventListener("visibilitychange", handleVisibilityChange);
  container.addEventListener("click", handleUiClick);

  resize();
  syncHud();
  rafId = requestAnimationFrame(frame);

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      releasePointer();
      persistScore();
      canvas.removeEventListener("pointerdown", handlePointerDown);
      canvas.removeEventListener("pointermove", handlePointerMove);
      canvas.removeEventListener("pointerup", handlePointerUp);
      canvas.removeEventListener("pointercancel", handlePointerCancel);
      canvas.removeEventListener("lostpointercapture", handlePointerCancel);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("resize", resize);
      window.removeEventListener("blur", handleWindowBlur);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      container.removeEventListener("click", handleUiClick);
      feel.reset?.();
      canvasRect = null;
      bgGrad = null;
      bgGradComfort = null;
      container.innerHTML = "";
    },
  };
}
