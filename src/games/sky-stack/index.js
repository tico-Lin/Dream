/**
 * Dream 2.0 — SKY STACK Cartridge (Pure 2D Front-View One-Tap Tower Stacker)
 * Zero external dependencies, zero finger obstruction (pointerdown anywhere + Space/Enter),
 * high-contrast dual-coded slabs, bounded 1-octave pentatonic audio (never screeches),
 * comeback width expansion on 3+ Perfect streaks, parabolic sliced debris, and full comfortMode support.
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  BLOCK_H,
  PERFECT_EPS,
  MAX_LAYERS,
  MAX_DEBRIS,
  STATE_PLAYING,
  EVT_PLACE,
  EVT_PERFECT,
  EVT_EXPAND,
  EVT_GAME_OVER,
  SkyStackEngine,
} from "./engine.js";

// Bounded 1-octave C5-E6 pentatonic scale (cycles cleanly; never screeches on high floors)
const PENTATONIC_MIDI = [72, 74, 76, 79, 81, 84, 86, 88];
const CHORD_PERFECT_3 = [60, 64, 67];
const CHORD_EXPAND = [60, 64, 67, 71, 74];
const CHORD_MILESTONE = [60, 64, 67, 72];
const CHORD_GAME_OVER = [48, 51, 55];
const DASH_GUIDE = Object.freeze([4, 6]);

// 4-tier altitude sky gradients (0-9 horizon -> 10-19 twilight -> 20-29 stratosphere -> 30+ starfield)
const SKY_TIERS_VIVID = [
  ["#080d1c", "#111936"],
  ["#120d28", "#231942"],
  ["#0c122e", "#1b2850"],
  ["#050712", "#0f1530"],
];
const SKY_TIERS_COMFORT = [
  ["#101624", "#182235"],
  ["#161528", "#212038"],
  ["#12192b", "#1c263e"],
  ["#0d111d", "#151c2e"],
];
// Precomputed ambient star coordinates (0..1 normalized, zero per-frame allocations)
const ALTITUDE_STARS = [
  [0.12, 0.14, 1.5], [0.27, 0.09, 1.2], [0.43, 0.18, 1.8], [0.64, 0.11, 1.3],
  [0.81, 0.16, 1.6], [0.91, 0.24, 1.2], [0.18, 0.31, 1.4], [0.55, 0.28, 1.2],
  [0.74, 0.34, 1.6], [0.34, 0.42, 1.3], [0.87, 0.44, 1.5], [0.09, 0.48, 1.2],
];

// All slab fill/text pairs verified >= 4.5:1 WCAG AA contrast
const SLAB_PALETTE_VIVID = [
  { fill: "#06b6d4", rim: "#a5f3fc", text: "#081018" },
  { fill: "#1d4ed8", rim: "#bfdbfe", text: "#f8fafc" },
  { fill: "#6d28d9", rim: "#ddd6fe", text: "#f8fafc" },
  { fill: "#be185d", rim: "#fbcfe8", text: "#f8fafc" },
  { fill: "#f59e0b", rim: "#fef08a", text: "#090b12" },
  { fill: "#10b981", rim: "#a7f3d0", text: "#081018" },
  { fill: "#14b8a6", rim: "#99f6e4", text: "#081018" },
  { fill: "#4338ca", rim: "#c7d2fe", text: "#f8fafc" },
];

const SLAB_PALETTE_COMFORT = [
  { fill: "#2e7d7b", rim: "#86d5cf", text: "#f8fafc" },
  { fill: "#4363a3", rim: "#9cb7ed", text: "#f8fafc" },
  { fill: "#6a4e9e", rim: "#c1a7eb", text: "#f8fafc" },
  { fill: "#9e4b6c", rim: "#e8a7be", text: "#f8fafc" },
  { fill: "#ad8537", rim: "#eed27e", text: "#0b0f19" },
  { fill: "#358068", rim: "#8dd4bc", text: "#f8fafc" },
  { fill: "#2f7b77", rim: "#84cfc9", text: "#f8fafc" },
  { fill: "#52589c", rim: "#adb3eb", text: "#f8fafc" },
];

export function mountSkyStack(container, { audio, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.className = "game-stage sky-stack-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
  container.appendChild(canvas);
  const ctx = canvas.getContext("2d");

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <button class="pill-btn" data-ui-control="1" id="ssBackBtn" aria-label="返回大廳">← 大廳</button>
    <div class="bd-score-box">
      <div class="bd-score-val" id="ssScore">0</div>
      <div class="bd-stems">
        <span class="on" id="ssFloor">0 層</span>
        <span id="ssStreak">PERFECT ×0</span>
      </div>
    </div>
    <button class="pill-btn" data-ui-control="1" id="ssRestartBtn" aria-label="重新開始">↻</button>
  `;
  container.appendChild(hud);

  const overlay = document.createElement("div");
  overlay.className = "bd-overlay hidden";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  container.appendChild(overlay);

  const engine = new SkyStackEngine();
  const feel = new FeelKit(110, 16);

  const scoreEl = hud.querySelector("#ssScore");
  const floorEl = hud.querySelector("#ssFloor");
  const streakEl = hud.querySelector("#ssStreak");
  const backBtn = hud.querySelector("#ssBackBtn");
  const restartBtn = hud.querySelector("#ssRestartBtn");

  let rafId = 0;
  let lastFrameMs = 0;
  let destroyed = false;
  let resultShown = false;
  let resumeGuardUntilMs = 0;

  let viewW = 360;
  let viewH = 640;
  let dpr = 1;
  let scale = 1;
  let offX = 0;
  let offY = 72;

  let floatText = "";
  let floatColor = "#ffd166";
  let floatX = WORLD_W * 0.5;
  let floatY = 300;
  let floatTimer = 0;

  // HUD dirty-check scalar cache (zero per-frame DOM writes & string allocs)
  let lastHudScore = -1;
  let lastHudFloors = -1;
  let lastHudStreak = -1;
  let lastHudStreakOn = null;

  // Cached altitude sky gradient (rebuilt only on resize / comfort / altitude tier change)
  let bgGrad = null;
  let bgGradKey = "";

  function resize() {
    const rect = container.getBoundingClientRect();
    viewW = Math.max(320, rect.width || window.innerWidth || 360);
    viewH = Math.max(480, rect.height || window.innerHeight || 640);
    dpr = Math.min(2, window.devicePixelRatio || 1);

    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = `${viewW}px`;
    canvas.style.height = `${viewH}px`;

    // Clear #stageQuickControls on narrow portrait screens while capping to 19% of viewH on short viewports
    const topPad = viewW < 500 ? Math.max(88, Math.min(116, Math.round(viewH * 0.19))) : 76;
    const botPad = 24;
    const sidePad = 12;
    const availW = Math.max(240, viewW - sidePad * 2);
    const availH = Math.max(320, viewH - topPad - botPad);

    scale = Math.min(availW / WORLD_W, availH / WORLD_H);
    offX = (viewW - WORLD_W * scale) * 0.5;
    offY = topPad + (availH - WORLD_H * scale) * 0.5;
  }

  function syncHud(force = false) {
    if (force || engine.score !== lastHudScore) {
      lastHudScore = engine.score;
      scoreEl.textContent = engine.score.toLocaleString();
    }
    if (force || engine.floors !== lastHudFloors) {
      lastHudFloors = engine.floors;
      floorEl.textContent = `${engine.floors} 層`;
    }
    if (force || engine.perfectStreak !== lastHudStreak) {
      lastHudStreak = engine.perfectStreak;
      streakEl.textContent = `PERFECT ×${engine.perfectStreak}`;
    }
    const streakOn = engine.perfectStreak >= 1;
    if (force || streakOn !== lastHudStreakOn) {
      lastHudStreakOn = streakOn;
      streakEl.classList.toggle("on", streakOn);
    }
  }

  function renderPauseOverlay() {
    overlay.classList.remove("hidden");
    overlay.innerHTML = `
      <div class="bd-card" data-ui-control="1">
        <div class="bd-badge">SKY STACK · 已暫停</div>
        <h2 class="bd-title">已疊 ${engine.floors} 層</h2>
        <div class="bd-actions">
          <button class="primary-cta" data-ui-control="1" id="ssResumeBtn" type="button">▶ 繼續疊塔</button>
          <button class="secondary-cta" data-ui-control="1" id="ssPauseRestartBtn" type="button">↻ 重來</button>
          <button class="secondary-cta" data-ui-control="1" id="ssPauseExitBtn" type="button">← 大廳</button>
        </div>
      </div>
    `;
    const resumeBtn = overlay.querySelector("#ssResumeBtn");
    const pauseRestartBtn = overlay.querySelector("#ssPauseRestartBtn");
    const pauseExitBtn = overlay.querySelector("#ssPauseExitBtn");
    if (resumeBtn && typeof resumeBtn.focus === "function") resumeBtn.focus({ preventScroll: true });
    resumeBtn.addEventListener("click", (e) => {
      if (e.detail > 0) resumeBtn.blur();
      setPaused(false);
    });
    pauseRestartBtn.addEventListener("click", (e) => {
      if (e.detail > 0) pauseRestartBtn.blur();
      restartGame();
    });
    pauseExitBtn.addEventListener("click", (e) => {
      if (e.detail > 0) pauseExitBtn.blur();
      audio.playUiClick(520);
      onExit();
    });
  }

  function setPaused(nextPaused) {
    if (engine.state !== STATE_PLAYING || resultShown) return false;
    const target = Boolean(nextPaused);
    if (engine.paused === target) return engine.paused;

    if (target) {
      engine.paused = true;
      renderPauseOverlay();
    } else {
      engine.paused = false;
      lastFrameMs = 0;
      resumeGuardUntilMs = performance.now() + 180;
      engine.dropCooldown = Math.max(engine.dropCooldown, 0.18);
      overlay.classList.add("hidden");
      audio.unlock();
      audio.playUiClick(720);
    }
    return engine.paused;
  }

  function restartGame() {
    audio.unlock();
    audio.playUiClick(700);
    engine.reset();
    feel.reset();
    resultShown = false;
    floatTimer = 0;
    resumeGuardUntilMs = 0;
    overlay.classList.add("hidden");
    syncHud(true);
  }

  function showGameOverOverlay() {
    if (resultShown) return;
    resultShown = true;

    const summary = engine.getSummary();
    const result = recordGameResult("sky-stack", {
      score: summary.score,
      combo: summary.combo,
      rank: summary.rank,
      accuracy: summary.accuracy,
    });
    const { isNewBest } = result;
    const comfort = Boolean(getSettings().comfortMode);
    if (!isNewBest && audio.ctx) {
      audio.playChord(audio.currentTime, CHORD_GAME_OVER, 0.5, 0.24 * (comfort ? 0.78 : 1.0));
    }
    if (typeof onScoreSaved === "function") onScoreSaved(result);

    const saved = loadState().records["sky-stack"];
    const bestScore = saved ? saved.bestScore : summary.score;

    overlay.innerHTML = `
      <div class="bd-card bd-results" data-ui-control="1">
        <div class="bd-badge">SKY STACK</div>
        <div class="bd-rank-badge rank-${summary.rank}">${summary.rank}</div>
        ${isNewBest ? '<div class="bd-new-best">★ 刷新個人最高紀錄！</div>' : ""}
        <div class="bd-big-score">${summary.score.toLocaleString()}</div>
        <div class="bd-stats-grid">
          <div><span>堆疊樓層</span><strong>${summary.floors} 層</strong></div>
          <div><span>最高完美連擊</span><strong>${summary.combo} 連擊</strong></div>
          <div><span>完美對齊率</span><strong>${summary.accuracy}%</strong></div>
          <div><span>個人最佳</span><strong>${bestScore.toLocaleString()}</strong></div>
        </div>
        <div class="bd-actions">
          <button class="primary-cta" data-ui-control="1" id="ssPlayAgainBtn" type="button">再疊一塔</button>
          <button class="secondary-cta" data-ui-control="1" id="ssExitBtn" type="button">返回大廳</button>
        </div>
      </div>
    `;
    overlay.classList.remove("hidden");
    const playAgainBtn = overlay.querySelector("#ssPlayAgainBtn");
    const exitBtn = overlay.querySelector("#ssExitBtn");
    if (playAgainBtn && typeof playAgainBtn.focus === "function") playAgainBtn.focus({ preventScroll: true });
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
    const audioNow = audio.currentTime;
    const gainScale = comfort ? 0.78 : 1.0;

    for (let i = 0; i < engine.evtCount; i++) {
      const type = engine.evtType[i];
      const ex = engine.evtX[i];
      const ey = engine.evtY[i];
      const ew = engine.evtW[i];
      const val = engine.evtVal[i];

      if (type === EVT_PLACE) {
        if (audio.ctx) {
          audio.playSnare(audioNow, 0.18 * gainScale);
          audio.playBass(audioNow, 48 + (engine.floors % 4) * 2, 0.14, 0.24 * gainScale);
        }
        feel.spawnBurst(ex, ey, comfort ? 3 : 6, "#94a3b8", 40, 130, 3);
        feel.addShake(0.14, comfort);
        feel.vibrate(8, comfort);
      } else if (type === EVT_PERFECT || type === EVT_EXPAND) {
        if (audio.ctx) {
          const midi = PENTATONIC_MIDI[(Math.max(1, val) - 1) % PENTATONIC_MIDI.length];
          audio.playLead(audioNow, midi, comfort ? 0.18 : 0.16, 0.24 * gainScale);
          if (type === EVT_EXPAND) {
            audio.playChord(audioNow + 0.04, CHORD_EXPAND, 0.42, 0.22 * gainScale);
            audio.playBass(audioNow, 48, 0.22, 0.26 * gainScale);
          } else if (val >= 3 && val % 3 === 0) {
            audio.playChord(audioNow + 0.03, CHORD_PERFECT_3, 0.3, 0.18 * gainScale);
          } else {
            audio.playHat(audioNow, false, 0.14 * gainScale);
          }
        }
        const color = type === EVT_EXPAND ? "#ffd166" : "#38bdf8";
        feel.spawnRing(ex, ey, Math.max(12, ew * 0.22), Math.max(46, ew * 0.72), color, 0.34, 3.5, comfort);
        feel.spawnBurst(ex, ey, comfort ? 5 : 12, color, 65, 220, 3.8);
        feel.addShake(type === EVT_EXPAND ? 0.28 : 0.18, comfort);
        feel.triggerHitStop(type === EVT_EXPAND ? 0.028 : 0.018, comfort);
        feel.vibrate(type === EVT_EXPAND ? 16 : 10, comfort);

        floatText = type === EVT_EXPAND ? `PERFECT ×${val} · 寬度回復！` : `PERFECT ×${val}`;
        floatColor = color;
        floatX = Math.max(88, Math.min(WORLD_W - 88, ex));
        floatY = ey - 18;
        floatTimer = 0.85;
      }
      if ((type === EVT_PLACE || type === EVT_PERFECT || type === EVT_EXPAND) && engine.floors > 0 && engine.floors % 10 === 0) {
        if (audio.ctx) {
          audio.playChord(audioNow + 0.05, CHORD_MILESTONE, 0.45, 0.2 * gainScale);
        }
        feel.spawnRing(WORLD_W * 0.5, ey, 20, 118, "#ffd166", 0.44, 4.0, comfort);
        feel.spawnBurst(WORLD_W * 0.5, ey, comfort ? 6 : 14, "#ffd166", 70, 210, 3.6);
        floatText = `★ ${engine.floors} 層！`;
        floatColor = "#ffd166";
        floatX = WORLD_W * 0.5;
        floatY = ey - 22;
        floatTimer = 1.05;
      }
      if (type === EVT_GAME_OVER) {
        feel.addShake(0.38, comfort);
        feel.vibrate([18, 26, 18], comfort);
        showGameOverOverlay();
      }
    }
    engine.clearEvents();
  }

  function triggerDrop() {
    if (engine.state !== STATE_PLAYING || resultShown || engine.paused || performance.now() < resumeGuardUntilMs) return;
    audio.unlock();
    engine.drop();
  }

  function onPointerDown(e) {
    if (e.target && e.target.closest && e.target.closest("[data-ui-control]")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (engine.state !== STATE_PLAYING || resultShown) return;
    if (e.cancelable) e.preventDefault();
    triggerDrop();
  }

  function onKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (e.repeat) return;

    if (e.code === "Escape" || e.code === "KeyP") {
      if (engine.state === STATE_PLAYING && !resultShown) {
        e.preventDefault();
        setPaused(!engine.paused);
      }
      return;
    }
    if (engine.paused || tag === "BUTTON") return;
    if (e.target && typeof e.target.closest === "function" && e.target.closest("[data-ui-control]")) return;

    if (e.code === "Space" || e.code === "Enter" || e.code === "ArrowDown") {
      e.preventDefault();
      if (!resultShown) triggerDrop();
    } else if (e.code === "KeyR") {
      e.preventDefault();
      restartGame();
    }
  }

  function drawSlab(x, y, w, h, colorIdx, floorNum, isPerfect, comfort) {
    const pal = (comfort ? SLAB_PALETTE_COMFORT : SLAB_PALETTE_VIVID)[colorIdx % 8];
    ctx.fillStyle = pal.fill;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 6);
    ctx.fill();

    // High-contrast top highlight & crisp rim (zero 2.5D depth illusion)
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.fillRect(x + 3, y + 2, Math.max(0, w - 6), 4);

    ctx.lineWidth = isPerfect ? 2.5 : 1.8;
    ctx.strokeStyle = isPerfect ? "#fef08a" : pal.rim;
    ctx.stroke();

    // Dual-coded floor numeral for instant altitude clarity
    if (floorNum > 0 && w >= 34) {
      ctx.fillStyle = pal.text;
      ctx.font = "800 13px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(floorNum), x + w * 0.5, y + h * 0.5 + 1);
    }
  }

  function render() {
    const comfort = Boolean(getSettings().comfortMode);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Cached altitude sky gradient (zero per-frame gradient allocation)
    const altitudeTier = Math.min(3, Math.floor(engine.floors / 10));
    const nextBgKey = `${viewH}|${comfort ? 1 : 0}|${altitudeTier}`;
    if (!bgGrad || bgGradKey !== nextBgKey) {
      const stops = (comfort ? SKY_TIERS_COMFORT : SKY_TIERS_VIVID)[altitudeTier];
      bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
      bgGrad.addColorStop(0, stops[0]);
      bgGrad.addColorStop(1, stops[1]);
      bgGradKey = nextBgKey;
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    // Subtle static starfield appearing from stratosphere (floor 20+) upward
    if (altitudeTier >= 2) {
      const starAlpha = altitudeTier >= 3 ? (comfort ? 0.24 : 0.45) : (comfort ? 0.12 : 0.24);
      ctx.fillStyle = `rgba(226,232,240,${starAlpha})`;
      for (let i = 0; i < ALTITUDE_STARS.length; i++) {
        const st = ALTITUDE_STARS[i];
        ctx.beginPath();
        ctx.arc(st[0] * viewW, st[1] * viewH, st[2], 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.save();
    ctx.translate(offX + feel.shakeX, offY + feel.shakeY);
    ctx.scale(scale, scale);

    // Playfield subtle backdrop frame
    ctx.fillStyle = comfort ? "rgba(255,255,255,0.025)" : "rgba(15,23,42,0.58)";
    ctx.strokeStyle = "rgba(148,163,184,0.2)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(4, 4, WORLD_W - 8, WORLD_H - 8, 16);
    ctx.fill();
    ctx.stroke();

    // Clip to playfield and apply smooth camera rise
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(6, 6, WORLD_W - 12, WORLD_H - 12, 14);
    ctx.clip();
    ctx.translate(0, engine.camY);

    // Alignment guide rails + ±9px Snap-Zone glow (instant zero-text cue for kids & seniors)
    if (engine.state === STATE_PLAYING) {
      const topY = engine.getFloorWorldY(engine.floors);
      const inSnapZone = Math.abs(engine.curX - engine.topX) <= PERFECT_EPS;
      ctx.save();
      if (inSnapZone) {
        ctx.fillStyle = comfort ? "rgba(250,204,21,0.08)" : "rgba(254,240,138,0.14)";
        ctx.fillRect(engine.topX, topY - BLOCK_H * 1.4, engine.topW, BLOCK_H * 1.4);
        ctx.strokeStyle = comfort ? "rgba(250,204,21,0.52)" : "rgba(254,240,138,0.88)";
        ctx.lineWidth = 2.4;
      } else {
        ctx.setLineDash(DASH_GUIDE);
        ctx.strokeStyle = comfort ? "rgba(148,163,184,0.2)" : "rgba(56,189,248,0.24)";
        ctx.lineWidth = 1.5;
      }
      ctx.beginPath();
      ctx.moveTo(engine.topX, topY - BLOCK_H * 2.2);
      ctx.lineTo(engine.topX, topY);
      ctx.moveTo(engine.topX + engine.topW, topY - BLOCK_H * 2.2);
      ctx.lineTo(engine.topX + engine.topW, topY);
      ctx.stroke();
      ctx.restore();
    }

    // Committed tower slabs from fixed ring buffer
    for (let k = 0; k < engine.layerCount; k++) {
      const idx = (engine.head - k + MAX_LAYERS) % MAX_LAYERS;
      const fl = engine.layerFloor[idx];
      if (fl < 0) continue;
      const sy = engine.getFloorWorldY(fl);
      drawSlab(
        engine.layerX[idx],
        sy,
        engine.layerW[idx],
        BLOCK_H - 2,
        engine.layerColor[idx],
        fl,
        engine.layerPerfect[idx] === 1,
        comfort
      );
    }

    // Active sliding slab
    if (engine.state === STATE_PLAYING) {
      const curY = engine.getFloorWorldY(engine.floors + 1);
      drawSlab(engine.curX, curY, engine.curW, BLOCK_H - 2, engine.curColor, engine.floors + 1, false, comfort);
    }

    // Falling sliced offcut debris
    for (let i = 0; i < MAX_DEBRIS; i++) {
      if (!engine.debrisActive[i]) continue;
      const alpha = Math.max(0, Math.min(1, engine.debrisLife[i] * 1.2));
      const pal = (comfort ? SLAB_PALETTE_COMFORT : SLAB_PALETTE_VIVID)[engine.debrisColor[i] % 8];
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(engine.debrisX[i] + engine.debrisW[i] * 0.5, engine.debrisY[i] + (BLOCK_H - 2) * 0.5);
      ctx.rotate(engine.debrisRot[i]);
      ctx.fillStyle = pal.fill;
      ctx.fillRect(-engine.debrisW[i] * 0.5, -(BLOCK_H - 2) * 0.5, engine.debrisW[i], BLOCK_H - 2);
      ctx.restore();
    }

    // Particles & shockwave rings in world space
    feel.render(ctx);

    // Floating feedback text
    if (floatTimer > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, floatTimer * 1.6);
      ctx.fillStyle = floatColor;
      ctx.font = "900 18px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(floatText, floatX, floatY - (1 - floatTimer) * 24);
      ctx.restore();
    }

    ctx.restore(); // end clip + camera

    // 3-second zero-text first-tap hint (vanishes after first drop)
    if (engine.floors === 0 && engine.state === STATE_PLAYING) {
      ctx.fillStyle = "rgba(226,232,240,0.84)";
      ctx.font = "700 14px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("看準對齊 · 輕點螢幕或按空白鍵落塊", WORLD_W * 0.5, WORLD_H - 36);
    }

    ctx.restore();
  }

  function loop(nowMs) {
    if (destroyed) return;
    if (!lastFrameMs) lastFrameMs = nowMs;
    const rawDt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    const comfort = Boolean(getSettings().comfortMode);
    if (floatTimer > 0) floatTimer = Math.max(0, floatTimer - rawDt);

    const simDt = feel.hitStopSec > 0 ? 0 : rawDt;
    if (simDt > 0) engine.step(simDt);
    handleEngineEvents();
    feel.step(rawDt, comfort);
    syncHud();
    render();

    rafId = requestAnimationFrame(loop);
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

  function onVisibilityChange() {
    if (document.hidden && engine.state === STATE_PLAYING && !resultShown && !engine.paused) {
      setPaused(true);
    }
  }

  function onWindowBlur() {
    if (engine.state === STATE_PLAYING && !resultShown && !engine.paused) {
      setPaused(true);
    }
  }

  canvas.addEventListener("pointerdown", onPointerDown, { passive: false });
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("resize", resize);
  window.addEventListener("blur", onWindowBlur);
  document.addEventListener("visibilitychange", onVisibilityChange);

  resize();
  syncHud(true);
  rafId = requestAnimationFrame(loop);

  return function destroy() {
    destroyed = true;
    cancelAnimationFrame(rafId);
    canvas.removeEventListener("pointerdown", onPointerDown);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("resize", resize);
    window.removeEventListener("blur", onWindowBlur);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    bgGrad = null;
    bgGradKey = "";
    container.innerHTML = "";
  };
}
