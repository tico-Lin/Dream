/**
 * Drift-free 132 BPM WebAudio Clock + Procedural Synth + Hybrid OST Bus.
 * Supports A/V latency offset calibration (signed early/late telemetry) and future 132 BPM OST ducking (-6 dB).
 */

import { BEAT_S } from "../core/constants.js";

const OFFSET_STORAGE_KEY = "dream_av_offset_ms";
export const MUTE_STORAGE_KEY = "dream_muted";

export class SoundClock {
  constructor() {
    this.ctx = null;
    this.limiter = null;
    this.master = null;
    this.ostGain = null;
    this.ostBuffer = null;
    this.ostSource = null;

    this.muted = this._loadMuted();
    this.paused = false;
    this._pausedAt = null;
    this.clockOff = null;
    this.t0 = performance.now() / 1000;
    this.lastBeatIndex = -1;
    this.activeVoices = 0;
    this.maxVoices = 8;

    // User A/V latency calibration in seconds (positive = audio delayed, e.g. Bluetooth)
    this.avOffsetMs = this._loadOffsetMs();
    this.avOffsetSec = this.avOffsetMs / 1000;

    // Pre-allocated zero-GC beatPhase output objects (v1.9)
    this._lastVacuumSilent = null;
    this._iosPrimed = false;
    this._beatPhaseOut = { index: 0, beatInBar: 0, isDownbeat: true, frac: 0, distSec: 0, signedSec: 0 };
    this._calibBeatPhaseOut = { index: 0, beatInBar: 0, isDownbeat: true, frac: 0, distSec: 0, signedSec: 0 };
  }

  _loadMuted() {
    try {
      return globalThis.localStorage?.getItem(MUTE_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  }

  _loadOffsetMs() {
    try {
      const raw = globalThis.localStorage?.getItem(OFFSET_STORAGE_KEY);
      const val = Number(raw);
      return Number.isFinite(val) ? Math.max(-250, Math.min(250, Math.round(val))) : 0;
    } catch {
      return 0;
    }
  }

  getAvOffsetMs() {
    return this.avOffsetMs;
  }

  setAvOffsetMs(ms) {
    const clamped = Math.max(-250, Math.min(250, Math.round(Number(ms) || 0)));
    this.avOffsetMs = clamped;
    this.avOffsetSec = clamped / 1000;
    try {
      globalThis.localStorage?.setItem(OFFSET_STORAGE_KEY, String(clamped));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
    return clamped;
  }

  unlock() {
    if (!this.ctx) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();

      this.limiter = this.ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -6;
      this.limiter.knee.value = 6;
      this.limiter.ratio.value = 20;
      this.limiter.attack.value = 0.003;
      this.limiter.release.value = 0.12;

      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.45;

      // -6 dB ducking bus reserved for decoded 132 BPM OST AudioBuffer
      this.ostGain = this.ctx.createGain();
      this.ostGain.gain.value = 0.5;
      this.ostGain.connect(this.limiter);

      this.limiter.connect(this.master);
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended" || this.ctx.state === "interrupted") {
      this.ctx.resume().catch(() => {});
    }
    if (!this._iosPrimed && this.ctx) {
      try {
        const buf = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.connect(this.ctx.destination);
        src.start(0);
        src.onended = () => src.disconnect();
        this._iosPrimed = true;
      } catch {
        // Ignore restricted WebAudio environments
      }
    }
  }

  async loadOstBuffer(arrayBuffer) {
    this.unlock();
    if (!this.ctx) return false;
    this.ostBuffer = await this.ctx.decodeAudioData(arrayBuffer);
    return true;
  }

  startOstLoop() {
    if (!this.ctx || !this.ostBuffer || !this.ostGain) return;
    this.stopOstLoop();
    const src = this.ctx.createBufferSource();
    src.buffer = this.ostBuffer;
    src.loop = true;
    src.connect(this.ostGain);
    src.start(this.ctx.currentTime);
    this.ostSource = src;
  }

  stopOstLoop() {
    if (this.ostSource) {
      try {
        this.ostSource.stop();
      } catch {
        // Already stopped
      }
      this.ostSource.disconnect();
      this.ostSource = null;
    }
  }

  now() {
    if (this.paused && this._pausedAt !== null) {
      return this._pausedAt;
    }
    const pNow = performance.now() / 1000;
    if (this.ctx && this.ctx.state === "running") {
      if (this.clockOff === null) {
        this.clockOff = pNow - this.ctx.currentTime;
      }
      return this.ctx.currentTime + this.clockOff;
    }
    return pNow;
  }

  pause() {
    if (this.paused) return;
    this._pausedAt = this.now();
    this.paused = true;
    if (this.ctx && this.ctx.state === "running") {
      try {
        this.ctx.suspend()?.catch?.(() => {});
      } catch {
        // Fallback to scalar freeze if suspend is unavailable
      }
    }
  }

  resume() {
    if (!this.paused) return;
    const pausedAt = this._pausedAt;
    this.paused = false;
    this._pausedAt = null;
    this.clockOff = null;
    this.unlock();
    const resumedNow = this.now();
    if (pausedAt !== null) {
      this.t0 += Math.max(0, resumedNow - pausedAt);
    }
    this.lastBeatIndex = this.beatPhase().index;
  }

  resetOrigin() {
    this.paused = false;
    this._pausedAt = null;
    this.clockOff = null;
    this.t0 = this.now();
    this.lastBeatIndex = -1;
    if (this.ostBuffer) this.startOstLoop();
  }

  /**
   * Returns beat index, 0..1 phase fraction, unsigned distance to nearest beat (distSec),
   * and signed error (signedSec: negative = early, positive = late).
   * @param {boolean} [ignoreOffset=false] - True when measuring raw hardware latency during calibration.
   */
  beatPhase(ignoreOffset = false) {
    const off = ignoreOffset ? 0 : this.avOffsetSec;
    const elapsed = Math.max(0, this.now() - this.t0 - off);
    const raw = elapsed / BEAT_S;
    const index = Math.floor(raw);
    const frac = raw - index;
    const signedFrac = frac <= 0.5 ? frac : frac - 1; // [-0.5, +0.5]
    const out = ignoreOffset ? this._calibBeatPhaseOut : this._beatPhaseOut;
    out.index = index;
    out.beatInBar = index & 3;
    out.isDownbeat = out.beatInBar === 0;
    out.frac = frac;
    out.distSec = Math.abs(signedFrac) * BEAT_S;
    out.signedSec = signedFrac * BEAT_S;
    return out;
  }

  toggleMute() {
    this.muted = !this.muted;
    try {
      globalThis.localStorage?.setItem(MUTE_STORAGE_KEY, this.muted ? "1" : "0");
    } catch {
      // Ignore storage quota / privacy mode errors
    }
    this._lastVacuumSilent = null;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.45, this.ctx.currentTime, 0.03);
    }
    return this.muted;
  }

  /**
   * #4 Psychoacoustic chain for Hallucination Mode:
   * Drops master gain smoothly to near-vacuum silence during ZERO-stillness lock,
   * creating intense heartbeat anticipation before releasing back on execution.
   */
  updateHallucinationAudio(h) {
    if (!this.master || !this.ctx || this.muted) return;
    const silent = Boolean(h && h.vacuumSilent);
    if (silent === this._lastVacuumSilent) return;
    this._lastVacuumSilent = silent;
    const target = silent ? 0.04 : 0.45;
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.04);
  }

  handleSoundEvent(evt) {
    switch (evt.name) {
      case "beat":
        this.playBeat(evt.act, evt.bossPhase, evt.beatIdx);
        break;
      case "perfectBlast":
        this.playPerfectBlast();
        break;
      case "goodBlast":
        this.playGoodBlast();
        break;
      case "offBeat":
        this.playOffBeat();
        break;
      case "overSyncWarn":
        this.playOverSyncWarn();
        break;
      case "damage":
        this.playDamage();
        break;
      case "uiTear":
        this.playUiTear();
        break;
      case "victoryChord":
        this.playVictoryChord();
        break;
      default:
        break;
    }
  }

  playCalibClick(accent = false) {
    if (this.muted || !this.ctx || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(accent ? 1320 : 880, now);
    g.gain.setValueAtTime(accent ? 0.24 : 0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(g);
    g.connect(this.limiter);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  playBeat(act, bossPhase, beatIdx = 1) {
    if (this.muted || !this.ctx || this.ctx.state !== "running" || this.activeVoices >= this.maxVoices) return;
    const step = (Number.isFinite(beatIdx) ? beatIdx : 1) & 3;
    const isDownbeat = step === 0;
    const isBackbeat = step === 2;
    const now = this.ctx.currentTime;
    this.activeVoices++;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = bossPhase === 3 ? "sawtooth" : isDownbeat ? "triangle" : "sine";
    const base = bossPhase === 3 ? 82 : act === 2 ? 68 : 58;
    osc.frequency.setValueAtTime(isDownbeat ? base * 1.28 : base, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.14);
    const peak = (bossPhase > 0 ? 0.28 : 0.18) * (isDownbeat ? 1.22 : isBackbeat ? 1.0 : 0.78);
    g.gain.setValueAtTime(peak, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.limiter);
    osc.start(now);
    osc.stop(now + 0.2);
    osc.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };
  }

  playPerfectBlast() {
    if (this.muted || !this.ctx || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    // Slimmed to 3 voices (v1.9) to preserve maxVoices=8 headroom for the 132 BPM beat pulse
    const freqs = [132, 264, 396];
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(7500, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.28);
    filter.connect(this.limiter);

    freqs.forEach((f, idx) => {
      if (this.activeVoices >= this.maxVoices) return;
      this.activeVoices++;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx === 0 ? "sine" : "sawtooth";
      osc.frequency.setValueAtTime(f, now);
      g.gain.setValueAtTime(idx === 0 ? 0.22 : 0.055, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.connect(g);
      g.connect(filter);
      osc.start(now);
      osc.stop(now + 0.32);
      osc.onended = () => {
        this.activeVoices = Math.max(0, this.activeVoices - 1);
      };
    });
  }

  playGoodBlast() {
    if (this.muted || !this.ctx || this.ctx.state !== "running" || this.activeVoices >= this.maxVoices) return;
    const now = this.ctx.currentTime;
    this.activeVoices++;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(264, now);
    osc.frequency.exponentialRampToValueAtTime(132, now + 0.16);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.limiter);
    osc.start(now);
    osc.stop(now + 0.2);
    osc.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };
  }

  playOffBeat() {
    if (this.muted || !this.ctx || this.ctx.state !== "running" || this.activeVoices >= this.maxVoices) return;
    const now = this.ctx.currentTime;
    this.activeVoices++;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(76, now + 0.08);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(this.limiter);
    osc.start(now);
    osc.stop(now + 0.1);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };
  }

  playOverSyncWarn() {
    if (this.muted || !this.ctx || this.ctx.state !== "running" || this.activeVoices >= this.maxVoices) return;
    const now = this.ctx.currentTime;
    this.activeVoices++;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(528, now + 0.08);
    g.gain.setValueAtTime(0.085, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(this.limiter);
    osc.start(now);
    osc.stop(now + 0.1);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };
  }

  playDamage() {
    if (this.muted || !this.ctx || this.ctx.state !== "running" || this.activeVoices >= this.maxVoices) return;
    const now = this.ctx.currentTime;
    this.activeVoices++;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(300, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.22);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.limiter);
    osc.start(now);
    osc.stop(now + 0.26);
    osc.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };
  }

  playUiTear() {
    if (this.muted || !this.ctx || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    const mod = this.ctx.createOscillator();
    const modG = this.ctx.createGain();
    const car = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    mod.frequency.setValueAtTime(77, now);
    modG.gain.setValueAtTime(340, now);
    car.type = "sawtooth";
    car.frequency.setValueAtTime(420, now);
    car.frequency.exponentialRampToValueAtTime(75, now + 0.55);
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    mod.connect(modG);
    modG.connect(car.frequency);
    car.connect(g);
    g.connect(this.limiter);
    mod.start(now);
    car.start(now);
    mod.stop(now + 0.6);
    car.stop(now + 0.6);
  }

  playVictoryChord() {
    if (this.muted || !this.ctx || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    [132, 198, 264, 396, 528].forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f * (1 + (idx - 2) * 0.015), now);
      osc.frequency.exponentialRampToValueAtTime(f, now + 0.7);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.08, now + 0.25);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 3.4);
      osc.connect(g);
      g.connect(this.limiter);
      osc.start(now);
      osc.stop(now + 3.5);
    });
  }
}
