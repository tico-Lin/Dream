/**
 * Dream 2.0 — ECHO PULSE Cartridge (Musical Memory Matrix)
 * Zero external dependencies, 2x2 giant thumb-friendly pads,
 * quadruple-coded (color + geometric glyph + numeral + pentatonic pitch),
 * deterministic dailySeed support, smooth continuous glow with true comfortMode softening,
 * non-text state frame with groove bassPump breathing, 3-stage dynamic groove backing +
 * new-best fanfare, zero-GC rendering, and idempotent teardown.
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult } from "../../core/storage.js";
import {
  PAD_COUNT,
  MAX_LIVES,
  STATE_DEMO,
  STATE_INPUT,
  STATE_ROUND_CLEAR,
  STATE_MISTAKE,
  STATE_GAME_OVER,
  EVT_DEMO_PAD,
  EVT_INPUT_OK,
  EVT_ROUND_CLEAR,
  EVT_MISTAKE,
  EVT_GAME_OVER,
  EVT_BEAT_PULSE,
  ECHO_PADS,
  makeMulberry32,
  EchoPulseEngine,
} from "./engine.js";

const BASS_LINE = [48, 48, 53, 53, 55, 55, 52, 52]; // C3 - F3 - G3 - E3
const CHORD_LV3_A = [60, 64, 67]; // Cmaj
const CHORD_LV3_B = [57, 60, 64]; // Am
const CHORD_CLEAR = [60, 64, 67, 71]; // Cmaj7
const CHORD_OVER = [60, 64, 67];
const LIVES_TEXT = Object.freeze(["♡♡♡", "♥♡♡", "♥♥♡", "♥♥♥"]);
const MAX_VISIBLE_DOTS = 16;

export function mountEchoPulse(container, { audio, getSettings, onExit, onScoreSaved, dailySeed = null }) {
  container.innerHTML = "";
  container.className = "game-stage echo-pulse-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
  canvas.setAttribute("aria-label", "光音記憶陣遊戲畫布");
  container.appendChild(canvas);
  const ctx = canvas.getContext("2d");

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <button class="pill-btn" data-ui-control="1" id="epBackBtn" aria-label="返回大廳">← 大廳</button>
    <div class="bd-score-box">
      <div class="bd-score-val" id="epScore">0</div>
      <div class="bd-stems">
        <span class="on" id="epRound">第 1 輪</span>
        <span class="on" id="epLives">♥♥♥</span>
      </div>
    </div>
    <button class="pill-btn" data-ui-control="1" id="epRestartBtn" aria-label="重新開始">↻</button>
  `;
  container.appendChild(hud);

  const overlay = document.createElement("div");
  overlay.className = "bd-overlay hidden";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "epResultTitle");
  container.appendChild(overlay);

  // Deterministic dailySeed support (safe for dailySeed === 0; never falls back to Date.now())
  const hasDailySeed = typeof dailySeed === "number" && Number.isFinite(dailySeed);
  const activeDailySeed = hasDailySeed ? (((dailySeed ^ 0x517cc1b7) >>> 0) || 1) : 0;
  function makeRunRng() {
    return makeMulberry32(hasDailySeed ? activeDailySeed : (((Date.now() ^ 0x51a7f3) >>> 0) || 1));
  }

  const engine = new EchoPulseEngine(makeRunRng());
  const feel = new FeelKit(120, 16);

  const scoreEl = hud.querySelector("#epScore");
  const roundEl = hud.querySelector("#epRound");
  const livesEl = hud.querySelector("#epLives");
  const backBtn = hud.querySelector("#epBackBtn");
  const restartBtn = hud.querySelector("#epRestartBtn");

  let rafId = 0;
  let lastFrameMs = 0;
  let destroyed = false;
  let resultShown = false;
  let savedRun = false;
  let activePointerId = null;

  // HUD & status prompt dirty-check caches (eliminates redundant DOM writes & per-frame string allocs)
  let lastHudScore = -1;
  let lastHudRound = -1;
  let lastHudLives = -1;
  let lastPromptInputIdx = -1;
  let lastPromptSeqLen = -1;
  let cachedInputPrompt = "";

  // Cached layout (updated only on resize)
  let viewW = 360;
  let viewH = 640;
  let dpr = 1;
  let canvasRect = { left: 0, top: 0, width: 360, height: 640 };
  const padRects = new Float32Array(PAD_COUNT * 4); // [x, y, w, h] * 4
  let boardX = 20;
  let boardY = 180;
  let boardSize = 320;

  // Reusable zero-GC scratch center point
  const _padPt = { x: 0, y: 0, r: 0 };

  // Floating feedback
  let floatText = "";
  let floatColor = "#38bdf8";
  let floatTimer = 0;

  function resize() {
    const rect = container.getBoundingClientRect();
    viewW = Math.max(280, rect.width || window.innerWidth);
    viewH = Math.max(440, rect.height || window.innerHeight);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(viewW * dpr);
    canvas.height = Math.floor(viewH * dpr);
    canvasRect = canvas.getBoundingClientRect();

    // Giant 2x2 pad grid in comfortable portrait thumb zone (clears #stageQuickControls y<=162)
    const padMargin = Math.max(18, Math.min(viewW, viewH) * 0.06);
    const gap = Math.max(12, Math.min(viewW, viewH) * 0.036);
    const maxBoard = Math.min(viewW - padMargin * 2, viewH * 0.54, 420);
    const cell = Math.max(64, (maxBoard - gap) * 0.5);
    const boardW = cell * 2 + gap;
    const startX = (viewW - boardW) * 0.5;
    const startY = Math.max(166, viewH * 0.56 - boardW * 0.45);

    boardX = startX;
    boardY = startY;
    boardSize = boardW;

    for (let i = 0; i < PAD_COUNT; i++) {
      const col = i & 1;
      const row = i >> 1;
      const o = i * 4;
      padRects[o] = startX + col * (cell + gap);
      padRects[o + 1] = startY + row * (cell + gap);
      padRects[o + 2] = cell;
      padRects[o + 3] = cell;
    }
  }

  function updateHud() {
    const s = Math.floor(engine.score);
    if (s !== lastHudScore) {
      lastHudScore = s;
      scoreEl.textContent = s.toLocaleString();
    }
    if (engine.round !== lastHudRound) {
      lastHudRound = engine.round;
      roundEl.textContent = hasDailySeed ? `每日同譜 · 第 ${engine.round} 輪` : `第 ${engine.round} 輪`;
    }
    const lv = Math.max(0, Math.min(MAX_LIVES, engine.lives));
    if (lv !== lastHudLives) {
      lastHudLives = lv;
      livesEl.textContent = LIVES_TEXT[lv];
    }
  }

  function persistProgress() {
    if (savedRun || engine.score <= 0) return;
    savedRun = true;
    const summary = engine.getSummary();
    const saved = recordGameResult("echo-pulse", summary);
    if (onScoreSaved) onScoreSaved(saved);
  }

  function startNewRun() {
    persistProgress();
    audio.unlock();
    engine.reset(makeRunRng());
    feel.reset();
    resultShown = false;
    savedRun = false;
    activePointerId = null;
    floatTimer = 0;
    overlay.classList.add("hidden");
    lastHudScore = -1;
    lastHudRound = -1;
    lastHudLives = -1;
    lastPromptInputIdx = -1;
    lastPromptSeqLen = -1;
    updateHud();
  }

  function showResults(summary, isNewBest, bestScore) {
    overlay.classList.remove("hidden");
    overlay.innerHTML = `
      <div class="bd-card bd-results" data-ui-control="1">
        <div class="bd-rank-badge rank-${summary.rank}">${summary.rank}</div>
        ${isNewBest ? '<div class="bd-new-best">NEW BEST! 刷新紀錄</div>' : ""}
        <h2 class="bd-title" id="epResultTitle">光音記憶陣${hasDailySeed ? " · 每日同譜" : ""}</h2>
        <div class="bd-big-score">${summary.score.toLocaleString()}</div>
        <div class="bd-stats-grid">
          <div><span>通過輪數</span><strong>${summary.roundsCleared} 輪</strong></div>
          <div><span>最高連擊</span><strong>${summary.combo}</strong></div>
          <div><span>準確率</span><strong>${summary.accuracy}%</strong></div>
          <div><span>最高紀錄</span><strong>${Math.max(summary.score, bestScore || 0).toLocaleString()}</strong></div>
        </div>
        <div class="bd-actions">
          <button class="primary-cta" data-ui-control="1" id="epPlayAgain">再玩一局</button>
          <button class="secondary-cta" data-ui-control="1" id="epReturnHub">返回大廳</button>
        </div>
      </div>
    `;
    const playAgainBtn = overlay.querySelector("#epPlayAgain");
    const returnHubBtn = overlay.querySelector("#epReturnHub");
    playAgainBtn.addEventListener("click", (e) => {
      if (e.detail > 0) playAgainBtn.blur();
      audio.playUiClick(720);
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

  function writePadCenter(idx, out) {
    const o = idx * 4;
    out.x = padRects[o] + padRects[o + 2] * 0.5;
    out.y = padRects[o + 1] + padRects[o + 3] * 0.5;
    out.r = padRects[o + 2] * 0.42;
    return out;
  }

  function handleEvents(evt) {
    if (!evt) return;
    const comfort = Boolean(getSettings().comfortMode);
    const gainScale = comfort ? 0.76 : 1.0;
    const now = audio.currentTime;

    if (evt & EVT_BEAT_PULSE) {
      const level = engine.getGrooveLevel();
      if (audio.ctx && level >= 1) {
        const s = engine.beatStep;
        if ((s & 3) === 0) {
          audio.playKick(now, 0.28 * gainScale);
          feel.triggerBassPump(0.22, comfort);
        }
        if ((s & 1) === 1) audio.playHat(now, false, 0.09 * gainScale);
        if (level >= 2 && (s & 1) === 0) {
          audio.playBass(now, BASS_LINE[(s >> 1) & 7], 0.18, 0.14 * gainScale);
        }
        if (level >= 3) {
          if (s === 4 || s === 12) audio.playSnare(now, 0.18 * gainScale);
          if (s === 0) audio.playChord(now, CHORD_LV3_A, 0.36, 0.08 * gainScale);
          else if (s === 8) audio.playChord(now, CHORD_LV3_B, 0.36, 0.08 * gainScale);
        }
      }
      // Pure beat pulse never mutates HUD values
      if (evt === EVT_BEAT_PULSE) return;
    }

    if (evt & EVT_DEMO_PAD) {
      const idx = engine.lastPad;
      if (idx >= 0) {
        const pad = ECHO_PADS[idx];
        const c = writePadCenter(idx, _padPt);
        if (audio.ctx) audio.playLead(now, pad.midi, 0.24, 0.24 * gainScale);
        feel.spawnRing(c.x, c.y, c.r * 0.6, c.r * 1.35, pad.lit, 0.34, 3, comfort);
      }
    }

    if (evt & EVT_INPUT_OK) {
      const idx = engine.lastPad;
      if (idx >= 0) {
        const pad = ECHO_PADS[idx];
        const c = writePadCenter(idx, _padPt);
        if (audio.ctx) audio.playLead(now, pad.midi, 0.22, 0.26 * gainScale);
        feel.spawnBurst(c.x, c.y, comfort ? 5 : 10, pad.lit, 65, 210, 4);
        feel.spawnRing(c.x, c.y, c.r * 0.5, c.r * 1.45, pad.lit, 0.32, 3.5, comfort);
        feel.vibrate(10, comfort);
      }
    }

    if (evt & EVT_ROUND_CLEAR) {
      if (audio.ctx) audio.playChord(now, CHORD_CLEAR, 0.45, 0.2 * gainScale);
      floatText = `第 ${engine.round} 輪完成！`;
      floatColor = "#4ade80";
      floatTimer = 0.85;
    }

    if (evt & EVT_MISTAKE) {
      if (audio.ctx) audio.playHitFeedback("MISS");
      feel.addShake(0.32, comfort);
      feel.vibrate([18, 25, 18], comfort);
      if (!(evt & EVT_GAME_OVER)) {
        floatText = "別急，再看一次示範！";
        floatColor = "#fbbf24";
        floatTimer = 0.95;
      }
    }

    if ((evt & EVT_GAME_OVER) && !resultShown) {
      resultShown = true;
      savedRun = true;
      const summary = engine.getSummary();
      const saved = recordGameResult("echo-pulse", summary);
      if (saved.isNewBest) {
        const cx = boardX + boardSize * 0.5;
        const cy = boardY + boardSize * 0.5;
        feel.spawnBurst(cx, cy, comfort ? 8 : 16, "#fbbf24", 80, 240, 4);
        feel.spawnRing(cx, cy, boardSize * 0.22, boardSize * 0.68, "#fbbf24", 0.42, 3.5, comfort);
      }
      if (audio.ctx) {
        if (saved.isNewBest) {
          audio.playNewBestFanfare();
        } else {
          audio.playChord(now, CHORD_OVER, 0.45, 0.16 * gainScale);
        }
      }
      if (onScoreSaved) onScoreSaved(saved);
      showResults(summary, saved.isNewBest, saved.record?.bestScore || summary.score);
    }

    updateHud();
  }

  function hitTestPad(clientX, clientY) {
    const px = clientX - canvasRect.left;
    const py = clientY - canvasRect.top;
    for (let i = 0; i < PAD_COUNT; i++) {
      const o = i * 4;
      const x = padRects[o];
      const y = padRects[o + 1];
      const w = padRects[o + 2];
      const h = padRects[o + 3];
      if (px >= x && px <= x + w && py >= y && py <= y + h) return i;
    }
    return -1;
  }

  function onPointerDown(e) {
    if (e.target && e.target.closest && e.target.closest("[data-ui-control]")) return;
    if (engine.state === STATE_GAME_OVER) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (activePointerId !== null && e.pointerId !== activePointerId) return;
    activePointerId = e.pointerId;
    if (e.cancelable) e.preventDefault();
    audio.unlock();
    canvasRect = canvas.getBoundingClientRect();
    const idx = hitTestPad(e.clientX, e.clientY);
    if (idx >= 0) {
      handleEvents(engine.pressTile(idx));
    }
  }

  function onPointerRelease(e) {
    if (activePointerId === e.pointerId) {
      activePointerId = null;
    }
  }

  function onKeyDown(e) {
    if (engine.state === STATE_GAME_OVER || e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON" || e.target?.isContentEditable) return;
    if (e.repeat) return;

    let idx = -1;
    if (e.key === "1" || e.code === "KeyQ") idx = 0;
    else if (e.key === "2" || e.code === "KeyW") idx = 1;
    else if (e.key === "3" || e.code === "KeyA") idx = 2;
    else if (e.key === "4" || e.code === "KeyS") idx = 3;
    else if (e.code === "KeyR") {
      startNewRun();
      return;
    }
    if (idx >= 0) {
      audio.unlock();
      handleEvents(engine.pressTile(idx));
    }
  }

  function onBackClick(e) {
    if (e.detail > 0) backBtn.blur();
    audio.playUiClick(520);
    onExit();
  }

  function onRestartClick(e) {
    if (e.detail > 0) restartBtn.blur();
    audio.playUiClick(660);
    startNewRun();
  }

  canvas.addEventListener("pointerdown", onPointerDown, { passive: false });
  canvas.addEventListener("pointerup", onPointerRelease);
  canvas.addEventListener("pointercancel", onPointerRelease);
  window.addEventListener("keydown", onKeyDown);
  backBtn.addEventListener("click", onBackClick);
  restartBtn.addEventListener("click", onRestartClick);

  function drawGlyph(shape, cx, cy, r, useDarkInk) {
    ctx.save();
    ctx.strokeStyle = useDarkInk ? "#0f172a" : "rgba(255, 255, 255, 0.85)";
    ctx.lineWidth = Math.max(3, r * 0.14);
    ctx.lineJoin = "round";
    ctx.beginPath();

    if (shape === "circle") {
      ctx.arc(cx, cy, r * 0.56, 0, Math.PI * 2);
    } else if (shape === "triangle") {
      ctx.moveTo(cx, cy - r * 0.62);
      ctx.lineTo(cx + r * 0.6, cy + r * 0.48);
      ctx.lineTo(cx - r * 0.6, cy + r * 0.48);
      ctx.closePath();
    } else if (shape === "diamond") {
      ctx.moveTo(cx, cy - r * 0.64);
      ctx.lineTo(cx + r * 0.6, cy);
      ctx.lineTo(cx, cy + r * 0.64);
      ctx.lineTo(cx - r * 0.6, cy);
      ctx.closePath();
    } else {
      const hs = r * 0.48;
      ctx.rect(cx - hs, cy - hs, hs * 2, hs * 2);
    }
    ctx.stroke();
    ctx.restore();
  }

  let bgGrad = null;
  let bgGradH = 0;
  let bgGradComfort = -1;

  function render(comfort) {
    const cFlag = comfort ? 1 : 0;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!bgGrad || bgGradH !== viewH || bgGradComfort !== cFlag) {
      bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
      bgGrad.addColorStop(0, comfort ? "#111622" : "#0b1020");
      bgGrad.addColorStop(1, comfort ? "#182030" : "#12152a");
      bgGradH = viewH;
      bgGradComfort = cFlag;
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.save();
    ctx.translate(feel.shakeX, feel.shakeY);

    // Status banner above 2x2 grid (100% readable even when muted)
    const statusY = Math.max(106, boardY - 46);
    ctx.textAlign = "center";
    ctx.font = "700 16px system-ui, sans-serif";
    if (engine.state === STATE_DEMO) {
      ctx.fillStyle = "#94a3b8";
      ctx.fillText("看光點示範，記住順序…", viewW * 0.5, statusY);
    } else if (engine.state === STATE_INPUT) {
      if (engine.inputIdx !== lastPromptInputIdx || engine.seqLen !== lastPromptSeqLen) {
        lastPromptInputIdx = engine.inputIdx;
        lastPromptSeqLen = engine.seqLen;
        cachedInputPrompt = `輪到你點擊！（${engine.inputIdx} / ${engine.seqLen}）`;
      }
      ctx.fillStyle = "#38bdf8";
      ctx.fillText(cachedInputPrompt, viewW * 0.5, statusY);
    } else if (engine.state === STATE_ROUND_CLEAR) {
      ctx.fillStyle = "#4ade80";
      ctx.fillText("太棒了！準備加長一拍…", viewW * 0.5, statusY);
    } else if (engine.state === STATE_MISTAKE) {
      ctx.fillStyle = "#fbbf24";
      ctx.fillText("差一點！重新示範本輪…", viewW * 0.5, statusY);
    }

    // Sequence progress dots with 16-dot sliding window & persistent demo progress during gaps
    const dotCount = Math.min(MAX_VISIBLE_DOTS, engine.seqLen);
    const activeIdx = engine.state === STATE_INPUT ? engine.inputIdx : engine.demoIdx;
    const winStart =
      engine.seqLen > MAX_VISIBLE_DOTS
        ? Math.max(0, Math.min(engine.seqLen - MAX_VISIBLE_DOTS, activeIdx - 8))
        : 0;
    const dotGap = 12;
    const dotStartX = viewW * 0.5 - ((dotCount - 1) * dotGap) * 0.5;
    const dotY = statusY + 20;
    for (let d = 0; d < dotCount; d++) {
      const seqIdx = winStart + d;
      const done =
        engine.state === STATE_INPUT
          ? seqIdx < engine.inputIdx
          : engine.state === STATE_DEMO
            ? seqIdx < engine.demoIdx || (seqIdx === engine.demoIdx && engine.demoPhase === 0)
            : engine.state === STATE_ROUND_CLEAR;
      ctx.fillStyle = done ? "#38bdf8" : "rgba(148, 163, 184, 0.28)";
      ctx.beginPath();
      ctx.arc(dotStartX + d * dotGap, dotY, done ? 4.2 : 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Non-text 2x2 board state perimeter frame (1-second visual cue: WATCH vs YOUR TURN)
    ctx.save();
    const framePad = 9;
    const pumpBoost = comfort ? 0 : (feel.bassPump || 0) * 1.6;
    ctx.beginPath();
    ctx.roundRect(
      boardX - framePad,
      boardY - framePad,
      boardSize + framePad * 2,
      boardSize + framePad * 2,
      24
    );
    if (engine.state === STATE_INPUT) {
      ctx.strokeStyle = comfort ? "rgba(56, 189, 248, 0.55)" : "rgba(56, 189, 248, 0.85)";
      ctx.lineWidth = (comfort ? 2.5 : 3) + pumpBoost;
    } else if (engine.state === STATE_ROUND_CLEAR) {
      ctx.strokeStyle = comfort ? "rgba(74, 222, 128, 0.55)" : "rgba(74, 222, 128, 0.85)";
      ctx.lineWidth = 3 + pumpBoost;
    } else if (engine.state === STATE_MISTAKE) {
      ctx.strokeStyle = comfort ? "rgba(251, 191, 36, 0.55)" : "rgba(251, 191, 36, 0.85)";
      ctx.lineWidth = 3;
    } else {
      ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
      ctx.lineWidth = 2 + pumpBoost * 0.5;
    }
    ctx.stroke();
    ctx.restore();

    // 2x2 quadruple-coded pads with smooth continuous glow (zero binary flash)
    const isDemo = engine.state === STATE_DEMO;
    for (let i = 0; i < PAD_COUNT; i++) {
      const pad = ECHO_PADS[i];
      const o = i * 4;
      const x = padRects[o];
      const y = padRects[o + 1];
      const w = padRects[o + 2];
      const h = padRects[o + 3];
      const glow = engine.tileGlow[i];
      const sc = engine.tileScale[i];
      const smoothGlow = glow * glow * (3 - 2 * glow);
      const litAlpha = smoothGlow * (comfort ? 0.72 : 1.0);
      const useDarkInk = litAlpha >= 0.45;
      const isHinted = engine.state === STATE_MISTAKE && engine.expectedPad === i;

      const cx = x + w * 0.5;
      const cy = y + h * 0.5;
      const dw = w * sc;
      const dh = h * sc;
      const rx = cx - dw * 0.5;
      const ry = cy - dh * 0.5;
      const cornerR = Math.min(dw, dh) * 0.18;

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(rx, ry, dw, dh, cornerR);
      ctx.fillStyle = pad.base;
      ctx.fill();

      if (litAlpha > 0.01) {
        ctx.globalAlpha = litAlpha;
        ctx.fillStyle = pad.lit;
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      ctx.lineWidth = litAlpha > 0.15 || isHinted ? 4 : 2;
      ctx.strokeStyle = isHinted ? "#ffffff" : pad.rim;
      if (isDemo && litAlpha <= 0.05 && !isHinted) {
        ctx.globalAlpha = 0.55;
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else {
        ctx.stroke();
      }

      // Distinct geometric symbol + corner numeral (WCAG AA/AAA contrast in both base & lit states)
      drawGlyph(pad.shape, cx, cy, Math.min(dw, dh) * 0.36, useDarkInk);

      ctx.fillStyle = useDarkInk ? "#0f172a" : "rgba(255, 255, 255, 0.78)";
      ctx.font = "800 14px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(pad.label, rx + 12, ry + 22);
      ctx.restore();
    }

    // FeelKit particles & shockwave rings
    feel.render(ctx);

    if (floatTimer > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, floatTimer * 1.8);
      ctx.fillStyle = floatColor;
      ctx.font = "800 18px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(floatText, viewW * 0.5, boardY + boardSize + 36);
      ctx.restore();
    }

    ctx.restore();
  }

  function frame(nowMs) {
    if (destroyed) return;
    const dt = lastFrameMs ? Math.min(0.05, (nowMs - lastFrameMs) / 1000) : 1 / 60;
    lastFrameMs = nowMs;

    if (floatTimer > 0) floatTimer = Math.max(0, floatTimer - dt);
    const comfort = Boolean(getSettings().comfortMode);
    const evt = engine.step(dt, comfort);
    handleEvents(evt);
    feel.step(dt, comfort);
    render(comfort);

    rafId = requestAnimationFrame(frame);
  }

  resize();
  updateHud();
  window.addEventListener("resize", resize);
  rafId = requestAnimationFrame(frame);

  return function destroy() {
    if (destroyed) return;
    persistProgress();
    destroyed = true;
    activePointerId = null;
    cancelAnimationFrame(rafId);
    window.removeEventListener("resize", resize);
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointerup", onPointerRelease);
    canvas.removeEventListener("pointercancel", onPointerRelease);
    window.removeEventListener("keydown", onKeyDown);
    backBtn.removeEventListener("click", onBackClick);
    restartBtn.removeEventListener("click", onRestartClick);
    feel.reset();
    container.innerHTML = "";
  };
}
