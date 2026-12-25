/**
 * DOM HUD, Relic Draft Modal, Act Banner, and End Screen controller.
 * Isolated from core simulation so core/simulation.js remains headless.
 */

export class HudController {
  constructor({ onStart, onToggleMute, onChooseRelic }) {
    this.onStart = onStart;
    this.onToggleMute = onToggleMute;
    this.onChooseRelic = onChooseRelic;

    this.el = {
      heartsWrap: document.getElementById("heartsWrap"),
      scoreVal: document.getElementById("scoreVal"),
      multVal: document.getElementById("multVal"),
      hudRelics: document.getElementById("hudRelics"),
      bossBarWrap: document.getElementById("bossBarWrap"),
      bossName: document.getElementById("bossName"),
      bossHpText: document.getElementById("bossHpText"),
      bossFill: document.getElementById("bossFill"),
      hudBottom: document.getElementById("hudBottom"),
      stageLabel: document.getElementById("stageLabel"),
      streakLabel: document.getElementById("streakLabel"),
      titleOverlay: document.getElementById("titleOverlay"),
      actBanner: document.getElementById("actBanner"),
      bannerTag: document.getElementById("bannerTag"),
      bannerQuote: document.getElementById("bannerQuote"),
      relicModal: document.getElementById("relicModal"),
      relicGrid: document.getElementById("relicGrid"),
      endModal: document.getElementById("endModal"),
      endCard: document.getElementById("endCard"),
      endTitle: document.getElementById("endTitle"),
      endQuote: document.getElementById("endQuote"),
      stScore: document.getElementById("stScore"),
      stPerf: document.getElementById("stPerf"),
      stTime: document.getElementById("stTime"),
      endSeed: document.getElementById("endSeed"),
      muteBtn: document.getElementById("muteBtn"),
      creditsBox: document.getElementById("creditsBox"),
    };

    this._bannerTimer = null;
    this._bindButtons();
  }

  _bindButtons() {
    document.getElementById("startBtn").addEventListener("click", () => this.onStart());
    document.getElementById("playAgainBtn").addEventListener("click", () => this.onStart());
    document.getElementById("restartBtn").addEventListener("click", () => this.onStart());
    this.el.muteBtn.addEventListener("click", () => {
      const muted = this.onToggleMute();
      this.el.muteBtn.textContent = muted ? "🔇 靜音" : "🔊 132 BPM";
    });
    document.getElementById("creditsBtn").addEventListener("click", () => {
      this.el.creditsBox.classList.toggle("open");
    });
  }

  onRunStarted() {
    document.body.classList.remove("show-cursor");
    this.el.titleOverlay.classList.add("hidden");
    this.el.endModal.classList.remove("open");
    this.el.relicModal.classList.remove("open");
    this.el.hudBottom.classList.remove("hidden");
  }

  setStageLabel(html) {
    this.el.stageLabel.innerHTML = html;
  }

  setDevouredUI(devoured) {
    ["hudHearts", "hudScore", "hudRelics", "bossBarWrap"].forEach((id) => {
      document.getElementById(id)?.classList.toggle("devoured", devoured);
    });
  }

  showBanner(tag, quote) {
    this.el.bannerTag.textContent = tag;
    this.el.bannerQuote.textContent = quote;
    this.el.actBanner.classList.add("show");
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => {
      this.el.actBanner.classList.remove("show");
    }, 2600);
  }

  openRelicDraft(options) {
    document.body.classList.add("show-cursor");
    this.el.relicGrid.innerHTML = "";
    options.forEach((rel) => {
      const card = document.createElement("button");
      card.className = "relic-card";
      card.innerHTML = `<div class="relic-badge">${rel.tag}</div><div class="relic-desc">${rel.desc}</div>`;
      card.addEventListener("click", () => {
        this.el.relicModal.classList.remove("open");
        document.body.classList.remove("show-cursor");
        this.onChooseRelic(rel.id);
      });
      this.el.relicGrid.appendChild(card);
    });
    this.el.relicModal.classList.add("open");
  }

  showEndScreen({ won, score, perfects, runTime, seed }) {
    document.body.classList.add("show-cursor");
    this.el.hudBottom.classList.add("hidden");
    this.el.endCard.classList.toggle("defeat", !won);
    this.el.endTitle.textContent = won ? "已弒神" : "遭同化";
    this.el.endTitle.style.color = won ? "#FFD166" : "#FF2A2A";
    this.el.endQuote.textContent = won
      ? "祂的句子斷了，現在輪你開口。"
      : "你的名字，已淪為祂的標點。";
    this.el.stScore.textContent = score;
    this.el.stPerf.textContent = perfects;
    const mins = Math.floor(runTime / 60);
    const secs = Math.floor(runTime % 60).toString().padStart(2, "0");
    this.el.stTime.textContent = `${mins}:${secs}`;
    this.el.endSeed.textContent = `132-BIT SEED // #${seed}`;
    this.el.endModal.classList.add("open");
  }

  updateLiveScore(sim) {
    this.el.scoreVal.textContent = Math.floor(sim.score);
    this.el.multVal.textContent = `×${sim.getMultiplier().toFixed(1)}`;
  }

  renderFull(sim) {
    this.el.heartsWrap.innerHTML = "";
    for (let i = 0; i < sim.maxHp; i++) {
      const sp = document.createElement("span");
      sp.className = "heart" + (i >= sim.hp ? " empty" : "");
      sp.textContent = "♥";
      this.el.heartsWrap.appendChild(sp);
    }

    this.updateLiveScore(sim);
    this.el.streakLabel.textContent = `連拍 ${sim.streak}`;

    if (sim.relics.length > 0) {
      this.el.hudRelics.style.display = "flex";
      this.el.hudRelics.innerHTML = sim.relics
        .map((r) => `<span class="relic-slot">${r.tag}</span>`)
        .join("");
    } else {
      this.el.hudRelics.style.display = "none";
    }

    if (sim.boss.active) {
      this.el.bossBarWrap.classList.add("show");
      const pRoman =
        sim.boss.phase === 1
          ? "I 黑曜金"
          : sim.boss.phase === 2
          ? "II 青裂"
          : "III 赤紅奇點";
      this.el.bossName.textContent = `《第132號偽神》 PHASE ${pRoman}`;
      this.el.bossHpText.textContent = `${Math.max(0, Math.ceil(sim.boss.hp))} / ${sim.boss.maxHp}`;
      this.el.bossFill.style.width = `${Math.max(0, (sim.boss.hp / sim.boss.maxHp) * 100)}%`;
    } else {
      this.el.bossBarWrap.classList.remove("show");
    }
  }
}
