/**
 * Dream 2.0 — NEON SLICE Cartridge (Gesture-Slicing Portrait Arcade)
 * Zero external dependencies, 120Hz zero-tunneling swipe detection,
 * single-finger drag on mobile + effortless hover-slash OR drag-slash on desktop mouse,
 * 4 colorblind dual-coded prism orb shapes + spiked × hazard mines,
 * pentatonic ascending slash audio & combo chords, comfortMode low-glare theme,
 * and strict Test 58 auto-pause (visibilitychange + window.blur, never auto-resume on focus, 180ms guard).
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  PLAY_TOP,
  PLAY_BOTTOM,
  STATE_PLAYING,
  STATE_PAUSED,
  STATE_GAME_OVER,
  DIFF_RELAXED,
  DIFF_STANDARD,
  KIND_MINE,
  EVT_SLICE,
  EVT_COMBO,
  EVT_MINE_HIT,
  EVT_MISS,
  EVT_GAME_OVER,
  EVT_NEW_RECORD,
  getDifficultyKey,
  getDifficultyLabel,
  NeonSliceEngine,
} from "./engine.js";

const RESUME_GUARD_MS = 180;
const HOVER_SLASH_SPEED = 240; // px/s on desktop mouse to slash without holding left click
const PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84];
const CHORD_COMBO = [67, 72, 76, 79];
const CHORD_MINE = [48, 51, 54];
const CHORD_OVER = [57, 60, 64];
const DIFF_CLICK_HZ = [680, 762, 844];

const VIVID_THEME = {
  bgTop: "#050914",
  bgBottom: "#0e172e",
  stageBorder: "rgba(56, 189, 248, 0.24)",
  gridLine: "rgba(56, 189, 248, 0.06)",
  bladeCore: "#ffffff",
  bladeGlow: "rgba(56, 189, 248, 0.85)",
  orbColors: ["#22d3ee", "#fbbf24", "#34d399", "#e879f9"],
  orbDark: ["#083344", "#451a03", "#022c22", "#3b0764"],
  mineFill: "#ef4444",
  mineCore: "#450a0a",
  mineGlow: "rgba(239, 68, 68, 0.36)",
  lifeActive: "#38bdf8",
  lifeLost: "rgba(148, 163, 184, 0.24)",
  comboFlash: "rgba(56, 189, 248, 0.14)",
  dangerFlash: "rgba(239, 68, 68, 0.22)",
  textSub: "rgba(203, 213, 225, 0.72)",
  particles: ["#22d3ee", "#fbbf24", "#34d399", "#e879f9", "#ffffff", "#ef4444"],
};

const COMFORT_THEME = {
  bgTop: "#131824",
  bgBottom: "#1a2232",
  stageBorder: "rgba(148, 163, 184, 0.22)",
  gridLine: "rgba(148, 163, 184, 0.05)",
  bladeCore: "#e2e8f0",
  bladeGlow: "rgba(125, 180, 204, 0.55)",
  orbColors: ["#5fb3cc", "#d9b35f", "#5ab893", "#b884cc"],
  orbDark: ["#122630", "#2e2412", "#122b22", "#26162e"],
  mineFill: "#cc6666",
  mineCore: "#2e1212",
  mineGlow: "rgba(204, 102, 102, 0.16)",
  lifeActive: "#7db4cc",
  lifeLost: "rgba(148, 163, 184, 0.22)",
  comboFlash: "rgba(125, 180, 204, 0.08)",
  dangerFlash: "rgba(204, 102, 102, 0.12)",
  textSub: "rgba(203, 213, 225, 0.65)",
  particles: ["#5fb3cc", "#d9b35f", "#5ab893", "#b884cc", "#cbd5e1", "#cc6666"],
};

function drawOrbEmblem(ctx, style, r, color) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.2;
  const s = r * 0.44;
  ctx.beginPath();
  if (style === 0) {
    // Circle ring
    ctx.arc(0, 0, s, 0, Math.PI * 2);
    ctx.stroke();
  } else if (style === 1) {
    // Diamond
    ctx.moveTo(0, -s);
    ctx.lineTo(s, 0);
    ctx.lineTo(0, s);
    ctx.lineTo(-s, 0);
    ctx.closePath();
    ctx.stroke();
  } else if (style === 2) {
    // Triangle
    ctx.moveTo(0, -s);
    ctx.lineTo(s * 0.92, s * 0.78);
    ctx.lineTo(-s * 0.92, s * 0.78);
    ctx.closePath();
    ctx.stroke();
  } else {
    // Square
    ctx.rect(-s * 0.78, -s * 0.78, s * 1.56, s * 1.56);
    ctx.stroke();
  }
}

function drawMineShape(ctx, r, fill, core, glow, comfort) {
  if (!comfort) {
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.38, 0, Math.PI * 2);
    ctx.fillStyle = glow;
    ctx.fill();
  }
  const spikes = 8;
  const outerR = r * 1.12;
  const innerR = r * 0.74;
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const rad = i % 2 === 0 ? outerR : innerR;
    const ang = (i * Math.PI) / spikes;
    const px = Math.cos(ang) * rad;
    const py = Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();

  // High-contrast × warning mark for colorblind accessibility
  const m = r * 0.36;
  ctx.strokeStyle = core;
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-m, -m);
  ctx.lineTo(m, m);
  ctx.moveTo(m, -m);
  ctx.lineTo(-m, m);
  ctx.stroke();
}

export function mountNeonSlice(container, { audio, dailySeed = null, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.className = "bd-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "bd-canvas";
  canvas.style.touchAction = "none";
  canvas.setAttribute("aria-label", "星刃斬光 NEON SLICE 遊戲舞台");
  container.appendChild(canvas);

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <div class="bd-hud-left">
      <button type="button" class="bd-btn-icon" data-action="exit" data-ui-control="1" aria-label="返回大廳">←</button>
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
      <button type="button" class="bd-btn-icon" data-action="diff" data-ui-control="1" aria-label="切換難度">標準</button>
      <button type="button" class="bd-btn-icon" data-action="pause" data-ui-control="1" aria-label="暫停遊戲">❚❚</button>
    </div>
  `;
  container.appendChild(hud);

  const overlay = document.createElement("div");
  overlay.className = "bd-overlay";
  overlay.hidden = true;
  container.appendChild(overlay);

  const scoreEl = hud.querySelector('[data-field="score"]');
  const bestEl = hud.querySelector('[data-field="best"]');
  const diffBtn = hud.querySelector('[data-action="diff"]');
  const pauseBtn = hud.querySelector('[data-action="pause"]');

  const hasDailySeed = Number.isFinite(dailySeed);
  function resolveRunSeed() {
    if (hasDailySeed) return (dailySeed >>> 0) || 1;
    return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0 || 1;
  }

  function readTierBest(trackId) {
    const rec = loadState().records?.["neon-slice"];
    if (rec?.tracks?.[trackId]?.bestScore != null) {
      return rec.tracks[trackId].bestScore;
    }
    return trackId === "standard" ? rec?.bestScore || 0 : 0;
  }

  const engine = new NeonSliceEngine(readTierBest("standard"), DIFF_STANDARD);
  engine.reset(DIFF_STANDARD, resolveRunSeed());
  const feel = new FeelKit();

  const ctx = canvas.getContext("2d");
  let dpr = Math.min(2, window.devicePixelRatio || 1);
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let rafId = 0;
  let bgGrad = null;
  let bgGradH = -1;
  let bgGradComfort = null;
  let lastFrameMs = 0;
  let pausedAtMs = 0;
  let destroyed = false;
  let resultSaved = false;

  // Pointer & hover-slash state
  let activePointerId = null;
  let lastWorldX = 0;
  let lastWorldY = 0;
  let hasLastPos = false;
  let lastMoveMs = 0;

  function isComfort() {
    return Boolean(getSettings?.().comfortMode);
  }

  function resize() {
    const rect = container.getBoundingClientRect();
    const w = Math.max(320, rect.width || window.innerWidth || WORLD_W);
    const h = Math.max(480, rect.height || window.innerHeight || WORLD_H);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    scale = Math.min(w / WORLD_W, h / WORLD_H);
    offsetX = (w - WORLD_W * scale) * 0.5;
    offsetY = (h - WORLD_H * scale) * 0.5;
  }

  function clientToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - offsetX) / scale,
      y: (clientY - rect.top - offsetY) / scale,
    };
  }

  function syncHud() {
    scoreEl.textContent = String(engine.score);
    bestEl.textContent = String(engine.bestScore);
    diffBtn.textContent = getDifficultyLabel(engine.difficulty);
    pauseBtn.textContent = engine.state === STATE_PAUSED ? "▶" : "❚❚";
  }

  function showPauseOverlay() {
    const dailyTag = hasDailySeed ? " ・ 每日同盤" : "";
    overlay.hidden = false;
    overlay.setAttribute("aria-label", "星刃斬光暫停選單");
    overlay.innerHTML = `
      <div class="bd-modal" role="dialog" aria-modal="true" aria-label="星刃斬光暫停選單">
        <div class="bd-modal-title">已暫停</div>
        <div class="bd-modal-sub">星刃斬光 ・ ${getDifficultyLabel(engine.difficulty)}模式${dailyTag}</div>
        <div class="bd-modal-actions">
          <button type="button" class="bd-btn-primary" data-action="resume" data-ui-control="1">繼續斬光</button>
          <button type="button" class="bd-btn-secondary" data-action="restart" data-ui-control="1">重新開始</button>
          <button type="button" class="bd-btn-secondary" data-action="exit" data-ui-control="1">返回大廳</button>
        </div>
      </div>
    `;
    overlay.querySelector('[data-action="resume"]')?.focus?.({ preventScroll: true });
  }

  function showGameOverOverlay() {
    const dailyTag = hasDailySeed ? " ・ 每日同盤" : "";
    const rank = engine.getRank();
    overlay.hidden = false;
    overlay.setAttribute("aria-label", "星刃斬光結算視窗");
    overlay.innerHTML = `
      <div class="bd-modal" role="dialog" aria-modal="true" aria-label="星刃斬光結算視窗">
        <div class="bd-modal-title">本局結算 ・ 評價 ${rank}</div>
        <div class="bd-modal-sub">${getDifficultyLabel(engine.difficulty)}模式${dailyTag} ・ 斬破 ${engine.slicedTotal} 顆 ・ 最高連斬 ${engine.bestCombo}×</div>
        <div class="bd-modal-score">${engine.score}</div>
        <div class="bd-modal-actions">
          <button type="button" class="bd-btn-primary" data-action="restart" data-ui-control="1">再斬一局</button>
          <button type="button" class="bd-btn-secondary" data-action="exit" data-ui-control="1">返回大廳</button>
        </div>
      </div>
    `;
    overlay.querySelector('[data-action="restart"]')?.focus?.({ preventScroll: true });
  }

  function saveFinalScore() {
    if (resultSaved || engine.score <= 0) return;
    resultSaved = true;
    const trackId = getDifficultyKey(engine.difficulty);
    const saved = recordGameResult("neon-slice", {
      score: engine.score,
      combo: engine.bestCombo,
      rank: engine.getRank(),
      trackId,
    });
    onScoreSaved?.(saved);
  }

  function pauseGame(nowMs = performance.now()) {
    if (engine.pause()) {
      pausedAtMs = nowMs;
      activePointerId = null;
      hasLastPos = false;
      engine.clearBlade();
      showPauseOverlay();
      syncHud();
    }
  }

  function resumeGame(nowMs = performance.now()) {
    if (engine.state !== STATE_PAUSED) return;
    if (nowMs - pausedAtMs < RESUME_GUARD_MS) return;
    if (engine.resume()) {
      overlay.hidden = true;
      lastFrameMs = nowMs;
      hasLastPos = false;
      syncHud();
    }
  }

  function restartGame() {
    if (engine.score > 0 && !resultSaved) saveFinalScore();
    resultSaved = false;
    activePointerId = null;
    hasLastPos = false;
    engine.bestScore = readTierBest(getDifficultyKey(engine.difficulty));
    engine.reset(engine.difficulty, resolveRunSeed());
    overlay.hidden = true;
    lastFrameMs = performance.now();
    audio?.playUiClick?.(748);
    syncHud();
  }

  function cycleDifficulty() {
    if (engine.score > 0 && !resultSaved) saveFinalScore();
    const nextDiff = (engine.difficulty + 1) % 3;
    resultSaved = false;
    activePointerId = null;
    hasLastPos = false;
    engine.bestScore = readTierBest(getDifficultyKey(nextDiff));
    engine.setDifficulty(nextDiff, resolveRunSeed());
    overlay.hidden = true;
    lastFrameMs = performance.now();
    audio?.playUiClick?.(DIFF_CLICK_HZ[nextDiff]);
    syncHud();
  }

  function flushEvents() {
    const count = engine.consumeEvents();
    const comfort = isComfort();
    for (let i = 0; i < count; i++) {
      const type = engine.eventTypes[i];
      const val = engine.eventValues[i];
      if (type === EVT_SLICE) {
        const midi = PENTATONIC[Math.min(PENTATONIC.length - 1, Math.max(0, val - 1))];
        audio?.playLead?.(0, midi, 0.11, 0.24);
        feel.addShake(0.14, comfort);
      } else if (type === EVT_COMBO) {
        audio?.playChord?.(0, CHORD_COMBO, 0.26, 0.26, true);
        feel.addShake(0.32, comfort);
      } else if (type === EVT_MINE_HIT) {
        audio?.playChord?.(0, CHORD_MINE, 0.28, 0.28, true);
        feel.addShake(0.55, comfort);
      } else if (type === EVT_MISS) {
        audio?.playLead?.(0, 48, 0.16, 0.2);
        feel.addShake(0.26, comfort);
      } else if (type === EVT_GAME_OVER) {
        audio?.playChord?.(0, CHORD_OVER, 0.36, 0.24, true);
        saveFinalScore();
        showGameOverOverlay();
      } else if (type === EVT_NEW_RECORD) {
        audio?.playUiClick?.(918);
      }
    }
  }

  function handlePointerDown(e) {
    if (e.target?.closest?.('[data-ui-control="1"]')) return;
    if (engine.state !== STATE_PLAYING) return;
    audio?.unlock?.();
    activePointerId = e.pointerId;
    const pt = clientToWorld(e.clientX, e.clientY);
    lastWorldX = pt.x;
    lastWorldY = pt.y;
    hasLastPos = true;
    lastMoveMs = performance.now();
    engine.addBladePoint(pt.x, pt.y);
  }

  function handlePointerMove(e) {
    if (engine.state !== STATE_PLAYING) return;
    const isMouseHover = e.pointerType === "mouse" && activePointerId === null;
    if (!isMouseHover && e.pointerId !== activePointerId) return;

    const pt = clientToWorld(e.clientX, e.clientY);
    const nowMs = performance.now();

    if (!hasLastPos) {
      lastWorldX = pt.x;
      lastWorldY = pt.y;
      hasLastPos = true;
      lastMoveMs = nowMs;
      return;
    }

    const dtSec = Math.max(0.004, (nowMs - lastMoveMs) / 1000);
    const dist = Math.hypot(pt.x - lastWorldX, pt.y - lastWorldY);

    // On desktop mouse hover (without clicking), require deliberate slash speed
    if (isMouseHover) {
      const speed = dist / dtSec;
      if (speed >= HOVER_SLASH_SPEED && pt.y >= PLAY_TOP - 16 && pt.y <= PLAY_BOTTOM + 16) {
        engine.sliceSegment(lastWorldX, lastWorldY, pt.x, pt.y, isComfort());
      }
    } else if (dist >= 3) {
      engine.sliceSegment(lastWorldX, lastWorldY, pt.x, pt.y, isComfort());
    }

    lastWorldX = pt.x;
    lastWorldY = pt.y;
    lastMoveMs = nowMs;
  }

  function handlePointerUp(e) {
    if (e.pointerId === activePointerId) {
      activePointerId = null;
      hasLastPos = false;
    }
  }

  function handlePointerLeave() {
    if (activePointerId === null) {
      hasLastPos = false;
    }
  }

  function isInteractiveControl(el) {
    if (!el) return false;
    return (
      el.tagName === "INPUT" ||
      el.tagName === "TEXTAREA" ||
      el.tagName === "SELECT" ||
      el.tagName === "BUTTON" ||
      el.isContentEditable === true ||
      Boolean(el.closest?.('[data-ui-control="1"]'))
    );
  }

  function handleKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (isInteractiveControl(e.target) || isInteractiveControl(document.activeElement)) return;
    if (e.key === "Escape" || e.key === "p" || e.key === "P") {
      e.preventDefault();
      if (engine.state === STATE_PLAYING) pauseGame();
      else if (engine.state === STATE_PAUSED) resumeGame();
      return;
    }
    if ((e.key === "Enter" || e.key === " ") && engine.state === STATE_GAME_OVER) {
      e.preventDefault();
      restartGame();
    }
  }

  function onWindowBlur() {
    if (engine.state === STATE_PLAYING) {
      pauseGame();
    }
  }

  function onVisibilityChange() {
    if (document.hidden && engine.state === STATE_PLAYING) {
      pauseGame();
    }
  }

  function handleHudClick(e) {
    const btn = e.target?.closest?.("button[data-action]");
    if (!btn) return;
    btn.blur();
    const action = btn.dataset.action;
    if (action === "exit") {
      if (engine.score > 0) saveFinalScore();
      onExit?.();
    } else if (action === "diff") {
      cycleDifficulty();
    } else if (action === "pause") {
      if (engine.state === STATE_PLAYING) pauseGame();
      else if (engine.state === STATE_PAUSED) resumeGame();
    }
  }

  function handleOverlayClick(e) {
    const btn = e.target?.closest?.("button[data-action]");
    if (!btn) return;
    btn.blur();
    const action = btn.dataset.action;
    if (action === "resume") resumeGame();
    else if (action === "restart") restartGame();
    else if (action === "exit") {
      if (engine.score > 0) saveFinalScore();
      onExit?.();
    }
  }

  function render() {
    const comfort = isComfort();
    const theme = comfort ? COMFORT_THEME : VIVID_THEME;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Full canvas backdrop
    const cw = canvas.width / dpr;
    const ch = canvas.height / dpr;
    if (!bgGrad || bgGradH !== ch || bgGradComfort !== comfort) {
      bgGrad = ctx.createLinearGradient(0, 0, 0, ch);
      bgGrad.addColorStop(0, theme.bgTop);
      bgGrad.addColorStop(1, theme.bgBottom);
      bgGradH = ch;
      bgGradComfort = comfort;
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, cw, ch);

    ctx.translate(offsetX + feel.shakeX * scale, offsetY + feel.shakeY * scale);
    ctx.scale(scale, scale);

    // Subtle playfield frame below HUD safe zone
    ctx.strokeStyle = theme.stageBorder;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(10, PLAY_TOP - 8, WORLD_W - 20, PLAY_BOTTOM - PLAY_TOP + 16, 18);
    ctx.stroke();

    // Subtle decorative horizontal guide lines inside playfield
    ctx.strokeStyle = theme.gridLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gy = PLAY_TOP + 64; gy < PLAY_BOTTOM - 20; gy += 88) {
      ctx.moveTo(22, gy);
      ctx.lineTo(WORLD_W - 22, gy);
    }
    ctx.stroke();

    // Subtle flash feedback (muted in comfortMode)
    if (engine.flashTimer > 0) {
      const alpha = Math.min(1, engine.flashTimer / 0.22);
      ctx.fillStyle = engine.flashKind === 1 ? theme.comboFlash : theme.dangerFlash;
      ctx.globalAlpha = comfort ? alpha * 0.45 : alpha;
      ctx.beginPath();
      ctx.roundRect(10, PLAY_TOP - 8, WORLD_W - 20, PLAY_BOTTOM - PLAY_TOP + 16, 18);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Lives indicator inside top of playfield (strictly below y = 166)
    const lifeSpacing = 22;
    const lifeStartX = WORLD_W * 0.5 - ((engine.maxLives - 1) * lifeSpacing) * 0.5;
    const lifeY = PLAY_TOP + 12;
    for (let i = 0; i < engine.maxLives; i++) {
      const lx = lifeStartX + i * lifeSpacing;
      const alive = i < engine.lives;
      ctx.beginPath();
      ctx.moveTo(lx, lifeY - 6);
      ctx.lineTo(lx + 6, lifeY);
      ctx.lineTo(lx, lifeY + 6);
      ctx.lineTo(lx - 6, lifeY);
      ctx.closePath();
      ctx.fillStyle = alive ? theme.lifeActive : theme.lifeLost;
      ctx.fill();
    }

    // Sliced halves
    for (let i = 0; i < engine.halfActive.length; i++) {
      if (!engine.halfActive[i]) continue;
      const alpha = Math.max(0, engine.halfLife[i] / engine.halfMaxLife[i]);
      const style = engine.halfStyle[i] % 4;
      const side = engine.halfSide[i];
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(engine.halfX[i], engine.halfY[i]);
      ctx.rotate(engine.halfAngle[i]);
      ctx.beginPath();
      if (side < 0) {
        ctx.arc(0, 0, engine.halfR[i], 0, Math.PI);
      } else {
        ctx.arc(0, 0, engine.halfR[i], Math.PI, Math.PI * 2);
      }
      ctx.closePath();
      ctx.fillStyle = theme.orbColors[style];
      ctx.fill();
      ctx.restore();
    }

    // Active orbs & mines
    for (let i = 0; i < engine.orbActive.length; i++) {
      if (!engine.orbActive[i]) continue;
      const x = engine.orbX[i];
      const y = engine.orbY[i];
      const r = engine.orbR[i];
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(engine.orbRot[i]);
      if (engine.orbKind[i] === KIND_MINE) {
        drawMineShape(ctx, r, theme.mineFill, theme.mineCore, theme.mineGlow, comfort);
      } else {
        const style = engine.orbStyle[i] % 4;
        if (!comfort) {
          ctx.beginPath();
          ctx.arc(0, 0, r * 1.28, 0, Math.PI * 2);
          ctx.fillStyle = theme.orbColors[style];
          ctx.globalAlpha = 0.22;
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fillStyle = theme.orbColors[style];
        ctx.fill();
        drawOrbEmblem(ctx, style, r, theme.orbDark[style]);
      }
      ctx.restore();
    }

    // Spark particles
    for (let i = 0; i < engine.particleCount; i++) {
      const alpha = Math.max(0, engine.partLife[i] / engine.partMaxLife[i]);
      ctx.globalAlpha = comfort ? alpha * 0.5 : alpha;
      ctx.fillStyle = theme.particles[engine.partColor[i] % theme.particles.length];
      ctx.beginPath();
      ctx.arc(engine.partX[i], engine.partY[i], engine.partSize[i] * alpha, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Glowing tapered blade ribbon
    if (engine.bladeCount >= 2) {
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (let i = 0; i < engine.bladeCount - 1; i++) {
        const frac = Math.max(0, engine.bladeLife[i] / 0.135);
        const w = 1.5 + frac * 7.5;
        ctx.strokeStyle = theme.bladeGlow;
        ctx.globalAlpha = (comfort ? 0.45 : 0.72) * frac;
        ctx.lineWidth = w * 1.65;
        ctx.beginPath();
        ctx.moveTo(engine.bladeX[i], engine.bladeY[i]);
        ctx.lineTo(engine.bladeX[i + 1], engine.bladeY[i + 1]);
        ctx.stroke();

        ctx.strokeStyle = theme.bladeCore;
        ctx.globalAlpha = frac;
        ctx.lineWidth = w * 0.72;
        ctx.beginPath();
        ctx.moveTo(engine.bladeX[i], engine.bladeY[i]);
        ctx.lineTo(engine.bladeX[i + 1], engine.bladeY[i + 1]);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Floating score / combo popups
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i < engine.popActive.length; i++) {
      if (!engine.popActive[i]) continue;
      const alpha = Math.max(0, engine.popLife[i] / engine.popMaxLife[i]);
      const kind = engine.popKind[i];
      ctx.globalAlpha = alpha;
      if (kind === 1) {
        ctx.font = "800 18px system-ui, -apple-system, sans-serif";
        ctx.fillStyle = theme.orbColors[1];
        ctx.fillText(`${engine.popValue[i]}× 連斬!`, engine.popX[i], engine.popY[i]);
      } else if (kind === 2) {
        ctx.font = "700 15px system-ui, -apple-system, sans-serif";
        ctx.fillStyle = theme.mineFill;
        ctx.fillText("✕", engine.popX[i], engine.popY[i]);
      } else {
        ctx.font = "700 14px system-ui, -apple-system, sans-serif";
        ctx.fillStyle = theme.bladeCore;
        ctx.fillText(`+${engine.popValue[i]}`, engine.popX[i], engine.popY[i]);
      }
    }
    ctx.globalAlpha = 1;

    // Minimalist bottom operational hint (fades out after first 2 slices, zero age stereotypes)
    if (engine.slicedTotal < 2 && engine.state === STATE_PLAYING) {
      ctx.fillStyle = theme.textSub;
      ctx.font = "500 12px system-ui, -apple-system, sans-serif";
      const hintText =
        engine.difficulty === DIFF_RELAXED
          ? "滑動劃切光球 ・ 一刀三斬觸發連擊"
          : "滑動劃切光球 ・ 避開紅刺地雷 ・ 一刀三斬觸發連擊";
      ctx.fillText(hintText, WORLD_W * 0.5, PLAY_BOTTOM - 16);
    }

    ctx.restore();
  }

  function frame(nowMs) {
    if (destroyed) return;
    const dt = lastFrameMs ? (nowMs - lastFrameMs) / 1000 : 0.016;
    lastFrameMs = nowMs;

    const comfort = isComfort();
    feel.step(dt, comfort);
    engine.step(dt, comfort);
    flushEvents();
    syncHud();
    render();

    rafId = requestAnimationFrame(frame);
  }

  resize();
  syncHud();

  window.addEventListener("resize", resize);
  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("blur", onWindowBlur);
  document.addEventListener("visibilitychange", onVisibilityChange);
  canvas.addEventListener("pointerdown", handlePointerDown);
  canvas.addEventListener("pointerleave", handlePointerLeave);
  window.addEventListener("pointermove", handlePointerMove);
  window.addEventListener("pointerup", handlePointerUp);
  window.addEventListener("pointercancel", handlePointerUp);
  hud.addEventListener("click", handleHudClick);
  overlay.addEventListener("click", handleOverlayClick);

  rafId = requestAnimationFrame(frame);

  return function destroy() {
    if (engine.score > 0 && !resultSaved) saveFinalScore();
    destroyed = true;
    if (rafId) cancelAnimationFrame(rafId);
    bgGrad = null;
    window.removeEventListener("resize", resize);
    window.removeEventListener("keydown", handleKeyDown);
    window.removeEventListener("blur", onWindowBlur);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    canvas.removeEventListener("pointerdown", handlePointerDown);
    canvas.removeEventListener("pointerleave", handlePointerLeave);
    window.removeEventListener("pointermove", handlePointerMove);
    window.removeEventListener("pointerup", handlePointerUp);
    window.removeEventListener("pointercancel", handlePointerUp);
    hud.removeEventListener("click", handleHudClick);
    overlay.removeEventListener("click", handleOverlayClick);
    container.innerHTML = "";
  };
}
