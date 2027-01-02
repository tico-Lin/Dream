/**
 * Dream 2.0 — NEON DRIFT Cartridge (30s One-Finger Lane Dodger & Near-Miss Multiplier)
 * Zero external dependencies, thumb-safe tap/swipe + keyboard controls,
 * 136 BPM dynamic 3-stage synthwave lookahead groove, real-time graze decay arc & tether,
 * WCAG AA colorblind-safe triple-coding, zero-GC rendering, comfortMode low-glare guardrails,
 * and isolated cartridge teardown.
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  LANE_COUNT,
  ROAD_LEFT,
  ROAD_RIGHT,
  LANE_W,
  PLAYER_Y,
  GAME_DURATION,
  GRAZE_DECAY_SEC,
  MAX_OBS,
  EVT_SWITCH,
  EVT_GRAZE,
  EVT_HIT,
  EVT_FINISH,
  KIND_LONG,
  laneCenterX,
  NeonDriftEngine,
} from "./engine.js";

const COLOR_PRIMARY = "#ff6b9d";
const COLOR_PRIMARY_COMFORT = "#d95d88";
const COLOR_ACCENT = "#5ce1e6";
const COLOR_GOLD = "#ffd166";
const COLOR_MOTIF_DARK = "#0b0f19"; // >= 6.82:1 vs Vivid, >= 4.81:1 vs Comfort (WCAG AA)

const BPM = 136;
const STEP_DUR = 60 / BPM / 4; // 16th note
const LOOKAHEAD_SEC = 0.08;
const SWIPE_THRESHOLD = 22;

const BASS_ROOTS = [41, 37, 39, 36]; // Fm - Db - Eb - Cm
const CHORD_TABLE = [
  [53, 56, 60],
  [49, 53, 56],
  [51, 55, 58],
  [48, 51, 55],
];
const LEAD_ARP = [65, 68, 72, 75, 72, 68, 70, 72];
const CHORD_FINISH = [60, 64, 67, 72];

// Precomputed zero-GC 12-segment aura ring (eliminates per-frame setLineDash array allocations)
const GRAZE_SEG_COUNT = 12;
const GRAZE_SEG_SPAN = (Math.PI * 2) / GRAZE_SEG_COUNT;
const GRAZE_ARC_LEN = GRAZE_SEG_SPAN * 0.52;
const GRAZE_RING_R = 28;
const GRAZE_SEG_COS = new Float32Array(GRAZE_SEG_COUNT);
const GRAZE_SEG_SIN = new Float32Array(GRAZE_SEG_COUNT);
for (let i = 0; i < GRAZE_SEG_COUNT; i++) {
  const a = i * GRAZE_SEG_SPAN;
  GRAZE_SEG_COS[i] = Math.cos(a) * GRAZE_RING_R;
  GRAZE_SEG_SIN[i] = Math.sin(a) * GRAZE_RING_R;
}

// Precomputed zero-GC guardrail stroke LUT (eliminates per-frame rgba template strings)
const RAIL_LEVELS = 16;
const RAIL_STROKE_LUT = Object.freeze(
  Array.from({ length: RAIL_LEVELS + 1 }, (_, i) => {
    const a = (0.35 + (i / RAIL_LEVELS) * 0.4).toFixed(2);
    return `rgba(92, 225, 230, ${a})`;
  })
);

function createSeededRng(seed) {
  let a = (Math.trunc(seed) >>> 0) || 0x9e3779b9;
  return function nextRand() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function mountNeonDrift(container, { audio, getSettings, onExit, onScoreSaved, dailySeed = null } = {}) {
  container.innerHTML = "";
  container.className = "game-stage neon-drift-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
  if (typeof canvas.setAttribute === "function") {
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "極速霓虹衝刺遊戲畫布");
  }
  container.appendChild(canvas);
  const ctx = canvas.getContext("2d");

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <button class="pill-btn" data-ui-control="1" id="ndBackBtn" aria-label="返回大廳">← 大廳</button>
    <div class="bd-score-box">
      <div class="bd-score-val" id="ndScore">0</div>
      <div class="bd-stems">
        <span class="on" id="ndTimer">30.0s</span>
        <span id="ndMult">×1</span>
      </div>
    </div>
    <button class="pill-btn" data-ui-control="1" id="ndRestartBtn" aria-label="重新開始">↻</button>
  `;
  container.appendChild(hud);

  const overlay = document.createElement("div");
  overlay.className = "bd-overlay hidden";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  container.appendChild(overlay);

  const hasDailySeed = typeof dailySeed === "number" && Number.isFinite(dailySeed);
  const createRunRng = () => (hasDailySeed ? createSeededRng(dailySeed) : Math.random);
  const engine = new NeonDriftEngine(createRunRng());
  const feel = new FeelKit(140, 20);

  const scoreEl = hud.querySelector("#ndScore");
  const timerEl = hud.querySelector("#ndTimer");
  const multEl = hud.querySelector("#ndMult");
  const backBtn = hud.querySelector("#ndBackBtn");
  const restartBtn = hud.querySelector("#ndRestartBtn");

  let rafId = 0;
  let lastFrameMs = 0;
  let destroyed = false;
  let nextBeatTime = 0;
  let stepIndex = 0;
  let audioStarted = false;
  let resumeGuardUntilMs = 0;

  // HUD dirty-check cache (eliminates 60Hz redundant DOM writes)
  let lastHudScore = -1;
  let lastHudTenths = -1;
  let lastHudMult = -1;

  // Viewport transform cache
  let viewW = 360;
  let viewH = 640;
  let dpr = 1;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let canvasRect = { left: 0, top: 0, width: 360, height: 640 };

  // Floating feedback text
  let floatText = "";
  let floatColor = COLOR_ACCENT;
  let floatX = WORLD_W * 0.5;
  let floatY = PLAYER_Y - 52;
  let floatTimer = 0;

  // Zero-GC graze tether spark state
  let tetherTimer = 0;
  let tetherX0 = WORLD_W * 0.5;
  let tetherY0 = PLAYER_Y;
  let tetherX1 = WORLD_W * 0.5;
  let tetherY1 = PLAYER_Y;

  // Pointer gesture state
  let pointerDown = false;
  let activePointerId = null;
  let startX = 0;
  let startY = 0;
  let swipeTriggered = false;

  function resize() {
    const rect = container.getBoundingClientRect();
    viewW = Math.max(280, rect.width || window.innerWidth);
    viewH = Math.max(440, rect.height || window.innerHeight);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(viewW * dpr);
    canvas.height = Math.floor(viewH * dpr);

    const topPad = 76;
    const botPad = 18;
    const availH = Math.max(300, viewH - topPad - botPad);
    const availW = Math.max(240, viewW - 16);
    scale = Math.min(availW / WORLD_W, availH / WORLD_H);
    offsetX = (viewW - WORLD_W * scale) * 0.5;
    offsetY = topPad + (availH - WORLD_H * scale) * 0.5;
    canvasRect = canvas.getBoundingClientRect();
  }

  function syncHud() {
    const s = Math.floor(engine.score);
    if (s !== lastHudScore) {
      lastHudScore = s;
      scoreEl.textContent = s.toLocaleString();
    }
    const tenths = Math.ceil(engine.timeLeft * 10);
    if (tenths !== lastHudTenths) {
      lastHudTenths = tenths;
      timerEl.textContent = `${(tenths * 0.1).toFixed(1)}s`;
    }
    if (engine.multiplier !== lastHudMult) {
      lastHudMult = engine.multiplier;
      multEl.textContent = `×${engine.multiplier}`;
      multEl.classList.toggle("on", engine.multiplier >= 2);
    }
  }

  function unlockAndSyncAudio() {
    if (audio.unlock() && !audioStarted) {
      audioStarted = true;
      nextBeatTime = audio.currentTime + 0.04;
      stepIndex = 0;
    }
  }

  function renderPauseOverlay() {
    overlay.classList.remove("hidden");
    if (typeof overlay.setAttribute === "function") overlay.setAttribute("aria-labelledby", "ndPauseTitle");
    overlay.innerHTML = `
      <div class="bd-card" data-ui-control="1">
        <div class="bd-badge">NEON DRIFT · 已暫停${hasDailySeed ? " · 每日同盤" : ""}</div>
        <h2 class="bd-title" id="ndPauseTitle">剩餘 ${engine.timeLeft.toFixed(1)} 秒</h2>
        <div class="bd-actions">
          <button class="primary-cta" data-ui-control="1" id="ndResumeBtn" type="button">▶ 繼續衝刺</button>
          <button class="secondary-cta" data-ui-control="1" id="ndPauseRestartBtn" type="button">↻ 重來</button>
          <button class="secondary-cta" data-ui-control="1" id="ndPauseExitBtn" type="button">← 大廳</button>
        </div>
      </div>
    `;
    const resumeBtn = overlay.querySelector("#ndResumeBtn");
    const pauseRestartBtn = overlay.querySelector("#ndPauseRestartBtn");
    const pauseExitBtn = overlay.querySelector("#ndPauseExitBtn");
    resumeBtn.addEventListener("click", (e) => {
      if (e.detail > 0) resumeBtn.blur();
      setPaused(false);
    });
    pauseRestartBtn.addEventListener("click", (e) => {
      if (e.detail > 0) pauseRestartBtn.blur();
      audio.playUiClick(660);
      startNewRun();
    });
    pauseExitBtn.addEventListener("click", (e) => {
      if (e.detail > 0) pauseExitBtn.blur();
      audio.playUiClick(520);
      onExit();
    });
    if (resumeBtn && typeof resumeBtn.focus === "function") {
      resumeBtn.focus({ preventScroll: true });
    }
  }

  function setPaused(nextPaused) {
    if (engine.finished) return false;
    const target = Boolean(nextPaused);
    if (engine.paused === target) return engine.paused;

    if (target) {
      engine.paused = true;
      pointerDown = false;
      activePointerId = null;
      swipeTriggered = false;
      renderPauseOverlay();
    } else {
      engine.paused = false;
      lastFrameMs = 0;
      resumeGuardUntilMs = performance.now() + 180;
      overlay.classList.add("hidden");
      if (audio.ctx) {
        nextBeatTime = audio.currentTime + 0.04;
      }
      audio.unlock();
      audio.playUiClick(720);
    }
    return engine.paused;
  }

  function startNewRun() {
    unlockAndSyncAudio();
    engine._rng = createRunRng();
    engine.reset();
    feel.reset();
    floatTimer = 0;
    tetherTimer = 0;
    pointerDown = false;
    activePointerId = null;
    swipeTriggered = false;
    resumeGuardUntilMs = 0;
    overlay.classList.add("hidden");
    lastHudScore = -1;
    lastHudTenths = -1;
    lastHudMult = -1;
    syncHud();
    if (audio.ctx) {
      nextBeatTime = audio.currentTime + 0.04;
      stepIndex = 0;
    }
  }

  function showResults(summary, isNewBest) {
    overlay.classList.remove("hidden");
    if (typeof overlay.setAttribute === "function") overlay.setAttribute("aria-labelledby", "ndResultTitle");
    overlay.innerHTML = `
      <div class="bd-card bd-results" data-ui-control="1">
        <div class="bd-rank-badge rank-${summary.rank}">${summary.rank}</div>
        ${isNewBest ? '<div class="bd-new-best">NEW BEST! 刷新紀錄</div>' : ""}
        <h2 class="bd-title" id="ndResultTitle">極速霓虹衝刺${hasDailySeed ? " · 每日同盤" : ""}</h2>
        <div class="bd-big-score">${summary.score.toLocaleString()}</div>
        <div class="bd-stats-grid">
          <div><span>貼身擦彈</span><strong>${summary.grazeCount} 次</strong></div>
          <div><span>最高倍率</span><strong>×${summary.maxMultiplier}</strong></div>
          <div><span>閃避率</span><strong>${summary.accuracy}%</strong></div>
          <div><span>碰撞次數</span><strong>${summary.hitsTaken}</strong></div>
        </div>
        <div class="bd-actions">
          <button class="primary-cta" data-ui-control="1" id="ndPlayAgain">再衝一局</button>
          <button class="secondary-cta" data-ui-control="1" id="ndReturnHub">返回大廳</button>
        </div>
      </div>
    `;
    const playAgainBtn = overlay.querySelector("#ndPlayAgain");
    const returnHubBtn = overlay.querySelector("#ndReturnHub");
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

  function scheduleGroove() {
    if (!audio.ctx || engine.finished || engine.paused || !audioStarted) return;
    const now = audio.currentTime;
    if (nextBeatTime < now - 0.12) nextBeatTime = now + 0.03;

    const comfort = Boolean(getSettings().comfortMode);
    const gainScale = comfort ? 0.78 : 1.0;
    const elapsed = engine.elapsed;
    const mult = engine.multiplier;

    while (nextBeatTime < now + LOOKAHEAD_SEC) {
      const s = stepIndex & 15;
      const bar = (stepIndex >> 4) & 3;
      const t = nextBeatTime;

      // Stage 1 (0-30s): Kick + Offbeat Hat + Driving Bass
      if ((s & 3) === 0) {
        audio.playKick(t, 0.56 * gainScale);
        feel.triggerBassPump(mult >= 4 ? 0.55 : 0.28, comfort);
      }
      if ((s & 3) === 2) {
        audio.playHat(t, s === 10, 0.22 * gainScale);
      }
      if ((s & 1) === 0) {
        const root = BASS_ROOTS[bar];
        const midi = (s & 2) === 0 ? root : root + 12;
        audio.playBass(t, midi, STEP_DUR * 0.9, 0.22 * gainScale);
      }

      // Stage 2 (10-30s or mult >= 2): Snare + Chord Stabs
      if (elapsed >= 10 || mult >= 2) {
        if (s === 4 || s === 12) audio.playSnare(t, 0.34 * gainScale);
        if (s === 0 || s === 6 || s === 12) {
          audio.playChord(t, CHORD_TABLE[bar], STEP_DUR * 2.1, 0.12 * gainScale);
        }
      }

      // Stage 3 (20-30s or mult >= 4): 16th Hat + Synthwave Lead Arp
      if (elapsed >= 20 || mult >= 4) {
        if ((s & 1) === 1) audio.playHat(t, false, 0.1 * gainScale);
        audio.playLead(t, LEAD_ARP[s & 7], STEP_DUR * 0.8, 0.12 * gainScale);
      }

      nextBeatTime += STEP_DUR;
      stepIndex = (stepIndex + 1) & 63;
    }
  }

  function flushEngineEvents() {
    const comfort = Boolean(getSettings().comfortMode);
    const gainScale = comfort ? 0.78 : 1.0;
    const now = audio.currentTime;

    for (let i = 0; i < engine.evtCount; i++) {
      const type = engine.evtType[i];
      const ex = engine.evtX[i];
      const ey = engine.evtY[i];
      const val = engine.evtVal[i];
      const midi = engine.evtMidi[i];

      if (type === EVT_SWITCH) {
        if (audio.ctx) {
          audio.playLead(now, val > 0 ? 79 : 74, 0.045, 0.12 * gainScale);
        } else {
          audio.playUiClick(val > 0 ? 640 : 540);
        }
      } else if (type === EVT_GRAZE) {
        if (audio.ctx) audio.playLead(now, midi, 0.14, 0.22 * gainScale);
        feel.spawnRing(ex, ey, 14, 54, COLOR_ACCENT, 0.28, 3.5, comfort);
        feel.spawnBurst(ex, ey, comfort ? 5 : 10, COLOR_ACCENT, 80, 240, 3.5);
        feel.addShake(0.18, comfort);
        feel.vibrate(10, comfort);

        // Electric graze tether connecting player ship to grazed barrier (zero GC)
        tetherX0 = engine.playerX;
        tetherY0 = PLAYER_Y;
        tetherX1 = ex * 2 - engine.playerX;
        tetherY1 = ey * 2 - PLAYER_Y;
        tetherTimer = 0.18;

        floatText = `擦彈 ×${engine.multiplier} +${val}`;
        floatColor = engine.multiplier >= 4 ? COLOR_GOLD : COLOR_ACCENT;
        floatX = Math.max(76, Math.min(WORLD_W - 76, ex));
        floatY = PLAYER_Y - 46;
        floatTimer = 0.72;
      } else if (type === EVT_HIT) {
        if (audio.ctx) {
          audio.playHitFeedback("MISS");
          audio.playBass(now, 33, 0.16, 0.28 * gainScale);
        }
        feel.spawnBurst(ex, ey, comfort ? 8 : 18, COLOR_PRIMARY, 90, 290, 4.5);
        feel.spawnRing(ex, ey, 18, 72, COLOR_PRIMARY, 0.34, 4, comfort);
        feel.addShake(0.42, comfort);
        feel.triggerHitStop(0.035, comfort);
        feel.vibrate([22, 24, 18], comfort);

        floatText = "倍率歸零 ×1";
        floatColor = COLOR_PRIMARY;
        floatX = Math.max(84, Math.min(WORLD_W - 84, ex));
        floatY = PLAYER_Y - 50;
        floatTimer = 0.85;
      } else if (type === EVT_FINISH) {
        const summary = engine.getSummary();
        const saved = recordGameResult("neon-drift", summary);
        if (audio.ctx) {
          if (saved.isNewBest) {
            audio.playNewBestFanfare();
          } else {
            audio.playChord(now, CHORD_FINISH, 0.65, 0.22 * gainScale);
          }
        }
        if (onScoreSaved) onScoreSaved(saved);
        showResults(summary, saved.isNewBest);
      }
    }
    engine.clearEvents();
  }

  function onPointerDown(e) {
    if (e.isPrimary === false) return;
    if (e.target && e.target.closest && e.target.closest("[data-ui-control]")) return;
    if (engine.finished || engine.paused || pointerDown || performance.now() < resumeGuardUntilMs) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.cancelable) e.preventDefault();
    unlockAndSyncAudio();
    canvasRect = canvas.getBoundingClientRect();
    pointerDown = true;
    activePointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    swipeTriggered = false;
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(e.pointerId); } catch {}
    }
  }

  function onPointerMove(e) {
    if (!pointerDown || swipeTriggered || e.pointerId !== activePointerId) return;
    if (e.cancelable) e.preventDefault();
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.abs(dx) >= SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy)) {
      engine.moveLane(dx > 0 ? 1 : -1);
      swipeTriggered = true;
    }
  }

  function onPointerUp(e) {
    if (!pointerDown || e.pointerId !== activePointerId) return;
    pointerDown = false;
    activePointerId = null;
    if (!swipeTriggered && !engine.finished && !engine.paused) {
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      // Ignore vertical thumb drags >= SWIPE_THRESHOLD and zero-width rects so they never misfire as lane taps
      if (Math.abs(dy) < SWIPE_THRESHOLD && Math.abs(dx) < SWIPE_THRESHOLD && canvasRect && canvasRect.width > 0) {
        const relX = e.clientX - canvasRect.left;
        engine.moveLane(relX < canvasRect.width * 0.5 ? -1 : 1);
      }
    }
  }

  function onPointerCancel(e) {
    if (!pointerDown || (e && e.pointerId !== activePointerId)) return;
    pointerDown = false;
    activePointerId = null;
    swipeTriggered = false;
  }

  function onWindowBlur() {
    onPointerCancel(null);
  }

  function onKeyDown(e) {
    if (engine.finished || e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target && e.target.isContentEditable)) return;
    if (e.repeat) return;

    if (e.code === "Escape" || e.code === "KeyP") {
      e.preventDefault();
      setPaused(!engine.paused);
      return;
    }
    if (engine.paused || tag === "BUTTON") return;

    if (e.code === "ArrowLeft" || e.code === "KeyA") {
      e.preventDefault();
      unlockAndSyncAudio();
      engine.moveLane(-1);
    } else if (e.code === "ArrowRight" || e.code === "KeyD") {
      e.preventDefault();
      unlockAndSyncAudio();
      engine.moveLane(1);
    } else if (e.code === "KeyR") {
      startNewRun();
    }
  }

  canvas.addEventListener("pointerdown", onPointerDown, { passive: false });
  canvas.addEventListener("lostpointercapture", onPointerCancel);
  window.addEventListener("pointermove", onPointerMove, { passive: false });
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerCancel);
  window.addEventListener("blur", onWindowBlur);
  window.addEventListener("keydown", onKeyDown);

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

  backBtn.addEventListener("click", onBackClick);
  restartBtn.addEventListener("click", onRestartClick);

  function drawObstacle(ox, oy, ow, oh, kind, grazed, comfort) {
    const x = ox - ow * 0.5;
    const y = oy - oh * 0.5;

    ctx.save();
    // Solid barrier fill (distinct coral-pink; turns cyan-rimmed once grazed)
    ctx.fillStyle = grazed ? "rgba(92, 225, 230, 0.28)" : comfort ? COLOR_PRIMARY_COMFORT : COLOR_PRIMARY;
    ctx.beginPath();
    ctx.roundRect(x, y, ow, oh, 10);
    ctx.fill();

    // High-contrast crisp rim (colorblind + outdoor readability)
    ctx.strokeStyle = grazed ? COLOR_ACCENT : "#fff1f5";
    ctx.lineWidth = kind === KIND_LONG ? 2.5 : 2;
    ctx.stroke();

    // High-contrast WCAG AA non-color geometric hazard motif (dual-X for KIND_LONG, single-X for KIND_BLOCK)
    ctx.strokeStyle = grazed ? COLOR_ACCENT : COLOR_MOTIF_DARK;
    ctx.lineWidth = 2.8;
    ctx.lineCap = "round";
    ctx.beginPath();
    if (kind === KIND_LONG) {
      const yTop = oy - 18;
      const yBot = oy + 18;
      ctx.moveTo(ox - 10, yTop - 7);
      ctx.lineTo(ox + 10, yTop + 7);
      ctx.moveTo(ox + 10, yTop - 7);
      ctx.lineTo(ox - 10, yTop + 7);
      ctx.moveTo(ox - 10, yBot - 7);
      ctx.lineTo(ox + 10, yBot + 7);
      ctx.moveTo(ox + 10, yBot - 7);
      ctx.lineTo(ox - 10, yBot + 7);
    } else {
      ctx.moveTo(ox - 10, oy - 8);
      ctx.lineTo(ox + 10, oy + 8);
      ctx.moveTo(ox + 10, oy - 8);
      ctx.lineTo(ox - 10, oy + 8);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawPlayerShip(comfort) {
    ctx.save();
    ctx.translate(engine.playerX, PLAYER_Y);
    ctx.rotate(engine.bankAngle);

    // Invulnerability grace visual: steady soft alpha in comfortMode (zero strobe)
    if (engine.invulnTimer > 0) {
      ctx.globalAlpha = comfort
        ? 0.48
        : 0.42 + 0.35 * Math.sin(engine.invulnTimer * 14);
    }

    // Zero-GC outer graze aura ring + real-time grazeTimer decay arc (when multiplier >= 2)
    if (engine.multiplier >= 2 && engine.grazeTimer > 0) {
      const ratio = Math.max(0, Math.min(1, engine.grazeTimer / GRAZE_DECAY_SEC));
      const lowTime = engine.grazeTimer <= 0.8;
      // Subtle track backing ring
      ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, GRAZE_RING_R, 0, Math.PI * 2);
      ctx.stroke();

      // Live decay arc from 12 o'clock clockwise (zero strobe in comfortMode)
      ctx.strokeStyle = lowTime
        ? (comfort ? "#f59e0b" : COLOR_PRIMARY)
        : (engine.multiplier >= 4 ? COLOR_GOLD : COLOR_ACCENT);
      ctx.lineWidth = lowTime && !comfort ? 3.5 : 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0, 0, GRAZE_RING_R, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * ratio);
      ctx.stroke();
    } else {
      // Precomputed 12-segment dashed aura ring (zero array allocation)
      ctx.strokeStyle = "rgba(92, 225, 230, 0.28)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < GRAZE_SEG_COUNT; i++) {
        const a0 = i * GRAZE_SEG_SPAN;
        ctx.moveTo(GRAZE_SEG_COS[i], GRAZE_SEG_SIN[i]);
        ctx.arc(0, 0, GRAZE_RING_R, a0, a0 + GRAZE_ARC_LEN);
      }
      ctx.stroke();
    }

    // Thruster flame scales smoothly with multiplier
    const flameLen = 22 + engine.multiplier * 2.2 + feel.bassPump * 5;
    ctx.fillStyle = engine.multiplier >= 4 ? COLOR_GOLD : COLOR_ACCENT;
    ctx.beginPath();
    ctx.moveTo(-7, 16);
    ctx.lineTo(7, 16);
    ctx.lineTo(0, 16 + flameLen);
    ctx.closePath();
    ctx.fill();

    // Sleek neon dart hull
    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(18, 16);
    ctx.lineTo(0, 9);
    ctx.lineTo(-18, 16);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = COLOR_ACCENT;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Center cockpit dot
    ctx.fillStyle = COLOR_PRIMARY;
    ctx.beginPath();
    ctx.arc(0, -2, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  let bgGrad = null;
  let bgGradH = 0;
  let bgGradComfort = -1;

  function render() {
    const comfort = Boolean(getSettings().comfortMode);
    const cFlag = comfort ? 1 : 0;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!bgGrad || bgGradH !== viewH || bgGradComfort !== cFlag) {
      bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
      bgGrad.addColorStop(0, comfort ? "#101420" : "#0b0917");
      bgGrad.addColorStop(1, comfort ? "#171d2c" : "#150e28");
      bgGradH = viewH;
      bgGradComfort = cFlag;
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.setTransform(
      dpr * scale,
      0,
      0,
      dpr * scale,
      dpr * (offsetX + feel.shakeX),
      dpr * (offsetY + feel.shakeY)
    );

    // 3-lane track surface
    ctx.fillStyle = comfort ? "rgba(255, 255, 255, 0.03)" : "rgba(255, 255, 255, 0.045)";
    ctx.beginPath();
    ctx.roundRect(ROAD_LEFT, 0, ROAD_RIGHT - ROAD_LEFT, WORLD_H, 16);
    ctx.fill();

    // Outer neon guardrails pulsing gently with bass (zero-GC LUT)
    const railIdx = comfort ? 0 : Math.min(RAIL_LEVELS, Math.max(0, (feel.bassPump * RAIL_LEVELS) | 0));
    ctx.strokeStyle = RAIL_STROKE_LUT[railIdx];
    ctx.lineWidth = comfort ? 2.5 : 3 + feel.bassPump * 1.4;
    ctx.beginPath();
    ctx.moveTo(ROAD_LEFT, 0);
    ctx.lineTo(ROAD_LEFT, WORLD_H);
    ctx.moveTo(ROAD_RIGHT, 0);
    ctx.lineTo(ROAD_RIGHT, WORLD_H);
    ctx.stroke();

    // Batched low-glare scrolling lane dividers (single draw call)
    ctx.strokeStyle = comfort ? "rgba(148, 163, 184, 0.14)" : "rgba(92, 225, 230, 0.18)";
    ctx.lineWidth = 2;
    const scroll = engine.roadScroll;
    ctx.beginPath();
    for (let l = 1; l < LANE_COUNT; l++) {
      const lx = ROAD_LEFT + l * LANE_W;
      for (let y = scroll - 64; y < WORLD_H; y += 64) {
        ctx.moveTo(lx, y);
        ctx.lineTo(lx, y + 28);
      }
    }
    ctx.stroke();

    // Active target lane subtle floor glow
    const activeLaneLeft = ROAD_LEFT + engine.targetLane * LANE_W;
    ctx.fillStyle = comfort ? "rgba(92, 225, 230, 0.035)" : "rgba(92, 225, 230, 0.06)";
    ctx.fillRect(activeLaneLeft + 2, 0, LANE_W - 4, WORLD_H);

    // Obstacles
    for (let i = 0; i < MAX_OBS; i++) {
      if (engine.obsActive[i] === 0) continue;
      drawObstacle(
        laneCenterX(engine.obsLane[i]),
        engine.obsY[i],
        engine.obsW[i],
        engine.obsH[i],
        engine.obsKind[i],
        engine.obsGrazed[i] === 1,
        comfort
      );
    }

    // Brief electric graze tether spark (zero GC)
    if (tetherTimer > 0) {
      const alpha = Math.min(1, tetherTimer / 0.18) * (comfort ? 0.55 : 0.9);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = engine.multiplier >= 4 ? COLOR_GOLD : COLOR_ACCENT;
      ctx.lineWidth = comfort ? 2.5 : 3.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(tetherX0, tetherY0);
      ctx.lineTo(tetherX1, tetherY1);
      ctx.stroke();
      ctx.restore();
    }

    // Player ship
    drawPlayerShip(comfort);

    // FeelKit particles & shockwave rings
    feel.render(ctx);

    // 3-second zero-text directional cue (flanking arrows fade out after first lane switch or 2.6s)
    if (engine.switchCount === 0 && engine.elapsed < 2.6 && !engine.finished) {
      const fade = Math.max(0, 1 - engine.elapsed / 2.6);
      const drift = comfort ? 0 : Math.sin(engine.elapsed * 9) * 5;
      ctx.save();
      ctx.globalAlpha = fade * (comfort ? 0.65 : 0.85);
      ctx.fillStyle = COLOR_ACCENT;
      ctx.font = "900 22px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("◀", engine.playerX - 58 - drift, PLAYER_Y);
      ctx.fillText("▶", engine.playerX + 58 + drift, PLAYER_Y);
      ctx.restore();
    }

    // Floating graze / hit feedback
    if (floatTimer > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, floatTimer * 1.8);
      ctx.fillStyle = floatColor;
      ctx.font = "900 20px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(floatText, floatX, floatY - (1 - floatTimer) * 22);
      ctx.restore();
    }

    // Bottom progress bar (30s sprint track)
    const pct = Math.max(0, Math.min(1, engine.elapsed / GAME_DURATION));
    ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
    ctx.fillRect(ROAD_LEFT, WORLD_H - 10, ROAD_RIGHT - ROAD_LEFT, 5);
    ctx.fillStyle = engine.timeLeft <= 5 ? COLOR_PRIMARY : COLOR_ACCENT;
    ctx.fillRect(ROAD_LEFT, WORLD_H - 10, (ROAD_RIGHT - ROAD_LEFT) * pct, 5);
  }

  function frame(nowMs) {
    if (destroyed) return;
    const rawDt = lastFrameMs ? Math.min(0.05, (nowMs - lastFrameMs) / 1000) : 1 / 60;
    lastFrameMs = nowMs;

    if (!engine.paused) {
      if (floatTimer > 0) floatTimer = Math.max(0, floatTimer - rawDt);
      if (tetherTimer > 0) tetherTimer = Math.max(0, tetherTimer - rawDt);

      // Honor FeelKit hitStop without freezing audio clock
      const simDt = feel.hitStopSec > 0 ? 0 : rawDt;
      if (simDt > 0) engine.step(simDt);

      scheduleGroove();
      flushEngineEvents();
      feel.step(rawDt, Boolean(getSettings().comfortMode));
    }

    if (!engine.paused && !engine.finished) {
      syncHud();
    }

    render();
    rafId = requestAnimationFrame(frame);
  }

  function onVisibilityChange() {
    if (document.hidden && !engine.finished && !engine.paused) {
      setPaused(true);
    }
  }

  resize();
  syncHud();
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", onVisibilityChange);
  rafId = requestAnimationFrame(frame);

  return function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    window.removeEventListener("resize", resize);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("lostpointercapture", onPointerCancel);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerCancel);
    window.removeEventListener("blur", onWindowBlur);
    window.removeEventListener("keydown", onKeyDown);
    backBtn.removeEventListener("click", onBackClick);
    restartBtn.removeEventListener("click", onRestartClick);
    feel.reset();
    bgGrad = null;
    bgGradH = 0;
    bgGradComfort = -1;
    canvasRect = null;
    container.innerHTML = "";
  };
}
