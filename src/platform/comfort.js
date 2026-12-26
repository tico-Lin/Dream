/**
 * All-Ages Eye-Safe & Reduced-Motion Comfort Preference Controller (v1.7.0 / v1.28.0).
 * Pure zero-dependency ESM — safe in Browser, Private/Incognito Mode, Tauri v2, and Node.js.
 */

export const COMFORT_STORAGE_KEY = "dream_comfort_mode";

/**
 * Frozen zero-GC color palette SSOT for Normal vs. Eye-Safe Comfort Mode (v1.28.0).
 * Comfort Mode desaturates neon red/cyan/pure-white glare while preserving WCAG AAA
 * luminance contrast against the dark canvas so hazards remain unmistakable.
 */
export const COMFORT_PALETTES = Object.freeze({
  normal: Object.freeze({
    danger: "#FF2A4A",
    dangerWarn: "#FF2A2A",
    dangerSoft: "rgba(255, 42, 74, 0.45)",
    dangerWarnAlpha: "rgba(255, 42, 42, 0.75)",
    dangerCue: "#FF8FA3",
    spore: "#FF2A55",
    cyan: "#00FFD1",
    cyanSoft: "rgba(0, 255, 209, 0.5)",
    cyanRing: "rgba(0, 255, 209, 0.34)",
    cyanFill: "rgba(0, 255, 209, 0.18)",
    cyanTether: "rgba(0, 255, 209, 0.42)",
    cyanParryTether: "rgba(0, 255, 209, 0.55)",
    shieldTrack: "rgba(0, 255, 209, 0.16)",
    core: "#FFFFFF",
    cursorCore: "#F8FFFF",
    flashFill: "rgba(255, 255, 255, 0.45)",
    nodeFlashFill: "rgba(255, 255, 255, 0.34)",
  }),
  comfort: Object.freeze({
    danger: "#FF8A65",
    dangerWarn: "#E89B72",
    dangerSoft: "rgba(255, 138, 101, 0.45)",
    dangerWarnAlpha: "rgba(232, 155, 114, 0.72)",
    dangerCue: "#FFE8A3",
    spore: "#D48490",
    cyan: "#4ECDC4",
    cyanSoft: "rgba(78, 205, 196, 0.5)",
    cyanRing: "rgba(78, 205, 196, 0.34)",
    cyanFill: "rgba(78, 205, 196, 0.18)",
    cyanTether: "rgba(255, 232, 163, 0.42)",
    cyanParryTether: "rgba(255, 232, 163, 0.5)",
    shieldTrack: "rgba(78, 205, 196, 0.16)",
    core: "#FFE8A3",
    cursorCore: "#FFE8A3",
    flashFill: "rgba(255, 232, 163, 0.22)",
    nodeFlashFill: "rgba(255, 232, 163, 0.3)",
  }),
});

export const COMFORT_SCALES = Object.freeze({
  normal: Object.freeze({
    shake: 1.0,
    flash: 1.0,
    distort: 1.0,
    softBossFlash: false,
    palette: COMFORT_PALETTES.normal,
  }),
  comfort: Object.freeze({
    shake: 0.15,
    flash: 0.25,
    distort: 0.0,
    softBossFlash: true,
    palette: COMFORT_PALETTES.comfort,
  }),
});

/**
 * Returns frozen zero-GC rendering scale factors & palette for CanvasRenderer and HUD.
 * @param {boolean} enabled
 */
export function getComfortScales(enabled) {
  return enabled ? COMFORT_SCALES.comfort : COMFORT_SCALES.normal;
}

/**
 * Zero-GC dynamic entity color resolver (bullets, rings, embers, floating text).
 * Returns original color unchanged in Normal Mode; remaps neon glare colors in Comfort Mode.
 * @param {string} color
 * @param {boolean} soft
 */
export function resolveComfortColor(color, soft) {
  if (!soft) return color;
  switch (color) {
    case "#FF2A2A":
    case "#FF2A4A":
    case "#FF3B3B":
    case "#FF3B6B":
    case "#FF6B6B":
      return COMFORT_PALETTES.comfort.danger;
    case "#00FFD1":
    case "#9BF6FF":
      return COMFORT_PALETTES.comfort.cyan;
    case "#FFD166":
    case "#FFB703":
      return "#E0B85C";
    case "#FFFFFF":
    case "#F8FFFF":
      return COMFORT_PALETTES.comfort.core;
    default:
      return color;
  }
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
