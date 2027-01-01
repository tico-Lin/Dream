# Dream 2.0 — 現代版跨平台遊戲天堂（Arcade Hub）

**目前版本：`v2.105.0`** ｜ **44 款可玩純 ESM 獨立卡帶 + 1 款經典封存舊作（`heresy-132`）**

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

- **v2.105.0**：主軸 D 王牌深化《霓虹彈珠台 NEON PINBALL》接入 `dailySeed` 每日同盤（全館第 20 款，物理彈射象限 4/10→5/10）× 補齊觸控暫停鈕、修復平手誤判新紀錄、獨立音效節流與零 GC 強化 — 維持 `engine.js` 零改動、零新增 CSS、Test 58 嚴格暫停與 `verify-v246` 合約，以無衝突雜湊映射接入 `dailySeed`（含 `0` 邊界與重開同盤）並於開局提示／暫停／結算顯示 `每日同盤`；於 `.bd-hud-right` 補齊既定 `.bd-btn-icon` `⏸` 觸控暫停鈕與暫停退出鈕，並刪除死碼 `midiToFreq`；以 `recordGameResult().isNewBest` 與 `resultSaved` 修復平手誤判「新紀錄！彈珠大師」並於重開／離開／卸載先行存分；拆分 `EVT_BUMPER`/`EVT_SLINGSHOT`/`EVT_FLIP_HIT` 三通道 45ms 節流並將 8 處硬編碼 `t=0` 改為 `audioNow` 與 `comfortMode` `0.78` 柔音；外提 `DRAIN_DASH`、移除每幀 `shake` 物件與重複 `getSettings()`、於 `STATUS_PAUSED` 凍結震動與火花、快取 `canvasRect`；補齊 `restartGame()` 方向鍵歸零、`handleKeyDown` 修飾鍵／表單／按鈕焦點／`e.repeat` 與方向鍵 `preventDefault`、彈窗 `aria-labelledby`/`preventScroll` 焦點及 `destroy()` 完整釋放，全館 30/30 通用合約測試通過。
- **v2.104.0**：主軸 D 王牌深化《光稜泡泡龍 PRISM BUBBLE》接入 `dailySeed` 每日同盤（全館第 19 款，物理彈射象限 3/10→4/10）× 拖曳零重排、暫停粒子凍結、音訊時鐘與無障礙強化 — 維持 `engine.js` 零改動、零新增 CSS、Test 58 嚴格暫停與 `verify-v249` 合約，以零衝突種子映射接入 `dailySeed`（含 `0` 邊界與重開同盤）並於開局提示／暫停／結算顯示 `每日同盤`；於 `resize()`／`pointerdown()` 快取 `canvasRect` 消除 120Hz 拖曳強制重排，外提 `DANGER_DASH`/`RAY_DASH` 與快取 `dropsLeft` 字串消除每幀 GC，並於 `STATUS_PAUSED` 凍結震動與粒子推進；修正 5 處硬編碼 `t=0` 音訊排程改用 `audioNow` 與 `comfortMode` `0.78` 柔音；補齊 `restartGame()` 先存分與方向鍵歸零、`handleKeyDown` 修飾鍵／表單／按鈕焦點與 `e.repeat` 守衛、暫停 `KeyR` 與結算 `Escape`、彈窗 `aria-labelledby`/`preventScroll` 焦點及 `destroy()` 完整釋放，全館 30/30 通用合約測試通過。
- **v2.103.0**：主軸 D 王牌深化《光稜分流 PRISM SORT》修復破紀錄重複音效、`trackId` 三檔混分與 `render()` 每幀物件／陣列 GC × 接入 `dailySeed` 每日同盤（全館第 18 款，邏輯益智象限 6/15→7/15）— 維持 `engine.js` 零改動、零新增 CSS 與 Test 59 零壓力回合制規範，移除與大廳重複之 `playNewBestFanfare()`、統一 `audio?.currentTime` 與 `comfortMode` `0.78` 柔音增益；補齊 `trackId: engine.modeId` 分檔存分（平滑相容舊版 `standard` 成績）與 `lastPersistedScore` 去重及離開／切檔／卸載存分；以零衝突種子映射接入 `dailySeed`（含 `0` 邊界與三檔自然分流）並於過關彈窗標註 `每日同盤`；以模組暫存物件與複用圓角陣列徹底消除每幀 50+ 物件與陣列配置；補齊 `onKeyDown` 修飾鍵／表單／按鈕焦點守衛、`Escape` 存分退出、`<canvas>` `aria-label`、難度列 `role="group"`/`aria-pressed` 與 `destroy()` 完整清理，全館 30/30 通用合約測試通過。
- **v2.102.0**：主軸 D 王牌深化《稜鏡掃雷 PRISM SWEEP》修復過關無條件誤播破紀錄音效 × 接入 `dailySeed` 每日同盤（全館第 17 款，邏輯益智象限 5/15→6/15）、存分去重與鍵盤／無障礙強化 — 維持 `engine.js` 零改動、零新增 CSS、Test 11 與 Test 59 零壓力回合制規範，移除 `EVT_WIN` 誤播且與大廳重複之 `playNewBestFanfare()` 並統一 `audio?.currentTime` 與 `comfortMode` 柔音增益；三檔難度搭配連勝盤次鹽值派生決定性 `makeMulberry32` 種子確保同日同檔一致且連勝不重複盤面，於開局提示與結算顯示 `每日同盤`；加入 `lastPersistedScore` 防重覆記次並於重開／卸載補齊 `persistBestScore()`；補齊 `onKeyDown` 修飾鍵／表單／按鈕焦點與 `e.repeat` 守衛、結算 `Escape`/`R` 快捷鍵，以及 `<canvas>` `aria-label`、彈窗 `aria-labelledby`、`type="button"` 與漸層快取釋放，全館 30/30 通用合約測試通過。
- **v2.101.0**：主軸 D 王牌深化《光稜打磚塊 PRISM BREAKER》接入 `dailySeed` 每日同盤（全館第 16 款，物理彈射象限 2/10→3/10）× 修復重開／卸載漏存分、`Ctrl/Cmd+R` 快捷鍵劫持與護眼柔音／無障礙強化 — 維持 `engine.js` 零改動、零新增 CSS、Test 9 與 Test 58 嚴格暫停規範，三檔難度以獨立鹽值派生決定性 `mulberry32` 種子並於結算顯示 `・每日同盤`；於 `startNewRun()` 與 `destroy()` 補齊 `persistScore()` 杜絕重開、切檔或卸載遺失分數；補齊 `onKeyDown` `SELECT`/`isContentEditable` 與 `meta`/`ctrl`/`alt` 修飾鍵守衛及結算 `Escape` 返回大廳；統一 `audio?.currentTime` 與 `comfortMode` 柔音增益、抽離共用 `computeRank()`、補齊 `<canvas>` `aria-label`、彈窗 `aria-labelledby`、`type="button"` 與 `destroy()` 快取釋放，全館 30/30 通用合約測試通過。
- **v2.100.0**：主軸 D 王牌深化《星雨接接樂 PULSE CATCH》修復 P0 `playHat` 護眼音量參數錯位 × 接入 `dailySeed` 每日同盤（全館第 15 款，街機反應象限 4/12→5/12）、零重排快取與鍵盤焦點強化 — 維持 `engine.js` 零改動、零新增 CSS 與 Test 58 嚴格暫停規範，修正 `playHat(nowSec, false, comfort ? 0.12 : 0.18)` 消除誤播開鈸與 2.2×–3.3× 過響缺陷並統一 `audio?.currentTime`；建構與 `startNewRun()` 皆重建 `makeMulberry32(dailySeed)` 確保同日重開完全同盤並於結算顯示 `・每日同盤`；於 `computeLayout()`／`onPointerDown()` 快取 `canvasRect` 消除滑鼠移動強制重排；補齊 `onKeyDown` 按鈕／表單焦點防劫持、`e.repeat`、暫停／結算 `R` 重開與 `Escape` 退出，以及 `<canvas>` `aria-label`、彈窗 `aria-labelledby`、`type="button"` 與 `destroy()` 存分／快取歸零，全館 30/30 通用合約測試通過。
- **v2.99.0**：主軸 D 王牌深化《霓虹聚塊 BLOCK FLUX》接入 `dailySeed` 每日同盤（全館第 14 款，邏輯益智象限 4/15→5/15）× 修復重複計分與鍵盤焦點劫持、零重排拖曳與零 GC 強化 — 維持 `engine.js` 零改動、零新增 CSS 與 Test 59 零壓力慣例，建構與重開皆重建 `makeMulberry32(dailySeed)` 確保同日重開完全同盤並於結算副標顯示 `・每日同盤`；補齊 `resultRecorded` 防呆杜絕單局重複累計 `plays`；修正 `onKeyDown` 按鈕／表單焦點劫持、`meta`/`ctrl`/`alt` 修飾鍵、`e.repeat` 連發、拖曳期間鍵盤狀態競爭並補上 `Escape` 取消／返回與結算 `R` 重開；快取 `canvasRect` 與純量 `dragVx`/`dragVy` 消除拖曳重排與每幀物件 GC；對齊 `audioNow` 與 `comfortMode` 柔音增益、補齊 `canvas`/`overlay` ARIA 與 `preventScroll` 焦點、清理 5 處死碼並強化 `destroy()` 釋放，全館 30/30 通用合約測試通過。

<details>
<summary>歷史里程碑（v2.17.0–v2.98.0，點擊展開）</summary>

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
