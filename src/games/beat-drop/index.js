/**
 * Dream 2.0 — BEAT DROP Cartridge (Flagship Single-Tap Rhythm Arcade)
 * 3-second zero-text visual onboarding, lookahead Web Audio multi-track groove,
 * dynamic 4-stem combo layering, and 60fps Canvas2D rendering.
 */

import { FeelKit } from "../../core/feel-kit.js";
import { InputRouter } from "../../core/input-router.js";
import { recordGameResult, loadState } from "../../core/storage.js";
import { BEAT_DROP_TRACKS } from "./tracks.js";
import { BeatDropEngine } from "./engine.js";

const APPROACH_SEC = 1.45; // Note travel time from top to hit ring
const LOOKAHEAD_SEC = 0.14; // Audio scheduler lookahead window
const DEFAULT_MIX = Object.freeze({ kick: 1, snare: 1, hat: 1, chord: 1, bass: 1, lead: 1 });
const PREVIEW_COOLDOWN_MS = 140;
const HEX_RGB_CACHE = Object.create(null);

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
  const engine = new BeatDropEngine(BEAT_DROP_TRACKS[0].id);

  let state = "ready"; // ready | playing | results
  let selectedTrackId = BEAT_DROP_TRACKS[0].id;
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
  const hitPt = { x: 180, y: 499.2, radius: 34.2 };
  let bgGrad = null;
  let bgGradComfort = null;
  let bgGradH = 0;
  let auraGrad = null;
  let auraGradTrackId = null;
  let auraGradComfort = null;
  let auraGradW = 0;
  let auraGradH = 0;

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

  function getHitPoint() {
    hitPt.x = width * 0.5;
    hitPt.y = height * 0.78;
    hitPt.radius = Math.max(30, Math.min(44, width * 0.095));
    return hitPt;
  }

  function renderReadyOverlay(focusTrackId = null) {
    const saved = loadState().records["beat-drop"]?.tracks || {};
    const trackCards = BEAT_DROP_TRACKS.map((t) => {
      const rec = saved[t.id];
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
        <div class="bd-badge">DREAM 2.0 · 單鍵街機節奏</div>
        <h2 class="bd-title">節拍重擊</h2>
        <p class="bd-subtitle">光球落進底部光環時點擊螢幕或按空白鍵，長條音符按住不放。</p>
        <div class="bd-track-list">${trackCards}</div>
        <button class="primary-cta" type="button" data-ui-control="1" id="bdStartBtn">開始打拍子</button>
      </div>
    `;

    overlay.querySelectorAll("[data-track]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const viaKeyboard = e.detail === 0;
        if (!viaKeyboard) btn.blur();
        audio.unlock();
        audio.playUiClick(720);
        selectedTrackId = btn.dataset.track;
        engine.loadTrack(selectedTrackId);
        const nowMs = performance.now();
        const previewChord = engine.track.chords && engine.track.chords[0];
        if (audio.ctx && previewChord && previewChord.length > 0 && nowMs - lastPreviewMs >= PREVIEW_COOLDOWN_MS) {
          lastPreviewMs = nowMs;
          const comfort = Boolean(getSettings().comfortMode);
          const mix = engine.track.mix || DEFAULT_MIX;
          const previewGain = (comfort ? 0.11 : 0.16) * (mix.chord ?? 1);
          audio.playChord(audio.currentTime + 0.01, previewChord, 0.28, previewGain);
        }
        renderReadyOverlay(viaKeyboard ? selectedTrackId : null);
      });
    });

    const startBtn = overlay.querySelector("#bdStartBtn");
    startBtn.addEventListener("click", (e) => {
      if (e.detail > 0) startBtn.blur();
      startTrack(selectedTrackId);
    });
    if (focusTrackId) {
      const activeTrackBtn = overlay.querySelector(`[data-track="${focusTrackId}"]`);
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
        <h2 class="bd-title">${engine.track.title}</h2>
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
      startTrack(selectedTrackId);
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
        <div class="bd-badge">BEAT DROP · 已暫停</div>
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
      startTrack(selectedTrackId);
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

  function startTrack(trackId) {
    audio.unlock();
    selectedTrackId = trackId;
    engine.loadTrack(trackId);
    feel.reset();
    nextStepIndex = 0;
    hitFlash = 0;
    holdGlow = 0;
    pausedAtAudioTime = 0;
    resumeGuardUntilMs = 0;
    state = "playing";
    overlay.classList.add("hidden");
    audioStartTime = audio.currentTime + 0.08;
    updateHud();
  }

  function getSongTimeSec() {
    if (state !== "playing") return 0;
    if (engine.paused) return engine.songTimeSec;
    const offsetSec = (getSettings().audioOffsetMs || 0) / 1000;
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
        // Crisp 4-beat count-in kick + hi-hat so player immediately locks into the BPM
        if (stepInBar % 4 === 0) {
          audio.playKick(stepTime, 0.72 * mix.kick * gainScale);
          audio.playHat(stepTime, false, 0.35 * mix.hat * gainScale);
          feel.triggerBassPump(0.45, comfort);
        }
      } else {
        // Tier 1 (always): Punchy Drums + Warm Chords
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

        // Tier 2 (combo >= 6): Driving Synth Bassline
        if (stem >= 2) {
          const bassMidi = track.bassBars[progBar][stepInBar];
          if (bassMidi > 0) {
            audio.playBass(stepTime, bassMidi, stepDur * 1.9, 0.34 * mix.bass * gainScale);
          }
        }

        // Tier 3 (combo >= 16): Catchy FM Synth Lead Hook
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

  function updateHud() {
    scoreEl.textContent = engine.score.toLocaleString();
    const stem = engine.stemLevel;
    for (let i = 0; i < stemEls.length; i++) {
      stemEls[i].classList.toggle("on", i + 1 <= stem);
    }
  }

  function handlePress() {
    if (state !== "playing" || engine.paused || performance.now() < resumeGuardUntilMs) return;
    const t = getSongTimeSec();
    const comfort = getSettings().comfortMode;
    const hit = getHitPoint();
    const res = engine.press(t);

    if (res.hit) {
      const accent = engine.track.accent;
      const color =
        res.grade === "PERFECT" ? accent : res.grade === "GREAT" ? "#ffd166" : "#a8dadc";
      audio.playHitFeedback(res.grade, res.combo, engine.track.rootMidi);
      feel.kickRingSpring(res.grade === "PERFECT" ? 5.2 : 3.4, comfort);
      feel.addShake(res.grade === "PERFECT" ? 0.36 : 0.18, comfort);
      feel.spawnBurst(hit.x, hit.y, res.grade === "PERFECT" ? 18 : 10, color, 110, 340, 5, comfort);
      feel.spawnRing(hit.x, hit.y, hit.radius, hit.radius * 2.6, color, 0.32, 5, comfort);
      feel.vibrate(res.grade === "PERFECT" ? 14 : 8, comfort);
      hitFlash = comfort ? 0.45 : 1.0;
      updateHud();
    } else {
      // Gentle tap pulse so the screen still feels responsive even between notes
      feel.kickRingSpring(1.8, comfort);
      hitFlash = comfort ? 0.2 : 0.35;
    }
  }

  function handleRelease(ev) {
    if (state !== "playing" || engine.paused) return;
    if (ev && ev.activeCount > 0) return;
    const t = getSongTimeSec();
    const comfort = getSettings().comfortMode;
    const hit = getHitPoint();
    const res = engine.release(t);
    if (res.released && res.cleared) {
      audio.playHitFeedback("PERFECT", engine.combo, engine.track.rootMidi);
      feel.spawnBurst(hit.x, hit.y, 20, engine.track.secondary, 120, 360, 5, comfort);
      feel.spawnRing(hit.x, hit.y, hit.radius, hit.radius * 2.8, engine.track.secondary, 0.34, 5, comfort);
      feel.addShake(0.32, comfort);
      updateHud();
    }
  }

  const input = new InputRouter(container, {
    onPress: handlePress,
    onRelease: handleRelease,
  });
  input.attach();

  backBtn.addEventListener("click", (e) => {
    if (e.detail > 0) backBtn.blur();
    audio.playUiClick(520);
    onExit();
  });

  restartBtn.addEventListener("click", (e) => {
    if (e.detail > 0) restartBtn.blur();
    audio.playUiClick(660);
    if (state === "playing" || state === "results") {
      startTrack(selectedTrackId);
    }
  });

  function drawScene(songTime) {
    const comfort = getSettings().comfortMode;
    const track = engine.track;
    const hit = getHitPoint();
    const laneTop = 76;
    const travelPx = hit.y - laneTop;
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
      auraGrad = ctx.createRadialGradient(hit.x, hit.y, 12, hit.x, hit.y, baseAuraR);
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

    // 2. Central luminous runway
    const laneW = Math.min(180, width * 0.42);
    ctx.fillStyle = "rgba(255,255,255,0.035)";
    ctx.fillRect(hit.x - laneW * 0.5, 0, laneW, height);

    ctx.strokeStyle = hexAlpha(track.accent, 0.25);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(hit.x - laneW * 0.5, 0);
    ctx.lineTo(hit.x - laneW * 0.5, height);
    ctx.moveTo(hit.x + laneW * 0.5, 0);
    ctx.lineTo(hit.x + laneW * 0.5, height);
    ctx.stroke();

    // 3. Beat grid lines scrolling smoothly (strong bar downbeat b % 4 === 0 vs weak beats)
    if (state === "playing") {
      const startBeat = Math.max(0, Math.floor((songTime - 0.2) / engine.secPerBeat));
      const endBeat = Math.ceil((songTime + APPROACH_SEC) / engine.secPerBeat);
      const laneLeft = hit.x - laneW * 0.5;
      const laneRight = hit.x + laneW * 0.5;

      ctx.strokeStyle = "rgba(255,255,255,0.075)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let b = startBeat; b <= endBeat; b++) {
        if (b % 4 === 0) continue;
        const dt = b * engine.secPerBeat - songTime;
        const y = hit.y - dt * pxPerSec;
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
        const y = hit.y - dt * pxPerSec;
        if (y < 0 || y > height) continue;
        ctx.moveTo(laneLeft, y);
        ctx.lineTo(laneRight, y);
      }
      ctx.stroke();
    }

    // 4. Target Hit Ring (thumb zone)
    const targetR = hit.radius * feel.ringScale;
    ctx.save();
    ctx.strokeStyle = hexAlpha(track.accent, 0.55 + hitFlash * 0.45);
    ctx.lineWidth = 4 + hitFlash * 3;
    ctx.beginPath();
    ctx.arc(hit.x, hit.y, targetR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = hexAlpha(track.accent, 0.12 + hitFlash * 0.28 + holdGlow * 0.25);
    ctx.beginPath();
    ctx.arc(hit.x, hit.y, targetR * 0.82, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 5. 3-second zero-text count-in pulse (Bar 0)
    if (state === "playing" && songTime < engine.countInBeats * engine.secPerBeat) {
      const beatsLeft = Math.max(1, Math.ceil(engine.countInBeats - songTime / engine.secPerBeat));
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 44px system-ui, -apple-system, sans-serif";
      ctx.fillText(String(beatsLeft), hit.x, hit.y - 120);
      ctx.fillStyle = hexAlpha(track.accent, 0.92);
      ctx.font = "600 15px system-ui, -apple-system, sans-serif";
      ctx.fillText("跟著光環點一下！", hit.x, hit.y + targetR + 34);
      ctx.restore();
    }

    // 6. Notes (Tap Orbs + Hold Ribbons)
    if (state === "playing") {
      const notes = engine.notes;
      for (let i = 0; i < notes.length; i++) {
        const n = notes[i];
        if (n.judged && !n.holding) continue;
        const dtStart = n.timeSec - songTime;
        const dtEnd = n.endTimeSec - songTime;
        if (dtStart > APPROACH_SEC + 0.1) break;
        if (dtEnd < -0.22) continue;

        const yHead = n.holding ? hit.y : hit.y - dtStart * pxPerSec;
        const noteR = hit.radius * 0.62;

        if (n.type === "hold") {
          const yTail = hit.y - dtEnd * pxPerSec;
          const ribbonW = noteR * 1.1;
          const topY = Math.min(yHead, yTail);
          const botY = Math.max(yHead, yTail);
          const ribbonH = Math.max(12, botY - topY);
          ctx.fillStyle = track.accent;
          ctx.beginPath();
          ctx.roundRect(hit.x - ribbonW * 0.5, topY, ribbonW, ribbonH, ribbonW * 0.5);
          ctx.fill();
          ctx.fillStyle = track.secondary;
          ctx.beginPath();
          ctx.roundRect(hit.x - ribbonW * 0.28, topY + 2, ribbonW * 0.56, Math.max(8, ribbonH - 4), ribbonW * 0.28);
          ctx.fill();

          // Tail cap
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(hit.x, yTail, noteR * 0.45, 0, Math.PI * 2);
          ctx.fill();
        }

        // Head orb
        ctx.fillStyle = n.type === "hold" ? track.secondary : track.accent;
        ctx.beginPath();
        ctx.arc(hit.x, yHead, noteR, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "rgba(255,255,255,0.88)";
        ctx.beginPath();
        ctx.arc(hit.x, yHead, noteR * 0.44, 0, Math.PI * 2);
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
        ctx.fillText(String(engine.combo), hit.x, height * 0.34);
        ctx.fillStyle = hexAlpha(track.accent, 0.9);
        ctx.font = "700 13px system-ui, -apple-system, sans-serif";
        ctx.fillText(`COMBO · ${engine.multiplier}x`, hit.x, height * 0.34 + 36);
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
        ctx.fillText(fb.label, hit.x, hit.y - targetR - 28 - age * 18);
        if (fb.hint) {
          ctx.font = "600 12px system-ui, -apple-system, sans-serif";
          ctx.fillStyle = "rgba(255,255,255,0.75)";
          ctx.fillText(fb.hint, hit.x, hit.y - targetR - 8 - age * 18);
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
    feel.step(dt, comfort);

    const songTime = getSongTimeSec();
    if (state === "playing" && !engine.paused) {
      scheduleMusic();
      const events = engine.update(songTime);
      const hit = getHitPoint();
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (ev.type === "miss") {
          audio.playHitFeedback("MISS", 0, engine.track.rootMidi);
          feel.addShake(0.25, comfort);
          updateHud();
        } else if (ev.type === "hold-tick") {
          feel.spawnBurst(hit.x, hit.y, 4, engine.track.secondary, 60, 180, 3.5, comfort);
          updateHud();
        } else if (ev.type === "hold-clear") {
          audio.playHitFeedback("PERFECT", engine.combo, engine.track.rootMidi);
          feel.spawnBurst(hit.x, hit.y, 20, engine.track.secondary, 120, 360, 5, comfort);
          feel.spawnRing(hit.x, hit.y, hit.radius, hit.radius * 2.8, engine.track.secondary, 0.34, 5, comfort);
          updateHud();
        } else if (ev.type === "finish") {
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
    if (document.hidden && state === "playing" && !engine.paused) {
      setPaused(true);
    }
  }

  function onWindowBlur() {
    if (state === "playing" && !engine.paused) {
      setPaused(true);
    }
  }

  function onPauseKeyDown(e) {
    if (state !== "playing" || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (e.code === "Escape" || e.code === "KeyP") {
      e.preventDefault();
      setPaused(!engine.paused);
    }
  }

  resize();
  window.addEventListener("resize", resize);
  window.addEventListener("blur", onWindowBlur);
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("keydown", onPauseKeyDown);
  renderReadyOverlay();
  rafId = requestAnimationFrame(frame);

  return function destroy() {
    destroyed = true;
    cancelAnimationFrame(rafId);
    window.removeEventListener("resize", resize);
    window.removeEventListener("blur", onWindowBlur);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("keydown", onPauseKeyDown);
    bgGrad = null;
    auraGrad = null;
    input.destroy();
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
