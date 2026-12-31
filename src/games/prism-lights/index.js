/**
 * Dream 2.0 — PRISM LIGHTS Cartridge (5x5 Neon Lights Out Puzzle)
 * Zero external dependencies, 360x640 portrait logical layout (BOARD_Y = 204 >= 166),
 * 58x58px WCAG 2.2 AAA tiles, pointerdown + cross ghost preview, dual-coded
 * solid-diamond ON vs hollow-dot OFF emblems + comfortMode palette, pentatonic
 * ascending chimes, full keyboard cursor parity, and strict Test 59 zero-pressure compliance.
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  GRID_SIZE,
  TILE_COUNT,
  CELL_SIZE,
  CELL_GAP,
  BOARD_SPAN,
  BOARD_X,
  BOARD_Y,
  TOGGLE_MASKS,
  STATUS_PLAYING,
  STATUS_CLEARED,
  EVT_TOGGLE,
  EVT_CLEAR,
  EVT_RESET_LEVEL,
  PrismLightsEngine,
} from "./engine.js";

const PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
const CHORD_CLEAR = [60, 64, 67, 72];
const CHORD_PAR = [64, 67, 71, 76];

const VIVID_THEME = {
  bgTop: "#070c1b",
  bgBottom: "#101932",
  boardBg: "rgba(11, 18, 36, 0.92)",
  boardBorder: "rgba(56, 189, 248, 0.34)",
  offFill: "#111a30",
  offStroke: "rgba(148, 163, 184, 0.24)",
  offEmblem: "rgba(148, 163, 184, 0.34)",
  onFill: "#22d3ee",
  onLight: "#a5f3fc",
  onDark: "#0e7490",
  onStroke: "#67e8f9",
  onEmblem: "#083344",
  previewStroke: "rgba(251, 191, 36, 0.85)",
  previewFill: "rgba(251, 191, 36, 0.14)",
  cursorStroke: "#f8fafc",
  panelBg: "rgba(15, 23, 42, 0.84)",
  panelBorder: "rgba(148, 163, 184, 0.24)",
  label: "#94a3b8",
  value: "#f8fafc",
  accent: "#38bdf8",
  gold: "#fbbf24",
};

const COMFORT_THEME = {
  bgTop: "#131722",
  bgBottom: "#1b2131",
  boardBg: "rgba(21, 27, 41, 0.94)",
  boardBorder: "rgba(148, 163, 184, 0.28)",
  offFill: "#1c2436",
  offStroke: "rgba(148, 163, 184, 0.22)",
  offEmblem: "rgba(148, 163, 184, 0.32)",
  onFill: "#5aa9bd",
  onLight: "#9bd0de",
  onDark: "#316878",
  onStroke: "#8ec5d4",
  onEmblem: "#0f2933",
  previewStroke: "rgba(201, 168, 83, 0.8)",
  previewFill: "rgba(201, 168, 83, 0.12)",
  cursorStroke: "#e2e8f0",
  panelBg: "rgba(24, 30, 44, 0.88)",
  panelBorder: "rgba(148, 163, 184, 0.2)",
  label: "#94a3b8",
  value: "#e2e8f0",
  accent: "#7dd3fc",
  gold: "#c9a853",
};

function drawRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export function mountPrismLights(container, { audio, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.className = "game-stage prism-lights-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
  canvas.style.touchAction = "none";
  container.appendChild(canvas);
  const ctx = canvas.getContext("2d");

  const initialBest = loadState().records["prism-lights"]?.bestScore || 0;

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <button class="pill-btn" data-ui-control="1" id="plBackBtn" aria-label="返回大廳">← 大廳</button>
    <div class="bd-score-box" aria-live="polite">
      <div class="bd-score-val" id="plScore">0</div>
      <div class="bd-stems">
        <span class="on" id="plLevel">關卡 1</span>
        <span class="on" id="plMoves">步數 0 / 目標 1</span>
        <span class="on" id="plBest">最佳 ${initialBest.toLocaleString()}</span>
      </div>
    </div>
    <button class="pill-btn" data-ui-control="1" id="plResetBtn" aria-label="重置本關">↻</button>
  `;
  container.appendChild(hud);

  const scoreEl = hud.querySelector("#plScore");
  const levelEl = hud.querySelector("#plLevel");
  const movesEl = hud.querySelector("#plMoves");
  const bestEl = hud.querySelector("#plBest");
  const backBtn = hud.querySelector("#plBackBtn");
  const resetBtn = hud.querySelector("#plResetBtn");

  const feel = new FeelKit();
  const engine = new PrismLightsEngine({
    seed: (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0,
  });

  let bestScore = initialBest;
  let destroyed = false;
  let rafId = 0;
  let lastFrameMs = 0;

  let viewW = WORLD_W;
  let viewH = WORLD_H;
  let dpr = 1;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;

  // Cached HUD state
  let lastHudScore = -1;
  let lastHudLevel = -1;
  let lastHudMoves = -1;
  let lastHudPar = -1;
  let lastHudBest = -1;

  // Interaction preview & feedback state
  let activePointerId = null;
  let previewIdx = -1;
  let cursorIdx = 12;
  let keyboardActive = false;
  let bannerText = "";
  let bannerSub = "";
  let bannerTimer = 0;

  function resize() {
    const rect = container.getBoundingClientRect();
    viewW = Math.max(320, rect.width || window.innerWidth || WORLD_W);
    viewH = Math.max(480, rect.height || window.innerHeight || WORLD_H);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = `${viewW}px`;
    canvas.style.height = `${viewH}px`;

    scale = Math.min(viewW / WORLD_W, viewH / WORLD_H);
    offsetX = (viewW - WORLD_W * scale) * 0.5;
    offsetY = (viewH - WORLD_H * scale) * 0.5;
  }

  function clientToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const wx = (clientX - rect.left - offsetX) / scale;
    const wy = (clientY - rect.top - offsetY) / scale;
    return { wx, wy };
  }

  function syncHud(force = false) {
    if (force || engine.score !== lastHudScore) {
      lastHudScore = engine.score;
      scoreEl.textContent = engine.score.toLocaleString();
    }
    if (force || engine.level !== lastHudLevel) {
      lastHudLevel = engine.level;
      levelEl.textContent = `關卡 ${engine.level}`;
    }
    if (force || engine.moves !== lastHudMoves || engine.par !== lastHudPar) {
      lastHudMoves = engine.moves;
      lastHudPar = engine.par;
      movesEl.textContent = `步數 ${engine.moves} / 目標 ${engine.par}`;
    }
    const displayBest = Math.max(bestScore, engine.score);
    if (force || displayBest !== lastHudBest) {
      lastHudBest = displayBest;
      bestEl.textContent = `最佳 ${displayBest.toLocaleString()}`;
    }
  }

  function persistScore() {
    if (engine.score <= 0) return;
    const prevBest = bestScore;
    const res = recordGameResult("prism-lights", {
      score: engine.score,
      combo: engine.bestStreak,
      rank: engine.getRank(),
    });
    if (res?.record?.bestScore > bestScore) {
      bestScore = res.record.bestScore;
    }
    onScoreSaved?.(res);
    if (engine.score > prevBest && prevBest > 0) {
      audio?.playNewBestFanfare?.();
    }
  }

  function handleEngineEvents() {
    const comfort = Boolean(getSettings?.().comfortMode);
    for (let i = 0; i < engine.evtCount; i++) {
      const type = engine.evtType[i];
      const idx = engine.evtIdx[i];
      const val = engine.evtVal[i];

      if (type === EVT_TOGGLE) {
        const pt = engine.getTileCenter(idx);
        const progress = Math.max(0, Math.min(PENTATONIC.length - 1, Math.floor(((TILE_COUNT - val) / TILE_COUNT) * PENTATONIC.length)));
        const midi = PENTATONIC[progress];
        audio?.playLead?.(0, midi, 0.11, comfort ? 0.12 : 0.16);
        feel.spawnBurst(pt.x, pt.y, comfort ? 4 : 8, comfort ? "#7dd3fc" : "#22d3ee", 50, 140, 3.5, comfort);
        feel.spawnRing(pt.x, pt.y, 8, comfort ? 28 : 42, comfort ? "#9bd0de" : "#67e8f9", 0.28, 3, comfort);
        feel.vibrate?.(8, comfort);
      } else if (type === EVT_CLEAR) {
        const pt = engine.getTileCenter(idx >= 0 ? idx : 12);
        const isPar = engine.lastClearWasPar;
        audio?.playChord?.(0, isPar ? CHORD_PAR : CHORD_CLEAR, 0.38, comfort ? 0.14 : 0.2, true);
        feel.spawnBurst(BOARD_X + BOARD_SPAN * 0.5, BOARD_Y + BOARD_SPAN * 0.5, comfort ? 10 : 18, isPar ? "#fbbf24" : "#22d3ee", 70, 220, 4, comfort);
        feel.spawnRing(pt.x, pt.y, 12, comfort ? 60 : 96, isPar ? "#fbbf24" : "#38bdf8", 0.36, 4, comfort);
        feel.addShake(0.34, comfort);
        feel.vibrate?.(isPar ? 22 : 14, comfort);
        bannerText = isPar ? "完美達成目標！" : "全滅過關！";
        bannerSub = isPar && engine.parStreak >= 2
          ? `+${val} 分・連勝 ×${engine.parStreak}`
          : `+${val} 分`;
        bannerTimer = 0.72;
        persistScore();
      } else if (type === EVT_RESET_LEVEL) {
        audio?.playUiClick?.(420);
      }
    }
    engine.clearEvents();
  }

  let cachedBgGrad = null;
  let cachedBgComfort = null;
  let cachedBgH = -1;

  function render() {
    const comfort = Boolean(getSettings?.().comfortMode);
    const theme = comfort ? COMFORT_THEME : VIVID_THEME;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Full canvas backdrop (cached per viewport height & comfortMode)
    if (!cachedBgGrad || cachedBgComfort !== comfort || cachedBgH !== viewH) {
      const g = ctx.createLinearGradient(0, 0, 0, viewH);
      g.addColorStop(0, theme.bgTop);
      g.addColorStop(1, theme.bgBottom);
      cachedBgGrad = g;
      cachedBgComfort = comfort;
      cachedBgH = viewH;
    }
    ctx.fillStyle = cachedBgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    // Logical 360x640 transform with feel shake
    const shakeX = feel.shakeX || 0;
    const shakeY = feel.shakeY || 0;
    ctx.translate(offsetX + shakeX * scale, offsetY + shakeY * scale);
    ctx.scale(scale, scale);

    // 1. Board outer frame (y = 204..518, strictly >= SAFE_TOP 166)
    ctx.fillStyle = theme.boardBg;
    drawRoundRect(ctx, BOARD_X - 10, BOARD_Y - 10, BOARD_SPAN + 20, BOARD_SPAN + 20, 16);
    ctx.fill();
    ctx.strokeStyle = theme.boardBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Active + cross preview mask (pointerdown or keyboard cursor)
    const activePreviewIdx = previewIdx >= 0 ? previewIdx : (keyboardActive ? cursorIdx : -1);
    const previewMask = activePreviewIdx >= 0 && engine.status === STATUS_PLAYING
      ? TOGGLE_MASKS[activePreviewIdx]
      : 0;

    // 2. Render 5x5 dual-coded tiles (58x58px each)
    const stride = CELL_SIZE + CELL_GAP;
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const idx = r * GRID_SIZE + c;
        const lit = engine.isLit(idx);
        const anim = engine.flipAnim[idx];
        const inPreview = ((previewMask >>> idx) & 1) === 1;
        const isCursor = keyboardActive && idx === cursorIdx && engine.status === STATUS_PLAYING;

        const baseX = BOARD_X + c * stride;
        const baseY = BOARD_Y + r * stride;
        const scaleBump = anim > 0 ? 1 - Math.sin(anim * Math.PI) * 0.1 : 1;
        const sz = CELL_SIZE * scaleBump;
        const x = baseX + (CELL_SIZE - sz) * 0.5;
        const y = baseY + (CELL_SIZE - sz) * 0.5;
        const cx = baseX + CELL_SIZE * 0.5;
        const cy = baseY + CELL_SIZE * 0.5;

        // Tile body
        ctx.fillStyle = lit ? theme.onFill : theme.offFill;
        drawRoundRect(ctx, x, y, sz, sz, 11);
        ctx.fill();

        if (lit) {
          // Subtle inner top bevel for depth
          ctx.fillStyle = theme.onLight;
          drawRoundRect(ctx, x + 5, y + 3, sz - 10, 4, 2);
          ctx.fill();
          ctx.fillStyle = theme.onDark;
          drawRoundRect(ctx, x + 5, y + sz - 7, sz - 10, 4, 2);
          ctx.fill();
        }

        // Border
        ctx.strokeStyle = lit ? theme.onStroke : theme.offStroke;
        ctx.lineWidth = lit ? 1.8 : 1.2;
        drawRoundRect(ctx, x, y, sz, sz, 11);
        ctx.stroke();

        // Dual-coded inner emblem (solid diamond for ON, hollow ring for OFF)
        if (lit) {
          const d = 10 * scaleBump;
          ctx.fillStyle = theme.onEmblem;
          ctx.beginPath();
          ctx.moveTo(cx, cy - d);
          ctx.lineTo(cx + d, cy);
          ctx.lineTo(cx, cy + d);
          ctx.lineTo(cx - d, cy);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.strokeStyle = theme.offEmblem;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(cx, cy, 6.5 * scaleBump, 0, Math.PI * 2);
          ctx.stroke();
        }

        // + Cross ghost preview highlight on pointerdown / keyboard focus
        if (inPreview) {
          ctx.fillStyle = theme.previewFill;
          drawRoundRect(ctx, x + 1, y + 1, sz - 2, sz - 2, 10);
          ctx.fill();
          ctx.strokeStyle = theme.previewStroke;
          ctx.lineWidth = 2;
          drawRoundRect(ctx, x + 1, y + 1, sz - 2, sz - 2, 10);
          ctx.stroke();
        }

        if (isCursor) {
          ctx.strokeStyle = theme.cursorStroke;
          ctx.lineWidth = 2.2;
          drawRoundRect(ctx, x - 2, y - 2, sz + 4, sz + 4, 12);
          ctx.stroke();
        }
      }
    }

    // 3. Bottom compact status pill (y = 544..602)
    const pillY = 544;
    ctx.fillStyle = theme.panelBg;
    ctx.strokeStyle = theme.panelBorder;
    ctx.lineWidth = 1.2;
    drawRoundRect(ctx, BOARD_X - 10, pillY, BOARD_SPAN + 20, 56, 14);
    ctx.fill();
    ctx.stroke();

    const litCount = engine.getLitCount();
    ctx.textAlign = "center";
    ctx.fillStyle = litCount === 0 ? theme.gold : theme.value;
    ctx.font = "700 13px system-ui, -apple-system, sans-serif";
    const statusLine = litCount === 0
      ? "全部熄滅・準備進入下一關"
      : `剩餘亮燈 ${litCount} 格  •  目標 ${engine.par} 步`;
    ctx.fillText(statusLine, WORLD_W * 0.5, pillY + 24);

    ctx.fillStyle = theme.label;
    ctx.font = "600 11px system-ui, -apple-system, sans-serif";
    const hintLine = engine.parStreak >= 2
      ? `完美目標連勝 ×${engine.parStreak}  •  點擊或方向鍵＋空白鍵翻轉`
      : "點擊任一格翻轉十字  •  全部熄滅即過關";
    ctx.fillText(hintLine, WORLD_W * 0.5, pillY + 43);

    // 4. FeelKit particles & rings
    feel.render(ctx);

    // 5. Level clear celebratory toast
    if (bannerTimer > 0 && bannerText) {
      const alpha = Math.min(1, bannerTimer * 3);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "rgba(8, 13, 29, 0.86)";
      drawRoundRect(ctx, 54, BOARD_Y + 114, 252, 76, 16);
      ctx.fill();
      ctx.strokeStyle = engine.lastClearWasPar ? theme.gold : theme.accent;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillStyle = engine.lastClearWasPar ? theme.gold : theme.value;
      ctx.font = "800 18px system-ui, -apple-system, sans-serif";
      ctx.fillText(bannerText, WORLD_W * 0.5, BOARD_Y + 146);

      ctx.fillStyle = theme.value;
      ctx.font = "700 13px system-ui, -apple-system, sans-serif";
      ctx.fillText(bannerSub, WORLD_W * 0.5, BOARD_Y + 172);
      ctx.restore();
    }

    ctx.restore();
  }

  function tick(nowMs) {
    if (destroyed) return;
    rafId = requestAnimationFrame(tick);

    if (lastFrameMs === 0) {
      lastFrameMs = nowMs;
      render();
      return;
    }

    const dt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    engine.step(dt);
    feel.step(dt, Boolean(getSettings?.().comfortMode));
    if (bannerTimer > 0) bannerTimer = Math.max(0, bannerTimer - dt);

    syncHud(false);
    render();
  }

  function onPointerDown(e) {
    if (e.target?.closest?.('[data-ui-control="1"]')) return;
    if (engine.status !== STATUS_PLAYING) return;
    if (activePointerId !== null) return;

    e.preventDefault();
    audio?.unlock?.();
    keyboardActive = false;
    activePointerId = e.pointerId;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (_) {
      // Ignore synthetic events without active pointer capture
    }

    const { wx, wy } = clientToWorld(e.clientX, e.clientY);
    previewIdx = engine.hitTest(wx, wy);
  }

  function onPointerMove(e) {
    if (activePointerId === null || e.pointerId !== activePointerId) return;
    if (engine.status !== STATUS_PLAYING) return;
    e.preventDefault();
    const { wx, wy } = clientToWorld(e.clientX, e.clientY);
    previewIdx = engine.hitTest(wx, wy);
  }

  function endPointer(e, cancelled) {
    if (activePointerId === null || e.pointerId !== activePointerId) return;
    try {
      if (canvas.hasPointerCapture?.(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    } catch (_) {
      // Ignore release errors
    }

    const { wx, wy } = clientToWorld(e.clientX, e.clientY);
    const releaseIdx = engine.hitTest(wx, wy);
    activePointerId = null;
    previewIdx = -1;

    if (cancelled || engine.status !== STATUS_PLAYING) return;
    if (releaseIdx >= 0) {
      engine.toggle(releaseIdx);
      handleEngineEvents();
      syncHud(false);
    }
  }

  function onPointerUp(e) {
    endPointer(e, false);
  }

  function onPointerCancel(e) {
    endPointer(e, true);
  }

  function onLostPointerCapture(e) {
    endPointer(e, true);
  }

  function onKeyDown(e) {
    const code = e.code;
    if (
      code === "ArrowUp" ||
      code === "ArrowDown" ||
      code === "ArrowLeft" ||
      code === "ArrowRight" ||
      code === "Space"
    ) {
      e.preventDefault();
    }

    audio?.unlock?.();

    const r = Math.floor(cursorIdx / GRID_SIZE);
    const c = cursorIdx % GRID_SIZE;

    if (code === "ArrowUp" || code === "KeyW") {
      keyboardActive = true;
      cursorIdx = ((r + GRID_SIZE - 1) % GRID_SIZE) * GRID_SIZE + c;
    } else if (code === "ArrowDown" || code === "KeyS") {
      keyboardActive = true;
      cursorIdx = ((r + 1) % GRID_SIZE) * GRID_SIZE + c;
    } else if (code === "ArrowLeft" || code === "KeyA") {
      keyboardActive = true;
      cursorIdx = r * GRID_SIZE + ((c + GRID_SIZE - 1) % GRID_SIZE);
    } else if (code === "ArrowRight" || code === "KeyD") {
      keyboardActive = true;
      cursorIdx = r * GRID_SIZE + ((c + 1) % GRID_SIZE);
    } else if (code === "Space" || code === "Enter") {
      if (!e.repeat && engine.status === STATUS_PLAYING) {
        keyboardActive = true;
        engine.toggle(cursorIdx);
        handleEngineEvents();
        syncHud(false);
      }
    } else if (code === "KeyR") {
      if (!e.repeat && engine.status === STATUS_PLAYING) {
        engine.restartLevel();
        handleEngineEvents();
        syncHud(true);
      }
    }
  }

  backBtn.addEventListener("click", () => {
    backBtn.blur();
    audio?.playUiClick?.(420);
    persistScore();
    onExit?.();
  });

  resetBtn.addEventListener("click", () => {
    resetBtn.blur();
    if (engine.status === STATUS_PLAYING) {
      engine.restartLevel();
      handleEngineEvents();
      syncHud(true);
    }
  });

  canvas.addEventListener("pointerdown", onPointerDown, { passive: false });
  canvas.addEventListener("pointermove", onPointerMove, { passive: false });
  canvas.addEventListener("pointerup", onPointerUp, { passive: false });
  canvas.addEventListener("pointercancel", onPointerCancel, { passive: false });
  canvas.addEventListener("lostpointercapture", onLostPointerCapture);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("resize", resize);

  resize();
  syncHud(true);
  rafId = requestAnimationFrame(tick);

  return function unmountPrismLights() {
    destroyed = true;
    cancelAnimationFrame(rafId);
    persistScore();
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointercancel", onPointerCancel);
    canvas.removeEventListener("lostpointercapture", onLostPointerCapture);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("resize", resize);
    cachedBgGrad = null;
    container.innerHTML = "";
  };
}
