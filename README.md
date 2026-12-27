# Dream (`HERESY-132`)

**132 BPM 零依賴純 ESM 物理節奏街機** — 同一套純模組核心，內建 **4 套可插拔規則模組**，原生支援 **Web (GitHub Pages)**、**Mobile PWA** 與 **Desktop (Tauri v2)**。

## 四大可插拔遊戲模式

1. **無練街機 (`ARCADE`)**：3 分鐘極速攻防、標準節拍判定與三幕頭目戰。
2. **音遊大師 (`RHYTHM`)**：零遺物公平競技、±38ms 嚴格判定、即時 Early/Late 毫秒遙測與影音延遲校準面板。
3. **輪迴肉鴿 (`ROGUELITE`)**：改寫物理邊界（零阻尼、反重力、血拍契等）× 等價代價 × 遺物乘法聯動 × 無盡輪迴升階。
4. **夢魘幻覺 (`HERESY-∞`)**：微抖測謊（滑鼠 EMA + 行動端陀螺儀）、4 拍零 GC 幻肢代打與屍體彈反、16×9 孢子場、時間欠條（`T` 鍵／行動端 `⏳ 借拍` 按鈕）、遞迴深淵與 16×16 白度審判。

## 專案架構

```text
Dream/
├── index.html                  # 入口頁（PWA meta、viewport-fit=cover、ESM 載入）
├── manifest.webmanifest        # Mobile PWA 應用程式清單（standalone）
├── sw.js                       # 離線快取 Service Worker（相對路徑，支援 GitHub Pages）
├── styles/main.css             # 響應式樣式、吞噬前兆動畫與安全區適配
├── assets/                     # SVG 與 192/512 PNG 應用程式圖示
├── src/
│   ├── main.js                 # 應用程式組裝與 60Hz 固定步長主迴圈
│   ├── core/
│   │   ├── constants.js        # 132 粒子／132 BPM 常數、遺物表與 132-bit 種子編碼
│   │   ├── simulation.js       # 零 DOM／Canvas／Audio 依賴的純物理與戰鬥模擬核心
│   │   └── rules/              # 4 套可插拔規則模組（arcade / rhythm / roguelite / hallucination）
│   ├── audio/
│   │   └── sound-clock.js      # 132 BPM 無漂移音訊時鐘、合成器、OST 閃避匯流排與影音延遲校準
│   ├── render/
│   │   └── canvas-renderer.js  # 純 Canvas2D 渲染器、R-as-Ammo 儀表、雙點彈反與遞迴深淵
│   └── platform/
│       ├── viewport.js         # visualViewport 與 DPR 響應式視口管理
│       ├── input.js            # 統一單鍵 PointerEvent（按住牽引聚氣／放開踩拍洩壓）
│       ├── hud.js              # DOM HUD、模式切換、延遲校準與吞噬前兆控制
│       └── comfort.js          # 全齡護眼減動偏好控制器（自動接通 prefers-reduced-motion）
├── scripts/
│   ├── build-dist.mjs          # 零依賴靜態資源同步腳本（供 Tauri v2 打包）
│   └── verify-sim.mjs          # Node.js 無頭 ESM 4/4 模式與 v1.5 核心手感自動化驗證
└── src-tauri/                  # Tauri v2 輕量原生桌面封裝（Rust + ACL capabilities）
```

## 快速執行與驗證

### 1. 無頭驗證純 ESM 模擬核心（零依賴）
```bash
node scripts/verify-sim.mjs
```

### 2. Web / Mobile PWA（本地或 GitHub Pages）
- **GitHub Pages**：直接推送至 `main`，於 Settings → Pages 選擇 `main / (root)` 即可免建置上線，手機端可直接「加入主畫面」離線安裝。
- **本地預覽**：
```bash
npm run dev:web
```

### 3. Desktop 桌面端（Tauri v2）
需先安裝 [Rust Toolchain](https://rustup.rs/) 與 Node.js 18+：
```bash
npm install
npm run tauri:dev      # 桌面端開發預覽
npm run tauri:build    # 產出跨平台原生安裝檔（Windows / macOS / Linux）
```

## 操控方式（v1.5 統一單鍵手感）
- **統一主流程（桌機左鍵／行動端單指／手寫筆）**：**按住**牽引粒子並將同調率 $R$ 聚氣至甜區；**放開**瞬間依 132 BPM 踩拍觸發爆破並洩壓。
- **桌機快捷鍵**：右鍵或 `Space` 可在不中斷牽引下直接踩拍爆破；按 `Esc`／`P`（或點擊頂部 `⏸ 暫停`）可隨時凍結節拍與物理；夢魘幻覺模式可按 `T`（行動端點擊頂部 `⏳ 借拍`）預支 4 拍時間欠條。

## 版本更新日誌

### v1.60.0（60Hz 渲染熱路徑 132 粒子同色批次 Draw Call 合併 × 餘燼狀態去重 — 強化行動端 60fps 流暢度）
- **132 顆倉本（Kuramoto）粒子 Draw Call 驟降 97.7%–99.2%（`src/render/canvas-renderer.js`）**：修正先前每幀對 132 顆粒子逐一執行 `ctx.fillStyle`、`beginPath()`、`arc()`、`fill()` 所產生的 132 次獨立 Draw Call（約 7,920 次/秒）；改採零暫存陣列、零 60Hz GC 的同色批次繪製（高能 `hotGold` 與 `EXEC` 處決狀態合併為 **1 次 `fill()`**、常態三陣營以模組級凍結色盤 `PARTICLE_FACTION_COLORS` 分桶合併為 **≤3 次 `fill()`**，並於每次 `arc()` 前精準補上 `moveTo(px + r, py)` 確保子路徑完全獨立、零相連雜線與 100% 像素等價）。
- **256 顆餘燼池雙層 `fillStyle` 狀態去重（`src/render/canvas-renderer.js`）**：於餘燼繪製迴圈快取 `lastRawEmberCol` 與 `lastResolvedEmberCol`，當相鄰存活餘燼同色（或於護眼模式映射至同一安全色）時直接跳過重複 `resolveComfortColor()` 查詢與 Canvas2D CSS 色字串解析，降低低階 Android／iOS Safari WebView 繪製負擔；嚴格維持零外部依賴、零新增 UI、零 GC 與 `.safe-controls` 4 鍵契約。
- **無頭模擬驗證升級**：新增 `scripts/verify-v160.mjs`（Suite 59a–59e），以 Mock Canvas2D 實測常態三陣營 Draw Call `132 → 3`、高能 `hotGold` 與 `EXEC` 狀態 Draw Call `132 → 1` 與 `moveTo` 子路徑隔離、256 餘燼同色／交替色與護眼調色盤 `fillStyle` 去重、空陣營桶防呆與既有契約零回歸，以及 `sw.js` 快取同步至 `dream-heresy132-v1.60.0`。

### v1.59.0（全規則模組 `onBeatBlast` 零 GC 出膛快照穿透 — 補齊音遊、肉鴿與幻覺模式 60%–64% 高能回報缺口）
- **修復 v1.58.0 未穿透至規則模組的爆破結算斷層（`src/core/simulation.js`、`src/core/rules/rhythm-mode.js`、`src/core/rules/roguelite-mode.js`、`src/core/rules/hallucination-mode.js`）**：修正先前 `triggerBeatBlast()` 在 `scatterPhase()` 洩壓（`PERFECT` 洩壓 64%）後才呼叫 `this.rules.onBeatBlast(this, grade, beatPhase)` 卻未傳入 `preVentR`／`preVentMult` 快照，導致三大規則模組在高能蓄力踩出 `PERFECT` 時反被折減至洩壓後低倍率與低 `R` 的真實數值倒掛——包含音遊大師重拍音符得分短少 60%、輪迴肉鴿「黃金餘燼」重拍獎分短少 60%、「⚡電弧鏈」傷害短少逾 20%，以及夢魘幻覺「時間欠條清償核爆」傷害與得分最高蒸發 64%。
- **預配置零 GC 單例快照 `_blastCtx` 與 100% 向後相容**：於 `GameSimulation` 建構子預先配置單一複用物件 `this._blastCtx = { preVentR: 0, preVentMult: 1 }`，在 `triggerBeatBlast()` 原地寫入並作為第 4 參數傳遞給 `onBeatBlast()`（完整保留 `tesla_arc` 放電後的 `-0.08` 洩壓代價與既有 3 參數呼叫回退相容；零新增 UI／DOM、零 60Hz GC、`.safe-controls` 嚴守 4 鍵契約）。
- **無頭模擬驗證升級**：新增 `scripts/verify-v159.mjs`（Suite 58a–58e），實測音遊音符得分、肉鴿黃金餘燼與電弧鏈傷害＋代價、夢魘幻覺時間欠條清償核爆、3 參數向後相容與 `_blastCtx` 零 GC 參考複用、跨模組靜態 SSOT 與 `.safe-controls` 4 鍵底線，以及 `sw.js` 快取同步至 `dream-heresy132-v1.59.0`。

### v1.58.0（$R$-as-Ammo 爆破結算單一真相快照 — 根除 PERFECT 雙拍彈反傷害反輸 GOOD 與浮字倍率錯位）
- **修復 `triggerBeatBlast()` 洩壓前後混用 `this.R` 與 `this.getMultiplier()` 的核心公平性缺陷（`src/core/simulation.js`）**：修正先前同一次爆破在 `scatterPhase()` 主動洩壓前顯示 `PERFECT! ×2.5` 浮字，洩壓後（`PERFECT` 洩壓 64%、`GOOD` 僅洩壓 32%）卻在粒子得分、高能反擊得分、第一關靶心得分、頭目雙拍彈反傷害／得分與頭目直擊傷害 7 處結算中誤讀洩壓後的低 `this.R` 與 `×1.0` 倍率，導致高能蓄力下踩中 `PERFECT` 的雙拍彈反傷害竟比打偏的 `GOOD` 低 16.8%（`GOOD` 反高 +20.2%），且浮字承諾的 `×2.5` 與實際入帳倍率不一致的嚴重倒掛問題。
- **極簡出膛快照 `preVentR` × `preVentMult` 單一真相收口（零新 UI、零 GC、全 4 模式即時受益）**：緊接 `const preVentR = this.R` 建立 `const preVentMult = this.getMultiplier()` 快照，統一整發爆破之浮字顯示、得分倍率、頭目雙拍彈反傷害（`280 * (1 + preVentR)`）與頭目直擊傷害（`48 * power * (1 + preVentR * 0.8)`），同時 100% 保留既有 `scatterPhase()` 洩壓物理與 `.safe-controls` 4 鍵契約。
- **無頭模擬驗證升級**：新增 `scripts/verify-v158.mjs`（Suite 57a–57e），實測同 `R` 下 `PERFECT` 雙拍彈反傷害與得分嚴格大於 `GOOD`、高能粒子／反擊／第一關靶心／頭目直擊 100% 按浮字 `preVentMult` 誠實入帳、靜態 SSOT 契約（`scatterPhase` 之後零殘留誤讀 `this.R`／`this.getMultiplier()`）與 `.safe-controls` 4 鍵底線，以及 `sw.js` 快取同步至 `dream-heresy132-v1.58.0`。

### v1.57.0（全齡護耳警示波形 SSOT — 徹底消除受傷裸方波與介面撕裂鋸齒波刺耳毛刺）
- **修復預設模式下受傷音效（`playDamage()`）與頭目 P3 介面撕裂（`playUiTear()`）殘留未濾波裸方波／鋸齒波的聽覺疲勞痛點（`src/audio/sound-clock.js`）**：接續 v1.52.0 踢鼓護耳升級，消除整個音訊引擎最後兩處未經低通濾波的刺耳原始振盪器——先前玩家在四大模式每次失誤扣血或過載時，皆會承受未濾波 `square` 奇次諧波全頻寬刮耳蜂鳴，頭目進入第三階段時亦會觸發高調變深度（`340`）的未濾波 FM `sawtooth` 混疊雜訊。
- **抽出零 GC 護耳警示波形單一真相函式 `resolveAlertWaveform(comfortMode)`**：在零新增 `AudioNode`、零 60Hz GC、零新增按鈕（`.safe-controls` 嚴守 4 鍵契約）前提下，將 `playDamage()` 與 `playUiTear()` 載波統一收斂為溫潤具下墜辨識度的三角波（`triangle`，護眼模式升級為純淨 `sine`），並將 `playUiTear()` 預設 FM 調變深度適度收斂至 `240`（護眼模式 `140`），實現全音訊引擎零未濾波裸方波／鋸齒波（唯一保留的 `playPerfectBlast()` 鋸齒波已具 `7500Hz → 420Hz` 低通濾波）。
- **無頭模擬驗證升級**：新增 `scripts/verify-v157.mjs`（Suite 56a–56e），驗證 `resolveAlertWaveform()` 全矩陣零方波／鋸齒波、Mock `AudioContext` 實測 `playDamage()` 與 `playUiTear()` 在預設／護眼雙模式波形、FM 深度、`activeVoices` 歸零與 100% 節點斷開衛生、全檔靜態零裸方波 SSOT 與 `.safe-controls` 4 鍵契約，以及 `sw.js` 快取同步至 `dream-heresy132-v1.57.0`。

### v1.56.0（頭目雙拍彈反與 P3 吞噬轉場狀態機單一真相收口 — 根除過場幽靈反擊彈幕競態）
- **修復頭目進入第三階段吞噬前兆（`triggerBossPhase3Devour()`）時殘留 `aiWarnTimer` 發射無預警幽靈彈幕的狀態機漏洞（`src/core/simulation.js`）**：修正先前在雙拍彈反預警期間（`aiWarnTimer > 0`）將頭目打進 30% 血量轉場時，雖然已關閉 `bossParry.active` 並清空場上彈幕，卻遺漏歸零 `aiWarnTimer` 與 `aiWarnType`，導致 `step()` 在 0.5 秒不可彈反的吞噬前兆倒數期間仍把計時器扣到 `<= 0`、憑空向玩家射出 10 發紅彈環（`pull`）或 7 發金扇彈（`blast`）的突襲受擊痛點。
- **抽出零 GC 單一真相方法 `clearBossParry()` 統一 4 處頭目轉場清理**：同步覆蓋 `enterBoss()`（保護跳過遺物選單直進頭目戰的音遊／幻覺模式）、`triggerBossPhase3Devour()`（同步將 `this.bullets = []` 改為零 GC 原地 `this.bullets.length = 0`）、`triggerExecution()` 與 `finishGame()`，並於 `step()` 補上 `!this.boss.devourPending && this.aiWarnTimer > 0` 縱深防禦守衛（零新增 UI、零 GC、`.safe-controls` 嚴守 4 鍵契約）。
- **無頭模擬驗證升級**：新增 `scripts/verify-v156.mjs`（Suite 55a–55e），實測 `pull`／`blast` 雙拍預警中觸發 P3 吞噬前兆連跑 30 幀零幽靈彈幕、`enterBoss()`／`triggerExecution()`／`finishGame()` 轉場完全淨空 `aiWarnTimer`、正常雙拍彈反成功與超時反擊零回歸、靜態 `clearBossParry()` SSOT 與 `.safe-controls` 4 鍵契約，以及 `sw.js` 快取同步至 `dream-heresy132-v1.56.0`。

### v1.55.0（對局中影音校準零競態音訊時序 — 根除 iOS／WebView `suspend→resume` 節拍器靜音風險）
- **修復對局中開啟聲音延遲校準面板時 `AudioContext.suspend()` → `resume()` 非同步競態（`src/main.js`）**：修正先前 `onCalibrationToggle(true)` 先呼叫 `sim.setPaused(true)`（觸發 `sound.pause()` 在 `sound.calibrating === false` 下發出 `ctx.suspend()`），下一行才呼叫 `sound.setCalibrating(true)` 立即發出 `ctx.resume()` 的時序倒置問題；該背靠背 Promise 競態在 iOS Safari／WebKit 與部分 Android WebView 上可能使 `AudioContext` 殘留於 `suspended` 狀態，導致藍牙耳機與手機玩家中途點開校準時聽不到 132 BPM 滴答聲。
- **極簡兩行時序收斂（零新介面、零 GC、完整保留既有狀態機與焦點契約）**：將 `sound.setCalibrating(true)` 提前至 `sim.setPaused(true)` 之前，讓 `sound.pause()` 內既有的 `!this.calibrating` 守衛真正生效——對局中開啟校準期間維持零 `ctx.suspend()` 連續發聲，同時照常凍結 `_pausedAt`；關閉校準退回暫停畫面時再精準執行單次 `ctx.suspend()`，恢復遊戲時零漂移接回 132 BPM 節拍（`.safe-controls` 維持嚴格 4 鍵契約）。
- **無頭模擬驗證升級**：新增 `scripts/verify-v155.mjs`（Suite 54a–54e），以 Mock `AudioContext` 實測對局中開／關校準零 `suspend→resume` 競態與 132 BPM 零漂移復拍、已暫停狀態與標題頁開關校準三路徑、靜態 `src/main.js` 時序契約、`.safe-controls` 4 鍵底線，以及 `sw.js` 快取同步至 `dream-heresy132-v1.55.0`。

### v1.54.0（全螢幕捲動覆蓋層安全置中 — 修復手機橫螢幕與 200% 縮放頂部裁切無法上捲痛點）
- **修復標題頁（`.overlay`）與能力強化 3 選 1 視窗（`.relic-modal`）在短視窗下頂部內容永久被裁切、無法向上捲動的跨裝置排版缺陷（`styles/main.css`）**：先前兩者皆在 `overflow-y: auto` 的縱向 Flexbox 容器上直接使用 `justify-content: center`，導致在所有橫螢幕手機（如 `844×390`、`667×375`）或銀髮族／低視能玩家開啟瀏覽器 **200% 縮放（WCAG 1.4.4）** 時，超出視窗高度的內容會向 `scrollTop = 0` 上方對稱溢出，進而把標題、**四大模式切換鍵（`.mode-pills`）** 或第一張強化卡片卡死在視窗頂端之外、完全無法捲動點選。
- **純 CSS 通用安全置中契約（零 JS、零 DOM 膨脹、100% 舊版與現代瀏覽器相容）**：將 `.overlay` 與 `.relic-modal` 收斂為 `justify-content: flex-start`，並統一為直接子元素加上 `flex-shrink: 0` 與首／末子元素 `margin-top: auto`／`margin-bottom: auto`——大螢幕下維持像素級等價的垂直置中，視窗高度不足時自動退回頂部安全區內距（`--safe-top`）起算並可順暢上下捲動到底，不壓扁任何按鈕或卡片（`.safe-controls` 嚴守 4 鍵契約、零 60Hz 效能開銷）。
- **無頭模擬驗證升級**：新增 `scripts/verify-v154.mjs`（Suite 53a–53e），靜態稽核 `.overlay`／`.relic-modal` 安全置中與防壓縮 CSS 契約、數學模擬 5 組真實裝置／縮放視窗（桌機、直式手機、橫式 iPhone、iPhone SE 橫式、200% 縮放）零頂部溢位、檢查 `.pause-card`／`.calib-card`／`.end-card` 既有安全捲動與 4 鍵底線，以及 `sw.js` 快取同步至 `dream-heresy132-v1.54.0`。

### v1.53.0（全裝置混合指標鎖定與輸入守衛 SSOT — 消除觸控蓄能中滑鼠／觸控板誤劫持瞬移與光環驟縮）
- **修復觸控／滑鼠混合裝置在按住蓄能時被異 ID 滑鼠事件瞬間劫持的實戰痛點（`src/platform/input.js`）**：修正先前 `pointermove` 與 `pointerdown` 僅封鎖 `e.pointerType !== "mouse"` 的次指標，導致在觸控筆電、Chromebook、iPad 觸控板或會派發相容滑鼠事件的行動瀏覽器上，玩家單指按住蓄能（`activePointerId` 鎖定中）只要手掌擦到觸控板或滑鼠微動，便直接繞過鎖定把玩家核心瞬間傳送進彈幕並將觸控防指腹大環（`24/33px`）驟縮回桌機小環（`11/18px`）的致命誤觸缺陷。
- **抽出零 GC 純函式 `shouldBlockSecondaryPointer(activePointerId, pointerId)` 並重排輸入守衛順序**：統一由 `shouldBlockSecondaryPointer()` 在 `pointermove` 與 `pointerdown` 嚴格攔截所有異 ID 次指標（含 `mouse`／`touch`／`pen`），同時完整保留桌機右鍵快捷爆破（不破壞牽引、不瞬移核心、不誤切觸控模式）；並將 `onPointerMode()` 下移至彈窗、UI 按鈕與中鍵／側鍵守衛之後，杜絕點擊 HUD 按鈕或彈窗時誤切游標尺寸（零新增 UI、零 GC、`.safe-controls` 嚴守 4 鍵契約）。
- **無頭模擬驗證升級**：新增 `scripts/verify-v153.mjs`（Suite 52a–52e），完整驗證 `shouldBlockSecondaryPointer()` 真值表、觸控按住期間異 ID 滑鼠零瞬移／零縮環與放開後正常恢復、桌機同／異 ID 右鍵快捷爆破零回歸、彈窗／UI／中側鍵守衛前置順序，以及 `sw.js` 快取同步至 `dream-heresy132-v1.53.0`。

### v1.52.0（頭目終局 P3 護耳 132 BPM 踢鼓波形與限幅餘裕 SSOT — 消除裸鋸齒波刺耳破音與壓縮器抽吸）
- **修復預設模式下頭目第三階段（Boss P3）132 BPM 踢鼓刺耳刮耳與壓縮器抽吸硬傷（`src/audio/sound-clock.js`）**：修正先前 `playBeat()` 在預設模式進入 Boss P3 時，將未經任何低通濾波的全頻寬裸鋸齒波（`sawtooth`）以單聲部峰值 `0.576`（約 `-4.79 dBFS`）直接灌入 `-6 dB` 20:1 磚牆限幅器，導致耳機與手機／筆電喇叭玩家每 `454.5ms` 承受一次刺耳蜂鳴與壓縮器抽吸（把同期節拍提示與爆破音一起壓扁）的聽覺疲勞問題。
- **抽出零 GC 護耳波形與餘裕原語 `resolveKickWaveform()` × `KICK_PEAK_HEADROOM = 0.46`**：在零新增音訊節點、零額外 CPU／GC 與零新 UI 按鈕的前提下，將 Boss P3 與第 1 拍重拍踢鼓統一收斂為溫潤具穿透力的三角波（`triangle`，護眼模式維持純淨 `sine`），並將單聲部踢鼓峰值安全夾限於 `0.46`（約 `-6.74 dBFS`），為 4/4 中頻木魚、反拍小鼓與連拍和聲保留乾淨動態餘裕。
- **無頭模擬驗證升級**：新增 `scripts/verify-v152.mjs`（Suite 51a–51e），驗證 `resolveKickWaveform()` 全狀態矩陣零鋸齒／方波、Mock `AudioContext` 實測 ACT1／ACT2／Boss P1–P3 × 4 拍所有踢鼓零 `sawtooth` 且峰值嚴格 `<= 0.46`、`activeVoices` 零洩漏與 100% 節點斷開、靜態 SSOT 契約，以及 `sw.js` 快取同步至 `dream-heresy132-v1.52.0`。

### v1.51.0（頭目雙拍彈反點「同心圓靶心」形狀統一 — 終結與 P1 菱形敵彈撞型）
- **修復頭目戰雙拍彈反點（`bossParry` pips）與 P1 敵方子彈同為 45° 金邊菱形的視覺語義衝突（`src/render/canvas-renderer.js`）**：自 v1.39.0 與 v1.49.0 確立全齡形狀雙編碼契約（「尖銳 45° 菱形＝危險彈幕要閃、圓形／同心靶心＝可互動目標要打」）以來，頭目戰開啟雙拍彈反時環繞頭目旋轉的 2 顆彈反點卻仍沿用旋轉 45° 實心菱形（`fillRect/strokeRect`）搭配 `#FFD166` 金邊，與頭目第一階段的 `#FFD166` 菱形彈幕在形狀與色系上完全撞車，容易導致小朋友、銀髮族與色覺辨識障礙玩家在最緊張的彈反時機誤判為彈幕而閃開。
- **抽出零 GC 純函式 `drawBossParryPip()` 完成全遊戲形狀語義 SSOT**：將頭目彈反點改繪為**靜態同心圓靶心球（實心拍點色外環＋同心內靶環）**，完整保留踩拍亮白／未踩拍青色的即時節拍提示與護眼減動柔和金邊（`#E0B85C`），同時省去每幀每顆彈反點的 `save()/translate()/rotate()/restore()` 狀態切換，零新增按鈕、零額外視覺噪音、零 60Hz GC。
- **無頭模擬驗證升級**：新增 `scripts/verify-v151.mjs`（Suite 50a–50e），驗證 `drawBossParryPip()` 同心圓幾何與 `NaN`/異常半徑防呆、完整 `CanvasRenderer.render()` 頭目彈反場景下「彈反同心圓 vs P1 菱形敵彈」零撞型、踩拍／非踩拍色與護眼模式 `#E0B85C` 柔和描邊、靜態 SSOT 契約及 `sw.js` 快取同步至 `dream-heresy132-v1.51.0`。

### v1.50.0（終結開局／重開／選強化後 `Space` 踩拍被殘留按鈕焦點靜默吞拍 — 全齡進場焦點釋放 SSOT）
- **修復進場與轉場按鈕殘留焦點劫持 `Space` 爆破的真實痛點（`src/platform/hud.js`）**：修正先前 v1.43 僅處理頂部 `.safe-controls` 與暫停選單按鈕，卻遺漏玩家每局必點的三個「關閉浮層進入戰鬥」入口按鈕（`#startBtn`、`#playAgainBtn` 與肉鴿／街機 `.relic-card`）的缺陷——先前點擊開局、再玩一局或選完強化後，浮層雖已隱藏，但瀏覽器焦點仍殘留在隱藏按鈕上，導致玩家在第一拍按下 `Space` 踩拍爆破時被 `InputController._isUiTarget()` 誤判為 UI 目標而靜默吞拍。
- **抽出零 GC 純函式 `releaseBattleEntryFocus()` 單一真相原語**：於 `#startBtn`、`#playAgainBtn`、`.relic-card` 點擊與 `onRunStarted()` 關閉所有浮層進入戰鬥時統一釋放隱藏按鈕焦點（同時完整保留開啟中對話框的 WCAG 鍵盤焦點陷阱與 `.safe-controls` 鍵盤導航契約），零新增 DOM、零新按鈕、零 60Hz GC。
- **無頭模擬驗證升級**：新增 `scripts/verify-v150.mjs`（Suite 49a–49e），覆蓋 `releaseBattleEntryFocus()` 邊界與 `body`/無 DOM 防呆、端對端 `HudController` + `InputController` 驗證 `#startBtn`／`#playAgainBtn`／`.relic-card` 進入對局後首拍 `Space` 100% 觸發 `onBlast()` 不吞拍、`onRunStarted()` 程式化開局焦點淨空、既有鍵盤暫停焦點歸位零回歸，以及 `sw.js` 快取同步至 `dream-heresy132-v1.50.0`。

### v1.49.0（第一關能量靶心「同心圓靶心」形狀雙編碼升級 — 終結與敵彈菱形撞型）
- **修復第一關能量靶心（`act1Targets`）與敵方子彈同為 45° 菱形的視覺衝突（`src/render/canvas-renderer.js`）**：自 v1.39.0 確立全齡形狀雙重編碼契約（「尖銳菱形＝敵彈要閃、圓形＝友方／目標要互動」）以來，第一關新手期出現的能量靶心卻仍沿用旋轉 45° 菱形且共用暖金色系，導致小朋友、長輩與色覺辨識障礙玩家在開局前 5 秒容易誤把靶心當成危險彈幕躲開。
- **抽出零 GC 純函式 `drawAct1Target()` 並同步強化護眼減動契約**：將第一關靶心改繪為清晰直覺的**靜態同心圓靶心（外環＋內環＋中心靶點）**，徹底與敵彈菱形區隔；同時移除原本的旋轉動畫（`ctx.rotate`）與護眼模式下的拍點縮放脈動（`soft ? 0 : beatFlash * 5`），零 `save()/restore()`、零 60Hz 物件配置、零新增 HUD 按鈕。
- **無頭模擬驗證升級**：新增 `scripts/verify-v149.mjs`（Suite 48a–48e），驗證 `drawAct1Target()` 同心圓幾何（3 次 `arc()`、零多邊形 `lineTo()`、異常半徑／`NaN` 防呆）、完整 `CanvasRenderer.render()` 實測敵彈菱形與靶心圓形零撞型、護眼模式靜態半徑零脈動與柔和色票對齊，以及 `sw.js` 快取同步至 `dream-heresy132-v1.49.0`。

### v1.48.0（實戰空間震波零隨機相位跳變 — 徹底封印 16.67ms 同步度瞬移）
- **砍除空間震波迴圈殘留的 `Math.random()` 相位攪亂（單行精準刪除）**：修復 `src/core/simulation.js` 的 `triggerBeatBlast()` 在執行完確定性 `scatterPhase(targetR, true)` 僅 34 行後，於空間推開迴圈內再次對半徑內粒子執行 `this.pth[i] += Math.PI * (0.4 + Math.random() * 0.6)` 且未重算序參量 `R` 的隱藏衝突。
- **全模式與跨幀同步度 100% 單一真相來源（SSOT）**：現在當玩家在密集粒子群中央踩拍或觸發緊急安全洩壓時，保留完整的向外速度推力與計分回饋，同時杜絕 16.67ms 後下一幀 `step()` 突然把同步度 `R` 隨機瞬移掉出超頻門檻或反彈回過載警報的體感割裂，讓全年齡玩家對能量條的預判始終穩定可預期。
- **無頭模擬驗證升級**：新增 `scripts/verify-v148.mjs`（Suite 47a–47e），實測密集粒子群內全等級震波 0.0000 跨幀落差、30 次試驗零隨機抖動、四大模式緊急洩壓零反彈過載與空間推力完整保留；同步更新 `sw.js` 快取版本至 `dream-heresy132-v1.48.0`。

### v1.47.0 — R-as-Ammo 洩壓物理單一真相化（根除影格奇偶隨機抖動、零新介面與全模式一致手感）
- **統一 `triggerBeatBlast()` 洩壓核心至 `scatterPhase()` 單一真相（`src/core/simulation.js`）**：
  - 移除 `triggerBeatBlast()` 殘留的舊版影格取模暴力相位散射迴圈（`idx = (i * 7 + Math.floor(this.runTime * 60)) % N`），改以庫拉莫托（Kuramoto）正交鏡射物理公式 `targetR = Math.max(0, preVentR * (1 - 2 * this.lastVentAmount))` 直接呼叫既有 `this.scatterPhase(targetR, true)`（單趟 $O(N)$、零 GC、保留平均相位 $\psi$ 且同幀同步 `overSyncWarning`）。
  - 根除先前在 `R ≈ 0.74` 甜區時，相同判定因 `runTime * 60` 影格索引不同而產生的劇烈能量落差（`PERFECT` 洩壓後 $R$ 散佈由 `0.1680` 收斂至理論量子化誤差 $\le 2/N \approx 0.015$ 內），並確保緊急安全洩壓（`0.20`）在全 4 種模式（含肉鴿 `glass_sync`）皆單調且 100% 確定脫離過載紅警。
- **版本與自動化驗證**：新增 `scripts/verify-v147.mjs`（Suite 46a–46e）涵蓋 132 影格偏移確定性掃描、單調遞減與 $\psi$ 守恆、全 4 模式安全洩壓脫警保證、SSOT 靜態契約與版本同步，並更新 `package.json` 與 `sw.js` 快取至 `1.47.0`。

### v1.46.0 — 全站 DOM × Boss P3 畫布護眼減動色票單一真相化（零新介面、光敏與全齡一致柔和）
- **修復 Boss P3 介面碎片殘留高飽和紅字（`src/render/canvas-renderer.js`）**：將終局第三階段 UI 護甲碎片文字（`【${sh.word}】`）由寫死 `"#FF6B6B"` 接入 `resolveComfortColor("#FF6B6B", soft)`，在護眼減動模式下自動映射為柔和暖橘紅 `#FF8A65`（標準模式維持原色不變，零 60Hz GC）。
- **建立全站 DOM 護眼色票 CSS 變數單一真相（`index.html`、`styles/main.css`）**：
  - 移除 `index.html` 中 `#multVal`、`#debtBtn`、`#streakLabel` 的硬編碼內聯霓虹色票（保留 `#debtBtn` 預設 `display:none;` 與 `.safe-controls` 嚴格 4 鍵契約）。
  - 於 `styles/main.css` 的 `:root` 補齊語意色票（`--mint`、`--amber`、`--red`、`--danger`、`--heart`、`--danger-cue`），收斂全站散落的 `#00FFD1`／`#FFD166`／`#FF2A2A`／`#FF2A4A`／`#FF4D6D`／`#FF8FA3`，並在 `body.comfort-mode` 統一對齊 `src/platform/comfort.js` 的柔和護眼色盤（`#4ECDC4`／`#E0B85C`／`#E89B72`／`#FF8A65`／`#FFE8A3`），同步柔化 `.devour-telegraph`、`.heart`、`.comfort-active`、`.hallucination-oracle` 與 `.fake-tremor-pill` 光暈。
- **版本與自動化驗證**：新增 `scripts/verify-v146.mjs`（Suite 45a–45e）涵蓋 Boss P3 碎片 Canvas 護眼實測、`index.html` 零內聯霓虹與 4 鍵契約、`styles/main.css` 語意變數收斂、與 `comfort.js` 1-to-1 色盤對齊，並同步 `package.json` 與 `sw.js` 快取至 `1.46.0`。

### v1.45.0 — 修復每局開局 Beat 0（第一小節第 1 拍重拍）靜默吞拍 × 校準面板冪等性與快捷鍵防呆
- **根除每局開局 Beat 0 靜默吞拍（`src/platform/hud.js`、`src/main.js`、`src/audio/sound-clock.js`）**：
  - 修正先前按下「開始遊戲」或「再玩一局」後，`hud.onRunStarted()` 無條件呼叫 `setCalibrationOpen(false)`，即使校準面板原本未開啟仍觸發 `onCalibrationToggle(false)` 並將 `sound.lastBeatIndex` 從 `-1` 提前覆寫成 `0`，導致預設 `avOffsetMs <= 0` 的玩家每局開局第 1 拍重拍鐘聲／踢鼓與首拍教學浮字都被靜默吞掉 454ms 的時序缺陷。
  - `HudController.setCalibrationOpen(open)` 加入冪等狀態轉移守衛（`if (wasOpen === next) return;`），`SoundClock.resetOrigin()` 同步歸零 `calibrating = false`，且 `main.js` `onCalibrationToggle(false)` 僅在 `sound.lastBeatIndex >= 0` 時重同步拍點索引，確保在 `0ms`、正偏移（如藍牙 `+120ms`）與負偏移（`-80ms`）下皆精準觸發第 0 拍重拍且絕不重複或跳拍。
- **補齊重開按鈕焦點釋放與 `KeyT` 組合鍵防呆（`src/platform/hud.js`、`src/main.js`）**：
  - 暫停選單的 `#pauseRestartBtn` 比照 `#pauseResumeBtn` 套用 `shouldReleaseHudButtonFocus(e?.detail)`，杜絕滑鼠點「↺ 重新開始」後焦點殘留於 `#pauseBtn` 劫持後續 `Space` 踩拍爆破。
  - `main.js` 的夢魘模式 `KeyT` 借拍監聽補上 `!e.ctrlKey && !e.metaKey && !e.altKey` 守衛，避免桌面玩家按 `Ctrl+T`／`Cmd+T` 開新分頁時誤觸發時間欠條。
- **版本與自動化驗證**：新增 `scripts/verify-v145.mjs`（Suite 44a–44e）涵蓋 `setCalibrationOpen` 冪等性、`avOffsetMs = 0 / +120 / -80` 三組開局 Beat 0 完整觸發、校準中重開邊界、`#pauseRestartBtn` 指標焦點釋放與 `KeyT` 修飾鍵防呆，並同步 `package.json` 與 `sw.js` 快取至 `1.45.0`。

### v1.44.0 — 統一 2 拍安全復歸橋 `applySafeResumeBridge()` × 修復輪迴肉鴿滿池（12/12 遺物）零覆蓋橫幅與行動端觸控防誤爆
- **統一 2 拍安全復歸橋（`src/core/simulation.js`）**：將分散於 `setPaused(false)` 與 `chooseRelic()` 的 2 拍倒數（`BEAT_S * 2`）、`>= 1.2s` 無敵緩衝、牽引／冷卻／手速清零與游標歸零邏輯收斂為單一真相方法 `applySafeResumeBridge(minInvuln = 1.2)`，同步補齊遺物池已滿（`options.length === 0`）自動換幕的安全保護，並完整保留 `RHYTHM`／`HERESY-∞`（`!allowsRelics`）無縫 132 BPM 直跳節奏。
- **修復輪迴肉鴿滿池（12/12 遺物）假選牌橫幅與 0ms 覆蓋（`src/core/rules/roguelite-mode.js`）**：`onBossDefeated()` 改先檢查剩餘遺物池；當全 12 項能力皆已集齊時，不再先發出矛盾的「選一個新能力迎戰！」並於 0ms 被 `onStageEnter()` 蓋掉，改由 `onStageEnter()` 一次性發出清晰的「第 N 輪 · 滿池共鳴」整合橫幅，搭配 `applySafeResumeBridge()` 給予全齡玩家穩定的 2 拍迎戰緩衝。
- **行動端無彈窗換幕觸控防誤爆（`src/main.js`）**：監聽 `safe_resume_bridge` 事件主動呼叫 `input?.resetPointerState()`，確保行動端玩家在滿池自動換幕瞬間若手指仍按在螢幕上，後續抬指不會誤觸 `pointerup` 爆破。
- **版本與自動化驗證**：新增 `scripts/verify-v144.mjs`（Suite 43a–43e）完整驗證滿池轉場、單一誠實橫幅、2 拍保護倒數、`RHYTHM` 零干擾契約與觸控抬指防誤爆，並同步 `package.json` 與 `sw.js` 快取至 `1.44.0`。

### v1.43.0 — 根除 HUD 按鈕焦點劫持 `Space` 爆破 × 補齊背景浮層模態無障礙隔離（零新介面、WCAG 2.1 相容）
- **根除桌面／鍵盤「HUD 焦點劫持 Space 爆破」陷阱（`src/platform/hud.js`）**：
  - 新增純函式 `shouldReleaseHudButtonFocus(eventDetail)`，依據瀏覽器標準區分**指標點擊（滑鼠／觸控／手寫筆，`detail > 0`）**與**鍵盤／輔助技術觸發（`Tab`/`Enter`/`Space`/VoiceOver/TalkBack，`detail === 0`）**。
  - 在局中以滑鼠點擊頂部 `.safe-controls` 按鈕（`⏸ 暫停`、`🔊 132 BPM`、`⏳ 借拍`、`🎛 延遲`）或暫停選單的 `▶ 繼續遊戲` 時，主動釋放按鈕焦點且不將按鈕推入 `_focusStack`，徹底杜絕點完按鈕或繼續遊戲後按 `Space` 踩拍卻反而重新暫停／靜音／誤借拍的致命節奏中斷；同時完整保留鍵盤無障礙導航與焦點還原契約。
- **補齊模態對話框背景浮層無障礙隔離（`src/platform/hud.js`）**：
  - `_syncModalIsolation()` 將 `hallucinationOracle`（`aria-live="polite"`）與 `actBanner`（`role="status"`）納入 4 種彈窗（暫停／延遲校準／選遺物／結算）開啟時的 `aria-hidden="true"` + `inert = true` 隔離清單，並冪等鎖定 `fakePopupLayer` 永久維持 `aria-hidden="true"`，防止螢幕閱讀器在開啟彈窗時被背景浮層搶話干擾。
- **自動化驗證與離線快取**：
  - 新增 `scripts/verify-v143.mjs`（Suite 42a–42e，6 項端對端無頭斷言），涵蓋 `shouldReleaseHudButtonFocus`、真實 `HudController` + `InputController` 滑鼠點 HUD 後 `Space` 爆破不劫持、鍵盤 `detail === 0` 焦點歸位與校準彈窗 `Space` 隔離、巢狀彈窗與 4 彈窗 `aria-hidden`/`inert` 隔離、`fakePopupLayer` 永久隱藏保護及 `.safe-controls` 4 鍵契約；同步更新 `sw.js`（`dream-heresy132-v1.43.0`）與 `package.json`（`1.43.0`）。

### v1.42.0 — 真實 Kuramoto 相位物理原語 × 消滅跨模式 3 處幽靈 `R` 回彈（零新介面、零 GC 物理因果閉環）
- **新增單趟 `O(N)` 零 GC 相位物理原語（`src/core/simulation.js`）**：修正先前每幀 `step()` 均由 132 顆振子相位 `this.pth[i]` 重算同調率 `this.R`，導致規則模組直接改寫 `sim.R` 在下一幀（~16ms）即彈回原值的因果失真缺陷。現於 `GameSimulation` 統一抽離 `_updateOrderParam()`、`_syncOverSyncWarning()`、`scatterPhase(targetR, syncWarning)`（正交軸鏡像反射、單調降 `R` 誤差 `<= 2/N`、保留平均相位 `psi` 並以遞增序號 `_phaseScatterSeq` 杜絕同幀粒子索引 aliasing）與 `alignPhase(alpha, maxR, syncWarning)`（單調朝穩定錨點收斂，且內建安全天花板 `maxR` 防護）；`step()` 嚴格僅重算序參量，完整保留過載警告上升沿音效。
- **全面修復跨模式 3 處幽靈 `sim.R` 寫入（`src/core/rules/roguelite-mode.js`、`src/core/rules/hallucination-mode.js`）**：
  - 輪迴肉鴿 `⚡電弧鏈`（`tesla_arc`）：`PERFECT` 放電改為真實散射相位 `sim.scatterPhase(Math.max(0.12, sim.R - 0.08), true)`，洩壓效果與 `overSyncWarning` 跨幀真實生效。
  - 夢魘幻覺測謊失敗（`_resolvePolygraph`）：改為真實散射 `sim.scatterPhase(0.15, true)`，能量條不再 16ms 假掉落後反彈。
  - 夢魘幻覺屍體彈反（`onBulletHit`）：改為真實對齊 `sim.alignPhase(alpha, safeCap, true)`，將上限鎖定於 `overSyncThreshold - 0.04`（`0.92 < 0.96`），讓全齡玩家靠靜止彈反真實集氣卻絕不會因防禦成功而自爆過載。
- **無頭驗證擴充（Suite 41a–41f）**：新增 `scripts/verify-v142.mjs`，覆蓋 `scatterPhase()` 多幀持久降 `R` 與同幀反 aliasing、`tesla_arc` 跨幀真實洩壓與 `overSyncWarning` 同幀同步、夢魘測謊失敗真實降 `R` 與屍體彈反真實升 `R` 兼連彈零自爆過載、超低 `R < 1e-3` 錨點穩定與 `NaN`/負值/超範圍防呆，以及 `v1.42.0` 快取與頂欄 4 按鈕靜態契約。

### v1.41.0 — 音遊大師 132 BPM 真實音畫零漂移 × 誠實準度分母 × 無配置保序音符壓縮（零新介面手感收口）
- **修復音遊大師 `hitstop` 造成的 132 BPM 譜面縮圈音畫漂移（`src/core/simulation.js`、`src/core/rules/rhythm-mode.js`）**：修正先前每次踩出 `PERFECT` 觸發 `45–55ms` 打擊頓幀（`hitstop`）時，`step()` 提早返回導致譜面音符縮圈（`note.timeLeft`）跟著凍結、但 `SoundClock` 仍持續走時，連踩 3 拍就會讓縮圈比真實鼓點慢 `135–165ms` 的致命音畫失步問題。現新增 `onAudioClockStep(sim, dt)` 鉤子並置於 `paused`／`resumeCountdown` 之後、`hitstop` 之前，保留純視覺／物理頓幀爽感的同時，讓所有譜面縮圈嚴格對齊真實 132 BPM 鼓點（零漂移、每幀嚴格僅扣減一次、暫停與 2 拍復拍倒數仍 100% 凍結）。
- **修正 `getAccuracyPct()` 漏計 `notesMissed` 的誠實準度漏洞（`src/core/rules/rhythm-mode.js`）**：抽出純函式 `computeRhythmAccuracyPct(st)`，將過期未擊中的譜面漏拍數（`st.notesMissed`）納入分母（`judged + notesMissed`，與點擊失誤 `st.miss` 嚴格互斥不雙計），杜絕放空漏掉數十顆音符卻仍拿到 `100.0% [S+]` 的假評級，恢復音遊大師真實含金量與全齡正向進步目標。
- **消除模擬熱路徑最後 2 處 `splice()` 並維持譜面引導虛線順序（`src/core/rules/rhythm-mode.js`）**：將過期音符清理改為單趟雙指標原地壓縮（`notes.length = writeIdx`），命中音符移除改為零配置保序搬移 `removeNoteOrdered()`，兼顧 60fps 零 GC 與 osu! 風格引導虛線嚴格 FIFO 順序不斷裂。
- **無頭驗證擴充（Suite 40a–40f）**：新增 `scripts/verify-v141.mjs`，覆蓋 5 連 `PERFECT` 頓幀期間譜面零漂移與非雙倍扣減、`paused`/`resumeCountdown` 嚴格凍結、`computeRhythmAccuracyPct()` 全中／混漏／全漏／零輸入／`NaN` 誠實斷言、攔截 `Array.prototype.splice` 零呼叫與 FIFO 引導順序守恆、異常 `dt`/`timeLeft` 與跨局重置防呆，以及 `v1.41.0` 快取與頂欄 4 按鈕契約。

### v1.40.0 — Boss P3 碎片擊殺 P0 崩潰修復 × `damageBoss` 非有限值防軟鎖 × 受傷浮字防指腹遮擋（單檔高危收口）
- **修復 Boss 第三階段介面碎片擊殺頭目時的 P0 迴圈崩潰與幽靈橫幅（`src/core/simulation.js`）**：修正先前在 Boss P3 甩出介面碎片（`uiShards`）直接擊殺頭目時，`damageBoss()` 觸發 `onBossDefeated()` 清空 `this.uiShards = []`，但快取了 `len` 的 `for` 迴圈繼續讀取下一筆 `undefined.alive` 導致遊戲在通關最高潮當場拋出 `TypeError` 凍結的重大漏洞；同步為迴圈與「護盾全破 · 2× 傷害」橫幅補上 `this.state === "BOSS" && this.boss.active` 守衛，並將 `aliveCount++` 移至撞擊判定之後，確保破甲同幀即時生效且擊殺後絕不誤發幽靈橫幅。
- **補齊 `damageBoss()` 非有限值／負值防軟鎖與彈反擊殺後幽靈判定守衛（`src/core/simulation.js`）**：於 `damageBoss(amount)` 開頭加入 `!Number.isFinite(amount) || amount <= 0` 守衛，徹底杜絕 `NaN`/`Infinity`/負值傷害污染 `boss.hp` 與 `score` 造成無法通關的軟鎖；同步於雙拍彈反擊殺後的 `dBoss < radius + 68` 分支補上 `this.state === "BOSS" && this.boss.active` 檢查，防止已擊殺頭目誤觸「外環擊破！」。
- **補齊最後一處行動端受傷浮字防指腹遮擋（`src/core/simulation.js`）**：將 `hurtPlayer()` 殘留硬編碼 `this.my - 28` 全面改接 `computeBlastFloatY(this.my, this.height, this.touchInput, 2)`，讓手機觸控玩家受傷時的「被彈幕擊中！」／「能量過載！」提示自動避開指腹與能量環並在頂部安全線自動翻轉（零新增 UI、零 GC）。
- **無頭驗證擴充（Suite 39a–39f）**：新增 `scripts/verify-v140.mjs`，實測 Boss P3 第 1 塊碎片直接擊殺（街機與輪迴肉鴿模式）零 `TypeError` 且零幽靈橫幅、第 4 塊碎片擊破同幀即開 2× 易傷、`damageBoss(NaN / -50 / Infinity)` 防軟鎖、雙拍彈反擊殺零幽靈外環浮字、`hurtPlayer()` 手機觸控防指腹偏移與頂端翻轉，以及 `v1.40.0` 快取與頂欄 4 按鈕契約。

### v1.39.0 — 敵彈「菱形＋深色外框」全齡形狀雙重編碼 × 護眼色票全覆蓋（零新介面、零 GC 彈幕辨識升級）
- **敵彈全面升級 45° 銳利菱形＋高對比深色外框（`src/render/canvas-renderer.js`）**：修正先前 132 顆友方粒子與敵方子彈皆為無描邊實心圓且共用金／青／橘色系、在激戰彈幕中敵我不分的痛點。抽出零 GC 純函式 `drawEnemyBullet()`（等面積縮放 `BULLET_DIAMOND_SCALE = 1.25`，菱形面積 $3.125r^2 ≈ \pi r^2$ 不欺騙圓形判定框），搭配高對比深色外框（`rgba(8, 8, 12, 0.92)`）與菱形內芯，不靠文字教學即可讓小朋友直覺「圓圓吸、尖尖閃」，同時為銀髮族、色覺辨識障礙玩家與硬核彈幕讀盤帶來 4 大模式全幀即時辨識收益；迴圈外單次設定筆畫狀態，零 `save()`/`restore()` 與零 60Hz 物件配置。
- **補齊敵彈色系護眼映射（`src/platform/comfort.js`）**：於 `resolveComfortColor()` 補上頭目琥珀金彈（`#FFB703` → `#E0B85C`）與夢魘幻覺／頭目紅彈（`#FF3B6B`、`#FF6B6B` → `#FF8A65`），確保全 4 模式敵彈在護眼減動模式下 100% 維持低眩光高對比。
- **無頭驗證擴充（Suite 38a–38f）**：新增 `scripts/verify-v139.mjs`，覆蓋 `drawEnemyBullet()` 菱形幾何／深色描邊／零 `arc()`／異常半徑與 `NaN` 防呆、完整 `CanvasRenderer.render()` 敵菱形友圓形雙重編碼驗證、`resolveComfortColor()` 全敵彈色票護眼覆蓋、4 模式無頭彈幕生成相容性，以及 `sw.js`／`package.json`／`.safe-controls` 4 鍵與 `README.md` 版本同步檢查。

### v1.38.0 — 輪迴肉鴿流派聯動 0ms 橫幅蒸發修復 × 精準新解鎖偵測（單一合併橫幅，零排隊佇列）
- **修復肉鴿流派聯動橫幅同幀被連蓋 3 次而 0ms 蒸發的爽感斷層（`src/core/rules/roguelite-mode.js`、`src/core/simulation.js`）**：修正先前在 `chooseRelic()` 湊出流派聯動後，`onRelicAcquired()` 發出的 `流派聯動` 橫幅在同一同步幀內立刻被 `enterAct2()`／`enterBoss()` 的預設關卡橫幅與 `onStageEnter()` 的異變橫幅連續覆寫，導致全齡玩家選完閃金卡片卻完全看不到聯動慶祝的真實缺陷。現依奧卡姆剃刀拒絕過度設計的橫幅排隊佇列，抽出純函式 `getNewlyUnlockedSynergies()` 與 `formatRogueliteStageBanner()`，於肉鴿模式宣告 `emitsStageBanner: true` 並將新解鎖聯動與新關卡異變無縫合併為**單一原子橫幅**（零新增 DOM、零新按鈕、零 60Hz GC，其他三大模式維持原本單一關卡橫幅不受影響）。
- **精準位元遮罩新解鎖偵測，杜絕舊聯動重複誤報（`src/core/rules/roguelite-mode.js`）**：修正原先只要 `synergies.length > 0` 就無條件重播最後一組舊聯動的缺陷，改由每局隔離的 `_announcedRelicMask` 差集精準比對，僅在本次選卡確實湊成新聯動（含單卡同時觸發雙聯動）時呈現聯動標記，後續選取無關強化卡絕不重複彈出舊聯動。
- **無頭驗證擴充（37/37）**：新增 `scripts/verify-v138.mjs`（Suite 37a–37f），覆蓋 `getNewlyUnlockedSynergies()` 單／雙聯動與無關強化不誤報、`formatRogueliteStageBanner()` 合併文案與邊界防呆、`chooseRelic()` 同幀嚴格僅發 1 則合併橫幅（零覆蓋）、後續無關選卡不重播舊聯動、街機／音遊／幻覺模式關卡橫幅零回歸，以及 `v1.38.0` 快取與頂欄 4 按鈕守衛。

### v1.37.0 — 聲音延遲校準靜音死鎖解除 × 堆疊對話框焦點保護（全齡無障礙操作閉環）
- **解除靜音狀態開啟聲音校準的 UI 雙重死鎖（`index.html`、`styles/main.css`、`src/platform/hud.js`）**：修正先前靜音時開啟 `#calibModal` 校準視窗後，提示文字要求玩家「先點右上角靜音開啟聲音」，但 `.calib-modal` 全螢幕遮罩與 `_syncModalIsolation()` 將 `.hud-top` 設為 `inert = true` 導致玩家根本無法點擊右上角靜音按鈕的死鎖問題。現抽出純函式 `getCalibrationAudioHint()`，並於 `#calibModal` 內部新增條件顯示的 `44px` 觸控友善按鈕 `#calibUnmuteBtn`（`🔊 開啟聲音並校準`）：未靜音時維持 `hidden` 且自動跳過鍵盤焦點迴圈，靜音時於視窗內一鍵解除靜音並無縫將焦點交棒至 `#calibPulse` 立即校準。
- **修復對局中開啟校準觸發自動暫停的 P0 焦點劫持（`src/platform/hud.js`）**：修正先前在對局中點開 `#calibModal` 後，`onCalibrationToggle(true)` 觸發自動暫停使 `setPauseOpen(true)` 把 `#calibPulse` 推入 `_focusStack` 並強行把焦點搶進隨即被設為 `inert = true` 的隱藏 `#pauseModal` 的堆疊對話框缺陷。現於 `setPauseOpen()` 加入 `this.isCalibrating` 守衛、統一先執行 `_syncModalIsolation()` 再轉移焦點，並區分「標題頁開校準」、「對局中開校準（自動暫停）」與「已暫停開校準」三種路徑，確保 Tab 焦點迴圈與關閉回焦 100% 乾淨閉環。
- **無頭驗證擴充（36/36）**：新增 `scripts/verify-v137.mjs`（Suite 36a–36f），驗證 `getCalibrationAudioHint()` 純函式、靜音開啟校準內建解鎖與交棒 `#calibPulse`、未靜音 `hidden` 跳過 Tab 焦點圈、對局中自動暫停零焦點劫持與三路徑關閉回焦、歸零按鈕靜音防呆，以及 `v1.37.0` 快取與頂欄 `.safe-controls` 4 按鈕守衛。

### v1.36.0 — 游標中心重拍預告環 × 4/4 視線核心微刻度（全齡讀拍直覺化）
- **400ms 游標重拍預告環（`src/core/constants.js`、`src/render/canvas-renderer.js`）**：修正先前游標收縮節拍環與內圈目標環只在 `inPerfect`（`±38ms–±56ms`）當下才轉為金色重拍、低於人類約 200–250ms 視覺反應時間的讀拍門檻。現抽出零 GC 純函式 `computeDownbeatRingState()`（複用預配置 `_downbeatRingState` 物件），在第 4 拍剛結束、收縮環開始向第 1 拍重拍（`1.25×`）逼近的完整 ~400ms 區間即提前切換為暖金預告色（護眼模式自動對齊 `#E0B85C` 且維持平穩線寬不閃爍），讓小朋友、銀髮族、靜音通勤玩家與硬核玩家不必轉頭看外緣星盤即可穩穩踩中重拍。
- **視線中心 4/4 拍點微刻度（`src/render/canvas-renderer.js`）**：於既有 `ringMin` 目標環的 12／3／6／9 點鐘方向新增 4 道極簡徑向微刻度（採用預配置 `BAR_TICK_COS`/`BAR_TICK_SIN` 查表，60Hz 零三角函式、零 GC），精準夾在核心與外圈 `R` 能量弧之間不重疊（桌機 `ringMin=11` / `rArcRadius=18`、觸控 `ringMin=24` / `rArcRadius=33`），零新增 DOM、零新按鈕、`simulation.js` 零膨脹。
- **無頭驗證擴充（35/35）**：新增 `scripts/verify-v136.mjs`（Suite 35a–35f），覆蓋 `computeDownbeatRingState()` 四拍完整相位轉換與街機／音遊視窗驗證、零 GC 物件複用與 `NaN`/負數邊界防呆、桌機與觸控微刻度幾何淨空、護眼色票合規、Mock Canvas2D 金色預告環實繪驗證，以及 `v1.36.0` 快取與零新增 HUD 按鈕守衛。

### v1.35.0 — 同拍浮字智慧防重疊分層 × 全模式防指腹／安全區閉環（零新介面清晰化）
- **同拍浮字智慧防重疊與零 `shift()` 物件回收（`src/core/constants.js`、`src/core/simulation.js`）**：修正先前在單拍爆發同時觸發 `★ 重拍 PERFECT!`、`⚡ 反擊 ×N`、`♥ 生命回復 +1`、`💎 稜鏡貫穿` 或音遊 `EARLY/LATE`＋音符命中時，多筆浮字因共用相同偏移量直接疊成一團亂碼的閱讀痛點。現抽出零 GC 純函式 `resolveNonOverlappingFloatY()`（`FLOAT_MIN_SEP_Y = 20`、`FLOAT_X_BAND = 112`、`FLOAT_FRESH_LIFE = 0.72`），於 `GameSimulation.addFloat()` 統一執行向上自動分層、觸及頂部安全線（`CUE_TOP_SAFE_Y = 64`）自動向下翻轉，並將滿 32 筆上限由 `shift()` 改為原地物件回收復用，零新增 DOM、零新按鈕、60Hz 零額外 GC 負擔。
- **全模式防指腹遮擋與 320px 頭目彈反安全區收口（`src/core/rules/arcade-mode.js`、`src/core/rules/hallucination-mode.js`、`src/render/canvas-renderer.js`）**：補齊街機模式回血浮字（`sim.my - 48`）與夢魘幻覺模式 5 處測謊／孢子／借拍／屍體彈反硬編碼偏移，全數接入 `computeBlastFloatY()`，使四大模式 100% 具備行動端指腹閃避與頂端翻轉；同步抽出 `computeBossParryLabelY()`，於 `<= 640px` 窄螢幕自動將頭目雙拍彈反提示淨空抬升至 `112px`（避開 `108px` 疊高頭目血條），並將 `ArcadeRuleModule.getActiveSynergies()` 收斂為凍結 `EMPTY_LIST` 單例。
- **無頭驗證擴充（34/34）**：新增 `scripts/verify-v135.mjs`（Suite 34a–34f），覆蓋 `resolveNonOverlappingFloatY()` 向上分層／頂端翻轉／水平帶隔離／舊浮字不干擾、320×568 行動端同幀四連浮字零重疊實測、四大模式零硬編碼 `sim.my -` 防指腹閉環、`computeBossParryLabelY()` 窄屏／桌機淨空、`MAX_FLOATS = 32` 原地物件回收零 `shift()` 與凍結單例，以及 `v1.35.0` 快取與版本同步。

### v1.34.0 — 肉鴿 3 選 1 流派聯動即時預告 × 60Hz 零 GC 位元遮罩快取 × 護眼色票收尾
- **肉鴿 3 選 1 卡片即時聯動預告（`src/core/rules/roguelite-mode.js`、`src/core/simulation.js`、`src/main.js`、`src/platform/hud.js`、`styles/main.css`）**：針對 `v1.33.0` 擴充至 12 遺物／6 組流派聯動後選卡需死背配對的痛點，新增純函式 `getReadySynergyPreviews()`；依奧卡姆剃刀僅在「選下即立刻完成聯動」時，於該強化卡渲染單行靜態徽章（`★ 聯動：聯動名`）與清晰讀屏 `aria-label`（零動畫、零未湊對劇透文字牆、零新 HUD 按鈕），並補齊 `.relic-card` `min-height: 44px`、`min-width: 0`、`overflow-wrap: anywhere` 與 `body.comfort-mode` 柔金覆寫，兼顧 320px 窄螢幕可讀性與全齡構築爽感。
- **消除 60Hz 熱路徑重複 `filter()`／閉包配置（`src/core/rules/roguelite-mode.js`、`src/core/rules/rhythm-mode.js`、`src/core/simulation.js`）**：為肉鴿 12 遺物導入每局實例隔離的 12-bit 位元遮罩快取（`syncSynergyCache`），使 `getActiveSynergies()` 與 `getHudSummary()` 於 60Hz 穩態回傳同一凍結陣列且零配置；同步將 `sim.hasRelic()` 改為無閉包 `for` 迴圈、`rhythm-mode.js` 空清單改為 `EMPTY_LIST` 凍結單例，並補齊 `hud.js` 校準重拍與通關標題的護眼 `#FFD166` 映射。
- **無頭驗證擴充（33/33）**：新增 `scripts/verify-v134.mjs`（Suite 33a–33f），覆蓋單一／雙重聯動預告、已啟動聯動不重複誤標、非肉鴿模式零污染、60Hz 穩態零 `filter()` 參考一致性、Mock DOM `.relic-card` 徽章／`aria-label`／護眼色票、320px CSS 契約，以及 `v1.34.0` 快取與版本同步。

### v1.33.0 — 玩法與關卡大進化：真・音遊譜面音符 × 真・肉鴿 12 遺物／6 聯動／異變詞綴 × 關卡波次升級
- **音遊大師（`RHYTHM`）升級真實 132 BPM 譜面音符與五聲音階演奏（`src/core/rules/rhythm-mode.js`、`src/audio/sound-clock.js`、`src/render/canvas-renderer.js`）**：不再只是把街機判定縮窄，現於第一關、第二關、頭目戰依 132 BPM 漸進生成世界空間譜面音符（`rhythmNotes`），搭配 osu! 風格 2 拍收束縮環（Approach Circle）與相鄰音符引導虛線；在縮環貼合靶心瞬間踩拍擊中會演奏 132 Hz 諧波五聲音階旋律（`playRhythmNote`）並直接重創節點／頭目，漏拍過期則明確判定 `MISS` 斷連，讓音遊模式具備真正的讀譜、連段與演奏爽感。
- **輪迴肉鴿（`ROGUELITE`）擴充至 12 種質變能力 × 6 組流派聯動 × 5 種每幕異變場域（`src/core/rules/roguelite-mode.js`、`src/render/canvas-renderer.js`）**：遺物池翻倍新增 6 種大幅改變場上打法的質變遺物——`⚡電弧鏈`（連鎖閃電）、`🌀黑洞井`（超廣域減速奇點）、`⏳慢時鐘`（高能子彈時間）、`💎稜鏡裂`（彈幕轉貫穿稜鏡）、`🔥超頻心`（殘血雙倍狂暴）與`💣軌道雷`（重拍自動埋雷清彈），並新增 `雷暴反應爐`、`事件視界`、`稜鏡雷海` 3 組流派聯動；每進入新關卡自動擲骰 1 項場域異變詞綴（`引力脈動`、`超頻彈雨`、`高能場域`、`黃金餘燼`、`鏡面彈壁`），讓每一輪構築與關卡節奏皆不重複。
- **全模式關卡豐富化（`src/core/simulation.js`、`src/render/canvas-renderer.js`）**：第一關新增主動可擊碎的「能量靶心目標（`act1Targets`）」與射程鎖定線（打爆 3 顆即可痛快通關，告別開局乾等）；第二關旋轉節點於半血後反轉軌道並交替施放「三連扇形彈」與「四向十字彈」，同時調高保底分數避免節點未打完就草草跳過。
- **無頭驗證與全齡護眼加固（32/32）**：新增 `scripts/verify-v133.mjs`（Suite 32a–32h），實測音遊譜面生成／有序引導線／命中旋律／不重複扣分漏拍、肉鴿 12 遺物與 6 聯動／異變詞綴／電弧消彈／軌道雷擊殺頭目安全防護／慢時鐘即時彈幕降速、第一關靶心擊破與第二關雙彈型反轉、護眼模式零抖動色票契約、320px 安全區與 `NaN` 防呆、`playRhythmNote` 護眼正弦波與聲部回收，以及 `v1.33.0` 快取同步。

### v1.32.0 — Boss 最終階段吞噬前兆狀態機修復與紅束／碎片座標 SSOT 對齊（零新介面終局因果修復）
- **修復 Boss P3 吞噬前兆首幀誤觸「護盾全破 · 2× 傷害」的關鍵狀態機漏洞（`src/core/simulation.js`）**：修正先前進入頭目第三階段（`triggerBossPhase3Devour()`）後，在 `0.5s` 吞噬前兆倒數期間尚未生成 `uiShards`（`uiShards.length === 0`），下一幀 `step()` 即因 `aliveCount === 0` 提前將 `boss.vulnerable` 設為 `true` 並誤發「護盾全破 · 2× 傷害」橫幅、直接跳過 4 塊介面碎片破甲機制的問題。現於 `triggerBossPhase3Devour()` 明確重置 `boss.vulnerable = false`，並為 P3 碎片迴圈補上 `!this.boss.devourPending && this.uiShards.length > 0` 守衛，完整還原「0.5s 前兆 → 介面碎裂成 4 塊武器 → 甩回砸破全數碎片 → 核心暴露 2× 爆發」的終局爽感。
- **統一吞噬紅束錨點與介面碎片生成座標 SSOT（`src/core/constants.js`、`src/core/simulation.js`、`src/render/canvas-renderer.js`）**：抽出零 GC 純函式 `computeDevourAnchorCoords(width, height, out)`，將原先渲染層寫死於 `y = 44` 且未受窄螢幕邊界夾限的 `_devourAnchors` 全面對齊至 `SHARD_TOP_SAFE_Y = 64` 與 `SHARD_MARGIN_X = 54`，消除 0.5 秒吞噬紅束與碎片生成瞬間的 20px 視覺跳變。
- **無頭驗證擴充（31/31）**：新增 `scripts/verify-v132.mjs`（Suite 31a–31e），實測 `computeDevourAnchorCoords()` 零 GC 預配置復用與 320px/`NaN` 防呆、Boss P3 前兆 29 幀內 `vulnerable === false` 且維持 `0.45×` 裝甲減傷、4 塊碎片全破後才唯一觸發 `vulnerable === true` 與橫幅、Mock Canvas2D 紅束起點與碎片生成 1:1 對齊，以及 `sw.js`／`package.json`／`README.md` 版本同步至 `v1.32.0`。

### v1.31.0 — 全裝置判定浮字防指腹遮擋與頂端自動翻轉（零新介面清晰化）
- **消除行動端判定浮字被能量環與拇指遮擋痛點（`src/core/constants.js`、`src/core/simulation.js`、`src/main.js`）**：修正先前 `PERFECT!`、`★ 重拍 PERFECT!`、`GOOD`、`✓ 安全洩壓` 與 `◀ 太早 / 太晚 ▶` 等核心判定浮字寫死在 `my - 20～28`，在手機觸控模式（外環半徑 `rArcRadius = 33px`）下直接壓在能量弧與指腹正下方、且靠近頂部 HUD 時硬夾在 `y = 56` 與游標重疊的問題。現抽出零 GC 純函式 `computeBlastFloatY()`（`BLAST_FLOAT_OFFSET_DESKTOP = 26`／`BLAST_FLOAT_OFFSET_TOUCH = 56`），並於 `main.js` 同步 `sim.setTouchMode(isTouch)`：手機端自動外推至指腹與能量弧之外，靠近頂端安全線（`CUE_TOP_SAFE_Y = 64`）時自動翻轉至游標下方，同幀的 `⚡ 反擊 ×N` 與 `太遠了！靠近頭目再彈反` 亦錯開 `22px` 零重疊，讓小朋友、長輩與硬核玩家每一拍都能清楚讀出早／晚節奏回饋。
- **無頭驗證擴充（30/30）**：新增 `scripts/verify-v131.mjs`（Suite 30a–30e），驗證 `computeBlastFloatY()` 桌機／觸控安全淨距、頂端自動翻轉與 `NaN`／320px 窄屏防呆、`GameSimulation` 四種判定與反擊副浮字零重疊、`main.js` 觸控模式接線，以及 `sw.js`／`package.json`／`README.md` 版本同步至 `v1.31.0`。

### v1.30.0 — 全齡個人最佳即時回饋、最高連拍與模式結算成長指標（零新介面黏著度閉環）
- **局中突破個人最佳即時回饋（`src/core/simulation.js`、`src/main.js`）**：開局時由 `loadPersonalBests()` 帶入該模式既有最佳分數 `prevBestScore`；當已有紀錄（`prevBestScore > 0`）且本局分數首次超越時，於頂部安全區下方（`y >= 84`）觸發嚴格僅此一次的護眼暖金浮字 `★ 突破個人紀錄！`（`#FFD166`）與輕柔單聲部 `safetyVent` 提示音（零粒子、零震動、零音軌超標），首局玩家不受干擾。
- **全模式最高連拍與結算成長指標（`src/core/simulation.js`、`src/platform/hud.js`）**：追蹤全模式峰值連拍 `maxStreak`，並在 `finishGame()` 一併送出原本已算好卻未接入結算畫面的節奏評級 `rhythmRank`／平均誤差 `avgAbsMs`（`Rhythm`）與破防次數 `breaksLanded`（`Hallucination`）。透過純函式 `formatEndScreenGrowth()` 直接復用既有 `#endQuote` 與 `#endSeed` 呈現破紀錄增幅（`+N 分`）、差 `<= 15%` 破紀錄的「再試一次」鼓勵語與模式成長指標，零新增 DOM 節點與按鈕。
- **無頭驗證擴充（29/29）**：新增 `scripts/verify-v130.mjs`（Suite 29a–29e），驗證 `maxStreak` 累計／斷連保留／開局重置、局中 PB 單次觸發與護眼色票、四模式結算遙測欄位、`formatEndScreenGrowth()` 純函式邊界條件，並同步更新 `sw.js` 快取與 `package.json` 至 `v1.30.0`。

### v1.29.0 — 頂端安全區幾何對齊：防閃爍遲滯翻轉過載提示與 Boss P3 碎片邊界 SSOT（手機／窄螢幕操作清晰化）
- **「放開洩壓！」頂端智慧翻轉＋24px 遲滯防閃爍（`src/core/constants.js`、`src/render/canvas-renderer.js`）**：修正先前在手機觸控（`cueOffset = 51`）或桌機靠近螢幕上方時，`cueY = Math.max(64, sim.my - cueOffset)` 會將警示文字硬夾在 `y = 64px` 而直接壓在游標外環／指腹上的遮擋痛點。現抽出零 GC 純函式 `computeOverloadCuePlacement()`（搭配預配置 `_cuePlacement` 復用物件），當上方空間不足頂部安全線（`64px`）時自動翻轉至游標下方並保留完整視覺間距，同時導入 `24px` 遲滯緩衝帶（`CUE_FLIP_HYSTERESIS_PX`），徹底杜絕手指停在臨界高度微抖時產生 30–60Hz 上下跳動閃爍，完整守住護眼低閃爍契約。
- **Boss P3 介面碎片（`uiShards`）三處邊界 SSOT 統一（`src/core/constants.js`、`src/core/simulation.js`）**：統一原先互相打架的三處邊界——初始生成（`y = 44`）、`resize()`（`x ∈ [40, W-40]`、`y ≥ 56`）與 `step()` 撞牆反彈（`x ∈ [54, W-54]`、`y ≥ 24`），全面收斂至 `SHARD_W = 96`、`SHARD_H = 34`、`SHARD_MARGIN_X = 54`、`SHARD_TOP_SAFE_Y = 64` 與 `SHARD_BOTTOM_SAFE_Y = 24`（零 DOM 依賴、索引迴圈零 GC），消除 320px 窄螢幕左右 8px 裁切與碎片鑽進頂部 HUD 死角點不到的問題。
- **無頭驗證擴充（28/28）**：新增 `scripts/verify-v129.mjs`（並同步通過本地 28 套全檢），實測桌機／觸控全區間零重疊翻轉、`24px` 遲滯帶零跳動防閃爍與預配置物件零 GC 復用、320px 窄螢幕與極端寬高下 `_completeBossPhase3Devour()`／`resize()`／`step()` 三處 `uiShards` 邊界 100% 一致性，以及護眼模式色票零漏網，同步更新 `sw.js` 快取與 `package.json` 至 `v1.29.0`。

### v1.28.0 — 護眼減動模式全畫布／HUD 色票 SSOT 淨化與零 GC `globalAlpha` 渲染（全齡光敏保護閉環）
- **補齊護眼模式殘留高刺激原色破口（`src/platform/comfort.js`、`src/render/canvas-renderer.js`、`src/platform/hud.js`）**：修正先前開啟「護眼減動」後，進入 Boss P3 與夢魘幻覺模式仍會直接繪出未受控高飽和螢光紅／螢光青／刺眼純白（`#FF2A2A`、`#FF2A4A`、`#FF3B3B`、`#00FFD1`、`#F8FFFF` 與 `rgba(255, 42, ...)`）的無障礙契約缺口。現於 `comfort.js` 抽出凍結零 GC 色票單一真理來源 `COMFORT_PALETTES` 與動態色值映射器 `resolveComfortColor()`，在護眼模式下將孢子網格、P3 星盤／頭目本體／彈反警戒環／吞噬紅束、游標核心／真空相位線／倒數大字、動態彈幕／波紋／餘燼／浮字，以及 DOM 校準脈動圈與敗北標題全數轉為低眩光高對比暖珊瑚（`#FF8A65`／`#E89B72`）、暖米金（`#E0B85C`）與柔薄荷（`#4ECDC4`），在深色背景維持 WCAG AAA 亮度辨識度；標準模式維持 100% 原始賽博霓虹視覺不變。
- **消除 60Hz 熱路徑每幀 `rgba()` 字串配置（`src/render/canvas-renderer.js`）**：將原先於 16×9 孢子網格、星盤外環、Boss 易傷核心與 P3 吞噬光束中每幀呼叫 `.toFixed()` 拼接 `rgba(...)` 的字串配置，全面改為靜態凍結色票搭配 `ctx.globalAlpha`（繪畢立即歸 `1`），同步降低行動端 GC 壓力。
- **無頭驗證擴充（27/27）**：新增 `scripts/verify-v128.mjs`（並同步通過本地 27 套全檢），以 Mock Canvas2D 攔截全情境繪製呼叫，驗證 `comfortMode = true` 零漏網高刺激原色且 `globalAlpha` 必復位、`comfortMode = false` 保留原始霓虹色、無殘留熱路徑 `rgba(255, 42, ...)` 樣板字串與 HUD 色票連動，同步更新 `sw.js` 快取與 `package.json` 至 `v1.28.0`。

### v1.27.0 — Boss P2 護盾物理／視覺 SSOT 對齊與殘量弧線進度（零新介面因果清晰化）
- **消除頭目二階段 18px 穿盾無傷假象（`src/core/constants.js`、`src/core/simulation.js`）**：修正先前粒子撞擊頭目判定半徑寫死 `< 58px`，卻在渲染層於 `76px` 繪製青色護盾環導致粒子穿過護盾卻零碰撞的物理／視覺失真。現抽出單一真理來源常數 `BOSS_BODY_HIT_R = 58`、`BOSS_P2_SHIELD_MAX = 260`、`BOSS_SHIELD_R = 76` 與 `sim.getBossHitRadius()`，**僅在 Boss P2 護盾啟用期間**以 `76px` 精準攔截高速粒子（P1、P2 破盾後與 P3 維持 `58px` 本體判定，絕不偷改全階段難度），並於撞盾瞬間發射零 GC 青色碎屑回饋（無高頻頻閃）。
- **護盾殘量弧線進度與護眼色域（`src/render/canvas-renderer.js`）**：導出純函式 `computeBossShieldRatio(shield, maxShield)`（嚴格防禦 `NaN`／`0`／超額溢出），將原先永遠滿圈的 360° 靜態護盾改為「低透明底軌＋按剩餘比例縮減的青色進度弧」（護眼模式自動柔和為 `#4ECDC4`），讓小朋友、長輩與硬核玩家一眼看清每次甩擊粒子的破盾進度。
- **無頭驗證擴充（26/26）**：新增 `scripts/verify-v127.mjs`（並同步通過本地 26 套全檢），實測 `68px` 舊盲區撞盾扣血與碎屑回饋、P1／無盾狀態 `68px` 不誤觸本體、護盾擊破後即時切回 `58px`、Mock Canvas2D 100%／50%／超額／`NaN` 護盾弧線幾何與護眼色域斷言，同步更新 `sw.js` 快取與 `package.json` 至 `v1.27.0`。

### v1.26.0 — 音訊引擎例外容錯、聲部零洩漏防靜音與藍牙／iOS 時鐘重錨（單檔核心地基加固）
- **杜絕 WebAudio 異常洩漏導致整場永久靜音（`src/audio/sound-clock.js`）**：修正先前全部 10 個發聲函式在 `osc.start()` 前先遞增 `activeVoices++`、僅依賴 `onended` 遞減的隱患——一旦在行動端切換背景、藍牙切軌或 WebView 受限下拋出 `InvalidStateError`，累計 8 次就會撞上 `maxVoices = 8` 造成永久無聲。現導入共用 `_playSimpleTone()`、`safeDisconnect()`／`safeStop()` 與冪等 `released` 守衛，確保任一節點（含 `playPerfectBlast()` 共用濾波器與 `playUiTear()` 雙振盪器）拋錯當下立即回滾 `activeVoices` 並釋放節點，且 `unlock()` 建圖包覆 `try/catch` 並支援 `closed` 狀態自動重建。
- **藍牙／iOS 中斷 `statechange` 與異常漂移自動重錨（`src/audio/sound-clock.js`）**：註冊預綁定零 GC 的 `statechange` 監聽器（相容 `onstatechange` 回退），於 `interrupted`／`closed` 時即時重置 `clockOff`、清空殘留 `activeVoices` 並重設 iOS 暖機旗標；同時於 `now()` 補上 `Number.isFinite(ctx.currentTime)` 守衛與 `> 0.25s` 漂移／停滯自動重錨（`CLOCK_REANCHOR_DRIFT_SEC`），並於取消靜音時安全嘗試喚醒中斷中的音訊上下文，保護 132 BPM 音畫長期不脫軌。
- **無頭驗證擴充（25/25）**：新增 `scripts/verify-v126.mjs`（並同步通過本地 25 套全檢），實測 `AudioContext` 建構失敗降級、`closed` 自動重建、`osc.start()` 連續拋錯 20 次後 `activeVoices === 0` 且孤兒 `BiquadFilter`／雙振盪器全數斷開、`NaN` `currentTime` 攔截、`statechange` 中斷回復與 `> 0.25s` 漂移重錨，同步更新 `sw.js` 快取與 `package.json` 至 `v1.26.0`。

### v1.25.0 — 全齡鍵盤焦點陷阱、背景朗讀隔離與彈窗輸入防誤觸（零新介面無障礙強化）
- **對話框鍵盤焦點陷阱與背景螢幕閱讀器隔離（`src/platform/hud.js`）**：補齊四大 `aria-modal="true"` 對話框（暫停、影音校準、強化 3 選 1、結算）的 WCAG 2.1 契約——導出純函式 `getModalFocusTarget()` 實作 `Tab`／`Shift+Tab` 循環焦點陷阱，開啟對話框時自動對背景畫布、HUD 與標題層套用 `aria-hidden="true"` 與 `inert = true`（關閉後還原）；同步修正開局與返回主選單時的 `_focusStack` 殘留焦點洩漏與製作資訊收合重置，並為 `#calibPulse` 補上 `click (e.detail === 0)` 合成點擊回退，完整支援 VoiceOver、TalkBack 與開關控制校準。
- **彈窗放開防誤觸爆破與系統組合鍵放行（`src/platform/input.js`）**：修復按住畫布期間開啟彈窗後放開手指／滑鼠（`pointerup`）仍觸發游標瞬移與爆破的邊界漏網，現於彈窗開啟時僅安全解除牽引狀態不觸發爆破；同步於 `keydown` 排除 `Ctrl`／`Meta`／`Alt` 組合鍵，避免攔截桌機 `Ctrl+P`／`Cmd+P` 等系統快捷鍵。
- **無頭驗證擴充（24/24）**：於 `scripts/verify-sim.mjs` 新增第 24 套驗證，涵蓋 `getModalFocusTarget()` 正反向循環、Mock DOM 實測 `Tab`/`Shift+Tab` 焦點鎖定、背景 `aria-hidden`/`inert` 隔離、`_focusStack` 淨空、`#calibPulse` 合成點擊防雙重觸發，以及 `InputController` 彈窗 `pointerup` 閘門與系統組合鍵放行，同步更新 `sw.js` 快取與 `package.json` 至 `v1.25.0`。

### v1.24.0 — Boss P3 碎片牽引射程 SSOT 對齊與高速撞擊視覺回饋（零新介面終局清晰化）
- **消除 Boss 最終階段「看得到牽引線卻吸不動／吸得到卻沒連線」的因果失真（`src/core/constants.js`、`src/core/simulation.js`、`src/render/canvas-renderer.js`）**：修正先前物理模擬使用動態半徑 `haloR + 75`（預設 `215px`、持有「◎寬容環」遺物為 `260px`），而渲染層牽引虛線卻寫死 `d < 240` 導致的物理／視覺脫鉤。現統一由常數 `SHARD_PULL_EXTRA_R`、`SHARD_IMPACT_SPEED`、`SHARD_BOSS_HIT_R` 與單一真相方法 `sim.getShardPullRange()` 驅動，確保全模式、全遺物下「有連線即吸得動」。
- **零新圖層的高速撞擊就緒回饋與護眼柔和化（`src/render/canvas-renderer.js`）**：當碎片被甩至超過破甲速度門檻（`> 190 px/s`）時，直接透過既有碎片框的暖金底色與加粗金框（`3.2px`，護眼模式自動沿用柔和 `#E0B85C` 無頻閃）即時提示「已達破防速度，可撞擊頭目」，同時在護眼模式下柔化 P3 吞噬紅束透明度，零額外 UI、零 GC 負擔。
- **無頭驗證擴充（23/23）**：於 `scripts/verify-sim.mjs` 新增第 23 套驗證，涵蓋 `getShardPullRange()` 預設／寬容環 SSOT 算術、Mock Canvas2D 驗證 `232px` 舊假連線盲區與 `250px` 寬容環牽引對齊、高速就緒框線對比與撞擊傷害，以及靜態零硬編碼 `240` 契約，同步更新快取版本至 `v1.24.0`。

### v1.23.0 — 每幀單次 HUD 髒標記合併與增量零 Reflow 渲染（60fps Boss 戰防掉幀）
- **消除頭目戰單幀數十次 DOM 重建與強制同步排版（`src/main.js`、`src/platform/hud.js`）**：修正先前 132 顆高速粒子連續撞擊頭目時，`damageBoss()` 同步發射 `hud_dirty` 導致單幀內重複呼叫數十次 `renderFull()`、清空重建所有愛心與遺物 DOM 並緊接執行 `getBoundingClientRect()` 造成強制同步排版（FSL）的行動端掉幀瓶頸。現改於 `main.js` 以布林髒標記合併為**每幀 `requestAnimationFrame` 最多執行 1 次**，並於 `HudController.renderFull()` 導入純量 Diff 快取（僅在血量上限、遺物組合或頭目顯示狀態結構改變時才觸發 `syncTopStackOffsets()`，生命變動改為原地更新既有節點）。
- **頭目血條升級 GPU Compositor `scaleX()` 縮放（`src/platform/hud.js`、`styles/main.css`）**：導出純函式 `computeBossHpRatio(hp, maxHp)` 並將 `.boss-fill` 由會觸發 Layout/Paint 的 `style.width` 改為 `transform: scaleX(...)`（搭配 `transform-origin: left center` 與 `will-change: transform`，並沿用護眼模式與 `prefers-reduced-motion` 無過渡規則），在激戰期保持穩定 60fps 與 132 BPM 精準節拍手感。
- **無頭驗證擴充（22/22）**：於 `scripts/verify-sim.mjs` 新增第 22 套驗證，涵蓋 `computeBossHpRatio()` 邊界防呆、Mock DOM 模擬頭目戰連擊 30 次零多餘愛心重建與零 FSL（`getBoundingClientRect()` 呼叫增量為 0）斷言，以及 `main.js` / `main.css` / `sw.js` / `package.json` 靜態契約，同步更新快取版本至 `v1.23.0`。

### v1.22.0 — 響應式零重疊 HUD 頂部堆疊與窄屏防裁切（零新介面清晰化）
- **消除頭目戰頂部 HUD × 頭目血條 × 幻覺神諭固定座標撞車（`styles/main.css`、`src/platform/hud.js`）**：修正先前 `.boss-bar-wrap`（`top: 60px`）與 `.hallucination-oracle`（`top: 96px`）寫死縱向座標，在 320–414px 窄螢幕手機或桌機持有遺物／協同標籤導致 `.hud-cluster` 換行時直接互壓遮擋愛心與血條的硬傷。導入 CSS 單一真理來源變數（`--boss-bar-top`／`--oracle-top`）與純算術偏移函式 `computeTopStackOffsets()`，僅於低頻版面事件（開局、`renderFull()`、`resize`）差值同步寫入（0 負擔於 60Hz 熱路徑），確保任何視窗寬度與系統縮放倍率下皆保有 `>= 8px` 清晰間距。
- **行動端窄屏觸控按鈕折行與底部連拍防硬裁切（`styles/main.css`）**：在 `<= 640px` 螢幕下開放 `.safe-controls` 自然折行對齊（完整保留每顆按鈕 `>= 44×44px` WCAG 觸控熱區），並修正 `.hud-bottom` Flex 容器裁切行為——鎖定 `#stageLabel` 與 `#streakLabel` 不可壓縮（`flex-shrink: 0`），讓中央提示優先省略號收合，並在 `<= 420px` 窄屏自動收起冗長觸控提示以完整保住連拍數與準度百分比。
- **無頭驗證擴充（21/21）**：於 `scripts/verify-sim.mjs` 新增第 21 套驗證，覆蓋 `computeTopStackOffsets()` 單列／雙列／三列＋瀏海安全區與非有限值防呆斷言、CSS 變數／44px 熱區／底部防裁切靜態契約，以及 `updateLiveScore()` 60Hz 熱路徑零版面重排檢查，同步更新 `sw.js` 快取版本與 `package.json` 至 `v1.22.0`。

### v1.21.0 — 復拍與選強化 2 拍倒數有聲接拍與 132 BPM 視覺鎖相
- **修復 2 拍「準備接拍」倒數完全靜音痛點（`src/core/simulation.js`）**：先前 `onBeatTick()` 在 `resumeCountdown > 0` 時提早 `return`，導致從暫停恢復或選完「能力強化 3 選 1」進入 2 拍倒數時完全沒有 132 BPM 節拍聲、直到開打當下才突然恢復出聲。現在保留暫停靜音，但在 `resumeCountdown > 0` 期間會先發出既有的 `beat` 節拍音效事件，再嚴格攔截熱身計數、彈幕生成與規則副作用（零新增音軌、嚴守 `maxVoices = 8` 預算），讓全齡玩家都能聽著 132 BPM 鼓點從容「1、2、接拍」。
- **視覺倒數環與真實 132 BPM 音訊時鐘 1:1 鎖相（`src/render/canvas-renderer.js`）**：將倒數收縮環半徑由點擊當下時間餘數 `(sim.resumeCountdown % BEAT_S) / BEAT_S` 改為直接鎖定 `SoundClock` 真實相位 `1 - bp.frac`（含 `NaN` 防呆），使倒數光環在每拍落點精準收束至 `46px`，徹底消除視覺與聽覺不同步的拍點錯位。
- **無頭驗證擴充（20/20）**：於 `scripts/verify-sim.mjs` 新增第 20 套驗證，覆蓋暫停恢復與選強化後 2 拍倒數的「有聲節拍＋零彈幕／零熱身副作用」、暫停態零發聲，以及 Mock Canvas2D 倒數環 132 BPM 相位鎖定與 `NaN` 防呆實測，同步更新 `sw.js` 快取版本至 `v1.21.0`。

### v1.20.0 — 全裝置游標雙環解疊與無雙虛線衝突（零新介面清晰化）
- **徹底消除手機觸控同心圓 100% 重疊與桌機黏連（`src/render/canvas-renderer.js`）**：修正先前觸控模式下節拍甜區環（`ringMin = 24px`）與 `R` 能量弧（`rArcRadius = 24px`）完全重疊在同半徑、以及桌機端兩環間距過窄的問題。導入零 GC 預配置幾何常數 `getCursorRingMetrics(touchInput)`（桌機 `11px` / `18px`，觸控 `24px` / `33px`），讓中心核心、內圈虛線甜區環與外圈實線能量弧在每一幀皆保持清晰暗間隙，同時將「`放開洩壓！`」提示外移至 `rArcRadius` 與指腹之外。
- **消除高壓瞬間雙虛線打架（色弱友善＋護眼無閃爍）**：保留內圈節拍甜區作為唯一虛線環（`TARGET_DASH`），外圈 `R` 能量弧全面改為圓角實線弧；觸發過載警戒時改以加粗實線弧（`3.2px`）與柔光外環雙重標示（護眼模式沿用暖橘 `#FF8A65`，零頻閃），在 `inPerfect` 與 `overSyncWarning` 同幀出現時依然一眼分明。
- **無頭驗證擴充（19/19）**：於 `scripts/verify-sim.mjs` 新增第 19 套驗證，覆蓋零 GC 幾何常數參考一致性、桌機／手機邊界淨間隙數學斷言，以及 Mock Canvas2D 在最壞同幀狀態（`inPerfect && overSyncWarning`）下的雙環分離與無虛線衝突實測，同步更新 `sw.js` 快取版本至 `v1.20.0`。

### v1.19.0 — 選強化後 2 拍安全回歸銜接與無縫關卡轉場淨化
- **選完強化零斷層、零貼臉挨打（零新增 UI）**：修復全齡玩家在第一關／第二關結束點選「能力強化 3 選 1」卡片後，立刻被丟進新彈幕且因游標移動暴衝溫度的體驗斷層——現在 `chooseRelic()` 直接復用既有 2 拍視覺倒數（「準備接拍 · 132 BPM」）、`1.2s` 無敵保護並重置手速追蹤與主迴圈時間累加器，手機觸控與桌機鍵鼠皆能從容接回 132 BPM 節拍。
- **直進轉場零 GC 淨化**：`enterAct2()` 與 `enterBoss()` 改用零 GC 原地清空殘留彈幕與節點（`.length = 0`）、重置過載警示並給予 `0.8s` 轉場保護；無強化選單的「音遊大師 (`RHYTHM`)」模式則維持零中斷連續律動。
- **無頭驗證擴充（18/18）**：於 `scripts/verify-sim.mjs` 新增第 18 套驗證，覆蓋強化選取 2 拍倒數／無敵保護／高 R 防首幀扣血、音遊模式無中斷轉場淨化與主迴圈累加器歸零契約，同步更新 `sw.js` 快取版本至 `v1.19.0`。

### v1.18.0 — 主選單單行個人最佳紀錄（零噪音黏著度錨點）
- **極簡全齡黏著度回饋（`index.html`、`styles/main.css`、`src/platform/hud.js`）**：依奧卡姆剃刀捨棄會破壞直覺觸控映射的強制偏移、iOS 不支援的震動與高壓期視覺噪音，在主選單模式說明下方新增單行低調個人最佳紀錄（`★ 最高紀錄：X 分`）。完全複用既有 `loadPersonalBests()` 與 `dream_pb_v1` 儲存（零新儲存鍵、隱私模式零報錯），無紀錄時自動隱藏保持純淨，切換四種模式或結算返回主選單時即時刷新。
- **無頭驗證擴充至 17/17 套件**：新增 Suite 17 驗證 `formatModePbText()` 跨模式切換、無紀錄隱藏、隱私模式 `SecurityError` 防護、結算後同步刷新與 `dream-heresy132-v1.18.0` 快取同步。

### v1.17.0 — 機制深度升級（重拍加成＋高能反擊）、全齡白話用詞、4/4 清晰律動與延遲校準修復
- **零新按鍵的雙層戰鬥深度（`src/core/simulation.js`、`src/render/canvas-renderer.js`）**：新增 **4/4 第 1 拍重拍加成（`×1.25` 威力＋金色雙環＋`★ 重拍 PERFECT!`）**，鼓勵玩家蓄力跨拍並在重拍引爆；同時新增 **高能反擊（`R ≥ 0.65` 搭配 `PERFECT`）**，爆破清除的每一顆彈幕都會轉化為直接反擊傷害（`counterHits × 22`，重拍再享 `×1.25`）與額外加分，自動打擊最近的第二關節點或頭目，並於游標外圈以金環提示高能反擊甜區。
- **全齡白話用詞重構（`index.html`、`src/core/constants.js`、`src/platform/hud.js`、`src/core/rules/*`）**：將介面、模式說明、強化能力卡片、關卡橫幅與受擊提示全面改為直覺易懂的日常用語（如「分數」、「生命」、「能量過載！」、「開始遊戲」、「選一個能力強化」），大幅降低小朋友、長輩與新手的理解門檻。
- **更明確的 132 BPM 4/4 聲畫律動（`src/audio/sound-clock.js`、`src/render/canvas-renderer.js`）**：升級為真 4/4「動-噠-動-噠」鼓組律動（第 1 拍厚實底鼓＋明亮鐘音、第 2／4 拍清脆帶通小鼓反拍、第 3 拍中鼓），主音量微調至 `0.76`（受 `-6 dB` 限幅器保護），並搭配星盤第 1 拍金色強脈衝與 `inPerfect` 游標內圈發光鎖定。
- **延遲校準修復與易用性升級（`src/audio/sound-clock.js`、`src/main.js`、`src/platform/hud.js`）**：修復遊戲中途開啟延遲校準時因暫停鎖死音訊時鐘導致沒有滴答聲的關鍵 Bug（新增 `sound.setCalibrating(active)`）；視覺縮放圓環改由「已補償時鐘」驅動，調整滑桿或連點 4 下時可即時親眼確認畫面與聲音對齊；同步加入 `-10ms`/`+10ms` 微調、方向說明（`聲音比畫面慢 → 往右 (+)`）、靜音提醒與單拍準度回饋，並擴充無頭驗證至 **16/16** 套件與 `dream-heresy132-v1.17.0` 快取。

### v1.16.0 — 全齡世界空間因果鎖定（ACT II 節點／頭目雙拍彈反射程與倒數）與 100% 零 `splice` 熱路徑
- **世界空間射程鎖定與雙拍倒數（零新增 HUD 按鈕、零額外聲部）**：建立 `getBlastRadius()`／`getNodeHitRange()`／`getParryRange()` 單一真理來源（SSOT）；於 `ACT II` 共振節點進入爆破射程時顯示虛線鎖定線、外鎖定環與受擊柔光回饋（`nd.flash`），並於頭目雙拍彈反啟動時以「實線（射程內）／虛線（太遠需靠近）」雙重編碼（色盲友善）與 `彈反 2` → `彈反 1` 數字倒數呈現，若射程外踩準拍則顯示溫和引導 `太遠！靠近偽神彈反`，徹底消除小朋友、長輩與手機玩家在節點／彈反階段的空間盲猜。
- **60Hz 核心 100% 零 `splice` 收尾與 15/15 無頭驗證**：將 `src/core/simulation.js` 最後 4 處陣列 `splice`（彈幕／節點／飄字）全數替換為 $O(1)$ `_swapRemove` 並將彈反清場改為原地 `bullets.length = 0`，同時新增 Suite 15 驗證 SSOT 射程一致性、彈反距離因果回饋、零 `splice` 契約與極端視窗／`NaN` 防呆，並同步 `sw.js` 快取至 `dream-heresy132-v1.16.0`。

### v1.15.1 — 132 BPM 節拍全裝置清晰響度升級（手機／筆電喇叭友善）
- **心理聲學小喇叭響度修復（`src/audio/sound-clock.js`）**：修正先前底鼓頻率過低（`58→28 Hz`）且主匯流排增益偏低（`0.45`）導致在手機與筆電內建喇叭上幾乎聽不到節拍的問題；在既有限幅壓縮器（`-6 dB` 20:1）保護下將主增益提升至 `0.72`、底鼓起音拉升至具穿透力的 `118–150 Hz → 48–58 Hz`，並為每一拍（包含第 2、4 拍與護眼模式）補上 132 Hz 諧波中頻木魚脈衝（`660/495/396 Hz`），兼顧溫潤樂感、零削波失真與全裝置清晰可聞性。

### v1.15.0 — 全齡因果一致化：安全洩壓無懲罰分流與開局互動暖身握手
- **緊急安全洩壓無懲罰分流（消除雙重束縛）**：當同步率 $R$ 觸發赤紅過載警戒（`放開洩壓！`）時，在全齡模式（無練街機、輪迴肉鴿、夢魘幻覺）中聽從提示放開洩壓不再被當作失誤懲罰——維持誠實的 `0.20` 緊急洩壓量與不濫發加分，但**保留現有連拍 `streak`**、改播柔和舒緩的 `safetyVent` 釋放音色並顯示中性正向回饋 `✓ 安全洩壓`；同時維持非警戒盲按與「音遊大師」純技術競技模式的嚴格判定。
- **開局互動暖身握手與去重降噪**：將 `ACT1` 開局由被動 4 拍（1.82 秒）連噴 4 行字改為單一 `isInWarmup()` 真理來源——老玩家在前 4 拍完成首次爆破後第 5 拍準時開戰（零拖慢 132 BPM 節奏）；小朋友與長輩若尚未觸發首次爆破，自動平滑緩衝至完成第一次「按住→放開」爆破（上限第 8 拍防掛機卡死），且僅於第 1 拍與第 5 拍各顯示一次精簡引導，徹底消除浮字重疊噪音，並與音遊大師暖身寬容邏輯完全同步。
- **無頭驗證擴充至 14/14 套件**：新增 Suite 14 驗證安全洩壓無懲罰分流、正常/音遊嚴格邊界對照、互動暖身握手與跨局狀態重置，以及 `sw.js` 離線快取升級至 `dream-heresy132-v1.15.0`。

### v1.14.0 — 真實無偏影音延遲校準、跨模式零貼臉／零 GC 一致性與輸入／低閃爍無障礙加固
- **真實無偏影音延遲校準與安全對局中校準**：將 `#calibPulse` 取樣由 `click`（受放開手延遲影響 +40–120ms）改為 `pointerdown` 與鍵盤 `Space`/`Enter`，並以離群過濾＋截尾平均（`calcRobustOffsetMs`，滿 4 拍有效取樣才寫入）取代單點算術平均；重開校準面板自動復位文案與縮放；對局中開啟校準會自動進入安全暫停（享 2 拍倒數與 1.2s 無敵保護）且不破壞進行中的 132 BPM 時鐘原點；`SoundClock.beatPhase()` 取消負值鉗制，修正藍牙耳機高正偏移（如 `+250ms`）開局凍結拍環問題。
- **跨模式安全生彈與 100% 熱路徑零 `splice`**：`HallucinationRuleModule` 孢子溢位彈幕改走 `sim._spawnBulletSafe()` 杜絕 0 幀貼臉中彈、幻肢牽引加入平方距離早退並統一時間欠條倍率上限（`5.0`）；`RogueliteRuleModule` 撞牆消彈改採 $O(1)$ `_swapRemove` 並消除熱路徑聯動閉包配置。
- **輸入防呆、巢狀焦點堆疊與 WCAG 低閃爍護眼**：`InputController` 於 `pointerdown` 開頭補上 `isModalOpen()` 防護與非左／右鍵攔截（杜絕中鍵／側鍵瞬移核心）、限縮 `pointercancel` 僅影響當前主指標、修正暫停中按 `P` 鍵可正常恢復遊戲；`HudController` 改用 `_focusStack` 堆疊支援暫停→校準巢狀焦點還原，且護眼模式下不改寫 `document.title`；`.devour-telegraph` 閃爍頻率由 5 Hz 降至 2.5 Hz（符合 WCAG 2.3.1 ≤3 Hz 標準）並於護眼與減動媒體查詢補齊 `.boss-bar-wrap`/`.hud-bottom`，通過 **13/13** 無頭自動化驗證。

### v1.13.0 — 全齡零冤死開局、誠實過載安全洩壓、零跳閃拍環與行動端彈窗捲動加固
- **零貼臉彈幕安全生怪距（`_spawnBulletSafe`）**：為 `ACT I`、`ACT II`、`BOSS` 三階段與頭目 AI 反擊（`pull`／`blast`）全面套用最小 `64px` 安全生成半徑與角落反推防呆；即使小朋友或長輩剛按完中央「點擊開拍」尚未移開游標，也絕不再吃 0 反應幀貼臉彈幕。
- **誠實緊急安全洩壓與音遊暖身 4 拍免罰**：維持 `PERFECT (0.32) > GOOD (0.16) > 一般 OFF-BEAT (0.08)` 技術梯度，當紅色「`放開洩壓！`」警戒（`overSyncWarning`）觸發時，玩家主動放手即給予 `0.20` 緊急洩壓並同幀解除過載警戒，杜絕「照做放手仍立刻彈回扣血」的假安全閥；同時音遊大師前 4 拍暖身試按若為 `MISS` 不再污染準度百分比（`PERFECT`/`GOOD` 仍正常獎勵）。
- **零跳閃縮圈淡入與全畫面護眼色域補完**：收縮拍點環於離開 `postPerfectFrac` 重置瞬間加入平滑淡入（`ringAlpha`），消除每秒 2.2 次硬跳刺眼感；護眼減動模式同步柔化星盤外環過載警戒線、彈幕核心、`ACT II` 節點血環與處決粒子純白高光為暖柔色。
- **行動端彈窗捲動／安全區與 60Hz 零 GC 清理**：於 `.overlay`、`.calib-card`、`.relic-modal`、`.end-card`、`.pause-card` 補上 `touch-action: pan-y` 並將 `.calib-card`/`.pause-card` `max-height` 扣除安全區；`InputController` 於彈窗開啟時靜默阻斷背景 `pointermove` 飄移；消除 `simulation.js` 60Hz 熱路徑殘留陣列字面量、`.forEach` 閉包與彈幕／光環 `splice` 位移（改採 $O(1)$ `_swapRemove`），並通過 12/12 無頭自動化驗證。

### v1.12.0 — 全齡 4/4 動態律動、護眼柔音與 WebAudio／渲染零 GC 加固
- **4/4 動態律動與連拍和聲抬升（零新按鈕、零外掛）**：升級 `SoundClock.playBeat()`，以預配置頻率表與 28ms 輕量噪點緩衝區建立「底鼓＋強拍低音錨點＋4 連拍以上柔和泛音和聲」，讓小朋友與長輩不必盯字也能靠耳朵自然抓準 4/4 小節結構；嚴守 `maxVoices = 8` 聲部餘裕（為玩家踩拍爆破保留 ≥3 聲部空間），不吃拍、不爆音。
- **護眼模式音訊聯動與 WebAudio 100% 節點釋放**：將 `ComfortController` 同步接通至 `SoundClock.setComfortMode()`，開啟護眼減動時自動將刺耳 `sawtooth`/`square` 波形柔化為 `sine`/`triangle`、降低峰值增益並靜音高頻刷音；補齊全部 9 個音效方法於 `onended` 明確 `disconnect()`（含滿載前檢查杜絕孤兒 `BiquadFilter`）、修正幻覺真空靜音下解除靜音的瞬間音量尖峰，以及 `setAvOffsetMs(±Infinity)` 邊界防呆。
- **零干擾本機個人最佳分數（PB）與 60fps 零 GC 清理**：於結算頁既有種子列安靜呈現各模式 `PB`／`NEW PB`（不新增彈窗、不自動改動共用裝置預設模式，全面防禦私密瀏覽 `SecurityError`、`QuotaExceededError`、損毀 JSON 與原型污染）；消除 `CanvasRenderer.render()` 每幀 6 處 `.forEach` 閉包與變數遮蔽、補齊 `openRelicDraft()`/`triggerExecution()`/`finishGame()` 過載預警與彈反殘留清理，並擴充至 11/11 全套無頭自動化驗證。

### v1.11.0 — 全齡核心循環防挫敗（R 過載安全洩壓＋GOOD 連拍保護）、iOS 音訊零卡死與深層無障礙加固
- **消除 $R$ 過載沉默死亡陷阱（Safety Vent + 視聽引導）**：為 `OFF-BEAT` 補上最小安全洩壓（`0.08`，維持 `PERFECT 0.32 > GOOD 0.16 > OFF-BEAT 0.08` 技術梯度），確保小朋友與長輩只要放手即可安全洩壓；進入過載紅區邊緣時邊緣觸發柔和警示音（`playOverSyncWarn`）並於畫布游標上方顯示高對比虛線弧與「`放開洩壓！`」提示（色弱友善、零新增 HUD 按鈕）。
- **全齡 `GOOD` 連拍保護與雙軌判定**：`GOOD` 不再粗暴歸零 `streak`（僅 `OFF-BEAT` 與受傷歸零），同時獨立維護 `perfectStreak` 供音遊大師純技術 4 連回復使用；同步讓 Boss 雙點彈反菱形改讀當前模式實際 `perfectSec`。
- **iOS Safari 音訊喚醒、零 Reflow 座標快取與狀態機漏洞修復**：`SoundClock.unlock()` 補齊 iOS `interrupted` 狀態恢復、1-sample 靜音緩衝暖機與 `onended` 節點斷開；`InputController` 快取畫布邊界消除 60–240Hz `getBoundingClientRect()` 強制重排並監聽 `lostpointercapture`；修復輪迴肉鴿 `LOOP 2+` 頭目擊殺狀態殘留、夢魘測謊失敗無視 `invuln`、跨局 `gyroJitter` 未歸零、粒子相位負值取模與音遊零輸入 100% 準度漏洞。
- **鍵盤焦點管理與深層無障礙**：隱藏標題頁加上 `visibility: hidden` 杜絕背景 Tab 穿透；暫停／校準／遺物／結算彈窗自動移入與歸還鍵盤焦點；補齊 `.mode-pill` `aria-pressed`、頭目血條 `role="progressbar"`、校準數值 `aria-live="polite"`、空心聖心 `♡`、`apple-touch-icon`、`sw.js` 圖示預快取與 `.act-banner` 安全區留白，並同步版本至 `1.11.0`（10/10 無頭驗證通過）。

### v1.10.0 — 全齡拍點防瞬移、多指觸控保護與無障礙輸入加固
- **拍點後半窗零瞬移鎖定**：修正 `canvas-renderer.js` 在剛過拍點（`0 <= frac <= perfectWin / BEAT_S`）時縮圈直接跳回最大半徑的視覺斷裂；現於整個 Perfect 後半窗穩穩釘住靶環再平滑重收，並以 `BEAT_S` 常數取代硬編碼倒數魔數。
- **兒童多指防誤觸與狀態殘留清理**：`input.js` 忽略主手指按住期間的第二指誤觸座標，避免核心被瞬移進彈幕；新增 `resetPointerState()` 並於遺物／結算／暫停／校準／返回主選單切換時自動重置，杜絕放手殘留爆破。
- **校準圓環全區觸控／鍵盤修復與橫屏無障礙**：將校準點擊事件改綁至完整 112×112 `<button id="calibPulse">`（修復外圈點不動與鍵盤 Enter 無效）、移除封鎖低視力縮放的 `user-scalable=no`、移除主選單易誤導按鍵的 `(R)` 標記、補齊 `#calibSlider` 與 `#creditsBtn` ARIA 屬性、放大滑桿至 44px 觸控高度，並為 `.overlay`／`.calib-card`／`.pause-card` 加入橫屏捲動防裁切。
- **核心模擬邊界防呆與零冗餘寫入**：加固 `setPointer`/`step`/`triggerBeatBlast` 畸形輸入防呆、`addFloat` X/Y 雙軸夾限與 32 條上限、`chooseRelic` 狀態鎖與冪等防連點、橫豎屏 `resize()` 全實體夾限、Boss P3 `devourPending` 期間禁觸彈反，以及 `hud.updateLiveScore`／`SoundClock.updateHallucinationAudio` 狀態差值寫入；新增第 9 組無頭驗證套件（9/9 通過）。

### v1.9.0 — 誠實 132 BPM 節拍視聽閉環與靜音／零 GC 升級
- **誠實模式判定窗＋固定甜區目標環**：消除渲染層硬寫死的 60ms 假白環，改讀當前規則模組真實 `perfectSec`（音遊大師 `±38ms`、無練街機 `±56ms`／`雙拍遺物 ±70ms`、幻覺模式 `±52ms`），並在游標內側加入固定虛線甜區目標環（「圈重疊＝放開」一眼即懂），護眼模式下將純白閃光柔化為暖金 `#E0B85C`。
- **三階誠實音效、4/4 小節重拍與 8-Voice 保護**：`OFF-BEAT` 獨立發出溫和乾啞單音（不再冒充 `GOOD` 誤導玩家），並依 `signedSec` 顯示極短 `◀ 太早`／`太晚 ▶` 方向提示且將浮字安全夾限於頂部 HUD 下方；`playBeat()` 加入 4/4 第 1 拍重音強弱律動，`playPerfectBlast()` 由 5 聲部瘦身為 3 聲部杜絕吃拍。
- **靜音通勤友善與零 GC 衛生**：星盤外環新增 4 拍小節方位點（靜音時自動提升對比）、`SoundClock` 持久化靜音偏好（私密模式容錯）並改用預配置輸出物件消除每秒 60+ 次 `beatPhase()` 短命物件配置，同步清理解決跨局計時器殘留與 8/8 無頭驗證。

### v1.8.0 — 全齡可逆導航閉環與狀態生命週期潔淨化
- **一鍵返回主選單／切換模式（`returnToTitle()`）**：於暫停視窗（`#pauseModal`）與結算畫面（`#endModal`）新增「⌂ 返回主選單」44px 安全按鈕（零新增頂部 HUD 按鈕），終結開局後無法切換模式、只能重整頁面的單行道死胡同；切回標題頁時完整清空場上彈幕／頭目／吞噬前兆／幻覺神諭並重置音訊時鐘。
- **跨局與轉場狀態潔淨化**：補齊 `startRun()` 基礎血量／頭目殘留欄位重置、`triggerExecution()` 彈反與吞噬狀態清理、`triggerTimeDebt()` 與 `T` 鍵在暫停／倒數／彈窗期間的防呆封鎖，以及遊戲中／暫停中開關延遲校準後的時鐘與游標復原。
- **鍵盤焦點與讀屏細節補完**：新增全站 `:focus-visible` 高對比冷翠焦點外框、補齊 `#relicModal` 與 `#endModal` 的 `role="dialog" aria-modal="true"` 語意與聖心符號 `aria-hidden="true"`，並同步 `package.json` 與 `sw.js` 快取至 `1.8.0`。

### v1.7.0 — 真・全齡護眼減動引擎與觸控／鍵盤無障礙補完
- **Canvas2D 護眼減動引擎（`src/platform/comfort.js`）**：真正將系統 `prefers-reduced-motion: reduce` 偏好接通至 Canvas2D 渲染層（並於標題頁與暫停視窗提供單一「👁 護眼減動」開關，零新增頂部 HUD 按鈕）；開啟後將畫面震動壓低至 15% 微回饋（保留頓幀打擊感）、柔化高頻閃光與頭目純白受擊閃屏、並停用夢魘幻覺模式的遞迴旋轉與斜切變形。
- **行動端防指腹遮擋外擴環**：偵測觸控輸入（`pointerType === "touch"`）時，維持物理判定座標誠實不動，僅將游標拍點收縮環與 $R$ 充能弧外擴至手指指腹之外（24–76px），零座標錯位即可看清踩拍時機。
- **鍵盤／讀屏與觸控細節補完**：修復 `Space` 誤攔截 Modal 按鈕與 `Esc` 未優先關閉校準彈窗問題，補齊 `aria-pressed`／`aria-label`／`aria-live` 語意、`.mode-pill` 與 `.end-btn` 44px 熱區、修正幻覺神諭與頭目血條重疊間距，並將 `package.json` 版本號同步至 `1.7.0`。

### v1.6.0 — 全齡無痛暫停、斷點保護與防誤觸安全區
- **無漂移暫停與分頁自動凍結**：新增 `⏸ 暫停` 按鈕、`Esc`／`P` 快捷鍵，以及切換分頁／來電／失焦（`visibilitychange`／`blur`）自動暫停；`SoundClock` 採時間錨點凍結確保 132 BPM 零漂移，物理與彈幕完全停格。
- **2 拍視覺倒數與復拍保護**：點擊「▶ 繼續遊戲」後提供對齊 132 BPM 的 2 拍視覺倒數與 1.2 秒無敵緩衝，兼顧防止恢復瞬間暴斃與杜絕 Pause Buffering 作弊。
- **全齡觸控防誤觸與系統減動支援**：將「↺ 重新開始」收斂至暫停視窗內消除誤觸重置風險，頂部按鈕熱區全面升級至 ≥44px（WCAG／Apple HIG 標準），並補齊 `prefers-reduced-motion: reduce` 系統護眼減動樣式。

### v1.5.0 — 核心手感重構（Core Feel Refactor）
- **$R$-as-Ammo 聚氣與洩壓迴圈**：牽引粒子主動對齊相位累積 $R$，爆破威力隨 $R$ 動態倍增（`0.7 + R × 1.35`）；`PERFECT`／`GOOD` 命中會散射相位洩壓，亂按 `OFF-BEAT` 則不洩壓；高同步率區間啟動赤紅過載預警環。
- **統一單鍵 `PointerEvent`**：桌機滑鼠左鍵與行動端觸控統一為「按住聚氣、放開爆破」，同時保留右鍵／`Space` 快捷踩拍，並為行動端補上夢魘幻覺模式專屬 `⏳ 借拍` 按鈕。
- **Boss 雙點可視彈反（Dual-Pip Boss Parry）**：頭目反制預警對齊 2 拍，雙菱形節點收斂至核心，連踩 2 拍即可打斷反制、清場並觸發高傷破防。
- **0.5 秒 HUD 吞噬前兆**：三階段轉場新增 0.5 秒赤紅引力虛線與 HUD 震動拉扯前兆演出，倒數完畢後再撕裂化為 4 塊實體裝甲殘骸。

### v1.3.0 — `HERESY-∞` 夢魘幻覺模式
- 新增第 4 套外掛規則模組 `src/core/rules/hallucination-mode.js`，融合微抖測謊（滑鼠 EMA + 行動端陀螺儀）、`128×4 Float32Array` 零 GC 幻肢代打與屍體彈反、16×9 孢子場、時間欠條、遞迴深淵與 16×16 白度審判、心理聲學真空靜音及護眼暗紅神諭彈窗。

### v1.2.0 — 三大可插拔規則模組與影音延遲校準
- 建立 `src/core/rules/` 插件介面，推出無練街機、音遊大師（含藍牙耳機適用 A/V 延遲校準面板）與輪迴肉鴿三套獨立模式。

### v1.1.0 — 純 ESM 架構重構、Mobile PWA 與 Tauri v2
- 將單檔原型解耦為零依賴純 ESM 模組，補齊 `manifest.webmanifest`、`sw.js` 離線快取、無頭驗證腳本與 Tauri v2 桌面封裝。
