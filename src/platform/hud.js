/**
 * DOM HUD, Mode Selector, A/V Latency Calibration Panel, Relic Draft, and End Screen controller.
 */

import { listRuleModules } from "../core/rules/index.js";
import { getComfortScales, resolveComfortColor } from "./comfort.js";

export const PB_STORAGE_KEY = "dream_pb_v1";
export const CALIB_MIN_SAMPLES = 4;
export const CALIB_DEFAULT_HINT = "跟著 132 BPM 聲音點 4 下自動校準";
export const CALIB_MUTED_HINT = "🔇 目前為靜音狀態，請點擊下方按鈕開啟聲音再校準";

/**
 * Pure, zero-dependency calibration audio hint & inline unmute button state helper.
 * Resolves the modal deadlock where .calib-modal isolates .hud-top (inert=true) while muted.
 */
export function getCalibrationAudioHint(isMuted, defaultHint = CALIB_DEFAULT_HINT) {
  const muted = Boolean(isMuted);
  return {
    text: muted ? CALIB_MUTED_HINT : defaultHint,
    showUnmute: muted,
  };
}

export const HUD_STACK_GAP_PX = 8;
export const HUD_BOSS_TOP_FLOOR_PX = 64;
export const HUD_ORACLE_GAP_FLOOR_PX = 40;

/**
 * Pure, zero-dependency top-HUD stack offset calculator (SSOT for Boss HP bar & Oracle).
 * Guarantees zero overlap when .hud-top wraps on narrow phones or with multiple relics.
 */
export function computeTopStackOffsets(hudTopBottom, bossBarHeight = 0, safeTop = 0) {
  const safeFloor = Number.isFinite(Number(safeTop)) && Number(safeTop) > 0 ? Math.ceil(Number(safeTop)) : 0;
  const topBottom = Number.isFinite(Number(hudTopBottom)) && Number(hudTopBottom) > 0 ? Math.ceil(Number(hudTopBottom)) : 0;
  const barHeight = Number.isFinite(Number(bossBarHeight)) && Number(bossBarHeight) > 0 ? Math.ceil(Number(bossBarHeight)) : 0;
  const bossTop = Math.max(HUD_BOSS_TOP_FLOOR_PX + safeFloor, topBottom + HUD_STACK_GAP_PX);
  const oracleTop = bossTop + Math.max(HUD_ORACLE_GAP_FLOOR_PX, barHeight + HUD_STACK_GAP_PX);
  return { bossTop, oracleTop };
}

/**
 * Pure, zero-dependency Boss HP ratio calculator for compositor-only scaleX() bar updates.
 */
export function computeBossHpRatio(hp, maxHp) {
  const h = Number(hp);
  const m = Number(maxHp);
  if (!Number.isFinite(m) || m <= 0 || !Number.isFinite(h) || h <= 0) return 0;
  return Math.min(1, h / m);
}

/**
 * Outlier-resistant A/V latency estimator (pure, zero-dependency):
 * drops extreme accidental taps (|ms| > 180), uses median for <4 samples
 * and trimmed mean (dropping min & max) for >=4 samples.
 */
export function calcRobustOffsetMs(samples) {
  if (!Array.isArray(samples) || samples.length === 0) return 0;
  const valid = [];
  for (let i = 0; i < samples.length; i++) {
    const v = Number(samples[i]);
    if (Number.isFinite(v) && Math.abs(v) <= 180) valid.push(v);
  }
  const pool = valid.length > 0 ? valid : samples.filter((v) => Number.isFinite(Number(v))).map(Number);
  const n = pool.length;
  if (n === 0) return 0;
  pool.sort((a, b) => a - b);
  if (n < 4) {
    const mid = n >> 1;
    return Math.round(n & 1 ? pool[mid] : (pool[mid - 1] + pool[mid]) * 0.5);
  }
  let sum = 0;
  for (let i = 1; i < n - 1; i++) sum += pool[i];
  return Math.round(sum / (n - 2));
}

function getValidModeIds() {
  return new Set(listRuleModules().map((m) => m.id));
}

export function loadPersonalBests() {
  const clean = Object.create(null);
  const validIds = getValidModeIds();
  try {
    const raw = globalThis.localStorage?.getItem(PB_STORAGE_KEY);
    if (!raw) return clean;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return clean;
    for (const id of validIds) {
      if (!Object.prototype.hasOwnProperty.call(parsed, id)) continue;
      const val = Number(parsed[id]);
      if (Number.isFinite(val) && val > 0) {
        clean[id] = Math.floor(val);
      }
    }
  } catch {
    // Private browsing / corrupt JSON fallback
  }
  return clean;
}

export function recordPersonalBest(modeId, score) {
  const validIds = getValidModeIds();
  const safeScore = Number.isFinite(Number(score)) && Number(score) > 0 ? Math.floor(Number(score)) : 0;
  if (typeof modeId !== "string" || !validIds.has(modeId)) {
    return { best: safeScore, isNew: false };
  }
  const map = loadPersonalBests();
  const prev = map[modeId] || 0;
  const isNew = safeScore > prev;
  const best = isNew ? safeScore : prev;
  if (isNew) {
    map[modeId] = best;
    try {
      const out = {};
      for (const id of validIds) {
        if (map[id] > 0) out[id] = map[id];
      }
      globalThis.localStorage?.setItem(PB_STORAGE_KEY, JSON.stringify(out));
    } catch {
      // Ignore SecurityError / QuotaExceededError
    }
  }
  return { best, isNew };
}

export function formatModePbText(modeId, pbMap = loadPersonalBests()) {
  if (typeof modeId !== "string" || !pbMap || typeof pbMap !== "object") return "";
  const val = Number(pbMap[modeId]);
  if (!Number.isFinite(val) || val <= 0) return "";
  return `★ 最高紀錄：${Math.floor(val).toLocaleString("en-US")} 分`;
}

export function formatEndScreenGrowth({
  won,
  modeId,
  score = 0,
  best = 0,
  isNew = false,
  prevBest = 0,
  maxStreak = 0,
  rhythmRank = null,
  avgAbsMs = null,
  breaksLanded = 0,
} = {}) {
  const safeScore = Math.max(0, Math.floor(Number(score) || 0));
  const safePrev = Math.max(0, Math.floor(Number(prevBest) || 0));
  const safeBest = Math.max(safeScore, Math.floor(Number(best) || 0));
  const safeMaxStreak = Math.max(0, Math.floor(Number(maxStreak) || 0));

  let quote = won
    ? "節奏完全掌握在你手裡！"
    : "差一點就抓到節拍了，再試一次吧！";

  if (isNew && safePrev > 0 && safeScore > safePrev) {
    quote = `★ 突破個人紀錄！比上次多 +${(safeScore - safePrev).toLocaleString("en-US")} 分！`;
  } else if (isNew && safePrev === 0 && !won && safeScore > 0) {
    quote = "已寫下首筆個人紀錄，再挑戰更高分吧！";
  } else if (!isNew && safeBest > 0 && safeScore > 0) {
    const gap = safeBest - safeScore;
    if (gap > 0 && gap / safeBest <= 0.15) {
      quote = `只差 ${gap.toLocaleString("en-US")} 分就破紀錄，再挑戰一次！`;
    }
  }

  const parts = [];
  if (modeId === "rhythm" && rhythmRank) {
    const msStr = Number.isFinite(avgAbsMs) ? ` ±${Math.round(avgAbsMs)}ms` : "";
    parts.push(`[${rhythmRank}]${msStr}`);
  } else if (modeId === "hallucination" && Number(breaksLanded) > 0) {
    parts.push(`破防 ${Math.floor(breaksLanded)} 次`);
  }
  if (safeMaxStreak > 0) {
    parts.push(`最高連拍 ${safeMaxStreak}`);
  }

  return { quote, metricTag: parts.join(" · ") };
}

/**
 * Pure helper (v1.25): compute the next focusable element inside an open modal dialog
 * for Tab / Shift+Tab keyboard focus trapping (WCAG 2.1 dialog contract).
 */
export function getModalFocusTarget(focusables, activeElement, shiftKey = false) {
  if (!Array.isArray(focusables) || focusables.length === 0) return null;
  const idx = focusables.indexOf(activeElement);
  if (shiftKey) {
    return idx <= 0 ? focusables[focusables.length - 1] : focusables[idx - 1];
  }
  return idx === -1 || idx >= focusables.length - 1 ? focusables[0] : focusables[idx + 1];
}

/**
 * Pure helper (v1.43): returns true when a HUD button click came from a pointer
 * (mouse/touch/pen, detail > 0) so focus should be released back to the arena and never
 * hijack subsequent Spacebar Beat Blasts, while preserving keyboard/screen-reader focus (detail === 0).
 */
export function shouldReleaseHudButtonFocus(eventDetail) {
  const d = Number(eventDetail);
  return Number.isFinite(d) && d > 0;
}

/**
 * v1.50.0 Battle-Entry Focus Release SSOT.
 * Releases residual focus from hidden overlay/modal buttons (#startBtn, #playAgainBtn, .relic-card)
 * when transitioning into active gameplay so Space blasts are never silently swallowed by _isUiTarget().
 * Safe in headless/Node environments and zero-GC.
 */
export function releaseBattleEntryFocus(triggerEl = null, doc = globalThis.document) {
  let released = false;
  if (triggerEl && typeof triggerEl.blur === "function") {
    triggerEl.blur();
    released = true;
  }
  const active = doc?.activeElement;
  if (
    active &&
    active !== triggerEl &&
    active !== doc?.body &&
    typeof active.blur === "function"
  ) {
    active.blur();
    released = true;
  }
  return released;
}

export class HudController {
  constructor({
    initialModeId = "arcade",
    initialOffsetMs = 0,
    onSelectMode,
    onStart,
    onToggleMute,
    onChooseRelic,
    onSetAvOffset,
    onCalibrationToggle,
    onCalibrationTap,
    onTriggerTimeDebt,
    initialComfortMode = false,
    initialMuted = false,
    onTogglePause,
    onResume,
    onToggleComfort,
    onReturnToTitle,
  }) {
    this.selectedModeId = initialModeId;
    this.onSelectMode = onSelectMode;
    this.onStart = onStart;
    this.onToggleMute = onToggleMute;
    this.onChooseRelic = onChooseRelic;
    this.onSetAvOffset = onSetAvOffset;
    this.onCalibrationToggle = onCalibrationToggle;
    this.onCalibrationTap = onCalibrationTap;
    this.onTriggerTimeDebt = onTriggerTimeDebt;
    this.onTogglePause = onTogglePause;
    this.onResume = onResume;
    this.onToggleComfort = onToggleComfort;
    this.onReturnToTitle = onReturnToTitle;
    this.comfortMode = Boolean(initialComfortMode);
    this.isMuted = Boolean(initialMuted);

    this.el = {
      gameCanvas: document.getElementById("game"),
      heartsWrap: document.getElementById("heartsWrap"),
      scoreVal: document.getElementById("scoreVal"),
      multVal: document.getElementById("multVal"),
      hudRelics: document.getElementById("hudRelics"),
      bossBarWrap: document.getElementById("bossBarWrap"),
      bossName: document.getElementById("bossName"),
      bossHpText: document.getElementById("bossHpText"),
      bossTrack: document.getElementById("bossTrack"),
      bossFill: document.getElementById("bossFill"),
      hudBottom: document.getElementById("hudBottom"),
      stageLabel: document.getElementById("stageLabel"),
      streakLabel: document.getElementById("streakLabel"),
      titleOverlay: document.getElementById("titleOverlay"),
      modePills: document.getElementById("modePills"),
      modeDesc: document.getElementById("modeDesc"),
      modePb: document.getElementById("modePb"),
      actBanner: document.getElementById("actBanner"),
      bannerTag: document.getElementById("bannerTag"),
      bannerQuote: document.getElementById("bannerQuote"),
      relicModal: document.getElementById("relicModal"),
      relicKicker: document.getElementById("relicKicker"),
      relicTitle: document.getElementById("relicTitle"),
      relicGrid: document.getElementById("relicGrid"),
      endModal: document.getElementById("endModal"),
      endCard: document.getElementById("endCard"),
      endTitle: document.getElementById("endTitle"),
      endQuote: document.getElementById("endQuote"),
      stScore: document.getElementById("stScore"),
      stPerf: document.getElementById("stPerf"),
      stTime: document.getElementById("stTime"),
      endSeed: document.getElementById("endSeed"),
      hudTop: document.querySelector(".hud-top"),
      muteBtn: document.getElementById("muteBtn"),
      debtBtn: document.getElementById("debtBtn"),
      pauseBtn: document.getElementById("pauseBtn"),
      pauseModal: document.getElementById("pauseModal"),
      titleComfortBtn: document.getElementById("titleComfortBtn"),
      pauseComfortBtn: document.getElementById("pauseComfortBtn"),
      calibBtn: document.getElementById("calibBtn"),
      calibModal: document.getElementById("calibModal"),
      calibSlider: document.getElementById("calibSlider"),
      calibValue: document.getElementById("calibValue"),
      calibPulse: document.getElementById("calibPulse"),
      calibTapStatus: document.getElementById("calibTapStatus"),
      calibUnmuteBtn: document.getElementById("calibUnmuteBtn"),
      creditsBox: document.getElementById("creditsBox"),
      hallucinationOracle: document.getElementById("hallucinationOracle"),
      fakePopupLayer: document.getElementById("fakePopupLayer"),
    };

    this._bannerTimer = null;
    this._shatterTimer = null;
    this._lastScore = -1;
    this._lastMult = "";
    this._lastSummary = "";
    this._calibSamples = [];
    this._focusStack = [];
    this._lastBossTop = -1;
    this._lastOracleTop = -1;
    this._lastHp = -1;
    this._lastMaxHp = -1;
    this._lastRelicKey = null;
    this._lastBossActive = false;
    this._lastBossPhase = -1;
    this._lastBossLoop = -1;
    this._lastBossHp = -1;
    this._lastBossMaxHp = -1;
    this._stackDirty = true;
    this.isCalibrating = false;
    this._calibOpenedOverPause = false;

    this._renderModePills();
    this._syncModePb(this.selectedModeId);
    this._bindButtons();
    this._bindFocusTrap();
    this.updateOffsetDisplay(initialOffsetMs);
    this.setComfortMode(this.comfortMode);
    this._syncMuteButton(initialMuted);
    this.syncTopStackOffsets();
    if (typeof window !== "undefined" && window.addEventListener) {
      window.addEventListener("resize", () => this.syncTopStackOffsets(), { passive: true });
    }
  }

  syncTopStackOffsets() {
    if (typeof document === "undefined" || !document.documentElement?.style) return;
    const topRect = this.el.hudTop?.getBoundingClientRect?.();
    if (!topRect || !Number.isFinite(topRect.bottom) || topRect.bottom <= 0) return;
    const bossRect = this.el.bossBarWrap?.getBoundingClientRect?.();
    const bossHeight = bossRect && Number.isFinite(bossRect.height) ? bossRect.height : 0;
    const { bossTop, oracleTop } = computeTopStackOffsets(topRect.bottom, bossHeight, 0);
    if (bossTop !== this._lastBossTop) {
      this._lastBossTop = bossTop;
      document.documentElement.style.setProperty("--boss-bar-top", `${bossTop}px`);
    }
    if (oracleTop !== this._lastOracleTop) {
      this._lastOracleTop = oracleTop;
      document.documentElement.style.setProperty("--oracle-top", `${oracleTop}px`);
    }
  }

  _syncCalibrationAudioUi() {
    const hint = getCalibrationAudioHint(this.isMuted);
    if (this.el.calibUnmuteBtn) {
      this.el.calibUnmuteBtn.hidden = !hint.showUnmute;
    }
    if (this.isCalibrating && this.el.calibTapStatus) {
      this.el.calibTapStatus.textContent = hint.text;
    }
  }

  _syncMuteButton(muted) {
    this.isMuted = Boolean(muted);
    if (this.el.muteBtn) {
      this.el.muteBtn.textContent = this.isMuted ? "🔇 靜音" : "🔊 132 BPM";
      this.el.muteBtn.setAttribute("aria-pressed", String(this.isMuted));
    }
    this._syncCalibrationAudioUi();
  }

  _renderModePills() {
    if (!this.el.modePills) return;
    const modes = listRuleModules();
    this.el.modePills.innerHTML = "";
    modes.forEach((m) => {
      const btn = document.createElement("button");
      btn.type = "button";
      const isActive = m.id === this.selectedModeId;
      btn.className = "mode-pill" + (isActive ? " active" : "");
      btn.dataset.mode = m.id;
      btn.setAttribute("aria-pressed", String(isActive));
      btn.textContent = m.name;
      btn.addEventListener("click", () => {
        this.selectedModeId = m.id;
        this._syncModePills(m);
        this.onSelectMode?.(m.id);
      });
      this.el.modePills.appendChild(btn);
      if (m.id === this.selectedModeId && this.el.modeDesc) {
        this.el.modeDesc.textContent = m.subtitle;
      }
    });
  }

  _syncModePills(mode) {
    this.el.modePills.querySelectorAll(".mode-pill").forEach((el) => {
      const isActive = el.dataset.mode === mode.id;
      el.classList.toggle("active", isActive);
      el.setAttribute("aria-pressed", String(isActive));
    });
    if (this.el.modeDesc) {
      this.el.modeDesc.textContent = mode.subtitle;
    }
    this._syncModePb(mode.id);
  }

  _syncModePb(modeId = this.selectedModeId) {
    if (!this.el.modePb) return;
    const text = formatModePbText(modeId);
    this.el.modePb.textContent = text;
    this.el.modePb.hidden = !text;
  }

  _bindButtons() {
    document.getElementById("startBtn").addEventListener("click", (e) => {
      releaseBattleEntryFocus(e?.currentTarget);
      this.onStart(this.selectedModeId);
    });
    document.getElementById("playAgainBtn").addEventListener("click", (e) => {
      releaseBattleEntryFocus(e?.currentTarget);
      this.onStart(this.selectedModeId);
    });
    document.getElementById("pauseRestartBtn")?.addEventListener("click", (e) => {
      if (shouldReleaseHudButtonFocus(e?.detail)) {
        this._focusStack.length = 0;
        e.currentTarget?.blur?.();
      }
      this.setPauseOpen(false);
      this.onStart(this.selectedModeId);
    });
    this.el.pauseBtn?.addEventListener("click", (e) => {
      if (shouldReleaseHudButtonFocus(e?.detail)) e.currentTarget?.blur?.();
      this.onTogglePause?.();
    });
    document.getElementById("pauseResumeBtn")?.addEventListener("click", (e) => {
      if (shouldReleaseHudButtonFocus(e?.detail)) {
        this._focusStack.length = 0;
        e.currentTarget?.blur?.();
      }
      this.onResume?.();
    });
    document.getElementById("pauseTitleBtn")?.addEventListener("click", () => this.onReturnToTitle?.());
    document.getElementById("endTitleBtn")?.addEventListener("click", () => this.onReturnToTitle?.());

    this.el.muteBtn.addEventListener("click", (e) => {
      if (shouldReleaseHudButtonFocus(e?.detail)) e.currentTarget?.blur?.();
      const muted = this.onToggleMute();
      this._syncMuteButton(muted);
    });

    const toggleComfort = () => {
      const next = this.onToggleComfort?.();
      if (typeof next === "boolean") this.setComfortMode(next);
    };
    this.el.titleComfortBtn?.addEventListener("click", toggleComfort);
    this.el.pauseComfortBtn?.addEventListener("click", toggleComfort);

    this.el.debtBtn?.addEventListener("click", (e) => {
      if (shouldReleaseHudButtonFocus(e?.detail)) e.currentTarget?.blur?.();
      this.onTriggerTimeDebt?.();
    });

    const creditsBtn = document.getElementById("creditsBtn");
    creditsBtn?.addEventListener("click", () => {
      const open = this.el.creditsBox.classList.toggle("open");
      creditsBtn.setAttribute("aria-expanded", String(open));
    });

    // A/V Latency Calibration Modal controls
    const openCalib = (e) => {
      if (shouldReleaseHudButtonFocus(e?.detail)) e.currentTarget?.blur?.();
      this.setCalibrationOpen(true);
    };
    const closeCalib = (e) => {
      if (shouldReleaseHudButtonFocus(e?.detail) && !this._calibOpenedOverPause) {
        this._focusStack.length = 0;
        e.currentTarget?.blur?.();
      }
      this.setCalibrationOpen(false);
    };
    this.el.calibBtn?.addEventListener("click", openCalib);
    document.getElementById("titleCalibBtn")?.addEventListener("click", openCalib);
    document.getElementById("calibCloseBtn")?.addEventListener("click", closeCalib);
    this.el.calibUnmuteBtn?.addEventListener("click", () => {
      if (this.isMuted) {
        const muted = this.onToggleMute?.();
        this._syncMuteButton(typeof muted === "boolean" ? muted : false);
      }
      this.el.calibPulse?.focus?.();
    });

    this.el.calibSlider?.addEventListener("input", (e) => {
      const val = this.onSetAvOffset(Number(e.target.value));
      this.updateOffsetDisplay(val);
    });
    document.getElementById("calibMinusBtn")?.addEventListener("click", () => {
      const val = this.onSetAvOffset(Number(this.el.calibSlider.value) - 10);
      this.updateOffsetDisplay(val);
    });
    document.getElementById("calibPlusBtn")?.addEventListener("click", () => {
      const val = this.onSetAvOffset(Number(this.el.calibSlider.value) + 10);
      this.updateOffsetDisplay(val);
    });
    document.getElementById("calibResetBtn")?.addEventListener("click", () => {
      this._calibSamples = [];
      const val = this.onSetAvOffset(0);
      this.updateOffsetDisplay(val);
      if (this.el.calibTapStatus) this.el.calibTapStatus.textContent = getCalibrationAudioHint(this.isMuted, "已歸零（0 ms），跟著 132 BPM 聲音點 4 下自動校準").text;
    });
    const handleCalibTap = () => {
      const rawMs = this.onCalibrationTap?.();
      if (typeof rawMs !== "number" || !Number.isFinite(rawMs)) return;
      if (Math.abs(rawMs) > 180) {
        if (this.el.calibTapStatus) {
          this.el.calibTapStatus.textContent = `這下偏差太大（${rawMs > 0 ? "+" : ""}${rawMs}ms），已忽略 · 目前 ${this._calibSamples.length} 次`;
        }
        return;
      }
      this._calibSamples.push(rawMs);
      if (this._calibSamples.length > 8) this._calibSamples.shift();
      const est = calcRobustOffsetMs(this._calibSamples);
      const feel = Math.abs(rawMs) <= 20 ? "剛剛好！" : rawMs < 0 ? "偏早" : "偏晚";
      if (this._calibSamples.length >= CALIB_MIN_SAMPLES) {
        const saved = this.onSetAvOffset(est);
        this.updateOffsetDisplay(saved);
        if (this.el.calibTapStatus) {
          this.el.calibTapStatus.textContent = `已校準（${this._calibSamples.length} 次）· 本次 ${feel}（${rawMs > 0 ? "+" : ""}${rawMs}ms）→ 已套用 ${saved > 0 ? "+" : ""}${saved}ms`;
        }
      } else if (this.el.calibTapStatus) {
        this.el.calibTapStatus.textContent = `取樣中 ${this._calibSamples.length}/${CALIB_MIN_SAMPLES} · 本次 ${feel}（${rawMs > 0 ? "+" : ""}${rawMs}ms）`;
      }
    };
    this.el.calibPulse?.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (e.pointerType === "touch") e.preventDefault();
      handleCalibTap();
    });
    this.el.calibPulse?.addEventListener("keydown", (e) => {
      if ((e.code === "Space" || e.code === "Enter") && !e.repeat) {
        e.preventDefault();
        handleCalibTap();
      }
    });
    this.el.calibPulse?.addEventListener("click", (e) => {
      // Assistive tech (VoiceOver / TalkBack / Switch Control) dispatches synthetic click (detail === 0)
      if (e.detail === 0) handleCalibTap();
    });
  }

  _getActiveDialog() {
    if (this.isCalibrating && this.el.calibModal) return this.el.calibModal;
    if (this.el.pauseModal?.classList.contains("open")) return this.el.pauseModal;
    if (this.el.relicModal?.classList.contains("open")) return this.el.relicModal;
    if (this.el.endModal?.classList.contains("open")) return this.el.endModal;
    return null;
  }

  _syncModalIsolation() {
    const activeDialog = this._getActiveDialog();
    const isolateBg = Boolean(activeDialog);
    const bgTargets = [
      this.el.gameCanvas,
      this.el.hudTop,
      this.el.bossBarWrap,
      this.el.hudBottom,
      this.el.titleOverlay,
      this.el.hallucinationOracle,
      this.el.actBanner,
    ];
    for (let i = 0; i < bgTargets.length; i++) {
      const target = bgTargets[i];
      if (!target) continue;
      if (isolateBg) {
        target.setAttribute?.("aria-hidden", "true");
        target.inert = true;
      } else {
        target.removeAttribute?.("aria-hidden");
        target.inert = false;
      }
    }
    if (this.el.fakePopupLayer) {
      this.el.fakePopupLayer.setAttribute?.("aria-hidden", "true");
      this.el.fakePopupLayer.inert = true;
    }
    if (this.el.pauseModal) {
      const hidePauseBehindCalib = activeDialog === this.el.calibModal && this.el.pauseModal.classList.contains("open");
      if (hidePauseBehindCalib) {
        this.el.pauseModal.setAttribute?.("aria-hidden", "true");
        this.el.pauseModal.inert = true;
      } else {
        this.el.pauseModal.removeAttribute?.("aria-hidden");
        this.el.pauseModal.inert = false;
      }
    }
  }

  _bindFocusTrap() {
    if (typeof document === "undefined" || !document.addEventListener) return;
    this._onDialogKeydown = (e) => {
      if (e.key !== "Tab" && e.code !== "Tab") return;
      const dialog = this._getActiveDialog();
      if (!dialog || !dialog.querySelectorAll) return;
      const raw = dialog.querySelectorAll('button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])');
      const focusables = [];
      for (let i = 0; i < raw.length; i++) {
        if (!raw[i].hidden) focusables.push(raw[i]);
      }
      const next = getModalFocusTarget(focusables, document.activeElement, Boolean(e.shiftKey));
      if (!next) return;
      e.preventDefault();
      next.focus?.();
    };
    document.addEventListener("keydown", this._onDialogKeydown);
  }

  setCalibrationOpen(open) {
    const wasOpen = this.isCalibrating;
    const next = Boolean(open);
    if (wasOpen === next) return;
    this.isCalibrating = next;
    this._calibSamples = [];
    this.el.calibModal?.classList.toggle("open", this.isCalibrating);
    if (this.isCalibrating) {
      if (!wasOpen) {
        this._calibOpenedOverPause = Boolean(this.el.pauseModal?.classList.contains("open"));
        if (document.activeElement && document.activeElement !== document.body) {
          this._focusStack.push(document.activeElement);
        }
      }
      this._syncCalibrationAudioUi();
      document.body.classList.add("show-cursor");
      this._syncModalIsolation();
      if (this.isMuted && this.el.calibUnmuteBtn && !this.el.calibUnmuteBtn.hidden) {
        this.el.calibUnmuteBtn.focus?.();
      } else {
        this.el.calibPulse?.focus?.();
      }
    } else {
      if (this.el.calibPulse) {
        this.el.calibPulse.style.transform = "scale(1)";
        this.el.calibPulse.style.borderColor = "";
      }
      if (!this.hasOpenModal()) document.body.classList.remove("show-cursor");
      this._syncModalIsolation();
      if (wasOpen) {
        if (this.el.pauseModal?.classList.contains("open")) {
          if (this._calibOpenedOverPause) {
            this._focusStack.pop()?.focus?.();
          } else {
            document.getElementById("pauseResumeBtn")?.focus?.();
          }
        } else {
          this._focusStack.pop()?.focus?.();
        }
      }
      this._calibOpenedOverPause = false;
    }
    this.onCalibrationToggle?.(this.isCalibrating);
  }

  setComfortMode(enabled) {
    this.comfortMode = Boolean(enabled);
    document.body.classList.toggle("comfort-mode", this.comfortMode);
    const label = this.comfortMode ? "👁 護眼減動：開" : "👁 護眼減動：關";
    [this.el.titleComfortBtn, this.el.pauseComfortBtn].forEach((btn) => {
      if (!btn) return;
      btn.textContent = label;
      btn.setAttribute("aria-pressed", String(this.comfortMode));
      btn.classList.toggle("comfort-active", this.comfortMode);
    });
  }

  hasOpenModal() {
    return Boolean(
      this.isCalibrating ||
      this.el.pauseModal?.classList.contains("open") ||
      this.el.relicModal?.classList.contains("open") ||
      this.el.endModal?.classList.contains("open") ||
      Boolean(this.el.titleOverlay && !this.el.titleOverlay.classList.contains("hidden"))
    );
  }

  updateCalibrationPulse(beatFrac, isDownbeat = false) {
    if (!this.isCalibrating || !this.el.calibPulse) return;
    const pal = getComfortScales(this.comfortMode).palette;
    this.el.calibPulse.style.borderColor = isDownbeat ? resolveComfortColor("#FFD166", this.comfortMode) : pal.cyan;
    if (this.comfortMode) {
      this.el.calibPulse.style.transform = "scale(1)";
      return;
    }
    const scale = 1 + Math.pow(1 - beatFrac, 3) * (isDownbeat ? 0.38 : 0.28);
    this.el.calibPulse.style.transform = `scale(${scale.toFixed(3)})`;
  }

  updateOffsetDisplay(ms) {
    if (this.el.calibSlider) this.el.calibSlider.value = String(ms);
    if (this.el.calibValue) {
      this.el.calibValue.textContent = `${ms > 0 ? "+" : ""}${ms} ms`;
    }
  }

  setPauseOpen(paused) {
    const wasOpen = this.el.pauseModal?.classList.contains("open");
    const isPaused = Boolean(paused);
    this.el.pauseModal?.classList.toggle("open", isPaused);
    if (this.el.pauseBtn) {
      this.el.pauseBtn.textContent = isPaused ? "▶ 繼續" : "⏸ 暫停";
      this.el.pauseBtn.setAttribute("aria-pressed", String(isPaused));
    }
    if (isPaused) {
      if (!this.isCalibrating && !wasOpen && document.activeElement && document.activeElement !== document.body) {
        this._focusStack.push(document.activeElement);
      }
      document.body.classList.add("show-cursor");
      this._syncModalIsolation();
      if (!this.isCalibrating) {
        document.getElementById("pauseResumeBtn")?.focus?.();
      }
    } else {
      if (!this.hasOpenModal()) document.body.classList.remove("show-cursor");
      this._syncModalIsolation();
      if (wasOpen && !this.isCalibrating) this._focusStack.pop()?.focus?.();
    }
  }

  onRunStarted(modeId) {
    clearTimeout(this._bannerTimer);
    clearTimeout(this._shatterTimer);
    this.el.actBanner?.classList.remove("show");
    document.body.classList.remove("show-cursor");
    this._focusStack.length = 0;
    this._calibOpenedOverPause = false;
    this.el.creditsBox?.classList.remove("open");
    document.getElementById("creditsBtn")?.setAttribute("aria-expanded", "false");
    this.el.titleOverlay.classList.add("hidden");
    this.el.endModal.classList.remove("open");
    this.el.relicModal.classList.remove("open");
    this.setPauseOpen(false);
    this.setCalibrationOpen(false);
    releaseBattleEntryFocus(null);
    this.el.hudBottom.classList.remove("hidden");
    if (this.el.pauseBtn) {
      this.el.pauseBtn.style.display = "inline-flex";
    }
    if (this.el.debtBtn) {
      this.el.debtBtn.style.display = modeId === "hallucination" ? "inline-flex" : "none";
    }
    this.clearHallucinationUI();
    this._stackDirty = true;
    this.syncTopStackOffsets();
    this._stackDirty = false;
  }

  showTitleOverlay() {
    clearTimeout(this._bannerTimer);
    clearTimeout(this._shatterTimer);
    this.el.actBanner?.classList.remove("show");
    this.el.titleOverlay?.classList.remove("hidden");
    this._syncModePb(this.selectedModeId);
    this._focusStack.length = 0;
    this.el.creditsBox?.classList.remove("open");
    document.getElementById("creditsBtn")?.setAttribute("aria-expanded", "false");
    this.el.endModal?.classList.remove("open");
    this.el.relicModal?.classList.remove("open");
    this.el.hudBottom?.classList.add("hidden");
    this.el.bossBarWrap?.classList.remove("show");
    if (this.el.pauseBtn) this.el.pauseBtn.style.display = "none";
    if (this.el.debtBtn) this.el.debtBtn.style.display = "none";
    this.setPauseOpen(false);
    this.setCalibrationOpen(false);
    document.body.classList.add("show-cursor");
    this.clearHallucinationUI();
    this._stackDirty = true;
    this.syncTopStackOffsets();
    this._stackDirty = false;
  }

  clearHallucinationUI() {
    document.title = "Dream // HERESY-132";
    if (this.el.hallucinationOracle) {
      this.el.hallucinationOracle.className = "hallucination-oracle";
      this.el.hallucinationOracle.textContent = "";
    }
    if (this.el.fakePopupLayer) {
      this.el.fakePopupLayer.innerHTML = "";
    }
  }

  showHallucinationOracle({ text, mode, title }) {
    if (title && !this.comfortMode) document.title = title;
    if (!this.el.hallucinationOracle) return;
    this.el.hallucinationOracle.textContent = text || "";
    this.el.hallucinationOracle.className = `hallucination-oracle show mode-${mode || "idle"}`;
  }

  handleHallucinationPopup({ action, jitterPx, count }) {
    if (!this.el.fakePopupLayer) return;
    if (action === "shatter") {
      this.el.fakePopupLayer.querySelectorAll(".fake-tremor-pill").forEach((el) => {
        el.style.left = "50%";
        el.style.top = "50%";
        el.classList.add("shatter");
      });
      clearTimeout(this._shatterTimer);
      this._shatterTimer = setTimeout(() => {
        if (this.el.fakePopupLayer) this.el.fakePopupLayer.innerHTML = "";
      }, 300);
      return;
    }
    if (action === "spawn") {
      const pill = document.createElement("div");
      pill.className = "fake-tremor-pill";
      pill.textContent = `⚠ SYS.TREMOR // 抖了 ${jitterPx}px`;
      const lx = 12 + ((count * 23) % 68);
      const ty = 18 + ((count * 19) % 58);
      pill.style.left = `${lx}vw`;
      pill.style.top = `${ty}vh`;
      this.el.fakePopupLayer.appendChild(pill);
      if (this.el.fakePopupLayer.children.length > 5) {
        this.el.fakePopupLayer.firstElementChild?.remove();
      }
    }
  }

  setStageLabel(html) {
    this.el.stageLabel.innerHTML = html;
  }

  setDevourTelegraph(active) {
    ["hudHearts", "hudScore", "hudRelics", "bossBarWrap"].forEach((id) => {
      document.getElementById(id)?.classList.toggle("devour-telegraph", Boolean(active));
    });
  }

  setDevouredUI(devoured) {
    ["hudHearts", "hudScore", "hudRelics", "bossBarWrap"].forEach((id) => {
      document.getElementById(id)?.classList.toggle("devoured", devoured);
    });
  }

  showBanner(tag, quote) {
    this.el.bannerTag.textContent = tag;
    this.el.bannerQuote.textContent = quote;
    this.el.actBanner.classList.add("show");
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => {
      this.el.actBanner.classList.remove("show");
    }, 2600);
  }

  openRelicDraft(options, modeId, synergyPreviews = null) {
    document.body.classList.add("show-cursor");
    if (this.el.relicKicker) {
      this.el.relicKicker.textContent =
        modeId === "roguelite"
          ? "肉鴿強化 · 高風險高回報"
          : "能力強化 · 3 選 1";
    }
    if (this.el.relicTitle) {
      this.el.relicTitle.textContent =
        modeId === "roguelite"
          ? "選一個強化能力（附帶代價）"
          : "選一個能力強化";
    }
    this.el.relicGrid.innerHTML = "";
    options.forEach((rel) => {
      const card = document.createElement("button");
      card.type = "button";
      const readySyns =
        modeId === "roguelite" && synergyPreviews && Array.isArray(synergyPreviews[rel.id])
          ? synergyPreviews[rel.id]
          : null;
      const hasSynergy = Boolean(readySyns && readySyns.length > 0);
      card.className = hasSynergy ? "relic-card has-synergy" : "relic-card";

      const badge = document.createElement("div");
      badge.className = "relic-badge";
      badge.textContent = rel.tag;
      card.appendChild(badge);

      if (hasSynergy) {
        const synNames = readySyns.map((syn) => syn.name);
        const synTag = document.createElement("div");
        synTag.className = "relic-synergy-tag";
        synTag.textContent = `★ 聯動：${synNames.join(" · ")}`;
        card.appendChild(synTag);
        card.setAttribute("aria-label", `${rel.tag}，立即觸發聯動：${synNames.join("、")}。${rel.desc}`);
      } else {
        card.setAttribute("aria-label", `${rel.tag}。${rel.desc}`);
      }

      const desc = document.createElement("div");
      desc.className = "relic-desc";
      desc.textContent = rel.desc;
      card.appendChild(desc);

      card.addEventListener("click", (e) => {
        this.el.relicModal.classList.remove("open");
        document.body.classList.remove("show-cursor");
        this._syncModalIsolation();
        releaseBattleEntryFocus(e?.currentTarget || card);
        this.onChooseRelic(rel.id);
      });
      this.el.relicGrid.appendChild(card);
    });
    this._focusStack.length = 0;
    this.el.relicModal.classList.add("open");
    this._syncModalIsolation();
    this.el.relicGrid.querySelector(".relic-card")?.focus?.();
  }

  showEndScreen({
    won,
    modeId,
    modeName,
    loopCount,
    accuracyPct,
    score,
    perfects,
    runTime,
    seed,
    maxStreak = 0,
    rhythmRank = null,
    avgAbsMs = null,
    breaksLanded = 0,
    prevBest = 0,
  }) {
    document.body.classList.add("show-cursor");
    this.el.hudBottom.classList.add("hidden");
    this.el.endCard.classList.toggle("defeat", !won);
    this.el.endTitle.textContent = won ? "通關成功" : modeId === "roguelite" ? `輪迴結束 · 第 ${loopCount} 輪` : "挑戰失敗";
    const pal = getComfortScales(this.comfortMode).palette;
    this.el.endTitle.style.color = won ? resolveComfortColor("#FFD166", this.comfortMode) : pal.dangerWarn;
    const { best, isNew } = recordPersonalBest(modeId, score);
    const { quote, metricTag } = formatEndScreenGrowth({
      won,
      modeId,
      score,
      best,
      isNew,
      prevBest,
      maxStreak,
      rhythmRank,
      avgAbsMs,
      breaksLanded,
    });
    this.el.endQuote.textContent = quote;
    this.el.stScore.textContent = score;
    this.el.stPerf.textContent = accuracyPct !== null ? `${accuracyPct.toFixed(1)}%` : perfects;
    const mins = Math.floor(runTime / 60);
    const secs = Math.floor(runTime % 60).toString().padStart(2, "0");
    this.el.stTime.textContent = `${mins}:${secs}`;
    const pbTag = isNew ? `NEW PB ${best}` : `PB ${best}`;
    this.el.endSeed.textContent = metricTag
      ? `${modeName} // ${metricTag} // ${pbTag} // SEED #${seed}`
      : `${modeName} // ${pbTag} // SEED #${seed}`;
    if (this.el.debtBtn) this.el.debtBtn.style.display = "none";
    if (this.el.pauseBtn) this.el.pauseBtn.style.display = "none";
    this._focusStack.length = 0;
    this.setPauseOpen(false);
    this.clearHallucinationUI();
    this.el.endModal.classList.add("open");
    this._syncModalIsolation();
    document.getElementById("playAgainBtn")?.focus?.();
  }

  updateLiveScore(sim) {
    const scoreInt = Math.floor(sim.score);
    if (scoreInt !== this._lastScore) {
      this._lastScore = scoreInt;
      this.el.scoreVal.textContent = scoreInt;
    }
    const multStr = `×${sim.getMultiplier().toFixed(1)}`;
    if (multStr !== this._lastMult) {
      this._lastMult = multStr;
      this.el.multVal.textContent = multStr;
    }
    const summaryStr = sim.getHudSummary();
    if (summaryStr !== this._lastSummary) {
      this._lastSummary = summaryStr;
      this.el.streakLabel.textContent = summaryStr;
    }
  }

  renderFull(sim) {
    if (this.el.heartsWrap && (sim.hp !== this._lastHp || sim.maxHp !== this._lastMaxHp)) {
      const needRebuild = sim.maxHp !== this._lastMaxHp || !this.el.heartsWrap.children || this.el.heartsWrap.children.length !== sim.maxHp;
      this._lastHp = sim.hp;
      this._lastMaxHp = sim.maxHp;
      this.el.heartsWrap.setAttribute("aria-label", `剩餘生命 ${sim.hp} / ${sim.maxHp}`);
      if (needRebuild) {
        this.el.heartsWrap.innerHTML = "";
        for (let i = 0; i < sim.maxHp; i++) {
          const sp = document.createElement("span");
          sp.className = "heart" + (i >= sim.hp ? " empty" : "");
          sp.setAttribute("aria-hidden", "true");
          sp.textContent = i >= sim.hp ? "♡" : "♥";
          this.el.heartsWrap.appendChild(sp);
        }
        this._stackDirty = true;
      } else {
        for (let i = 0; i < sim.maxHp; i++) {
          const sp = this.el.heartsWrap.children[i];
          const empty = i >= sim.hp;
          sp.className = empty ? "heart empty" : "heart";
          sp.textContent = empty ? "♡" : "♥";
        }
      }
    }

    this.updateLiveScore(sim);

    if (this.el.hudRelics) {
      const synergies = sim.getActiveSynergies();
      let relicKey = "";
      for (let i = 0; i < sim.relics.length; i++) {
        relicKey += (i > 0 ? "|" : "") + sim.relics[i].tag;
      }
      if (synergies.length > 0) {
        relicKey += "#";
        for (let i = 0; i < synergies.length; i++) {
          relicKey += (i > 0 ? "|" : "") + synergies[i].name;
        }
      }
      if (relicKey !== this._lastRelicKey) {
        this._lastRelicKey = relicKey;
        if (sim.relics.length > 0 || synergies.length > 0) {
          this.el.hudRelics.style.display = "flex";
          let html = "";
          for (let i = 0; i < sim.relics.length; i++) {
            html += `<span class="relic-slot">${sim.relics[i].tag}</span>`;
          }
          for (let i = 0; i < synergies.length; i++) {
            html += `<span class="relic-slot synergy-slot">★${synergies[i].name}</span>`;
          }
          this.el.hudRelics.innerHTML = html;
        } else {
          this.el.hudRelics.style.display = "none";
          this.el.hudRelics.innerHTML = "";
        }
        this._stackDirty = true;
      }
    }

    const bossActive = Boolean(sim.boss.active);
    if (bossActive !== this._lastBossActive) {
      this._lastBossActive = bossActive;
      this.el.bossBarWrap?.classList.toggle("show", bossActive);
      this._stackDirty = true;
    }

    if (bossActive) {
      if (sim.boss.phase !== this._lastBossPhase || sim.loopCount !== this._lastBossLoop) {
        this._lastBossPhase = sim.boss.phase;
        this._lastBossLoop = sim.loopCount;
        const pLabel =
          sim.boss.phase === 1
            ? "第一階段"
            : sim.boss.phase === 2
            ? "第二階段"
            : "最終階段";
        const loopSuffix = sim.loopCount > 1 ? ` · 第 ${sim.loopCount} 輪` : "";
        if (this.el.bossName) {
          this.el.bossName.textContent = `頭目戰 · ${pLabel}${loopSuffix}`;
        }
      }
      const curHp = Math.max(0, Math.ceil(sim.boss.hp));
      if (curHp !== this._lastBossHp || sim.boss.maxHp !== this._lastBossMaxHp) {
        this._lastBossHp = curHp;
        this._lastBossMaxHp = sim.boss.maxHp;
        if (this.el.bossHpText) {
          this.el.bossHpText.textContent = `${curHp} / ${sim.boss.maxHp}`;
        }
        if (this.el.bossFill) {
          const ratio = computeBossHpRatio(sim.boss.hp, sim.boss.maxHp);
          this.el.bossFill.style.transform = `scaleX(${ratio.toFixed(4)})`;
        }
        if (this.el.bossTrack) {
          this.el.bossTrack.setAttribute("aria-valuemax", String(sim.boss.maxHp));
          this.el.bossTrack.setAttribute("aria-valuenow", String(curHp));
        }
      }
    }

    if (this._stackDirty) {
      this._stackDirty = false;
      this.syncTopStackOffsets();
    }
  }
}
