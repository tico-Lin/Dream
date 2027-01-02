/**
 * Dream 2.0 — NEON VOLLEY Cartridge (1v1 Portrait Side-View Physics Volleyball)
 * Zero external dependencies, zero virtual buttons, zero-occlusion bottom touch rail
 * (drag horizontally to move, tap or quick flick-up to jump) + desktop Arrow/AD/Space parity,
 * colorblind dual-coded P1 (circle) & AI (diamond) domes, height-scaled landing shadow ring,
 * pentatonic rally audio + priority-arbitrated spike/win chords, comfortMode low-glare static palette,
 * and strict Test 58 real-time auto-pause (visibilitychange + window.blur, never auto-resume on focus, 180ms guard).
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  COURT_LEFT,
  COURT_RIGHT,
  COURT_TOP,
  FLOOR_Y,
  NET_X,
  NET_HALF_W,
  NET_TOP_Y,
  NET_CAP_R,
  PLAYER_R,
  BALL_R,
  WIN_POINTS,
  STATE_PLAYING,
  STATE_POINT_PAUSE,
  STATE_PAUSED,
  STATE_SET_OVER,
  DIFF_STANDARD,
  EVT_HIT_BUMP,
  EVT_HIT_SET,
  EVT_HIT_SPIKE,
  EVT_WALL_BOUNCE,
  EVT_POINT_PLAYER,
  EVT_POINT_AI,
  EVT_SET_WIN,
  EVT_SET_LOSE,
  EVT_NEW_RECORD,
  getDifficultyLabel,
  NeonVolleyEngine,
} from "./engine.js";

const RESUME_GUARD_MS = 180;
const PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
const CHORD_SPIKE = [67, 72, 76];
const CHORD_POINT = [60, 64, 67, 72];
const CHORD_WIN = [60, 64, 67, 72, 76];
const CHORD_LOSE = [57, 60, 64];

const VIVID_THEME = {
  bgTop: "#060b18",
  bgBottom: "#0f1b35",
  courtBg: "rgba(11, 19, 38, 0.88)",
  courtBorder: "rgba(56, 189, 248, 0.30)",
  floorLine: "rgba(56, 189, 248, 0.55)",
  netFill: "#cbd5e1",
  netGlow: "rgba(203, 213, 225, 0.32)",
  p1Fill: "#22d3ee",
  p1Glow: "rgba(34, 211, 238, 0.36)",
  p1Emblem: "#06202a",
  aiFill: "#fb7185",
  aiGlow: "rgba(251, 113, 133, 0.36)",
  aiEmblem: "#2d0710",
  ballFill: "#f8fafc",
  ballSpike: "#fbbf24",
  ballGlow: "rgba(251, 191, 36, 0.42)",
  shadowRing: "rgba(248, 250, 252, 0.38)",
  railBg: "rgba(15, 23, 42, 0.68)",
  railBorder: "rgba(56, 189, 248, 0.24)",
  railKnob: "rgba(34, 211, 238, 0.65)",
  scoreBigP1: "rgba(34, 211, 238, 0.22)",
  scoreBigAI: "rgba(251, 113, 133, 0.22)",
  textSub: "rgba(203, 213, 225, 0.72)",
  particles: ["#22d3ee", "#fb7185", "#fbbf24"],
};

const COMFORT_THEME = {
  bgTop: "#131824",
  bgBottom: "#1a2232",
  courtBg: "rgba(21, 28, 43, 0.92)",
  courtBorder: "rgba(148, 163, 184, 0.24)",
  floorLine: "rgba(148, 163, 184, 0.45)",
  netFill: "#94a3b8",
  netGlow: "rgba(148, 163, 184, 0.14)",
  p1Fill: "#5fb3cc",
  p1Glow: "rgba(95, 179, 204, 0.14)",
  p1Emblem: "#0f1e26",
  aiFill: "#d97b8a",
  aiGlow: "rgba(217, 123, 138, 0.14)",
  aiEmblem: "#261015",
  ballFill: "#e2e8f0",
  ballSpike: "#d9b35f",
  ballGlow: "rgba(217, 179, 95, 0.20)",
  shadowRing: "rgba(226, 232, 240, 0.28)",
  railBg: "rgba(24, 32, 48, 0.72)",
  railBorder: "rgba(148, 163, 184, 0.22)",
  railKnob: "rgba(95, 179, 204, 0.50)",
  scoreBigP1: "rgba(95, 179, 204, 0.18)",
  scoreBigAI: "rgba(217, 123, 138, 0.18)",
  textSub: "rgba(203, 213, 225, 0.65)",
  particles: ["#5fb3cc", "#d97b8a", "#d9b35f"],
};

function drawRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export function mountNeonVolley(container, { audio, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.className = "bd-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "bd-canvas";
  canvas.style.touchAction = "none";
  if (typeof canvas.setAttribute === "function") {
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "星弧排球 NEON VOLLEY 遊戲舞台");
  }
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
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.style.display = "none";
  container.appendChild(overlay);

  const scoreEl = hud.querySelector('[data-field="score"]');
  const bestEl = hud.querySelector('[data-field="best"]');
  const diffBtn = hud.querySelector('[data-action="diff"]');

  const ctx = canvas.getContext("2d", { alpha: false });
  const feel = new FeelKit();
  const engine = new NeonVolleyEngine(DIFF_STANDARD, Date.now() & 0xffffffff);

  const savedRec = loadState()?.records?.["neon-volley"] || null;
  let bestScore = savedRec?.bestScore || 0;
  engine.setBestScoreRef(bestScore);
  if (bestEl) bestEl.textContent = String(bestScore);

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

  let lastHudScore = -1;
  let lastHudBest = -1;
  let lastHudDiff = -1;
  let lastAudioMs = 0;
  let resumeGuardUntil = 0;
  let setResultSaved = false;
  let destroyed = false;
  let rafId = 0;
  let lastFrameMs = 0;

  // Single-finger drag + tap/flick-up jump tracking
  let activePointerId = null;
  let pointerStartX = 0;
  let pointerStartY = 0;
  let pointerStartMs = 0;
  let pointerFlickJumped = false;

  const _pt = { x: 0, y: 0 };

  function isComfort() {
    return Boolean(getSettings && getSettings().comfortMode);
  }

  function audioNow() {
    return audio?.ctx?.currentTime ?? audio?.currentTime ?? 0;
  }

  function releaseActivePointer() {
    if (activePointerId === null) return;
    const pid = activePointerId;
    activePointerId = null;
    try {
      canvas.releasePointerCapture?.(pid);
    } catch {}
    engine.releasePointer();
  }

  function resize() {
    const rect = container.getBoundingClientRect();
    viewW = Math.max(320, rect.width || WORLD_W);
    viewH = Math.max(480, rect.height || WORLD_H);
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
    out.x = (clientX - rect.left - offsetX) / scale;
    out.y = (clientY - rect.top - offsetY) / scale;
    return out;
  }

  function syncHud() {
    if (engine.score !== lastHudScore) {
      lastHudScore = engine.score;
      if (scoreEl) scoreEl.textContent = String(engine.score);
    }
    const displayBest = Math.max(bestScore, engine.score);
    if (displayBest !== lastHudBest) {
      lastHudBest = displayBest;
      if (bestEl) bestEl.textContent = String(displayBest);
    }
    if (engine.difficulty !== lastHudDiff) {
      lastHudDiff = engine.difficulty;
      if (diffBtn) diffBtn.textContent = getDifficultyLabel(engine.difficulty);
    }
  }

  function saveResult(won) {
    if (setResultSaved) return;
    setResultSaved = true;
    const rank =
      won && engine.aiPoints <= 1 ? "S" :
      won ? "A" :
      engine.playerPoints >= 3 ? "B" : "C";
    const res = recordGameResult("neon-volley", {
      score: engine.score,
      combo: engine.bestRally,
      rank,
    });
    if (res?.record?.bestScore > bestScore) {
      bestScore = res.record.bestScore;
      engine.setBestScoreRef(bestScore);
    }
    if (onScoreSaved) onScoreSaved(res);
  }

  function hideOverlay() {
    overlay.style.display = "none";
    if (typeof overlay.removeAttribute === "function") {
      overlay.removeAttribute("aria-labelledby");
    }
    overlay.innerHTML = "";
  }

  function focusPrimaryOverlayBtn() {
    const primary = overlay.querySelector(".bd-btn-primary");
    if (primary && typeof primary.focus === "function") {
      try {
        primary.focus({ preventScroll: true });
      } catch {
        primary.focus();
      }
    }
  }

  function showPauseOverlay() {
    if (typeof overlay.setAttribute === "function") {
      overlay.setAttribute("aria-labelledby", "nvPauseTitle");
    }
    overlay.innerHTML = `
      <div class="bd-card">
        <div class="bd-card-kicker">NEON VOLLEY ・ ${getDifficultyLabel(engine.difficulty)}</div>
        <h2 class="bd-card-title" id="nvPauseTitle">已暫停</h2>
        <div class="bd-card-stats">
          <div><span>比數</span><strong>${engine.playerPoints} : ${engine.aiPoints}</strong></div>
          <div><span>最長來回</span><strong>${engine.bestRally}</strong></div>
          <div><span>分數</span><strong>${engine.score}</strong></div>
        </div>
        <div class="bd-card-actions">
          <button type="button" class="bd-btn-primary" data-action="resume" data-ui-control="1">繼續對戰</button>
          <button type="button" class="bd-btn-secondary" data-action="restart" data-ui-control="1">重新開局</button>
          <button type="button" class="bd-btn-secondary" data-action="exit" data-ui-control="1">返回大廳</button>
        </div>
      </div>
    `;
    overlay.style.display = "flex";
    focusPrimaryOverlayBtn();
  }

  function showSetOverOverlay(won) {
    const title = won ? "本局獲勝" : "本局結束";
    const cta = won ? "再戰一局" : "重新挑戰";
    const kickerExtra = engine.recordBroken ? " ・ NEW BEST" : "";
    if (typeof overlay.setAttribute === "function") {
      overlay.setAttribute("aria-labelledby", "nvOverTitle");
    }
    overlay.innerHTML = `
      <div class="bd-card">
        <div class="bd-card-kicker">${getDifficultyLabel(engine.difficulty)} ・ ${engine.playerPoints} : ${engine.aiPoints}${kickerExtra}</div>
        <h2 class="bd-card-title" id="nvOverTitle">${title}</h2>
        <div class="bd-card-stats">
          <div><span>總分</span><strong>${engine.score}</strong></div>
          <div><span>最長來回</span><strong>${engine.bestRally}</strong></div>
          <div><span>勝局</span><strong>${engine.setsWon}</strong></div>
        </div>
        <div class="bd-card-actions">
          <button type="button" class="bd-btn-primary" data-action="next-set" data-ui-control="1">${cta}</button>
          <button type="button" class="bd-btn-secondary" data-action="cycle-diff" data-ui-control="1">切換難度</button>
          <button type="button" class="bd-btn-secondary" data-action="exit" data-ui-control="1">返回大廳</button>
        </div>
      </div>
    `;
    overlay.style.display = "flex";
    focusPrimaryOverlayBtn();
  }

  function pauseGame() {
    if (destroyed) return;
    if (engine.pause()) {
      releaseActivePointer();
      showPauseOverlay();
    }
  }

  function resumeGame() {
    if (destroyed) return;
    if (engine.resume()) {
      hideOverlay();
      resumeGuardUntil = performance.now() + RESUME_GUARD_MS;
      lastFrameMs = 0;
    }
  }

  function flushEvents(nowMs) {
    if (engine.eventCount <= 0) return;
    const comfort = isComfort();
    const volScale = comfort ? 0.76 : 1.0;
    const at = audioNow();

    // Priority-arbitrate same-frame chords so EVT_SET_WIN + EVT_NEW_RECORD + EVT_POINT_PLAYER never stack 3x playChord()
    let hasSetWin = false;
    let hasSetLose = false;
    let hasNewRecord = false;
    let hasPointPlayer = false;
    let hasPointAi = false;
    let hasSpike = false;

    for (let i = 0; i < engine.eventCount; i++) {
      const t = engine.evtType[i];
      const b = engine.evtB[i];
      if (t === EVT_HIT_BUMP) {
        if (audio && nowMs - lastAudioMs >= 32) {
          lastAudioMs = nowMs;
          const note = PENTATONIC[Math.min(PENTATONIC.length - 1, b % PENTATONIC.length)];
          audio.playLead?.(at, note - 12, 0.11, 0.16 * volScale);
        }
        feel.addShake(0.14, comfort);
      } else if (t === EVT_HIT_SET) {
        if (audio && nowMs - lastAudioMs >= 32) {
          lastAudioMs = nowMs;
          const note = PENTATONIC[Math.min(PENTATONIC.length - 1, b % PENTATONIC.length)];
          audio.playLead?.(at, note, 0.12, 0.18 * volScale);
        }
        feel.addShake(0.2, comfort);
      } else if (t === EVT_HIT_SPIKE) {
        hasSpike = true;
        feel.addShake(0.42, comfort);
      } else if (t === EVT_WALL_BOUNCE) {
        if (audio && nowMs - lastAudioMs >= 40) {
          lastAudioMs = nowMs;
          audio.playUiClick?.(612);
        }
      } else if (t === EVT_POINT_PLAYER) {
        hasPointPlayer = true;
        feel.addShake(0.32, comfort);
      } else if (t === EVT_POINT_AI) {
        hasPointAi = true;
        feel.addShake(0.28, comfort);
      } else if (t === EVT_SET_WIN) {
        hasSetWin = true;
      } else if (t === EVT_SET_LOSE) {
        hasSetLose = true;
      } else if (t === EVT_NEW_RECORD) {
        hasNewRecord = true;
      }
    }

    if (audio) {
      if (hasSetWin) {
        audio.playChord?.(at, CHORD_WIN, 0.50, 0.24 * volScale, true);
      } else if (hasSetLose) {
        audio.playChord?.(at, CHORD_LOSE, 0.42, 0.20 * volScale, true);
      } else if (hasNewRecord) {
        audio.playChord?.(at, CHORD_WIN, 0.35, 0.18 * volScale, true);
      } else if (hasPointPlayer) {
        audio.playChord?.(at, CHORD_POINT, 0.30, 0.20 * volScale, true);
      } else if (hasPointAi) {
        audio.playLead?.(at, 52, 0.22, 0.15 * volScale);
      } else if (hasSpike) {
        audio.playChord?.(at, CHORD_SPIKE, 0.22, 0.22 * volScale, true);
      }
    }

    if (hasSetWin) {
      saveResult(true);
      showSetOverOverlay(true);
    } else if (hasSetLose) {
      saveResult(false);
      showSetOverOverlay(false);
    }

    engine.clearEvents();
  }

  function mapRailXToPlayerX(worldX) {
    // Map full 360px horizontal rail cleanly onto left half-court so single-hand thumb travel feels effortless
    const norm = Math.max(0, Math.min(1, (worldX - COURT_LEFT) / (COURT_RIGHT - COURT_LEFT)));
    const minX = COURT_LEFT + PLAYER_R;
    const maxX = NET_X - NET_HALF_W - PLAYER_R;
    return minX + norm * (maxX - minX);
  }

  function handlePointerDown(e) {
    if (destroyed || engine.state !== STATE_PLAYING) return;
    if (e.isPrimary === false) return;
    if (e.button !== undefined && e.button !== 0) return;
    if (performance.now() < resumeGuardUntil) return;
    if (e.target && e.target.closest && e.target.closest('[data-ui-control="1"]')) return;
    if (activePointerId !== null) return;

    audio?.unlock?.();
    clientToWorld(e.clientX, e.clientY, _pt);
    const x = _pt.x;
    const y = _pt.y;
    activePointerId = e.pointerId;
    pointerStartX = x;
    pointerStartY = y;
    pointerStartMs = performance.now();
    pointerFlickJumped = false;

    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}

    // Direct target on court half or full-width bottom rail
    const targetX = y >= FLOOR_Y - 12 ? mapRailXToPlayerX(x) : x;
    engine.setPointerTarget(targetX);
  }

  function handlePointerMove(e) {
    if (destroyed || activePointerId === null || e.pointerId !== activePointerId) return;
    if (engine.state !== STATE_PLAYING) return;
    clientToWorld(e.clientX, e.clientY, _pt);
    const x = _pt.x;
    const y = _pt.y;
    const targetX = y >= FLOOR_Y - 12 ? mapRailXToPlayerX(x) : x;
    engine.setPointerTarget(targetX);

    // Quick upward flick triggers jump
    if (!pointerFlickJumped && pointerStartY - y >= 26) {
      pointerFlickJumped = true;
      engine.triggerJump();
    }
  }

  function handlePointerUp(e) {
    if (activePointerId === null || e.pointerId !== activePointerId) return;
    clientToWorld(e.clientX, e.clientY, _pt);
    const x = _pt.x;
    const y = _pt.y;
    const elapsed = performance.now() - pointerStartMs;
    const dist = Math.hypot(x - pointerStartX, y - pointerStartY);

    releaseActivePointer();

    // Short crisp tap triggers jump (if not already flick-jumped)
    if (!pointerFlickJumped && elapsed < 220 && dist < 18 && engine.state === STATE_PLAYING) {
      engine.triggerJump();
    }
  }

  function handleHudClick(e) {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    if (e.detail > 0) btn.blur();
    audio?.unlock?.();
    audio?.playUiClick?.(680);

    const action = btn.dataset.action;
    if (action === "exit") {
      onExit?.();
    } else if (action === "diff") {
      hideOverlay();
      setResultSaved = false;
      engine.cycleDifficulty();
      syncHud();
    } else if (action === "pause") {
      if (engine.state === STATE_PAUSED) resumeGame();
      else pauseGame();
    }
  }

  function handleOverlayClick(e) {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    if (e.detail > 0) btn.blur();
    audio?.unlock?.();
    audio?.playUiClick?.(714);

    const action = btn.dataset.action;
    if (action === "resume") {
      resumeGame();
    } else if (action === "restart") {
      hideOverlay();
      setResultSaved = false;
      engine.resetSet(false);
      resumeGuardUntil = performance.now() + RESUME_GUARD_MS;
      syncHud();
    } else if (action === "next-set") {
      hideOverlay();
      const keepScore = engine.playerPoints >= WIN_POINTS;
      setResultSaved = false;
      engine.resetSet(keepScore);
      resumeGuardUntil = performance.now() + RESUME_GUARD_MS;
      syncHud();
    } else if (action === "cycle-diff") {
      hideOverlay();
      setResultSaved = false;
      engine.cycleDifficulty();
      syncHud();
    } else if (action === "exit") {
      onExit?.();
    }
  }

  function handleKeyDown(e) {
    if (destroyed) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key;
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
      if (key !== "Escape") return;
    }

    if (key === "Escape" || key === "p" || key === "P") {
      if (e.repeat) return;
      e.preventDefault();
      if (engine.state === STATE_PAUSED) resumeGame();
      else if (engine.state === STATE_PLAYING || engine.state === STATE_POINT_PAUSE) pauseGame();
      else if (key === "Escape") onExit?.();
      return;
    }

    if (engine.state === STATE_SET_OVER) {
      if (key === "Enter" || key === " ") {
        if (e.repeat) return;
        e.preventDefault();
        hideOverlay();
        const keepScore = engine.playerPoints >= WIN_POINTS;
        setResultSaved = false;
        engine.resetSet(keepScore);
        resumeGuardUntil = performance.now() + RESUME_GUARD_MS;
        syncHud();
      }
      return;
    }

    if (engine.state === STATE_PAUSED) return;
    if (performance.now() < resumeGuardUntil) return;

    if (key === "ArrowLeft" || key === "a" || key === "A") {
      e.preventDefault();
      audio?.unlock?.();
      engine.hasInteracted = true;
      engine.keyLeft = true;
    } else if (key === "ArrowRight" || key === "d" || key === "D") {
      e.preventDefault();
      audio?.unlock?.();
      engine.hasInteracted = true;
      engine.keyRight = true;
    } else if (key === "ArrowUp" || key === "w" || key === "W" || key === " ") {
      e.preventDefault();
      if (!e.repeat) {
        audio?.unlock?.();
        engine.triggerJump();
      }
    } else if (key === "r" || key === "R") {
      if (e.repeat) return;
      e.preventDefault();
      hideOverlay();
      setResultSaved = false;
      engine.resetSet(false);
      syncHud();
    } else if (key === "m" || key === "M") {
      if (e.repeat) return;
      e.preventDefault();
      hideOverlay();
      setResultSaved = false;
      engine.cycleDifficulty();
      syncHud();
    }
  }

  function handleKeyUp(e) {
    if (destroyed) return;
    const key = e.key;
    if (key === "ArrowLeft" || key === "a" || key === "A") engine.keyLeft = false;
    if (key === "ArrowRight" || key === "d" || key === "D") engine.keyRight = false;
  }

  function onVisibilityChange() {
    if (document.hidden) pauseGame();
  }

  function onWindowBlur() {
    pauseGame();
  }

  function drawDome(x, y, fill, glow, emblemColor, isPlayer, comfort) {
    ctx.save();
    if (!comfort) {
      ctx.beginPath();
      ctx.arc(x, y, PLAYER_R + 5, Math.PI, 0);
      ctx.closePath();
      ctx.fillStyle = glow;
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(x, y, PLAYER_R, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();

    // Colorblind dual-coded emblem inside dome: Circle for P1, Diamond for AI
    const ey = y - PLAYER_R * 0.44;
    ctx.fillStyle = emblemColor;
    if (isPlayer) {
      ctx.beginPath();
      ctx.arc(x, ey, 5.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(x, ey - 6.2);
      ctx.lineTo(x + 6.2, ey);
      ctx.lineTo(x, ey + 6.2);
      ctx.lineTo(x - 6.2, ey);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function render() {
    const comfort = isComfort();
    const theme = comfort ? COMFORT_THEME : VIVID_THEME;

    ctx.save();
    ctx.scale(dpr, dpr);

    const comfortKey = comfort ? 1 : 0;
    if (!bgGrad || bgGradH !== viewH || bgGradComfort !== comfortKey) {
      bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
      bgGrad.addColorStop(0, theme.bgTop);
      bgGrad.addColorStop(1, theme.bgBottom);
      bgGradH = viewH;
      bgGradComfort = comfortKey;
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.translate(offsetX + feel.shakeX * scale, offsetY + feel.shakeY * scale);
    ctx.scale(scale, scale);

    // Court backdrop (y = 176..476)
    drawRoundRect(ctx, COURT_LEFT, COURT_TOP, COURT_RIGHT - COURT_LEFT, FLOOR_Y - COURT_TOP, 14);
    ctx.fillStyle = theme.courtBg;
    ctx.fill();
    ctx.strokeStyle = theme.courtBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Giant subtle background set score numbers (left P1, right AI)
    ctx.save();
    ctx.font = "800 72px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = theme.scoreBigP1;
    ctx.fillText(String(engine.playerPoints), 96, 265);
    ctx.fillStyle = theme.scoreBigAI;
    ctx.fillText(String(engine.aiPoints), 264, 265);
    ctx.restore();

    // Floor glow line
    ctx.strokeStyle = theme.floorLine;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(COURT_LEFT + 6, FLOOR_Y);
    ctx.lineTo(COURT_RIGHT - 6, FLOOR_Y);
    ctx.stroke();

    // Center net + rounded cap
    ctx.save();
    if (!comfort) {
      ctx.fillStyle = theme.netGlow;
      ctx.fillRect(NET_X - NET_HALF_W - 2, NET_TOP_Y, (NET_HALF_W + 2) * 2, FLOOR_Y - NET_TOP_Y);
    }
    ctx.fillStyle = theme.netFill;
    ctx.fillRect(NET_X - NET_HALF_W, NET_TOP_Y, NET_HALF_W * 2, FLOOR_Y - NET_TOP_Y);
    ctx.beginPath();
    ctx.arc(NET_X, NET_TOP_Y, NET_CAP_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Floor landing shadow ring scaled by ball height
    const heightRatio = Math.max(0, Math.min(1, (FLOOR_Y - engine.bY) / (FLOOR_Y - COURT_TOP)));
    const shadowR = BALL_R * (1.25 - heightRatio * 0.65);
    ctx.save();
    ctx.strokeStyle = theme.shadowRing;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(engine.bX, FLOOR_Y - 2, shadowR, 3.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Ball trail
    for (let i = engine.trailCount - 1; i >= 1; i--) {
      const frac = 1 - i / engine.trailCount;
      ctx.globalAlpha = (comfort ? 0.16 : 0.34) * frac;
      ctx.fillStyle = engine.trailSpike[i] ? theme.ballSpike : theme.ballFill;
      ctx.beginPath();
      ctx.arc(engine.trailX[i], engine.trailY[i], BALL_R * (0.35 + 0.55 * frac), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Domes: P1 (left) and AI (right)
    drawDome(engine.pX, engine.pY, theme.p1Fill, theme.p1Glow, theme.p1Emblem, true, comfort);
    drawDome(engine.aiX, engine.aiY, theme.aiFill, theme.aiGlow, theme.aiEmblem, false, comfort);

    // Ball
    ctx.save();
    if (!comfort && engine.bSpiked) {
      ctx.beginPath();
      ctx.arc(engine.bX, engine.bY, BALL_R * 1.45, 0, Math.PI * 2);
      ctx.fillStyle = theme.ballGlow;
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(engine.bX, engine.bY, BALL_R, 0, Math.PI * 2);
    ctx.fillStyle = engine.bSpiked ? theme.ballSpike : theme.ballFill;
    ctx.fill();
    ctx.restore();

    // Particles
    for (let i = 0; i < engine.particleCount; i++) {
      const alpha = Math.max(0, engine.partLife[i] / engine.partMaxLife[i]);
      ctx.globalAlpha = comfort ? alpha * 0.5 : alpha;
      ctx.fillStyle = theme.particles[engine.partColor[i] % theme.particles.length];
      ctx.beginPath();
      ctx.arc(engine.partX[i], engine.partY[i], engine.partSize[i] * alpha, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Zero-occlusion bottom touch rail (y = 496..616)
    const railY = 500;
    const railH = 112;
    drawRoundRect(ctx, COURT_LEFT, railY, COURT_RIGHT - COURT_LEFT, railH, 16);
    ctx.fillStyle = theme.railBg;
    ctx.fill();
    ctx.strokeStyle = theme.railBorder;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Visual thumb-rail slider indicator synced to P1 position
    const minX = COURT_LEFT + PLAYER_R;
    const maxX = NET_X - NET_HALF_W - PLAYER_R;
    const pNorm = Math.max(0, Math.min(1, (engine.pX - minX) / (maxX - minX)));
    const knobX = COURT_LEFT + 28 + pNorm * (COURT_RIGHT - COURT_LEFT - 56);
    ctx.strokeStyle = theme.railBorder;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(COURT_LEFT + 28, railY + 46);
    ctx.lineTo(COURT_RIGHT - 28, railY + 46);
    ctx.stroke();

    ctx.fillStyle = theme.railKnob;
    ctx.beginPath();
    ctx.arc(knobX, railY + 46, 10, 0, Math.PI * 2);
    ctx.fill();

    // Concise operational hint inside rail (zero age stereotypes)
    ctx.fillStyle = theme.textSub;
    ctx.font = "500 12px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const hint = engine.rally > 1
      ? `連續來回 ${engine.rally} 拍 ・ 先得 ${WIN_POINTS} 分獲勝`
      : `左右拖曳走位 ・ 輕點或上滑起跳扣球（先得 ${WIN_POINTS} 分）`;
    ctx.fillText(hint, WORLD_W * 0.5, railY + 84);

    ctx.restore();
  }

  function frame(nowMs) {
    if (destroyed) return;
    const dt = lastFrameMs ? Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000)) : 0.016;
    lastFrameMs = nowMs;

    const comfort = isComfort();
    if (engine.state !== STATE_PAUSED) {
      feel.step(dt, comfort);
      engine.step(dt, comfort);
      flushEvents(nowMs);
    }
    syncHud();
    render();

    rafId = requestAnimationFrame(frame);
  }

  resize();
  syncHud();

  window.addEventListener("resize", resize);
  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("keyup", handleKeyUp);
  window.addEventListener("blur", onWindowBlur);
  document.addEventListener("visibilitychange", onVisibilityChange);
  canvas.addEventListener("pointerdown", handlePointerDown);
  window.addEventListener("pointermove", handlePointerMove);
  window.addEventListener("pointerup", handlePointerUp);
  window.addEventListener("pointercancel", handlePointerUp);
  hud.addEventListener("click", handleHudClick);
  overlay.addEventListener("click", handleOverlayClick);

  rafId = requestAnimationFrame(frame);

  return function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    releaseActivePointer();
    engine.keyLeft = false;
    engine.keyRight = false;
    engine.pJumpBuffer = 0;
    feel.reset();
    bgGrad = null;
    bgGradH = 0;
    bgGradComfort = -1;
    canvasRect = null;
    window.removeEventListener("resize", resize);
    window.removeEventListener("keydown", handleKeyDown);
    window.removeEventListener("keyup", handleKeyUp);
    window.removeEventListener("blur", onWindowBlur);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    canvas.removeEventListener("pointerdown", handlePointerDown);
    window.removeEventListener("pointermove", handlePointerMove);
    window.removeEventListener("pointerup", handlePointerUp);
    window.removeEventListener("pointercancel", handlePointerUp);
    hud.removeEventListener("click", handleHudClick);
    overlay.removeEventListener("click", handleOverlayClick);
    container.innerHTML = "";
  };
}
