# Dream 2.0 — 現代版跨平台遊戲天堂（Arcade Hub）

**目前版本：`v2.111.0`** ｜ **44 款可玩純 ESM 獨立卡帶 + 1 款經典封存舊作（`heresy-132`）**

Dream 2.0 是零外部依賴、純原生 ES Modules 打造的跨平台街機與益智大廳，支援 **Web、Mobile PWA（直屏單手與多指友善、60/120Hz）與 Tauri v2 桌面端**。全館秉持「3 秒無字上手、單一極致核心手感、卡帶式完全隔離、零年齡刻板印象」四大設計準則。

## 核心特色

- **零依賴純 ESM 引擎**：全專案零 runtime 套件依賴，原生 Canvas 2D + Web Audio API 合成音訊（`src/core/audio-engine.js`）與零 GC 粒子／震動反饋（`src/core/feel-kit.js`）。
- **卡帶式隔離與按需快取**：每款遊戲獨立封裝於 `src/games/<id>/`（`engine.js` 無頭邏輯 + `index.js` 畫面與操控），`sw.js` 僅預快取 11 檔核心大廳骨架，全館 44 款可玩卡帶於首次遊玩時按需 Runtime Cache，兼顧弱網安裝可靠性與離線續玩。
- **王牌節奏體驗與藍牙延遲校準**：《節拍重擊 BEAT DROP》涵蓋 6 首 92–148 BPM 跨風格原創合成曲目與 1K／3K／5K 多軌譜面，並內建免外部計時器的 ±5ms 微調與 4 拍點測延遲校準（`-150ms ~ +150ms`），自動寫入 `DRM2-` 跨裝置存檔。
- **每日挑戰與全館 1–3 星進度**：純前端日期種子（FNV-1a）每日鎖定 1 款挑戰卡帶並以 O(1) 結構追蹤連勝天數（防夏令時間／閏年／跨年與時鐘回撥異常），同時零新增欄位派生計算每款卡帶 1–3 星與全館星數進度條，完整相容 `DRM2-` 跨裝置存檔碼與智慧合併。
- **護眼無障礙與客觀難度分級**：支援全域與局內 `comfortMode`（低閃爍柔化配色、降粒子、柔化音訊）、色盲幾何雙編碼、WCAG 44px 以上觸控熱區，並以「輕鬆／標準／挑戰」或「1 軌／3 軌／5 軌」等客觀節奏與操控維度區分。

## 專案結構

```text
Dream/
├── index.html                  # 大廳與舞台殼層
├── sw.js                       # 11 檔核心預快取 + 卡帶按需 Runtime Cache
├── styles/hub.css              # 響應式直屏與護眼樣式
├── src/
│   ├── hub/app.js              # 大廳控制器、每日挑戰橫幅、離線提示與存檔碼介面
│   ├── core/                   # 共用底座（audio-engine / feel-kit / storage / input-router）
│   └── games/
│       ├── registry.js         # 44 款可玩卡帶 + 1 款封存舊作單一真相清單
│       └── <id>/               # 獨立卡帶（engine.js + index.js）
├── scripts/
│   ├── verify-all-cartridges.mjs # 全館 44 卡帶統一合約驗證（npm run verify:all）
│   ├── verify-dream2.mjs       # 核心底座與前代回歸測試套件（npm run verify）
│   └── build-dist.mjs          # 靜態建置同步工具（npm run build:web）
├── legacy/heresy-132/          # 原版封存區（唯讀不動）
└── archive/heresy-132-v1/      # 歷史原型封存區（唯讀不動）
```

## 快速開始與驗證

```bash
# 本地預覽 Web / PWA
npm run dev:web

# 執行全館 44 卡帶統一合約驗證（推薦）
npm run verify:all

# 執行既有核心與底座 147 項回歸測試
npm run verify

# 建置靜態 dist/（供 Tauri v2 或靜態託管）
npm run build:web
```

## 新增卡帶最小合約

1. 於 `src/games/<id>/` 建立 `engine.js`（無頭狀態機）與 `index.js`（匯出掛載函式並回傳 `{ destroy() }`）。
2. 支援 `comfortMode`、安全區 `360×640`（`y >= 166`）與 `src/core/storage.js`（禁止直寫 `localStorage`、禁止外部 CDN 與年齡刻板印象文案）。
3. 於 `src/games/registry.js` 註冊後執行 `npm run verify:all` 確認 100% 通過（無須手動修改 `sw.js` 預快取清單）。

## 近期版本摘要

- **v2.111.0**：主軸 D 王牌深化《霓虹躍遷 NEON HOP》接入 `dailySeed` 每日同盤（全館第 26/44 款達 59.1%，街機反應象限 7/12→8/12 達 66.7%）× 修復暫停 `feel.step()` 漏凍與 `Ctrl/Cmd+R` 快捷鍵劫持、補齊行動端觸控 `⏸` 鈕與即時 `pointermove` 滑動 — 維持 `engine.js` 零改動、零新增 CSS、Test 58 嚴格暫停與 `verify-v243` 合約，以防撞雜湊接入 `dailySeed`（避開 `seed=0` 回退至 `20260243`）並於開局／暫停／結算顯示 `每日同盤`；於 `STATUS_PAUSED` 凍結 `feel.step()`，重用 `playerPos` 消除每幀座標物件配置與 `feel.render(ctx)` 無效參數、單次讀取 `comfortMode` 並刪除死碼 `COLS`/`LANE_ROAD`/`midiToFreq()`；於 `.bd-hud-right` 補齊 `⏸` 暫停鈕與暫停退出鈕，實作即時 `pointermove` 滑動、角色朝向箭頭旋轉、擦身／碰撞震動、局中破紀錄 `CHORD_RECORD` 和弦與結算死因標示；拆分跳躍／擦身音效節流（35ms/80ms）、2 處 `t=0` 改用 `audioNow` 與 `comfortMode` `0.78` 柔音；新增 `resultSaved` 去重與 `updated.isNewBest` 回傳，補齊鍵盤修飾鍵／表單／按鈕焦點／`e.repeat` 守衛、彈窗 `aria-labelledby`/`preventScroll` 焦點及 `destroy()` 冪等與釋放，全館 30/30 通用合約測試通過。
- **v2.110.0**：主軸 D 王牌深化《霓虹連連看 PRISM LINK》接入 `dailySeed` 每日同盤（全館第 25/44 款達 56.8%，邏輯益智象限 8/15→9/15 達 60.0%）× 修復退出雙重記次（`plays` +2）、消除每幀按鈕陣列／24 對火花 `save/restore` GC 與拆分點擊／配對音效節流 — 維持 `engine.js` 零改動、零新增 CSS、Test 59 零壓力回合制與 `verify-v247` 合約（保留 `drawGlyph` 1–8 幾何圖騰），以防撞雜湊接入 `dailySeed`（避開 `seed=0` 與 `seed=1` 撞盤）並於狀態列標註 `每日同盤`；新增 `lastPersistedScore` 去重徹底修復退出＋卸載重複存檔並於清波破紀錄顯示「新紀錄！」；外提 `ACTION_BTNS`、移除火花迴圈內 24 次 `ctx.save()/restore()`、快取 `canvasRect` 與重用 `tmpPt` 並單次讀取 `comfortMode`；拆分 `lastClickAudioMs`/`lastMatchAudioMs` 消除快點配對吃音，5 處 `t=0` 改用 `audioNow`（多折和聲錯開 `+0.035s`）與 `comfortMode` `0.78` 柔音；補齊 `handleKeyDown` 修飾鍵（防 `Ctrl/Cmd+R` 劫持）／表單／按鈕焦點／`e.repeat`/方向鍵 `preventDefault` 與 `Escape` 存分退出，及 `destroy()` 冪等與參考釋放，全館 30/30 通用合約測試通過。
- **v2.109.0**：主軸 D 王牌深化《星群防衛 NEON SWARM》接入 `dailySeed` 每日同盤（全館第 24/44 款達 54.5%，街機反應象限 6/12→7/12）× 消除 120Hz `pointermove` 強制重排、修復暫停期間粒子未凍結與補齊行動端觸控 `⏸` 鈕 — 維持 `engine.js` 零改動、零新增 CSS、Test 58 嚴格暫停與 `verify-v244` 合約，以防撞雜湊接入 `dailySeed`（避開 `seed=0` 回退至預設 `20260244`，並於開火後敵彈齊射驗證決定性）且於提示／暫停／結算顯示 `每日同盤`；快取 `canvasRect` 與重用 `tmpPt` 徹底消除 `pointermove` 重排與臨時物件配置，刪除死碼 `midiToFreq()`，於 `STATUS_PAUSED` 凍結 `feel.step()`，單次讀取 `comfortMode` 並移除 `feel.render(ctx)` 無效參數配置與 `ENEMY_CARRIER` 多餘 `beginPath()`；於 `.bd-hud-right` 補齊 `⏸` 暫停鈕與暫停退出鈕；拆分 `lastHitAudioMs`（75ms）／`lastKillAudioMs`（60ms）消除連射擊墜吃音，4 處 `t=0` 改用 `audioNow` 與 `comfortMode` `0.78` 柔音；新增 `resultSaved` 去重與 `updated.isNewBest` 回傳，修復 `Ctrl/Cmd+R` 劫持、補齊表單／按鈕焦點／`e.repeat`、`aria-labelledby`/`preventScroll` 焦點及 `destroy()` 完整釋放，全館 30/30 通用合約測試通過。
- **v2.108.0**：主軸 D 王牌深化《光輪飛刃 NEON DART》接入 `dailySeed` 每日同盤（全館第 23/44 款，物理彈射象限 5/10→6/10）× 修復暫停期間震動／碎片／火花持續播放、拆分發射／釘入音效節流與零 GC 強化 — 維持 `engine.js` 零改動、零新增 CSS、Test 58 嚴格暫停與 `verify-v248` 合約，以防撞雜湊接入 `dailySeed`（避開 `seed=0` 與 `seed=1` 撞盤，並於第 2 關驗證決定性）且於提示／暫停／結算顯示 `每日同盤`；於 `STATUS_PAUSED` 凍結 `feel.step()`、`shLife` 與 `spLife`，外提 `GUIDE_LINE_DASH`/`EMPTY_DASH` 並移除火花迴圈內 24 次 `ctx.save()/restore()`；拆分 `lastLaunchAudioMs`/`lastEmbedAudioMs` 杜絕短距吃音，將 3 處 `t=0` 改為 `audioNow` 與 `comfortMode` `0.78` 柔音；結算彈窗補齊「新紀錄！」標題、`aria-labelledby`/`aria-label`/`preventScroll` 焦點，重開先行存分；補齊 `handlePointerDown` 左鍵與 `resumeGuardUntilMs` 守衛、`handleKeyDown` 修飾鍵／表單／按鈕焦點／`e.repeat` 守衛及 `destroy()` `feel.reset()`/`bgGrad` 釋放，全館 30/30 通用合約測試通過。
- **v2.107.0**：主軸 D 王牌深化《光路旋轉 LUMEN PIPE》接入 `dailySeed` 每日同盤（全館第 22/44 款達成 50.0% 半數里程碑，邏輯益智象限 7/15→8/15）× 消除每幀虛線陣列／閉包／狀態棧 GC、修復重複記次與補齊破紀錄回報 — 維持 `engine.js` 零改動、零新增 CSS、Test 59 零壓力回合制與 `verify-v242` 合約，以防撞雜湊接入 `dailySeed`（避開 `seed=0` 回退至 `20260242`）並於盤面狀態列顯示 `每日同盤`；外提 `UNLIT_DASH`/`EMPTY_DASH`、`strokeArms` 與 `drawPill` 消除每幀最多 36 次虛線陣列配置、閉包與 `ctx.save()/restore()`，移除死碼 `midiToFreq`，快取 `canvasRect` 與 `tmpPt` 並於 `frame()` 單次讀取 `comfortMode`；新增 `lastPersistedScore` 去重杜絕通關後退出重複累加 `plays`，並於 `onScoreSaved` 回傳 `isNewBest`；修正 2 處 `t=0` 改用 `audioNow` 與 `comfortMode` `0.78` 柔音；補齊 `handleKeyDown` 修飾鍵／`isContentEditable`/`e.repeat` 守衛與 `Escape` 存分退出，及 `destroy()` 冪等與 `bgGradComfort` 釋放，全館 30/30 通用合約測試通過。
- **v2.106.0**：主軸 D 王牌深化《霓虹氣墊球 NEON RALLY》接入 `dailySeed` 每日同盤（全館第 21 款，街機反應象限 5/12→6/12）× 消除拖曳雙重重排與 38 次每幀狀態棧、補齊觸控暫停鈕與暫停凍結 — 維持 `engine.js` 零改動、零新增 CSS、Test 58 嚴格暫停與 `verify-v245` 合約，以三檔獨立鹽值雜湊接入 `dailySeed`（避開 `seed=0` 與跨檔撞盤）並於提示／暫停／結算呈現 `每日同盤`；合併 `clientToWorld` 搭配 `canvasRect` 快取與 `tmpPt` 徹底消除 `pointermove` 雙重強制重排，外提 `GOAL_LINE_DASH`、移除每幀 `shake` 物件與尾跡／火花迴圈內 38 次 `ctx.save()/restore()`，並於 `STATUS_PAUSED` 凍結 `goalFlashSec`、`feel.step()` 與火花；於 `.bd-hud-right` 補齊 `⏸` 暫停鈕與暫停退出鈕，移除死碼 `midiToFreq`，修復暫停頁誤點當前難度洗白比分並同步 `aria-pressed` 與分檔 `readTierBest()`；拆分暴扣獨立 45ms 節流並將 7 處 `t=0` 改為 `audioNow` 與 `comfortMode` `0.78` 柔音；補齊重開／切檔／離開／卸載 `persistScore()`、`handleKeyDown` 焦點／修飾鍵／`e.repeat`/方向鍵 `preventDefault` 守衛、彈窗 `aria-labelledby`/`preventScroll` 與 `destroy()` 釋放，全館 30/30 通用合約測試通過。

<details>
<summary>歷史里程碑（v2.17.0–v2.105.0，點擊展開）</summary>

- **v2.99.0–v2.105.0**：主軸 D 深化《霓虹聚塊》《星雨接接樂》《光稜打磚塊》《稜鏡掃雷》《光稜分流》《光稜泡泡龍》《霓虹彈珠台》修復破紀錄誤播／重開卸載漏存分／重複記次／`Ctrl/Cmd+R` 劫持與拖曳重排，接入 `dailySeed` 並補齊觸控暫停鈕、鍵盤焦點與 ARIA 守衛。
- **v2.93.0–v2.98.0**：主軸 D 連續深化《霓虹滑翔》《霓虹地鼠衝刺》《光稜三消》《星軌彈射》《棱鏡點格》《霓虹四子棋》接入 `dailySeed`（涵蓋 5 大象限）、統一 FeelKit 8 參數與 `audioNow` 柔音、消除每幀 GC／重排並補齊行動端 HUD 與無障礙焦點守衛（Test 27–30）。
- **v2.85.0–v2.92.0**：主軸 D 連續深化《霓虹落塊》《霓虹貪吃蛇》《霓虹 2048》《星刃斬光》《星際合成彈珠》《星盾攔截》《光環節拍》《光稜數獨》接入 `dailySeed`（達成 5/5 象限全覆蓋）、三檔難度分級、分檔 `DRM2-` `trackId` 與零 GC／無障礙強化（Test 19–26）。
- **v2.84.0**：全館 44/44 `comfortMode` 畫布濾鏡、`keydown` 焦點守衛、`<canvas>` `aria-label` 與大廳文案同步（Test 18）。
- **v2.83.0**：主軸 E 第三波上架 #44《棱鏡點格 PRISM BOXES》（4×4 空間奪陣・3 檔 AI + 同機 2P，Test 17）。
- **v2.82.0**：全館 43/43 DOM 彈窗 `role="dialog"`、純圖示按鈕 `aria-label` 與卸載 DOM 清理清零（Test 16）。
- **v2.81.0**：主軸 E 第二波上架 #43《光環節拍 PULSE RING》（單指極座標 96/120/144 BPM 節奏，Test 15）。
- **v2.80.0**：主軸 E 第一波《星弈翻盤 PRISM REVERSI》同機雙人對弈與 `DRM2-` 2P 隔離（Test 14）。
- **v2.79.0**：全館 42/42 共用按鈕／HUD／彈窗 CSS 與 44px 觸控熱區合約清零（Test 13）。
- **v2.76.0–v2.78.0**：主軸 D《稜鏡掃雷》／《霓虹滑翔》三檔客觀難度與全館零每幀漸層 GC 閉環（Test 5/11/12）。
- **v2.73.0–v2.75.0**：主軸 D《節拍重擊》6 曲庫 + 藍牙延遲校準、《光稜打磚塊》三檔難度與全館 FeelKit 契約清零（Test 8–10）。
- **v2.68.0–v2.72.0**：主軸 A/B/C 結案 — `sw.js` 11 檔核心預快取＋按需快取、統一合約驗證腳本、5 大象限導覽列、每日挑戰與全館 1–3 星進度（Test 1–7）。
- **v2.17.0–v2.67.0**：擴充至 42 款跨類型純 ESM 卡帶與核心底座（`AudioEngine`、`FeelKit`、`DRM2-`、`comfortMode`）強化。

</details>
