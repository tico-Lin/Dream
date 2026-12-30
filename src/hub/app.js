/**
 * Dream 2.0 — Arcade Hub Controller (v2.72.0)
 * Renders the responsive cartridge shelf with Daily Seed Challenge, 1-3 star hub progress,
 * 5-quadrant filtering, instant search, favorites pinning, random pick, global toggles
 * (audio, eye-care comfort, cross-device save code), whole-card tap launch, quick-resume,
 * in-game non-intrusive mute/comfort capsule, visibility audio lifecycle, and Legacy Vault.
 */

import { AudioEngine } from "../core/audio-engine.js";
import {
  loadState,
  updateSettings,
  toggleFavorite,
  getLocalDateKey,
  dayDiffBetweenKeys,
  computeDailyChallenge,
  computeCartridgeStars,
  computeHubStarSummary,
  recordDailyCompletion,
  exportSaveCode,
  importSaveCode,
  resolveInitialComfortMode,
} from "../core/storage.js";
import { CATEGORY_QUADRANTS, GAME_REGISTRY, getCartridgeById } from "../games/registry.js";

const audio = new AudioEngine();
let appState = loadState();
let activeDestroy = null;
let launchSeq = 0;
let toastTimer = 0;
let lastLaunchedGameId = null;
let activeFilter = "all";
let searchQuery = "";
let lastRandomId = null;
let activeDailyContext = null;

const FILTER_ORDER = ["街機反應", "邏輯益智", "物理彈射", "策略對弈", "節奏音樂"].filter((q) =>
  CATEGORY_QUADRANTS.includes(q)
);

const hubView = document.getElementById("hubView");
const stageView = document.getElementById("stageView");
const stageQuickControls = document.getElementById("stageQuickControls");
const stageMuteBtn = document.getElementById("stageMuteBtn");
const stageComfortBtn = document.getElementById("stageComfortBtn");
const dailyBanner = document.getElementById("dailyBanner");
const dailyTag = document.getElementById("dailyTag");
const dailyTitle = document.getElementById("dailyTitle");
const dailyMeta = document.getElementById("dailyMeta");
const dailyPlayBtn = document.getElementById("dailyPlayBtn");
const hubStarBar = document.getElementById("hubStarBar");
const featuredGrid = document.getElementById("featuredGrid");
const featuredCount = document.getElementById("featuredCount");
const hubFilterBar = document.getElementById("hubFilterBar");
const hubSearchInput = document.getElementById("hubSearchInput");
const hubSearchClear = document.getElementById("hubSearchClear");
const randomPlayBtn = document.getElementById("randomPlayBtn");
const legacyGrid = document.getElementById("legacyGrid");
const quickResumeBtn = document.getElementById("quickResumeBtn");
const hubToast = document.getElementById("hubToast");
const muteBtn = document.getElementById("muteBtn");
const comfortBtn = document.getElementById("comfortBtn");
const saveCodeBtn = document.getElementById("saveCodeBtn");
const modalBackdrop = document.getElementById("modalBackdrop");
const exportCodeInput = document.getElementById("exportCodeInput");
const importCodeInput = document.getElementById("importCodeInput");
const copyCodeBtn = document.getElementById("copyCodeBtn");
const mergeCodeBtn = document.getElementById("mergeCodeBtn");
const applyCodeBtn = document.getElementById("applyCodeBtn");
const closeModalBtn = document.getElementById("closeModalBtn");
const modalStatus = document.getElementById("modalStatus");

function showToast(msg) {
  if (!hubToast) return;
  hubToast.textContent = msg;
  hubToast.classList.remove("hidden");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    hubToast.classList.add("hidden");
  }, 3600);
}

function initSystemAccessibility() {
  const prefersReduced =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const resolved = resolveInitialComfortMode(appState.settings, prefersReduced);
  if (!appState.settings.comfortInitialized && resolved) {
    appState.settings = updateSettings({ comfortMode: true, comfortInitialized: true });
  }
}

function syncSettingsUI() {
  const { muted, comfortMode } = appState.settings;
  audio.setMuted(muted);
  audio.setComfortMode(comfortMode);
  document.body.classList.toggle("comfort", comfortMode);

  muteBtn.textContent = muted ? "🔇 靜音中" : "🔊 音效開";
  muteBtn.setAttribute("aria-pressed", String(muted));
  comfortBtn.textContent = comfortMode ? "👁 護眼開" : "👁 護眼";
  comfortBtn.setAttribute("aria-pressed", String(comfortMode));

  if (stageMuteBtn) {
    stageMuteBtn.textContent = muted ? "🔇" : "🔊";
    stageMuteBtn.setAttribute("aria-pressed", String(muted));
    stageMuteBtn.title = muted ? "靜音中（點此開啟音效）" : "音效開（點此靜音）";
  }
  if (stageComfortBtn) {
    stageComfortBtn.textContent = comfortMode ? "🛡" : "👁";
    stageComfortBtn.setAttribute("aria-pressed", String(comfortMode));
    stageComfortBtn.title = comfortMode ? "護眼模式：開（點此關閉）" : "護眼模式：關（點此開啟）";
  }
}

function syncQuickResumeUI() {
  if (!quickResumeBtn) return;
  const lastId = appState.settings.lastPlayedId;
  const lastGame = lastId ? getCartridgeById(lastId) : null;
  if (lastGame && lastGame.status === "playable") {
    quickResumeBtn.textContent = `▶ 繼續：${lastGame.title}`;
    quickResumeBtn.dataset.launch = lastGame.id;
    quickResumeBtn.classList.remove("hidden");
  } else {
    quickResumeBtn.classList.add("hidden");
  }
}

function renderDailyBanner() {
  if (!dailyBanner) return;
  const playableGames = GAME_REGISTRY.filter((g) => g.status === "playable");
  const todayKey = getLocalDateKey();
  const daily = computeDailyChallenge(todayKey, playableGames);
  const dailyState = appState.daily || { lastDate: null, streak: 0, bestStreak: 0, totalCompleted: 0 };
  const completedToday = dailyState.lastDate === todayKey;
  const diff = dailyState.lastDate ? dayDiffBetweenKeys(dailyState.lastDate, todayKey) : null;
  const liveStreak = completedToday || diff === 1 ? dailyState.streak : 0;

  const starSummary = computeHubStarSummary(
    appState.records,
    playableGames.map((g) => g.id)
  );
  const starPct = starSummary.max > 0 ? Math.min(100, Math.round((starSummary.earned / starSummary.max) * 100)) : 0;

  dailyBanner.classList.toggle("is-done", completedToday);
  if (dailyTag) {
    dailyTag.textContent = completedToday ? `✓ 今日已完成 ${daily.seedCode}` : `每日 ${daily.seedCode}`;
  }
  if (dailyTitle && daily.game) {
    dailyTitle.textContent = `${daily.game.icon} ${daily.game.title}`;
  }
  if (dailyMeta) {
    dailyMeta.textContent = `🔥 ${liveStreak} 天連勝 · ★ ${starSummary.earned}/${starSummary.max}`;
  }
  if (dailyPlayBtn && daily.game) {
    dailyPlayBtn.textContent = completedToday ? "重玩" : "開打";
    dailyPlayBtn.dataset.dailyId = daily.game.id;
    dailyPlayBtn.dataset.dailyDate = todayKey;
    dailyPlayBtn.dataset.dailySeed = String(daily.seed);
    dailyPlayBtn.setAttribute(
      "aria-label",
      `今日每日挑戰 ${daily.game.title}，連勝 ${liveStreak} 天，${completedToday ? "今日已完成，點此重玩" : "點此開打"}`
    );
  }
  if (hubStarBar) {
    hubStarBar.style.width = `${starPct}%`;
  }
}

function matchesSearch(game, q) {
  if (!q) return true;
  const hay = `${game.title} ${game.enTitle} ${game.id} ${game.category} ${game.badge} ${game.tagline}`.toLowerCase();
  return hay.includes(q);
}

function getFilteredPlayableGames() {
  const mainGames = GAME_REGISTRY.filter((g) => g.status !== "legacy");
  const favSet = new Set(appState.favorites || []);
  const q = searchQuery.trim().toLowerCase();

  const filtered = mainGames.filter((g) => {
    if (activeFilter === "favorites" && !favSet.has(g.id)) return false;
    if (activeFilter !== "all" && activeFilter !== "favorites" && g.category !== activeFilter) return false;
    return matchesSearch(g, q);
  });

  // Pin favorites to top while preserving registry order inside each group
  const starred = [];
  const rest = [];
  for (const g of filtered) {
    if (favSet.has(g.id)) starred.push(g);
    else rest.push(g);
  }
  return [...starred, ...rest];
}

function renderFilterBar() {
  if (!hubFilterBar) return;
  const mainGames = GAME_REGISTRY.filter((g) => g.status !== "legacy");
  const favSet = new Set(appState.favorites || []);
  const favCount = mainGames.filter((g) => favSet.has(g.id)).length;
  const counts = new Map();
  for (const g of mainGames) {
    counts.set(g.category, (counts.get(g.category) || 0) + 1);
  }

  const chips = [
    { id: "all", label: "全部", count: mainGames.length },
    { id: "favorites", label: "★ 最愛", count: favCount },
    ...FILTER_ORDER.map((q) => ({ id: q, label: q, count: counts.get(q) || 0 })),
  ];

  hubFilterBar.innerHTML = chips
    .map(
      (c) => `
      <button
        type="button"
        class="hub-filter-chip"
        data-filter="${c.id}"
        aria-pressed="${String(activeFilter === c.id)}"
      >${c.label} <span class="chip-count">${c.count}</span></button>`
    )
    .join("");

  hubFilterBar.querySelectorAll("[data-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeFilter = btn.dataset.filter;
      audio.playUiClick(640);
      renderHub();
    });
  });
}

function renderStarsBadge(stars) {
  const filled = "★".repeat(stars);
  const empty = "☆".repeat(3 - stars);
  return `<span class="cart-stars${stars > 0 ? " has-stars" : ""}" aria-label="已獲得 ${stars}/3 顆星">${filled}${empty}</span>`;
}

function renderCartridgeCard(game) {
  const rec = appState.records[game.id];
  const isFav = Array.isArray(appState.favorites) && appState.favorites.includes(game.id);
  const stars = game.status === "playable" ? computeCartridgeStars(rec) : 0;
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

  const favBtnHtml =
    game.status === "playable"
      ? `<button class="cart-fav-btn" type="button" data-fav="${game.id}" aria-pressed="${String(isFav)}" aria-label="${isFav ? `從最愛移除 ${game.title}` : `收藏 ${game.title}`}">${isFav ? "★" : "☆"}</button>`
      : "";

  return `
    <article class="cart-card ${game.status}${isFav ? " is-fav" : ""}" ${isDisabled ? "" : `data-card-launch="${game.id}"`} style="--card-accent:${game.accent}; --card-sec:${game.secondary}">
      <div class="cart-header">
        <div class="cart-icon" aria-hidden="true">${game.icon}</div>
        <div class="cart-header-right">
          <div class="cart-meta">
            <span class="cart-badge">${game.badge}</span>
            <span class="cart-cat">${game.category}</span>
          </div>
          ${favBtnHtml}
        </div>
      </div>
      <h3 class="cart-title">${game.title}</h3>
      <div class="cart-en">${game.enTitle}</div>
      <p class="cart-tagline">${game.tagline}</p>
      <div class="cart-footer">
        <div class="cart-record-col">
          ${game.status === "playable" ? renderStarsBadge(stars) : ""}
          <span class="cart-record">${scoreMeta}</span>
        </div>
        <button class="cart-btn" type="button" data-launch="${game.id}" ${isDisabled ? "disabled" : ""}>${ctaLabel}</button>
      </div>
    </article>
  `;
}

function bindGridInteractions(grid) {
  if (!grid) return;
  grid.querySelectorAll("[data-launch]").forEach((btn) => {
    btn.addEventListener("click", () => {
      launchGame(btn.dataset.launch);
    });
  });
  grid.querySelectorAll("[data-fav]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = btn.dataset.fav;
      const res = toggleFavorite(id);
      appState = res.state;
      audio.playUiClick(res.isFavorite ? 820 : 540);
      renderHub();
      const nextBtn = featuredGrid.querySelector(`[data-fav="${id}"]`);
      if (nextBtn && typeof nextBtn.focus === "function") {
        nextBtn.focus({ preventScroll: true });
      }
    });
  });
  // Whole-card tap target (single trigger, ignoring inner button clicks)
  grid.querySelectorAll("[data-card-launch]").forEach((card) => {
    card.addEventListener("click", (e) => {
      if (e.target && e.target.closest && e.target.closest("button")) return;
      launchGame(card.dataset.cardLaunch);
    });
  });
}

function renderHub() {
  appState = loadState();
  const visibleGames = getFilteredPlayableGames();
  const legacyGames = GAME_REGISTRY.filter((g) => g.status === "legacy");

  renderDailyBanner();
  renderFilterBar();

  if (featuredCount) {
    const totalPlayable = GAME_REGISTRY.filter((g) => g.status === "playable").length;
    featuredCount.textContent =
      activeFilter === "all" && !searchQuery.trim()
        ? `共 ${totalPlayable} 款 · 3 秒無字上手`
        : `顯示 ${visibleGames.length} / ${totalPlayable} 款`;
  }

  if (randomPlayBtn) {
    randomPlayBtn.textContent =
      visibleGames.length === 1
        ? "🎲 直接開玩"
        : visibleGames.length >= 2 && (activeFilter !== "all" || searchQuery.trim())
          ? `🎲 隨機 (${visibleGames.length})`
          : "🎲 隨機來一局";
  }

  if (hubSearchClear) {
    hubSearchClear.classList.toggle("hidden", !searchQuery);
  }

  if (visibleGames.length === 0) {
    const emptyMsg =
      activeFilter === "favorites" && !searchQuery.trim()
        ? "尚未收藏卡帶，點擊卡片右上角 ☆ 即可置頂最愛。"
        : "找不到符合條件的卡帶。";
    featuredGrid.innerHTML = `
      <div class="hub-empty">
        <p>${emptyMsg}</p>
        <button id="hubResetFilterBtn" class="pill-btn" type="button">重設篩選</button>
      </div>
    `;
    const resetBtn = featuredGrid.querySelector("#hubResetFilterBtn");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        activeFilter = "all";
        searchQuery = "";
        if (hubSearchInput) hubSearchInput.value = "";
        audio.playUiClick(600);
        renderHub();
      });
    }
  } else {
    featuredGrid.innerHTML = visibleGames.map(renderCartridgeCard).join("");
  }

  legacyGrid.innerHTML = legacyGames.map(renderCartridgeCard).join("");
  bindGridInteractions(featuredGrid);
  bindGridInteractions(legacyGrid);

  syncQuickResumeUI();
}

function launchRandomGame() {
  const visible = getFilteredPlayableGames().filter((g) => g.status === "playable");
  const pool =
    visible.length > 0 ? visible : GAME_REGISTRY.filter((g) => g.status === "playable");
  if (!pool.length) return;
  const candidates = pool.length >= 2 ? pool.filter((g) => g.id !== lastRandomId) : pool;
  const pick = candidates[Math.floor(Math.random() * candidates.length)];
  lastRandomId = pick.id;
  launchGame(pick.id);
}

function teardownActiveGame() {
  if (!activeDestroy) return;
  const handle = activeDestroy;
  activeDestroy = null;
  if (typeof handle === "function") {
    handle();
  } else if (typeof handle.destroy === "function") {
    handle.destroy();
  }
}

function returnToHub() {
  launchSeq += 1;
  activeDailyContext = null;
  teardownActiveGame();
  stageView.innerHTML = "";
  stageView.className = "stage-view hidden";
  if (stageQuickControls) stageQuickControls.classList.add("hidden");
  hubView.classList.remove("hidden");
  renderHub();
  if (lastLaunchedGameId) {
    const returnBtn =
      document.querySelector(`#featuredGrid [data-launch="${lastLaunchedGameId}"]`) ||
      document.querySelector(`#legacyGrid [data-launch="${lastLaunchedGameId}"]`) ||
      document.querySelector(`[data-launch="${lastLaunchedGameId}"]`);
    if (returnBtn && typeof returnBtn.focus === "function") {
      returnBtn.focus({ preventScroll: true });
    }
  }
}

async function launchGame(gameId) {
  const game = getCartridgeById(gameId);
  if (!game || game.status === "coming-soon") return;
  const mySeq = ++launchSeq;
  lastLaunchedGameId = game.id;
  const playableGames = GAME_REGISTRY.filter((g) => g.status === "playable");
  const todayKey = getLocalDateKey();
  const todayDaily = computeDailyChallenge(todayKey, playableGames);
  const isTodayDailyGame = Boolean(todayDaily.game && todayDaily.game.id === game.id);
  activeDailyContext = isTodayDailyGame
    ? { dateKey: todayKey, seed: todayDaily.seed, gameId: game.id }
    : null;

  audio.unlock();
  audio.playUiClick(740);

  teardownActiveGame();

  hubView.classList.add("hidden");
  stageView.className = "stage-view";

  if (game.status === "legacy" && game.legacyUrl) {
    if (stageQuickControls) stageQuickControls.classList.add("hidden");
    stageView.className = "stage-view legacy-stage";
    stageView.innerHTML = `
      <div class="legacy-bar">
        <button class="pill-btn" id="legacyBackBtn" type="button">← 返回 Dream 2.0 大廳</button>
        <span class="legacy-title">${game.title} · ${game.enTitle}</span>
      </div>
      <iframe class="legacy-frame" src="${game.legacyUrl}" title="${game.title}" allow="autoplay"></iframe>
    `;
    const back = stageView.querySelector("#legacyBackBtn");
    back.addEventListener("click", () => {
      audio.playUiClick(520);
      returnToHub();
    });
    if (typeof back.focus === "function") {
      try { back.focus({ preventScroll: true }); } catch { back.focus(); }
    }
    activeDestroy = () => {
      stageView.innerHTML = "";
    };
    return;
  }

  if (typeof game.load === "function") {
    try {
      const mountFn = await game.load();
      if (mySeq !== launchSeq) return;
      appState.settings = updateSettings({ lastPlayedId: game.id });
      if (stageQuickControls) stageQuickControls.classList.remove("hidden");
      activeDestroy = mountFn(stageView, {
        audio,
        dailySeed: activeDailyContext ? activeDailyContext.seed : null,
        getSettings: () => appState.settings,
        onScoreSaved: (firstArg, secondArg) => {
          const meta = typeof firstArg === "string" ? secondArg : firstArg;
          const prevBest = appState.records[game.id]?.bestScore || 0;
          if (activeDailyContext && activeDailyContext.gameId === game.id) {
            recordDailyCompletion(activeDailyContext.dateKey);
          }
          appState = loadState();
          const nextBest = appState.records[game.id]?.bestScore || 0;
          const shouldFanfare = meta && typeof meta === "object"
            ? Boolean(meta.isNewBest || meta.isTrackBest)
            : nextBest > prevBest;
          if (shouldFanfare) {
            audio.playNewBestFanfare();
          }
        },
        onExit: () => {
          returnToHub();
        },
      });
    } catch {
      if (mySeq !== launchSeq) return;
      returnToHub();
      showToast(
        typeof navigator !== "undefined" && navigator.onLine === false
          ? `「${game.title}」尚未離線快取，請連線開啟一次後即可離線遊玩。`
          : `無法載入「${game.title}」，請確認網路或稍後再試。`
      );
    }
  }
}

function toggleMute() {
  audio.unlock();
  appState.settings = updateSettings({ muted: !appState.settings.muted });
  syncSettingsUI();
  if (!appState.settings.muted) audio.playUiClick(700);
}

function toggleComfort() {
  audio.unlock();
  appState.settings = updateSettings({
    comfortMode: !appState.settings.comfortMode,
    comfortInitialized: true,
  });
  syncSettingsUI();
  audio.playUiClick(620);
}

function closeSaveModal() {
  if (modalBackdrop.classList.contains("hidden")) return;
  modalBackdrop.classList.add("hidden");
  hubView.removeAttribute("aria-hidden");
  hubView.inert = false;
  saveCodeBtn.focus();
}

// Global & in-game quick buttons
muteBtn.addEventListener("click", toggleMute);
comfortBtn.addEventListener("click", toggleComfort);
if (stageMuteBtn) {
  stageMuteBtn.addEventListener("click", (e) => {
    toggleMute();
    if (e.detail > 0) stageMuteBtn.blur();
  });
}
if (stageComfortBtn) {
  stageComfortBtn.addEventListener("click", (e) => {
    toggleComfort();
    if (e.detail > 0) stageComfortBtn.blur();
  });
}
if (quickResumeBtn) {
  quickResumeBtn.addEventListener("click", () => {
    if (quickResumeBtn.dataset.launch) launchGame(quickResumeBtn.dataset.launch);
  });
}
if (dailyPlayBtn) {
  dailyPlayBtn.addEventListener("click", () => {
    const id = dailyPlayBtn.dataset.dailyId;
    if (!id) return;
    launchGame(id);
  });
}
if (randomPlayBtn) {
  randomPlayBtn.addEventListener("click", launchRandomGame);
}
if (hubSearchInput) {
  hubSearchInput.addEventListener("input", () => {
    searchQuery = hubSearchInput.value;
    renderHub();
  });
  hubSearchInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const visible = getFilteredPlayableGames();
      if (visible.length > 0 && visible[0].status === "playable") {
        e.preventDefault();
        launchGame(visible[0].id);
      }
    } else if (e.key === "Escape" && searchQuery) {
      e.preventDefault();
      searchQuery = "";
      hubSearchInput.value = "";
      renderHub();
    }
  });
}
if (hubSearchClear) {
  hubSearchClear.addEventListener("click", () => {
    searchQuery = "";
    if (hubSearchInput) {
      hubSearchInput.value = "";
      hubSearchInput.focus();
    }
    renderHub();
  });
}

saveCodeBtn.addEventListener("click", () => {
  audio.unlock();
  audio.playUiClick(680);
  exportCodeInput.value = exportSaveCode();
  importCodeInput.value = "";
  modalStatus.textContent = "";
  modalBackdrop.classList.remove("hidden");
  hubView.setAttribute("aria-hidden", "true");
  hubView.inert = true;
  copyCodeBtn.focus();
});

closeModalBtn.addEventListener("click", closeSaveModal);

modalBackdrop.addEventListener("click", (e) => {
  if (e.target === modalBackdrop) closeSaveModal();
});

const MODAL_FOCUS_ORDER = [exportCodeInput, copyCodeBtn, importCodeInput, mergeCodeBtn, applyCodeBtn, closeModalBtn];

window.addEventListener("keydown", (e) => {
  if (modalBackdrop.classList.contains("hidden")) return;
  if (e.key === "Escape") {
    e.preventDefault();
    closeSaveModal();
    return;
  }
  if (e.key === "Tab") {
    const focusables = MODAL_FOCUS_ORDER.filter((el) => el && !el.disabled);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey) {
      if (document.activeElement === first || !modalBackdrop.contains(document.activeElement)) {
        e.preventDefault();
        last.focus();
      }
    } else if (document.activeElement === last || !modalBackdrop.contains(document.activeElement)) {
      e.preventDefault();
      first.focus();
    }
  }
});

// Safe AudioContext battery & glitch protection across tab switches
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    audio.suspend();
  } else {
    // Always resume AudioContext clock (masterGain stays 0 when muted)
    // so rhythm cartridges driven by audio.currentTime never deadlock.
    audio.resume();
  }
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

function handleImportCode(merge) {
  const res = importSaveCode(importCodeInput.value, { merge });
  if (res.ok) {
    appState = res.state;
    syncSettingsUI();
    renderHub();
    exportCodeInput.value = exportSaveCode();
    modalStatus.textContent = merge
      ? "已智慧合併兩台裝置的最高紀錄！"
      : "進度已完全覆蓋匯入！";
  } else {
    modalStatus.textContent = res.error || "匯入失敗";
  }
}

if (mergeCodeBtn) {
  mergeCodeBtn.addEventListener("click", () => handleImportCode(true));
}

applyCodeBtn.addEventListener("click", () => handleImportCode(false));

// Register PWA Service Worker when running top-level over http(s)
if (
  "serviceWorker" in navigator &&
  window.self === window.top &&
  (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")
) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

initSystemAccessibility();
syncSettingsUI();
renderHub();
