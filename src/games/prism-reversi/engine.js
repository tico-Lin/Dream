/**
 * Dream 2.0 — PRISM REVERSI Pure Headless 6×6 Othello Engine
 * Zero external dependencies, zero-GC Int8Array board & Alpha-Beta search stack,
 * 52px × 52px WCAG 2.2 AAA portrait geometry (BOARD_Y = 196 >= 166),
 * domino flip-wave animation timers, auto-pass handling, and 3 objective AI tiers.
 */

export const WORLD_W = 360;
export const WORLD_H = 640;
export const SAFE_TOP = 166;
export const GRID_SIZE = 6;
export const CELL_COUNT = GRID_SIZE * GRID_SIZE;
export const CELL_PX = 52;
export const BOARD_PX = GRID_SIZE * CELL_PX; // 312
export const BOARD_X = (WORLD_W - BOARD_PX) * 0.5; // 24
export const BOARD_Y = 196;

export const EMPTY = 0;
export const PLAYER = 1;
export const AI = -1;

export const STATE_PLAYING = 0;
export const STATE_GAME_OVER = 1;

export const DIFF_RELAXED = 0;
export const DIFF_STANDARD = 1;
export const DIFF_CHALLENGE = 2;
export const DIFF_LOCAL_2P = 3;

export const EVT_NONE = 0;
export const EVT_PLAYER_MOVE = 1;
export const EVT_AI_MOVE = 2;
export const EVT_PASS = 3;
export const EVT_WIN = 4;
export const EVT_DRAW = 5;
export const EVT_LOSE = 6;

const MAX_EVENTS = 16;
const AI_THINK_DELAY = 0.34;

const DIRS = [
  [-1, -1], [0, -1], [1, -1],
  [-1, 0],           [1, 0],
  [-1, 1],  [0, 1],  [1, 1],
];

// 6×6 strategic positional weight table (corners high, X-squares low, edges solid)
const POS_WEIGHTS = new Int8Array([
  28, -6,  8,  8, -6, 28,
  -6,-12, -2, -2,-12, -6,
   8, -2,  2,  2, -2,  8,
   8, -2,  2,  2, -2,  8,
  -6,-12, -2, -2,-12, -6,
  28, -6,  8,  8, -6, 28,
]);

const DIFF_CONFIG = [
  { label: "輕鬆", depth: 1, randomRate: 0.42, twoPlayer: false },
  { label: "標準", depth: 3, randomRate: 0.12, twoPlayer: false },
  { label: "挑戰", depth: 5, randomRate: 0.0, twoPlayer: false },
  { label: "雙人", depth: 0, randomRate: 0.0, twoPlayer: true },
];
export const DIFF_COUNT = DIFF_CONFIG.length;

export function getDifficultyLabel(diff) {
  return DIFF_CONFIG[diff]?.label || DIFF_CONFIG[DIFF_STANDARD].label;
}

export class PrismReversiEngine {
  constructor(initialBest = 0, difficulty = DIFF_STANDARD) {
    this.bestScore = Math.max(0, Math.floor(initialBest || 0));
    this.difficulty = DIFF_CONFIG[difficulty] ? difficulty : DIFF_STANDARD;
    this._seed = 0x73c91a45;

    // Zero-GC TypedArrays
    this.board = new Int8Array(CELL_COUNT);
    this.legalFlips = new Uint8Array(CELL_COUNT); // >0 means legal move & exact flip count
    this.flipAnim = new Float32Array(CELL_COUNT); // >0 animates flip from 1 -> 0
    this.flipDelay = new Float32Array(CELL_COUNT); // domino wave delay
    this.aiStack = new Int8Array(CELL_COUNT * 7); // pre-allocated search stack
    this._tmpMoves = new Int8Array(CELL_COUNT);

    this.eventTypes = new Uint8Array(MAX_EVENTS);
    this.eventValues = new Int16Array(MAX_EVENTS);
    this.eventCount = 0;

    this.reset(this.difficulty);
  }

  get isTwoPlayer() {
    return Boolean(DIFF_CONFIG[this.difficulty]?.twoPlayer);
  }

  setSeed(seed) {
    this._seed = (seed >>> 0) || 1;
  }

  _rand() {
    let t = (this._seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  reset(difficulty = this.difficulty) {
    if (DIFF_CONFIG[difficulty]) {
      this.difficulty = difficulty;
    }
    this.board.fill(EMPTY);
    this.legalFlips.fill(0);
    this.flipAnim.fill(0);
    this.flipDelay.fill(0);

    // Classic 4-disc center setup
    this.board[2 * GRID_SIZE + 2] = AI;
    this.board[3 * GRID_SIZE + 3] = AI;
    this.board[2 * GRID_SIZE + 3] = PLAYER;
    this.board[3 * GRID_SIZE + 2] = PLAYER;

    this.turn = PLAYER;
    this.state = STATE_PLAYING;
    this.aiTimer = 0;
    this.lastMoveIdx = -1;
    this.maxFlipChain = 0;
    this.passBannerTimer = 0;
    this.passBannerSide = 0;
    this.score = 0;
    this.playerCount = 2;
    this.aiCount = 2;
    this.eventCount = 0;

    this._recomputeLegal(PLAYER);
  }

  setDifficulty(diff) {
    if (!DIFF_CONFIG[diff]) return;
    this.reset(diff);
  }

  _pushEvent(type, value = 0) {
    if (this.eventCount >= MAX_EVENTS) return;
    this.eventTypes[this.eventCount] = type;
    this.eventValues[this.eventCount] = value;
    this.eventCount++;
  }

  consumeEvents() {
    const n = this.eventCount;
    this.eventCount = 0;
    return n;
  }

  _countFlipsOn(buf, offset, idx, side) {
    if (buf[offset + idx] !== EMPTY) return 0;
    const r0 = Math.floor(idx / GRID_SIZE);
    const c0 = idx % GRID_SIZE;
    const opp = -side;
    let total = 0;

    for (let d = 0; d < 8; d++) {
      const dr = DIRS[d][1];
      const dc = DIRS[d][0];
      let r = r0 + dr;
      let c = c0 + dc;
      let count = 0;
      while (r >= 0 && r < GRID_SIZE && c >= 0 && c < GRID_SIZE) {
        const v = buf[offset + r * GRID_SIZE + c];
        if (v === opp) {
          count++;
          r += dr;
          c += dc;
        } else if (v === side) {
          total += count;
          break;
        } else {
          break;
        }
      }
    }
    return total;
  }

  _applyMoveOn(buf, offset, idx, side, animate = false) {
    const r0 = Math.floor(idx / GRID_SIZE);
    const c0 = idx % GRID_SIZE;
    const opp = -side;
    buf[offset + idx] = side;
    if (animate) {
      this.flipAnim[idx] = 1.0;
      this.flipDelay[idx] = 0;
    }

    let flipped = 0;
    for (let d = 0; d < 8; d++) {
      const dr = DIRS[d][1];
      const dc = DIRS[d][0];
      let r = r0 + dr;
      let c = c0 + dc;
      let run = 0;
      while (r >= 0 && r < GRID_SIZE && c >= 0 && c < GRID_SIZE) {
        const v = buf[offset + r * GRID_SIZE + c];
        if (v === opp) {
          run++;
          r += dr;
          c += dc;
        } else if (v === side && run > 0) {
          let fr = r0 + dr;
          let fc = c0 + dc;
          for (let step = 1; step <= run; step++) {
            const fIdx = fr * GRID_SIZE + fc;
            buf[offset + fIdx] = side;
            if (animate) {
              this.flipAnim[fIdx] = 1.0;
              this.flipDelay[fIdx] = step * 0.055;
            }
            flipped++;
            fr += dr;
            fc += dc;
          }
          break;
        } else {
          break;
        }
      }
    }
    return flipped;
  }

  _recomputeLegal(side) {
    let legalCount = 0;
    for (let i = 0; i < CELL_COUNT; i++) {
      const f = this._countFlipsOn(this.board, 0, i, side);
      this.legalFlips[i] = f;
      if (f > 0) legalCount++;
    }
    return legalCount;
  }

  _recountDiscs() {
    let p = 0;
    let a = 0;
    for (let i = 0; i < CELL_COUNT; i++) {
      if (this.board[i] === PLAYER) p++;
      else if (this.board[i] === AI) a++;
    }
    this.playerCount = p;
    this.aiCount = a;
  }

  _finishGame() {
    this._recountDiscs();
    this.state = STATE_GAME_OVER;
    this.legalFlips.fill(0);
    const diff = this.playerCount - this.aiCount;
    if (this.isTwoPlayer) {
      // Local 2P duel: never mutate single-player bestScore
      this.score = Math.max(this.playerCount, this.aiCount) * 100;
      if (diff > 0) this._pushEvent(EVT_WIN, this.score);
      else if (diff === 0) this._pushEvent(EVT_DRAW, this.score);
      else this._pushEvent(EVT_LOSE, this.score);
      return;
    }
    const diffBonus = this.difficulty * 150;
    if (diff > 0) {
      this.score = this.playerCount * 100 + 500 + diff * 40 + diffBonus;
      if (this.score > this.bestScore) this.bestScore = this.score;
      this._pushEvent(EVT_WIN, this.score);
    } else if (diff === 0) {
      this.score = this.playerCount * 100 + 200;
      if (this.score > this.bestScore) this.bestScore = this.score;
      this._pushEvent(EVT_DRAW, this.score);
    } else {
      this.score = this.playerCount * 60;
      this._pushEvent(EVT_LOSE, this.score);
    }
  }

  _advanceTurn(nextSide) {
    this._recountDiscs();
    if (this.playerCount + this.aiCount >= CELL_COUNT || this.playerCount === 0 || this.aiCount === 0) {
      this._finishGame();
      return;
    }

    const nextLegal = this._recomputeLegal(nextSide);
    if (nextLegal > 0) {
      this.turn = nextSide;
      if (!this.isTwoPlayer && nextSide === AI) {
        this.aiTimer = AI_THINK_DELAY;
      }
      return;
    }

    // nextSide has no legal moves -> check if current side can continue
    const otherSide = -nextSide;
    const otherLegal = this._recomputeLegal(otherSide);
    if (otherLegal > 0) {
      this.turn = otherSide;
      this.passBannerSide = nextSide;
      this.passBannerTimer = 1.15;
      this._pushEvent(EVT_PASS, nextSide);
      if (!this.isTwoPlayer && otherSide === AI) {
        this.aiTimer = AI_THINK_DELAY;
      }
      return;
    }

    // Neither side has legal moves
    this._finishGame();
  }

  playAt(idx) {
    if (this.state !== STATE_PLAYING) return false;
    if (!this.isTwoPlayer && this.turn !== PLAYER) return false;
    if (idx < 0 || idx >= CELL_COUNT) return false;
    if (this.legalFlips[idx] <= 0) return false;

    const side = this.turn;
    const flipped = this._applyMoveOn(this.board, 0, idx, side, true);
    this.lastMoveIdx = idx;
    if (flipped > this.maxFlipChain) this.maxFlipChain = flipped;
    this._pushEvent(side === PLAYER ? EVT_PLAYER_MOVE : EVT_AI_MOVE, flipped);
    this._advanceTurn(-side);
    return true;
  }

  _evalBoard(buf, offset) {
    let score = 0;
    let aiMob = 0;
    let plMob = 0;
    for (let i = 0; i < CELL_COUNT; i++) {
      const v = buf[offset + i];
      if (v === AI) score += POS_WEIGHTS[i];
      else if (v === PLAYER) score -= POS_WEIGHTS[i];
      else {
        if (this._countFlipsOn(buf, offset, i, AI) > 0) aiMob++;
        if (this._countFlipsOn(buf, offset, i, PLAYER) > 0) plMob++;
      }
    }
    return score + (aiMob - plMob) * 5;
  }

  _alphaBeta(depth, alpha, beta, side, stackLevel) {
    const offset = stackLevel * CELL_COUNT;
    if (depth === 0) {
      return this._evalBoard(this.aiStack, offset);
    }

    let moveCount = 0;
    let best = side === AI ? -99999 : 99999;
    const nextOffset = (stackLevel + 1) * CELL_COUNT;

    for (let i = 0; i < CELL_COUNT; i++) {
      if (this._countFlipsOn(this.aiStack, offset, i, side) <= 0) continue;
      moveCount++;
      this.aiStack.copyWithin(nextOffset, offset, offset + CELL_COUNT);
      this._applyMoveOn(this.aiStack, nextOffset, i, side, false);
      const val = this._alphaBeta(depth - 1, alpha, beta, -side, stackLevel + 1);

      if (side === AI) {
        if (val > best) best = val;
        if (best > alpha) alpha = best;
      } else {
        if (val < best) best = val;
        if (best < beta) beta = best;
      }
      if (beta <= alpha) break;
    }

    if (moveCount === 0) {
      // Check if opponent has moves
      let oppHas = false;
      for (let i = 0; i < CELL_COUNT; i++) {
        if (this._countFlipsOn(this.aiStack, offset, i, -side) > 0) {
          oppHas = true;
          break;
        }
      }
      if (!oppHas) {
        let diff = 0;
        for (let i = 0; i < CELL_COUNT; i++) {
          if (this.aiStack[offset + i] === AI) diff++;
          else if (this.aiStack[offset + i] === PLAYER) diff--;
        }
        return diff * 200;
      }
      return this._alphaBeta(depth - 1, alpha, beta, -side, stackLevel);
    }

    return best;
  }

  chooseAiMove() {
    let count = 0;
    for (let i = 0; i < CELL_COUNT; i++) {
      if (this.legalFlips[i] > 0) {
        this._tmpMoves[count++] = i;
      }
    }
    if (count === 0) return -1;
    if (count === 1) return this._tmpMoves[0];

    const cfg = DIFF_CONFIG[this.difficulty];
    if (cfg.randomRate > 0 && this._rand() < cfg.randomRate) {
      return this._tmpMoves[Math.floor(this._rand() * count)];
    }

    let bestMove = this._tmpMoves[0];
    let bestVal = -99999;

    for (let m = 0; m < count; m++) {
      const idx = this._tmpMoves[m];
      this.aiStack.set(this.board, 0);
      this._applyMoveOn(this.aiStack, 0, idx, AI, false);
      const val = this._alphaBeta(cfg.depth - 1, -99999, 99999, PLAYER, 0);
      if (val > bestVal) {
        bestVal = val;
        bestMove = idx;
      }
    }
    return bestMove;
  }

  executeAiTurn() {
    if (this.isTwoPlayer || this.state !== STATE_PLAYING || this.turn !== AI) return false;
    const move = this.chooseAiMove();
    if (move < 0) {
      this._advanceTurn(PLAYER);
      return false;
    }
    const flipped = this._applyMoveOn(this.board, 0, move, AI, true);
    this.lastMoveIdx = move;
    this._pushEvent(EVT_AI_MOVE, flipped);
    this._advanceTurn(PLAYER);
    return true;
  }

  step(rawDt) {
    const dt = Math.min(0.05, Math.max(0, rawDt || 0));

    // Domino flip animation update
    for (let i = 0; i < CELL_COUNT; i++) {
      if (this.flipDelay[i] > 0) {
        this.flipDelay[i] = Math.max(0, this.flipDelay[i] - dt);
      } else if (this.flipAnim[i] > 0) {
        this.flipAnim[i] = Math.max(0, this.flipAnim[i] - dt * 5.2);
      }
    }

    if (this.passBannerTimer > 0) {
      this.passBannerTimer = Math.max(0, this.passBannerTimer - dt);
    }

    if (!this.isTwoPlayer && this.state === STATE_PLAYING && this.turn === AI) {
      this.aiTimer -= dt;
      if (this.aiTimer <= 0) {
        this.executeAiTurn();
      }
    }
  }
}
