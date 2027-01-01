/**
 * Dream 2.0 — NEON PINBALL Cartridge (Dual-Flipper Neon Arcade Pinball)
 * Zero external dependencies, portrait-optimized 360x640 logical arena (TABLE_TOP = 172 >= 166 safe zone),
 * giant left/right half-screen multi-touch flipper zones (180x468px >> 44px WCAG 2.2 AAA) + Left/Right/A/D/Z/M keys,
 * comfortMode low-glare palette + dual visual coding (bumper value labels, solid walls vs dashed drain, lit target stars),
 * >= 45ms throttled pentatonic bumper audio + 4-voice cap protection,
 * and strict Test 58 real-time auto-pause (visibilitychange + window.blur idempotent pause,
 * never auto-resumes on window regain, 180ms resume guard).
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  TABLE_LEFT,
  TABLE_RIGHT,
  TABLE_TOP,
  TABLE_BOTTOM,
  TABLE_CX,
  BALL_R,
  FLIP_R,
  FLIP_LEN,
  LEFT_PIVOT_X,
  RIGHT_PIVOT_X,
  FLIP_PIVOT_Y,
  TRAIL_CAP,
  WALL_SEGMENTS,
  SLING_SEGMENTS,
  BUMPERS,
  TARGETS,
  STATUS_PLAY,
  STATUS_PAUSED,
  STATUS_OVER,
  EVT_BUMPER,
  EVT_SLINGSHOT,
  EVT_TARGET,
  EVT_BANK_CLEAR,
  EVT_FLIP_HIT,
  EVT_WALL,
  EVT_DRAIN,
  EVT_GAME_OVER,
  EVT_LAUNCH,
  NeonPinballEngine,
} from "./engine.js";

const PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
const CHORD_BANK = [60, 64, 67, 72, 76];
const CHORD_OVER = [52, 55, 58];
const BUMPER_LABELS = ["100", "100", "★150"];
const TARGET_LABELS = ["1", "2", "3"];
const MULT_LABELS = ["", "×1", "×2", "×3", "×4", "×5"];

const RESUME_GUARD_MS = 180;
const BUMPER_AUDIO_MS = 45;
const WALL_AUDIO_MS = 55;
const DRAIN_DASH = Object.freeze([6, 6]);

const VIVID_THEME = {
  bgTop: "#060a17",
  bgBottom: "#0f172a",
  tableFill: "rgba(15, 23, 42, 0.88)",
  wall: "#38bdf8",
  sling: "#f472b6",
  slingFlash: "#ffffff",
  bumper: "#a78bfa",
  bumperCenter: "#f59e0b",
  bumperFlash: "#ffffff",
  targetOff: "rgba(148, 163, 184, 0.28)",
  targetOn: "#34d399",
  flipper: "#22d3ee",
  flipperActive: "#fde047",
  ball: "#fde047",
  ballCore: "#ffffff",
  drain: "#fb7185",
  floorText: "rgba(56, 189, 248, 0.14)",
  textSub: "rgba(203, 213, 225, 0.86)",
};

const COMFORT_THEME = {
  bgTop: "#131722",
  bgBottom: "#1b2231",
  tableFill: "rgba(23, 30, 44, 0.9)",
  wall: "#6e9eb8",
  sling: "#b57698",
  slingFlash: "#e2e8f0",
  bumper: "#8f82bf",
  bumperCenter: "#c7a454",
  bumperFlash: "#e2e8f0",
  targetOff: "rgba(148, 163, 184, 0.22)",
  targetOn: "#64ad90",
  flipper: "#62aec7",
  flipperActive: "#d6be6b",
  ball: "#d6be6b",
  ballCore: "#f8fafc",
  drain: "#c97482",
  floorText: "rgba(110, 158, 184, 0.16)",
  textSub: "rgba(203, 213, 225, 0.72)",
};

export function mountNeonPinball(container, { audio, getSettings, onExit, onScoreSaved, dailySeed = null }) {
  container.innerHTML = "";
  container.className = "bd-stage";

  const hasDailySeed = dailySeed != null && Number.isFinite(Number(dailySeed));
  const activeDailySeed = hasDailySeed ? ((((Number(dailySeed) >>> 0) ^ 0x517cc1b7) >>> 0) || 1) : 0;

  function resolveRunSeed(salt) {
    if (hasDailySeed) return activeDailySeed;
    return (((Date.now() & 0xfffffff) ^ salt) >>> 0) || 1;
  }

  const canvas = document.createElement("canvas");
  canvas.className = "bd-canvas";
  canvas.style.touchAction = "none";
  canvas.setAttribute("aria-label", "霓虹彈珠台 NEON PINBALL 遊戲舞台");
  container.appendChild(canvas);

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <div class="bd-hud-left">
      <button type="button" class="bd-btn-icon" data-action="exit" data-ui-control="1" aria-label="返回大廳">←</button>
      <div class="bd-stat">
        <span class="bd-label">倍率</span>
        <strong class="bd-val" data-field="mult">×1</strong>
      </div>
    </div>
    <div class="bd-hud-center">
      <div class="bd-stat">
        <span class="bd-label">分數</span>
        <strong class="bd-val" data-field="score">0</strong>
      </div>
      <div class="bd-stat">
        <span class="bd-label">球數</span>
        <strong class="bd-val" data-field="balls">3</strong>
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
  pauseOverlay.setAttribute("aria-labelledby", "npPauseTitle");
  pauseOverlay.innerHTML = `
    <div class="bd-card" data-ui-control="1">
      <h2 id="npPauseTitle">已暫停</h2>
      <p class="bd-sub">點擊繼續恢復彈珠台${hasDailySeed ? " · 每日同盤" : ""}</p>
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
  overOverlay.setAttribute("aria-labelledby", "npOverTitle");
  overOverlay.innerHTML = `
    <div class="bd-card" data-ui-control="1">
      <h2 id="npOverTitle" data-field="overTitle">三球結算</h2>
      <p class="bd-sub" data-field="overStats">分數 0 · 最高連擊 0</p>
      <div class="bd-actions">
        <button type="button" class="bd-btn-primary" data-action="restart" data-ui-control="1">再戰一局</button>
        <button type="button" class="bd-btn-ghost" data-action="exit" data-ui-control="1">返回大廳</button>
      </div>
    </div>
  `;
  container.appendChild(overOverlay);

  const multEl = hud.querySelector('[data-field="mult"]');
  const scoreEl = hud.querySelector('[data-field="score"]');
  const ballsEl = hud.querySelector('[data-field="balls"]');
  const bestEl = hud.querySelector('[data-field="best"]');
  const overTitleEl = overOverlay.querySelector('[data-field="overTitle"]');
  const overStatsEl = overOverlay.querySelector('[data-field="overStats"]');

  const ctx = canvas.getContext("2d");
  const feel = new FeelKit();

  const saved = loadState().records?.["neon-pinball"];
  let bestScore = Math.max(0, Number(saved?.bestScore || 0));

  const engine = new NeonPinballEngine(resolveRunSeed(0x62b4d9));

  // Zero-GC multi-touch pointer tracker (up to 8 concurrent fingers)
  const MAX_PTRS = 8;
  const ptrId = new Int32Array(MAX_PTRS).fill(-1);
  const ptrSide = new Uint8Array(MAX_PTRS); // 1=left, 2=right

  // Zero-GC hit sparks
  const MAX_SPARKS = 24;
  const spX = new Float32Array(MAX_SPARKS);
  const spY = new Float32Array(MAX_SPARKS);
  const spVx = new Float32Array(MAX_SPARKS);
  const spVy = new Float32Array(MAX_SPARKS);
  const spLife = new Float32Array(MAX_SPARKS);
  const spColor = new Uint8Array(MAX_SPARKS);
  let spCursor = 0;

  let dpr = 1;
  let viewW = WORLD_W;
  let viewH = WORLD_H;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let canvasRect = null;
  let bgGrad = null;
  let bgGradComfort = null;

  let keyLeft = false;
  let keyRight = false;

  let pausedAtMs = 0;
  let resumeGuardUntilMs = 0;
  let lastBumperAudioMs = 0;
  let lastSlingAudioMs = 0;
  let lastFlipAudioMs = 0;
  let lastWallAudioMs = 0;
  let resultSaved = false;
  let lastIsNewBest = false;

  let lastMultText = "";
  let lastScoreText = "";
  let lastBallsText = "";
  let lastBestText = "";

  let rafId = 0;
  let lastTs = 0;
  let destroyed = false;

  function spawnSparks(x, y, count, colorIdx) {
    for (let i = 0; i < count; i++) {
      const idx = spCursor;
      spCursor = (spCursor + 1) % MAX_SPARKS;
      const ang = (Math.PI * 2 * i) / count + (idx & 3) * 0.21;
      const spd = 85 + ((idx * 31) % 130);
      spX[idx] = x;
      spY[idx] = y;
      spVx[idx] = Math.cos(ang) * spd;
      spVy[idx] = Math.sin(ang) * spd;
      spLife[idx] = 0.26 + ((idx & 3) * 0.04);
      spColor[idx] = colorIdx;
    }
  }

  function syncFlipperInputs() {
    let pLeft = false;
    let pRight = false;
    for (let i = 0; i < MAX_PTRS; i++) {
      if (ptrId[i] !== -1) {
        if (ptrSide[i] === 1) pLeft = true;
        else if (ptrSide[i] === 2) pRight = true;
      }
    }
    engine.setFlippers(pLeft || keyLeft, pRight || keyRight);
  }

  function clearAllPointers() {
    for (let i = 0; i < MAX_PTRS; i++) {
      if (ptrId[i] !== -1) {
        try {
          if (canvas.hasPointerCapture?.(ptrId[i])) {
            canvas.releasePointerCapture(ptrId[i]);
          }
        } catch {
          // Ignore synthetic pointer capture cleanup
        }
        ptrId[i] = -1;
        ptrSide[i] = 0;
      }
    }
    syncFlipperInputs();
  }

  function syncHud() {
    const mTxt = MULT_LABELS[engine.multiplier] || `×${engine.multiplier}`;
    const sTxt = `${engine.score}`;
    const bTxt = `${Math.max(0, engine.ballsLeft)}`;
    const hiTxt = `${Math.max(bestScore, engine.score)}`;

    if (mTxt !== lastMultText) {
      multEl.textContent = mTxt;
      lastMultText = mTxt;
    }
    if (sTxt !== lastScoreText) {
      scoreEl.textContent = sTxt;
      lastScoreText = sTxt;
    }
    if (bTxt !== lastBallsText) {
      ballsEl.textContent = bTxt;
      lastBallsText = bTxt;
    }
    if (hiTxt !== lastBestText) {
      bestEl.textContent = hiTxt;
      lastBestText = hiTxt;
    }
  }

  function persistScore() {
    if (resultSaved || engine.score <= 0) return;
    resultSaved = true;
    const prevBest = bestScore;
    if (engine.score > bestScore) bestScore = engine.score;
    const updated = recordGameResult("neon-pinball", {
      score: engine.score,
      combo: engine.bestCombo,
      rank: engine.getRank(),
      accuracy: engine.getAccuracy(),
    });
    lastIsNewBest = Boolean(updated?.isNewBest ?? engine.score > prevBest);
    if (typeof onScoreSaved === "function") {
      onScoreSaved(updated, lastIsNewBest);
    }
  }

  function showOverOverlay() {
    const dailySuffix = hasDailySeed ? " · 每日同盤" : "";
    overTitleEl.textContent = lastIsNewBest ? "新紀錄！彈珠大師" : "三球結算";
    overStatsEl.textContent = `分數 ${engine.score} · 最高連擊 ${engine.bestCombo} · 清檯 ${engine.banksCleared} 次${dailySuffix}`;
    overOverlay.classList.remove("hidden");
    overOverlay.querySelector(".bd-btn-primary")?.focus?.({ preventScroll: true });
  }

  function pauseGame() {
    if (destroyed || engine.status !== STATUS_PLAY) return;
    if (!engine.setPaused(true)) return;
    pausedAtMs = performance.now();
    keyLeft = false;
    keyRight = false;
    clearAllPointers();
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

  function restartGame() {
    persistScore();
    resultSaved = false;
    lastIsNewBest = false;
    keyLeft = false;
    keyRight = false;
    pauseOverlay.classList.add("hidden");
    overOverlay.classList.add("hidden");
    clearAllPointers();
    feel.reset();
    for (let i = 0; i < MAX_SPARKS; i++) spLife[i] = 0;
    engine.reset(resolveRunSeed(0x84d1f3));
    syncHud();
    lastTs = performance.now();
  }

  function clientToWorldX(clientX) {
    const rect = canvasRect || (canvasRect = canvas.getBoundingClientRect());
    return (clientX - rect.left - offsetX) / scale;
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
    canvasRect = canvas.getBoundingClientRect();
  }

  function handlePointerDown(e) {
    if (destroyed || engine.status !== STATUS_PLAY) return;
    if (performance.now() < resumeGuardUntilMs) return;
    if (e.target && e.target.closest?.('[data-ui-control="1"]')) return;

    audio?.unlock?.();
    engine.wakeStart();

    canvasRect = canvas.getBoundingClientRect();
    const wx = clientToWorldX(e.clientX);
    const side = wx < TABLE_CX ? 1 : 2;
    for (let i = 0; i < MAX_PTRS; i++) {
      if (ptrId[i] === -1 || ptrId[i] === e.pointerId) {
        ptrId[i] = e.pointerId;
        ptrSide[i] = side;
        try {
          canvas.setPointerCapture?.(e.pointerId);
        } catch {
          // Ignore synthetic pointer events
        }
        break;
      }
    }
    syncFlipperInputs();
  }

  function handlePointerEnd(e) {
    let changed = false;
    for (let i = 0; i < MAX_PTRS; i++) {
      if (ptrId[i] === e.pointerId) {
        ptrId[i] = -1;
        ptrSide[i] = 0;
        changed = true;
      }
    }
    if (changed) syncFlipperInputs();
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
      restartGame();
      return;
    }
    if (engine.status === STATUS_OVER && (e.code === "Space" || e.code === "Enter")) {
      if (e.repeat || isButtonFocus) return;
      e.preventDefault();
      restartGame();
      return;
    }
    if (engine.status !== STATUS_PLAY) return;

    if (e.code === "ArrowLeft" || e.code === "KeyA" || e.code === "KeyZ") {
      if (e.code === "ArrowLeft") e.preventDefault();
      keyLeft = true;
      audio?.unlock?.();
      engine.wakeStart();
      syncFlipperInputs();
    } else if (e.code === "ArrowRight" || e.code === "KeyD" || e.code === "KeyM" || e.code === "Slash") {
      if (e.code === "ArrowRight") e.preventDefault();
      keyRight = true;
      audio?.unlock?.();
      engine.wakeStart();
      syncFlipperInputs();
    } else if (e.code === "Space") {
      if (e.repeat || isButtonFocus) return;
      e.preventDefault();
      audio?.unlock?.();
      engine.wakeStart();
    }
  }

  function handleKeyUp(e) {
    if (e.code === "ArrowLeft" || e.code === "KeyA" || e.code === "KeyZ") {
      keyLeft = false;
      syncFlipperInputs();
    } else if (e.code === "ArrowRight" || e.code === "KeyD" || e.code === "KeyM" || e.code === "Slash") {
      keyRight = false;
      syncFlipperInputs();
    }
  }

  function handleVisibilityChange() {
    if (document.hidden) pauseGame();
  }

  function handleWindowBlur() {
    pauseGame();
  }

  function handleClick(e) {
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
      restartGame();
    }
  }

  function processEvents(nowMs) {
    const settings = getSettings?.() || {};
    const comfort = Boolean(settings.comfortMode);
    const audioNow = audio?.currentTime ?? audio?.ctx?.currentTime ?? 0;
    const gainScale = comfort ? 0.78 : 1;

    for (let i = 0; i < engine.eventCount; i++) {
      const evt = engine.events[i];
      if (evt === EVT_BUMPER) {
        if (nowMs - lastBumperAudioMs >= BUMPER_AUDIO_MS) {
          lastBumperAudioMs = nowMs;
          const note = PENTATONIC[Math.min(engine.combo, PENTATONIC.length - 1)];
          audio?.playLead?.(audioNow, note, 0.09, 0.16 * gainScale);
        }
        feel.addShake(0.32, comfort);
        spawnSparks(engine.lastHitX, engine.lastHitY, 8, 1);
      } else if (evt === EVT_SLINGSHOT) {
        if (nowMs - lastSlingAudioMs >= BUMPER_AUDIO_MS) {
          lastSlingAudioMs = nowMs;
          audio?.playLead?.(audioNow, 67, 0.07, 0.13 * gainScale);
        }
        feel.addShake(0.26, comfort);
        spawnSparks(engine.lastHitX, engine.lastHitY, 6, 2);
      } else if (evt === EVT_TARGET) {
        audio?.playLead?.(audioNow, 72 + engine.multiplier * 2, 0.1, 0.15 * gainScale);
        spawnSparks(engine.lastHitX, engine.lastHitY, 7, 0);
      } else if (evt === EVT_BANK_CLEAR) {
        audio?.playChord?.(audioNow, CHORD_BANK, 0.3, 0.18 * gainScale, true);
        feel.addShake(0.42, comfort);
        spawnSparks(TABLE_CX, 210, 14, 0);
      } else if (evt === EVT_FLIP_HIT) {
        if (nowMs - lastFlipAudioMs >= BUMPER_AUDIO_MS) {
          lastFlipAudioMs = nowMs;
          audio?.playLead?.(audioNow, 58, 0.06, 0.13 * gainScale);
        }
        spawnSparks(engine.lastHitX, engine.lastHitY, 5, 0);
      } else if (evt === EVT_WALL) {
        if (nowMs - lastWallAudioMs >= WALL_AUDIO_MS) {
          lastWallAudioMs = nowMs;
          audio?.playUiClick?.(195);
        }
      } else if (evt === EVT_LAUNCH) {
        audio?.playLead?.(audioNow, 64, 0.12, 0.12 * gainScale);
      } else if (evt === EVT_DRAIN) {
        audio?.playBass?.(audioNow, 51, 0.22, 0.14 * gainScale);
        feel.addShake(0.42, comfort);
      } else if (evt === EVT_GAME_OVER) {
        audio?.playChord?.(audioNow, CHORD_OVER, 0.36, 0.16 * gainScale, true);
        persistScore();
        showOverOverlay();
      }
    }
  }

  function drawFlipper(px, py, angle, active, theme) {
    const ex = px + Math.cos(angle) * FLIP_LEN;
    const ey = py + Math.sin(angle) * FLIP_LEN;
    ctx.lineCap = "round";
    ctx.strokeStyle = active ? theme.flipperActive : theme.flipper;
    ctx.lineWidth = FLIP_R * 2;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    // Pivot cap (dual-coded visual anchor)
    ctx.fillStyle = theme.ballCore;
    ctx.beginPath();
    ctx.arc(px, py, 4, 0, Math.PI * 2);
    ctx.fill();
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

    ctx.fillStyle = comfort ? bgGradComfort : bgGrad;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Table surface
    ctx.fillStyle = theme.tableFill;
    ctx.beginPath();
    ctx.moveTo(TABLE_LEFT + 52, TABLE_TOP);
    ctx.lineTo(TABLE_RIGHT - 52, TABLE_TOP);
    ctx.lineTo(TABLE_RIGHT, TABLE_TOP + 52);
    ctx.lineTo(TABLE_RIGHT, TABLE_BOTTOM);
    ctx.lineTo(TABLE_LEFT, TABLE_BOTTOM);
    ctx.lineTo(TABLE_LEFT, TABLE_TOP + 52);
    ctx.closePath();
    ctx.fill();

    // Subtle floor multiplier watermark
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "800 64px system-ui, -apple-system, sans-serif";
    ctx.fillStyle = theme.floorText;
    ctx.fillText(MULT_LABELS[engine.multiplier] || "×1", TABLE_CX, 446);
    ctx.restore();

    // Solid table walls
    ctx.strokeStyle = theme.wall;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    for (let i = 0; i < WALL_SEGMENTS.length; i++) {
      const w = WALL_SEGMENTS[i];
      ctx.beginPath();
      ctx.moveTo(w[0], w[1]);
      ctx.lineTo(w[2], w[3]);
      ctx.stroke();
    }

    // Dashed drain line (dual visual coding: solid walls vs dashed drain)
    ctx.save();
    ctx.setLineDash(DRAIN_DASH);
    ctx.strokeStyle = theme.drain;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(LEFT_PIVOT_X + 18, TABLE_BOTTOM - 4);
    ctx.lineTo(RIGHT_PIVOT_X - 18, TABLE_BOTTOM - 4);
    ctx.stroke();
    ctx.restore();

    // Slingshots
    for (let i = 0; i < SLING_SEGMENTS.length; i++) {
      const s = SLING_SEGMENTS[i];
      ctx.strokeStyle = engine.slingFlash[i] > 0.2 ? theme.slingFlash : theme.sling;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(s[0], s[1]);
      ctx.lineTo(s[2], s[3]);
      ctx.stroke();
    }

    // 3 Top Drop-Target Sensors (dual-coded: hollow vs solid star + number)
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "700 11px system-ui, -apple-system, sans-serif";
    for (let i = 0; i < TARGETS.length; i++) {
      const t = TARGETS[i];
      const lit = engine.targetLit[i] === 1;
      ctx.fillStyle = lit ? theme.targetOn : theme.targetOff;
      ctx.beginPath();
      ctx.arc(t[0], t[1], t[2], 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = lit ? theme.ballCore : theme.wall;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = lit ? theme.bgTop : theme.textSub;
      ctx.fillText(TARGET_LABELS[i], t[0], t[1] + 0.5);
    }

    // 3 Circular Bumpers (dual-coded: ring + point label)
    ctx.font = "800 11px system-ui, -apple-system, sans-serif";
    for (let i = 0; i < BUMPERS.length; i++) {
      const b = BUMPERS[i];
      const fl = engine.bumperFlash[i];
      const rDraw = b[2] + fl * 3.5;
      ctx.fillStyle = fl > 0.25 ? theme.bumperFlash : i === 2 ? theme.bumperCenter : theme.bumper;
      ctx.beginPath();
      ctx.arc(b[0], b[1], rDraw, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = theme.ballCore;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(b[0], b[1], rDraw - 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = theme.bgTop;
      ctx.fillText(BUMPER_LABELS[i], b[0], b[1] + 0.5);
    }

    // Dual Capsule Flippers
    drawFlipper(LEFT_PIVOT_X, FLIP_PIVOT_Y, engine.leftAngle, engine.leftHeld, theme);
    drawFlipper(RIGHT_PIVOT_X, FLIP_PIVOT_Y, engine.rightAngle, engine.rightHeld, theme);

    // Ball trail
    if (engine.trailLen > 1 && engine.serveTimer <= 0) {
      for (let i = 0; i < engine.trailLen; i++) {
        const idx = (engine.trailHead - engine.trailLen + i + TRAIL_CAP) % TRAIL_CAP;
        const frac = (i + 1) / engine.trailLen;
        ctx.save();
        ctx.globalAlpha = frac * (comfort ? 0.22 : 0.34);
        ctx.fillStyle = theme.ball;
        ctx.beginPath();
        ctx.arc(engine.trailX[idx], engine.trailY[idx], BALL_R * (0.4 + frac * 0.5), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Ball
    if (engine.serveTimer <= 0) {
      ctx.fillStyle = theme.ball;
      ctx.beginPath();
      ctx.arc(engine.ballX, engine.ballY, BALL_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = theme.ballCore;
      ctx.beginPath();
      ctx.arc(engine.ballX - 2.5, engine.ballY - 2.5, BALL_R * 0.38, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hit sparks
    for (let i = 0; i < MAX_SPARKS; i++) {
      if (spLife[i] <= 0) continue;
      if (isPlaying) {
        spLife[i] -= dt;
        spX[i] += spVx[i] * dt;
        spY[i] += spVy[i] * dt;
      }
      const alpha = Math.max(0, spLife[i] * 3.2);
      ctx.save();
      ctx.globalAlpha = comfort ? alpha * 0.6 : alpha;
      ctx.fillStyle = spColor[i] === 1 ? theme.bumper : spColor[i] === 2 ? theme.sling : theme.ball;
      ctx.fillRect(spX[i] - 2.5, spY[i] - 2.5, 5, 5);
      ctx.restore();
    }

    // Subtle L / R touch zone cues at bottom corners before start
    if (!engine.started && engine.status === STATUS_PLAY) {
      ctx.fillStyle = theme.textSub;
      ctx.font = "600 13px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(hasDailySeed ? "每日同盤 · 點按左／右半屏或方向鍵擊發擋板" : "點按左／右半屏或方向鍵擊發擋板", TABLE_CX, 496);
    }

    ctx.restore();
  }

  function frame(ts) {
    if (destroyed) return;
    rafId = requestAnimationFrame(frame);

    const rawDt = lastTs > 0 ? Math.min(0.05, Math.max(0, (ts - lastTs) / 1000)) : 1 / 60;
    lastTs = ts;

    if (engine.status === STATUS_PLAY) {
      engine.step(rawDt);
      processEvents(ts);
      syncHud();
    }

    render(rawDt, getSettings?.() || {});
  }

  resize();
  syncHud();

  canvas.addEventListener("pointerdown", handlePointerDown);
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
      cancelAnimationFrame(rafId);
      clearAllPointers();
      persistScore();
      canvas.removeEventListener("pointerdown", handlePointerDown);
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
