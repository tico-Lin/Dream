/**
 * Dream 2.0 — ECHO PULSE Cartridge (All-Ages Musical Memory Matrix)
 * Zero external dependencies, 2x2 giant thumb-friendly pads,
 * quadruple-coded (color + geometric glyph + numeral + pentatonic pitch),
 * dynamic groove backing via AudioEngine, 3-heart forgiveness, and clean teardown.
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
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

export function mountEchoPulse(container, { audio, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.className = "game-stage echo-pulse-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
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
  container.appendChild(overlay);

  const engine = new EchoPulseEngine(makeMulberry32((Date.now() ^ 0x51a7f3) >>> 0));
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

  // Cached layout (updated only on resize)
  let viewW = 360;
  let viewH = 640;
  let dpr = 1;
  let canvasRect = { left: 0, top: 0, width: 360, height: 640 };
  const padRects = new Float32Array(PAD_COUNT * 4); // [x, y, w, h] * 4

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

    // Giant 2x2 pad grid in comfortable portrait thumb zone
    const padMargin = Math.max(18, Math.min(viewW, viewH) * 0.06);
    const gap = Math.max(12, Math.min(viewW, viewH) * 0.036);
    const maxBoard = Math.min(viewW - padMargin * 2, viewH * 0.56, 420);
    const cell = Math.max(64, (maxBoard - gap) * 0.5);
    const boardW = cell * 2 + gap;
    const startX = (viewW - boardW) * 0.5;
    const startY = Math.max(148, viewH * 0.56 - boardW * 0.45);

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
    scoreEl.textContent = Math.floor(engine.score).toLocaleString();
    roundEl.textContent = `第 ${engine.round} 輪`;
    livesEl.textContent = "♥".repeat(engine.lives) + "♡".repeat(MAX_LIVES - engine.lives);
  }

  function startNewRun() {
    audio.unlock();
    engine.reset(makeMulberry32((Date.now() ^ 0x9e3779b9) >>> 0));
    feel.reset();
    resultShown = false;
    floatTimer = 0;
    overlay.classList.add("hidden");
    updateHud();
  }

  function showResults(summary, isNewBest) {
    overlay.classList.remove("hidden");
    overlay.innerHTML = `
      <div class="bd-card bd-results" data-ui-control="1">
        <div class="bd-rank-badge rank-${summary.rank}">${summary.rank}</div>
        ${isNewBest ? '<div class="bd-new-best">NEW BEST! 刷新紀錄</div>' : ""}
        <h2 class="bd-title">光音記憶陣</h2>
        <div class="bd-big-score">${summary.score.toLocaleString()}</div>
        <div class="bd-stats-grid">
          <div><span>通過輪數</span><strong>${summary.roundsCleared} 輪</strong></div>
          <div><span>最高連擊</span><strong>${summary.combo}</strong></div>
          <div><span>準確率</span><strong>${summary.accuracy}%</strong></div>
          <div><span>最高紀錄</span><strong>${(loadState().records["echo-pulse"]?.bestScore || summary.score).toLocaleString()}</strong></div>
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
  }

  function padCenter(idx) {
    const o = idx * 4;
    return {
      x: padRects[o] + padRects[o + 2] * 0.5,
      y: padRects[o + 1] + padRects[o + 3] * 0.5,
      r: padRects[o + 2] * 0.42,
    };
  }

  function handleEvents(evt) {
    if (!evt) return;
    const comfort = getSettings().comfortMode;
    const now = audio.currentTime;

    if (evt & EVT_BEAT_PULSE) {
      const level = engine.getGrooveLevel();
      if (audio.ctx && level >= 1) {
        const s = engine.beatStep;
        if ((s & 3) === 0) {
          audio.playKick(now, 0.28);
          feel.triggerBassPump(0.22, comfort);
        }
        if ((s & 1) === 1) audio.playHat(now, false, 0.09);
        if (level >= 2 && (s & 1) === 0) {
          audio.playBass(now, BASS_LINE[(s >> 1) & 7], 0.18, 0.14);
        }
      }
    }

    if (evt & EVT_DEMO_PAD) {
      const idx = engine.lastPad;
      if (idx >= 0) {
        const pad = ECHO_PADS[idx];
        const c = padCenter(idx);
        if (audio.ctx) audio.playLead(now, pad.midi, 0.24, 0.24);
        feel.spawnRing(c.x, c.y, c.r * 0.6, c.r * 1.35, pad.lit, 0.34, 3);
      }
    }

    if (evt & EVT_INPUT_OK) {
      const idx = engine.lastPad;
      if (idx >= 0) {
        const pad = ECHO_PADS[idx];
        const c = padCenter(idx);
        if (audio.ctx) audio.playLead(now, pad.midi, 0.22, 0.26);
        feel.spawnBurst(c.x, c.y, 10, pad.lit, 65, 210, 4);
        feel.spawnRing(c.x, c.y, c.r * 0.5, c.r * 1.45, pad.lit, 0.32, 3.5);
        feel.vibrate(10, comfort);
      }
    }

    if (evt & EVT_ROUND_CLEAR) {
      if (audio.ctx) audio.playChord(now, [60, 64, 67, 71], 0.45, 0.2);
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
      const summary = engine.getSummary();
      const saved = recordGameResult("echo-pulse", summary);
      if (onScoreSaved) onScoreSaved();
      showResults(summary, saved.isNewBest);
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
    if (e.cancelable) e.preventDefault();
    audio.unlock();
    const idx = hitTestPad(e.clientX, e.clientY);
    if (idx >= 0) {
      handleEvents(engine.pressTile(idx));
    }
  }

  function onKeyDown(e) {
    if (engine.state === STATE_GAME_OVER || e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "BUTTON") return;
    if (e.repeat) return;

    audio.unlock();
    let idx = -1;
    if (e.key === "1" || e.code === "KeyQ") idx = 0;
    else if (e.key === "2" || e.code === "KeyW") idx = 1;
    else if (e.key === "3" || e.code === "KeyA") idx = 2;
    else if (e.key === "4" || e.code === "KeyS") idx = 3;
    else if (e.code === "KeyR") {
      startNewRun();
      return;
    }
    if (idx >= 0) handleEvents(engine.pressTile(idx));
  }

  canvas.addEventListener("pointerdown", onPointerDown, { passive: false });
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

  function drawGlyph(shape, cx, cy, r, isLit) {
    ctx.save();
    ctx.strokeStyle = isLit ? "#0f172a" : "rgba(255, 255, 255, 0.8)";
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
  let bgGradKey = "";

  function render() {
    const comfort = getSettings().comfortMode;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const nextBgKey = `${viewH}|${comfort ? 1 : 0}`;
    if (!bgGrad || bgGradKey !== nextBgKey) {
      bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
      bgGrad.addColorStop(0, comfort ? "#111622" : "#0b1020");
      bgGrad.addColorStop(1, comfort ? "#182030" : "#12152a");
      bgGradKey = nextBgKey;
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.save();
    ctx.translate(feel.shakeX, feel.shakeY);

    // Status banner above 2x2 grid (100% readable even when muted)
    const statusY = Math.max(106, padRects[1] - 46);
    ctx.textAlign = "center";
    ctx.font = "700 16px system-ui, sans-serif";
    if (engine.state === STATE_DEMO) {
      ctx.fillStyle = "#94a3b8";
      ctx.fillText("看光點示範，記住順序…", viewW * 0.5, statusY);
    } else if (engine.state === STATE_INPUT) {
      ctx.fillStyle = "#38bdf8";
      ctx.fillText(`輪到你點擊！（${engine.inputIdx} / ${engine.seqLen}）`, viewW * 0.5, statusY);
    } else if (engine.state === STATE_ROUND_CLEAR) {
      ctx.fillStyle = "#4ade80";
      ctx.fillText("太棒了！準備加長一拍…", viewW * 0.5, statusY);
    } else if (engine.state === STATE_MISTAKE) {
      ctx.fillStyle = "#fbbf24";
      ctx.fillText("差一點！重新示範本輪…", viewW * 0.5, statusY);
    }

    // Sequence progress dots (visual rhythm clarity for mute/deaf/senior players)
    const dotCount = Math.min(16, engine.seqLen);
    const dotGap = 12;
    const dotStartX = viewW * 0.5 - ((dotCount - 1) * dotGap) * 0.5;
    const dotY = statusY + 20;
    for (let d = 0; d < dotCount; d++) {
      const done =
        engine.state === STATE_INPUT
          ? d < engine.inputIdx
          : engine.state === STATE_DEMO
            ? d <= engine.demoIdx && engine.demoPhase === 0
            : engine.state === STATE_ROUND_CLEAR;
      ctx.fillStyle = done ? "#38bdf8" : "rgba(148, 163, 184, 0.28)";
      ctx.beginPath();
      ctx.arc(dotStartX + d * dotGap, dotY, done ? 4.2 : 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2x2 quadruple-coded pads
    for (let i = 0; i < PAD_COUNT; i++) {
      const pad = ECHO_PADS[i];
      const o = i * 4;
      const x = padRects[o];
      const y = padRects[o + 1];
      const w = padRects[o + 2];
      const h = padRects[o + 3];
      const glow = engine.tileGlow[i];
      const sc = engine.tileScale[i];
      const isLit = glow > 0.14;
      const isHinted = engine.state === STATE_MISTAKE && engine.expectedPad === i;

      const cx = x + w * 0.5;
      const cy = y + h * 0.5;
      const dw = w * sc;
      const dh = h * sc;
      const rx = cx - dw * 0.5;
      const ry = cy - dh * 0.5;

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(rx, ry, dw, dh, Math.min(dw, dh) * 0.18);
      ctx.fillStyle = isLit ? pad.lit : pad.base;
      ctx.fill();

      ctx.lineWidth = isLit || isHinted ? 4 : 2;
      ctx.strokeStyle = isHinted ? "#ffffff" : pad.rim;
      ctx.stroke();

      // Distinct geometric symbol + corner numeral
      drawGlyph(pad.shape, cx, cy, Math.min(dw, dh) * 0.36, isLit);

      ctx.fillStyle = isLit ? "rgba(15, 23, 42, 0.85)" : "rgba(255, 255, 255, 0.65)";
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
      ctx.fillText(floatText, viewW * 0.5, padRects[1] + padRects[3] * 2 + 44);
      ctx.restore();
    }

    ctx.restore();
  }

  function frame(nowMs) {
    if (destroyed) return;
    const dt = lastFrameMs ? Math.min(0.05, (nowMs - lastFrameMs) / 1000) : 1 / 60;
    lastFrameMs = nowMs;

    if (floatTimer > 0) floatTimer = Math.max(0, floatTimer - dt);
    const comfort = getSettings().comfortMode;
    const evt = engine.step(dt, comfort);
    handleEvents(evt);
    feel.step(dt, comfort);
    render();

    rafId = requestAnimationFrame(frame);
  }

  resize();
  updateHud();
  window.addEventListener("resize", resize);
  rafId = requestAnimationFrame(frame);

  return function destroy() {
    destroyed = true;
    cancelAnimationFrame(rafId);
    window.removeEventListener("resize", resize);
    canvas.removeEventListener("pointerdown", onPointerDown);
    window.removeEventListener("keydown", onKeyDown);
    container.innerHTML = "";
  };
}
