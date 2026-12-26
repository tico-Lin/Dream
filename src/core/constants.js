/**
 * Core game constants, relic definitions, and 132-bit seed generator.
 * Pure zero-dependency ESM — safe for Browser, WebWorker, and Node.js.
 */

export const N = 132;
export const BPM = 132;
export const BEAT_S = 60 / BPM; // 0.45454545 s
export const FIXED_DT = 1 / 60;
export const V_MAX = 1800; // px/s hard velocity clamp
export const MAX_EMBERS = 256;
export const SHARD_PULL_EXTRA_R = 75;
export const SHARD_IMPACT_SPEED = 190;
export const SHARD_BOSS_HIT_R = 76;
export const BOSS_BODY_HIT_R = 58;
export const BOSS_P2_SHIELD_MAX = 260;
export const BOSS_SHIELD_R = 76;
export const SHARD_W = 96;
export const SHARD_H = 34;
export const SHARD_MARGIN_X = SHARD_W * 0.5 + 6; // 54px (48px half-width + 6px margin, zero clip on 320px phones)
export const SHARD_TOP_SAFE_Y = 64; // aligned with top HUD safe floor
export const SHARD_BOTTOM_SAFE_Y = 24; // 17px half-height + 7px margin
export const CUE_TOP_SAFE_Y = 64;
export const CUE_BOTTOM_SAFE_Y = 20;
export const CUE_FLIP_HYSTERESIS_PX = 24;
export const BLAST_FLOAT_OFFSET_DESKTOP = 26;
export const BLAST_FLOAT_OFFSET_TOUCH = 56; // clears 33px touch R-arc & thumb pad

/**
 * Pure, zero-GC Y-placement helper for beat judgment & tactical floats.
 * Clears the expanded 33px touch energy arc / thumb on mobile, and flips cleanly
 * below the cursor when tapping near the top HUD safe floor (CUE_TOP_SAFE_Y = 64).
 */
export function computeBlastFloatY(my, height, touchInput = false, extraOffset = 0) {
  const safeH = Number.isFinite(height) && height > 0 ? height : 720;
  const safeMy = Number.isFinite(my) ? my : safeH * 0.5;
  const safeExtra = Number.isFinite(extraOffset) && extraOffset > 0 ? extraOffset : 0;
  const offset = (touchInput ? BLAST_FLOAT_OFFSET_TOUCH : BLAST_FLOAT_OFFSET_DESKTOP) + safeExtra;
  const maxY = Math.max(CUE_TOP_SAFE_Y, safeH - 28);
  const above = safeMy - offset;
  if (above >= CUE_TOP_SAFE_Y) {
    return Math.min(maxY, above);
  }
  const below = safeMy + offset;
  if (below <= maxY) {
    return Math.max(CUE_TOP_SAFE_Y, below);
  }
  return Math.min(maxY, Math.max(CUE_TOP_SAFE_Y, above));
}

/**
 * Pure, zero-GC SSOT coordinates for Boss P3 HUD devour telegraph beams and spawned uiShards.
 * Writes clamped coordinates into a pre-allocated 4-element `out` array when supplied.
 */
export function computeDevourAnchorCoords(width, height, out) {
  const W = Number.isFinite(width) && width > 0 ? Math.max(320, width) : 1280;
  const H = Number.isFinite(height) && height > 0 ? Math.max(320, height) : 720;
  const maxShardX = Math.max(SHARD_MARGIN_X, W - SHARD_MARGIN_X);
  const maxShardY = Math.max(SHARD_TOP_SAFE_Y, H - SHARD_BOTTOM_SAFE_Y);
  const target = out || [
    { x: 0, y: 0 },
    { x: 0, y: 0 },
    { x: 0, y: 0 },
    { x: 0, y: 0 },
  ];
  target[0].x = Math.min(maxShardX, Math.max(SHARD_MARGIN_X, Math.min(140, W * 0.25)));
  target[0].y = Math.min(maxShardY, Math.max(SHARD_TOP_SAFE_Y, SHARD_TOP_SAFE_Y));
  target[1].x = Math.min(maxShardX, Math.max(SHARD_MARGIN_X, W * 0.5));
  target[1].y = Math.min(maxShardY, Math.max(SHARD_TOP_SAFE_Y, Math.max(SHARD_TOP_SAFE_Y, 74)));
  target[2].x = Math.min(maxShardX, Math.max(SHARD_MARGIN_X, Math.max(W - 180, W * 0.75)));
  target[2].y = Math.min(maxShardY, Math.max(SHARD_TOP_SAFE_Y, SHARD_TOP_SAFE_Y));
  target[3].x = Math.min(maxShardX, Math.max(SHARD_MARGIN_X, W * 0.5));
  target[3].y = Math.min(maxShardY, Math.max(SHARD_TOP_SAFE_Y, H - 44));
  return target;
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export function generateSeed132() {
  const bytes = new Uint8Array(17);
  if (typeof globalThis.crypto !== "undefined" && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 17; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[16] &= 0x0f;
  let bits = "";
  for (let i = 0; i < 17; i++) bits += bytes[i].toString(2).padStart(8, "0");
  bits = bits.slice(0, 132);
  let out = "";
  for (let i = 0; i < 132; i += 6) {
    out += B64[parseInt(bits.slice(i, i + 6), 2)];
  }
  return out;
}

export const RELIC_POOL = Object.freeze([
  {
    id: "invert",
    tag: "⚡強震波",
    desc: "爆破範圍加大、傷害 +35%，且連 GOOD 也能直接清掉彈幕。",
  },
  {
    id: "beatmag",
    tag: "🫀磁力拍",
    desc: "每一下 132 BPM 節拍自動吸近粒子並額外加分。",
  },
  {
    id: "plague",
    tag: "☣高能倍",
    desc: "能量超過 70% 時倍率大幅提高，爆破傷害額外 +50%。",
  },
  {
    id: "window",
    tag: "🦷重擊碎",
    desc: "頭目最終階段把介面碎片甩回去時，撞擊傷害變為 1.8 倍。",
  },
  {
    id: "perpetual",
    tag: "♾彈珠場",
    desc: "粒子幾乎不減速，撞牆高速反彈製造連續撞擊。",
  },
  {
    id: "twin",
    tag: "◎寬容環",
    desc: "吸能範圍變大（185px），且 PERFECT 踩拍判定放寬 25%。",
  },
]);

export const UI_ARMOR_WORDS = Object.freeze([
  { word: "護盾", counter: "護盾碎裂" },
  { word: "束縛", counter: "掙脫成功" },
  { word: "靜默", counter: "節奏突破" },
  { word: "核心", counter: "直擊破防" },
]);
