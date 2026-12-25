/**
 * Dream (HERESY-132) Application Bootstrapper.
 * Wires pure ESM Simulation, WebAudio SoundClock, Canvas2D Renderer, Unified Input, HUD, and PWA SW.
 */

import { FIXED_DT } from "./core/constants.js";
import { GameSimulation } from "./core/simulation.js";
import { SoundClock } from "./audio/sound-clock.js";
import { CanvasRenderer } from "./render/canvas-renderer.js";
import { InputController } from "./platform/input.js";
import { HudController } from "./platform/hud.js";
import { bindViewportResize, getViewportMetrics } from "./platform/viewport.js";

const canvas = document.getElementById("game");
const sound = new SoundClock();
const renderer = new CanvasRenderer(canvas);
const initialViewport = getViewportMetrics();

let hud = null;

const sim = new GameSimulation({
  width: initialViewport.width,
  height: initialViewport.height,
  onEvent(evt) {
    switch (evt.type) {
      case "run_started":
        hud?.onRunStarted();
        break;
      case "hud_dirty":
        hud?.renderFull(sim);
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
      case "relic_draft":
        hud?.openRelicDraft(evt.options);
        break;
      case "sound":
        sound.handleSoundEvent(evt);
        break;
      case "execution_start": {
        const pts = renderer.sampleTextTargets(evt.text, sim.width, sim.height);
        sim.setExecTargets(pts);
        setTimeout(() => sound.playVictoryChord(), 400);
        break;
      }
      case "game_over":
        hud?.showEndScreen(evt);
        break;
      default:
        break;
    }
  },
});

hud = new HudController({
  onStart() {
    sound.unlock();
    sound.resetOrigin();
    sim.startRun();
  },
  onToggleMute() {
    sound.unlock();
    return sound.toggleMute();
  },
  onChooseRelic(relicId) {
    sim.chooseRelic(relicId);
  },
});

bindViewportResize(({ width, height, dpr }) => {
  renderer.resize(width, height, dpr);
  sim.resize(width, height);
});

new InputController({
  canvas,
  onMove(x, y) {
    sim.setPointer(x, y);
  },
  onTether(down) {
    sim.setTether(down);
  },
  onBlast() {
    sound.unlock();
    sim.triggerBeatBlast(sound.beatPhase());
  },
});

// Register PWA Service Worker on Web (skip inside Tauri native desktop shell)
const isTauri = "__TAURI_INTERNALS__" in window || window.location.protocol === "tauri:";
if (!isTauri && "serviceWorker" in navigator && (window.location.protocol === "https:" || window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")) {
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

  const bp = sound.beatPhase();
  if (bp.index !== sound.lastBeatIndex && sim.isPlaying()) {
    sound.lastBeatIndex = bp.index;
    sim.onBeatTick(bp.index);
  }

  while (acc >= FIXED_DT) {
    sim.step(FIXED_DT);
    acc -= FIXED_DT;
  }

  renderer.render(sim, bp);
  if (sim.isPlaying()) {
    hud.updateLiveScore(sim);
  }
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
