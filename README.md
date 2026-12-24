# Dream (v1.0 — Project HERESY-132)

> **3-Minute Zero-Grind Physics Rhythm Arcade** — born from 15 rounds of multi-agent creative synthesis and hardened by a 10-agent adversarial audit (Occam's Razor · First Principles · Critical Thinking).

## Play v1 Right Now

Zero dependencies, zero build step. Open `index.html` directly in any browser or enable **GitHub Pages** on `main` (`/`).

```bash
python3 -m http.server 8000
# Open http://localhost:8000
```

## What Is v1?

`index.html` ships the playable **v1.0 prototype** (`HERESY-132: Deicide Beat`):
- **132 Kuramoto Coupled Oscillators** in a 60Hz zero-GC TypedArray physics loop.
- **132 BPM Monotonic WebAudio Engine** with `DynamicsCompressor` (`-12 dB / 12:1`) limiting and zero-drift clock fallback.
- **3-Act Arc & 3-Phase Boss (`The 132nd False God`)**: Act I Obsidian Gold → Relic Draft → Act II Cyan Schism → Relic Draft → Act III Crimson Boss whose Phase 3 devours your real DOM HUD into Canvas physics armor shards you fling back at its core.
- **132-bit (22-char Base64URL) Run Seed**.

## Rational Engineering Audit & v2 Roadmap

Before scaling `Dream` across **Web, Desktop (Tauri), and Mobile (PWA)**—and across **No-Grind Arcade, Rhythm, and Roguelite** modes—we ran a cold-blooded **10-agent adversarial audit** against v1.

Read the complete findings and v2 architecture plan in **[AUDIT_REPORT.md](./AUDIT_REPORT.md)**, and the creative origin chronicle in **[DEBATE.md](./DEBATE.md)**.

### Key v1 → v2 Structural Upgrades (from `AUDIT_REPORT.md`)
1. **Unified Single Input**: Replace mouse-only Left/Right controls with unified `PointerEvent` (*Hold to tether & charge, release on-beat to fling + pulse*) so Web, PC, and Mobile share identical muscle memory.
2. **R-as-Ammo Core Loop**: Remove passive survival timers; bind pulse power directly to Kuramoto order parameter $R$ (`0.75–0.92` critical window).
3. **Explicit Counterplay AI**: Replace hidden stat tracking with visible boss counter gauges + 1-beat (`0.45s`) parryable telegraphs.
4. **Hybrid Audio + A/V Calibration**: Pair a 132 BPM `AudioBuffer` soundtrack (-6 dB ducked) with crisp WebAudio transients and a user A/V latency slider.
5. **Modular Core + Rule Packs**: Extract pure ESM simulation/audio core; mount **Arcade (Default)**, **Rhythm Master**, and **Roguelite Synergy** as clean outer rule modules, packaged via **PWA** (Mobile) and **Tauri** (Desktop).
