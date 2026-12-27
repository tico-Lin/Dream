/**
 * Dream (HERESY-132) Application Bootstrapper.
 * Wires pure ESM Simulation, Pluggable Rule Modules, WebAudio SoundClock, Canvas2D Renderer, Input, HUD, and PWA SW.
 */

import { FIXED_DT } from "./core/constants.js";
import { GameSimulation } from "./core/simulation.js";
import { SoundClock } from "./audio/sound-clock.js";
import { CanvasRenderer } from "./render/canvas-renderer.js";
import { InputController } from "./platform/input.js";
import { HudController, loadPersonalBests } from "./platform/hud.js";
import { bindViewportResize, getViewportMetrics } from "./platform/viewport.js";
import { ComfortController } from "./platform/comfort.js";

const canvas = document.getElementById("game");
const sound = new SoundClock();
const renderer = new CanvasRenderer(canvas);
const comfort = new ComfortController();
renderer.setComfortMode(comfort.enabled);
sound.setComfortMode(comfort.enabled);
const initialViewport = getViewportMetrics();

let hud = null;
let input = null;
let lastCalibBeatIndex = -1;
let victoryChordTimer = null;
let hudDirty = false;

const sim = new GameSimulation({
  width: initialViewport.width,
  height: initialViewport.height,
  modeId: "arcade",
  onEvent(evt) {
    switch (evt.type) {
      case "run_started":
        hud?.onRunStarted(evt.mode?.id);
        break;
      case "pause_changed":
        if (evt.paused) {
          input?.resetPointerState();
          sound.pause();
        } else {
          sound.resume();
          acc = 0;
          lastTs = performance.now();
        }
        hud?.setPauseOpen(evt.paused);
        break;
      case "hud_dirty":
        hudDirty = true;
        break;
      case "devour_telegraph":
        hud?.setDevourTelegraph(evt.active);
        break;
      case "devour_ui":
        hud?.setDevouredUI(evt.devoured);
        break;
      case "stage_label":
        hud?.setStageLabel(evt.html);
        break;
      case "banner":
        hud?.showBanner(evt.tag, evt.quote);
        break;
      case "safe_resume_bridge":
        input?.resetPointerState();
        break;
      case "relic_draft":
        input?.resetPointerState();
        hud?.openRelicDraft(evt.options, evt.modeId, evt.synergyPreviews);
        break;
      case "sound":
        sound.handleSoundEvent(evt);
        break;
      case "execution_start": {
        input?.resetPointerState();
        const pts = renderer.sampleTextTargets(evt.text, sim.width, sim.height);
        sim.setExecTargets(pts);
        clearTimeout(victoryChordTimer);
        victoryChordTimer = setTimeout(() => {
          if (sim.state === "EXEC" || sim.state === "WIN") sound.playVictoryChord();
        }, 400);
        break;
      }
      case "hallucination_oracle":
        hud?.showHallucinationOracle(evt);
        break;
      case "hallucination_popup":
        hud?.handleHallucinationPopup(evt);
        break;
      case "returned_to_title":
        input?.resetPointerState();
        clearTimeout(victoryChordTimer);
        sound.updateHallucinationAudio(null);
        sound.resetOrigin();
        acc = 0;
        lastTs = performance.now();
        hud?.showTitleOverlay();
        break;
      case "game_over":
        input?.resetPointerState();
        sound.updateHallucinationAudio(null);
        hud?.showEndScreen(evt);
        break;
      default:
        break;
    }
  },
});

hud = new HudController({
  initialModeId: "arcade",
  initialOffsetMs: sound.getAvOffsetMs(),
  initialComfortMode: comfort.enabled,
  initialMuted: sound.muted,
  onSelectMode(modeId) {
    sim.setMode(modeId);
  },
  onStart(modeId) {
    clearTimeout(victoryChordTimer);
    sound.unlock();
    sound.resetOrigin();
    const prevBest = Number(loadPersonalBests()[modeId]) || 0;
    sim.startRun(modeId, prevBest);
  },
  onToggleMute() {
    sound.unlock();
    return sound.toggleMute();
  },
  onChooseRelic(relicId) {
    sim.chooseRelic(relicId);
    sound.lastBeatIndex = sound.beatPhase().index;
    acc = 0;
    lastTs = performance.now();
  },
  onSetAvOffset(ms) {
    return sound.setAvOffsetMs(ms);
  },
  onCalibrationToggle(open) {
    if (open) {
      input?.resetPointerState();
      sound.setCalibrating(true);
      if (sim.isPlaying() && !sim.paused) {
        sim.setPaused(true);
      }
      if (!sim.isPlaying()) {
        sound.resetOrigin();
      }
      lastCalibBeatIndex = -1;
    } else {
      sound.setCalibrating(false);
      if (sim.paused) {
        sound.pause();
      } else if (sound.lastBeatIndex >= 0) {
        sound.lastBeatIndex = sound.beatPhase().index;
        acc = 0;
        lastTs = performance.now();
      }
    }
  },
  onCalibrationTap() {
    sound.unlock();
    const rawPhase = sound.beatPhase(true);
    return Math.round(rawPhase.signedSec * 1000);
  },
  onTriggerTimeDebt() {
    if (sim.isPlaying() && !sim.paused) sim.triggerTimeDebt();
  },
  onTogglePause() {
    if (hud?.isCalibrating || !sim.isPlaying()) return;
    if (!sim.paused && hud?.hasOpenModal()) return;
    sim.setPaused(!sim.paused);
  },
  onResume() {
    if (!sim.isPlaying() || !sim.paused) return;
    sim.setPaused(false);
  },
  onToggleComfort() {
    return comfort.toggle();
  },
  onReturnToTitle() {
    sim.returnToTitle();
  },
});

comfort.subscribe((enabled) => {
  renderer.setComfortMode(enabled);
  sound.setComfortMode(enabled);
  hud?.setComfortMode(enabled);
});

bindViewportResize(({ width, height, dpr }) => {
  renderer.resize(width, height, dpr);
  sim.resize(width, height);
  input?.updateBounds();
});

input = new InputController({
  canvas,
  onMove(x, y) {
    sim.setPointer(x, y);
  },
  onTether(down) {
    if (hud?.isCalibrating) return;
    sim.setTether(down);
  },
  onBlast() {
    if (hud?.isCalibrating || sim.paused) return;
    sound.unlock();
    sim.triggerBeatBlast(sound.beatPhase());
  },
  onTogglePause() {
    if (hud?.isCalibrating || !sim.isPlaying()) return;
    if (!sim.paused && hud?.hasOpenModal()) return;
    sim.setPaused(!sim.paused);
  },
  onEscape() {
    if (hud?.isCalibrating) {
      hud.setCalibrationOpen(false);
      return;
    }
    if (sim.isPlaying()) sim.setPaused(!sim.paused);
  },
  onPointerMode(isTouch) {
    renderer.setTouchMode(isTouch);
    sim.setTouchMode(isTouch);
  },
  isModalOpen() {
    return Boolean(hud?.hasOpenModal());
  },
});

// v1.6 All-Ages Auto-Pause on tab switch / phone call / window blur
document.addEventListener("visibilitychange", () => {
  if (document.hidden && sim.isPlaying() && !sim.paused) {
    sim.setPaused(true);
  }
});
window.addEventListener("blur", () => {
  if (sim.isPlaying() && !sim.paused) {
    sim.setPaused(true);
  }
});

// Mobile gyro / accelerometer micro-tremor input for Hallucination Mode (#9)
if (typeof window !== "undefined" && "DeviceMotionEvent" in window) {
  window.addEventListener("devicemotion", (e) => {
    const r = e.rotationRate;
    if (!r) return;
    const degPerSec = Math.hypot(r.alpha || 0, r.beta || 0, r.gamma || 0);
    sim.setGyroJitter(degPerSec);
  });
}

// Press T in Hallucination Mode to actively borrow +4 beats of Time Debt (#2)
window.addEventListener("keydown", (e) => {
  if (
    e.code === "KeyT" &&
    !e.repeat &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    sim.isPlaying() &&
    !sim.paused &&
    !hud?.hasOpenModal() &&
    sim.resumeCountdown <= 0
  ) {
    sim.triggerTimeDebt();
  }
});

// Register PWA Service Worker on Web (skip inside Tauri native desktop shell)
const isTauri = "__TAURI_INTERNALS__" in window || window.location.protocol === "tauri:";
if (
  !isTauri &&
  "serviceWorker" in navigator &&
  (window.location.protocol === "https:" ||
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1")
) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      // Non-fatal in restricted/private browsing environments
    });
  });
}

// 60Hz Fixed-Timestep Main Loop
let lastTs = performance.now();
let acc = 0;

function loop(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  acc += dt;

  // Calibration metronome pulse when A/V calibration panel is open (silenced in hidden tabs)
  // Audio click runs on raw clock while visual ring runs on compensated clock so alignment is visible live
  if (hud?.isCalibrating && !document.hidden) {
    const rawBp = sound.beatPhase(true);
    if (rawBp.index !== lastCalibBeatIndex) {
      lastCalibBeatIndex = rawBp.index;
      sound.playCalibClick(rawBp.beatInBar === 0);
    }
    const compBp = sound.beatPhase(false);
    hud.updateCalibrationPulse(compBp.frac, compBp.isDownbeat);
  }

  const bp = sound.beatPhase();
  if (sim.paused) {
    acc = 0;
  } else {
    if (!hud?.isCalibrating && bp.index >= 0 && bp.index !== sound.lastBeatIndex && sim.isPlaying()) {
      sound.lastBeatIndex = bp.index;
      sim.onBeatTick(bp.index);
    }

    while (acc >= FIXED_DT) {
      if (!hud?.isCalibrating) {
        sim.step(FIXED_DT);
      }
      acc -= FIXED_DT;
    }
  }

  renderer.render(sim, bp, sound.muted);
  sound.updateHallucinationAudio(sim.isPlaying() ? sim.hallucination : null);
  if (hudDirty) {
    hudDirty = false;
    hud?.renderFull(sim);
  }
  if (sim.isPlaying() && !sim.paused) {
    hud.updateLiveScore(sim);
  }
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
