/**
 * Dream 2.0 — Arcade Hub Controller
 * Renders the responsive cartridge shelf, global toggles (audio, eye-care comfort,
 * cross-device save code), lazy cartridge launcher, and isolated Legacy Vault.
 */

import { AudioEngine } from "../core/audio-engine.js";
import {
  loadState,
  updateSettings,
  exportSaveCode,
  importSaveCode,
} from "../core/storage.js";
import { GAME_REGISTRY, getCartridgeById } from "../games/registry.js";

const audio = new AudioEngine();
let appState = loadState();
let activeDestroy = null;

const hubView = document.getElementById("hubView");
const stageView = document.getElementById("stageView");
const featuredGrid = document.getElementById("featuredGrid");
const legacyGrid = document.getElementById("legacyGrid");
const muteBtn = document.getElementById("muteBtn");
const comfortBtn = document.getElementById("comfortBtn");
const saveCodeBtn = document.getElementById("saveCodeBtn");
const modalBackdrop = document.getElementById("modalBackdrop");
const exportCodeInput = document.getElementById("exportCodeInput");
const importCodeInput = document.getElementById("importCodeInput");
const copyCodeBtn = document.getElementById("copyCodeBtn");
const applyCodeBtn = document.getElementById("applyCodeBtn");
const closeModalBtn = document.getElementById("closeModalBtn");
const modalStatus = document.getElementById("modalStatus");

function syncSettingsUI() {
  audio.setMuted(appState.settings.muted);
  document.body.classList.toggle("comfort", appState.settings.comfortMode);
  muteBtn.textContent = appState.settings.muted ? "🔇 靜音中" : "🔊 音效開";
  muteBtn.setAttribute("aria-pressed", String(appState.settings.muted));
  comfortBtn.textContent = appState.settings.comfortMode ? "👁 護眼開" : "👁 護眼";
  comfortBtn.setAttribute("aria-pressed", String(appState.settings.comfortMode));
}

function renderCartridgeCard(game) {
  const rec = appState.records[game.id];
  const scoreMeta =
    game.status === "playable"
      ? rec
        ? `最高 ${rec.bestScore.toLocaleString()} · ${rec.bestRank} 級 · ${rec.plays} 場`
        : "尚無紀錄 · 點擊開玩"
      : game.status === "legacy"
        ? "獨立封存環境 · 完整保留 v1.60"
        : "開發排程中 · 敬請期待";

  const isDisabled = game.status === "coming-soon";
  const ctaLabel =
    game.status === "playable"
      ? "立即開玩"
      : game.status === "legacy"
        ? "開啟舊作"
        : "即將登場";

  return `
    <article class="cart-card ${game.status}" style="--card-accent:${game.accent}; --card-sec:${game.secondary}">
      <div class="cart-header">
        <div class="cart-icon" aria-hidden="true">${game.icon}</div>
        <div class="cart-meta">
          <span class="cart-badge">${game.badge}</span>
          <span class="cart-cat">${game.category}</span>
        </div>
      </div>
      <h3 class="cart-title">${game.title}</h3>
      <div class="cart-en">${game.enTitle}</div>
      <p class="cart-tagline">${game.tagline}</p>
      <div class="cart-footer">
        <span class="cart-record">${scoreMeta}</span>
        <button class="cart-btn" data-launch="${game.id}" ${isDisabled ? "disabled" : ""}>${ctaLabel}</button>
      </div>
    </article>
  `;
}

function renderHub() {
  appState = loadState();
  const mainGames = GAME_REGISTRY.filter((g) => g.status !== "legacy");
  const legacyGames = GAME_REGISTRY.filter((g) => g.status === "legacy");

  featuredGrid.innerHTML = mainGames.map(renderCartridgeCard).join("");
  legacyGrid.innerHTML = legacyGames.map(renderCartridgeCard).join("");

  document.querySelectorAll("[data-launch]").forEach((btn) => {
    btn.addEventListener("click", () => {
      launchGame(btn.dataset.launch);
    });
  });
}

async function launchGame(gameId) {
  const game = getCartridgeById(gameId);
  if (!game || game.status === "coming-soon") return;

  audio.unlock();
  audio.playUiClick(740);

  if (activeDestroy) {
    activeDestroy();
    activeDestroy = null;
  }

  hubView.classList.add("hidden");
  stageView.classList.remove("hidden");

  if (game.status === "legacy" && game.legacyUrl) {
    stageView.className = "stage-view legacy-stage";
    stageView.innerHTML = `
      <div class="legacy-bar">
        <button class="pill-btn" id="legacyBackBtn">← 返回 Dream 2.0 大廳</button>
        <span class="legacy-title">${game.title} · ${game.enTitle}</span>
      </div>
      <iframe class="legacy-frame" src="${game.legacyUrl}" title="${game.title}" allow="autoplay"></iframe>
    `;
    const back = stageView.querySelector("#legacyBackBtn");
    const exitLegacy = () => {
      audio.playUiClick(520);
      stageView.innerHTML = "";
      stageView.classList.add("hidden");
      hubView.classList.remove("hidden");
      renderHub();
    };
    back.addEventListener("click", exitLegacy);
    activeDestroy = () => {
      stageView.innerHTML = "";
    };
    return;
  }

  if (typeof game.load === "function") {
    const mountFn = await game.load();
    activeDestroy = mountFn(stageView, {
      audio,
      getSettings: () => appState.settings,
      onScoreSaved: () => {
        appState = loadState();
      },
      onExit: () => {
        if (activeDestroy) {
          activeDestroy();
          activeDestroy = null;
        }
        stageView.classList.add("hidden");
        hubView.classList.remove("hidden");
        renderHub();
      },
    });
  }
}

muteBtn.addEventListener("click", () => {
  audio.unlock();
  appState.settings = updateSettings({ muted: !appState.settings.muted });
  syncSettingsUI();
  if (!appState.settings.muted) audio.playUiClick(700);
});

comfortBtn.addEventListener("click", () => {
  audio.unlock();
  audio.playUiClick(620);
  appState.settings = updateSettings({ comfortMode: !appState.settings.comfortMode });
  syncSettingsUI();
});

saveCodeBtn.addEventListener("click", () => {
  audio.unlock();
  audio.playUiClick(680);
  exportCodeInput.value = exportSaveCode();
  importCodeInput.value = "";
  modalStatus.textContent = "";
  modalBackdrop.classList.remove("hidden");
});

closeModalBtn.addEventListener("click", () => {
  modalBackdrop.classList.add("hidden");
});

modalBackdrop.addEventListener("click", (e) => {
  if (e.target === modalBackdrop) modalBackdrop.classList.add("hidden");
});

copyCodeBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(exportCodeInput.value);
    modalStatus.textContent = "已複製存檔碼，貼到另一台裝置即可還原進度！";
  } catch {
    exportCodeInput.select();
    modalStatus.textContent = "請手動複製上方存檔碼。";
  }
});

applyCodeBtn.addEventListener("click", () => {
  const res = importSaveCode(importCodeInput.value);
  if (res.ok) {
    appState = res.state;
    syncSettingsUI();
    renderHub();
    exportCodeInput.value = exportSaveCode();
    modalStatus.textContent = "進度已成功匯入！";
  } else {
    modalStatus.textContent = res.error || "匯入失敗";
  }
});

if (
  "serviceWorker" in navigator &&
  window.self === window.top &&
  (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")
) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

syncSettingsUI();
renderHub();
