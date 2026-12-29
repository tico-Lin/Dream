/**
 * Dream 2.0 — PRISM LINK Headless Deterministic Engine
 * Classic 6x6 Onnect / Mahjong-Connect 2-turn laser-link puzzle on an 8x8 padded grid.
 * Zero external dependencies, zero-GC TypedArray BFS (<= 2 right-angle turns),
 * guaranteed deadlock detection + automatic solvable reshuffle, progressive wave types (6 -> 9),
 * zero-friction tile selection, and strict Test 59 zero-pressure turn-based design.
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const SAFE_TOP = 166;

export const GRID_N = 8; // 8x8 padded grid (outer ring = 0 empty channel)
export const PLAY_N = 6; // 6x6 playable inner grid (x=1..6, y=1..6)
export const CELL_SIZE = 50; // 50x50px >= 44px WCAG 2.2 AAA
export const BOARD_LEFT = 30; // 30..330 (300px wide, 30px outer laser channel each side)
export const BOARD_TOP = 204; // 204..504 (y >= 166 safe zone, 25px+ top/bottom laser channel)

export const HINT_BTN = { x: 30, y: 544, w: 142, h: 48 };
export const SHUFFLE_BTN = { x: 188, y: 544, w: 142, h: 48 };

export const MAX_TYPES = 9;
export const STATUS_PLAY = 0;

export const EVT_SELECT = 1;
export const EVT_DESELECT = 2;
export const EVT_MATCH = 3;
export const EVT_MISMATCH = 4;
export const EVT_AUTO_SHUFFLE = 5;
export const EVT_MANUAL_SHUFFLE = 6;
export const EVT_WAVE_CLEAR = 7;
export const EVT_HINT = 8;

const DX = new Int8Array([1, -1, 0, 0]);
const DY = new Int8Array([0, 0, 1, -1]);

export class PrismLinkEngine {
  constructor(seed = 2026047) {
    this.initialSeed = seed >>> 0;
    this.board = new Uint8Array(GRID_N * GRID_N);
    this.minTurn = new Uint8Array(GRID_N * GRID_N * 4);
    this.parent = new Int16Array(GRID_N * GRID_N * 4);
    this.queue = new Uint16Array(1024);

    // Reconstructed path points in 8x8 grid coordinates (up to 4 corners for <= 2 turns)
    this.rawX = new Uint8Array(64);
    this.rawY = new Uint8Array(64);
    this.pathX = new Uint8Array(8);
    this.pathY = new Uint8Array(8);
    this.pathLen = 0;
    this.lastTurns = 0;

    this.occupiedBuf = new Uint8Array(36);
    this.valuesBuf = new Uint8Array(36);
    this.events = new Uint8Array(12);
    this.eventCount = 0;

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

  reset(seed = this.initialSeed) {
    this.initialSeed = seed >>> 0;
    this._rng = this.initialSeed || 1;
    this.status = STATUS_PLAY;
    this.wave = 1;
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.totalMatches = 0;
    this.totalMoves = 0;
    this.shufflesUsed = 0;
    this.selectedPos = -1;
    this.hintA = -1;
    this.hintB = -1;
    this.pathLen = 0;
    this.lastTurns = 0;
    this.eventCount = 0;
    this.cursorX = 1;
    this.cursorY = 1;

    this._generateWave(1);
  }

  _typesForWave(wave) {
    return Math.min(MAX_TYPES, 5 + wave); // Wave 1: 6 types, W2: 7, W3: 8, W4+: 9
  }

  _generateWave(wave) {
    this.board.fill(0);
    this.selectedPos = -1;
    this.hintA = -1;
    this.hintB = -1;
    this.remaining = PLAY_N * PLAY_N;

    const numTypes = this._typesForWave(wave);
    const pairs = (PLAY_N * PLAY_N) >> 1; // 18 pairs
    let vLen = 0;
    for (let p = 0; p < pairs; p++) {
      const kind = (p % numTypes) + 1;
      this.valuesBuf[vLen++] = kind;
      this.valuesBuf[vLen++] = kind;
    }

    // Fisher-Yates shuffle
    for (let i = vLen - 1; i > 0; i--) {
      const j = (this._nextRand() * (i + 1)) | 0;
      const tmp = this.valuesBuf[i];
      this.valuesBuf[i] = this.valuesBuf[j];
      this.valuesBuf[j] = tmp;
    }

    let idx = 0;
    for (let y = 1; y <= PLAY_N; y++) {
      for (let x = 1; x <= PLAY_N; x++) {
        this.board[(y << 3) | x] = this.valuesBuf[idx++];
      }
    }

    // Guarantee initial board has at least one connectable pair
    if (!this.findAnyPair()) {
      this._shuffleRemainingInternal();
    }
  }

  posAt(x, y) {
    if (x < 1 || x > PLAY_N || y < 1 || y > PLAY_N) return -1;
    return (y << 3) | x;
  }

  cellCenterX(gx) {
    return BOARD_LEFT + (gx - 0.5) * CELL_SIZE;
  }

  cellCenterY(gy) {
    return BOARD_TOP + (gy - 0.5) * CELL_SIZE;
  }

  /**
   * Zero-GC <= 2-turn shortest-turn BFS on the 8x8 padded board.
   * Returns true if posA and posB (same non-zero type) can connect with <= 2 turns.
   * Populates pathX[0..pathLen-1], pathY[0..pathLen-1], and lastTurns.
   */
  findPath(posA, posB, writePath = true) {
    if (posA === posB || posA < 0 || posB < 0) return false;
    const kind = this.board[posA];
    if (kind === 0 || kind !== this.board[posB]) return false;

    this.minTurn.fill(0xff);
    this.parent.fill(-1);

    let head = 0;
    let tail = 0;
    const ax = posA & 7;
    const ay = posA >> 3;

    let bestTurns = 3;
    let bestEndState = -1;

    // Seed all 4 initial directions from posA with 0 turns
    for (let d = 0; d < 4; d++) {
      const nx = ax + DX[d];
      const ny = ay + DY[d];
      if (nx < 0 || nx >= GRID_N || ny < 0 || ny >= GRID_N) continue;
      const npos = (ny << 3) | nx;
      if (npos !== posB && this.board[npos] !== 0) continue;
      const ns = (npos << 2) | d;
      this.minTurn[ns] = 0;
      this.parent[ns] = -1;
      if (npos === posB) {
        bestTurns = 0;
        bestEndState = ns;
        break;
      }
      this.queue[tail] = ns;
      tail = (tail + 1) & 1023;
    }

    while (head !== tail && bestTurns > 0) {
      const s = this.queue[head];
      head = (head + 1) & 1023;
      const turns = this.minTurn[s];
      if (turns >= bestTurns) continue;

      const pos = s >> 2;
      const dir = s & 3;
      const x = pos & 7;
      const y = pos >> 3;

      for (let nd = 0; nd < 4; nd++) {
        // Avoid immediate 180-deg reversal
        if ((nd ^ 1) === dir) continue;
        const nt = turns + (nd === dir ? 0 : 1);
        if (nt > 2 || nt >= bestTurns) continue;

        const nx = x + DX[nd];
        const ny = y + DY[nd];
        if (nx < 0 || nx >= GRID_N || ny < 0 || ny >= GRID_N) continue;
        const npos = (ny << 3) | nx;
        if (npos !== posB && this.board[npos] !== 0) continue;

        const ns = (npos << 2) | nd;
        if (nt < this.minTurn[ns]) {
          this.minTurn[ns] = nt;
          this.parent[ns] = s;
          if (npos === posB) {
            bestTurns = nt;
            bestEndState = ns;
          } else {
            this.queue[tail] = ns;
            tail = (tail + 1) & 1023;
          }
        }
      }
    }

    if (bestEndState === -1) return false;

    if (writePath) {
      // Backtrack raw cells from posB to posA
      let rawCount = 0;
      let cur = bestEndState;
      while (cur !== -1 && rawCount < 63) {
        const p = cur >> 2;
        this.rawX[rawCount] = p & 7;
        this.rawY[rawCount] = p >> 3;
        rawCount++;
        cur = this.parent[cur];
      }
      this.rawX[rawCount] = ax;
      this.rawY[rawCount] = ay;
      rawCount++;

      // Reverse and compress collinear points into corner polyline
      let outLen = 0;
      for (let i = rawCount - 1; i >= 0; i--) {
        const cx = this.rawX[i];
        const cy = this.rawY[i];
        if (outLen >= 2) {
          const px = this.pathX[outLen - 2];
          const py = this.pathY[outLen - 2];
          const mx = this.pathX[outLen - 1];
          const my = this.pathY[outLen - 1];
          if ((px === mx && mx === cx) || (py === my && my === cy)) {
            this.pathX[outLen - 1] = cx;
            this.pathY[outLen - 1] = cy;
            continue;
          }
        }
        if (outLen < this.pathX.length) {
          this.pathX[outLen] = cx;
          this.pathY[outLen] = cy;
          outLen++;
        }
      }
      this.pathLen = outLen;
      this.lastTurns = bestTurns;
    }

    return true;
  }

  /**
   * Scans remaining occupied tiles for any valid <= 2-turn connectable pair.
   * Stores result in hintA / hintB.
   */
  findAnyPair() {
    let occCount = 0;
    for (let y = 1; y <= PLAY_N; y++) {
      for (let x = 1; x <= PLAY_N; x++) {
        const pos = (y << 3) | x;
        if (this.board[pos] !== 0) {
          this.occupiedBuf[occCount++] = pos;
        }
      }
    }

    for (let i = 0; i < occCount; i++) {
      const a = this.occupiedBuf[i];
      const ka = this.board[a];
      for (let j = i + 1; j < occCount; j++) {
        const b = this.occupiedBuf[j];
        if (this.board[b] === ka && this.findPath(a, b, false)) {
          this.hintA = a;
          this.hintB = b;
          return true;
        }
      }
    }
    this.hintA = -1;
    this.hintB = -1;
    return false;
  }

  _shuffleRemainingInternal() {
    let occCount = 0;
    for (let y = 1; y <= PLAY_N; y++) {
      for (let x = 1; x <= PLAY_N; x++) {
        const pos = (y << 3) | x;
        if (this.board[pos] !== 0) {
          this.occupiedBuf[occCount] = pos;
          this.valuesBuf[occCount] = this.board[pos];
          occCount++;
        }
      }
    }
    if (occCount < 2) return false;

    for (let attempt = 0; attempt < 12; attempt++) {
      for (let i = occCount - 1; i > 0; i--) {
        const j = (this._nextRand() * (i + 1)) | 0;
        const tmp = this.valuesBuf[i];
        this.valuesBuf[i] = this.valuesBuf[j];
        this.valuesBuf[j] = tmp;
      }
      for (let i = 0; i < occCount; i++) {
        this.board[this.occupiedBuf[i]] = this.valuesBuf[i];
      }
      if (this.findAnyPair()) return true;
    }

    // Fallback guarantee: force first two occupied tiles to share a matching value
    // by swapping a duplicate into slot 1 so at least 1 pair is guaranteed connectable
    const targetKind = this.board[this.occupiedBuf[0]];
    for (let i = 2; i < occCount; i++) {
      if (this.board[this.occupiedBuf[i]] === targetKind) {
        const tmp = this.board[this.occupiedBuf[1]];
        this.board[this.occupiedBuf[1]] = targetKind;
        this.board[this.occupiedBuf[i]] = tmp;
        break;
      }
    }
    this.findAnyPair();
    return true;
  }

  requestHint() {
    this.eventCount = 0;
    if (this.findAnyPair()) {
      this._pushEvent(EVT_HINT);
      return true;
    }
    return false;
  }

  requestManualShuffle() {
    this.eventCount = 0;
    if (this.remaining < 2) return false;
    this.selectedPos = -1;
    this.combo = 0;
    this.shufflesUsed++;
    this._shuffleRemainingInternal();
    this._pushEvent(EVT_MANUAL_SHUFFLE);
    return true;
  }

  selectTile(gx, gy) {
    this.eventCount = 0;
    const pos = this.posAt(gx, gy);
    if (pos < 0 || this.board[pos] === 0) return 0;

    this.cursorX = gx;
    this.cursorY = gy;

    if (this.selectedPos === -1) {
      this.selectedPos = pos;
      this._pushEvent(EVT_SELECT);
      return this.eventCount;
    }

    if (this.selectedPos === pos) {
      this.selectedPos = -1;
      this._pushEvent(EVT_DESELECT);
      return this.eventCount;
    }

    this.totalMoves++;
    if (this.findPath(this.selectedPos, pos, true)) {
      // Match!
      const posA = this.selectedPos;
      this.board[posA] = 0;
      this.board[pos] = 0;
      this.selectedPos = -1;
      this.hintA = -1;
      this.hintB = -1;
      this.remaining -= 2;
      this.totalMatches++;
      this.combo++;
      if (this.combo > this.bestCombo) this.bestCombo = this.combo;

      const pts = (80 + this.lastTurns * 30) * Math.min(this.combo, 8);
      this.score += pts;
      this._pushEvent(EVT_MATCH);

      if (this.remaining <= 0) {
        this.score += 400 * this.wave;
        this.wave++;
        this._generateWave(this.wave);
        this._pushEvent(EVT_WAVE_CLEAR);
      } else if (!this.findAnyPair()) {
        this._shuffleRemainingInternal();
        this._pushEvent(EVT_AUTO_SHUFFLE);
      }
      return this.eventCount;
    }

    // Mismatch or blocked path: zero-friction seamless switch to newly tapped tile
    this.combo = 0;
    this.selectedPos = pos;
    this._pushEvent(EVT_MISMATCH);
    return this.eventCount;
  }

  getRank() {
    if (this.wave >= 4 || this.score >= 8000) return "S";
    if (this.wave >= 3 || this.score >= 4500) return "A";
    if (this.wave >= 2 || this.score >= 2000) return "B";
    return "C";
  }

  getAccuracy() {
    if (this.totalMoves <= 0) return 100;
    return Math.min(100, Math.round((this.totalMatches / this.totalMoves) * 100));
  }
}
