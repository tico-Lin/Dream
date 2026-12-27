/**
 * Dream 2.0 — ORBIT MERGE Planet Definitions & Logical World Constants
 * 10 triple-coded tiers (size + high-contrast palette + distinct inner geometric motif)
 * for colorblind, child, and senior readability. Zero DOM dependencies.
 */

export const WORLD_W = 400;
export const WORLD_H = 600;
export const DROP_Y = 64;
export const DANGER_Y = 122;
export const DROP_COOLDOWN_SEC = 0.42;
export const DANGER_LIMIT_SEC = 2.5;
export const COMBO_WINDOW_SEC = 1.25;
export const MAX_DROPPABLE_TIER = 4; // Player drops tiers 0..4; 5..9 via merging

export const PENTATONIC_OFFSETS = Object.freeze([0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]);

export const PLANETS = Object.freeze([
  { tier: 0, name: "星塵", r: 15, color: "#e2e8f0", rim: "#94a3b8", score: 2,    motif: "dot" },
  { tier: 1, name: "冰衛", r: 20, color: "#7dd3fc", rim: "#0284c7", score: 4,    motif: "crescent" },
  { tier: 2, name: "微月", r: 26, color: "#fde047", rim: "#ca8a04", score: 8,    motif: "craters" },
  { tier: 3, name: "珊瑚", r: 32, color: "#fb923c", rim: "#c2410c", score: 16,   motif: "bands" },
  { tier: 4, name: "翡翠", r: 39, color: "#34d399", rim: "#047857", score: 32,   motif: "stripes" },
  { tier: 5, name: "紫晶", r: 47, color: "#c084fc", rim: "#7e22ce", score: 64,   motif: "star" },
  { tier: 6, name: "金環", r: 56, color: "#fbbf24", rim: "#b45309", score: 128,  motif: "ring" },
  { tier: 7, name: "極光", r: 65, color: "#22d3ee", rim: "#0e7490", score: 256,  motif: "doubleRing" },
  { tier: 8, name: "熾陽", r: 75, color: "#fb7185", rim: "#be123c", score: 512,  motif: "corona" },
  { tier: 9, name: "恆星", r: 85, color: "#fef08a", rim: "#f59e0b", score: 1024, motif: "crown" },
]);

export const MAX_TIER = PLANETS.length - 1;
export const SUPERNOVA_BONUS = 2500;

export function getMergeMidi(tier, combo) {
  const idx = Math.min(PENTATONIC_OFFSETS.length - 1, Math.max(0, combo - 1));
  return Math.min(96, 60 + Math.floor(tier / 2) * 2 + PENTATONIC_OFFSETS[idx]);
}
