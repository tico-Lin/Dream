/**
 * Pure headless 60Hz game simulation engine with pluggable Rule Modules.
 * ZERO references to window, document, Canvas, or WebAudio.
 */

import {
  N,
  BEAT_S,
  V_MAX,
  MAX_EMBERS,
  SHARD_PULL_EXTRA_R,
  SHARD_IMPACT_SPEED,
  SHARD_BOSS_HIT_R,
  SHARD_W,
  SHARD_H,
  SHARD_MARGIN_X,
  SHARD_TOP_SAFE_Y,
  SHARD_BOTTOM_SAFE_Y,
  BOSS_BODY_HIT_R,
  BOSS_P2_SHIELD_MAX,
  BOSS_SHIELD_R,
  UI_ARMOR_WORDS,
  CUE_TOP_SAFE_Y,
  MAX_FLOATS,
  computeBlastFloatY,
  computeDevourAnchorCoords,
  resolveNonOverlappingFloatY,
  generateSeed132,
} from "./constants.js";
import { getRuleModule } from "./rules/index.js";

const TAU = Math.PI * 2;
const PHASE_STRIDE = 7; // gcd(7, 132) === 1 for full single-pass oscillator coverage

function wrapTau(a) {
  const d = a % TAU;
  return d < 0 ? d + TAU : d;
}

function wrapPi(a) {
  let d = (a + Math.PI) % TAU;
  if (d < 0) d += TAU;
  return d - Math.PI;
}

export class GameSimulation {
  /**
   * @param {object} options
   * @param {number} [options.width=1280]
   * @param {number} [options.height=720]
   * @param {string} [options.modeId="arcade"]
   * @param {(evt: {type: string, [key: string]: any}) => void} [options.onEvent]
   */
  constructor({ width = 1280, height = 720, modeId = "arcade", onEvent = () => {} } = {}) {
    this.width = width;
    this.height = height;
    this.onEvent = onEvent;
    this.rules = getRuleModule(modeId);

    // 132 Kuramoto Particles (TypedArray SoA for zero-GC 60fps)
    this.px = new Float32Array(N);
    this.py = new Float32Array(N);
    this.pvx = new Float32Array(N);
    this.pvy = new Float32Array(N);
    this.pth = new Float32Array(N);
    this.pom = new Float32Array(N);
    this.pfac = new Uint8Array(N);

    // 256-Ember Pool
    this.ex = new Float32Array(MAX_EMBERS);
    this.ey = new Float32Array(MAX_EMBERS);
    this.evx = new Float32Array(MAX_EMBERS);
    this.evy = new Float32Array(MAX_EMBERS);
    this.elife = new Float32Array(MAX_EMBERS);
    this.ecol = new Array(MAX_EMBERS).fill("#FFD166");
    this.emberCursor = 0;

    // Core Mutable State
    this.state = "TITLE"; // TITLE, ACT1, RELIC1, ACT2, RELIC2, BOSS, EXEC, WIN, LOSE
    this.seed = generateSeed132();
    this.loopCount = 1;
    this.runTime = 0;
    this.actTime = 0;
    this.warmupBeats = 0;
    this.warmupBlasted = false;
    this.hp = 5;
    this.maxHp = 5;
    this.invuln = 0;
    this.score = 0;
    this.perfects = 0;
    this.streak = 0;
    this.maxStreak = 0;
    this.perfectStreak = 0;
    this.prevBestScore = 0;
    this._pbBroken = false;
    this.relics = [];
    this.rhythmStats = null;
    this.hallucination = null;
    this.gyroJitter = 0;
    this.R = 0.3;
    this.overSyncWarning = false;
    this._wasOverSyncWarning = false;
    this.lastVentAmount = 0;
    this.lastCounterHits = 0;
    this.lastDownbeatBonus = false;
    this._blastCtx = { preVentR: 0, preVentMult: 1 };
    this.psi = 0;
    this._phaseScatterSeq = 0;
    this.K = 1.6;
    this.T = 0.25;
    this.hitstop = 0;
    this.shake = 0;
    this.chroma = 0;
    this._wallEchoCd = 0;

    // Pointer / Input state (in logical arena coordinates)
    this.mx = width * 0.5;
    this.my = height * 0.5;
    this.prevMx = width * 0.5;
    this.prevMy = height * 0.5;
    this.handSpeed = 0;
    this.tetherDown = false;
    this.touchInput = false;
    this.blastCd = 0;

    // Adaptive Villain AI
    this.aiLeftTime = 0;
    this.aiRightCount = 0;
    this.aiCounterCd = 0;
    this.aiWarnTimer = 0;
    this.aiWarnType = "";
    this.aiLastType = "";

    // Dynamic Entities
    this.bullets = [];
    this.nodes = [];
    this.rings = [];
    this.floats = [];
    this.uiShards = [];
    this.rhythmNotes = [];
    this.act1Targets = [];
    this.act1TargetsBroken = 0;
    this.orbitalMines = [];
    this.teslaArcs = [];
    this.roomMutator = null;

    // Boss《第132號偽神》
    this.boss = {
      active: false,
      x: width * 0.5,
      y: height * 0.5,
      hp: 4500,
      maxHp: 4500,
      phase: 1,
      angle: 0,
      ringCount: 3,
      shield: 0,
      maxShield: 0,
      vulnerable: false,
      flash: 0,
      laserAngle: 0,
      devourTelegraphTimer: 0,
      devourPending: false,
    };

    // v1.5 Visible Dual-Pip Boss Parry state
    this.bossParry = {
      active: false,
      timer: 0,
      duration: BEAT_S * 2,
      pipsRemaining: 0,
      type: "pull",
    };
    this.parryInRange = false;

    this.paused = false;
    this.resumeCountdown = 0;
    this.execTimer = 0;
    this.execTargets = [];
    this._pendingNextState = null;

    this.initParticles();
  }

  setMode(modeId) {
    this.rules = getRuleModule(modeId);
    this.emit("mode_changed", { mode: this.rules });
  }

  emit(type, payload = {}) {
    this.onEvent({ type, ...payload });
  }

  resize(width, height) {
    const safeInW = Number.isFinite(width) && width > 0 ? width : this.width || 320;
    const safeInH = Number.isFinite(height) && height > 0 ? height : this.height || 320;
    const prevW = Math.max(1, this.width || safeInW);
    const prevH = Math.max(1, this.height || safeInH);
    this.width = Math.max(320, safeInW);
    this.height = Math.max(320, safeInH);
    const sx = this.width / prevW;
    const sy = this.height / prevH;

    this.boss.x = this.width * 0.5;
    this.boss.y = this.height * 0.5;
    this.mx = Math.min(this.width, Math.max(0, this.mx * sx));
    this.my = Math.min(this.height, Math.max(0, this.my * sy));
    this.prevMx = this.mx;
    this.prevMy = this.my;

    for (let i = 0; i < N; i++) {
      this.px[i] = Math.min(this.width - 12, Math.max(12, this.px[i] * sx));
      this.py[i] = Math.min(this.height - 12, Math.max(12, this.py[i] * sy));
    }
    for (const nd of this.nodes) {
      nd.dist = Math.min(this.width, this.height) * 0.25;
      nd.x = this.width * 0.5 + Math.cos(nd.angle) * nd.dist;
      nd.y = this.height * 0.5 + Math.sin(nd.angle) * nd.dist;
    }
    for (const b of this.bullets) {
      b.x = Math.min(this.width + 60, Math.max(-60, b.x * sx));
      b.y = Math.min(this.height + 60, Math.max(-60, b.y * sy));
    }
    const maxShardX = Math.max(SHARD_MARGIN_X, this.width - SHARD_MARGIN_X);
    const maxShardY = Math.max(SHARD_TOP_SAFE_Y, this.height - SHARD_BOTTOM_SAFE_Y);
    for (let i = 0, len = this.uiShards.length; i < len; i++) {
      const sh = this.uiShards[i];
      sh.x = Math.min(maxShardX, Math.max(SHARD_MARGIN_X, sh.x * sx));
      sh.y = Math.min(maxShardY, Math.max(SHARD_TOP_SAFE_Y, sh.y * sy));
    }
    const minObjX = Math.min(72, this.width * 0.2);
    const maxObjX = Math.max(minObjX, this.width - minObjX);
    const minObjY = Math.min(92, this.height * 0.25);
    const maxObjY = Math.max(minObjY, this.height - 64);
    const clampX = (v) => Math.min(maxObjX, Math.max(minObjX, Number.isFinite(v) ? v * sx : this.width * 0.5));
    const clampY = (v) => Math.min(maxObjY, Math.max(minObjY, Number.isFinite(v) ? v * sy : this.height * 0.5));
    for (let i = 0, len = this.rhythmNotes.length; i < len; i++) {
      this.rhythmNotes[i].x = clampX(this.rhythmNotes[i].x);
      this.rhythmNotes[i].y = clampY(this.rhythmNotes[i].y);
    }
    for (let i = 0, len = this.act1Targets.length; i < len; i++) {
      this.act1Targets[i].x = clampX(this.act1Targets[i].x);
      this.act1Targets[i].y = clampY(this.act1Targets[i].y);
    }
    for (let i = 0, len = this.orbitalMines.length; i < len; i++) {
      this.orbitalMines[i].x = clampX(this.orbitalMines[i].x);
      this.orbitalMines[i].y = clampY(this.orbitalMines[i].y);
    }
    for (let i = 0, len = this.teslaArcs.length; i < len; i++) {
      const a = this.teslaArcs[i];
      a.x1 = Math.min(this.width, Math.max(0, Number.isFinite(a.x1) ? a.x1 * sx : this.width * 0.5));
      a.y1 = Math.min(this.height, Math.max(0, Number.isFinite(a.y1) ? a.y1 * sy : this.height * 0.5));
      a.x2 = Math.min(this.width, Math.max(0, Number.isFinite(a.x2) ? a.x2 * sx : this.width * 0.5));
      a.y2 = Math.min(this.height, Math.max(0, Number.isFinite(a.y2) ? a.y2 * sy : this.height * 0.5));
    }
  }

  isPlaying() {
    return this.state === "ACT1" || this.state === "ACT2" || this.state === "BOSS";
  }

  setPaused(paused) {
    if (!this.isPlaying()) return false;
    const next = Boolean(paused);
    if (next) {
      if (this.paused) return true;
      this.paused = true;
      this.resumeCountdown = 0;
      this.tetherDown = false;
      this.emit("pause_changed", { paused: true });
      return true;
    }
    if (!this.paused) return false;
    this.paused = false;
    this.applySafeResumeBridge();
    this.emit("pause_changed", { paused: false, countdownSec: this.resumeCountdown });
    return false;
  }

  /**
   * v1.44.0 Single-source-of-truth 2-beat safe resume bridge for all ages.
   * Resets held tether/velocity spikes and grants 2-beat countdown + >=1.2s invuln.
   */
  applySafeResumeBridge(minInvuln = 1.2) {
    const safeInvuln = Number.isFinite(minInvuln) && minInvuln > 0 ? minInvuln : 1.2;
    this.tetherDown = false;
    this.blastCd = 0;
    this.resumeCountdown = BEAT_S * 2;
    this.invuln = Math.max(this.invuln, safeInvuln);
    this.prevMx = this.mx;
    this.prevMy = this.my;
    this.handSpeed = 0;
    this.emit("safe_resume_bridge", { countdownSec: this.resumeCountdown });
  }

  hasRelic(id) {
    const list = this.relics;
    for (let i = 0, len = list.length; i < len; i++) {
      if (list[i].id === id) return true;
    }
    return false;
  }

  getPhysicsParams() {
    return this.rules.getPhysicsParams(this);
  }

  getHaloRadius() {
    return this.getPhysicsParams().haloRadius;
  }

  getShardPullRange() {
    return this.getHaloRadius() + SHARD_PULL_EXTRA_R;
  }

  /**
   * Single Source of Truth for particle-to-boss collision radius.
   * Aligns with the 76px cyan shield ring ONLY while Boss P2 shield is active,
   * preserving the 58px core body hitbox in P1, P2-unshielded, and P3.
   */
  getBossHitRadius() {
    return this.boss.phase === 2 && Number.isFinite(this.boss.shield) && this.boss.shield > 0
      ? BOSS_SHIELD_R
      : BOSS_BODY_HIT_R;
  }

  getActiveSynergies() {
    return this.rules.getActiveSynergies(this);
  }

  getHudSummary() {
    return this.rules.getHudSummary(this);
  }

  getMultiplier() {
    const bonus = this.hasRelic("plague") && this.R > 0.7 ? 1.0 : 0;
    const loopBonus = this.loopCount > 1 ? (this.loopCount - 1) * 0.5 : 0;
    const extra = this.rules.getExtraMultiplier ? this.rules.getExtraMultiplier(this) : 1.0;
    if (this.R >= 0.75) return (2.5 + bonus + loopBonus) * extra;
    if (this.R >= 0.55) return (1.6 + bonus * 0.5 + loopBonus) * extra;
    return (1.0 + loopBonus) * extra;
  }

  setGyroJitter(degPerSec) {
    this.gyroJitter = Number.isFinite(degPerSec) ? Math.max(0, degPerSec) : 0;
  }

  setBrightnessSample(ratio) {
    if (!this.hallucination) return;
    const clamped = Math.max(0, Math.min(1, Number(ratio) || 0));
    this.hallucination.lumaRatio = clamped;
    this.hallucination.lumaMult = 1 + clamped * 1.5;
    this.hallucination.invertCore = clamped > 0.7;
  }

  triggerTimeDebt() {
    if (!this.isPlaying() || this.paused || this.resumeCountdown > 0) return false;
    if (this.rules.borrowTimeDebt) {
      return this.rules.borrowTimeDebt(this);
    }
    return false;
  }

  _syncParryInRange() {
    this.parryInRange = Boolean(
      this.state === "BOSS" &&
        this.boss.active &&
        this.bossParry.active &&
        this.bossParry.pipsRemaining > 0 &&
        Math.hypot(this.boss.x - this.mx, this.boss.y - this.my) < this.getParryRange("GOOD")
    );
  }

  setPointer(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this.mx = Math.min(this.width, Math.max(0, x));
    this.my = Math.min(this.height, Math.max(0, y));
    this._syncParryInRange();
  }

  setTether(down) {
    this.tetherDown = Boolean(down);
  }

  setTouchMode(isTouch) {
    this.touchInput = Boolean(isTouch);
  }

  setExecTargets(points) {
    this.execTargets = [];
    for (let i = 0; i < N; i++) {
      const t =
        points && points.length > 0
          ? points[Math.floor((i / N) * points.length)]
          : { x: this.width * 0.5, y: this.height * 0.5 };
      this.execTargets.push(t);
    }
  }

  initParticles() {
    const W = this.width;
    const H = this.height;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2 + Math.random() * 0.2;
      const rad = 60 + Math.random() * Math.min(W, H) * 0.34;
      this.px[i] = W * 0.5 + Math.cos(a) * rad;
      this.py[i] = H * 0.5 + Math.sin(a) * rad;
      this.pvx[i] = (Math.random() - 0.5) * 60;
      this.pvy[i] = (Math.random() - 0.5) * 60;
      this.pth[i] = Math.random() * Math.PI * 2;
      this.pom[i] = (Math.random() - 0.5) * 1.6;
      this.pfac[i] = i % 3;
    }
  }

  spawnEmbers(x, y, count, color, speed = 260) {
    for (let i = 0; i < count; i++) {
      const k = this.emberCursor;
      this.emberCursor = (this.emberCursor + 1) % MAX_EMBERS;
      const a = Math.random() * Math.PI * 2;
      const s = (0.3 + Math.random() * 0.7) * speed;
      this.ex[k] = x;
      this.ey[k] = y;
      this.evx[k] = Math.cos(a) * s;
      this.evy[k] = Math.sin(a) * s;
      this.elife[k] = 0.35 + Math.random() * 0.45;
      this.ecol[k] = color;
    }
  }

  _swapRemove(arr, index) {
    const last = arr.length - 1;
    if (index !== last) arr[index] = arr[last];
    arr.pop();
  }

  _spawnBulletSafe(sx, sy, vx, vy, r, color, minDist = 64) {
    let bx = sx;
    let by = sy;
    const dx = bx - this.mx;
    const dy = by - this.my;
    if (dx * dx + dy * dy < minDist * minDist) {
      const spd = Math.hypot(vx, vy);
      let ux = spd > 1e-4 ? vx / spd : 1;
      let uy = spd > 1e-4 ? vy / spd : 0;
      let candX = this.mx + ux * minDist;
      let candY = this.my + uy * minDist;
      if (candX < 12 || candX > this.width - 12 || candY < 12 || candY > this.height - 12) {
        const toCx = this.width * 0.5 - this.mx;
        const toCy = this.height * 0.5 - this.my;
        const cd = Math.hypot(toCx, toCy);
        if (cd > 1e-4) {
          ux = toCx / cd;
          uy = toCy / cd;
        } else {
          ux = 1;
          uy = 0;
        }
        candX = this.mx + ux * minDist;
        candY = this.my + uy * minDist;
      }
      bx = Math.min(this.width - 12, Math.max(12, candX));
      by = Math.min(this.height - 12, Math.max(12, candY));
    }
    this.bullets.push({ x: bx, y: by, vx, vy, r, color });
  }

  addFloat(x, y, text, color = "#00FFD1", size = 15) {
    const safeX = Math.max(48, Math.min(Math.max(48, this.width - 48), Number.isFinite(x) ? x : this.width * 0.5));
    const rawY = Math.max(
      CUE_TOP_SAFE_Y,
      Math.min(Math.max(CUE_TOP_SAFE_Y, this.height - 28), Number.isFinite(y) ? y : this.height * 0.5)
    );
    const safeY = resolveNonOverlappingFloatY(safeX, rawY, this.floats, this.height);
    if (this.floats.length >= MAX_FLOATS) {
      const recycled = this.floats[0];
      for (let i = 0; i < MAX_FLOATS - 1; i++) {
        this.floats[i] = this.floats[i + 1];
      }
      recycled.x = safeX;
      recycled.y = safeY;
      recycled.text = text;
      recycled.color = color;
      recycled.size = size;
      recycled.life = 1.0;
      recycled.vy = -42;
      this.floats[MAX_FLOATS - 1] = recycled;
      return;
    }
    this.floats.push({ x: safeX, y: safeY, text, color, size, life: 1.0, vy: -42 });
  }

  // =========================================================================
  // State Transitions
  // =========================================================================

  startRun(modeId, prevBestScore = 0) {
    if (modeId) this.rules = getRuleModule(modeId);

    this.state = "ACT1";
    this.seed = generateSeed132();
    this.loopCount = 1;
    this.runTime = 0;
    this.actTime = 0;
    this.warmupBeats = 0;
    this.warmupBlasted = false;
    this.maxHp = 5;
    this.hp = 5;
    this.invuln = 0.8;
    this.prevMx = this.mx;
    this.prevMy = this.my;
    this.handSpeed = 0;
    this.score = 0;
    this.perfects = 0;
    this.streak = 0;
    this.maxStreak = 0;
    this.perfectStreak = 0;
    this.prevBestScore = Number.isFinite(prevBestScore) && prevBestScore > 0 ? Math.floor(prevBestScore) : 0;
    this._pbBroken = false;
    this.relics = [];
    this.rhythmStats = null;
    this.hallucination = null;
    this.gyroJitter = 0;
    this.R = 0.35;
    this._phaseScatterSeq = 0;
    this.overSyncWarning = false;
    this._wasOverSyncWarning = false;
    this.lastVentAmount = 0;
    this.lastCounterHits = 0;
    this.lastDownbeatBonus = false;
    this.K = 1.6;
    this.T = 0.25;
    this.hitstop = 0;
    this.shake = 0;
    this.chroma = 0;
    this._wallEchoCd = 0;
    this.bullets = [];
    this.nodes = [];
    this.rings = [];
    this.floats = [];
    this.uiShards = [];
    this.rhythmNotes = [];
    this.act1Targets = [];
    this.act1TargetsBroken = 0;
    this.orbitalMines = [];
    this.teslaArcs = [];
    this.roomMutator = null;
    this.aiLeftTime = 0;
    this.aiRightCount = 0;
    this.aiCounterCd = 6;
    this.aiWarnTimer = 0;
    this.boss.active = false;
    this.boss.maxHp = 4500;
    this.boss.hp = 4500;
    this.boss.phase = 1;
    this.boss.ringCount = 3;
    this.boss.shield = 0;
    this.boss.maxShield = 0;
    this.boss.vulnerable = false;
    this.boss.flash = 0;
    this.boss.laserAngle = 0;
    this.boss.devourTelegraphTimer = 0;
    this.boss.devourPending = false;
    this.bossParry.active = false;
    this.bossParry.timer = 0;
    this.bossParry.pipsRemaining = 0;
    this.parryInRange = false;
    this.paused = false;
    this.resumeCountdown = 0;
    this.execTimer = 0;
    this.execTargets = [];
    this._pendingNextState = null;

    this.rules.onRunStart(this);
    this.initParticles();

    this.emit("run_started", { mode: this.rules });
    this.emit("devour_telegraph", { active: false });
    this.emit("devour_ui", { devoured: false });
    this.emit("stage_label", { html: `<b>${this.rules.shortTag}</b> · 第一關` });
    const startQuote =
      this.rules.id === "rhythm"
        ? "音符縮圈到靶心瞬間放開爆破，演奏 132 BPM 旋律！"
        : this.roomMutator
        ? `本幕異變【${this.roomMutator.name}】：${this.roomMutator.desc}`
        : "按住吸能量、放開爆破，擊碎場上能量靶心通關！";
    this.emit("banner", {
      tag: this.roomMutator ? `${this.rules.shortTag} · 【${this.roomMutator.name}】` : `${this.rules.shortTag} · 第一關`,
      quote: startQuote,
    });
    this.emit("hud_dirty");
  }

  /**
   * v1.8.0 One-tap return to Title Screen / Mode Selector with full state cleanup.
   */
  returnToTitle() {
    this.state = "TITLE";
    this.paused = false;
    this.resumeCountdown = 0;
    this.tetherDown = false;
    this.warmupBeats = 0;
    this.warmupBlasted = false;
    this.perfectStreak = 0;
    this.gyroJitter = 0;
    this.overSyncWarning = false;
    this._wasOverSyncWarning = false;
    this.lastVentAmount = 0;
    this.lastCounterHits = 0;
    this.lastDownbeatBonus = false;
    this.maxStreak = 0;
    this.prevBestScore = 0;
    this._pbBroken = false;
    this.hitstop = 0;
    this.shake = 0;
    this.chroma = 0;
    this.hallucination = null;
    this.rhythmStats = null;
    this.bullets = [];
    this.nodes = [];
    this.rings = [];
    this.floats = [];
    this.uiShards = [];
    this.rhythmNotes = [];
    this.act1Targets = [];
    this.act1TargetsBroken = 0;
    this.orbitalMines = [];
    this.teslaArcs = [];
    this.roomMutator = null;
    this.aiWarnTimer = 0;
    this.boss.active = false;
    this.boss.flash = 0;
    this.boss.laserAngle = 0;
    this.boss.devourTelegraphTimer = 0;
    this.boss.devourPending = false;
    this.bossParry.active = false;
    this.bossParry.timer = 0;
    this.bossParry.pipsRemaining = 0;
    this.parryInRange = false;
    this.execTimer = 0;
    this.execTargets = [];
    this._pendingNextState = null;
    this.initParticles();

    this.emit("devour_telegraph", { active: false });
    this.emit("devour_ui", { devoured: false });
    this.emit("returned_to_title", { mode: this.rules });
  }

  openRelicDraft(nextState) {
    if (!this.rules.allowsRelics) {
      if (nextState === "ACT2") this.enterAct2();
      else this.enterBoss();
      return;
    }

    this.state = nextState === "ACT2" ? "RELIC1" : "RELIC2";
    this._pendingNextState = nextState;
    this.bullets.length = 0;
    this.act1Targets.length = 0;
    this.rhythmNotes.length = 0;
    this.orbitalMines.length = 0;
    this.teslaArcs.length = 0;
    this.tetherDown = false;
    this.overSyncWarning = false;
    this._wasOverSyncWarning = false;
    this.lastVentAmount = 0;
    this.lastCounterHits = 0;
    this.lastDownbeatBonus = false;
    this.hitstop = 0;
    this.aiWarnTimer = 0;
    this.boss.devourTelegraphTimer = 0;
    this.boss.devourPending = false;
    this.bossParry.active = false;
    this.bossParry.timer = 0;
    this.bossParry.pipsRemaining = 0;
    this.parryInRange = false;
    this.emit("devour_telegraph", { active: false });
    const owned = new Set(this.relics.map((r) => r.id));
    const pool = this.rules.getRelicPool(this);
    const options = pool
      .filter((r) => !owned.has(r.id))
      .sort(() => Math.random() - 0.5)
      .slice(0, 3);

    if (options.length === 0) {
      this._pendingNextState = null;
      if (nextState === "ACT2") this.enterAct2();
      else this.enterBoss();
      this.applySafeResumeBridge();
      return;
    }

    const hasPreview = typeof this.rules.getSynergyPreview === "function";
    const synergyPreviews = hasPreview ? Object.create(null) : null;
    if (hasPreview) {
      for (let i = 0; i < options.length; i++) {
        synergyPreviews[options[i].id] = this.rules.getSynergyPreview(this, options[i].id);
      }
    }

    this.emit("relic_draft", {
      options,
      nextState,
      modeId: this.rules.id,
      synergyPreviews,
    });
  }

  chooseRelic(relicId) {
    if (this.state !== "RELIC1" && this.state !== "RELIC2") return;
    if (this.hasRelic(relicId)) return;
    const pool = this.rules.getRelicPool(this);
    const relic = pool.find((r) => r.id === relicId);
    if (!relic) return;
    this.relics.push(relic);
    if (typeof this.rules.onRelicAcquired === "function") {
      this.rules.onRelicAcquired(this, relicId);
    }
    const next = this._pendingNextState;
    this._pendingNextState = null;
    if (next === "ACT2") this.enterAct2();
    else this.enterBoss();
    this.applySafeResumeBridge();
  }

  enterAct2() {
    this.state = "ACT2";
    this.actTime = 0;
    this.K = 2.0;
    this.nodes.length = 0;
    this.bullets.length = 0;
    this.overSyncWarning = false;
    this._wasOverSyncWarning = false;
    this.blastCd = 0;
    this.invuln = Math.max(this.invuln, 0.8);
    const dist = Math.min(this.width, this.height) * 0.25;
    const nodeHp = Math.round(260 * Math.pow(1.2, this.loopCount - 1));
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      this.nodes.push({
        angle: a,
        dist,
        x: this.width * 0.5 + Math.cos(a) * dist,
        y: this.height * 0.5 + Math.sin(a) * dist,
        hp: nodeHp,
        maxHp: nodeHp,
        flash: 0,
      });
    }
    this.act1Targets.length = 0;
    this.rhythmNotes.length = 0;
    this.orbitalMines.length = 0;
    this.teslaArcs.length = 0;
    this.emit("stage_label", { html: `<b>${this.rules.shortTag}</b> · 第二關` });
    if (!this.rules.emitsStageBanner) {
      this.emit("banner", { tag: "第二關 · 能量節點", quote: "靠近旋轉節點，踩拍爆破將它們全數擊破！" });
    }
    if (typeof this.rules.onStageEnter === "function") {
      this.rules.onStageEnter(this, "ACT2");
    }
    this.emit("hud_dirty");
  }

  enterBoss() {
    this.state = "BOSS";
    this.actTime = 0;
    this.nodes.length = 0;
    this.bullets.length = 0;
    this.overSyncWarning = false;
    this._wasOverSyncWarning = false;
    this.blastCd = 0;
    this.invuln = Math.max(this.invuln, 0.8);
    this.boss.active = true;
    this.boss.x = this.width * 0.5;
    this.boss.y = this.height * 0.5;
    this.boss.hp = this.boss.maxHp;
    this.boss.phase = 1;
    this.boss.ringCount = 3;
    this.boss.shield = 0;
    this.boss.maxShield = 0;
    this.boss.vulnerable = false;
    this.boss.devourTelegraphTimer = 0;
    this.boss.devourPending = false;
    this.clearBossParry();
    this.act1Targets.length = 0;
    this.rhythmNotes.length = 0;
    this.orbitalMines.length = 0;
    this.teslaArcs.length = 0;
    this.emit("stage_label", { html: `<b>${this.rules.shortTag}</b> · 頭目戰` });
    if (!this.rules.emitsStageBanner) {
      this.emit("banner", { tag: "頭目戰 · 第 132 號核心", quote: "善用重拍爆破與雙拍彈反，擊破頭目核心！" });
    }
    if (typeof this.rules.onStageEnter === "function") {
      this.rules.onStageEnter(this, "BOSS");
    }
    this.emit("hud_dirty");
  }

  startBossParry(type = "pull") {
    this.aiWarnType = type;
    this.aiWarnTimer = BEAT_S * 2;
    this.bossParry.active = true;
    this.bossParry.type = type;
    this.bossParry.duration = BEAT_S * 2;
    this.bossParry.timer = BEAT_S * 2;
    this.bossParry.pipsRemaining = 2;
    this._syncParryInRange();
  }

  clearBossParry() {
    this.aiWarnTimer = 0;
    this.aiWarnType = "";
    this.bossParry.active = false;
    this.bossParry.timer = 0;
    this.bossParry.pipsRemaining = 0;
    this.parryInRange = false;
  }

  triggerBossPhase3Devour() {
    // v1.5: 0.5s HUD Devour Telegraph before shards tear off screen
    this.boss.phase = 3;
    this.boss.shield = 0;
    this.boss.maxShield = 0;
    this.boss.vulnerable = false;
    this.boss.devourTelegraphTimer = 0.5;
    this.boss.devourPending = true;
    this.clearBossParry();
    this.bullets.length = 0;
    this.shake = 10;
    this.chroma = 0.6;
    this.emit("devour_telegraph", { active: true });
    this.addFloat(this.boss.x, this.boss.y - 86, "⚠ 介面即將碎裂！", "#FF2A2A", 18);
  }

  _completeBossPhase3Devour() {
    this.boss.devourPending = false;
    this.boss.devourTelegraphTimer = 0;
    this.shake = 18;
    this.chroma = 1.0;
    this.hitstop = 0.06;
    this.emit("devour_telegraph", { active: false });
    this.emit("sound", { name: "uiTear" });
    this.emit("devour_ui", { devoured: true });
    this.emit("banner", {
      tag: "最終階段 · 介面碎裂",
      quote: "介面變成武器了！按住牽引碎片砸向頭目核心！",
    });

    const anchors = computeDevourAnchorCoords(this.width, this.height);
    const labels = [
      "♥ 生命條",
      "頭目血條",
      this.relics[0] ? this.relics[0].tag : "分數欄",
      this.relics[1] ? this.relics[1].tag : "節拍器",
    ];
    this.uiShards = [];
    for (let idx = 0, len = UI_ARMOR_WORDS.length; idx < len; idx++) {
      const item = UI_ARMOR_WORDS[idx];
      const a = anchors[idx];
      this.uiShards.push({
        x: a.x,
        y: a.y,
        vx: (this.boss.x - a.x) * 0.45,
        vy: (this.boss.y - a.y) * 0.45,
        w: SHARD_W,
        h: SHARD_H,
        word: item.word,
        counter: item.counter,
        label: labels[idx],
        alive: true,
      });
    }
  }

  triggerExecution() {
    this.state = "EXEC";
    this.execTimer = 0;
    this.paused = false;
    this.resumeCountdown = 0;
    this.tetherDown = false;
    this.overSyncWarning = false;
    this._wasOverSyncWarning = false;
    this.lastVentAmount = 0;
    this.bullets.length = 0;
    this.uiShards = [];
    this.rhythmNotes = [];
    this.act1Targets = [];
    this.orbitalMines = [];
    this.teslaArcs = [];
    this.boss.active = false;
    this.boss.devourPending = false;
    this.boss.devourTelegraphTimer = 0;
    this.clearBossParry();
    this.shake = 22;
    this.chroma = 1.0;
    this.setExecTargets(null);
    this.emit("devour_telegraph", { active: false });
    this.emit("devour_ui", { devoured: false });
    this.emit("execution_start", { text: "已弒神" });
  }

  finishGame(won) {
    this.state = won ? "WIN" : "LOSE";
    this.paused = false;
    this.resumeCountdown = 0;
    this.tetherDown = false;
    this.overSyncWarning = false;
    this._wasOverSyncWarning = false;
    this.lastVentAmount = 0;
    this.clearBossParry();
    this.emit("devour_telegraph", { active: false });
    this.emit("devour_ui", { devoured: false });
    const accuracyPct =
      this.rules.id === "rhythm" && typeof this.rules.getAccuracyPct === "function"
        ? this.rules.getAccuracyPct(this)
        : null;
    const rhythmRank =
      accuracyPct !== null && typeof this.rules.getRank === "function"
        ? this.rules.getRank(accuracyPct)
        : null;
    const avgAbsMs =
      this.rhythmStats && this.rhythmStats.judged > 0
        ? Math.round(this.rhythmStats.totalAbsMs / this.rhythmStats.judged)
        : null;
    const breaksLanded = this.hallucination ? this.hallucination.breaksLanded : null;
    this.emit("game_over", {
      won,
      modeId: this.rules.id,
      modeName: this.rules.name,
      loopCount: this.loopCount,
      accuracyPct,
      rhythmRank,
      avgAbsMs,
      breaksLanded,
      maxStreak: this.maxStreak,
      prevBest: this.prevBestScore,
      score: Math.floor(this.score),
      perfects: this.perfects,
      runTime: this.runTime,
      seed: this.seed,
    });
  }

  // =========================================================================
  // Combat Actions
  // =========================================================================

  /**
   * @param {{ distSec: number, signedSec?: number }} beatPhase
   */
  isInWarmup() {
    if (this.state !== "ACT1") return false;
    return this.warmupBeats <= 4 || (!this.warmupBlasted && this.warmupBeats <= 8);
  }

  getBlastRadius(grade = "GOOD") {
    if (grade === "PERFECT") return this.hasRelic("invert") ? 240 : 195;
    if (grade === "GOOD") return 165;
    return 145;
  }

  getNodeHitRange(grade = "GOOD") {
    return this.getBlastRadius(grade) + 28;
  }

  getParryRange(grade = "GOOD") {
    return Math.max(this.getBlastRadius(grade) + 110, 260);
  }

  _updateOrderParam() {
    let sc = 0;
    let ss = 0;
    for (let i = 0; i < N; i++) {
      const t = Number.isFinite(this.pth[i]) ? wrapTau(this.pth[i]) : 0;
      this.pth[i] = t;
      sc += Math.cos(t);
      ss += Math.sin(t);
    }
    this.R = Math.hypot(sc, ss) / N;
    this.psi = Math.atan2(ss, sc);
    return this.R;
  }

  _syncOverSyncWarning() {
    const stillWarn = this.R >= this.getPhysicsParams().overSyncThreshold - 0.10;
    this.overSyncWarning = stillWarn;
    this._wasOverSyncWarning = stillWarn;
  }

  /**
   * Monotonically scatter Kuramoto oscillator phases so R drops to targetR (err <= 2/N).
   * Single-pass O(N) orthogonal reflection across psi: zero GC, preserves psi, anti-aliased.
   */
  scatterPhase(targetR, syncWarning = true) {
    this._updateOrderParam();
    const r0 = this.R;
    const tR = Math.max(0, Math.min(r0, Number.isFinite(targetR) ? targetR : r0));
    if (r0 <= tR + 1e-6) {
      if (syncWarning) this._syncOverSyncWarning();
      return r0;
    }
    const psi = this.psi;
    let cCur = r0 * N;
    const cTarget = tR * N;
    const seq = this._phaseScatterSeq++;
    const seed = (((Math.floor(this.runTime * 60) + seq * 19) % N) + N) % N;
    for (let k = 0; k < N && cCur > cTarget; k++) {
      const idx = (seed + k * PHASE_STRIDE) % N;
      const d = wrapPi(this.pth[idx] - psi);
      const cd = Math.cos(d);
      if (cd <= 0) continue;
      const drop = 2 * cd;
      if (cCur - drop < 0) continue;
      this.pth[idx] = wrapTau(psi + Math.PI - d);
      cCur -= drop;
    }
    this._updateOrderParam();
    if (syncWarning) this._syncOverSyncWarning();
    return this.R;
  }

  /**
   * Monotonically align Kuramoto oscillator phases toward psi (or stable anchor if R < 1e-3).
   * Enforces a hard safety ceiling maxR so defensive parries never trigger self-overload.
   */
  alignPhase(alpha, maxR = 1.0, syncWarning = true) {
    const a = Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 0));
    const cap = Number.isFinite(maxR) ? Math.max(0, Math.min(1, maxR)) : 1.0;
    this._updateOrderParam();
    if (a <= 0 || this.R >= cap) {
      if (syncWarning) this._syncOverSyncWarning();
      return this.R;
    }
    const anchor = this.R >= 1e-3 ? this.psi : (Number.isFinite(this.pth[0]) ? this.pth[0] : 0);
    const keep = 1 - a;
    for (let i = 0; i < N; i++) {
      const d = wrapPi(this.pth[i] - anchor);
      this.pth[i] = wrapTau(anchor + d * keep);
    }
    this._updateOrderParam();
    if (cap < 1 && this.R > cap) {
      this.scatterPhase(cap, false);
    }
    if (syncWarning) this._syncOverSyncWarning();
    return this.R;
  }

  triggerBeatBlast(beatPhase) {
    if (!beatPhase || !Number.isFinite(beatPhase.distSec)) return null;
    const phys = this.getPhysicsParams();
    if (!this.isPlaying() || this.paused || this.resumeCountdown > 0 || this.blastCd > 0) return null;
    this.blastCd = phys.blastCd;
    this.warmupBlasted = true;
    this.aiRightCount++;

    const preVentR = this.R;
    // v1.58.0 R-as-Ammo SSOT snapshot: all score/damage payouts in this blast use pre-vent R & multiplier
    const preVentMult = this.getMultiplier();
    this.lastCounterHits = 0;
    this.lastDownbeatBonus = false;
    const { perfectSec, goodSec } = this.rules.getTimingWindows(this);
    let grade = "MISS";
    let basePower = 0.75;
    let isDownbeatBonus = false;
    // v1.15 All-Ages Causal Consistency: obeying the red overSyncWarning prompt in non-rhythm modes
    // is treated as a neutral Safety Vent (preserves streak, calm chime) instead of an off-beat punishment.
    const isSafetyVent = this.overSyncWarning && this.rules.id !== "rhythm";

    if (beatPhase.distSec <= perfectSec) {
      grade = "PERFECT";
      isDownbeatBonus = Boolean(beatPhase.isDownbeat);
      this.lastDownbeatBonus = isDownbeatBonus;
      basePower = isDownbeatBonus ? 2.5 * 1.25 : 2.5;
      this.perfects++;
      this.streak++;
      if (this.streak > this.maxStreak) this.maxStreak = this.streak;
      this.perfectStreak++;
      this.hitstop = isDownbeatBonus ? 0.055 : 0.045;
      this.invuln = Math.max(this.invuln, 0.14);
      this.shake = Math.max(this.shake, isDownbeatBonus ? 9 : 7);
      this.emit("sound", { name: "perfectBlast" });
      const gradeY = computeBlastFloatY(this.my, this.height, this.touchInput, 0);
      if (isDownbeatBonus) {
        this.addFloat(this.mx, gradeY, `★ 重拍 PERFECT! ×${preVentMult.toFixed(1)}`, "#FFD166", 17);
      } else {
        this.addFloat(this.mx, gradeY, `PERFECT! ×${preVentMult.toFixed(1)}`, "#00FFD1", 16);
      }
    } else if (beatPhase.distSec <= goodSec) {
      grade = "GOOD";
      basePower = 1.3;
      // v1.11 All-Ages Flow: GOOD preserves streak while resetting strict perfectStreak
      this.perfectStreak = 0;
      this.emit("sound", { name: "goodBlast" });
      this.addFloat(this.mx, computeBlastFloatY(this.my, this.height, this.touchInput, 0), "GOOD", "#FFD166", 13);
    } else if (isSafetyVent) {
      this.perfectStreak = 0;
      this.emit("sound", { name: "safetyVent" });
      this.addFloat(this.mx, computeBlastFloatY(this.my, this.height, this.touchInput, 0), "✓ 安全洩壓", "#8CE99A", 13);
    } else {
      this.streak = 0;
      this.perfectStreak = 0;
      this.emit("sound", { name: "offBeat" });
      const dirHint =
        typeof beatPhase.signedSec === "number" && Math.abs(beatPhase.signedSec) > 0.005
          ? beatPhase.signedSec < 0
            ? "◀ 太早"
            : "太晚 ▶"
          : "OFF-BEAT";
      this.addFloat(this.mx, computeBlastFloatY(this.my, this.height, this.touchInput, 0), dirHint, "rgba(255,160,160,0.82)", 12);
    }

    const radius = this.getBlastRadius(grade);

    // v1.5 R-as-Ammo: Blast power scales with live Kuramoto R, and on-beat blasts vent phase pressure
    const ammoMult = 0.7 + preVentR * 1.35;
    const power = this.rules.computeBlastPower(this, grade, basePower) * ammoMult;
    // v1.11/v1.13 Honest All-Ages Safety Vent: normal OFF-BEAT vents 0.08; emergency release during red overSyncWarning vents 0.20 so players genuinely escape overload
    this.lastVentAmount =
      grade === "PERFECT"
        ? 0.32
        : grade === "GOOD"
        ? 0.16
        : this.overSyncWarning
        ? 0.2
        : 0.08;
    if (this.lastVentAmount > 0) {
      // v1.47.0 SSOT Deterministic Vent: monotonic orthogonal reflection via scatterPhase (zero frame-parity RNG, preserves psi)
      const targetR = Math.max(0, preVentR * (1 - 2 * this.lastVentAmount));
      this.scatterPhase(targetR, true);
    }
    // v1.59.0 Propagate zero-GC pre-vent R & multiplier snapshot to all rule modules
    const blastCtx = this._blastCtx;
    blastCtx.preVentR = preVentR;
    blastCtx.preVentMult = preVentMult;
    this.rules.onBeatBlast(this, grade, beatPhase, blastCtx);
    if (!this.isPlaying()) return grade;

    this.rings.push({
      x: this.mx,
      y: this.my,
      r: 16,
      maxR: radius,
      color: grade === "PERFECT" ? "#00FFD1" : grade === "GOOD" ? "#FFD166" : isSafetyVent ? "#8CE99A" : "#FF6B6B",
      life: 1.0,
    });
    if (isDownbeatBonus) {
      this.rings.push({
        x: this.mx,
        y: this.my,
        r: 10,
        maxR: radius * 1.15,
        color: "#FFD166",
        life: 1.0,
      });
    }

    let hitCount = 0;
    for (let i = 0; i < N; i++) {
      const dx = this.px[i] - this.mx;
      const dy = this.py[i] - this.my;
      const d = Math.hypot(dx, dy) + 0.01;
      if (d < radius) {
        hitCount++;
        const push = (1 - d / radius) * 520 * power;
        this.pvx[i] += (dx / d) * push;
        this.pvy[i] += (dy / d) * push;
        // v1.48.0: phase venting is exclusively governed by scatterPhase(targetR, true) above
      }
    }
    this.score += hitCount * 1.4 * power * preVentMult;
    this.spawnEmbers(
      this.mx,
      this.my,
      grade === "PERFECT" ? 24 : 10,
      grade === "PERFECT" ? "#00FFD1" : "#FFD166",
      320
    );

    // v1.17 High-Energy Overdrive Counter-Barrage: PERFECT at R >= 0.65 turns cleared bullets into direct counter-damage
    const canOverdriveCounter = grade === "PERFECT" && preVentR >= 0.65;
    let counterHits = 0;
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      const d = Math.hypot(b.x - this.mx, b.y - this.my);
      if (d < radius) {
        if (grade === "PERFECT" || this.hasRelic("invert")) {
          if (canOverdriveCounter) counterHits++;
          this.spawnEmbers(b.x, b.y, 4, canOverdriveCounter ? "#FFD166" : "#00FFD1", 160);
          this._swapRemove(this.bullets, i);
        } else if (!this.hasRelic("shatter_prism")) {
          b.vx = ((b.x - this.mx) / (d + 1)) * 280;
          b.vy = ((b.y - this.my) / (d + 1)) * 280;
        }
      }
    }
    if (counterHits > 0) {
      this.lastCounterHits = counterHits;
      const counterDmg = counterHits * 22 * (isDownbeatBonus ? 1.25 : 1);
      this.score += counterHits * 18 * preVentMult;
      this.addFloat(this.mx, computeBlastFloatY(this.my, this.height, this.touchInput, 22), `⚡ 反擊 ×${counterHits}`, "#FFD166", 15);
      if (this.state === "ACT2" && this.nodes.length > 0) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let k = 0, len = this.nodes.length; k < len; k++) {
          const nd = this.nodes[k];
          const dist = Math.hypot(nd.x - this.mx, nd.y - this.my);
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = k;
          }
        }
        const target = this.nodes[bestIdx];
        target.hp -= counterDmg;
        target.flash = 0.16;
        this.spawnEmbers(target.x, target.y, 10, "#FFD166", 260);
        if (target.hp <= 0) {
          this._swapRemove(this.nodes, bestIdx);
          this.score += 180;
          this.hitstop = Math.max(this.hitstop, 0.055);
          this.shake = Math.max(this.shake, 10);
          this.addFloat(target.x, target.y, "節點擊破！", "#4ECDC4", 18);
        }
      } else if (this.state === "BOSS" && this.boss.active) {
        this.spawnEmbers(this.boss.x, this.boss.y, 12, "#FFD166", 280);
        this.damageBoss(counterDmg);
      }
    }

    for (let i = 0, len = this.uiShards.length; i < len; i++) {
      const sh = this.uiShards[i];
      if (!sh.alive) continue;
      const dx = sh.x - this.mx;
      const dy = sh.y - this.my;
      const d = Math.hypot(dx, dy);
      if (d < radius + 55) {
        const toBx = this.boss.x - sh.x;
        const toBy = this.boss.y - sh.y;
        const bd = Math.hypot(toBx, toBy) + 1;
        const spd = 820 * (grade === "PERFECT" ? 1.45 : 1.0);
        sh.vx = (toBx / bd) * spd;
        sh.vy = (toBy / bd) * spd;
      }
    }

    if (this.state === "ACT1" && this.act1Targets.length > 0) {
      const targetRange = this.getNodeHitRange(grade);
      for (let i = this.act1Targets.length - 1; i >= 0; i--) {
        const tgt = this.act1Targets[i];
        if (Math.hypot(tgt.x - this.mx, tgt.y - this.my) < targetRange) {
          this._swapRemove(this.act1Targets, i);
          this.act1TargetsBroken++;
          this.score += 80 * preVentMult;
          this.hitstop = Math.max(this.hitstop, 0.045);
          this.shake = Math.max(this.shake, 8);
          this.spawnEmbers(tgt.x, tgt.y, 18, "#FFD166", 280);
          this.rings.push({ x: tgt.x, y: tgt.y, r: 12, maxR: 78, color: "#FFD166", life: 0.85 });
          this.addFloat(tgt.x, tgt.y, `★ 目標擊破 (${Math.min(3, this.act1TargetsBroken)}/3)`, "#FFD166", 16);
        }
      }
    }

    if (this.state === "ACT2") {
      const nodeHitRange = this.getNodeHitRange(grade);
      for (let i = this.nodes.length - 1; i >= 0; i--) {
        const nd = this.nodes[i];
        if (Math.hypot(nd.x - this.mx, nd.y - this.my) < nodeHitRange) {
          nd.hp -= 55 * power;
          nd.flash = 0.14;
          this.spawnEmbers(nd.x, nd.y, 12, "#4ECDC4", 240);
          if (nd.hp <= 0) {
            this._swapRemove(this.nodes, i);
            this.score += 180;
            this.hitstop = 0.055;
            this.shake = 10;
            this.addFloat(nd.x, nd.y, "節點粉碎！", "#4ECDC4", 18);
          }
        }
      }
    }

    if (this.state === "BOSS" && this.boss.active) {
      const dBoss = Math.hypot(this.boss.x - this.mx, this.boss.y - this.my);

      // v1.5/v1.16 Visible Dual-Pip Boss Parry with SSOT range & causal out-of-range feedback
      if (
        this.bossParry.active &&
        this.bossParry.pipsRemaining > 0 &&
        (grade === "PERFECT" || grade === "GOOD")
      ) {
        const parryRange = this.getParryRange(grade);
        if (dBoss < parryRange) {
          this.bossParry.pipsRemaining--;
          this.spawnEmbers(this.boss.x, this.boss.y, 18, "#00FFD1", 340);
          if (this.bossParry.pipsRemaining > 0) {
            this.score += 150 * preVentMult;
            this.hitstop = Math.max(this.hitstop, 0.04);
            this.bossParry.timer = Math.max(this.bossParry.timer, BEAT_S * 1.15);
            this.aiWarnTimer = this.bossParry.timer;
            this.addFloat(this.boss.x, this.boss.y - 90, "彈反 1/2！再踩一拍！", "#FFD166", 17);
          } else {
            this.bossParry.active = false;
            this.parryInRange = false;
            this.aiWarnTimer = 0;
            this.invuln = Math.max(this.invuln, 0.6);
            this.hitstop = 0.07;
            this.shake = 16;
            this.bullets.length = 0;
            const parryDmg = Math.round(280 * (1 + preVentR));
            this.score += 420 * preVentMult;
            this.addFloat(this.boss.x, this.boss.y - 96, `★ 雙拍彈反成功 -${parryDmg}！`, "#00FFD1", 21);
            this.damageBoss(parryDmg);
          }
        } else {
          this.addFloat(this.mx, computeBlastFloatY(this.my, this.height, this.touchInput, 22), "太遠了！靠近頭目再彈反", "#FFD166", 14);
        }
      }

      if (this.state === "BOSS" && this.boss.active && dBoss < radius + 68) {
        let dmg = 48 * power * (1 + preVentR * 0.8);
        if (this.boss.phase === 1 && this.boss.ringCount > 0 && grade === "PERFECT") {
          this.boss.ringCount--;
          this.addFloat(this.boss.x, this.boss.y - 68, "外環擊破！", "#FFD166", 17);
          dmg *= 1.6;
        }
        if (this.boss.phase === 3 && !this.boss.vulnerable) dmg *= 0.45;
        if (this.boss.vulnerable) dmg *= 2.0;
        this.damageBoss(dmg);
      }
    }

    this.emit("hud_dirty");
    return grade;
  }

  damageBoss(amount) {
    if (!this.boss.active || this.state !== "BOSS" || !Number.isFinite(amount) || amount <= 0) return;
    this.boss.hp -= amount;
    this.boss.flash = 0.08;
    this.score += amount * 0.8;

    if (this.boss.hp <= 0) {
      this.boss.hp = 0;
      this.boss.active = false;
      this.rules.onBossDefeated(this);
    } else if (this.boss.phase === 1 && this.boss.hp <= this.boss.maxHp * 0.65) {
      this.boss.phase = 2;
      this.boss.maxShield = BOSS_P2_SHIELD_MAX;
      this.boss.shield = BOSS_P2_SHIELD_MAX;
      this.shake = 14;
      this.hitstop = 0.06;
      this.emit("banner", {
        tag: "頭目戰 · 第二階段",
        quote: "甩動粒子撞破頭目的青色護盾！",
      });
    } else if (this.boss.phase === 2 && this.boss.hp <= this.boss.maxHp * 0.3) {
      this.triggerBossPhase3Devour();
    }
    this.emit("hud_dirty");
  }

  hurtPlayer(reason) {
    if (this.invuln > 0 || !this.isPlaying()) return;
    this.hp--;
    this.invuln = 1.05;
    this.streak = 0;
    this.perfectStreak = 0;
    this.shake = 12;
    this.chroma = 0.7;
    this.emit("sound", { name: "damage" });
    this.addFloat(this.mx, computeBlastFloatY(this.my, this.height, this.touchInput, 2), reason || "-1 生命", "#FF2A2A", 16);
    this.spawnEmbers(this.mx, this.my, 20, "#FF2A2A", 280);
    this.emit("hud_dirty");
    if (this.hp <= 0) this.finishGame(false);
  }

  // =========================================================================
  // 132 BPM Beat Tick
  // =========================================================================

  onBeatTick(beatIdx) {
    if (this.paused) return;
    this.emit("sound", {
      name: "beat",
      act: this.state === "ACT2" ? 2 : 1,
      bossPhase: this.boss.active ? this.boss.phase : 0,
      beatIdx,
      streak: this.streak,
    });
    if (this.resumeCountdown > 0) return;

    const W = this.width;
    const H = this.height;
    const spdScale = this.getPhysicsParams().bulletSpeedScale;

    if (this.state === "ACT1") {
      this.warmupBeats++;
      if (this.warmupBeats <= 4) {
        if (this.warmupBeats === 1) {
          this.addFloat(this.mx, computeBlastFloatY(this.my, this.height, this.touchInput, 16), "按住吸能量 · 踩拍放開爆破", "#00FFD1", 13);
        }
        return;
      }
      if (!this.warmupBlasted && this.warmupBeats <= 8) {
        if (this.warmupBeats === 5) {
          this.addFloat(this.mx, computeBlastFloatY(this.my, this.height, this.touchInput, 16), "放開手指，放出第一次爆破", "#8CE99A", 13);
        }
      } else if (beatIdx % 2 === 0) {
        const a = Math.atan2(this.my - H * 0.5, this.mx - W * 0.5) + (Math.random() - 0.5) * 0.5;
        this._spawnBulletSafe(
          W * 0.5,
          H * 0.5,
          Math.cos(a) * 210 * spdScale,
          Math.sin(a) * 210 * spdScale,
          6,
          "#FFB703"
        );
        if (beatIdx % 4 === 0 && this.rules.id !== "rhythm" && this.act1Targets.length < 2) {
          const minX = Math.min(72, W * 0.2);
          const maxX = Math.max(minX, W - minX);
          const minY = Math.min(92, H * 0.25);
          const maxY = Math.max(minY, H - 56);
          const ang = (beatIdx * 1.15) % (Math.PI * 2);
          const rad = Math.min(W, H) * 0.27;
          const tx = Math.max(minX, Math.min(maxX, W * 0.5 + Math.cos(ang) * rad));
          const ty = Math.max(minY, Math.min(maxY, H * 0.5 + Math.sin(ang) * rad));
          this.act1Targets.push({ x: tx, y: ty, r: 22, pulse: 0 });
        }
      }
    } else if (this.state === "ACT2") {
      if (beatIdx % 2 === 0 && this.nodes.length > 0) {
        const nd = this.nodes[beatIdx % this.nodes.length];
        if (beatIdx % 4 === 2) {
          for (let k = 0; k < 4; k++) {
            const a = nd.angle + (k * Math.PI) / 2;
            this._spawnBulletSafe(
              nd.x,
              nd.y,
              Math.cos(a) * 215 * spdScale,
              Math.sin(a) * 215 * spdScale,
              6,
              "#FFD166"
            );
          }
        } else {
          for (let k = -1; k <= 1; k++) {
            const a = Math.atan2(this.my - nd.y, this.mx - nd.x) + k * 0.36;
            this._spawnBulletSafe(
              nd.x,
              nd.y,
              Math.cos(a) * 225 * spdScale,
              Math.sin(a) * 225 * spdScale,
              6,
              "#00FFD1"
            );
          }
        }
      }
    } else if (this.state === "BOSS" && this.boss.active) {
      const bx = this.boss.x;
      const by = this.boss.y;
      if (this.boss.phase === 1) {
        const count = 6;
        for (let k = 0; k < count; k++) {
          const a = this.boss.angle + (k / count) * Math.PI * 2;
          this._spawnBulletSafe(
            bx,
            by,
            Math.cos(a) * 215 * spdScale,
            Math.sin(a) * 215 * spdScale,
            6,
            "#FFD166"
          );
        }
      } else if (this.boss.phase === 2) {
        const count = 8;
        for (let k = 0; k < count; k++) {
          const a = -this.boss.angle * 1.4 + (k / count) * Math.PI * 2;
          this._spawnBulletSafe(
            bx,
            by,
            Math.cos(a) * 240 * spdScale,
            Math.sin(a) * 240 * spdScale,
            6,
            "#4ECDC4"
          );
        }
      } else if (this.boss.phase === 3) {
        const base = Math.atan2(this.my - by, this.mx - bx);
        for (let k = -2; k <= 2; k++) {
          const a = base + k * 0.28;
          this._spawnBulletSafe(
            bx,
            by,
            Math.cos(a) * 255 * spdScale,
            Math.sin(a) * 255 * spdScale,
            6.5,
            "#FF3B3B"
          );
        }
      }

      if (this.hasRelic("beatmag")) {
        this.score += 6;
        for (let i = 0; i < N; i += 2) {
          const dx = this.mx - this.px[i];
          const dy = this.my - this.py[i];
          const d = Math.hypot(dx, dy) + 1;
          if (d < 220) {
            this.pvx[i] += (dx / d) * 85;
            this.pvy[i] += (dy / d) * 85;
          }
        }
      }
    }
    if (this.rules.onBeatTick) {
      this.rules.onBeatTick(this, beatIdx);
    }
  }

  // =========================================================================
  // Fixed-Timestep Physics Step (60Hz)
  // =========================================================================

  step(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    dt = Math.min(0.1, dt);
    if (this.paused) return;
    if (this.resumeCountdown > 0) {
      this.resumeCountdown = Math.max(0, this.resumeCountdown - dt);
      return;
    }
    if (this.isPlaying() && typeof this.rules.onAudioClockStep === "function") {
      this.rules.onAudioClockStep(this, dt);
    }
    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - dt);
      return;
    }

    if (this.state === "EXEC") {
      this.execTimer += dt;
      for (let i = 0; i < N; i++) {
        const t = this.execTargets[i];
        this.px[i] += (t.x - this.px[i]) * 5.2 * dt;
        this.py[i] += (t.y - this.py[i]) * 5.2 * dt;
      }
      if (this.execTimer >= 2.6) this.finishGame(true);
      return;
    }

    if (this.state === "RELIC1" || this.state === "RELIC2" || this.state === "WIN" || this.state === "LOSE") return;

    const playing = this.isPlaying();
    if (playing) {
      this.runTime += dt;
      this.actTime += dt;
      this.invuln = Math.max(0, this.invuln - dt);
      this.blastCd = Math.max(0, this.blastCd - dt);
      this._wallEchoCd = Math.max(0, this._wallEchoCd - dt);
      if (this.tetherDown) this.aiLeftTime += dt;
    }

    this.shake *= Math.exp(-12 * dt);
    this.chroma *= Math.exp(-8 * dt);

    if (this.rules.onStep) {
      this.rules.onStep(this, dt);
    }

    const hDist = Math.hypot(this.mx - this.prevMx, this.my - this.prevMy);
    this.handSpeed = this.handSpeed * 0.8 + (hDist / Math.max(dt, 0.001)) * 0.2;
    this.prevMx = this.mx;
    this.prevMy = this.my;
    this.T = 0.22 + Math.min(1.4, this.handSpeed / 900);

    // Kuramoto Order Parameter R
    this._updateOrderParam();

    const phys = this.getPhysicsParams();
    const haloR = phys.haloRadius;
    const damp = phys.damp;
    const bounce = phys.wallBounce;
    const centerPull = phys.centerPull;
    const W = this.width;
    const H = this.height;
    const cx = W * 0.5;
    const cy = H * 0.5;

    for (let i = 0; i < N; i++) {
      const dTheta =
        this.pom[i] +
        this.K * this.R * Math.sin(this.psi - this.pth[i]) +
        (Math.random() - 0.5) * this.T * 0.8;
      const tau = Math.PI * 2;
      this.pth[i] = (((this.pth[i] + dTheta * dt) % tau) + tau) % tau;

      const dcx = cx - this.px[i];
      const dcy = cy - this.py[i];
      const dc = Math.hypot(dcx, dcy) + 1;
      this.pvx[i] += (dcx / dc) * centerPull * dt;
      this.pvy[i] += (dcy / dc) * centerPull * dt;

      if (playing && this.tetherDown) {
        const dx = this.mx - this.px[i];
        const dy = this.my - this.py[i];
        const d = Math.hypot(dx, dy) + 1;
        if (d < haloR) {
          const pull = (1 - d / haloR) * 1450 * dt;
          this.pvx[i] += (dx / d) * pull - (dy / d) * pull * 0.55;
          this.pvy[i] += (dy / d) * pull + (dx / d) * pull * 0.55;
          // v1.5 R-as-Ammo: tethering actively aligns local particle phase to charge R
          this.pth[i] += Math.sin(this.psi - this.pth[i]) * 2.6 * dt;
        }
      }

      this.pvx[i] *= damp;
      this.pvy[i] *= damp;
      const spd = Math.hypot(this.pvx[i], this.pvy[i]);
      if (spd > V_MAX) {
        this.pvx[i] = (this.pvx[i] / spd) * V_MAX;
        this.pvy[i] = (this.pvy[i] / spd) * V_MAX;
      }

      this.px[i] += this.pvx[i] * dt;
      this.py[i] += this.pvy[i] * dt;

      let bounced = false;
      if (this.px[i] < 12) {
        this.px[i] = 12;
        this.pvx[i] = Math.abs(this.pvx[i]) * bounce;
        bounced = true;
      } else if (this.px[i] > W - 12) {
        this.px[i] = W - 12;
        this.pvx[i] = -Math.abs(this.pvx[i]) * bounce;
        bounced = true;
      }
      if (this.py[i] < 12) {
        this.py[i] = 12;
        this.pvy[i] = Math.abs(this.pvy[i]) * bounce;
        bounced = true;
      } else if (this.py[i] > H - 12) {
        this.py[i] = H - 12;
        this.pvy[i] = -Math.abs(this.pvy[i]) * bounce;
        bounced = true;
      }
      if (bounced && playing) {
        this.rules.onWallBounce(this, i, spd);
      }

      if (playing && spd > 280) {
        if (this.state === "ACT2") {
          for (let k = this.nodes.length - 1; k >= 0; k--) {
            const nd = this.nodes[k];
            if (Math.hypot(this.px[i] - nd.x, this.py[i] - nd.y) < 32) {
              nd.hp -= spd * 0.045;
              nd.flash = 0.1;
              this.pvx[i] *= -0.6;
              this.pvy[i] *= -0.6;
              this.spawnEmbers(nd.x, nd.y, 4, "#4ECDC4", 180);
              if (nd.hp <= 0) {
                this._swapRemove(this.nodes, k);
                this.score += 180;
                this.hitstop = 0.05;
                this.addFloat(nd.x, nd.y, "節點粉碎！", "#4ECDC4", 18);
              }
            }
          }
        } else if (this.state === "BOSS" && this.boss.active) {
          const bossHitR = this.getBossHitRadius();
          if (Math.hypot(this.px[i] - this.boss.x, this.py[i] - this.boss.y) < bossHitR) {
            const overMult = this.hasRelic("devour_overdrive") ? 2.0 : 1.0;
            const minePenalty = this.hasRelic("orbital_mines") ? 0.75 : 1.0;
            const dmg = Math.min(35, (spd * spd) / 14000) * (1 + this.R) * overMult * minePenalty;
            if (this.boss.phase === 2 && Number.isFinite(this.boss.shield) && this.boss.shield > 0) {
              this.boss.shield -= dmg * 1.4;
              this.spawnEmbers(this.px[i], this.py[i], 3, "#00FFD1", 190);
              if (this.boss.shield <= 0) {
                this.boss.shield = 0;
                this.hitstop = 0.05;
                this.spawnEmbers(this.boss.x, this.boss.y, 18, "#00FFD1", 320);
                this.addFloat(this.boss.x, this.boss.y - 60, "護盾擊破！", "#00FFD1", 18);
              }
            } else {
              this.damageBoss(this.boss.vulnerable ? dmg * 2 : dmg);
            }
            this.pvx[i] *= -0.7;
            this.pvy[i] *= -0.7;
          }
        }
      }
    }

    if (!playing) return;

    if (this.R > 0.65) {
      this.score += dt * 12 * this.getMultiplier();
    }
    if (!this._pbBroken && this.prevBestScore > 0 && Math.floor(this.score) > this.prevBestScore) {
      this._pbBroken = true;
      this.addFloat(this.width * 0.5, Math.max(84, this.height * 0.24), "★ 突破個人紀錄！", "#FFD166", 18);
      this.emit("sound", { name: "safetyVent" });
    }

    const nextOverSync = this.R >= phys.overSyncThreshold - 0.10;
    if (nextOverSync && !this._wasOverSyncWarning) {
      this.emit("sound", { name: "overSyncWarn" });
    }
    this._wasOverSyncWarning = nextOverSync;
    this.overSyncWarning = nextOverSync;
    if (this.R >= phys.overSyncThreshold && this.invuln <= 0) {
      this.hurtPlayer("能量過載！");
      for (let i = 0; i < N; i++) this.pth[i] = Math.random() * Math.PI * 2;
    }

    if (this.state === "ACT2") {
      for (let i = 0, len = this.nodes.length; i < len; i++) {
        const nd = this.nodes[i];
        const orbitVel = nd.hp < nd.maxHp * 0.5 ? -0.82 : 0.65;
        nd.angle += orbitVel * dt;
        nd.x = W * 0.5 + Math.cos(nd.angle) * nd.dist;
        nd.y = H * 0.5 + Math.sin(nd.angle) * nd.dist;
        if (nd.flash > 0) nd.flash = Math.max(0, nd.flash - dt);
      }
      if (this.nodes.length === 0 || (this.loopCount === 1 && this.score >= 1200)) {
        this.rules.onAct2Complete(this);
        return;
      }
    }

    if (this.state === "ACT1" && (this.actTime >= 45 || this.score >= 300 || this.act1TargetsBroken >= 3)) {
      this.rules.onAct1Complete(this);
      return;
    }

    if (this.state === "BOSS" && this.boss.active) {
      this.boss.angle += (this.boss.phase === 3 ? 1.8 : 1.0) * dt;
      this.boss.laserAngle += 0.72 * dt;
      this.boss.flash = Math.max(0, this.boss.flash - dt);
      this._syncParryInRange();

      // v1.5 0.5s HUD Devour Telegraph countdown
      if (this.boss.devourPending) {
        this.boss.devourTelegraphTimer = Math.max(0, this.boss.devourTelegraphTimer - dt);
        if (this.boss.devourTelegraphTimer <= 0) {
          this._completeBossPhase3Devour();
        }
      }

      const spdScale = phys.bulletSpeedScale;
      this.aiCounterCd = Math.max(0, this.aiCounterCd - dt);
      if (!this.boss.devourPending && this.aiWarnTimer > 0) {
        this.aiWarnTimer -= dt;
        if (this.bossParry.active) {
          this.bossParry.timer = Math.max(0, this.aiWarnTimer);
        }
        if (this.aiWarnTimer <= 0) {
          this.bossParry.active = false;
          this.bossParry.pipsRemaining = 0;
    this.parryInRange = false;
          if (this.aiWarnType === "pull") {
            for (let k = 0; k < 10; k++) {
              const a = (k / 10) * Math.PI * 2;
              this._spawnBulletSafe(
                this.boss.x,
                this.boss.y,
                Math.cos(a) * 260 * spdScale,
                Math.sin(a) * 260 * spdScale,
                7,
                "#FF2A2A"
              );
            }
          } else {
            const base = Math.atan2(this.my - this.boss.y, this.mx - this.boss.x);
            for (let k = -3; k <= 3; k++) {
              const a = base + k * 0.22;
              this._spawnBulletSafe(
                this.boss.x,
                this.boss.y,
                Math.cos(a) * 290 * spdScale,
                Math.sin(a) * 290 * spdScale,
                6.5,
                "#FFD166"
              );
            }
          }
        }
      } else if (!this.boss.devourPending && this.aiCounterCd <= 0 && this.actTime > 6) {
        const leftBias = this.aiLeftTime / Math.max(1, this.actTime);
        const pick = this.aiLastType === "pull" ? "blast" : leftBias > 0.42 ? "pull" : "blast";
        this.aiLastType = pick;
        this.startBossParry(pick);
        this.aiCounterCd = 12;
        this.addFloat(
          this.boss.x,
          this.boss.y - 84,
          pick === "pull" ? "「只會拉著跑？換我拖你進深淵！」" : "「132 BPM，你永遠慢半拍！」",
          "#FF4D6D",
          14
        );
      }
    }

    if (this.state === "BOSS" && this.boss.phase === 3 && !this.boss.devourPending && this.uiShards.length > 0) {
      const shardPullRange = this.getShardPullRange();
      let aliveCount = 0;
      for (let i = 0, len = this.uiShards.length; i < len; i++) {
        if (this.state !== "BOSS" || !this.boss.active) break;
        const sh = this.uiShards[i];
        if (!sh || !sh.alive) continue;
        const dx = this.mx - sh.x;
        const dy = this.my - sh.y;
        const d = Math.hypot(dx, dy) + 1;
        if (this.tetherDown && d < shardPullRange) {
          const pull = 1650 * dt;
          sh.vx += (dx / d) * pull - (dy / d) * pull * 0.38;
          sh.vy += (dy / d) * pull + (dx / d) * pull * 0.38;
        }
        sh.vx *= damp;
        sh.vy *= damp;
        const s = Math.hypot(sh.vx, sh.vy);
        if (s > V_MAX) {
          sh.vx = (sh.vx / s) * V_MAX;
          sh.vy = (sh.vy / s) * V_MAX;
        }
        sh.x += sh.vx * dt;
        sh.y += sh.vy * dt;

        const maxShardX = Math.max(SHARD_MARGIN_X, W - SHARD_MARGIN_X);
        const maxShardY = Math.max(SHARD_TOP_SAFE_Y, H - SHARD_BOTTOM_SAFE_Y);
        if (sh.x < SHARD_MARGIN_X) {
          sh.x = SHARD_MARGIN_X;
          sh.vx = Math.abs(sh.vx) * bounce;
        } else if (sh.x > maxShardX) {
          sh.x = maxShardX;
          sh.vx = -Math.abs(sh.vx) * bounce;
        }
        if (sh.y < SHARD_TOP_SAFE_Y) {
          sh.y = SHARD_TOP_SAFE_Y;
          sh.vy = Math.abs(sh.vy) * bounce;
        } else if (sh.y > maxShardY) {
          sh.y = maxShardY;
          sh.vy = -Math.abs(sh.vy) * bounce;
        }

        if (s > SHARD_IMPACT_SPEED && Math.hypot(sh.x - this.boss.x, sh.y - this.boss.y) < SHARD_BOSS_HIT_R) {
          sh.alive = false;
          const winMult = this.hasRelic("devour_overdrive") ? 2.0 : this.hasRelic("window") ? 1.8 : 1.0;
          const dmg = 340 * winMult;
          this.hitstop = this.hasRelic("devour_overdrive") ? 0.095 : 0.065;
          this.shake = 16;
          this.chroma = 0.9;
          this.emit("sound", { name: "perfectBlast" });
          this.spawnEmbers(sh.x, sh.y, 32, "#FFE8A3", 380);
          this.addFloat(this.boss.x, this.boss.y - 42, `【${sh.counter}】 -${Math.round(dmg)}`, "#FFE8A3", 22);
          this.damageBoss(dmg);
          if (this.state !== "BOSS" || !this.boss.active) break;
          continue;
        }
        aliveCount++;
      }

      if (this.state === "BOSS" && this.boss.active && aliveCount === 0 && !this.boss.vulnerable) {
        this.boss.vulnerable = true;
        this.emit("banner", {
          tag: "護盾全破 · 2× 傷害",
          quote: "頭目核心暴露！趁現在全力爆破！",
        });
      }
    }

    const bTimeScale = phys.bulletTimeScale ?? 1.0;
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.x += b.vx * dt * bTimeScale;
      b.y += b.vy * dt * bTimeScale;
      if (b.x < -30 || b.x > W + 30 || b.y < -30 || b.y > H + 30) {
        this._swapRemove(this.bullets, i);
        continue;
      }
      if (Math.hypot(b.x - this.mx, b.y - this.my) < b.r + 6) {
        this._swapRemove(this.bullets, i);
        if (!(this.rules.onBulletHit && this.rules.onBulletHit(this, b))) {
          this.hurtPlayer("被彈幕擊中！");
        }
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.r += (r.maxR - r.r) * 14 * dt;
      r.life -= 3.2 * dt;
      if (r.life <= 0) this._swapRemove(this.rings, i);
    }

    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.y += f.vy * dt;
      f.life -= 1.05 * dt;
      if (f.life <= 0) this._swapRemove(this.floats, i);
    }

    for (let i = 0; i < MAX_EMBERS; i++) {
      if (this.elife[i] > 0) {
        this.elife[i] -= dt;
        this.ex[i] += this.evx[i] * dt;
        this.ey[i] += this.evy[i] * dt;
        this.evx[i] *= 0.94;
        this.evy[i] *= 0.94;
      }
    }
  }
}
