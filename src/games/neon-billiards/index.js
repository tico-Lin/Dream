import { FeelKit } from "../../core/feel-kit.js";
import { loadState, recordGameResult } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  RAIL_THICKNESS,
  TABLE_X,
  TABLE_Y,
  TABLE_W,
  TABLE_H,
  TABLE_RIGHT,
  TABLE_BOTTOM,
  BALL_R,
  MAX_BALLS,
  CUE_INDEX,
  POCKETS,
  EVT_SHOT,
  EVT_BALL_HIT,
  EVT_WALL_HIT,
  EVT_POCKET,
  EVT_SCRATCH,
  EVT_STAGE_CLEAR,
  EVT_GAME_OVER,
  BALL_COLORS_VIVID,
  BALL_COLORS_COMFORT,
  NeonBilliardsEngine,
} from "./engine.js";

const CANCEL_DEADZONE_PX = 16;
const MAX_PULL_PX = 128;
const SAFE_TOP_Y = 166;
const IMPACT_AUDIO_COOLDOWN_MS = 45;

// Pentatonic MIDI notes for pocket sink combo escalation (E4..C6)
const POCKET_NOTES = [64, 67, 69, 72, 76, 79, 81, 84];
const CHORD_CLEAR = [60, 64, 67, 72, 76];
const CHORD_SCRATCH = [52, 48, 45];
const CHORD_OVER = [57, 60, 63];

const AIM_KEYS = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "KeyA",
  "KeyD",
  "KeyW",
  "KeyS",
  "Space",
  "Enter",
]);
const DASH_AIM = Object.freeze([5, 5]);
const DASH_SOLID = Object.freeze([]);

export function mountNeonBilliards(container, { audio, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.style.position = "relative";
  container.style.overflow = "hidden";
  container.style.touchAction = "none";

  const canvas = document.createElement("canvas");
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.display = "block";
  canvas.style.touchAction = "none";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "霓虹一桿清台遊戲畫布");
  container.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  const engine = new NeonBilliardsEngine();
  const feel = new FeelKit();

  let bestScore = loadState().records["neon-billiards"]?.bestScore || 0;
  let scoreSavedForRun = false;

  // Compact top HUD (strictly inside y < 166 safe zone, <= 2 quick controls)
  const hud = document.createElement("div");
  hud.style.cssText =
    "position:absolute;top:0;left:0;right:0;z-index:5;padding:12px 14px 8px;display:flex;flex-direction:column;gap:8px;pointer-events:none;";
  hud.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;pointer-events:auto;">
      <button type="button" data-ui-control="1" id="nbBackBtn" class="ghost-btn" style="min-height:44px;min-width:44px;padding:0 12px;">← 大廳</button>
      <div style="display:flex;gap:12px;align-items:baseline;font-variant-numeric:tabular-nums;">
        <div style="text-align:center;">
          <div style="font-size:10px;opacity:0.65;letter-spacing:0.08em;">STAGE</div>
          <div id="nbStageVal" style="font-size:17px;font-weight:800;color:#00f5d4;">1</div>
        </div>
        <div style="text-align:center;">
          <div style="font-size:10px;opacity:0.65;letter-spacing:0.08em;">SHOTS</div>
          <div id="nbShotsVal" style="font-size:17px;font-weight:800;color:#fbbf24;">6</div>
        </div>
        <div style="text-align:center;">
          <div style="font-size:10px;opacity:0.65;letter-spacing:0.08em;">SCORE</div>
          <div id="nbScoreVal" style="font-size:17px;font-weight:800;color:#f8fafc;">0</div>
        </div>
        <div style="text-align:center;">
          <div style="font-size:10px;opacity:0.65;letter-spacing:0.08em;">BEST</div>
          <div id="nbBestVal" style="font-size:15px;font-weight:700;color:#94a3b8;">${bestScore.toLocaleString()}</div>
        </div>
      </div>
      <button type="button" data-ui-control="1" id="nbResetBtn" class="ghost-btn" style="min-height:44px;min-width:44px;padding:0 12px;">↻ 重來</button>
    </div>
  `;
  container.appendChild(hud);

  const stageVal = hud.querySelector("#nbStageVal");
  const shotsVal = hud.querySelector("#nbShotsVal");
  const scoreVal = hud.querySelector("#nbScoreVal");
  const bestVal = hud.querySelector("#nbBestVal");
  const backBtn = hud.querySelector("#nbBackBtn");
  const resetBtn = hud.querySelector("#nbResetBtn");

  // Subtle floating callout banner (no text clutter during play)
  let bannerText = "";
  let bannerColor = "#00f5d4";
  let bannerTimer = 0;

  // Game Over overlay
  const overlay = document.createElement("div");
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "nbiOvTitle");
  overlay.style.cssText =
    "position:absolute;inset:0;z-index:10;display:none;align-items:center;justify-content:center;background:rgba(8,12,24,0.82);backdrop-filter:blur(6px);padding:20px;";
  overlay.innerHTML = `
    <div style="width:min(310px,92%);background:rgba(15,23,42,0.95);border:1px solid rgba(0,245,212,0.35);border-radius:18px;padding:22px 20px;text-align:center;color:#f8fafc;box-shadow:0 18px 40px rgba(0,0,0,0.45);">
      <div id="nbiOvSub" style="font-size:12px;letter-spacing:0.14em;color:#00f5d4;margin-bottom:4px;">NEON BILLIARDS</div>
      <h2 id="nbiOvTitle" style="margin:0 0 12px;font-size:24px;font-weight:900;">本局結算</h2>
      <div id="nbOverStats" style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:18px;font-variant-numeric:tabular-nums;"></div>
      <div style="display:flex;gap:10px;justify-content:center;">
        <button type="button" id="nbRetryBtn" class="primary-btn" style="flex:1;min-height:46px;font-weight:800;">再打一局</button>
        <button type="button" id="nbOverExitBtn" class="ghost-btn" style="min-height:46px;padding:0 16px;">大廳</button>
      </div>
    </div>
  `;
  container.appendChild(overlay);

  const ovSub = overlay.querySelector("#nbiOvSub");
  const ovTitle = overlay.querySelector("#nbiOvTitle");
  const overStats = overlay.querySelector("#nbOverStats");
  const retryBtn = overlay.querySelector("#nbRetryBtn");
  const overExitBtn = overlay.querySelector("#nbOverExitBtn");

  // Layout transform (world 360x640 -> viewport) + cached rect & scratch point (zero-GC / zero-reflow)
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let dpr = 1;
  let canvasRect = null;
  const _pt = { x: 0, y: 0 };

  function resize() {
    const rect = container.getBoundingClientRect();
    const w = Math.max(320, rect.width || window.innerWidth);
    const h = Math.max(480, rect.height || window.innerHeight);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    scale = Math.min(w / WORLD_W, h / WORLD_H);
    offsetX = (w - WORLD_W * scale) * 0.5;
    offsetY = (h - WORLD_H * scale) * 0.5;
    canvasRect = canvas.getBoundingClientRect();
  }

  function clientToWorld(clientX, clientY) {
    const rect = canvasRect || (canvasRect = canvas.getBoundingClientRect());
    _pt.x = (clientX - rect.left - offsetX) / scale;
    _pt.y = (clientY - rect.top - offsetY) / scale;
    return _pt;
  }

  // Pointer slingshot state
  let dragging = false;
  let activePointerId = -1;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragCurrX = 0;
  let dragCurrY = 0;

  // Keyboard fallback aim state
  let kbActive = false;
  let kbAngle = -Math.PI * 0.5; // straight up toward rack
  let kbPower = 0.65;
  const keysDown = new Set();

  // HUD scalar dirty-check cache
  let lastStage = -1;
  let lastShots = -1;
  let lastScore = -1;
  let lastBest = -1;
  let lastShotsLow = null;

  // Audio impact throttle clocks
  let lastBallHitAudioMs = -1000;
  let lastWallHitAudioMs = -1000;

  // Ambient pulse clock
  let elapsed = 0;

  const audioNow = () => (audio?.ctx ? audio.currentTime : 0);

  function syncHud(force = false) {
    if (force || engine.stage !== lastStage) {
      lastStage = engine.stage;
      stageVal.textContent = String(engine.stage);
    }
    if (force || engine.shotsLeft !== lastShots) {
      lastShots = engine.shotsLeft;
      shotsVal.textContent = String(engine.shotsLeft);
    }
    const shotsLow = engine.shotsLeft <= 2;
    if (force || shotsLow !== lastShotsLow) {
      lastShotsLow = shotsLow;
      shotsVal.style.color = shotsLow ? "#fb7185" : "#fbbf24";
    }
    if (force || engine.score !== lastScore) {
      lastScore = engine.score;
      scoreVal.textContent = engine.score.toLocaleString();
    }
    if (force || bestScore !== lastBest) {
      lastBest = bestScore;
      bestVal.textContent = bestScore.toLocaleString();
    }
  }

  function showBanner(text, color = "#00f5d4", duration = 1.15) {
    bannerText = text;
    bannerColor = color;
    bannerTimer = duration;
  }

  function cancelActiveInput() {
    if (activePointerId !== -1) {
      try {
        if (canvas.hasPointerCapture?.(activePointerId)) {
          canvas.releasePointerCapture(activePointerId);
        }
      } catch {}
    }
    dragging = false;
    activePointerId = -1;
    keysDown.clear();
  }

  function saveFinalScore() {
    if (scoreSavedForRun) return null;
    scoreSavedForRun = true;
    const res = recordGameResult("neon-billiards", {
      score: engine.score,
      combo: engine.maxCombo,
      rank: engine.getRank(),
      accuracy: engine.getAccuracy(),
    });
    if (res?.record?.bestScore != null) {
      bestScore = Math.max(bestScore, res.record.bestScore);
    }
    syncHud();
    if (typeof onScoreSaved === "function") {
      onScoreSaved(res);
    }
    return res;
  }

  function showGameOver() {
    const res = saveFinalScore();
    const isNewBest = Boolean(res?.isNewBest);
    const rank = engine.getRank();
    ovSub.textContent = `NEON BILLIARDS · RANK ${rank}`;
    ovTitle.textContent = isNewBest ? "★ 新紀錄達成！" : "本局結算";
    ovTitle.style.color = isNewBest ? "#fbbf24" : "#f8fafc";
    overStats.innerHTML = `
      <div style="background:rgba(30,41,59,0.8);border-radius:12px;padding:10px;">
        <div style="font-size:11px;opacity:0.65;">總分</div>
        <div style="font-size:20px;font-weight:800;color:#00f5d4;">${engine.score.toLocaleString()}</div>
      </div>
      <div style="background:rgba(30,41,59,0.8);border-radius:12px;padding:10px;">
        <div style="font-size:11px;opacity:0.65;">最高關卡</div>
        <div style="font-size:20px;font-weight:800;color:#fbbf24;">Stage ${engine.stage}</div>
      </div>
      <div style="background:rgba(30,41,59,0.8);border-radius:12px;padding:10px;">
        <div style="font-size:11px;opacity:0.65;">最高連進</div>
        <div style="font-size:18px;font-weight:800;color:#a78bfa;">${engine.maxCombo} 連</div>
      </div>
      <div style="background:rgba(30,41,59,0.8);border-radius:12px;padding:10px;">
        <div style="font-size:11px;opacity:0.65;">進球率</div>
        <div style="font-size:18px;font-weight:800;color:#4ade80;">${engine.getAccuracy()}%</div>
      </div>
    `;
    overlay.style.display = "flex";
    retryBtn?.focus?.({ preventScroll: true });
    return res;
  }

  function exitToHub() {
    if (engine.score > 0) {
      saveFinalScore();
    }
    if (typeof onExit === "function") onExit();
  }

  function restartGame() {
    audio?.unlock?.();
    audio?.playUiClick?.(640);
    if (engine.score > 0) {
      saveFinalScore();
    }
    cancelActiveInput();
    feel.reset();
    engine.reset();
    scoreSavedForRun = false;
    kbActive = false;
    kbAngle = -Math.PI * 0.5;
    kbPower = 0.65;
    overlay.style.display = "none";
    bannerTimer = 0;
    lastTime = performance.now();
    syncHud(true);
  }

  function processEngineEvents(nowMs) {
    const count = engine.consumeEvents();
    if (count === 0) return;
    const comfort = Boolean(getSettings?.().comfortMode);
    const gainScale = comfort ? 0.76 : 1.0;
    const nowAudio = audioNow();

    let ballHitsThisFrame = 0;
    let wallHitsThisFrame = 0;

    for (let i = 0; i < count; i++) {
      const type = engine.evtType[i];
      const ex = engine.evtX[i];
      const ey = engine.evtY[i];
      const val = engine.evtValue[i];

      if (type === EVT_SHOT) {
        audio?.playKick?.(nowAudio, (0.28 + val * 0.35) * gainScale);
        feel.spawnRing(ex, ey, 8, 26 + val * 16, "#00f5d4", 0.26, 2.5, comfort);
        if (val > 0.72) {
          feel.addShake(0.18, comfort);
          feel.vibrate(14, comfort);
        }
      } else if (type === EVT_BALL_HIT) {
        if (ballHitsThisFrame < 2) {
          ballHitsThisFrame++;
          if (nowMs - lastBallHitAudioMs >= IMPACT_AUDIO_COOLDOWN_MS) {
            lastBallHitAudioMs = nowMs;
            const midi = 69 + Math.round(val * 10);
            audio?.playLead?.(nowAudio, midi, 0.06, (0.14 + val * 0.22) * gainScale);
          }
          feel.spawnBurst(ex, ey, 5, "#f8fafc", 70, 200, 3.2, comfort);
          if (val > 0.55) {
            feel.addShake(0.14 + val * 0.18, comfort);
            feel.triggerHitStop(0.028, comfort);
            feel.vibrate(12, comfort);
          }
        }
      } else if (type === EVT_WALL_HIT) {
        if (wallHitsThisFrame < 2) {
          wallHitsThisFrame++;
          if (nowMs - lastWallHitAudioMs >= IMPACT_AUDIO_COOLDOWN_MS) {
            lastWallHitAudioMs = nowMs;
            audio?.playKick?.(nowAudio, (0.12 + val * 0.18) * gainScale);
          }
          feel.spawnBurst(ex, ey, 3, "#38bdf8", 60, 160, 2.8, comfort);
        }
      } else if (type === EVT_POCKET) {
        const noteIdx = Math.min(POCKET_NOTES.length - 1, engine.combo + engine.shotPottedCount - 1);
        audio?.playLead?.(nowAudio, POCKET_NOTES[Math.max(0, noteIdx)], 0.14, 0.22 * gainScale);
        feel.spawnBurst(ex, ey, 12, "#00f5d4", 90, 280, 3.8, comfort);
        feel.spawnRing(ex, ey, 10, 40, "#fbbf24", 0.34, 3.2, comfort);
        feel.addShake(0.26, comfort);
        feel.triggerHitStop(0.036, comfort);
        feel.vibrate(22, comfort);
        if (engine.shotPottedCount >= 2) {
          showBanner("DOUBLE POT! +1 桿", "#fbbf24", 1.2);
        } else {
          showBanner(`+${Math.round(val)}`, "#00f5d4", 0.85);
        }
      } else if (type === EVT_SCRATCH) {
        audio?.playChord?.(nowAudio, CHORD_SCRATCH, 0.28, 0.22 * gainScale);
        feel.spawnRing(ex, ey, 10, 42, "#fb7185", 0.34, 3.2, comfort);
        feel.addShake(0.32, comfort);
        feel.vibrate([20, 30, 20], comfort);
        showBanner("洗袋 -1 桿", "#fb7185", 1.25);
      } else if (type === EVT_STAGE_CLEAR) {
        audio?.playChord?.(nowAudio, CHORD_CLEAR, 0.45, 0.26 * gainScale);
        feel.spawnBurst(ex, ey, 16, "#fbbf24", 100, 300, 4, comfort);
        feel.spawnRing(ex, ey, 14, 72, "#00f5d4", 0.42, 3.6, comfort);
        feel.vibrate([18, 24, 30], comfort);
        showBanner(`CLEAR! +${Math.round(val)}`, "#4ade80", 1.4);
      } else if (type === EVT_GAME_OVER) {
        const res = showGameOver();
        if (!res?.isNewBest) {
          audio?.playChord?.(nowAudio, CHORD_OVER, 0.5, 0.22 * gainScale);
        }
      }
    }
    syncHud();
  }

  // Pointer handlers (full-canvas pull-back slingshot below safe zone y >= 166)
  function onPointerDown(e) {
    if (destroyed) return;
    if (e.isPrimary === false) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (dragging || activePointerId !== -1) return;
    if (e.target && e.target.closest && e.target.closest("[data-ui-control], button")) return;
    if (engine.state !== "aim") return;
    const pt = clientToWorld(e.clientX, e.clientY);
    if (pt.y < SAFE_TOP_Y) return;
    audio?.unlock?.();
    dragging = true;
    kbActive = false;
    activePointerId = e.pointerId;
    dragStartX = pt.x;
    dragStartY = pt.y;
    dragCurrX = pt.x;
    dragCurrY = pt.y;
    try { canvas.setPointerCapture(e.pointerId); } catch {}
  }

  function onPointerMove(e) {
    if (destroyed || !dragging || e.pointerId !== activePointerId) return;
    const pt = clientToWorld(e.clientX, e.clientY);
    dragCurrX = pt.x;
    dragCurrY = pt.y;
  }

  function onPointerUp(e) {
    if (destroyed || !dragging || e.pointerId !== activePointerId) return;
    const pt = clientToWorld(e.clientX, e.clientY);
    dragging = false;
    activePointerId = -1;
    try { canvas.releasePointerCapture(e.pointerId); } catch {}

    const pullX = dragStartX - pt.x;
    const pullY = dragStartY - pt.y;
    const pullDist = Math.hypot(pullX, pullY);
    if (pullDist < CANCEL_DEADZONE_PX) return;

    const power = Math.min(1, (pullDist - CANCEL_DEADZONE_PX) / (MAX_PULL_PX - CANCEL_DEADZONE_PX));
    engine.shoot(pullX, pullY, power);
    syncHud();
  }

  function onPointerCancel(e) {
    if (e && e.pointerId !== undefined && e.pointerId !== activePointerId) return;
    cancelActiveInput();
  }

  function onKeyDown(e) {
    if (destroyed) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target;
    const isFormControl =
      t &&
      (t.tagName === "INPUT" ||
        t.tagName === "TEXTAREA" ||
        t.tagName === "SELECT" ||
        t.isContentEditable);
    if (isFormControl) return;
    const isUiBtn =
      t &&
      (t.tagName === "BUTTON" ||
        (typeof t.closest === "function" && t.closest("[data-ui-control]")));
    if (isUiBtn && e.code !== "Escape") return;

    if (e.code === "KeyR") {
      if (e.repeat) return;
      e.preventDefault();
      restartGame();
      return;
    }
    if (e.code === "Escape") {
      if (e.repeat) return;
      e.preventDefault();
      exitToHub();
      return;
    }
    if (engine.state !== "aim") return;
    if (AIM_KEYS.has(e.code)) {
      e.preventDefault();
      audio?.unlock?.();
      kbActive = true;
      if (e.code === "Space" || e.code === "Enter") {
        if (e.repeat) return;
        engine.shoot(Math.cos(kbAngle), Math.sin(kbAngle), kbPower);
        syncHud();
      } else {
        keysDown.add(e.code);
      }
    }
  }

  function onKeyUp(e) {
    if (destroyed) return;
    keysDown.delete(e.code);
  }

  let cachedFeltGrad = null;
  let cachedFeltComfort = null;

  function drawTable(comfort) {
    // Background
    ctx.fillStyle = comfort ? "#0d1321" : "#070b16";
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Outer rail frame (y = 168..592, strictly >= 166)
    const rx = TABLE_X - RAIL_THICKNESS;
    const ry = TABLE_Y - RAIL_THICKNESS;
    const rw = TABLE_W + RAIL_THICKNESS * 2;
    const rh = TABLE_H + RAIL_THICKNESS * 2;

    ctx.fillStyle = comfort ? "#1b2538" : "#162036";
    ctx.beginPath();
    ctx.roundRect(rx, ry, rw, rh, 18);
    ctx.fill();

    ctx.strokeStyle = comfort ? "rgba(94, 212, 198, 0.42)" : "rgba(0, 245, 212, 0.55)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Inner felt surface (cached per comfortMode)
    if (!cachedFeltGrad || cachedFeltComfort !== comfort) {
      const g = ctx.createLinearGradient(TABLE_X, TABLE_Y, TABLE_RIGHT, TABLE_BOTTOM);
      if (comfort) {
        g.addColorStop(0, "#102835");
        g.addColorStop(1, "#0d1f2b");
      } else {
        g.addColorStop(0, "#0b2e3d");
        g.addColorStop(0.5, "#0a2533");
        g.addColorStop(1, "#081c28");
      }
      cachedFeltGrad = g;
      cachedFeltComfort = comfort;
    }
    ctx.fillStyle = cachedFeltGrad;
    ctx.beginPath();
    ctx.roundRect(TABLE_X, TABLE_Y, TABLE_W, TABLE_H, 8);
    ctx.fill();

    // Subtle baulk line & rack spot markings
    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(TABLE_X + 12, TABLE_Y + TABLE_H * 0.76);
    ctx.lineTo(TABLE_RIGHT - 12, TABLE_Y + TABLE_H * 0.76);
    ctx.stroke();

    ctx.fillStyle = "rgba(0, 245, 212, 0.22)";
    ctx.beginPath();
    ctx.arc(TABLE_X + TABLE_W * 0.5, TABLE_Y + TABLE_H * 0.30, 3, 0, Math.PI * 2);
    ctx.fill();

    // Inner cushion neon trim
    ctx.strokeStyle = comfort ? "rgba(78, 205, 196, 0.32)" : "rgba(0, 245, 212, 0.42)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(TABLE_X, TABLE_Y, TABLE_W, TABLE_H, 8);
    ctx.stroke();

    // 6 pockets
    for (let i = 0; i < POCKETS.length; i++) {
      const pk = POCKETS[i];
      ctx.fillStyle = "#030712";
      ctx.beginPath();
      ctx.arc(pk.x, pk.y, pk.r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = comfort ? "rgba(216, 180, 104, 0.45)" : "rgba(251, 191, 36, 0.65)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pk.x, pk.y, pk.r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawAimGuide(comfort) {
    if (engine.state !== "aim" || !engine.ballActive[CUE_INDEX]) return;

    let dirX = 0;
    let dirY = 0;
    let power = 0;
    let active = false;

    if (dragging) {
      const pullX = dragStartX - dragCurrX;
      const pullY = dragStartY - dragCurrY;
      const dist = Math.hypot(pullX, pullY);
      if (dist >= CANCEL_DEADZONE_PX) {
        dirX = pullX / dist;
        dirY = pullY / dist;
        power = Math.min(1, (dist - CANCEL_DEADZONE_PX) / (MAX_PULL_PX - CANCEL_DEADZONE_PX));
        active = true;
      }
    } else if (kbActive) {
      dirX = Math.cos(kbAngle);
      dirY = Math.sin(kbAngle);
      power = kbPower;
      active = true;
    }

    const cx = engine.ballX[CUE_INDEX];
    const cy = engine.ballY[CUE_INDEX];

    if (!active) {
      // Subtle pulsing ring around cue ball to invite drag (zero text needed, zero string GC)
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 4.2);
      ctx.globalAlpha = comfort ? 0.28 + pulse * 0.22 : 0.35 + pulse * 0.35;
      ctx.strokeStyle = comfort ? "#4ecdc4" : "#00f5d4";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, BALL_R + 5 + pulse * 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      return;
    }

    const preview = engine.computeAimPreview(dirX, dirY);

    // 1. Primary dashed trajectory from cue ball to ghost impact point
    if (preview.valid) {
      ctx.save();
      ctx.setLineDash(DASH_AIM);
      ctx.strokeStyle = comfort ? "rgba(238, 242, 246, 0.55)" : "rgba(248, 250, 252, 0.72)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(preview.ghostX, preview.ghostY);
      ctx.stroke();

      // Ghost ball outline at impact point
      ctx.setLineDash(DASH_SOLID);
      ctx.strokeStyle = comfort ? "rgba(238, 242, 246, 0.45)" : "rgba(0, 245, 212, 0.65)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(preview.ghostX, preview.ghostY, BALL_R, 0, Math.PI * 2);
      ctx.stroke();

      // Target ball cut direction OR cushion reflection segment
      if (preview.hitBallIndex >= 1) {
        const tx = engine.ballX[preview.hitBallIndex];
        const ty = engine.ballY[preview.hitBallIndex];
        const guideLen = 68 + power * 42;
        ctx.strokeStyle = comfort ? "rgba(216, 180, 104, 0.78)" : "rgba(251, 191, 36, 0.92)";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx + preview.targetDirX * guideLen, ty + preview.targetDirY * guideLen);
        ctx.stroke();
      } else {
        const bounceLen = 44 + power * 28;
        ctx.strokeStyle = comfort ? "rgba(107, 174, 214, 0.5)" : "rgba(56, 189, 248, 0.65)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(preview.ghostX, preview.ghostY);
        ctx.lineTo(
          preview.ghostX + preview.reflectDirX * bounceLen,
          preview.ghostY + preview.reflectDirY * bounceLen
        );
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Cue stick pull-back visual + power meter ring
    const stickGap = BALL_R + 8 + power * 36;
    const stickLen = 78;
    const sx1 = cx - dirX * stickGap;
    const sy1 = cy - dirY * stickGap;
    const sx2 = cx - dirX * (stickGap + stickLen);
    const sy2 = cy - dirY * (stickGap + stickLen);

    ctx.lineCap = "round";
    ctx.strokeStyle = comfort ? "#cbd5e1" : "#f8fafc";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(sx1, sy1);
    ctx.lineTo(sx2, sy2);
    ctx.stroke();

    // Neon tip highlight
    ctx.strokeStyle = power > 0.75 ? "#fb7185" : power > 0.4 ? "#fbbf24" : "#00f5d4";
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(sx1, sy1);
    ctx.lineTo(sx1 - dirX * 10, sy1 - dirY * 10);
    ctx.stroke();

    // Power arc around cue ball
    ctx.strokeStyle = power > 0.75 ? "#fb7185" : power > 0.4 ? "#fbbf24" : "#00f5d4";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, BALL_R + 7, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * power);
    ctx.stroke();
  }

  function drawBalls(comfort) {
    const palette = comfort ? BALL_COLORS_COMFORT : BALL_COLORS_VIVID;

    for (let i = 0; i < MAX_BALLS; i++) {
      if (!engine.ballActive[i]) continue;
      const x = engine.ballX[i];
      const y = engine.ballY[i];
      const color = palette[engine.ballColor[i]] || palette[1];

      // Subtle ground shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
      ctx.beginPath();
      ctx.arc(x + 2, y + 3, BALL_R, 0, Math.PI * 2);
      ctx.fill();

      // Main sphere body
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, BALL_R, 0, Math.PI * 2);
      ctx.fill();

      // Specular highlight for crisp 3D tactile readability
      ctx.fillStyle = "rgba(255, 255, 255, 0.42)";
      ctx.beginPath();
      ctx.arc(x - BALL_R * 0.3, y - BALL_R * 0.32, BALL_R * 0.32, 0, Math.PI * 2);
      ctx.fill();

      // Cue ball subtle inner ring
      if (i === CUE_INDEX) {
        ctx.strokeStyle = comfort ? "rgba(78, 205, 196, 0.55)" : "rgba(0, 245, 212, 0.75)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y, BALL_R - 1, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  function drawBanner() {
    if (bannerTimer <= 0 || !bannerText) return;
    const alpha = Math.min(1, bannerTimer * 2.2);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = "800 18px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(7, 11, 22, 0.78)";
    ctx.beginPath();
    ctx.roundRect(WORLD_W * 0.5 - 92, 134, 184, 30, 15);
    ctx.fill();
    ctx.fillStyle = bannerColor;
    ctx.fillText(bannerText, WORLD_W * 0.5, 149);
    ctx.restore();
  }

  let rafId = 0;
  let lastTime = performance.now();
  let destroyed = false;

  function frame(now) {
    if (destroyed) return;

    const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += rawDt;

    // Keyboard fine aim update
    if (engine.state === "aim" && keysDown.size > 0) {
      const turnSpeed = 1.9;
      if (keysDown.has("ArrowLeft") || keysDown.has("KeyA")) kbAngle -= turnSpeed * rawDt;
      if (keysDown.has("ArrowRight") || keysDown.has("KeyD")) kbAngle += turnSpeed * rawDt;
      if (keysDown.has("ArrowUp") || keysDown.has("KeyW")) kbPower = Math.min(1, kbPower + 0.85 * rawDt);
      if (keysDown.has("ArrowDown") || keysDown.has("KeyS")) kbPower = Math.max(0.1, kbPower - 0.85 * rawDt);
    }

    const comfort = Boolean(getSettings?.().comfortMode);
    feel.step(rawDt, comfort);

    if (feel.hitStopSec <= 0) {
      engine.step(rawDt);
      processEngineEvents(now);
    }

    if (bannerTimer > 0) {
      bannerTimer = Math.max(0, bannerTimer - rawDt);
    }

    // Render
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = comfort ? "#0d1321" : "#070b16";
    ctx.fillRect(0, 0, canvas.width / dpr, canvas.height / dpr);

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    ctx.translate(feel.shakeX, feel.shakeY);
    drawTable(comfort);
    drawAimGuide(comfort);
    drawBalls(comfort);
    feel.render(ctx);
    drawBanner();

    ctx.restore();
    rafId = requestAnimationFrame(frame);
  }

  function onBackClick() {
    audio?.unlock?.();
    audio?.playUiClick?.(520);
    exitToHub();
  }

  function onOverExitClick() {
    audio?.unlock?.();
    audio?.playUiClick?.(520);
    exitToHub();
  }

  // Bind listeners (Test 59 zero-pressure: blur cancels active drag/keys without popping pause modal)
  backBtn.addEventListener("click", onBackClick);
  resetBtn.addEventListener("click", restartGame);
  retryBtn.addEventListener("click", restartGame);
  overExitBtn.addEventListener("click", onOverExitClick);

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("lostpointercapture", onPointerCancel);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerCancel);
  window.addEventListener("blur", cancelActiveInput);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("resize", resize);

  resize();
  syncHud(true);
  rafId = requestAnimationFrame(frame);

  return function destroy() {
    if (destroyed) return;
    destroyed = true;
    cancelAnimationFrame(rafId);
    rafId = 0;
    cancelActiveInput();
    feel.reset();
    backBtn.removeEventListener("click", onBackClick);
    resetBtn.removeEventListener("click", restartGame);
    retryBtn.removeEventListener("click", restartGame);
    overExitBtn.removeEventListener("click", onOverExitClick);
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("lostpointercapture", onPointerCancel);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerCancel);
    window.removeEventListener("blur", cancelActiveInput);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("resize", resize);
    cachedFeltGrad = null;
    cachedFeltComfort = null;
    canvasRect = null;
    container.innerHTML = "";
  };
}
