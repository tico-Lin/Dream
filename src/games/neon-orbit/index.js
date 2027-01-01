/**
 * Dream 2.0 — NEON ORBIT Cartridge (120Hz One-Tap Dual-Track Ring Arcade)
 * Zero external dependencies, portrait-optimized 360x640 arena (safe zone y >= 166),
 * single-verb instant inner/outer track flip (full-canvas touch + Space/Arrow/W/S parity),
 * dual-coded rings (dashed inner vs solid outer), spiked hazard arcs, diamond energy orbs,
 * deterministic dailySeed support, BPM-locked pentatonic feedback with comfort gain attenuation,
 * comfortMode low-glare static backdrop, and strict Test 58 real-time auto-pause
 * (visibilitychange + window.blur, never auto-resume on focus, 180ms guard, full pause freeze).
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  RING_CX,
  RING_CY,
  INNER_R,
  OUTER_R,
  PLAYER_R,
  TRACK_INNER,
  STATE_PLAYING,
  STATE_PAUSED,
  STATE_OVER,
  EVT_FLIP,
  EVT_PASS,
  EVT_ORB,
  EVT_MILESTONE,
  EVT_NEW_RECORD,
  EVT_GAME_OVER,
  MAX_HAZARDS,
  MAX_PARTICLES,
  TRAIL_LEN,
  NeonOrbitEngine,
} from "./engine.js";

const RESUME_GUARD_MS = 180;
const PASS_AUDIO_THROTTLE_MS = 55;
const ORB_AUDIO_THROTTLE_MS = 60;
const INNER_DASH = Object.freeze([9, 6]);
const EMPTY_DASH = Object.freeze([]);
const PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
const CHORD_MILESTONE = [60, 64, 67, 72];
const CHORD_RECORD = [64, 69, 72, 76];
const CHORD_OVER = [48, 51, 55];

const VIVID_THEME = {
  bgTop: "#050914",
  bgBottom: "#0d1630",
  innerRing: "rgba(34, 211, 238, 0.58)",
  outerRing: "rgba(167, 139, 250, 0.65)",
  innerActive: "#22d3ee",
  outerActive: "#a78bfa",
  playerFill: "#22d3ee",
  playerOuterFill: "#c4b5fd",
  playerCore: "#f8fafc",
  hazardStroke: "#fb7185",
  hazardSpike: "#fda4af",
  orbFill: "#34d399",
  orbRing: "#a7f3d0",
  hubRing: "rgba(148, 163, 184, 0.16)",
  hubScore: "#f8fafc",
  hubSub: "rgba(226, 232, 240, 0.68)",
  hintText: "rgba(148, 163, 184, 0.55)",
  particles: ["#22d3ee", "#fb7185", "#34d399"],
};

const COMFORT_THEME = {
  bgTop: "#131824",
  bgBottom: "#192030",
  innerRing: "rgba(98, 174, 199, 0.55)",
  outerRing: "rgba(155, 142, 196, 0.60)",
  innerActive: "#62aec7",
  outerActive: "#9b8ec4",
  playerFill: "#62aec7",
  playerOuterFill: "#b7add8",
  playerCore: "#e2e8f0",
  hazardStroke: "#d17c8c",
  hazardSpike: "#e5a9b4",
  orbFill: "#68b594",
  orbRing: "#b8dfd0",
  hubRing: "rgba(148, 163, 184, 0.14)",
  hubScore: "#e2e8f0",
  hubSub: "rgba(203, 213, 225, 0.62)",
  hintText: "rgba(148, 163, 184, 0.48)",
  particles: ["#62aec7", "#d17c8c", "#68b594"],
};

function drawSpikedHazardArc(ctx, r, startAng, span, isInner, theme) {
  ctx.save();
  ctx.strokeStyle = theme.hazardStroke;
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(RING_CX, RING_CY, r, startAng, startAng + span);
  ctx.stroke();

  // Dual-coding: batched triangular sawtooth spikes along the arc (colorblind-safe)
  const spikeCount = Math.max(3, Math.round(span / 0.105));
  const step = span / spikeCount;
  const dir = isInner ? -1 : 1;
  const rBase = r + dir * 2.5;
  const rTip = r + dir * 10.5;
  ctx.fillStyle = theme.hazardSpike;
  ctx.beginPath();
  for (let s = 0; s < spikeCount; s++) {
    const a0 = startAng + s * step + step * 0.12;
    const aMid = startAng + (s + 0.5) * step;
    const a1 = startAng + (s + 1) * step - step * 0.12;
    ctx.moveTo(RING_CX + Math.cos(a0) * rBase, RING_CY + Math.sin(a0) * rBase);
    ctx.lineTo(RING_CX + Math.cos(aMid) * rTip, RING_CY + Math.sin(aMid) * rTip);
    ctx.lineTo(RING_CX + Math.cos(a1) * rBase, RING_CY + Math.sin(a1) * rBase);
    ctx.closePath();
  }
  ctx.fill();
  ctx.restore();
}

function drawDiamondOrb(ctx, r, angle, pulse, comfort, theme) {
  const ox = RING_CX + Math.cos(angle) * r;
  const oy = RING_CY + Math.sin(angle) * r;
  const sz = 7.5 + (comfort ? 0 : pulse * 1.6);

  ctx.save();
  ctx.translate(ox, oy);
  // Outer halo ring
  ctx.strokeStyle = theme.orbRing;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, sz + 3.5, 0, Math.PI * 2);
  ctx.stroke();

  // Dual-coding: solid diamond shape (distinct from spiked hazards & circular player)
  ctx.fillStyle = theme.orbFill;
  ctx.beginPath();
  ctx.moveTo(0, -sz);
  ctx.lineTo(sz, 0);
  ctx.lineTo(0, sz);
  ctx.lineTo(-sz, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawOrbitPlayer(ctx, x, y, angle, track, flipFlash, comfort, theme) {
  ctx.save();
  ctx.translate(x, y);
  // Point tangent to clockwise orbit direction
  ctx.rotate(angle + Math.PI * 0.5);

  const scale = 1 + (comfort ? 0 : flipFlash * 0.22);
  ctx.scale(scale, scale);

  // Directional arrowhead capsule (dual-coded shape)
  ctx.fillStyle = track === TRACK_INNER ? theme.playerFill : theme.playerOuterFill;
  ctx.beginPath();
  ctx.moveTo(PLAYER_R + 3, 0);
  ctx.lineTo(-PLAYER_R * 0.8, -PLAYER_R * 0.78);
  ctx.lineTo(-PLAYER_R * 0.35, 0);
  ctx.lineTo(-PLAYER_R * 0.8, PLAYER_R * 0.78);
  ctx.closePath();
  ctx.fill();

  // Bright core dot
  ctx.fillStyle = theme.playerCore;
  ctx.beginPath();
  ctx.arc(1.5, 0, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function mountNeonOrbit(container, { audio, getSettings, onExit, onScoreSaved, dailySeed = null }) {
  const hasDailySeed = Number.isFinite(dailySeed);
  const dailyBaseSeed = hasDailySeed ? Math.trunc(dailySeed) >>> 0 : null;

  function resolveRunSeed() {
    if (dailyBaseSeed !== null) {
      return ((dailyBaseSeed ^ 0x517cc1b7) >>> 0) || 1;
    }
    return ((Date.now() ^ ((Math.random() * 0xffffffff) >>> 0)) >>> 0) || 1;
  }

  container.innerHTML = "";
  container.className = "bd-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "bd-canvas";
  canvas.style.touchAction = "none";
  canvas.setAttribute("aria-label", "星環躍遷 NEON ORBIT 遊戲舞台");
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
      <button type="button" class="bd-btn-icon" data-action="pause" data-ui-control="1" aria-label="暫停遊戲">⏸</button>
    </div>
  `;
  container.appendChild(hud);

  const overlay = document.createElement("div");
  overlay.className = "bd-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "noDialogTitle");
  overlay.style.display = "none";
  container.appendChild(overlay);

  const scoreEl = hud.querySelector('[data-field="score"]');
  const bestEl = hud.querySelector('[data-field="best"]');

  const ctx = canvas.getContext("2d", { alpha: false });
  const feel = new FeelKit();
  const engine = new NeonOrbitEngine(resolveRunSeed());

  const savedRec = loadState()?.records?.["neon-orbit"] || null;
  let bestScore = savedRec?.bestScore || 0;
  engine.setBestScoreRef(bestScore);
  bestEl.textContent = String(bestScore);

  let viewW = WORLD_W;
  let viewH = WORLD_H;
  let dpr = 1;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;

  let bgGrad = null;
  let bgGradH = 0;
  let bgGradComfort = -1;

  let lastHudScore = -1;
  let lastHudBest = -1;
  let resultSaved = false;
  let guardUntilMs = 0;
  let lastPassAudioMs = 0;
  let lastOrbAudioMs = 0;
  let destroyed = false;
  let rafId = 0;
  let lastFrameMs = 0;

  function isComfort() {
    return Boolean(getSettings && getSettings().comfortMode);
  }

  function resize() {
    if (destroyed) return;
    const rect = container.getBoundingClientRect();
    viewW = Math.max(320, Math.round(rect.width || WORLD_W));
    viewH = Math.max(480, Math.round(rect.height || WORLD_H));
    dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));

    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = `${viewW}px`;
    canvas.style.height = `${viewH}px`;

    scale = Math.min(viewW / WORLD_W, viewH / WORLD_H);
    offsetX = (viewW - WORLD_W * scale) * 0.5;
    offsetY = (viewH - WORLD_H * scale) * 0.5;
    if (engine.state === STATE_PAUSED) {
      render(isComfort());
    }
  }

  function hideOverlay() {
    overlay.style.display = "none";
    overlay.innerHTML = "";
  }

  function showPauseOverlay() {
    overlay.setAttribute("aria-label", "遊戲已暫停");
    overlay.innerHTML = `
      <div class="bd-card">
        <h2 id="noDialogTitle" class="bd-title">已暫停</h2>
        <p class="bd-sub">${hasDailySeed ? "每日同盤 · 點擊畫面或按空白鍵切換內外星環" : "點擊畫面或按空白鍵切換內外星環"}</p>
        <div class="bd-actions">
          <button type="button" class="bd-btn bd-btn-primary" data-action="resume" data-ui-control="1">繼續躍遷</button>
          <button type="button" class="bd-btn" data-action="restart" data-ui-control="1">重新開始</button>
          <button type="button" class="bd-btn" data-action="exit" data-ui-control="1">返回大廳</button>
        </div>
      </div>
    `;
    overlay.style.display = "flex";
    overlay.querySelector('[data-action="resume"]')?.focus?.({ preventScroll: true });
  }

  function showGameOverOverlay(isNewBest = false) {
    overlay.setAttribute("aria-label", "本局結算");
    overlay.innerHTML = `
      <div class="bd-card">
        <h2 id="noDialogTitle" class="bd-title">${isNewBest ? "刷新紀錄" : "星環終止"}</h2>
        ${hasDailySeed ? '<p class="bd-sub">每日同盤</p>' : ""}
        <div class="bd-summary">
          <div class="bd-sum-item"><span>分數</span><strong>${engine.score}</strong></div>
          <div class="bd-sum-item"><span>連擊</span><strong>${engine.bestCombo}</strong></div>
          <div class="bd-sum-item"><span>最高</span><strong>${bestScore}</strong></div>
        </div>
        <div class="bd-actions">
          <button type="button" class="bd-btn bd-btn-primary" data-action="restart" data-ui-control="1">再來一局</button>
          <button type="button" class="bd-btn" data-action="exit" data-ui-control="1">返回大廳</button>
        </div>
      </div>
    `;
    overlay.style.display = "flex";
    overlay.querySelector('[data-action="restart"]')?.focus?.({ preventScroll: true });
  }

  function pauseGame() {
    if (destroyed || engine.state !== STATE_PLAYING) return;
    if (engine.pause()) {
      guardUntilMs = performance.now() + RESUME_GUARD_MS;
      showPauseOverlay();
    }
  }

  function resumeGame() {
    if (destroyed || engine.state !== STATE_PAUSED) return;
    if (performance.now() < guardUntilMs) return;
    if (engine.resume()) {
      guardUntilMs = performance.now() + RESUME_GUARD_MS;
      lastFrameMs = performance.now();
      hideOverlay();
      if (audio) audio.playUiClick(680);
    }
  }

  function saveFinalResult() {
    if (resultSaved || engine.score <= 0) return false;
    resultSaved = true;
    const prevBest = bestScore;
    const rank =
      engine.score >= 60 ? "S" : engine.score >= 35 ? "A" : engine.score >= 16 ? "B" : "C";
    const res = recordGameResult("neon-orbit", {
      score: engine.score,
      combo: engine.bestCombo,
      rank,
    });
    if (res?.record?.bestScore > bestScore) {
      bestScore = res.record.bestScore;
      engine.setBestScoreRef(bestScore);
    }
    if (onScoreSaved) onScoreSaved(res);
    return Boolean(res?.isNewBest ?? engine.score > prevBest);
  }

  function restartGame() {
    if (destroyed) return;
    if (engine.score > 0 && !resultSaved) saveFinalResult();
    audio?.unlock?.();
    engine.reset(resolveRunSeed());
    engine.setBestScoreRef(bestScore);
    feel.reset?.();
    resultSaved = false;
    lastPassAudioMs = 0;
    lastOrbAudioMs = 0;
    guardUntilMs = performance.now() + RESUME_GUARD_MS;
    lastFrameMs = performance.now();
    hideOverlay();
    if (audio) audio.playUiClick(740);
  }

  function processEvents(comfort) {
    if (!engine.eventCount) return;
    const now = performance.now();
    const audioNow = audio?.currentTime || 0;
    const gainScale = comfort ? 0.78 : 1;

    for (let i = 0; i < engine.eventCount; i++) {
      const evt = engine.events[i];
      if (evt === EVT_FLIP) {
        if (audio) audio.playUiClick(engine.track === TRACK_INNER ? 540 : 760);
        feel.addShake(0.1, comfort);
      } else if (evt === EVT_PASS) {
        if (audio && now - lastPassAudioMs >= PASS_AUDIO_THROTTLE_MS) {
          lastPassAudioMs = now;
          const midi = PENTATONIC[engine.combo % PENTATONIC.length];
          audio.playLead(audioNow, midi, 0.08, 0.18 * gainScale);
        }
      } else if (evt === EVT_ORB) {
        if (audio && now - lastOrbAudioMs >= ORB_AUDIO_THROTTLE_MS) {
          lastOrbAudioMs = now;
          const midi = PENTATONIC[(engine.combo + 2) % PENTATONIC.length] + 12;
          audio.playLead(audioNow, Math.min(93, midi), 0.11, 0.22 * gainScale);
        }
        feel.addShake(0.2, comfort);
      } else if (evt === EVT_MILESTONE) {
        if (audio) audio.playChord(audioNow, CHORD_MILESTONE, 0.24, 0.20 * gainScale, false);
        feel.addShake(0.34, comfort);
      } else if (evt === EVT_NEW_RECORD) {
        if (audio) audio.playChord(audioNow, CHORD_RECORD, 0.30, 0.24 * gainScale, true);
      } else if (evt === EVT_GAME_OVER) {
        if (audio) audio.playChord(audioNow, CHORD_OVER, 0.34, 0.26 * gainScale, true);
        feel.addShake(0.58, comfort);
        const isNewBest = saveFinalResult();
        showGameOverOverlay(isNewBest);
      }
    }
  }

  function handleUiAction(action, targetBtn, e) {
    if (targetBtn && e && e.detail > 0 && typeof targetBtn.blur === "function") {
      targetBtn.blur();
    }
    if (action === "exit") {
      if (engine.score > 0 && !resultSaved) saveFinalResult();
      if (audio) audio.playUiClick(460);
      if (onExit) onExit();
    } else if (action === "pause") {
      if (engine.state === STATE_PLAYING) {
        if (audio) audio.playUiClick(520);
        pauseGame();
      } else if (engine.state === STATE_PAUSED) {
        resumeGame();
      }
    } else if (action === "resume") {
      resumeGame();
    } else if (action === "restart") {
      restartGame();
    }
  }

  function onHudClick(e) {
    const btn = e.target && e.target.closest ? e.target.closest("[data-action]") : null;
    if (!btn) return;
    e.stopPropagation();
    handleUiAction(btn.dataset.action, btn, e);
  }

  function onOverlayClick(e) {
    const btn = e.target && e.target.closest ? e.target.closest("[data-action]") : null;
    if (!btn) return;
    e.stopPropagation();
    handleUiAction(btn.dataset.action, btn, e);
  }

  function onCanvasPointerDown(e) {
    if (destroyed) return;
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target && e.target.closest && e.target.closest('[data-ui-control="1"]')) return;
    if (performance.now() < guardUntilMs) return;
    if (e.cancelable) e.preventDefault();
    audio?.unlock?.();
    if (engine.state === STATE_PLAYING) {
      engine.flipTrack();
      processEvents(isComfort());
    }
  }

  function onKeyDown(e) {
    if (destroyed || e.repeat) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target && (e.target.isContentEditable || e.target.closest?.("input, textarea, select"))) return;

    const code = e.code;
    if (code === "Escape" || code === "KeyP") {
      e.preventDefault();
      if (engine.state === STATE_PLAYING) pauseGame();
      else if (engine.state === STATE_PAUSED) resumeGame();
      return;
    }
    if (code === "KeyR" && engine.state === STATE_OVER) {
      e.preventDefault();
      restartGame();
      return;
    }
    if (code === "Space" && e.target?.closest?.("button, [data-ui-control]")) return;
    if (
      code === "Space" ||
      code === "ArrowUp" ||
      code === "ArrowDown" ||
      code === "KeyW" ||
      code === "KeyS"
    ) {
      if (performance.now() < guardUntilMs) return;
      if (engine.state === STATE_PLAYING) {
        e.preventDefault();
        audio?.unlock?.();
        engine.flipTrack();
        processEvents(isComfort());
      }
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

  function render(comfort) {
    const theme = comfort ? COMFORT_THEME : VIVID_THEME;

    if (!bgGrad || bgGradH !== viewH || bgGradComfort !== (comfort ? 1 : 0)) {
      bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
      bgGrad.addColorStop(0, theme.bgTop);
      bgGrad.addColorStop(1, theme.bgBottom);
      bgGradH = viewH;
      bgGradComfort = comfort ? 1 : 0;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.save();
    ctx.translate(offsetX + feel.shakeX, offsetY + feel.shakeY);
    ctx.scale(scale, scale);

    // Subtle center hub pulse ring (static in comfortMode)
    const hubR = 46 + (comfort ? 0 : engine.beatPulse * 3.5);
    ctx.strokeStyle = theme.hubRing;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(RING_CX, RING_CY, hubR, 0, Math.PI * 2);
    ctx.stroke();

    // Dual-coded Outer Track (solid ring)
    ctx.strokeStyle = engine.track === TRACK_INNER ? theme.outerRing : theme.outerActive;
    ctx.lineWidth = engine.track === TRACK_INNER ? 2.2 : 3.4;
    ctx.setLineDash(EMPTY_DASH);
    ctx.beginPath();
    ctx.arc(RING_CX, RING_CY, OUTER_R, 0, Math.PI * 2);
    ctx.stroke();

    // Dual-coded Inner Track (dashed ring — unmistakable without color)
    ctx.strokeStyle = engine.track === TRACK_INNER ? theme.innerActive : theme.innerRing;
    ctx.lineWidth = engine.track === TRACK_INNER ? 3.4 : 2.2;
    ctx.setLineDash(INNER_DASH);
    ctx.beginPath();
    ctx.arc(RING_CX, RING_CY, INNER_R, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash(EMPTY_DASH);

    // Active Hazard Arcs (spiked dual-coded)
    for (let i = 0; i < MAX_HAZARDS; i++) {
      if (engine.hazActive[i] === 0) continue;
      const isInner = engine.hazTrack[i] === TRACK_INNER;
      const r = isInner ? INNER_R : OUTER_R;
      drawSpikedHazardArc(ctx, r, engine.hazAngle[i], engine.hazSpan[i], isInner, theme);
    }

    // Bonus Diamond Energy Orb
    if (engine.orbActive === 1) {
      const orbR = engine.orbTrack === TRACK_INNER ? INNER_R : OUTER_R;
      drawDiamondOrb(ctx, orbR, engine.orbAngle, engine.beatPulse, comfort, theme);
    }

    // Player Trail (zero-GC ring buffer)
    if (engine.trailCount > 1) {
      ctx.save();
      for (let t = 0; t < engine.trailCount; t++) {
        const idx = (engine.trailHead - 1 - t + TRAIL_LEN) % TRAIL_LEN;
        const ratio = 1 - t / engine.trailCount;
        ctx.globalAlpha = ratio * (comfort ? 0.28 : 0.45);
        ctx.fillStyle = engine.track === TRACK_INNER ? theme.playerFill : theme.playerOuterFill;
        ctx.beginPath();
        ctx.arc(engine.trailX[idx], engine.trailY[idx], 2 + ratio * 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Player Chevron Orb
    if (engine.state !== STATE_OVER) {
      const px = RING_CX + Math.cos(engine.playerAngle) * engine.visualR;
      const py = RING_CY + Math.sin(engine.playerAngle) * engine.visualR;
      drawOrbitPlayer(ctx, px, py, engine.playerAngle, engine.track, engine.flipFlash, comfort, theme);
    }

    // Particles (zero-GC pool)
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (engine.partLife[i] <= 0) continue;
      const alpha = engine.partLife[i] / engine.partMaxLife[i];
      ctx.globalAlpha = comfort ? alpha * 0.65 : alpha;
      ctx.fillStyle = theme.particles[engine.partColorIdx[i] % theme.particles.length];
      ctx.beginPath();
      ctx.arc(engine.partX[i], engine.partY[i], 2.2 + alpha * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Center Hub Score & Combo Readout
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = theme.hubScore;
    ctx.font = "700 30px system-ui, -apple-system, sans-serif";
    ctx.fillText(String(engine.score), RING_CX, RING_CY - (engine.combo >= 2 ? 6 : 0));

    if (engine.combo >= 2) {
      ctx.fillStyle = theme.hubSub;
      ctx.font = "600 13px system-ui, -apple-system, sans-serif";
      ctx.fillText(`×${engine.combo}`, RING_CX, RING_CY + 18);
    }

    // Minimal 3-second zero-text icon cue on opening seconds (fades out once score >= 2)
    if (engine.score < 2 && engine.state === STATE_PLAYING) {
      ctx.fillStyle = theme.hintText;
      ctx.font = "600 13px system-ui, -apple-system, sans-serif";
      ctx.fillText(hasDailySeed ? "每日同盤 · TAP / SPACE ⇄" : "TAP / SPACE ⇄", RING_CX, 576);
    }

    ctx.restore();

    // Update DOM HUD only when changed (zero per-frame DOM thrash)
    if (engine.score !== lastHudScore) {
      lastHudScore = engine.score;
      scoreEl.textContent = String(engine.score);
    }
    const displayBest = Math.max(bestScore, engine.score);
    if (displayBest !== lastHudBest) {
      lastHudBest = displayBest;
      bestEl.textContent = String(displayBest);
    }
  }

  function frame(now) {
    if (destroyed) return;
    if (engine.state === STATE_PAUSED) {
      lastFrameMs = now;
      rafId = requestAnimationFrame(frame);
      return;
    }

    const dt = lastFrameMs > 0 ? Math.min(0.05, (now - lastFrameMs) / 1000) : 1 / 60;
    lastFrameMs = now;

    const comfort = isComfort();
    engine.update(dt);
    processEvents(comfort);
    feel.step(dt, comfort);
    render(comfort);

    rafId = requestAnimationFrame(frame);
  }

  resize();
  hud.addEventListener("click", onHudClick);
  overlay.addEventListener("click", onOverlayClick);
  canvas.addEventListener("pointerdown", onCanvasPointerDown, { passive: false });
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("resize", resize);
  window.addEventListener("blur", onWindowBlur);
  document.addEventListener("visibilitychange", onVisibilityChange);

  lastFrameMs = performance.now();
  rafId = requestAnimationFrame(frame);

  return function destroy() {
    if (destroyed) return;
    if (engine.score > 0 && !resultSaved) saveFinalResult();
    destroyed = true;
    if (rafId) cancelAnimationFrame(rafId);
    hud.removeEventListener("click", onHudClick);
    overlay.removeEventListener("click", onOverlayClick);
    canvas.removeEventListener("pointerdown", onCanvasPointerDown);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("resize", resize);
    window.removeEventListener("blur", onWindowBlur);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    feel.reset?.();
    bgGrad = null;
    bgGradH = 0;
    bgGradComfort = -1;
    container.innerHTML = "";
  };
}
