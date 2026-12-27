/**
 * Hallucination Mode (夢魘幻覺 // HERESY-∞).
 * 10-Agent × 5-Round Synthesis Pluggable Rule Module (Zero-Dependency Pure ESM, <1.5ms/frame):
 * - #9 Micro-Jitter Polygraph (EMA mouse dx/dy & mobile gyro, 4-beat ZERO/PANIC windows, R×8 break)
 * - #7 128-frame Zero-GC Float32Array Ring Buffer (109-frame / 4-beat Phantom Cursor + 27-frame Dead Parry)
 * - #5 16×9 Float32Array Spore Grid (grows with jitter, harvests on ZERO/PERFECT, spawns spore bullets on overflow)
 * - #2 Time Debt State Machine (+4 borrowed beats, +10s fake clock jump, steady-hand 2× interest-free repayment)
 * - #8 Break Momentum Impulse (tension T -> rigid HUD impulse J knocking Boss & particles + glass decay)
 * - #1 Non-Euclidean Canvas Transform + #10 Recursive Abyss & 16×16 Luma Judgment Multiplier
 * - #4 Psychoacoustic Vacuum Silence + #3 Zero-Permission Shatter Popups + #6 Eye-Safe Occult Oracles
 */

import { N, computeBlastFloatY } from "../constants.js";

const RING_LEN = 128;
const RING_STRIDE = 4; // x, y, btn, jitter
const PHANTOM_LAG_FRAMES = 109; // ~4 beats at 132 BPM / 60Hz
const STILL_PARRY_FRAMES = 27; // ~1 beat at 132 BPM / 60Hz
const SPORE_COLS = 16;
const SPORE_ROWS = 9;

export const HallucinationRuleModule = {
  id: "hallucination",
  name: "夢魘幻覺",
  shortTag: "HERESY-∞",
  subtitle: "手抖測謊 · 4 拍幻影重播 · 畫面扭曲 · 借拍反擊（建議戴耳機）",
  allowsRelics: false,
  showCalibrationByDefault: false,

  onRunStart(sim) {
    sim.loopCount = 1;
    sim.maxHp = 5;
    sim.hp = 5;

    sim.hallucination = {
      // #9 Micro-Jitter Polygraph
      jitter: 0,
      jitterNorm: 0, // 0..1 clamped for audio/transform
      prevJitter: 0,
      stillFrames: 0,
      deadParry: false,
      polygraphActive: false,
      polygraphCmd: "ZERO", // "ZERO" | "PANIC"
      polygraphBeatsLeft: 0,
      polygraphPassFrames: 0,
      polygraphTotalFrames: 0,
      breakTimer: 0, // seconds of R×8 break remaining
      breaksLanded: 0,

      // #7 Zero-GC Ring Buffer (128 * 4 Float32Array)
      ring: new Float32Array(RING_LEN * RING_STRIDE),
      ringHead: 0,
      ringCount: 0,
      phantom: { active: false, x: sim.width * 0.5, y: sim.height * 0.5, btn: 0 },

      // #5 16×9 Spore Grid
      spores: new Float32Array(SPORE_COLS * SPORE_ROWS),
      sporeCols: SPORE_COLS,
      sporeRows: SPORE_ROWS,
      sporeBonusMult: 1.0,

      // #2 Time Debt
      debtBeats: 0,
      clockOffsetSec: 0,
      debtMult: 1.0,

      // #8 Break Momentum & Glass Wave
      tension: 0,
      glassWave: 0,
      glassTime: 0,

      // #10 16×16 Luma Judgment
      lumaRatio: 0,
      lumaMult: 1.0,
      invertCore: false,

      // #4 Vacuum Silence & #6 Oracle Text
      vacuumSilent: false,
      oracleText: "「132 BPM。別讓我看見你的手在抖。」",
      popupCount: 0,
      beatCounter: 0,
    };

    sim.emit("hallucination_oracle", {
      text: sim.hallucination.oracleText,
      mode: "idle",
      title: "HERESY-∞ // 測謊連線中",
    });
  },

  getTimingWindows() {
    return {
      perfectSec: 0.052,
      goodSec: 0.118,
    };
  },

  getPhysicsParams(sim) {
    const h = sim.hallucination;
    const damp = h && h.breakTimer > 0 ? 0.96 : 0.935;
    return {
      damp,
      wallBounce: 0.82,
      centerPull: 26,
      haloRadius: 150,
      blastCd: 0.13,
      overSyncThreshold: 0.96,
      bulletSpeedScale: h && h.debtBeats > 0 ? 1.18 : 1.05,
    };
  },

  getRelicPool() {
    return [];
  },

  getActiveSynergies(sim) {
    const h = sim.hallucination;
    if (!h) return [];
    const list = [];
    if (h.breakTimer > 0) {
      list.push({ id: "polygraph_break", name: "測謊破防 R×8" });
    }
    if (h.deadParry) {
      list.push({ id: "dead_parry", name: "屍體彈反" });
    }
    if (h.debtBeats > 0) {
      list.push({ id: "time_debt", name: `時間欠條 -${h.debtBeats}拍` });
    }
    if (h.invertCore) {
      list.push({ id: "luma_invert", name: "白度審判" });
    }
    return list;
  },

  getExtraMultiplier(sim) {
    const h = sim.hallucination;
    if (!h) return 1.0;
    const breakBoost = h.breakTimer > 0 ? 4.0 : 1.0;
    return breakBoost * h.lumaMult * h.sporeBonusMult;
  },

  computeBlastPower(sim, grade, basePower) {
    const h = sim.hallucination;
    if (!h) return basePower;
    let power = basePower * h.lumaMult * h.sporeBonusMult;
    if (h.breakTimer > 0) power *= 2.4;
    if (grade === "PERFECT" && h.debtBeats > 0) power *= h.debtMult;
    return power;
  },

  onStep(sim, dt) {
    const h = sim.hallucination;
    if (!h || !sim.isPlaying()) return;

    // 1. #9 EMA Micro-Jitter Sampling (pointer delta or mobile gyro)
    const rawPointerDelta = Math.hypot(sim.mx - sim.prevMx, sim.my - sim.prevMy);
    const rawSample = Math.max(rawPointerDelta, (sim.gyroJitter || 0) * 2.0);
    h.prevJitter = h.jitter;
    h.jitter = h.jitter * 0.72 + rawSample * 0.28;
    h.jitterNorm = Math.min(1, h.jitter / 18);

    // 2. #8 Glass Tension & Wave Decay
    const dJ = Math.max(0, h.jitter - h.prevJitter);
    h.tension = Math.max(0, Math.min(1, h.tension + dJ * 0.08 - 0.32 * dt));
    if (h.glassWave > 0.005) {
      h.glassTime += dt;
      h.glassWave = Math.max(0, h.tension * Math.exp(-12 * h.glassTime));
    }

    // 3. #7 Zero-GC Ring Buffer write + 109-frame (4-beat) Phantom Cursor read
    const base = h.ringHead * RING_STRIDE;
    h.ring[base] = sim.mx;
    h.ring[base + 1] = sim.my;
    h.ring[base + 2] = sim.tetherDown ? 1 : 0;
    h.ring[base + 3] = h.jitter;
    h.ringHead = (h.ringHead + 1) % RING_LEN;
    if (h.ringCount < RING_LEN) h.ringCount++;

    if (h.ringCount >= PHANTOM_LAG_FRAMES) {
      const readIdx = (h.ringHead - PHANTOM_LAG_FRAMES + RING_LEN) % RING_LEN;
      const rBase = readIdx * RING_STRIDE;
      h.phantom.active = true;
      h.phantom.x = h.ring[rBase];
      h.phantom.y = h.ring[rBase + 1];
      h.phantom.btn = h.ring[rBase + 2];

      // Phantom cursor autonomously pulls particles when it was tethering 4 beats ago
      if (h.phantom.btn > 0) {
        for (let i = 0; i < N; i += 2) {
          const dx = h.phantom.x - sim.px[i];
          const dy = h.phantom.y - sim.py[i];
          if (dx * dx + dy * dy >= 16900) continue;
          const d = Math.hypot(dx, dy) + 1;
          if (d < 130) {
            const pull = (1 - d / 130) * 650 * dt;
            sim.pvx[i] += (dx / d) * pull - (dy / d) * pull * 0.4;
            sim.pvy[i] += (dy / d) * pull + (dx / d) * pull * 0.4;
          }
        }
      }
    }

    // 4. #7 Stillness Counter -> 27 frames (~1 beat) triggers Dead Parry & #4 Vacuum Silence
    if (h.jitter < 0.5 && !sim.tetherDown) {
      h.stillFrames++;
    } else {
      h.stillFrames = 0;
    }
    const wasDeadParry = h.deadParry;
    h.deadParry = h.stillFrames >= STILL_PARRY_FRAMES;
    h.vacuumSilent = h.deadParry || (h.polygraphActive && h.polygraphCmd === "ZERO" && h.jitter <= 0.8);
    if (h.deadParry && !wasDeadParry) {
      this._harvestSpores(sim, "靜止收割");
      sim.emit("hud_dirty");
    }

    // 5. #9 Polygraph 4-beat Window Frame Evaluation
    if (h.polygraphActive) {
      h.polygraphTotalFrames++;
      const ok =
        h.polygraphCmd === "ZERO"
          ? h.jitter <= 0.8
          : h.jitter >= 3.0 && h.jitter <= 18.0;
      if (ok) h.polygraphPassFrames++;
    }

    if (h.breakTimer > 0) {
      h.breakTimer = Math.max(0, h.breakTimer - dt);
      if (h.breakTimer === 0) {
        sim.emit("hud_dirty");
      }
    }
    h.sporeBonusMult = Math.max(1.0, h.sporeBonusMult - 0.12 * dt);
  },

  onBeatTick(sim, beatIndex) {
    const h = sim.hallucination;
    if (!h || !sim.isPlaying()) return;
    h.beatCounter++;

    // #5 Spore Grid Growth at pointer cell
    const col = Math.max(0, Math.min(SPORE_COLS - 1, Math.floor((sim.mx / Math.max(1, sim.width)) * SPORE_COLS)));
    const row = Math.max(0, Math.min(SPORE_ROWS - 1, Math.floor((sim.my / Math.max(1, sim.height)) * SPORE_ROWS)));
    const idx = row * SPORE_COLS + col;
    h.spores[idx] += 0.08 + h.jitterNorm * 0.34;
    if (h.spores[idx] >= 1.0) {
      h.spores[idx] = 0;
      const sx = ((col + 0.5) / SPORE_COLS) * sim.width;
      const sy = ((row + 0.5) / SPORE_ROWS) * sim.height;
      const a = Math.atan2(sim.my - sy, sim.mx - sx);
      sim._spawnBulletSafe(sx, sy, Math.cos(a) * 195, Math.sin(a) * 195, 6, "#FF3B6B");
    }

    // #3 Zero-permission DOM Tremor Popup & Title update when trembling
    if (h.jitter > 1.2 && h.polygraphActive && h.polygraphCmd === "ZERO") {
      h.popupCount = Math.min(4, h.popupCount + 1);
      sim.emit("hallucination_popup", {
        action: "spawn",
        jitterPx: Number(h.jitter.toFixed(1)),
        count: h.popupCount,
      });
    }

    // #9 Polygraph Window Lifecycle (triggers every 16 beats, lasts 4 beats)
    if (h.polygraphActive) {
      h.polygraphBeatsLeft--;
      if (h.polygraphBeatsLeft <= 0) {
        this._resolvePolygraph(sim);
      }
    } else if (h.beatCounter >= 8 && h.beatCounter % 16 === 0) {
      h.polygraphActive = true;
      h.polygraphCmd = Math.floor(h.beatCounter / 16) % 2 === 1 ? "ZERO" : "PANIC";
      h.polygraphBeatsLeft = 4;
      h.polygraphPassFrames = 0;
      h.polygraphTotalFrames = 0;
      const msg =
        h.polygraphCmd === "ZERO"
          ? "【測謊：歸零裝死】4 拍內放手靜止（≤0.8px）！"
          : "【測謊：故意裝慌】4 拍內保持微幅晃動（3–18px）！";
      h.oracleText = msg;
      sim.emit("hallucination_oracle", {
        text: msg,
        mode: h.polygraphCmd === "ZERO" ? "zero" : "panic",
        title: h.polygraphCmd === "ZERO" ? "⚠ 抓到你在呼吸 // 歸零裝死" : "⚠ 脈搏異常 // 故意裝慌",
      });
      sim.addFloat(sim.width * 0.5, sim.height * 0.22, msg, "#FF4D6D", 16);
    }
  },

  _resolvePolygraph(sim) {
    const h = sim.hallucination;
    h.polygraphActive = false;
    const ratio = h.polygraphTotalFrames > 0 ? h.polygraphPassFrames / h.polygraphTotalFrames : 0;

    if (ratio >= 0.55) {
      // SUCCESS: #9 R×8 Break + #8 Momentum Impulse + #3 Shatter Popups
      h.breaksLanded++;
      h.breakTimer = 3.64; // 2 bars at 132 BPM
      h.glassWave = Math.max(0.4, h.tension);
      h.glassTime = 0;
      h.popupCount = 0;

      const impulse = 220 + 480 * h.tension * h.tension;
      const cx = sim.boss.active ? sim.boss.x : sim.width * 0.5;
      const cy = sim.boss.active ? sim.boss.y : sim.height * 0.5;
      for (let i = 0; i < N; i++) {
        const dx = sim.px[i] - cx;
        const dy = sim.py[i] - cy;
        const d = Math.hypot(dx, dy) + 1;
        sim.pvx[i] += (dx / d) * impulse;
        sim.pvy[i] += (dy / d) * impulse;
      }

      sim.score += Math.round(320 * (1 + sim.R * 8));
      sim.hitstop = 0.065;
      sim.shake = 18;
      if (sim.boss.active) {
        sim.damageBoss(Math.round(360 + impulse * 0.6));
      }
      this._harvestSpores(sim, "破防收割");

      const oracle = "「脈搏歸零，祭儀成立。」（R×8 破防！）";
      h.oracleText = oracle;
      sim.emit("hallucination_popup", { action: "shatter" });
      sim.emit("hallucination_oracle", {
        text: oracle,
        mode: "break",
        title: "HERESY-∞ // 祭儀成立 R×8",
      });
      sim.emit("sound", { name: "perfectBlast" });
      sim.addFloat(sim.mx, computeBlastFloatY(sim.my, sim.height, sim.touchInput, 12), "★ 測謊反殺 R×8！", "#00FFD1", 22);
      sim.emit("hud_dirty");
    } else {
      // FAIL: 2× penalty + R reset + #6 Occult Oracle
      const oracle = `「抖了 ${h.jitter.toFixed(1)}px。上個夢你也在這拍說謊。」`;
      h.oracleText = oracle;
      sim.scatterPhase(0.15, true);
      sim.emit("hallucination_oracle", {
        text: oracle,
        mode: "fail",
        title: `抖了 ${h.jitter.toFixed(1)}px — 抓到你在呼吸`,
      });
      const hpBefore = sim.hp;
      sim.hurtPlayer(oracle);
      if (sim.hp < hpBefore && sim.hp > 1) {
        sim.hp--;
        sim.emit("hud_dirty");
      }
    }
  },

  _harvestSpores(sim, label) {
    const h = sim.hallucination;
    if (!h) return 0;
    let total = 0;
    for (let i = 0; i < h.spores.length; i++) {
      total += h.spores[i];
      h.spores[i] = 0;
    }
    if (total > 0.35) {
      const gain = Math.min(1.5, total * 0.25);
      h.sporeBonusMult = Math.min(2.5, h.sporeBonusMult + gain);
      sim.score += Math.round(total * 45);
      sim.addFloat(sim.mx, computeBlastFloatY(sim.my, sim.height, sim.touchInput, 22), `${label} ×${h.sporeBonusMult.toFixed(2)}`, "#FF6B8A", 14);
    }
    return total;
  },

  borrowTimeDebt(sim) {
    const h = sim.hallucination;
    if (!h || !sim.isPlaying()) return false;
    h.debtBeats += 4;
    h.clockOffsetSec += 10;
    h.debtMult = Math.min(5.0, h.debtMult + 1.2);
    const oracle = `「已預支 4 拍壽命（時鐘 +${h.clockOffsetSec}s）。」`;
    h.oracleText = oracle;
    sim.emit("hallucination_oracle", {
      text: oracle,
      mode: "debt",
      title: `時間欠條 +${h.clockOffsetSec}s // -${h.debtBeats}拍`,
    });
    sim.addFloat(sim.mx, computeBlastFloatY(sim.my, sim.height, sim.touchInput, 18), `⏳ 借拍 +4（×${h.debtMult.toFixed(1)}）`, "#FFD166", 16);
    sim.emit("hud_dirty");
    return true;
  },

  onBeatBlast(sim, grade, _beatPhase, blastCtx) {
    const preVentR = Number.isFinite(blastCtx?.preVentR) ? blastCtx.preVentR : sim.R;
    const h = sim.hallucination;
    if (!h) return;

    if (grade === "PERFECT") {
      this._harvestSpores(sim, "強拍收割");
      if (h.debtBeats > 0) {
        // Steady hand (<0.5px) repays 2 beats interest-free; shaky repays 1 + interest
        const steady = h.jitter < 0.5;
        const pay = steady ? 2 : 1;
        h.debtBeats = Math.max(0, h.debtBeats - pay);
        h.clockOffsetSec = Math.max(0, h.clockOffsetSec - pay * 2.5);
        if (!steady) h.debtMult = Math.min(5.0, h.debtMult + 0.25);

        if (h.debtBeats === 0) {
          const burst = Math.round(h.debtMult * Math.max(0.3, preVentR) * 420);
          sim.score += burst;
          if (sim.boss.active) sim.damageBoss(burst);
          h.debtMult = 1.0;
          h.clockOffsetSec = 0;
          sim.addFloat(sim.mx, computeBlastFloatY(sim.my, sim.height, sim.touchInput, 26), `⏳ 欠條清償核爆 +${burst}！`, "#FFD166", 20);
          sim.emit("hallucination_oracle", {
            text: "「時間已歸還，你從 10 秒前活下來了。」",
            mode: "break",
            title: "HERESY-∞ // 時間清償",
          });
        }
        sim.emit("hud_dirty");
      }
    }
  },

  onBulletHit(sim, bullet) {
    const h = sim.hallucination;
    if (h && h.deadParry) {
      // #7 Dead Parry: auto-parry bullets when completely motionless
      const safeCap = Math.min(0.95, sim.getPhysicsParams().overSyncThreshold - 0.04);
      if (sim.R < safeCap) {
        const alpha = Math.min(0.24, (safeCap - sim.R) / Math.max(0.25, 1 - sim.R));
        sim.alignPhase(alpha, safeCap, true);
      }
      sim.score += 90;
      sim.spawnEmbers(bullet.x, bullet.y, 16, "#00FFD1", 280);
      sim.addFloat(bullet.x, computeBlastFloatY(bullet.y, sim.height, sim.touchInput, 0), "屍體彈反！", "#00FFD1", 15);
      sim.emit("sound", { name: "goodBlast" });
      return true;
    }
    return false;
  },

  onWallBounce() {},

  onAct1Complete(sim) {
    sim.enterAct2();
  },

  onAct2Complete(sim) {
    sim.enterBoss();
  },

  onBossDefeated(sim) {
    sim.triggerExecution();
  },

  getHudSummary(sim) {
    const h = sim.hallucination;
    if (!h) return "HERESY-∞";
    const poly = h.polygraphActive ? ` · 測謊:${h.polygraphCmd}(${h.polygraphBeatsLeft})` : "";
    const debt = h.debtBeats > 0 ? ` · 欠${h.debtBeats}拍` : "";
    return `HERESY-∞ · 抖動 ${h.jitter.toFixed(1)}px${poly}${debt}`;
  },
};
