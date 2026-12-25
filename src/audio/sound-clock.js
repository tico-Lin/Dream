/**
 * Drift-free 132 BPM WebAudio Clock + Procedural Synth + Hybrid OST Bus.
 * Supports A/V latency offset calibration (works cleanly even during mid-run pause),
 * unmistakable 4/4 musical groove (1 downbeat + 2/4 backbeat snap + 3 mid-kick),
 * comfort-mode waveform softening, strict maxVoices=8 headroom, and 100% disconnect hygiene.
 */

import { BEAT_S } from "../core/constants.js";

const OFFSET_STORAGE_KEY = "dream_av_offset_ms";
export const MUTE_STORAGE_KEY = "dream_muted";

// Pre-allocated zero-GC frequency tables (v1.12 / v1.17 4/4 musical contour)
const PERFECT_FREQS = [132, 264, 396];
const VICTORY_FREQS = [132, 198, 264, 396, 528];
const BASS_ACT1 = [58, 58, 69, 65];
const BASS_ACT2 = [68, 68, 82, 73];
const BASS_P3 = [82, 77, 82, 98];
const ACCENT_CHORDS = [264, 330, 396, 528];
// 4/4 contour: Beat 1 bright bell (792->660), Beats 2&4 snappy backbeat (440->330), Beat 3 mid-pulse (528->396)
const BEAT_PULSE_START = [792, 440, 528, 440];
const BEAT_PULSE_END = [660, 330, 396, 330];

export class SoundClock {
  constructor() {
    this.ctx = null;
    this.limiter = null;
    this.master = null;
    this.ostGain = null;
    this.ostBuffer = null;
    this.ostSource = null;

    this.muted = this._loadMuted();
    this.comfortMode = false;
    this.paused = false;
    this.calibrating = false;
    this._pausedAt = null;
    this.clockOff = null;
    this.t0 = performance.now() / 1000;
    this.lastBeatIndex = -1;
    this.activeVoices = 0;
    this.maxVoices = 8;

    // User A/V latency calibration in seconds (positive = audio delayed, e.g. Bluetooth)
    this.avOffsetMs = this._loadOffsetMs();
    this.avOffsetSec = this.avOffsetMs / 1000;

    // Pre-allocated zero-GC state & buffers (v1.9 / v1.12)
    this._lastVacuumSilent = null;
    this._iosPrimed = false;
    this._hatNoiseBuf = null;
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

  setComfortMode(enabled) {
    this.comfortMode = Boolean(enabled);
  }

  setCalibrating(active) {
    const next = Boolean(active);
    if (this.calibrating === next) return;
    this.calibrating = next;
    if (next) {
      this.clockOff = null;
      this.unlock();
    } else if (this.paused && this.ctx && this.ctx.state === "running") {
      try {
        this.ctx.suspend()?.catch?.(() => {});
      } catch {
        // Fallback to scalar freeze if suspend is unavailable
      }
    }
  }

  getAvOffsetMs() {
    return this.avOffsetMs;
  }

  setAvOffsetMs(ms) {
    const raw = Number(ms);
    const safe = Number.isFinite(raw) ? raw : 0;
    const clamped = Math.max(-250, Math.min(250, Math.round(safe)));
    this.avOffsetMs = clamped;
    this.avOffsetSec = clamped / 1000;
    try {
      globalThis.localStorage?.setItem(OFFSET_STORAGE_KEY, String(clamped));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
    return clamped;
  }

  _ensureHatNoiseBuffer() {
    if (this._hatNoiseBuf || !this.ctx || typeof this.ctx.createBuffer !== "function") return;
    try {
      const sr = Number.isFinite(this.ctx.sampleRate) && this.ctx.sampleRate > 0 ? this.ctx.sampleRate : 44100;
      const len = Math.max(1, Math.floor(sr * 0.042));
      const buf = this.ctx.createBuffer(1, len, sr);
      if (buf && typeof buf.getChannelData === "function") {
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          const env = 1 - i / len;
          data[i] = (Math.random() * 2 - 1) * env * env;
        }
      }
      this._hatNoiseBuf = buf;
    } catch {
      this._hatNoiseBuf = null;
    }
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
      this.master.gain.value = this.muted ? 0 : 0.76;

      // -6 dB ducking bus reserved for decoded 132 BPM OST AudioBuffer
      this.ostGain = this.ctx.createGain();
      this.ostGain.gain.value = 0.5;
      this.ostGain.connect(this.limiter);

      this.limiter.connect(this.master);
      this.master.connect(this.ctx.destination);
    }
    this._ensureHatNoiseBuffer();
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
    if (this.paused && !this.calibrating && this._pausedAt !== null) {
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
    if (!this.calibrating && this.ctx && this.ctx.state === "running") {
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
    const rawElapsed = this.now() - this.t0 - off;
    const raw = rawElapsed / BEAT_S;
    const index = Math.floor(raw);
    const frac = raw - index;
    const signedFrac = frac <= 0.5 ? frac : frac - 1; // [-0.5, +0.5]
    const out = ignoreOffset ? this._calibBeatPhaseOut : this._beatPhaseOut;
    out.index = index;
    out.beatInBar = ((index % 4) + 4) % 4;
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
    if (this.master && this.ctx) {
      const unmuteGain = this._lastVacuumSilent === true ? 0.04 : 0.76;
      this.master.gain.setTargetAtTime(this.muted ? 0 : unmuteGain, this.ctx.currentTime, 0.02);
    }
    return this.muted;
  }

  /**
   * #4 Psychoacoustic chain for Hallucination Mode:
   * Drops master gain smoothly to near-vacuum silence during ZERO-stillness lock,
   * creating intense heartbeat anticipation before releasing back on execution.
   */
  updateHallucinationAudio(h) {
    const silent = Boolean(h && h.vacuumSilent);
    if (silent === this._lastVacuumSilent) return;
    this._lastVacuumSilent = silent;
    if (!this.master || !this.ctx || this.muted) return;
    const target = silent ? 0.04 : 0.76;
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.04);
  }

  handleSoundEvent(evt) {
    switch (evt.name) {
      case "beat":
        this.playBeat(evt.act, evt.bossPhase, evt.beatIdx, evt.streak);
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
      case "safetyVent":
        this.playSafetyVent();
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
    if (this.muted || (this.paused && !this.calibrating) || !this.ctx || this.ctx.state !== "running" || this.activeVoices >= this.maxVoices) return;
    const now = this.ctx.currentTime;
    const gScale = this.comfortMode ? 0.78 : 1;
    this.activeVoices++;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = this.comfortMode ? "sine" : "triangle";
    osc.frequency.setValueAtTime(accent ? 1320 : 880, now);
    g.gain.setValueAtTime((accent ? 0.36 : 0.25) * gScale, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(g);
    g.connect(this.limiter);
    osc.start(now);
    osc.stop(now + 0.06);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };
  }

  playBeat(act, bossPhase, beatIdx = 1, streak = 0) {
    if (this.muted || this.paused || !this.ctx || this.ctx.state !== "running" || this.activeVoices >= this.maxVoices) return;
    const safeIdx = Number.isFinite(beatIdx) ? Math.floor(beatIdx) : 1;
    const step = safeIdx & 3;
    const isDownbeat = step === 0;
    const isBackbeat = step === 1 || step === 3;
    const isMidKick = step === 2;
    const now = this.ctx.currentTime;
    const gScale = this.comfortMode ? 0.78 : 1;

    // Layer 1: Punchy 132 BPM Kick (strongest on Beat 1 & Beat 3, tighter body on Beats 2 & 4)
    this.activeVoices++;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = this.comfortMode ? "sine" : bossPhase === 3 ? "sawtooth" : isDownbeat ? "triangle" : "sine";
    const startHz = isDownbeat ? 156 : isMidKick ? 138 : 122;
    const endHz = bossPhase === 3 ? 58 : act === 2 ? 52 : 48;
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(endHz, now + 0.13);
    const peak = (bossPhase > 0 ? 0.48 : 0.42) * (isDownbeat ? 1.2 : isMidKick ? 1.02 : 0.78) * gScale;
    g.gain.setValueAtTime(peak, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.limiter);
    osc.start(now);
    osc.stop(now + 0.2);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };

    // Layer 2: Unmistakable 4/4 Mid-Range Pulse on EVERY beat (1=bright bell, 2&4=backbeat, 3=mid)
    if (this.activeVoices <= this.maxVoices - 2) {
      this.activeVoices++;
      const pOsc = this.ctx.createOscillator();
      const pGain = this.ctx.createGain();
      pOsc.type = this.comfortMode ? "sine" : "triangle";
      pOsc.frequency.setValueAtTime(BEAT_PULSE_START[step], now);
      pOsc.frequency.exponentialRampToValueAtTime(BEAT_PULSE_END[step], now + 0.055);
      pGain.gain.setValueAtTime((isDownbeat ? 0.24 : isBackbeat ? 0.16 : 0.15) * gScale, now);
      pGain.gain.exponentialRampToValueAtTime(0.001, now + (isDownbeat ? 0.09 : 0.07));
      pOsc.connect(pGain);
      pGain.connect(this.limiter);
      pOsc.start(now);
      pOsc.stop(now + 0.095);
      pOsc.onended = () => {
        pOsc.disconnect();
        pGain.disconnect();
        this.activeVoices = Math.max(0, this.activeVoices - 1);
      };
    }

    // Layer 2b: Crisp Backbeat Snare-Snap on Beats 2 & 4 (true 1-2-3-4 "動-噠-動-噠" groove)
    if (isBackbeat && this.activeVoices <= this.maxVoices - 3) {
      this._ensureHatNoiseBuffer();
      if (this._hatNoiseBuf) {
        this.activeVoices++;
        const src = this.ctx.createBufferSource();
        const flt = this.ctx.createBiquadFilter();
        const sGain = this.ctx.createGain();
        src.buffer = this._hatNoiseBuf;
        flt.type = "bandpass";
        flt.frequency.setValueAtTime(this.comfortMode ? 1800 : 2400, now);
        sGain.gain.setValueAtTime((this.comfortMode ? 0.065 : 0.12) * gScale, now);
        sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
        src.connect(flt);
        flt.connect(sGain);
        sGain.connect(this.limiter);
        src.start(now);
        src.stop(now + 0.044);
        src.onended = () => {
          src.disconnect();
          flt.disconnect();
          sGain.disconnect();
          this.activeVoices = Math.max(0, this.activeVoices - 1);
        };
      }
    }

    // Layer 3: Warm 4/4 Bass Anchor on Beat 1 (and Beat 3 in Act 2 / Boss) + Streak Harmonic Bloom
    if (this.activeVoices <= this.maxVoices - 4 && (isDownbeat || (isMidKick && (act === 2 || bossPhase > 0)))) {
      this.activeVoices++;
      const bassTable = bossPhase === 3 ? BASS_P3 : act === 2 ? BASS_ACT2 : BASS_ACT1;
      const bOsc = this.ctx.createOscillator();
      const bGain = this.ctx.createGain();
      bOsc.type = this.comfortMode ? "sine" : "triangle";
      bOsc.frequency.setValueAtTime(bassTable[step] * 1.5, now);
      bGain.gain.setValueAtTime((isDownbeat ? 0.13 : 0.09) * gScale, now);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      bOsc.connect(bGain);
      bGain.connect(this.limiter);
      bOsc.start(now);
      bOsc.stop(now + 0.24);
      bOsc.onended = () => {
        bOsc.disconnect();
        bGain.disconnect();
        this.activeVoices = Math.max(0, this.activeVoices - 1);
      };
    }

    if (this.activeVoices <= this.maxVoices - 4 && isDownbeat && streak >= 4) {
      this.activeVoices++;
      const barIdx = (safeIdx >> 2) & 3;
      const freq = ACCENT_CHORDS[barIdx] * (streak >= 16 && !this.comfortMode ? 1.5 : 1);
      const hOsc = this.ctx.createOscillator();
      const hGain = this.ctx.createGain();
      hOsc.type = this.comfortMode ? "sine" : "triangle";
      hOsc.frequency.setValueAtTime(freq, now);
      hGain.gain.setValueAtTime(0.05 * gScale, now);
      hGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      hOsc.connect(hGain);
      hGain.connect(this.limiter);
      hOsc.start(now);
      hOsc.stop(now + 0.26);
      hOsc.onended = () => {
        hOsc.disconnect();
        hGain.disconnect();
        this.activeVoices = Math.max(0, this.activeVoices - 1);
      };
    }
  }

  playPerfectBlast() {
    if (this.muted || this.paused || !this.ctx || this.ctx.state !== "running" || this.activeVoices >= this.maxVoices) return;
    const now = this.ctx.currentTime;
    const gScale = this.comfortMode ? 0.75 : 1;
    // Slimmed to 3 voices (v1.9) and pre-checked before filter allocation (v1.12)
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(this.comfortMode ? 3200 : 7500, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.28);
    filter.connect(this.limiter);

    let remaining = 0;
    for (let idx = 0; idx < PERFECT_FREQS.length; idx++) {
      if (this.activeVoices >= this.maxVoices) break;
      this.activeVoices++;
      remaining++;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx === 0 ? "sine" : this.comfortMode ? "triangle" : "sawtooth";
      osc.frequency.setValueAtTime(PERFECT_FREQS[idx], now);
      g.gain.setValueAtTime((idx === 0 ? 0.22 : 0.055) * gScale, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.connect(g);
      g.connect(filter);
      osc.start(now);
      osc.stop(now + 0.32);
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
        this.activeVoices = Math.max(0, this.activeVoices - 1);
        remaining--;
        if (remaining <= 0) {
          filter.disconnect();
        }
      };
    }
    if (remaining === 0) {
      filter.disconnect();
    }
  }

  playGoodBlast() {
    if (this.muted || this.paused || !this.ctx || this.ctx.state !== "running" || this.activeVoices >= this.maxVoices) return;
    const now = this.ctx.currentTime;
    const gScale = this.comfortMode ? 0.75 : 1;
    this.activeVoices++;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(264, now);
    osc.frequency.exponentialRampToValueAtTime(132, now + 0.16);
    g.gain.setValueAtTime(0.14 * gScale, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.limiter);
    osc.start(now);
    osc.stop(now + 0.2);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };
  }

  playOffBeat() {
    if (this.muted || this.paused || !this.ctx || this.ctx.state !== "running" || this.activeVoices >= this.maxVoices) return;
    const now = this.ctx.currentTime;
    const gScale = this.comfortMode ? 0.75 : 1;
    this.activeVoices++;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(76, now + 0.08);
    g.gain.setValueAtTime(0.09 * gScale, now);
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

  playSafetyVent() {
    if (this.muted || this.paused || !this.ctx || this.ctx.state !== "running" || this.activeVoices >= this.maxVoices) return;
    const now = this.ctx.currentTime;
    const gScale = this.comfortMode ? 0.72 : 1;
    this.activeVoices++;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(392, now);
    osc.frequency.exponentialRampToValueAtTime(523.25, now + 0.09);
    g.gain.setValueAtTime(0.075 * gScale, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(this.limiter);
    osc.start(now);
    osc.stop(now + 0.12);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };
  }

  playOverSyncWarn() {
    if (this.muted || this.paused || !this.ctx || this.ctx.state !== "running" || this.activeVoices >= this.maxVoices) return;
    const now = this.ctx.currentTime;
    const gScale = this.comfortMode ? 0.75 : 1;
    this.activeVoices++;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(528, now + 0.08);
    g.gain.setValueAtTime(0.085 * gScale, now);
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
    if (this.muted || this.paused || !this.ctx || this.ctx.state !== "running" || this.activeVoices >= this.maxVoices) return;
    const now = this.ctx.currentTime;
    const gScale = this.comfortMode ? 0.75 : 1;
    this.activeVoices++;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = this.comfortMode ? "triangle" : "square";
    osc.frequency.setValueAtTime(300, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.22);
    g.gain.setValueAtTime(0.16 * gScale, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.limiter);
    osc.start(now);
    osc.stop(now + 0.26);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };
  }

  playUiTear() {
    if (this.muted || this.paused || !this.ctx || this.ctx.state !== "running" || this.activeVoices >= this.maxVoices) return;
    const now = this.ctx.currentTime;
    const gScale = this.comfortMode ? 0.75 : 1;
    this.activeVoices++;
    const mod = this.ctx.createOscillator();
    const modG = this.ctx.createGain();
    const car = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    mod.frequency.setValueAtTime(77, now);
    modG.gain.setValueAtTime(this.comfortMode ? 160 : 340, now);
    car.type = this.comfortMode ? "triangle" : "sawtooth";
    car.frequency.setValueAtTime(420, now);
    car.frequency.exponentialRampToValueAtTime(75, now + 0.55);
    g.gain.setValueAtTime(0.2 * gScale, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    mod.connect(modG);
    modG.connect(car.frequency);
    car.connect(g);
    g.connect(this.limiter);
    mod.start(now);
    car.start(now);
    mod.stop(now + 0.6);
    car.stop(now + 0.6);
    car.onended = () => {
      mod.disconnect();
      modG.disconnect();
      car.disconnect();
      g.disconnect();
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };
  }

  playVictoryChord() {
    if (this.muted || this.paused || !this.ctx || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    const gScale = this.comfortMode ? 0.75 : 1;
    for (let idx = 0; idx < VICTORY_FREQS.length; idx++) {
      if (this.activeVoices >= this.maxVoices) break;
      this.activeVoices++;
      const f = VICTORY_FREQS[idx];
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f * (1 + (idx - 2) * 0.015), now);
      osc.frequency.exponentialRampToValueAtTime(f, now + 0.7);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.08 * gScale, now + 0.25);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 3.4);
      osc.connect(g);
      g.connect(this.limiter);
      osc.start(now);
      osc.stop(now + 3.5);
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
        this.activeVoices = Math.max(0, this.activeVoices - 1);
      };
    }
  }
}
