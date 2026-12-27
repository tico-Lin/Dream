/**
 * Unified Single-Button PointerEvent + Keyboard input controller (v1.5 / v1.53).
 * - Unified Primary Flow (Mouse Left / Touch / Pen):
 *   Press & Hold tethers particles and charges R-as-Ammo; Release triggers Beat Blast.
 * - Power-User Shortcuts (Desktop):
 *   Right-click or Spacebar triggers Beat Blast immediately without breaking tether.
 */

/**
 * v1.53.0 Pure zero-GC secondary pointer lock SSOT.
 * Blocks any foreign pointerId (including stray mouse/trackpad/palm/multi-touch
 * events) while a primary pointer is actively held, preventing core teleportation
 * and premature touch-ring shrinkage on hybrid touch+mouse devices.
 * @param {number | null} activePointerId
 * @param {number} pointerId
 */
export function shouldBlockSecondaryPointer(activePointerId, pointerId) {
  return activePointerId !== null && pointerId !== activePointerId;
}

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
    this._rect = { left: 0, top: 0 };
    this._bound = {};
    this.attach();
  }

  updateBounds() {
    if (!this.canvas?.getBoundingClientRect) return;
    const rect = this.canvas.getBoundingClientRect();
    this._rect.left = rect.left;
    this._rect.top = rect.top;
  }

  _dispatchMove(e) {
    this.onMove(e.clientX - this._rect.left, e.clientY - this._rect.top);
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
      if (this.isModalOpen?.()) return;
      if (shouldBlockSecondaryPointer(this.activePointerId, e.pointerId)) {
        return;
      }
      this.onPointerMode?.(e.pointerType === "touch");
      this._dispatchMove(e);
    };

    this._bound.pointerdown = (e) => {
      if (this.isModalOpen?.() || this._isUiTarget(e.target)) return;
      // v1.14 Ignore mouse middle/side buttons before moving player core
      if (e.pointerType === "mouse" && e.button !== 0 && e.button !== 2) return;
      // v1.10 / v1.53 Ignore secondary pointers (stray fingers OR hybrid mouse/trackpad) while primary is held
      if (shouldBlockSecondaryPointer(this.activePointerId, e.pointerId)) {
        // Preserve desktop right-click blast shortcut without teleporting held core or flipping touch mode
        if (e.pointerType === "mouse" && e.button === 2) {
          this.onBlast();
        }
        return;
      }
      this.onPointerMode?.(e.pointerType === "touch");
      this._dispatchMove(e);

      // Right-click power-user shortcut on mouse
      if (e.pointerType === "mouse" && e.button === 2) {
        this.onBlast();
        return;
      }

      // Unified Primary Press (Mouse Left / Touch / Pen) -> Tether & Charge R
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
        this.activePointerId = null;
        this.primaryHeld = false;
        this.onTether(false);
        if (this.isModalOpen?.()) return;
        this._dispatchMove(e);
        this.onBlast();
      }
    };

    this._bound.pointercancel = (e) => {
      if (this.activePointerId !== null && e.pointerId === this.activePointerId) {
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
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === "KeyP" && !e.repeat) {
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

    this._bound.updateBounds = () => this.updateBounds();
    this.updateBounds();
    window.addEventListener("pointermove", this._bound.pointermove, { passive: true });
    window.addEventListener("pointerdown", this._bound.pointerdown);
    window.addEventListener("pointerup", this._bound.pointerup);
    window.addEventListener("pointercancel", this._bound.pointercancel);
    this.canvas?.addEventListener?.("lostpointercapture", this._bound.pointercancel);
    window.addEventListener("scroll", this._bound.updateBounds, { passive: true });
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
    this.canvas?.removeEventListener?.("lostpointercapture", this._bound.pointercancel);
    window.removeEventListener("scroll", this._bound.updateBounds);
    window.removeEventListener("blur", this._bound.blur);
    window.removeEventListener("contextmenu", this._bound.contextmenu);
    window.removeEventListener("keydown", this._bound.keydown);
  }
}
