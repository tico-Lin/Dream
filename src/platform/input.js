/**
 * Unified Single-Button PointerEvent + Keyboard input controller (v1.5).
 * - Unified Primary Flow (Mouse Left / Touch / Pen):
 *   Press & Hold tethers particles and charges R-as-Ammo; Release triggers Beat Blast.
 * - Power-User Shortcuts (Desktop):
 *   Right-click or Spacebar triggers Beat Blast immediately without breaking tether.
 */

export class InputController {
  /**
   * @param {object} options
   * @param {HTMLCanvasElement} options.canvas
   * @param {(x: number, y: number) => void} options.onMove
   * @param {(down: boolean) => void} options.onTether
   * @param {() => void} options.onBlast
   */
  constructor({ canvas, onMove, onTether, onBlast, onTogglePause, onEscape, onPointerMode, isModalOpen }) {
    this.canvas = canvas;
    this.onMove = onMove;
    this.onTether = onTether;
    this.onBlast = onBlast;
    this.onTogglePause = onTogglePause;
    this.onEscape = onEscape;
    this.onPointerMode = onPointerMode;
    this.isModalOpen = isModalOpen;
    this.activePointerId = null;
    this.primaryHeld = false;
    this._bound = {};
    this.attach();
  }

  _toArenaCoords(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  _isUiTarget(target) {
    return Boolean(
      target &&
        target.closest &&
        target.closest(
          "button, input, .safe-controls, .overlay:not(.hidden), .relic-modal.open, .end-modal.open, .calib-modal.open, .pause-modal.open"
        )
    );
  }

  attach() {
    this._bound.pointermove = (e) => {
      if (e.pointerType !== "mouse" && this.activePointerId !== null && e.pointerId !== this.activePointerId) {
        return;
      }
      this.onPointerMode?.(e.pointerType === "touch");
      const { x, y } = this._toArenaCoords(e);
      this.onMove(x, y);
    };

    this._bound.pointerdown = (e) => {
      this.onPointerMode?.(e.pointerType === "touch");
      if (this._isUiTarget(e.target)) return;
      // v1.10 Ignore secondary stray fingers so multi-touch never teleports the player core
      if (e.pointerType !== "mouse" && this.activePointerId !== null && e.pointerId !== this.activePointerId) {
        return;
      }
      const { x, y } = this._toArenaCoords(e);
      this.onMove(x, y);

      // Right-click power-user shortcut on mouse
      if (e.pointerType === "mouse" && e.button === 2) {
        this.onBlast();
        return;
      }

      // Unified Primary Press (Mouse Left / Touch / Pen) -> Tether & Charge R
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (this.activePointerId === null) {
        this.activePointerId = e.pointerId;
        this.primaryHeld = true;
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {
          // Ignore synthetic events without capture support
        }
        this.onTether(true);
      }
    };

    this._bound.pointerup = (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (e.pointerId === this.activePointerId && this.primaryHeld) {
        const { x, y } = this._toArenaCoords(e);
        this.onMove(x, y);
        this.activePointerId = null;
        this.primaryHeld = false;
        this.onTether(false);
        this.onBlast();
      }
    };

    this._bound.pointercancel = (e) => {
      if (e.pointerId === this.activePointerId || e.pointerType === "mouse") {
        this.activePointerId = null;
        this.primaryHeld = false;
        this.onTether(false);
      }
    };

    this._bound.blur = () => {
      if (this.primaryHeld) {
        this.activePointerId = null;
        this.primaryHeld = false;
        this.onTether(false);
      }
    };

    this._bound.contextmenu = (e) => e.preventDefault();

    this._bound.keydown = (e) => {
      if (e.code === "Escape" && !e.repeat) {
        e.preventDefault();
        if (this.onEscape) this.onEscape();
        else this.onTogglePause?.();
        return;
      }
      if (e.code === "KeyP" && !e.repeat) {
        if (this.isModalOpen?.()) return;
        e.preventDefault();
        this.onTogglePause?.();
        return;
      }
      if (e.code === "Space" && !e.repeat) {
        if (this.isModalOpen?.() || this._isUiTarget(e.target)) return;
        e.preventDefault();
        this.onBlast();
      }
    };

    window.addEventListener("pointermove", this._bound.pointermove, { passive: true });
    window.addEventListener("pointerdown", this._bound.pointerdown);
    window.addEventListener("pointerup", this._bound.pointerup);
    window.addEventListener("pointercancel", this._bound.pointercancel);
    window.addEventListener("blur", this._bound.blur);
    window.addEventListener("contextmenu", this._bound.contextmenu);
    window.addEventListener("keydown", this._bound.keydown);
  }

  resetPointerState() {
    if (this.primaryHeld || this.activePointerId !== null) {
      this.activePointerId = null;
      this.primaryHeld = false;
      this.onTether(false);
    }
  }

  detach() {
    window.removeEventListener("pointermove", this._bound.pointermove);
    window.removeEventListener("pointerdown", this._bound.pointerdown);
    window.removeEventListener("pointerup", this._bound.pointerup);
    window.removeEventListener("pointercancel", this._bound.pointercancel);
    window.removeEventListener("blur", this._bound.blur);
    window.removeEventListener("contextmenu", this._bound.contextmenu);
    window.removeEventListener("keydown", this._bound.keydown);
  }
}
