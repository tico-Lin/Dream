import { FeelKit } from "../../core/feel-kit.js";
import { loadState, recordGameResult } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  SAFE_TOP_Y,
  SIDE_NONE,
  SIDE_LEFT,
  SIDE_RIGHT,
  VISIBLE_SEGMENTS,
  TRUNK_X,
  TRUNK_W,
  SEG_H,
  STUMP_Y,
  EVT_CHOP,
  EVT_FEVER,
  EVT_CRASH,
  EVT_TIMEOUT,
  PACE_MODES,
  NeonChopEngine,
} from "./engine.js";

const CHOP_NOTES = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84];
const CHORD_FEVER = [64, 67, 71, 76];
const CHORD_OVER = [57, 60, 63];

export function mountNeonChop(container, { audio, getSettings, onExit, onScoreSaved, dailySeed = null }) {
  container.innerHTML = "";
  container.style.position = "relative";
  container.style.overflow = "hidden";
  container.style.touchAction = "none";

  const canvas = document.createElement("canvas");
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.display = "block";
  canvas.style.touchAction = "none";
  canvas.setAttribute("aria-label", "霓虹疾斬遊戲畫布");
  container.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  const hasDailySeed = typeof dailySeed === "number" && Number.isFinite(dailySeed);
  const engine = new NeonChopEngine("standard", hasDailySeed ? dailySeed : null);
  const feel = new FeelKit();

  function readBestForMode(modeId) {
    const rec = loadState().records["neon-chop"];
    return rec?.tracks?.[modeId]?.bestScore ?? rec?.bestScore ?? 0;
  }

  let bestScore = readBestForMode(engine.modeId);
  let scoreSavedForRun = false;
  let elapsed = 0;
  let bannerText = "";
  let bannerColor = "#00f5d4";
  let bannerTimer = 0;
  let lastSideFlash = SIDE_NONE;
  let sideFlashTimer = 0;
  let resumeGuardUntilMs = 0;
  let lastChopAudioMs = 0;

  // Dirty-check & zero-GC scratch caches
  let lastHudScore = -1;
  let lastHudChops = -1;
  let lastHudBest = -1;
  let lastHudPaused = null;
  let lastHudMode = "";
  let cachedComboVal = -1;
  let cachedComboFever = false;
  let cachedComboText = "";
  let canvasRect = { left: 0, top: 0 };
  const tmpPt = { x: 0, y: 0 };

  function audioNow() {
    if (!audio) return 0;
    const t = audio.currentTime;
    return Number.isFinite(t) ? t : 0;
  }

  // Compact top HUD strictly within y < 166 safe zone
  const hud = document.createElement("div");
  hud.style.cssText =
    "position:absolute;top:0;left:0;right:0;z-index:5;padding:10px 12px 6px;display:flex;flex-direction:column;gap:6px;pointer-events:none;";
  hud.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;pointer-events:auto;">
      <button type="button" data-ui-control="1" id="ncBackBtn" class="ghost-btn" style="min-height:44px;min-width:44px;padding:0 12px;">← 大廳</button>
      <div style="display:flex;gap:14px;align-items:baseline;font-variant-numeric:tabular-nums;">
        <div style="text-align:center;">
          <div style="font-size:10px;opacity:0.65;letter-spacing:0.08em;">SCORE</div>
          <div id="ncScoreVal" style="font-size:18px;font-weight:800;color:#f8fafc;">0</div>
        </div>
        <div style="text-align:center;">
          <div style="font-size:10px;opacity:0.65;letter-spacing:0.08em;">CHOPS</div>
          <div id="ncChopsVal" style="font-size:16px;font-weight:800;color:#00f5d4;">0</div>
        </div>
        <div style="text-align:center;">
          <div style="font-size:10px;opacity:0.65;letter-spacing:0.08em;">BEST</div>
          <div id="ncBestVal" style="font-size:15px;font-weight:700;color:#94a3b8;">${bestScore}</div>
        </div>
      </div>
      <button type="button" data-ui-control="1" id="ncPauseBtn" class="ghost-btn" aria-label="暫停" style="min-height:44px;min-width:44px;padding:0 12px;">⏸</button>
    </div>
    <div style="display:flex;align-items:center;justify-content:center;gap:6px;pointer-events:auto;">
      <button type="button" data-ui-control="1" data-mode="relaxed" class="ghost-btn nc-mode-btn" style="min-height:44px;min-width:68px;padding:0 12px;font-size:13px;font-weight:700;">輕鬆</button>
      <button type="button" data-ui-control="1" data-mode="standard" class="ghost-btn nc-mode-btn" style="min-height:44px;min-width:68px;padding:0 12px;font-size:13px;font-weight:700;">標準</button>
      <button type="button" data-ui-control="1" data-mode="challenge" class="ghost-btn nc-mode-btn" style="min-height:44px;min-width:68px;padding:0 12px;font-size:13px;font-weight:700;">挑戰</button>
    </div>
  `;
  container.appendChild(hud);

  const scoreVal = hud.querySelector("#ncScoreVal");
  const chopsVal = hud.querySelector("#ncChopsVal");
  const bestVal = hud.querySelector("#ncBestVal");
  const backBtn = hud.querySelector("#ncBackBtn");
  const pauseBtn = hud.querySelector("#ncPauseBtn");
  const modeBtns = Array.from(hud.querySelectorAll(".nc-mode-btn"));

  // Pause overlay
  const pauseOverlay = document.createElement("div");
  pauseOverlay.setAttribute("role", "dialog");
  pauseOverlay.setAttribute("aria-modal", "true");
  pauseOverlay.setAttribute("aria-labelledby", "ncPauseTitle");
  pauseOverlay.style.cssText =
    "position:absolute;inset:0;z-index:9;display:none;align-items:center;justify-content:center;background:rgba(8,12,24,0.78);backdrop-filter:blur(6px);padding:20px;";
  pauseOverlay.innerHTML = `
    <div style="width:min(280px,90%);background:rgba(15,23,42,0.95);border:1px solid rgba(56,189,248,0.4);border-radius:18px;padding:22px 20px;text-align:center;color:#f8fafc;">
      <div style="font-size:12px;letter-spacing:0.14em;color:#38bdf8;margin-bottom:4px;">PAUSED${hasDailySeed ? " · 每日同譜" : ""}</div>
      <h2 id="ncPauseTitle" style="margin:0 0 16px;font-size:22px;font-weight:900;">已暫停</h2>
      <div style="display:flex;flex-direction:column;gap:10px;">
        <button type="button" id="ncResumeBtn" class="primary-btn" style="min-height:46px;font-weight:800;">繼續疾斬</button>
        <button type="button" id="ncPauseRestartBtn" class="ghost-btn" style="min-height:44px;">重新開始</button>
      </div>
    </div>
  `;
  container.appendChild(pauseOverlay);

  const resumeBtn = pauseOverlay.querySelector("#ncResumeBtn");
  const pauseRestartBtn = pauseOverlay.querySelector("#ncPauseRestartBtn");

  // Game Over overlay
  const overlay = document.createElement("div");
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "ncOverTitle");
  overlay.style.cssText =
    "position:absolute;inset:0;z-index:10;display:none;align-items:center;justify-content:center;background:rgba(8,12,24,0.82);backdrop-filter:blur(6px);padding:20px;";
  overlay.innerHTML = `
    <div style="width:min(310px,92%);background:rgba(15,23,42,0.95);border:1px solid rgba(0,245,212,0.35);border-radius:18px;padding:22px 20px;text-align:center;color:#f8fafc;box-shadow:0 18px 40px rgba(0,0,0,0.45);">
      <div style="font-size:12px;letter-spacing:0.14em;color:#00f5d4;margin-bottom:4px;">NEON CHOP${hasDailySeed ? " · 每日同譜" : ""}</div>
      <div id="ncNewBestBadge" style="display:none;font-size:12px;font-weight:800;color:#fbbf24;letter-spacing:0.08em;margin-bottom:4px;">NEW BEST · 刷新紀錄</div>
      <h2 id="ncOverTitle" style="margin:0 0 12px;font-size:24px;font-weight:900;">本局結算</h2>
      <div id="ncOverStats" style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:18px;font-variant-numeric:tabular-nums;"></div>
      <div style="display:flex;gap:10px;justify-content:center;">
        <button type="button" id="ncRetryBtn" class="primary-btn" style="flex:1;min-height:46px;font-weight:800;">再砍一局</button>
        <button type="button" id="ncOverExitBtn" class="ghost-btn" style="min-height:46px;padding:0 16px;">大廳</button>
      </div>
    </div>
  `;
  container.appendChild(overlay);

  const newBestBadge = overlay.querySelector("#ncNewBestBadge");
  const overTitle = overlay.querySelector("#ncOverTitle");
  const overStats = overlay.querySelector("#ncOverStats");
  const retryBtn = overlay.querySelector("#ncRetryBtn");
  const overExitBtn = overlay.querySelector("#ncOverExitBtn");

  // Layout transform (360x640 world -> viewport)
  let viewW = 360;
  let viewH = 640;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let dpr = 1;

  function resize() {
    if (destroyed) return;
    const rect = container.getBoundingClientRect();
    viewW = Math.max(320, rect.width || window.innerWidth);
    viewH = Math.max(480, rect.height || window.innerHeight);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    scale = Math.min(viewW / WORLD_W, viewH / WORLD_H);
    offsetX = (viewW - WORLD_W * scale) * 0.5;
    offsetY = (viewH - WORLD_H * scale) * 0.5;
    canvasRect = canvas.getBoundingClientRect();
  }

  function clientToWorld(clientX, clientY, out) {
    out.x = (clientX - canvasRect.left - offsetX) / scale;
    out.y = (clientY - canvasRect.top - offsetY) / scale;
    return out;
  }

  function syncHud() {
    if (engine.score !== lastHudScore) {
      lastHudScore = engine.score;
      scoreVal.textContent = engine.score.toLocaleString();
    }
    if (engine.chops !== lastHudChops) {
      lastHudChops = engine.chops;
      chopsVal.textContent = String(engine.chops);
    }
    if (bestScore !== lastHudBest) {
      lastHudBest = bestScore;
      bestVal.textContent = bestScore.toLocaleString();
    }
    if (engine.paused !== lastHudPaused) {
      lastHudPaused = engine.paused;
      pauseBtn.textContent = engine.paused ? "▶" : "⏸";
    }
    if (engine.modeId !== lastHudMode) {
      lastHudMode = engine.modeId;
      for (let i = 0; i < modeBtns.length; i++) {
        const btn = modeBtns[i];
        const active = btn.dataset.mode === engine.modeId;
        btn.setAttribute("aria-pressed", active ? "true" : "false");
        btn.style.borderColor = active ? "#00f5d4" : "rgba(148,163,184,0.28)";
        btn.style.color = active ? "#00f5d4" : "#cbd5e1";
        btn.style.background = active ? "rgba(0,245,212,0.14)" : "rgba(15,23,42,0.65)";
      }
    }
  }

  function showBanner(text, color = "#00f5d4", duration = 0.95) {
    bannerText = text;
    bannerColor = color;
    bannerTimer = duration;
  }

  function setPaused(nextPaused) {
    if (nextPaused) {
      if (engine.state !== "playing") return;
      engine.pause();
      pauseOverlay.style.display = "flex";
      resumeBtn?.focus?.({ preventScroll: true });
    } else {
      engine.resume();
      lastTs = performance.now();
      resumeGuardUntilMs = lastTs + 180;
      pauseOverlay.style.display = "none";
    }
    syncHud();
  }

  function saveFinalScore(playFanfare = true) {
    if (scoreSavedForRun || engine.score <= 0) return null;
    scoreSavedForRun = true;
    const res = recordGameResult("neon-chop", {
      score: engine.score,
      combo: engine.maxCombo,
      rank: engine.getRank(),
      trackId: engine.modeId,
    });
    const modeBest = res?.record?.tracks?.[engine.modeId]?.bestScore ?? res?.record?.bestScore ?? engine.score;
    bestScore = Math.max(bestScore, modeBest);
    if (playFanfare && (res?.isNewBest || res?.isTrackBest) && audio) {
      audio.playNewBestFanfare();
    }
    if (typeof onScoreSaved === "function") {
      onScoreSaved(res);
    }
    return res;
  }

  function showGameOver() {
    const res = saveFinalScore(true);
    const isBest = Boolean(res?.isNewBest || res?.isTrackBest);
    newBestBadge.style.display = isBest ? "block" : "none";
    overTitle.textContent = engine.deathReason === "timeout" ? "能量耗盡" : "撞上樹枝";
    overStats.innerHTML = `
      <div style="background:rgba(30,41,59,0.8);border-radius:12px;padding:10px;">
        <div style="font-size:11px;opacity:0.65;">總分</div>
        <div style="font-size:20px;font-weight:800;color:#00f5d4;">${engine.score.toLocaleString()}</div>
      </div>
      <div style="background:rgba(30,41,59,0.8);border-radius:12px;padding:10px;">
        <div style="font-size:11px;opacity:0.65;">總斬擊</div>
        <div style="font-size:20px;font-weight:800;color:#fbbf24;">${engine.chops} 刀</div>
      </div>
      <div style="background:rgba(30,41,59,0.8);border-radius:12px;padding:10px;">
        <div style="font-size:11px;opacity:0.65;">最高連斬</div>
        <div style="font-size:18px;font-weight:800;color:#a78bfa;">${engine.maxCombo} 連</div>
      </div>
      <div style="background:rgba(30,41,59,0.8);border-radius:12px;padding:10px;">
        <div style="font-size:11px;opacity:0.65;">節奏檔位</div>
        <div style="font-size:18px;font-weight:800;color:#4ade80;">${PACE_MODES[engine.modeId].label}</div>
      </div>
    `;
    overlay.style.display = "flex";
    retryBtn?.focus?.({ preventScroll: true });
  }

  function restartGame(nextMode = engine.modeId) {
    saveFinalScore(false);
    if (audio) {
      audio.unlock();
      audio.playUiClick(660);
    }
    engine.reset(nextMode);
    bestScore = readBestForMode(engine.modeId);
    feel.reset();
    scoreSavedForRun = false;
    overlay.style.display = "none";
    pauseOverlay.style.display = "none";
    bannerTimer = 0;
    sideFlashTimer = 0;
    lastHudBest = -1;
    syncHud();
  }

  function processEngineEvents() {
    const count = engine.consumeEvents();
    if (count === 0) return;
    const comfort = Boolean(getSettings?.().comfortMode);
    const gainScale = comfort ? 0.76 : 1.0;

    for (let i = 0; i < count; i++) {
      const type = engine.evtType[i];
      const side = engine.evtSide[i];

      if (type === EVT_CHOP) {
        const hitX = TRUNK_X + (side === SIDE_LEFT ? -TRUNK_W * 0.45 : TRUNK_W * 0.45);
        const hitY = STUMP_Y - SEG_H * 0.45;
        const noteIdx = Math.min(CHOP_NOTES.length - 1, engine.combo % CHOP_NOTES.length);
        const nowMs = performance.now();
        if (audio && nowMs - lastChopAudioMs >= 35) {
          lastChopAudioMs = nowMs;
          const t = audioNow();
          audio.playKick(t, 0.34 * gainScale);
          audio.playLead(t, CHOP_NOTES[noteIdx], 0.085, (engine.fever ? 0.2 : 0.14) * gainScale);
        }
        const chipCol = engine.fever ? "#fbbf24" : "#00f5d4";
        feel.spawnBurst(hitX, hitY, comfort ? 4 : 8, chipCol, 100, 290, 3.6, comfort);
        feel.spawnRing(hitX, hitY, 8, engine.fever ? 46 : 34, chipCol, 0.22, 2.8, comfort);
        feel.addShake(engine.fever ? 0.16 : 0.1, comfort);
        feel.vibrate(10, comfort);
        lastSideFlash = side;
        sideFlashTimer = 0.14;
      } else if (type === EVT_FEVER) {
        if (audio) {
          audio.playChord(audioNow(), CHORD_FEVER, 0.38, 0.2 * gainScale);
        }
        feel.spawnRing(TRUNK_X, STUMP_Y - SEG_H, 16, 128, "#fbbf24", 0.42, 3.5, comfort);
        showBanner("FEVER ×1.5!", "#fbbf24", 1.15);
      } else if (type === EVT_CRASH || type === EVT_TIMEOUT) {
        const crashX = TRUNK_X + (side === SIDE_LEFT ? -74 : 74);
        const crashY = STUMP_Y - SEG_H * 0.5;
        if (audio) {
          audio.playChord(audioNow(), CHORD_OVER, 0.45, 0.22 * gainScale);
        }
        feel.spawnBurst(crashX, crashY, comfort ? 8 : 16, "#fb7185", 110, 320, 4.2, comfort);
        feel.spawnRing(crashX, crashY, 12, 84, "#fb7185", 0.38, 3.6, comfort);
        feel.addShake(0.42, comfort);
        feel.triggerHitStop(0.04, comfort);
        feel.vibrate([22, 30, 24], comfort);
        showGameOver();
      }
    }
    syncHud();
  }

  function triggerChop(side) {
    if (destroyed || engine.state === "gameover" || engine.paused) return;
    if (performance.now() < resumeGuardUntilMs) return;
    if (audio) audio.unlock();
    engine.chop(side);
    processEngineEvents();
  }

  // Full-screen left/right blind-tap zones below y >= 166
  function onPointerDown(e) {
    if (destroyed) return;
    if (e.target && e.target.closest && e.target.closest("[data-ui-control], button")) return;
    if (engine.state === "gameover" || engine.paused) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const pt = clientToWorld(e.clientX, e.clientY, tmpPt);
    if (pt.y < SAFE_TOP_Y) return;
    e.preventDefault();
    triggerChop(pt.x < WORLD_W * 0.5 ? SIDE_LEFT : SIDE_RIGHT);
  }

  function onKeyDown(e) {
    if (destroyed || e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) return;
    if (e.repeat) return;

    if (e.code === "KeyP") {
      if (tag === "BUTTON") return;
      if (engine.state === "playing") setPaused(!engine.paused);
      return;
    }
    if (e.code === "Escape") {
      if (engine.state === "playing") {
        setPaused(!engine.paused);
      } else if (typeof onExit === "function") {
        saveFinalScore(false);
        onExit();
      }
      return;
    }
    if (e.code === "KeyR") {
      if (tag === "BUTTON") return;
      restartGame();
      return;
    }
    if (engine.state === "gameover") {
      if (tag === "BUTTON") return;
      if (e.code === "Space" || e.code === "Enter") {
        e.preventDefault();
        restartGame();
      }
      return;
    }
    if (engine.paused) return;
    if (e.code === "ArrowLeft" || e.code === "KeyA") {
      e.preventDefault();
      triggerChop(SIDE_LEFT);
    } else if (e.code === "ArrowRight" || e.code === "KeyD") {
      e.preventDefault();
      triggerChop(SIDE_RIGHT);
    }
  }

  // Test 58 real-time auto-pause on tab hide / window blur
  function onVisibilityChange() {
    if (document.hidden && engine.state === "playing" && !engine.paused) {
      setPaused(true);
    }
  }

  function onWindowBlur() {
    if (engine.state === "playing" && !engine.paused) {
      setPaused(true);
    }
  }

  function drawBranch(x, y, side, comfort, isDangerNext) {
    const dir = side === SIDE_LEFT ? -1 : 1;
    const bw = 96;
    const bh = 22;
    const bx = dir < 0 ? x - TRUNK_W * 0.5 - bw + 4 : x + TRUNK_W * 0.5 - 4;
    const by = y - bh * 0.5;

    // High-contrast hazard branch body
    ctx.fillStyle = comfort ? "#b85c6b" : isDangerNext ? "#f43f5e" : "#fb7185";
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 7);
    ctx.fill();

    // Dual-coded outline + warning chevron stripes (colorblind accessible)
    ctx.strokeStyle = comfort ? "#f1f5f9" : "#ffe4e6";
    ctx.lineWidth = isDangerNext ? 2.4 : 1.6;
    ctx.stroke();

    // Geometric chevron / thorn spike pointing outward
    const tipX = dir < 0 ? bx - 10 : bx + bw + 10;
    ctx.fillStyle = comfort ? "#e2e8f0" : "#fde047";
    ctx.beginPath();
    ctx.moveTo(tipX, y);
    ctx.lineTo(dir < 0 ? bx + 2 : bx + bw - 2, by + 3);
    ctx.lineTo(dir < 0 ? bx + 2 : bx + bw - 2, by + bh - 3);
    ctx.closePath();
    ctx.fill();

    // Inner diagonal warning ticks
    ctx.strokeStyle = "rgba(15, 23, 42, 0.55)";
    ctx.lineWidth = 2;
    for (let k = 0; k < 3; k++) {
      const sx = dir < 0 ? bx + 20 + k * 24 : bx + bw - 20 - k * 24;
      ctx.beginPath();
      ctx.moveTo(sx - 5, by + 4);
      ctx.lineTo(sx + 5, by + bh - 4);
      ctx.stroke();
    }
  }

  function drawTrunkSegment(cx, cy, branch, idx, comfort) {
    const halfW = TRUNK_W * 0.5;
    const halfH = SEG_H * 0.5;
    const alt = ((engine.head + idx) & 1) === 0;

    // Trunk cylinder block
    ctx.fillStyle = comfort
      ? alt ? "#263449" : "#1f2b3d"
      : alt ? "#1e293b" : "#162033";
    ctx.beginPath();
    ctx.roundRect(cx - halfW, cy - halfH + 1, TRUNK_W, SEG_H - 2, 6);
    ctx.fill();

    // Neon rim accent
    ctx.strokeStyle = engine.fever && !comfort
      ? "rgba(251, 191, 36, 0.62)"
      : comfort
        ? "rgba(94, 212, 198, 0.35)"
        : "rgba(56, 189, 248, 0.45)";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Subtle wood-circuit grain lines
    ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - 12, cy - halfH + 8);
    ctx.lineTo(cx - 12, cy + halfH - 8);
    ctx.moveTo(cx + 14, cy - halfH + 12);
    ctx.lineTo(cx + 14, cy + halfH - 12);
    ctx.stroke();

    if (branch !== SIDE_NONE) {
      drawBranch(cx, cy, branch, comfort, idx === 0);
    }
  }

  function drawPlayer(comfort) {
    const isLeft = engine.playerSide === SIDE_LEFT;
    const px = TRUNK_X + (isLeft ? -82 : 82);
    const py = STUMP_Y - 28;
    const swing = engine.chopAnimTimer > 0 ? Math.sin((engine.chopAnimTimer / 0.11) * Math.PI) : 0;

    ctx.save();
    ctx.translate(px, py);
    if (!isLeft) ctx.scale(-1, 1);

    // Body capsule (cyber lumberjack)
    ctx.fillStyle = comfort ? "#38bdf8" : engine.fever ? "#fbbf24" : "#00f5d4";
    ctx.beginPath();
    ctx.roundRect(-16, -24, 32, 46, 12);
    ctx.fill();
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Visor
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.roundRect(0, -16, 14, 10, 4);
    ctx.fill();

    // Neon energy axe
    ctx.save();
    ctx.translate(10, -2);
    ctx.rotate(-0.65 + swing * 1.35);
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 6);
    ctx.lineTo(28, -14);
    ctx.stroke();

    // Glowing blade
    ctx.fillStyle = engine.fever ? "#fde047" : "#38bdf8";
    ctx.beginPath();
    ctx.moveTo(22, -22);
    ctx.lineTo(40, -16);
    ctx.lineTo(30, -2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  let cachedBgGrad = null;
  let cachedBgComfort = null;

  function render(comfort) {
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Outer letterbox background
    ctx.fillStyle = comfort ? "#0c1220" : "#050914";
    ctx.fillRect(0, 0, viewW, viewH);

    // World space + damped shake
    ctx.translate(offsetX + feel.shakeX * scale, offsetY + feel.shakeY * scale);
    ctx.scale(scale, scale);

    // Subtle vertical lane backdrop (cached per comfortMode)
    if (!cachedBgGrad || cachedBgComfort !== comfort) {
      const g = ctx.createLinearGradient(0, SAFE_TOP_Y, 0, WORLD_H);
      if (comfort) {
        g.addColorStop(0, "#101827");
        g.addColorStop(1, "#0d1421");
      } else {
        g.addColorStop(0, "#0b1326");
        g.addColorStop(1, "#070c18");
      }
      cachedBgGrad = g;
      cachedBgComfort = comfort;
    }
    ctx.fillStyle = cachedBgGrad;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Tap feedback glow on left/right half (zero-GC alpha)
    if (sideFlashTimer > 0 && !comfort) {
      ctx.globalAlpha = (sideFlashTimer / 0.14) * 0.12;
      ctx.fillStyle = engine.fever ? "#fbbf24" : "#00f5d4";
      ctx.fillRect(lastSideFlash === SIDE_LEFT ? 0 : WORLD_W * 0.5, SAFE_TOP_Y, WORLD_W * 0.5, WORLD_H - SAFE_TOP_Y);
      ctx.globalAlpha = 1;
    }

    // Energy / Tempo bar at y = 172 (safely below HUD y < 166)
    const barX = 32;
    const barY = 172;
    const barW = WORLD_W - 64;
    const barH = 12;
    ctx.fillStyle = "rgba(30, 41, 59, 0.9)";
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 6);
    ctx.fill();

    const pct = Math.max(0, Math.min(1, engine.energy / 100));
    const barCol = pct < 0.28 ? "#fb7185" : engine.fever ? "#fbbf24" : "#00f5d4";
    ctx.fillStyle = barCol;
    if (pct > 0) {
      ctx.beginPath();
      ctx.roundRect(barX, barY, Math.max(8, barW * pct), barH, 6);
      ctx.fill();
    }

    // Combo badge under energy bar (cached string)
    if (engine.combo >= 3) {
      if (engine.combo !== cachedComboVal || engine.fever !== cachedComboFever) {
        cachedComboVal = engine.combo;
        cachedComboFever = engine.fever;
        cachedComboText = engine.fever ? `🔥 FEVER ×1.5  ${engine.combo} COMBO` : `${engine.combo} COMBO`;
      }
      ctx.fillStyle = engine.fever ? "#fbbf24" : "#38bdf8";
      ctx.font = "800 16px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(cachedComboText, WORLD_W * 0.5, 208);
    }

    // Ground platform & base stump
    ctx.fillStyle = comfort ? "#1e293b" : "#132038";
    ctx.fillRect(0, STUMP_Y, WORLD_W, WORLD_H - STUMP_Y);
    ctx.strokeStyle = comfort ? "rgba(94, 212, 198, 0.35)" : "rgba(0, 245, 212, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, STUMP_Y);
    ctx.lineTo(WORLD_W, STUMP_Y);
    ctx.stroke();

    // Base stump pedestal
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.roundRect(TRUNK_X - TRUNK_W * 0.62, STUMP_Y - 6, TRUNK_W * 1.24, 22, 6);
    ctx.fill();

    // Visible trunk stack (clipped below energy bar so it never touches HUD)
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 192, WORLD_W, STUMP_Y - 192);
    ctx.clip();
    for (let i = VISIBLE_SEGMENTS - 1; i >= 0; i--) {
      const segY = STUMP_Y - SEG_H * (i + 0.5) - engine.dropOffset;
      drawTrunkSegment(TRUNK_X, segY, engine.getSegment(i), i, comfort);
    }
    ctx.restore();

    // Flying chopped logs
    for (let i = 0; i < engine.flyingLogs.length; i++) {
      const log = engine.flyingLogs[i];
      if (!log.active) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, log.life / log.maxLife);
      ctx.translate(log.x, log.y);
      ctx.rotate(log.rot);
      drawTrunkSegment(0, 0, log.branch, 0, comfort);
      ctx.restore();
    }

    // Player character
    drawPlayer(comfort);

    // FeelKit particles & shockwave rings
    feel.render(ctx);

    // Ready-state minimal visual cue (3-second zero-text onboarding)
    if (engine.state === "ready") {
      const pulse = comfort ? 0.72 : 0.58 + 0.25 * Math.sin(elapsed * 5);
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "800 18px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("◀ 點左側", WORLD_W * 0.23, STUMP_Y + 46);
      ctx.fillText("點右側 ▶", WORLD_W * 0.77, STUMP_Y + 46);
      if (hasDailySeed) {
        ctx.fillStyle = "#00f5d4";
        ctx.font = "700 12px system-ui, -apple-system, sans-serif";
        ctx.fillText("每日同譜", WORLD_W * 0.5, STUMP_Y + 64);
      }
      ctx.restore();
    }

    // Floating callout banner
    if (bannerTimer > 0 && bannerText) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, bannerTimer * 2);
      ctx.fillStyle = bannerColor;
      ctx.font = "900 24px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(bannerText, WORLD_W * 0.5, 250 - (1 - Math.min(1, bannerTimer)) * 18);
      ctx.restore();
    }

    ctx.restore();
  }

  // Event bindings
  const onBackClick = (e) => {
    if (e?.detail > 0) e.currentTarget?.blur?.();
    saveFinalScore(false);
    if (audio) audio.playUiClick(540);
    if (typeof onExit === "function") onExit();
  };
  const onPauseClick = (e) => {
    if (e?.detail > 0) pauseBtn.blur();
    if (audio) audio.playUiClick(620);
    if (engine.state === "playing") setPaused(!engine.paused);
  };
  const onResumeClick = (e) => {
    if (e?.detail > 0) resumeBtn.blur();
    if (audio) audio.playUiClick(680);
    setPaused(false);
  };
  const onRestartClick = (e) => {
    if (e?.detail > 0) e.currentTarget?.blur?.();
    restartGame();
  };
  const modeHandlers = modeBtns.map((btn) => {
    const fn = (e) => {
      if (e?.detail > 0) btn.blur();
      restartGame(btn.dataset.mode);
    };
    btn.addEventListener("click", fn);
    return { btn, fn };
  });

  backBtn.addEventListener("click", onBackClick);
  pauseBtn.addEventListener("click", onPauseClick);
  resumeBtn.addEventListener("click", onResumeClick);
  pauseRestartBtn.addEventListener("click", onRestartClick);
  retryBtn.addEventListener("click", onRestartClick);
  overExitBtn.addEventListener("click", onBackClick);

  canvas.addEventListener("pointerdown", onPointerDown, { passive: false });
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("resize", resize);
  window.addEventListener("blur", onWindowBlur);
  document.addEventListener("visibilitychange", onVisibilityChange);

  let rafId = 0;
  let lastTs = performance.now();
  let destroyed = false;

  resize();
  syncHud();

  // Main 60/120Hz animation loop
  function frame(now) {
    if (destroyed) return;
    const rawDt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
    lastTs = now;
    const comfort = Boolean(getSettings?.().comfortMode);

    if (!engine.paused) {
      elapsed += rawDt;
      feel.step(rawDt, comfort);
      if (bannerTimer > 0) bannerTimer = Math.max(0, bannerTimer - rawDt);
      if (sideFlashTimer > 0) sideFlashTimer = Math.max(0, sideFlashTimer - rawDt);

      if (feel.hitStopSec <= 0) {
        engine.step(rawDt);
        processEngineEvents();
      }
    }

    render(comfort);
    rafId = requestAnimationFrame(frame);
  }

  rafId = requestAnimationFrame(frame);

  return {
    destroy() {
      if (destroyed) return;
      saveFinalScore(false);
      destroyed = true;
      cancelAnimationFrame(rafId);
      backBtn.removeEventListener("click", onBackClick);
      pauseBtn.removeEventListener("click", onPauseClick);
      resumeBtn.removeEventListener("click", onResumeClick);
      pauseRestartBtn.removeEventListener("click", onRestartClick);
      retryBtn.removeEventListener("click", onRestartClick);
      overExitBtn.removeEventListener("click", onBackClick);
      for (let i = 0; i < modeHandlers.length; i++) {
        modeHandlers[i].btn.removeEventListener("click", modeHandlers[i].fn);
      }
      canvas.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", resize);
      window.removeEventListener("blur", onWindowBlur);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      feel.reset();
      cachedBgGrad = null;
      container.innerHTML = "";
    },
  };
}
