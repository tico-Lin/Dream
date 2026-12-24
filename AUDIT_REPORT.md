# Dream — 10-Agent Adversarial Audit & v2 Cross-Platform Roadmap

> **Methodology**: Occam's Razor (奧卡姆剃刀) · First Principles (第一性原理) · Critical Thinking (批判性思考)  
> **Target**: `tico-Lin/Dream` v1.0 (`HERESY-132: Deicide Beat`) → v2.0 Production Architecture

---

## Executive Summary

v1 proved the **emotional hook** (132 Kuramoto oscillators + 132 BPM pulse + Boss devouring your HUD into physics projectiles), but a cold-blooded 10-angle adversarial audit exposes **structural conflicts** that must be resolved before scaling to Web, Desktop, and Mobile.

**The Single Core Soul for `Dream`:**
> **A 3-Minute Zero-Grind Physics Rhythm Arcade** (3 分鐘無練物理節奏街機) — one unified tactile input, zero meta-grind barrier, pure skill expression, with outer rule modules expanding cleanly into Rhythm Master and Roguelite modes.

---

## 10-Dimension Adversarial Audit Matrix

| # | Dimension | Critical Flaw in v1 | Occam's Razor / First-Principles Fix (v2) |
| --- | --- | --- | --- |
| 1 | **Physics & Controls** | Cursor is both hitbox and gravity tether ("catch bullets with your face"); hand-speed temperature punishes dodging; right-click breaks trackpads & mobile. | **Unified Single Input (`PointerEvent`)**: Hold to tether & charge orbital inertia, release on-beat to fling tangentially + anti-beat pulse. Drop right-click and hand-speed heat penalty. |
| 2 | **Core Loop & Zero-Grind** | Act I "survive 45s" lets players spam-blast at low $R$ safely, making the $R$ risk-reward loop decorative. | **Kill Survival Timer → "$R$ as Ammo"**: Blast damage & multiplier strictly scale with $R$ at release (`R < 0.5` tickles; `0.75–0.92` crits). Relics reshape risk curves, never flat stat bloat. |
| 3 | **Naming & Copy** | Heavy chuunibyou terms (`弒神 / 聖骸 / 語義死刑`) become unreadable visual noise in fast combat. | **Strip Nouns, Keep Verbs (Minimal Bilingual)**: e.g., `FRACTURE \| 破`, `SILENCE BROKEN`, `ECHO ABSORBED`. Let visuals & motion carry the mythos. |
| 4 | **Villain AI & Difficulty** | Hidden 15s left/right ratio tracking feels like random red bullets and traps panicked novices in a death spiral. | **Explicit Dual Counter Gauge**: Visible boss pips fill per player action; full gauge telegraphs for exactly 1 beat (`0.45s`) and can be **parry-staggered** on-beat by skilled players. |
| 5 | **Rhythm & Audio Feedback** | Simple synth waves fatigue quickly; no A/V latency calibration breaks `±45ms` on Bluetooth; SFX buried without transient separation. | **Hybrid Audio Bus**: Decoded 132 BPM `AudioBuffer` soundtrack ducked `-6 dB` + dedicated WebAudio transient SFX locked to `AudioContext.currentTime` + A/V offset slider. |
| 6 | **Art & Visual Hierarchy** | 132 particles + 256 embers + rings + floating text blur on small mobile screens. | **Strict Shape Semantics & Value Budget**: Backdrop `<15%` opacity, no persistent trails. Solid Circle = Bullet, Sharp Diamond = Weakpoint, Hollow Ring = Beat. 1-frame white flash on hit; 35ms hitstop on major break only. |
| 7 | **Roguelite & Replayability** | "+35% damage / bigger radius" is fake roguelite stat inflation that gets stale within 10 runs. | **3 Zero-Grind Roguelite Rules**: (1) Rewrite physical/UI boundary conditions, (2) Equivalent drawback per relic, (3) Multiplicative synergies between relics. |
| 8 | **Boss & UI Devouring** | Real HUD vanishing instantly looks like a bug/crash; jumping from P1→P2→P3 mechanics is too steep. | **0.5s Wordless Telegraph**: 4 crimson tethers latch onto real HUD → frames crack leaving ghost outlines → dragged into arena as armor. Drop 1 weak shard in P2 to teach dragging before P3. |
| 9 | **Cross-Platform Engineering** | Mouse+keyboard only, hardcoded viewport/DPR clips notched phones, monolithic single file is hard to maintain/package. | **Pure ESM Core + Thin Platform Shells**: Decouple simulation/audio into pure ES modules; logical coordinate space + `safe-area-inset`; Web + manifest/SW → **PWA Mobile**; **Tauri** → lightweight native **Desktop**. |
| 10 | **Product & Genre Strategy** | Trying to be hardcore chart-rhythm + bullet-hell + deep math-roguelite simultaneously causes cognitive overload and stat inflation kills rhythm feel. | **Immutable Core + Pluggable Rule Packs**: Default = **3-Min Zero-Grind Arcade**; Module A = **Rhythm Master** (strict windows + calibration); Module B = **Endless Roguelite** (synergy relics + 132-bit daily seed). |

---

## Multi-Platform & Multi-Genre Expansion Blueprint

```
                  ┌──────────────────────────────────────┐
                  │   @dream/core (Pure Zero-Dep ESM)    │
                  │  Kuramoto 132 · Fixed 60Hz · Audio   │
                  └──────────────────┬───────────────────┘
                                     │
         ┌───────────────────────────┼───────────────────────────┐
         ▼                           ▼                           ▼
   [Rule Modules]             [Platform Shells]           [Audio & Art]
 • Zero-Grind Arcade          • Web (GitHub Pages)        • 132 BPM Hybrid OST
 • Rhythm Master (A/V)        • Mobile (PWA + Touch)      • Procedural SFX Bus
 • Endless Roguelite          • Desktop (Tauri Native)    • Minimalist Key Art
```

### Recommended Execution Sequence
1. **v1.0 (Shipped Now)**: Playable zero-dependency Web prototype (`index.html`) + Key Art direction + this Audit Report.
2. **v1.5 (Control & Readability Overhaul)**: Implement unified single-input `PointerEvent` (hold-tether / release-pulse), `$R$-as-Ammo`, explicit boss parry gauges, and 0.5s HUD-devouring telegraph.
3. **v2.0 (Modular Core + Cross-Platform)**: Split into pure ESM modules, add A/V latency calibration + hybrid 132 BPM OST track, ship PWA Mobile + Tauri Desktop builds, and unlock the 3 outer Rule Modes.
