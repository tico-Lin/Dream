/**
 * NEON MAZE — Pure ESM Zero-GC Portrait Maze Chase Engine
 *
 * Compact 11×13 symmetric portrait neon maze with:
 * - Forgiving corner-buffering (±0.34 cell snap window + persistent queuedDir)
 * - Instant 180° corridor reversal & horizontal warp tunnel (row 6)
 * - 3 distinct geometric Neon Ghosts (Chaser, Ambusher, Patrol) with Scatter/Chase waves
 * - 4 Corner Power Orbs triggering 7.0s Frightened reversal & 200→400→800→1600 chain chomps
 * - Zero-text 3-second onboarding (starts waiting for first input; 3 lives; escalating stages)
 * - Zero per-frame heap allocations (TypedArrays + ring-buffer events)
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const SAFE_TOP = 166;

export const COLS = 11;
export const ROWS = 13;
export const CELL_COUNT = COLS * ROWS;
export const CELL_SIZE = 28;
export const BOARD_W = COLS * CELL_SIZE; // 308
export const BOARD_H = ROWS * CELL_SIZE; // 364
export const BOARD_X = (WORLD_W - BOARD_W) >> 1; // 26
export const BOARD_Y = 188; // >= SAFE_TOP (166), bottom = 552 (88px footer margin)

export const DIR_NONE = -1;
export const DIR_UP = 0;
export const DIR_RIGHT = 1;
export const DIR_DOWN = 2;
export const DIR_LEFT = 3;

export const DIR_DX = new Int8Array([0, 1, 0, -1]);
export const DIR_DY = new Int8Array([-1, 0, 1, 0]);
export const OPP_DIR = new Int8Array([DIR_DOWN, DIR_LEFT, DIR_UP, DIR_RIGHT]);

export const TILE_PATH = 0;
export const TILE_WALL = 1;
export const TILE_GATE = 2; // Ghost house exit (ghosts can pass out, player blocked)

export const PELLET_NONE = 0;
export const PELLET_DOT = 1;
export const PELLET_POWER = 2;

export const GHOST_COUNT = 3;
export const GHOST_SCATTER = 0;
export const GHOST_CHASE = 1;
export const GHOST_FRIGHT = 2;
export const GHOST_EATEN = 3;

export const EVT_NONE = 0;
export const EVT_DOT = 1;
export const EVT_POWER = 2;
export const EVT_GHOST_EATEN = 3;
export const EVT_PLAYER_HIT = 4;
export const EVT_STAGE_CLEAR = 5;
export const EVT_GAME_OVER = 6;

export const DIFFICULTY_RELAXED = 0;
export const DIFFICULTY_STANDARD = 1;
export const DIFFICULTY_CHALLENGE = 2;

export const DIFFICULTY_LABELS = ["輕鬆", "標準", "挑戰"];
const DIFF_PLAYER_SPEED = [4.4, 5.0, 5.6]; // tiles/sec
const DIFF_GHOST_SPEED = [3.15, 3.85, 4.55];
const DIFF_FRIGHT_SEC = [8.5, 7.0, 5.5];
const DIFF_SCORE_MULT = [1.0, 1.25, 1.6];

// 11×13 symmetric portrait maze:
// '#' = wall, '.' = dot, 'O' = power orb, ' ' = empty corridor, '=' = ghost gate, 'G' = ghost house, 'P' = player spawn
const MAZE_TEMPLATE = [
  "###########", // 0
  "#O...#...O#", // 1
  "#.##.#.##.#", // 2
  "#.........#", // 3
  "#.##.#.##.#", // 4
  "#...#=#...#", // 5
  "  # #G# #  ", // 6 (warp tunnel on col 0 <-> col 10)
  "#...###...#", // 7
  "#.##...##.#", // 8
  "#....P....#", // 9
  "#.##.#.##.#", // 10
  "#O...#...O#", // 11
  "###########", // 12
];

// Ghost scatter corners (col, row)
const SCATTER_TX = new Int8Array([9, 1, 9]);
const SCATTER_TY = new Int8Array([1, 1, 11]);
// Ghost spawn tiles (col, row)
const GHOST_SPAWN_X = new Float32Array([5, 4, 6]);
const GHOST_SPAWN_Y = new Float32Array([5, 6, 6]);
const GHOST_RELEASE_DELAY = new Float32Array([0.0, 2.2, 4.5]);

const CORNER_SNAP = 0.34; // forgiving corner-buffering window (fraction of cell)
const MAX_EVENTS = 16;

function clampDt(dt) {
  if (!Number.isFinite(dt) || dt <= 0) return 0;
  return dt > 0.05 ? 0.05 : dt;
}

export class NeonMazeEngine {
  constructor(difficulty = DIFFICULTY_STANDARD) {
    this.tiles = new Uint8Array(CELL_COUNT);
    this.pellets = new Uint8Array(CELL_COUNT);

    // Ghost SoA (3 ghosts)
    this.ghostX = new Float32Array(GHOST_COUNT);
    this.ghostY = new Float32Array(GHOST_COUNT);
    this.ghostDir = new Int8Array(GHOST_COUNT);
    this.ghostState = new Uint8Array(GHOST_COUNT);
    this.ghostReleaseTimer = new Float32Array(GHOST_COUNT);
    this.ghostLastTile = new Int16Array(GHOST_COUNT);

    // Scratch buffers for zero-GC ghost decision
    this._candDirs = new Int8Array(4);
    this._candDist = new Float32Array(4);

    // Event ring buffer
    this.evtType = new Uint8Array(MAX_EVENTS);
    this.evtX = new Float32Array(MAX_EVENTS);
    this.evtY = new Float32Array(MAX_EVENTS);
    this.evtVal = new Int32Array(MAX_EVENTS);
    this.evtCount = 0;

    this.difficulty = DIFFICULTY_STANDARD;
    this.setDifficulty(difficulty);
    this.reset();
  }

  setDifficulty(diff) {
    const d = Number.isInteger(diff) ? Math.max(0, Math.min(2, diff)) : DIFFICULTY_STANDARD;
    this.difficulty = d;
  }

  reset() {
    this.score = 0;
    this.stage = 1;
    this.lives = 3;
    this.combo = 0;
    this.bestCombo = 0;
    this.frightChain = 0;
    this.pelletsRemaining = 0;
    this.totalPellets = 0;
    this.frightTimer = 0;
    this.waveTimer = 0;
    this.invulnTimer = 0;
    this.stageClearTimer = 0;
    this.mouthPhase = 0;
    this.elapsedSec = 0;
    this.waitingForInput = true;
    this.paused = false;
    this.gameOver = false;
    this.evtCount = 0;

    this._loadMaze(true);
    this._resetActors();
  }

  _loadMaze(resetPellets) {
    let count = 0;
    for (let r = 0; r < ROWS; r++) {
      const rowStr = MAZE_TEMPLATE[r];
      for (let c = 0; c < COLS; c++) {
        const ch = rowStr[c];
        const idx = r * COLS + c;
        if (ch === "#") {
          this.tiles[idx] = TILE_WALL;
          if (resetPellets) this.pellets[idx] = PELLET_NONE;
        } else if (ch === "=") {
          this.tiles[idx] = TILE_GATE;
          if (resetPellets) this.pellets[idx] = PELLET_NONE;
        } else {
          this.tiles[idx] = TILE_PATH;
          if (resetPellets) {
            if (ch === ".") {
              this.pellets[idx] = PELLET_DOT;
              count++;
            } else if (ch === "O") {
              this.pellets[idx] = PELLET_POWER;
              count++;
            } else {
              this.pellets[idx] = PELLET_NONE;
            }
          }
        }
      }
    }
    if (resetPellets) {
      this.pelletsRemaining = count;
      this.totalPellets = count;
    }
  }

  _resetActors() {
    this.playerX = 5.0;
    this.playerY = 9.0;
    this.playerDir = DIR_LEFT;
    this.queuedDir = DIR_NONE;
    this.frightTimer = 0;
    this.frightChain = 0;
    this.waveTimer = 0;
    this.waitingForInput = true;

    for (let i = 0; i < GHOST_COUNT; i++) {
      this.ghostX[i] = GHOST_SPAWN_X[i];
      this.ghostY[i] = GHOST_SPAWN_Y[i];
      this.ghostDir[i] = i === 0 ? DIR_LEFT : DIR_UP;
      this.ghostState[i] = GHOST_SCATTER;
      this.ghostReleaseTimer[i] = GHOST_RELEASE_DELAY[i];
      this.ghostLastTile[i] = -1;
    }
  }

  _pushEvent(type, tileX, tileY, val = 0) {
    if (this.evtCount >= MAX_EVENTS) return;
    const i = this.evtCount++;
    this.evtType[i] = type;
    this.evtX[i] = BOARD_X + (tileX + 0.5) * CELL_SIZE;
    this.evtY[i] = BOARD_Y + (tileY + 0.5) * CELL_SIZE;
    this.evtVal[i] = val;
  }

  clearEvents() {
    this.evtCount = 0;
  }

  isPassableForPlayer(c, r) {
    if (r === 6 && (c < 0 || c >= COLS)) return true; // horizontal warp tunnel
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return false;
    return this.tiles[r * COLS + c] === TILE_PATH;
  }

  isPassableForGhost(c, r, allowGate) {
    if (r === 6 && (c < 0 || c >= COLS)) return true;
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return false;
    const t = this.tiles[r * COLS + c];
    return t === TILE_PATH || (allowGate && t === TILE_GATE);
  }

  queueDirection(dir) {
    if (this.gameOver || this.paused) return false;
    if (dir < 0 || dir > 3) return false;
    this.queuedDir = dir;
    if (this.waitingForInput) {
      // Allow starting immediately if chosen direction is open
      const col = Math.round(this.playerX);
      const row = Math.round(this.playerY);
      if (this.isPassableForPlayer(col + DIR_DX[dir], row + DIR_DY[dir])) {
        this.playerDir = dir;
      }
      this.waitingForInput = false;
    }
    return true;
  }

  setPaused(flag) {
    if (this.gameOver) return;
    this.paused = Boolean(flag);
  }

  getRank() {
    if (this.score >= 5500) return "S";
    if (this.score >= 3000) return "A";
    if (this.score >= 1200) return "B";
    return "C";
  }

  getSummary() {
    return {
      score: this.score,
      combo: this.bestCombo,
      rank: this.getRank(),
      stage: this.stage,
    };
  }

  step(rawDt) {
    const dt = clampDt(rawDt);
    if (dt === 0 || this.gameOver || this.paused) return;

    if (this.stageClearTimer > 0) {
      this.stageClearTimer = Math.max(0, this.stageClearTimer - dt);
      if (this.stageClearTimer === 0) {
        this.stage += 1;
        this._loadMaze(true);
        this._resetActors();
      }
      return;
    }

    if (this.waitingForInput) {
      this.mouthPhase += dt * 4.0;
      return;
    }

    this.elapsedSec += dt;
    this.mouthPhase += dt * 11.0;

    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    }

    if (this.frightTimer > 0) {
      this.frightTimer = Math.max(0, this.frightTimer - dt);
      if (this.frightTimer === 0) {
        this.frightChain = 0;
        for (let i = 0; i < GHOST_COUNT; i++) {
          if (this.ghostState[i] === GHOST_FRIGHT) {
            this.ghostState[i] = GHOST_CHASE;
          }
        }
      }
    } else {
      this.waveTimer += dt;
      // Classic alternating Scatter (5s) / Chase (15s) wave cycle
      const cycle = this.waveTimer % 20;
      const desired = cycle < 5.0 ? GHOST_SCATTER : GHOST_CHASE;
      for (let i = 0; i < GHOST_COUNT; i++) {
        if (this.ghostState[i] === GHOST_SCATTER || this.ghostState[i] === GHOST_CHASE) {
          this.ghostState[i] = desired;
        }
      }
    }

    this._stepPlayer(dt);
    this._checkPellets();
    if (this.stageClearTimer > 0) return;

    this._stepGhosts(dt);
    this._checkGhostCollisions();
  }

  _stepPlayer(dt) {
    const stageBoost = Math.min(1.1, (this.stage - 1) * 0.22);
    const speed = DIFF_PLAYER_SPEED[this.difficulty] + stageBoost;

    // 1. Instant 180-degree reversal anywhere in a corridor
    if (this.queuedDir !== DIR_NONE && this.queuedDir === OPP_DIR[this.playerDir]) {
      this.playerDir = this.queuedDir;
      this.queuedDir = DIR_NONE;
    }

    // 2. Forgiving corner-buffering near tile center
    if (this.queuedDir !== DIR_NONE && this.queuedDir !== this.playerDir) {
      const cx = Math.round(this.playerX);
      const cy = Math.round(this.playerY);
      const dxC = Math.abs(this.playerX - cx);
      const dyC = Math.abs(this.playerY - cy);
      if (dxC <= CORNER_SNAP && dyC <= CORNER_SNAP) {
        const nc = cx + DIR_DX[this.queuedDir];
        const nr = cy + DIR_DY[this.queuedDir];
        if (this.isPassableForPlayer(nc, nr)) {
          this.playerX = cx;
          this.playerY = cy;
          this.playerDir = this.queuedDir;
          this.queuedDir = DIR_NONE;
        }
      }
    }

    // 3. Advance along current direction with wall stop at tile center
    const dx = DIR_DX[this.playerDir];
    const dy = DIR_DY[this.playerDir];
    const stepDist = speed * dt;
    let nx = this.playerX + dx * stepDist;
    let ny = this.playerY + dy * stepDist;

    // Snap perpendicular axis cleanly
    if (dx !== 0) ny = Math.round(ny);
    if (dy !== 0) nx = Math.round(nx);

    // Check forward wall collision
    const curCol = Math.round(this.playerX);
    const curRow = Math.round(this.playerY);
    const nextCol = curCol + dx;
    const nextRow = curRow + dy;

    if (!this.isPassableForPlayer(nextCol, nextRow)) {
      if (dx > 0 && nx > curCol) nx = curCol;
      if (dx < 0 && nx < curCol) nx = curCol;
      if (dy > 0 && ny > curRow) ny = curRow;
      if (dy < 0 && ny < curRow) ny = curRow;
    }

    // Horizontal warp tunnel (row 6)
    if (Math.round(ny) === 6) {
      if (nx < -0.45) nx = COLS - 0.55;
      else if (nx > COLS - 0.55) nx = -0.45;
    }

    this.playerX = nx;
    this.playerY = ny;
  }

  _checkPellets() {
    const c = Math.round(this.playerX);
    const r = Math.round(this.playerY);
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return;
    const idx = r * COLS + c;
    const p = this.pellets[idx];
    if (p === PELLET_NONE) return;

    this.pellets[idx] = PELLET_NONE;
    this.pelletsRemaining -= 1;
    this.combo += 1;
    if (this.combo > this.bestCombo) this.bestCombo = this.combo;

    const mult = DIFF_SCORE_MULT[this.difficulty];
    if (p === PELLET_DOT) {
      const pts = Math.round(10 * mult);
      this.score += pts;
      this._pushEvent(EVT_DOT, c, r, this.combo);
    } else if (p === PELLET_POWER) {
      const pts = Math.round(50 * mult);
      this.score += pts;
      this.frightTimer = Math.max(3.5, DIFF_FRIGHT_SEC[this.difficulty] - (this.stage - 1) * 0.45);
      this.frightChain = 0;
      for (let i = 0; i < GHOST_COUNT; i++) {
        if (this.ghostState[i] !== GHOST_EATEN) {
          this.ghostState[i] = GHOST_FRIGHT;
          this.ghostDir[i] = OPP_DIR[this.ghostDir[i]];
          this.ghostLastTile[i] = -1;
        }
      }
      this._pushEvent(EVT_POWER, c, r, pts);
    }

    if (this.pelletsRemaining <= 0) {
      const clearBonus = Math.round((400 + this.stage * 150) * mult);
      this.score += clearBonus;
      this.stageClearTimer = 1.15;
      this._pushEvent(EVT_STAGE_CLEAR, c, r, clearBonus);
    }
  }

  _stepGhosts(dt) {
    const stageBoost = Math.min(1.2, (this.stage - 1) * 0.24);
    const baseSpeed = DIFF_GHOST_SPEED[this.difficulty] + stageBoost;

    for (let i = 0; i < GHOST_COUNT; i++) {
      if (this.ghostReleaseTimer[i] > 0) {
        this.ghostReleaseTimer[i] = Math.max(0, this.ghostReleaseTimer[i] - dt);
        continue;
      }

      const st = this.ghostState[i];
      let speed = baseSpeed;
      if (st === GHOST_FRIGHT) speed = baseSpeed * 0.58;
      else if (st === GHOST_EATEN) speed = baseSpeed * 1.65;

      // Return-to-home recovery for eaten ghosts
      if (st === GHOST_EATEN) {
        const dxH = 5.0 - this.ghostX[i];
        const dyH = 5.0 - this.ghostY[i];
        if (dxH * dxH + dyH * dyH < 0.09) {
          this.ghostX[i] = 5.0;
          this.ghostY[i] = 5.0;
          this.ghostState[i] = GHOST_CHASE;
          this.ghostLastTile[i] = -1;
        }
      }

      const cx = Math.round(this.ghostX[i]);
      const cy = Math.round(this.ghostY[i]);
      const tileId = cy * COLS + cx;
      const distCenter = Math.abs(this.ghostX[i] - cx) + Math.abs(this.ghostY[i] - cy);

      // Decide new direction at tile center (once per tile)
      if (distCenter <= 0.14 && tileId !== this.ghostLastTile[i]) {
        this.ghostLastTile[i] = tileId;
        this.ghostX[i] = cx;
        this.ghostY[i] = cy;

        const inHouse = cy === 6 && cx >= 4 && cx <= 6;
        const allowGate = inHouse || st === GHOST_EATEN;
        const curDir = this.ghostDir[i];
        const revDir = OPP_DIR[curDir];

        // Target tile per ghost personality
        let tx = Math.round(this.playerX);
        let ty = Math.round(this.playerY);
        if (st === GHOST_EATEN) {
          tx = 5;
          ty = 5;
        } else if (st === GHOST_SCATTER) {
          tx = SCATTER_TX[i];
          ty = SCATTER_TY[i];
        } else if (st === GHOST_FRIGHT) {
          // Run away from player
          tx = COLS - 1 - tx;
          ty = ROWS - 1 - ty;
        } else if (i === 1) {
          // Ambusher: aim 2 tiles ahead of player
          tx += DIR_DX[this.playerDir] * 2;
          ty += DIR_DY[this.playerDir] * 2;
        } else if (i === 2) {
          // Patrol: chase when far, scatter when very close
          const d2 = (cx - tx) * (cx - tx) + (cy - ty) * (cy - ty);
          if (d2 < 9) {
            tx = SCATTER_TX[2];
            ty = SCATTER_TY[2];
          }
        }

        let candCount = 0;
        for (let d = 0; d < 4; d++) {
          if (d === revDir) continue; // No 180° flip-flopping
          const nc = cx + DIR_DX[d];
          const nr = cy + DIR_DY[d];
          if (this.isPassableForGhost(nc, nr, allowGate)) {
            this._candDirs[candCount] = d;
            const ddx = nc - tx;
            const ddy = nr - ty;
            this._candDist[candCount] = ddx * ddx + ddy * ddy;
            candCount++;
          }
        }

        if (candCount === 0) {
          // Dead end fallback: reverse
          if (this.isPassableForGhost(cx + DIR_DX[revDir], cy + DIR_DY[revDir], allowGate)) {
            this.ghostDir[i] = revDir;
          }
        } else {
          let bestIdx = 0;
          let bestD = this._candDist[0];
          for (let k = 1; k < candCount; k++) {
            if (this._candDist[k] < bestD) {
              bestD = this._candDist[k];
              bestIdx = k;
            }
          }
          this.ghostDir[i] = this._candDirs[bestIdx];
        }
      }

      // Advance ghost
      const gdir = this.ghostDir[i];
      const gdx = DIR_DX[gdir];
      const gdy = DIR_DY[gdir];
      let gx = this.ghostX[i] + gdx * speed * dt;
      let gy = this.ghostY[i] + gdy * speed * dt;
      if (gdx !== 0) gy = Math.round(gy);
      if (gdy !== 0) gx = Math.round(gx);

      // Horizontal warp tunnel
      if (Math.round(gy) === 6) {
        if (gx < -0.45) gx = COLS - 0.55;
        else if (gx > COLS - 0.55) gx = -0.45;
      }

      this.ghostX[i] = gx;
      this.ghostY[i] = gy;
    }
  }

  _checkGhostCollisions() {
    for (let i = 0; i < GHOST_COUNT; i++) {
      if (this.ghostReleaseTimer[i] > 0) continue;
      const st = this.ghostState[i];
      if (st === GHOST_EATEN) continue;

      const dx = this.playerX - this.ghostX[i];
      const dy = this.playerY - this.ghostY[i];
      if (dx * dx + dy * dy <= 0.42) {
        if (st === GHOST_FRIGHT) {
          this.ghostState[i] = GHOST_EATEN;
          this.ghostLastTile[i] = -1;
          this.frightChain = Math.min(4, this.frightChain + 1);
          const pts = Math.round((200 << (this.frightChain - 1)) * DIFF_SCORE_MULT[this.difficulty]);
          this.score += pts;
          this.combo += 2;
          if (this.combo > this.bestCombo) this.bestCombo = this.combo;
          this._pushEvent(EVT_GHOST_EATEN, this.ghostX[i], this.ghostY[i], pts);
        } else if (this.invulnTimer <= 0) {
          this.lives -= 1;
          this.combo = 0;
          this._pushEvent(EVT_PLAYER_HIT, this.playerX, this.playerY, this.lives);
          if (this.lives <= 0) {
            this.gameOver = true;
            this._pushEvent(EVT_GAME_OVER, this.playerX, this.playerY, this.score);
          } else {
            this.invulnTimer = 1.6;
            this._resetActors();
          }
          return;
        }
      }
    }
  }
}
