/**
 * Dream 2.0 — NEON RALLY Cartridge (2D Half-Court Neon Air Hockey)
 * Zero external dependencies, portrait-optimized 360x640 logical arena (RINK_TOP = 172 >= 166 safe zone),
 * true 2D half-court striker drag (relative offset + direct touch clearance, zero finger occlusion) + WASD/Arrows,
 * 3 objective difficulty tiers (輕鬆 / 標準 / 挑戰), embedded translucent floor scoreboard,
 * comfortMode low-glare palette + dual visual coding (ring+chevron vs diamond+bars, dashed goal lines),
 * >= 45ms throttled pentatonic rally audio + hit-stop smash impact,
 * and strict Test 58 real-time auto-pause (visibilitychange + window.blur idempotent pause,
 * focus never auto-resumes, 180ms resume guard).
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
  MODE_CHILL,
  MODE_STANDARD,
  MODE_INTENSE,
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

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function mountNeonRally(container, { audio, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.className = "bd-stage";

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
    </div>
  `;
  container.appendChild(hud);

  const pauseOverlay = document.createElement("div");
  pauseOverlay.className = "bd-overlay hidden";
  pauseOverlay.setAttribute("role", "dialog");
  pauseOverlay.setAttribute("aria-modal", "true");
  pauseOverlay.setAttribute("aria-label", "遊戲已暫停");
  pauseOverlay.innerHTML = `
    <div class="bd-card" data-ui-control="1">
      <h2>已暫停</h2>
      <p class="bd-sub">選擇節奏難度或點擊繼續對戰</p>
      <div class="bd-actions" style="margin-bottom:8px;">
        <button type="button" class="bd-btn-ghost" data-mode="0" data-ui-control="1">輕鬆</button>
        <button type="button" class="bd-btn-ghost" data-mode="1" data-ui-control="1">標準</button>
        <button type="button" class="bd-btn-ghost" data-mode="2" data-ui-control="1">挑戰</button>
      </div>
      <div class="bd-actions">
        <button type="button" class="bd-btn-primary" data-action="resume" data-ui-control="1">繼續遊戲</button>
        <button type="button" class="bd-btn-ghost" data-action="restart" data-ui-control="1">重新開始</button>
      </div>
    </div>
  `;
  container.appendChild(pauseOverlay);

  const overOverlay = document.createElement("div");
  overOverlay.className = "bd-overlay hidden";
  overOverlay.setAttribute("role", "dialog");
  overOverlay.setAttribute("aria-modal", "true");
  overOverlay.setAttribute("aria-label", "本局結算");
  overOverlay.innerHTML = `
    <div class="bd-card" data-ui-control="1">
      <h2 data-field="overTitle">對戰結束</h2>
      <p class="bd-sub" data-field="overStats">比分 0 : 0 · 分數 0</p>
      <div class="bd-actions" style="margin-bottom:8px;">
        <button type="button" class="bd-btn-ghost" data-mode="0" data-ui-control="1">輕鬆</button>
        <button type="button" class="bd-btn-ghost" data-mode="1" data-ui-control="1">標準</button>
        <button type="button" class="bd-btn-ghost" data-mode="2" data-ui-control="1">挑戰</button>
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

  const saved = loadState().records?.["neon-rally"];
  let bestScore = Math.max(0, Number(saved?.bestScore || 0));

  const engine = new NeonRallyEngine((Date.now() & 0xfffffff) ^ 0x51a7c3, MODE_STANDARD);

  // Pre-allocated hit sparks (zero-GC)
  const MAX_SPARKS = 24;
  const spX = new Float32Array(MAX_SPARKS);
  const spY = new Float32Array(MAX_SPARKS);
  const spVx = new Float32Array(MAX_SPARKS);
  const spVy = new Float32Array(MAX_SPARKS);
  const spLife = new Float32Array(MAX_SPARKS);
  const spColor = new Uint8Array(MAX_SPARKS); // 0=gold, 1=cyan, 2=rose
  let spCursor = 0;

  let dpr = 1;
  let viewW = WORLD_W;
  let viewH = WORLD_H;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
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
  let lastWallAudioMs = 0;
  let hitStopSec = 0;
  let goalFlashSec = 0;
  let goalFlashColor = 1;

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
      btn.classList.toggle("bd-btn-primary", idx === engine.modeIndex);
      btn.classList.toggle("bd-btn-ghost", idx !== engine.modeIndex);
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
      onScoreSaved(updated, engine.score > prevBest);
    }
  }

  function showOverOverlay() {
    overTitleEl.textContent = engine.playerWon ? "勝利！霓虹稱霸" : "惜敗！再拚一局";
    overStatsEl.textContent = `比分 ${engine.playerGoals} : ${engine.aiGoals} · 分數 ${engine.score} · 最高連擊 ${engine.bestRally}`;
    syncModeButtons();
    overOverlay.classList.remove("hidden");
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
    pauseOverlay.classList.add("hidden");
    overOverlay.classList.add("hidden");
    releasePointer();
    hitStopSec = 0;
    goalFlashSec = 0;
    for (let i = 0; i < MAX_SPARKS; i++) spLife[i] = 0;
    engine.reset((Date.now() & 0xfffffff) ^ 0x73c9e1, newModeIndex);
    syncModeButtons();
    syncHud();
    lastTs = performance.now();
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

  function clientToWorldX(clientX) {
    const rect = canvas.getBoundingClientRect();
    return (clientX - rect.left - offsetX) / scale;
  }

  function clientToWorldY(clientY) {
    const rect = canvas.getBoundingClientRect();
    return (clientY - rect.top - offsetY) / scale;
  }

  function resize() {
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

    const wx = clientToWorldX(e.clientX);
    const wy = clientToWorldY(e.clientY);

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
    const wx = clientToWorldX(e.clientX);
    const wy = clientToWorldY(e.clientY);
    engine.setPlayerTarget(
      dragStartStrikerX + (wx - dragAnchorWorldX),
      dragStartStrikerY + (wy - dragAnchorWorldY)
    );
  }

  function handlePointerEnd(e) {
    if (e.pointerId === activePointerId) {
      releasePointer();
    }
  }

  function handleKeyDown(e) {
    if (destroyed) return;
    if (e.code === "Escape" || e.code === "KeyP") {
      e.preventDefault();
      if (engine.status === STATUS_PLAY) pauseGame();
      else if (engine.status === STATUS_PAUSED) resumeGame();
      return;
    }
    if (engine.status !== STATUS_PLAY) return;

    if (e.code === "ArrowLeft" || e.code === "KeyA") {
      keyLeft = true;
      audio?.unlock?.();
      engine.wakeStart();
    } else if (e.code === "ArrowRight" || e.code === "KeyD") {
      keyRight = true;
      audio?.unlock?.();
      engine.wakeStart();
    } else if (e.code === "ArrowUp" || e.code === "KeyW") {
      keyUp = true;
      audio?.unlock?.();
      engine.wakeStart();
    } else if (e.code === "ArrowDown" || e.code === "KeyS") {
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
      restartGame(idx);
      return;
    }

    const btn = e.target?.closest?.("[data-action]");
    if (!btn) return;
    btn.blur?.();
    const action = btn.getAttribute("data-action");
    if (action === "exit") {
      onExit?.();
    } else if (action === "resume") {
      resumeGame();
    } else if (action === "restart") {
      restartGame(engine.modeIndex);
    }
  }

  function processEvents(nowMs) {
    const settings = getSettings?.() || {};
    const comfort = Boolean(settings.comfortMode);

    for (let i = 0; i < engine.eventCount; i++) {
      const evt = engine.events[i];
      if (evt === EVT_SMASH_HIT) {
        if (nowMs - lastHitAudioMs >= HIT_AUDIO_MS) {
          lastHitAudioMs = nowMs;
          const note = PENTATONIC[Math.min(engine.rally, PENTATONIC.length - 1)];
          audio?.playTone?.({
            freq: midiToFreq(note + 12),
            duration: 0.1,
            type: "triangle",
            volume: 0.18,
          });
        }
        hitStopSec = comfort ? 0.014 : 0.028;
        feel.addShake(0.40, comfort);
        spawnSparks(engine.lastHitX, engine.lastHitY, 12, 0, 1.35);
      } else if (evt === EVT_PLAYER_HIT) {
        if (nowMs - lastHitAudioMs >= HIT_AUDIO_MS) {
          lastHitAudioMs = nowMs;
          const note = PENTATONIC[Math.min(engine.rally, PENTATONIC.length - 1)];
          audio?.playTone?.({
            freq: midiToFreq(note),
            duration: 0.08,
            type: "sine",
            volume: 0.14,
          });
        }
        spawnSparks(engine.lastHitX, engine.lastHitY, 7, 1, 1.0);
      } else if (evt === EVT_AI_HIT) {
        if (nowMs - lastHitAudioMs >= HIT_AUDIO_MS) {
          lastHitAudioMs = nowMs;
          audio?.playTone?.({
            freq: midiToFreq(55),
            duration: 0.07,
            type: "triangle",
            volume: 0.11,
          });
        }
        spawnSparks(engine.lastHitX, engine.lastHitY, 6, 2, 0.9);
      } else if (evt === EVT_WALL_HIT) {
        if (nowMs - lastWallAudioMs >= WALL_AUDIO_MS) {
          lastWallAudioMs = nowMs;
          audio?.playTone?.({
            freq: 290,
            duration: 0.04,
            type: "sine",
            volume: 0.07,
          });
        }
        spawnSparks(engine.lastHitX, engine.lastHitY, 4, 0, 0.7);
      } else if (evt === EVT_PLAYER_GOAL) {
        audio?.playChord?.(CHORD_GOAL.map(midiToFreq), { duration: 0.24, volume: 0.16 });
        feel.addShake(0.55, comfort);
        goalFlashSec = 0.25;
        goalFlashColor = 1;
        spawnSparks(RINK_CENTER_X, RINK_TOP + 12, 16, 1, 1.5);
      } else if (evt === EVT_AI_GOAL) {
        audio?.playTone?.({ freq: 185, duration: 0.22, type: "sawtooth", volume: 0.14 });
        feel.addShake(0.55, comfort);
        goalFlashSec = 0.25;
        goalFlashColor = 2;
        spawnSparks(RINK_CENTER_X, RINK_BOTTOM - 12, 14, 2, 1.4);
      } else if (evt === EVT_MATCH_WIN) {
        audio?.playChord?.(CHORD_WIN.map(midiToFreq), { duration: 0.42, volume: 0.18 });
        persistScore();
        showOverOverlay();
      } else if (evt === EVT_MATCH_LOSE) {
        audio?.playChord?.(CHORD_LOSE.map(midiToFreq), { duration: 0.35, volume: 0.16 });
        persistScore();
        showOverOverlay();
      }
    }
  }

  function render(dt, settings) {
    const comfort = Boolean(settings.comfortMode);
    const theme = comfort ? COMFORT_THEME : VIVID_THEME;

    feel.step(dt, Boolean(getSettings?.().comfortMode));
    const shake = { x: feel.shakeX, y: feel.shakeY };

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = theme.bgTop;
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.translate(offsetX + shake.x * scale, offsetY + shake.y * scale);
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
      ctx.globalAlpha = Math.min(0.22, goalFlashSec * 0.85);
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
    ctx.setLineDash([7, 6]);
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

    // Puck trail (zero-GC ring buffer)
    if (engine.trailLen > 1 && engine.serveTimer <= 0) {
      for (let i = 0; i < engine.trailLen; i++) {
        const idx = (engine.trailHead - engine.trailLen + i + TRAIL_CAP) % TRAIL_CAP;
        const t = (i + 1) / engine.trailLen;
        ctx.save();
        ctx.globalAlpha = t * (comfort ? 0.24 : 0.36);
        ctx.fillStyle = theme.puckFill;
        ctx.beginPath();
        ctx.arc(engine.trailX[idx], engine.trailY[idx], PUCK_R * (0.45 + t * 0.45), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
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

    // Hit sparks
    for (let i = 0; i < MAX_SPARKS; i++) {
      if (spLife[i] <= 0) continue;
      spLife[i] -= dt;
      spX[i] += spVx[i] * dt;
      spY[i] += spVy[i] * dt;
      const alpha = Math.max(0, spLife[i] * 3.1);
      ctx.save();
      ctx.globalAlpha = comfort ? alpha * 0.65 : alpha;
      ctx.fillStyle =
        spColor[i] === 1 ? theme.playerOuter : spColor[i] === 2 ? theme.aiOuter : theme.puckFill;
      ctx.fillRect(spX[i] - 2.5, spY[i] - 2.5, 5, 5);
      ctx.restore();
    }

    // Pre-start 3-second zero-text cue
    if (!engine.started && engine.status === STATUS_PLAY) {
      ctx.fillStyle = theme.textSub;
      ctx.font = "600 14px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("拖曳下方半場或按方向鍵開球", RINK_CENTER_X, RINK_MID_Y + 74);
    }

    ctx.restore();
  }

  function frame(ts) {
    if (destroyed) return;
    rafId = requestAnimationFrame(frame);

    const rawDt = lastTs > 0 ? Math.min(0.05, Math.max(0, (ts - lastTs) / 1000)) : 1 / 60;
    lastTs = ts;

    if (goalFlashSec > 0) goalFlashSec = Math.max(0, goalFlashSec - rawDt);

    if (engine.status === STATUS_PLAY) {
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
      destroyed = true;
      cancelAnimationFrame(rafId);
      releasePointer();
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
      container.innerHTML = "";
    },
  };
}
