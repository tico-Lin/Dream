/**
 * Dream 2.0 — BEAT DROP Cartridge (1K / 3K / 5K Multi-Lane Rhythm Arcade)
 * 3-second zero-text visual onboarding, lookahead Web Audio multi-track groove,
 * dynamic 4-stem combo layering, independent multi-finger touch & ergonomic keyboard,
 * and 60fps zero-GC Canvas2D rendering.
 */

import { FeelKit } from "../../core/feel-kit.js";
import { recordGameResult, loadState, updateSettings } from "../../core/storage.js";
import { BEAT_DROP_TRACKS, VALID_LANE_COUNTS, getTrackRecordKey, normalizeLaneCount } from "./tracks.js";
import { BeatDropEngine, clampAudioOffsetMs, computeTapCalibrationOffsetMs } from "./engine.js";

const APPROACH_SEC = 1.45; // Note travel time from top to hit ring
const LOOKAHEAD_SEC = 0.14; // Audio scheduler lookahead window
const DEFAULT_MIX = Object.freeze({ kick: 1, snare: 1, hat: 1, chord: 1, bass: 1, lead: 1 });
const PREVIEW_COOLDOWN_MS = 140;
const HEX_RGB_CACHE = Object.create(null);

const KEY_TO_LANE = Object.freeze({
  1: Object.freeze({
    Space: 0,
    Enter: 0,
    KeyD: 0,
    KeyF: 0,
    KeyJ: 0,
    KeyK: 0,
    ArrowDown: 0,
    ArrowUp: 0,
  }),
  3: Object.freeze({
    KeyD: 0,
    KeyF: 0,
    ArrowLeft: 0,
    Space: 1,
    ArrowDown: 1,
    KeyJ: 2,
    KeyK: 2,
    ArrowRight: 2,
  }),
  5: Object.freeze({
    KeyD: 0,
    KeyF: 1,
    Space: 2,
    KeyJ: 3,
    KeyK: 4,
  }),
});

const LANE_KEY_LABELS = Object.freeze({
  1: Object.freeze([""]),
  3: Object.freeze(["D", "SPACE", "K"]),
  5: Object.freeze(["D", "F", "SPACE", "J", "K"]),
});

const LANE_COLORS_3K = Object.freeze(["#38bdf8", "#00f5d4", "#ff6b9d"]);
const LANE_COLORS_5K = Object.freeze(["#38bdf8", "#a78bfa", "#ffd166", "#00f5d4", "#ff6b9d"]);

const LANE_SUBTITLES = Object.freeze({
  1: "光球落進底部光環時點擊螢幕或按空白鍵，長條音符按住不放。",
  3: "點擊左・中・右三區或按 D · Space · K，長條音符按住不放。",
  5: "五軌支援多指分區觸控，桌機按 D · F · Space · J · K。",
});

export function mountBeatDrop(container, { audio, getSettings, onExit, onScoreSaved }) {
  container.innerHTML = "";
  container.className = "game-stage beat-drop-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
  container.appendChild(canvas);
  const ctx = canvas.getContext("2d");

  // Top floating HUD inside game stage
  const hud = document.createElement("div");
  hud.className = "bd-hud";
  hud.innerHTML = `
    <button class="pill-btn" data-ui-control="1" id="bdBackBtn" aria-label="返回大廳">← 大廳</button>
    <div class="bd-score-box">
      <div class="bd-score-val" id="bdScore">0</div>
      <div class="bd-stems" id="bdStems">
        <span data-stem="1" class="on">DRUM</span>
        <span data-stem="2">BASS</span>
        <span data-stem="3">SYNTH</span>
        <span data-stem="4">MAX</span>
      </div>
    </div>
    <button class="pill-btn" data-ui-control="1" id="bdRestartBtn" aria-label="重新開始">↻</button>
  `;
  container.appendChild(hud);

  // Ready / Track Select / Results Overlay
  const overlay = document.createElement("div");
  overlay.className = "bd-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  container.appendChild(overlay);

  const feel = new FeelKit(160, 24);
  let selectedTrackId = BEAT_DROP_TRACKS[0].id;
  let selectedLanes = 1;
  const engine = new BeatDropEngine(selectedTrackId, selectedLanes);

  let state = "ready"; // ready | playing | results
  let rafId = 0;
  let lastFrameMs = 0;
  let audioStartTime = 0;
  let nextStepIndex = 0;
  let width = 360;
  let height = 640;
  let dpr = 1;
  let destroyed = false;
  let hitFlash = 0;
  let holdGlow = 0;
  let pausedAtAudioTime = 0;
  let resumeGuardUntilMs = 0;
  let lastPreviewMs = 0;
  let audioOffsetMs = clampAudioOffsetMs(loadState().settings?.audioOffsetMs ?? getSettings().audioOffsetMs ?? 0);
  let calibActive = false;
  let calibStartTime = 0;
  let calibNextBeat = 0;
  let calibSamples = [];
  const CALIB_BEAT_SEC = 0.5; // 120 BPM metronome driven by existing rAF loop (zero extra timers)
  const CALIB_REQUIRED_TAPS = 4;
  const CALIB_MAX_BEATS = 16;

  function formatOffsetLabel(ms) {
    return `${ms >= 0 ? "+" : ""}${ms}ms`;
  }

  function setAudioOffsetMs(nextMs) {
    audioOffsetMs = clampAudioOffsetMs(nextMs);
    updateSettings({ audioOffsetMs });
  }

  function stopCalibration() {
    if (!calibActive) return;
    calibActive = false;
    calibStartTime = 0;
    calibNextBeat = 0;
    calibSamples = [];
  }

  // Zero-GC preallocated multi-lane layout & per-lane visual/input buffers
  const hitPt = { x: 180, y: 499.2, radius: 34.2 };
  const layout = { left: 90, totalW: 180, laneW: 180, hitY: 499.2, radius: 34.2, lanes: 1 };
  const laneXs = new Float64Array(5);
  const laneFlash = new Float32Array(5);
  const laneHoldGlow = new Float32Array(5);
  const lanePressCount = new Uint8Array(5);
  const pointerLaneMap = new Map();
  const keyLaneMap = new Map();

  let bgGrad = null;
  let bgGradComfort = null;
  let bgGradH = 0;
  let auraGrad = null;
  let auraGradTrackId = null;
  let auraGradComfort = null;
  let auraGradW = 0;
  let auraGradH = 0;
  let lastHudScore = -1;
  let lastHudStem = -1;

  const scoreEl = hud.querySelector("#bdScore");
  const stemEls = Array.from(hud.querySelectorAll("#bdStems span"));
  const backBtn = hud.querySelector("#bdBackBtn");
  const restartBtn = hud.querySelector("#bdRestartBtn");

  function resize() {
    const rect = container.getBoundingClientRect();
    width = Math.max(280, rect.width || window.innerWidth);
    height = Math.max(420, rect.height || window.innerHeight);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function computeLayout() {
    const lanes = engine.laneCount;
    let totalW;
    if (lanes === 1) {
      totalW = Math.min(180, width * 0.42);
    } else if (lanes === 3) {
      totalW = Math.min(348, Math.max(264, width - 24));
    } else {
      // 5K: guarantee >= 60px per lane on 360px mobile portrait (344 / 5 = 68.8px)
      totalW = Math.min(460, Math.max(300, width - 16));
    }
    const left = (width - totalW) * 0.5;
    const laneW = totalW / lanes;
    const hitY = height * 0.78;
    const radius =
      lanes === 1
        ? Math.max(30, Math.min(44, width * 0.095))
        : Math.max(21, Math.min(36, laneW * 0.36));

    layout.left = left;
    layout.totalW = totalW;
    layout.laneW = laneW;
    layout.hitY = hitY;
    layout.radius = radius;
    layout.lanes = lanes;

    for (let l = 0; l < lanes; l++) {
      laneXs[l] = left + (l + 0.5) * laneW;
    }

    hitPt.x = width * 0.5;
    hitPt.y = hitY;
    hitPt.radius = radius;
    return layout;
  }

  function getLaneColor(lane, track) {
    if (engine.laneCount === 1) return track.accent;
    if (engine.laneCount === 3) return LANE_COLORS_3K[lane] || track.accent;
    return LANE_COLORS_5K[lane] || track.accent;
  }

  function clearActiveInputs() {
    pointerLaneMap.clear();
    keyLaneMap.clear();
    lanePressCount.fill(0);
  }

  function renderReadyOverlay(focusSelector = null) {
    const saved = loadState().records["beat-drop"]?.tracks || {};
    const laneBtns = VALID_LANE_COUNTS.map((n) => {
      const active = n === selectedLanes ? "selected" : "";
      const tag = n === 1 ? "1 軌" : n === 3 ? "3 軌" : "5 軌";
      return `<button class="bd-lane-btn ${active}" type="button" aria-pressed="${n === selectedLanes ? "true" : "false"}" data-ui-control="1" data-lanes="${n}">${tag}</button>`;
    }).join("");

    const trackCards = BEAT_DROP_TRACKS.map((t) => {
      const recKey = getTrackRecordKey(t.id, selectedLanes);
      const rec = saved[recKey];
      const active = t.id === selectedTrackId ? "selected" : "";
      const filledStars = Math.max(0, Math.min(3, Math.round(t.stars || 1)));
      const stars = "★".repeat(filledStars) + "☆".repeat(3 - filledStars);
      const badge = rec ? `最佳 ${rec.bestScore.toLocaleString()} · ${rec.bestRank}` : `${t.bpm} BPM`;
      return `
        <button class="bd-track-card ${active}" type="button" aria-pressed="${t.id === selectedTrackId ? "true" : "false"}" data-ui-control="1" data-track="${t.id}" style="--track-accent:${t.accent}">
          <div class="bd-track-top">
            <span class="bd-track-title">${t.title}</span>
            <span class="bd-track-stars">${stars}</span>
          </div>
          <div class="bd-track-sub">${t.subtitle} · ${badge}</div>
        </button>
      `;
    }).join("");

    overlay.classList.remove("hidden");
    overlay.innerHTML = `
      <div class="bd-card" data-ui-control="1">
        <div class="bd-badge">DREAM 2.0 · ${selectedLanes} 軌街機節奏</div>
        <h2 class="bd-title">節拍重擊</h2>
        <p class="bd-subtitle">${LANE_SUBTITLES[selectedLanes]}</p>
        <div class="bd-lane-switch" role="group" aria-label="軌道數選擇">${laneBtns}</div>
        <div class="bd-track-list">${trackCards}</div>
        <div class="bd-calib-bar" role="group" aria-label="音畫延遲校準">
          <span class="bd-calib-label">🎧 延遲</span>
          <button class="bd-calib-btn" type="button" data-ui-control="1" id="bdOffsetDec" aria-label="減少延遲 5 毫秒">−5</button>
          <span class="bd-calib-val" id="bdOffsetVal" aria-live="polite">${formatOffsetLabel(audioOffsetMs)}</span>
          <button class="bd-calib-btn" type="button" data-ui-control="1" id="bdOffsetInc" aria-label="增加延遲 5 毫秒">+5</button>
          <button class="bd-calib-tap${calibActive ? " is-active" : ""}" type="button" data-ui-control="1" id="bdCalibTapBtn" aria-pressed="${calibActive ? "true" : "false"}">${calibActive ? `跟拍點 ${calibSamples.length}/${CALIB_REQUIRED_TAPS}` : "點測"}</button>
        </div>
        <button class="primary-cta" type="button" data-ui-control="1" id="bdStartBtn">開始打拍子</button>
      </div>
    `;

    overlay.querySelectorAll("[data-lanes]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const viaKeyboard = e.detail === 0;
        if (!viaKeyboard) btn.blur();
        audio.unlock();
        audio.playUiClick(780);
        selectedLanes = normalizeLaneCount(btn.dataset.lanes);
        engine.loadTrack(selectedTrackId, selectedLanes);
        renderReadyOverlay(viaKeyboard ? `[data-lanes="${selectedLanes}"]` : null);
      });
    });

    overlay.querySelectorAll("[data-track]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const viaKeyboard = e.detail === 0;
        if (!viaKeyboard) btn.blur();
        audio.unlock();
        audio.playUiClick(720);
        selectedTrackId = btn.dataset.track;
        engine.loadTrack(selectedTrackId, selectedLanes);
        const nowMs = performance.now();
        const previewChord = engine.track.chords && engine.track.chords[0];
        if (audio.ctx && previewChord && previewChord.length > 0 && nowMs - lastPreviewMs >= PREVIEW_COOLDOWN_MS) {
          lastPreviewMs = nowMs;
          const comfort = Boolean(getSettings().comfortMode);
          const mix = engine.track.mix || DEFAULT_MIX;
          const previewGain = (comfort ? 0.11 : 0.16) * (mix.chord ?? 1);
          audio.playChord(audio.currentTime + 0.01, previewChord, 0.28, previewGain);
        }
        renderReadyOverlay(viaKeyboard ? `[data-track="${selectedTrackId}"]` : null);
      });
    });

    const decBtn = overlay.querySelector("#bdOffsetDec");
    const incBtn = overlay.querySelector("#bdOffsetInc");
    const tapBtn = overlay.querySelector("#bdCalibTapBtn");
    const valEl = overlay.querySelector("#bdOffsetVal");

    if (decBtn) {
      decBtn.addEventListener("click", (e) => {
        if (e.detail > 0) decBtn.blur();
        stopCalibration();
        audio.unlock();
        audio.playUiClick(620);
        setAudioOffsetMs(audioOffsetMs - 5);
        renderReadyOverlay(e.detail === 0 ? "#bdOffsetDec" : null);
      });
    }
    if (incBtn) {
      incBtn.addEventListener("click", (e) => {
        if (e.detail > 0) incBtn.blur();
        stopCalibration();
        audio.unlock();
        audio.playUiClick(760);
        setAudioOffsetMs(audioOffsetMs + 5);
        renderReadyOverlay(e.detail === 0 ? "#bdOffsetInc" : null);
      });
    }
    if (tapBtn) {
      tapBtn.addEventListener("click", (e) => {
        const viaKeyboard = e.detail === 0;
        if (!viaKeyboard) tapBtn.blur();
        audio.unlock();
        if (!calibActive) {
          calibActive = true;
          calibStartTime = audio.currentTime + 0.15;
          calibNextBeat = 0;
          calibSamples = [];
          renderReadyOverlay(viaKeyboard ? "#bdCalibTapBtn" : null);
          return;
        }
        const now = audio.currentTime;
        const beatPos = (now - calibStartTime) / CALIB_BEAT_SEC;
        if (beatPos >= -0.45) {
          const nearestBeat = Math.max(0, Math.round(beatPos));
          const deltaMs = (now - (calibStartTime + nearestBeat * CALIB_BEAT_SEC)) * 1000;
          if (Math.abs(deltaMs) <= 250) {
            calibSamples.push(deltaMs);
          }
        }
        if (calibSamples.length >= CALIB_REQUIRED_TAPS) {
          const calibrated = computeTapCalibrationOffsetMs(calibSamples, audioOffsetMs);
          setAudioOffsetMs(calibrated);
          stopCalibration();
          audio.playUiClick(980);
          renderReadyOverlay(viaKeyboard ? "#bdCalibTapBtn" : null);
        } else {
          tapBtn.textContent = `跟拍點 ${calibSamples.length}/${CALIB_REQUIRED_TAPS}`;
          if (valEl) valEl.textContent = formatOffsetLabel(audioOffsetMs);
        }
      });
    }

    const startBtn = overlay.querySelector("#bdStartBtn");
    startBtn.addEventListener("click", (e) => {
      if (e.detail > 0) startBtn.blur();
      stopCalibration();
      startTrack(selectedTrackId, selectedLanes);
    });
    if (focusSelector) {
      const activeTrackBtn = overlay.querySelector(focusSelector);
      if (activeTrackBtn && typeof activeTrackBtn.focus === "function") {
        activeTrackBtn.focus({ preventScroll: true });
      }
    }
  }

  function renderResultsOverlay(summary, isNewBest) {
    overlay.classList.remove("hidden");
    overlay.innerHTML = `
      <div class="bd-card bd-results" data-ui-control="1">
        <div class="bd-rank-badge rank-${summary.rank}">${summary.rank}</div>
        ${isNewBest ? '<div class="bd-new-best">NEW BEST! 刷新紀錄</div>' : ""}
        <h2 class="bd-title">${engine.track.title} · ${summary.laneCount}K</h2>
        <div class="bd-big-score">${summary.score.toLocaleString()}</div>
        <div class="bd-stats-grid">
          <div><span>準確率</span><strong>${summary.accuracy}%</strong></div>
          <div><span>最高連擊</span><strong>${summary.combo}</strong></div>
          <div><span>PERFECT</span><strong>${summary.counts.PERFECT}</strong></div>
          <div><span>MISS</span><strong>${summary.counts.MISS}</strong></div>
        </div>
        <div class="bd-actions">
          <button class="primary-cta" type="button" data-ui-control="1" id="bdPlayAgain">再來一局</button>
          <button class="secondary-cta" type="button" data-ui-control="1" id="bdChangeTrack">換首歌</button>
        </div>
      </div>
    `;

    const playAgainBtn = overlay.querySelector("#bdPlayAgain");
    const changeTrackBtn = overlay.querySelector("#bdChangeTrack");
    playAgainBtn.addEventListener("click", (e) => {
      if (e.detail > 0) playAgainBtn.blur();
      startTrack(selectedTrackId, selectedLanes);
    });
    changeTrackBtn.addEventListener("click", (e) => {
      if (e.detail > 0) changeTrackBtn.blur();
      audio.playUiClick(580);
      state = "ready";
      renderReadyOverlay();
    });
    if (playAgainBtn && typeof playAgainBtn.focus === "function") {
      playAgainBtn.focus({ preventScroll: true });
    }
  }

  function renderPauseOverlay() {
    overlay.classList.remove("hidden");
    overlay.innerHTML = `
      <div class="bd-card" data-ui-control="1">
        <div class="bd-badge">BEAT DROP · ${engine.laneCount} 軌 · 已暫停</div>
        <h2 class="bd-title">${engine.track.title}</h2>
        <div class="bd-actions">
          <button class="primary-cta" data-ui-control="1" id="bdResumeBtn" type="button">▶ 繼續打拍子</button>
          <button class="secondary-cta" data-ui-control="1" id="bdPauseRestartBtn" type="button">↻ 重來</button>
          <button class="secondary-cta" data-ui-control="1" id="bdPauseExitBtn" type="button">← 大廳</button>
        </div>
      </div>
    `;
    const resumeBtn = overlay.querySelector("#bdResumeBtn");
    const pauseRestartBtn = overlay.querySelector("#bdPauseRestartBtn");
    const pauseExitBtn = overlay.querySelector("#bdPauseExitBtn");
    resumeBtn.addEventListener("click", (e) => {
      if (e.detail > 0) resumeBtn.blur();
      setPaused(false);
    });
    pauseRestartBtn.addEventListener("click", (e) => {
      if (e.detail > 0) pauseRestartBtn.blur();
      audio.playUiClick(660);
      startTrack(selectedTrackId, selectedLanes);
    });
    pauseExitBtn.addEventListener("click", (e) => {
      if (e.detail > 0) pauseExitBtn.blur();
      audio.playUiClick(520);
      onExit();
    });
    if (resumeBtn && typeof resumeBtn.focus === "function") resumeBtn.focus({ preventScroll: true });
  }

  function setPaused(nextPaused) {
    if (state !== "playing") return false;
    const target = Boolean(nextPaused);
    if (engine.paused === target) return engine.paused;

    if (target) {
      clearActiveInputs();
      engine.setPaused(true);
      pausedAtAudioTime = audio.currentTime;
      renderPauseOverlay();
    } else {
      audio.unlock();
      const pauseDelta = Math.max(0, audio.currentTime - pausedAtAudioTime);
      audioStartTime += pauseDelta;
      lastFrameMs = 0;
      resumeGuardUntilMs = performance.now() + 180;
      engine.setPaused(false);
      overlay.classList.add("hidden");
      audio.playUiClick(720);
    }
    return engine.paused;
  }

  function startTrack(trackId, laneCount = selectedLanes) {
    stopCalibration();
    audio.unlock();
    selectedTrackId = trackId;
    selectedLanes = normalizeLaneCount(laneCount);
    clearActiveInputs();
    engine.loadTrack(trackId, selectedLanes);
    feel.reset();
    nextStepIndex = 0;
    hitFlash = 0;
    holdGlow = 0;
    laneFlash.fill(0);
    laneHoldGlow.fill(0);
    pausedAtAudioTime = 0;
    resumeGuardUntilMs = 0;
    state = "playing";
    overlay.classList.add("hidden");
    audioStartTime = audio.currentTime + 0.08;
    updateHud(true);
  }

  function getSongTimeSec() {
    if (state !== "playing") return 0;
    if (engine.paused) return engine.songTimeSec;
    const offsetSec = clampAudioOffsetMs(audioOffsetMs) / 1000;
    return audio.currentTime - audioStartTime - offsetSec;
  }

  function scheduleMusic() {
    if (state !== "playing" || engine.paused || !audio.ctx) return;
    const track = engine.track;
    const stepDur = engine.secPerBeat / 4; // 16th note
    const totalSteps = engine.totalBeats * 4;
    const now = audio.currentTime;
    const comfort = Boolean(getSettings().comfortMode);
    const mix = track.mix || DEFAULT_MIX;
    const gainScale = comfort ? 0.8 : 1.0;

    while (nextStepIndex < totalSteps) {
      const stepTime = audioStartTime + nextStepIndex * stepDur;
      if (stepTime > now + LOOKAHEAD_SEC) break;

      const stepInBar = nextStepIndex % 16;
      const barIndex = Math.floor(nextStepIndex / 16);
      const isCountIn = barIndex === 0;
      const progBar = (barIndex - 1) % 4;
      const stem = engine.stemLevel;

      if (isCountIn) {
        if (stepInBar % 4 === 0) {
          audio.playKick(stepTime, 0.72 * mix.kick * gainScale);
          audio.playHat(stepTime, false, 0.35 * mix.hat * gainScale);
          feel.triggerBassPump(0.45, comfort);
        }
      } else {
        if (track.kick[stepInBar]) {
          audio.playKick(stepTime, (stem >= 4 ? 0.92 : 0.82) * mix.kick * gainScale);
          feel.triggerBassPump(stem >= 4 ? 0.85 : 0.55, comfort);
        }
        if (track.snare[stepInBar]) {
          audio.playSnare(stepTime, 0.62 * mix.snare * gainScale);
        }
        if (track.hat[stepInBar]) {
          audio.playHat(stepTime, track.hat[stepInBar] === 2, 0.34 * mix.hat * gainScale);
        }
        if (stepInBar === 0 || stepInBar === 8) {
          const chord = track.chords[progBar];
          audio.playChord(stepTime, chord, stepDur * 7.5, (stepInBar === 0 ? 0.16 : 0.1) * mix.chord * gainScale);
        }

        if (stem >= 2) {
          const bassMidi = track.bassBars[progBar][stepInBar];
          if (bassMidi > 0) {
            audio.playBass(stepTime, bassMidi, stepDur * 1.9, 0.34 * mix.bass * gainScale);
          }
        }

        if (stem >= 3) {
          const leadMidi = track.leadBars[progBar][stepInBar];
          if (leadMidi > 0) {
            audio.playLead(stepTime, leadMidi, stepDur * 1.8, (stem >= 4 ? 0.23 : 0.18) * mix.lead * gainScale);
          }
        }
      }

      nextStepIndex += 1;
    }
  }

  function updateHud(force = false) {
    const score = engine.score;
    const stem = engine.stemLevel;
    if (force || score !== lastHudScore) {
      lastHudScore = score;
      scoreEl.textContent = score.toLocaleString();
    }
    if (force || stem !== lastHudStem) {
      lastHudStem = stem;
      for (let i = 0; i < stemEls.length; i++) {
        stemEls[i].classList.toggle("on", i + 1 <= stem);
      }
    }
  }

  function handlePress(ev) {
    if (state !== "playing" || engine.paused || performance.now() < resumeGuardUntilMs) return;
    const lane = ev && typeof ev.lane === "number" ? ev.lane : 0;
    const t = getSongTimeSec();
    const comfort = Boolean(getSettings().comfortMode);
    computeLayout();
    const lx = laneXs[lane];
    const ly = layout.hitY;
    const res = engine.press(t, lane);

    if (res.hit) {
      const laneColor = getLaneColor(lane, engine.track);
      const color =
        res.grade === "PERFECT" ? laneColor : res.grade === "GREAT" ? "#ffd166" : "#a8dadc";
      audio.playHitFeedback(res.grade, res.combo, engine.track.rootMidi);
      feel.kickRingSpring(res.grade === "PERFECT" ? 5.2 : 3.4, comfort);
      feel.addShake(res.grade === "PERFECT" ? 0.36 : 0.18, comfort);
      feel.spawnBurst(lx, ly, res.grade === "PERFECT" ? 18 : 10, color, 110, 340, 5, comfort);
      feel.spawnRing(lx, ly, layout.radius, layout.radius * 2.5, color, 0.32, 5, comfort);
      feel.vibrate(res.grade === "PERFECT" ? 14 : 8, comfort);
      hitFlash = comfort ? 0.45 : 1.0;
      laneFlash[lane] = comfort ? 0.45 : 1.0;
      updateHud();
    } else {
      feel.kickRingSpring(1.8, comfort);
      hitFlash = comfort ? 0.2 : 0.35;
      laneFlash[lane] = comfort ? 0.2 : 0.42;
    }
  }

  function handleRelease(ev) {
    if (state !== "playing" || engine.paused) return;
    if (ev && ev.activeCount > 0) return;
    const lane = ev && typeof ev.lane === "number" ? ev.lane : 0;
    const t = getSongTimeSec();
    const comfort = Boolean(getSettings().comfortMode);
    computeLayout();
    const lx = laneXs[lane];
    const ly = layout.hitY;
    const res = engine.release(t, lane);
    if (res.released && res.cleared) {
      const laneColor = getLaneColor(lane, engine.track);
      audio.playHitFeedback("PERFECT", engine.combo, engine.track.rootMidi);
      feel.spawnBurst(lx, ly, 20, laneColor, 120, 360, 5, comfort);
      feel.spawnRing(lx, ly, layout.radius, layout.radius * 2.7, laneColor, 0.34, 5, comfort);
      feel.addShake(0.32, comfort);
      updateHud();
    }
  }

  function resolvePointerLane(clientX) {
    computeLayout();
    if (layout.lanes === 1) return 0;
    const rect = container.getBoundingClientRect();
    const localX = clientX - (rect.left || 0);
    const raw = Math.floor((localX - layout.left) / layout.laneW);
    return Math.max(0, Math.min(layout.lanes - 1, raw));
  }

  function onPointerDown(e) {
    if (e.target && e.target.closest && e.target.closest("[data-ui-control]")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (state !== "playing" || engine.paused) return;
    if (e.cancelable) e.preventDefault();
    const pid = e.pointerId ?? 0;
    if (pointerLaneMap.has(pid)) return;
    const lane = resolvePointerLane(e.clientX ?? width * 0.5);
    pointerLaneMap.set(pid, lane);
    lanePressCount[lane] += 1;
    handlePress({ source: e.pointerType || "pointer", lane, activeCount: lanePressCount[lane] });
  }

  function onPointerUp(e) {
    const pid = e.pointerId ?? 0;
    if (!pointerLaneMap.has(pid)) return;
    const lane = pointerLaneMap.get(pid);
    pointerLaneMap.delete(pid);
    if (lanePressCount[lane] > 0) lanePressCount[lane] -= 1;
    handleRelease({ source: e.pointerType || "pointer", lane, activeCount: lanePressCount[lane] });
  }

  function onPlayKeyDown(e) {
    if (state !== "playing" || e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "BUTTON") return;
    if (e.target && typeof e.target.closest === "function" && e.target.closest("[data-ui-control]")) return;

    if (!e.repeat && (e.code === "Escape" || e.code === "KeyP")) {
      e.preventDefault();
      setPaused(!engine.paused);
      return;
    }

    if (engine.paused) return;
    const map = KEY_TO_LANE[engine.laneCount] || KEY_TO_LANE[1];
    if (!Object.prototype.hasOwnProperty.call(map, e.code)) return;
    if (e.repeat) {
      e.preventDefault();
      return;
    }
    e.preventDefault();
    if (keyLaneMap.has(e.code)) return;
    const lane = map[e.code];
    keyLaneMap.set(e.code, lane);
    lanePressCount[lane] += 1;
    handlePress({ source: "keyboard", code: e.code, lane, activeCount: lanePressCount[lane] });
  }

  function onPlayKeyUp(e) {
    if (!keyLaneMap.has(e.code)) return;
    const lane = keyLaneMap.get(e.code);
    keyLaneMap.delete(e.code);
    if (lanePressCount[lane] > 0) lanePressCount[lane] -= 1;
    handleRelease({ source: "keyboard", code: e.code, lane, activeCount: lanePressCount[lane] });
  }

  backBtn.addEventListener("click", (e) => {
    if (e.detail > 0) backBtn.blur();
    audio.playUiClick(520);
    onExit();
  });

  restartBtn.addEventListener("click", (e) => {
    if (e.detail > 0) restartBtn.blur();
    audio.playUiClick(660);
    if (state === "playing" || state === "results") {
      startTrack(selectedTrackId, selectedLanes);
    }
  });

  function drawScene(songTime) {
    const comfort = Boolean(getSettings().comfortMode);
    const track = engine.track;
    computeLayout();
    const lanes = layout.lanes;
    const laneLeft = layout.left;
    const laneRight = layout.left + layout.totalW;
    const laneTop = 76;
    const travelPx = layout.hitY - laneTop;
    const pxPerSec = travelPx / APPROACH_SEC;

    ctx.save();
    ctx.translate(feel.shakeX, feel.shakeY);

    // 1. Deep arcade backdrop with cached gradient (zero per-frame allocation)
    if (!bgGrad || bgGradComfort !== comfort || bgGradH !== height) {
      bgGrad = ctx.createLinearGradient(0, 0, 0, height);
      bgGrad.addColorStop(0, comfort ? "#12151f" : "#0b0d17");
      bgGrad.addColorStop(1, comfort ? "#181d2b" : "#141026");
      bgGradComfort = comfort;
      bgGradH = height;
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(-20, -20, width + 40, height + 40);

    if (
      !auraGrad ||
      auraGradTrackId !== track.id ||
      auraGradComfort !== comfort ||
      auraGradW !== width ||
      auraGradH !== height
    ) {
      const baseAuraR = Math.max(width, height) * 0.55;
      auraGrad = ctx.createRadialGradient(hitPt.x, hitPt.y, 12, hitPt.x, hitPt.y, baseAuraR);
      auraGrad.addColorStop(0, hexAlpha(track.accent, comfort ? 0.14 : 0.28));
      auraGrad.addColorStop(0.55, hexAlpha(track.secondary, comfort ? 0.05 : 0.1));
      auraGrad.addColorStop(1, "rgba(0,0,0,0)");
      auraGradTrackId = track.id;
      auraGradComfort = comfort;
      auraGradW = width;
      auraGradH = height;
    }
    ctx.save();
    ctx.globalAlpha = comfort ? 0.72 + feel.bassPump * 0.18 : 0.68 + feel.bassPump * 0.32;
    ctx.fillStyle = auraGrad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    // 2. Luminous multi-lane runway & active press beams
    ctx.fillStyle = "rgba(255,255,255,0.035)";
    ctx.fillRect(laneLeft, 0, layout.totalW, height);

    for (let l = 0; l < lanes; l++) {
      const glow = Math.max(laneFlash[l], lanePressCount[l] > 0 ? (comfort ? 0.22 : 0.4) : 0);
      if (glow > 0.01) {
        const lCol = getLaneColor(l, track);
        ctx.fillStyle = hexAlpha(lCol, glow * (comfort ? 0.12 : 0.22));
        ctx.fillRect(laneLeft + l * layout.laneW, 0, layout.laneW, height);
      }
    }

    // Outer borders
    ctx.strokeStyle = hexAlpha(track.accent, 0.25);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(laneLeft, 0);
    ctx.lineTo(laneLeft, height);
    ctx.moveTo(laneRight, 0);
    ctx.lineTo(laneRight, height);
    ctx.stroke();

    // Internal lane dividers for 3K / 5K
    if (lanes > 1) {
      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let l = 1; l < lanes; l++) {
        const dx = laneLeft + l * layout.laneW;
        ctx.moveTo(dx, 0);
        ctx.lineTo(dx, height);
      }
      ctx.stroke();
    }

    // 3. Beat grid lines scrolling smoothly (strong bar downbeat b % 4 === 0 vs weak beats)
    if (state === "playing") {
      const startBeat = Math.max(0, Math.floor((songTime - 0.2) / engine.secPerBeat));
      const endBeat = Math.ceil((songTime + APPROACH_SEC) / engine.secPerBeat);

      ctx.strokeStyle = "rgba(255,255,255,0.075)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let b = startBeat; b <= endBeat; b++) {
        if (b % 4 === 0) continue;
        const dt = b * engine.secPerBeat - songTime;
        const y = layout.hitY - dt * pxPerSec;
        if (y < 0 || y > height) continue;
        ctx.moveTo(laneLeft, y);
        ctx.lineTo(laneRight, y);
      }
      ctx.stroke();

      ctx.strokeStyle = hexAlpha(track.accent, comfort ? 0.18 : 0.28);
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let b = startBeat; b <= endBeat; b++) {
        if (b % 4 !== 0) continue;
        const dt = b * engine.secPerBeat - songTime;
        const y = layout.hitY - dt * pxPerSec;
        if (y < 0 || y > height) continue;
        ctx.moveTo(laneLeft, y);
        ctx.lineTo(laneRight, y);
      }
      ctx.stroke();
    }

    // 4. Target Hit Rings (per lane) + horizontal judge line in multi-lane
    if (lanes > 1) {
      ctx.strokeStyle = "rgba(255,255,255,0.22)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(laneLeft, layout.hitY);
      ctx.lineTo(laneRight, layout.hitY);
      ctx.stroke();
    }

    const keyLabels = LANE_KEY_LABELS[lanes] || LANE_KEY_LABELS[1];
    for (let l = 0; l < lanes; l++) {
      const lx = laneXs[l];
      const lCol = getLaneColor(l, track);
      const lFlash = laneFlash[l];
      const lHold = laneHoldGlow[l];
      const lScale = 1 + (feel.ringScale - 1) * (lanes === 1 ? 1 : 0.45) + lFlash * 0.12;
      const targetR = layout.radius * lScale;

      ctx.strokeStyle = hexAlpha(lCol, 0.55 + lFlash * 0.45);
      ctx.lineWidth = (lanes === 1 ? 4 : 3) + lFlash * 2.5;
      ctx.beginPath();
      ctx.arc(lx, layout.hitY, targetR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = hexAlpha(lCol, 0.12 + lFlash * 0.28 + lHold * 0.25);
      ctx.beginPath();
      ctx.arc(lx, layout.hitY, targetR * 0.82, 0, Math.PI * 2);
      ctx.fill();

      if (lanes > 1 && keyLabels[l]) {
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(255,255,255,0.58)";
        ctx.font = lanes === 5 ? "700 10px system-ui, -apple-system, sans-serif" : "700 11px system-ui, -apple-system, sans-serif";
        ctx.fillText(keyLabels[l], lx, layout.hitY + layout.radius + 18);
      }
    }

    // 5. 3-second count-in pulse (Bar 0)
    if (state === "playing" && songTime < engine.countInBeats * engine.secPerBeat) {
      const beatsLeft = Math.max(1, Math.ceil(engine.countInBeats - songTime / engine.secPerBeat));
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 44px system-ui, -apple-system, sans-serif";
      ctx.fillText(String(beatsLeft), hitPt.x, layout.hitY - 120);
      ctx.fillStyle = hexAlpha(track.accent, 0.92);
      ctx.font = "600 15px system-ui, -apple-system, sans-serif";
      ctx.fillText(lanes === 1 ? "跟著光環點一下！" : `準備迎接 ${lanes} 軌節拍！`, hitPt.x, layout.hitY + layout.radius + 42);
      ctx.restore();
    }

    // 6. Notes (Tap Orbs + Hold Ribbons per lane)
    if (state === "playing") {
      const notes = engine.notes;
      const noteR = layout.radius * 0.64;
      for (let i = 0; i < notes.length; i++) {
        const n = notes[i];
        if (n.judged && !n.holding) continue;
        const dtStart = n.timeSec - songTime;
        const dtEnd = n.endTimeSec - songTime;
        if (dtStart > APPROACH_SEC + 0.1) break;
        if (dtEnd < -0.22) continue;

        const nx = laneXs[n.lane] ?? hitPt.x;
        const nCol = getLaneColor(n.lane, track);
        const yHead = n.holding ? layout.hitY : layout.hitY - dtStart * pxPerSec;

        if (n.type === "hold") {
          const yTail = layout.hitY - dtEnd * pxPerSec;
          const ribbonW = noteR * 1.1;
          const topY = Math.min(yHead, yTail);
          const botY = Math.max(yHead, yTail);
          const ribbonH = Math.max(12, botY - topY);
          ctx.fillStyle = nCol;
          ctx.beginPath();
          ctx.roundRect(nx - ribbonW * 0.5, topY, ribbonW, ribbonH, ribbonW * 0.5);
          ctx.fill();
          ctx.fillStyle = track.secondary;
          ctx.beginPath();
          ctx.roundRect(nx - ribbonW * 0.28, topY + 2, ribbonW * 0.56, Math.max(8, ribbonH - 4), ribbonW * 0.28);
          ctx.fill();

          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(nx, yTail, noteR * 0.45, 0, Math.PI * 2);
          ctx.fill();
        }

        // Head orb
        ctx.fillStyle = n.type === "hold" ? track.secondary : nCol;
        ctx.beginPath();
        ctx.arc(nx, yHead, noteR, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "rgba(255,255,255,0.88)";
        ctx.beginPath();
        ctx.arc(nx, yHead, noteR * 0.44, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 7. FeelKit shockwaves & particles
    feel.render(ctx);

    // 8. Center Combo & Judgement feedback
    if (state === "playing") {
      if (engine.combo >= 2) {
        ctx.save();
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = hexAlpha("#ffffff", 0.95);
        ctx.font = "900 54px system-ui, -apple-system, sans-serif";
        ctx.fillText(String(engine.combo), hitPt.x, height * 0.34);
        ctx.fillStyle = hexAlpha(track.accent, 0.9);
        ctx.font = "700 13px system-ui, -apple-system, sans-serif";
        ctx.fillText(`COMBO · ${engine.multiplier}x`, hitPt.x, height * 0.34 + 36);
        ctx.restore();
      }

      if (engine.lastFeedback && songTime - engine.lastFeedback.at < 0.55) {
        const age = (songTime - engine.lastFeedback.at) / 0.55;
        const fb = engine.lastFeedback;
        const fbColor =
          fb.grade === "PERFECT"
            ? track.accent
            : fb.grade === "GREAT"
              ? "#ffd166"
              : fb.grade === "MISS"
                ? "#ff5c7c"
                : "#a8dadc";
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - age * age);
        ctx.textAlign = "center";
        ctx.fillStyle = fbColor;
        ctx.font = "800 22px system-ui, -apple-system, sans-serif";
        ctx.fillText(fb.label, hitPt.x, layout.hitY - layout.radius - 28 - age * 18);
        if (fb.hint) {
          ctx.font = "600 12px system-ui, -apple-system, sans-serif";
          ctx.fillStyle = "rgba(255,255,255,0.75)";
          ctx.fillText(fb.hint, hitPt.x, layout.hitY - layout.radius - 8 - age * 18);
        }
        ctx.restore();
      }

      // Top slim progress bar
      ctx.fillStyle = "rgba(255,255,255,0.1)";
      ctx.fillRect(0, 0, width, 4);
      ctx.fillStyle = track.accent;
      ctx.fillRect(0, 0, width * engine.progress, 4);
    }

    ctx.restore();
  }

  function frame(nowMs) {
    if (destroyed) return;
    const dt = lastFrameMs ? Math.min(0.05, (nowMs - lastFrameMs) / 1000) : 1 / 60;
    lastFrameMs = nowMs;

    const comfort = Boolean(getSettings().comfortMode);
    hitFlash = Math.max(0, hitFlash - dt * 5.2);
    holdGlow = engine.activeHold ? Math.min(1, holdGlow + dt * 8) : Math.max(0, holdGlow - dt * 6);
    for (let l = 0; l < engine.laneCount; l++) {
      laneFlash[l] = Math.max(0, laneFlash[l] - dt * 5.2);
      laneHoldGlow[l] = engine.activeHolds[l]
        ? Math.min(1, laneHoldGlow[l] + dt * 8)
        : Math.max(0, laneHoldGlow[l] - dt * 6);
    }
    feel.step(dt, comfort);

    if (state === "ready" && calibActive) {
      const now = audio.currentTime;
      if (calibNextBeat >= CALIB_MAX_BEATS && now > calibStartTime + CALIB_MAX_BEATS * CALIB_BEAT_SEC) {
        stopCalibration();
        renderReadyOverlay();
      } else if (now >= calibStartTime + calibNextBeat * CALIB_BEAT_SEC - 0.02 && calibNextBeat < CALIB_MAX_BEATS) {
        audio.playUiClick(calibNextBeat % 4 === 0 ? 960 : 720);
        calibNextBeat += 1;
      }
    }

    const songTime = getSongTimeSec();
    if (state === "playing" && !engine.paused) {
      scheduleMusic();
      const events = engine.update(songTime);
      computeLayout();
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        const lx = laneXs[ev.lane ?? 0] ?? hitPt.x;
        const ly = layout.hitY;
        const lCol = getLaneColor(ev.lane ?? 0, engine.track);
        if (ev.type === "miss") {
          audio.playHitFeedback("MISS", 0, engine.track.rootMidi);
          feel.addShake(0.25, comfort);
          updateHud();
        } else if (ev.type === "hold-tick") {
          feel.spawnBurst(lx, ly, 4, lCol, 60, 180, 3.5, comfort);
          updateHud();
        } else if (ev.type === "hold-clear") {
          audio.playHitFeedback("PERFECT", engine.combo, engine.track.rootMidi);
          feel.spawnBurst(lx, ly, 20, lCol, 120, 360, 5, comfort);
          feel.spawnRing(lx, ly, layout.radius, layout.radius * 2.7, lCol, 0.34, 5, comfort);
          updateHud();
        } else if (ev.type === "finish") {
          clearActiveInputs();
          state = "results";
          const summary = engine.getSummary();
          const saved = recordGameResult("beat-drop", summary);
          const isBest = Boolean(saved.isTrackBest || saved.isNewBest);
          if (isBest) {
            audio.playNewBestFanfare();
          }
          if (onScoreSaved) onScoreSaved(saved);
          renderResultsOverlay(summary, isBest);
        }
      }
    }

    drawScene(songTime);
    rafId = requestAnimationFrame(frame);
  }

  function onVisibilityChange() {
    if (document.hidden) stopCalibration();
    if (document.hidden && state === "playing" && !engine.paused) {
      setPaused(true);
    }
  }

  function onWindowBlur() {
    if (state === "playing" && !engine.paused) {
      setPaused(true);
    } else {
      clearActiveInputs();
    }
  }

  resize();
  container.addEventListener("pointerdown", onPointerDown, { passive: false });
  container.addEventListener("lostpointercapture", onPointerUp);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerUp);
  window.addEventListener("resize", resize);
  window.addEventListener("blur", onWindowBlur);
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("keydown", onPlayKeyDown);
  window.addEventListener("keyup", onPlayKeyUp);
  renderReadyOverlay();
  rafId = requestAnimationFrame(frame);

  return function destroy() {
    destroyed = true;
    stopCalibration();
    cancelAnimationFrame(rafId);
    container.removeEventListener("pointerdown", onPointerDown);
    container.removeEventListener("lostpointercapture", onPointerUp);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerUp);
    window.removeEventListener("resize", resize);
    window.removeEventListener("blur", onWindowBlur);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("keydown", onPlayKeyDown);
    window.removeEventListener("keyup", onPlayKeyUp);
    clearActiveInputs();
    bgGrad = null;
    auraGrad = null;
    container.innerHTML = "";
  };
}

function hexAlpha(hex, alpha) {
  let rgb = HEX_RGB_CACHE[hex];
  if (!rgb) {
    const clean = hex.charCodeAt(0) === 35 ? hex.slice(1) : hex;
    const n = parseInt(clean, 16);
    rgb = `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
    HEX_RGB_CACHE[hex] = rgb;
  }
  return `rgba(${rgb},${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}
