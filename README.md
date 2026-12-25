# Dream (`HERESY-132`)

**132 BPM 零依賴純 ESM 物理節奏街機** — 同一套純模組核心，原生支援 **Web (GitHub Pages)**、**Mobile PWA** 與 **Desktop (Tauri v2)**。

## 專案架構

```text
Dream/
├── index.html                  # 入口頁（PWA meta、viewport-fit=cover、ESM 載入）
├── manifest.webmanifest        # Mobile PWA 應用程式清單（standalone）
├── sw.js                       # 離線快取 Service Worker（相對路徑，支援 GitHub Pages）
├── styles/main.css             # 響應式樣式與 env(safe-area-inset-*) 安全區適配
├── assets/icon.svg             # 向量應用程式圖示（亦供 Tauri icon 生成使用）
├── src/
│   ├── main.js                 # 應用程式組裝與 60Hz 固定步長主迴圈
│   ├── core/
│   │   ├── constants.js        # 132 粒子／132 BPM 常數、遺物表與 132-bit 種子編碼
│   │   └── simulation.js       # 零 DOM／Canvas／Audio 依賴的純物理與戰鬥模擬核心
│   ├── audio/
│   │   └── sound-clock.js      # 132 BPM 無漂移音訊時鐘、合成器、OST 閃避匯流排與影音延遲校準
│   ├── render/
│   │   └── canvas-renderer.js  # 純 Canvas2D 渲染器與離屏字形採樣
│   └── platform/
│       ├── viewport.js         # visualViewport 與 DPR 響應式視口管理
│       ├── input.js            # 跨端統一 PointerEvent（鍵鼠／觸控）與鍵盤控制
│       └── hud.js              # DOM HUD、遺物三選一、轉場橫幅與結算介面
├── scripts/
│   ├── build-dist.mjs          # 零依賴靜態資源同步腳本（供 Tauri v2 打包）
│   └── verify-sim.mjs          # Node.js 無頭 ESM 核心自動化測試
└── src-tauri/                  # Tauri v2 輕量原生桌面封裝（Rust + ACL capabilities）
```

## 快速執行與驗證

### 1. 無頭驗證純 ESM 模擬核心（零依賴）
```bash
node scripts/verify-sim.mjs
```

### 2. Web / Mobile PWA（GitHub Pages 或本地）
- **GitHub Pages**：直接於 Settings → Pages 選擇 `main / (root)` 即可免建置上線，手機端可直接「加入主畫面」離線安裝。
- **本地預覽**：
```bash
npm run dev:web
```

### 3. Desktop 桌面端（Tauri v2）
需先安裝 [Rust Toolchain](https://rustup.rs/) 與 Node.js 18+：
```bash
npm install
npx tauri icon assets/icon.svg   # 自動生成各平台桌面圖示（.ico / .icns / PNG）
npm run tauri:dev                # 桌面端開發預覽
npm run tauri:build              # 產出跨平台原生安裝檔（Windows / macOS / Linux）
```

## 操控方式
- **桌機**：按住左鍵牽引粒子；右鍵或 `Space` 踩 132 BPM 反拍爆破。
- **行動端（PWA）**：單指按住拖曳牽引粒子，放開瞬間觸發反拍爆破。
