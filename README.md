# Dream 2.0 — 現代版跨平台遊戲天堂（Arcade Hub）

**目前版本：`v2.97.0`** ｜ **44 款可玩純 ESM 獨立卡帶 + 1 款經典封存舊作（`heresy-132`）**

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

- **v2.97.0**：主軸 D 王牌深化《棱鏡點格 PRISM BOXES》接入 `dailySeed` 每日同盤（全館第 13 款，策略對弈象限 1/4→2/4）× FeelKit 8 參數護眼、零重複音效與鍵盤焦點防劫持 — 維持 `engine.js` 零改動與 2P 單人榜隔離，移除與大廳重複之 `playNewBestFanfare()`、補齊 4 處 `audioNow` 時鐘與護眼柔音、升級 4 處舊版 FeelKit 呼叫為標準 8 參數並修正 `feel.render(ctx)`、快取 `canvasRect` 與重用 `pointerWorld` 消除移動熱路徑 GC、補齊 `canvas`/`overlay` `aria-label`、`preventScroll` 焦點、`onKeyDown` 修飾鍵／重複鍵／按鈕焦點守衛、`startNewRun()` 先存檔與 `destroy()` 完整清理，全館 30/30 通用合約測試通過（44/44 卡帶全綠）。
- **v2.96.0**：主軸 D 王牌深化《星軌彈射 STAR RICOCHET》接入 `dailySeed` 每日同盤（全館第 12 款，物理彈射象限 1/10→2/10）× 連射瞄準劫持修復、FeelKit 8 參數 `comfortMode` 與零 GC 強化 — 保留 `engine.js` 零改動與 Test 59 零壓力慣例，修復拖曳中按鍵發射導致後續彈珠遭指標改向之缺陷與重開／結算 HUD 髒快取失步，升級 3 處 `FeelKit.spawnBurst` 為標準 8 參數並補齊發射 `playKick` 護眼音量衰減、改用純數字快取消除 `render()` 每幀漸層鍵字串配置、移除冗餘 `loadState()` 與死碼備援、補齊 `canvas`/`overlay` `aria-label`、`#srScore` `aria-live="polite"`、結算 `KeyR`/`Space`/`Enter` 快速重開與具名監聽器／`feel.reset()` 完整卸載，新增 Test 30（30/30 PASS）。
- **v2.95.0**：主軸 D 王牌深化《光稜三消 PRISM MATCH》接入 `dailySeed` 每日同盤（全館第 11 款）× 音效時鐘／FeelKit／零 GC 與無障礙升級 — 保留 `engine.js` 零改動與 Test 59 零壓力慣例，修正 4 處硬編碼 `t=0` 音訊排程改用 `audio?.currentTime || 0`、升級舊版 4 參數 `FeelKit.spawnBurst`/`spawnRing` 為完整 8 參數並落實 `comfortMode` 柔化與靜態提示框、消除 `render()` 每幀 `shake` 物件與 `[hintA, hintB]` 陣列配置、移除重複 `playNewBestFanfare` 並補齊重開／卸載前自動存分、補齊 `canvas`/`overlay` `aria-label`、`preventScroll` 焦點、修飾鍵守衛與 `KeyR` 快速重開，新增 Test 29（29/29 PASS）。
- **v2.94.0**：主軸 D 王牌深化《霓虹地鼠衝刺 NEON WHACK》接入 `dailySeed` 每日同盤（全館第 10 款）× 修復 `DRM2-` 持久化與事件／佈局缺陷 — 保留 `engine.js` 零 GC 9 格 TypedArray 與三檔節奏基準零變動，修復 `recordGameResult` 欄位錯配（`bestCombo`/`detail` -> `combo`/`rank`/`trackId`）與防膨脹評價（含 `standard` 舊存檔相容）、移除重複 `playNewBestFanfare`、快取 `viewDpr`/`viewW`/`viewH` 消除每幀 `container.clientWidth` 佈局重算、改用 `feel.triggerHitStop(0.02, comfort)` 並補齊觸覺回饋、`Escape` 先暫停、完整 A11y 焦點守衛與 5 處洩漏點擊監聽器卸載清理，新增 Test 28（28/28 PASS）。
- **v2.93.0**：主軸 D 王牌深化《霓虹滑翔 SKY GLIDE》接入 `dailySeed` 每日同盤（全館第 9 款）× 音效／FeelKit／無障礙與生命週期修復 — 保留 `engine.js` 三檔物理常數與零 GC TypedArray 基準零變動，移除 `persistScore()` 於切檔／離場／卸載誤播 `playNewBestFanfare` 之缺陷並補齊 `startNewRun()` 重開前落盤，全面統一 `FeelKit.spawnBurst`/`spawnRing` 標準 8 參數簽章並補傳 `comfortMode` 柔化、新增結算 `KeyR`/`Space`/`Enter` 快速重開、`canvas` `aria-label`、修飾鍵與焦點保護及完整漸層快取釋放，新增 Test 27（27/27 PASS）。
- **v2.92.0**：主軸 D 王牌深化《光稜數獨 PRISM SUDOKU》接入 `dailySeed` 每日同盤（全館第 8 款）× 分檔 `DRM2-` `trackId` 與零 GC／無障礙升級 — 保留 `engine.js` 4×4／6×6 100% 唯一解生成器零變動，修復三檔分數混榜改寫為 `trackId` 分檔與 `S/A/B/C` 評價（含 `standard` 舊存檔相容與中途重開／切檔／離場自動存分），提升 `CONFLICT_DASH` 消除每幀陣列配置、快取 `viewDpr`、補齊 `role="group"`/`aria-pressed`/`aria-label`/`onKeyDown` 焦點守衛與 `bgGradComfort` 清理，嚴守 Test 59 零壓力回合制慣例，新增 Test 26（26/26 PASS）。
- **v2.91.0**：主軸 D 王牌深化《光環節拍 PULSE RING》節奏音樂象限首款 `dailySeed` 接線（全館第 7 款，正式達成 **5/5 象限每日同盤全覆蓋**）— 於 `pulse-ring/index.js` 接入 `dailySeed`／隨機雙軌種子與 `每日同盤` 標示（`engine.js` 零變動保留 100% 基準與零 GC TypedArray 譜面池），移除重複 `playNewBestFanfare` 與 `playLead` 疊音、修正跨檔位 `getBestForMode` 誤判、補齊 `syncHud` 髒標記、中途重開／切檔先落盤、`RESUME_GUARD_MS` 防誤觸、`window.blur` 自動暫停、`comfortMode` 擴散環柔化、完整 A11y 焦點守衛與 `README.md` 歷史折疊瘦身，新增 Test 25（25/25 PASS）。
- **v2.90.0**：主軸 D 王牌深化《星盾攔截 NEON BASTION》策略對弈象限首款 `dailySeed` 接線（全館第 6 款）× 分檔 `DRM2-` `trackId` 與防膨脹評價 — 保留原 `relaxed`/`standard`/`challenge` 基準與零 GC TypedArray SoA 池，修復 `recordGameResult` 欄位錯配（`bestCombo`/`detail` -> `combo`/`rank`/`trackId`）與重複新紀錄號角、補齊 `rawScore` 防膨脹評價、中途存分、常數化 `ENEMY_DASH` 消除每幀 GC、`comfortMode` 靜態待命環、完整 A11y 鍵盤與 teardown 清理，新增 Test 24（24/24 PASS）。
- **v2.89.0**：主軸 D 王牌深化《星際合成彈珠 ORBIT MERGE》三檔客觀難度 × 物理彈射象限首款 `dailySeed` 接線（全館第 5 款）— 導入「輕鬆／標準／挑戰」三檔重力、危險線寬限、冷卻與倍率分級（`standard` 100% 保留原物理基準，零 GC 複用與共用 `.pb-mode-bar`）、防膨脹 `rawScore` 評價與分檔 `DRM2-` `trackId` 存檔，同步修復 1→10 演化列 `engine.maxTier` 欄位筆誤、補齊中途存分、`visibilitychange`/`blur` 自動暫停與無障礙鍵盤守衛，並收斂舊里程碑釋出 `README.md` 空間，新增 Test 23（23/23 PASS）。
- **v2.88.0**：主軸 D 王牌深化《星刃斬光 NEON SLICE》全館第 4 款 `dailySeed` 接線 × 分檔 `DRM2-` 存檔與防膨脹評價 — 修復 `neon-slice` 寫死種子導致一般局波次千篇一律及 `mode` 欄位遭 `storage.js` 靜默丟棄之問題，改接 `dailySeed`／隨機雙軌種子與分檔 `trackId`（`easy`/`standard`/`challenge`）最佳分，導入 `rawScore` 防膨脹評價、中途重開／切檔／`destroy()` 自動存分與 `handleKeyDown` 焦點守衛，新增 Test 22（22/22 PASS）。
- **v2.87.0**：主軸 D 王牌深化《霓虹 2048 GRID 2048》三檔客觀難度 × 全館第 3 款 `dailySeed` 確定性接線 — 於 `grid-2048` 導入「輕鬆（100% 2 塊／1024 里程碑）／標準（90/10 經典基準）／挑戰（75/25 高壓／1.3×）」三檔分級與防膨脹 `rawScore` 評價（零 GC 複用與共用 `.pb-mode-bar`）、對接 `dailySeed` 實現確定性開局與 `DRM2-` 分檔 `trackId` 存檔，同步補齊單次觸發 `persistScore()`（防中途離場丟分與重複號角）、護眼慶祝環、`aria-label` 與 `onKeyDown` 完整守衛，新增 Test 21（21/21 PASS）。
- **v2.86.0**：主軸 D 王牌深化《霓虹貪吃蛇 NEON SNAKE》三檔客觀節奏 × 全館第 2 款 `dailySeed` 確定性接線 — 於 `neon-snake` 導入「輕鬆／標準／挑戰」三檔邏輯斯 S 曲線速度與倍率分級（`standard` 100% 保留原基準，零 GC TypedArray 複用與共用 `.pb-mode-bar`）、對接 `app.js` `dailySeed` 實現確定性食物生成與 `DRM2-` 分檔 `trackId` 存檔，同步補齊單次觸發 `persistScore()`（修復中途離場/重開丟分與重複號角）、`<canvas>`/`overlay` 無障礙標籤與 `onKeyDown` 完整互動控制項守衛，新增 Test 20（20/20 PASS）。
- **v2.85.0**：主軸 D 王牌深化《霓虹落塊 NEON TRIS》三檔客觀難度 × 全館首發 `dailySeed` 確定性接線 — 於 `neon-tris` 導入「輕鬆／標準／挑戰」三檔重力、鎖定延遲與倍率分級（零 GC TypedArray 複用與共用 `.pb-mode-bar`）、成為全館首款對接 `app.js` `dailySeed` 的確定性雙 7-Bag 卡帶，同步修復 `DRM2-` `D` 評級降級失真、分檔 `trackId` 存檔、`onKeyDown` 組合鍵與按鈕焦點防護、`FeelKit` 標準參數序與 `render()` 零每幀陣列/閉包配置，新增 Test 19（19/19 PASS）。

<details>
<summary>歷史里程碑（v2.17.0–v2.84.0，點擊展開）</summary>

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
