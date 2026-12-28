/**
 * Dream 2.0 — Unified Cross-Platform Input Router
 * Normalizes single/multi-finger Touch, Mouse, and Keyboard inputs into clean
 * onPress / onRelease events with high-precision timestamps.
 */

const DEFAULT_KEYS = new Set([
  "Space",
  "Enter",
  "KeyJ",
  "KeyK",
  "KeyD",
  "KeyF",
  "ArrowDown",
  "ArrowUp",
]);

export class InputRouter {
  constructor(targetEl, { onPress, onRelease, keys = DEFAULT_KEYS } = {}) {
    this.targetEl = targetEl;
    this.onPress = onPress || (() => {});
    this.onRelease = onRelease || (() => {});
    this.keys = keys;

    this._activePointers = new Set();
    this._activeKeys = new Set();
    this._bound = false;

    this._handlePointerDown = (e) => {
      if (e.target && e.target.closest && e.target.closest("[data-ui-control]")) {
        return;
      }
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (e.cancelable) e.preventDefault();
      this._activePointers.add(e.pointerId);
      this.onPress({
        source: e.pointerType || "pointer",
        x: e.clientX,
        y: e.clientY,
        timeMs: performance.now(),
        activeCount: this.activeCount,
      });
    };

    this._handlePointerUp = (e) => {
      if (!this._activePointers.has(e.pointerId)) return;
      this._activePointers.delete(e.pointerId);
      this.onRelease({
        source: e.pointerType || "pointer",
        timeMs: performance.now(),
        activeCount: this.activeCount,
      });
    };

    this._handleKeyDown = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!this.keys.has(e.code)) return;
      if (e.repeat) {
        e.preventDefault();
        return;
      }
      const tag = e.target && e.target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "BUTTON") return;
      if (e.target && typeof e.target.closest === "function" && e.target.closest("[data-ui-control]")) return;
      e.preventDefault();
      this._activeKeys.add(e.code);
      this.onPress({
        source: "keyboard",
        code: e.code,
        timeMs: performance.now(),
        activeCount: this.activeCount,
      });
    };

    this._handleKeyUp = (e) => {
      if (!this._activeKeys.has(e.code)) return;
      this._activeKeys.delete(e.code);
      this.onRelease({
        source: "keyboard",
        code: e.code,
        timeMs: performance.now(),
        activeCount: this.activeCount,
      });
    };

    this._handleBlur = () => {
      if (this.activeCount > 0) {
        this._activePointers.clear();
        this._activeKeys.clear();
        this.onRelease({ source: "blur", timeMs: performance.now(), activeCount: 0 });
      }
    };

    this._handleVisibilityChange = () => {
      if (typeof document !== "undefined" && document.hidden) {
        this._handleBlur();
      }
    };
  }

  get activeCount() {
    return this._activePointers.size + this._activeKeys.size;
  }

  get isPressed() {
    return this.activeCount > 0;
  }

  attach() {
    if (this._bound || !this.targetEl) return;
    this._bound = true;
    this.targetEl.addEventListener("pointerdown", this._handlePointerDown, { passive: false });
    this.targetEl.addEventListener("lostpointercapture", this._handlePointerUp);
    window.addEventListener("pointerup", this._handlePointerUp);
    window.addEventListener("pointercancel", this._handlePointerUp);
    window.addEventListener("keydown", this._handleKeyDown);
    window.addEventListener("keyup", this._handleKeyUp);
    window.addEventListener("blur", this._handleBlur);
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this._handleVisibilityChange);
    }
  }

  destroy() {
    if (!this._bound) return;
    this._bound = false;
    if (this.targetEl) {
      this.targetEl.removeEventListener("pointerdown", this._handlePointerDown);
      this.targetEl.removeEventListener("lostpointercapture", this._handlePointerUp);
    }
    window.removeEventListener("pointerup", this._handlePointerUp);
    window.removeEventListener("pointercancel", this._handlePointerUp);
    window.removeEventListener("keydown", this._handleKeyDown);
    window.removeEventListener("keyup", this._handleKeyUp);
    window.removeEventListener("blur", this._handleBlur);
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this._handleVisibilityChange);
    }
    this._activePointers.clear();
    this._activeKeys.clear();
  }
}
