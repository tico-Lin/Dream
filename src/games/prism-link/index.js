/**
 * Dream 2.0 — PRISM LINK Cartridge (Zero-Pressure 6x6 Onnect Laser-Link Puzzle)
 * Zero external dependencies, portrait-optimized 360x640 logical arena (BOARD_TOP = 204 >= 166 safe zone),
 * 50x50px playable tiles (WCAG 2.2 AAA >= 44px) with 30px outer perimeter laser-turn channels,
 * 9 dual-coded geometric glyphs + high-contrast colors, deterministic dailySeed support,
 * comfortMode low-glare palette + 0.78 audio gain, zero-GC sparks/buttons/pointer cache,
 * <= 2-turn neon laser beam sweep + split-throttle turn-mapped pentatonic harmonics,
 * automatic deadlock-free reshuffle, desktop Arrow/WASD + Space/Enter + H/R + Escape parity,
 * and strict Test 59 zero-pressure turn-based compliance (NEVER pops pause modals on focus loss).
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  PLAY_N,
  CELL_SIZE,
  BOARD_LEFT,
  BOARD_TOP,
  HINT_BTN,
  SHUFFLE_BTN,
  EVT_SELECT,
  EVT_DESELECT,
  EVT_MATCH,
  EVT_MISMATCH,
  EVT_AUTO_SHUFFLE,
  EVT_MANUAL_SHUFFLE,
  EVT_WAVE_CLEAR,
  EVT_HINT,
  PrismLinkEngine,
} from "./engine.js";

// A-minor pentatonic for crisp glass-prism resonance
const PENTATONIC = [69, 72, 74, 76, 79, 81, 84, 86, 88];
const CHORD_CLEAR = [69, 72, 76, 81];
const AUDIO_THROTTLE_MS = 45;
const ACTION_BTNS = Object.freeze([
  { b: HINT_BTN, label: "提示配對 (H)" },
  { b: SHUFFLE_BTN, label: "重新排列 (R)" },
]);

const VIVID_TILE_COLORS = [
  "",
  "#fbbf24", // 1: Circle (Amber)
  "#22d3ee", // 2: Square (Cyan)
  "#34d399", // 3: Triangle (Emerald)
  "#f472b6", // 4: Diamond (Pink)
  "#a78bfa", // 5: Cross (Violet)
  "#fb7185", // 6: Hexagon (Coral)
  "#38bdf8", // 7: Ring (Sky)
  "#a3e635", // 8: Hourglass (Lime)
  "#fb923c", // 9: Star (Orange)
];

const COMFORT_TILE_COLORS = [
  "",
  "#c9ad63",
  "#62aec7",
  "#64ad90",
  "#b8799b",
  "#9284bf",
  "#c47884",
  "#73a4c2",
  "#8fb36b",
  "#c48d62",
];

const VIVID_THEME = {
  bgTop: "#070c1a",
  bgBottom: "#101b33",
  boardBg: "rgba(15, 23, 42, 0.86)",
  boardBorder: "rgba(56, 189, 248, 0.34)",
  tileBg: "rgba(24, 34, 56, 0.94)",
  tileBorder: "rgba(148, 163, 184, 0.24)",
  selectStroke: "#fde047",
  hintStroke: "#34d399",
  beamOuter: "#22d3ee",
  beamCore: "#ffffff",
  btnBg: "rgba(30, 41, 59, 0.9)",
  btnBorder: "rgba(56, 189, 248, 0.42)",
  textMain: "#f8fafc",
  textSub: "rgba(203, 213, 225, 0.84)",
  cursorStroke: "rgba(253, 224, 71, 0.7)",
};

const COMFORT_THEME = {
  bgTop: "#131722",
  bgBottom: "#1b2231",
  boardBg: "rgba(24, 31, 46, 0.9)",
  boardBorder: "rgba(148, 163, 184, 0.3)",
  tileBg: "rgba(31, 40, 58, 0.94)",
  tileBorder: "rgba(148, 163, 184, 0.22)",
  selectStroke: "#d6be6b",
  hintStroke: "#64ad90",
  beamOuter: "#62aec7",
  beamCore: "#e2e8f0",
  btnBg: "rgba(30, 41, 59, 0.82)",
  btnBorder: "rgba(148, 163, 184, 0.36)",
  textMain: "#e2e8f0",
  textSub: "rgba(203, 213, 225, 0.72)",
  cursorStroke: "rgba(214, 190, 107, 0.65)",
};

function drawGlyph(ctx, kind, cx, cy, r, color, comfort) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.6;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  if (kind === 1) {
    // Solid circle + inner dot cutout
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.76, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = comfort ? "#1b2231" : "#0f172a";
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 2) {
    // Hollow rounded square
    const s = r * 1.32;
    ctx.strokeRect(cx - s * 0.5, cy - s * 0.5, s, s);
  } else if (kind === 3) {
    // Solid triangle
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.82);
    ctx.lineTo(cx + r * 0.8, cy + r * 0.68);
    ctx.lineTo(cx - r * 0.8, cy + r * 0.68);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 4) {
    // Hollow diamond + center dot
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.86);
    ctx.lineTo(cx + r * 0.82, cy);
    ctx.lineTo(cx, cy + r * 0.86);
    ctx.lineTo(cx - r * 0.82, cy);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 5) {
    // Plus / Cross
    const arm = r * 0.78;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - arm, cy);
    ctx.lineTo(cx + arm, cy);
    ctx.moveTo(cx, cy - arm);
    ctx.lineTo(cx, cy + arm);
    ctx.stroke();
  } else if (kind === 6) {
    // Hexagon
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const px = cx + Math.cos(a) * r * 0.82;
      const py = cy + Math.sin(a) * r * 0.82;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  } else if (kind === 7) {
    // Double concentric ring
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.36, 0, Math.PI * 2);
    ctx.stroke();
  } else if (kind === 8) {
    // Hourglass
    const w = r * 0.72;
    const h = r * 0.78;
    ctx.beginPath();
    ctx.moveTo(cx - w, cy - h);
    ctx.lineTo(cx + w, cy - h);
    ctx.lineTo(cx - w, cy + h);
    ctx.lineTo(cx + w, cy + h);
    ctx.closePath();
    ctx.stroke();
  } else if (kind === 9) {
    // 4-point Star
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const rad = i % 2 === 0 ? r * 0.88 : r * 0.34;
      const a = (Math.PI / 4) * i - Math.PI / 2;
      const px = cx + Math.cos(a) * rad;
      const py = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }
}

export function mountPrismLink(container, { audio, getSettings, onExit, onScoreSaved, dailySeed = null }) {
  container.innerHTML = "";
  container.className = "bd-stage";

  const hasDailySeed = dailySeed != null && Number.isFinite(Number(dailySeed));
  const dailyBaseSeed = hasDailySeed ? (Number(dailySeed) >>> 0) : 0;

  function resolveRunSeed() {
    if (hasDailySeed) {
      return (((dailyBaseSeed ^ 0x517cc1b7) >>> 0) || 1);
    }
    return (((Date.now() & 0xfffffff) ^ 0x47a9c1) >>> 0) || 0x47a9c1;
  }

  const canvas = document.createElement("canvas");
  canvas.className = "bd-canvas";
  canvas.style.touchAction = "none";
  canvas.setAttribute("aria-label", "霓虹連連看 PRISM LINK 遊戲舞台");
  container.appendChild(canvas);

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <div class="bd-hud-left">
      <button type="button" class="bd-btn-icon" data-action="exit" data-ui-control="1" aria-label="返回大廳">←</button>
      <div class="bd-stat">
        <span class="bd-label">波次</span>
        <strong class="bd-val" data-field="wave">1</strong>
      </div>
    </div>
    <div class="bd-hud-center">
      <div class="bd-stat">
        <span class="bd-label">分數</span>
        <strong class="bd-val" data-field="score">0</strong>
      </div>
      <div class="bd-stat">
        <span class="bd-label">剩餘</span>
        <strong class="bd-val" data-field="rem">18對</strong>
      </div>
    </div>
    <div class="bd-hud-right">
      <div class="bd-stat">
        <span class="bd-label">最高</span>
        <strong class="bd-val" data-field="best">0</strong>
      </div>
    </div>
  `;
  container.appendChild(hud);

  const waveEl = hud.querySelector('[data-field="wave"]');
  const scoreEl = hud.querySelector('[data-field="score"]');
  const remEl = hud.querySelector('[data-field="rem"]');
  const bestEl = hud.querySelector('[data-field="best"]');

  const ctx = canvas.getContext("2d");
  const feel = new FeelKit();

  const saved = loadState().records?.["prism-link"];
  let bestScore = Math.max(0, Number(saved?.bestScore || 0));

  const engine = new PrismLinkEngine(resolveRunSeed());

  // Zero-GC active laser beam buffer (copied from engine.pathX/Y on match)
  const beamX = new Float32Array(8);
  const beamY = new Float32Array(8);
  let beamLen = 0;
  let beamTimer = 0;

  // Zero-GC match sparks
  const MAX_SPARKS = 24;
  const spX = new Float32Array(MAX_SPARKS);
  const spY = new Float32Array(MAX_SPARKS);
  const spVx = new Float32Array(MAX_SPARKS);
  const spVy = new Float32Array(MAX_SPARKS);
  const spLife = new Float32Array(MAX_SPARKS);
  let spCursor = 0;

  let dpr = 1;
  let viewW = WORLD_W;
  let viewH = WORLD_H;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let canvasRect = null;
  let bgGrad = null;
  let bgGradComfort = null;

  const tmpPt = { x: 0, y: 0 };

  let activePointerId = -1;
  let lastClickAudioMs = 0;
  let lastMatchAudioMs = 0;
  let lastPersistedScore = 0;
  let hintTimer = 0;
  let bannerText = "";
  let bannerTimer = 0;
  let keyboardActive = false;

  let lastWaveText = "";
  let lastScoreText = "";
  let lastRemText = "";
  let lastBestText = "";

  let rafId = 0;
  let lastTs = 0;
  let destroyed = false;

  function spawnSparks(x, y, count) {
    for (let i = 0; i < count; i++) {
      const idx = spCursor;
      spCursor = (spCursor + 1) % MAX_SPARKS;
      const ang = (Math.PI * 2 * i) / count + (idx & 3) * 0.23;
      const spd = 75 + ((idx * 29) % 100);
      spX[idx] = x;
      spY[idx] = y;
      spVx[idx] = Math.cos(ang) * spd;
      spVy[idx] = Math.sin(ang) * spd;
      spLife[idx] = 0.28;
    }
  }

  function syncHud() {
    const wTxt = `${engine.wave}`;
    const sTxt = `${engine.score}`;
    const rTxt = `${engine.remaining >> 1}對`;
    const bTxt = `${Math.max(bestScore, engine.score)}`;

    if (wTxt !== lastWaveText) {
      waveEl.textContent = wTxt;
      lastWaveText = wTxt;
    }
    if (sTxt !== lastScoreText) {
      scoreEl.textContent = sTxt;
      lastScoreText = sTxt;
    }
    if (rTxt !== lastRemText) {
      remEl.textContent = rTxt;
      lastRemText = rTxt;
    }
    if (bTxt !== lastBestText) {
      bestEl.textContent = bTxt;
      lastBestText = bTxt;
    }
  }

  function persistScore() {
    if (engine.score <= 0 || engine.score <= lastPersistedScore) return false;
    lastPersistedScore = engine.score;
    const prevBest = bestScore;
    const updated = recordGameResult("prism-link", {
      score: engine.score,
      combo: engine.bestCombo,
      rank: engine.getRank(),
      accuracy: engine.getAccuracy(),
    });
    const isNewBest = Boolean(updated?.isNewBest || engine.score > prevBest);
    bestScore = Math.max(bestScore, Number(updated?.record?.bestScore || 0), engine.score);
    if (typeof onScoreSaved === "function") {
      onScoreSaved(updated, isNewBest);
    }
    return isNewBest;
  }

  function processEvents(nowMs) {
    const comfort = Boolean(getSettings?.()?.comfortMode);
    const audioNow = audio?.currentTime ?? audio?.ctx?.currentTime ?? 0;
    const gainScale = comfort ? 0.78 : 1;

    for (let i = 0; i < engine.eventCount; i++) {
      const evt = engine.events[i];
      if (evt === EVT_SELECT || evt === EVT_DESELECT) {
        if (nowMs - lastClickAudioMs >= AUDIO_THROTTLE_MS) {
          lastClickAudioMs = nowMs;
          audio?.playUiClick?.(evt === EVT_SELECT ? 680 : 480);
        }
      } else if (evt === EVT_MATCH) {
        // Copy laser path to render buffer
        beamLen = engine.pathLen;
        for (let k = 0; k < beamLen; k++) {
          beamX[k] = engine.cellCenterX(engine.pathX[k]);
          beamY[k] = engine.cellCenterY(engine.pathY[k]);
        }
        beamTimer = 0.22;
        hintTimer = 0;

        if (beamLen >= 2) {
          spawnSparks(beamX[0], beamY[0], 6);
          spawnSparks(beamX[beamLen - 1], beamY[beamLen - 1], 6);
        }

        if (nowMs - lastMatchAudioMs >= AUDIO_THROTTLE_MS) {
          lastMatchAudioMs = nowMs;
          const noteIdx = Math.min(engine.combo - 1, PENTATONIC.length - 1);
          const baseMidi = PENTATONIC[Math.max(0, noteIdx)];
          audio?.playLead?.(audioNow, baseMidi, 0.14, 0.18 * gainScale);
          if (engine.lastTurns > 0) {
            audio?.playLead?.(audioNow + 0.035, baseMidi + 7, 0.12, 0.12 * gainScale);
          }
        }
        feel.addShake(0.28, comfort);
      } else if (evt === EVT_MISMATCH) {
        if (nowMs - lastClickAudioMs >= AUDIO_THROTTLE_MS) {
          lastClickAudioMs = nowMs;
          audio?.playUiClick?.(280);
        }
      } else if (evt === EVT_AUTO_SHUFFLE || evt === EVT_MANUAL_SHUFFLE) {
        bannerText = evt === EVT_AUTO_SHUFFLE ? "自動重排 · 新通道開啟" : "已重新排列";
        bannerTimer = 1.1;
        audio?.playLead?.(audioNow, 67, 0.14, 0.14 * gainScale);
      } else if (evt === EVT_WAVE_CLEAR) {
        const isNewBest = persistScore();
        bannerText = isNewBest ? `新紀錄！第 ${engine.wave - 1} 波清空！` : `第 ${engine.wave - 1} 波清空！`;
        bannerTimer = 1.3;
        audio?.playChord?.(audioNow, CHORD_CLEAR, 0.36, 0.18 * gainScale, true);
        feel.addShake(0.45, comfort);
      } else if (evt === EVT_HINT) {
        hintTimer = 1.8;
        audio?.playLead?.(audioNow, 74, 0.1, 0.12 * gainScale);
      }
    }
  }

  function releasePointer() {
    if (activePointerId !== -1) {
      try {
        if (canvas.hasPointerCapture?.(activePointerId)) {
          canvas.releasePointerCapture(activePointerId);
        }
      } catch {
        // Ignore capture release errors
      }
      activePointerId = -1;
    }
  }

  function clientToWorld(clientX, clientY) {
    const rect = canvasRect || (canvasRect = canvas.getBoundingClientRect());
    tmpPt.x = (clientX - rect.left - offsetX) / (scale || 1);
    tmpPt.y = (clientY - rect.top - offsetY) / (scale || 1);
    return tmpPt;
  }

  function hitBtn(wx, wy, btn) {
    return wx >= btn.x && wx <= btn.x + btn.w && wy >= btn.y && wy <= btn.y + btn.h;
  }

  function resize() {
    if (destroyed) return;
    const rect = container.getBoundingClientRect();
    viewW = Math.max(320, rect.width || WORLD_W);
    viewH = Math.max(480, rect.height || WORLD_H);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);

    scale = Math.min(viewW / WORLD_W, viewH / WORLD_H);
    offsetX = (viewW - WORLD_W * scale) * 0.5;
    offsetY = (viewH - WORLD_H * scale) * 0.5;
    canvasRect = canvas.getBoundingClientRect();

    bgGrad = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    bgGrad.addColorStop(0, VIVID_THEME.bgTop);
    bgGrad.addColorStop(1, VIVID_THEME.bgBottom);

    bgGradComfort = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    bgGradComfort.addColorStop(0, COMFORT_THEME.bgTop);
    bgGradComfort.addColorStop(1, COMFORT_THEME.bgBottom);
  }

  function handlePointerDown(e) {
    if (destroyed) return;
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target && e.target.closest?.('[data-ui-control="1"]')) return;
    if (activePointerId !== -1) return;

    activePointerId = e.pointerId;
    keyboardActive = false;
    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore synthetic events
    }

    audio?.unlock?.();
    const pt = clientToWorld(e.clientX, e.clientY);
    const now = performance.now();

    if (hitBtn(pt.x, pt.y, HINT_BTN)) {
      engine.requestHint();
      processEvents(now);
      return;
    }
    if (hitBtn(pt.x, pt.y, SHUFFLE_BTN)) {
      engine.requestManualShuffle();
      processEvents(now);
      syncHud();
      return;
    }

    const gx = Math.floor((pt.x - BOARD_LEFT) / CELL_SIZE) + 1;
    const gy = Math.floor((pt.y - BOARD_TOP) / CELL_SIZE) + 1;
    if (gx >= 1 && gx <= PLAY_N && gy >= 1 && gy <= PLAY_N) {
      engine.selectTile(gx, gy);
      processEvents(now);
      syncHud();
    }
  }

  function handlePointerEnd(e) {
    if (e.pointerId === activePointerId) {
      releasePointer();
    }
  }

  function handleKeyDown(e) {
    if (destroyed) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const target = e.target;
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable)
    ) {
      return;
    }
    const isButtonFocus = target?.tagName === "BUTTON";

    const now = performance.now();
    if (e.code === "Escape") {
      if (e.repeat) return;
      e.preventDefault();
      persistScore();
      onExit?.();
      return;
    }
    if (e.code === "ArrowLeft" || e.code === "KeyA") {
      e.preventDefault();
      keyboardActive = true;
      engine.cursorX = engine.cursorX > 1 ? engine.cursorX - 1 : PLAY_N;
    } else if (e.code === "ArrowRight" || e.code === "KeyD") {
      e.preventDefault();
      keyboardActive = true;
      engine.cursorX = engine.cursorX < PLAY_N ? engine.cursorX + 1 : 1;
    } else if (e.code === "ArrowUp" || e.code === "KeyW") {
      e.preventDefault();
      keyboardActive = true;
      engine.cursorY = engine.cursorY > 1 ? engine.cursorY - 1 : PLAY_N;
    } else if (e.code === "ArrowDown" || e.code === "KeyS") {
      e.preventDefault();
      keyboardActive = true;
      engine.cursorY = engine.cursorY < PLAY_N ? engine.cursorY + 1 : 1;
    } else if (e.code === "Space" || e.code === "Enter") {
      if (e.repeat || isButtonFocus) return;
      e.preventDefault();
      audio?.unlock?.();
      keyboardActive = true;
      engine.selectTile(engine.cursorX, engine.cursorY);
      processEvents(now);
      syncHud();
    } else if (e.code === "KeyH") {
      if (e.repeat) return;
      e.preventDefault();
      audio?.unlock?.();
      engine.requestHint();
      processEvents(now);
    } else if (e.code === "KeyR") {
      if (e.repeat) return;
      e.preventDefault();
      audio?.unlock?.();
      engine.requestManualShuffle();
      processEvents(now);
      syncHud();
    }
  }

  function handleClick(e) {
    const btn = e.target?.closest?.("[data-action]");
    if (!btn) return;
    btn.blur?.();
    const action = btn.getAttribute("data-action");
    if (action === "exit") {
      persistScore();
      onExit?.();
    }
  }

  function render(dt, comfort) {
    const theme = comfort ? COMFORT_THEME : VIVID_THEME;
    const tilePalette = comfort ? COMFORT_TILE_COLORS : VIVID_TILE_COLORS;

    feel.step(dt, comfort);

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = theme.bgTop;
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.translate(offsetX + feel.shakeX * scale, offsetY + feel.shakeY * scale);
    ctx.scale(scale, scale);

    ctx.fillStyle = comfort ? bgGradComfort : bgGrad;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Subtle 6x6 board container
    ctx.fillStyle = theme.boardBg;
    ctx.fillRect(BOARD_LEFT - 4, BOARD_TOP - 4, PLAY_N * CELL_SIZE + 8, PLAY_N * CELL_SIZE + 8);
    ctx.strokeStyle = theme.boardBorder;
    ctx.lineWidth = 2;
    ctx.strokeRect(BOARD_LEFT - 4, BOARD_TOP - 4, PLAY_N * CELL_SIZE + 8, PLAY_N * CELL_SIZE + 8);

    // Render 6x6 playable tiles
    const pad = 3;
    const inner = CELL_SIZE - pad * 2;
    for (let y = 1; y <= PLAY_N; y++) {
      for (let x = 1; x <= PLAY_N; x++) {
        const pos = (y << 3) | x;
        const kind = engine.board[pos];
        if (kind === 0) continue;

        const tx = BOARD_LEFT + (x - 1) * CELL_SIZE + pad;
        const ty = BOARD_TOP + (y - 1) * CELL_SIZE + pad;
        const cx = tx + inner * 0.5;
        const cy = ty + inner * 0.5;
        const isSelected = engine.selectedPos === pos;
        const isHint = hintTimer > 0 && (engine.hintA === pos || engine.hintB === pos);

        ctx.fillStyle = theme.tileBg;
        ctx.fillRect(tx, ty, inner, inner);

        ctx.strokeStyle = isSelected
          ? theme.selectStroke
          : isHint
            ? theme.hintStroke
            : theme.tileBorder;
        ctx.lineWidth = isSelected || isHint ? 3 : 1.5;
        ctx.strokeRect(tx, ty, inner, inner);

        drawGlyph(ctx, kind, cx, cy, 13, tilePalette[kind], comfort);
      }
    }

    // Keyboard focus cursor
    if (keyboardActive) {
      const kx = BOARD_LEFT + (engine.cursorX - 1) * CELL_SIZE + 1;
      const ky = BOARD_TOP + (engine.cursorY - 1) * CELL_SIZE + 1;
      ctx.strokeStyle = theme.cursorStroke;
      ctx.lineWidth = 2;
      ctx.strokeRect(kx, ky, CELL_SIZE - 2, CELL_SIZE - 2);
    }

    // <= 2-turn neon laser beam polyline
    if (beamTimer > 0 && beamLen >= 2) {
      const alpha = Math.min(1, beamTimer / 0.16);
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.globalAlpha = comfort ? alpha * 0.72 : alpha;
      ctx.strokeStyle = theme.beamOuter;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(beamX[0], beamY[0]);
      for (let i = 1; i < beamLen; i++) ctx.lineTo(beamX[i], beamY[i]);
      ctx.stroke();

      ctx.strokeStyle = theme.beamCore;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }

    // Sparks (zero save/restore inside loop)
    const sparkAlphaScale = comfort ? 0.6 : 1;
    ctx.fillStyle = theme.beamOuter;
    for (let i = 0; i < MAX_SPARKS; i++) {
      if (spLife[i] <= 0) continue;
      spLife[i] -= dt;
      spX[i] += spVx[i] * dt;
      spY[i] += spVy[i] * dt;
      const a = Math.max(0, spLife[i] * 3.4);
      ctx.globalAlpha = a * sparkAlphaScale;
      ctx.fillRect(spX[i] - 2.5, spY[i] - 2.5, 5, 5);
    }
    ctx.globalAlpha = 1;

    // Bottom WCAG AAA action buttons (Hint / Shuffle) — hoisted zero-GC ACTION_BTNS
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "600 14px system-ui, -apple-system, sans-serif";
    for (let i = 0; i < ACTION_BTNS.length; i++) {
      const { b, label } = ACTION_BTNS[i];
      ctx.fillStyle = theme.btnBg;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = theme.btnBorder;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = theme.textMain;
      ctx.fillText(label, b.x + b.w * 0.5, b.y + b.h * 0.5);
    }

    // Subtle status banner (auto-shuffle / wave clear / daily seed cue)
    if (bannerTimer > 0 && bannerText) {
      ctx.globalAlpha = Math.min(1, bannerTimer * 2);
      ctx.fillStyle = theme.textMain;
      ctx.font = "700 14px system-ui, -apple-system, sans-serif";
      ctx.fillText(bannerText, WORLD_W * 0.5, BOARD_TOP - 18);
      ctx.globalAlpha = 1;
    } else if (engine.totalMatches === 0) {
      ctx.fillStyle = theme.textSub;
      ctx.font = "600 13px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        hasDailySeed ? "每日同盤 · 點選兩個相同圖騰，≤2 折內連線消除" : "點選兩個相同圖騰，≤2 折內連線消除",
        WORLD_W * 0.5,
        BOARD_TOP - 18
      );
    } else if (hasDailySeed) {
      ctx.fillStyle = theme.textSub;
      ctx.font = "600 12px system-ui, -apple-system, sans-serif";
      ctx.fillText("每日同盤", WORLD_W * 0.5, BOARD_TOP - 18);
    }

    ctx.restore();
  }

  function frame(ts) {
    if (destroyed) return;
    rafId = requestAnimationFrame(frame);
    const dt = lastTs > 0 ? Math.min(0.05, Math.max(0, (ts - lastTs) / 1000)) : 1 / 60;
    lastTs = ts;

    if (beamTimer > 0) beamTimer = Math.max(0, beamTimer - dt);
    if (hintTimer > 0) hintTimer = Math.max(0, hintTimer - dt);
    if (bannerTimer > 0) bannerTimer = Math.max(0, bannerTimer - dt);

    render(dt, Boolean(getSettings?.()?.comfortMode));
  }

  resize();
  syncHud();

  canvas.addEventListener("pointerdown", handlePointerDown);
  canvas.addEventListener("pointerup", handlePointerEnd);
  canvas.addEventListener("pointercancel", handlePointerEnd);
  canvas.addEventListener("lostpointercapture", handlePointerEnd);
  container.addEventListener("click", handleClick);
  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("resize", resize);

  rafId = requestAnimationFrame(frame);

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancelAnimationFrame(rafId);
      releasePointer();
      persistScore();
      canvas.removeEventListener("pointerdown", handlePointerDown);
      canvas.removeEventListener("pointerup", handlePointerEnd);
      canvas.removeEventListener("pointercancel", handlePointerEnd);
      canvas.removeEventListener("lostpointercapture", handlePointerEnd);
      container.removeEventListener("click", handleClick);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", resize);
      feel.reset?.();
      canvasRect = null;
      bgGrad = null;
      bgGradComfort = null;
      container.innerHTML = "";
    },
  };
}
