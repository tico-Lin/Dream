/**
 * Dream 2.0 — PRISM REVERSI Cartridge (Zero-Pressure 6×6 Strategic Othello)
 * Zero external dependencies, 52px × 52px WCAG 2.2 AAA cells (BOARD_Y = 196 >= 166),
 * live legal-move dots with flip-count preview, domino flip-wave animation,
 * colorblind dual-coded discs (Cyan Circle vs Rose Diamond), ascending pentatonic chimes,
 * deterministic dailySeed for solo AI tiers (strictly isolated from Local 2P),
 * keyboard Arrow/WASD + Enter/Space parity, comfortMode low-glare static theme,
 * and strict Test 59 zero-pressure compliance (no visibilitychange/blur pause modals).
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  GRID_SIZE,
  CELL_COUNT,
  CELL_PX,
  BOARD_PX,
  BOARD_X,
  BOARD_Y,
  PLAYER,
  AI,
  STATE_PLAYING,
  STATE_GAME_OVER,
  DIFF_STANDARD,
  DIFF_COUNT,
  EVT_PLAYER_MOVE,
  EVT_AI_MOVE,
  EVT_PASS,
  EVT_WIN,
  EVT_DRAW,
  EVT_LOSE,
  getDifficultyLabel,
  PrismReversiEngine,
} from "./engine.js";

const PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79];
const CHORD_WIN = [60, 64, 67, 72, 76];
const CHORD_DRAW = [60, 64, 67];
const CHORD_LOSE = [57, 60, 64];
const FLIP_LABELS = Object.freeze(
  Array.from({ length: CELL_COUNT + 1 }, (_, n) => `+${n}`)
);

const VIVID_THEME = {
  bgTop: "#060b18",
  bgBottom: "#0f1b35",
  boardBg: "rgba(11, 19, 38, 0.92)",
  boardBorder: "rgba(56, 189, 248, 0.34)",
  gridLine: "rgba(56, 189, 248, 0.16)",
  cursorBorder: "#fbbf24",
  lastMoveBg: "rgba(251, 191, 36, 0.14)",
  legalDot: "rgba(34, 211, 238, 0.62)",
  legalRing: "rgba(34, 211, 238, 0.45)",
  legalHoverBg: "rgba(34, 211, 238, 0.16)",
  legalDotP2: "rgba(251, 113, 133, 0.66)",
  legalRingP2: "rgba(251, 113, 133, 0.48)",
  legalHoverBgP2: "rgba(251, 113, 133, 0.18)",
  pFill: "#22d3ee",
  pEmblem: "#06202a",
  pGlow: "rgba(34, 211, 238, 0.32)",
  aiFill: "#fb7185",
  aiEmblem: "#2d0710",
  aiGlow: "rgba(251, 113, 133, 0.32)",
  barBg: "rgba(15, 23, 42, 0.72)",
  textMain: "#f8fafc",
  textSub: "rgba(203, 213, 225, 0.76)",
};

const COMFORT_THEME = {
  bgTop: "#131824",
  bgBottom: "#1a2232",
  boardBg: "rgba(21, 28, 43, 0.94)",
  boardBorder: "rgba(148, 163, 184, 0.28)",
  gridLine: "rgba(148, 163, 184, 0.16)",
  cursorBorder: "#d9b35f",
  lastMoveBg: "rgba(217, 179, 95, 0.12)",
  legalDot: "rgba(95, 179, 204, 0.52)",
  legalRing: "rgba(95, 179, 204, 0.30)",
  legalHoverBg: "rgba(95, 179, 204, 0.14)",
  legalDotP2: "rgba(217, 123, 138, 0.54)",
  legalRingP2: "rgba(217, 123, 138, 0.32)",
  legalHoverBgP2: "rgba(217, 123, 138, 0.16)",
  pFill: "#5fb3cc",
  pEmblem: "#0f1e26",
  pGlow: "rgba(95, 179, 204, 0.14)",
  aiFill: "#d97b8a",
  aiEmblem: "#261015",
  aiGlow: "rgba(217, 123, 138, 0.14)",
  barBg: "rgba(24, 32, 48, 0.76)",
  textMain: "#e2e8f0",
  textSub: "rgba(203, 213, 225, 0.68)",
};

function computeDailyRunSeed(dailySeed, diff) {
  const base = Math.trunc(dailySeed) >>> 0;
  const salt = Math.imul((diff + 1) | 0, 0x85ebca6b) >>> 0;
  const mixed = Math.imul((base ^ 0x9e3779b1 ^ salt) >>> 0, 0x27d4eb2d) >>> 0;
  return mixed || 1;
}

export function mountPrismReversi(
  container,
  { audio, getSettings, onExit, onScoreSaved, dailySeed = null }
) {
  container.innerHTML = "";
  container.className = "bd-stage";

  const hasDailySeed = typeof dailySeed === "number" && Number.isFinite(dailySeed);

  const canvas = document.createElement("canvas");
  canvas.className = "bd-canvas";
  canvas.style.touchAction = "none";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "星弈翻盤 PRISM REVERSI 6×6 黑白棋舞台");
  container.appendChild(canvas);

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <div class="bd-hud-left">
      <button type="button" class="bd-btn-icon" data-action="exit" data-ui-control="1" aria-label="返回大廳">←</button>
      <div class="bd-stat">
        <span class="bd-label">比數</span>
        <strong class="bd-val" data-field="score">2 : 2</strong>
      </div>
    </div>
    <div class="bd-hud-right">
      <div class="bd-stat">
        <span class="bd-label">最高</span>
        <strong class="bd-val" data-field="best">0</strong>
      </div>
      <button type="button" class="bd-btn-icon" data-action="diff" data-ui-control="1" aria-label="切換模式（輕鬆／標準／挑戰／雙人）">標準</button>
      <button type="button" class="bd-btn-icon" data-action="restart" data-ui-control="1" aria-label="重新開局">↻</button>
    </div>
  `;
  container.appendChild(hud);

  const overlay = document.createElement("div");
  overlay.className = "bd-overlay";
  overlay.hidden = true;
  container.appendChild(overlay);

  const scoreEl = hud.querySelector('[data-field="score"]');
  const bestEl = hud.querySelector('[data-field="best"]');
  const diffBtn = hud.querySelector('[data-action="diff"]');

  const initialState = loadState();
  const initialBest = initialState.records?.["prism-reversi"]?.bestScore || 0;
  const engine = new PrismReversiEngine(initialBest, DIFF_STANDARD);
  const feel = new FeelKit();

  function applyDailySeed(diff) {
    if (!hasDailySeed) return;
    engine.setSeed(computeDailyRunSeed(dailySeed, diff));
  }

  applyDailySeed(DIFF_STANDARD);

  const ctx = canvas.getContext("2d");
  let dpr = Math.min(2, window.devicePixelRatio || 1);
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let canvasRect = null;
  let rafId = 0;
  let bgGrad = null;
  let bgGradH = -1;
  let bgGradComfort = null;
  let lastFrameMs = 0;
  let destroyed = false;
  let resultSaved = false;

  // HUD dirty-check cache (zero per-frame DOM writes)
  let lastHudP = -1;
  let lastHudA = -1;
  let lastHudBest = null;
  let lastHudDiff = -1;

  // Hover & keyboard cursor cell index
  let hoverIdx = -1;
  let cursorIdx = 2 * GRID_SIZE + 1;
  let keyboardActive = false;

  function isComfort() {
    return Boolean(getSettings?.().comfortMode);
  }

  function audioNow() {
    const t = audio?.currentTime;
    return typeof t === "number" && Number.isFinite(t) ? t : 0;
  }

  function resize() {
    const rect = container.getBoundingClientRect();
    const w = Math.max(320, rect.width || window.innerWidth || WORLD_W);
    const h = Math.max(480, rect.height || window.innerHeight || WORLD_H);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    scale = Math.min(w / WORLD_W, h / WORLD_H);
    offsetX = (w - WORLD_W * scale) * 0.5;
    offsetY = (h - WORLD_H * scale) * 0.5;
    canvasRect = canvas.getBoundingClientRect();
  }

  function clientToCell(clientX, clientY) {
    const rect = canvasRect || canvas.getBoundingClientRect();
    const wx = (clientX - rect.left - offsetX) / scale;
    const wy = (clientY - rect.top - offsetY) / scale;
    const col = Math.floor((wx - BOARD_X) / CELL_PX);
    const row = Math.floor((wy - BOARD_Y) / CELL_PX);
    if (col < 0 || col >= GRID_SIZE || row < 0 || row >= GRID_SIZE) return -1;
    return row * GRID_SIZE + col;
  }

  function syncHud() {
    if (engine.playerCount !== lastHudP || engine.aiCount !== lastHudA) {
      lastHudP = engine.playerCount;
      lastHudA = engine.aiCount;
      scoreEl.textContent = `${lastHudP} : ${lastHudA}`;
    }
    const nextBest = engine.isTwoPlayer ? "—" : String(engine.bestScore);
    if (nextBest !== lastHudBest) {
      lastHudBest = nextBest;
      bestEl.textContent = nextBest;
    }
    if (engine.difficulty !== lastHudDiff) {
      lastHudDiff = engine.difficulty;
      diffBtn.textContent = getDifficultyLabel(lastHudDiff);
    }
  }

  function showGameOverOverlay(isNewBest = false) {
    const diff = engine.playerCount - engine.aiCount;
    const is2P = engine.isTwoPlayer;
    const title = is2P
      ? (diff > 0 ? "青方（○）獲勝！" : diff === 0 ? "勢均力敵（平手）" : "紅方（◆）獲勝！")
      : (diff > 0 ? "星弈獲勝！" : diff === 0 ? "勢均力敵（平手）" : "對手勝出");
    const dailyTag = !is2P && hasDailySeed ? " ・ 每日同局" : "";
    const sub = is2P
      ? `雙人同機 ・ 青方 ○ ${engine.playerCount} 子 vs 紅方 ◆ ${engine.aiCount} 子 ・ 最大連翻 ${engine.maxFlipChain} 子`
      : `${getDifficultyLabel(engine.difficulty)}模式 ・ 你 ${engine.playerCount} 子 vs 對手 ${engine.aiCount} 子 ・ 最大連翻 ${engine.maxFlipChain} 子${dailyTag}`;
    const mainMetric = is2P ? `${engine.playerCount} : ${engine.aiCount}` : String(engine.score);
    const badgeHtml =
      !is2P && isNewBest ? '<div class="bd-new-best">NEW BEST ・ 刷新紀錄</div>' : "";
    overlay.hidden = false;
    overlay.innerHTML = `
      <div class="bd-modal" role="dialog" aria-modal="true" aria-labelledby="pr-modal-title">
        <div class="bd-modal-title" id="pr-modal-title">${title}</div>
        ${badgeHtml}
        <div class="bd-modal-sub">${sub}</div>
        <div class="bd-modal-score">${mainMetric}</div>
        <div class="bd-modal-actions">
          <button type="button" class="bd-btn-primary" data-action="restart" data-ui-control="1">再弈一局</button>
          <button type="button" class="bd-btn-secondary" data-action="exit" data-ui-control="1">返回大廳</button>
        </div>
      </div>
    `;
    overlay.querySelector('[data-action="restart"]')?.focus?.({ preventScroll: true });
  }

  function saveFinalScore() {
    if (engine.isTwoPlayer) return;
    if (resultSaved) return;
    resultSaved = true;
    const saved = recordGameResult("prism-reversi", {
      score: engine.score,
      combo: engine.maxFlipChain,
      rank: engine.score >= 5200 ? "S" : engine.score >= 4200 ? "A" : engine.score >= 3000 ? "B" : "C",
      mode: getDifficultyLabel(engine.difficulty),
    });
    onScoreSaved?.(saved);
    return saved;
  }

  function restartGame() {
    resultSaved = false;
    applyDailySeed(engine.difficulty);
    engine.reset(engine.difficulty);
    overlay.hidden = true;
    overlay.innerHTML = "";
    audio?.playUiClick?.(734);
    syncHud();
  }

  function cycleDifficulty() {
    const nextDiff = (engine.difficulty + 1) % DIFF_COUNT;
    resultSaved = false;
    applyDailySeed(nextDiff);
    engine.setDifficulty(nextDiff);
    overlay.hidden = true;
    overlay.innerHTML = "";
    audio?.playUiClick?.(620 + nextDiff * 56);
    syncHud();
  }

  function flushEvents() {
    const count = engine.consumeEvents();
    if (count === 0) return;
    const comfort = isComfort();
    const gainScale = comfort ? 0.76 : 1;
    const t = audioNow();
    for (let i = 0; i < count; i++) {
      const type = engine.eventTypes[i];
      const val = engine.eventValues[i];
      if (type === EVT_PLAYER_MOVE) {
        const idx = Math.min(PENTATONIC.length - 1, Math.max(0, val));
        audio?.playLead?.(t, PENTATONIC[idx], 0.14, 0.24 * gainScale);
        if (val >= 2) {
          const tailIdx = Math.min(PENTATONIC.length - 1, idx + 1);
          audio?.playLead?.(t + 0.055, PENTATONIC[tailIdx], 0.11, 0.14 * gainScale);
        }
        if (val >= 3) {
          feel.addShake(0.28, comfort);
        }
      } else if (type === EVT_AI_MOVE) {
        const idx = Math.min(PENTATONIC.length - 1, Math.max(0, val));
        audio?.playLead?.(t, PENTATONIC[idx] - 12, 0.12, 0.18 * gainScale);
      } else if (type === EVT_PASS) {
        audio?.playUiClick?.(578);
      } else if (type === EVT_WIN) {
        audio?.playChord?.(t, CHORD_WIN, 0.42, 0.26 * gainScale, true);
        feel.addShake(0.35, comfort);
        const saved = saveFinalScore();
        showGameOverOverlay(Boolean(saved?.isNewBest));
      } else if (type === EVT_DRAW) {
        audio?.playChord?.(t, CHORD_DRAW, 0.32, 0.22 * gainScale, true);
        const saved = saveFinalScore();
        showGameOverOverlay(Boolean(saved?.isNewBest));
      } else if (type === EVT_LOSE) {
        audio?.playChord?.(t, CHORD_LOSE, 0.35, 0.22 * gainScale, true);
        const saved = saveFinalScore();
        showGameOverOverlay(Boolean(saved?.isNewBest));
      }
    }
  }

  function handlePointerDown(e) {
    if (e.isPrimary === false) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.target?.closest?.('[data-ui-control="1"]')) return;
    if (engine.state !== STATE_PLAYING) return;
    audio?.unlock?.();
    keyboardActive = false;
    const cell = clientToCell(e.clientX, e.clientY);
    if (cell >= 0) {
      engine.playAt(cell);
    }
  }

  function handlePointerMove(e) {
    if (e.isPrimary === false) return;
    if (engine.state !== STATE_PLAYING) {
      hoverIdx = -1;
      return;
    }
    hoverIdx = clientToCell(e.clientX, e.clientY);
  }

  function handlePointerLeave() {
    hoverIdx = -1;
  }

  function handleKeyDown(e) {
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

    const isActionKey = e.key === "Enter" || e.key === " ";
    if (isActionKey) {
      if (e.repeat) return;
      if (target?.closest?.('button, [data-ui-control="1"]')) return;
    }

    if (engine.state === STATE_GAME_OVER) {
      if (isActionKey) {
        e.preventDefault();
        restartGame();
      }
      return;
    }

    const r = Math.floor(cursorIdx / GRID_SIZE);
    const c = cursorIdx % GRID_SIZE;
    if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
      e.preventDefault();
      keyboardActive = true;
      cursorIdx = ((r + GRID_SIZE - 1) % GRID_SIZE) * GRID_SIZE + c;
    } else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
      e.preventDefault();
      keyboardActive = true;
      cursorIdx = ((r + 1) % GRID_SIZE) * GRID_SIZE + c;
    } else if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
      e.preventDefault();
      keyboardActive = true;
      cursorIdx = r * GRID_SIZE + ((c + GRID_SIZE - 1) % GRID_SIZE);
    } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
      e.preventDefault();
      keyboardActive = true;
      cursorIdx = r * GRID_SIZE + ((c + 1) % GRID_SIZE);
    } else if (isActionKey) {
      e.preventDefault();
      audio?.unlock?.();
      engine.playAt(cursorIdx);
    }
  }

  function handleHudClick(e) {
    const btn = e.target?.closest?.("button[data-action]");
    if (!btn) return;
    btn.blur();
    const action = btn.dataset.action;
    if (action === "exit") {
      onExit?.();
    } else if (action === "diff") {
      cycleDifficulty();
    } else if (action === "restart") {
      restartGame();
    }
  }

  function handleOverlayClick(e) {
    const btn = e.target?.closest?.("button[data-action]");
    if (!btn) return;
    btn.blur();
    const action = btn.dataset.action;
    if (action === "restart") restartGame();
    else if (action === "exit") onExit?.();
  }

  function drawDisc(cx, cy, side, anim, theme, comfort) {
    const r = CELL_PX * 0.37;
    // Flip-wave scaleX squash
    const phase = Math.max(0, Math.min(1, anim));
    const scaleX = Math.max(0.14, Math.abs(Math.cos(phase * Math.PI)));
    const isPlayer = side === PLAYER;
    const fill = isPlayer ? theme.pFill : theme.aiFill;
    const emblem = isPlayer ? theme.pEmblem : theme.aiEmblem;
    const glow = isPlayer ? theme.pGlow : theme.aiGlow;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scaleX, 1);

    if (!comfort) {
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.18, 0, Math.PI * 2);
      ctx.fillStyle = glow;
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();

    // Colorblind dual-coding emblem: Player = hollow circle, AI = diamond
    ctx.strokeStyle = emblem;
    ctx.fillStyle = emblem;
    ctx.lineWidth = 2.2;
    const s = r * 0.42;
    ctx.beginPath();
    if (isPlayer) {
      ctx.arc(0, 0, s, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.moveTo(0, -s);
      ctx.lineTo(s, 0);
      ctx.lineTo(0, s);
      ctx.lineTo(-s, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function render(comfort) {
    const theme = comfort ? COMFORT_THEME : VIVID_THEME;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cw = canvas.width / dpr;
    const ch = canvas.height / dpr;
    if (!bgGrad || bgGradH !== ch || bgGradComfort !== comfort) {
      bgGrad = ctx.createLinearGradient(0, 0, 0, ch);
      bgGrad.addColorStop(0, theme.bgTop);
      bgGrad.addColorStop(1, theme.bgBottom);
      bgGradH = ch;
      bgGradComfort = comfort;
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, cw, ch);

    ctx.translate(offsetX + feel.shakeX * scale, offsetY + feel.shakeY * scale);
    ctx.scale(scale, scale);

    // 6×6 Board container (strictly below SAFE_TOP = 166)
    ctx.fillStyle = theme.boardBg;
    ctx.strokeStyle = theme.boardBorder;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(BOARD_X - 4, BOARD_Y - 4, BOARD_PX + 8, BOARD_PX + 8, 14);
    ctx.fill();
    ctx.stroke();

    // Cells & grid lines
    const focusIdx = keyboardActive ? cursorIdx : hoverIdx;
    const isHumanTurn = engine.isTwoPlayer || engine.turn === PLAYER;
    const activeLegalDot = engine.turn === PLAYER ? theme.legalDot : theme.legalDotP2;
    const activeLegalRing = engine.turn === PLAYER ? theme.legalRing : theme.legalRingP2;
    const activeHoverBg = engine.turn === PLAYER ? theme.legalHoverBg : theme.legalHoverBgP2;

    // Identify max flip count for touch-friendly visual hint (zero text clutter)
    let maxLegalFlips = 0;
    if (engine.state === STATE_PLAYING && isHumanTurn) {
      for (let i = 0; i < CELL_COUNT; i++) {
        if (engine.legalFlips[i] > maxLegalFlips) {
          maxLegalFlips = engine.legalFlips[i];
        }
      }
    }

    for (let i = 0; i < CELL_COUNT; i++) {
      const r = Math.floor(i / GRID_SIZE);
      const c = i % GRID_SIZE;
      const x = BOARD_X + c * CELL_PX;
      const y = BOARD_Y + r * CELL_PX;

      if (i === engine.lastMoveIdx) {
        ctx.fillStyle = theme.lastMoveBg;
        ctx.fillRect(x + 1, y + 1, CELL_PX - 2, CELL_PX - 2);
      }

      if (i === focusIdx && isHumanTurn && engine.legalFlips[i] > 0) {
        ctx.fillStyle = activeHoverBg;
        ctx.fillRect(x + 1, y + 1, CELL_PX - 2, CELL_PX - 2);
      }

      ctx.strokeStyle = theme.gridLine;
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, CELL_PX, CELL_PX);

      const v = engine.board[i];
      const cx = x + CELL_PX * 0.5;
      const cy = y + CELL_PX * 0.5;

      if (v !== 0) {
        drawDisc(cx, cy, v, engine.flipDelay[i] > 0 ? 0 : engine.flipAnim[i], theme, comfort);
      } else if (engine.state === STATE_PLAYING && isHumanTurn && engine.legalFlips[i] > 0) {
        const flips = engine.legalFlips[i];
        // Subtle outer ring on highest-flip candidate(s) when >= 2 flips
        if (maxLegalFlips >= 2 && flips === maxLegalFlips) {
          ctx.beginPath();
          ctx.arc(cx, cy, i === focusIdx ? 11 : 9.5, 0, Math.PI * 2);
          ctx.strokeStyle = activeLegalRing;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        // Legal move dot + flip count preview on hover/focus
        ctx.beginPath();
        ctx.arc(cx, cy, i === focusIdx ? 7 : 5, 0, Math.PI * 2);
        ctx.fillStyle = activeLegalDot;
        ctx.fill();

        if (i === focusIdx) {
          ctx.fillStyle = theme.textMain;
          ctx.font = "700 11px system-ui, -apple-system, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(FLIP_LABELS[flips] || "", cx, cy - 15);
        }
      }

      if (keyboardActive && i === cursorIdx) {
        ctx.strokeStyle = theme.cursorBorder;
        ctx.lineWidth = 2.2;
        ctx.strokeRect(x + 2, y + 2, CELL_PX - 4, CELL_PX - 4);
      }
    }

    // Bottom status panel (y = 524..608)
    const barY = 526;
    const barH = 78;
    ctx.fillStyle = theme.barBg;
    ctx.strokeStyle = theme.boardBorder;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(BOARD_X, barY, BOARD_PX, barH, 14);
    ctx.fill();
    ctx.stroke();

    // Territory ratio bar
    const total = Math.max(1, engine.playerCount + engine.aiCount);
    const pFrac = engine.playerCount / total;
    const meterX = BOARD_X + 18;
    const meterW = BOARD_PX - 36;
    const meterY = barY + 20;
    ctx.fillStyle = theme.aiFill;
    ctx.beginPath();
    ctx.roundRect(meterX, meterY, meterW, 10, 5);
    ctx.fill();
    ctx.fillStyle = theme.pFill;
    ctx.beginPath();
    ctx.roundRect(meterX, meterY, Math.max(10, meterW * pFrac), 10, 5);
    ctx.fill();

    // Turn / pass status text (zero age stereotypes)
    ctx.fillStyle = theme.textSub;
    ctx.font = "600 13px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    let statusText;
    if (engine.isTwoPlayer) {
      statusText = engine.turn === PLAYER ? "輪到青方（○）落子" : "輪到紅方（◆）落子";
      if (engine.passBannerTimer > 0) {
        statusText =
          engine.passBannerSide === PLAYER
            ? "青方無合法落點 ・ 紅方連下"
            : "紅方無合法落點 ・ 青方連下";
      }
    } else if (hasDailySeed) {
      statusText =
        engine.turn === PLAYER ? "輪到你落子 ・ 每日同局" : "對手思考中… ・ 每日同局";
      if (engine.passBannerTimer > 0) {
        statusText =
          engine.passBannerSide === PLAYER
            ? "無合法落點 ・ 自動跳過回合"
            : "對手無子可下 ・ 輪到你連下";
      }
    } else {
      statusText = engine.turn === PLAYER ? "輪到你落子（點擊光點夾擊翻轉）" : "對手思考中…";
      if (engine.passBannerTimer > 0) {
        statusText =
          engine.passBannerSide === PLAYER
            ? "無合法落點 ・ 自動跳過回合"
            : "對手無子可下 ・ 輪到你連下";
      }
    }
    ctx.fillText(statusText, WORLD_W * 0.5, barY + 54);

    ctx.restore();
  }

  function frame(nowMs) {
    if (destroyed) return;
    const dt = lastFrameMs
      ? Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000))
      : 0.016;
    lastFrameMs = nowMs;

    const comfort = isComfort();
    feel.step(dt, comfort);
    engine.step(dt);
    flushEvents();
    syncHud();
    render(comfort);

    rafId = requestAnimationFrame(frame);
  }

  resize();
  syncHud();

  window.addEventListener("resize", resize);
  window.addEventListener("keydown", handleKeyDown);
  canvas.addEventListener("pointerdown", handlePointerDown);
  canvas.addEventListener("pointermove", handlePointerMove);
  canvas.addEventListener("pointerleave", handlePointerLeave);
  hud.addEventListener("click", handleHudClick);
  overlay.addEventListener("click", handleOverlayClick);

  rafId = requestAnimationFrame(frame);

  return function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    bgGrad = null;
    bgGradH = -1;
    bgGradComfort = null;
    canvasRect = null;
    feel.reset?.();
    window.removeEventListener("resize", resize);
    window.removeEventListener("keydown", handleKeyDown);
    canvas.removeEventListener("pointerdown", handlePointerDown);
    canvas.removeEventListener("pointermove", handlePointerMove);
    canvas.removeEventListener("pointerleave", handlePointerLeave);
    hud.removeEventListener("click", handleHudClick);
    overlay.removeEventListener("click", handleOverlayClick);
    container.innerHTML = "";
  };
}
