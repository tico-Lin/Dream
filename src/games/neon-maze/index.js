import { FeelKit } from "../../core/feel-kit.js";
import { loadState, recordGameResult } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  COLS,
  ROWS,
  CELL_SIZE,
  BOARD_W,
  BOARD_H,
  BOARD_X,
  BOARD_Y,
  DIR_UP,
  DIR_RIGHT,
  DIR_DOWN,
  DIR_LEFT,
  TILE_WALL,
  TILE_GATE,
  PELLET_DOT,
  PELLET_POWER,
  GHOST_COUNT,
  GHOST_FRIGHT,
  GHOST_EATEN,
  EVT_DOT,
  EVT_POWER,
  EVT_GHOST_EATEN,
  EVT_PLAYER_HIT,
  EVT_STAGE_CLEAR,
  EVT_GAME_OVER,
  DIFFICULTY_STANDARD,
  DIFFICULTY_LABELS,
  NeonMazeEngine,
} from "./engine.js";

const SWIPE_THRESHOLD_PX = 18;
const DIAGONAL_DEADZONE_PX = 4;
const RESUME_GUARD_MS = 180;

// Pentatonic MIDI sequence for escalating dot chomps
const DOT_NOTES = [60, 62, 64, 67, 69, 72, 74, 76];
const CHORD_POWER = [55, 62, 67, 71];
const CHORD_CLEAR = [60, 64, 67, 72, 76];
const CHORD_OVER = [57, 60, 63];

const GHOST_COLORS_VIVID = ["#fb7185", "#e879f9", "#fbbf24"];
const GHOST_COLORS_COMFORT = ["#d68693", "#c48cc9", "#d6b576"];

export function mountNeonMaze(container, { audio, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.style.position = "relative";
  container.style.overflow = "hidden";
  container.style.touchAction = "none";

  const canvas = document.createElement("canvas");
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.display = "block";
  canvas.style.touchAction = "none";
  container.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  const engine = new NeonMazeEngine(DIFFICULTY_STANDARD);
  const feel = new FeelKit();

  let bestScore = loadState().records["neon-maze"]?.bestScore || 0;

  // Compact top HUD (<= 2 quick controls, y < 166 safe zone)
  const hud = document.createElement("div");
  hud.style.cssText =
    "position:absolute;top:0;left:0;right:0;z-index:5;padding:12px 14px 8px;display:flex;flex-direction:column;gap:8px;pointer-events:none;";
  hud.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;pointer-events:auto;">
      <button type="button" data-ui-control="1" id="nmBackBtn" class="ghost-btn" style="min-height:44px;min-width:44px;padding:0 12px;">← 大廳</button>
      <div style="display:flex;gap:12px;align-items:baseline;font-variant-numeric:tabular-nums;">
        <div style="text-align:center;">
          <div style="font-size:10px;opacity:0.65;letter-spacing:0.08em;">分數</div>
          <div id="nmScore" style="font-size:18px;font-weight:800;color:#00f5d4;">0</div>
        </div>
        <div style="text-align:center;">
          <div style="font-size:10px;opacity:0.65;letter-spacing:0.08em;">關卡</div>
          <div id="nmStage" style="font-size:16px;font-weight:800;color:#f8fafc;">1</div>
        </div>
        <div style="text-align:center;">
          <div style="font-size:10px;opacity:0.65;letter-spacing:0.08em;">生命</div>
          <div id="nmLives" style="font-size:15px;font-weight:800;color:#fb7185;">♥♥♥</div>
        </div>
      </div>
      <div id="stageQuickControls" style="display:flex;gap:6px;">
        <button type="button" data-ui-control="1" id="nmDiffBtn" class="ghost-btn" style="min-height:44px;padding:0 10px;font-size:12px;">標準</button>
        <button type="button" data-ui-control="1" id="nmPauseBtn" class="ghost-btn" aria-label="暫停" style="min-height:44px;min-width:44px;padding:0 10px;">⏸</button>
      </div>
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;opacity:0.75;padding:0 4px;">
      <span id="nmBest">最佳 ${bestScore.toLocaleString()}</span>
      <span id="nmCombo">連吃 0</span>
    </div>
  `;
  container.appendChild(hud);

  // Pause & Results overlay
  const overlay = document.createElement("div");
  overlay.className = "hidden";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "nmOvTitle");
  overlay.style.cssText =
    "position:absolute;inset:0;z-index:10;background:rgba(7,12,24,0.84);display:flex;align-items:center;justify-content:center;padding:20px;";
  overlay.innerHTML = `
    <div style="width:min(310px,92%);background:#11192c;border:1px solid rgba(0,245,212,0.35);border-radius:18px;padding:20px;text-align:center;color:#f8fafc;">
      <div id="nmOvTitle" style="font-size:20px;font-weight:800;margin-bottom:6px;">遊戲暫停</div>
      <div id="nmOvSub" style="font-size:13px;opacity:0.8;margin-bottom:16px;">準備好隨時繼續</div>
      <div style="display:flex;gap:10px;justify-content:center;">
        <button type="button" data-ui-control="1" id="nmPrimaryBtn" class="primary-btn" style="min-height:44px;flex:1;">繼續</button>
        <button type="button" data-ui-control="1" id="nmRestartBtn" class="ghost-btn" style="min-height:44px;flex:1;">重來</button>
      </div>
    </div>
  `;
  container.appendChild(overlay);

  const backBtn = hud.querySelector("#nmBackBtn");
  const diffBtn = hud.querySelector("#nmDiffBtn");
  const pauseBtn = hud.querySelector("#nmPauseBtn");
  const scoreEl = hud.querySelector("#nmScore");
  const stageEl = hud.querySelector("#nmStage");
  const livesEl = hud.querySelector("#nmLives");
  const bestEl = hud.querySelector("#nmBest");
  const comboEl = hud.querySelector("#nmCombo");
  const ovTitle = overlay.querySelector("#nmOvTitle");
  const ovSub = overlay.querySelector("#nmOvSub");
  const primaryBtn = overlay.querySelector("#nmPrimaryBtn");
  const restartBtn = overlay.querySelector("#nmRestartBtn");

  let viewW = WORLD_W;
  let viewH = WORLD_H;
  let dpr = 1;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;

  let destroyed = false;
  let rafId = 0;
  let lastFrameMs = 0;
  let resumeGuardUntilMs = 0;
  let activePointerId = -1;
  let swipeOriginX = 0;
  let swipeOriginY = 0;

  // Cached HUD values to avoid redundant DOM writes
  let lastScore = -1;
  let lastStage = -1;
  let lastLives = -1;
  let lastCombo = -1;

  // Cached background gradient
  let cachedBgGrad = null;
  let cachedBgComfort = null;
  let cachedBgH = 0;

  function resize() {
    const rect = container.getBoundingClientRect();
    viewW = Math.max(320, rect.width || WORLD_W);
    viewH = Math.max(480, rect.height || WORLD_H);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    scale = Math.min(viewW / WORLD_W, viewH / WORLD_H);
    offsetX = (viewW - WORLD_W * scale) * 0.5;
    offsetY = (viewH - WORLD_H * scale) * 0.5;
  }

  function clearPointer() {
    activePointerId = -1;
  }

  function updateHud() {
    if (engine.score !== lastScore) {
      lastScore = engine.score;
      scoreEl.textContent = engine.score.toLocaleString();
    }
    if (engine.stage !== lastStage) {
      lastStage = engine.stage;
      stageEl.textContent = String(engine.stage);
    }
    if (engine.lives !== lastLives) {
      lastLives = engine.lives;
      livesEl.textContent = "♥".repeat(Math.max(0, engine.lives)) || "—";
    }
    if (engine.combo !== lastCombo) {
      lastCombo = engine.combo;
      comboEl.textContent = `連吃 ${engine.combo}`;
    }
  }

  function showPauseOverlay() {
    ovTitle.textContent = "遊戲暫停";
    ovSub.textContent = `第 ${engine.stage} 關 · ${DIFFICULTY_LABELS[engine.difficulty]}節奏`;
    primaryBtn.textContent = "繼續";
    primaryBtn.style.display = "";
    overlay.classList.remove("hidden");
    primaryBtn?.focus?.();
  }

  function showGameOverOverlay(summary, isNewBest) {
    ovTitle.textContent = isNewBest ? "★ 新紀錄達成！" : "本局結束";
    ovSub.textContent = `得分 ${summary.score.toLocaleString()} · ${summary.rank} 級 · 最高連吃 ${summary.combo}`;
    primaryBtn.style.display = "none";
    overlay.classList.remove("hidden");
    restartBtn?.focus?.();
  }

  function setPaused(flag) {
    if (engine.gameOver) return;
    if (flag === engine.paused) return;
    engine.setPaused(flag);
    clearPointer();
    if (flag) {
      pauseBtn.textContent = "▶";
      showPauseOverlay();
    } else {
      pauseBtn.textContent = "⏸";
      overlay.classList.add("hidden");
      resumeGuardUntilMs = performance.now() + RESUME_GUARD_MS;
      lastFrameMs = 0;
    }
  }

  function startNewRun() {
    engine.reset();
    feel.reset();
    clearPointer();
    overlay.classList.add("hidden");
    pauseBtn.textContent = "⏸";
    resumeGuardUntilMs = performance.now() + RESUME_GUARD_MS;
    lastFrameMs = 0;
    lastScore = -1;
    lastStage = -1;
    lastLives = -1;
    lastCombo = -1;
    updateHud();
  }

  function processEvents() {
    const comfort = Boolean(getSettings().comfortMode);
    const gainScale = comfort ? 0.65 : 1.0;

    for (let i = 0; i < engine.evtCount; i++) {
      const t = engine.evtType[i];
      const ex = engine.evtX[i];
      const ey = engine.evtY[i];
      const val = engine.evtVal[i];

      if (t === EVT_DOT) {
        const midi = DOT_NOTES[val % DOT_NOTES.length];
        audio?.playLead?.(0, midi, 0.06, 0.14 * gainScale);
        feel.spawnBurst(ex, ey, comfort ? 3 : 5, comfort ? "#96cec4" : "#ffd166", 28, 70, 2.2, comfort);
      } else if (t === EVT_POWER) {
        audio?.playChord?.(0, CHORD_POWER, 0.28, 0.2 * gainScale, true);
        feel.spawnRing(ex, ey, 8, 44, comfort ? "#7cb5d2" : "#00f5d4", 0.34, 2.5, comfort);
        feel.addShake(0.28, comfort);
      } else if (t === EVT_GHOST_EATEN) {
        const midi = 69 + Math.min(12, engine.frightChain * 3);
        audio?.playLead?.(0, midi, 0.16, 0.26 * gainScale, true);
        feel.spawnBurst(ex, ey, comfort ? 8 : 16, "#38bdf8", 60, 170, 3.2, comfort);
        feel.spawnRing(ex, ey, 6, 48, "#38bdf8", 0.32, 2.5, comfort);
        feel.triggerHitStop(0.045, comfort);
        feel.addShake(0.38, comfort);
      } else if (t === EVT_PLAYER_HIT) {
        audio?.playBass?.(0, 40, 0.28, 0.24 * gainScale);
        feel.spawnBurst(ex, ey, comfort ? 8 : 14, "#fb7185", 50, 140, 3.0, comfort);
        feel.addShake(0.55, comfort);
      } else if (t === EVT_STAGE_CLEAR) {
        audio?.playChord?.(0, CHORD_CLEAR, 0.48, 0.22 * gainScale, true);
        feel.spawnRing(WORLD_W * 0.5, BOARD_Y + BOARD_H * 0.5, 16, 130, "#00f5d4", 0.5, 3, comfort);
      } else if (t === EVT_GAME_OVER) {
        const summary = engine.getSummary();
        const saved = recordGameResult("neon-maze", {
          score: summary.score,
          combo: summary.combo,
          rank: summary.rank,
        });
        bestScore = saved?.record?.bestScore ?? Math.max(bestScore, summary.score);
        bestEl.textContent = `最佳 ${bestScore.toLocaleString()}`;
        if (saved?.isNewBest) {
          audio?.playNewBestFanfare?.();
        } else {
          audio?.playChord?.(0, CHORD_OVER, 0.42, 0.18 * gainScale);
        }
        if (onScoreSaved) onScoreSaved(saved);
        showGameOverOverlay(summary, Boolean(saved?.isNewBest));
      }
    }
    engine.clearEvents();
  }

  function submitDir(dir) {
    if (destroyed || engine.gameOver || engine.paused) return;
    if (performance.now() < resumeGuardUntilMs) return;
    audio?.unlock?.();
    engine.queueDirection(dir);
  }

  // Continuous single-finger L-swipe (origin resets on every turn)
  function onPointerDown(e) {
    if (destroyed) return;
    if (e.target && e.target.closest && e.target.closest("[data-ui-control]")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (engine.gameOver || engine.paused) return;
    if (performance.now() < resumeGuardUntilMs) return;
    if (activePointerId !== -1) return;
    if (e.cancelable) e.preventDefault();
    audio?.unlock?.();
    activePointerId = e.pointerId;
    swipeOriginX = e.clientX;
    swipeOriginY = e.clientY;
    if (typeof canvas.setPointerCapture === "function") {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {}
    }
  }

  function onPointerMove(e) {
    if (destroyed || e.pointerId !== activePointerId) return;
    const dx = e.clientX - swipeOriginX;
    const dy = e.clientY - swipeOriginY;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    if (Math.max(ax, ay) < SWIPE_THRESHOLD_PX) return;
    if (Math.abs(ax - ay) < DIAGONAL_DEADZONE_PX) return;
    if (ax > ay) {
      submitDir(dx > 0 ? DIR_RIGHT : DIR_LEFT);
    } else {
      submitDir(dy > 0 ? DIR_DOWN : DIR_UP);
    }
    swipeOriginX = e.clientX;
    swipeOriginY = e.clientY;
  }

  function onPointerEnd(e) {
    if (!e || e.pointerId === activePointerId) clearPointer();
  }

  function onKeyDown(e) {
    if (destroyed || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    const tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (e.code === "Escape" || e.code === "KeyP") {
      if (!engine.gameOver && !engine.waitingForInput) {
        e.preventDefault();
        setPaused(!engine.paused);
      }
      return;
    }
    if (engine.gameOver || engine.paused || tag === "BUTTON") return;
    let dir = -1;
    if (e.code === "ArrowUp" || e.code === "KeyW") dir = DIR_UP;
    else if (e.code === "ArrowRight" || e.code === "KeyD") dir = DIR_RIGHT;
    else if (e.code === "ArrowDown" || e.code === "KeyS") dir = DIR_DOWN;
    else if (e.code === "ArrowLeft" || e.code === "KeyA") dir = DIR_LEFT;
    if (dir !== -1) {
      e.preventDefault();
      submitDir(dir);
    }
  }

  // Test 58 real-time arcade lifecycle: idempotent auto-pause, never auto-resume on focus
  function onVisibilityChange() {
    if (document.hidden && !engine.waitingForInput && !engine.gameOver) {
      setPaused(true);
    }
  }

  function onWindowBlur() {
    clearPointer();
    if (!engine.waitingForInput && !engine.gameOver) {
      setPaused(true);
    }
  }

  function render() {
    const comfort = Boolean(getSettings().comfortMode);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (!cachedBgGrad || cachedBgComfort !== comfort || cachedBgH !== viewH) {
      cachedBgComfort = comfort;
      cachedBgH = viewH;
      const g = ctx.createLinearGradient(0, 0, 0, viewH);
      if (comfort) {
        g.addColorStop(0, "#10161e");
        g.addColorStop(1, "#16202a");
      } else {
        g.addColorStop(0, "#090f1d");
        g.addColorStop(1, "#10182f");
      }
      cachedBgGrad = g;
    }
    ctx.fillStyle = cachedBgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.setTransform(
      dpr * scale,
      0,
      0,
      dpr * scale,
      dpr * (offsetX + feel.shakeX),
      dpr * (offsetY + feel.shakeY)
    );

    // Maze backdrop
    ctx.fillStyle = comfort ? "#131b26" : "#0b1224";
    ctx.fillRect(BOARD_X, BOARD_Y, BOARD_W, BOARD_H);

    // Draw walls & ghost gate
    const wallFill = comfort ? "#24354a" : "#1c2d52";
    const wallStroke = comfort ? "#5c83a8" : "#38bdf8";
    ctx.lineWidth = 1.5;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const t = engine.tiles[r * COLS + c];
        const x = BOARD_X + c * CELL_SIZE;
        const y = BOARD_Y + r * CELL_SIZE;
        if (t === TILE_WALL) {
          ctx.fillStyle = wallFill;
          ctx.fillRect(x + 2, y + 2, CELL_SIZE - 4, CELL_SIZE - 4);
          ctx.strokeStyle = wallStroke;
          ctx.strokeRect(x + 2.5, y + 2.5, CELL_SIZE - 5, CELL_SIZE - 5);
        } else if (t === TILE_GATE) {
          ctx.fillStyle = comfort ? "#c48cc9" : "#f472b6";
          ctx.fillRect(x + 2, y + CELL_SIZE * 0.42, CELL_SIZE - 4, 4);
        }
      }
    }

    // Draw dots & corner power orbs (dual-coded circle vs diamond)
    const dotColor = comfort ? "#d9c27a" : "#ffd166";
    const powerPulse = comfort ? 1.0 : 1.0 + Math.sin(engine.elapsedSec * 5.0) * 0.14;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const p = engine.pellets[r * COLS + c];
        if (p === 0) continue;
        const cx = BOARD_X + (c + 0.5) * CELL_SIZE;
        const cy = BOARD_Y + (r + 0.5) * CELL_SIZE;
        if (p === PELLET_DOT) {
          ctx.fillStyle = dotColor;
          ctx.beginPath();
          ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
          ctx.fill();
        } else if (p === PELLET_POWER) {
          const rad = 7.2 * powerPulse;
          ctx.fillStyle = comfort ? "#7cb5d2" : "#00f5d4";
          ctx.beginPath();
          ctx.moveTo(cx, cy - rad);
          ctx.lineTo(cx + rad, cy);
          ctx.lineTo(cx, cy + rad);
          ctx.lineTo(cx - rad, cy);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = "#f8fafc";
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
      }
    }

    // Draw 3 geometric Neon Ghosts (Diamond / Triangle / Square; hollow dashed cyan when Frightened)
    const gColors = comfort ? GHOST_COLORS_COMFORT : GHOST_COLORS_VIVID;
    for (let i = 0; i < GHOST_COUNT; i++) {
      const gx = BOARD_X + (engine.ghostX[i] + 0.5) * CELL_SIZE;
      const gy = BOARD_Y + (engine.ghostY[i] + 0.5) * CELL_SIZE;
      const st = engine.ghostState[i];
      const rad = CELL_SIZE * 0.39;

      if (st === GHOST_EATEN) {
        // Eyes returning to center
        ctx.fillStyle = "#f8fafc";
        ctx.beginPath();
        ctx.arc(gx - 3.5, gy, 2.5, 0, Math.PI * 2);
        ctx.arc(gx + 3.5, gy, 2.5, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }

      const isFright = st === GHOST_FRIGHT;
      ctx.save();
      ctx.translate(gx, gy);
      if (isFright) {
        const ending = engine.frightTimer < 1.8;
        ctx.strokeStyle = ending && !comfort && Math.sin(engine.elapsedSec * 12) > 0 ? "#f8fafc" : "#38bdf8";
        ctx.fillStyle = "rgba(56, 189, 248, 0.22)";
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(0, 0, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.fillStyle = gColors[i];
        ctx.beginPath();
        if (i === 0) {
          // Chaser: Diamond
          ctx.moveTo(0, -rad);
          ctx.lineTo(rad, 0);
          ctx.lineTo(0, rad);
          ctx.lineTo(-rad, 0);
          ctx.closePath();
        } else if (i === 1) {
          // Ambusher: Triangle
          ctx.moveTo(0, -rad);
          ctx.lineTo(rad, rad * 0.85);
          ctx.lineTo(-rad, rad * 0.85);
          ctx.closePath();
        } else {
          // Patrol: Rounded Square
          ctx.rect(-rad * 0.82, -rad * 0.82, rad * 1.64, rad * 1.64);
        }
        ctx.fill();
      }
      // Crisp eyes
      ctx.fillStyle = "#0b1224";
      ctx.beginPath();
      ctx.arc(-3.2, -1.5, 2.0, 0, Math.PI * 2);
      ctx.arc(3.2, -1.5, 2.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Draw Player (Neon Cyan classic chomp wedge)
    const px = BOARD_X + (engine.playerX + 0.5) * CELL_SIZE;
    const py = BOARD_Y + (engine.playerY + 0.5) * CELL_SIZE;
    const pRad = CELL_SIZE * 0.42;
    const mouth = 0.14 + Math.abs(Math.sin(engine.mouthPhase)) * 0.42;
    let faceAngle = 0;
    if (engine.playerDir === DIR_DOWN) faceAngle = Math.PI * 0.5;
    else if (engine.playerDir === DIR_LEFT) faceAngle = Math.PI;
    else if (engine.playerDir === DIR_UP) faceAngle = -Math.PI * 0.5;

    ctx.save();
    if (engine.invulnTimer > 0) {
      ctx.globalAlpha = comfort ? 0.65 : 0.7 + 0.3 * Math.sin(engine.invulnTimer * 12);
    }
    ctx.fillStyle = comfort ? "#78c7ba" : "#00f5d4";
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.arc(px, py, pRad, faceAngle + mouth, faceAngle + Math.PI * 2 - mouth);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Waiting-for-input directional visual cue (zero-text onboarding)
    if (engine.waitingForInput) {
      ctx.font = "700 13px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.fillStyle = comfort ? "rgba(217,194,122,0.9)" : "rgba(0,245,212,0.95)";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("◂ 滑動或方向鍵出發 ▸", WORLD_W * 0.5, BOARD_Y + BOARD_H + 28);
    } else if (engine.frightTimer > 0) {
      // Power-orb remaining bar
      const barW = 140;
      const ratio = Math.min(1, engine.frightTimer / 7.0);
      ctx.fillStyle = "rgba(148,163,184,0.22)";
      ctx.fillRect((WORLD_W - barW) * 0.5, BOARD_Y + BOARD_H + 22, barW, 6);
      ctx.fillStyle = comfort ? "#7cb5d2" : "#38bdf8";
      ctx.fillRect((WORLD_W - barW) * 0.5, BOARD_Y + BOARD_H + 22, barW * ratio, 6);
    } else {
      ctx.font = "600 12px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.fillStyle = "rgba(148,163,184,0.68)";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("連續滑動轉角預輸入 · 吃菱形光球反擊", WORLD_W * 0.5, BOARD_Y + BOARD_H + 28);
    }

    feel.render(ctx);
  }

  function frame(nowMs) {
    if (destroyed) return;
    if (!lastFrameMs) lastFrameMs = nowMs;
    const rawDt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;
    const comfort = Boolean(getSettings().comfortMode);

    if (!engine.paused && !engine.gameOver) {
      const stepDt = feel.hitStopSec > 0 ? 0 : rawDt;
      engine.step(stepDt);
      processEvents();
    }
    feel.step(rawDt, comfort);
    updateHud();
    render();
    rafId = requestAnimationFrame(frame);
  }

  backBtn.addEventListener("click", (e) => {
    if (e.detail > 0) backBtn.blur?.();
    audio?.playUiClick?.(520);
    onExit();
  });

  diffBtn.addEventListener("click", (e) => {
    if (e.detail > 0) diffBtn.blur?.();
    audio?.playUiClick?.(620);
    const nextDiff = (engine.difficulty + 1) % 3;
    engine.setDifficulty(nextDiff);
    diffBtn.textContent = DIFFICULTY_LABELS[nextDiff];
    startNewRun();
  });

  pauseBtn.addEventListener("click", (e) => {
    if (e.detail > 0) pauseBtn.blur?.();
    audio?.playUiClick?.(560);
    if (!engine.gameOver && !engine.waitingForInput) {
      setPaused(!engine.paused);
    }
  });

  primaryBtn.addEventListener("click", (e) => {
    if (e.detail > 0) primaryBtn.blur?.();
    audio?.playUiClick?.(660);
    setPaused(false);
  });

  restartBtn.addEventListener("click", (e) => {
    if (e.detail > 0) restartBtn.blur?.();
    audio?.playUiClick?.(600);
    startNewRun();
  });

  window.addEventListener("resize", resize);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("blur", onWindowBlur);
  document.addEventListener("visibilitychange", onVisibilityChange);
  canvas.addEventListener("pointerdown", onPointerDown, { passive: false });
  canvas.addEventListener("pointermove", onPointerMove, { passive: false });
  canvas.addEventListener("pointerup", onPointerEnd);
  canvas.addEventListener("pointercancel", onPointerEnd);

  resize();
  updateHud();
  rafId = requestAnimationFrame(frame);

  return {
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", onWindowBlur);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerEnd);
      canvas.removeEventListener("pointercancel", onPointerEnd);
      container.innerHTML = "";
    },
  };
}
