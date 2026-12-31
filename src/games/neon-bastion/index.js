/**
 * NEON BASTION — Cartridge #40 Renderer, Input & Audio Controller
 * Zero external dependencies, pure ESM, 360x640 portrait PWA + Tauri v2 desktop parity.
 * Colorblind dual-coded warheads & rings, comfortMode low-flicker, Test 58 pause safety.
 */

import { FeelKit } from "../../core/feel-kit.js";
import { loadState, recordGameResult } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  SAFE_TOP_Y,
  AIM_MIN_Y,
  AIM_MAX_Y,
  DOME_Y,
  GROUND_Y,
  LAUNCHER_X,
  LAUNCHER_Y,
  MAX_ENEMIES,
  MAX_INTERCEPTORS,
  MAX_BLASTS,
  KIND_SPLITTER,
  KIND_DART,
  EVT_LAUNCH,
  EVT_BLAST,
  EVT_INTERCEPT,
  EVT_CHAIN,
  EVT_DOME_HIT,
  EVT_WAVE_CLEAR,
  EVT_GAME_OVER,
  EVT_NO_ENERGY,
  EVT_DOME_REPAIR,
  BASTION_MODE_ORDER,
  BASTION_MODES,
  normalizeBastionMode,
  NeonBastionEngine,
} from "./engine.js";

const CHAIN_SCALE = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84, 86];
const CHORD_WAVE = [60, 64, 67, 72];
const CHORD_OVER = [57, 60, 63];
const ENEMY_DASH = [5, 4];

const PALETTE = {
  vivid: {
    bgTop: "#070b18",
    bgBot: "#121a34",
    grid: "rgba(56, 189, 248, 0.08)",
    ground: "#1e293b",
    groundEdge: "#38bdf8",
    domeFill: "rgba(0, 245, 212, 0.28)",
    domeStroke: "#00f5d4",
    domeDead: "#334155",
    launcher: "#38bdf8",
    interceptor: "#38bdf8",
    blastPlayer: "#00f5d4",
    blastChain: "#f59e0b",
    enemyNormal: "#fb7185",
    enemySplitter: "#c084fc",
    enemyDart: "#facc15",
    energyFull: "#00f5d4",
    energyEmpty: "rgba(148, 163, 184, 0.25)",
    reticle: "#f8fafc",
  },
  comfort: {
    bgTop: "#0f172a",
    bgBot: "#1e293b",
    grid: "rgba(148, 163, 184, 0.06)",
    ground: "#334155",
    groundEdge: "#7dd3fc",
    domeFill: "rgba(94, 234, 212, 0.24)",
    domeStroke: "#5eead4",
    domeDead: "#475569",
    launcher: "#7dd3fc",
    interceptor: "#7dd3fc",
    blastPlayer: "#5eead4",
    blastChain: "#fcd34d",
    enemyNormal: "#fda4af",
    enemySplitter: "#d8b4fe",
    enemyDart: "#fde047",
    energyFull: "#5eead4",
    energyEmpty: "rgba(148, 163, 184, 0.22)",
    reticle: "#e2e8f0",
  },
};

// Pre-computed decorative starfield (zero per-frame allocation)
const STAR_COUNT = 32;
const STAR_X = new Float32Array(STAR_COUNT);
const STAR_Y = new Float32Array(STAR_COUNT);
const STAR_R = new Float32Array(STAR_COUNT);
for (let i = 0; i < STAR_COUNT; i++) {
  STAR_X[i] = ((i * 73 + 19) % 344) + 8;
  STAR_Y[i] = SAFE_TOP_Y + ((i * 47 + 13) % 360);
  STAR_R[i] = (i % 3 === 0) ? 1.5 : 1.0;
}

export function mountNeonBastion(container, { audio, dailySeed = null, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.style.position = "relative";
  container.style.overflow = "hidden";
  container.style.touchAction = "none";

  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-label", "星盾攔截遊玩畫布");
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.display = "block";
  canvas.style.touchAction = "none";
  container.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  const hasDailySeed = Number.isFinite(dailySeed);
  function resolveRunSeed() {
    if (hasDailySeed) return (dailySeed >>> 0) || 1;
    return ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0) || 1;
  }
  function readTierBest(modeId) {
    const rec = loadState().records?.["neon-bastion"];
    if (rec?.tracks?.[modeId]?.bestScore != null) {
      return rec.tracks[modeId].bestScore;
    }
    return modeId === "standard" ? rec?.bestScore || 0 : 0;
  }

  const engine = new NeonBastionEngine("standard", resolveRunSeed());
  const feel = new FeelKit();

  let bestScore = readTierBest("standard");
  let scoreSavedForRun = false;
  let resumeGraceUntil = 0;
  let elapsed = 0;
  let bannerText = "";
  let bannerColor = "#00f5d4";
  let bannerTimer = 0;
  let showKeyboardReticle = false;

  const heldKeys = { left: false, right: false, up: false, down: false };

  // Compact top HUD strictly within y < 166 safe zone
  const hud = document.createElement("div");
  hud.style.cssText =
    "position:absolute;top:0;left:0;right:0;z-index:5;padding:10px 12px 6px;display:flex;flex-direction:column;gap:6px;pointer-events:none;";
  hud.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;pointer-events:auto;">
      <button type="button" data-ui-control="1" id="nbBackBtn" class="ghost-btn" style="min-height:44px;min-width:44px;padding:0 12px;">← 大廳</button>
      <div style="display:flex;gap:14px;align-items:baseline;font-variant-numeric:tabular-nums;">
        <div style="text-align:center;">
          <div style="font-size:10px;opacity:0.72;letter-spacing:0.08em;">SCORE</div>
          <div id="nbScore" style="font-size:20px;font-weight:800;color:#00f5d4;">0</div>
        </div>
        <div style="text-align:center;">
          <div style="font-size:10px;opacity:0.72;letter-spacing:0.08em;">WAVE</div>
          <div id="nbWave" style="font-size:16px;font-weight:700;color:#f8fafc;">1</div>
        </div>
        <div style="text-align:center;">
          <div style="font-size:10px;opacity:0.72;letter-spacing:0.08em;">${hasDailySeed ? "BEST・每日同盤" : "BEST"}</div>
          <div id="nbBest" style="font-size:16px;font-weight:700;color:#fbbf24;">${bestScore}</div>
        </div>
      </div>
      <button type="button" data-ui-control="1" id="nbRestartBtn" class="ghost-btn" style="min-height:44px;min-width:44px;padding:0 12px;" aria-label="重新開始">↻</button>
    </div>
    <div role="group" aria-label="選擇難度" style="display:flex;justify-content:center;gap:6px;pointer-events:auto;">
      ${BASTION_MODE_ORDER.map((id) => {
        const m = BASTION_MODES[id];
        return `<button type="button" data-ui-control="1" data-mode="${m.id}" aria-pressed="${m.id === "standard" ? "true" : "false"}" class="ghost-btn nb-mode-btn" style="min-height:44px;padding:0 11px;font-size:12px;">${m.label}</button>`;
      }).join("")}
    </div>
  `;
  container.appendChild(hud);

  // Pause & Game Over overlay
  const overlay = document.createElement("div");
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "星盾攔截狀態視窗");
  overlay.setAttribute("aria-labelledby", "nbOvTitle");
  overlay.style.cssText =
    "position:absolute;inset:0;z-index:10;display:none;align-items:center;justify-content:center;background:rgba(7,11,24,0.78);backdrop-filter:blur(4px);padding:20px;";
  overlay.innerHTML = `
    <div style="background:rgba(15,23,42,0.95);border:1px solid rgba(56,189,248,0.35);border-radius:18px;padding:22px 24px;max-width:300px;width:100%;text-align:center;color:#f8fafc;">
      <div id="nbOvTitle" style="font-size:22px;font-weight:800;margin-bottom:8px;color:#00f5d4;">已暫停</div>
      <div id="nbOvBody" style="font-size:14px;opacity:0.86;margin-bottom:18px;line-height:1.5;"></div>
      <div style="display:flex;flex-direction:column;gap:10px;">
        <button type="button" data-ui-control="1" id="nbOvPrimary" class="primary-btn" style="min-height:46px;font-size:15px;">繼續守護</button>
        <button type="button" data-ui-control="1" id="nbOvExit" class="ghost-btn" style="min-height:44px;font-size:14px;">返回大廳</button>
      </div>
    </div>
  `;
  container.appendChild(overlay);

  const scoreEl = hud.querySelector("#nbScore");
  const waveEl = hud.querySelector("#nbWave");
  const bestEl = hud.querySelector("#nbBest");
  const backBtn = hud.querySelector("#nbBackBtn");
  const restartBtn = hud.querySelector("#nbRestartBtn");
  const modeBtns = Array.from(hud.querySelectorAll(".nb-mode-btn"));
  const ovTitle = overlay.querySelector("#nbOvTitle");
  const ovBody = overlay.querySelector("#nbOvBody");
  const ovPrimary = overlay.querySelector("#nbOvPrimary");
  const ovExit = overlay.querySelector("#nbOvExit");

  function syncModeButtons() {
    for (const btn of modeBtns) {
      const active = btn.dataset.mode === engine.modeId;
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      btn.style.borderColor = active ? "#00f5d4" : "rgba(148,163,184,0.28)";
      btn.style.color = active ? "#00f5d4" : "#cbd5e1";
      btn.style.background = active ? "rgba(0,245,212,0.14)" : "rgba(15,23,42,0.55)";
    }
  }
  syncModeButtons();

  function syncHud() {
    scoreEl.textContent = String(engine.score);
    waveEl.textContent = String(engine.wave);
    if (engine.score > bestScore) {
      bestScore = engine.score;
      bestEl.textContent = String(bestScore);
    }
  }

  function showOverlay(mode) {
    const dailyTag = hasDailySeed ? " ・ 每日同盤" : "";
    if (mode === "paused") {
      ovTitle.textContent = "已暫停";
      ovTitle.style.color = "#38bdf8";
      ovBody.textContent = `波次 ${engine.wave} ・ 分數 ${engine.score}${dailyTag}`;
      ovPrimary.textContent = "繼續守護";
      overlay.style.display = "flex";
      ovPrimary?.focus?.({ preventScroll: true });
    } else if (mode === "gameover") {
      ovTitle.textContent = "防線失守";
      ovTitle.style.color = "#fb7185";
      ovBody.textContent = `評價 ${engine.getRank()} ・ 波次 ${engine.wave} ・ 攔截 ${engine.intercepts} 枚 ・ 最高連鎖 ×${Math.max(1, engine.maxChain)} ・ 分數 ${engine.score}（${engine.cfg.label}${dailyTag}）`;
      ovPrimary.textContent = hasDailySeed ? "同盤再戰" : "再戰一局";
      overlay.style.display = "flex";
      ovPrimary?.focus?.({ preventScroll: true });
    } else {
      overlay.style.display = "none";
    }
  }

  function persistScore() {
    if (scoreSavedForRun || engine.score <= 0) return;
    scoreSavedForRun = true;
    const summary = engine.getSummary();
    const res = recordGameResult("neon-bastion", {
      score: summary.score,
      combo: summary.maxChain,
      rank: summary.rank,
      trackId: summary.trackId,
    });
    bestScore = res?.record?.tracks?.[summary.trackId]?.bestScore ?? Math.max(bestScore, summary.score);
    bestEl.textContent = String(bestScore);
    onScoreSaved?.(res);
  }

  function resetRun(nextMode = engine.modeId) {
    persistScore();
    scoreSavedForRun = false;
    const resolvedMode = normalizeBastionMode(nextMode);
    engine.reset(resolvedMode, resolveRunSeed());
    bestScore = readTierBest(engine.modeId);
    bestEl.textContent = String(bestScore);
    feel.reset?.();
    bannerText = "";
    bannerTimer = 0;
    showOverlay("none");
    syncModeButtons();
    syncHud();
  }

  // Coordinate mapping (letterboxed 360x640 centered inside viewport)
  let viewScale = 1;
  let viewOffsetX = 0;
  let viewOffsetY = 0;

  function resize() {
    const rect = container.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);

    viewScale = Math.min(w / WORLD_W, h / WORLD_H);
    viewOffsetX = (w - WORLD_W * viewScale) * 0.5;
    viewOffsetY = (h - WORLD_H * viewScale) * 0.5;
  }
  resize();

  function clientToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const lx = clientX - rect.left;
    const ly = clientY - rect.top;
    return {
      x: (lx - viewOffsetX) / viewScale,
      y: (ly - viewOffsetY) / viewScale,
    };
  }

  function triggerBanner(text, color, dur = 1.2) {
    bannerText = text;
    bannerColor = color;
    bannerTimer = dur;
  }

  function processEngineEvents(comfort) {
    const n = engine.consumeEvents();
    if (n === 0) return;
    const now = audio?.ctx?.currentTime || 0;
    const pal = comfort ? PALETTE.comfort : PALETTE.vivid;

    for (let i = 0; i < n; i++) {
      const type = engine.evtType[i];
      const x = engine.evtX[i];
      const y = engine.evtY[i];
      const val = engine.evtVal[i];

      if (type === EVT_LAUNCH) {
        audio?.playLead?.(now, 74, 0.08, 0.14);
        feel.spawnRing(LAUNCHER_X, LAUNCHER_Y, 4, comfort ? 18 : 26, pal.interceptor, 0.22, 2.2, comfort);
      } else if (type === EVT_BLAST) {
        const col = val === 0 ? pal.blastPlayer : pal.blastChain;
        feel.spawnRing(x, y, 8, comfort ? 34 : 48, col, 0.28, 2.4, comfort);
      } else if (type === EVT_INTERCEPT || type === EVT_CHAIN) {
        const idx = Math.min(CHAIN_SCALE.length - 1, Math.max(0, val - 1));
        const midi = CHAIN_SCALE[idx];
        audio?.playLead?.(now, midi, 0.16, 0.22);
        if (val >= 2) {
          audio?.playChord?.(now, [midi, midi + 4, midi + 7], 0.24, 0.11);
          triggerBanner(`CHAIN ×${val}`, pal.blastChain, 0.85);
        }
        const col = val >= 2 ? pal.blastChain : pal.blastPlayer;
        feel.spawnBurst(x, y, comfort ? 5 : 10, col, 70, 210, 3.2, comfort);
        feel.spawnRing(x, y, 10, comfort ? 32 : 46, col, 0.30, 2.8, comfort);
        if (!comfort && val >= 2) {
          feel.triggerHitStop(0.022, comfort);
          feel.addShake(Math.min(0.48, 0.14 + val * 0.07), comfort);
        }
      } else if (type === EVT_DOME_HIT) {
        audio?.playBass?.(now, 38, 0.28, 0.36);
        feel.spawnBurst(x, y, comfort ? 8 : 16, pal.enemyNormal, 80, 240, 3.8, comfort);
        feel.addShake(0.52, comfort);
        triggerBanner("護盾受創", pal.enemyNormal, 0.9);
      } else if (type === EVT_DOME_REPAIR) {
        feel.spawnRing(x, y, 8, 38, pal.domeStroke, 0.4, 3, comfort);
        triggerBanner("護盾修復", pal.domeStroke, 0.9);
      } else if (type === EVT_WAVE_CLEAR) {
        audio?.playChord?.(now, CHORD_WAVE, 0.46, 0.18, true);
        triggerBanner(`WAVE ${val} CLEAR`, pal.domeStroke, 1.3);
      } else if (type === EVT_GAME_OVER) {
        audio?.playChord?.(now, CHORD_OVER, 0.52, 0.2, true);
        persistScore();
        showOverlay("gameover");
      } else if (type === EVT_NO_ENERGY) {
        audio?.playUiClick?.(280);
      }
    }
    syncHud();
  }

  // Pointer handler (single-tap sky interception)
  function onPointerDown(e) {
    if (e.target && e.target.closest && e.target.closest('[data-ui-control="1"]')) return;
    if (performance.now() < resumeGraceUntil) return;
    if (engine.state === "paused" || engine.state === "gameover") return;
    audio?.unlock?.();
    showKeyboardReticle = false;
    const pt = clientToWorld(e.clientX, e.clientY);
    if (pt.y < SAFE_TOP_Y) return;
    engine.fireAt(pt.x, pt.y);
  }

  function isInteractiveControl(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON") return true;
    if (el.isContentEditable) return true;
    return Boolean(el.closest?.('[data-ui-control="1"]'));
  }

  // Keyboard handler (full desktop parity)
  function onKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Escape") {
      e.preventDefault();
      persistScore();
      onExit?.();
      return;
    }
    if (isInteractiveControl(e.target) || isInteractiveControl(document.activeElement)) {
      return;
    }
    if (e.key === "r" || e.key === "R") {
      e.preventDefault();
      resetRun();
      return;
    }
    if (e.key === "p" || e.key === "P") {
      e.preventDefault();
      if (engine.state === "playing") {
        engine.pause();
        showOverlay("paused");
      } else if (engine.state === "paused") {
        resumeFromPause();
      }
      return;
    }
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
      heldKeys.left = true;
      showKeyboardReticle = true;
    } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
      heldKeys.right = true;
      showKeyboardReticle = true;
    } else if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
      heldKeys.up = true;
      showKeyboardReticle = true;
    } else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
      heldKeys.down = true;
      showKeyboardReticle = true;
    } else if (e.key === " " || e.key === "Enter") {
      if (engine.state === "paused") {
        e.preventDefault();
        resumeFromPause();
        return;
      }
      if (engine.state === "gameover") {
        e.preventDefault();
        resetRun();
        return;
      }
      e.preventDefault();
      audio?.unlock?.();
      showKeyboardReticle = true;
      engine.fireAt(engine.reticleX, engine.reticleY);
    }
  }

  function onKeyUp(e) {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") heldKeys.left = false;
    else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") heldKeys.right = false;
    else if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") heldKeys.up = false;
    else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") heldKeys.down = false;
  }

  function resumeFromPause() {
    if (engine.resume()) {
      resumeGraceUntil = performance.now() + 180;
      showOverlay("none");
    }
  }

  // Test 58 idempotent visibilitychange + blur pause
  function onAutoPause() {
    if (engine.pause()) {
      showOverlay("paused");
    }
  }
  function onVisibilityChange() {
    if (document.hidden) onAutoPause();
  }

  // UI button bindings (named references for clean teardown)
  function onBackClick() {
    backBtn.blur();
    audio?.playUiClick?.(520);
    persistScore();
    onExit?.();
  }
  function onRestartClick() {
    restartBtn.blur();
    audio?.playUiClick?.(640);
    resetRun();
  }
  const modeHandlers = modeBtns.map((btn) => {
    const handler = () => {
      btn.blur();
      audio?.playUiClick?.(680);
      resetRun(btn.dataset.mode);
    };
    btn.addEventListener("click", handler);
    return [btn, handler];
  });
  function onOvPrimaryClick() {
    ovPrimary.blur();
    audio?.playUiClick?.(720);
    if (engine.state === "paused") {
      resumeFromPause();
    } else {
      resetRun();
    }
  }
  function onOvExitClick() {
    ovExit.blur();
    audio?.playUiClick?.(520);
    persistScore();
    onExit?.();
  }
  backBtn.addEventListener("click", onBackClick);
  restartBtn.addEventListener("click", onRestartClick);
  ovPrimary.addEventListener("click", onOvPrimaryClick);
  ovExit.addEventListener("click", onOvExitClick);

  canvas.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("resize", resize);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onAutoPause);
  document.addEventListener("visibilitychange", onVisibilityChange);

  // Drawing helpers (dual-coded geometric warheads for colorblind accessibility)
  function drawWarhead(x, y, kind, color) {
    ctx.fillStyle = color;
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    if (kind === KIND_SPLITTER) {
      // Inverted triangle (MIRV splitter)
      ctx.moveTo(x, y + 6.5);
      ctx.lineTo(x - 6, y - 5);
      ctx.lineTo(x + 6, y - 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(x, y - 1, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === KIND_DART) {
      // Sharp chevron dart
      ctx.moveTo(x, y + 7);
      ctx.lineTo(x - 5.5, y - 4);
      ctx.lineTo(x, y - 1);
      ctx.lineTo(x + 5.5, y - 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // Classic diamond warhead
      ctx.moveTo(x, y - 6);
      ctx.lineTo(x + 5.5, y);
      ctx.lineTo(x, y + 6);
      ctx.lineTo(x - 5.5, y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  function render(comfort) {
    const pal = comfort ? PALETTE.comfort : PALETTE.vivid;
    const dpr = canvas.width / Math.max(1, container.clientWidth || WORLD_W);

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Outer letterbox background
    const cw = canvas.width / dpr;
    const ch = canvas.height / dpr;
    ctx.fillStyle = pal.bgTop;
    ctx.fillRect(0, 0, cw, ch);

    // World space transform + shake
    const sx = feel.shakeX || 0;
    const sy = feel.shakeY || 0;
    ctx.translate(viewOffsetX + sx * viewScale, viewOffsetY + sy * viewScale);
    ctx.scale(viewScale, viewScale);

    // Sky gradient
    if (!bgGrad || bgGradComfort !== comfort) {
      bgGrad = ctx.createLinearGradient(0, 0, 0, WORLD_H);
      bgGrad.addColorStop(0, pal.bgTop);
      bgGrad.addColorStop(1, pal.bgBot);
      bgGradComfort = comfort;
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Subtle radar horizon arcs
    ctx.strokeStyle = pal.grid;
    ctx.lineWidth = 1;
    for (let r = 110; r <= 330; r += 110) {
      ctx.beginPath();
      ctx.arc(LAUNCHER_X, GROUND_Y, r, Math.PI, Math.PI * 2);
      ctx.stroke();
    }

    // Starfield
    ctx.fillStyle = "rgba(226, 232, 240, 0.35)";
    for (let i = 0; i < STAR_COUNT; i++) {
      ctx.fillRect(STAR_X[i], STAR_Y[i], STAR_R[i], STAR_R[i]);
    }

    // Ground shelf & launcher base
    ctx.fillStyle = pal.ground;
    ctx.fillRect(0, GROUND_Y, WORLD_W, WORLD_H - GROUND_Y);
    ctx.strokeStyle = pal.groundEdge;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    ctx.lineTo(WORLD_W, GROUND_Y);
    ctx.stroke();

    // Shield Domes (with geometric hex ribs)
    for (let d = 0; d < engine.domeCount; d++) {
      const dx = engine.domeX[d];
      if (engine.domeAlive[d]) {
        ctx.fillStyle = pal.domeFill;
        ctx.strokeStyle = pal.domeStroke;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(dx, GROUND_Y, 20, Math.PI, Math.PI * 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Inner geometric rib for colorblind clarity
        ctx.beginPath();
        ctx.moveTo(dx - 11, GROUND_Y);
        ctx.lineTo(dx, GROUND_Y - 14);
        ctx.lineTo(dx + 11, GROUND_Y);
        ctx.stroke();
      } else {
        ctx.strokeStyle = pal.domeDead;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(dx - 14, GROUND_Y);
        ctx.lineTo(dx - 5, GROUND_Y - 6);
        ctx.lineTo(dx + 2, GROUND_Y - 2);
        ctx.lineTo(dx + 14, GROUND_Y);
        ctx.stroke();
      }
    }

    // Central orbital launcher turret
    ctx.fillStyle = pal.launcher;
    ctx.beginPath();
    ctx.moveTo(LAUNCHER_X - 10, GROUND_Y);
    ctx.lineTo(LAUNCHER_X, GROUND_Y - 14);
    ctx.lineTo(LAUNCHER_X + 10, GROUND_Y);
    ctx.closePath();
    ctx.fill();

    // Energy clip pips cleanly below ground line (y = 608)
    const pipW = 26;
    const pipGap = 8;
    const maxE = engine.cfg.energyMax;
    const totalW = maxE * pipW + (maxE - 1) * pipGap;
    const startPipX = (WORLD_W - totalW) * 0.5;
    for (let p = 0; p < maxE; p++) {
      const fillAmt = Math.max(0, Math.min(1, engine.energy - p));
      const px = startPipX + p * (pipW + pipGap);
      ctx.fillStyle = pal.energyEmpty;
      ctx.fillRect(px, 606, pipW, 8);
      if (fillAmt > 0) {
        ctx.fillStyle = pal.energyFull;
        ctx.fillRect(px, 606, pipW * fillAmt, 8);
      }
    }

    // Enemy dashed warning trails + dual-coded warheads
    ctx.save();
    ctx.setLineDash(ENEMY_DASH);
    ctx.lineWidth = 1.6;
    for (let i = 0; i < MAX_ENEMIES; i++) {
      if (!engine.enemyActive[i]) continue;
      const kind = engine.enemyKind[i];
      const col =
        kind === KIND_SPLITTER
          ? pal.enemySplitter
          : kind === KIND_DART
          ? pal.enemyDart
          : pal.enemyNormal;
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.moveTo(engine.enemyStartX[i], engine.enemyStartY[i]);
      ctx.lineTo(engine.enemyX[i], engine.enemyY[i]);
      ctx.stroke();
      ctx.globalAlpha = 1;
      drawWarhead(engine.enemyX[i], engine.enemyY[i], kind, col);
    }
    ctx.restore();

    // Player solid interceptor beams + target "+" reticles
    ctx.lineWidth = 2.2;
    for (let i = 0; i < MAX_INTERCEPTORS; i++) {
      if (!engine.intActive[i]) continue;
      ctx.strokeStyle = pal.interceptor;
      ctx.beginPath();
      ctx.moveTo(engine.intStartX[i], engine.intStartY[i]);
      ctx.lineTo(engine.intX[i], engine.intY[i]);
      ctx.stroke();

      // Target crosshair "+"
      const tx = engine.intTargetX[i];
      const ty = engine.intTargetY[i];
      ctx.strokeStyle = pal.reticle;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(tx - 6, ty);
      ctx.lineTo(tx + 6, ty);
      ctx.moveTo(tx, ty - 6);
      ctx.lineTo(tx, ty + 6);
      ctx.stroke();
    }

    // Expanding pulse blasts
    for (let i = 0; i < MAX_BLASTS; i++) {
      if (!engine.blastActive[i]) continue;
      const bx = engine.blastX[i];
      const by = engine.blastY[i];
      const br = engine.blastR[i];
      const isChain = engine.blastChain[i] > 0;
      const col = isChain ? pal.blastChain : pal.blastPlayer;
      const lifeRatio = 1 - engine.blastAge[i] / engine.blastTotalDur[i];
      const alpha = Math.max(0.15, lifeRatio);

      ctx.save();
      ctx.globalAlpha = comfort ? alpha * 0.32 : alpha * 0.44;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = alpha;
      ctx.strokeStyle = col;
      ctx.lineWidth = isChain ? 2.8 : 2.2;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.stroke();

      if (isChain && br > 14) {
        ctx.beginPath();
        ctx.arc(bx, by, br * 0.62, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // FeelKit bursts & rings
    feel.render(ctx);

    // Keyboard reticle (visible only when using keyboard navigation)
    if (showKeyboardReticle && engine.state === "playing") {
      const rx = engine.reticleX;
      const ry = engine.reticleY;
      ctx.strokeStyle = pal.reticle;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(rx, ry, 10, 0, Math.PI * 2);
      ctx.moveTo(rx - 14, ry);
      ctx.lineTo(rx - 6, ry);
      ctx.moveTo(rx + 6, ry);
      ctx.lineTo(rx + 14, ry);
      ctx.moveTo(rx, ry - 14);
      ctx.lineTo(rx, ry - 6);
      ctx.moveTo(rx, ry + 6);
      ctx.lineTo(rx, ry + 14);
      ctx.stroke();
    }

    // Minimal 3-second zero-text ready pulse cue
    if (engine.state === "ready") {
      const pulse = comfort ? 1 : 1 + Math.sin(elapsed * 4.5) * 0.14;
      ctx.save();
      ctx.strokeStyle = pal.blastPlayer;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(WORLD_W * 0.5, 345, 28 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#f8fafc";
      ctx.font = "700 15px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("點擊天空引爆光環・連鎖攔截", WORLD_W * 0.5, 396);
      ctx.restore();
    }

    // Floating wave / chain banner
    if (bannerTimer > 0 && bannerText) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, bannerTimer * 2);
      ctx.fillStyle = bannerColor;
      ctx.font = "800 20px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(bannerText, WORLD_W * 0.5, 240);
      ctx.restore();
    }

    ctx.restore();
  }

  let rafId = 0;
  let bgGrad = null;
  let bgGradComfort = null;
  let lastTs = performance.now();
  let destroyed = false;

  function frame(ts) {
    if (destroyed) return;
    const rawDt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;
    elapsed += rawDt;

    const comfort = Boolean(getSettings?.()?.comfortMode);

    // Keyboard reticle movement
    if (engine.state === "playing" && showKeyboardReticle) {
      const speed = 260 * rawDt;
      if (heldKeys.left) engine.reticleX = Math.max(18, engine.reticleX - speed);
      if (heldKeys.right) engine.reticleX = Math.min(WORLD_W - 18, engine.reticleX + speed);
      if (heldKeys.up) engine.reticleY = Math.max(AIM_MIN_Y, engine.reticleY - speed);
      if (heldKeys.down) engine.reticleY = Math.min(AIM_MAX_Y, engine.reticleY + speed);
    }

    if (bannerTimer > 0) bannerTimer = Math.max(0, bannerTimer - rawDt);

    feel.step(rawDt, comfort);
    const simDt = feel.hitStopSec > 0 ? 0 : rawDt;
    if (simDt > 0) {
      engine.step(simDt);
      processEngineEvents(comfort);
    }
    render(comfort);
    rafId = requestAnimationFrame(frame);
  }

  rafId = requestAnimationFrame(frame);

  return {
    destroy() {
      destroyed = true;
      persistScore();
      cancelAnimationFrame(rafId);
      feel.reset?.();
      bgGrad = null;
      bgGradComfort = null;
      backBtn.removeEventListener("click", onBackClick);
      restartBtn.removeEventListener("click", onRestartClick);
      for (const [btn, handler] of modeHandlers) {
        btn.removeEventListener("click", handler);
      }
      ovPrimary.removeEventListener("click", onOvPrimaryClick);
      ovExit.removeEventListener("click", onOvExitClick);
      canvas.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onAutoPause);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      container.innerHTML = "";
    },
  };
}
