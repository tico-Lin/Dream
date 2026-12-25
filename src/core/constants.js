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
    tag: "⚡倒相",
    desc: "反拍爆破額外釋放連鎖斥力震波，傷害 +35% 並震飛更遠彈幕。",
  },
  {
    id: "beatmag",
    tag: "🫀強拍",
    desc: "每次 132 BPM 拍點自動吸聚附近粒子並提供額外異端能量。",
  },
  {
    id: "plague",
    tag: "☣瘟疫",
    desc: "高同步率 (R > 0.7) 時異端倍率暴漲，反拍傷害隨 R 額外提升 +50%。",
  },
  {
    id: "window",
    tag: "🦷噬窗",
    desc: "終局三階段遭偽神吞噬的 UI 裝甲殘骸，撞擊傷害暴增至 1.8 倍！",
  },
  {
    id: "perpetual",
    tag: "♾永動",
    desc: "粒子與碎片阻尼降至極低 (0.985)，撞牆高速回彈製造瘋狂連擊。",
  },
  {
    id: "twin",
    tag: "◎雙環",
    desc: "引力外環擴張至 185px，且 Perfect 踩拍判定窗放寬 25%。",
  },
]);

export const UI_ARMOR_WORDS = Object.freeze([
  { word: "護盾", counter: "聖骸碎裂" },
  { word: "服從", counter: "集體背叛" },
  { word: "靜默", counter: "噪聲弒神" },
  { word: "獨尊", counter: "主詞刪除" },
]);
