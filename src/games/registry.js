/**
 * Dream 2.0 — Arcade Cartridge Registry
 * Every game lives in its own isolated module/folder and loads on demand.
 */

export const CATEGORY_QUADRANTS = Object.freeze([
  "節奏音樂",
  "街機反應",
  "邏輯益智",
  "物理彈射",
  "策略對弈",
]);

export const GAME_REGISTRY = [
  {
    id: "beat-drop",
    title: "節拍重擊",
    enTitle: "BEAT DROP",
    category: "節奏音樂",
    tagline: "1 軌輕鬆入門到 5 軌多指連擊，連擊越高樂器越豐富",
    accent: "#00f5d4",
    secondary: "#7b61ff",
    icon: "♪",
    status: "playable",
    badge: "1·3·5軌",
    load: async () => {
      const mod = await import("./beat-drop/index.js");
      return mod.mountBeatDrop;
    },
  },
  {
    id: "orbit-merge",
    title: "星際合成彈珠",
    enTitle: "ORBIT MERGE",
    category: "物理彈射",
    tagline: "拖曳放開落球合成星球，五聲音階連鎖解壓",
    accent: "#ffd166",
    secondary: "#ff8c42",
    icon: "◉",
    status: "playable",
    badge: "物理合成",
    load: async () => {
      const mod = await import("./orbit-merge/index.js");
      return mod.mountOrbitMerge;
    },
  },
  {
    id: "neon-drift",
    title: "極速霓虹衝刺",
    enTitle: "NEON DRIFT",
    category: "街機反應",
    tagline: "30 秒一局單指切線閃避，貼身擦彈倍率翻倍",
    accent: "#ff6b9d",
    secondary: "#5ce1e6",
    icon: "⚡",
    status: "playable",
    badge: "30秒爽衝",
    load: async () => {
      const mod = await import("./neon-drift/index.js");
      return mod.mountNeonDrift;
    },
  },
  {
    id: "echo-pulse",
    title: "光音記憶陣",
    enTitle: "ECHO PULSE",
    category: "邏輯益智",
    tagline: "零時間壓力光音記憶，四重編碼大按鍵與 3 心容錯",
    accent: "#38bdf8",
    secondary: "#e879f9",
    icon: "❖",
    status: "playable",
    badge: "記憶益智",
    load: async () => {
      const mod = await import("./echo-pulse/index.js");
      return mod.mountEchoPulse;
    },
  },
  {
    id: "star-ricochet",
    title: "星軌彈射",
    enTitle: "STAR RICOCHET",
    category: "物理彈射",
    tagline: "單指直覺瞄準多球連彈，五聲音階碎磚清屏超解壓",
    accent: "#38bdf8",
    secondary: "#f59e0b",
    icon: "✦",
    status: "playable",
    badge: "折射連彈",
    load: async () => {
      const mod = await import("./star-ricochet/index.js");
      return mod.mountStarRicochet;
    },
  },
  {
    id: "sky-stack",
    title: "星塔疊韻",
    enTitle: "SKY STACK",
    category: "街機反應",
    tagline: "純 2D 一鍵精準疊塔，3 連完美自動擴寬與五聲音階和弦",
    accent: "#a78bfa",
    secondary: "#38bdf8",
    icon: "▤",
    status: "playable",
    badge: "一鍵疊塔",
    load: async () => {
      const mod = await import("./sky-stack/index.js");
      return mod.mountSkyStack;
    },
  },
  {
    id: "grid-2048",
    title: "霓虹 2048",
    enTitle: "GRID 2048",
    category: "邏輯益智",
    tagline: "滑動合併相同數字，110ms 絲滑補間與五聲音階連鎖合成",
    accent: "#00f5d4",
    secondary: "#ffd166",
    icon: "⊞",
    status: "playable",
    badge: "經典2048",
    load: async () => {
      const mod = await import("./grid-2048/index.js");
      return mod.mountGrid2048;
    },
  },
  {
    id: "neon-snake",
    title: "霓虹貪吃蛇",
    enTitle: "NEON SNAKE",
    category: "街機反應",
    tagline: "60/120Hz 絲滑插值滑行、2 格折角緩衝與五聲音階能量波",
    accent: "#00e5c3",
    secondary: "#ffd166",
    icon: "〰",
    status: "playable",
    badge: "經典蛇蛇",
    load: async () => {
      const mod = await import("./neon-snake/index.js");
      return mod.mountNeonSnake;
    },
  },
  {
    id: "prism-sweep",
    title: "光稜掃雷",
    enTitle: "PRISM SWEEP",
    category: "邏輯益智",
    tagline: "零時間壓力 7×9 大格掃雷，首擊必安全與單點和弦連鎖展開",
    accent: "#38bdf8",
    secondary: "#fbbf24",
    icon: "⚑",
    status: "playable",
    badge: "經典掃雷",
    load: async () => {
      const mod = await import("./prism-sweep/index.js");
      return mod.mountPrismSweep;
    },
  },
  {
    id: "block-flux",
    title: "霓虹聚塊",
    enTitle: "BLOCK FLUX",
    category: "邏輯益智",
    tagline: "零時間壓力 8×8 拖放消行，橫直同步連鎖清屏超解壓",
    accent: "#a78bfa",
    secondary: "#00f5d4",
    icon: "▦",
    status: "playable",
    badge: "經典方塊",
    load: async () => {
      const mod = await import("./block-flux/index.js");
      return mod.mountBlockFlux;
    },
  },
  {
    id: "pulse-catch",
    title: "星雨接接樂",
    enTitle: "PULSE CATCH",
    category: "街機反應",
    tagline: "底部滑軌無遮擋單指接星，核心完美連擊疊加五聲律動",
    accent: "#38bdf8",
    secondary: "#fbbf24",
    icon: "★",
    status: "playable",
    badge: "星雨接接",
    load: async () => {
      const mod = await import("./pulse-catch/index.js");
      return mod.mountPulseCatch;
    },
  },
  {
    id: "sky-glide",
    title: "霓虹滑翔",
    enTitle: "SKY GLIDE",
    category: "街機反應",
    tagline: "一指脈衝穿越霓虹光閘，中心精準連貫疊加五聲律動",
    accent: "#38bdf8",
    secondary: "#f43f5e",
    icon: "➤",
    status: "playable",
    badge: "霓虹滑翔",
    load: async () => {
      const mod = await import("./sky-glide/index.js");
      return mod.mountSkyGlide;
    },
  },
  {
    id: "prism-match",
    title: "光稜三消",
    enTitle: "PRISM MATCH",
    category: "邏輯益智",
    tagline: "零時間壓力 7×7 稜鏡三消，極速連鎖下落與五聲音階爆發",
    accent: "#f472b6",
    secondary: "#fbbf24",
    icon: "◆",
    status: "playable",
    badge: "經典三消",
    load: async () => {
      const mod = await import("./prism-match/index.js");
      return mod.mountPrismMatch;
    },
  },
  {
    id: "neon-tris",
    title: "霓虹落塊",
    enTitle: "NEON TRIS",
    category: "邏輯益智",
    tagline: "直屏單手友善經典落塊，7-Bag 公平發塊、落點虛影與底部獨立觸控帶",
    accent: "#38bdf8",
    secondary: "#a78bfa",
    icon: "◫",
    status: "playable",
    badge: "經典落塊",
    load: async () => {
      const mod = await import("./neon-tris/index.js");
      return mod.mountNeonTris;
    },
  },
  {
    id: "chroma-flood",
    title: "光域擴散",
    enTitle: "CHROMA FLOOD",
    category: "邏輯益智",
    tagline: "零時間壓力 10×10 染域擴張，五色幾何雙編碼與波紋連吞五聲律動",
    accent: "#22d3ee",
    secondary: "#f472b6",
    icon: "◈",
    status: "playable",
    badge: "經典染域",
    load: async () => {
      const mod = await import("./chroma-flood/index.js");
      return mod.mountChromaFlood;
    },
  },
  {
    id: "prism-breaker",
    title: "光稜打磚塊",
    enTitle: "PRISM BREAKER",
    category: "物理彈射",
    tagline: "底部獨立滑軌無遮擋控板反彈，五聲音階連擊碎磚與無盡關卡",
    accent: "#38bdf8",
    secondary: "#f472b6",
    icon: "▬",
    status: "playable",
    badge: "經典打磚",
    load: async () => {
      const mod = await import("./prism-breaker/index.js");
      return mod.mountPrismBreaker;
    },
  },
  {
    id: "lumen-pipe",
    title: "光路旋轉",
    enTitle: "LUMEN PIPE",
    category: "邏輯益智",
    tagline: "零時間壓力單擊旋轉 90° 通電，生成樹保證必解、即時光流擴散與五聲律動",
    accent: "#22d3ee",
    secondary: "#34d399",
    icon: "╬",
    status: "playable",
    badge: "經典光路",
    load: async () => {
      const mod = await import("./lumen-pipe/index.js");
      return mod.mountLumenPipe;
    },
  },
  {
    id: "neon-hop",
    title: "霓虹躍遷",
    enTitle: "NEON HOP",
    category: "街機反應",
    tagline: "點按前跳、滑動切線穿越霓虹車陣，內縮容錯判定與推進光柵壓迫感",
    accent: "#22d3ee",
    secondary: "#f472b6",
    icon: "▲",
    status: "playable",
    badge: "經典過街",
    load: async () => {
      const mod = await import("./neon-hop/index.js");
      return mod.mountNeonHop;
    },
  },
  {
    id: "neon-swarm",
    title: "星群防衛",
    enTitle: "NEON SWARM",
    category: "街機反應",
    tagline: "底部滑軌無遮擋自動連射清場，連擊升級三向火力與波次核心首領",
    accent: "#38bdf8",
    secondary: "#f43f5e",
    icon: "❖",
    status: "playable",
    badge: "星群射擊",
    load: async () => {
      const mod = await import("./neon-swarm/index.js");
      return mod.mountNeonSwarm;
    },
  },
  {
    id: "neon-rally",
    title: "霓虹氣墊球",
    enTitle: "NEON RALLY",
    category: "街機反應",
    tagline: "半場 2D 自由拖曳氣墊球 1v1 對決，動量暴扣、五聲拉力與三段動態 AI",
    accent: "#22d3ee",
    secondary: "#fb7185",
    icon: "◎",
    status: "playable",
    badge: "1v1 氣墊球",
    load: async () => {
      const mod = await import("./neon-rally/index.js");
      return mod.mountNeonRally;
    },
  },
  {
    id: "neon-pinball",
    title: "霓虹彈珠台",
    enTitle: "NEON PINBALL",
    category: "物理彈射",
    tagline: "雙指左右半屏擊發膠囊擋板，240Hz 彈跳連擊、三標倍率清檯與三球對決",
    accent: "#a78bfa",
    secondary: "#fde047",
    icon: "◉",
    status: "playable",
    badge: "經典彈珠",
    load: async () => {
      const mod = await import("./neon-pinball/index.js");
      return mod.mountNeonPinball;
    },
  },
  {
    id: "prism-link",
    title: "霓虹連連看",
    enTitle: "PRISM LINK",
    category: "邏輯益智",
    tagline: "零時間壓力 6×6 兩折光束連連看，九種幾何雙編碼、外圍走道與自動防死局洗牌",
    accent: "#22d3ee",
    secondary: "#f472b6",
    icon: "☍",
    status: "playable",
    badge: "經典連連",
    load: async () => {
      const mod = await import("./prism-link/index.js");
      return mod.mountPrismLink;
    },
  },
  {
    id: "neon-dart",
    title: "光輪飛刃",
    enTitle: "NEON DART",
    category: "物理彈射",
    tagline: "單點直覺射出飛刃釘入旋轉光輪，避開已插飛刃、五聲音階連擊與碎輪破關",
    accent: "#22d3ee",
    secondary: "#fb923c",
    icon: "⌖",
    status: "playable",
    badge: "飛刃轉盤",
    load: async () => {
      const mod = await import("./neon-dart/index.js");
      return mod.mountNeonDart;
    },
  },
  {
    id: "prism-bubble",
    title: "光稜泡泡龍",
    enTitle: "PRISM BUBBLE",
    category: "物理彈射",
    tagline: "拖曳瞄準單折射牆壁反彈，同色三顆爆裂與懸空群組雪崩墜落超解壓",
    accent: "#22d3ee",
    secondary: "#f472b6",
    icon: "◌",
    status: "playable",
    badge: "經典泡泡",
    load: async () => {
      const mod = await import("./prism-bubble/index.js");
      return mod.mountPrismBubble;
    },
  },
  {
    id: "prism-putt",
    title: "光稜推桿",
    enTitle: "PRISM PUTT",
    category: "物理彈射",
    tagline: "單指任意處拉弓瞄準與牆面光學折射，輕鬆／標準／挑戰三段節奏一桿進洞",
    accent: "#34d399",
    secondary: "#38bdf8",
    icon: "⛳",
    status: "playable",
    badge: "迷你高爾夫",
    load: async () => {
      const mod = await import("./prism-putt/index.js");
      return mod.mountPrismPutt;
    },
  },
  {
    id: "neon-connect",
    title: "霓虹四子棋",
    enTitle: "NEON CONNECT",
    category: "策略對弈",
    tagline: "零時間壓力 7×6 重力落子四子連線，三段 AI 對決與雙編碼光碟對弈",
    accent: "#22d3ee",
    secondary: "#f472b6",
    icon: "●",
    status: "playable",
    badge: "經典四子棋",
    load: async () => {
      const mod = await import("./neon-connect/index.js");
      return mod.mountNeonConnect;
    },
  },
  {
    id: "prism-peaks",
    title: "光稜接龍",
    enTitle: "PRISM PEAKS",
    category: "邏輯益智",
    tagline: "零時間壓力雙峰 ±1 單指接龍，100% 逆向可解發牌、五聲音階連擊與三段難度",
    accent: "#38bdf8",
    secondary: "#fde047",
    icon: "♠",
    status: "playable",
    badge: "紙牌接龍",
    load: async () => {
      const mod = await import("./prism-peaks/index.js");
      return mod.mountPrismPeaks;
    },
  },
  {
    id: "neon-climb",
    title: "星梯躍升",
    enTitle: "NEON CLIMB",
    category: "街機反應",
    tagline: "120Hz 垂直穿牆無盡彈跳，單指零遮擋拖曳、三種雙編碼平台與五聲音階躍升",
    accent: "#22d3ee",
    secondary: "#34d399",
    icon: "⇪",
    status: "playable",
    badge: "無盡躍升",
    load: async () => {
      const mod = await import("./neon-climb/index.js");
      return mod.mountNeonClimb;
    },
  },
  {
    id: "neon-orbit",
    title: "星環躍遷",
    enTitle: "NEON ORBIT",
    category: "物理彈射",
    tagline: "120Hz 單鍵雙軌星環閃避，全螢幕零遮擋切換、尖刺障礙弧與節拍五聲連擊",
    accent: "#a78bfa",
    secondary: "#22d3ee",
    icon: "◎",
    status: "playable",
    badge: "星環閃避",
    load: async () => {
      const mod = await import("./neon-orbit/index.js");
      return mod.mountNeonOrbit;
    },
  },
  {
    id: "prism-slide",
    title: "光稜滑盤",
    enTitle: "PRISM SLIDE",
    category: "邏輯益智",
    tagline: "零時間壓力 3×3／4×4 數字滑塊，單點整排連推、90ms 絲滑補間與歸位五聲律動",
    accent: "#22d3ee",
    secondary: "#34d399",
    icon: "⊟",
    status: "playable",
    badge: "經典滑盤",
    load: async () => {
      const mod = await import("./prism-slide/index.js");
      return mod.mountPrismSlide;
    },
  },
  {
    id: "prism-flow",
    title: "星流連線",
    enTitle: "PRISM FLOW",
    category: "邏輯益智",
    tagline: "零時間壓力 5×5／6×6 同色圖案連線填滿全盤，滑順回退切線、色盲雙編碼幾何端點與五聲律動",
    accent: "#38bdf8",
    secondary: "#fb7185",
    icon: "∿",
    status: "playable",
    badge: "星流連線",
    load: async () => {
      const mod = await import("./prism-flow/index.js");
      return mod.mountPrismFlow;
    },
  },
  {
    id: "neon-volley",
    title: "星弧排球",
    enTitle: "NEON VOLLEY",
    category: "物理彈射",
    tagline: "120Hz 直屏側視 1v1 物理排球，底部零遮擋滑軌走位、輕點上滑跳躍扣殺與五聲來回律動",
    accent: "#22d3ee",
    secondary: "#fbbf24",
    icon: "◠",
    status: "playable",
    badge: "1v1 排球",
    load: async () => {
      const mod = await import("./neon-volley/index.js");
      return mod.mountNeonVolley;
    },
  },
  {
    id: "neon-slice",
    title: "星刃斬光",
    enTitle: "NEON SLICE",
    category: "街機反應",
    tagline: "120Hz 手勢劃切光球街機，零穿隧連續斬擊、一刀三斬頓幀連擊、紅刺地雷迴避與輕鬆／標準／挑戰三檔節奏",
    accent: "#38bdf8",
    secondary: "#e879f9",
    icon: "⚡",
    status: "playable",
    badge: "手勢斬擊",
    load: async () => {
      const mod = await import("./neon-slice/index.js");
      return mod.mountNeonSlice;
    },
  },
  {
    id: "prism-reversi",
    title: "星弈翻盤",
    enTitle: "PRISM REVERSI",
    category: "策略對弈",
    tagline: "零時間壓力 6×6 大格黑白棋對決，合法落點翻轉預覽、骨牌翻轉波浪、五聲律動與三檔 AI",
    accent: "#22d3ee",
    secondary: "#fb7185",
    icon: "◐",
    status: "playable",
    badge: "經典黑白棋",
    load: async () => {
      const mod = await import("./prism-reversi/index.js");
      return mod.mountPrismReversi;
    },
  },
  {
    id: "prism-lights",
    title: "霓虹關燈",
    enTitle: "PRISM LIGHTS",
    category: "邏輯益智",
    tagline: "零時間壓力 5×5 大格關燈謎題，十字預覽、GF(2) 精確最佳步數目標與五聲律動",
    accent: "#22d3ee",
    secondary: "#fbbf24",
    icon: "✦",
    status: "playable",
    badge: "經典關燈",
    load: async () => {
      const mod = await import("./prism-lights/index.js");
      return mod.mountPrismLights;
    },
  },
  {
    id: "neon-maze",
    title: "霓虹吃豆",
    enTitle: "NEON MAZE",
    category: "街機反應",
    tagline: "11×13 直屏單手連續滑動迷宮追逐，轉角預輸入、3 種幾何幽靈與能量光球反殺連吃",
    accent: "#00f5d4",
    secondary: "#fb7185",
    icon: "◐",
    status: "playable",
    badge: "經典迷宮",
    load: async () => {
      const mod = await import("./neon-maze/index.js");
      return mod.mountNeonMaze;
    },
  },
  {
    id: "neon-billiards",
    title: "霓虹一桿清台",
    enTitle: "NEON BILLIARDS",
    category: "物理彈射",
    tagline: "直屏單指拉弓瞄準與切球虛影預測，多球剛體碰撞連進清台，零規則門檻一桿帶走",
    accent: "#00f5d4",
    secondary: "#fbbf24",
    icon: "◎",
    status: "playable",
    badge: "物理清台",
    load: async () => {
      const mod = await import("./neon-billiards/index.js");
      return mod.mountNeonBilliards;
    },
  },
  {
    id: "neon-chop",
    title: "霓虹疾斬",
    enTitle: "NEON CHOP",
    category: "節奏音樂",
    tagline: "直屏左右半屏盲點疾斬樹幹，雙編碼危險樹枝閃避、連斬升調五聲音階與輕鬆／標準／挑戰三檔節奏",
    accent: "#00f5d4",
    secondary: "#fbbf24",
    icon: "⚡",
    status: "playable",
    badge: "左右疾斬",
    load: async () => {
      const mod = await import("./neon-chop/index.js");
      return mod.mountNeonChop;
    },
  },
  {
    id: "prism-sort",
    title: "光稜分流",
    enTitle: "PRISM SORT",
    category: "邏輯益智",
    tagline: "零時間壓力經典試管分球歸類，8 種幾何雙編碼光球、單點拋物線轉移、無限撤銷與輕鬆／標準／挑戰三檔",
    accent: "#00f5d4",
    secondary: "#a78bfa",
    icon: "⚗",
    status: "playable",
    badge: "試管分球",
    load: async () => {
      const mod = await import("./prism-sort/index.js");
      return mod.mountPrismSort;
    },
  },
  {
    id: "neon-bastion",
    title: "星盾攔截",
    enTitle: "NEON BASTION",
    category: "策略對弈",
    tagline: "單點引爆脈衝光環連鎖攔截飛彈，幾何雙編碼彈頭、五聲音階連爆與輕鬆／標準／挑戰三檔",
    accent: "#38bdf8",
    secondary: "#f59e0b",
    icon: "✦",
    status: "playable",
    badge: "連鎖防禦",
    load: async () => {
      const mod = await import("./neon-bastion/index.js");
      return mod.mountNeonBastion;
    },
  },
  {
    id: "prism-sudoku",
    title: "光稜數獨",
    enTitle: "PRISM SUDOKU",
    category: "邏輯益智",
    tagline: "零時間壓力 4×4／6×6 大格迷你數獨，100% 唯一解產生器、行列宮完成和弦與輕鬆／標準／挑戰三檔",
    accent: "#00f5d4",
    secondary: "#38bdf8",
    icon: "⊞",
    status: "playable",
    badge: "迷你數獨",
    load: async () => {
      const mod = await import("./prism-sudoku/index.js");
      return mod.mountPrismSudoku;
    },
  },
  {
    id: "neon-whack",
    title: "光陣打擊",
    enTitle: "NEON WHACK",
    category: "街機反應",
    tagline: "45 秒 3×3 超大光墊九宮格快打街機，圓核／金星／紅刺三態雙編碼、Fever ×2 連擊與輕鬆／標準／挑戰三檔",
    accent: "#00f5d4",
    secondary: "#fbbf24",
    icon: "❖",
    status: "playable",
    badge: "九宮格快打",
    load: async () => {
      const mod = await import("./neon-whack/index.js");
      return mod.mountNeonWhack;
    },
  },
  {
    id: "pulse-ring",
    title: "光環節拍",
    enTitle: "PULSE RING",
    category: "節奏音樂",
    tagline: "單指極座標圓環 BPM 節奏鎖定，輕鬆 96／標準 120／挑戰 144 BPM 三檔律動、圓環／菱形雙編碼與藍牙延遲補償",
    accent: "#22d3ee",
    secondary: "#fbbf24",
    icon: "◎",
    status: "playable",
    badge: "圓環節拍",
    load: async () => {
      const mod = await import("./pulse-ring/index.js");
      return mod.mountPulseRing;
    },
  },
  {
    id: "prism-boxes",
    title: "棱鏡點格",
    enTitle: "PRISM BOXES",
    category: "策略對弈",
    tagline: "4×4 空間點格奪陣與連下對弈，內建輕鬆／標準／挑戰三檔鏈長 AI 與同機雙人 2P、雙編碼領地與無障礙對話框",
    accent: "#22d3ee",
    secondary: "#fb7185",
    icon: "⊞",
    status: "playable",
    badge: "點格對弈",
    load: async () => {
      const mod = await import("./prism-boxes/index.js");
      return mod.mountPrismBoxes;
    },
  },
  {
    id: "heresy-132",
    title: "HERESY-132",
    enTitle: "LEGACY v1.60",
    category: "實驗舊作",
    tagline: "原版 132 BPM Kuramoto 物理節奏原型（完整封存版）",
    accent: "#cbd5e1",
    secondary: "#94a3b8",
    icon: "◈",
    status: "legacy",
    badge: "經典封存館",
    legacyUrl: "./legacy/heresy-132/index.html",
    load: null,
  },
];

export function getCartridgeById(id) {
  return GAME_REGISTRY.find((g) => g.id === id) || null;
}
