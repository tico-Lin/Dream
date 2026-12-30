/**
 * Dream 2.0 — Pre-Baked Multi-Track Procedural Synth & Drum Engine
 * Zero external audio files. Synthesizes punchy TR-808 kick, layered snare/clap,
 * metallic hi-hats, warm synth bass, chord stabs, FM lead voices, and celebratory
 * new-best fanfares directly into Web Audio buffers + DynamicsCompressor master bus,
 * with eye/ear-care low-pass warmth, iOS interrupted recovery, zero-click ramps,
 * high-register FM softening, and zero-GC polyphony voice management.
 */

export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

const PENTATONIC_OFFSETS = [0, 2, 4, 7, 9, 12, 14, 16];
const FANFARE_ARP = [60, 64, 67, 71, 74];
const FANFARE_CHORD = [60, 64, 67, 71];
const MAX_ACTIVE_VOICES = 28;
const COMFORT_FILTER_HZ = 4200;
const VIVID_FILTER_HZ = 20000;

function isWakeableState(state) {
  return state === "suspended" || state === "interrupted";
}

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.comfortFilter = null;
    this.compressor = null;
    this.muted = false;
    this.comfortMode = false;
    this.buffers = null;
    this._lastFanfareCtxTime = -Infinity;
    this._fanfareCooldownSec = 0.6;
    this._voiceEnds = new Float64Array(MAX_ACTIVE_VOICES);
  }

  _targetMasterGain() {
    return this.comfortMode ? 0.66 : 0.85;
  }

  _targetFilterFreq() {
    return this.comfortMode ? COMFORT_FILTER_HZ : VIVID_FILTER_HZ;
  }

  _acquireVoice(now, endTime, critical = false) {
    const ends = this._voiceEnds;
    let earliestIdx = 0;
    let earliestEnd = Infinity;
    for (let i = 0; i < ends.length; i++) {
      const end = ends[i];
      if (end <= now || end - now > 10) {
        ends[i] = endTime;
        return true;
      }
      if (critical && end < earliestEnd) {
        earliestEnd = end;
        earliestIdx = i;
      }
    }
    if (critical) {
      ends[earliestIdx] = endTime;
      return true;
    }
    return false;
  }

  _bindDisconnect(triggerNode, nodes) {
    if (!triggerNode) return;
    triggerNode.onended = () => {
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (n && typeof n.disconnect === "function") {
          try {
            n.disconnect();
          } catch {
            // Already disconnected
          }
        }
      }
      triggerNode.onended = null;
    };
  }

  unlock() {
    if (typeof window === "undefined") return false;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    if (!this.ctx) {
      this.ctx = new AudioCtx({ latencyHint: "interactive" });
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 4;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.14;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this._targetMasterGain();

      if (typeof this.ctx.createBiquadFilter === "function") {
        this.comfortFilter = this.ctx.createBiquadFilter();
        this.comfortFilter.type = "lowpass";
        this.comfortFilter.Q.value = 0.7;
        this.comfortFilter.frequency.value = this._targetFilterFreq();
        this.compressor.connect(this.comfortFilter);
        this.comfortFilter.connect(this.masterGain);
      } else {
        this.compressor.connect(this.masterGain);
      }

      this.masterGain.connect(this.ctx.destination);
      this.buffers = this._bakeDrumBuffers(this.ctx);
    }

    if (isWakeableState(this.ctx.state)) {
      if (this.muted) this._hardZeroMasterGain();
      Promise.resolve(this.ctx.resume()).catch(() => {});
    }
    return true;
  }

  suspend() {
    if (!this.ctx || this.ctx.state !== "running") return false;
    if (typeof this.ctx.suspend === "function") {
      Promise.resolve(this.ctx.suspend()).catch(() => {});
      return true;
    }
    return false;
  }

  _hardZeroMasterGain() {
    if (!this.masterGain || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (typeof this.masterGain.gain.cancelScheduledValues === "function") {
      this.masterGain.gain.cancelScheduledValues(now);
    }
    this.masterGain.gain.setValueAtTime(0, now);
  }

  _safeTime(time) {
    const now = this.ctx.currentTime;
    return time >= now ? time : now;
  }

  resume() {
    if (!this.ctx || !isWakeableState(this.ctx.state)) return false;
    if (this.muted) {
      this._hardZeroMasterGain();
    }
    if (typeof this.ctx.resume === "function") {
      Promise.resolve(this.ctx.resume()).catch(() => {});
      return true;
    }
    return false;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      if (this.muted) {
        this._hardZeroMasterGain();
      } else {
        this.masterGain.gain.setTargetAtTime(this._targetMasterGain(), this.ctx.currentTime, 0.015);
      }
    }
  }

  setComfortMode(enabled) {
    this.comfortMode = Boolean(enabled);
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this._targetMasterGain(), this.ctx.currentTime, 0.02);
    }
    if (this.comfortFilter && this.ctx && this.comfortFilter.frequency) {
      if (typeof this.comfortFilter.frequency.setTargetAtTime === "function") {
        this.comfortFilter.frequency.setTargetAtTime(this._targetFilterFreq(), this.ctx.currentTime, 0.025);
      } else {
        this.comfortFilter.frequency.value = this._targetFilterFreq();
      }
    }
  }

  get currentTime() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  _bakeDrumBuffers(ctx) {
    const sr = ctx.sampleRate;

    // 1. Punchy TR-808 Kick with sub-body + 4ms click transient
    const kickLen = Math.floor(sr * 0.36);
    const kickBuf = ctx.createBuffer(1, kickLen, sr);
    const kd = kickBuf.getChannelData(0);
    let phase = 0;
    for (let i = 0; i < kickLen; i++) {
      const t = i / sr;
      const freq = 46 + 130 * Math.exp(-t * 34);
      phase += (2 * Math.PI * freq) / sr;
      const env = Math.exp(-t * 8.5);
      const click = t < 0.006 ? Math.sin(t * 2800) * (1 - t / 0.006) * 0.45 : 0;
      const raw = Math.sin(phase) * env * 1.15 + click;
      kd[i] = Math.tanh(raw * 1.25);
    }

    // 2. Crisp Layered Snare / Clap
    const snareLen = Math.floor(sr * 0.24);
    const snareBuf = ctx.createBuffer(1, snareLen, sr);
    const sd = snareBuf.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < snareLen; i++) {
      const t = i / sr;
      const noise = Math.random() * 2 - 1;
      lp = lp * 0.35 + noise * 0.65;
      const hpNoise = noise - lp * 0.4;
      const body = Math.sin(2 * Math.PI * (195 - t * 240) * t) * Math.exp(-t * 26);
      const snap = hpNoise * Math.exp(-t * 17);
      sd[i] = Math.tanh((body * 0.65 + snap * 0.9) * 1.1);
    }

    // 3. Closed Hi-Hat
    const chLen = Math.floor(sr * 0.065);
    const chBuf = ctx.createBuffer(1, chLen, sr);
    const chd = chBuf.getChannelData(0);
    let prev = 0;
    for (let i = 0; i < chLen; i++) {
      const t = i / sr;
      const n = Math.random() * 2 - 1;
      const hp = n - prev * 0.85;
      prev = n;
      chd[i] = hp * Math.exp(-t * 58) * 0.5;
    }

    // 4. Open Hi-Hat
    const ohLen = Math.floor(sr * 0.22);
    const ohBuf = ctx.createBuffer(1, ohLen, sr);
    const ohd = ohBuf.getChannelData(0);
    prev = 0;
    for (let i = 0; i < ohLen; i++) {
      const t = i / sr;
      const n = Math.random() * 2 - 1;
      const hp = n - prev * 0.88;
      prev = n;
      ohd[i] = hp * Math.exp(-t * 13) * 0.42;
    }

    return { kick: kickBuf, snare: snareBuf, ch: chBuf, oh: ohBuf };
  }

  _playBuffer(buf, time, gain = 0.7) {
    if (
      !this.ctx ||
      this.ctx.state === "closed" ||
      !buf ||
      this.muted ||
      typeof time !== "number" ||
      !Number.isFinite(time)
    ) {
      return false;
    }
    const t = this._safeTime(time);
    const dur = Number.isFinite(buf.duration) && buf.duration > 0 ? buf.duration : 0.36;
    if (!this._acquireVoice(this.ctx.currentTime, t + dur)) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    src.connect(g);
    g.connect(this.compressor);
    this._bindDisconnect(src, [src, g]);
    src.start(t);
    return true;
  }

  playKick(time, gain = 0.85) {
    if (this.buffers) this._playBuffer(this.buffers.kick, time, gain);
  }

  playSnare(time, gain = 0.62) {
    if (this.buffers) this._playBuffer(this.buffers.snare, time, gain);
  }

  playHat(time, open = false, gain = 0.4) {
    if (this.buffers) this._playBuffer(open ? this.buffers.oh : this.buffers.ch, time, gain);
  }

  playBass(time, midi, dur = 0.22, gain = 0.34) {
    if (
      !this.ctx ||
      this.ctx.state === "closed" ||
      this.muted ||
      typeof time !== "number" ||
      !Number.isFinite(time) ||
      typeof midi !== "number" ||
      !Number.isFinite(midi) ||
      midi < 12 ||
      midi > 127 ||
      !Number.isFinite(dur) ||
      dur <= 0
    ) {
      return false;
    }
    const t = this._safeTime(time);
    if (!this._acquireVoice(this.ctx.currentTime, t + dur + 0.05)) return false;
    const freq = midiToFreq(midi);
    const osc = this.ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(freq, t);

    const sub = this.ctx.createOscillator();
    sub.type = "sine";
    sub.frequency.setValueAtTime(freq, t);

    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = 3.2;
    filter.frequency.setValueAtTime(Math.min(1800, freq * 7), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(120, freq * 1.6), t + dur);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.03);

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(g);
    g.connect(this.compressor);
    this._bindDisconnect(osc, [osc, sub, filter, g]);

    osc.start(t);
    sub.start(t);
    osc.stop(t + dur + 0.05);
    sub.stop(t + dur + 0.05);
    return true;
  }

  playChord(time, midis, dur = 0.45, gain = 0.16, critical = false) {
    if (
      !this.ctx ||
      this.ctx.state === "closed" ||
      this.muted ||
      typeof time !== "number" ||
      !Number.isFinite(time) ||
      !Array.isArray(midis) ||
      !midis.length ||
      !Number.isFinite(dur) ||
      dur <= 0
    ) {
      return false;
    }
    let hasValidMidi = false;
    for (let i = 0; i < midis.length; i++) {
      const m = midis[i];
      if (typeof m === "number" && Number.isFinite(m) && m >= 12 && m <= 127) {
        hasValidMidi = true;
        break;
      }
    }
    if (!hasValidMidi) return false;
    const t = this._safeTime(time);
    if (!this._acquireVoice(this.ctx.currentTime, t + dur + 0.04, critical)) return false;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(2200, t);
    filter.frequency.exponentialRampToValueAtTime(650, t + dur);

    const g = this.ctx.createGain();
    const perNote = gain / Math.sqrt(midis.length);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(perNote, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    filter.connect(g);
    g.connect(this.compressor);

    const nodes = [filter, g];
    let lastOsc = null;
    let scheduled = 0;
    for (let i = 0; i < midis.length; i++) {
      const m = midis[i];
      if (typeof m !== "number" || !Number.isFinite(m) || m < 12 || m > 127) continue;
      const osc = this.ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(midiToFreq(m), t);
      osc.detune.setValueAtTime((i - 1) * 5, t);
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + dur + 0.04);
      nodes.push(osc);
      lastOsc = osc;
      scheduled += 1;
    }
    if (lastOsc) {
      this._bindDisconnect(lastOsc, nodes);
    }
    return scheduled > 0;
  }

  playLead(time, midi, dur = 0.18, gain = 0.2, critical = false) {
    if (
      !this.ctx ||
      this.ctx.state === "closed" ||
      this.muted ||
      typeof time !== "number" ||
      !Number.isFinite(time) ||
      typeof midi !== "number" ||
      !Number.isFinite(midi) ||
      midi < 12 ||
      midi > 127 ||
      !Number.isFinite(dur) ||
      dur <= 0
    ) {
      return false;
    }
    const t = this._safeTime(time);
    if (!this._acquireVoice(this.ctx.currentTime, t + dur + 0.06, critical)) return false;
    const freq = midiToFreq(midi);
    const osc = this.ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, t);

    // Subtle FM harmonic shimmer (tamed above 900 Hz to avoid 4-6 kHz ear fatigue)
    const mod = this.ctx.createOscillator();
    mod.type = "sine";
    mod.frequency.setValueAtTime(freq * 2, t);
    const modGain = this.ctx.createGain();
    const hiTame = freq > 900 ? Math.max(0.25, 900 / freq) : 1;
    const modDepth = (this.comfortMode ? freq * 0.22 : freq * 0.45) * hiTame;
    modGain.gain.setValueAtTime(modDepth, t);
    modGain.gain.exponentialRampToValueAtTime(1, t + dur * 0.7);
    mod.connect(modGain);
    modGain.connect(osc.frequency);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.04);

    osc.connect(g);
    g.connect(this.compressor);
    this._bindDisconnect(osc, [osc, mod, modGain, g]);

    osc.start(t);
    mod.start(t);
    osc.stop(t + dur + 0.06);
    mod.stop(t + dur + 0.06);
    return true;
  }

  playNewBestFanfare() {
    if (!this.ctx || this.ctx.state === "closed" || this.muted) return false;
    const now = this.ctx.currentTime;
    const elapsed = now - this._lastFanfareCtxTime;
    if (elapsed >= 0 && elapsed < this._fanfareCooldownSec) return false;
    this._lastFanfareCtxTime = now;
    const base = now + 0.02;
    const arpGain = this.comfortMode ? 0.11 : 0.16;
    const chordGain = this.comfortMode ? 0.095 : 0.14;
    for (let i = 0; i < FANFARE_ARP.length; i++) {
      this.playLead(base + i * 0.065, FANFARE_ARP[i], 0.26, arpGain, true);
    }
    this.playChord(base + 0.24, FANFARE_CHORD, 0.58, chordGain, true);
    return true;
  }

  playHitFeedback(grade, combo = 0, rootMidi = 60) {
    if (!this.ctx || this.ctx.state === "closed" || this.muted) return;
    const now = this.ctx.currentTime;
    if (grade === "MISS") {
      if (!this._acquireVoice(now, now + 0.14)) return;
      const osc = this.ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(82, now + 0.11);
      const g = this.ctx.createGain();
      const missGain = this.comfortMode ? 0.1 : 0.16;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(missGain, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(g);
      g.connect(this.compressor);
      this._bindDisconnect(osc, [osc, g]);
      osc.start(now);
      osc.stop(now + 0.14);
      return;
    }

    const idx = Math.min(PENTATONIC_OFFSETS.length - 1, combo % PENTATONIC_OFFSETS.length);
    const noteMidi = rootMidi + 12 + PENTATONIC_OFFSETS[idx];
    const amp = grade === "PERFECT" ? 0.22 : grade === "GREAT" ? 0.16 : 0.11;
    this.playLead(now, noteMidi, grade === "PERFECT" ? 0.14 : 0.09, amp);
  }

  playUiClick(pitch = 680) {
    if (!this.ctx || this.ctx.state === "closed" || this.muted || !Number.isFinite(pitch) || pitch <= 0) return false;
    const rawHz = pitch <= 16 ? pitch * 680 : pitch;
    const freqHz = Math.min(4000, Math.max(120, rawHz));
    const now = this.ctx.currentTime;
    if (!this._acquireVoice(now, now + 0.075, true)) return false;
    const osc = this.ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freqHz, now);
    osc.frequency.exponentialRampToValueAtTime(Math.min(4800, freqHz * 1.28), now + 0.055);
    const g = this.ctx.createGain();
    const clickGain = this.comfortMode ? 0.08 : 0.12;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(clickGain, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(g);
    g.connect(this.compressor);
    this._bindDisconnect(osc, [osc, g]);
    osc.start(now);
    osc.stop(now + 0.075);
    return true;
  }
}
