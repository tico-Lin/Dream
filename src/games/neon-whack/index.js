/**
 * NEON WHACK — Cartridge #42 Renderer, Multi-Touch/Keyboard & Audio Controller
 * Zero external dependencies, pure ESM, 360x640 portrait PWA + Tauri v2 desktop parity.
 * >=92px WCAG AAA pads, 3-state geometric dual-coding, dailySeed determinism,
 * per-tier DRM2- trackId persistence, comfortMode, Test 58 pause safety.
 */

import { FeelKit } from "../../core/feel-kit.js";
import { loadState, recordGameResult } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  SAFE_TOP_Y,
  GRID_COLS,
  GRID_ROWS,
  CELL_COUNT,
  CELL_EMPTY,
  CELL_CORE,
  CELL_GOLD,
  CELL_HAZARD,
  EVT_HIT_CORE,
  EVT_HIT_GOLD,
  EVT_HIT_HAZARD,
  EVT_MISS_EMPTY,
  EVT_FEVER_ON,
  EVT_FINISH,
  WHACK_MODES,
  NeonWhackEngine,
} from "./engine.js";

const HIT_SCALE = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84];
const CHORD_GOLD = [67, 71, 74, 79];
const CHORD_FEVER = [64, 67, 71, 76];
const CHORD_FINISH = [60, 64, 67, 72];

// 1-to-1 desktop keyboard mapping (QWE/ASD/ZXC and 1-9)
const KEY_TO_CELL = {
  q: 0, w: 1, e: 2,
  a: 3, s: 4, d: 5,
  z: 6, x: 7, c: 8,
  "1": 0, "2": 1, "3": 2,
  "4": 3, "5": 4, "6": 5,
  "7": 6, "8": 7, "9": 8,
};
const KEY_LABELS = ["Q", "W", "E", "A", "S", "D", "Z", "X", "C"];

const PALETTE = {
  vivid: {
    bgTop: "#070b18",
    bgBot: "#121a34",
    padBg: "#151f38",
    padBorder: "rgba(56, 189, 248, 0.28)",
    padFever: "rgba(251, 191, 36, 0.55)",
    core: "#00f5d4",
    gold: "#fbbf24",
    hazard: "#fb7185",
    timerBar: "#38bdf8",
    timerWarn: "#fb7185",
    feverText: "#fbbf24",
  },
  comfort: {
    bgTop: "#0f172a",
    bgBot: "#1e293b",
    padBg: "#1d293d",
    padBorder: "rgba(148, 163, 184, 0.28)",
    padFever: "rgba(252, 211, 77, 0.45)",
    core: "#5eead4",
    gold: "#fcd34d",
    hazard: "#fda4af",
    timerBar: "#7dd3fc",
    timerWarn: "#fda4af",
    feverText: "#fcd34d",
  },
};

// Fixed 3x3 pad layout strictly within 360x640 safe zone (y >= 166)
const PAD_GAP = 12;
const PAD_SIZE = 96; // 3 * 96 + 2 * 12 = 312px wide; >= 44px WCAG AAA by >2x!
const GRID_W = GRID_COLS * PAD_SIZE + (GRID_COLS - 1) * PAD_GAP; // 312
const GRID_X = (WORLD_W - GRID_W) * 0.5; // 24
const GRID_Y = SAFE_TOP_Y + 64; // 230..542

/**
 * Anti-inflation rank derived from score normalized by mode scoreMult.
 */
function computeWhackRank(score, scoreMult = 1.25) {
  const raw = Math.round(score / (scoreMult || 1));
  if (raw >= 700) return "S";
  if (raw >= 420) return "A";
  if (raw >= 180) return "B";
  return "C";
}

function readTierBest(modeId) {
  const rec = loadState().records?.["neon-whack"];
  const tierBest = rec?.tracks?.[modeId]?.bestScore;
  if (Number.isFinite(tierBest)) return tierBest;
  return modeId === "standard" ? rec?.bestScore || 0 : 0;
}

function isInteractiveControl(el) {
  if (!el || !el.tagName) return false;
  const tag = el.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    tag === "BUTTON" ||
    tag === "A" ||
    Boolean(el.isContentEditable)
  );
}

export function mountNeonWhack(
  container,
  { audio, getSettings, onExit, onScoreSaved, dailySeed = null }
) {
  container.innerHTML = "";
  container.style.position = "relative";
  container.style.overflow = "hidden";
  container.style.touchAction = "none";

  const hasDailySeed = Number.isFinite(dailySeed);
  function resolveRunSeed() {
    if (hasDailySeed) return (dailySeed >>> 0) || 1;
    return ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0) || 26701;
  }

  const canvas = document.createElement("canvas");
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.display = "block";
  canvas.style.touchAction = "none";
  canvas.setAttribute("aria-label", "霓虹地鼠衝刺九宮格畫布");
  container.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  const engine = new NeonWhackEngine("standard", resolveRunSeed());
  const feel = new FeelKit();

  let bestScore = readTierBest(engine.modeId);
  let scoreSavedForRun = false;
  let resumeGraceUntil = 0;
  let elapsed = 0;
  let bannerText = "";
  let bannerColor = "#00f5d4";
  let bannerTimer = 0;

  // Compact top HUD strictly within y < 166 safe zone
  const hud = document.createElement("div");
  hud.style.cssText =
    "position:absolute;top:0;left:0;right:0;z-index:5;padding:10px 12px 6px;display:flex;flex-direction:column;gap:6px;pointer-events:none;";
  hud.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;pointer-events:auto;">
      <button type="button" data-ui-control="1" id="nwBackBtn" class="ghost-btn" style="min-height:44px;min-width:44px;padding:0 12px;">← 大廳</button>
      <div style="display:flex;gap:14px;align-items:baseline;font-variant-numeric:tabular-nums;">
        <div style="text-align:center;">
          <div style="font-size:10px;opacity:0.72;letter-spacing:0.08em;">SCORE</div>
          <div id="nwScore" aria-live="polite" style="font-size:20px;font-weight:800;color:#00f5d4;">0</div>
        </div>
        <div style="text-align:center;">
          <div style="font-size:10px;opacity:0.72;letter-spacing:0.08em;">TIME</div>
          <div id="nwTime" style="font-size:16px;font-weight:700;color:#f8fafc;">45.0</div>
        </div>
        <div style="text-align:center;">
          <div style="font-size:10px;opacity:0.72;letter-spacing:0.08em;">BEST</div>
          <div id="nwBest" style="font-size:16px;font-weight:700;color:#fbbf24;">${bestScore}</div>
        </div>
      </div>
      <button type="button" data-ui-control="1" id="nwRestartBtn" class="ghost-btn" style="min-height:44px;min-width:44px;padding:0 12px;" aria-label="重新開始">↻</button>
    </div>
    <div id="nwModeBar" role="group" aria-label="難度模式" style="display:flex;justify-content:center;gap:6px;pointer-events:auto;">
      ${Object.values(WHACK_MODES)
        .map(
          (m) =>
            `<button type="button" data-ui-control="1" data-mode="${m.id}" aria-pressed="${m.id === engine.modeId ? "true" : "false"}" class="ghost-btn nw-mode-btn" style="min-height:44px;padding:0 11px;font-size:12px;">${m.label}</button>`
        )
        .join("")}
    </div>
  `;
  container.appendChild(hud);

  // Pause & Finish overlay
  const overlay = document.createElement("div");
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "nwOvTitle");
  overlay.setAttribute("aria-label", "霓虹地鼠衝刺狀態選單");
  overlay.style.cssText =
    "position:absolute;inset:0;z-index:10;display:none;align-items:center;justify-content:center;background:rgba(7,11,24,0.78);backdrop-filter:blur(4px);padding:20px;";
  overlay.innerHTML = `
    <div style="background:rgba(15,23,42,0.95);border:1px solid rgba(0,245,212,0.35);border-radius:18px;padding:22px 24px;max-width:300px;width:100%;text-align:center;color:#f8fafc;">
      <div id="nwOvTitle" style="font-size:22px;font-weight:800;margin-bottom:8px;color:#00f5d4;">已暫停</div>
      <div id="nwOvBody" style="font-size:14px;opacity:0.86;margin-bottom:18px;line-height:1.5;"></div>
      <div style="display:flex;flex-direction:column;gap:10px;">
        <button type="button" data-ui-control="1" id="nwOvPrimary" class="primary-btn" style="min-height:46px;font-size:15px;">繼續衝刺</button>
        <button type="button" data-ui-control="1" id="nwOvExit" class="ghost-btn" style="min-height:44px;font-size:14px;">返回大廳</button>
      </div>
    </div>
  `;
  container.appendChild(overlay);

  const scoreEl = hud.querySelector("#nwScore");
  const timeEl = hud.querySelector("#nwTime");
  const bestEl = hud.querySelector("#nwBest");
  const backBtn = hud.querySelector("#nwBackBtn");
  const restartBtn = hud.querySelector("#nwRestartBtn");
  const modeBar = hud.querySelector("#nwModeBar");
  const modeBtns = Array.from(hud.querySelectorAll(".nw-mode-btn"));
  const ovTitle = overlay.querySelector("#nwOvTitle");
  const ovBody = overlay.querySelector("#nwOvBody");
  const ovPrimary = overlay.querySelector("#nwOvPrimary");
  const ovExit = overlay.querySelector("#nwOvExit");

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
    timeEl.textContent = engine.timeLeft.toFixed(1);
    if (engine.score > bestScore) {
      bestScore = engine.score;
      bestEl.textContent = String(bestScore);
    }
  }

  function showOverlay(mode) {
    const dailyTag = hasDailySeed ? "・每日同盤" : "";
    if (mode === "paused") {
      ovTitle.textContent = `已暫停${dailyTag}`;
      ovTitle.style.color = "#38bdf8";
      ovBody.textContent = `${engine.cfg.label} ・ 剩餘 ${engine.timeLeft.toFixed(1)} 秒 ・ 分數 ${engine.score}`;
      ovPrimary.textContent = "繼續衝刺";
      overlay.style.display = "flex";
      ovPrimary?.focus?.({ preventScroll: true });
    } else if (mode === "gameover") {
      const rank = computeWhackRank(engine.score, engine.cfg.scoreMult);
      ovTitle.textContent = `時間到${dailyTag}`;
      ovTitle.style.color = "#00f5d4";
      ovBody.textContent = `${engine.cfg.label} ・ 評價 ${rank} ・ 命中 ${engine.hits} 次 ・ 最高連擊 ×${engine.maxCombo} ・ 分數 ${engine.score}`;
      ovPrimary.textContent = "再衝一局";
      overlay.style.display = "flex";
      ovPrimary?.focus?.({ preventScroll: true });
    } else {
      overlay.style.display = "none";
    }
  }

  function saveFinalScore() {
    if (scoreSavedForRun || engine.score <= 0) return;
    scoreSavedForRun = true;
    const rank = computeWhackRank(engine.score, engine.cfg.scoreMult);
    const res = recordGameResult("neon-whack", {
      score: engine.score,
      combo: engine.maxCombo,
      rank,
      trackId: engine.modeId,
    });
    const tierBest = res?.record?.tracks?.[engine.modeId]?.bestScore;
    bestScore = Number.isFinite(tierBest) ? tierBest : Math.max(bestScore, engine.score);
    bestEl.textContent = String(bestScore);
    onScoreSaved?.(res);
  }

  function resetRun(nextMode = engine.modeId) {
    saveFinalScore();
    scoreSavedForRun = false;
    engine.reset(nextMode, resolveRunSeed());
    bestScore = readTierBest(engine.modeId);
    bestEl.textContent = String(bestScore);
    feel.reset?.();
    bannerText = "";
    bannerTimer = 0;
    showOverlay("none");
    syncModeButtons();
    syncHud();
  }

  function cellCenter(cell) {
    const r = (cell / GRID_COLS) | 0;
    const c = cell % GRID_COLS;
    return {
      x: GRID_X + c * (PAD_SIZE + PAD_GAP) + PAD_SIZE * 0.5,
      y: GRID_Y + r * (PAD_SIZE + PAD_GAP) + PAD_SIZE * 0.5,
    };
  }

  function triggerBanner(text, color, dur = 0.95) {
    bannerText = text;
    bannerColor = color;
    bannerTimer = dur;
  }

  function processEngineEvents(comfort) {
    const n = engine.consumeEvents();
    if (n === 0) return;
    const now = audio?.currentTime || 0;
    const pal = comfort ? PALETTE.comfort : PALETTE.vivid;

    for (let i = 0; i < n; i++) {
      const type = engine.evtType[i];
      const cell = engine.evtCell[i];
      const val = engine.evtVal[i];

      if (type === EVT_HIT_CORE) {
        const midi = HIT_SCALE[Math.min(HIT_SCALE.length - 1, Math.max(0, engine.combo - 1))];
        audio?.playLead?.(now, midi, 0.14, 0.22);
        const pt = cellCenter(cell);
        feel.spawnBurst(pt.x, pt.y, comfort ? 5 : 10, pal.core, 70, 220, 3.2, comfort);
        feel.spawnRing(pt.x, pt.y, 12, comfort ? 36 : 48, pal.core, 0.26, 2.6, comfort);
      } else if (type === EVT_HIT_GOLD) {
        audio?.playChord?.(now, CHORD_GOLD, 0.28, 0.16);
        const pt = cellCenter(cell);
        feel.spawnBurst(pt.x, pt.y, comfort ? 7 : 15, pal.gold, 85, 260, 3.8, comfort);
        feel.spawnRing(pt.x, pt.y, 14, comfort ? 42 : 56, pal.gold, 0.32, 3.0, comfort);
        feel.triggerHitStop(0.02, comfort);
        feel.addShake(0.28, comfort);
        feel.vibrate(14, comfort);
        triggerBanner(`+${val} ★`, pal.gold, 0.7);
      } else if (type === EVT_HIT_HAZARD) {
        audio?.playBass?.(now, 38, 0.24, 0.34);
        const pt = cellCenter(cell);
        feel.spawnBurst(pt.x, pt.y, comfort ? 6 : 12, pal.hazard, 70, 210, 3.5, comfort);
        feel.addShake(0.5, comfort);
        feel.vibrate(24, comfort);
        triggerBanner("避開紅刺 -15", pal.hazard, 0.85);
      } else if (type === EVT_MISS_EMPTY) {
        audio?.playUiClick?.(300);
      } else if (type === EVT_FEVER_ON) {
        audio?.playChord?.(now, CHORD_FEVER, 0.38, 0.16);
        triggerBanner("FEVER ×2", pal.feverText, 1.1);
      } else if (type === EVT_FINISH) {
        audio?.playChord?.(now, CHORD_FINISH, 0.52, 0.2, true);
        saveFinalScore();
        showOverlay("gameover");
      }
    }
    syncHud();
  }

  // Coordinate mapping (letterboxed 360x640, cached scalars for zero per-frame layout reads)
  let viewDpr = 1;
  let viewW = WORLD_W;
  let viewH = WORLD_H;
  let viewScale = 1;
  let viewOffsetX = 0;
  let viewOffsetY = 0;

  function resize() {
    const rect = container.getBoundingClientRect();
    viewDpr = Math.min(window.devicePixelRatio || 1, 2);
    viewW = Math.max(1, Math.floor(rect.width));
    viewH = Math.max(1, Math.floor(rect.height));
    canvas.width = Math.floor(viewW * viewDpr);
    canvas.height = Math.floor(viewH * viewDpr);

    viewScale = Math.min(viewW / WORLD_W, viewH / WORLD_H);
    viewOffsetX = (viewW - WORLD_W * viewScale) * 0.5;
    viewOffsetY = (viewH - WORLD_H * viewScale) * 0.5;
  }
  resize();

  function clientToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - viewOffsetX) / viewScale,
      y: (clientY - rect.top - viewOffsetY) / viewScale,
    };
  }

  function findPadAt(wx, wy) {
    for (let i = 0; i < CELL_COUNT; i++) {
      const r = (i / GRID_COLS) | 0;
      const c = i % GRID_COLS;
      const x = GRID_X + c * (PAD_SIZE + PAD_GAP);
      const y = GRID_Y + r * (PAD_SIZE + PAD_GAP);
      if (wx >= x && wx <= x + PAD_SIZE && wy >= y && wy <= y + PAD_SIZE) {
        return i;
      }
    }
    return -1;
  }

  function onPointerDown(e) {
    if (e.target && e.target.closest && e.target.closest('[data-ui-control="1"]')) return;
    if (performance.now() < resumeGraceUntil) return;
    if (engine.state === "paused" || engine.state === "gameover") return;
    audio?.unlock?.();
    const pt = clientToWorld(e.clientX, e.clientY);
    if (engine.state === "ready" && pt.y >= SAFE_TOP_Y) {
      engine.start();
    }
    const cell = findPadAt(pt.x, pt.y);
    if (cell >= 0) {
      engine.hit(cell);
      processEngineEvents(Boolean(getSettings?.()?.comfortMode));
    }
  }

  function onKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const activeInteractive =
      isInteractiveControl(e.target) || isInteractiveControl(document.activeElement);

    if (e.key === "Escape") {
      if (e.repeat) return;
      e.preventDefault();
      if (engine.state === "playing") {
        engine.pause();
        showOverlay("paused");
      } else if (engine.state === "paused") {
        resumeFromPause();
      } else {
        saveFinalScore();
        onExit?.();
      }
      return;
    }
    if (activeInteractive && (e.key === " " || e.key === "Enter")) {
      return;
    }
    if (e.key === "r" || e.key === "R") {
      if (e.repeat || activeInteractive) return;
      e.preventDefault();
      resetRun();
      return;
    }
    if (e.key === "p" || e.key === "P") {
      if (e.repeat || activeInteractive) return;
      e.preventDefault();
      if (engine.state === "playing") {
        engine.pause();
        showOverlay("paused");
      } else if (engine.state === "paused") {
        resumeFromPause();
      }
      return;
    }
    if ((e.key === " " || e.key === "Enter") && engine.state !== "playing") {
      if (e.repeat) return;
      e.preventDefault();
      if (engine.state === "paused") resumeFromPause();
      else if (engine.state === "gameover") resetRun();
      else {
        audio?.unlock?.();
        engine.start();
      }
      return;
    }
    if (e.repeat || activeInteractive) return;
    const mapped = KEY_TO_CELL[e.key.toLowerCase()];
    if (mapped !== undefined && engine.state !== "paused" && engine.state !== "gameover") {
      e.preventDefault();
      audio?.unlock?.();
      engine.hit(mapped);
      processEngineEvents(Boolean(getSettings?.()?.comfortMode));
    }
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

  function onBackClick(e) {
    if (e?.detail > 0) backBtn.blur();
    audio?.playUiClick?.(520);
    saveFinalScore();
    onExit?.();
  }
  function onRestartClick(e) {
    if (e?.detail > 0) restartBtn.blur();
    audio?.playUiClick?.(640);
    resetRun();
  }
  function onModeBarClick(e) {
    const btn = e.target?.closest?.(".nw-mode-btn");
    if (!btn) return;
    if (e?.detail > 0) btn.blur();
    audio?.playUiClick?.(680);
    resetRun(btn.dataset.mode);
  }
  function onOvPrimaryClick(e) {
    if (e?.detail > 0) ovPrimary.blur();
    audio?.playUiClick?.(720);
    if (engine.state === "paused") resumeFromPause();
    else resetRun();
  }
  function onOvExitClick(e) {
    if (e?.detail > 0) ovExit.blur();
    audio?.playUiClick?.(520);
    saveFinalScore();
    onExit?.();
  }

  backBtn.addEventListener("click", onBackClick);
  restartBtn.addEventListener("click", onRestartClick);
  modeBar.addEventListener("click", onModeBarClick);
  ovPrimary.addEventListener("click", onOvPrimaryClick);
  ovExit.addEventListener("click", onOvExitClick);

  canvas.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("resize", resize);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("blur", onAutoPause);
  document.addEventListener("visibilitychange", onVisibilityChange);

  // Dual-coded 3-state target glyphs for colorblind accessibility
  function drawTargetGlyph(cx, cy, kind, scale, color) {
    const r = 28 * scale;
    ctx.save();
    ctx.translate(cx, cy);

    if (kind === CELL_CORE) {
      // Glowing concentric circle core
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
      ctx.stroke();
    } else if (kind === CELL_GOLD) {
      // 5-point gold star
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const ang = -Math.PI * 0.5 + (i * Math.PI) / 5;
        const rad = i % 2 === 0 ? r * 1.12 : r * 0.48;
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === CELL_HAZARD) {
      // Spiked warning triangle + crisp "×" symbol
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.05);
      ctx.lineTo(r * 0.98, r * 0.82);
      ctx.lineTo(-r * 0.98, r * 0.82);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-8 * scale, -2 * scale);
      ctx.lineTo(8 * scale, 12 * scale);
      ctx.moveTo(8 * scale, -2 * scale);
      ctx.lineTo(-8 * scale, 12 * scale);
      ctx.stroke();
    }
    ctx.restore();
  }

  function render(comfort) {
    const pal = comfort ? PALETTE.comfort : PALETTE.vivid;

    ctx.save();
    ctx.setTransform(viewDpr, 0, 0, viewDpr, 0, 0);
    ctx.fillStyle = pal.bgTop;
    ctx.fillRect(0, 0, viewW, viewH);

    const sx = feel.shakeX || 0;
    const sy = feel.shakeY || 0;
    ctx.translate(viewOffsetX + sx * viewScale, viewOffsetY + sy * viewScale);
    ctx.scale(viewScale, viewScale);

    if (!bgGrad || bgGradComfort !== comfort) {
      bgGrad = ctx.createLinearGradient(0, 0, 0, WORLD_H);
      bgGrad.addColorStop(0, pal.bgTop);
      bgGrad.addColorStop(1, pal.bgBot);
      bgGradComfort = comfort;
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Sleek countdown progress bar at y = 186
    const barW = GRID_W;
    const barH = 8;
    const barX = GRID_X;
    const barY = SAFE_TOP_Y + 18;
    const ratio = Math.max(0, Math.min(1, engine.timeLeft / engine.cfg.duration));
    ctx.fillStyle = "rgba(148, 163, 184, 0.2)";
    ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = engine.timeLeft <= 8 ? pal.timerWarn : pal.timerBar;
    ctx.fillRect(barX, barY, barW * ratio, barH);

    // Combo / Fever indicator line
    ctx.font = "800 13px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (engine.fever) {
      ctx.fillStyle = pal.feverText;
      ctx.fillText(`★ FEVER ×2 ・ COMBO ${engine.combo} ★`, WORLD_W * 0.5, SAFE_TOP_Y + 42);
    } else if (engine.combo >= 2) {
      ctx.fillStyle = pal.core;
      ctx.fillText(`COMBO ×${engine.combo}`, WORLD_W * 0.5, SAFE_TOP_Y + 42);
    } else {
      ctx.fillStyle = "rgba(226, 232, 240, 0.65)";
      ctx.fillText("點擊圓核與金星・避開紅刺三角", WORLD_W * 0.5, SAFE_TOP_Y + 42);
    }

    // 3x3 tactile neon pads
    for (let i = 0; i < CELL_COUNT; i++) {
      const r = (i / GRID_COLS) | 0;
      const c = i % GRID_COLS;
      const x = GRID_X + c * (PAD_SIZE + PAD_GAP);
      const y = GRID_Y + r * (PAD_SIZE + PAD_GAP);
      const cx = x + PAD_SIZE * 0.5;
      const cy = y + PAD_SIZE * 0.5;

      // Pad base
      ctx.fillStyle = pal.padBg;
      ctx.strokeStyle = engine.fever ? pal.padFever : pal.padBorder;
      ctx.lineWidth = engine.fever ? 2.4 : 1.6;
      ctx.beginPath();
      ctx.roundRect(x, y, PAD_SIZE, PAD_SIZE, 16);
      ctx.fill();
      ctx.stroke();

      // Subtle keyboard shortcut hint in corner
      ctx.fillStyle = "rgba(148, 163, 184, 0.35)";
      ctx.font = "700 10px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(KEY_LABELS[i], x + 8, y + 7);

      // Hit feedback flash
      if (engine.cellFlash[i] > 0 && !comfort) {
        const fk = engine.cellFlashKind[i];
        ctx.save();
        ctx.globalAlpha = engine.cellFlash[i] * 0.28;
        ctx.fillStyle =
          fk === CELL_GOLD ? pal.gold : fk === CELL_HAZARD ? pal.hazard : pal.core;
        ctx.beginPath();
        ctx.roundRect(x, y, PAD_SIZE, PAD_SIZE, 16);
        ctx.fill();
        ctx.restore();
      }

      // Active target + circular remaining-life arc
      const kind = engine.cellKind[i];
      if (kind !== CELL_EMPTY) {
        const col =
          kind === CELL_GOLD ? pal.gold : kind === CELL_HAZARD ? pal.hazard : pal.core;
        const lifeFrac =
          engine.cellMaxLife[i] > 0 ? Math.max(0, engine.cellLife[i] / engine.cellMaxLife[i]) : 0;

        // Life decay ring
        ctx.strokeStyle = col;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, 38, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * lifeFrac);
        ctx.stroke();

        // Elastic pop scale
        const pop = Math.min(1, engine.cellPop[i]);
        const scale = 0.35 + 0.65 * (1 - (1 - pop) * (1 - pop));
        drawTargetGlyph(cx, cy, kind, scale, col);
      }
    }

    // FeelKit particles & rings
    feel.render(ctx);

    // Ready cue
    if (engine.state === "ready") {
      const pulse = comfort ? 0.85 : 0.72 + Math.sin(elapsed * 4.5) * 0.2;
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.fillStyle = pal.core;
      ctx.font = "800 16px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(
        hasDailySeed ? "點擊任一光格開始衝刺・每日同盤" : `點擊任一光格開始 ${engine.cfg.duration} 秒衝刺`,
        WORLD_W * 0.5,
        GRID_Y + GRID_W + 34
      );
      ctx.restore();
    }

    // Floating feedback banner
    if (bannerTimer > 0 && bannerText) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, bannerTimer * 2);
      ctx.fillStyle = bannerColor;
      ctx.font = "800 20px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(bannerText, WORLD_W * 0.5, GRID_Y + GRID_W + 34);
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
    if (bannerTimer > 0) bannerTimer = Math.max(0, bannerTimer - rawDt);

    const comfort = Boolean(getSettings?.()?.comfortMode);
    feel.step(rawDt, comfort);
    const simDt = feel.hitStopSec > 0 ? 0 : rawDt;
    if (simDt > 0) {
      engine.step(simDt);
      processEngineEvents(comfort);
    }
    syncHud();
    render(comfort);
    rafId = requestAnimationFrame(frame);
  }

  rafId = requestAnimationFrame(frame);

  return {
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
      saveFinalScore();
      feel.reset?.();
      bgGrad = null;
      bgGradComfort = null;
      backBtn.removeEventListener("click", onBackClick);
      restartBtn.removeEventListener("click", onRestartClick);
      modeBar.removeEventListener("click", onModeBarClick);
      ovPrimary.removeEventListener("click", onOvPrimaryClick);
      ovExit.removeEventListener("click", onOvExitClick);
      canvas.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", onAutoPause);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      container.innerHTML = "";
    },
  };
}
