/**
 * Endless Roguelite Mode (輪迴肉鴿).
 * Enforces the 3 True Zero-Grind Roguelite Principles:
 * 1. Rewrite physical / arena boundary conditions (12 build-defining relics, no flat bloat).
 * 2. Equivalent drawback on every relic + 5 dynamic Room Mutators per stage.
 * 3. 6 Multiplicative Synergies between relics + Endless Loop escalation.
 */

import { BEAT_S, N, computeBlastFloatY } from "../constants.js";

export const ROGUELITE_RELICS = Object.freeze([
  {
    id: "zero_damp",
    tag: "❄零阻尼",
    desc: "【強化】粒子幾乎不減速、撞牆超強反彈；【代價】不容易停下來。",
  },
  {
    id: "anti_grav",
    tag: "⟲反重力",
    desc: "【強化】畫面中心改為向外彈射粒子；【代價】吸引範圍稍微縮小。",
  },
  {
    id: "blood_tempo",
    tag: "🩸血拍契",
    desc: "【強化】PERFECT 爆破傷害 ×2.2；【代價】生命上限降為 3 且不能連拍回血。",
  },
  {
    id: "echo_chain",
    tag: "⛓連鎖響",
    desc: "【強化】高速粒子撞牆會放出震波傷敵；【代價】爆破冷卻稍微變長。",
  },
  {
    id: "glass_sync",
    tag: "◈玻璃調",
    desc: "【強化】高能量（>72%）時傷害 ×1.8；【代價】能量達到 90% 就會過載。",
  },
  {
    id: "devour_overdrive",
    tag: "🦷噬界載",
    desc: "【強化】介面碎片撞擊頭目傷害 ×2.0；【代價】頭目彈幕速度變快 1.25×。",
  },
  {
    id: "tesla_arc",
    tag: "⚡電弧鏈",
    desc: "【強化】PERFECT 爆破放出連鎖閃電直接電擊節點／頭目並消彈；【代價】聚氣洩壓更快。",
  },
  {
    id: "vortex_singularity",
    tag: "🌀黑洞井",
    desc: "【強化】牽引半徑擴大至 205px 並大幅減慢周邊彈幕；【代價】爆破冷卻變長（0.24s）。",
  },
  {
    id: "chrono_dilation",
    tag: "⏳慢時鐘",
    desc: "【強化】高能量（≥65%）時全場彈幕進入 0.62× 子彈時間；【代價】過載門檻降至 94%。",
  },
  {
    id: "shatter_prism",
    tag: "💎稜鏡裂",
    desc: "【強化】PERFECT 清除彈幕時化為追蹤稜鏡衝擊波重創敵人；【代價】GOOD 不再推開彈幕。",
  },
  {
    id: "overclock_heart",
    tag: "🔥超頻心",
    desc: "【強化】血量 ≤ 2 時爆破威力 ×2.0、吸能半徑 +40px；【代價】生命上限降為 4。",
  },
  {
    id: "orbital_mines",
    tag: "💣軌道雷",
    desc: "【強化】每 4 拍在游標埋設共振地雷（最多 3 顆）觸碰清彈炸敵；【代價】粒子直撞傷害略降。",
  },
]);

export const ROGUELITE_SYNERGIES = Object.freeze([
  {
    id: "perpetual_resonance",
    name: "永動共振",
    requires: ["zero_damp", "echo_chain"],
    desc: "撞牆回響波半徑 ×1.6 並清除範圍內彈幕",
  },
  {
    id: "abyss_pinball",
    name: "深淵彈射",
    requires: ["anti_grav", "zero_damp"],
    desc: "撞牆時附加切線加速，形成全場彈珠風暴",
  },
  {
    id: "crimson_threshold",
    name: "血色臨界",
    requires: ["blood_tempo", "glass_sync"],
    desc: "R > 0.72 踩出 PERFECT 觸發額外 ×1.5 乘法處決",
  },
  {
    id: "storm_reactor",
    name: "雷暴反應爐",
    requires: ["tesla_arc", "echo_chain"],
    desc: "每次撞牆震波同步釋放連鎖閃電追擊場上敵人",
  },
  {
    id: "event_horizon",
    name: "事件視界",
    requires: ["vortex_singularity", "chrono_dilation"],
    desc: "高能牽引時直接蒸發進入黑洞範圍的彈幕並轉化為分數",
  },
  {
    id: "prism_barrage",
    name: "稜鏡雷海",
    requires: ["shatter_prism", "orbital_mines"],
    desc: "軌道地雷引爆時追加雙倍稜鏡衝擊波貫穿節點與頭目",
  },
]);

export const ROGUELITE_MUTATORS = Object.freeze([
  {
    id: "grav_pulse",
    name: "引力脈動",
    desc: "每逢重拍全場粒子向中心脈衝加速，利於爆發撞擊",
  },
  {
    id: "hyper_tempo",
    name: "超頻彈雨",
    desc: "彈幕提速 1.18×，但所有爆破傷害與得分提升至 1.35×",
  },
  {
    id: "overcharge_arena",
    name: "高能場域",
    desc: "粒子更快同調聚氣，輕鬆維持高能反擊區間",
  },
  {
    id: "treasure_surge",
    name: "黃金餘燼",
    desc: "重拍 PERFECT 額外獲得雙倍高分與雙倍餘燼爆發",
  },
  {
    id: "mirror_walls",
    name: "鏡面彈壁",
    desc: "場地四壁彈性大幅強化（0.95），全場化為高速彈珠台",
  },
]);

function pickRoomMutator(prevId = null) {
  const pool = ROGUELITE_MUTATORS;
  const idx = Math.floor(Math.random() * pool.length);
  const picked = pool[idx];
  if (prevId && picked.id === prevId) {
    return pool[(idx + 1) % pool.length];
  }
  return picked;
}

function strikeEnemyWithTesla(sim, fromX, fromY, dmg, color = "#9BF6FF") {
  let tx = null;
  let ty = null;
  if (sim.state === "ACT2" && sim.nodes.length > 0) {
    let bestIdx = 0;
    let bestD = Infinity;
    for (let i = 0, len = sim.nodes.length; i < len; i++) {
      const d = Math.hypot(sim.nodes[i].x - fromX, sim.nodes[i].y - fromY);
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    const nd = sim.nodes[bestIdx];
    tx = nd.x;
    ty = nd.y;
    nd.hp -= dmg;
    nd.flash = 0.16;
    if (nd.hp <= 0) {
      sim._swapRemove(sim.nodes, bestIdx);
      sim.score += 180;
      sim.addFloat(nd.x, nd.y, "⚡ 雷擊粉碎！", "#9BF6FF", 17);
    }
  } else if (sim.state === "BOSS" && sim.boss.active) {
    tx = sim.boss.x;
    ty = sim.boss.y;
    sim.damageBoss(dmg);
  } else if (sim.state === "ACT1" && sim.act1Targets && sim.act1Targets.length > 0) {
    const tgt = sim.act1Targets[0];
    tx = tgt.x;
    ty = tgt.y;
    sim._swapRemove(sim.act1Targets, 0);
    sim.act1TargetsBroken = (sim.act1TargetsBroken || 0) + 1;
    sim.score += 90 * sim.getMultiplier();
    sim.addFloat(tx, ty, "⚡ 雷擊目標！", "#9BF6FF", 16);
  }

  if (tx !== null && sim.teslaArcs) {
    if (sim.teslaArcs.length >= 12) sim._swapRemove(sim.teslaArcs, 0);
    sim.teslaArcs.push({ x1: fromX, y1: fromY, x2: tx, y2: ty, color, life: 0.24 });
    sim.spawnEmbers(tx, ty, 8, color, 240);
  }
}

const RELIC_INDEX_BY_ID = Object.freeze(
  Object.fromEntries(ROGUELITE_RELICS.map((r, i) => [r.id, i]))
);

const EMPTY_SYNERGIES = Object.freeze([]);

function computeRelicMask(relics) {
  let mask = 0;
  for (let i = 0, len = relics.length; i < len; i++) {
    const idx = RELIC_INDEX_BY_ID[relics[i].id];
    if (idx !== undefined) mask |= 1 << idx;
  }
  return mask;
}

function syncSynergyCache(sim) {
  const mask = computeRelicMask(sim.relics);
  if (sim._synMask === mask && sim._synList) return sim._synList;
  sim._synMask = mask;
  if (mask === 0) {
    sim._synCount = 0;
    sim._synList = EMPTY_SYNERGIES;
    return EMPTY_SYNERGIES;
  }
  const next = [];
  for (let i = 0, len = ROGUELITE_SYNERGIES.length; i < len; i++) {
    const syn = ROGUELITE_SYNERGIES[i];
    let matched = true;
    for (let j = 0; j < syn.requires.length; j++) {
      const idx = RELIC_INDEX_BY_ID[syn.requires[j]];
      if (idx === undefined || (mask & (1 << idx)) === 0) {
        matched = false;
        break;
      }
    }
    if (matched) next.push(syn);
  }
  sim._synCount = next.length;
  sim._synList = next.length === 0 ? EMPTY_SYNERGIES : Object.freeze(next);
  return sim._synList;
}

/**
 * Pure helper (v1.34): returns synergies that immediately complete when acquiring candidateRelicId.
 * Excludes synergies already active from ownedRelics.
 */
export function getReadySynergyPreviews(ownedRelics, candidateRelicId) {
  if (!Array.isArray(ownedRelics) || typeof candidateRelicId !== "string") return [];
  const candIdx = RELIC_INDEX_BY_ID[candidateRelicId];
  if (candIdx === undefined) return [];
  const ownedMask = computeRelicMask(
    ownedRelics.map((item) => (typeof item === "string" ? { id: item } : item))
  );
  const candBit = 1 << candIdx;
  if ((ownedMask & candBit) !== 0) return [];
  const nextMask = ownedMask | candBit;
  const ready = [];
  for (let i = 0, len = ROGUELITE_SYNERGIES.length; i < len; i++) {
    const syn = ROGUELITE_SYNERGIES[i];
    let reqMask = 0;
    let valid = true;
    for (let j = 0; j < syn.requires.length; j++) {
      const idx = RELIC_INDEX_BY_ID[syn.requires[j]];
      if (idx === undefined) {
        valid = false;
        break;
      }
      reqMask |= 1 << idx;
    }
    if (!valid || (reqMask & candBit) === 0) continue;
    const alreadyActive = (ownedMask & reqMask) === reqMask;
    const nowActive = (nextMask & reqMask) === reqMask;
    if (!alreadyActive && nowActive) {
      ready.push({ id: syn.id, name: syn.name, desc: syn.desc });
    }
  }
  return ready;
}

/**
 * Pure helper (v1.38): returns only synergies newly unlocked when transitioning
 * from prevRelics to nextRelics (prevents stale synergies from re-firing on unrelated picks).
 */
export function getNewlyUnlockedSynergies(prevRelics, nextRelics) {
  const toMask = (arr) => {
    if (!Array.isArray(arr) || arr.length === 0) return 0;
    let mask = 0;
    for (let i = 0, len = arr.length; i < len; i++) {
      const id = typeof arr[i] === "string" ? arr[i] : arr[i]?.id;
      const idx = RELIC_INDEX_BY_ID[id];
      if (idx !== undefined) mask |= 1 << idx;
    }
    return mask;
  };
  const prevMask = toMask(prevRelics);
  const nextMask = toMask(nextRelics);
  if (prevMask === nextMask) return [];
  const unlocked = [];
  for (let i = 0, len = ROGUELITE_SYNERGIES.length; i < len; i++) {
    const syn = ROGUELITE_SYNERGIES[i];
    let reqMask = 0;
    let valid = true;
    for (let j = 0; j < syn.requires.length; j++) {
      const idx = RELIC_INDEX_BY_ID[syn.requires[j]];
      if (idx === undefined) {
        valid = false;
        break;
      }
      reqMask |= 1 << idx;
    }
    if (valid && (prevMask & reqMask) !== reqMask && (nextMask & reqMask) === reqMask) {
      unlocked.push({ id: syn.id, name: syn.name, desc: syn.desc });
    }
  }
  return unlocked;
}

/**
 * Pure helper (v1.38): merges newly unlocked synergy celebration with the incoming
 * stage mutator into a single atomic banner so zero banners are overwritten in 0ms.
 */
export function formatRogueliteStageBanner(stage, mutator, unlockedSynergies = []) {
  const stageName = stage === "BOSS" ? "頭目戰" : stage === "ACT2" ? "第二關" : "第一關";
  const hasMut = Boolean(mutator && mutator.name);
  const syns = Array.isArray(unlockedSynergies) ? unlockedSynergies.filter((s) => s && s.name) : [];
  if (syns.length > 0) {
    const synNames = syns.map((s) => s.name).join(" · ");
    const synDesc = syns[0].desc || "";
    const tag = hasMut
      ? `★ 流派聯動：${synNames} // ${stageName}·異變【${mutator.name}】`
      : `★ 流派聯動：${synNames} // ${stageName}`;
    const quote = hasMut && mutator.desc
      ? `${synDesc}｜場域：${mutator.desc}`
      : synDesc || (hasMut ? mutator.desc : "");
    return { tag, quote };
  }
  return {
    tag: hasMut ? `${stageName} · 異變【${mutator.name}】` : stageName,
    quote: hasMut && mutator.desc ? mutator.desc : "",
  };
}

const ROGUELITE_TIMING_WINDOWS = Object.freeze({ perfectSec: 0.056, goodSec: 0.125 });

export const RogueliteRuleModule = {
  id: "roguelite",
  name: "輪迴肉鴿",
  shortTag: "ROGUELITE",
  subtitle: "12 種質變能力 · 6 組流派聯動 · 每幕異變場域 · 無盡輪迴",
  allowsRelics: true,
  showCalibrationByDefault: false,
  emitsStageBanner: true,

  onRunStart(sim) {
    sim.loopCount = 1;
    sim.maxHp = 5;
    sim.hp = 5;
    sim._wallEchoCd = 0;
    sim._announcedRelicMask = 0;
    sim._pendingUnlockedSynergies = null;
    sim._pendingFullPoolLoop = null;
    sim.orbitalMines = [];
    sim.teslaArcs = [];
    sim.roomMutator = pickRoomMutator(null);
  },

  onStageEnter(sim, stage) {
    if (sim.orbitalMines) sim.orbitalMines.length = 0;
    if (sim.teslaArcs) sim.teslaArcs.length = 0;
    const prevId = sim.roomMutator ? sim.roomMutator.id : null;
    sim.roomMutator = pickRoomMutator(prevId);
    const mut = sim.roomMutator;
    const unlocked = sim._pendingUnlockedSynergies;
    sim._pendingUnlockedSynergies = null;
    const fullPoolLoop = sim._pendingFullPoolLoop;
    sim._pendingFullPoolLoop = null;
    if (fullPoolLoop) {
      const hasMut = Boolean(mut && mut.name);
      sim.emit("banner", {
        tag: hasMut
          ? `第 ${fullPoolLoop.loopCount} 輪 · 滿池共鳴 · 【${mut.name}】`
          : `第 ${fullPoolLoop.loopCount} 輪 · 滿池共鳴`,
        quote: `全 ${ROGUELITE_RELICS.length} 項能力已集齊！頭目強化回歸（血量 ${fullPoolLoop.bossMaxHp}），2 拍準備迎戰！`,
      });
      return;
    }
    sim.emit("banner", formatRogueliteStageBanner(stage, mut, unlocked));
  },

  onRelicAcquired(sim, relicId) {
    if (relicId === "blood_tempo") {
      sim.maxHp = Math.min(sim.maxHp, 3);
      sim.hp = Math.min(sim.hp, sim.maxHp);
    } else if (relicId === "overclock_heart") {
      sim.maxHp = Math.min(sim.maxHp, 4);
      sim.hp = Math.min(sim.hp, sim.maxHp);
    }
    const prevMask = sim._announcedRelicMask || 0;
    const nextMask = computeRelicMask(sim.relics);
    sim._announcedRelicMask = nextMask;
    syncSynergyCache(sim);
    if (prevMask === nextMask) {
      sim._pendingUnlockedSynergies = null;
      return;
    }
    const unlocked = [];
    for (let i = 0, len = ROGUELITE_SYNERGIES.length; i < len; i++) {
      const syn = ROGUELITE_SYNERGIES[i];
      let reqMask = 0;
      let valid = true;
      for (let j = 0; j < syn.requires.length; j++) {
        const idx = RELIC_INDEX_BY_ID[syn.requires[j]];
        if (idx === undefined) {
          valid = false;
          break;
        }
        reqMask |= 1 << idx;
      }
      if (valid && (prevMask & reqMask) !== reqMask && (nextMask & reqMask) === reqMask) {
        unlocked.push({ id: syn.id, name: syn.name, desc: syn.desc });
      }
    }
    sim._pendingUnlockedSynergies = unlocked.length > 0 ? unlocked : null;
  },

  getTimingWindows() {
    return ROGUELITE_TIMING_WINDOWS;
  },

  getPhysicsParams(sim) {
    const loopSpeed = 1 + (sim.loopCount - 1) * 0.08;
    const overdrive = sim.hasRelic("devour_overdrive") ? 1.25 : 1.0;
    const mutId = sim.roomMutator ? sim.roomMutator.id : null;
    const mutSpeed = mutId === "hyper_tempo" ? 1.18 : 1.0;
    const chronoSlow = sim.hasRelic("chrono_dilation") && sim.R >= 0.65 ? 0.62 : 1.0;
    const overclockActive = sim.hasRelic("overclock_heart") && sim.hp <= 2;

    let haloRadius = sim.hasRelic("anti_grav") ? 115 : 140;
    if (sim.hasRelic("vortex_singularity")) haloRadius = Math.max(haloRadius, 205);
    if (overclockActive) haloRadius += 40;

    let blastCd = 0.14;
    if (sim.hasRelic("echo_chain")) blastCd = Math.max(blastCd, 0.22);
    if (sim.hasRelic("vortex_singularity")) blastCd = Math.max(blastCd, 0.24);

    let overSyncThreshold = 0.985;
    if (sim.hasRelic("glass_sync")) overSyncThreshold = Math.min(overSyncThreshold, 0.90);
    if (sim.hasRelic("chrono_dilation")) overSyncThreshold = Math.min(overSyncThreshold, 0.94);

    let wallBounce = sim.hasRelic("zero_damp") ? 0.94 : 0.72;
    if (mutId === "mirror_walls") wallBounce = Math.max(wallBounce, 0.92);

    return {
      damp: sim.hasRelic("zero_damp") ? 0.992 : 0.92,
      wallBounce,
      centerPull: sim.hasRelic("anti_grav") ? -42 : 28,
      haloRadius,
      blastCd,
      overSyncThreshold,
      bulletSpeedScale: loopSpeed * overdrive * mutSpeed,
      bulletTimeScale: chronoSlow,
    };
  },

  getRelicPool() {
    return ROGUELITE_RELICS;
  },

  getActiveSynergies(sim) {
    return syncSynergyCache(sim);
  },

  getSynergyPreview(sim, candidateRelicId) {
    return getReadySynergyPreviews(sim.relics, candidateRelicId);
  },

  hasSynergy(sim, synId) {
    for (let i = 0, len = ROGUELITE_SYNERGIES.length; i < len; i++) {
      const syn = ROGUELITE_SYNERGIES[i];
      if (syn.id !== synId) continue;
      for (let j = 0; j < syn.requires.length; j++) {
        if (!sim.hasRelic(syn.requires[j])) return false;
      }
      return true;
    }
    return false;
  },

  getExtraMultiplier(sim) {
    return sim.roomMutator?.id === "hyper_tempo" ? 1.35 : 1.0;
  },

  computeBlastPower(sim, grade, basePower) {
    let power = basePower;
    if (grade === "PERFECT" && sim.hasRelic("blood_tempo")) {
      power *= 2.2;
    }
    if (sim.hasRelic("glass_sync") && sim.R > 0.72) {
      power *= 1.8;
    }
    if (sim.hasRelic("overclock_heart") && sim.hp <= 2) {
      power *= 2.0;
    }
    if (sim.roomMutator?.id === "hyper_tempo") {
      power *= 1.35;
    }
    // Multiplicative Synergy: 血色臨界 (blood_tempo + glass_sync)
    if (grade === "PERFECT" && sim.R > 0.72 && this.hasSynergy(sim, "crimson_threshold")) {
      power *= 1.5;
      sim.addFloat(sim.mx, computeBlastFloatY(sim.my, sim.height, sim.touchInput, 22), "【血色臨界】×1.5!", "#FF4D6D", 15);
    }
    return power;
  },

  onBeatTick(sim, beatIdx) {
    if (!sim.isPlaying() || sim.isInWarmup()) return;
    const isDownbeat = (beatIdx & 3) === 0;

    // Room Mutator: 引力脈動 — pulse particles inward on every downbeat
    if (isDownbeat && sim.roomMutator?.id === "grav_pulse") {
      const cx = sim.width * 0.5;
      const cy = sim.height * 0.5;
      for (let i = 0; i < N; i += 2) {
        const dx = cx - sim.px[i];
        const dy = cy - sim.py[i];
        const d = Math.hypot(dx, dy) + 1;
        sim.pvx[i] += (dx / d) * 140;
        sim.pvy[i] += (dy / d) * 140;
      }
    }

    // Relic: 💣軌道雷 — deploy up to 3 orbital resonance mines on every downbeat
    if (isDownbeat && sim.hasRelic("orbital_mines")) {
      if (!sim.orbitalMines) sim.orbitalMines = [];
      if (sim.orbitalMines.length >= 3) sim._swapRemove(sim.orbitalMines, 0);
      const safeW = Number.isFinite(sim.width) && sim.width > 0 ? Math.max(320, sim.width) : 1280;
      const safeH = Number.isFinite(sim.height) && sim.height > 0 ? Math.max(320, sim.height) : 720;
      const mxClamped = Math.max(36, Math.min(safeW - 36, Number.isFinite(sim.mx) ? sim.mx : safeW * 0.5));
      const myClamped = Math.max(64, Math.min(safeH - 64, Number.isFinite(sim.my) ? sim.my : safeH * 0.5));
      sim.orbitalMines.push({
        x: mxClamped,
        y: myClamped,
        r: 22,
        blastR: 120,
        life: BEAT_S * 8,
      });
    }
  },

  onStep(sim, dt) {
    if (!sim.isPlaying()) return;

    // Room Mutator: 高能場域 — gently boosts Kuramoto coupling K
    if (sim.roomMutator?.id === "overcharge_arena") {
      sim.K = Math.max(sim.K, 2.35);
    }

    // Relic: 🌀黑洞井 — slows bullets inside halo while tethering; Synergy 事件視界 vaporizes them at high R
    if (sim.hasRelic("vortex_singularity") && sim.tetherDown) {
      const haloR = sim.getHaloRadius();
      const eventHorizon = sim.R >= 0.65 && this.hasSynergy(sim, "event_horizon");
      const slowFactor = Math.pow(0.55, dt * 8);
      for (let i = sim.bullets.length - 1; i >= 0; i--) {
        const b = sim.bullets[i];
        const d = Math.hypot(b.x - sim.mx, b.y - sim.my);
        if (d < haloR) {
          if (eventHorizon) {
            sim.spawnEmbers(b.x, b.y, 4, "#9BF6FF", 160);
            sim._swapRemove(sim.bullets, i);
            sim.score += 18 * sim.getMultiplier();
          } else {
            b.vx *= slowFactor;
            b.vy *= slowFactor;
          }
        }
      }
    }

    // Relic: 💣軌道雷 — proximity detonation on bullets, nodes, or boss
    if (sim.orbitalMines && sim.orbitalMines.length > 0) {
      const prismBarrage = this.hasSynergy(sim, "prism_barrage");
      for (let i = sim.orbitalMines.length - 1; i >= 0; i--) {
        const m = sim.orbitalMines[i];
        m.life -= dt;
        if (m.life <= 0) {
          sim._swapRemove(sim.orbitalMines, i);
          continue;
        }
        let triggered = false;
        for (let k = sim.bullets.length - 1; k >= 0; k--) {
          if (Math.hypot(sim.bullets[k].x - m.x, sim.bullets[k].y - m.y) < m.r + sim.bullets[k].r + 10) {
            triggered = true;
            break;
          }
        }
        if (!triggered && sim.state === "ACT2" && sim.nodes.length > 0) {
          for (let k = sim.nodes.length - 1; k >= 0; k--) {
            if (Math.hypot(sim.nodes[k].x - m.x, sim.nodes[k].y - m.y) < m.r + 28) {
              triggered = true;
              break;
            }
          }
        }
        if (!triggered && sim.state === "BOSS" && sim.boss.active && Math.hypot(sim.boss.x - m.x, sim.boss.y - m.y) < 88) {
          triggered = true;
        }
        if (triggered) {
          sim._swapRemove(sim.orbitalMines, i);
          const blastR = prismBarrage ? m.blastR * 1.35 : m.blastR;
          sim.rings.push({ x: m.x, y: m.y, r: 12, maxR: blastR, color: prismBarrage ? "#FFD166" : "#4ECDC4", life: 0.85 });
          sim.spawnEmbers(m.x, m.y, 16, "#FFD166", 280);
          for (let k = sim.bullets.length - 1; k >= 0; k--) {
            if (Math.hypot(sim.bullets[k].x - m.x, sim.bullets[k].y - m.y) < blastR) {
              sim._swapRemove(sim.bullets, k);
            }
          }
          const mineDmg = prismBarrage ? 190 : 95;
          if (sim.state === "BOSS" && sim.boss.active) {
            sim.damageBoss(mineDmg);
            sim.addFloat(m.x, m.y - 16, prismBarrage ? "💎 稜鏡雷爆!" : "💣 地雷引爆!", "#FFD166", 14);
            if (!sim.isPlaying() || !sim.boss.active) break;
          } else if (sim.state === "ACT2" && sim.nodes.length > 0) {
            strikeEnemyWithTesla(sim, m.x, m.y, mineDmg, "#FFD166");
          }
        }
      }
    }

    // Fade Tesla lightning arcs
    if (sim.teslaArcs && sim.teslaArcs.length > 0) {
      for (let i = sim.teslaArcs.length - 1; i >= 0; i--) {
        sim.teslaArcs[i].life -= dt;
        if (sim.teslaArcs[i].life <= 0) sim._swapRemove(sim.teslaArcs, i);
      }
    }
  },

  onBeatBlast(sim, grade, beatPhase, blastCtx) {
    const preVentR = Number.isFinite(blastCtx?.preVentR) ? blastCtx.preVentR : sim.R;
    const preVentMult = Number.isFinite(blastCtx?.preVentMult) ? blastCtx.preVentMult : sim.getMultiplier();
    // blood_tempo disables streak healing as its drawback
    if (
      !sim.hasRelic("blood_tempo") &&
      grade === "PERFECT" &&
      sim.streak > 0 &&
      sim.streak % 3 === 0 &&
      sim.hp < sim.maxHp
    ) {
      sim.hp++;
      sim.addFloat(sim.mx, computeBlastFloatY(sim.my, sim.height, sim.touchInput, 22), "♥ 生命回復 +1", "#FF6B8A", 14);
    }

    // Room Mutator: 黃金餘燼 — double burst bonus on downbeat PERFECT
    if (grade === "PERFECT" && beatPhase?.isDownbeat && sim.roomMutator?.id === "treasure_surge") {
      sim.score += 120 * preVentMult;
      sim.spawnEmbers(sim.mx, sim.my, 18, "#FFD166", 340);
      sim.addFloat(sim.mx, computeBlastFloatY(sim.my, sim.height, sim.touchInput, 36), "✦ 黃金餘燼 +120", "#FFD166", 14);
    }

    // Relic: ⚡電弧鏈 — PERFECT chains lightning to enemy & clears nearby bullets
    if (grade === "PERFECT" && sim.hasRelic("tesla_arc")) {
      strikeEnemyWithTesla(sim, sim.mx, sim.my, 85 * (1 + preVentR * 0.6), "#9BF6FF");
      for (let i = sim.bullets.length - 1; i >= 0; i--) {
        if (Math.hypot(sim.bullets[i].x - sim.mx, sim.bullets[i].y - sim.my) < 96) {
          sim._swapRemove(sim.bullets, i);
        }
      }
      // Drawback: discharging arc genuinely scatters Kuramoto phases (-8% R)
      sim.scatterPhase(Math.max(0.12, sim.R - 0.08), true);
    }

    // Relic: 💎稜鏡裂 — PERFECT refracts bullets inside blast radius into homing prism strikes
    // (Leaves bullet removal to simulation.js so v1.17 Overdrive Counter still triggers intact)
    if (grade === "PERFECT" && sim.hasRelic("shatter_prism") && sim.isPlaying()) {
      const blastR = sim.getBlastRadius("PERFECT");
      let prisms = 0;
      for (let i = sim.bullets.length - 1; i >= 0; i--) {
        const b = sim.bullets[i];
        if (Math.hypot(b.x - sim.mx, b.y - sim.my) < blastR) {
          prisms++;
          sim.spawnEmbers(b.x, b.y, 4, "#FFD166", 200);
        }
      }
      if (prisms > 0) {
        strikeEnemyWithTesla(sim, sim.mx, sim.my, prisms * 42, "#FFD166");
        sim.addFloat(sim.mx, computeBlastFloatY(sim.my, sim.height, sim.touchInput, 22), `💎 稜鏡貫穿 ×${prisms}`, "#FFD166", 14);
      }
    }
  },

  onWallBounce(sim, particleIdx, speed) {
    // Synergy: 深淵彈射 (anti_grav + zero_damp) adds tangential kick on wall impact
    if (sim.hasRelic("anti_grav") && sim.hasRelic("zero_damp") && speed > 180) {
      const tx = -sim.pvy[particleIdx];
      const ty = sim.pvx[particleIdx];
      const len = Math.hypot(tx, ty) + 0.01;
      sim.pvx[particleIdx] += (tx / len) * 120;
      sim.pvy[particleIdx] += (ty / len) * 120;
    }

    // Relic: ⛓連鎖響 triggers wall echo shockwave
    if (!sim.hasRelic("echo_chain") || speed < 360 || sim._wallEchoCd > 0) return;
    sim._wallEchoCd = 0.25;
    const x = sim.px[particleIdx];
    const y = sim.py[particleIdx];
    const hasResonance = sim.hasRelic("zero_damp");
    const rad = hasResonance ? 145 : 90;

    sim.rings.push({ x, y, r: 10, maxR: rad, color: "#4ECDC4", life: 0.75 });
    sim.score += 12 * sim.getMultiplier();

    if (hasResonance) {
      for (let i = sim.bullets.length - 1; i >= 0; i--) {
        if (Math.hypot(sim.bullets[i].x - x, sim.bullets[i].y - y) < rad) {
          sim._swapRemove(sim.bullets, i);
        }
      }
    }

    // Synergy: 雷暴反應爐 (tesla_arc + echo_chain) chains lightning from every wall shockwave
    if (this.hasSynergy(sim, "storm_reactor")) {
      strikeEnemyWithTesla(sim, x, y, 48, "#9BF6FF");
    } else if (sim.state === "BOSS" && sim.boss.active) {
      if (Math.hypot(sim.boss.x - x, sim.boss.y - y) < rad + 60) {
        sim.damageBoss(hasResonance ? 34 : 20);
      }
    }
  },

  onAct1Complete(sim) {
    sim.openRelicDraft("ACT2");
  },

  onAct2Complete(sim) {
    sim.openRelicDraft("BOSS");
  },

  onBossDefeated(sim) {
    // Endless Loop escalation!
    sim.loopCount++;
    sim.score += 600 * sim.loopCount;
    sim.boss.maxHp = Math.round(4500 * Math.pow(1.35, sim.loopCount - 1));
    sim.boss.active = false;
    sim.boss.devourPending = false;
    sim.boss.devourTelegraphTimer = 0;
    sim.bossParry.active = false;
    sim.bossParry.timer = 0;
    sim.bossParry.pipsRemaining = 0;
    sim.uiShards = [];
    sim.bullets = [];
    if (sim.hp < sim.maxHp) sim.hp++;
    sim.emit("devour_telegraph", { active: false });
    sim.emit("devour_ui", { devoured: false });
    const owned = new Set(sim.relics.map((r) => r.id));
    const remaining = ROGUELITE_RELICS.filter((r) => !owned.has(r.id));
    if (remaining.length > 0) {
      sim.emit("banner", {
        tag: `第 ${sim.loopCount} 輪 · 難度升級`,
        quote: `頭目強化回歸（血量 ${sim.boss.maxHp}），選一個新能力迎戰！`,
      });
      sim.openRelicDraft("ACT2");
    } else {
      sim._pendingFullPoolLoop = {
        loopCount: sim.loopCount,
        bossMaxHp: sim.boss.maxHp,
      };
      sim.enterAct2();
      sim.applySafeResumeBridge();
    }
  },

  getHudSummary(sim) {
    syncSynergyCache(sim);
    const synCount = sim._synCount || 0;
    const synText = synCount > 0 ? ` · 聯動 ${synCount}` : "";
    const mutText = sim.roomMutator ? ` · 【${sim.roomMutator.name}】` : "";
    return `LOOP ${sim.loopCount}${mutText}${synText} · 連拍 ${sim.streak}`;
  },
};
