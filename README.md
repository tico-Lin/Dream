# Dream 2.0 — 現代版遊戲天堂（Arcade Hub）

零依賴、純 ESM、免下載、離線秒開的跨平台街機遊戲大廳（Web / Mobile PWA / Tauri v2 桌面端）。

## 核心理念
- **3 秒無字上手**：每款遊戲不塞長篇說明書，開局直接靠視覺與直覺回饋引導。
- **卡帶式獨立架構**：每款遊戲住在獨立的 `src/games/<id>/` 資料夾內按需載入，互不汙染。
- **真正帶感的預烘培合成引擎**：零外部 MP3 依賴，啟動時以 Web Audio 即時烘培 TR-808 大鼓、層次軍鼓、Hi-Hat 與多軌合成貝斯／主旋律，隨連擊動態疊加樂器層次。
- **跨裝置免登入進度轉移**：內建 `DRM2-...` 存檔碼匯出／匯入，手機與電腦隨時無縫接關。
- **原版封存館**：v1.60 原版 `HERESY-132` 已獨立封存於 `archive/heresy-132-v1` 分支，並於大廳底部「實驗室 · 經典封存館」提供隔離執行入口（`legacy/heresy-132/index.html`）。

## 館內遊戲陣容
- **《節拍重擊 / BEAT DROP》**（已上線）：單指／單鍵街機節奏，內建 3 首風格截然不同的電子曲目（*NEON PULSE* / *MIDNIGHT GROOVE* / *HYPER NOVA*）、點按＋長條音符與 4 階動態樂器疊軌。
- **《星際合成彈珠 / ORBIT MERGE》**（已上線）：全齡秒懂的物理彈射合成，10 階三重編碼星球（尺寸＋高對比色＋幾何紋理與數字）、零 GC 6 子步防抽搐物理、五聲音階連鎖合成音效與最高階超新星湮滅獎勵。
- **《極速霓虹衝刺 / NEON DRIFT》**（已上線）：30 秒一局單指切線閃避，3 寬車道防誤觸操控、貼身擦彈倍率最高 `×8`、撞擊只歸零倍率不提前踢出局，搭配 136 BPM 三段式動態合成電音律動。
- **《HERESY-132 (v1.60 封存版)》**（經典封存館）：早期 132 BPM Kuramoto 物理節奏原型完整保留。

## 開發與驗證指令
```bash
npm run dev:web     # 啟動本機網頁預覽 (http://localhost:5173)
npm run verify      # 執行 Dream 2.0 無頭自動化驗證
npm run build:web   # 同步靜態資產至 dist/（供 Tauri v2 打包）
```

## 版本紀錄
### v2.2.0 — 上架《極速霓虹衝刺 / NEON DRIFT》（首波三大招牌卡帶全員到齊）
- 推出第三款獨立卡帶 **《極速霓虹衝刺 / NEON DRIFT》**（`src/games/neon-drift/engine.js`、`index.js`），完整支援手機單指左右點擊／短滑切線（底部 30% 防拇指遮擋盲操區）與桌機鍵盤操控。
- 實作零 GC TypedArray SoA 固定障礙池（48 槽）＋事件環、3 寬車道臨界阻尼平滑切線、必留可解安全通道的波次生成器、偏袒玩家的雙層判定箱與單障礙防重複擦彈計次（最高 `×8` 倍率）。
- 採用全齡「30 秒必完賽」規則：撞擊僅重置倍率並給予短暫降速與 1.1 秒無敵緩衝，永不提前踢人出局；並內建 136 BPM 三段式動態合成律動與 `comfortMode` 無閃爍護眼保護。
- 擴充 `scripts/verify-dream2.mjs` 至 19 項自動化驗證套件並更新 `sw.js` 預快取至 `dream-arcade-v2.2.0`。

### v2.1.0 — 上架《星際合成彈珠 / ORBIT MERGE》
- 推出第二款獨立卡帶 **《星際合成彈珠 / ORBIT MERGE》**（`src/games/orbit-merge/planets.js`、`engine.js`、`index.js`），完整支援手機單指無遮擋拖曳落球與桌機鍵鼠操控。
- 實作零 GC TypedArray SoA 實體池（上限 128 顆）、6 子步固定物理與 Baumgarte 位置修正、同幀防重複合成鎖、2.5 秒危險線寬限倒數（排除剛落球誤判）、落球冷卻防連點與最高階恆星超新星湮滅機制。
- 採用尺寸＋高對比色＋幾何圖騰與數字三重編碼強化色盲與銀髮族辨識度，並加入五聲音階限流合成音效避免連爆破音。
- 擴充 `scripts/verify-dream2.mjs` 至 13 項自動化驗證套件並更新 `sw.js` 預快取至 `dream-arcade-v2.1.0`。

### v2.0.0 — Dream 2.0 Phase 1 重構啟航
- 切出 `archive/heresy-132-v1` 分支永久封存原版 v1.60.0。
- 全新響應式遊戲天堂大廳（`index.html`、`styles/hub.css`、`src/hub/app.js`），支援全域靜音、護眼低閃爍模式與跨裝置 `DRM2-` 存檔碼。
- 建立零依賴共用引擎底座（`src/core/audio-engine.js`、`feel-kit.js`、`input-router.js`、`storage.js`）。
- 推出首發主打新作 **《節拍重擊 / BEAT DROP》**（3 首完整電子曲目、4 階動態樂器疊軌、點按與長條判定）。
- 新增 `legacy/heresy-132/index.html` 經典封存館隔離入口並為 `src/main.js` 補上 iframe Service Worker 防護。
