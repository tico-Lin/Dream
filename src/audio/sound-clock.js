/**
 * Drift-free 132 BPM WebAudio Clock + Procedural Synth + Hybrid OST Bus.
 * Supports A/V latency offset calibration (works cleanly even during mid-run pause),
 * unmistakable 4/4 musical groove (1 downbeat + 2/4 backbeat snap + 3 mid-kick),
 * comfort-mode waveform softening, strict maxVoices=8 headroom, 100% disconnect hygiene,
 * exception-safe voice rollback, and statechange / drift clock re-anchoring (v1.26).
 */

import { BEAT_S } from "../core/constants.js";

const OFFSET_STORAGE_KEY = "dream_av_offset_ms";
export const MUTE_STORAGE_KEY = "dream_muted";
export const CLOCK_REANCHOR_DRIFT_SEC = 0.25;
// v1.52.0 Ear-safe kick headroom (-6.74 dBFS < -6 dB 20:1 brickwall limiter threshold)
export const KICK_PEAK_HEADROOM = 0.46;

/**
 * v1.52.0 All-Ages Ear-Safe Kick Waveform SSOT.
 * Replaces unfiltered raw "sawtooth" buzzer kicks in Boss Phase 3 with warm punchy "triangle"
 * (and pure "sine" in Comfort Mode), zero extra AudioNodes and zero GC.
 */
export function resolveKickWaveform(comfortMode, bossPhase, isDownbeat) {
  if (comfortMode) return "sine";
  return bossPhase === 3 || isDownbeat ? "triangle" : "sine";
}

/**
 * v1.57.0 All-Ages Ear-Safe Alert Waveform SSOT.
 * Replaces unfiltered raw "square" (playDamage) and FM "sawtooth" (playUiTear)
 * oscillators with warm punchy "triangle" (default) and pure "sine" (Comfort Mode),
 * completing zero-unfiltered-buzzer audio hygiene with zero extra AudioNodes or GC.
 */
export function resolveAlertWaveform(comfortMode = false) {
  return comfortMode ? "sine" : "triangle";
}

// Pre-allocated zero-GC frequency tables (v1.12 / v1.17 4/4 musical contour)
const PERFECT_FREQS = [132, 264, 396];
const VICTORY_FREQS = [132, 198, 264, 396, 528];
const BASS_ACT1 = [58, 58, 69, 65];
const BASS_ACT2 = [68, 68, 82, 73];
const BASS_P3 = [82, 77, 82, 98];
const ACCENT_CHORDS = [264, 330, 396, 528];
const PENTATONIC_HZ = [264, 297, 330, 396, 440, 528, 594, 660];
// 4/4 contour: Beat 1 bright bell (792->660), Beats 2&4 snappy backbeat (440->330), Beat 3 mid-pulse (528->396)
const BEAT_PULSE_START = [792, 440, 528, 440];
const BEAT_PULSE_END = [660, 330, 396, 330];

function safeDisconnect(node) {
  if (!node || typeof node.disconnect !== "function") return;
  try {
    node.disconnect();
  } catch {
    // Node already disconnected or AudioContext closed
  }
}

function safeStop(node) {
  if (!node || typeof node.stop !== "function") return;
  try {
    node.stop();
  } catch {
    // Source already stopped or not started
  }
}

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

    // Pre-allocated zero-GC state & buffers (v1.9 / v1.12 / v1.26)
    this._lastVacuumSilent = null;
    this._iosPrimed = false;
    this._hatNoiseBuf = null;
    this._beatPhaseOut = { index: 0, beatInBar: 0, isDownbeat: true, frac: 0, distSec: 0, signedSec: 0 };
    this._calibBeatPhaseOut = { index: 0, beatInBar: 0, isDownbeat: true, frac: 0, distSec: 0, signedSec: 0 };
    this._onCtxStateChange = () => {
      this.clockOff = null;
      if (!this.ctx || this.ctx.state !== "running") {
        this._lastVacuumSilent = null;
        this._iosPrimed = false;
        if (this.ctx?.state === "interrupted" || this.ctx?.state === "closed") {
          this.activeVoices = 0;
        }
      }
    };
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

  _canPlayVoice(allowWhileCalibrating = false) {
    if (this.muted) return false;
    if (this.paused && !(allowWhileCalibrating && this.calibrating)) return false;
    if (!this.ctx || this.ctx.state !== "running" || !this.limiter) return false;
    if (!Number.isFinite(this.ctx.currentTime)) return false;
    return this.activeVoices < this.maxVoices;
  }

  _playSimpleTone(type, f0, f1, peakGain, rampDur, stopDur, allowWhileCalibrating = false) {
    if (!this._canPlayVoice(allowWhileCalibrating)) return false;
    const now = this.ctx.currentTime;
    let osc = null;
    let g = null;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      safeDisconnect(osc);
      safeDisconnect(g);
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };
    this.activeVoices++;
    try {
      osc = this.ctx.createOscillator();
      g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f0, now);
      if (f1 !== null && f1 !== f0) {
        osc.frequency.exponentialRampToValueAtTime(f1, now + rampDur);
      }
      g.gain.setValueAtTime(peakGain, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + rampDur);
      osc.connect(g);
      g.connect(this.limiter);
      osc.onended = release;
      osc.start(now);
      osc.stop(now + stopDur);
      return true;
    } catch {
      safeStop(osc);
      release();
      return false;
    }
  }

  unlock() {
    if (this.ctx && this.ctx.state === "closed") {
      try {
        this.ctx.removeEventListener?.("statechange", this._onCtxStateChange);
      } catch {
        // Ignore teardown errors on closed context
      }
      this.ctx = null;
      this.limiter = null;
      this.master = null;
      this.ostGain = null;
      this.ostSource = null;
      this._hatNoiseBuf = null;
      this._iosPrimed = false;
      this.clockOff = null;
      this.activeVoices = 0;
    }

    if (!this.ctx) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return;
      try {
        const ctx = new AC();

        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -6;
        limiter.knee.value = 6;
        limiter.ratio.value = 20;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.12;

        const master = ctx.createGain();
        master.gain.value = this.muted ? 0 : 0.76;

        // -6 dB ducking bus reserved for decoded 132 BPM OST AudioBuffer
        const ostGain = ctx.createGain();
        ostGain.gain.value = 0.5;
        ostGain.connect(limiter);

        limiter.connect(master);
        master.connect(ctx.destination);

        if (typeof ctx.addEventListener === "function") {
          ctx.addEventListener("statechange", this._onCtxStateChange);
        } else {
          ctx.onstatechange = this._onCtxStateChange;
        }

        this.ctx = ctx;
        this.limiter = limiter;
        this.master = master;
        this.ostGain = ostGain;
      } catch {
        this.ctx = null;
        this.limiter = null;
        this.master = null;
        this.ostGain = null;
        return;
      }
    }

    this._ensureHatNoiseBuffer();
    if (this.ctx.state === "suspended" || this.ctx.state === "interrupted") {
      try {
        this.ctx.resume?.()?.catch?.(() => {});
      } catch {
        // Ignore restricted WebAudio resume errors
      }
    }
    if (!this._iosPrimed && this.ctx) {
      try {
        const buf = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.connect(this.ctx.destination);
        src.onended = () => safeDisconnect(src);
        src.start(0);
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
    if (!this.ctx || this.ctx.state !== "running" || !this.ostBuffer || !this.ostGain || !Number.isFinite(this.ctx.currentTime)) return;
    this.stopOstLoop();
    let src = null;
    try {
      src = this.ctx.createBufferSource();
      src.buffer = this.ostBuffer;
      src.loop = true;
      src.connect(this.ostGain);
      src.start(this.ctx.currentTime);
      this.ostSource = src;
    } catch {
      safeStop(src);
      safeDisconnect(src);
      this.ostSource = null;
    }
  }

  stopOstLoop() {
    if (this.ostSource) {
      safeStop(this.ostSource);
      safeDisconnect(this.ostSource);
      this.ostSource = null;
    }
  }

  now() {
    if (this.paused && !this.calibrating && this._pausedAt !== null) {
      return this._pausedAt;
    }
    const pNow = performance.now() / 1000;
    if (this.ctx && this.ctx.state === "running" && Number.isFinite(this.ctx.currentTime)) {
      if (this.clockOff === null) {
        this.clockOff = pNow - this.ctx.currentTime;
      }
      const audioNow = this.ctx.currentTime + this.clockOff;
      if (Math.abs(audioNow - pNow) > CLOCK_REANCHOR_DRIFT_SEC) {
        this.clockOff = pNow - this.ctx.currentTime;
        return pNow;
      }
      return audioNow;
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
    this.calibrating = false;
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
    if (this.master && this.ctx && this.ctx.state !== "closed") {
      try {
        if (Number.isFinite(this.ctx.currentTime)) {
          const unmuteGain = this._lastVacuumSilent === true ? 0.04 : 0.76;
          this.master.gain.setTargetAtTime(this.muted ? 0 : unmuteGain, this.ctx.currentTime, 0.02);
        }
        if (!this.muted && !this.paused && (this.ctx.state === "suspended" || this.ctx.state === "interrupted")) {
          this.ctx.resume?.()?.catch?.(() => {});
        }
      } catch {
        // Ignore transient AudioParam / resume errors
      }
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
    if (!this.master || !this.ctx || this.ctx.state === "closed" || this.muted || !Number.isFinite(this.ctx.currentTime)) return;
    try {
      const target = silent ? 0.04 : 0.76;
      this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.04);
    } catch {
      // Ignore AudioParam scheduling errors on closed/interrupted context
    }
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
      case "rhythmNote":
        this.playRhythmNote(evt.step, evt.accent);
        break;
      default:
        break;
    }
  }

  playCalibClick(accent = false) {
    const gScale = this.comfortMode ? 0.78 : 1;
    this._playSimpleTone(
      this.comfortMode ? "sine" : "triangle",
      accent ? 1320 : 880,
      null,
      (accent ? 0.36 : 0.25) * gScale,
      0.055,
      0.06,
      true
    );
  }

  playBeat(act, bossPhase, beatIdx = 1, streak = 0) {
    if (!this._canPlayVoice(false)) return;
    const safeIdx = Number.isFinite(beatIdx) ? Math.floor(beatIdx) : 1;
    const step = safeIdx & 3;
    const isDownbeat = step === 0;
    const isBackbeat = step === 1 || step === 3;
    const isMidKick = step === 2;
    const now = this.ctx.currentTime;
    const gScale = this.comfortMode ? 0.78 : 1;

    // Layer 1: Punchy 132 BPM Kick (v1.52.0 ear-safe waveform & headroom below -6 dB brickwall limiter)
    const kickType = resolveKickWaveform(this.comfortMode, bossPhase, isDownbeat);
    const startHz = isDownbeat ? 156 : isMidKick ? 138 : 122;
    const endHz = bossPhase === 3 ? 58 : act === 2 ? 52 : 48;
    const peak = Math.min(
      KICK_PEAK_HEADROOM,
      (bossPhase > 0 ? 0.48 : 0.42) * (isDownbeat ? 1.2 : isMidKick ? 1.02 : 0.78) * gScale
    );
    let kickOsc = null;
    let kickGain = null;
    let kickReleased = false;
    const releaseKick = () => {
      if (kickReleased) return;
      kickReleased = true;
      safeDisconnect(kickOsc);
      safeDisconnect(kickGain);
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };
    this.activeVoices++;
    try {
      kickOsc = this.ctx.createOscillator();
      kickGain = this.ctx.createGain();
      kickOsc.type = kickType;
      kickOsc.frequency.setValueAtTime(startHz, now);
      kickOsc.frequency.exponentialRampToValueAtTime(endHz, now + 0.13);
      kickGain.gain.setValueAtTime(peak, now);
      kickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      kickOsc.connect(kickGain);
      kickGain.connect(this.limiter);
      kickOsc.onended = releaseKick;
      kickOsc.start(now);
      kickOsc.stop(now + 0.2);
    } catch {
      safeStop(kickOsc);
      releaseKick();
      return;
    }

    // Layer 2: Unmistakable 4/4 Mid-Range Pulse on EVERY beat (1=bright bell, 2&4=backbeat, 3=mid)
    if (this.activeVoices <= this.maxVoices - 2) {
      let pOsc = null;
      let pGain = null;
      let pReleased = false;
      const releasePulse = () => {
        if (pReleased) return;
        pReleased = true;
        safeDisconnect(pOsc);
        safeDisconnect(pGain);
        this.activeVoices = Math.max(0, this.activeVoices - 1);
      };
      this.activeVoices++;
      try {
        pOsc = this.ctx.createOscillator();
        pGain = this.ctx.createGain();
        pOsc.type = this.comfortMode ? "sine" : "triangle";
        pOsc.frequency.setValueAtTime(BEAT_PULSE_START[step], now);
        pOsc.frequency.exponentialRampToValueAtTime(BEAT_PULSE_END[step], now + 0.055);
        pGain.gain.setValueAtTime((isDownbeat ? 0.24 : isBackbeat ? 0.16 : 0.15) * gScale, now);
        pGain.gain.exponentialRampToValueAtTime(0.001, now + (isDownbeat ? 0.09 : 0.07));
        pOsc.connect(pGain);
        pGain.connect(this.limiter);
        pOsc.onended = releasePulse;
        pOsc.start(now);
        pOsc.stop(now + 0.095);
      } catch {
        safeStop(pOsc);
        releasePulse();
      }
    }

    // Layer 2b: Crisp Backbeat Snare-Snap on Beats 2 & 4 (true 1-2-3-4 "動-噠-動-噠" groove)
    if (isBackbeat && this.activeVoices <= this.maxVoices - 3) {
      this._ensureHatNoiseBuffer();
      if (this._hatNoiseBuf) {
        let src = null;
        let flt = null;
        let sGain = null;
        let sReleased = false;
        const releaseSnap = () => {
          if (sReleased) return;
          sReleased = true;
          safeDisconnect(src);
          safeDisconnect(flt);
          safeDisconnect(sGain);
          this.activeVoices = Math.max(0, this.activeVoices - 1);
        };
        this.activeVoices++;
        try {
          src = this.ctx.createBufferSource();
          flt = this.ctx.createBiquadFilter();
          sGain = this.ctx.createGain();
          src.buffer = this._hatNoiseBuf;
          flt.type = "bandpass";
          flt.frequency.setValueAtTime(this.comfortMode ? 1800 : 2400, now);
          sGain.gain.setValueAtTime((this.comfortMode ? 0.065 : 0.12) * gScale, now);
          sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
          src.connect(flt);
          flt.connect(sGain);
          sGain.connect(this.limiter);
          src.onended = releaseSnap;
          src.start(now);
          src.stop(now + 0.044);
        } catch {
          safeStop(src);
          releaseSnap();
        }
      }
    }

    // Layer 3: Warm 4/4 Bass Anchor on Beat 1 (and Beat 3 in Act 2 / Boss) + Streak Harmonic Bloom
    if (this.activeVoices <= this.maxVoices - 4 && (isDownbeat || (isMidKick && (act === 2 || bossPhase > 0)))) {
      const bassTable = bossPhase === 3 ? BASS_P3 : act === 2 ? BASS_ACT2 : BASS_ACT1;
      this._playSimpleTone(
        this.comfortMode ? "sine" : "triangle",
        bassTable[step] * 1.5,
        null,
        (isDownbeat ? 0.13 : 0.09) * gScale,
        0.22,
        0.24,
        false
      );
    }

    if (this.activeVoices <= this.maxVoices - 4 && isDownbeat && streak >= 4) {
      const barIdx = (safeIdx >> 2) & 3;
      const freq = ACCENT_CHORDS[barIdx] * (streak >= 16 && !this.comfortMode ? 1.5 : 1);
      this._playSimpleTone(
        this.comfortMode ? "sine" : "triangle",
        freq,
        null,
        0.05 * gScale,
        0.24,
        0.26,
        false
      );
    }
  }

  playPerfectBlast() {
    if (!this._canPlayVoice(false)) return;
    const now = this.ctx.currentTime;
    const gScale = this.comfortMode ? 0.75 : 1;
    // Slimmed to 3 voices (v1.9) and pre-checked before filter allocation (v1.12)
    let filter = null;
    try {
      filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(this.comfortMode ? 3200 : 7500, now);
      filter.frequency.exponentialRampToValueAtTime(420, now + 0.28);
      filter.connect(this.limiter);
    } catch {
      safeDisconnect(filter);
      return;
    }

    let remaining = 0;
    for (let idx = 0; idx < PERFECT_FREQS.length; idx++) {
      if (this.activeVoices >= this.maxVoices) break;
      let osc = null;
      let g = null;
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        safeDisconnect(osc);
        safeDisconnect(g);
        this.activeVoices = Math.max(0, this.activeVoices - 1);
        remaining--;
        if (remaining <= 0) {
          safeDisconnect(filter);
        }
      };
      this.activeVoices++;
      remaining++;
      try {
        osc = this.ctx.createOscillator();
        g = this.ctx.createGain();
        osc.type = idx === 0 ? "sine" : this.comfortMode ? "triangle" : "sawtooth";
        osc.frequency.setValueAtTime(PERFECT_FREQS[idx], now);
        g.gain.setValueAtTime((idx === 0 ? 0.22 : 0.055) * gScale, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
        osc.connect(g);
        g.connect(filter);
        osc.onended = release;
        osc.start(now);
        osc.stop(now + 0.32);
      } catch {
        safeStop(osc);
        release();
      }
    }
    if (remaining <= 0) {
      safeDisconnect(filter);
    }
  }

  playGoodBlast() {
    const gScale = this.comfortMode ? 0.75 : 1;
    this._playSimpleTone("triangle", 264, 132, 0.14 * gScale, 0.16, 0.2, false);
  }

  playOffBeat() {
    const gScale = this.comfortMode ? 0.75 : 1;
    this._playSimpleTone("triangle", 145, 76, 0.09 * gScale, 0.08, 0.1, false);
  }

  playSafetyVent() {
    const gScale = this.comfortMode ? 0.72 : 1;
    this._playSimpleTone("sine", 392, 523.25, 0.075 * gScale, 0.09, 0.12, false);
  }

  playOverSyncWarn() {
    const gScale = this.comfortMode ? 0.75 : 1;
    this._playSimpleTone("triangle", 660, 528, 0.085 * gScale, 0.08, 0.1, false);
  }

  playDamage() {
    const gScale = this.comfortMode ? 0.75 : 1;
    this._playSimpleTone(resolveAlertWaveform(this.comfortMode), 300, 58, 0.16 * gScale, 0.22, 0.26, false);
  }

  playUiTear() {
    if (!this._canPlayVoice(false)) return;
    const now = this.ctx.currentTime;
    const gScale = this.comfortMode ? 0.75 : 1;
    let mod = null;
    let modG = null;
    let car = null;
    let g = null;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      safeDisconnect(mod);
      safeDisconnect(modG);
      safeDisconnect(car);
      safeDisconnect(g);
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };
    this.activeVoices++;
    try {
      mod = this.ctx.createOscillator();
      modG = this.ctx.createGain();
      car = this.ctx.createOscillator();
      g = this.ctx.createGain();
      mod.frequency.setValueAtTime(77, now);
      modG.gain.setValueAtTime(this.comfortMode ? 140 : 240, now);
      car.type = resolveAlertWaveform(this.comfortMode);
      car.frequency.setValueAtTime(420, now);
      car.frequency.exponentialRampToValueAtTime(75, now + 0.55);
      g.gain.setValueAtTime(0.2 * gScale, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
      mod.connect(modG);
      modG.connect(car.frequency);
      car.connect(g);
      g.connect(this.limiter);
      car.onended = release;
      mod.start(now);
      car.start(now);
      mod.stop(now + 0.6);
      car.stop(now + 0.6);
    } catch {
      safeStop(mod);
      safeStop(car);
      release();
    }
  }

  playRhythmNote(step = 0, accent = false) {
    const idx = Number.isFinite(step) ? Math.abs(Math.floor(step)) & 7 : 0;
    const freq = PENTATONIC_HZ[idx];
    const gScale = this.comfortMode ? 0.72 : 1;
    this._playSimpleTone(
      this.comfortMode ? "sine" : "triangle",
      freq,
      accent ? freq * 1.005 : null,
      (accent ? 0.24 : 0.18) * gScale,
      accent ? 0.24 : 0.16,
      accent ? 0.26 : 0.18,
      false
    );
  }

  playVictoryChord() {
    if (!this._canPlayVoice(false)) return;
    const now = this.ctx.currentTime;
    const gScale = this.comfortMode ? 0.75 : 1;
    for (let idx = 0; idx < VICTORY_FREQS.length; idx++) {
      if (this.activeVoices >= this.maxVoices) break;
      let osc = null;
      let g = null;
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        safeDisconnect(osc);
        safeDisconnect(g);
        this.activeVoices = Math.max(0, this.activeVoices - 1);
      };
      this.activeVoices++;
      try {
        const f = VICTORY_FREQS[idx];
        osc = this.ctx.createOscillator();
        g = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(f * (1 + (idx - 2) * 0.015), now);
        osc.frequency.exponentialRampToValueAtTime(f, now + 0.7);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.08 * gScale, now + 0.25);
        g.gain.exponentialRampToValueAtTime(0.0008, now + 3.4);
        osc.connect(g);
        g.connect(this.limiter);
        osc.onended = release;
        osc.start(now);
        osc.stop(now + 3.5);
      } catch {
        safeStop(osc);
        release();
      }
    }
  }
}
