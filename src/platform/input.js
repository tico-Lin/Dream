/**
 * Unified PointerEvent + Keyboard input controller for Desktop, Trackpad, and Mobile Touch.
 * - Mouse: Left-hold tethers particles; Right-click or Spacebar triggers anti-beat blast.
 * - Touch / Pen: Single-finger press & drag tethers particles; release triggers anti-beat blast.
 */

export class InputController {
  /**
   * @param {object} options
   * @param {HTMLCanvasElement} options.canvas
   * @param {(x: number, y: number) => void} options.onMove
   * @param {(down: boolean) => void} options.onTether
   * @param {() => void} options.onBlast
   */
  constructor({ canvas, onMove, onTether, onBlast }) {
    this.canvas = canvas;
    this.onMove = onMove;
    this.onTether = onTether;
    this.onBlast = onBlast;
    this.activePointerId = null;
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
    return Boolean(target && target.closest && target.closest("button, .safe-controls, .overlay:not(.hidden), .relic-modal.open, .end-modal.open"));
  }

  attach() {
    this._bound.pointermove = (e) => {
      if (e.pointerType !== "mouse" && this.activePointerId !== null && e.pointerId !== this.activePointerId) {
        return;
      }
      const { x, y } = this._toArenaCoords(e);
      this.onMove(x, y);
    };

    this._bound.pointerdown = (e) => {
      if (this._isUiTarget(e.target)) return;
      const { x, y } = this._toArenaCoords(e);
      this.onMove(x, y);

      if (e.pointerType === "mouse") {
        if (e.button === 0) this.onTether(true);
        if (e.button === 2) this.onBlast();
      } else {
        // Unified single-finger touch/pen: press holds tether
        if (this.activePointerId === null) {
          this.activePointerId = e.pointerId;
          try {
            this.canvas.setPointerCapture(e.pointerId);
          } catch {
            // Ignore synthetic events without capture support
          }
          this.onTether(true);
        }
      }
    };

    this._bound.pointerup = (e) => {
      if (e.pointerType === "mouse") {
        if (e.button === 0) this.onTether(false);
      } else if (e.pointerId === this.activePointerId) {
        const { x, y } = this._toArenaCoords(e);
        this.onMove(x, y);
        this.activePointerId = null;
        this.onTether(false);
        this.onBlast();
      }
    };

    this._bound.pointercancel = (e) => {
      if (e.pointerId === this.activePointerId || e.pointerType === "mouse") {
        this.activePointerId = null;
        this.onTether(false);
      }
    };

    this._bound.contextmenu = (e) => e.preventDefault();

    this._bound.keydown = (e) => {
      if (e.code === "Space" && !e.repeat) {
        e.preventDefault();
        this.onBlast();
      }
    };

    window.addEventListener("pointermove", this._bound.pointermove, { passive: true });
    window.addEventListener("pointerdown", this._bound.pointerdown);
    window.addEventListener("pointerup", this._bound.pointerup);
    window.addEventListener("pointercancel", this._bound.pointercancel);
    window.addEventListener("contextmenu", this._bound.contextmenu);
    window.addEventListener("keydown", this._bound.keydown);
  }

  detach() {
    window.removeEventListener("pointermove", this._bound.pointermove);
    window.removeEventListener("pointerdown", this._bound.pointerdown);
    window.removeEventListener("pointerup", this._bound.pointerup);
    window.removeEventListener("pointercancel", this._bound.pointercancel);
    window.removeEventListener("contextmenu", this._bound.contextmenu);
    window.removeEventListener("keydown", this._bound.keydown);
  }
}
