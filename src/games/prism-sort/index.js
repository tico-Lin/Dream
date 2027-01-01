import { FeelKit } from "../../core/feel-kit.js";
import { loadState, recordGameResult } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  SAFE_TOP_Y,
  TUBE_CAP,
  EVT_SELECT,
  EVT_POUR,
  EVT_INVALID,
  EVT_TUBE_COMPLETE,
  EVT_STAGE_CLEAR,
  EVT_UNDO,
  SORT_MODES,
  ORB_PALETTE_VIVID,
  ORB_PALETTE_COMFORT,
  PrismSortEngine,
} from "./engine.js";

const PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79];
const CHORD_TUBE_SEAL = [64, 67, 72, 76];
const CHORD_STAGE_CLEAR = [60, 64, 67, 72, 76];

export function mountPrismSort(container, { audio, getSettings, onExit, onScoreSaved, dailySeed = null }) {
  container.innerHTML = "";
  container.style.position = "relative";
  container.style.overflow = "hidden";
  container.style.touchAction = "none";

  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-label", "光稜分流遊戲畫布");
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.display = "block";
  canvas.style.touchAction = "none";
  container.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  const hasDailySeed = Number.isFinite(dailySeed);
  const activeDailySeed = hasDailySeed ? (((dailySeed >>> 0) ^ 0x517cc1b7) >>> 0) || 1 : 0;
  const engine = new PrismSortEngine("standard", activeDailySeed);
  const feel = new FeelKit();

  function readTierBest(modeId) {
    const rec = loadState().records?.["prism-sort"];
    if (!rec) return 0;
    const tierBest = rec.tracks?.[modeId]?.bestScore;
    if (Number.isFinite(tierBest)) return tierBest;
    return modeId === "standard" ? rec.bestScore || 0 : 0;
  }

  let bestScore = readTierBest(engine.modeId);
  let lastPersistedScore = 0;
  let elapsed = 0;
  let kbCursor = 0;
  let kbVisible = false;
  let bannerText = "";
  let bannerColor = "#00f5d4";
  let bannerTimer = 0;

  // Compact top HUD strictly within y < 166 safe zone
  const hud = document.createElement("div");
  hud.style.cssText =
    "position:absolute;top:0;left:0;right:0;z-index:5;padding:10px 12px 6px;display:flex;flex-direction:column;gap:6px;pointer-events:none;";
  hud.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;pointer-events:auto;">
      <button type="button" data-ui-control="1" id="psBackBtn" class="ghost-btn" style="min-height:44px;min-width:44px;padding:0 10px;">← 大廳</button>
      <div style="display:flex;gap:12px;align-items:baseline;font-variant-numeric:tabular-nums;">
        <div style="text-align:center;">
          <div style="font-size:10px;opacity:0.65;letter-spacing:0.08em;">STAGE</div>
          <div id="psStageVal" style="font-size:17px;font-weight:800;color:#00f5d4;">1</div>
        </div>
        <div style="text-align:center;">
          <div style="font-size:10px;opacity:0.65;letter-spacing:0.08em;">MOVES</div>
          <div id="psMovesVal" style="font-size:17px;font-weight:800;color:#fbbf24;">0</div>
        </div>
        <div style="text-align:center;">
          <div style="font-size:10px;opacity:0.65;letter-spacing:0.08em;">BEST</div>
          <div id="psBestVal" style="font-size:15px;font-weight:700;color:#94a3b8;">${bestScore}</div>
        </div>
      </div>
      <div style="display:flex;gap:4px;">
        <button type="button" data-ui-control="1" id="psUndoBtn" class="ghost-btn" aria-label="撤銷" style="min-height:44px;min-width:44px;padding:0 10px;" title="撤銷">↩</button>
        <button type="button" data-ui-control="1" id="psResetBtn" class="ghost-btn" aria-label="重開本關" style="min-height:44px;min-width:44px;padding:0 10px;" title="重開本關">↻</button>
      </div>
    </div>
    <div role="group" aria-label="難度選擇" style="display:flex;align-items:center;justify-content:center;gap:6px;pointer-events:auto;">
      <button type="button" data-ui-control="1" data-mode="relaxed" class="ghost-btn ps-mode-btn" style="min-height:44px;min-width:74px;padding:0 10px;font-size:13px;font-weight:700;">輕鬆 4色</button>
      <button type="button" data-ui-control="1" data-mode="standard" class="ghost-btn ps-mode-btn" style="min-height:44px;min-width:74px;padding:0 10px;font-size:13px;font-weight:700;">標準 6色</button>
      <button type="button" data-ui-control="1" data-mode="challenge" class="ghost-btn ps-mode-btn" style="min-height:44px;min-width:74px;padding:0 10px;font-size:13px;font-weight:700;">挑戰 8色</button>
    </div>
  `;
  container.appendChild(hud);

  const stageVal = hud.querySelector("#psStageVal");
  const movesVal = hud.querySelector("#psMovesVal");
  const bestVal = hud.querySelector("#psBestVal");
  const backBtn = hud.querySelector("#psBackBtn");
  const undoBtn = hud.querySelector("#psUndoBtn");
  const resetBtn = hud.querySelector("#psResetBtn");
  const modeBtns = Array.from(hud.querySelectorAll(".ps-mode-btn"));

  // Stage Clear overlay
  const clearOverlay = document.createElement("div");
  clearOverlay.setAttribute("role", "dialog");
  clearOverlay.setAttribute("aria-modal", "true");
  clearOverlay.setAttribute("aria-labelledby", "psClearTitle");
  clearOverlay.style.cssText =
    "position:absolute;inset:0;z-index:10;display:none;align-items:center;justify-content:center;background:rgba(8,12,24,0.78);backdrop-filter:blur(6px);padding:20px;";
  clearOverlay.innerHTML = `
    <div style="width:min(300px,92%);background:rgba(15,23,42,0.96);border:1px solid rgba(0,245,212,0.4);border-radius:18px;padding:22px 20px;text-align:center;color:#f8fafc;box-shadow:0 18px 40px rgba(0,0,0,0.45);">
      <div style="font-size:12px;letter-spacing:0.14em;color:#00f5d4;margin-bottom:4px;">${hasDailySeed ? "STAGE CLEAR · 每日同盤" : "STAGE CLEAR"}</div>
      <h2 id="psClearTitle" style="margin:0 0 12px;font-size:24px;font-weight:900;">光稜歸位！</h2>
      <div id="psClearStats" style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:18px;font-variant-numeric:tabular-nums;"></div>
      <div style="display:flex;gap:10px;justify-content:center;">
        <button type="button" id="psNextBtn" class="primary-btn" style="flex:1;min-height:46px;font-weight:800;">下一關 →</button>
        <button type="button" id="psClearExitBtn" class="ghost-btn" style="min-height:46px;padding:0 14px;">大廳</button>
      </div>
    </div>
  `;
  container.appendChild(clearOverlay);

  const clearStats = clearOverlay.querySelector("#psClearStats");
  const nextBtn = clearOverlay.querySelector("#psNextBtn");
  const clearExitBtn = clearOverlay.querySelector("#psClearExitBtn");

  // Layout transform (360x640 world -> viewport)
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let dpr = 1;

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
  }

  function clientToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - offsetX) / scale,
      y: (clientY - rect.top - offsetY) / scale,
    };
  }

  // Reusable scratch objects & radii array to eliminate per-frame render() GC allocations
  const tmpTubeRect = { x: 0, y: 0, w: 0, h: 0, cx: 0 };
  const tmpOrbA = { x: 0, y: 0, radius: 0 };
  const tmpOrbB = { x: 0, y: 0, radius: 0 };
  const tubeRadii = [6, 6, 24, 24];

  // Compute deterministic tube bounding boxes strictly inside y >= 176..610 (safe below HUD y < 166)
  // Every tube has hit width >= 52px and height >= 148px (well above WCAG 2.2 AAA 44x44px)
  function getTubeRect(idx, out = tmpTubeRect) {
    const total = engine.tubeCount;
    const rows = total <= 6 ? 1 : 2;
    const topCount = rows === 1 ? total : Math.ceil(total / 2);
    const botCount = rows === 1 ? 0 : total - topCount;
    const isTop = idx < topCount;
    const col = isTop ? idx : idx - topCount;
    const rowCols = isTop ? topCount : botCount;

    const tubeW = rowCols <= 4 ? 54 : rowCols === 5 ? 50 : 46;
    const tubeH = rows === 1 ? 196 : 156;
    const gapX = rowCols <= 4 ? 20 : rowCols === 5 ? 14 : 10;
    const totalRowW = rowCols * tubeW + (rowCols - 1) * gapX;
    const startX = (WORLD_W - totalRowW) * 0.5;
    const x = startX + col * (tubeW + gapX);
    const y = rows === 1 ? 268 : isTop ? 206 : 416;
    out.x = x;
    out.y = y;
    out.w = tubeW;
    out.h = tubeH;
    out.cx = x + tubeW * 0.5;
    return out;
  }

  function getOrbCenter(tubeIdx, slotIdx, lifted = false, out = tmpOrbA) {
    const r = getTubeRect(tubeIdx, tmpTubeRect);
    const padBottom = 10;
    const usableH = r.h - 18;
    const slotH = usableH / TUBE_CAP;
    const y = lifted
      ? r.y - 22
      : r.y + r.h - padBottom - slotH * (slotIdx + 0.5);
    out.x = r.cx;
    out.y = y;
    out.radius = Math.min(r.w * 0.37, slotH * 0.43);
    return out;
  }

  function syncHud() {
    stageVal.textContent = String(engine.stage);
    movesVal.textContent = String(engine.moves);
    bestVal.textContent = bestScore.toLocaleString();
    undoBtn.disabled = engine.undoTop <= 0;
    undoBtn.style.opacity = engine.undoTop > 0 ? "1" : "0.42";
    for (let i = 0; i < modeBtns.length; i++) {
      const btn = modeBtns[i];
      const active = btn.dataset.mode === engine.modeId;
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      btn.style.borderColor = active ? "#00f5d4" : "rgba(148,163,184,0.28)";
      btn.style.color = active ? "#00f5d4" : "#cbd5e1";
      btn.style.background = active ? "rgba(0,245,212,0.14)" : "rgba(15,23,42,0.65)";
    }
  }

  function showBanner(text, color = "#00f5d4", duration = 0.95) {
    bannerText = text;
    bannerColor = color;
    bannerTimer = duration;
  }

  function saveProgress() {
    if (engine.score <= 0 || engine.score === lastPersistedScore) return;
    lastPersistedScore = engine.score;
    const trackId = engine.modeId;
    const res = recordGameResult("prism-sort", {
      score: engine.score,
      combo: engine.totalClears,
      rank: engine.getRank(),
      trackId,
    });
    const tierBest = res?.record?.tracks?.[trackId]?.bestScore;
    if (Number.isFinite(tierBest)) {
      bestScore = Math.max(bestScore, tierBest);
    } else if (trackId === "standard" && res?.record?.bestScore != null) {
      bestScore = Math.max(bestScore, res.record.bestScore);
    }
    syncHud();
    if (typeof onScoreSaved === "function") {
      onScoreSaved(res);
    }
  }

  function showStageClear(stagePts) {
    saveProgress();
    clearStats.innerHTML = `
      <div style="background:rgba(30,41,59,0.8);border-radius:12px;padding:10px;">
        <div style="font-size:11px;opacity:0.65;">本關步數</div>
        <div style="font-size:20px;font-weight:800;color:#fbbf24;">${engine.moves} 步</div>
      </div>
      <div style="background:rgba(30,41,59,0.8);border-radius:12px;padding:10px;">
        <div style="font-size:11px;opacity:0.65;">本關得分</div>
        <div style="font-size:20px;font-weight:800;color:#00f5d4;">+${Math.round(stagePts)}</div>
      </div>
      <div style="background:rgba(30,41,59,0.8);border-radius:12px;padding:10px;">
        <div style="font-size:11px;opacity:0.65;">累計總分</div>
        <div style="font-size:18px;font-weight:800;color:#f8fafc;">${engine.score.toLocaleString()}</div>
      </div>
      <div style="background:rgba(30,41,59,0.8);border-radius:12px;padding:10px;">
        <div style="font-size:11px;opacity:0.65;">模式</div>
        <div style="font-size:18px;font-weight:800;color:#4ade80;">${SORT_MODES[engine.modeId].label}</div>
      </div>
    `;
    clearOverlay.style.display = "flex";
    nextBtn?.focus?.({ preventScroll: true });
  }

  function processEngineEvents() {
    const count = engine.consumeEvents();
    if (count === 0) return;
    const comfort = Boolean(getSettings?.().comfortMode);
    const palette = comfort ? ORB_PALETTE_COMFORT : ORB_PALETTE_VIVID;
    const audioNow = audio?.currentTime ?? audio?.ctx?.currentTime ?? 0;
    const gainScale = comfort ? 0.78 : 1;

    for (let i = 0; i < count; i++) {
      const type = engine.evtType[i];
      const a = engine.evtA[i];
      const b = engine.evtB[i];
      const val = engine.evtVal[i];

      if (type === EVT_SELECT) {
        audio?.playUiClick?.(val > 0 ? 740 : 540);
      } else if (type === EVT_POUR) {
        const dest = getOrbCenter(b, Math.max(0, engine.heights[b] - 1));
        const col = palette[Math.round(val)] || "#00f5d4";
        const note = PENTATONIC[Math.min(PENTATONIC.length - 1, Math.round(val) % PENTATONIC.length)];
        audio?.playLead?.(audioNow, note, 0.11, 0.15 * gainScale);
        feel.spawnBurst(dest.x, dest.y, comfort ? 3 : 6, col, 60, 170, 3.2, comfort);
        feel.vibrate(8, comfort);
      } else if (type === EVT_INVALID) {
        audio?.playUiClick?.(340);
        feel.addShake(0.14, comfort);
      } else if (type === EVT_TUBE_COMPLETE) {
        const r = getTubeRect(a);
        const col = palette[b] || "#fbbf24";
        audio?.playChord?.(audioNow, CHORD_TUBE_SEAL, 0.35, 0.18 * gainScale);
        feel.spawnBurst(r.cx, r.y + 12, comfort ? 6 : 14, col, 80, 240, 3.8, comfort);
        feel.spawnRing(r.cx, r.y + 12, 10, 56, col, 0.36, 3.0, comfort);
        feel.vibrate(18, comfort);
        showBanner("TUBE SEALED +50", col, 0.9);
      } else if (type === EVT_STAGE_CLEAR) {
        audio?.playChord?.(audioNow, CHORD_STAGE_CLEAR, 0.52, 0.24 * gainScale, true);
        feel.spawnRing(WORLD_W * 0.5, WORLD_H * 0.5, 24, 150, "#00f5d4", 0.5, 3.5, comfort);
        feel.vibrate([18, 24, 30], comfort);
        showStageClear(val);
      } else if (type === EVT_UNDO) {
        audio?.playUiClick?.(480);
      }
    }
    syncHud();
  }

  function handleTubeTap(idx) {
    audio?.unlock?.();
    engine.tapTube(idx);
    processEngineEvents();
  }

  function onPointerDown(e) {
    if (e.target && e.target.closest && e.target.closest("[data-ui-control], button")) return;
    if (engine.state !== "playing") return;
    const pt = clientToWorld(e.clientX, e.clientY);
    if (pt.y < SAFE_TOP_Y) return;
    kbVisible = false;

    const total = engine.tubeCount;
    for (let i = 0; i < total; i++) {
      const r = getTubeRect(i);
      // Generous vertical hit-zone (includes lifted orb headroom above mouth)
      if (pt.x >= r.x - 5 && pt.x <= r.x + r.w + 5 && pt.y >= r.y - 30 && pt.y <= r.y + r.h + 10) {
        e.preventDefault();
        handleTubeTap(i);
        return;
      }
    }
  }

  function onKeyDown(e) {
    if (destroyed || e.repeat) return;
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

    if (e.code === "KeyZ" || e.code === "Backspace") {
      e.preventDefault();
      if (engine.undo()) processEngineEvents();
      return;
    }
    if (e.code === "KeyR") {
      e.preventDefault();
      clearOverlay.style.display = "none";
      feel.reset();
      engine.loadStage(engine.stage);
      syncHud();
      return;
    }
    if (e.code === "Escape") {
      e.preventDefault();
      onBackClick();
      return;
    }
    if (engine.state === "stage_clear") {
      if (e.code === "Space" || e.code === "Enter") {
        if (isButtonFocus) return;
        e.preventDefault();
        clearOverlay.style.display = "none";
        feel.reset();
        engine.nextStage();
        syncHud();
      }
      return;
    }

    const total = engine.tubeCount;
    // Direct number keys 1..9, 0 (=10)
    if (e.code.startsWith("Digit")) {
      const d = Number(e.code.slice(5));
      const idx = d === 0 ? 9 : d - 1;
      if (idx >= 0 && idx < total) {
        e.preventDefault();
        kbCursor = idx;
        handleTubeTap(idx);
      }
      return;
    }

    if (e.code === "ArrowLeft" || e.code === "KeyA") {
      e.preventDefault();
      kbVisible = true;
      kbCursor = (kbCursor + total - 1) % total;
    } else if (e.code === "ArrowRight" || e.code === "KeyD") {
      e.preventDefault();
      kbVisible = true;
      kbCursor = (kbCursor + 1) % total;
    } else if (e.code === "Space" || e.code === "Enter") {
      if (isButtonFocus) return;
      e.preventDefault();
      kbVisible = true;
      handleTubeTap(kbCursor);
    }
  }

  // Dual-coded crisp geometric vector glyph inside each orb (colorblind accessible)
  function drawOrbGlyph(x, y, r, colorId) {
    const s = r * 0.48;
    ctx.save();
    ctx.strokeStyle = "rgba(15, 23, 42, 0.85)";
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.lineWidth = 2;
    ctx.beginPath();

    if (colorId === 1) {
      // Filled circle dot
      ctx.arc(x, y, s * 0.65, 0, Math.PI * 2);
      ctx.fill();
    } else if (colorId === 2) {
      // Upward triangle
      ctx.moveTo(x, y - s);
      ctx.lineTo(x + s * 0.92, y + s * 0.78);
      ctx.lineTo(x - s * 0.92, y + s * 0.78);
      ctx.closePath();
      ctx.fill();
    } else if (colorId === 3) {
      // Square
      ctx.fillRect(x - s * 0.72, y - s * 0.72, s * 1.44, s * 1.44);
    } else if (colorId === 4) {
      // Diamond
      ctx.moveTo(x, y - s);
      ctx.lineTo(x + s, y);
      ctx.lineTo(x, y + s);
      ctx.lineTo(x - s, y);
      ctx.closePath();
      ctx.fill();
    } else if (colorId === 5) {
      // Plus cross
      ctx.moveTo(x - s * 0.85, y);
      ctx.lineTo(x + s * 0.85, y);
      ctx.moveTo(x, y - s * 0.85);
      ctx.lineTo(x, y + s * 0.85);
      ctx.lineWidth = 2.6;
      ctx.stroke();
    } else if (colorId === 6) {
      // Hollow ring
      ctx.arc(x, y, s * 0.76, 0, Math.PI * 2);
      ctx.lineWidth = 2.4;
      ctx.stroke();
    } else if (colorId === 7) {
      // 4-point star
      for (let k = 0; k < 8; k++) {
        const ang = (k * Math.PI) / 4;
        const rad = k % 2 === 0 ? s * 1.02 : s * 0.42;
        const px = x + Math.cos(ang) * rad;
        const py = y + Math.sin(ang) * rad;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    } else {
      // Hexagon
      for (let k = 0; k < 6; k++) {
        const ang = (k * Math.PI) / 3 - Math.PI / 6;
        const px = x + Math.cos(ang) * s * 0.92;
        const py = y + Math.sin(ang) * s * 0.92;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawOrb(x, y, r, colorId, comfort) {
    const palette = comfort ? ORB_PALETTE_COMFORT : ORB_PALETTE_VIVID;
    const fill = palette[colorId] || "#00f5d4";

    ctx.save();
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    // Specular highlight
    ctx.fillStyle = "rgba(255, 255, 255, 0.36)";
    ctx.beginPath();
    ctx.arc(x - r * 0.28, y - r * 0.32, r * 0.28, 0, Math.PI * 2);
    ctx.fill();

    // High-contrast crisp rim
    ctx.strokeStyle = "rgba(248, 250, 252, 0.48)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(x, y, r - 0.7, 0, Math.PI * 2);
    ctx.stroke();

    drawOrbGlyph(x, y, r, colorId);
    ctx.restore();
  }

  let cachedBgGrad = null;
  let cachedBgComfort = null;

  function render() {
    const comfort = Boolean(getSettings?.().comfortMode);
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Outer background
    ctx.fillStyle = comfort ? "#0c1220" : "#050914";
    ctx.fillRect(0, 0, canvas.width / dpr, canvas.height / dpr);

    ctx.translate(offsetX + feel.shakeX * scale, offsetY + feel.shakeY * scale);
    ctx.scale(scale, scale);

    // Backdrop gradient (cached per comfortMode)
    if (!cachedBgGrad || cachedBgComfort !== comfort) {
      const g = ctx.createLinearGradient(0, SAFE_TOP_Y, 0, WORLD_H);
      g.addColorStop(0, comfort ? "#101827" : "#0b1326");
      g.addColorStop(1, comfort ? "#0c1320" : "#070c18");
      cachedBgGrad = g;
      cachedBgComfort = comfort;
    }
    ctx.fillStyle = cachedBgGrad;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Draw tubes & orbs
    const total = engine.tubeCount;
    for (let t = 0; t < total; t++) {
      const r = getTubeRect(t);
      const isSelected = engine.selectedTube === t;
      const isSealed = engine.sealed[t] === 1;
      const isValidTarget = engine.selectedTube !== -1 && engine.selectedTube !== t && engine.canPour(engine.selectedTube, t);
      const isKbFocus = kbVisible && kbCursor === t;

      // Tube glass body
      ctx.fillStyle = isSealed
        ? "rgba(0, 245, 212, 0.08)"
        : isSelected
          ? "rgba(56, 189, 248, 0.14)"
          : "rgba(15, 23, 42, 0.72)";
      const botR = r.w * 0.48;
      tubeRadii[2] = botR;
      tubeRadii[3] = botR;
      ctx.beginPath();
      ctx.roundRect(r.x, r.y, r.w, r.h, tubeRadii);
      ctx.fill();

      // Tube outline
      ctx.strokeStyle = isSelected
        ? "#00f5d4"
        : isSealed
          ? "rgba(74, 222, 128, 0.78)"
          : isValidTarget
            ? "rgba(251, 191, 36, 0.75)"
            : isKbFocus
              ? "#38bdf8"
              : "rgba(148, 163, 184, 0.35)";
      ctx.lineWidth = isSelected || isSealed || isKbFocus ? 2.4 : 1.6;
      ctx.stroke();

      // Tube flared lip
      ctx.strokeStyle = isSelected ? "#00f5d4" : "rgba(226, 232, 240, 0.42)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(r.x - 3, r.y);
      ctx.lineTo(r.x + r.w + 3, r.y);
      ctx.stroke();

      // Sealed tube cap indicator
      if (isSealed) {
        ctx.fillStyle = "#4ade80";
        ctx.beginPath();
        ctx.roundRect(r.x + 6, r.y - 7, r.w - 12, 6, 3);
        ctx.fill();
      }

      // Draw orbs inside tube
      const h = engine.heights[t];
      for (let s = 0; s < h; s++) {
        // Hide destination orb while it is mid-flight
        if (engine.anim.active && engine.anim.to === t && engine.anim.toSlot === s) continue;
        const isTopSelected = isSelected && s === h - 1;
        const pos = getOrbCenter(t, s, isTopSelected);
        const bob = isTopSelected && !comfort ? Math.sin(elapsed * 8) * 2.5 : 0;
        drawOrb(pos.x, pos.y + bob, pos.radius, engine.getOrb(t, s), comfort);
      }
    }

    // Active parabolic transfer orb animation
    if (engine.anim.active) {
      const a = engine.anim;
      const p0 = getOrbCenter(a.from, a.fromSlot, true, tmpOrbA);
      const p1 = getOrbCenter(a.to, a.toSlot, false, tmpOrbB);
      const t = a.t;
      const ease = 1 - (1 - t) * (1 - t);
      const x = p0.x + (p1.x - p0.x) * ease;
      const arcLift = Math.sin(t * Math.PI) * 52;
      const y = p0.y + (p1.y - p0.y) * ease - arcLift;
      drawOrb(x, y, p0.radius, a.color, comfort);
    }

    feel.render(ctx);

    // Floating callout banner
    if (bannerTimer > 0 && bannerText) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, bannerTimer * 2);
      ctx.fillStyle = bannerColor;
      ctx.font = "900 20px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(bannerText, WORLD_W * 0.5, 186 - (1 - Math.min(1, bannerTimer)) * 10);
      ctx.restore();
    }

    ctx.restore();
  }

  // Event bindings
  const onBackClick = () => {
    backBtn?.blur?.();
    clearExitBtn?.blur?.();
    saveProgress();
    audio?.playUiClick?.(540);
    if (typeof onExit === "function") onExit();
  };
  const onUndoClick = () => {
    undoBtn?.blur?.();
    audio?.unlock?.();
    if (engine.undo()) processEngineEvents();
  };
  const onResetClick = () => {
    resetBtn?.blur?.();
    audio?.unlock?.();
    audio?.playUiClick?.(620);
    clearOverlay.style.display = "none";
    feel.reset();
    engine.loadStage(engine.stage);
    syncHud();
  };
  const onNextClick = () => {
    nextBtn?.blur?.();
    audio?.unlock?.();
    audio?.playUiClick?.(720);
    clearOverlay.style.display = "none";
    feel.reset();
    engine.nextStage();
    syncHud();
  };
  const modeHandlers = modeBtns.map((btn) => {
    const fn = () => {
      btn.blur?.();
      audio?.unlock?.();
      audio?.playUiClick?.(660);
      const nextMode = btn.dataset.mode;
      if (nextMode !== engine.modeId) {
        saveProgress();
        lastPersistedScore = 0;
      }
      clearOverlay.style.display = "none";
      feel.reset();
      engine.reset(nextMode, activeDailySeed);
      bestScore = readTierBest(engine.modeId);
      kbCursor = 0;
      syncHud();
    };
    btn.addEventListener("click", fn);
    return { btn, fn };
  });

  backBtn.addEventListener("click", onBackClick);
  undoBtn.addEventListener("click", onUndoClick);
  resetBtn.addEventListener("click", onResetClick);
  nextBtn.addEventListener("click", onNextClick);
  clearExitBtn.addEventListener("click", onBackClick);

  canvas.addEventListener("pointerdown", onPointerDown, { passive: false });
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("resize", resize);

  resize();
  syncHud();

  let rafId = 0;
  let lastTs = performance.now();
  let destroyed = false;

  function frame(now) {
    if (destroyed) return;
    const rawDt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
    lastTs = now;
    elapsed += rawDt;

    const comfort = Boolean(getSettings?.().comfortMode);
    feel.step(rawDt, comfort);
    engine.step(rawDt);
    if (bannerTimer > 0) bannerTimer = Math.max(0, bannerTimer - rawDt);

    render();
    rafId = requestAnimationFrame(frame);
  }

  rafId = requestAnimationFrame(frame);

  return {
    destroy() {
      if (destroyed) return;
      saveProgress();
      destroyed = true;
      cancelAnimationFrame(rafId);
      backBtn.removeEventListener("click", onBackClick);
      undoBtn.removeEventListener("click", onUndoClick);
      resetBtn.removeEventListener("click", onResetClick);
      nextBtn.removeEventListener("click", onNextClick);
      clearExitBtn.removeEventListener("click", onBackClick);
      for (let i = 0; i < modeHandlers.length; i++) {
        modeHandlers[i].btn.removeEventListener("click", modeHandlers[i].fn);
      }
      canvas.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", resize);
      feel.reset();
      cachedBgGrad = null;
      cachedBgComfort = null;
      container.innerHTML = "";
    },
  };
}
