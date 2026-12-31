/**
 * Dream 2.0 — PULSE RING Cartridge (Single-Tap Radial-Orbit BPM Rhythm)
 * Zero external dependencies, 360×640 portrait safe zone (RING top = 270 >= 166),
 * zero-GC cached gradient, colorblind dual-coded nodes (Cyan Circle / Amber Diamond),
 * 3 objective BPM tiers (96 / 120 / 144 BPM) reusing .pb-mode-bar,
 * live Web Audio synth groove synced to global audioOffsetMs,
 * comfortMode low-glare support, visibilitychange auto-pause, and DRM2- per-tier persistence.
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult } from "../../core/storage.js";
import {
  WORLD_W,
  WORLD_H,
  RING_CX,
  RING_CY,
  RING_R,
  STATUS_READY,
  STATUS_PLAYING,
  STATUS_FINISHED,
  NODE_DOUBLE,
  NODE_PENDING,
  NODE_HIT,
  GRADE_PERFECT,
  GRADE_GREAT,
  GRADE_GOOD,
  GRADE_MISS,
  PULSE_RING_MODES,
  PULSE_RING_MODE_ORDER,
  PulseRingEngine,
} from "./engine.js";

const BASS_LINE = [45, 45, 48, 43, 41, 41, 43, 45];
const CHORD_PROG = [
  [57, 60, 64],
  [55, 59, 62],
  [53, 57, 60],
  [55, 59, 64],
];
const LEAD_SCALE = [69, 72, 74, 76, 79, 81];

const VIVID = {
  bgTop: "#060918",
  bgBottom: "#121a38",
  ringTrack: "rgba(56, 189, 248, 0.24)",
  ringPulse: "rgba(34, 211, 238, 0.55)",
  pointer: "#f8fafc",
  pointerGlow: "rgba(34, 211, 238, 0.36)",
  singleFill: "#22d3ee",
  singleStroke: "#083344",
  doubleFill: "#fbbf24",
  doubleStroke: "#451a03",
  hitRing: "rgba(52, 211, 153, 0.8)",
  perfect: "#34d399",
  great: "#38bdf8",
  good: "#fbbf24",
  miss: "#fb7185",
  textMain: "#f8fafc",
  textSub: "rgba(203, 213, 225, 0.78)",
  panelBg: "rgba(15, 23, 42, 0.72)",
};

const COMFORT = {
  bgTop: "#131824",
  bgBottom: "#1b2334",
  ringTrack: "rgba(148, 163, 184, 0.26)",
  ringPulse: "rgba(125, 191, 214, 0.35)",
  pointer: "#e2e8f0",
  pointerGlow: "rgba(125, 191, 214, 0.16)",
  singleFill: "#5fb3cc",
  singleStroke: "#0f222c",
  doubleFill: "#d9b35f",
  doubleStroke: "#2b2009",
  hitRing: "rgba(104, 184, 155, 0.65)",
  perfect: "#68b89b",
  great: "#7aaec9",
  good: "#d9b35f",
  miss: "#d97b8a",
  textMain: "#e2e8f0",
  textSub: "rgba(203, 213, 225, 0.68)",
  panelBg: "rgba(24, 32, 48, 0.76)",
};

const RESUME_GUARD_MS = 180;

function isInteractiveControl(el) {
  if (!el || typeof el.tagName !== "string") return false;
  const tag = el.tagName.toUpperCase();
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    tag === "BUTTON" ||
    Boolean(el.isContentEditable) ||
    Boolean(el.closest?.('[data-ui-control="1"]'))
  );
}

export function mountPulseRing(container, { audio, dailySeed = null, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.className = "bd-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "bd-canvas";
  canvas.style.touchAction = "none";
  canvas.setAttribute("aria-label", "光環節拍 PULSE RING 極座標節奏舞台");
  container.appendChild(canvas);

  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <div class="bd-hud-left">
      <button type="button" class="bd-btn-icon" data-action="exit" data-ui-control="1" aria-label="返回大廳">←</button>
      <div class="bd-stat">
        <span class="bd-label">分數</span>
        <strong class="bd-val" data-field="score">0</strong>
      </div>
    </div>
    <div class="bd-hud-right">
      <div class="bd-stat">
        <span class="bd-label">連擊</span>
        <strong class="bd-val" data-field="combo">0</strong>
      </div>
      <button type="button" class="bd-btn-icon" data-action="pause" data-ui-control="1" aria-label="暫停">⏸</button>
    </div>
  `;
  container.appendChild(hud);

  const modeBar = document.createElement("div");
  modeBar.className = "pb-mode-bar";
  modeBar.setAttribute("role", "group");
  modeBar.setAttribute("aria-label", "節奏速度選擇");
  modeBar.innerHTML = PULSE_RING_MODE_ORDER.map((id) => {
    const m = PULSE_RING_MODES[id];
    const active = id === "standard";
    return `<button type="button" class="pb-mode-btn${active ? " active" : ""}" data-mode="${id}" data-ui-control="1" aria-pressed="${active ? "true" : "false"}">${m.label} ${m.bpm}</button>`;
  }).join("");
  container.appendChild(modeBar);

  const overlay = document.createElement("div");
  overlay.className = "bd-overlay";
  overlay.setAttribute("aria-label", "光環節拍彈窗覆蓋層");
  overlay.hidden = true;
  container.appendChild(overlay);

  const scoreEl = hud.querySelector('[data-field="score"]');
  const comboEl = hud.querySelector('[data-field="combo"]');
  const modeBtns = [...modeBar.querySelectorAll(".pb-mode-btn")];

  const hasDailySeed = Number.isFinite(dailySeed);
  function resolveRunSeed() {
    if (hasDailySeed) return (dailySeed >>> 0) || 1;
    return ((Math.random() * 0x7fffffff) | 0) + 1;
  }

  const engine = new PulseRingEngine({ mode: "standard", seed: resolveRunSeed() });
  const feel = new FeelKit();

  const ctx = canvas.getContext("2d");
  let dpr = Math.min(2, window.devicePixelRatio || 1);
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let rafId = 0;
  let lastFrameMs = 0;
  let destroyed = false;
  let paused = false;
  let scorePersisted = false;
  let resumeGuardUntil = 0;
  let lastHudScore = -1;
  let lastHudCombo = -1;

  // Cached background gradient (rebuilt only on height or comfort change)
  let bgGrad = null;
  let bgGradH = -1;
  let bgGradComfort = null;

  // Burst feedback state (zero allocation)
  let hitFlashAlpha = 0;
  let hitFlashAngle = 0;

  function isComfort() {
    return Boolean(getSettings?.().comfortMode);
  }

  function getOffsetMs() {
    return Number(getSettings?.().audioOffsetMs) || 0;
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
  }

  function syncModeButtons() {
    for (const btn of modeBtns) {
      const isActive = btn.dataset.mode === engine.mode;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-pressed", isActive ? "true" : "false");
    }
  }

  function syncHud() {
    if (engine.score !== lastHudScore) {
      lastHudScore = engine.score;
      scoreEl.textContent = String(engine.score);
    }
    if (engine.combo !== lastHudCombo) {
      lastHudCombo = engine.combo;
      comboEl.textContent = String(engine.combo);
    }
  }

  function persistScore() {
    if (scorePersisted || engine.score <= 0) return;
    scorePersisted = true;
    const saved = recordGameResult("pulse-ring", {
      score: engine.score,
      combo: engine.maxCombo,
      accuracy: engine.getAccuracy(),
      rank: engine.getRank(),
      trackId: engine.mode,
    });
    onScoreSaved?.(saved);
  }

  function showPauseModal() {
    paused = true;
    overlay.hidden = false;
    const dailyTag = hasDailySeed ? " ・ 每日同盤" : "";
    overlay.innerHTML = `
      <div class="bd-modal" role="dialog" aria-modal="true" aria-label="光環節拍暫停選單">
        <div class="bd-modal-title">已暫停</div>
        <div class="bd-modal-sub">${engine.getModeConfig().label}模式 ・ ${engine.bpm} BPM${dailyTag}</div>
        <div class="bd-modal-actions">
          <button type="button" class="bd-btn-primary" data-action="resume" data-ui-control="1">繼續演奏</button>
          <button type="button" class="bd-btn-secondary" data-action="restart" data-ui-control="1">重新開始</button>
          <button type="button" class="bd-btn-ghost" data-action="exit" data-ui-control="1">返回大廳</button>
        </div>
      </div>
    `;
    overlay.querySelector('[data-action="resume"]')?.focus?.({ preventScroll: true });
  }

  function showResultModal() {
    persistScore();
    const rank = engine.getRank();
    const acc = engine.getAccuracy();
    const dailyTag = hasDailySeed ? " ・ 每日同盤" : "";
    overlay.hidden = false;
    overlay.innerHTML = `
      <div class="bd-modal" role="dialog" aria-modal="true" aria-label="光環節拍結算視窗">
        <div class="bd-modal-title">演奏完成 ・ 評價 ${rank}</div>
        <div class="bd-modal-sub">${engine.getModeConfig().label} ${engine.bpm} BPM${dailyTag} ・ 準確度 ${acc}% ・ 最大連擊 ${engine.maxCombo}</div>
        <div class="bd-modal-score">${engine.score}</div>
        <div class="bd-modal-sub">PERFECT ${engine.perfectCount} ・ GREAT ${engine.greatCount} ・ GOOD ${engine.goodCount} ・ MISS ${engine.missCount}</div>
        <div class="bd-modal-actions">
          <button type="button" class="bd-btn-primary" data-action="restart" data-ui-control="1">再來一曲</button>
          <button type="button" class="bd-btn-secondary" data-action="exit" data-ui-control="1">返回大廳</button>
        </div>
      </div>
    `;
    overlay.querySelector('[data-action="restart"]')?.focus?.({ preventScroll: true });
  }

  function restartGame(modeId = engine.mode) {
    persistScore();
    paused = false;
    scorePersisted = false;
    hitFlashAlpha = 0;
    resumeGuardUntil = performance.now() + RESUME_GUARD_MS;
    engine.setMode(modeId, resolveRunSeed());
    overlay.hidden = true;
    syncModeButtons();
    syncHud();
    audio?.playUiClick?.(720);
  }

  function resumeGame() {
    if (!paused) return;
    paused = false;
    lastFrameMs = 0;
    resumeGuardUntil = performance.now() + RESUME_GUARD_MS;
    overlay.hidden = true;
    audio?.playUiClick?.(760);
  }

  function triggerGrooveAudio(flags) {
    if (!audio) return;
    const comfort = isComfort();
    audio.setComfortMode?.(comfort);

    if (flags & 1) {
      const q = engine.lastQuarterBeat;
      const barBeat = ((q % 4) + 4) % 4;
      const barIdx = Math.floor(q / 4);
      // 4-on-the-floor kick + snare on 2 & 4
      audio.playKick?.(0, barBeat === 0 ? 0.72 : 0.56);
      if (barBeat === 1 || barBeat === 3) {
        audio.playSnare?.(0, 0.42);
      }
      // Bass & harmonic chord progression on bar downbeat
      const bassMidi = BASS_LINE[barIdx % BASS_LINE.length];
      audio.playBass?.(0, bassMidi, engine.secPerBeat * 0.85, 0.24);
      if (barBeat === 0) {
        const chord = CHORD_PROG[barIdx % CHORD_PROG.length];
        audio.playChord?.(0, chord, engine.secPerBeat * 2.4, 0.13, false);
      }
    }

    if (flags & 2) {
      const e = engine.lastEighthBeat;
      if (e % 2 === 1) {
        audio.playHat?.(0, false, 0.22);
      }
    }
  }

  function handleTapAction() {
    if (paused || engine.status === STATUS_FINISHED) return;
    if (performance.now() < resumeGuardUntil) return;
    audio?.unlock?.();
    const comfort = isComfort();
    const wasReady = engine.status === STATUS_READY;
    const grade = engine.tap(getOffsetMs());

    if (wasReady) {
      audio?.playUiClick?.(820);
      return;
    }

    if (grade === GRADE_PERFECT) {
      const note = LEAD_SCALE[engine.combo % LEAD_SCALE.length];
      audio?.playHitFeedback?.("PERFECT", engine.combo, note);
      feel.addShake(0.24, comfort);
      feel.vibrate(14, comfort);
      hitFlashAlpha = 1.0;
      hitFlashAngle = engine.getPointerAngle();
    } else if (grade === GRADE_GREAT) {
      const note = LEAD_SCALE[engine.combo % LEAD_SCALE.length];
      audio?.playHitFeedback?.("GREAT", engine.combo, note);
      feel.addShake(0.14, comfort);
      hitFlashAlpha = 0.75;
      hitFlashAngle = engine.getPointerAngle();
    } else if (grade === GRADE_GOOD) {
      audio?.playHitFeedback?.("GOOD", engine.combo, 64);
      hitFlashAlpha = 0.5;
      hitFlashAngle = engine.getPointerAngle();
    }
  }

  function onPointerDown(e) {
    if (e.target?.closest?.('[data-ui-control="1"]')) return;
    handleTapAction();
  }

  function onKeyDown(e) {
    if (e.repeat) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Escape") {
      if (engine.status === STATUS_PLAYING) {
        e.preventDefault();
        if (paused) resumeGame();
        else showPauseModal();
      }
      return;
    }
    if (isInteractiveControl(e.target) || isInteractiveControl(document.activeElement)) {
      return;
    }
    if (e.key === " " || e.key === "Enter" || e.key === "j" || e.key === "J" || e.key === "f" || e.key === "F") {
      e.preventDefault();
      if (engine.status === STATUS_FINISHED) {
        restartGame();
      } else if (!paused) {
        handleTapAction();
      }
    }
  }

  function onHudClick(e) {
    const btn = e.target?.closest?.("button[data-action]");
    if (!btn) return;
    btn.blur();
    const act = btn.dataset.action;
    if (act === "exit") {
      persistScore();
      onExit?.();
    } else if (act === "pause") {
      if (engine.status === STATUS_PLAYING && !paused) showPauseModal();
      else if (paused) resumeGame();
    }
  }

  function onModeClick(e) {
    const btn = e.target?.closest?.("button[data-mode]");
    if (!btn) return;
    btn.blur();
    restartGame(btn.dataset.mode);
  }

  function onOverlayClick(e) {
    const btn = e.target?.closest?.("button[data-action]");
    if (!btn) return;
    btn.blur();
    const act = btn.dataset.action;
    if (act === "resume") resumeGame();
    else if (act === "restart") restartGame();
    else if (act === "exit") {
      persistScore();
      onExit?.();
    }
  }

  function onVisibilityChange() {
    if (document.hidden && engine.status === STATUS_PLAYING && !paused) {
      showPauseModal();
    }
  }

  function onWindowBlur() {
    if (engine.status === STATUS_PLAYING && !paused) {
      showPauseModal();
    }
  }

  function render() {
    const comfort = isComfort();
    const theme = comfort ? COMFORT : VIVID;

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

    // Outer harmonic track ring
    const pulseR = RING_R + (comfort ? 0 : engine.ringPulse * 4);
    ctx.beginPath();
    ctx.arc(RING_CX, RING_CY, pulseR, 0, Math.PI * 2);
    ctx.strokeStyle = theme.ringTrack;
    ctx.lineWidth = 6;
    ctx.stroke();

    // 4 cardinal beat ticks (12, 3, 6, 9 o'clock)
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI * 0.5 - Math.PI * 0.5;
      const x1 = RING_CX + Math.cos(a) * (RING_R - 10);
      const y1 = RING_CY + Math.sin(a) * (RING_R - 10);
      const x2 = RING_CX + Math.cos(a) * (RING_R + 10);
      const y2 = RING_CY + Math.sin(a) * (RING_R + 10);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.strokeStyle = theme.ringPulse;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Draw upcoming nodes within a 3.2-beat lookahead window
    const nowBeat = engine.currentBeat;
    for (let i = Math.max(0, engine.nextNodeIdx - 1); i < engine.nodeCount; i++) {
      const st = engine.nodeState[i];
      if (st !== NODE_PENDING) continue;
      const beatsAhead = engine.nodeBeat[i] - nowBeat;
      if (beatsAhead > 3.2) break;
      if (beatsAhead < -0.45) continue;

      const ang = engine.nodeAngle[i];
      const nx = RING_CX + Math.cos(ang) * RING_R;
      const ny = RING_CY + Math.sin(ang) * RING_R;
      const isDouble = engine.nodeKind[i] === NODE_DOUBLE;
      const fill = isDouble ? theme.doubleFill : theme.singleFill;
      const stroke = isDouble ? theme.doubleStroke : theme.singleStroke;

      // Shrinking approach ring telegraph
      if (beatsAhead > 0) {
        const approachR = 13 + Math.min(26, beatsAhead * 14);
        ctx.beginPath();
        ctx.arc(nx, ny, approachR, 0, Math.PI * 2);
        ctx.strokeStyle = fill;
        ctx.globalAlpha = Math.max(0.15, 1 - beatsAhead / 3.2) * (comfort ? 0.55 : 1);
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Dual-coded node shape: Circle = single beat, Diamond = 8th-note double tap
      ctx.save();
      ctx.translate(nx, ny);
      ctx.fillStyle = fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      if (isDouble) {
        ctx.moveTo(0, -13);
        ctx.lineTo(13, 0);
        ctx.lineTo(0, 13);
        ctx.lineTo(-13, 0);
        ctx.closePath();
      } else {
        ctx.arc(0, 0, 12, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Hit burst ring feedback
    if (hitFlashAlpha > 0.02) {
      const fx = RING_CX + Math.cos(hitFlashAngle) * RING_R;
      const fy = RING_CY + Math.sin(hitFlashAngle) * RING_R;
      ctx.save();
      ctx.globalAlpha = hitFlashAlpha * (comfort ? 0.45 : 1);
      ctx.beginPath();
      ctx.arc(fx, fy, 14 + (1 - hitFlashAlpha) * 28, 0, Math.PI * 2);
      ctx.strokeStyle = theme.hitRing;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }

    // Rotating orbital pointer hand & head
    const pAng = engine.getPointerAngle();
    const px = RING_CX + Math.cos(pAng) * RING_R;
    const py = RING_CY + Math.sin(pAng) * RING_R;

    ctx.beginPath();
    ctx.moveTo(RING_CX, RING_CY);
    ctx.lineTo(px, py);
    ctx.strokeStyle = theme.ringPulse;
    ctx.lineWidth = 3;
    ctx.stroke();

    if (!comfort) {
      ctx.beginPath();
      ctx.arc(px, py, 16, 0, Math.PI * 2);
      ctx.fillStyle = theme.pointerGlow;
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(px, py, 8.5, 0, Math.PI * 2);
    ctx.fillStyle = theme.pointer;
    ctx.fill();

    // Center hub telemetry
    ctx.beginPath();
    ctx.arc(RING_CX, RING_CY, 44, 0, Math.PI * 2);
    ctx.fillStyle = theme.panelBg;
    ctx.fill();
    ctx.strokeStyle = theme.ringTrack;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (engine.status === STATUS_READY) {
      ctx.fillStyle = theme.textMain;
      ctx.font = "800 18px system-ui, -apple-system, sans-serif";
      ctx.fillText("點擊開拍", RING_CX, RING_CY - 6);
      ctx.fillStyle = theme.textSub;
      ctx.font = "600 11px system-ui, -apple-system, sans-serif";
      ctx.fillText(`${engine.bpm} BPM`, RING_CX, RING_CY + 14);
    } else {
      ctx.fillStyle = theme.textMain;
      ctx.font = "800 24px system-ui, -apple-system, sans-serif";
      ctx.fillText(String(engine.combo), RING_CX, RING_CY - 6);
      ctx.fillStyle = theme.textSub;
      ctx.font = "600 10px system-ui, -apple-system, sans-serif";
      ctx.fillText("COMBO", RING_CX, RING_CY + 15);
    }

    // Bottom status & judgment telemetry (y = 524..606)
    ctx.fillStyle = theme.panelBg;
    ctx.beginPath();
    ctx.roundRect(24, 526, WORLD_W - 48, 76, 14);
    ctx.fill();

    // Song progress bar
    const prog = Math.max(0, Math.min(1, engine.elapsedSec / Math.max(0.1, engine.durationSec)));
    ctx.fillStyle = theme.ringTrack;
    ctx.beginPath();
    ctx.roundRect(42, 542, WORLD_W - 84, 7, 4);
    ctx.fill();
    ctx.fillStyle = theme.singleFill;
    ctx.beginPath();
    ctx.roundRect(42, 542, Math.max(7, (WORLD_W - 84) * prog), 7, 4);
    ctx.fill();

    // Live judgment or concise hint
    let msg = hasDailySeed ? "每日同盤 ・ 指針重合節點時點擊" : "指針重合圓點／菱形時點擊任意處";
    let msgColor = theme.textSub;
    if (engine.lastJudgeTimer > 0) {
      if (engine.lastGrade === GRADE_PERFECT) {
        msg = "PERFECT";
        msgColor = theme.perfect;
      } else if (engine.lastGrade === GRADE_GREAT) {
        msg = `GREAT (${engine.lastDeltaMs > 0 ? "+" : ""}${engine.lastDeltaMs}ms)`;
        msgColor = theme.great;
      } else if (engine.lastGrade === GRADE_GOOD) {
        msg = `GOOD (${engine.lastDeltaMs > 0 ? "+" : ""}${engine.lastDeltaMs}ms)`;
        msgColor = theme.good;
      } else if (engine.lastGrade === GRADE_MISS) {
        msg = "MISS";
        msgColor = theme.miss;
      }
    }
    ctx.fillStyle = msgColor;
    ctx.font = "700 13px system-ui, -apple-system, sans-serif";
    ctx.fillText(msg, WORLD_W * 0.5, 578);

    ctx.restore();
  }

  function frame(nowMs) {
    if (destroyed) return;
    const dt = lastFrameMs ? (nowMs - lastFrameMs) / 1000 : 0.016;
    lastFrameMs = nowMs;

    const comfort = isComfort();
    feel.step(dt, comfort);
    if (hitFlashAlpha > 0) {
      hitFlashAlpha = Math.max(0, hitFlashAlpha - dt * 3.8);
    }

    if (!paused) {
      const flags = engine.step(dt, getOffsetMs());
      if (flags & 3) triggerGrooveAudio(flags);
      if (flags & 4) {
        audio?.playHitFeedback?.("MISS", 0, 60);
        feel.addShake(0.16, comfort);
      }
      if (flags & 8) {
        showResultModal();
      }
    }

    syncHud();
    render();
    rafId = requestAnimationFrame(frame);
  }

  resize();
  syncModeButtons();
  syncHud();

  window.addEventListener("resize", resize);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("blur", onWindowBlur);
  document.addEventListener("visibilitychange", onVisibilityChange);
  canvas.addEventListener("pointerdown", onPointerDown);
  hud.addEventListener("click", onHudClick);
  modeBar.addEventListener("click", onModeClick);
  overlay.addEventListener("click", onOverlayClick);

  rafId = requestAnimationFrame(frame);

  return function destroy() {
    destroyed = true;
    persistScore();
    if (rafId) cancelAnimationFrame(rafId);
    bgGrad = null;
    bgGradH = -1;
    bgGradComfort = null;
    window.removeEventListener("resize", resize);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("blur", onWindowBlur);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    canvas.removeEventListener("pointerdown", onPointerDown);
    hud.removeEventListener("click", onHudClick);
    modeBar.removeEventListener("click", onModeClick);
    overlay.removeEventListener("click", onOverlayClick);
    container.innerHTML = "";
  };
}
