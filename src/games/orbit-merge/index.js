/**
 * Dream 2.0 — ORBIT MERGE Cartridge (3-Tier Physics Merge & Pentatonic Chime, v2.89.0)
 * Zero-text 3-second onboarding, thumb-safe aiming, triple-coded planets,
 * 3-tier objective difficulty (.pb-mode-bar), dailySeed parity, per-tier DRM2- trackId,
 * throttled pentatonic synth chimes, and isolated cartridge teardown.
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  DROP_Y,
  DANGER_Y,
  PLANETS,
} from "./planets.js";
import {
  OrbitMergeEngine,
  ORBIT_MERGE_MODES,
  ORBIT_MERGE_MODE_ORDER,
  normalizeOrbitMergeMode,
  makeMulberry32,
  MAX_BODIES,
  EVT_MERGE,
  EVT_SUPERNOVA,
  EVT_DROP,
  EVT_GAME_OVER,
} from "./engine.js";

const AUDIO_MIN_GAP_SEC = 0.038; // Prevent polyphony clipping during huge chains
const DASH_DANGER = Object.freeze([8, 8]);
const DASH_AIM = Object.freeze([5, 7]);
const DROP_PENTATONIC_MIDI = Object.freeze([52, 54, 56, 59, 61]);
const PLANET_FONT_BY_TIER = Object.freeze(
  PLANETS.map((p) => `800 ${Math.max(10, Math.round(p.r * 0.48))}px system-ui, sans-serif`)
);
const TIER_LABELS = Object.freeze(PLANETS.map((_, i) => String(i + 1)));

function isInteractiveControl(el) {
  if (!el) return false;
  if (
    el.tagName === "INPUT" ||
    el.tagName === "TEXTAREA" ||
    el.tagName === "SELECT" ||
    el.tagName === "BUTTON" ||
    el.isContentEditable
  ) {
    return true;
  }
  return Boolean(el.closest && el.closest("[data-ui-control]"));
}

export function mountOrbitMerge(container, { audio, dailySeed = null, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.className = "game-stage orbit-merge-stage";

  const hasDailySeed = Number.isFinite(dailySeed);
  let selectedMode = "standard";

  function resolveRunSeed() {
    if (hasDailySeed) return (dailySeed >>> 0) || 1;
    return ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0) || 1;
  }

  function readTierBest(mode) {
    const rec = loadState().records?.["orbit-merge"];
    if (rec?.tracks?.[mode]?.bestScore != null) {
      return rec.tracks[mode].bestScore;
    }
    return mode === "standard" ? rec?.bestScore || 0 : 0;
  }

  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
  canvas.setAttribute("aria-label", "星際合成彈珠 ORBIT MERGE 遊戲畫布");
  container.appendChild(canvas);
  const ctx = canvas.getContext("2d");

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <button type="button" class="pill-btn" data-ui-control="1" id="omBackBtn" aria-label="返回大廳">← 大廳</button>
    <div class="bd-score-box">
      <div class="bd-score-val" id="omScore">0</div>
      <div class="bd-stems"><span class="on" id="omBest">最佳 0</span></div>
    </div>
    <button type="button" class="pill-btn" data-ui-control="1" id="omRestartBtn" aria-label="重新開始">↻</button>
  `;
  container.appendChild(hud);

  const modeBar = document.createElement("div");
  modeBar.className = "pb-mode-bar";
  modeBar.setAttribute("role", "group");
  modeBar.setAttribute("aria-label", "選擇難度");
  modeBar.setAttribute("data-ui-control", "1");
  modeBar.innerHTML = ORBIT_MERGE_MODE_ORDER.map((id) => {
    const spec = ORBIT_MERGE_MODES[id];
    const active = id === selectedMode;
    return `<button type="button" class="pb-mode-btn${active ? " is-active" : ""}" data-mode="${id}" data-ui-control="1" aria-pressed="${active ? "true" : "false"}">${spec.label}</button>`;
  }).join("");
  container.appendChild(modeBar);

  const overlay = document.createElement("div");
  overlay.className = "bd-overlay hidden";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "星際合成彈珠 結算");
  container.appendChild(overlay);

  const engine = new OrbitMergeEngine(makeMulberry32(resolveRunSeed()), { mode: selectedMode });
  const feel = new FeelKit(140, 20);

  const scoreEl = hud.querySelector("#omScore");
  const bestEl = hud.querySelector("#omBest");
  const backBtn = hud.querySelector("#omBackBtn");
  const restartBtn = hud.querySelector("#omRestartBtn");
  const modeBtns = Array.from(modeBar.querySelectorAll(".pb-mode-btn"));

  let bestScore = readTierBest(selectedMode);
  let resultSaved = false;

  function renderBestText() {
    const dailyTag = hasDailySeed ? " ・ 每日同盤" : "";
    bestEl.textContent = `最佳 ${bestScore.toLocaleString()}${dailyTag}`;
  }
  renderBestText();

  function syncModeButtons() {
    for (const btn of modeBtns) {
      const active = btn.dataset.mode === selectedMode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    }
  }

  let rafId = 0;
  let lastFrameMs = 0;
  let destroyed = false;
  let lastAudioTime = -1;

  // Viewport transform cache (updated only on resize)
  let viewW = 360;
  let viewH = 640;
  let dpr = 1;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let canvasRect = { left: 0, top: 0, width: 360, height: 640 };

  let bgGrad = null;
  let bgGradH = 0;
  let bgGradComfort = null;

  let isDragging = false;
  let activePointerId = null;
  let floatText = "";
  let floatTimer = 0;
  let floatX = WORLD_W * 0.5;
  let floatY = WORLD_H * 0.4;
  let floatColor = "#ffd166";

  function resize() {
    const rect = container.getBoundingClientRect();
    viewW = Math.max(280, rect.width || window.innerWidth);
    viewH = Math.max(440, rect.height || window.innerHeight);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(viewW * dpr);
    canvas.height = Math.floor(viewH * dpr);

    // Clear #stageQuickControls (y: 66..162, right edge) & .pb-mode-bar (y: 78..132) + bottom room for 1->10 strip
    const topPad = viewW < 500 ? 116 : 78;
    const stageTopPad = viewW < 500 ? topPad : Math.max(topPad, 118);
    const botPad = 34;
    const availH = Math.max(300, viewH - stageTopPad - botPad);
    const availW = Math.max(240, viewW - 24);
    scale = Math.min(availW / WORLD_W, availH / WORLD_H);
    offsetX = (viewW - WORLD_W * scale) * 0.5;
    offsetY = stageTopPad + (availH - WORLD_H * scale) * 0.5;
    canvasRect = canvas.getBoundingClientRect();
  }

  function clientToWorldX(clientX) {
    const left = canvasRect && canvasRect.width > 0 ? canvasRect.left : 0;
    const safeScale = scale > 0 ? scale : 1;
    return (clientX - left - offsetX) / safeScale;
  }

  function persistScore(notifyHub = true) {
    if (resultSaved || engine.score <= 0) return null;
    resultSaved = true;
    const summary = engine.getSummary();
    const saved = recordGameResult("orbit-merge", summary);
    bestScore = readTierBest(selectedMode);
    renderBestText();
    if (notifyHub && onScoreSaved) onScoreSaved(saved);
    return saved;
  }

  function startNewRun() {
    persistScore(false);
    audio.unlock();
    engine.setMode(selectedMode, makeMulberry32(resolveRunSeed()));
    feel.reset();
    resultSaved = false;
    floatTimer = 0;
    bestScore = readTierBest(selectedMode);
    renderBestText();
    overlay.classList.add("hidden");
    scoreEl.textContent = "0";
  }

  function onModeClick(e) {
    const btn = e.target && e.target.closest ? e.target.closest(".pb-mode-btn") : null;
    if (!btn) return;
    if (e.detail > 0) btn.blur();
    const nextMode = normalizeOrbitMergeMode(btn.dataset.mode);
    if (nextMode === selectedMode && !engine.gameOver) return;
    const modeIdx = ORBIT_MERGE_MODE_ORDER.indexOf(nextMode);
    audio.playUiClick(modeIdx === 0 ? 640 : modeIdx === 2 ? 780 : 700);
    persistScore(false);
    selectedMode = nextMode;
    syncModeButtons();
    startNewRun();
  }

  function showGameOver(summary, isNewBest) {
    const modeLabel = ORBIT_MERGE_MODES[selectedMode].label;
    const dailyTag = hasDailySeed ? " ・ 每日同盤" : "";
    overlay.setAttribute("aria-label", `星際合成彈珠 ${modeLabel} 結算`);
    overlay.classList.remove("hidden");
    const maxPlanet = PLANETS[summary.maxTier];
    overlay.innerHTML = `
      <div class="bd-card bd-results" data-ui-control="1">
        <div class="bd-rank-badge rank-${summary.rank}">${summary.rank}</div>
        ${isNewBest ? '<div class="bd-new-best">NEW BEST! 刷新紀錄</div>' : ""}
        <h2 class="bd-title">星際合成彈珠 ・ ${modeLabel}${dailyTag}</h2>
        <div class="bd-big-score">${summary.score.toLocaleString()}</div>
        <div class="bd-stats-grid">
          <div><span>最高星球</span><strong>${maxPlanet.name} (Lv.${summary.maxTier + 1})</strong></div>
          <div><span>最高連鎖</span><strong>${summary.combo}x</strong></div>
        </div>
        <div class="bd-actions">
          <button type="button" class="primary-cta" data-ui-control="1" id="omPlayAgain">再玩一局</button>
          <button type="button" class="secondary-cta" data-ui-control="1" id="omReturnHub">返回大廳</button>
        </div>
      </div>
    `;
    const playAgainBtn = overlay.querySelector("#omPlayAgain");
    const returnHubBtn = overlay.querySelector("#omReturnHub");
    playAgainBtn.addEventListener("click", (e) => {
      if (e.detail > 0) playAgainBtn.blur();
      audio.playUiClick(700);
      startNewRun();
    });
    returnHubBtn.addEventListener("click", (e) => {
      if (e.detail > 0) returnHubBtn.blur();
      audio.playUiClick(520);
      onExit();
    });
    if (playAgainBtn && typeof playAgainBtn.focus === "function") {
      playAgainBtn.focus({ preventScroll: true });
    }
  }

  function onPointerDown(e) {
    if (e.target && e.target.closest && e.target.closest("[data-ui-control]")) return;
    if (engine.gameOver || isDragging) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.cancelable) e.preventDefault();
    if (engine.paused) {
      engine.paused = false;
      lastFrameMs = 0;
    }
    audio.unlock();
    canvasRect = canvas.getBoundingClientRect();
    isDragging = true;
    activePointerId = e.pointerId;
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(e.pointerId); } catch {}
    }
    engine.setAimX(clientToWorldX(e.clientX));
  }

  function onPointerMove(e) {
    if (!isDragging || e.pointerId !== activePointerId) return;
    if (e.cancelable) e.preventDefault();
    engine.setAimX(clientToWorldX(e.clientX));
  }

  function onPointerUp(e) {
    if (!isDragging || e.pointerId !== activePointerId) return;
    isDragging = false;
    activePointerId = null;
    engine.setAimX(clientToWorldX(e.clientX));
    engine.drop(engine.aimX);
  }

  function onPointerCancel(e) {
    if (!isDragging || (e && e.pointerId !== activePointerId)) return;
    isDragging = false;
    activePointerId = null;
  }

  function onWindowBlur() {
    onPointerCancel(null);
    engine.paused = true;
  }

  function onWindowFocus() {
    if (!document.hidden && !engine.gameOver) {
      engine.paused = false;
      lastFrameMs = 0;
    }
  }

  function onVisibilityChange() {
    if (document.hidden) {
      onPointerCancel(null);
      engine.paused = true;
    } else if (!engine.gameOver) {
      engine.paused = false;
      lastFrameMs = 0;
    }
  }

  function onKeyDown(e) {
    if (engine.gameOver || e.metaKey || e.ctrlKey || e.altKey) return;
    if (isInteractiveControl(e.target)) return;
    if (engine.paused) {
      engine.paused = false;
      lastFrameMs = 0;
    }
    if (e.code === "ArrowLeft" || e.code === "KeyA") {
      e.preventDefault();
      engine.setAimX(engine.aimX - 24);
    } else if (e.code === "ArrowRight" || e.code === "KeyD") {
      e.preventDefault();
      engine.setAimX(engine.aimX + 24);
    } else if ((e.code === "Space" || e.code === "Enter" || e.code === "ArrowDown") && !e.repeat) {
      e.preventDefault();
      audio.unlock();
      engine.drop(engine.aimX);
    } else if (e.code === "KeyR" && !e.repeat) {
      e.preventDefault();
      startNewRun();
    }
  }

  canvas.addEventListener("pointerdown", onPointerDown, { passive: false });
  canvas.addEventListener("lostpointercapture", onPointerCancel);
  modeBar.addEventListener("click", onModeClick);
  window.addEventListener("pointermove", onPointerMove, { passive: false });
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerCancel);
  window.addEventListener("blur", onWindowBlur);
  window.addEventListener("focus", onWindowFocus);
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("keydown", onKeyDown);

  backBtn.addEventListener("click", (e) => {
    if (e.detail > 0) backBtn.blur();
    audio.playUiClick(520);
    onExit();
  });

  restartBtn.addEventListener("click", (e) => {
    if (e.detail > 0) restartBtn.blur();
    audio.playUiClick(660);
    startNewRun();
  });

  function flushEngineEvents() {
    const comfort = getSettings().comfortMode;
    const now = audio.currentTime;

    for (let i = 0; i < engine.evtCount; i++) {
      const type = engine.evtType[i];
      const ex = engine.evtX[i];
      const ey = engine.evtY[i];
      const tier = engine.evtTier[i];
      const combo = engine.evtCombo[i];
      const midi = engine.evtMidi[i];
      const gain = engine.evtScore[i];

      if (type === EVT_DROP) {
        if (audio.ctx) {
          const dropMidi = DROP_PENTATONIC_MIDI[Math.min(DROP_PENTATONIC_MIDI.length - 1, Math.max(0, tier))];
          audio.playLead(now, dropMidi, 0.09, comfort ? 0.12 : 0.15);
        } else {
          audio.playUiClick(460);
        }
      } else if (type === EVT_MERGE) {
        const planet = PLANETS[tier];
        if (audio.ctx && now - lastAudioTime >= AUDIO_MIN_GAP_SEC) {
          audio.playLead(now, midi, 0.22, 0.22);
          if (combo >= 3) audio.playKick(now, 0.45);
          lastAudioTime = now;
        }
        feel.spawnBurst(ex, ey, Math.min(20, 8 + tier * 2), planet.color, 70, 240, 4.5, comfort);
        feel.spawnRing(ex, ey, planet.r * 0.7, planet.r * 1.9, planet.color, 0.34, 4, comfort);
        feel.addShake(Math.min(0.45, 0.1 + tier * 0.035), comfort);
        if (tier >= 4 || combo >= 2) feel.vibrate(10, comfort);

        floatText = combo >= 2 ? `${combo}x 連鎖 +${gain}` : `+${gain}`;
        floatX = ex;
        floatY = ey - planet.r * 0.6;
        floatColor = planet.color;
        floatTimer = 0.75;
        scoreEl.textContent = engine.score.toLocaleString();
      } else if (type === EVT_SUPERNOVA) {
        if (audio.ctx) {
          audio.playChord(now, [60, 64, 67, 72], 0.7, 0.24);
          audio.playKick(now, 0.85);
          lastAudioTime = now;
        }
        feel.spawnBurst(ex, ey, 36, "#fef08a", 120, 380, 6, comfort);
        feel.spawnRing(ex, ey, 30, 220, "#fef08a", 0.55, 6, comfort);
        feel.addShake(0.65, comfort);
        feel.vibrate([18, 30, 18], comfort);
        floatText = `SUPERNOVA! +${gain}`;
        floatX = ex;
        floatY = ey;
        floatColor = "#fef08a";
        floatTimer = 1.2;
        scoreEl.textContent = engine.score.toLocaleString();
      } else if (type === EVT_GAME_OVER) {
        const summary = engine.getSummary();
        const saved = persistScore(true);
        showGameOver(summary, Boolean(saved && (saved.isNewBest || saved.isTrackBest)));
      }
    }
    engine.clearEvents();
  }

  function drawPlanet(x, y, tierIdx, squashAmt = 0) {
    const p = PLANETS[tierIdx];
    const rad = p.r;
    const sx = 1 + squashAmt * 0.16;
    const sy = 1 - squashAmt * 0.12;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(sx, sy);

    // Base sphere with soft highlight
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, Math.PI * 2);
    ctx.fill();

    // High-contrast outer rim (strictly inside hitbox)
    ctx.strokeStyle = p.rim;
    ctx.lineWidth = Math.max(2, rad * 0.08);
    ctx.beginPath();
    ctx.arc(0, 0, rad - ctx.lineWidth * 0.5, 0, Math.PI * 2);
    ctx.stroke();

    // Distinct non-color geometric motif inside the sphere
    ctx.strokeStyle = "rgba(15, 23, 42, 0.32)";
    ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
    ctx.lineWidth = Math.max(1.5, rad * 0.06);

    if (p.motif === "dot") {
      ctx.beginPath();
      ctx.arc(-rad * 0.25, -rad * 0.25, rad * 0.22, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.motif === "crescent") {
      ctx.beginPath();
      ctx.arc(0, 0, rad * 0.52, -0.4, Math.PI * 1.1);
      ctx.stroke();
    } else if (p.motif === "craters") {
      ctx.beginPath();
      ctx.arc(-rad * 0.28, -rad * 0.16, rad * 0.18, 0, Math.PI * 2);
      ctx.arc(rad * 0.24, rad * 0.22, rad * 0.14, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.motif === "bands" || p.motif === "stripes") {
      ctx.beginPath();
      ctx.moveTo(-rad * 0.65, -rad * 0.22);
      ctx.lineTo(rad * 0.65, -rad * 0.22);
      ctx.moveTo(-rad * 0.72, rad * 0.22);
      ctx.lineTo(rad * 0.72, rad * 0.22);
      ctx.stroke();
    } else if (p.motif === "star") {
      ctx.beginPath();
      ctx.moveTo(0, -rad * 0.5);
      ctx.lineTo(0, rad * 0.5);
      ctx.moveTo(-rad * 0.5, 0);
      ctx.lineTo(rad * 0.5, 0);
      ctx.stroke();
    } else if (p.motif === "ring" || p.motif === "doubleRing") {
      ctx.beginPath();
      ctx.ellipse(0, 0, rad * 0.74, rad * 0.26, -0.35, 0, Math.PI * 2);
      ctx.stroke();
      if (p.motif === "doubleRing") {
        ctx.beginPath();
        ctx.ellipse(0, 0, rad * 0.52, rad * 0.18, -0.35, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (p.motif === "corona" || p.motif === "crown") {
      ctx.beginPath();
      ctx.arc(0, 0, rad * 0.56, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, rad * 0.28, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp tier numeral for instant high-legibility, color-independent readability
    ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
    ctx.font = PLANET_FONT_BY_TIER[tierIdx];
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(TIER_LABELS[tierIdx], 0, 1);

    ctx.restore();
  }

  function predictLandingY(aimX, rad) {
    let landY = WORLD_H - rad;
    for (let i = 0; i < MAX_BODIES; i++) {
      if (!engine.active[i]) continue;
      const dx = aimX - engine.x[i];
      const sumR = rad + PLANETS[engine.tier[i]].r;
      if (Math.abs(dx) < sumR) {
        const dy = Math.sqrt(sumR * sumR - dx * dx);
        const cy = engine.y[i] - dy;
        if (cy < landY && cy >= DROP_Y) landY = cy;
      }
    }
    return landY;
  }

  function render() {
    const comfort = Boolean(getSettings().comfortMode);

    // Reset transform to full viewport to clear backdrop (cached gradient, zero GC)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!bgGrad || bgGradComfort !== comfort || bgGradH !== viewH) {
      bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
      bgGrad.addColorStop(0, comfort ? "#121622" : "#0b0e1a");
      bgGrad.addColorStop(1, comfort ? "#192031" : "#141128");
      bgGradComfort = comfort;
      bgGradH = viewH;
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    // Switch to logical 400x600 world coordinates
    ctx.setTransform(
      dpr * scale,
      0,
      0,
      dpr * scale,
      dpr * (offsetX + feel.shakeX),
      dpr * (offsetY + feel.shakeY)
    );

    // U-shaped luminous gravity chamber
    ctx.fillStyle = "rgba(255, 255, 255, 0.035)";
    ctx.beginPath();
    ctx.roundRect(0, DANGER_Y - 12, WORLD_W, WORLD_H - (DANGER_Y - 12), 18);
    ctx.fill();

    ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, DANGER_Y - 12);
    ctx.lineTo(0, WORLD_H - 14);
    ctx.quadraticCurveTo(0, WORLD_H, 14, WORLD_H);
    ctx.lineTo(WORLD_W - 14, WORLD_H);
    ctx.quadraticCurveTo(WORLD_W, WORLD_H, WORLD_W, WORLD_H - 14);
    ctx.lineTo(WORLD_W, DANGER_Y - 12);
    ctx.stroke();

    // Danger line with smooth grace-timer warning bar
    const dangerRatio = Math.min(1, engine.dangerTimer / engine.modeSpec.dangerLimitSec);
    ctx.save();
    ctx.setLineDash(DASH_DANGER);
    ctx.strokeStyle =
      dangerRatio > 0.05
        ? comfort
          ? `rgba(226, 132, 148, ${(0.4 + dangerRatio * 0.35).toFixed(2)})`
          : `rgba(251, 113, 133, ${(0.5 + dangerRatio * 0.5).toFixed(2)})`
        : "rgba(148, 163, 184, 0.28)";
    ctx.lineWidth = dangerRatio > 0.05 ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.moveTo(6, DANGER_Y);
    ctx.lineTo(WORLD_W - 6, DANGER_Y);
    ctx.stroke();
    ctx.restore();

    if (dangerRatio > 0.02) {
      ctx.fillStyle = comfort ? "rgba(226, 132, 148, 0.65)" : "rgba(251, 113, 133, 0.85)";
      ctx.fillRect(0, DANGER_Y - 5, WORLD_W * dangerRatio, 4);
    }

    // Top preview: Next planet badge (top-left inside world, clear of right quick-controls capsule)
    ctx.save();
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.beginPath();
    ctx.roundRect(8, 8, 68, 42, 12);
    ctx.fill();
    ctx.fillStyle = "rgba(148,163,184,0.9)";
    ctx.font = "700 10px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("NEXT", 42, 20);
    drawPlanet(42, 35, engine.nextTier, 0);
    ctx.restore();

    // Aiming vertical guide + landing preview shadow circle + current droppable planet
    if (!engine.gameOver && engine.cooldown <= 0.05) {
      const curP = PLANETS[engine.currentTier];
      const landY = predictLandingY(engine.aimX, curP.r);

      ctx.save();
      ctx.setLineDash(DASH_AIM);
      ctx.strokeStyle = comfort ? "rgba(255, 255, 255, 0.2)" : "rgba(255, 255, 255, 0.28)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(engine.aimX, DROP_Y + curP.r);
      ctx.lineTo(engine.aimX, Math.max(DROP_Y + curP.r, landY - curP.r));
      ctx.stroke();

      // Predicted landing shadow circle
      ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
      ctx.beginPath();
      ctx.arc(engine.aimX, landY, curP.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = comfort ? 0.38 : 0.52;
      ctx.strokeStyle = curP.color;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      drawPlanet(engine.aimX, DROP_Y, engine.currentTier, 0);

      // 3-second zero-text directional cue flanking held planet before first 2 drops
      if (engine.dropCount < 2) {
        const pulse = comfort ? 0.55 : 0.45 + 0.35 * Math.sin(lastFrameMs * 0.006);
        const arrowOffset = curP.r + 18;
        ctx.save();
        ctx.fillStyle = `rgba(255, 255, 255, ${pulse.toFixed(2)})`;
        ctx.font = "800 15px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("◀", Math.max(14, engine.aimX - arrowOffset), DROP_Y);
        ctx.fillText("▶", Math.min(WORLD_W - 14, engine.aimX + arrowOffset), DROP_Y);
        ctx.restore();
      }
    }

    // Active physics planets
    for (let i = 0; i < MAX_BODIES; i++) {
      if (!engine.active[i]) continue;
      drawPlanet(engine.x[i], engine.y[i], engine.tier[i], engine.squash[i]);
    }

    // Zero-text 1->10 planet evolution strip tucked cleanly beneath chamber floor
    const stripY = WORLD_H + 15;
    ctx.save();
    for (let t = 0; t < PLANETS.length; t++) {
      const cx = 24 + t * 39;
      const dotR = 5.2 + t * 0.36;
      const unlocked = t <= engine.maxTierReached;
      ctx.globalAlpha = unlocked ? 0.95 : 0.32;
      ctx.fillStyle = PLANETS[t].color;
      ctx.beginPath();
      ctx.arc(cx, stripY, dotR, 0, Math.PI * 2);
      ctx.fill();
      if (unlocked) {
        ctx.strokeStyle = "rgba(255,255,255,0.55)";
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      if (t < PLANETS.length - 1) {
        ctx.globalAlpha = unlocked ? 0.55 : 0.22;
        ctx.fillStyle = "#cbd5e1";
        ctx.font = "700 10px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("›", cx + 19.5, stripY);
      }
    }
    ctx.restore();

    // FeelKit particles & shockwave rings in world space
    feel.render(ctx);

    // Floating score / combo pop
    if (floatTimer > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, floatTimer * 1.8);
      ctx.fillStyle = floatColor;
      ctx.font = "900 20px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(floatText, floatX, floatY - (1 - floatTimer) * 24);
      ctx.restore();
    }
  }

  function frame(nowMs) {
    if (destroyed) return;
    const dt = lastFrameMs ? Math.min(0.05, (nowMs - lastFrameMs) / 1000) : 1 / 60;
    lastFrameMs = nowMs;

    if (floatTimer > 0) floatTimer = Math.max(0, floatTimer - dt);
    engine.step(dt);
    flushEngineEvents();
    feel.step(dt, Boolean(getSettings().comfortMode));
    render();

    rafId = requestAnimationFrame(frame);
  }

  resize();
  window.addEventListener("resize", resize);
  rafId = requestAnimationFrame(frame);

  return function destroy() {
    persistScore(false);
    destroyed = true;
    cancelAnimationFrame(rafId);
    window.removeEventListener("resize", resize);
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("lostpointercapture", onPointerCancel);
    modeBar.removeEventListener("click", onModeClick);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerCancel);
    window.removeEventListener("blur", onWindowBlur);
    window.removeEventListener("focus", onWindowFocus);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("keydown", onKeyDown);
    bgGrad = null;
    bgGradComfort = null;
    bgGradH = 0;
    container.innerHTML = "";
  };
}
