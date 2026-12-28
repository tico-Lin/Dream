/**
 * Dream 2.0 — STAR RICOCHET Cartridge (All-Ages One-Finger Ricochet Brick Breaker)
 * Zero external dependencies, direct-point laser aiming with 1-bounce reflection preview,
 * drag-below-line cancel zone, pentatonic throttled chain audio via AudioEngine,
 * high-contrast dual-coded prism bricks, auto speedup + 1-tap ball recall, and full comfortMode support.
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  COLS,
  ROWS,
  CELL_W,
  CELL_H,
  GRID_TOP,
  LAUNCH_Y,
  BALL_R,
  KIND_EMPTY,
  KIND_BRICK,
  KIND_PLUS_BALL,
  KIND_GOLD,
  STATE_AIM,
  STATE_SHOOTING,
  STATE_GAME_OVER,
  EVT_BRICK_HIT,
  EVT_BRICK_BREAK,
  EVT_PLUS_BALL,
  EVT_WAVE_CLEAR,
  EVT_ALL_CLEAR,
  EVT_GAME_OVER,
  makeMulberry32,
  StarRicochetEngine,
} from "./engine.js";

const PENTATONIC_MIDI = [72, 74, 76, 79, 81, 84, 86, 88]; // C5..E6
const CHORD_ALL_CLEAR = [60, 64, 67, 71, 74];
const CHORD_GAME_OVER = [48, 51, 55];
const AUDIO_MIN_GAP_SEC = 0.042;

function getBrickPalette(hp, kind, comfortMode) {
  if (kind === KIND_GOLD) {
    return comfortMode
      ? { fill: "#b48a38", border: "#f3d47c", text: "#0b0f19" }
      : { fill: "#f59e0b", border: "#fef08a", text: "#090b12" };
  }
  if (hp <= 2) {
    return comfortMode
      ? { fill: "#2e7d7b", border: "#7ad6cf", text: "#f8fafc" }
      : { fill: "#06b6d4", border: "#67e8f9", text: "#081018" };
  }
  if (hp <= 5) {
    return comfortMode
      ? { fill: "#4663a8", border: "#9ab5f0", text: "#f8fafc" }
      : { fill: "#3b82f6", border: "#93c5fd", text: "#f8fafc" };
  }
  if (hp <= 10) {
    return comfortMode
      ? { fill: "#6f4ea3", border: "#c3a6f0", text: "#f8fafc" }
      : { fill: "#8b5cf6", border: "#ddd6fe", text: "#f8fafc" };
  }
  return comfortMode
    ? { fill: "#a44a6b", border: "#eba5bd", text: "#f8fafc" }
    : { fill: "#ec4899", border: "#fbcfe8", text: "#f8fafc" };
}

export function mountStarRicochet(container, { audio, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.className = "game-stage star-ricochet-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
  container.appendChild(canvas);
  const ctx = canvas.getContext("2d");

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <button class="pill-btn" data-ui-control="1" id="srBackBtn" aria-label="返回大廳">← 大廳</button>
    <div class="bd-score-box">
      <div class="bd-score-val" id="srScore">0</div>
      <div class="bd-stems">
        <span class="on" id="srWave">第 1 波</span>
        <span class="on" id="srBalls">● ×3</span>
      </div>
    </div>
    <button class="pill-btn" data-ui-control="1" id="srRestartBtn" aria-label="重新開始">↻</button>
  `;
  container.appendChild(hud);

  // Floating 1-tap recall button (visible only while balls are flying)
  const recallBtn = document.createElement("button");
  recallBtn.type = "button";
  recallBtn.className = "pill-btn hidden";
  recallBtn.dataset.uiControl = "1";
  recallBtn.textContent = "⚡ 收球";
  recallBtn.setAttribute("aria-label", "立即收球並進入下一波");
  recallBtn.style.cssText =
    "position:fixed;left:50%;bottom:calc(16px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:16;min-width:112px;border-color:rgba(255,209,102,0.55);color:#ffd166;background:rgba(15,23,42,0.86);backdrop-filter:blur(6px);";
  container.appendChild(recallBtn);

  const overlay = document.createElement("div");
  overlay.className = "bd-overlay hidden";
  container.appendChild(overlay);

  const engine = new StarRicochetEngine(makeMulberry32((Date.now() ^ 0x6b2f19) >>> 0));
  const feel = new FeelKit(128, 18);
  const previewPts = new Float32Array(6);

  const scoreEl = hud.querySelector("#srScore");
  const waveEl = hud.querySelector("#srWave");
  const ballsEl = hud.querySelector("#srBalls");
  const backBtn = hud.querySelector("#srBackBtn");
  const restartBtn = hud.querySelector("#srRestartBtn");

  let rafId = 0;
  let lastFrameMs = 0;
  let destroyed = false;
  let resultShown = false;
  let lastAudioTimeSec = -1;

  // Responsive playfield transform
  let viewW = 360;
  let viewH = 640;
  let dpr = 1;
  let scale = 1;
  let offX = 0;
  let offY = 72;

  // Pointer aiming state
  let isDragging = false;
  let aimCancelled = false;
  let activePointerId = -1;

  // Floating banner message (e.g., ALL CLEAR!)
  let bannerText = "";
  let bannerTimer = 0;

  function resize() {
    const rect = container.getBoundingClientRect();
    viewW = Math.max(320, rect.width || window.innerWidth || 360);
    viewH = Math.max(480, rect.height || window.innerHeight || 640);
    dpr = Math.min(2, window.devicePixelRatio || 1);

    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = `${viewW}px`;
    canvas.style.height = `${viewH}px`;

    const topPad = 78;
    const botPad = 68;
    const sidePad = 14;
    const availW = Math.max(240, viewW - sidePad * 2);
    const availH = Math.max(320, viewH - topPad - botPad);

    scale = Math.min(availW / WORLD_W, availH / WORLD_H);
    offX = (viewW - WORLD_W * scale) * 0.5;
    offY = topPad + (availH - WORLD_H * scale) * 0.5;
  }

  function clientToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const lx = clientX - rect.left;
    const ly = clientY - rect.top;
    return {
      wx: (lx - offX) / scale,
      wy: (ly - offY) / scale,
    };
  }

  function syncHud() {
    scoreEl.textContent = engine.score.toLocaleString();
    const mult = engine.getSpeedMultiplier();
    waveEl.textContent = mult > 1 ? `第 ${engine.wave} 波 · ${mult}×` : `第 ${engine.wave} 波`;
    ballsEl.textContent = `● ×${engine.totalBalls}`;
    if (engine.state === STATE_SHOOTING) {
      recallBtn.classList.remove("hidden");
    } else {
      recallBtn.classList.add("hidden");
    }
  }

  function restartGame() {
    audio.unlock();
    audio.playUiClick(700);
    engine.reset(makeMulberry32((Date.now() ^ (Math.random() * 0xffffffff)) >>> 0));
    feel.reset();
    isDragging = false;
    aimCancelled = false;
    activePointerId = -1;
    resultShown = false;
    bannerText = "";
    bannerTimer = 0;
    overlay.classList.add("hidden");
    syncHud();
  }

  function showGameOverOverlay() {
    if (resultShown) return;
    resultShown = true;
    recallBtn.classList.add("hidden");

    const summary = engine.getSummary();
    const { isNewBest } = recordGameResult("star-ricochet", {
      score: summary.score,
      combo: summary.combo,
      rank: summary.rank,
      accuracy: summary.accuracy,
    });
    if (typeof onScoreSaved === "function") onScoreSaved();

    const saved = loadState().records["star-ricochet"];
    const bestScore = saved ? saved.bestScore : summary.score;

    overlay.innerHTML = `
      <div class="bd-card bd-results" data-ui-control="1">
        <div class="bd-badge">STAR RICOCHET</div>
        <div class="bd-rank-badge rank-${summary.rank}">${summary.rank}</div>
        ${isNewBest ? '<div class="bd-new-best">★ 刷新個人最高紀錄！</div>' : ""}
        <div class="bd-big-score">${summary.score.toLocaleString()}</div>
        <div class="bd-stats-grid">
          <div><span>推進波次</span><strong>第 ${summary.wave} 波</strong></div>
          <div><span>最高連彈</span><strong>${summary.combo} 連擊</strong></div>
          <div><span>擊碎稜鏡</span><strong>${summary.bricksBroken} 塊</strong></div>
          <div><span>個人最佳</span><strong>${bestScore.toLocaleString()}</strong></div>
        </div>
        <div class="bd-actions">
          <button class="primary-cta" data-ui-control="1" id="srPlayAgainBtn" type="button">再來一局</button>
          <button class="secondary-cta" data-ui-control="1" id="srExitBtn" type="button">返回大廳</button>
        </div>
      </div>
    `;
    overlay.classList.remove("hidden");
    const playAgainBtn = overlay.querySelector("#srPlayAgainBtn");
    const exitBtn = overlay.querySelector("#srExitBtn");
    playAgainBtn.addEventListener("click", (e) => {
      if (e.detail > 0) playAgainBtn.blur();
      restartGame();
    });
    exitBtn.addEventListener("click", (e) => {
      if (e.detail > 0) exitBtn.blur();
      audio.playUiClick(520);
      onExit();
    });
  }

  function handleEngineEvents() {
    const comfort = Boolean(getSettings().comfortMode);
    const throttleNow = performance.now() / 1000;
    const audioNow = audio.currentTime;
    const gainScale = comfort ? 0.78 : 1.0;

    for (let i = 0; i < engine.evtCount; i++) {
      const type = engine.evtType[i];
      const ex = engine.evtX[i];
      const ey = engine.evtY[i];
      const val = engine.evtVal[i];

      if (type === EVT_BRICK_HIT) {
        if (audio.ctx && throttleNow - lastAudioTimeSec >= AUDIO_MIN_GAP_SEC) {
          lastAudioTimeSec = throttleNow;
          const idx = Math.min(PENTATONIC_MIDI.length - 1, Math.floor(Math.max(0, val - 1) / 2));
          audio.playLead(audioNow, PENTATONIC_MIDI[idx], comfort ? 0.1 : 0.08, 0.2 * gainScale);
        }
        feel.spawnBurst(ex, ey, comfort ? 2 : 4, "#7dd3fc", 50, 140, 2.5);
      } else if (type === EVT_BRICK_BREAK) {
        if (audio.ctx && throttleNow - lastAudioTimeSec >= AUDIO_MIN_GAP_SEC) {
          lastAudioTimeSec = throttleNow;
          const idx = Math.min(PENTATONIC_MIDI.length - 1, (engine.bricksBroken + 2) % PENTATONIC_MIDI.length);
          const midi = PENTATONIC_MIDI[idx];
          audio.playHat(audioNow, false, 0.16 * gainScale);
          audio.playLead(audioNow, midi, comfort ? 0.15 : 0.12, 0.24 * gainScale);
          if (val === KIND_GOLD) {
            audio.playLead(audioNow + 0.05, Math.min(96, midi + 7), 0.16, 0.2 * gainScale);
          }
        }
        const color = val === KIND_GOLD ? "#fde047" : "#38bdf8";
        feel.spawnBurst(ex, ey, comfort ? 5 : 11, color, 80, 240, 3.6);
        feel.spawnRing(ex, ey, 8, 44, color, 0.28, 3);
        feel.addShake(val === KIND_GOLD ? 0.32 : 0.16, comfort);
        feel.vibrate(10, comfort);
      } else if (type === EVT_PLUS_BALL) {
        if (audio.ctx) audio.playLead(audioNow, 84, 0.14, 0.26 * gainScale);
        feel.spawnRing(ex, ey, 6, 38, "#34d399", 0.3, 3);
        feel.spawnBurst(ex, ey, comfort ? 4 : 8, "#34d399", 60, 180, 3);
      } else if (type === EVT_ALL_CLEAR) {
        if (audio.ctx) {
          audio.playLead(audioNow, 72, 0.16, 0.2 * gainScale);
          audio.playLead(audioNow + 0.06, 76, 0.18, 0.22 * gainScale);
          audio.playLead(audioNow + 0.12, 79, 0.22, 0.24 * gainScale);
          audio.playChord(audioNow + 0.16, CHORD_ALL_CLEAR, 0.55, 0.24 * gainScale);
        }
        feel.spawnRing(ex, ey, 16, 170, "#ffd166", 0.45, 4);
        feel.addShake(0.35, comfort);
        bannerText = `ALL CLEAR! +${val}`;
        bannerTimer = 1.6;
      } else if (type === EVT_WAVE_CLEAR) {
        if (audio.ctx) audio.playBass(audioNow, 48 + ((val % 4) * 2), 0.16, 0.22 * gainScale);
      } else if (type === EVT_GAME_OVER) {
        if (audio.ctx) audio.playChord(audioNow, CHORD_GAME_OVER, 0.5, 0.24 * gainScale);
        showGameOverOverlay();
      }
    }
    engine.clearEvents();
  }

  let bgGrad = null;
  let bgGradKey = "";

  function render() {
    const comfort = Boolean(getSettings().comfortMode);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Cached background gradient (zero per-frame allocation)
    const nextBgKey = `${viewH}|${comfort ? 1 : 0}`;
    if (!bgGrad || bgGradKey !== nextBgKey) {
      bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
      bgGrad.addColorStop(0, comfort ? "#121726" : "#0a0e1c");
      bgGrad.addColorStop(1, comfort ? "#182032" : "#070912");
      bgGradKey = nextBgKey;
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.save();
    ctx.translate(offX + feel.shakeX, offY + feel.shakeY);
    ctx.scale(scale, scale);

    // Playfield frame
    ctx.fillStyle = comfort ? "rgba(255,255,255,0.035)" : "rgba(15,23,42,0.72)";
    ctx.strokeStyle = "rgba(148,163,184,0.22)";
    ctx.lineWidth = 2;
    ctx.fillRect(0, GRID_TOP, WORLD_W, WORLD_H - GRID_TOP);
    ctx.strokeRect(0, GRID_TOP, WORLD_W, WORLD_H - GRID_TOP);

    // Danger line above bottom row
    const dangerY = GRID_TOP + (ROWS - 1) * CELL_H;
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = "rgba(244,63,94,0.38)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(4, dangerY);
    ctx.lineTo(WORLD_W - 4, dangerY);
    ctx.stroke();
    ctx.restore();

    // Draw bricks & +1 orbs
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let r = 0; r < ROWS; r++) {
      const rowOff = r * COLS;
      const ry = GRID_TOP + r * CELL_H + 3;
      const rh = CELL_H - 6;
      for (let c = 0; c < COLS; c++) {
        const idx = rowOff + c;
        const kind = engine.brickKind[idx];
        if (kind === KIND_EMPTY) continue;

        const rx = c * CELL_W + 3;
        const rw = CELL_W - 6;
        const cx = rx + rw * 0.5;
        const cy = ry + rh * 0.5;

        if (kind === KIND_PLUS_BALL) {
          const pulse = 1 + Math.sin(performance.now() * 0.006) * 0.08;
          ctx.beginPath();
          ctx.arc(cx, cy, 13 * pulse, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(52,211,153,0.18)";
          ctx.fill();
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = "#34d399";
          ctx.stroke();
          ctx.fillStyle = "#ecfdf5";
          ctx.font = "900 13px system-ui, sans-serif";
          ctx.fillText("+1", cx, cy + 0.5);
          continue;
        }

        const hp = engine.brickHp[idx];
        const pal = getBrickPalette(hp, kind, comfort);
        const flash = comfort ? 0 : engine.brickFlash[idx];

        ctx.fillStyle = flash > 0.35 ? "#ffffff" : pal.fill;
        ctx.beginPath();
        ctx.roundRect(rx, ry, rw, rh, 10);
        ctx.fill();

        ctx.lineWidth = 2;
        ctx.strokeStyle = pal.border;
        ctx.stroke();

        // Dual-coded symbol for golden double-score brick
        if (kind === KIND_GOLD) {
          ctx.fillStyle = pal.text;
          ctx.font = "800 10px system-ui, sans-serif";
          ctx.fillText("★×2", cx, ry + 11);
        }

        // Crisp high-contrast HP number
        ctx.fillStyle = flash > 0.35 ? "#090b12" : pal.text;
        ctx.font = "900 19px system-ui, sans-serif";
        ctx.fillText(String(hp), cx, kind === KIND_GOLD ? cy + 5 : cy + 1);
      }
    }

    // Aiming laser preview (only in STATE_AIM)
    if (engine.state === STATE_AIM) {
      if (isDragging && aimCancelled) {
        ctx.fillStyle = "rgba(248,113,113,0.9)";
        ctx.font = "700 13px system-ui, sans-serif";
        ctx.fillText("放開取消發射", engine.launchX, LAUNCH_Y - 24);
      } else {
        engine.getAimPreview(previewPts);
        ctx.save();
        ctx.setLineDash([7, 7]);
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = isDragging ? "rgba(56,189,248,0.92)" : "rgba(148,163,184,0.38)";
        ctx.beginPath();
        ctx.moveTo(previewPts[0], previewPts[1]);
        ctx.lineTo(previewPts[2], previewPts[3]);
        ctx.lineTo(previewPts[4], previewPts[5]);
        ctx.stroke();
        ctx.restore();

        // Target dot at first bounce
        ctx.beginPath();
        ctx.arc(previewPts[2], previewPts[3], 5, 0, Math.PI * 2);
        ctx.fillStyle = isDragging ? "#38bdf8" : "rgba(148,163,184,0.45)";
        ctx.fill();

        // Subtle first-shot zero-text visual cue
        if (engine.shotsFired === 0 && !isDragging) {
          ctx.fillStyle = "rgba(226,232,240,0.78)";
          ctx.font = "700 13px system-ui, sans-serif";
          ctx.fillText("拖曳瞄準 · 放開發射", WORLD_W * 0.5, LAUNCH_Y - 38);
        }
      }
    }

    // Launch anchor orb
    ctx.beginPath();
    ctx.arc(engine.launchX, LAUNCH_Y, BALL_R + 2, 0, Math.PI * 2);
    ctx.fillStyle = "#38bdf8";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#f8fafc";
    ctx.stroke();

    // Active flying balls
    ctx.fillStyle = "#f8fafc";
    for (let i = 0; i < engine.ballActive.length; i++) {
      if (!engine.ballActive[i]) continue;
      ctx.beginPath();
      ctx.arc(engine.ballX[i], engine.ballY[i], BALL_R, 0, Math.PI * 2);
      ctx.fill();
    }

    // Particles & shockwave rings
    feel.render(ctx);

    // All-Clear celebratory banner
    if (bannerTimer > 0 && bannerText) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, bannerTimer * 1.4);
      ctx.fillStyle = "#ffd166";
      ctx.font = "900 24px system-ui, sans-serif";
      ctx.fillText(bannerText, WORLD_W * 0.5, WORLD_H * 0.48);
      ctx.restore();
    }

    ctx.restore();
  }

  function loop(nowMs) {
    if (destroyed) return;
    if (!lastFrameMs) lastFrameMs = nowMs;
    const dt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    const comfort = Boolean(getSettings().comfortMode);
    if (bannerTimer > 0) bannerTimer = Math.max(0, bannerTimer - dt);

    engine.step(dt);
    handleEngineEvents();
    feel.step(dt, comfort);
    syncHud();
    render();

    rafId = requestAnimationFrame(loop);
  }

  // Pointer controls (direct-point aiming + drag below launch line to cancel)
  function onPointerDown(e) {
    if (e.target && e.target.closest && e.target.closest("[data-ui-control]")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (engine.state !== STATE_AIM || resultShown) return;
    audio.unlock();
    if (e.cancelable) e.preventDefault();

    isDragging = true;
    activePointerId = e.pointerId;
    const { wx, wy } = clientToWorld(e.clientX, e.clientY);
    aimCancelled = !engine.setAimToward(wx, wy);
  }

  function onPointerMove(e) {
    if (!isDragging || e.pointerId !== activePointerId) return;
    if (e.cancelable) e.preventDefault();
    const { wx, wy } = clientToWorld(e.clientX, e.clientY);
    aimCancelled = !engine.setAimToward(wx, wy);
  }

  function onPointerUp(e) {
    if (!isDragging || e.pointerId !== activePointerId) return;
    isDragging = false;
    activePointerId = -1;
    if (!aimCancelled && engine.state === STATE_AIM) {
      if (audio.ctx) audio.playKick(audio.currentTime, 0.35);
      engine.launch();
    }
    aimCancelled = false;
  }

  function onPointerCancel(e) {
    if (!isDragging || e.pointerId !== activePointerId) return;
    isDragging = false;
    activePointerId = -1;
    aimCancelled = false;
  }

  // Desktop keyboard controls
  function onKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "BUTTON") return;
    if (e.target && typeof e.target.closest === "function" && e.target.closest("[data-ui-control]")) return;
    if (resultShown) return;

    if (engine.state === STATE_AIM) {
      if (e.code === "ArrowLeft" || e.code === "KeyA") {
        e.preventDefault();
        engine.setAimAngle(engine.aimAngle - 0.06);
      } else if (e.code === "ArrowRight" || e.code === "KeyD") {
        e.preventDefault();
        engine.setAimAngle(engine.aimAngle + 0.06);
      } else if (e.code === "Space" || e.code === "Enter" || e.code === "ArrowUp") {
        e.preventDefault();
        audio.unlock();
        if (audio.ctx) audio.playKick(audio.currentTime, 0.35);
        engine.launch();
      }
    } else if (engine.state === STATE_SHOOTING) {
      if (e.code === "ArrowDown" || e.code === "KeyS") {
        e.preventDefault();
        audio.playUiClick(580);
        engine.recallBalls();
      }
    }
  }

  backBtn.addEventListener("click", (e) => {
    if (e.detail > 0) backBtn.blur();
    audio.playUiClick(520);
    onExit();
  });

  restartBtn.addEventListener("click", (e) => {
    if (e.detail > 0) restartBtn.blur();
    restartGame();
  });

  recallBtn.addEventListener("click", (e) => {
    if (e.detail > 0) recallBtn.blur();
    audio.playUiClick(580);
    engine.recallBalls();
  });

  canvas.addEventListener("pointerdown", onPointerDown, { passive: false });
  window.addEventListener("pointermove", onPointerMove, { passive: false });
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerCancel);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("resize", resize);

  resize();
  syncHud();
  rafId = requestAnimationFrame(loop);

  return () => {
    destroyed = true;
    cancelAnimationFrame(rafId);
    canvas.removeEventListener("pointerdown", onPointerDown);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerCancel);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("resize", resize);
    container.innerHTML = "";
  };
}
