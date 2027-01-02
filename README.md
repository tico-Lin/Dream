# Dream 2.0 — 現代版跨平台遊戲天堂（Arcade Hub）

**目前版本：`v2.124.0`** ｜ **44 款可玩純 ESM 獨立卡帶 + 1 款經典封存舊作（`heresy-132`）**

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

- **v2.124.0**：主軸 C + D 深化《星流連線 PRISM FLOW》接入決定性 `dailySeed` 關卡順序與 D4 對稱變換（全館第 38/44 款達 86.4%，**邏輯益智象限 14/15→15/15 成為第二個 100% 滿貫象限**）× 修復 `5×5`/`6×6` 跨檔分數／連勝污染與每幀 GC／輸入無障礙缺陷 — `engine.js` 維持雙參數建構相容，以獨立 `fxSeed` 隔離粒子 PRNG、安全正規化 `dailySeed === 0`、保留單調 `levelIndex` 並以無狀態雜湊驅動 192 種 D4 每日同盤盤面，`setGridSize()` 完整重設單局狀態並複用 `_stats`、清除死變數 `dragStartLen`；`index.js` 嚴守零新增 CSS 與 Test 59 零壓力合規，補齊 `5x5`/`6x6` `trackId`（含 `5x5` 舊紀錄回退）與統一 `switchGridSize()` 重設防灌水，狀態列（`y = 172` 嚴守安全區）與過關彈窗顯示 `每日同盤` 與 `NEW BEST! 刷新紀錄`，統一 `audioNow()`／`comfortMode` `0.76` 柔音與過關和弦仲裁，內聯格心座標消除每幀 ~84+ 物件 GC、快取 `lastHudGridSize` 與 `canvasRect`、補齊修飾鍵／`SELECT`／`e.repeat`／多指 `isPrimary` 守衛、`<canvas role="img">`、`aria-labelledby`＋`preventScroll` 焦點與冪等 `destroy()`，全館 30/30 通用合約測試通過。
- **v2.123.0**：主軸 D 專項強化《星弧排球 NEON VOLLEY》P1 鍵盤焦點防護、暫停凍結、同幀和弦仲裁、零 GC／重排與生命週期清理（零 CSS、零存檔 Schema 變動，嚴守 Test 58 即時暫停合約）— `engine.js` 於 `pause()` 同步清零 `pJumpBuffer` 杜絕恢復瞬間殘留起跳；`index.js` 補齊 `handleKeyDown` 修飾鍵（`Ctrl/Cmd/Alt`）、互動元件焦點（`INPUT`/`TEXTAREA`/`SELECT`/`BUTTON`/`isContentEditable`/`[data-ui-control]`）與 `e.repeat` 守衛，修復 `frame()` 暫停期間未凍結 `feel.step()`／`flushEvents()` 與背景回復 `dt <= 0.05s` clamp；於 `flushEvents()` 加入同幀和弦優先級仲裁（消除勝局＋破紀錄同幀 3 次 `playChord` 疊音爆音）、`audioNow()` 安全時鐘、標準 Hz 點擊音與 `comfortMode` `0.76` 柔音；複用 `_pt` 消除 `pointermove` 物件 GC、快取 `lastHudDiff` 停止每幀寫入難度按鈕 DOM、移除 `pointerdown` 冗餘重排、補齊多指 `isPrimary`／左鍵守衛、`<canvas role="img">`、彈窗 `aria-labelledby`＋`preventScroll` 焦點與冪等 `destroy()`（安全釋放 `pointerCapture`、`feel.reset()` 與方向鍵歸零），全館 30/30 通用合約測試通過。
- **v2.122.0**：主軸 C + D 深化《霓虹四子棋 NEON CONNECT》接入分檔獨立鹽值決定性 `dailySeed`（全館第 37/44 款達 84.1%，**策略對弈象限率先 3/4→4/4 達成 100% 滿貫**）× 修復硬編碼 `0x20261230` 種子、拆離粒子 RNG 污染與跨難度 `trackId` 隔離 — `engine.js` 將 `_spawnParticles()` 改走獨立 `Math.random()` 徹底隔離 AI 決策 PRNG，外提 `WIN_DIRS` 消除 `_checkWinAt()` 每呼叫陣列 GC，新增安全 `normalizeSeed()`（`seed === 0` 轉 `0x9e3779b9`）、`setSeed()`、`resetSession()` 與 `setMode`/`newMatch` 種子支援；`index.js` 嚴守零新增 CSS 與 Test 59 零壓力合規，以分檔防撞種子驅動開局與重開並於安全區標示 `每日同盤` 與 `NEW BEST!`，補齊 `trackId`（含標準檔舊紀錄回退）與 HUD `最佳` 顯示、切檔先結算再清零防跨檔灌水、`audio?.unlock?.()` 與標準 Hz 點擊音（`748/626/374/571..775/510 Hz`）、移除 `pointerdown` 冗餘重排、多指 `isPrimary` 防護、`<canvas role="img">` 及冪等 `destroy()`，全館 30/30 通用合約測試通過。
- **v2.121.0**：主軸 C + D 深化《極速霓虹衝刺 NEON DRIFT》接入跨局決定性 `dailySeed`（全館第 36/44 款突破八成達 81.8%，街機反應象限 9/12→10/12 達 83.3%）× 零 `engine.js` 改動、零新增 CSS、修復暫停漏凍 `feel.step()` 與畫布／表單無障礙守衛 — 完整利用既有無粒子污染的 `NeonDriftEngine(rng)` 依賴注入介面，於 `index.js` 新增 Mulberry32 `createSeededRng`（安全正規化 `dailySeed === 0`），掛載與 `startNewRun()` 皆精準重播同一組 30 秒障礙波次序列，並於暫停／結算彈窗顯示 `每日同盤` 與 `aria-labelledby`；補齊暫停期間凍結 `feel.step()`／`floatTimer`／`tetherTimer`、`<canvas role="img" aria-label="極速霓虹衝刺遊戲畫布">`（相容無 DOM 測試環境）、`SELECT`/`isContentEditable` 鍵盤守衛、多指 `isPrimary` 防護、具名 HUD 按鈕監聽解除與冪等 `destroy()`，全館 30/30 通用合約測試與 147 項 `verify-dream2` 核心回歸測試全數通過。
- **v2.120.0**：主軸 C + D 深化《光稜接龍 PRISM PEAKS》接入分檔獨立鹽值決定性 `dailySeed`（全館第 35/44 款達 79.5%，邏輯益智象限 13/15→14/15 達 93.3%）× 拆離粒子 RNG 污染、修復 P0 `seed === 0` 吞沒／`destroy()` 重複存分灌水 `plays`／中斷漏存分與 `Ctrl/Cmd` 鍵盤劫持 — `engine.js` 將 `_spawnBurst()` 改走獨立 `Math.random()` 徹底杜絕視覺粒子干擾發牌序列、安全正規化 `seed === 0` 並補齊 `setSeed()` 與重開指定種子支援（100% 保留雙參數建構與逆向可解演算法）；`index.js` 嚴守零新增 CSS 與 Test 59 零壓力合規，於掛載／切檔／重開接入分檔防撞種子（過關續局順推每日序列），狀態列與結算橫幅顯示 `每日同盤` 與 `NEW BEST · 刷新紀錄`，補齊 `lastSavedScore` 去重與 `trackId` 分檔紀錄；修正 `playUiClick` Hz 誤傳（`748/626/374 Hz`）、改採安全 `audioNow()`／`audio?.unlock?.()` 與 `comfortMode` `0.76` 柔音；複用 `_cardOpts` 消除每幀物件 GC、移除 `pointerdown` 冗餘 `getBoundingClientRect()` 重排、補齊修飾鍵／`SELECT`／`e.repeat` 與多指 `isPrimary` 守衛、`<canvas role="img">` 及冪等 `destroy()`，全館 30/30 通用合約測試通過。
- **v2.119.0**：主軸 C + D 深化《星梯躍升 NEON CLIMB》接入跨局決定性 `dailySeed`（全館第 34/44 款達 77.3%，拉升並列最低象限「街機反應」由 8/12→9/12 達 75.0%）× 徹底拆離粒子 RNG 污染、修復 P0 重開漏存分／`Ctrl/Cmd+R` 劫持／暫停漏凍 `feel.step()` 與 `BEST` 基準線偏差 — `engine.js` 將 `_spawnParticles()` 改走獨立 `Math.random()` 確保同種子平台序列不受粒子池影響並安全處理 `seed === 0`；`index.js` 維持零新增 CSS 與 Test 58 暫停合約，於暫停／結算顯示 `每日同盤`、補齊重開／離開保底存分與結算 `NEW BEST` 慶祝徽章、凍結暫停動畫與 `180ms` 恢復防誤觸；修正 `BEST` 基準線彈簧計分偏差、修正 `playUiClick` Hz 誤傳（`460/680 Hz`）並補齊 `audio?.unlock?.()`、`audioNow()`、`45ms` 彈跳節流與 `comfortMode` `0.76` 柔音；外提凍結 `FRAGILE_DASH`/`BEST_DASH`/`SOLID_DASH` 與 `cachedBestLabel` 並移除死變數 `canvasRect`/`prevBest`，補齊鍵盤修飾鍵／表單／按鈕焦點／`e.repeat` 守衛、多指 `isPrimary` 防護、`<canvas role="img">`、`aria-labelledby`/`preventScroll` 焦點與冪等 `destroy()`，全館 30/30 通用合約測試通過。

<details>
<summary>歷史里程碑（v2.17.0–v2.118.0，點擊展開）</summary>

- **v2.99.0–v2.118.0**：主軸 D 深化《霓虹聚塊》《星雨接接樂》《光稜打磚塊》《稜鏡掃雷》《光稜分流》《光稜泡泡龍》《霓虹彈珠台》《霓虹氣墊球》《光路旋轉》《光輪飛刃》《星群防衛》《霓虹連連看》《霓虹躍遷》《星環躍遷》《光稜滑盤》《霓虹關燈》《光域擴散》《光音記憶陣》《霓虹疾斬》《星弈翻盤》修復破紀錄誤播／重開卸載漏存分／重複記次／`Ctrl/Cmd+R` 劫持、暫停凍結與拖曳重排，接入 `dailySeed` 並補齊觸控暫停鈕、鍵盤焦點與 ARIA 守衛。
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
