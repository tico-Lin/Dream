/**
 * Dream 2.0 — NEON DART Cartridge (One-Tap Rotating Wheel Arcade)
 * Zero external dependencies, portrait-optimized 360x640 arena (top rim + darts y >= 198 >= 166 safe zone),
 * single-pointer anti-double-fire touch guard, deterministic dailySeed support,
 * dual-coded obstacle vs player darts, comfortMode low-glare palette + 0.78 audio gain,
 * zero-GC wheel shatter shards + split-throttle A-minor pentatonic harmonics,
 * and strict Test 58 real-time auto-pause (visibilitychange + window.blur, never auto-resume on focus, 180ms guard).
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  WHEEL_X,
  WHEEL_Y,
  WHEEL_R,
  DART_LEN,
  LAUNCH_Y,
  STATUS_PLAY,
  STATUS_PAUSED,
  STATUS_OVER,
  EVT_LAUNCH,
  EVT_EMBED,
  EVT_STAGE_CLEAR,
  EVT_CLASH,
  NeonDartEngine,
} from "./engine.js";

const PENTATONIC = [69, 72, 74, 76, 79, 81, 84, 86, 88];
const CHORD_SHATTER = [69, 72, 76, 81];
const CHORD_CLASH = [57, 60, 63];
const AUDIO_THROTTLE_MS = 40;
const RESUME_GUARD_MS = 180;
const GUIDE_LINE_DASH = Object.freeze([4, 6]);
const EMPTY_DASH = Object.freeze([]);

const VIVID_THEME = {
  bgTop: "#070b18",
  bgBottom: "#101a33",
  wheelFill: "#16213e",
  wheelRing: "#38bdf8",
  wheelAccent: "#a78bfa",
  wheelCore: "#0f172a",
  playerDart: "#22d3ee",
  playerPommel: "#a78bfa",
  obstacleDart: "#fb923c",
  obstaclePommel: "#f43f5e",
  pipActive: "#22d3ee",
  pipSpent: "rgba(148, 163, 184, 0.25)",
  spark: "#fde047",
  textMain: "#f8fafc",
  textSub: "rgba(203, 213, 225, 0.82)",
};

const COMFORT_THEME = {
  bgTop: "#131722",
  bgBottom: "#1b2231",
  wheelFill: "#1f293d",
  wheelRing: "#62aec7",
  wheelAccent: "#9284bf",
  wheelCore: "#151c29",
  playerDart: "#62aec7",
  playerPommel: "#9284bf",
  obstacleDart: "#c99263",
  obstaclePommel: "#c47884",
  pipActive: "#62aec7",
  pipSpent: "rgba(148, 163, 184, 0.22)",
  spark: "#d6be6b",
  textMain: "#e2e8f0",
  textSub: "rgba(203, 213, 225, 0.7)",
};

function drawDartShape(ctx, isPlayer, theme) {
  // Drawn pointing UP along -Y, tip at (0, 0), tail at (0, +DART_LEN)
  const bodyColor = isPlayer ? theme.playerDart : theme.obstacleDart;
  const pommelColor = isPlayer ? theme.playerPommel : theme.obstaclePommel;

  // Blade
  ctx.fillStyle = bodyColor;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(4.2, 13);
  ctx.lineTo(2.4, DART_LEN - 9);
  ctx.lineTo(-2.4, DART_LEN - 9);
  ctx.lineTo(-4.2, 13);
  ctx.closePath();
  ctx.fill();

  // Dual-coded pommel: player = chevron wing, obstacle = wide diamond ring
  ctx.fillStyle = pommelColor;
  ctx.beginPath();
  if (isPlayer) {
    ctx.moveTo(0, DART_LEN - 12);
    ctx.lineTo(7, DART_LEN);
    ctx.lineTo(0, DART_LEN - 4);
    ctx.lineTo(-7, DART_LEN);
  } else {
    ctx.moveTo(0, DART_LEN - 13);
    ctx.lineTo(6.5, DART_LEN - 6);
    ctx.lineTo(0, DART_LEN + 1);
    ctx.lineTo(-6.5, DART_LEN - 6);
  }
  ctx.closePath();
  ctx.fill();
}

export function mountNeonDart(container, { audio, getSettings, onExit, onScoreSaved, dailySeed = null }) {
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
  canvas.setAttribute("aria-label", "光輪飛刃 NEON DART 遊戲舞台");
  container.appendChild(canvas);

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <div class="bd-hud-left">
      <button type="button" class="bd-btn-icon" data-action="exit" data-ui-control="1" aria-label="返回大廳">←</button>
      <div class="bd-stat">
        <span class="bd-label">關卡</span>
        <strong class="bd-val" data-field="stage">1</strong>
      </div>
    </div>
    <div class="bd-hud-center">
      <div class="bd-stat">
        <span class="bd-label">分數</span>
        <strong class="bd-val" data-field="score">0</strong>
      </div>
      <div class="bd-stat">
        <span class="bd-label">連擊</span>
        <strong class="bd-val" data-field="combo">0</strong>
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

  const overlay = document.createElement("div");
  overlay.className = "bd-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "ndModalTitle");
  overlay.style.display = "none";
  container.appendChild(overlay);

  const stageEl = hud.querySelector('[data-field="stage"]');
  const scoreEl = hud.querySelector('[data-field="score"]');
  const comboEl = hud.querySelector('[data-field="combo"]');
  const bestEl = hud.querySelector('[data-field="best"]');

  const ctx = canvas.getContext("2d");
  const feel = new FeelKit();

  const saved = loadState().records?.["neon-dart"];
  let bestScore = Math.max(0, Number(saved?.bestScore || 0));

  const engine = new NeonDartEngine(resolveRunSeed(0x48b7d3));

  // Zero-GC shard & spark pools
  const MAX_SHARDS = 16;
  const shX = new Float32Array(MAX_SHARDS);
  const shY = new Float32Array(MAX_SHARDS);
  const shVx = new Float32Array(MAX_SHARDS);
  const shVy = new Float32Array(MAX_SHARDS);
  const shRot = new Float32Array(MAX_SHARDS);
  const shVrot = new Float32Array(MAX_SHARDS);
  const shLife = new Float32Array(MAX_SHARDS);

  const MAX_SPARKS = 24;
  const spX = new Float32Array(MAX_SPARKS);
  const spY = new Float32Array(MAX_SPARKS);
  const spVx = new Float32Array(MAX_SPARKS);
  const spVy = new Float32Array(MAX_SPARKS);
  const spLife = new Float32Array(MAX_SPARKS);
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
  let lastLaunchAudioMs = 0;
  let lastEmbedAudioMs = 0;
  let pausedAtMs = 0;
  let resumeGuardUntilMs = 0;
  let resultSaved = false;
  let isNewBestRun = false;

  let lastStageText = "";
  let lastScoreText = "";
  let lastComboText = "";
  let lastBestText = "";

  let rafId = 0;
  let lastTs = 0;
  let destroyed = false;

  function spawnSparks(x, y, count) {
    for (let i = 0; i < count; i++) {
      const idx = spCursor;
      spCursor = (spCursor + 1) % MAX_SPARKS;
      const ang = (Math.PI * 2 * i) / count + (idx & 3) * 0.27;
      const spd = 85 + ((idx * 37) % 130);
      spX[idx] = x;
      spY[idx] = y;
      spVx[idx] = Math.cos(ang) * spd;
      spVy[idx] = Math.sin(ang) * spd;
      spLife[idx] = 0.28;
    }
  }

  function spawnWheelShatter() {
    for (let i = 0; i < MAX_SHARDS; i++) {
      const ang = (Math.PI * 2 * i) / MAX_SHARDS;
      const spd = 140 + (i % 4) * 45;
      shX[i] = WHEEL_X + Math.cos(ang) * (WHEEL_R * 0.55);
      shY[i] = WHEEL_Y + Math.sin(ang) * (WHEEL_R * 0.55);
      shVx[i] = Math.cos(ang) * spd;
      shVy[i] = Math.sin(ang) * spd - 60;
      shRot[i] = ang;
      shVrot[i] = (i % 2 === 0 ? 1 : -1) * (5 + (i % 4));
      shLife[i] = 0.42;
    }
  }

  function syncHud() {
    const stTxt = `${engine.stage}`;
    const scTxt = `${engine.score}`;
    const cbTxt = `${engine.combo}`;
    const bTxt = `${Math.max(bestScore, engine.score)}`;

    if (stTxt !== lastStageText) {
      stageEl.textContent = stTxt;
      lastStageText = stTxt;
    }
    if (scTxt !== lastScoreText) {
      scoreEl.textContent = scTxt;
      lastScoreText = scTxt;
    }
    if (cbTxt !== lastComboText) {
      comboEl.textContent = cbTxt;
      lastComboText = cbTxt;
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
    const updated = recordGameResult("neon-dart", {
      score: engine.score,
      combo: engine.bestCombo,
      rank: engine.getRank(),
      accuracy: engine.getAccuracy(),
    });
    isNewBestRun = Boolean(updated?.isNewBest || engine.score > prevBest);
    if (typeof onScoreSaved === "function") {
      onScoreSaved(updated, isNewBestRun);
    }
  }

  function showPauseModal() {
    const dailySuffix = hasDailySeed ? " · 每日同盤" : "";
    overlay.setAttribute("aria-label", "遊戲已暫停");
    overlay.innerHTML = `
      <div class="bd-modal" data-ui-control="1">
        <h2 id="ndModalTitle" class="bd-modal-title">已暫停</h2>
        <p class="bd-modal-sub">第 ${engine.stage} 關 · 分數 ${engine.score}${dailySuffix}</p>
        <div class="bd-modal-actions">
          <button type="button" class="bd-btn-primary" data-action="resume" data-ui-control="1">繼續遊戲</button>
          <button type="button" class="bd-btn-secondary" data-action="restart" data-ui-control="1">重新開始</button>
          <button type="button" class="bd-btn-secondary" data-action="exit" data-ui-control="1">返回大廳</button>
        </div>
      </div>
    `;
    overlay.style.display = "flex";
    overlay.querySelector(".bd-btn-primary")?.focus?.({ preventScroll: true });
  }

  function showGameOverModal() {
    const rank = engine.getRank();
    const dailySuffix = hasDailySeed ? " · 每日同盤" : "";
    const titleText = isNewBestRun ? `新紀錄！評價 ${rank}` : `飛刃相撞 · 評價 ${rank}`;
    overlay.setAttribute("aria-label", "本局結算");
    overlay.innerHTML = `
      <div class="bd-modal" data-ui-control="1">
        <h2 id="ndModalTitle" class="bd-modal-title">${titleText}</h2>
        <p class="bd-modal-sub">抵達第 ${engine.stage} 關 · 分數 ${engine.score} · 最高連擊 ${engine.bestCombo}${dailySuffix}</p>
        <div class="bd-modal-actions">
          <button type="button" class="bd-btn-primary" data-action="restart" data-ui-control="1">再來一局</button>
          <button type="button" class="bd-btn-secondary" data-action="exit" data-ui-control="1">返回大廳</button>
        </div>
      </div>
    `;
    overlay.style.display = "flex";
    overlay.querySelector(".bd-btn-primary")?.focus?.({ preventScroll: true });
  }

  function hideOverlay() {
    overlay.style.display = "none";
    overlay.innerHTML = "";
  }

  function pauseGame() {
    if (destroyed) return;
    if (engine.setPaused(true)) {
      pausedAtMs = performance.now();
      releasePointer();
      showPauseModal();
    }
  }

  function resumeGame() {
    if (destroyed) return;
    const now = performance.now();
    if (now - pausedAtMs < RESUME_GUARD_MS) return;
    if (engine.setPaused(false)) {
      resumeGuardUntilMs = now + RESUME_GUARD_MS;
      hideOverlay();
      lastTs = 0;
    }
  }

  function restartGame() {
    const now = performance.now();
    persistScore();
    resultSaved = false;
    isNewBestRun = false;
    releasePointer();
    hideOverlay();
    engine.reset(resolveRunSeed(0x69e2a5));
    feel.reset();
    shLife.fill(0);
    spLife.fill(0);
    resumeGuardUntilMs = now + RESUME_GUARD_MS;
    lastTs = 0;
    syncHud();
  }

  function processEvents(nowMs) {
    const settings = getSettings?.() || {};
    const comfort = Boolean(settings.comfortMode);
    const audioNow = audio?.currentTime ?? audio?.ctx?.currentTime ?? 0;
    const gainScale = comfort ? 0.78 : 1;

    for (let i = 0; i < engine.eventCount; i++) {
      const evt = engine.events[i];
      if (evt === EVT_LAUNCH) {
        if (nowMs - lastLaunchAudioMs >= AUDIO_THROTTLE_MS) {
          lastLaunchAudioMs = nowMs;
          audio?.playUiClick?.(760);
        }
      } else if (evt === EVT_EMBED) {
        spawnSparks(WHEEL_X, WHEEL_Y + WHEEL_R, 7);
        feel.addShake(0.24, comfort);
        if (nowMs - lastEmbedAudioMs >= AUDIO_THROTTLE_MS) {
          lastEmbedAudioMs = nowMs;
          const idx = Math.min(engine.combo - 1, PENTATONIC.length - 1);
          audio?.playLead?.(audioNow, PENTATONIC[Math.max(0, idx)], 0.12, 0.18 * gainScale);
        }
      } else if (evt === EVT_STAGE_CLEAR) {
        spawnWheelShatter();
        feel.addShake(0.55, comfort);
        audio?.playChord?.(audioNow, CHORD_SHATTER, 0.36, 0.2 * gainScale, true);
      } else if (evt === EVT_CLASH) {
        spawnSparks(WHEEL_X, WHEEL_Y + WHEEL_R + 4, 12);
        feel.addShake(0.6, comfort);
        audio?.playChord?.(audioNow, CHORD_CLASH, 0.28, 0.18 * gainScale, true);
        persistScore();
        showGameOverModal();
      }
    }
  }

  function releasePointer() {
    if (activePointerId !== -1) {
      try {
        if (canvas.hasPointerCapture?.(activePointerId)) {
          canvas.releasePointerCapture(activePointerId);
        }
      } catch {
        // Ignore capture release errors
      }
      activePointerId = -1;
    }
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
  }

  function handlePointerDown(e) {
    if (destroyed || engine.status !== STATUS_PLAY) return;
    if (e.button !== undefined && e.button !== 0) return;
    if (performance.now() < resumeGuardUntilMs) return;
    if (e.target && e.target.closest?.('[data-ui-control="1"]')) return;
    if (activePointerId !== -1) return;

    activePointerId = e.pointerId;
    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore synthetic events
    }

    audio?.unlock?.();
    if (engine.launch()) {
      processEvents(performance.now());
    }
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
      restartGame();
      return;
    }
    if (engine.status === STATUS_OVER && (e.code === "Space" || e.code === "Enter")) {
      if (e.repeat || isButtonFocus) return;
      e.preventDefault();
      restartGame();
      return;
    }
    if (
      engine.status === STATUS_PLAY &&
      !e.repeat &&
      !isButtonFocus &&
      performance.now() >= resumeGuardUntilMs &&
      (e.code === "Space" || e.code === "Enter" || e.code === "ArrowUp" || e.code === "KeyW")
    ) {
      e.preventDefault();
      audio?.unlock?.();
      if (engine.launch()) {
        processEvents(performance.now());
      }
    }
  }

  function handleClick(e) {
    const btn = e.target?.closest?.("[data-action]");
    if (!btn) return;
    btn.blur?.();
    const action = btn.getAttribute("data-action");
    if (action === "pause") {
      if (engine.status === STATUS_PLAY) pauseGame();
      else if (engine.status === STATUS_PAUSED) resumeGame();
    } else if (action === "resume") {
      resumeGame();
    } else if (action === "restart") {
      restartGame();
    } else if (action === "exit") {
      persistScore();
      onExit?.();
    }
  }

  function handleVisibilityChange() {
    if (document.hidden && engine.status === STATUS_PLAY) {
      pauseGame();
    }
  }

  function handleWindowBlur() {
    if (engine.status === STATUS_PLAY) {
      pauseGame();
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

    ctx.fillStyle = comfort ? bgGradComfort : bgGrad;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Subtle vertical launch guide line (zero-GC hoisted dash)
    ctx.setLineDash(GUIDE_LINE_DASH);
    ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(WHEEL_X, WHEEL_Y + WHEEL_R + 12);
    ctx.lineTo(WHEEL_X, LAUNCH_Y - 12);
    ctx.stroke();
    ctx.setLineDash(EMPTY_DASH);

    // Central wheel + embedded darts (hidden briefly during shatter celebration)
    if (engine.clearDelay <= 0) {
      const pulseScale = 1 + engine.hitPulse * (comfort ? 0.025 : 0.055);
      ctx.save();
      ctx.translate(WHEEL_X, WHEEL_Y);
      ctx.scale(pulseScale, pulseScale);

      // Draw embedded darts behind the wheel rim
      for (let i = 0; i < engine.embeddedCount; i++) {
        const worldAng = engine.wheelAngle + engine.embeddedAngles[i];
        ctx.save();
        ctx.rotate(worldAng - Math.PI * 0.5);
        ctx.translate(0, WHEEL_R - 8);
        drawDartShape(ctx, engine.embeddedTypes[i] === 1, theme);
        ctx.restore();
      }

      // Rotating prism wheel body
      ctx.save();
      ctx.rotate(engine.wheelAngle);
      ctx.fillStyle = theme.wheelFill;
      ctx.beginPath();
      ctx.arc(0, 0, WHEEL_R, 0, Math.PI * 2);
      ctx.fill();

      // 6 radial prism spokes for clear rotation speed readability
      ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
      ctx.lineWidth = 2;
      for (let s = 0; s < 6; s++) {
        const a = (Math.PI / 3) * s;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 18, Math.sin(a) * 18);
        ctx.lineTo(Math.cos(a) * (WHEEL_R - 4), Math.sin(a) * (WHEEL_R - 4));
        ctx.stroke();
      }

      ctx.strokeStyle = theme.wheelRing;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, WHEEL_R - 2, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = theme.wheelCore;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = theme.wheelAccent;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();

      // Remaining darts count inside wheel center (upright)
      ctx.fillStyle = theme.textMain;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "700 18px system-ui, -apple-system, sans-serif";
      ctx.fillText(`${engine.dartsLeft}`, 0, 1);

      ctx.restore();
    }

    // Flying dart or ready dart at launch pad
    if (engine.flying) {
      ctx.save();
      ctx.translate(WHEEL_X, engine.flyingY);
      drawDartShape(ctx, true, theme);
      ctx.restore();
    } else if (engine.status === STATUS_PLAY && engine.clearDelay <= 0 && engine.dartsLeft > 0) {
      ctx.save();
      ctx.translate(WHEEL_X, LAUNCH_Y);
      drawDartShape(ctx, true, theme);
      ctx.restore();
    }

    // Clashed ricochet dart
    if (engine.clashActive) {
      ctx.save();
      ctx.translate(engine.clashX, engine.clashY);
      ctx.rotate(engine.clashRot);
      drawDartShape(ctx, true, theme);
      ctx.restore();
    }

    // Wheel shatter shards (frozen during pause)
    for (let i = 0; i < MAX_SHARDS; i++) {
      if (shLife[i] <= 0) continue;
      if (isPlaying) {
        shLife[i] -= dt;
        shX[i] += shVx[i] * dt;
        shY[i] += shVy[i] * dt;
        shVy[i] += 420 * dt;
        shRot[i] += shVrot[i] * dt;
      }
      const a = Math.max(0, shLife[i] / 0.42);
      ctx.save();
      ctx.globalAlpha = comfort ? a * 0.65 : a;
      ctx.translate(shX[i], shY[i]);
      ctx.rotate(shRot[i]);
      ctx.fillStyle = i % 2 === 0 ? theme.wheelRing : theme.wheelAccent;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(9, 8);
      ctx.lineTo(-9, 8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Sparks (frozen during pause, zero save/restore inside loop)
    const sparkAlphaScale = comfort ? 0.6 : 1;
    ctx.fillStyle = theme.spark;
    for (let i = 0; i < MAX_SPARKS; i++) {
      if (spLife[i] <= 0) continue;
      if (isPlaying) {
        spLife[i] -= dt;
        spX[i] += spVx[i] * dt;
        spY[i] += spVy[i] * dt;
      }
      const a = Math.max(0, spLife[i] * 3.5);
      ctx.globalAlpha = a * sparkAlphaScale;
      ctx.fillRect(spX[i] - 2.5, spY[i] - 2.5, 5, 5);
    }
    ctx.globalAlpha = 1;

    // Bottom remaining-dart indicator pips (dual-coded filled vs hollow circles)
    const pipSpacing = 16;
    const pipStartX = WHEEL_X - ((engine.dartsTotal - 1) * pipSpacing) * 0.5;
    const pipY = 612;
    for (let i = 0; i < engine.dartsTotal; i++) {
      const px = pipStartX + i * pipSpacing;
      const active = i < engine.dartsLeft;
      ctx.beginPath();
      ctx.arc(px, pipY, active ? 4.5 : 3.5, 0, Math.PI * 2);
      if (active) {
        ctx.fillStyle = theme.pipActive;
        ctx.fill();
      } else {
        ctx.strokeStyle = theme.pipSpent;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    // Minimal first-tap cue (disappears immediately after first throw)
    if (!engine.started && engine.status === STATUS_PLAY) {
      ctx.fillStyle = theme.textSub;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "600 13px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        hasDailySeed ? "每日同盤 · 輕點螢幕射出飛刃，避開已插飛刃" : "輕點螢幕射出飛刃，避開已插飛刃",
        WHEEL_X,
        514
      );
    }

    ctx.restore();
  }

  function frame(ts) {
    if (destroyed) return;
    rafId = requestAnimationFrame(frame);
    const dt = lastTs > 0 ? Math.min(0.05, Math.max(0, (ts - lastTs) / 1000)) : 1 / 60;
    lastTs = ts;

    if (engine.step(dt) > 0) {
      processEvents(performance.now());
      syncHud();
    }
    render(dt, getSettings?.() || {});
  }

  resize();
  syncHud();

  canvas.addEventListener("pointerdown", handlePointerDown);
  canvas.addEventListener("pointerup", handlePointerEnd);
  canvas.addEventListener("pointercancel", handlePointerEnd);
  canvas.addEventListener("lostpointercapture", handlePointerEnd);
  container.addEventListener("click", handleClick);
  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("blur", handleWindowBlur);

  rafId = requestAnimationFrame(frame);

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancelAnimationFrame(rafId);
      releasePointer();
      persistScore();
      canvas.removeEventListener("pointerdown", handlePointerDown);
      canvas.removeEventListener("pointerup", handlePointerEnd);
      canvas.removeEventListener("pointercancel", handlePointerEnd);
      canvas.removeEventListener("lostpointercapture", handlePointerEnd);
      container.removeEventListener("click", handleClick);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleWindowBlur);
      feel.reset?.();
      bgGrad = null;
      bgGradComfort = null;
      container.innerHTML = "";
    },
  };
}
