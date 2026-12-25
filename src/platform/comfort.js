/**
 * All-Ages Eye-Safe & Reduced-Motion Comfort Preference Controller (v1.7.0).
 * Pure zero-dependency ESM — safe in Browser, Private/Incognito Mode, Tauri v2, and Node.js.
 */

export const COMFORT_STORAGE_KEY = "dream_comfort_mode";

export const COMFORT_SCALES = Object.freeze({
  normal: Object.freeze({
    shake: 1.0,
    flash: 1.0,
    distort: 1.0,
    softBossFlash: false,
  }),
  comfort: Object.freeze({
    shake: 0.15,
    flash: 0.25,
    distort: 0.0,
    softBossFlash: true,
  }),
});

/**
 * Returns frozen zero-GC rendering scale factors for CanvasRenderer.
 * @param {boolean} enabled
 */
export function getComfortScales(enabled) {
  return enabled ? COMFORT_SCALES.comfort : COMFORT_SCALES.normal;
}

export class ComfortController {
  constructor() {
    this._hasExplicitPref = false;
    this._listeners = new Set();
    this._mql = this._queryReducedMotion();
    this.enabled = this._loadInitial();
    this._bindSystemListener();
  }

  _queryReducedMotion() {
    try {
      if (typeof globalThis.matchMedia === "function") {
        return globalThis.matchMedia("(prefers-reduced-motion: reduce)");
      }
    } catch {
      // Ignore matchMedia errors in headless / restricted contexts
    }
    return null;
  }

  _loadInitial() {
    try {
      const raw = globalThis.localStorage?.getItem(COMFORT_STORAGE_KEY);
      if (raw === "1") {
        this._hasExplicitPref = true;
        return true;
      }
      if (raw === "0") {
        this._hasExplicitPref = true;
        return false;
      }
    } catch {
      // SecurityError / private browsing fallback
    }
    return Boolean(this._mql?.matches);
  }

  _bindSystemListener() {
    if (!this._mql) return;
    const onChange = (evt) => {
      if (this._hasExplicitPref) return;
      this.setEnabled(Boolean(evt.matches), { persist: false });
    };
    if (typeof this._mql.addEventListener === "function") {
      this._mql.addEventListener("change", onChange);
    } else if (typeof this._mql.addListener === "function") {
      this._mql.addListener(onChange);
    }
  }

  getScales() {
    return getComfortScales(this.enabled);
  }

  setEnabled(next, { persist = true } = {}) {
    const val = Boolean(next);
    this.enabled = val;
    if (persist) {
      this._hasExplicitPref = true;
      try {
        globalThis.localStorage?.setItem(COMFORT_STORAGE_KEY, val ? "1" : "0");
      } catch {
        // QuotaExceededError / SecurityError fallback (stays in memory)
      }
    }
    this._listeners.forEach((fn) => fn(this.enabled));
    return this.enabled;
  }

  toggle() {
    return this.setEnabled(!this.enabled, { persist: true });
  }

  subscribe(fn) {
    if (typeof fn === "function") this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }
}
