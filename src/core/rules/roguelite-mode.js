/**
 * Endless Roguelite Mode (輪迴肉鴿).
 * Enforces the 3 True Zero-Grind Roguelite Principles:
 * 1. Rewrite physical / arena boundary conditions (no flat stat bloat).
 * 2. Equivalent drawback on every relic.
 * 3. Multiplicative synergies between relics + Endless Loop escalation.
 */

export const ROGUELITE_RELICS = Object.freeze([
  {
    id: "zero_damp",
    tag: "❄零阻尼",
    desc: "【改寫邊界】阻尼降至 0.992、撞牆彈性 0.94；【代價】粒子極難剎車減速。",
  },
  {
    id: "anti_grav",
    tag: "⟲反重力",
    desc: "【改寫邊界】培養皿中心改為外推斥力場；【代價】自身引力環縮至 115px。",
  },
  {
    id: "blood_tempo",
    tag: "🩸血拍契",
    desc: "【改寫邊界】PERFECT 爆破傷害 ×2.2；【代價】最大聖心鎖定為 3 且禁用連拍回血。",
  },
  {
    id: "echo_chain",
    tag: "⛓連鎖響",
    desc: "【改寫邊界】高速粒子撞牆自動釋放回響波傷敵；【代價】反拍冷卻延長至 0.22s。",
  },
  {
    id: "glass_sync",
    tag: "◈玻璃調",
    desc: "【改寫邊界】R > 0.72 時全傷害 ×1.8；【代價】同調過載衝擊門檻降至 R ≥ 0.90。",
  },
  {
    id: "devour_overdrive",
    tag: "🦷噬界載",
    desc: "【改寫邊界】UI 裝甲碎片撞擊頭目傷害 ×2.0；【代價】頭目彈幕速度提升 1.25×。",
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
]);

export const RogueliteRuleModule = {
  id: "roguelite",
  name: "輪迴肉鴿",
  shortTag: "ROGUELITE",
  subtitle: "改寫物理邊界 × 等價代價 × 遺物乘法聯動 · 無盡輪迴",
  allowsRelics: true,
  showCalibrationByDefault: false,

  onRunStart(sim) {
    sim.loopCount = 1;
    sim.maxHp = 5;
    sim.hp = 5;
    sim._wallEchoCd = 0;
  },

  onRelicAcquired(sim, relicId) {
    if (relicId === "blood_tempo") {
      sim.maxHp = 3;
      sim.hp = Math.min(sim.hp, 3);
    }
    const synergies = this.getActiveSynergies(sim);
    if (synergies.length > 0) {
      const latest = synergies[synergies.length - 1];
      sim.emit("banner", {
        tag: `SYNERGY // ${latest.name}`,
        quote: latest.desc,
      });
    }
  },

  getTimingWindows() {
    return {
      perfectSec: 0.056,
      goodSec: 0.125,
    };
  },

  getPhysicsParams(sim) {
    const loopSpeed = 1 + (sim.loopCount - 1) * 0.08;
    const overdrive = sim.hasRelic("devour_overdrive") ? 1.25 : 1.0;
    return {
      damp: sim.hasRelic("zero_damp") ? 0.992 : 0.92,
      wallBounce: sim.hasRelic("zero_damp") ? 0.94 : 0.72,
      centerPull: sim.hasRelic("anti_grav") ? -42 : 28,
      haloRadius: sim.hasRelic("anti_grav") ? 115 : 140,
      blastCd: sim.hasRelic("echo_chain") ? 0.22 : 0.14,
      overSyncThreshold: sim.hasRelic("glass_sync") ? 0.90 : 0.985,
      bulletSpeedScale: loopSpeed * overdrive,
    };
  },

  getRelicPool() {
    return ROGUELITE_RELICS;
  },

  getActiveSynergies(sim) {
    return ROGUELITE_SYNERGIES.filter((syn) => syn.requires.every((id) => sim.hasRelic(id)));
  },

  hasSynergy(sim, synId) {
    const syn = ROGUELITE_SYNERGIES.find((s) => s.id === synId);
    return Boolean(syn && syn.requires.every((id) => sim.hasRelic(id)));
  },

  computeBlastPower(sim, grade, basePower) {
    let power = basePower;
    if (grade === "PERFECT" && sim.hasRelic("blood_tempo")) {
      power *= 2.2;
    }
    if (sim.hasRelic("glass_sync") && sim.R > 0.72) {
      power *= 1.8;
    }
    // Multiplicative Synergy: 血色臨界 (blood_tempo + glass_sync)
    if (grade === "PERFECT" && sim.R > 0.72 && this.hasSynergy(sim, "crimson_threshold")) {
      power *= 1.5;
      sim.addFloat(sim.mx, sim.my - 52, "【血色臨界】×1.5!", "#FF4D6D", 15);
    }
    return power;
  },

  onBeatBlast(sim, grade) {
    // blood_tempo disables streak healing as its drawback
    if (
      !sim.hasRelic("blood_tempo") &&
      grade === "PERFECT" &&
      sim.streak > 0 &&
      sim.streak % 3 === 0 &&
      sim.hp < sim.maxHp
    ) {
      sim.hp++;
      sim.addFloat(sim.mx, sim.my - 48, "♥ 聖心回復 +1", "#FF6B8A", 14);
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

    if (sim.state === "BOSS" && sim.boss.active) {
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
    sim.emit("banner", {
      tag: `LOOP ${sim.loopCount} // 輪迴升階`,
      quote: `偽神重鑄（HP ${sim.boss.maxHp}），挑選下一件異端遺物！`,
    });
    const owned = new Set(sim.relics.map((r) => r.id));
    const remaining = ROGUELITE_RELICS.filter((r) => !owned.has(r.id));
    if (remaining.length > 0) {
      sim.openRelicDraft("ACT2");
    } else {
      sim.enterAct2();
    }
  },

  getHudSummary(sim) {
    const synCount = this.getActiveSynergies(sim).length;
    const synText = synCount > 0 ? ` · 聯動 ${synCount}` : "";
    return `LOOP ${sim.loopCount}${synText} · 連拍 ${sim.streak}`;
  },
};
