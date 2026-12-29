/**
 * Dream 2.0 — PRISM BUBBLE Headless Deterministic Engine
 * Classic 8-column hex-grid Bubble Shooter (Puzzle Bobble / Bust-A-Move quadrant).
 * Zero external dependencies, 120Hz fixed-step simulation (60Hz/120Hz parity),
 * zero-GC TypedArray hex grid + stamp-based BFS (same-color >=3 pop + floating cluster avalanche),
 * single-bounce analytical aim raycast, smart board-color feeder, and strict Test 58 pause support.
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const SAFE_TOP = 166;

export const PLAY_LEFT = 4;
export const PLAY_RIGHT = 356;
export const BOARD_TOP = 172; // >= SAFE_TOP (166)
export const BUBBLE_R = 22; // 44px diameter (WCAG 2.2 AAA)
export const ROW_STEP = 38;
export const GRID_COLS = 8;
export const GRID_ROWS = 10;
export const GRID_SIZE = GRID_ROWS * GRID_COLS;

export const DANGER_Y = BOARD_TOP + BUBBLE_R + (GRID_ROWS - 1) * ROW_STEP - 14;
export const SHOOTER_X = 180;
export const SHOOTER_Y = 584;
export const SWAP_BTN = { x: 256, y: 558, w: 68, h: 52 };

export const SHOT_SPEED = 860;
export const MIN_AIM_ANGLE = -Math.PI + 0.24; // ~14 deg above left horizontal
export const MAX_AIM_ANGLE = -0.24; // ~14 deg above right horizontal

export const FIXED_DT = 1 / 120;
export const MAX_FRAME_DT = 0.05;
export const MAX_COLORS = 5;

export const STATUS_PLAY = 0;
export const STATUS_PAUSED = 1;
export const STATUS_OVER = 2;

export const EVT_FIRE = 1;
export const EVT_SNAP = 2;
export const EVT_POP = 3;
export const EVT_DROP = 4;
export const EVT_CEILING_PUSH = 5;
export const EVT_WAVE_CLEAR = 6;
export const EVT_GAME_OVER = 7;

// 6-neighbor offsets [dr, dc] for even-parity (8-col) and odd-parity (7-col) hex rows
const EVEN_DR = new Int8Array([0, 0, -1, -1, 1, 1]);
const EVEN_DC = new Int8Array([-1, 1, -1, 0, -1, 0]);
const ODD_DR = new Int8Array([0, 0, -1, -1, 1, 1]);
const ODD_DC = new Int8Array([-1, 1, 0, 1, 0, 1]);

export class PrismBubbleEngine {
  constructor(seed = 2026049) {
    this.initialSeed = seed >>> 0;
    this.grid = new Uint8Array(GRID_SIZE);
    this.queue = new Int16Array(GRID_SIZE);
    this.visited = new Uint16Array(GRID_SIZE);
    this.visitStamp = 1;

    // Zero-GC event & visual effect buffers
    this.poppedX = new Float32Array(GRID_SIZE);
    this.poppedY = new Float32Array(GRID_SIZE);
    this.poppedColor = new Uint8Array(GRID_SIZE);
    this.poppedCount = 0;

    this.droppedX = new Float32Array(GRID_SIZE);
    this.droppedY = new Float32Array(GRID_SIZE);
    this.droppedColor = new Uint8Array(GRID_SIZE);
    this.droppedCount = 0;

    this.colorCounts = new Uint8Array(MAX_COLORS + 1);
    this.availableColors = new Uint8Array(MAX_COLORS);
    this.events = new Uint8Array(12);
    this.eventCount = 0;

    // Analytical 1-bounce aim preview polyline (up to 3 vertices)
    this.rayX = new Float32Array(3);
    this.rayY = new Float32Array(3);
    this.rayLen = 2;

    this.reset(this.initialSeed);
  }

  _nextRand() {
    let t = (this._rng += 0x6d2b79f5) | 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  _pushEvent(evt) {
    if (this.eventCount < this.events.length) {
      this.events[this.eventCount++] = evt;
    }
  }

  _nextStamp() {
    this.visitStamp++;
    if (this.visitStamp >= 65500) {
      this.visited.fill(0);
      this.visitStamp = 1;
    }
    return this.visitStamp;
  }

  isOddRow(r) {
    return ((r + this.rowParity) & 1) === 1;
  }

  rowCols(r) {
    return this.isOddRow(r) ? GRID_COLS - 1 : GRID_COLS;
  }

  cellX(r, c) {
    const offset = this.isOddRow(r) ? BUBBLE_R : 0;
    return PLAY_LEFT + BUBBLE_R + offset + c * (BUBBLE_R * 2);
  }

  cellY(r) {
    return BOARD_TOP + BUBBLE_R + r * ROW_STEP;
  }

  reset(seed = this.initialSeed) {
    this.initialSeed = seed >>> 0;
    this._rng = this.initialSeed || 1;
    this.status = STATUS_PLAY;
    this.started = false;
    this.timeSec = 0;
    this._accum = 0;

    this.wave = 1;
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.totalShots = 0;
    this.totalPops = 0;
    this.rowParity = 0;
    this.shotsSinceDrop = 0;
    this.shotsPerDrop = 8;

    this.aimAngle = -Math.PI * 0.5;
    this.flying = false;
    this.flyX = SHOOTER_X;
    this.flyY = SHOOTER_Y;
    this.flyVx = 0;
    this.flyVy = 0;
    this.flyColor = 1;

    this.poppedCount = 0;
    this.droppedCount = 0;
    this.eventCount = 0;

    this._generateWave(1);
    this.currentColor = this._pickBoardColor();
    this.nextColor = this._pickBoardColor();
    this.updateAimRay();
  }

  _colorsForWave(wave) {
    return Math.min(MAX_COLORS, 2 + wave); // Wave 1: 3 colors, W2: 4, W3+: 5
  }

  _generateWave(wave) {
    this.grid.fill(0);
    this.rowParity = 0;
    this.shotsSinceDrop = 0;
    this.shotsPerDrop = Math.max(5, 9 - wave);
    const numColors = this._colorsForWave(wave);

    // Fill top 4 rows with clustered color affinity so early 3+ pops feel rewarding
    for (let r = 0; r < 4; r++) {
      const cols = this.rowCols(r);
      for (let c = 0; c < cols; c++) {
        let color = ((this._nextRand() * numColors) | 0) + 1;
        // 35% chance to match left neighbor for readable clusters
        if (c > 0 && this._nextRand() < 0.35) {
          color = this.grid[r * GRID_COLS + (c - 1)];
        }
        this.grid[r * GRID_COLS + c] = color;
      }
    }
    this._recountBoard();
  }

  _recountBoard() {
    this.colorCounts.fill(0);
    let total = 0;
    for (let r = 0; r < GRID_ROWS; r++) {
      const cols = this.rowCols(r);
      for (let c = 0; c < cols; c++) {
        const val = this.grid[r * GRID_COLS + c];
        if (val > 0) {
          this.colorCounts[val]++;
          total++;
        }
      }
    }
    this.remaining = total;
  }

  _pickBoardColor() {
    let avail = 0;
    for (let k = 1; k <= MAX_COLORS; k++) {
      if (this.colorCounts[k] > 0) {
        this.availableColors[avail++] = k;
      }
    }
    if (avail === 0) {
      return ((this._nextRand() * this._colorsForWave(this.wave)) | 0) + 1;
    }
    return this.availableColors[(this._nextRand() * avail) | 0];
  }

  setAimAngle(rad) {
    if (!Number.isFinite(rad)) return;
    this.aimAngle = Math.max(MIN_AIM_ANGLE, Math.min(MAX_AIM_ANGLE, rad));
    this.updateAimRay();
  }

  aimAtPoint(wx, wy) {
    const dx = wx - SHOOTER_X;
    const dy = Math.min(-24, wy - SHOOTER_Y);
    this.setAimAngle(Math.atan2(dy, dx));
  }

  swapBubble() {
    if (this.status !== STATUS_PLAY || this.flying) return false;
    const tmp = this.currentColor;
    this.currentColor = this.nextColor;
    this.nextColor = tmp;
    return true;
  }

  /**
   * Computes a clean 1-bounce analytical preview ray from the shooter.
   */
  updateAimRay() {
    const x0 = SHOOTER_X;
    const y0 = SHOOTER_Y;
    let dx = Math.cos(this.aimAngle);
    const dy = Math.sin(this.aimAngle); // always negative (upward)
    const minX = PLAY_LEFT + BUBBLE_R;
    const maxX = PLAY_RIGHT - BUBBLE_R;
    const topY = BOARD_TOP + BUBBLE_R;

    this.rayX[0] = x0;
    this.rayY[0] = y0;

    // Distance to ceiling
    const tCeil = (topY - y0) / dy;
    let tWall = Infinity;
    if (dx < -1e-4) tWall = (minX - x0) / dx;
    else if (dx > 1e-4) tWall = (maxX - x0) / dx;

    if (tWall < tCeil && tWall > 0) {
      const bx = x0 + dx * tWall;
      const by = y0 + dy * tWall;
      this.rayX[1] = bx;
      this.rayY[1] = by;

      // Single wall bounce segment (capped at 220px for clean readability)
      dx = -dx;
      const remCeil = Math.max(0, (topY - by) / dy);
      const t2 = Math.min(remCeil, 220);
      this.rayX[2] = Math.max(minX, Math.min(maxX, bx + dx * t2));
      this.rayY[2] = by + dy * t2;
      this.rayLen = 3;
    } else {
      const t1 = Math.min(tCeil, 340);
      this.rayX[1] = x0 + dx * t1;
      this.rayY[1] = y0 + dy * t1;
      this.rayLen = 2;
    }
  }

  setPaused(paused) {
    if (this.status === STATUS_OVER) return false;
    const next = paused ? STATUS_PAUSED : STATUS_PLAY;
    if (this.status === next) return false;
    this.status = next;
    return true;
  }

  fire() {
    if (this.status !== STATUS_PLAY || this.flying) return false;
    this.started = true;
    this.flying = true;
    this.flyX = SHOOTER_X;
    this.flyY = SHOOTER_Y;
    this.flyVx = Math.cos(this.aimAngle) * SHOT_SPEED;
    this.flyVy = Math.sin(this.aimAngle) * SHOT_SPEED;
    this.flyColor = this.currentColor;
    this.totalShots++;

    this.currentColor = this.nextColor;
    this.nextColor = this._pickBoardColor();
    this._pushEvent(EVT_FIRE);
    return true;
  }

  _snapFlyingBubble() {
    this.flying = false;
    this.poppedCount = 0;
    this.droppedCount = 0;

    // Find nearest empty valid hex cell to (flyX, flyY)
    let bestR = 0;
    let bestC = 0;
    let bestDistSq = Infinity;
    for (let r = 0; r < GRID_ROWS; r++) {
      const cols = this.rowCols(r);
      const cy = this.cellY(r);
      for (let c = 0; c < cols; c++) {
        if (this.grid[r * GRID_COLS + c] !== 0) continue;
        const cx = this.cellX(r, c);
        const dx = this.flyX - cx;
        const dy = this.flyY - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestR = r;
          bestC = c;
        }
      }
    }

    const snapIdx = bestR * GRID_COLS + bestC;
    this.grid[snapIdx] = this.flyColor;
    this._pushEvent(EVT_SNAP);

    // 1. Zero-GC same-color cluster BFS
    const stamp = this._nextStamp();
    let head = 0;
    let tail = 0;
    this.queue[tail++] = snapIdx;
    this.visited[snapIdx] = stamp;

    while (head < tail) {
      const cur = this.queue[head++];
      const cr = (cur / GRID_COLS) | 0;
      const cc = cur - cr * GRID_COLS;
      const odd = this.isOddRow(cr);
      const drArr = odd ? ODD_DR : EVEN_DR;
      const dcArr = odd ? ODD_DC : EVEN_DC;

      for (let n = 0; n < 6; n++) {
        const nr = cr + drArr[n];
        const nc = cc + dcArr[n];
        if (nr < 0 || nr >= GRID_ROWS || nc < 0 || nc >= this.rowCols(nr)) continue;
        const nIdx = nr * GRID_COLS + nc;
        if (this.visited[nIdx] === stamp) continue;
        if (this.grid[nIdx] === this.flyColor) {
          this.visited[nIdx] = stamp;
          this.queue[tail++] = nIdx;
        }
      }
    }

    if (tail >= 3) {
      // Pop matched cluster
      for (let i = 0; i < tail; i++) {
        const idx = this.queue[i];
        const r = (idx / GRID_COLS) | 0;
        const c = idx - r * GRID_COLS;
        this.poppedX[this.poppedCount] = this.cellX(r, c);
        this.poppedY[this.poppedCount] = this.cellY(r);
        this.poppedColor[this.poppedCount] = this.grid[idx];
        this.poppedCount++;
        this.grid[idx] = 0;
      }
      this.combo++;
      if (this.combo > this.bestCombo) this.bestCombo = this.combo;
      this.totalPops += tail;
      this.score += tail * 50 * Math.min(this.combo, 8);
      this._pushEvent(EVT_POP);

      // 2. Zero-GC ceiling-anchored BFS to drop unanchored floating clusters
      const anchorStamp = this._nextStamp();
      let aHead = 0;
      let aTail = 0;
      const topCols = this.rowCols(0);
      for (let c = 0; c < topCols; c++) {
        if (this.grid[c] !== 0) {
          this.visited[c] = anchorStamp;
          this.queue[aTail++] = c;
        }
      }
      while (aHead < aTail) {
        const cur = this.queue[aHead++];
        const cr = (cur / GRID_COLS) | 0;
        const cc = cur - cr * GRID_COLS;
        const odd = this.isOddRow(cr);
        const drArr = odd ? ODD_DR : EVEN_DR;
        const dcArr = odd ? ODD_DC : EVEN_DC;

        for (let n = 0; n < 6; n++) {
          const nr = cr + drArr[n];
          const nc = cc + dcArr[n];
          if (nr < 0 || nr >= GRID_ROWS || nc < 0 || nc >= this.rowCols(nr)) continue;
          const nIdx = nr * GRID_COLS + nc;
          if (this.visited[nIdx] === anchorStamp || this.grid[nIdx] === 0) continue;
          this.visited[nIdx] = anchorStamp;
          this.queue[aTail++] = nIdx;
        }
      }

      for (let r = 0; r < GRID_ROWS; r++) {
        const cols = this.rowCols(r);
        for (let c = 0; c < cols; c++) {
          const idx = r * GRID_COLS + c;
          if (this.grid[idx] !== 0 && this.visited[idx] !== anchorStamp) {
            this.droppedX[this.droppedCount] = this.cellX(r, c);
            this.droppedY[this.droppedCount] = this.cellY(r);
            this.droppedColor[this.droppedCount] = this.grid[idx];
            this.droppedCount++;
            this.grid[idx] = 0;
          }
        }
      }
      if (this.droppedCount > 0) {
        this.totalPops += this.droppedCount;
        this.score += this.droppedCount * 90;
        this._pushEvent(EVT_DROP);
      }
    } else {
      this.combo = 0;
      this.shotsSinceDrop++;
      if (this.shotsSinceDrop >= this.shotsPerDrop) {
        this.shotsSinceDrop = 0;
        this._pushCeilingRow();
      }
    }

    this._recountBoard();

    // Refresh shooter colors if a color was completely eliminated
    if (this.remaining > 0) {
      if (this.colorCounts[this.currentColor] === 0) this.currentColor = this._pickBoardColor();
      if (this.colorCounts[this.nextColor] === 0) this.nextColor = this._pickBoardColor();
    }

    // Check wave clear
    if (this.remaining <= 0) {
      this.score += 500 * this.wave;
      this.wave++;
      this._generateWave(this.wave);
      this.currentColor = this._pickBoardColor();
      this.nextColor = this._pickBoardColor();
      this._pushEvent(EVT_WAVE_CLEAR);
      return;
    }

    // Check bottom danger row (row GRID_ROWS - 1)
    const lastRow = GRID_ROWS - 1;
    const lastCols = this.rowCols(lastRow);
    for (let c = 0; c < lastCols; c++) {
      if (this.grid[lastRow * GRID_COLS + c] !== 0) {
        this.status = STATUS_OVER;
        this._pushEvent(EVT_GAME_OVER);
        return;
      }
    }
  }

  _pushCeilingRow() {
    // Shift rows down by 1 and flip parity so hex stagger remains continuous
    for (let r = GRID_ROWS - 1; r >= 1; r--) {
      for (let c = 0; c < GRID_COLS; c++) {
        this.grid[r * GRID_COLS + c] = this.grid[(r - 1) * GRID_COLS + c];
      }
    }
    this.rowParity ^= 1;
    const numColors = this._colorsForWave(this.wave);
    const cols = this.rowCols(0);
    for (let c = 0; c < GRID_COLS; c++) {
      if (c < cols) {
        let color = ((this._nextRand() * numColors) | 0) + 1;
        if (c > 0 && this._nextRand() < 0.35) color = this.grid[c - 1];
        this.grid[c] = color;
      } else {
        this.grid[c] = 0;
      }
    }
    this._pushEvent(EVT_CEILING_PUSH);
  }

  _subStep(dt) {
    this.timeSec += dt;
    if (!this.flying) return;

    this.flyX += this.flyVx * dt;
    this.flyY += this.flyVy * dt;

    // Reflect off side walls cleanly
    const minX = PLAY_LEFT + BUBBLE_R;
    const maxX = PLAY_RIGHT - BUBBLE_R;
    if (this.flyX < minX) {
      this.flyX = minX + (minX - this.flyX);
      this.flyVx = Math.abs(this.flyVx);
    } else if (this.flyX > maxX) {
      this.flyX = maxX - (this.flyX - maxX);
      this.flyVx = -Math.abs(this.flyVx);
    }

    // Ceiling hit
    if (this.flyY <= BOARD_TOP + BUBBLE_R) {
      this.flyY = BOARD_TOP + BUBBLE_R;
      this._snapFlyingBubble();
      return;
    }

    // Collision with any existing bubble (generous 1.88*R snap threshold)
    const hitDistSq = (BUBBLE_R * 1.88) * (BUBBLE_R * 1.88);
    for (let r = 0; r < GRID_ROWS; r++) {
      const cy = this.cellY(r);
      if (Math.abs(this.flyY - cy) > BUBBLE_R * 2.1) continue;
      const cols = this.rowCols(r);
      for (let c = 0; c < cols; c++) {
        if (this.grid[r * GRID_COLS + c] === 0) continue;
        const dx = this.flyX - this.cellX(r, c);
        const dy = this.flyY - cy;
        if (dx * dx + dy * dy <= hitDistSq) {
          this._snapFlyingBubble();
          return;
        }
      }
    }
  }

  step(dtSec) {
    this.eventCount = 0;
    if (this.status !== STATUS_PLAY) return 0;

    const clamped = Math.min(MAX_FRAME_DT, Math.max(0, Number(dtSec) || 0));
    this._accum += clamped;

    while (this._accum >= FIXED_DT - 1e-9 && this.status === STATUS_PLAY) {
      this._subStep(FIXED_DT);
      this._accum = Math.max(0, this._accum - FIXED_DT);
    }

    return this.eventCount;
  }

  getRank() {
    if (this.wave >= 4 || this.score >= 9000) return "S";
    if (this.wave >= 3 || this.score >= 4500) return "A";
    if (this.wave >= 2 || this.score >= 2000) return "B";
    return "C";
  }

  getAccuracy() {
    if (this.totalShots <= 0) return 100;
    return Math.min(100, Math.round((this.totalPops / (this.totalShots * 3)) * 100));
  }
}
