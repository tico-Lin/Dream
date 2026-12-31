/**
 * PRISM SUDOKU — Cartridge #41 Renderer, Input & Audio Controller
 * Zero external dependencies, pure ESM, 360x640 portrait PWA + Tauri v2 desktop parity.
 * Turn-based (Test 59: zero pause modal), >=50px WCAG AAA cells, colorblind dual-coding, comfortMode.
 */

import { FeelKit } from "../../core/feel-kit.js";
import { loadState, recordGameResult } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  SAFE_TOP_Y,
  EVT_SELECT,
  EVT_PLACE,
  EVT_CLEAR,
  EVT_CONFLICT,
  EVT_UNIT_CLEAR,
  EVT_STAGE_CLEAR,
  EVT_UNDO,
  SUDOKU_MODES,
  PrismSudokuEngine,
} from "./engine.js";

// C-major pentatonic scale mapped cleanly to digits 1..6
const DIGIT_MIDI = [0, 60, 62, 64, 67, 69, 72];
const CHORD_UNIT = [64, 67, 71, 76];
const CHORD_CLEAR = [60, 64, 67, 72, 76];
const CONFLICT_DASH = Object.freeze([4, 3]);

const PALETTE = {
  vivid: {
    bgTop: "#070b18",
    bgBot: "#121a34",
    boardBg: "#0f172a",
    cellEmpty: "#151f38",
    cellFixed: "#1e293b",
    cellSelected: "rgba(0, 245, 212, 0.22)",
    cellPeer: "rgba(56, 189, 248, 0.11)",
    cellSame: "rgba(167, 139, 250, 0.22)",
    cellConflict: "rgba(251, 113, 133, 0.26)",
    gridThin: "rgba(148, 163, 184, 0.28)",
    gridBox: "#38bdf8",
    selectBorder: "#00f5d4",
    conflictBorder: "#fb7185",
    textFixed: "#f8fafc",
    textPlayer: "#00f5d4",
    textConflict: "#fda4af",
    dotFixed: "rgba(148, 163, 184, 0.55)",
    unitGlow: "#fbbf24",
  },
  comfort: {
    bgTop: "#0f172a",
    bgBot: "#1e293b",
    boardBg: "#162033",
    cellEmpty: "#1d293d",
    cellFixed: "#263449",
    cellSelected: "rgba(94, 234, 212, 0.22)",
    cellPeer: "rgba(125, 211, 252, 0.10)",
    cellSame: "rgba(196, 181, 253, 0.20)",
    cellConflict: "rgba(253, 164, 175, 0.24)",
    gridThin: "rgba(148, 163, 184, 0.26)",
    gridBox: "#7dd3fc",
    selectBorder: "#5eead4",
    conflictBorder: "#fda4af",
    textFixed: "#e2e8f0",
    textPlayer: "#5eead4",
    textConflict: "#fecdd3",
    dotFixed: "rgba(148, 163, 184, 0.45)",
    unitGlow: "#fcd34d",
  },
};

function computeSudokuRank(clears, score) {
  if (clears >= 5 || score >= 3600) return "S";
  if (clears >= 3 || score >= 1800) return "A";
  if (clears >= 1 || score >= 600) return "B";
  return "C";
}

function isInteractiveControl(el) {
  if (!el || typeof el !== "object") return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON";
}

export function mountPrismSudoku(container, { audio, dailySeed = null, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.style.position = "relative";
  container.style.overflow = "hidden";
  container.style.touchAction = "none";

  const hasDailySeed = Number.isFinite(dailySeed);
  function resolveRunSeed() {
    if (hasDailySeed) return (dailySeed >>> 0) || 1;
    return ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0) || 26601;
  }

  function readTierBest(modeId) {
    const rec = loadState().records["prism-sudoku"];
    if (!rec) return 0;
    const tierRec = rec.tracks?.[modeId];
    if (tierRec && Number.isFinite(tierRec.bestScore)) return tierRec.bestScore;
    return modeId === "standard" ? rec.bestScore || 0 : 0;
  }

  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-label", "光稜數獨 PRISM SUDOKU 盤面");
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.display = "block";
  canvas.style.touchAction = "none";
  container.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  const engine = new PrismSudokuEngine("standard", resolveRunSeed());
  const feel = new FeelKit();

  let bestScore = readTierBest(engine.modeId);
  let lastSavedScore = 0;
  let bannerText = "";
  let bannerColor = "#00f5d4";
  let bannerTimer = 0;

  // Compact top HUD strictly within y < 166 safe zone
  const hud = document.createElement("div");
  hud.style.cssText =
    "position:absolute;top:0;left:0;right:0;z-index:5;padding:10px 12px 6px;display:flex;flex-direction:column;gap:6px;pointer-events:none;";
  hud.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;pointer-events:auto;">
      <button type="button" data-ui-control="1" id="psBackBtn" class="ghost-btn" aria-label="返回大廳" style="min-height:44px;min-width:44px;padding:0 12px;">← 大廳</button>
      <div style="display:flex;gap:14px;align-items:baseline;font-variant-numeric:tabular-nums;">
        <div style="text-align:center;">
          <div style="font-size:10px;opacity:0.72;letter-spacing:0.08em;">SCORE</div>
          <div id="psScore" style="font-size:20px;font-weight:800;color:#00f5d4;">0</div>
        </div>
        <div style="text-align:center;">
          <div style="font-size:10px;opacity:0.72;letter-spacing:0.08em;">STAGE</div>
          <div id="psStage" style="font-size:16px;font-weight:700;color:#f8fafc;">1</div>
        </div>
        <div style="text-align:center;">
          <div style="font-size:10px;opacity:0.72;letter-spacing:0.08em;">BEST</div>
          <div id="psBest" style="font-size:16px;font-weight:700;color:#fbbf24;">${bestScore}</div>
        </div>
      </div>
      <div style="display:flex;gap:6px;">
        <button type="button" data-ui-control="1" id="psUndoBtn" class="ghost-btn" style="min-height:44px;min-width:44px;padding:0 10px;" aria-label="撤銷">↩</button>
        <button type="button" data-ui-control="1" id="psRestartBtn" class="ghost-btn" style="min-height:44px;min-width:44px;padding:0 10px;" aria-label="重開本關">↻</button>
      </div>
    </div>
    <div id="psModeBar" role="group" aria-label="難度選擇" style="display:flex;justify-content:center;gap:6px;pointer-events:auto;">
      ${Object.values(SUDOKU_MODES)
        .map(
          (m) =>
            `<button type="button" data-ui-control="1" data-mode="${m.id}" aria-pressed="${m.id === engine.modeId ? "true" : "false"}" class="ghost-btn ps-mode-btn" style="min-height:44px;padding:0 11px;font-size:12px;">${m.label}</button>`
        )
        .join("")}
    </div>
  `;
  container.appendChild(hud);

  // Single-row giant number keypad + clear button (all >= 48x48px WCAG AAA, zero clutter)
  const keypad = document.createElement("div");
  keypad.style.cssText =
    "position:absolute;left:0;right:0;bottom:14px;z-index:6;display:flex;justify-content:center;gap:6px;padding:0 10px;pointer-events:auto;";
  container.appendChild(keypad);

  // Stage Clear overlay
  const clearOverlay = document.createElement("div");
  clearOverlay.setAttribute("role", "dialog");
  clearOverlay.setAttribute("aria-modal", "true");
  clearOverlay.setAttribute("aria-labelledby", "psudClearTitle");
  clearOverlay.setAttribute("aria-label", "關卡完成視窗");
  clearOverlay.style.cssText =
    "position:absolute;inset:0;z-index:10;display:none;align-items:center;justify-content:center;background:rgba(7,11,24,0.74);backdrop-filter:blur(4px);padding:20px;";
  clearOverlay.innerHTML = `
    <div style="background:rgba(15,23,42,0.95);border:1px solid rgba(0,245,212,0.38);border-radius:18px;padding:22px 24px;max-width:296px;width:100%;text-align:center;color:#f8fafc;">
      <div id="psudClearTitle" style="font-size:22px;font-weight:800;margin-bottom:8px;color:#00f5d4;">關卡完成</div>
      <div id="psClearBody" style="font-size:14px;opacity:0.86;margin-bottom:18px;line-height:1.5;"></div>
      <button type="button" data-ui-control="1" id="psNextBtn" class="primary-btn" style="min-height:46px;width:100%;font-size:15px;">下一關</button>
    </div>
  `;
  container.appendChild(clearOverlay);

  const scoreEl = hud.querySelector("#psScore");
  const stageEl = hud.querySelector("#psStage");
  const bestEl = hud.querySelector("#psBest");
  const backBtn = hud.querySelector("#psBackBtn");
  const undoBtn = hud.querySelector("#psUndoBtn");
  const restartBtn = hud.querySelector("#psRestartBtn");
  const modeBar = hud.querySelector("#psModeBar");
  const modeBtns = Array.from(hud.querySelectorAll(".ps-mode-btn"));
  const clearBody = clearOverlay.querySelector("#psClearBody");
  const nextBtn = clearOverlay.querySelector("#psNextBtn");

  function syncModeButtons() {
    for (const btn of modeBtns) {
      const active = btn.dataset.mode === engine.modeId;
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      btn.style.borderColor = active ? "#00f5d4" : "rgba(148,163,184,0.28)";
      btn.style.color = active ? "#00f5d4" : "#cbd5e1";
      btn.style.background = active ? "rgba(0,245,212,0.14)" : "rgba(15,23,42,0.55)";
    }
  }

  function rebuildKeypad() {
    keypad.innerHTML = "";
    const n = engine.size;
    for (let d = 1; d <= n; d++) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.uiControl = "1";
      btn.dataset.digit = String(d);
      btn.className = "ghost-btn ps-num-btn";
      btn.textContent = String(d);
      btn.style.cssText =
        "min-height:48px;min-width:44px;flex:1;max-width:54px;font-size:20px;font-weight:800;font-variant-numeric:tabular-nums;";
      btn.addEventListener("click", () => {
        btn.blur();
        audio?.unlock?.();
        if (engine.inputDigit(d)) {
          processEngineEvents(Boolean(getSettings?.()?.comfortMode));
        }
      });
      keypad.appendChild(btn);
    }

    const clr = document.createElement("button");
    clr.type = "button";
    clr.dataset.uiControl = "1";
    clr.className = "ghost-btn";
    clr.textContent = "⌫";
    clr.setAttribute("aria-label", "清除");
    clr.style.cssText = "min-height:48px;min-width:44px;padding:0 10px;font-size:18px;font-weight:700;";
    clr.addEventListener("click", () => {
      clr.blur();
      audio?.unlock?.();
      if (engine.inputDigit(0)) {
        processEngineEvents(Boolean(getSettings?.()?.comfortMode));
      }
    });
    keypad.appendChild(clr);
  }

  function syncHud() {
    scoreEl.textContent = String(engine.score);
    stageEl.textContent = String(engine.stage);
    if (engine.score > bestScore) {
      bestScore = engine.score;
    }
    bestEl.textContent = String(bestScore);
  }

  // Board geometry inside 360x640 (strictly y >= 166, clear above keypad)
  function getBoardMetrics() {
    const n = engine.size;
    const boardPx = n === 4 ? 280 : 300;
    const cellPx = boardPx / n; // 70px for 4x4, 50px for 6x6 (both >= 44px WCAG AAA!)
    const boardX = (WORLD_W - boardPx) * 0.5;
    const boardY = SAFE_TOP_Y + 34; // 200..500 (leaves 140px bottom clearance for keypad)
    return { n, boardPx, cellPx, boardX, boardY };
  }

  function cellCenter(idx) {
    const { n, cellPx, boardX, boardY } = getBoardMetrics();
    const r = (idx / n) | 0;
    const c = idx % n;
    return {
      x: boardX + (c + 0.5) * cellPx,
      y: boardY + (r + 0.5) * cellPx,
    };
  }

  function persistProgress() {
    if (engine.score <= 0 || engine.score === lastSavedScore) return;
    lastSavedScore = engine.score;
    const res = recordGameResult("prism-sudoku", {
      score: engine.score,
      combo: engine.clears,
      rank: computeSudokuRank(engine.clears, engine.score),
      trackId: engine.modeId,
      detail: `第 ${engine.stage} 關・${engine.cfg.label}${hasDailySeed ? "・每日同盤" : ""}`,
    });
    bestScore = Math.max(readTierBest(engine.modeId), engine.score);
    bestEl.textContent = String(bestScore);
    onScoreSaved?.(res);
  }

  function triggerBanner(text, color, dur = 1.1) {
    bannerText = text;
    bannerColor = color;
    bannerTimer = dur;
  }

  function processEngineEvents(comfort) {
    const n = engine.consumeEvents();
    if (n === 0) return;
    const now = audio?.ctx?.currentTime || 0;
    const pal = comfort ? PALETTE.comfort : PALETTE.vivid;

    for (let i = 0; i < n; i++) {
      const type = engine.evtType[i];
      const idx = engine.evtIdx[i];
      const val = engine.evtVal[i];

      if (type === EVT_SELECT) {
        audio?.playUiClick?.(620);
      } else if (type === EVT_PLACE) {
        const midi = DIGIT_MIDI[val] || 64;
        audio?.playLead?.(now, midi, 0.16, 0.22);
        const pt = cellCenter(idx);
        feel.spawnRing(pt.x, pt.y, 6, comfort ? 26 : 36, pal.textPlayer, 0.26, 2.4, comfort);
      } else if (type === EVT_CLEAR || type === EVT_UNDO) {
        audio?.playUiClick?.(440);
      } else if (type === EVT_CONFLICT) {
        audio?.playBass?.(now, 41, 0.18, 0.28);
        if (!comfort) feel.addShake(0.22, comfort);
        triggerBanner("行列宮重複", pal.conflictBorder, 0.85);
      } else if (type === EVT_UNIT_CLEAR) {
        audio?.playChord?.(now, CHORD_UNIT, 0.34, 0.14);
        const { boardPx, boardX, boardY } = getBoardMetrics();
        feel.spawnRing(
          boardX + boardPx * 0.5,
          boardY + boardPx * 0.5,
          24,
          comfort ? 96 : 138,
          pal.unitGlow,
          0.36,
          2.6,
          comfort
        );
        triggerBanner(`+${engine.cfg.unitBonus} 完美歸位`, pal.unitGlow, 0.9);
      } else if (type === EVT_STAGE_CLEAR) {
        audio?.playChord?.(now, CHORD_CLEAR, 0.55, 0.2, true);
        const { boardPx, boardX, boardY } = getBoardMetrics();
        feel.spawnBurst(
          boardX + boardPx * 0.5,
          boardY + boardPx * 0.5,
          comfort ? 10 : 22,
          pal.textPlayer,
          70,
          230,
          3.6,
          comfort
        );
        persistProgress();
        const bonusNote = engine.mistakes === 0 ? "・零失誤獎勵 +60" : "";
        const dailyNote = hasDailySeed ? "・每日同盤" : "";
        clearBody.textContent = `第 ${engine.stage} 關完成（${engine.moves} 步${bonusNote}）・總分 ${engine.score}${dailyNote}`;
        clearOverlay.style.display = "flex";
        nextBtn?.focus?.({ preventScroll: true });
      }
    }
    syncHud();
  }

  // Coordinate mapping (letterboxed 360x640 centered inside viewport)
  let viewDpr = 1;
  let viewScale = 1;
  let viewOffsetX = 0;
  let viewOffsetY = 0;

  function resize() {
    const rect = container.getBoundingClientRect();
    viewDpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    canvas.width = Math.floor(w * viewDpr);
    canvas.height = Math.floor(h * viewDpr);

    viewScale = Math.min(w / WORLD_W, h / WORLD_H);
    viewOffsetX = (w - WORLD_W * viewScale) * 0.5;
    viewOffsetY = (h - WORLD_H * viewScale) * 0.5;
  }
  resize();

  function clientToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - viewOffsetX) / viewScale,
      y: (clientY - rect.top - viewOffsetY) / viewScale,
    };
  }

  function onPointerDown(e) {
    if (e.target && e.target.closest && e.target.closest('[data-ui-control="1"]')) return;
    if (engine.state !== "playing") return;
    audio?.unlock?.();
    const pt = clientToWorld(e.clientX, e.clientY);
    const { n, boardPx, cellPx, boardX, boardY } = getBoardMetrics();
    if (
      pt.x >= boardX &&
      pt.x < boardX + boardPx &&
      pt.y >= boardY &&
      pt.y < boardY + boardPx
    ) {
      const c = Math.floor((pt.x - boardX) / cellPx);
      const r = Math.floor((pt.y - boardY) / cellPx);
      if (engine.selectCell(r * n + c)) {
        processEngineEvents(Boolean(getSettings?.()?.comfortMode));
      }
    }
  }

  function onKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Escape") {
      e.preventDefault();
      persistProgress();
      onExit?.();
      return;
    }
    if (isInteractiveControl(e.target) || isInteractiveControl(document.activeElement)) return;
    if (engine.state === "stage_clear") {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        advanceNextStage();
      }
      return;
    }
    if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
      e.preventDefault();
      engine.moveSelection(-1, 0);
      processEngineEvents(Boolean(getSettings?.()?.comfortMode));
    } else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
      e.preventDefault();
      engine.moveSelection(1, 0);
      processEngineEvents(Boolean(getSettings?.()?.comfortMode));
    } else if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
      e.preventDefault();
      engine.moveSelection(0, -1);
      processEngineEvents(Boolean(getSettings?.()?.comfortMode));
    } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
      e.preventDefault();
      engine.moveSelection(0, 1);
      processEngineEvents(Boolean(getSettings?.()?.comfortMode));
    } else if (e.key >= "1" && e.key <= String(engine.size)) {
      e.preventDefault();
      audio?.unlock?.();
      if (engine.inputDigit(Number(e.key))) {
        processEngineEvents(Boolean(getSettings?.()?.comfortMode));
      }
    } else if (e.key === "0" || e.key === "Backspace" || e.key === "Delete") {
      e.preventDefault();
      if (engine.inputDigit(0)) {
        processEngineEvents(Boolean(getSettings?.()?.comfortMode));
      }
    } else if (e.key === "z" || e.key === "Z") {
      e.preventDefault();
      if (engine.undo()) {
        processEngineEvents(Boolean(getSettings?.()?.comfortMode));
      }
    } else if (e.key === "r" || e.key === "R") {
      e.preventDefault();
      persistProgress();
      engine.loadStage(engine.stage);
      clearOverlay.style.display = "none";
      syncHud();
    }
  }

  function advanceNextStage() {
    clearOverlay.style.display = "none";
    engine.loadStage(engine.stage + 1);
    syncHud();
  }

  function onBackClick() {
    backBtn.blur();
    audio?.playUiClick?.(520);
    persistProgress();
    onExit?.();
  }

  function onUndoClick() {
    undoBtn.blur();
    if (engine.undo()) {
      processEngineEvents(Boolean(getSettings?.()?.comfortMode));
    }
  }

  function onRestartClick() {
    restartBtn.blur();
    audio?.playUiClick?.(640);
    persistProgress();
    clearOverlay.style.display = "none";
    engine.loadStage(engine.stage);
    syncHud();
  }

  function onModeBarClick(e) {
    const btn = e.target?.closest?.(".ps-mode-btn");
    if (!btn || !modeBar.contains(btn)) return;
    btn.blur();
    audio?.playUiClick?.(680);
    persistProgress();
    clearOverlay.style.display = "none";
    engine.setMode(btn.dataset.mode, resolveRunSeed());
    lastSavedScore = 0;
    bestScore = readTierBest(engine.modeId);
    syncModeButtons();
    rebuildKeypad();
    syncHud();
  }

  function onNextClick() {
    nextBtn.blur();
    audio?.playUiClick?.(720);
    advanceNextStage();
  }

  backBtn.addEventListener("click", onBackClick);
  undoBtn.addEventListener("click", onUndoClick);
  restartBtn.addEventListener("click", onRestartClick);
  modeBar.addEventListener("click", onModeBarClick);
  nextBtn.addEventListener("click", onNextClick);

  canvas.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("resize", resize);
  window.addEventListener("keydown", onKeyDown);

  syncModeButtons();
  rebuildKeypad();
  syncHud();

  function render(comfort) {
    const pal = comfort ? PALETTE.comfort : PALETTE.vivid;
    const dpr = viewDpr;
    const cw = canvas.width / dpr;
    const ch = canvas.height / dpr;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = pal.bgTop;
    ctx.fillRect(0, 0, cw, ch);

    const sx = feel.shakeX || 0;
    const sy = feel.shakeY || 0;
    ctx.translate(viewOffsetX + sx * viewScale, viewOffsetY + sy * viewScale);
    ctx.scale(viewScale, viewScale);

    if (!bgGrad || bgGradComfort !== comfort) {
      bgGrad = ctx.createLinearGradient(0, 0, 0, WORLD_H);
      bgGrad.addColorStop(0, pal.bgTop);
      bgGrad.addColorStop(1, pal.bgBot);
      bgGradComfort = comfort;
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    const { n, boardPx, cellPx, boardX, boardY } = getBoardMetrics();
    const sel = engine.selected;
    const selR = sel >= 0 ? (sel / n) | 0 : -1;
    const selC = sel >= 0 ? sel % n : -1;
    const selVal = sel >= 0 ? engine.board[sel] : 0;

    // Board backdrop
    ctx.fillStyle = pal.boardBg;
    ctx.fillRect(boardX - 4, boardY - 4, boardPx + 8, boardPx + 8);

    // Draw cells
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const idx = r * n + c;
        const x = boardX + c * cellPx;
        const y = boardY + r * cellPx;
        const val = engine.board[idx];
        const isFixed = engine.fixed[idx] === 1;
        const isConflict = engine.conflict[idx] === 1;
        const isSel = idx === sel;
        const isPeer =
          sel >= 0 &&
          (r === selR ||
            c === selC ||
            (((r / engine.boxR) | 0) === ((selR / engine.boxR) | 0) &&
              ((c / engine.boxC) | 0) === ((selC / engine.boxC) | 0)));
        const isSameVal = selVal > 0 && val === selVal;

        ctx.fillStyle = isFixed ? pal.cellFixed : pal.cellEmpty;
        ctx.fillRect(x, y, cellPx, cellPx);

        if (isConflict) {
          ctx.fillStyle = pal.cellConflict;
          ctx.fillRect(x, y, cellPx, cellPx);
        } else if (isSel) {
          ctx.fillStyle = pal.cellSelected;
          ctx.fillRect(x, y, cellPx, cellPx);
        } else if (isSameVal) {
          ctx.fillStyle = pal.cellSame;
          ctx.fillRect(x, y, cellPx, cellPx);
        } else if (isPeer) {
          ctx.fillStyle = pal.cellPeer;
          ctx.fillRect(x, y, cellPx, cellPx);
        }

        // Dual-coded fixed clue corner dot
        if (isFixed) {
          ctx.fillStyle = pal.dotFixed;
          ctx.beginPath();
          ctx.arc(x + 7, y + 7, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }

        // Dual-coded conflict dashed inner frame + "!" corner mark
        if (isConflict) {
          ctx.save();
          ctx.strokeStyle = pal.conflictBorder;
          ctx.setLineDash(CONFLICT_DASH);
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 3, y + 3, cellPx - 6, cellPx - 6);
          ctx.fillStyle = pal.conflictBorder;
          ctx.font = "800 11px system-ui, sans-serif";
          ctx.textAlign = "right";
          ctx.textBaseline = "top";
          ctx.fillText("!", x + cellPx - 5, y + 4);
          ctx.restore();
        }

        // Digit glyph
        if (val > 0) {
          ctx.fillStyle = isConflict
            ? pal.textConflict
            : isFixed
            ? pal.textFixed
            : pal.textPlayer;
          ctx.font = `${isFixed ? "800" : "700"} ${n === 4 ? 32 : 25}px system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(String(val), x + cellPx * 0.5, y + cellPx * 0.52);
        }
      }
    }

    // Thin inner grid lines
    ctx.strokeStyle = pal.gridThin;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < n; i++) {
      ctx.moveTo(boardX + i * cellPx, boardY);
      ctx.lineTo(boardX + i * cellPx, boardY + boardPx);
      ctx.moveTo(boardX, boardY + i * cellPx);
      ctx.lineTo(boardX + boardPx, boardY + i * cellPx);
    }
    ctx.stroke();

    // Thick sub-box borders (2x2 or 2x3)
    ctx.strokeStyle = pal.gridBox;
    ctx.lineWidth = 2.6;
    ctx.strokeRect(boardX, boardY, boardPx, boardPx);
    ctx.beginPath();
    for (let c = engine.boxC; c < n; c += engine.boxC) {
      ctx.moveTo(boardX + c * cellPx, boardY);
      ctx.lineTo(boardX + c * cellPx, boardY + boardPx);
    }
    for (let r = engine.boxR; r < n; r += engine.boxR) {
      ctx.moveTo(boardX, boardY + r * cellPx);
      ctx.lineTo(boardX + boardPx, boardY + r * cellPx);
    }
    ctx.stroke();

    // Selected cell crisp focus ring
    if (sel >= 0) {
      const sx0 = boardX + selC * cellPx;
      const sy0 = boardY + selR * cellPx;
      ctx.strokeStyle = pal.selectBorder;
      ctx.lineWidth = 3;
      ctx.strokeRect(sx0 + 1.5, sy0 + 1.5, cellPx - 3, cellPx - 3);
    }

    // FeelKit rings & bursts
    feel.render(ctx);

    // Subtle status line above keypad
    ctx.fillStyle = "rgba(226, 232, 240, 0.72)";
    ctx.font = "600 12px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const rem = engine.getEmptyCount();
    const dailyTag = hasDailySeed ? "・每日同盤" : "";
    ctx.fillText(
      rem > 0 ? `剩餘 ${rem} 格・每行／每列／每宮填入 1–${n} 不重複${dailyTag}` : `全盤完成${dailyTag}`,
      WORLD_W * 0.5,
      boardY + boardPx + 24
    );

    // Floating feedback banner
    if (bannerTimer > 0 && bannerText) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, bannerTimer * 2);
      ctx.fillStyle = bannerColor;
      ctx.font = "800 17px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(bannerText, WORLD_W * 0.5, SAFE_TOP_Y + 14);
      ctx.restore();
    }

    ctx.restore();
  }

  let rafId = 0;
  let bgGrad = null;
  let bgGradComfort = null;
  let lastTs = performance.now();
  let destroyed = false;

  function frame(ts) {
    if (destroyed) return;
    const rawDt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;
    if (bannerTimer > 0) bannerTimer = Math.max(0, bannerTimer - rawDt);

    const comfort = Boolean(getSettings?.()?.comfortMode);
    feel.step(rawDt, comfort);
    render(comfort);
    rafId = requestAnimationFrame(frame);
  }

  rafId = requestAnimationFrame(frame);

  return {
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
      persistProgress();
      bgGrad = null;
      bgGradComfort = null;
      backBtn.removeEventListener("click", onBackClick);
      undoBtn.removeEventListener("click", onUndoClick);
      restartBtn.removeEventListener("click", onRestartClick);
      modeBar.removeEventListener("click", onModeBarClick);
      nextBtn.removeEventListener("click", onNextClick);
      canvas.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", onKeyDown);
      container.innerHTML = "";
    },
  };
}
