# Dream 2.0 — 現代版跨平台遊戲天堂（Arcade Hub）

**目前版本：`v2.88.0`** ｜ **44 款可玩純 ESM 獨立卡帶 + 1 款經典封存舊作（`heresy-132`）**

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

- **v2.88.0**：主軸 D 王牌深化《星刃斬光 NEON SLICE》全館第 4 款 `dailySeed` 接線 × 分檔 `DRM2-` 存檔與防膨脹評價 — 修復 `neon-slice` 寫死種子導致一般局波次千篇一律及 `mode` 欄位遭 `storage.js` 靜默丟棄之問題，改接 `dailySeed`／隨機雙軌種子與分檔 `trackId`（`easy`/`standard`/`challenge`）最佳分，導入 `rawScore` 防膨脹評價、中途重開／切檔／`destroy()` 自動存分與 `handleKeyDown` 焦點守衛，新增 Test 22（22/22 PASS）。
- **v2.87.0**：主軸 D 王牌深化《霓虹 2048 GRID 2048》三檔客觀難度 × 全館第 3 款 `dailySeed` 確定性接線 — 於 `grid-2048` 導入「輕鬆（100% 2 塊／1024 里程碑）／標準（90/10 經典基準）／挑戰（75/25 高壓／1.3×）」三檔分級與防膨脹 `rawScore` 評價（零 GC 複用與共用 `.pb-mode-bar`）、對接 `dailySeed` 實現確定性開局與 `DRM2-` 分檔 `trackId` 存檔，同步補齊單次觸發 `persistScore()`（防中途離場丟分與重複號角）、護眼慶祝環、`aria-label` 與 `onKeyDown` 完整守衛，新增 Test 21（21/21 PASS）。
- **v2.86.0**：主軸 D 王牌深化《霓虹貪吃蛇 NEON SNAKE》三檔客觀節奏 × 全館第 2 款 `dailySeed` 確定性接線 — 於 `neon-snake` 導入「輕鬆／標準／挑戰」三檔邏輯斯 S 曲線速度與倍率分級（`standard` 100% 保留原基準，零 GC TypedArray 複用與共用 `.pb-mode-bar`）、對接 `app.js` `dailySeed` 實現確定性食物生成與 `DRM2-` 分檔 `trackId` 存檔，同步補齊單次觸發 `persistScore()`（修復中途離場/重開丟分與重複號角）、`<canvas>`/`overlay` 無障礙標籤與 `onKeyDown` 完整互動控制項守衛，新增 Test 20（20/20 PASS）。
- **v2.85.0**：主軸 D 王牌深化《霓虹落塊 NEON TRIS》三檔客觀難度 × 全館首發 `dailySeed` 確定性接線 — 於 `neon-tris` 導入「輕鬆／標準／挑戰」三檔重力、鎖定延遲與倍率分級（零 GC TypedArray 複用與共用 `.pb-mode-bar`）、成為全館首款對接 `app.js` `dailySeed` 的確定性雙 7-Bag 卡帶，同步修復 `DRM2-` `D` 評級降級失真、分檔 `trackId` 存檔、`onKeyDown` 組合鍵與按鈕焦點防護、`FeelKit` 標準參數序與 `render()` 零每幀陣列/閉包配置，新增 Test 19（19/19 PASS）。
- **v2.84.0**：全館 44/44 護眼畫布濾鏡、鍵盤焦點守衛與大廳文案同步 — 擴充 `styles/hub.css` `body.comfort` 畫布濾鏡涵蓋全館 44/44 卡帶（修復原本 26/44 卡帶未套用護眼降眩光濾鏡的盲區）、為 `neon-connect`／`prism-peaks`／`prism-putt` 補齊 `keydown` 焦點控制項守衛避免攔截按鈕操作、補齊 4 款卡帶 `<canvas>` `aria-label`（達成 44/44）、修復 `prism-flow` 切分頁 `dt` 上限鉗制、同步 `index.html` 44 款與 132 星文案，並新增 `verify-all-cartridges.mjs` Test 18（18/18 PASS）。
- **v2.83.0**：主軸 E 第三波（第 44 款精品卡帶・補齊策略對弈象限＋第 2 款同機雙人對弈）— 上架 4×4 空間點格奪陣卡帶《棱鏡點格 PRISM BOXES》（`src/games/prism-boxes/`），內建輕鬆／標準／挑戰三檔零 GC 鏈長 AI 與同機雙人 2P、圍成方格連下機制、青色 ○／玫紅 ◆ 雙編碼領地、複用 `.pb-mode-bar`（零 CSS 改動）、`role="dialog"` 彈窗無障礙、`DRM2-` 2P 嚴格隔離（維持 `sw.js` 11 檔核心預快取＋按需快取），並新增 `verify-all-cartridges.mjs` Test 17（17/17 PASS）。
- **v2.82.0**：全館 43/43 DOM 彈窗無障礙、純圖示按鈕 `aria-label` 與卸載 DOM 清理契約清零 — 針對具 DOM 彈窗的 8 款卡帶（`neon-bastion`、`neon-billiards`、`neon-chop`、`neon-maze`、`neon-slice`、`neon-whack`、`prism-sort`、`prism-sudoku`）共 10 處彈窗補齊 `role="dialog"`、`aria-modal="true"`、`aria-labelledby`/`aria-label` 與主操作鈕 `.focus()`（零 CSS 改動），同步補齊 4 處純圖示鈕（`⏸`/`↩`/`↻`）`aria-label` 與 4 款卡帶（`neon-orbit`、`neon-tris`、`prism-lights`、`prism-slide`）卸載 `container.innerHTML = ""` 防殘留，並於 `verify-all-cartridges.mjs` 新增 Test 16 全館靜態＋執行期守門。
- **v2.81.0**：主軸 E 第二波（第 43 款精品卡帶・補齊節奏音樂象限）— 上架單指極座標圓環 BPM 節奏卡帶《光環節拍 PULSE RING》（`src/games/pulse-ring/`），與《節拍重擊》垂直下落譜面完全差異化；內建輕鬆 96／標準 120／挑戰 144 BPM 三檔客觀節奏、零 GC `TypedArray` 譜面與快取漸層、圓環／菱形雙編碼節點、全域 `audioOffsetMs` 延遲補償、Web Audio 現場律動與 `DRM2-` 分級存檔（維持 `sw.js` 11 檔核心預快取＋按需快取），並新增 `verify-all-cartridges.mjs` Test 15。
- **v2.80.0**：主軸 E 第一波（全館首款同機雙人對弈）— 《星弈翻盤 PRISM REVERSI》複用 HUD 模式鈕擴充為「輕鬆／標準／挑戰／雙人」四檔循環，零新增按鈕與零 CSS 改動即支援同機雙人輪流對弈（青方 ○ 與紅方 ◆ 雙編碼獨立合法落點預覽與高低音階回饋）、雙人局自動跳過單人 `DRM2-` 寫分防污染，同步補齊結算彈窗 `role="dialog"`/`aria-modal` 無障礙屬性，並新增 `verify-all-cartridges.mjs` Test 14。
- **v2.79.0**：主軸 D 第七波 — 全館 42/42 卡帶共用按鈕、HUD 與結算面板樣式契約清零：單檔補齊 `styles/hub.css` 缺失之 `.primary-btn`／`.ghost-btn`／`.bd-btn-*`／`.bd-hud-*`／`.bd-result-*`／`.bd-modal*` 樣式與 `body.comfort` 降動效規則（一次修復 30/42 款卡帶裸按鈕與 55 處觸控熱區，並將 `.bd-lane-btn` 升至 `44px`），零更動卡帶 JS；新增 `verify-all-cartridges.mjs` Test 13 守門全館按鈕樣式覆蓋、44px 熱區與全域監聽零洩漏。
- **v2.78.0**：主軸 D 第六波 — 《霓虹滑翔 SKY GLIDE》補齊「輕鬆／標準／挑戰」三檔客觀節奏與光閘物理曲線（`standard` 100% 保留原手感）、零 CSS 改動複用 `.pb-mode-bar`、零 GC 陣列重用與 `DRM2-` 分級 `trackId` 最佳成績存檔，同步消除 `render()` 逐幀震動物件配置與補齊 `destroy()` 自動存分，並新增 `verify-all-cartridges.mjs` Test 12。
- **v2.77.0**：主軸 A.2 / D 第五波 — 全館 42/42 零每幀漸層 GC 漏水真正閉環：修復 `sky-glide`（2 處）、`prism-match`、`prism-lights`、`neon-billiards`、`neon-chop`、`prism-sort` 共 6 款卡帶 7 處未快取漸層（依 `comfortMode`／視窗高度快取並於 `destroy()` 釋放），並將 `verify-all-cartridges.mjs` Test 5 升級為全檔平衡括號守衛掃描（涵蓋 `Linear`/`Radial`/`Conic` 漸層，根除名稱自撞與 120 行視窗盲點）。
- **v2.76.0**：主軸 D 第四波 — 《稜鏡掃雷 PRISM SWEEP》補齊「輕鬆（6×8 / 6 雷）／標準（7×9 / 10 雷）／挑戰（7×9 / 15 雷）」三檔客觀難度、零 GC 預配置陣列切換、桌面頂部安全區防遮擋（`topSafe = 148px`）與 `DRM2-` 分級 `trackId` 最佳成績存檔，並新增 `verify-all-cartridges.mjs` Test 11。
- **v2.75.0**：主軸 D 第三波 — 全館 42 卡帶 `FeelKit` 契約清零：修復 `neon-bastion` 與 `neon-whack` 誤接 `feel.step()` 回傳值導致主迴圈凍結之 P0 缺陷、將 14 款卡帶 31 處超標 `addShake(1.2–8.5)` 正規化至 `0.10–0.60` trauma 分級、補齊 16 款卡帶 `comfortMode` 漏傳（`addShake`/`step`/`triggerHitStop`/`vibrate`）與 `neon-tris` 背景漸層快取，並新增 `verify-all-cartridges.mjs` Test 10 全館靜態防呆守門。
- **v2.74.0**：主軸 D 第二波 — 《光稜打磚塊 PRISM BREAKER》補齊「輕鬆／標準／挑戰」三檔難度（板寬、球速、生命與裝甲磚比例分級並以 `trackId` 寫入 `DRM2-`），同步補齊 `FeelKit` 擊碎震動／觸覺回饋、Web Audio 和弦／重拍／破紀錄號角與凍結虛線零 GC 優化，新增 `verify-all-cartridges.mjs` Test 9。
- **v2.73.0**：主軸 D 王牌深化 — 《節拍重擊 BEAT DROP》曲庫擴充至 6 首（新增 106 BPM City Pop《CITY LIGHTS》與 148 BPM Breakbeat《CYBER SPRINT》，完整覆蓋 92–148 BPM 曲線），並於選曲頁內嵌零外部計時器之音畫延遲校準列（±5ms 微調 + 4 拍點測中位數，`[-150, 150]ms` 即時生效並寫入 `DRM2-`），同步新增 `verify-all-cartridges.mjs` 主軸 D Test 8。
- **v2.72.0**：主軸 C 結案 — 實作零後端純日期種子「每日挑戰（Daily Seed Challenge）」與 O(1) 連勝追蹤（DST／閏年／跨年安全），並零新增欄位派生全館 1–3 星成就與進度條，大廳新增極簡單列每日挑戰橫幅（維持頂欄 4 按鈕），完整相容 `DRM2-` 舊存檔碼與跨裝置合併。
- **v2.71.0**：主軸 B 結案 — 將 42 款卡帶 16 種分類收斂為 5 大象限（節奏音樂／街機反應／邏輯益智／物理彈射／策略對弈），大廳新增精簡雙行工具列（即時搜尋、橫向分類膠囊、我的最愛星號置頂與聯動篩選的隨機開局），完整相容 `DRM2-` 存檔碼與智慧合併。
- **v2.70.0**：主軸 A.2 結案 — 修復 `neon-slice`、`prism-reversi`、`neon-bastion`、`prism-sudoku`、`neon-whack` 5 款卡帶每幀未快取背景漸層 GC 壓力（實例級依 `comfortMode`/高度快取與 `destroy` 釋放），並將 `verify-all-cartridges.mjs` 升級為全館 42/42 零未快取漸層硬斷言。
- **v2.69.0**：主軸 A.3 — 建立全館 42 卡帶統一合約驗證腳本 `scripts/verify-all-cartridges.mjs`（`npm run verify:all`），並將 `README.md` 從 101.5 KB 瘦身至 16 KB 以內以恢復單一原子同步。
- **v2.68.0**：主軸 A.1 — `sw.js` 預快取從 96 檔瘦身為 11 檔核心大廳骨架 + 卡帶按需 Runtime Cache，並補上未快取卡帶離線提示。
- **v2.67.0**：上架第 42 款卡帶《光陣打擊 / NEON WHACK》（45 秒 3×3 九宮格快打街機）。
- **v2.32.0–v2.66.0**：陸續擴充至 41 款跨類型卡帶（含 2048、貪吃蛇、掃雷、聚塊、落塊、打磚塊、泡泡龍、推桿、四子棋、接龍、黑白棋、吃豆、桌球、試管分球、星盾攔截、光稜數獨等）。

<details>
<summary>歷史里程碑索引（v2.17.0 – v2.31.0）</summary>

### v2.31.0
音遊《節拍重擊 / BEAT DROP》升級 1K／3K／5K 多軌道判定、同時和弦與獨立長按。

### v2.30.0
《星塔疊韻 / SKY STACK》安全區與鍵盤防重複守衛強化。

### v2.29.0
《節拍重擊 / BEAT DROP》暫停漂移補償與多指觸控保護強化。

### v2.28.0
《星軌彈射 / STAR RICOCHET》瞄準折射與邊界防卡死強化。

### v2.27.0
《極速霓虹衝刺 / NEON DRIFT》垂直拖曳防誤觸與擦彈回饋強化。

### v2.26.0
《星際合成彈珠 / ORBIT MERGE》`360×640` 頂部安全區落球高度調整。

### v2.25.0
`DRM2-` 存檔匯入嚴格結構驗證，阻擋缺漏或損毀資料覆蓋。

### v2.24.0
大廳 `launchSeq` 統一防競態與封存區返回焦點無障礙修正。

### v2.23.0
`FeelKit.step()` 切換護眼模式自動阻尼收斂與舞台樣式清理。

### v2.22.0
`styles/hub.css` `100dvh`、`overscroll-behavior: none` 與 Base64URL 嚴格驗證。

### v2.21.0
`AudioEngine` 28 聲部上限保護、iOS 中斷喚醒與 4ms 零爆音包絡。

### v2.20.0
全前代 6 款卡帶統一 `dialog` ARIA、焦點管理與護眼波紋參數。

### v2.19.0
《星塔疊韻》與《星軌彈射》和弦防重疊與凍結虛線陣列零 GC 化。

### v2.18.0
《星際合成彈珠》60/120/240Hz 幀率無關阻尼物理修正。

### v2.17.0
`FeelKit` 幀率無關衝擊波與 `AudioEngine` 護眼柔化升級。

</details>
