/**
 * Dream 2.0 — Unified Local Persistence, Daily Seed Challenge, Star Progress & Cross-Device Save Code
 * Zero external dependencies; safe in both Browser and headless Node tests.
 */

const STORAGE_KEY = "dream_arcade_v2";
const SAVE_PREFIX = "DRM2-";
const VALID_GAME_ID_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;
const VALID_DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_FAVORITES = 48;

const DEFAULT_DAILY = Object.freeze({
  lastDate: null,
  streak: 0,
  bestStreak: 0,
  totalCompleted: 0,
});

const DEFAULT_STATE = Object.freeze({
  version: 2,
  settings: {
    muted: false,
    comfortMode: false,
    comfortInitialized: false,
    audioOffsetMs: 0,
    lastPlayedId: null,
  },
  favorites: [],
  daily: DEFAULT_DAILY,
  records: {},
});

function sanitizeGameId(val) {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  if (!VALID_GAME_ID_RE.test(trimmed)) return null;
  if (trimmed === "__proto__" || trimmed === "constructor" || trimmed === "prototype") return null;
  return trimmed;
}

export function sanitizeDateKey(val) {
  if (typeof val !== "string") return null;
  const m = VALID_DATE_KEY_RE.exec(val.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 2000 || y > 2199 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return `${m[1]}-${m[2]}-${m[3]}`;
}

export function getLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function dayDiffBetweenKeys(prevKey, nextKey) {
  const a = sanitizeDateKey(prevKey);
  const b = sanitizeDateKey(nextKey);
  if (!a || !b) return null;
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  const aDays = Math.floor(Date.UTC(ay, am - 1, ad) / 86400000);
  const bDays = Math.floor(Date.UTC(by, bm - 1, bd) / 86400000);
  return bDays - aDays;
}

export function computeDailyChallenge(dateKey, playableGames) {
  const cleanKey = sanitizeDateKey(dateKey) || getLocalDateKey();
  const list = Array.isArray(playableGames)
    ? playableGames.filter((g) => g && g.id && g.status === "playable")
    : [];
  const str = `dream2:${cleanKey}`;
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const seed = h >>> 0;
  const sorted = [...list].sort((a, b) => a.id.localeCompare(b.id));
  const game = sorted.length > 0 ? sorted[seed % sorted.length] : null;
  return {
    dateKey: cleanKey,
    seedCode: `#${cleanKey.replace(/-/g, "")}`,
    seed,
    game,
  };
}

export function computeCartridgeStars(rec) {
  if (!rec || typeof rec !== "object") return 0;
  const plays = Math.max(0, Math.floor(Number(rec.plays) || 0));
  if (plays < 1) return 0;
  const score = Math.max(0, Math.floor(Number(rec.bestScore) || 0));
  const rank = sanitizeRank(rec.bestRank);
  if (rank === "A" || rank === "S" || (plays >= 5 && score >= 500)) return 3;
  if (rank === "B" || (plays >= 3 && score > 0)) return 2;
  return 1;
}

export function computeHubStarSummary(records, playableIds) {
  const ids = Array.isArray(playableIds) ? playableIds : [];
  let earned = 0;
  const max = ids.length * 3;
  for (const id of ids) {
    earned += computeCartridgeStars(records && records[id]);
  }
  return { earned, max };
}

export function sanitizeFavorites(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const safeId = sanitizeGameId(item);
    if (!safeId || seen.has(safeId)) continue;
    seen.add(safeId);
    out.push(safeId);
    if (out.length >= MAX_FAVORITES) break;
  }
  return out;
}

export function sanitizeDaily(raw) {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_DAILY };
  const lastDate = sanitizeDateKey(raw.lastDate);
  const streak = lastDate ? Math.max(0, Math.min(99999, Math.floor(Number(raw.streak) || 0))) : 0;
  const bestStreak = Math.max(streak, Math.min(99999, Math.floor(Number(raw.bestStreak) || 0)));
  const totalCompleted = Math.max(
    streak > 0 ? 1 : 0,
    Math.min(99999, Math.floor(Number(raw.totalCompleted) || 0))
  );
  return { lastDate, streak, bestStreak, totalCompleted };
}

export function resolveInitialComfortMode(settings, prefersReducedMotion) {
  if (!settings || typeof settings !== "object") return Boolean(prefersReducedMotion);
  if (settings.comfortInitialized) return Boolean(settings.comfortMode);
  return Boolean(settings.comfortMode) || Boolean(prefersReducedMotion);
}

function cloneDefault() {
  return {
    version: 2,
    settings: { ...DEFAULT_STATE.settings },
    favorites: [],
    daily: { ...DEFAULT_DAILY },
    records: {},
  };
}

function getBackingStore() {
  try {
    if (typeof globalThis !== "undefined" && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Restricted storage context
  }
  return null;
}

let memoryFallback = cloneDefault();

export function loadState() {
  const store = getBackingStore();
  if (!store) return structuredCloneSafe(memoryFallback);
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return cloneDefault();
    const parsed = JSON.parse(raw);
    return normalizeState(parsed);
  } catch {
    return cloneDefault();
  }
}

export function saveState(nextState) {
  const clean = normalizeState(nextState);
  memoryFallback = structuredCloneSafe(clean);
  const store = getBackingStore();
  if (store) {
    try {
      store.setItem(STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // Ignore quota errors
    }
  }
  return clean;
}

export function normalizeState(raw) {
  const base = cloneDefault();
  if (!raw || typeof raw !== "object") return base;
  if (raw.settings && typeof raw.settings === "object") {
    base.settings.muted = Boolean(raw.settings.muted);
    base.settings.comfortMode = Boolean(raw.settings.comfortMode);
    base.settings.comfortInitialized = Boolean(raw.settings.comfortInitialized);
    const offset = Number(raw.settings.audioOffsetMs);
    base.settings.audioOffsetMs = Number.isFinite(offset)
      ? Math.max(-150, Math.min(150, Math.round(offset)))
      : 0;
    base.settings.lastPlayedId = sanitizeGameId(raw.settings.lastPlayedId);
  }
  base.favorites = sanitizeFavorites(raw.favorites);
  base.daily = sanitizeDaily(raw.daily);
  if (raw.records && typeof raw.records === "object") {
    for (const [gameId, rec] of Object.entries(raw.records)) {
      const safeId = sanitizeGameId(gameId);
      if (!safeId || !rec || typeof rec !== "object") continue;
      base.records[safeId] = {
        bestScore: Math.max(0, Math.floor(Number(rec.bestScore) || 0)),
        bestCombo: Math.max(0, Math.floor(Number(rec.bestCombo) || 0)),
        bestRank: sanitizeRank(rec.bestRank),
        plays: Math.max(0, Math.floor(Number(rec.plays) || 0)),
        tracks: normalizeTracks(rec.tracks),
      };
    }
  }
  return base;
}

function normalizeTracks(tracks) {
  const out = {};
  if (!tracks || typeof tracks !== "object") return out;
  for (const [tid, t] of Object.entries(tracks)) {
    const safeTid = sanitizeGameId(tid);
    if (!safeTid || !t || typeof t !== "object") continue;
    out[safeTid] = {
      bestScore: Math.max(0, Math.floor(Number(t.bestScore) || 0)),
      bestCombo: Math.max(0, Math.floor(Number(t.bestCombo) || 0)),
      bestAccuracy: Math.max(0, Math.min(100, Math.round(Number(t.bestAccuracy) || 0))),
      bestRank: sanitizeRank(t.bestRank),
    };
  }
  return out;
}

const MAX_SAVE_CODE_LEN = 65536;
const RANK_ORDER = { S: 4, A: 3, B: 2, C: 1, "-": 0 };

function sanitizeRank(rank) {
  return typeof rank === "string" && Object.prototype.hasOwnProperty.call(RANK_ORDER, rank) ? rank : "-";
}

export function recordGameResult(gameId, { score = 0, combo = 0, rank = "C", accuracy = 0, trackId = null }) {
  const safeId = sanitizeGameId(gameId);
  if (!safeId) {
    return { state: loadState(), isNewBest: false, isTrackBest: false, record: null };
  }
  const state = loadState();
  const prev = state.records[safeId] || {
    bestScore: 0,
    bestCombo: 0,
    bestRank: "-",
    plays: 0,
    tracks: {},
  };

  const cleanScore = Number.isFinite(score) ? Math.max(0, Math.floor(score)) : 0;
  const cleanCombo = Number.isFinite(combo) ? Math.max(0, Math.floor(combo)) : 0;
  const cleanAccuracy = Number.isFinite(accuracy)
    ? Math.max(0, Math.min(100, Math.round(accuracy)))
    : 0;
  const isNewBest = cleanScore > prev.bestScore;

  prev.plays += 1;
  if (cleanScore > prev.bestScore) prev.bestScore = cleanScore;
  if (cleanCombo > prev.bestCombo) prev.bestCombo = cleanCombo;
  const cleanRank = sanitizeRank(rank);
  if ((RANK_ORDER[cleanRank] || 0) > (RANK_ORDER[prev.bestRank] || 0)) {
    prev.bestRank = cleanRank;
  }

  const safeRank = sanitizeRank(rank);
  const safeTrackId = sanitizeGameId(trackId);
  let isTrackBest = false;
  if (safeTrackId) {
    const tp = prev.tracks[safeTrackId] || {
      bestScore: 0,
      bestCombo: 0,
      bestAccuracy: 0,
      bestRank: "-",
    };
    if (cleanScore > tp.bestScore) {
      tp.bestScore = cleanScore;
      isTrackBest = true;
    }
    if (cleanCombo > tp.bestCombo) tp.bestCombo = cleanCombo;
    if (cleanAccuracy > tp.bestAccuracy) tp.bestAccuracy = cleanAccuracy;
    if ((RANK_ORDER[safeRank] || 0) > (RANK_ORDER[tp.bestRank] || 0)) tp.bestRank = safeRank;
    prev.tracks[safeTrackId] = tp;
  }

  state.records[safeId] = prev;
  state.settings.lastPlayedId = safeId;
  const saved = saveState(state);
  return { state: saved, isNewBest, isTrackBest, record: saved.records[safeId] };
}

export function recordDailyCompletion(dateKey = getLocalDateKey()) {
  const cleanKey = sanitizeDateKey(dateKey);
  const state = loadState();
  if (!cleanKey) return { state, updated: false };

  const cur = sanitizeDaily(state.daily);
  if (cur.lastDate) {
    const diff = dayDiffBetweenKeys(cur.lastDate, cleanKey);
    if (diff === 0 || diff === null || diff < 0) {
      return { state, updated: false };
    }
    cur.streak = diff === 1 ? cur.streak + 1 : 1;
  } else {
    cur.streak = 1;
  }
  cur.lastDate = cleanKey;
  cur.bestStreak = Math.max(cur.bestStreak, cur.streak);
  cur.totalCompleted += 1;
  state.daily = cur;
  const saved = saveState(state);
  return { state: saved, updated: true };
}

export function updateSettings(patch) {
  const state = loadState();
  state.settings = { ...state.settings, ...patch };
  return saveState(state).settings;
}

export function toggleFavorite(gameId) {
  const safeId = sanitizeGameId(gameId);
  const state = loadState();
  if (!safeId) return { state, isFavorite: false };
  const idx = state.favorites.indexOf(safeId);
  let isFavorite = false;
  if (idx >= 0) {
    state.favorites.splice(idx, 1);
  } else {
    state.favorites = sanitizeFavorites([safeId, ...state.favorites]);
    isFavorite = state.favorites.includes(safeId);
  }
  const saved = saveState(state);
  return { state: saved, isFavorite };
}

function toBase64Url(str) {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(str, "utf8")
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  }
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const BASE64URL_RE = /^[A-Za-z0-9\-_]+$/;

function fromBase64Url(code) {
  if (typeof code !== "string" || code.length === 0 || code.length % 4 === 1 || !BASE64URL_RE.test(code)) {
    throw new Error("Invalid Base64URL payload");
  }
  const padded = code.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((code.length + 3) % 4);
  if (typeof Buffer !== "undefined") {
    return Buffer.from(padded, "base64").toString("utf8");
  }
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function exportSaveCode(stateOverride = null) {
  const state = normalizeState(stateOverride || loadState());
  return SAVE_PREFIX + toBase64Url(JSON.stringify(state));
}

function pickHigherRank(a, b) {
  const ra = sanitizeRank(a);
  const rb = sanitizeRank(b);
  return (RANK_ORDER[rb] || 0) > (RANK_ORDER[ra] || 0) ? rb : ra;
}

function mergeDaily(aRaw, bRaw) {
  const a = sanitizeDaily(aRaw);
  const b = sanitizeDaily(bRaw);
  let lastDate = a.lastDate || b.lastDate;
  let streak = Math.max(a.streak, b.streak);
  if (a.lastDate && b.lastDate) {
    const diff = dayDiffBetweenKeys(a.lastDate, b.lastDate);
    if (diff > 0) {
      lastDate = b.lastDate;
      streak = b.streak;
    } else if (diff < 0) {
      lastDate = a.lastDate;
      streak = a.streak;
    } else {
      lastDate = a.lastDate;
      streak = Math.max(a.streak, b.streak);
    }
  } else if (b.lastDate && !a.lastDate) {
    lastDate = b.lastDate;
    streak = b.streak;
  } else if (a.lastDate && !b.lastDate) {
    lastDate = a.lastDate;
    streak = a.streak;
  }
  const bestStreak = Math.max(a.bestStreak, b.bestStreak, streak);
  const totalCompleted = Math.max(a.totalCompleted, b.totalCompleted);
  return sanitizeDaily({ lastDate, streak, bestStreak, totalCompleted });
}

export function mergeStates(localState, incomingState) {
  const local = normalizeState(localState);
  const incoming = normalizeState(incomingState);
  const merged = cloneDefault();

  // Preserve current device's ergonomics/audio settings; only fill lastPlayedId if absent locally.
  merged.settings = {
    ...local.settings,
    lastPlayedId: local.settings.lastPlayedId || incoming.settings.lastPlayedId,
  };
  merged.favorites = sanitizeFavorites([...local.favorites, ...incoming.favorites]);
  merged.daily = mergeDaily(local.daily, incoming.daily);

  const gameIds = new Set([
    ...Object.keys(local.records),
    ...Object.keys(incoming.records),
  ]);

  for (const gameId of gameIds) {
    const a = local.records[gameId];
    const b = incoming.records[gameId];
    if (!a && b) {
      merged.records[gameId] = structuredCloneSafe(b);
      continue;
    }
    if (a && !b) {
      merged.records[gameId] = structuredCloneSafe(a);
      continue;
    }
    const mergedTracks = {};
    const trackIds = new Set([
      ...Object.keys(a.tracks || {}),
      ...Object.keys(b.tracks || {}),
    ]);
    for (const tid of trackIds) {
      const ta = a.tracks && a.tracks[tid];
      const tb = b.tracks && b.tracks[tid];
      if (!ta && tb) {
        mergedTracks[tid] = { ...tb };
      } else if (ta && !tb) {
        mergedTracks[tid] = { ...ta };
      } else if (ta && tb) {
        mergedTracks[tid] = {
          bestScore: Math.max(ta.bestScore, tb.bestScore),
          bestCombo: Math.max(ta.bestCombo, tb.bestCombo),
          bestAccuracy: Math.max(ta.bestAccuracy, tb.bestAccuracy),
          bestRank: pickHigherRank(ta.bestRank, tb.bestRank),
        };
      }
    }
    merged.records[gameId] = {
      bestScore: Math.max(a.bestScore, b.bestScore),
      bestCombo: Math.max(a.bestCombo, b.bestCombo),
      bestRank: pickHigherRank(a.bestRank, b.bestRank),
      plays: Math.max(a.plays, b.plays),
      tracks: mergedTracks,
    };
  }

  return normalizeState(merged);
}

export function importSaveCode(code, { merge = false } = {}) {
  if (typeof code !== "string") return { ok: false, error: "存檔碼格式不正確" };
  const trimmed = code.trim();
  if (trimmed.length > MAX_SAVE_CODE_LEN) {
    return { ok: false, error: "存檔碼長度超出安全上限" };
  }
  if (!trimmed.startsWith(SAVE_PREFIX)) {
    return { ok: false, error: "無效的 Dream 2.0 存檔碼（需以 DRM2- 開頭）" };
  }
  try {
    const json = fromBase64Url(trimmed.slice(SAVE_PREFIX.length));
    const parsed = JSON.parse(json);
    if (!isPlainObject(parsed) || parsed.version !== 2) {
      return { ok: false, error: "存檔版本不相容" };
    }
    if (!isPlainObject(parsed.records) || !isPlainObject(parsed.settings)) {
      return { ok: false, error: "存檔結構損毀或不完整" };
    }
    const nextState = merge ? mergeStates(loadState(), parsed) : parsed;
    const saved = saveState(nextState);
    return { ok: true, state: saved, merged: Boolean(merge) };
  } catch {
    return { ok: false, error: "存檔碼毀損或無法解析" };
  }
}

export function mergeSaveCode(code) {
  return importSaveCode(code, { merge: true });
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function structuredCloneSafe(obj) {
  return JSON.parse(JSON.stringify(obj));
}
