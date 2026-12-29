# Dream 2.0 — 現代版遊戲天堂（Arcade Hub）

零依賴、純 ESM、免下載、離線秒開的跨平台街機遊戲大廳（Web / Mobile PWA / Tauri v2 桌面端）。

## 核心理念
- **3 秒無字上手**：每款遊戲不塞長篇說明書，開局直接靠視覺與直覺回饋引導。
- **卡帶式獨立架構**：每款遊戲住在獨立的 `src/games/<id>/` 資料夾內按需載入，互不汙染。
- **真正帶感的預烘培合成引擎**：零外部 MP3 依賴，啟動時以 Web Audio 即時烘培 TR-808 大鼓、層次軍鼓、Hi-Hat 與多軌合成貝斯／主旋律，隨連擊動態疊加樂器層次。
- **跨裝置免登入進度轉移**：內建 `DRM2-...` 存檔碼匯出／匯入，手機與電腦隨時無縫接關。
- **原版封存館**：v1.60 原版 `HERESY-132` 已獨立封存於 `archive/heresy-132-v1` 分支，並於大廳底部「實驗室 · 經典封存館」提供隔離執行入口（`legacy/heresy-132/index.html`）。

## 館內遊戲陣容（17 款可玩卡帶＋經典封存館）
- **《節拍重擊 / BEAT DROP》**（節奏音樂）：支援 1 軌／3 軌／5 軌自由切換（單指入門至多指連擊），內建 4 首由慢到快的節奏曲目（*SUNDAY BREEZE* 92 BPM / *NEON PULSE* 116 BPM / *MIDNIGHT GROOVE* 126 BPM / *HYPER NOVA* 136 BPM）、點按＋長條音符與 4 階動態樂器疊軌。
- **《星際合成彈珠 / ORBIT MERGE》**（物理療癒）：全齡秒懂的物理彈射合成，10 階三重編碼星球（尺寸＋高對比色＋幾何紋理與數字）、零 GC 6 子步防抽搐物理、五聲音階連鎖合成音效與最高階超新星湮滅獎勵。
- **《極速霓虹衝刺 / NEON DRIFT》**（反應街機）：30 秒一局單指切線閃避，3 寬車道防誤觸操控、貼身擦彈倍率最高 `×8`、撞擊只歸零倍率不提前踢出局，搭配 136 BPM 三段式動態合成電音律動。
- **《光音記憶陣 / ECHO PULSE》**（腦力益智）：零時間壓力全齡光音記憶，2×2 超大觸控音磚、四重無障礙編碼（高對比色＋幾何符號＋數字＋五聲音階）、3 心容錯溫和重播，隨輪數自動疊加鋪底律動。
- **《星軌彈射 / STAR RICOCHET》**（瞄準彈射）：單指直覺指向瞄準＋1 段牆面折射虛線預覽，多球連發（最高 64 球）、五聲音階節流連彈音效、自動倍速與一鍵「⚡ 收球」防拖沓，兼顧零壓力休閒與清屏高分追逐。
- **《星塔疊韻 / SKY STACK》**（精準疊塔）：純 2D 正視高對比一鍵疊塔，零手指遮擋（`pointerdown` 即落塊）與雙導軌對齊輔助，3 連完美自動回復寬度、拋物線切塊碎裂與不刺耳單八度五聲音階和弦。
- **《霓虹 2048 / GRID 2048》**（經典益智）：零時間壓力 4×4 滑動數字合成，110ms 絲滑補間、五聲音階連併回饋、高對比雙重編碼與 2048 無盡續玩。
- **《霓虹貪吃蛇 / NEON SNAKE》**（經典街機）：60/120Hz 連續圓角插值滑行、首輸入起跑防暴斃、2 格極速 L 型折角緩衝、安全追尾判定與五聲音階能量波。
- **《光稜掃雷 / PRISM SWEEP》**（邏輯推理）：零時間壓力 7×9 大格直屏掃雷（360×640 達 45×45px 防誤觸）、首擊必安全 3×3 零區展開、單點數字和弦連鎖與底部拇指翻開／插旗切換。
- **《霓虹聚塊 / BLOCK FLUX》**（空間益智）：零時間壓力 8×8 拖放聚塊消行（360×640 達 40×40px 大格）、觸控抬升防遮擋預覽、橫直同步連鎖清屏與雙端滑鼠／鍵盤操作。
- **《星雨接接樂 / PULSE CATCH》**（經典街機）：底部滑軌無遮擋單指水平接星、雙重編碼星珠／雙環金星／紅刺障礙、核心完美連擊與動態五聲律動。
- **《霓虹滑翔 / SKY GLIDE》**（經典街機）：一指脈衝重力滑翔穿越霓虹光閘、內縮容錯判定與中心菱形雙倍精準連貫。
- **《光稜三消 / PRISM MATCH》**（經典益智）：零時間壓力 7×7 大格交換三消、135ms 極速重力連鎖、無解自動重洗與 4 連／連消贈步機制。
- **《霓虹落塊 / NEON TRIS》**（經典益智）：直屏單手友善經典下落旋轉方塊，7-Bag 公平發塊、常駐落點虛影、底部獨立觸控帶＋專屬速降鍵，零誤觸且不遮擋棋盤。
- **《光域擴散 / CHROMA FLOOD》**（經典益智）：零時間壓力 10×10 經典染域擴張，五色幾何雙編碼（圓環／方塊／三角／菱形／十字）、貪婪求解器保證有解步數預算、波紋擴散五聲音階與底部 58×58px 大色塊直觸。
- **《光稜打磚塊 / PRISM BREAKER》**（經典街機）：即時水平控板反彈碎磚，底部獨立 62px 滑軌徹底防拇指遮擋、120Hz 雙子步防穿牆與最小垂角防水平卡死、雙重編碼強化磚與五聲音階連擊。
- **《光路旋轉 / LUMEN PIPE》**（經典益智）：零時間壓力單擊旋轉 90° 導通光路，採隨機生成樹保證 100% 可解且零漏電，漸進式 4×4→5×5→6×6 盤面（每格 `>= 52px` 防誤觸）、雙重編碼導管與五聲音階通電回饋。
- **《HERESY-132 (v1.60 封存版)》**（經典封存館）：早期 132 BPM Kuramoto 物理節奏原型完整保留。

## 開發與驗證指令
```bash
npm run dev:web     # 啟動本機網頁預覽 (http://localhost:5173)
npm run verify      # 執行 Dream 2.0 無頭自動化驗證
npm run build:web   # 同步靜態資產至 dist/（供 Tauri v2 打包）
```

## 版本紀錄
### v2.42.0
- **經典新卡帶上架（第 17 款里程碑）：《光路旋轉 / LUMEN PIPE》（`src/games/lumen-pipe/engine.js`、`index.js`、`src/games/registry.js`）**：
  - 擴充大廳至 **17 款可玩卡帶**，補齊「空間旋轉＋即時網路連通（Pipe Rotate / Netwalk）」經典益智象限；遵循奧卡姆剃刀砍除多色跨接橋、倒數炸彈計時、雙向旋轉按鈕與干擾廢管，聚焦最純粹的單擊旋轉 90° 即時通電手感。
  - `LumenPipeEngine` 採零 GC 預配置 TypedArray 與 4-bit 方向遮罩位元旋轉，以確定性 `mulberry32` 隨機迭代 DFS **生成樹（Spanning Tree）** 建構盤面，數學上保證 100% 可解、零孤島與零邊界漏電，並天然相容 180° 對稱直管與替代合法解；通電狀態於 `O(N)` 零 GC BFS 即時重算。
  - 行動端直屏 `360×640` 鎖定頂部安全區（`boardY = 186 >= 166`），採漸進式盤面縮放（第 1 關 `4×4` 76px → 第 2–3 關 `5×5` 60px → 第 4 關起 `6×6` 52px），全盤面格點與底部提示／重來快捷鍵（`52px` 高）皆超越 WCAG 2.2 AAA `44px` 觸控標準；桌機同步支援滑鼠點擊、方向鍵／`WASD`、`Space`/`Enter` 旋轉與 `H`/`R` 快捷操作。
  - 嚴守回合零壓力 Test 59 規範（切頁與失焦絕不彈暫停視窗），支援雙重視覺編碼（通電白色實心導流芯／未通電虛線暗槽、亮圓點／空心菱形終端節點）、`COMFORT_THEME` 低眩光護眼配色與 `>= 35ms` 節流五聲音階通電回饋。
- **快取與自動化驗證（`sw.js`、`scripts/verify-v242.mjs`、`scripts/verify-dream2.mjs`）**：`sw.js` 升版至 `dream-arcade-v2.42.0` 並補齊 `lumen-pipe` 雙向預快取清單，新增 `scripts/verify-v242.mjs` 完整驗證 50 種子確定性、生成樹可解性、漸進式盤面、WCAG AAA 安全區、Test 59、`DRM2-` 存檔往返與零年齡刻板印象掃描。
### v2.41.0
- **經典新卡帶上架（第 16 款里程碑）：《光稜打磚塊 / PRISM BREAKER》（`src/games/prism-breaker/engine.js`、`index.js`、`src/games/registry.js`）**：
  - 擴充大廳至 **16 款可玩卡帶**，補齊「即時水平控板反彈碎磚（Breakout）」經典街機象限；遵循奧卡姆剃刀砍除冗餘道具湯、文字關卡說明與稜鏡複雜規則，聚焦最純粹的控角反彈、雙層裝甲磚裂痕回饋與無盡關卡連擊爽感。
  - `PrismBreakerEngine` 採零 GC 預配置 TypedArray（`8×7` 磚牆矩陣與事件環）、`120Hz` 固定步長累加器＋每步雙子步（徹底杜絕高速穿透擋板或磚牆）、嚴格最小垂角守衛（`|vy| / speed >= 0.25` 杜絕水平無限死循環）、單子步單磚碰撞防重複計分與殘磚防拖沓尾盤微幅引導。
  - 行動端直屏 `360×640` 鎖定頂部安全區（`ARENA_TOP = 172 >= 166`），並於懸浮擋板（`PADDLE_Y = 532`）下方配置 **獨立 `62px` 高拇指滑軌（`y = 562..624`，符合 WCAG 2.2 AAA）**，滑動控板絕不遮擋落球與擊球點；桌機同步支援滑鼠水平跟隨、方向鍵／`A`/`D`、`Space`/`Enter` 發球與 `Esc`/`P` 暫停。
  - 嚴守即時制 Test 58 規範（`visibilitychange` ＋ `window.blur` 冪等自動暫停、`focus` 絕不自動恢復、`180ms` 復歸防誤觸），磚塊全採雙重視覺編碼（單擊橫條／雙擊裝甲菱釘／裂紋）搭配 `COMFORT_BRICKS` 護眼低眩光配色與 `>= 35ms` 節流五聲音階連擊音效。
- **快取與自動化驗證（`sw.js`、`scripts/verify-v241.mjs`、`scripts/verify-dream2.mjs`）**：`sw.js` 升版至 `dream-arcade-v2.41.0` 並補齊 `prism-breaker` 雙向預快取清單，新增 `scripts/verify-v241.mjs` 完整驗證 50 種子確定性、60/120Hz 等價、防水平卡死與防穿牆、Test 58、`DRM2-` 存檔往返與零年齡刻板印象掃描。

### v2.40.0
- **經典新卡帶上架（第 15 款里程碑）：《光域擴散 / CHROMA FLOOD》（`src/games/chroma-flood/engine.js`、`index.js`、`src/games/registry.js`）**：
  - 擴充大廳至 **15 款可玩卡帶**，補齊「零時間壓力拓樸領地染域擴張（Flood-It）」經典益智象限；遵循奧卡姆剃刀砍除倒數計時、炸彈／萬用彩虹色、鎖定格與冗長規則說明，鎖定最純粹的 `10×10` 盤面、5 色幾何雙編碼與連續清空連勝計分。
  - `ChromaFloodEngine` 採零 GC 預配置 TypedArray（`board`、`ownerMask`、`bfsQueue`、`visitStamp`、`ripplePrev`、`rippleTimer`）與迭代 BFS 領地擴張；每盤生成時皆以零 GC 貪婪求解器（`simBoard`/`simMask`）驗證可解性並動態設定公平步數預算（`maxMoves = parMoves + 2`），徹底杜絕 RNG 死局；點選當前同色不扣步，最後一步清空優先判定過關並自動續盤。
  - 行動端直屏 `360×640` 鎖定頂部安全區（`BOARD_Y = 178 >= 166`），盤面下方配置覆蓋率進度條與 **5 顆 `58×58px`（WCAG 2.2 AAA）幾何雙編碼色塊鈕**，同時支援直接點擊棋盤色塊即時染域；桌機同步支援數字鍵 `1–5`、`←`/`→`（`A`/`D`）＋`Enter`/`Space` 與 `R` 重開。
  - 嚴守零壓力回合制 Test 59 規範（切分頁與失焦絕不彈出暫停窗），所有方塊與色塊鈕全採高對比五色＋獨立幾何圖騰（圓環／實心方／三角／菱形／十字）與發光領地外框，並內建 `COMFORT_COLORS` 護眼低眩光配色與隨吞併格數爬升的五聲音階波紋琶音。
- **快取與自動化驗證（`sw.js`、`scripts/verify-v240.mjs`、`scripts/verify-dream2.mjs`）**：`sw.js` 升版至 `dream-arcade-v2.40.0` 並補齊 `chroma-flood` 雙向預快取清單，新增 `scripts/verify-v240.mjs` 完整驗證 50 種子確定性與貪婪可解性、BFS 單調擴張、末步過關優先、Test 59、`DRM2-` 存檔往返與零年齡刻板印象掃描。

### v2.39.0
- **經典新卡帶上架（第 14 款）：《霓虹落塊 / NEON TRIS》（`src/games/neon-tris/engine.js`、`index.js`、`src/games/registry.js`）**：
  - 擴充大廳至 **14 款可玩卡帶**，補齊「即時重力＋旋轉＋消行」經典俄羅斯方塊風格益智象限；嚴守奧卡姆剃刀砍除 Hold 暫存槽、多格 Next 預覽、複雜 T-Spin／全表 SRS 與易誤觸的純下滑硬降，僅保留最純粹的 7-Bag 公平發塊、基礎牆踢、常駐落點虛影與單一 NEXT 預覽。
  - `NeonTrisEngine` 採零 GC 預配置 `Uint8Array(200)` 盤面（10×18 可視井框＋2 隱藏生成列）、雙重 7-Bag 環狀緩衝、`Int8Array` 扁平形狀查表與 `120Hz` 固定步長累加器（確保 60/120Hz 幀率無關等價），支援 `500ms` 觸底鎖定延遲（上限 12 次位移重置）、單次鎖定防重複消行計分與連消倍率。
  - 行動端直屏 `360×640` 鎖定頂部安全區（`BOARD_Y = 174 >= 166`），並於棋盤下方配置**獨立底部觸控帶（`y = 546..624`）與專屬 `86×78px` 速降鍵**（WCAG 2.2 AAA），徹底消除拇指遮擋與斜滑誤觸硬降；桌機完整支援方向鍵／`WASD`（內建 `DAS 135ms / ARR 38ms`）、`Space` 速降、`Z`/`X` 雙向旋轉與 `Esc`/`P` 暫停。
  - 嚴守即時制 Test 58 規範（`visibilitychange` ＋ `window.blur` 冪等自動暫停、`focus` 絕不自動恢復、`180ms` 復歸防誤觸），7 種方塊全採雙重視覺編碼（幾何內徽＋色彩）並搭配 `COMFORT_PIECES` 護眼低眩光配色與五聲音階消行和弦。
- **快取與自動化驗證（`sw.js`、`scripts/verify-v239.mjs`、`scripts/verify-dream2.mjs`）**：`sw.js` 升版至 `dream-arcade-v2.39.0` 並補齊 `neon-tris` 雙向預快取清單，新增 `scripts/verify-v239.mjs` 完整驗證 100 袋 7-Bag 公平性、牆踢邊界、鎖定延遲、四行連消守恆、Test 58、`DRM2-` 存檔往返與零年齡刻板印象掃描。

### v2.38.0
- **經典新卡帶上架（第 13 款）：《光稜三消 / PRISM MATCH》（`src/games/prism-match/engine.js`、`index.js`、`src/games/registry.js`）**：
  - 擴充大廳至 **13 款可玩卡帶**，補齊「交換＋重力連鎖消除」經典益智象限；嚴守奧卡姆剃刀砍除炸彈／彩虹球／冰塊鎖頭／道具欄與冗長教學，僅保留純粹 3+ 連線、極速連鎖倍數與 30 步街機高分挑戰（4 連或 2 連消以上自動獎勵 `+1` 步，上限 30 步）。
  - `PrismMatchEngine` 採零 GC 預配置 `Uint8Array(49)` 盤面與 `Int8Array(49)` 落格追蹤，確定性 PRNG 建盤保證**初始零三連且必有合法步**，無效交換平滑回彈且不扣步，盤面穩定後若無合法步即自動原地重洗並保證有解；所有交換／消除／落格動畫均壓縮至 `≤ 135ms` 俐落手感。
  - 行動端直屏 `360×640` 鎖定 `7×7` 棋盤（`BOARD_Y = 196 >= 166` 安全區），單格達 `46×46px`（符合 WCAG 2.2 AAA `>= 44px` 觸控熱區），支援單指滑動交換與雙點交換，並於閒置時自動微光提示一組合法交換；桌機同步支援滑鼠拖曳／點擊與方向鍵／`WASD`＋`Space`/`Enter` 全鍵盤操作。
  - 嚴守零壓力回合制 Test 59 規範（切分頁與失焦絕不彈出暫停窗），5 種稜鏡全採雙重視覺編碼（圓環／菱形／三角／圓角方塊／四角星＋內嵌圖騰），搭配 `COMFORT_GEMS` 護眼配色與隨連鎖層數爬升的五聲音階和弦。
- **快取與自動化驗證（`sw.js`、`scripts/verify-v238.mjs`、`scripts/verify-dream2.mjs`）**：`sw.js` 升版至 `dream-arcade-v2.38.0` 並補齊 `prism-match` 雙向預快取清單，新增 `scripts/verify-v238.mjs` 完整驗證 50 種子確定性、無效交換回彈、死局自動重洗、Test 59、`DRM2-` 存檔往返與零年齡刻板印象掃描。

### v2.37.0
- **經典新卡帶上架（第 12 款）：《霓虹滑翔 / SKY GLIDE》（`src/games/sky-glide/engine.js`、`index.js`、`src/games/registry.js`）**：
  - 擴充大廳至 **12 款可玩卡帶**，補齊「2D 垂直重力脈衝穿越」經典街機象限；遵循奧卡姆剃刀砍除冗餘道具、關卡制、移動陷阱與像素硬判定，只保留純粹拋物線手感、清脆穿閘回饋與開局即飛的 3 秒無字上手體驗。
  - `SkyGlideEngine` 採零 GC 預配置 TypedArray SoA 光閘池與 `120Hz` 固定步長累加器（確保 60Hz/120Hz 幀率無關等價），內建**內縮容錯圓形判定箱**（`PLAYER_HIT_R = 10.5` vs 視覺半徑 `14`）、**數學可達性高度差護欄**（相鄰閘口中心差嚴格受限於 `114px`）、頂部柔緩衝不暴斃、單閘門防重複計分與中心 `±24px` 穿越 `PERFECT` `+2` 雙倍精準獎勵。
  - 行動端直屏 `360×640` 鎖定頂部安全區（`y >= 166`）與下方寬裕點擊區（`GROUND_Y = 556`），滑翔體置於左側（`PLAYER_X = 96`）防拇指遮擋視線；桌機完整支援滑鼠點擊與 `Space`／`↑`／`W` 起飛及 `Esc`／`P` 暫停。
  - 嚴守即時制 Test 58 規範（`visibilitychange` ＋ `window.blur` 冪等自動暫停、`focus` 絕不自動恢復、`180ms` 復歸防誤觸），搭配雙重視覺編碼（斜紋光柱＋端蓋＋安全缺口中心菱形標記）、`COMFORT_PALETTE` 護眼調色盤與五聲音階穿閘和弦。
- **快取與自動化驗證（`sw.js`、`scripts/verify-v237.mjs`、`scripts/verify-dream2.mjs`）**：`sw.js` 升版至 `dream-arcade-v2.37.0` 並補齊 `sky-glide` 雙向預快取清單，新增 `scripts/verify-v237.mjs` 完整驗證 50 種子確定性無頭壓測、60/120Hz 等價、Test 58、`DRM2-` 存檔往返與零年齡刻板印象掃描。

### v2.36.0
- **經典新卡帶上架（第 11 款）：《星雨接接樂 / PULSE CATCH》（`src/games/pulse-catch/engine.js`、`index.js`、`src/games/registry.js`）**：
  - 擴充大廳至 **11 款可玩卡帶**，補齊「連續 1D 水平滑動追蹤＋即時接取」經典街機象限，嚴守奧卡姆剃刀砍除冗餘縫合道具（無磁鐵／護盾／減速／全清雜訊），只保留最純粹的接星、閃刺與核心完美連擊循環。
  - `PulseCatchEngine` 採零 GC 預配置 TypedArray SoA 實體池與 `120Hz` 固定步長累加器（確保 60Hz/120Hz 幀率無關等價），內建**數學可達性公平生成守衛**（新星水平距離必在接盤最大可達範圍內，紅刺不壓星線）、單物件單次計分保護、核心區 `±15px` `PERFECT` `1.5×` 獎勵、漏接金星不扣命風險報酬設計與 `0.75s` 受傷寬限期。
  - 針對行動端直屏 `360×640` 鎖定頂部安全區（`y >= 166`）與**底部獨立拇指滑軌（`y = 566..618`）**，與上方懸浮接盤（`y = 526`）垂直解耦徹底根除手指遮擋；桌機同步支援滑鼠水平跟隨與 `←`/`→`、`A`/`D` 鍵盤控制及 `Esc`/`P` 暫停。
  - 嚴守即時制 Test 58 規範（`visibilitychange` ＋ `window.blur` 冪等自動暫停、`focus` 絕不自動恢復、`180ms` 復歸防誤觸），內建雙重視覺編碼（四芒星圓珠、金黃雙環星、尖刺紅三角＋高對比 `✕`）、`COMFORT_PALETTE` 護眼調色盤與 8/16 連擊動態鼓組／貝斯五聲律動。
- **快取與自動化驗證（`sw.js`、`scripts/verify-v236.mjs`、`scripts/verify-dream2.mjs`）**：`sw.js` 升版至 `dream-arcade-v2.36.0` 並補齊 `pulse-catch` 雙向預快取清單，新增 `scripts/verify-v236.mjs` 完整驗證 50 種子無頭不變量、60/120Hz 等價、Test 58、`DRM2-` 存檔往返與零年齡刻板印象掃描。

### v2.35.0
- **經典新卡帶上架（第 10 款里程碑）：《霓虹聚塊 / BLOCK FLUX》（`src/games/block-flux/engine.js`、`index.js`、`src/games/registry.js`）**：
  - 擴充大廳至 **10 款可玩卡帶**，補齊零時間壓力的空間幾何聚塊消行象限（純 1010! 橫列＋直行消除規則，砍除旋轉按鈕、倒數焦慮與 3×3 宮格雜訊）。
  - `BlockFluxEngine` 採零 GC 預配置 `Uint8Array(64)` 盤面與 16 種經典聚塊表，支援 **3 塊托盤防爛牌保護**（每盤最多 1 塊大型方塊且只要盤面可容納必保底 1 塊可放）、**橫直同步聯集位元遮罩消行**（交叉格絕不重複計分或漏消）、即時無副作用 `previewClear()` 發光預覽、連消倍率計分與 64 錨點窮舉死局偵測。
  - 針對行動端直屏 `360×640` 鎖定 `40×40px` 棋盤大格（頂緣 `y >= 166`）與底部三等分大托盤（每槽 `106×116px`），觸控拖曳自動向上抬升防拇指遮擋並於近頂邊動態夾限絕不穿模；桌機同步支援滑鼠零偏移拖放與全鍵盤流（`1/2/3` 選塊＋方向鍵／`WASD` 移動＋`Enter`/`Space` 放置）。
  - 嚴守回合制零壓力規範（不彈出擾人失焦暫停視窗，`pointercancel`/`lostpointercapture` 安全回彈托盤），內建雙重編碼方塊高光與不可放 `✕` 標記、護眼低閃爍調色盤（`comfortMode`）與五聲音階多行連鎖音效。
- **快取與自動化驗證（`sw.js`、`scripts/verify-v235.mjs`、`scripts/verify-dream2.mjs`）**：`sw.js` 升版至 `dream-arcade-v2.35.0` 並補齊 `block-flux` 雙向預快取清單，新增 `scripts/verify-v235.mjs` 驗證核心引擎、行動端佈局、Test 59、`DRM2-` 存檔往返與零年齡刻板印象掃描。

### v2.34.0
- **經典新卡帶上架：《光稜掃雷 / PRISM SWEEP》（`src/games/prism-sweep/engine.js`、`index.js`、`src/games/registry.js`）**：
  - 擴充大廳至 **9 款可玩卡帶**，補齊零時間壓力的純演繹邏輯推理象限。
  - `PrismSweepEngine` 採零 GC 預配置 `TypedArray`、**首擊必安全（保證 3×3 鄰域無雷觸發 0 區展開）**、非遞迴迭代 BFS 波紋洪水填充（絕不翻開已插旗格）、**單點數字和弦快開（Chord）**與不足旗數柔光提示、插旗防誤爆保護，以及無盡盤面清空連勝計分循環。
  - 針對行動端直屏 `360×640` 鎖定黃金 `7×9`（10 雷）盤面，每格實測達 `45×45px`（滿足 WCAG 2.2 AAA `>= 44px` 標準）且嚴格維持頂部安全區 `y >= 166`；底部配置 `48px` 高單手拇指 `[ ◈ 翻開 | ⚑ 插旗 ]` 膠囊切換鈕（切換時盤面外框色溫同步回饋），桌機同步支援右鍵直接插旗與方向鍵／`WASD`＋`Enter`/`F` 全鍵盤操作。
  - 嚴守回合制零壓力規範（不彈出擾人失焦暫停視窗），內建雙重視覺編碼（阿拉伯數字、旗幟圖示、8 角星芒地雷與誤插旗 `✕` 標記）、護眼低閃爍調色盤（`comfortMode`）與五聲音階連鎖展開音效。
- **快取與自動化驗證（`sw.js`、`scripts/verify-v234.mjs`、`scripts/verify-dream2.mjs`）**：`sw.js` 升版至 `dream-arcade-v2.34.0` 並補齊 `prism-sweep` 雙向預快取清單，新增 `scripts/verify-v234.mjs` 完整驗證引擎、行動端佈局、Test 59、`DRM2-` 存檔往返與零年齡刻板印象掃描。

### v2.33.0
- **經典新卡帶上架：《霓虹貪吃蛇 / NEON SNAKE》（`src/games/neon-snake/engine.js`、`index.js`、`src/games/registry.js`）**：
  - 擴充大廳至 **8 款可玩卡帶**，補齊即時制經典街機路徑閃避與成長象限。
  - `NeonSnakeEngine` 採零 GC 雙緩衝 `Uint8Array(256)` 蛇身座標，支援 60/120Hz 連續圓角折線平滑插值（成長尾節原地停一拍不瞬移）、**2 格方向輸入緩衝佇列**（防 180° 自撞並完整保留單 tick 極速 L 型折角）、**安全追尾判定**（未進食時踏入剛離去尾尖格不誤殺）、O(N) 單次掃描空位生成食物（滿盤自動觸發勝利結算）以及 S 型邏輯斯速度曲線（約 5.7 → 12.8 格/秒）。
  - 採「首輸入起跑」杜絕開局撞牆暴斃，行動端採全畫面連續單指 L 型滑動（`20px` 閾值＋`5px` 斜向死區＋每次轉向重設起點，`touch-action: none` 防誤捲動），桌機支援方向鍵／`WASD` 與 `Esc`/`P` 暫停；嚴守即時制 `visibilitychange` + `window blur` 冪等自動暫停（切回 `focus` 不自動恢復）。
  - 雙重視覺編碼（蛇頭方向眼部＋獨立菱形能量果實）搭配護眼低閃爍色盤（`comfortMode`）、吞食蛇身能量波與五聲音階合成回饋。
- **快取與自動化驗證（`sw.js`、`scripts/verify-v233.mjs`、`scripts/verify-dream2.mjs`）**：`sw.js` 升版至 `dream-arcade-v2.33.0` 並補齊 `neon-snake` 預快取清單，新增 `scripts/verify-v233.mjs` 驗證所有核心規則與無障礙邊界。

### v2.32.0
- **經典新卡帶上架：《霓虹 2048 / GRID 2048》（`src/games/grid-2048/engine.js`、`index.js`、`src/games/registry.js`）**：
  - 擴充大廳至 **7 款可玩卡帶**，補齊無時間壓力、自控節奏的經典 4×4 數字合成益智象限。
  - `Grid2048Engine` 採零 GC 定長 `Uint8Array` 盤面與 16 槽位滑動補間緩衝池，嚴守單次滑動單次合併規則（`[2,2,4,0] → [4,4,0,0]`）、無效方向不生新方塊、滿盤相鄰同值防誤判，以及達成 2048 後自由選擇「無盡續玩」或「立即結算」。
  - Canvas 2D 渲染搭載 110ms 三次緩出滑動補間、合併彈性縮放與高對比雙重編碼（數字＋階梯角點），並支援護眼模式（`comfortMode`）柔和低飽和色盤與減震回饋。
  - 結合共用 `AudioEngine` 呈現隨合併數值爬升的五聲音階連段與高階里程碑和弦；行動端以 `24px` 滑動閾值、`6px` 斜向防誤觸死區與 `touch-action: none` 阻斷下拉重整／側滑返回，桌機支援方向鍵與 `WASD`。
- **快取與自動化驗證（`sw.js`、`scripts/verify-v232.mjs`、`scripts/verify-dream2.mjs`）**：`sw.js` 升版至 `dream-arcade-v2.32.0` 並補齊 `grid-2048` 預快取清單，新增 `scripts/verify-v232.mjs` 驗證核心規則、`DRM2-` 存檔回環、直屏安全區與零年齡刻板印象文案。

### v2.31.0
- **《節拍重擊 / BEAT DROP》1 軌／3 軌／5 軌多軌道升級（`src/games/beat-drop/tracks.js`、`engine.js`、`index.js`）**：
  - 選歌面板新增極簡三段膠囊切換器 `[ 1 軌 | 3 軌 | 5 軌 ]`，保留 1 軌單指輕鬆入門，補齊 3 軌（3K）與 5 軌（5K）進階多軌挑戰。
  - `buildTrackChart(track, laneCount)` 針對 3K／5K 確定性生成階梯樂句與小節強拍對稱雙押，並以每軌獨立結束時間守門杜絕同軌音符重疊；1K 譜面維持 100% 向後相容。
  - `BeatDropEngine` 升級分軌 `activeHolds` 陣列，支援雙指同時長按與獨立釋放，`setPaused(true)` 自動清場所有分軌長條並保留 `activeHold` 向後相容存取器。
  - 行動端直屏（`360×640`）5 軌每軌寬度達 `68.8px`（`≥ 60px`），以獨立 `pointerId -> lane` 與 `key -> lane` 計數器徹底隔離多指觸控與 `pointercancel`/`blur` 恢復；桌機對應 `D / Space / K`（3K）與 `D / F / Space / J / K`（5K）。
  - 成績紀錄以 `${trackId}-3k`／`${trackId}-5k` 獨立儲存，1K 沿用原 `trackId`，100% 相容 `DRM2-` 跨裝置存檔碼。
- **去刻板印象文案整理（`README.md`、`src/games/registry.js`、`tracks.js`）**：全面採用客觀玩法節奏、軌道數與操作風格描述，移除歷史文案中的年齡層標籤。
- **全套自動化驗證（`scripts/verify-dream2.mjs`）**：擴充至 147 項測試套件，涵蓋 1K/3K/5K 獨立判定與雙押／雙指長條、`360×640` 5 軌寬度、獨立 `pointerId` 釋放、`DRM2-` 多軌存檔回環與零年齡標籤文案掃描。

### v2.30.0
- **《星塔疊韻》窄螢幕安全區避讓、HUD 零冗餘髒檢查與失焦自動暫停（`src/games/sky-stack/index.js`）**：
  - **窄螢幕動態 `topPad` 安全區避讓**：在窄直屏（`viewW < 500`）將頂部留白調整為 `Math.max(88, Math.min(116, Math.round(viewH * 0.19)))`（標準手機 `360×640` 為 `116px`，短螢幕自動依高度比例收斂、寬螢幕維持 `76px`），完整閃開右上角 `#stageQuickControls` 同時確保方塊與樓層數字易讀。
  - **HUD 零 GC 髒檢查快取（`syncHud(force)`）**：以純量快取分數、樓層、連擊與 `.on` 狀態，60–120Hz 連續未變幀達 0 次 DOM 寫入與 0 次字串配置；`restartGame()` 與初始化強制刷新確保歸零不殘留。
  - **`window blur` 冪等自動暫停與資源釋放**：補齊 5/5 即時卡帶一致的失焦暫停保護（僅於遊玩中觸發、切回 `focus` 絕不自動恢復），於 `destroy()` 成對卸載監聽並清空 `bgGrad` 漸層參考。
- **自動化驗證升級至 145 套（`scripts/verify-dream2.mjs`）**：新增 Tests 144–145 無頭實機掛載行為測試（實測 `sky-stack` `360×640` / `360×520` / `800×600` 頂部安全區、未變幀 0 次 HUD DOM 寫入與重開歸零、`window blur` 冪等暫停、`focus` 不自動恢復、`destroy()` 清理與 v2.30.0 版本同步）。
- **離線快取更新**：`package.json` 升級至 `2.30.0`，`sw.js` 快取命名空間更新為 `dream-arcade-v2.30.0`。

### v2.29.0
- **《節拍重擊》選曲和弦試聽、小節首拍線層級、失焦暫停與零 GC 渲染打磨（`src/games/beat-drop/index.js`）**：
  - **選曲卡片和弦試聽**：點選任一曲目卡片即以該曲代表和弦（`track.chords[0]`）播放 0.28s 柔和預覽音色，搭配 `140ms` 防連點節流與 `comfortMode` 音量縮放（0.11 vs 0.16），零新按鈕、3 秒聽出每首歌的節奏氛圍。
  - **小節首拍強拍線視覺層級**：將跑道節拍線區分為弱拍細線（`lineWidth = 1`）與小節第 1 拍強拍線（`b % 4 === 0`、`lineWidth = 2`、低不透明度護眼主題色），兼具色覺友善線寬差異且絕不搶音符焦點。
  - **`window blur` 冪等自動暫停與恢復時鐘校準**：遊玩中切換視窗或拉下通知列立即觸發與 `visibilitychange` 相同的冪等暫停（切回不自動開打，守住 `resumeGuardUntilMs` 防誤觸），並修正 `setPaused(false)` 先 `audio.unlock()` 再讀取 `audio.currentTime` 的時鐘順序，於 `destroy()` 成對卸載監聽器。
  - **零 GC 座標與色碼快取**：以預配置 `hitPt` 與 `HEX_RGB_CACHE` 消除每幀物件與正規表達式配置。
- **自動化驗證升級至 143 套（`scripts/verify-dream2.mjs`）**：新增 Tests 142–143 無頭實機掛載行為測試（實測 `beat-drop` 選曲和弦試聽與 140ms 防連點節流、`comfortMode` 音量縮放、`window blur` 冪等暫停與 `resumeGuardUntilMs` 防誤觸、強拍線雙線寬繪製、`destroy()` 清理與 v2.29.0 版本同步）。
- **離線快取更新**：`package.json` 升級至 `2.29.0`，`sw.js` 快取命名空間更新為 `dream-arcade-v2.29.0`。

### v2.28.0
- **《星軌彈射》單手瞄準防多指搶奪、失焦靜默歸位與零 GC 座標防護（`src/games/star-ricochet/index.js`）**：
  - 補齊多指 `pointerdown` 防搶奪守衛（`if (... || isDragging) return`）與 `canvas.setPointerCapture`，杜絕單手握持時掌緣或第二指覆蓋 `activePointerId` 導致瞄準瞬移或提前誤射。
  - 補掛 `canvas` `lostpointercapture` 與 `window blur` 靜默拖曳歸位（null-safe `onPointerCancel`），並於 `destroy()` 成對卸載且釋放漸層快取，嚴守零壓力卡帶契約（不彈強制暫停視窗）。
  - 將 `clientToWorld` 改為零 GC `updatePointerWorld` 並補上 `canvasRect.width > 0` 與 `scale > 0` 防呆；窄屏（`< 500px`）`topPad` 微調至 `138px`（`360×640` 磚塊頂緣 `166.5px > 162px` 安全閃開右上角快捷鍵）；下拉進入取消區新增單次微震回饋（`feel.vibrate(6, comfort)`）。
- **自動化驗證升級至 141 套（`scripts/verify-dream2.mjs`）**：新增 Tests 140–141 無頭實機掛載行為測試（驗證 `star-ricochet` 右鍵拒收、多指防搶奪、`lostpointercapture`／`window blur` 靜默歸位、零寬高 `rect` 防呆、`Test 59` 零壓力不綁 `visibilitychange`、`destroy()` 清理與 v2.28.0 版本同步）。
- **離線快取更新**：`package.json` 升級至 `2.28.0`，`sw.js` 快取命名空間更新為 `dream-arcade-v2.28.0`。

### v2.27.0
- **《極速霓虹衝刺》單手觸控防誤切、多指防搶奪與失焦歸位（`src/games/neon-drift/index.js`）**：
  - 修正垂直滑動誤觸換道（`onPointerUp`）：手指垂直滑動達 `SWIPE_THRESHOLD` 但未觸發水平換道時，不再被誤判為左右點按而把飛船硬切撞牆；同步加入零寬度 `canvasRect` 防呆。
  - 補齊多指 `pointerdown` 防搶奪守衛（`if (... || pointerDown) return`），防止單手握持時掌緣或第二指覆蓋 `activePointerId` 與滑動起點。
  - 補掛 `canvas` `lostpointercapture` 與 `window blur` 拖曳歸位（null-safe `onPointerCancel`），並於 `destroy()` 成對卸載，徹底消除系統手勢或彈窗中斷後的觸控狀態殘留。
- **自動化驗證升級至 139 套（`scripts/verify-dream2.mjs`）**：新增 Tests 138–139 無頭實機掛載行為測試（驗證 `neon-drift` 垂直滑動不誤切車道、右鍵忽略、多指防搶奪、`lostpointercapture`／`window blur` 復原、`destroy()` 清理與 v2.27.0 版本同步）。
- **離線快取更新**：`package.json` 升級至 `2.27.0`，`sw.js` 快取命名空間更新為 `dream-arcade-v2.27.0`。

### v2.26.0
- **《星際合成彈珠》窄螢幕安全區對齊與單手多指防護（`src/games/orbit-merge/index.js`）**：
  - 將 `viewW < 500` 直屏 `topPad` 由固定 `78px` 升級為 `116px`，使 `360×640` 螢幕上落球線（`DROP_Y`）完整落在右側 `#stageQuickControls` 靜音／護眼膠囊（`y ≤ 162px`）下方，徹底消除貼右牆拖曳落球時的誤觸重疊。
  - 補齊多指 `pointerdown` 防搶奪守衛（`if (engine.gameOver || isDragging) return`），避免握持手機時掌緣或第二指誤觸覆蓋 `activePointerId` 導致落點瞬移或提前放球；同步加入 `window blur` 失焦拖曳釋放（並於 `destroy()` 清理）與零寬高 `canvasRect` / `scale` 防護。
- **自動化驗證升級至 137 套（`scripts/verify-dream2.mjs`）**：新增 Tests 136–137 行為級無頭事件派發測試（實測 `orbit-merge` 多指防搶奪、`lostpointercapture`、`window blur`、右鍵忽略、`destroy()` 清理與 `360×640` `DROP_Y > 162px` 零重疊幾何證明），並同步升級 Service Worker 快取至 `dream-arcade-v2.26.0`。

### v2.25.0
- **音訊關鍵聲部優先搶佔與和弦防洩漏（`src/core/audio-engine.js`）**：於 `_acquireVoice(now, endTime, critical)` 加入零 GC 關鍵音效優先權，當 28 聲部滿載時 `playNewBestFanfare()` 與 `playUiClick()` 會自動搶佔最早結束的時槽而不被靜默吃音；`playChord()` 改為先驗證合法 MIDI 音高再申請聲部，杜絕無效參數佔用時槽（全館 6/6 卡帶零改動同步受惠）。
- **跨裝置 `DRM2-` 存檔碼防毀損歸零保護（`src/core/storage.js`）**：`importSaveCode()` 新增 `records` 與 `settings` 純物件結構檢核（拒絕缺失、`null`、字串或陣列），徹底阻斷殘缺 `DRM2-` 載荷在覆蓋匯入時靜默清空本機最高紀錄或於合併模式誤報成功，同時 100% 向下相容既有合法存檔碼。
- **維護與自動化驗證同步**：`package.json` 升版至 `2.25.0`、`sw.js` 快取升至 `dream-arcade-v2.25.0`，`scripts/verify-dream2.mjs` 擴充至 **135/135** 測試套件（含 28 聲部滿載搶佔行為驗證與殘缺 `DRM2-` 抗歸零驗證）。

### v2.24.0
- **PWA 版本一致性升級（Network-First 防混版）**：將 `sw.js` 對同源 HTML 導覽與 `.js`／`.css` 模組的快取策略升級為 Network-First（離線或網路失敗時才自動退回本機快取），靜態圖示與清單維持 Stale-While-Revalidate，根除發版後首次開啟殘留舊版或動態 `import()` 新舊混版白屏風險（全館 6 款卡帶與大廳同步受惠，零卡帶改動）。
- **大廳啟動競態修復與經典封存館無障礙移焦**：`src/hub/app.js` 的 `launchGame()` 統一在入口遞增 `launchSeq`，防止非同步載入卡帶時切換經典封存館遭到後到回呼覆蓋；開啟經典封存館後自動將鍵盤焦點移入 `#legacyBackBtn`。
- **維護與自動化驗證同步**：`package.json` 升版至 `2.24.0`、`sw.js` 快取升至 `dream-arcade-v2.24.0`，`scripts/verify-dream2.mjs` 擴充至 **133/133** 測試套件全數通過。

### v2.23.0 (Auto-Edge Comfort Damping, Legacy-Stage Isolation Hygiene & Orbit-Merge Capture/Rect Guard)
- **全館 6/6 卡帶中途切換護眼即時平滑衰減（`src/core/feel-kit.js`）**：於 `FeelKit.step(dt, comfortMode)` 內建 `_prevComfort` 邊緣偵測，當玩家在遊玩中途點擊護眼按鈕（`false -> true`）時自動觸發 `dampenForComfort()`，立即將進行中的 `bassPump`、`ringVel`、`shakeTrauma` 與 `hitStopSec` 平滑收斂，無需在各卡帶重複樣板碼即全館生效。
- **修正經典封存館返回大廳 `legacy-stage` 樣式殘留（`src/hub/app.js`）**：`returnToHub()` 與 `launchGame()` 改為明確重置 `stageView.className`（`"stage-view hidden"` / `"stage-view"`），杜絕瀏覽完封存館後 `legacy-stage` class 永久殘留至後續卡帶舞台，嚴守卡帶進出無痕隔離。
- **補齊《星際合成彈珠》指標捕獲中斷防呆與即時座標刷新（`src/games/orbit-merge/index.js`）**：補掛與卸載 `lostpointercapture`（導向 `onPointerCancel`），避免手機系統手勢或通知抽屜搶走指標捕捉導致拖曳卡死；並於 `onPointerDown` 同步刷新 `canvasRect`，消除行動端網址列伸縮後的落球橫向偏移。
- **自動化驗證擴充（128 → 131 項）**：新增 Tests 129–131 驗證 `FeelKit.step()` 護眼切換邊緣自動衰減、`stageView` `legacy-stage` 重置、`orbit-merge` `lostpointercapture` 與 `canvasRect` 刷新，以及 `v2.23.0` 版本同步。

### v2.22.0 (Core Mobile Viewport `100dvh`, Hub Focus-Return, Pointer-Capture Guard & Strict `DRM2-` Validation)
- **行動端動態視窗高度與安全區完整防裁切（`styles/hub.css`）**：為 `.hub-view` 與 `.stage-view, .game-stage` 補上漸進式 `100dvh` 覆寫與 `overscroll-behavior: none`，徹底消除手機瀏覽器網址列伸縮裁切與遊玩誤觸下拉重整；`.modal-card` 的 `max-height` 同步扣除 `var(--safe-top)` 與 `var(--safe-bottom)`，防止瀏海／橫屏小視窗裁切存檔視窗。
- **修正退出遊戲回大廳鍵盤焦點抓錯按鈕（`src/hub/app.js`）**：`returnToHub()` 改為優先鎖定 `#featuredGrid [data-launch=...]`（或 `#legacyGrid`）並以 `{ preventScroll: true }` 還原焦點，避免 DOM 順序靠前的 `#quickResumeBtn` 永遠搶走焦點，讓鍵盤與無障礙使用者精準回到剛遊玩的卡帶卡片。
- **統一輸入路由補齊 `lostpointercapture` 防卡鍵保護（`src/core/input-router.js`）**：`attach()` 與 `destroy()` 補上 `lostpointercapture` 監聽與卸載，確保行動端系統手勢或通知抽屜搶走指標捕捉時立即釋放 `_activePointers`，不殘留卡死狀態。
- **跨裝置存檔碼嚴格 Base64URL 驗證對齊（`src/core/storage.js`）**：於 `fromBase64Url()` 加入嚴格 Base64URL 字元集（`/^[A-Za-z0-9\-_]+$/`）與合法長度（`len % 4 !== 1`）檢核，消弭 Node `Buffer` 與瀏覽器 `atob()` 對非法符號、空白與 `=` padding 的行為落差，同時 100% 向下相容既有合法 `DRM2-` 存檔碼。
- **自動化驗證擴充（124 → 128 項）**：新增 Tests 125–128 驗證 `100dvh`／安全區樣式、`returnToHub()` 焦點回傳、`InputRouter` `lostpointercapture` 釋放與 `DRM2-` 嚴格 Base64URL 邊界防禦，以及 `v2.22.0` 版本同步。

### v2.21.0 (Core AudioEngine All-Ages Polish: Ear-Care Low-Pass, iOS Interrupted Recovery, Zero-Click Ramps & Polyphony Guard)
- **iOS Safari / WKWebView `interrupted` 音訊死鎖修復（`src/core/audio-engine.js`）**：`unlock()` 與 `resume()` 同步識別 `"suspended"` 與 `"interrupted"` 狀態並在靜音下先執行零爆音硬歸零，徹底解決行動端來電、藍牙耳機切換或切回前景後靜音卡死與《節拍重擊》時鐘停擺問題。
- **護眼同步升級為「護眼＋護耳」溫暖低通濾波（`src/core/audio-engine.js` / `src/hub/app.js`）**：於壓縮器與主增益之間串入常駐低通濾波器（一般模式 `20000 Hz`、護眼模式平滑收斂至 `4200 Hz`），一併柔化全館 6 款卡帶的軍鼓與鈸高頻毛邊；並修正 `toggleComfort()` 呼叫順序，開啟護眼當下的點擊回饋音即刻套用柔和音色。
- **零起音爆音（DC Click）消除與高音區 FM 刺耳抑振（`src/core/audio-engine.js`）**：為 `playHitFeedback("MISS")` 與 `playUiClick()` 補上 `4ms` 起音斜坡消除耳機切換喀哒聲；`playLead()` 對 `> 900 Hz` 高頻（如《星軌彈射》／《星際合成彈珠》連擊高音）自動衰減 FM 調變深度，消除 4–6 kHz 刺耳金屬聽感且零額外 DSP 節點。
- **零 GC 28 聲部併發上限與節點自動斷線回收（`src/core/audio-engine.js`）**：預配置 `Float64Array(28)` 追蹤活躍發聲時槽並於 `onended` 自動 `disconnect()` 臨時節點，防止密集 16 分音符與多球連鎖在低階行動裝置破音或殘留音訊節點。
- **自動化驗證擴充（120 → 124 項）**：新增 Tests 121–124 驗證 `interrupted` 喚醒、護耳低通濾波與 `toggleComfort()` 順序、零爆音 4ms 斜坡與高音區 FM 衰減、28 聲部上限回收與 `onended` 斷線清理，以及 `v2.21.0` 版本同步。

### v2.20.0 (6/6 Cartridge Comfort Ring, Dialog A11y & Metadata Parity Closeout)
- **全館 6/6 卡帶護眼震波環全面對齊（`beat-drop` / `echo-pulse` / `neon-drift`）**：補齊剩餘三款卡帶共 7 處 `feel.spawnRing(..., comfort)` 護眼傳參（`beat-drop` 3 處、`echo-pulse` 2 處、`neon-drift` 2 處），開啟 `comfortMode` 時全館所有擴散光環皆自動柔化線寬。
- **全館 6/6 卡帶對話框無障礙與鍵盤焦點封口（`beat-drop` / `echo-pulse` / `neon-drift`）**：為剩餘三款卡帶遮罩補齊 `role="dialog"` 與 `aria-modal="true"`；補上 `neon-drift` 暫停（`#ndResumeBtn`）與三款卡帶結算按鈕（`#bdPlayAgain`、`#epPlayAgain`、`#ndPlayAgain`）自動聚焦（`{ preventScroll: true }`），並修復 `beat-drop` 鍵盤切換曲目重繪後焦點掉回 `body` 的斷裂問題。
- **統一結算 `onScoreSaved(saved)` 契約（6/6 一致）**：三款卡帶結算同步回傳 `saved` metadata 至大廳 `onScoreSaved(saved)`，與 `orbit-merge`、`sky-stack`、`star-ricochet` 及 `src/hub/app.js` 完全對齊。
- **自動化驗證擴充（116 → 120 項）**：新增 Tests 117–120 進行全館 6/6 卡帶 `spawnRing(..., comfort)`、對話框無障礙／鍵盤焦點、`onScoreSaved` 元資料契約與 `v2.20.0` 版本同步稽核。

### v2.19.0 (Sky-Stack & Star-Ricochet New-Best Audio Clash Fix, Comfort Rings & Dialog A11y)
- **修復破紀錄結算大小調音效撞車（`sky-stack` / `star-ricochet`）**：先前兩款卡帶在 `EVT_GAME_OVER` 無條件播放 C 小調 `CHORD_GAME_OVER = [48, 51, 55]`，下一毫秒又於破紀錄時疊加大廳 Cmaj9 慶祝號角；現將 `CHORD_GAME_OVER` 移入 `showGameOverOverlay()` 並以 `if (!isNewBest)` 保護，同時統一傳遞 `onScoreSaved(result)` metadata，讓破紀錄只播放純淨明亮的勝利號角。
- **護眼擴散光環與零 GC 繪製對齊（`sky-stack` / `star-ricochet`）**：補齊兩款卡帶共 5 處 `feel.spawnRing(..., comfort)` 護眼參數，讓 `comfortMode` 自動柔化光環線寬；將 `sky-stack` 每幀配置的 `setLineDash([4, 6])` 提升為模組級 `DASH_GUIDE = Object.freeze([4, 6])`，並凍結 `star-ricochet` 的 `DASH_DANGER`／`DASH_AIM`。
- **對話框無障礙與焦點體驗（`sky-stack` / `star-ricochet`）**：為兩款卡帶結算與暫停遮罩補齊 `role="dialog"`、`aria-modal="true"`，並於開啟時自動將焦點移至主要按鈕（`#ssResumeBtn`、`#ssPlayAgainBtn`、`#srPlayAgainBtn`）。
- **自動化驗證擴充（112 → 116 項）**：新增 Tests 113–116 驗證破紀錄音效互斥與 `onScoreSaved(result)` 傳遞、`spawnRing` 護眼參數與凍結虛線常數、`role="dialog"`／焦點管理，以及 `v2.19.0` 版本同步。

### v2.18.0 (120Hz Orbit-Merge Physics, Comfort Ring/Burst Unification & InputRouter Visibility Guard)
- **《星際合成彈珠》120Hz/144Hz/240Hz 幀率無關物理修正 (`src/games/orbit-merge/engine.js`)**：將空氣阻尼（`AIR_DAMP`）與地板靜止阻尼由固定每 substep 連乘改為以 60Hz（360 substeps/s）為基準的時間指數衰減（`Math.pow(..., subDt * 360)`），徹底消除高刷螢幕變慢的「水下糖漿」手感差異。
- **《星際合成彈珠》護眼、零 GC 與對話框無障礙升級 (`src/games/orbit-merge/index.js`)**：合成與超新星粒子（36→18）／光環全面接入 `comfort` 降噪；將每幀 `setLineDash` 陣列抽為凍結常數（`DASH_DANGER` / `DASH_AIM`）；結算覆蓋層補齊 `role="dialog" aria-modal="true"` 並自動聚焦 `#omPlayAgain`。
- **共用核心底座硬化 (`src/core/feel-kit.js`, `src/core/input-router.js`, `src/hub/app.js`)**：
  - `FeelKit.spawnRing()` 補齊向後相容 `comfortMode` 線寬柔化與無效 `maxLife` 防呆。
  - `InputRouter` 補齊 `document.visibilitychange` 隱藏分頁自動釋放按鍵／觸控守衛，防止行動端切 App 殘留按壓。
  - `app.js` `onScoreSaved(meta)` 同步支援 `isNewBest` / `isTrackBest` 元資料並維持無參數向後相容。
- **自動化驗證擴充 (`scripts/verify-dream2.mjs`)**：新增 Tests 108–112，共 **112/112** 測試全數通過；同步更新 `sw.js` 快取至 `dream-arcade-v2.18.0`。

### v2.17.0 — 旗艦手感與全齡無障礙底座精煉：120Hz 幀率無關震波、零 GC 光暈、單曲破紀錄慶祝音與彈窗無障礙封口
- **共用打擊底座 `FeelKit` 跨刷新率一致化與零 GC 渲染（`src/core/feel-kit.js`）**：修正 `spawnRing()`／`step()` 衝擊波半徑公式（改為純時間歸一化緩出 `startR + (maxR - startR) * eased`），根治 120Hz 手機與高刷螢幕震波擴張過快 2 倍的體感差異；`step()` 與 `spawnBurst()` 補齊 `NaN`／`Infinity`／非正數防呆；`render()` 粒子層改為惰性 `save()/restore()`（空池零狀態切換）；`spawnBurst()` 新增向下相容護眼參數（`comfortMode` 下粒子自動減半）。
- **共用音訊引擎護眼柔化與邊界防護（`src/core/audio-engine.js`）**：`playHitFeedback("MISS")`（`0.16 → 0.10`）與 `playUiClick()`（`0.12 → 0.08`）同步納入 `comfortMode` 柔化，並於 `playUiClick()` 加入非有限／非正頻率早退防呆。
- **旗艦《節拍重擊 / BEAT DROP》單曲破紀錄慶祝音、零 GC 渲染與 A11y 加固（`src/games/beat-drop/index.js`）**：修正玩家刷新單曲紀錄（`isTrackBest`）卻未超越全卡帶最高分時靜音無慶祝音的漏接缺陷（搭配 v2.16.0 600ms 去重不重疊）；以快取 `auraGrad`＋雙層長條音符全面消除 `drawScene()` 每幀 `createRadialGradient`／`createLinearGradient` 配置；移除未接線的死碼 `triggerHitStop` 並傳入 `comfort` 縮放爆發粒子；補齊曲目按鈕 `type="button"`、`aria-pressed`、`44px` 觸控高度與暫停自動聚焦 `#bdResumeBtn`。
- **大廳玩家視角徽章與全齡無障礙封口（`src/games/registry.js`、`styles/hub.css`、`src/hub/app.js`）**：將內部開發術語徽章改為直覺 4 字玩法亮點（《節拍重擊》`單鍵節奏`、《星軌彈射》`折射連彈`、《星塔疊韻》`一鍵疊塔`）；`.modal-card` 補上 `max-height: calc(100dvh - 32px)` 與 `overflow-y: auto` 防止 360×640 或鍵盤彈起時裁切按鈕；開啟存檔彈窗時對背景 `#hubView` 設定 `aria-hidden`＋`inert` 並在關閉時還原；`body.comfort` 手動切換同步停用卡片／按鈕過渡動畫。
- **無頭自動化驗證擴充至 107/107 套件（`scripts/verify-dream2.mjs`）**：新增 Tests 101–107（120Hz vs 60Hz 震波一致與極端 `dt`/空池驗證、`FeelKit.vibrate()` 護眼阻斷與容錯、`AudioEngine` 護眼柔化與頻率防呆、`beat-drop` 單曲破紀錄慶祝音／零 GC 渲染／A11y 稽核、大廳徽章／彈窗 `inert` 與捲動／手動護眼動畫稽核、以及 `sw.js PRECACHE_ASSETS` 雙向零遺漏檢查），並同步 `sw.js` 快取至 `dream-arcade-v2.17.0`。

### v2.16.0 — 共用底座無損升級：跨裝置 `DRM2-` 智慧合併、破紀錄慶祝音去重、護眼 FM 柔化與桌機修飾鍵防護
- **跨裝置 `DRM2-` 無損「智慧合併」（`src/core/storage.js`、`index.html`、`src/hub/app.js`、`styles/hub.css`）**：新增純函式 `mergeStates(localState, incomingState)` 與 `importSaveCode(code, { merge: true })`／`mergeSaveCode(code)`，雙向聯集 6 款卡帶與各曲目最高分、最高連擊、最高準度與最高評級，場次採 `Math.max` 確保冪等不虛增，同時保留本機護眼／靜音／音訊偏移設定並過濾 `__proto__` 等惡意鍵名；預設 `importSaveCode(code)` 維持既有覆蓋語意不破壞向下相容。大廳存檔彈窗極簡提供「智慧合併（推薦）」與「完全覆蓋」雙鈕（44px 觸控熱區，同步封閉 `MODAL_FOCUS_ORDER` 鍵盤焦點循環）。
- **根治雙重破紀錄慶祝音重疊與護眼 FM 音訊柔化（`src/core/audio-engine.js`）**：於 `AudioEngine.playNewBestFanfare()` 加入零 GC `600ms`（AudioContext 時間軸）去重保護，徹底消除大廳 `onScoreSaved` 與卡帶端雙重觸發 Cmaj9 慶祝音導致的重疊爆音，6 款卡帶零改動同步受益；護眼模式（`comfortMode`）下同步柔化 FM 主旋律調變深度（`0.45 → 0.22`）與慶祝音增益（琶音 `0.16 → 0.11`、和弦 `0.14 → 0.095`），維持主增益 `0.66` 柔順不刺耳。
- **桌機系統快捷鍵修飾鍵防護（`src/core/input-router.js`）**：於 `_handleKeyDown` 入口過濾 `Cmd / Ctrl / Alt` 修飾鍵組合，防止桌機操作 `Cmd+Enter`、`Ctrl+D` 或 `Alt` 快捷鍵時被遊戲攔截或誤擊拍點，同時守住 6 款卡帶對稱大廳、頂部 4 鈕精簡與 `#stageQuickControls` 2 鈕上限。
- **無頭自動化驗證達成 100/100 里程碑（`scripts/verify-dream2.mjs`）**：新增 Tests 96–100（慶祝音 600ms 去重與護眼 FM／增益柔化、雙向無損智慧合併與冪等性、惡意鍵名與舊版缺欄位邊界消毒、`InputRouter` 修飾鍵隔離、大廳彈窗焦點陷阱與按鈕上限稽核），並同步 `sw.js` 快取至 `dream-arcade-v2.16.0`。

### v2.15.0 — 《光音記憶陣》連續緩動發光、無字狀態外框、Level 3 音訊疊軌與 6 卡帶全面旗艦收官
- **《光音記憶陣 / ECHO PULSE》無字狀態外框與連續柔光（`src/games/echo-pulse/index.js`）**：以 2×2 棋盤外框狀態光環 1 秒區隔「觀看示範（低調灰框＋暗化待機邊）」與「輪到點擊（高對比青藍框）」；全面移除 `glow > 0.14` 二元硬閃，改用三次緩動曲線連續疊光（`comfortMode` 峰值封頂 `0.72`），讓護眼模式真正零頻閃；修正示範間隔期（`demoPhase === 1`）進度點熄滅缺陷並為超過 16 拍的高輪數加入 16 點滑動視窗。
- **補齊 Level 3 滿階律動、破紀錄慶祝音與護眼音訊柔化**：正式接通第 9 輪起（`getGrooveLevel() === 3`）的柔和軍鼓＋`Cmaj / Am` 鋪底和弦疊軌，讓高輪數從記憶測驗昇華為即時合奏；結算破紀錄接通 `audio.playNewBestFanfare()`（未破紀錄則播溫和收尾和弦）；`comfortMode` 同步柔化音訊增益（`0.76×`）與粒子數（減半）。
- **零 GC 渲染、360×568 安全區與輸入加固**：以純數值 `bgGradH`/`bgGradComfort` 快取取代每幀模板字串、實作 `updateHud()` 髒檢查＋凍結 `LIVES_TEXT` 查表並跳過純節拍事件 DOM 寫入、複用 `_padPt` 消除每事件座標物件配置；`onPointerDown` 即時刷新 `canvasRect`，2×2 棋盤上緣鎖定 `≥ 166px` 確保 `360×640` 與 `360×568` 皆 100% 避開右上角 `#stageQuickControls`，嚴守零壓力卡帶不強制暫停原則。
- **無頭驗證擴充至 95/95 套件**：新增連續發光／無字狀態外框／進度點滑動視窗稽核、Level 3 音訊／破紀錄慶祝音／護眼柔化檢核、WCAG AA/AAA 全色票對比與 `360×640`/`360×568` 幾何避障證明、零 GC 與 `canvasRect` 刷新稽核，以及 `v2.14.0 → v2.15.0` `DRM2-` 存檔碼向下相容驗證，並同步 `sw.js` 快取至 `dream-arcade-v2.15.0`。

### v2.14.0 — 《極速霓虹衝刺》即時擦彈衰減弧、零卡頓電弧回饋、WCAG AA 雙 X 長條辨識與零 GC 渲染升級
- **《極速霓虹衝刺 / NEON DRIFT》即時倍率衰減弧與順暢擦彈（`src/games/neon-drift/engine.js`、`index.js`）**：匯出 `GRAZE_DECAY_SEC`（`2.8s`）並將船身外環升級為即時順時針倒數弧（倍率 ≥ `×2` 顯示剩餘續命時間，最後 `0.8s` 變色預警且護眼零頻閃），拔除擦彈瞬間造成微卡頓的 `hitStop`（僅保留於真正撞擊），並新增零 GC 擦彈電弧連線與 3 秒無字左右方向箭頭（`◀` / `▶`）。
- **WCAG AA 雙 X 長條辨識與護眼／音訊打磨**：將障礙物非色彩警示符號改為高對比深色 `#0b0f19`（Vivid `6.82:1`／Comfort `4.81:1`，全數達 WCAG AA）並為 `KIND_LONG` 加上垂直雙 X 剪影與短磚一秒區隔；撞擊音改為獨立失誤提示＋低頻衝擊（不再與背景 4/4 大鼓互撞），切線改用短促音階滑音，破紀錄結算正式接通 `audio.playNewBestFanfare()`；護眼模式同步柔化三段電音增益與擦彈／撞擊粒子量。
- **零 GC 渲染管線與輸入加固**：以預計算 12 段 `Float32Array` 弧線取代每幀 `setLineDash()` 陣列配置、以 17 階凍結 `RAIL_STROKE_LUT` 與純數值 `bgGrad` 鍵值消除每幀字串配置、將 22 次車道分隔線合併為單次批次繪製，並實作 `syncHud()` 髒檢查消除 60Hz 無條件 DOM 寫入；`onPointerDown` 即時刷新 `canvasRect`、`startNewRun()` 同步清理殘留指標狀態。
- **無頭驗證擴充至 90/90 套件**：新增 `GRAZE_DECAY_SEC` 衰減弧與無卡頓擦彈稽核、障礙物雙 X 與 WCAG AA 對比數學證明、零 GC 渲染／HUD 髒檢查檢核、護眼／破紀錄音效與 360×640 跑道零重疊驗證，以及 `v2.13.0 → v2.14.0` `DRM2-` 向下相容測試，並同步 `sw.js` 快取至 `dream-arcade-v2.14.0`。

### v2.13.0 — 《星軌彈射》真實磚塊反彈雷射、護眼彈性受擊、WCAG AA 零 GC 升級與 360×640 安全區避讓
- **《星軌彈射 / STAR RICOCHET》真實磚塊雷射與鎖定反彈預覽（`src/games/star-ricochet/engine.js`、`index.js`）**：將 `getAimPreview()` 升級為零 GC 的球體擴張 AABB 射線檢測（同時判定左右牆、天花板與現役磚塊），雷射線精準止於第一個實際命中目標並繪出真實法線反彈方向，同步高亮鎖定目標磚外框與落點準星，3 秒建立 100% 吻合真實物理的無字空間直覺。
- **全齡護眼彈性受擊與 360×640 窄屏零遮擋**：以彈性縮放回彈（Pop-Scale）搭配柔和內框光替代護眼模式下的受擊歸零缺陷，零白閃仍保有紮實打擊感；`comfortMode` 下同步停用 `+1` 星核呼吸脈衝並柔和化零 GC 球體尾跡；窄屏（`< 500px`）動態拉開頂部安全距（`topPad = 134`），確保 `360×640` 手機第 0 列最右欄磚塊 100% 避開右上角 `#stageQuickControls` 靜音／護眼膠囊，收球鈕改用 `--safe-bottom` 變數。
- **WCAG AA 色票、零 GC 快取與雙通道音訊節流**：將磚塊調色盤改為凍結常數查表（消除每幀最多 48 次物件配置）並升級 Vivid 色票全數 ≥ `5.77:1`（全 10 組 Vivid + Comfort 皆 ≥ WCAG AA `4.5:1`）；快取 `canvasRect`（消除拖曳 reflow）與 `syncHud()` 髒檢查；拆分 `EVT_BRICK_HIT` 與 `EVT_BRICK_BREAK` 雙通道節流並對同幀連碎微幅錯開 `18ms` 防止吞音與爆音；補齊 `onKeyDown` 動作鍵 `e.repeat` 防連發與 `KeyR` 重開快捷鍵（嚴守零壓力卡帶不強制暫停原則）。
- **無頭驗證擴充至 85/85 套件**：新增真實磚塊射線反彈驗證、全 10 組磚塊色票 WCAG AA 對比與零 GC 查表稽核、360×640 `#stageQuickControls` 零重疊幾何證明、護眼彈性回彈／雙通道音訊／鍵盤防連發稽核、`storage.js` `audioOffsetMs` 邊界消毒與 6 卡帶 `DRM2-` 往返驗證，並同步 `sw.js` 快取至 `dream-arcade-v2.13.0`。

### v2.12.0 — 《星塔疊韻》±9px Snap-Zone 磁吸微光與海拔升空漸層 + 全 6 卡帶輸入防誤觸／零 GC 與大廳焦點封口
- **《星塔疊韻 / SKY STACK》3 秒無字全感官升級**：新增 `±9px`（`PERFECT_EPS`）Snap-Zone 磁吸微光提示（方塊進入完美對齊窗時雙導軌與上緣柔光亮起，護眼模式自動降透明柔化）、零 GC 四段式海拔天空漸層（0–9 層地平線 → 10–19 層暮光 → 20–29 層平流層 → 30+ 層星際微星）、每 10 層無字五聲和弦里程碑慶祝律動（`★ 10 層！`），並將 `SLAB_PALETTE_VIVID` 全面升級至 WCAG AA 對比度（全色票 ≥ `5.77:1`，護眼色票全數 ≥ `4.52:1`）。
- **全 6 卡帶 `pointercancel` 防誤觸、結算按鈕 `blur()` 與零 GC 漸層收斂**：為 `neon-drift` 與 `star-ricochet` 獨立拆出 `onPointerCancel`（來電／掌壓／系統手勢中斷絕不誤切線或誤射球），補齊 `star-ricochet` 結算卡片 `data-ui-control="1"`、`star-ricochet` 與 `echo-pulse` `onKeyDown` 的 `Cmd/Ctrl+R` 修飾鍵防護、4 款卡帶結算按鈕指標點擊 `blur()`，並全面快取背景漸層 `bgGrad` 消除每幀物件配置。
- **大廳鍵盤焦點無障礙封口（`src/hub/app.js`）**：跨裝置存檔碼彈窗開啟時自動聚焦並實作 `Tab`／`Shift+Tab` 焦點循環鎖定（Focus Trap），從任一卡帶返回大廳（`returnToHub()`）時自動還原鍵盤焦點至原啟動遊戲卡片。
- **無頭驗證擴充至 79/79 套件**：新增 `sky-stack` Vivid/Comfort 全色票 WCAG AA 對比度數學稽核、Snap-Zone 與海拔漸層快取檢核、全 6 卡帶 `pointercancel` 隔離與結算 UI／快捷鍵統一合約稽核、大廳 Modal Focus Trap 與 `returnToHub()` 焦點還原檢查，以及 `v2.11.0 → v2.12.0` 存檔碼向下相容與 `sw.js` `dream-arcade-v2.12.0` 同步驗證。

### v2.11.0 — 《星際合成彈珠》3 秒無字落點預覽與窄屏避障 + 全站護眼音量統一與無障礙加固
- **《星際合成彈珠》3 秒零字體感與窄屏救贖**：新增零 GC 物理落點預覽陰影圓（瞄準虛線精準止於預估落點）、底部無字 `1→10` 星球進化燈條與首兩球閃爍方向箭頭（取代長段中文教學）、分階五聲音階落球音效與快取背景漸層／字型表；並將 `NEXT` 預覽框移至舞台左上角，徹底解決 `360×640` 窄屏手機被右側 `#stageQuickControls` 靜音／護眼膠囊遮擋的 P0 重疊缺陷。
- **《星際合成彈珠》防誤觸與鍵盤焦點加固**：獨立拆出 `onPointerCancel` 清理邏輯（來電、系統手勢或掌壓取消時絕不誤放球），`onKeyDown` 補齊 `Cmd/Ctrl+R` 修飾鍵防護避免劫持瀏覽器重整，結算按鈕補上指標點擊 `blur()`。
- **全館護眼音量統一與核心無障礙升級**：於 `AudioEngine` 內建 `setComfortMode(enabled)` 主增益柔化（`0.66 / 0.85 ≈ 0.78×`）並由大廳 `syncSettingsUI()` 即時連動，讓全部 6 款卡帶在護眼模式下皆享柔和音量且即時生效；同步移除 `index.html` 封鎖雙指縮放的 `user-scalable=no`（符合 WCAG 1.4.4）、調亮經典封存館按鈕對比度至 `> 7.5:1`，並修復 `storage.js` `recordGameResult()` 回傳物件的 `NaN`/超界 `accuracy` 邊界消毒。
- **無頭驗證擴充至 73/73 套件**：新增 `orbit-merge` 360×640 窄屏座標零交集、落點預覽／進化條與 `pointercancel` 零誤觸契約、`AudioEngine.setComfortMode()` 執行期行為驗證、WCAG 1.4.4 viewport 與封存館按鈕對比度數學檢核，以及 `recordGameResult()` 邊界值消毒測試，並同步 `sw.js` 快取至 `dream-arcade-v2.11.0`。

### v2.10.0 — 《節拍重擊》全齡慢速療癒新曲《SUNDAY BREEZE》與選曲／長條無障礙加固
- **新增 92 BPM 大調舒緩入門曲《SUNDAY BREEZE》**：打破既有 3 首皆為 ≥ 116 BPM 小調舞曲的門檻，以溫暖 C 大調（`C → Am → F → G`）與舒展四分音符＋長條拍點（最小拍距 `652ms`、零密集八分音符、單局約 `44.3` 秒）作為預設首曲，讓初次接觸節奏遊戲的玩家 3 秒無壓力入戲。
- **專屬溫和混音與護眼柔化**：`beat-drop` 新增可選曲目 `mix` 混音係數（`SUNDAY BREEZE` 自動調降鼓組與高頻增益，既有 3 首維持原味不變），並補齊 `comfortMode` 音量柔化（`0.8×`）與擊中閃光衰減，同時快取背景漸層消除每幀物件配置。
- **消除長條卡鍵與多指誤斷**：修復 `BeatDropEngine` 連續命中長條音符時舊 `activeHold.holding` 未清除的狀態殘留；`handleRelease()` 補上 `ev.activeCount > 0` 防護，手機單手遊玩時掌根誤觸抬起不再誤斷長條音符。
- **窄屏防裁切與 WCAG AA 對比提升**：`.bd-card` 補上 `max-height` 與 `overflow-y: auto` 確保 4 首曲目在 `360×640` 矮屏手機絕不裁切「開始打拍子」按鈕，`.bd-stems span` 提升字級至 `11px` 與非啟動對比度至 `rgba(255,255,255,0.62)`，選曲／結算按鈕統一補上指標點擊 `blur()` 與星數安全鉗制。
- **無頭驗證擴充至 66/66 套件**：新增全齡慢曲節奏地板與全曲目長條零重疊驗證、連續長條安全切換、選曲頁防溢出與高對比靜態稽核及 `v2.9.0 → v2.10.0` 存檔碼向下相容驗證，並同步 `sw.js` 快取至 `dream-arcade-v2.10.0`。

### v2.9.0 — 即時類三卡帶「零新增全域按鈕」防打斷安全暫停與切頁自動凍結
- **只凍結真正有時序壓力的三款即時卡帶**：為 **《節拍重擊 / BEAT DROP》**、**《極速霓虹衝刺 / NEON DRIFT》** 與 **《星塔疊韻 / SKY STACK》** 實作 `visibilitychange` 切頁／來電自動暫停與桌機 `Esc`/`P` 一鍵暫停復歸；零時間壓力的《星際合成彈珠》、《光音記憶陣》、《星軌彈射》嚴格維持切回即玩、零彈窗打擾。
- **守住 360px 窄屏純淨操作區**：不往右上角 `#stageQuickControls` 塞第三顆按鈕（維持靜音＋護眼雙鍵上限），暫停遮罩僅在進行中局出現，採 `[data-ui-control="1"]` 防穿透、指標點擊 `blur()` 防空白鍵誤觸與 `180ms` 復歸防連點保護。
- **《節拍重擊》音訊時鐘零漂移補償與長條安全釋放**：`BeatDropEngine` 新增冪等 `setPaused()` 與非有限時間防護，切頁暫停時安全釋放按住中的長條音符避免幽靈卡鍵，點擊繼續時自動以 `audioStartTime += pauseDelta` 精準補償音訊時鐘、不漏拍不重疊。
- **無頭驗證擴充至 61/61 套件**：新增 `BeatDropEngine` 暫停凍結與 15.5 秒切頁補償驗證、三款即時卡帶生命週期與復歸防誤觸靜態稽核、三款零壓力卡帶無打擾保證與雙鍵上限檢核，並同步 `sw.js` 預快取至 `dream-arcade-v2.9.0`。

### v2.8.0 — 上架第六象限全齡卡帶《星塔疊韻 / SKY STACK》（6 卡對稱大廳集結）
- 推出第六款獨立正交卡帶 **《星塔疊韻 / SKY STACK》**（`src/games/sky-stack/engine.js`、`index.js`），補齊「空間收斂・精準疊塔」象限，讓大廳在手機直屏（2×3）與桌面端（3×2）皆呈現完整對稱陳列。
- 採「純 2D 正視高對比」設計（拒絕 2.5D 等角深度錯覺），附頂層邊緣垂直虛線對齊導軌與樓層數字雙重編碼；全畫面 `pointerdown` 零延遲一鍵落塊（手機零拇指遮擋、桌機支援 `Space`/`Enter` 防長按連發），3 秒無字上手。
- 實作零 GC 固定容量環形緩衝（32 層可見塔體＋16 槽拋物線切塊碎片池），內建寬容完美吸附（`±9px`）、**連續 3 次以上完美自動回復寬度（`+12px`、上限初始寬度）** 與 `70ms` 防連點雙落保護。
- 採用「有界單八度五聲音階循環＋三連／擴寬和弦疊加」音訊設計（徹底避免高層音階飆高刺耳），護眼模式自動柔化高對比色彩、關閉 Hitstop 並衰減震動與音量。
- 擴充 `scripts/verify-dream2.mjs` 至 56 項自動化驗證套件（納入全館 6 卡帶音訊／護眼／按鈕 `blur()` 靜態稽核、疊塔物理不變量與 6 卡帶 `DRM2-` 存檔往返），並更新 `sw.js` 預快取至 `dream-arcade-v2.8.0`。

### v2.7.0 — 搶修跨卡帶 P0 音訊排程、真・靜音切頁零爆音復歸與全館護眼焦點對齊
- **修復《星軌彈射 / STAR RICOCHET》P0 音訊參數錯位**：全面修正 `playLead`／`playBass`／`playChord`／`playHat`／`playKick` 誤將 MIDI 或陣列傳入 `time` 參數的實戰靜音缺陷，嚴格隔離節流計時（`performance.now()`）與 Web Audio 排程時鐘（`audio.currentTime`），並升級單調遞升五聲音階連彈、金磚雙閃泛音與 All-Clear 琶音和弦（護眼模式下自動柔化高頻音量）。
- **根治 `AudioEngine.resume()` 靜音切頁死鎖與切回殘音爆音**：移除 `AudioEngine.resume()` 對 `this.muted` 的阻擋，確保《節拍重擊 / BEAT DROP》靜音切分頁返回時 `AudioContext` 時鐘必定恢復；並在 `setMuted(true)` 與靜音 `resume()` 前以 `cancelScheduledValues`＋`setValueAtTime(0)` 硬歸零主音量，同時於 `playLead`/`playBass`/`playChord` 加入嚴格數值與 MIDI 合法範圍防護。
- **全館 5 款卡帶護眼止震與鍵盤焦點對齊**：補齊《節拍重擊》、《星際合成彈珠》、《極速霓虹衝刺》、《光音記憶陣》的 `feel.step(dt, comfort)` 與 `kickRingSpring(..., comfort)` 傳參，並統一 5 款卡帶 HUD 返回／重來按鈕的指標點擊 `blur()` 防空白鍵誤觸。
- **無頭驗證擴充至 49/49 套件**：新增執行期 `AudioEngine` 參數防呆、靜音切頁零爆音行為測試、全館 5 卡帶音訊簽名／護眼傳參／按鈕 `blur()` 靜態稽核與五卡帶 `DRM2-` 狀態往返驗證，並同步 `sw.js` 預快取至 `dream-arcade-v2.7.0`。

### v2.6.0 — 上架第五象限全齡卡帶《星軌彈射 / STAR RICOCHET》
- 推出第五款完全正交的獨立卡帶 **《星軌彈射 / STAR RICOCHET》**（`src/games/star-ricochet/engine.js`、`index.js`），補齊「瞄準彈射・清屏爆發」象限，零時間壓力且 3 秒無字上手。
- 採用手機單手最直覺的「正向指向瞄準＋1 段牆面折射虛線預覽」，拉回發射線下方自動取消防誤射；桌機完整支援鍵盤 `←`/`→` 調角、`Space`/`Enter` 發射與 `↓` 一鍵收球。
- 實作零 GC 固定容量 TypedArray SoA 物理引擎（`6×8` 磚格、`64` 球上限、`4` 子步防穿牆）、強制 `12°` 最小仰角與防平射卡死偏折、回合逾 `4.5s / 8.5s` 自動 `2× / 3×` 加速及一鍵「⚡ 收球」安全閥。
- 結合 `AudioEngine` 42ms 節流五聲音階連彈旋律與 All-Clear 清屏和弦、高對比雙重編碼稜鏡磚（大字血量＋色彩梯度＋金磚 `★×2`／星核 `+1` 符號），完整支援 `comfortMode` 低閃減震與 `DRM2-` 五卡帶跨裝置存檔。
- 擴充 `scripts/verify-dream2.mjs` 至 42 項自動化驗證套件並更新 `sw.js` 預快取至 `dream-arcade-v2.6.0`。

### v2.5.0 — 靜音切頁防死鎖、非同步防競態與全館護眼無障礙深度加固
- **修復《節拍重擊 / BEAT DROP》靜音切分頁永久凍結**：分頁切回前景時一律恢復 `AudioContext` 時鐘（靜音時維持 `masterGain = 0`），確保以 `audio.currentTime` 驅動的節奏卡帶絕不死鎖。
- **消除非同步啟動競態與鍵盤焦點劫持**：`launchGame()` 新增單調遞增 `launchSeq` 取消權杖防止快速連點或秒退造成雙重掛載洩漏；遊戲內靜音／護眼快控按鈕於指標點擊後自動 `blur()`，並將 `InputRouter` 鍵盤攔截延伸至 `[data-ui-control]`，杜絕空白鍵誤觸靜音。
- **全館真護眼模式與覆蓋層安全區**：`#stageQuickControls` 層級調整至 `z-index: 15`（不再壓住選歌與結算覆蓋層），護眼鈕改以 `🛡`／`👁` 明確區分開關並對 `body.comfort .game-canvas` 套用柔光降飽和；`FeelKit` 新增 `dampenForComfort()`、護眼步進即時止震與光環批次繪製；`.bd-overlay` 與 `.modal-backdrop` 全面補齊四邊 `safe-area` 留白。
- **`DRM2-` 存檔碼安全加固**：新增 64KB 匯入長度上限、`trackId` 鍵名白名單消毒（防 `__proto__` 污染）與 `bestRank` 合法等級白名單驗證。
- **無頭驗證擴充至 35/35 套件**：新增護眼即時止震、`InputRouter` UI 控制攔截、存檔碼安全邊界、生命週期防競態與 CSS 層級／安全區斷言。

### v2.4.0 — 全館共用底座、離線 PWA 修復與全齡無障礙大升級
- **修復 P0 離線快取 404 缺陷**：移除 `sw.js`、`manifest.webmanifest` 與 `index.html` 中指向不存在 PNG 圖示的殘留路徑，統一採用既有 `assets/icon.svg`，確保 `cache.addAll()` 離線安裝 100% 成功；並於自動化測試加入 `PRECACHE_ASSETS` 逐項檔案存在檢核。
- **全館便利性與零侵入遊戲中快捷控制**：大廳升級為「整張卡片皆可點擊開玩」並新增「▶ 繼續上次玩」一鍵續玩；舞台外掛不中斷遊戲的右上角迷你膠囊（即時切換靜音／護眼），搭配 `launchGame()` 網路失敗安全回退提示與 `Esc` 關閉存檔視窗。
- **音訊省電與破紀錄慶祝回饋**：`AudioEngine` 新增 `visibilitychange` 切分頁自動 `suspend()`/`resume()` 防背景耗電，以及零外部檔 `playNewBestFanfare()`（Cmaj9 破紀錄慶祝和弦）。
- **行動端與護眼無障礙達標**：補齊四向安全區（`safe-area-inset-left/right`）、`44–48px` 大觸控熱區與 `touch-action: manipulation` 防雙擊縮放，首次進入自動遵循系統 `prefers-reduced-motion` 開啟護眼模式（同時保留使用者手動覆寫權）。
- 擴充 `scripts/verify-dream2.mjs` 至 30 項自動化驗證套件並更新 `sw.js` 預快取至 `dream-arcade-v2.4.0`。

### v2.3.0 — 上架第四象限卡帶《光音記憶陣 / ECHO PULSE》（全齡四象限集結）
- 推出第四款獨立卡帶 **《光音記憶陣 / ECHO PULSE》**（`src/games/echo-pulse/engine.js`、`index.js`），補齊「腦力益智／零時間壓力」象限，兼顧專注訓練、記憶挑戰與音樂即興快感。
- 實作零 GC 固定容量 `Uint8Array(64)` 序列與事件位元遮罩、示範階段嚴格鎖定輸入防誤觸、3 心容錯溫和重播機制，以及高輪數節奏硬下限防護（`comfortMode` 下進一步放寬亮度衰減與間隔）。
- 採用高對比色＋幾何符號（○ / △ / ◇ / □）＋數字（1–4）＋五聲音階四重編碼，靜音或色盲環境皆可 100% 無障礙通關；並隨輪數自動疊加 TR-808 鼓組與合成貝斯鋪底。
- 擴充 `scripts/verify-dream2.mjs` 至 25 項自動化驗證套件並更新 `sw.js` 預快取至 `dream-arcade-v2.3.0`。

### v2.2.0 — 上架《極速霓虹衝刺 / NEON DRIFT》（首波三大招牌卡帶全員到齊）
- 推出第三款獨立卡帶 **《極速霓虹衝刺 / NEON DRIFT》**（`src/games/neon-drift/engine.js`、`index.js`），完整支援手機單指左右點擊／短滑切線（底部 30% 防拇指遮擋盲操區）與桌機鍵盤操控。
- 實作零 GC TypedArray SoA 固定障礙池（48 槽）＋事件環、3 寬車道臨界阻尼平滑切線、必留可解安全通道的波次生成器、偏袒玩家的雙層判定箱與單障礙防重複擦彈計次（最高 `×8` 倍率）。
- 採用全齡「30 秒必完賽」規則：撞擊僅重置倍率並給予短暫降速與 1.1 秒無敵緩衝，永不提前踢人出局；並內建 136 BPM 三段式動態合成律動與 `comfortMode` 無閃爍護眼保護。
- 擴充 `scripts/verify-dream2.mjs` 至 19 項自動化驗證套件並更新 `sw.js` 預快取至 `dream-arcade-v2.2.0`。

### v2.1.0 — 上架《星際合成彈珠 / ORBIT MERGE》
- 推出第二款獨立卡帶 **《星際合成彈珠 / ORBIT MERGE》**（`src/games/orbit-merge/planets.js`、`engine.js`、`index.js`），完整支援手機單指無遮擋拖曳落球與桌機鍵鼠操控。
- 實作零 GC TypedArray SoA 實體池（上限 128 顆）、6 子步固定物理與 Baumgarte 位置修正、同幀防重複合成鎖、2.5 秒危險線寬限倒數（排除剛落球誤判）、落球冷卻防連點與最高階恆星超新星湮滅機制。
- 採用尺寸＋高對比色＋幾何圖騰與數字三重編碼強化色覺友善與高對比辨識度，並加入五聲音階限流合成音效避免連爆破音。
- 擴充 `scripts/verify-dream2.mjs` 至 13 項自動化驗證套件並更新 `sw.js` 預快取至 `dream-arcade-v2.1.0`。

### v2.0.0 — Dream 2.0 Phase 1 重構啟航
- 切出 `archive/heresy-132-v1` 分支永久封存原版 v1.60.0。
- 全新響應式遊戲天堂大廳（`index.html`、`styles/hub.css`、`src/hub/app.js`），支援全域靜音、護眼低閃爍模式與跨裝置 `DRM2-` 存檔碼。
- 建立零依賴共用引擎底座（`src/core/audio-engine.js`、`feel-kit.js`、`input-router.js`、`storage.js`）。
- 推出首發主打新作 **《節拍重擊 / BEAT DROP》**（3 首完整電子曲目、4 階動態樂器疊軌、點按與長條判定）。
- 新增 `legacy/heresy-132/index.html` 經典封存館隔離入口並為 `src/main.js` 補上 iframe Service Worker 防護。
